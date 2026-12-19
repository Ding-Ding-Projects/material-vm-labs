'use strict';
// Queue it instead of making you wait. An action that would be greyed out because another job holds
// the same thing (a machine being reset, stopped or created) is queued instead: it names the job it
// waits for, keeps its place in line, and starts by itself when that job ends. Risky actions ask for
// their confirmation when they are queued, never later.
//
// If the job it waits for fails, the queued action pauses with Try again (run the failed job again,
// then wait for it), Run now and Cancel. The queue is kept in local storage; after a restart a waiting
// action comes back paused, because the job it waited for ended when the app closed. Nothing ever runs
// behind your back after a restart.
//
// const q = MVLQueue.create({ storageKey, storage, resolve(action) -> () => Promise|any })
// q.add({ title, hold, blockerTitle, action, blocker })  -> item
// q.release(hold, ok)        the job holding `hold` ended; ok = it succeeded
// q.runNow(id) q.retry(id) q.cancel(id) q.list() q.forHold(hold) q.position(id) q.onChange(fn)
(function () {
  const MAX = 50;
  const clean = (x, n) => String(x == null ? '' : x).slice(0, n);
  const cleanAction = (a) => (a && typeof a === 'object' ? { op: clean(a.op, 40), name: clean(a.name, 64) } : null);

  function create(o) {
    o = o || {};
    const storage = o.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const key = o.storageKey || 'mvl.queue';
    const resolve = typeof o.resolve === 'function' ? o.resolve : () => null;
    const listeners = new Set();
    let seq = 0;
    let items = load();

    function load() {
      let raw = null;
      try { raw = storage ? JSON.parse(storage.getItem(key) || 'null') : null; } catch { raw = null; }
      if (!Array.isArray(raw)) return [];
      return raw.slice(0, MAX).filter((x) => x && typeof x.id === 'string' && x.action).map((x) => ({
        id: clean(x.id, 40), title: clean(x.title, 200), hold: clean(x.hold, 64), blockerTitle: clean(x.blockerTitle, 200),
        action: cleanAction(x.action), blocker: cleanAction(x.blocker), at: Number(x.at) || Date.now(),
        // A job that was waiting when the app closed never runs by itself after a restart.
        state: 'paused', reason: x.state === 'paused' && x.reason ? clean(x.reason, 300) : 'The app closed before the job it waited for ended.'
      }));
    }
    function save() {
      try { if (storage) storage.setItem(key, JSON.stringify(items.map(({ id, title, hold, blockerTitle, action, blocker, at, state, reason }) => ({ id, title, hold, blockerTitle, action, blocker, at, state, reason })))); } catch { /* storage unavailable: the queue lasts for this session */ }
    }
    function changed() { save(); for (const f of listeners) { try { f(list()); } catch { /* a listener never breaks the queue */ } } }
    const list = () => items.map((x) => Object.assign({}, x));
    const find = (id) => items.find((x) => x.id === id);

    function add(p) {
      if (!p || !p.action || !p.hold) throw new Error('A queued action needs what it does and what it waits for.');
      if (items.length >= MAX) throw new Error('The queue is full. Cancel a waiting action first.');
      const item = {
        id: 'q' + Date.now().toString(36) + '-' + (++seq), title: clean(p.title, 200), hold: clean(p.hold, 64),
        blockerTitle: clean(p.blockerTitle, 200), action: cleanAction(p.action), blocker: cleanAction(p.blocker),
        at: Date.now(), state: 'waiting', reason: ''
      };
      items.push(item); changed();
      return Object.assign({}, item);
    }
    function start(item) {
      const run = resolve(item.action);
      items = items.filter((x) => x !== item); changed();
      if (typeof run === 'function') { try { return Promise.resolve(run()); } catch (e) { return Promise.reject(e); } }
      return Promise.resolve(null);
    }
    // The job holding `hold` ended. On success the first waiting action for it starts (it takes the hold
    // itself, so the next one keeps waiting for it). On failure every action waiting for it pauses.
    function release(hold, ok) {
      const waiting = items.filter((x) => x.hold === hold && x.state === 'waiting');
      if (!waiting.length) return null;
      if (!ok) {
        for (const x of waiting) { x.state = 'paused'; x.reason = (x.blockerTitle || 'The job it waited for') + ' did not finish, so this did not run.'; }
        changed();
        return null;
      }
      const next = waiting[0];
      const nextBlocker = next.title;
      for (const x of waiting.slice(1)) x.blockerTitle = nextBlocker;
      return start(next);
    }
    function runNow(id) { const x = find(id); return x ? start(x) : null; }
    function cancel(id) { const before = items.length; items = items.filter((x) => x.id !== id); if (items.length !== before) changed(); return items.length !== before; }
    // Try again: run the failed job again, and wait for it once more.
    function retry(id) {
      const x = find(id); if (!x || x.state !== 'paused') return null;
      const run = x.blocker ? resolve(x.blocker) : null;
      x.state = 'waiting'; x.reason = ''; changed();
      if (typeof run === 'function') { try { return Promise.resolve(run()); } catch (e) { return Promise.reject(e); } }
      return null;
    }
    const forHold = (hold) => list().filter((x) => x.hold === hold);
    const position = (id) => { const x = find(id); return x ? items.filter((y) => y.hold === x.hold).indexOf(x) + 1 : 0; };
    return { add, release, runNow, cancel, retry, list, forHold, position, onChange: (f) => { listeners.add(f); return () => listeners.delete(f); } };
  }

  // "1st in line", "2nd in line"...
  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]) + ' in line';
  }

  const api = { create, ordinal };
  if (typeof window !== 'undefined') window.MVLQueue = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
