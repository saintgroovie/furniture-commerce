// One active request per mounted card. The caller remounts on any identity change.
export function watchCard(load, show, page = document, clock = globalThis) {
  let current, timer, stopped = false, away = false;
  const active = () => !stopped && !away && page.visibilityState === "visible";
  function cancel() {
    clock.clearTimeout(timer);
    const previous = current;
    current = null;
    previous?.abort();
  }
  async function refresh() {
    if (!active() || current) return;
    clock.clearTimeout(timer);
    const job = new AbortController();
    current = job;
    show(null);
    const timeout = clock.setTimeout(() => job.abort(), 25000);
    let view;
    try {
      view = await load(job.signal);
    } catch {
      view = { error: true };
    } finally {
      clock.clearTimeout(timeout);
      if (current === job) {
        current = null;
        if (active()) {
          show(job.signal.aborted ? { error: true } : view);
          timer = clock.setTimeout(refresh, 60000);
        }
      }
    }
  }
  function change() {
    if (active()) void refresh();
    else { cancel(); show(null); }
  }
  function leave() { away = true; change(); }
  function back() { if (away) { away = false; change(); } }
  page.addEventListener("visibilitychange", change);
  page.defaultView?.addEventListener("pagehide", leave);
  page.defaultView?.addEventListener("pageshow", back);
  // Defer the first load past React's development-only mount / cleanup sequence.
  queueMicrotask(() => { if (active()) void refresh(); });
  return () => {
    stopped = true;
    cancel();
    page.removeEventListener("visibilitychange", change);
    page.defaultView?.removeEventListener("pagehide", leave);
    page.defaultView?.removeEventListener("pageshow", back);
  };
}
