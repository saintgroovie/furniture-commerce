/** Isolated native Medusa workflow acceptance. Never run against public/candidate data. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ExecArgs, IUserModuleService } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import {
  createProductsWorkflow,
  createRegionsWorkflow,
  createStoresWorkflow,
} from "@medusajs/medusa/core-flows";
import { PRODUCT_EXTENSION_MODULE } from "../modules/product-extension";
import { POST as command } from "../api/admin/woodright/desk/commands/route";
import { GET as list } from "../api/admin/woodright/desk/orders/route";
import { GET as production } from "../api/admin/woodright/desk/production/route";
import { GET as invoiceList } from "../api/admin/woodright/desk/invoices/route";
import { GET as download } from "../api/admin/woodright/desk/attachments/[id]/content/route";
import { enforceStaffAccess, type StaffRole } from "../lib/woodright-desk/staff-access";

export default async function check({ container }: ExecArgs) {
  const database = new URL(process.env.DATABASE_URL || "http://invalid");
  assert.ok(["127.0.0.1", "localhost"].includes(database.hostname));
  assert.match(
    database.pathname,
    /^\/workspace_it_orders_native_[a-zA-Z0-9_]+$/,
  );
  assert.equal(process.env.WOODRIGHT_OS_ORDERS_NATIVE_QA, "isolated-only");
  assert.notEqual(process.env.WOODRIGHT_EXPOSURE, "public");
  const sql = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any;
  assert.equal(
    (await sql.raw("select current_database() as name")).rows[0].name,
    database.pathname.slice(1),
    "Actual native database must match the isolated target",
  );
  assert.equal(
    Number((await sql.raw('select count(*) as n from "order"')).rows[0].n),
    0,
    "New disposable native database only",
  );
  const existing = (
    await sql.raw(
      'select (select count(*) from "user") as users, (select count(*) from product) as products',
    )
  ).rows[0];
  assert.equal(
    Number(existing.users),
    0,
    "Native QA requires no existing employees",
  );
  assert.equal(
    Number(existing.products),
    0,
    "Native QA requires no existing catalog",
  );
  // These existing legacy modules have no bootstrap migrations in this repository.
  // Match their DML and the existing desk HTTP fixtures ONLY in this verified fresh
  // isolated database. This is never a production migration or catalog seed.
  await sql.raw(`
    create table if not exists product_classification (
      id text primary key, product_type text not null check (product_type in ('STANDARD','CONFIGURABLE','BESPOKE')),
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
    );
    create table if not exists lead (
      id text primary key, source text not null check (source in ('bespoke','room_adapt','contact')),
      name text, email text, phone text, comment text, payload jsonb, status text,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
    );
    create table if not exists bespoke_request (
      id text primary key, lead_id text not null, product_id text, room_set_id text,
      dimensions text, materials text, budget text, comment text,
      status text not null default 'new' check (status in ('new','contacted','quote_sent','paid','in_production','completed')),
      internal_notes text, quoted_at timestamptz,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz
    );
  `);
  const legacy = (
    await sql.raw(
      "select (select count(*) from lead) as leads, (select count(*) from bespoke_request) as requests, (select count(*) from product_classification) as classifications",
    )
  ).rows[0];
  assert.ok(
    Object.values(legacy).every((n) => Number(n) === 0),
    "Native QA requires empty legacy fixture tables",
  );
  const users = container.resolve<IUserModuleService>(Modules.USER),
    store = container.resolve(Modules.STORE) as any;
  const roles: StaffRole[] = [
    "seller",
    "production",
    "accountant",
    "director",
    "god",
  ];
  const staff: any = {};
  const directory = await mkdtemp(
    path.join(await realpath(tmpdir()), "woodright-orders-native-"),
  );
  const oldFiles = process.env.WOODRIGHT_PRIVATE_FILES_ROOT;
  process.env.WOODRIGHT_PRIVATE_FILES_ROOT = directory;
  process.env.WOODRIGHT_DESK_FEATURES = "1";
  const checks: string[] = [];
  let primaryError: unknown;
  const stage = (name: string) => console.log("OS_ORDERS_NATIVE_STAGE", name);
  const response = () => ({
    statusCode: 200,
    body: null as any,
    headers: {} as any,
    status(n: number) {
      this.statusCode = n;
      return this;
    },
    setHeader(k: string, v: string) {
      this.headers[k] = v;
    },
    json(v: any) {
      this.body = v;
    },
    send(v: any) {
      this.body = v;
    },
  });
  const request = (role: StaffRole, body: any = {}, params: any = {}) =>
    ({
      scope: container,
      auth_context: { actor_id: staff[role].id, actor_type: "user" },
      body,
      params,
      query: {},
    }) as any;
  async function checkRoute(role: StaffRole, path: string) {
    const result = response();
    let permitted = false;
    await enforceStaffAccess({ ...request(role), method:"GET", originalUrl:"/admin/woodright/desk/" + path },
      result as any, () => { permitted = true; });
    assert.equal(permitted, role === "god");
    if (!permitted) {
      assert.equal(result.statusCode, 403);
      assert.equal(result.body.code, "ROLE_FORBIDDEN");
    }
  }
  async function send(role: StaffRole, body: any, expected = 200) {
    const res = response();
    await command(
      request(role, { id: `desk_${randomUUID()}`, key: randomUUID(), ...body }),
      res as any,
    );
    assert.equal(
      res.statusCode,
      expected,
      JSON.stringify({ role, type: body.type, response: res.body }),
    );
    return res.body;
  }
  try {
    for (const role of roles)
      staff[role] = await users.createUsers({
        email: `qa-orders-${role}@example.test`,
        metadata: { woodright_access: { role, enabled: true, version: 1,
          organizations: role === "seller" ? ["roel","cluster"] :
            role === "production" ? ["cluster"] : ["roel"] } },
      });
    stage("roles_created");
    const channels = container.resolve(Modules.SALES_CHANNEL) as any;
    const channel = await channels.createSalesChannels({
      name: "Isolated orders QA",
    });
    let [shop] = await store.listStores();
    if (!shop)
      shop = (
        await createStoresWorkflow(container).run({
          input: {
            stores: [
              {
                name: "Isolated orders QA",
                supported_currencies: [
                  { currency_code: "rub", is_default: true },
                ],
              },
            ],
          },
        })
      ).result[0];
    await store.updateStores(shop.id, { default_sales_channel_id: channel.id });
    await createRegionsWorkflow(container).run({
      input: {
        regions: [
          { name: "Isolated QA RUB", currency_code: "rub", countries: ["ru"] },
        ],
      },
    });
    const { result: products } = await createProductsWorkflow(container).run({
      input: {
        products: [
          {
            title: "Isolated QA table",
            status: "published",
            options: [{ title: "Finish", values: ["Oak", "Walnut"] }],
            variants: [
              {
                title: "Oak",
                sku: "QA-ORDERS-OAK",
                manage_inventory: false,
                options: { Finish: "Oak" },
                prices: [
                  { currency_code: "rub", amount: 12.34, min_quantity: 10 },
                  { currency_code: "rub", amount: 123.45 },
                ],
              },
              {
                title: "Walnut",
                sku: "QA-ORDERS-WALNUT",
                manage_inventory: false,
                options: { Finish: "Walnut" },
                prices: [{ currency_code: "rub", amount: 234.56 }],
              },
            ],
          },
        ],
      },
    });
    const product = products[0];
    const rawClassification = await (
      container.resolve(PRODUCT_EXTENSION_MODULE) as any
    ).createProductClassifications({ product_type: "CONFIGURABLE" });
    const classification = Array.isArray(rawClassification)
      ? rawClassification[0]
      : rawClassification;
    await (container.resolve("link") as any).create({
      [Modules.PRODUCT]: { product_id: product.id },
      [PRODUCT_EXTENSION_MODULE]: {
        product_classification_id: classification.id,
      },
    });
    stage("catalog_created");
    await send("god", {
      type: "company.create",
      id: "company_orders_native",
      company: { name: "Isolated QA company" },
    });
    await send("god", {
      type: "person.create",
      id: "person_orders_native",
      person: {
        name: "Isolated QA person",
        email: "customer-orders@example.test",
        phone: "",
        comment: "",
      },
    });
    const source = await send("god", {
      type: "request.create",
      id: "request_orders_native",
      personId: "person_orders_native",
      title: "Isolated QA order source",
      ownership: {
        companyId: "company_orders_native",
        assigneeId: staff.seller.id,
      },
    });
    const input = {
      requestId: "request_orders_native",
      expectedUpdatedAt: new Date(
        source.result.bespoke_request.updated_at,
      ).toISOString(),
      notes: "Isolated specification",
      lines: [
        {
          productId: product.id,
          variantId: product.variants[0].id,
          quantity: 2,
          unitPriceMinor: 12345,
        },
        {
          productId: product.id,
          variantId: product.variants[1].id,
          quantity: 1,
          unitPriceMinor: 23456,
        },
      ],
    };
    stage("request_created");
    const first = await send("god", { type: "order.create", order: input });
    stage("native_order_created");
    const id = first.result.order.id;
    const again = await send("god", {
      type: "order.create",
      order: input,
    });
    assert.equal(again.result.order.id, id);
    assert.equal(
      Number((await sql.raw('select count(*) as n from "order"')).rows[0].n),
      1,
    );
    checks.push(
      "real native createOrderWorkflow preserves deterministic ID and prevents duplicate request orders",
    );
    for (const role of ["accountant", "production", "seller", "director"] as StaffRole[])
      await send(role, { type: "order.create", order: input }, 403);
    const unclassified = response();
    await list(request("seller"),unclassified as any);
    assert.equal(unclassified.statusCode,200);
    assert.equal(unclassified.body.count,0);
    for (const [entityType,recordId] of [
      ["company","company_orders_native"],["person","person_orders_native"],
      ["request","request_orders_native"],["order",id],
    ]) {
      const old = await sql.raw("select version from woodright_desk_record where entity_type=? and entity_id=?",
        [entityType,recordId]);
      await send("god",{type:"record.classify",id:recordId,entityType,organization:"roel",
        expectedVersion:old.rows[0]?.version ?? 0});
    }
    for (const role of [
      "seller",
      "accountant",
      "director",
      "god",
    ] as StaffRole[]) {
      const res = response();
      await list(request(role), res as any);
      assert.equal(res.statusCode, 200);
      const found = res.body.orders.find((o: any) => o.id === id);
      assert.ok(found, role);
      assert.equal(found.status, "draft");
      const oakLine = found.items.find(
        (i: any) => i.variant_id === product.variants[0].id,
      );
      assert.ok(oakLine);
      assert.equal(Number(oakLine.unit_price), 123.45);
      assert.equal(found.items.length, 2);
      assert.ok(
        found.items.some((i: any) => i.variant_id === product.variants[1].id),
      );
      assert.equal(Number(found.total), 481.46);
    }
    const empty = response();
    await production(request("production"),empty as any);
    assert.equal(empty.statusCode,200);
    assert.equal(empty.body.orders.count,0);
    // Synthetic technical assignment in the empty native QA database only.
    const technical = {items:[{id:"part",title:"Oak",quantity:2,specification:{finish:"Natural"}}]};
    await sql.raw("insert into woodright_os_sale(order_id,body) values (?,?::jsonb)",
      [id,JSON.stringify({version:1,cluster:"qa"})]);
    await sql.raw(`insert into woodright_work_job
      (order_id,owner_org,seller_id,initiator_id,receiver,worker_id,version,accepted_revision,accepted_hash,package)
      values (?,'roel',?,?,'cluster',?,1,'qa-rev','qa-hash',?::jsonb)`,
      [id,staff.seller.id,staff.director.id,staff.production.id,JSON.stringify(technical)]);
    const work = response();
    await production(request("production"), work as any);
    assert.equal(work.statusCode, 200);
    const productionOrder = work.body.orders.orders.find((o:any)=>o.id===id);
    assert.equal(productionOrder.items[0].specification.finish,"Natural");
    assert.equal(productionOrder.sale.workVersion,1);
    assert.equal(productionOrder.metadata,undefined);
    assert.equal(productionOrder.total,undefined);
    assert.ok(!JSON.stringify(work.body).includes(staff.seller.id));
    assert.ok(!JSON.stringify(work.body).includes("unit_price"));
    assert.ok(
      !JSON.stringify(work.body).includes("customer-orders@example.test"),
    );
    const financial = response();
    await list(request("production"), financial as any);
    assert.equal(financial.statusCode, 403);
    checks.push(
      "native draft and two catalog variants persist; assigned production sees sanitized order, ordinary roles cannot bypass creation rights",
    );
    for (const visibility of ["business", "assigned"])
      await send("god", {
        type: "attachment.upload",
        id: `file_native_${visibility}`,
        entityType: "order",
        entityId: id,
        filename: `${visibility}.txt`,
        visibility,
        content: Buffer.from("Native isolated order file").toString("base64"),
      });
    for (const role of roles) {
      for (const visibility of ["assigned","business"]) {
        const file = "file_native_" + visibility;
        await checkRoute(role,"attachments/" + file + "/content");
        if (role === "god") {
          const res = response();
          await download(request(role, {}, {id:file}),res as any);
          assert.equal(res.statusCode,200);
          assert.equal(res.body.toString(),"Native isolated order file");
        }
      }
    }
    const hidden = response();
    await download(
      request("production", {}, { id: "file_native_business" }),
      hidden as any,
    );
    assert.equal(hidden.statusCode, 403);
    const next = await users.createUsers({
      email:"qa-orders-next@example.test",
      metadata:{woodright_access:{role:"production",enabled:true,version:1,organizations:["cluster"]}}
    });
    staff.next = next;
    await sql.raw("update woodright_work_job set worker_id=?,version=version+1 where order_id=? and version=1",
      [next.id,id]);
    const after = response();
    await production(request("production"),after as any);
    assert.equal(after.statusCode,200);
    assert.equal(after.body.orders.count,0);
    const reassigned = response();
    const nextRequest = request("production");
    nextRequest.auth_context.actor_id=next.id;
    await production(nextRequest,reassigned as any);
    assert.equal(reassigned.statusCode,200);
    assert.equal(reassigned.body.orders.orders[0].sale.workVersion,2);
    const ownerRecord = await sql.raw("select assignee_id from woodright_desk_record where entity_type='order' and entity_id=?",[id]);
    assert.equal(ownerRecord.rows[0].assignee_id,staff.seller.id);
    const revoked = response();
    await download(
      request("production", {}, { id: "file_native_assigned" }),
      revoked as any,
    );
    assert.equal(revoked.statusCode, 403);
    checks.push(
      "owner reads exact file bytes, technical work moves independently of seller, restricted routes deny files",
    );
    await send("god", {
      type: "invoice.create",
      id: "invoice_orders_native",
      invoice: {
        sourceType: "order",
        sourceId: id,
        companyId: "company_orders_native",
        payer: { type: "person", name: "Isolated QA payer" },
        lines: [
          {
            name: "Isolated QA table / Oak",
            variantId: product.variants[0].id,
            quantity: "2",
            unitPriceMinor: 12345,
          },
        ],
        notes: "",
      },
    });
    const accounting = response();
    for (const role of roles) await checkRoute(role,"invoices");
    await invoiceList(request("god"), accounting as any);
    assert.equal(accounting.statusCode, 200);
    assert.equal(
      accounting.body.invoices.find(
        (i: any) => i.id === "invoice_orders_native",
      ).source_id,
      id,
    );
    const noFinance = response();
    await invoiceList(request("production"), noFinance as any);
    assert.equal(noFinance.statusCode, 403);
    checks.push(
      "native invoice persists for owner and is denied to scoped staff",
    );
    const { result: customProducts } = await createProductsWorkflow(
      container,
    ).run({
      input: {
        products: [{ title: "Isolated bespoke QA", status: "published", options: [{ title: "Specification", values: ["Agreed"] }], variants: [] }],
      },
    });
    const customProduct = customProducts[0];
    const rawCustomClass = await (
      container.resolve(PRODUCT_EXTENSION_MODULE) as any
    ).createProductClassifications({ product_type: "BESPOKE" });
    const customClass = Array.isArray(rawCustomClass)
      ? rawCustomClass[0]
      : rawCustomClass;
    await (container.resolve("link") as any).create({
      [Modules.PRODUCT]: { product_id: customProduct.id },
      [PRODUCT_EXTENSION_MODULE]: { product_classification_id: customClass.id },
    });
    const customSource = await send("god", {
      type: "request.create",
      id: "request_bespoke_native",
      personId: "person_orders_native",
      title: "Isolated bespoke source",
    });
    const custom = await send("god", {
      type: "order.create",
      order: {
        requestId: "request_bespoke_native",
        expectedUpdatedAt: new Date(
          customSource.result.bespoke_request.updated_at,
        ).toISOString(),
        notes: "Isolated agreed specification",
        lines: [
          {
            productId: customProduct.id,
            variantId: null,
            quantity: 1,
            unitPriceMinor: 54321,
            quoteConfirmed: true,
          },
        ],
      },
    });
    const customList = response();
    await list(request("god"), customList as any);
    assert.equal(customList.statusCode, 200);
    const customOrder = customList.body.orders.find(
      (o: any) => o.id === custom.result.order.id,
    );
    assert.ok(customOrder);
    assert.equal(customOrder.items[0].variant_id ?? null, null);
    assert.equal(Number(customOrder.items[0].unit_price), 543.21);
    const nativeCustom = await (
      container.resolve(Modules.ORDER) as any
    ).retrieveOrder(customOrder.id, { relations: ["items"] });
    assert.equal(nativeCustom.items[0].requires_shipping, true);
    assert.equal(
      nativeCustom.items[0].metadata.agreed_specification,
      "Isolated agreed specification",
    );
    checks.push(
      "native bespoke order preserves agreed price/specification without inventing a variant",
    );
  } catch (error) {
    primaryError = error;
    console.error("OS_ORDERS_NATIVE_FAILURE", error);
    throw error;
  } finally {
    const cleanupErrors: unknown[] = [];
    for (const user of Object.values(staff) as any[])
      try {
        await users.updateUsers({
          id: user.id,
          metadata: {
            woodright_access: {
              role: user.metadata.woodright_access.role,
              enabled: false,
              version: 2,
            },
          },
        });
      } catch (error) {
        cleanupErrors.push(error);
      }
    if (oldFiles === undefined) delete process.env.WOODRIGHT_PRIVATE_FILES_ROOT;
    else process.env.WOODRIGHT_PRIVATE_FILES_ROOT = oldFiles;
    try {
      await rm(directory, { recursive: true, force: true });
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length) {
      if (primaryError)
        console.error("OS_ORDERS_NATIVE_CLEANUP_FAILURE", cleanupErrors);
      else
        throw new AggregateError(
          cleanupErrors,
          "Isolated order QA cleanup failed",
        );
    }
  }
  console.log(
    "OS_ORDERS_NATIVE_PASS",
    JSON.stringify({
      checks,
      syntheticOnly: true,
      publicData: false,
      temporaryRolesDisabled: true,
      temporaryFilesRemoved: true,
    }),
  );
}
