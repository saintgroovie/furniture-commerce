import test from "node:test";
import assert from "node:assert/strict";
import { preview } from "../src/server/roel.mjs";

import {empty, id, bind, sample} from "./roel-sample.mjs";
test("одна строка на отгрузку, банк и касса только по счёту, разница в копейках", async () => {
  const a=sample(), before=JSON.stringify(a.s), r=await a.run();
  assert.equal(r.state,"snapshot");
  assert.deepEqual(r.report,{bank:12005,cash:3001,incoming:15006,difference:74994,mismatch:true,posted:1,unposted:1,status:"partial",shipped:30000,shipments:[{date:"2026-02-01",sum:30000}]});
  assert.ok(a.calls.length<=64);
  assert.deepEqual(r.drafts.map(d=>d.sum),[30000,60000]);
  assert.ok(r.drafts.every(d=>d.items[0].mapped));
  assert.equal(JSON.stringify(a.s),before);
  assert.doesNotMatch(JSON.stringify(r),/fixture|synthetic|11111111|TEST/);
});
test("решения, отсутствующая привязка, подмена контура — нет обращений", async () => {
  for (const change of [a=>a.s.approved=false, a=>a.s.mode="local", a=>a.s.mode="later",
    a=>a.s.invoice=null, a=>a.s.invoice.ref=id(99), a=>a.s.hash="stale",
    a=>a.s.invoice.version++, a=>a.env.ROEL_TEST_READ="0",
    a=>a.env.ROEL_TEST_BASE="https://1cfresh.com.example.org/"]) {
    const a=sample(); change(a);
    const r=await a.run();
    assert.equal(a.calls.length,0);
    assert.ok(!r.report);
    if (!a.s.approved || a.s.mode!=="prepare") assert.deepEqual(r.drafts,[]);
  }
});
test("конфликты и повтор строки не дают частичного итога", async () => {
  for (const change of [a=>a.bank.Posted=false, a=>a.cash.DeletionMark=true,
    a=>a.cash.ВалютаДокумента_Key=id(99), a=>a.ship.Организация_Key=id(98),
    a=>a.invoice.Контрагент_Key=id(91), a=>a.invoice.СуммаДокумента=901,
    a=>a.bank.РасшифровкаПлатежа[0].СуммаПлатежа=101,
    a=>a.data.Document_ПоступлениеНаРасчетныйСчет_РасшифровкаПлатежа.push(a.bank.РасшифровкаПлатежа[0]),
    a=>a.data.Document_СчетНаОплатуПокупателю.push(a.invoice)]) {
    const a=sample(); change(a);
    const r=await a.run();
    assert.equal(r.state,"unverified");
    assert.ok(!r.report);
  }
});
test("пагинация, изменение версии, сбой и превышение лимита скрывают результат",async()=>{
  for (const fn of [async()=>Response.json({value:[], "odata.nextLink":"hidden"}),
    async()=>Response.json({value:[],junk:"x".repeat(1048576)}),
    async()=>{throw new Error("synthetic-secret")}, async()=>new Response("",{status:302})]) {
    const a=sample(), r=await preview(a.s,a.env,fn);
    assert.equal(r.state,"unverified");
    assert.doesNotMatch(JSON.stringify(r),/secret|hidden/);
  }
  const a=sample();
  const r=await preview(a.s,a.env,(u,o)=>{
    if(a.calls.length===6) a.invoice.DataVersion="v2";
    return a.fake(u,o);
  });
  assert.equal(r.state,"unverified");
  assert.ok(a.calls.length<=64);
});
test("перерасход и дубли отгрузок не доходят до транспорта", async () => {
  for (const change of [a=>a.s.deliveries[1].items[0].qty++, a=>a.s.deliveries[1].id="delivery1"]) {
    const a=sample(); change(a); await assert.rejects(a.run); assert.equal(a.calls.length,0);
  }
});
