// Node 22. Synthetic transport only. No listener, DB, live session or host environment.
const fs=require("node:fs"), path=require("node:path"), {createHash}=require("node:crypto");
const assert=require("node:assert/strict");
const {test}=require("node:test");
const app=path.resolve(__dirname,"../..");
const overlay=globalThis.roelTestOverlay;
const base=overlay?.base || app;
const ts=overlay?.ts || require("typescript");
const root="backend/src/lib/woodright-desk/";
const src=file=>fs.readFileSync(path.join(app,file),"utf8");
const deny=()=>{throw new Error("network disabled")};
class DeskError extends Error { status=403; }
const scope={denied:()=>{throw new DeskError()},companies:{roel:"Seller"},classifiedOrder:" from classified where true"};
function load(file,imports={},env={}) {
  const {outputText,diagnostics}=ts.transpileModule(src(file),{
    fileName:file,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
      esModuleInterop:true,jsx:ts.JsxEmit.React}});
  assert.equal(diagnostics.length,0);
  const target={};
  new Function("exports","require","process","fetch",outputText)(target,name=>{
    if(name==="node:crypto")return require(name);
    if(name==="node:fs/promises")return {readFile:deny};
    const key=path.basename(name);
    assert.ok(Object.hasOwn(imports,key),key);
    return imports[key];
  },{env},deny);
  return target;
}
const sample=()=>import(path.join(base,"workspace/tests/roel-sample.mjs"));
async function fixture() {
  const {bind,sample}=await import(path.join(base,"workspace/tests/roel-sample.mjs"));
  const x=sample();
  const link={...bind,copy:"roel-live"};
  const env={WOODRIGHT_RUNTIME_ROLE:"public_production",WOODRIGHT_DATABASE_IDENTITY_ALIAS:"public_production_db",
    WOODRIGHT_WORKSPACE_RUNTIME:"hosted",WOODRIGHT_WORKSPACE_ORIGIN:"https://os.woodright.ru",WOODRIGHT_DESK_FEATURES:"1",
    WOODRIGHT_OS_SALES:"1",ROEL_BACKGROUND:"1",ROEL_LIVE_BASE:bind.base,ROEL_LIVE_USER:"fixture",ROEL_LIVE_PASSWORD:"synthetic",
    ROEL_LIVE_READONLY_CONFIRMED:"1",ROEL_LIVE_READ:"1",ROEL_LIVE_EXCLUDED_COPY_SHA256:"0".repeat(64),
    ROEL_LIVE_BASE_SHA256:createHash("sha256").update(bind.base).digest("hex"),ROEL_LIVE_BINDINGS:JSON.stringify([link])};
  const source=load(root+"roel-source.ts",{"roel-engine.mjs":await import("../scripts/roel-engine.mjs")},env);
  const item={id:bind.invoice,source_type:"order",source_id:bind.order,version:3};
  const log=[], cache=new Map();
  const f={...x,link,env,source,item,log,cache,items:[item],role:"god"};
  f.open=()=>source.serverReader(env,f.fake);
  const sql=f.db={transaction:async fn=>fn(sql),raw:async (q,p=[])=>{
    log.push(q);
    const out=(...rows)=>({rows});
    if (q.startsWith("set ")) return out();
    if (q.startsWith("insert into public.woodright_roel_runner"))return f.busy?out():out({cursor_id:""});
    if (q.includes("order by (i.id<=?)"))return out(...f.items);
    if (q.startsWith("update public.woodright_roel_runner set cursor"))return out({id:1});
    if (q.includes("select 1 from public.woodright_roel_runner"))return out({ok:true});
    if (q.includes("for update"))return f.lost?out():out({id:1});
    if (q.startsWith("update public.woodright_roel_runner set until"))return out();
    if (q.includes("select i.id, i.version, i.source_type"))return out(...f.items.map(i=>({...i,...cache.get(i.id)})));
    if (q.includes("select state,scope_key"))return out(cache.get(p[0]));
    if (q.startsWith("insert into public.woodright_roel_sync")) {
      const [id,state,scope_key,ok,value]=p;
      const prior=cache.get(id);
      const old=state==="failed" && prior?.scope_key===scope_key;
      cache.set(id,{state,scope_key,report:ok?JSON.parse(value):old?prior.report:null,
        checked_at:ok?"2026-01-03T00:00:00Z":old?prior.checked_at:null});
      return out();
    }
    assert.fail(q);
  }};
  const get=(id)=> {
    if(id!==f.s.id) scope.denied();
    return structuredClone(f.s);
  };
  f.sync=load(root+"roel-sync.ts",{commands:{DeskError},"roel-source":source,
    "roel-order":{roelOrder:async(db,id)=>get(id),orderReader:async()=>get}});
  f.run=()=>f.sync.syncRoel(sql,f.open);
  f.card=async()=>f.sync.savedReport(sql,f.s,await f.open());
  f.list=async (q="invoice_A:3")=>f.sync.badges(sql,q,await f.open());
  return f;
}
test("image contains the approved OData implementation plus two internal exports",()=>{
  assert.equal(src("backend/scripts/roel-engine.mjs"),
    fs.readFileSync(path.join(base,"workspace/src/server/roel.mjs"),"utf8")+"\nexport { source, binding };\n");
});
test("worker runs without UI, amounts persist, list and card make no OData calls",async()=>{
  const f=await fixture();
  await f.run();
  const n=f.calls.length;
  assert.ok(n>0);
  assert.equal((await f.card()).report.incoming,15006);
  assert.deepEqual((await f.list()).rows,[{id:"invoice_A",state:"snapshot",incoming:15006,shipped:30000}]);
  assert.equal((await f.list("invoice_A:4")).rows.length,0);
  assert.equal(f.calls.length,n);
  assert.ok(f.log.every(q=>!/^\s*(update|insert into|delete from) (?!public.woodright_roel_)/i.test(q)));
});
test("outage retains last success, marks stale, never shows unknown as zero",async()=>{
  const f=await fixture(),fake=f.fake;
  f.fake=deny;await f.run();
  assert.equal((await f.card()).state,"failed");
  f.fake=fake;await f.run();
  f.cache.get(f.item.id).stale=true;
  assert.equal((await f.card()).freshness,"stale");
  f.fake=deny;await f.run();
  assert.equal((await f.card()).freshness,"failed");
  assert.equal((await f.card()).report.shipped,30000);
  assert.deepEqual((await f.list()).rows,[{id:"invoice_A",state:"failed"}]);
  f.fake=fake;await f.run();
  assert.equal((await f.card()).freshness,"fresh");
});
test("changed source during read, changed pairing and excluded records",async()=>{
  const f=await fixture(),fake=f.fake;
  f.fake=(...args)=>{f.s.version=99;return fake(...args)};
  await f.run();
  assert.equal(f.cache.get(f.item.id).state,"changed");
  await f.run();
  assert.equal((await f.card()).state,"snapshot");
  f.env.ROEL_LIVE_BINDINGS=JSON.stringify([{...f.link,buyer:(await sample()).id(444)}]);
  assert.equal((await f.card()).state,"pending");
  const count=f.calls.length;
  f.s.approved=false; f.s.mode="local";
  f.items.push({...f.item,id:"request",source_type:"request"},{...f.item,id:"wrong",source_id:"foreign"});
  await f.run();
  assert.deepEqual([...f.cache.values()].map(x=>x.state),["blocked","unmatched","blocked"]);
  assert.equal(f.calls.length,count);
});
test("overlap, stale worker and wrong credentials boundary",async()=>{
  const f=await fixture();
  f.busy=true;await f.run();assert.equal(f.calls.length,0);
  f.busy=false;f.lost=true;await f.run();assert.equal(f.cache.size,0);
  for (const delta of [{ROEL_TEST_READ:"0"},{ROEL_LIVE_READONLY_CONFIRMED:"0"},{ROEL_BACKGROUND:"0"},
    {ROEL_LIVE_EXCLUDED_COPY_SHA256:f.env.ROEL_LIVE_BASE_SHA256},{ROEL_LIVE_BINDINGS:JSON.stringify([f.link,f.link])}])
    await assert.rejects(f.source.serverReader({...f.env,...delta},deny));
});
test("more than 500 explicit mappings, last entry is reachable, no guessed links",async()=>{
  const f=await fixture(),{id}=await sample();
  const pairs=Array.from({length:501},(_,n)=>({...f.link,invoice:"i"+n,order:"o"+n,bill:id(1000+n)}));
  f.env.ROEL_LIVE_BINDINGS=JSON.stringify(pairs);
  await f.run();assert.equal(f.calls.length,0);
  assert.equal((await f.card()).state,"unmatched");
  f.env.ROEL_LIVE_BINDINGS=JSON.stringify([...pairs,f.link]);
  await f.run();assert.equal((await f.card()).state,"snapshot");
});
test("job disabled before DI and both new list boundaries deny staff",async()=>{
  const job=load("backend/src/jobs/roel-sync.ts",{utils:{}, "roel-source":{background:()=>false},"roel-sync":{}});
  assert.equal(job.config.schedule,"* * * * *");
  await job.default({resolve:deny});
  let access={role:"seller",enabled:true};
  const get=load("backend/src/api/admin/woodright/desk/roel/route.ts",{
    commands:{},http:{deskContext:async()=>({access}),deskFailure:(_,e)=>{throw e}},
    "operating-scope":scope,"roel-order":{},"roel-source":{},"roel-sync":{}
  });
  const call=query=>get.GET({query},{setHeader(){}});
  await assert.rejects(call({batch:"i:1"}),DeskError);
  access={role:"god",enabled:false};
  await assert.rejects(call({batch:"i:1"}),DeskError);
  access.enabled=true;
  await assert.rejects(call({batch:"i:1",id:"a"}),DeskError);
  class LiveError extends Error {constructor(status){super();this.status=status}}
  const api=load("workspace/src/app/api/live/roel/route.ts",{
    server:{NextResponse:{json:(v,opt)=>({v,status:opt.status||200})}},
    "live.mjs":{staff:async()=>({}),verifiedBackend:async()=>{},LiveError,upstream:async p=>p.endsWith("/access")?access:{rows:[]}},
    "roel.mjs":{preview:deny}
  },{WOODRIGHT_WORKSPACE_RUNTIME:"hosted",WOODRIGHT_WORKSPACE_ORIGIN:"https://os.woodright.ru"});
  const next=()=>api.GET(new Request("http://127.0.0.1/api/live/roel?batch=i:1",{headers:{"x-woodright-view":"roel"}}));
  access.role="seller";assert.equal((await next()).status,403);
  access.role="god";assert.equal((await next()).status,200);
});
test("shared eligibility checks classify the seller, other companies and ambiguous invoices",async()=>{
  let orders=[{id:"o",version:1}],bills=[{source_id:"o",id:"i",company_id:null,currency:"RUB",total_minor:30,permitted:true}];
  const sale={active:true,sourceHash:"h",mode:"prepare",decision:{role:"accountant"},
    office:{seller:"Seller",reviewed:{issuer:"Seller",tax:"x",vat:"v"}},lines:[],deliveries:[],total:30};
  const {roelOrder}=load(root+"roel-order.ts",{"operating-scope":scope,
    sales:{saleViews:async()=>new Map([["o",sale]])}});
  const db={raw:async(q,p)=>{if(q.includes("classified")){assert.deepEqual(p,[["roel"],["o"]]);return {rows:orders}}
    return {rows:bills}}};
  const read=()=>roelOrder(db,"o","i");
  assert.equal((await read()).approved,true);
  sale.mode="local";assert.equal((await read()).approved,false);sale.mode="prepare";
  sale.office.seller="other";await assert.rejects(read,DeskError);sale.office.seller="Seller";
  bills.push({...bills[0],id:"i2"});await assert.rejects(read,DeskError);bills.pop();
  orders=[];await assert.rejects(read,DeskError);
});
