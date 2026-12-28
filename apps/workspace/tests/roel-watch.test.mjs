import test from "node:test";
import assert from "node:assert/strict";
import { watchCard } from "../src/premium/roel-watch.mjs";

test("автосверка · открытие, пауза, отмена, поздний ответ, минута, закрытие", async()=>{
  const page=new EventTarget(), jobs=[], frames=[], timers=new Map();
  page.visibilityState="hidden";
  page.defaultView=new EventTarget();
  const clock={setTimeout(fn,ms){timers.set(fn,ms);return fn},clearTimeout(fn){timers.delete(fn)}};
  const tick=()=>new Promise(resolve=>queueMicrotask(resolve));
  const visible=state=>{page.visibilityState=state;page.dispatchEvent(new Event("visibilitychange"))};
  const close=watchCard(signal=>new Promise(resolve=>jobs.push({signal,resolve})),v=>frames.push(v),page,clock);
  await tick();assert.equal(jobs.length,0);
  visible("visible");visible("visible");assert.equal(jobs.length,1);
  visible("hidden");assert.equal(jobs[0].signal.aborted,true);
  visible("visible");jobs[1].resolve("fresh");await tick();
  jobs[0].resolve("stale");await tick();assert.equal(frames.at(-1),"fresh");
  assert.deepEqual([...timers.values()],[60000]);
  [...timers.keys()][0]();assert.equal(jobs.length,3);
  page.defaultView.dispatchEvent(new Event("pagehide"));assert.ok(jobs[2].signal.aborted);
  page.defaultView.dispatchEvent(new Event("pageshow"));assert.equal(jobs.length,4);
  close();jobs[3].resolve("late");await tick();
  assert.equal(frames.at(-1),null);
  assert.ok(jobs[3].signal.aborted);
  visible("visible");assert.equal(jobs.length,4);
  jobs[2].resolve("old");await tick();assert.equal(timers.size,0);
});
