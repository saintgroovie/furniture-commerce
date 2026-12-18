import React, {useState} from "react";
import {useDeskCommand} from "./DeskTools.jsx";
import {Button, Field, Section} from "./ui.jsx";

function Job({data, job, refresh}) {
  const [worker, choose] = useState(job.worker_id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = useDeskCommand();
  const staff = data.staff.filter(u=>u.access?.enabled && u.access.role==="production" &&
    u.access.organizations?.includes(job.receiver) &&
    (!u.access.expiresAt || Date.parse(u.access.expiresAt)>Date.now()));
  async function submit() {
    if (busy || !worker || !window.confirm("Сменить исполнителя задания? Прежний исполнитель потеряет доступ. Продавец и ответственный за оплату сохранятся.")) return;
    setBusy(true);
    setError("");
    try {
      await send({type:"order.sale", action:"work.assign", orderId:job.order_id,
        workVersion:job.version, receiver:job.receiver, workerId:worker});
      await refresh();
    } catch(e) { setError(e.message); }
    finally {setBusy(false);}
  }
  return <div className="oral-pair">
    <Field label={`Задание № ${job.display_id} · ${job.receiver==="cluster"?"Кластер":"РОЭЛ"} · версия ${job.version}`}>
      <select value={worker} disabled={busy} onChange={e=>choose(e.target.value)}>
        {!staff.some(u=>u.id===job.worker_id) && <option value={job.worker_id}>Исполнитель недоступен</option>}
        {staff.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
    </Field>
    <Button disabled={busy || worker===job.worker_id || !staff.some(u=>u.id===worker)} onClick={submit}>Сменить исполнителя</Button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
export function WorkshopAssignments({data,refresh}) {
  if (!data.jobs?.length || !data.capabilities.sales || !["director","god"].includes(data.access?.role)) return null;
  return <Section title="Назначения в производстве">{data.jobs.map(job=>
    <Job key={job.order_id+":"+job.version} job={job} data={data} refresh={refresh}/>)}</Section>;
}
