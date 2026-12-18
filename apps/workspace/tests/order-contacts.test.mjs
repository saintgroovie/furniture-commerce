import { test } from "node:test";
import assert from "node:assert/strict";
import { projectLive } from "../src/server/live-projection.mjs";
import { mayReadContacts } from "../src/server/order-contacts.mjs";
import { triageCounts, triage, requestTime, matchesTriage, todayGroups } from "../src/premium/model.mjs";

const pages = ["requests","orders","people"];
const loaded = n => ({ok:true,total:n,count:n,truncated:false});
const mock = {
  shipping: {orders:[
    {id:"other",shipping_address:{phone:"wrong"}},
    {id:"a",shipping_address:{phone:"test-phone",address_1:"test-address",city:"sample",first_name:"Alpha"},sales_channel:{name:"TestChannel"}},
  ]},
  orders: {orders:[{id:"a",status:"pending",created_at:"2026-01-03T22:04:59Z",phone:"secondary",items:[{title:"Table",variant_title:"Blue",unit_price:0,quantity:1}]},{id:"b",status:"pending"}]},
  people: {leads:[{id:"lead",phone:"lead-phone",source:"bespoke"}]},
  requests: {bespoke_requests:[{id:"request",lead_id:"lead",status:"new"}]},
};
const states = {shipping:loaded(2),orders:loaded(2),requests:loaded(1),records:loaded(0),processes:loaded(0)};
const project=(access,sources=mock,s=states)=>projectLive(sources,{email:"test@example.test"},s,{}, {access});
for (const role of ["god","seller","director"]) test("Order ID match and lead ID match "+role,()=>{
  const data=project({role,pages});
  const [a,b]=data.orders;
  assert.equal(a.phone,"test-phone");
  assert.equal(a.address,"sample, test-address");
  assert.equal(a.source,"TestChannel");
  assert.equal(a.lines[0].price,"0");
  assert.equal(a.lines[0].variantTitle,"Blue");
  assert.equal(requestTime(a.createdAt),"04.01.2026, 01:04 МСК");
  assert.equal(b.phone,"");
  assert.equal(b.contactUnavailable,true);
  assert.equal(data.requests[0].phone,"lead-phone");
  assert.ok(!JSON.stringify(data).includes("wrong"));
});
for(const role of ["accountant","production","unknown",undefined]) test("Deny shipping and lead details "+role,()=>{
  const access=role ? {role,pages}:undefined;
  assert.ok(!mayReadContacts(access));
  assert.doesNotMatch(JSON.stringify(project(access)),/test-phone|secondary|test-address|lead-phone|Alpha|TestChannel/);
});
test("Missing rights, unavailable contacts, duplicate id",()=>{
  assert.ok(!mayReadContacts({role:"seller",pages:["orders"]}));
  assert.ok(!mayReadContacts({role:"god",pages:"orders people"}));
  const access={role:"seller",pages};
  for (const data of [project(access,mock,{...states,shipping:{ok:false}}),
    project(access,{...mock,shipping:{orders:[...mock.shipping.orders,mock.shipping.orders[1]]}})]) {
    assert.equal(data.orders[0].phone,"secondary");
    assert.equal(data.orders[0].address,"");
  }
});
test("Counts after assignment and real status changes",()=>{
  const data=project({role:"director",pages});
  const counts=()=>triageCounts(data,"orders");
  assert.deepEqual(counts(),{fresh:2,pending:2});
  data.orders[0].assigneeId="seller";
  assert.deepEqual(counts(),{fresh:1,pending:2});
  data.orders[0].stageCode="confirmed";
  assert.deepEqual(counts(),{fresh:1,pending:1});
  data.orders[1].draft=true;
  assert.deepEqual(counts(),{fresh:0,pending:0});
  assert.deepEqual(triageCounts(data,"requests"),{fresh:1,pending:1});
  data.requests[0].assigneeId="seller";
  assert.deepEqual(triageCounts(data,"requests"),{fresh:0,pending:1});
  data.requests[0].status="contacted";
  assert.deepEqual(triageCounts(data,"requests"),{fresh:0,pending:0});
  for(const status of ["canceled","archived","completed","draft","closed"])
    assert.equal(triage("orders",{status,stageCode:"new"}),null);
  assert.equal(triage("orders",{status:"pending",stageCode:"canceled"}),null);
  assert.equal(triage("orders",{status:"pending",stageCode:"needs_confirmation"}),"pending");
});
test("Incomplete, duplicate, hidden and assigned-only sources",()=>{
  const access={role:"production",pages:["orders"]};
  const assigned={...states,orders:{...states.orders,completeness:"assigned"}};
  const active={active:true,workVersion:1};
  const workload=(sale, snapshot=assigned, sales=true)=>projectLive({
    orders:{orders:mock.orders.orders.map(({id,status})=>({id,status,sale}))}
  },{email:"worker@example.test"},snapshot,{}, {access,sales});
  const data=workload({...active,sellerId:"private-seller",amount:"private-price"});
  assert.doesNotMatch(JSON.stringify(data),/private-seller|private-price/);
  for(const row of data.orders) {
    assert.equal(row.assignee,"Вы");
    assert.equal(row.assigneeId,"");
    assert.equal(row.assignmentKnown,true);
  }
  for (const absent of [project(access),workload(active,states),workload(null),
      workload({...active,active:false}),workload({active:true}),workload({...active,workVersion:0}),
      workload({...active,workVersion:1.5}),workload(active,assigned,false)]) {
    assert.equal(absent.orders[0].assignmentKnown,false);
    assert.equal(absent.orders[0].assignee,"Нет данных");
    assert.deepEqual(triageCounts(absent,"orders"),{unknown:true});
  }
  assert.equal(triageCounts(data,"requests"),null);
  assert.deepEqual(triageCounts(data,"orders"),{fresh:2,pending:2});
  for(const key of ["processes","records","orders"])
    for(const delta of [{ok:false},{truncated:true},{total:20}])
      assert.deepEqual(triageCounts({...data,sourceStates:{...assigned,[key]:{...assigned[key],...delta}}},"orders"),{unknown:true});
  assert.deepEqual(triageCounts({...data,orders:[data.orders[0],data.orders[0]]},"orders"),{unknown:true});
});

test("Unknown assignment never appears as new or unassigned",()=>{
  const data=project({role:"seller",pages},mock,{...states,records:{ok:false}});
  const groups=todayGroups(data);
  for(const kind of ["orders","requests"]) {
    const item=data[kind][0];
    assert.equal(item.assignmentKnown,false);
    assert.equal(triage(kind,item),"unknown");
    assert.deepEqual(triageCounts(data,kind),{unknown:true});
    for(const filter of ["fresh","pendingTriage"]) assert.equal(matchesTriage(kind,item,filter),false);
    const entries=groups.filter(g=>g.items.some(r=>r.id===item.id));
    assert.equal(entries.length,1);
    assert.match(entries[0].title+" "+entries[0].items[0].sub,/Назначение.*не загружено/);
    const known={...item,assignmentKnown:true};
    assert.equal(matchesTriage(kind,known,"fresh"),true);
    assert.equal(matchesTriage(kind,{...known,assigneeId:"staff"},"fresh"),false);
    assert.equal(matchesTriage(kind,{...known,assigneeId:"staff"},"pendingTriage"),true);
  }
});
