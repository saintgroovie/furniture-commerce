import {createHash} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { preview } from "../src/server/roel.mjs";

import {empty, id, bind, sample} from "./roel-sample.mjs";
test("автосверка · две привязки, выбирается одна, коллизия блокирует чтение", async()=>{
  const other={...bind,order:"order_B",invoice:"invoice_B",bill:id(23)};
  const a=sample();
  a.env.ROEL_TEST_BINDINGS=JSON.stringify([other,bind]);
  assert.equal((await a.run()).state,"snapshot");
  for(const bad of [{order:bind.order},{bill:bind.bill},{invoice:bind.invoice},{org:id(49)},{copy:"live"}]){
    const x=sample();
    x.env.ROEL_TEST_BINDINGS=JSON.stringify([bind,{...other,...bad}]);
    assert.equal((await x.run()).state,"unverified");
    assert.equal(x.calls.length,0);
  }
  const x=sample();
  x.s.invoice.company="different";
  assert.equal((await x.run()).state,"unverified");
  assert.equal(x.calls.length,0);
});
test("автосверка · реализация в шапке и строке, вторая только в услугах",async()=>{
  const a=sample();
  a.data.Document_РеализацияТоваровУслуг_Товары[0].СчетНаОплатуПокупателю_Key=bind.bill;
  a.data.Document_РеализацияТоваровУслуг.push({...a.ship,Ref_Key:id(30),СчетНаОплатуПокупателю_Key:empty,
    СуммаДокумента:"600.00",Date:"2026-02-02T10:00:00"});
  a.data.Document_РеализацияТоваровУслуг_Услуги.push({Сумма:600,СуммаНДС:0,Ref_Key:id(30),LineNumber:1,СчетНаОплатуПокупателю_Key:bind.bill});
  const {report}=await a.run();
  assert.deepEqual(report.shipments,[{date:"2026-02-01",sum:30000},{date:"2026-02-02",sum:60000}]);
  assert.equal(report.shipped,90000);
  assert.equal(report.unposted,1);
});
test("автосверка · смешанная и неполная реализация, конфликт регистра, запрет частичного результата",async()=>{
  for(const change of [
    a=>a.data.Document_РеализацияТоваровУслуг_Товары[0].СчетНаОплатуПокупателю_Key=id(22),
    a=>a.data.Document_РеализацияТоваровУслуг_Товары.shift(),
    a=>a.data.Document_РеализацияТоваровУслуг_Товары.push({...a.data.Document_РеализацияТоваровУслуг_Товары[0]}),
    a=>a.data.Document_РеализацияТоваровУслуг_Товары[0].Сумма=301,
    a=>a.ship.Date="2026-02-30", a=>a.data.AccumulationRegister_ОплатаСчетов_RecordType.pop(),
    a=>a.data.AccumulationRegister_ОплатаСчетов_RecordType.push({...a.data.AccumulationRegister_ОплатаСчетов_RecordType[0]}),
    a=>a.data.AccumulationRegister_ОплатаСчетов_RecordType[0].Сумма=1,
    a=>a.data.AccumulationRegister_ОплатаСчетов_RecordType[0].Recorder=id(95),
  ]){
    const x=sample();change(x);const r=await x.run();
    assert.equal(r.state,"unverified");assert.ok(!r.report);
  }
});
test("автосверка · частично, полное покрытие, превышение, сверка регистра без удвоения",async()=>{
  for (const [cash,status,difference] of [["30.01","partial",74994],["779.95","paid",0],["900.00","excess",-12005]]){
    const x=sample();
    for(const row of [x.cash.РасшифровкаПлатежа[0],x.data.Document_ПриходныйКассовыйОрдер_РасшифровкаПлатежа[0]]){
      row.СуммаПлатежа=row.СуммаВзаиморасчетов=cash;
    }
    x.data.AccumulationRegister_ОплатаСчетов_RecordType[1].Сумма=cash;
    const {report}=await x.run();
    assert.equal(report.status,status);assert.equal(report.difference,difference);
    assert.equal(report.incoming,x.s.total-difference);
  }
});
test("автосверка · остановка при отмене и изменении версии реализации",async()=>{
  for (const extra of [{"odata.nextLink":"more"},{junk:"z".repeat(1048577)}]) {
    const x=sample();
    let injected=false;
    const result=await preview(x.s,x.env,async(url,opt)=>{
      const original=await x.fake(url,opt);
      if (!decodeURIComponent(url.pathname).endsWith("_Товары")) return original;
      const data=await original.json();
      if (!data.value.length) return Response.json(data);
      injected=true;
      return Response.json({...data,...extra});
    });
    assert.ok(injected);
    assert.equal(result.state,"unverified");
    assert.ok(!result.report);
  }
  const a=sample(),job=new AbortController();
  job.abort();
  assert.equal((await preview(a.s,a.env,a.fake,job.signal)).state,"unverified");
  assert.equal(a.calls.length,0);
  const b=sample();
  const result=await preview(b.s,b.env,(url,opt)=>{
    if(decodeURIComponent(url.pathname).endsWith("_Товары")&&url.searchParams.get("$filter").startsWith("Ref_Key")) b.ship.DataVersion="v2";
    return b.fake(url,opt);
  });
  assert.equal(result.state,"unverified");
});

test("автосверка · hosted закрыт для тестовой базы, нужны отдельный источник и реестр",async()=>{
  const a=sample();
  const hosted={WOODRIGHT_WORKSPACE_RUNTIME:"hosted",WOODRIGHT_WORKSPACE_ORIGIN:"https://os.woodright.ru"};
  const liveBase=bind.base.replace("/123/","/456/");
  const live={...hosted,ROEL_LIVE_READ:"1",ROEL_LIVE_READONLY_CONFIRMED:"1",ROEL_LIVE_BASE:liveBase,
    ROEL_LIVE_BASE_SHA256:createHash("sha256").update(liveBase).digest("hex"),
    ROEL_LIVE_EXCLUDED_COPY_SHA256:createHash("sha256").update(bind.base).digest("hex"),
    ROEL_LIVE_BINDINGS:JSON.stringify([{...bind,base:liveBase,copy:"roel-live"}]),
    ROEL_LIVE_USER:"mock",ROEL_LIVE_PASSWORD:"mock"};
  for(const env of [hosted,{...a.env,...hosted},{...live,...a.env,...hosted},
    {...live,ROEL_LIVE_READONLY_CONFIRMED:"0"},{...live,ROEL_LIVE_BASE_SHA256:"wrong"},
    {...live,ROEL_LIVE_BINDINGS:a.env.ROEL_TEST_BINDINGS},
    {...live,ROEL_LIVE_EXCLUDED_COPY_SHA256:live.ROEL_LIVE_BASE_SHA256},
    {...live,WOODRIGHT_WORKSPACE_ORIGIN:"https://other.invalid"},
    {...a.env,MEDUSA_BACKEND_URL:"https://other.invalid"}]){
    assert.ok(!(await preview(a.s,env,a.fake)).report);
    assert.equal(a.calls.length,0);
  }
  const result=await preview(a.s,live,(url,opt)=>a.fake(url,opt,liveBase));
  assert.equal(result.source,"roel-live");
  assert.equal(result.report.status,"partial");
});
