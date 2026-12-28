import assert from "node:assert/strict";
import { preview } from "../src/server/roel.mjs";

const empty = "00000000-0000-0000-0000-000000000000";
const id = n => "11111111-2222-4333-8444-" + String(n).padStart(12,"0");
const bind = { copy:"roel-test", base:"https://1cfresh.com/a/ea/123/odata/standard.odata/",
  company:null, order:"order_A", hash:"h", invoice:"invoice_A", version:3, org:id(1), buyer:id(2),
  bill:id(3), rub:id(4), operations:["synthetic-bank","synthetic-cash"],
  products:{blue:{product:id(7),unit:id(8)}} };
function sample() {
  const s = { id:"order_A", hash:"h", total:90000, paid:15000, mode:"prepare", approved:true,
    invoice:{company:null,id:"invoice_A", version:3, ref:null, number:"TEST", day:"2026-01-03"},
    lines:[{id:"a", name:"Образец", variant:"blue", qty:3, price:30000}],
    deliveries:[1,2].map(n=>({id:"delivery"+n, date:"2026-01-04", status:"waiting", items:[{id:"a",qty:n}]})) };
  const env = { WOODRIGHT_WORKSPACE_RUNTIME:"local-private", WOODRIGHT_WORKSPACE_ORIGIN:"http://127.0.0.1:4320",
    MEDUSA_BACKEND_URL:"http://127.0.0.1:9000", ROEL_TEST_READ:"1", ROEL_TEST_BASE:bind.base, ROEL_TEST_BINDINGS:JSON.stringify([bind]),
    ROEL_TEST_USER:"fixture", ROEL_TEST_PASSWORD:"synthetic" };
  const common = { Posted:true, DeletionMark:false, DataVersion:"v1",
    Организация_Key:id(1), ВалютаДокумента_Key:id(4) };
  const invoice = { ...common, Ref_Key:id(3), Контрагент_Key:id(2), Number:"TEST",
    Date:"2026-01-03T12:00:00", СуммаДокумента:"900.00" };
  const payment = (kind, sum) => {
    const ref = id(5+kind);
    const row = { Ref_Key:ref, LineNumber:"1", СчетНаОплату_Key:id(3),
      СуммаПлатежа:sum, СуммаВзаиморасчетов:sum };
    return { ...common, Ref_Key:ref, ВидОперации:bind.operations[kind],
      РасшифровкаПлатежа:[row,{...row,LineNumber:2,СчетНаОплату_Key:id(10)}] };
  };
  const bank = payment(0,"120.05"), cash = payment(1,30.01);
  const ship = { ...common, Date:"2026-02-01T12:00:00",СуммаДокумента:300,СуммаВключаетНДС:true,ДокументБезНДС:true, Ref_Key:id(9), Контрагент_Key:id(2), СчетНаОплатуПокупателю_Key:id(3) };
  const shipRow = {Сумма:300,СуммаНДС:0,Ref_Key:id(9),LineNumber:1,СчетНаОплатуПокупателю_Key:empty};
  const data = {
    Document_РеализацияТоваровУслуг_Товары:[shipRow,{...shipRow,Ref_Key:id(11)}],
    Document_РеализацияТоваровУслуг_Услуги:[],
    AccumulationRegister_ОплатаСчетов_RecordType:[bank,cash].map((d,i)=>({
      Recorder:d.Ref_Key,Recorder_Type:"StandardODATA."+(i?"Document_ПриходныйКассовыйОрдер":"Document_ПоступлениеНаРасчетныйСчет"),
      СчетНаОплату_Type:"StandardODATA.Document_СчетНаОплатуПокупателю",СчетНаОплату:id(3),LineNumber:1,
      Организация_Key:id(1),Валюта_Key:id(4),Active:true,Сумма:d.РасшифровкаПлатежа[0].СуммаПлатежа
    })),
    Document_СчетНаОплатуПокупателю:[invoice],
    Document_РеализацияТоваровУслуг:[ship,{...ship,Ref_Key:id(11),Posted:false}],
    Document_ПоступлениеНаРасчетныйСчет:[bank], Document_ПриходныйКассовыйОрдер:[cash],
    Document_ПоступлениеНаРасчетныйСчет_РасшифровкаПлатежа:[{...bank.РасшифровкаПлатежа[0]}],
    Document_ПриходныйКассовыйОрдер_РасшифровкаПлатежа:[{...cash.РасшифровкаПлатежа[0]}],
  };
  const calls = [];
  const fake = async (url,opt,base=bind.base) => {
    calls.push(url);
    assert.ok(url.href.startsWith(base));
    assert.equal(opt.method,"GET");
    assert.equal(opt.redirect,"error");
    assert.ok(opt.signal && !opt.body && url.searchParams.has("$select") && url.searchParams.has("$top"));
    const key = decodeURIComponent(url.pathname.split("/").pop());
    const filter = url.searchParams.get("$filter");
    if(key.startsWith("AccumulationRegister_")) {
      assert.equal(filter, "СчетНаОплату eq cast(guid'"+id(3)+"', 'Document_СчетНаОплатуПокупателю') and Организация_Key eq guid'"+id(1)+"' and Active eq true");
      return Response.json({value:data[key]});
    }
    const byDocument = key.endsWith("_РасшифровкаПлатежа") && filter.startsWith("Ref_Key");
    const constraint = " and СчетНаОплату_Key eq guid'" + bind.bill + "'";
    if (byDocument) assert.ok(filter.endsWith(constraint));
    const [,field,ref] = /^([А-Яа-яA-Za-z_]+) eq guid'([0-9a-f-]+)'$/.exec(byDocument ? filter.slice(0,-constraint.length) : filter);
    const rows=field==="Ref_Key" && key.endsWith("_РасшифровкаПлатежа")
      ? data[key.replace("_РасшифровкаПлатежа","")].flatMap(d=>d.РасшифровкаПлатежа) : data[key];
    return Response.json({value:rows.filter(r=>r[field]===ref&&(!byDocument||r.СчетНаОплату_Key===bind.bill))});
  };
  return { s, env, calls, bank, cash, ship, invoice, data, fake, run:()=>preview(s,env,fake) };
}
export {empty, id, bind, sample};
