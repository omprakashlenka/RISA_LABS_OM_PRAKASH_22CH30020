/* State and persistence. Original data is immutable; every edit lives in an overlay that is saved
 * to the artifact database (when available) and to this browser. */
(function (root) {
  const GC = root.GC;
  const E = GC.engine;
  const LS = 'cfgc.v1.';
  const S = { datasets: {}, built: {}, overlays: {}, undo: {}, listeners: [], wsId: 'pilot2027', db: null, uid: null, saveState: 'Saving in this browser', user: 'Om Prakash Lenka' };
  const copy = o => JSON.parse(JSON.stringify(o));
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(LS + k)); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  S.lsGet = lsGet; S.lsSet = lsSet;

  const blank = () => ({ edits: {}, adds: {}, deletes: {}, log: [], settings: {}, asOf: null, updatedAt: 0, seq: 0 });

  S.init = async function (datasets) {
    for (const d of datasets) { S.datasets[d.meta.workspace] = E.decode(d); S.overlays[d.meta.workspace] = Object.assign(blank(), lsGet('ov.' + d.meta.workspace) || {}); }
    const imported = await idbGet('imported').catch(() => null);
    if (imported) { S.datasets.imported = E.decode(imported); S.overlays.imported = Object.assign(blank(), lsGet('ov.imported') || {}); }
    const pref = lsGet('pref') || {};
    if (pref.wsId && S.datasets[pref.wsId]) S.wsId = pref.wsId;
  };

  /* database sync runs after first paint; the page works without it */
  S.connect = async function () {
    if (!root.claude || !root.claude.use) return;
    try {
      const [db, user] = await Promise.all([root.claude.use('db'), root.claude.use('user')]);
      if (!db || !user) return;
      const uid = await user.id();
      if (!uid) return;
      S.db = db; S.uid = uid;
      let changed = false;
      for (const id of Object.keys(S.datasets)) {
        if (id === 'imported') continue;
        try {
          const snap = await db.doc(`data/users/${uid}/ws_${id}`).get();
          const data = snap && (typeof snap.data === 'function' ? snap.data() : snap.data);
          if (data && data.json) { const remote = JSON.parse(data.json); if ((remote.updatedAt || 0) > (S.overlays[id].updatedAt || 0)) { S.overlays[id] = Object.assign(blank(), remote); delete S.built[id]; lsSet('ov.' + id, remote); changed = true; } }
        } catch (e) { console.warn('database read failed', e); }
      }
      S.saveState = 'Saving to your private artifact database and this browser';
      S.emit(changed ? 'data' : 'status');
    } catch (e) { console.warn('database unavailable', e); }
  };

  let writing = false, pending = new Set(), timer = null;
  async function flush() {
    if (writing || !S.db) return;
    writing = true;
    while (pending.size) {
      const id = pending.values().next().value; pending.delete(id);
      try {
        const json = JSON.stringify(S.overlays[id]);
        if (json.length > 230000) { S.saveState = 'Changes are too large for the database; saved in this browser'; continue; }
        await S.db.doc(`data/users/${S.uid}/ws_${id}`).set({ json, updatedAt: S.overlays[id].updatedAt });
        S.saveState = 'Saved to your private artifact database and this browser';
      } catch (e) { S.saveState = 'Saved in this browser (database write not allowed for this viewer)'; }
      S.emit('status');
    }
    writing = false;
  }
  S.persist = function (id) {
    id = id || S.wsId;
    const o = S.overlays[id]; o.updatedAt = Date.now();
    const ok = lsSet('ov.' + id, o);
    if (!S.db) S.saveState = ok ? 'Saved in this browser' : 'This browser blocks storage: changes last until you close the page';
    if (id !== 'imported' && S.db) { pending.add(id); clearTimeout(timer); timer = setTimeout(flush, 500); }
  };

  S.on = fn => S.listeners.push(fn);
  S.emit = kind => S.listeners.forEach(f => f(kind));

  S.overlay = () => S.overlays[S.wsId];
  S.ws = function () {
    if (!S.built[S.wsId]) S.built[S.wsId] = E.build(S.datasets[S.wsId], S.overlays[S.wsId]);
    return S.built[S.wsId];
  };
  S.original = () => E.build(S.datasets[S.wsId], null);
  S.asOf = function () {
    const o = S.overlay(), m = S.datasets[S.wsId].meta;
    return o.asOf || m.default_as_of || String(S.ws().event.history_end).slice(0, 10);
  };
  S.setAsOf = function (d) { S.overlay().asOf = d; S.persist(); S.emit('data'); };
  S.setWorkspace = function (id) { S.wsId = id; lsSet('pref', { wsId: id }); S.emit('data'); };

  const rowNow = (table, id) => (S.ws().tables[table] || []).find(r => String(r[E.ID[table]]) === String(id));

  /* ops: [{op:'set', table, id, fields}, {op:'add', table, row}, {op:'remove', table, id}, {op:'setting', key, value}] */
  S.apply = function (ops, description, by) {
    const o = S.overlay();
    const before = copy({ edits: o.edits, adds: o.adds, deletes: o.deletes, settings: o.settings });
    const details = [];
    for (const op of ops) {
      if (op.op === 'setting') { o.settings[op.key] = op.value; details.push(`setting ${op.key}`); continue; }
      const idf = E.ID[op.table];
      const adds = o.adds[op.table] || (o.adds[op.table] = []);
      if (op.op === 'add') { adds.push(copy(op.row)); o.deletes[op.table] = (o.deletes[op.table] || []).filter(x => x !== String(op.row[idf])); details.push(`added ${op.table} ${op.row[idf]}`); }
      else if (op.op === 'set') {
        const prev = rowNow(op.table, op.id) || {};
        const hit = adds.filter(r => String(r[idf]) === String(op.id));
        if (hit.length) hit.forEach(r => Object.assign(r, op.fields));
        else { const t = o.edits[op.table] || (o.edits[op.table] = {}); t[String(op.id)] = Object.assign({}, t[String(op.id)], op.fields); }
        details.push(`${op.table} ${op.id}: ` + Object.entries(op.fields).map(([k, v]) => `${k} ${prev[k] ?? 'empty'} → ${v ?? 'empty'}`).join(', '));
      } else if (op.op === 'remove') {
        const wasAdded = adds.some(r => String(r[idf]) === String(op.id));
        o.adds[op.table] = adds.filter(r => String(r[idf]) !== String(op.id));
        if (!wasAdded) (o.deletes[op.table] || (o.deletes[op.table] = [])).push(String(op.id));
        if (o.edits[op.table]) delete o.edits[op.table][String(op.id)];
        details.push(`removed ${op.table} ${op.id}`);
      }
      delete S.built[S.wsId];
    }
    delete S.built[S.wsId];
    o.seq = (o.seq || 0) + 1;
    o.log.unshift({ n: o.seq, at: new Date().toISOString().slice(0, 19).replace('T', ' '), by: by || S.user, what: description || details[0], details: details.slice(0, 6), count: details.length });
    o.log = o.log.slice(0, 150);
    const u = S.undo[S.wsId] || (S.undo[S.wsId] = []); u.push(before); if (u.length > 25) u.shift();
    S.persist(); S.emit('data');
  };
  S.canUndo = () => !!(S.undo[S.wsId] || []).length;
  S.undoLast = function () {
    const u = S.undo[S.wsId]; if (!u || !u.length) return false;
    const o = S.overlay(); Object.assign(o, u.pop());
    const last = o.log.shift(); o.log.unshift({ n: ++o.seq, at: new Date().toISOString().slice(0, 19).replace('T', ' '), by: S.user, what: 'Undid: ' + (last ? last.what : 'last change'), details: [], count: 1 });
    delete S.built[S.wsId]; S.persist(); S.emit('data'); return true;
  };
  S.reset = function () {
    const o = S.overlay(), seq = o.seq || 0;
    const u = S.undo[S.wsId] || (S.undo[S.wsId] = []); u.push(copy({ edits: o.edits, adds: o.adds, deletes: o.deletes, settings: o.settings }));
    S.overlays[S.wsId] = Object.assign(blank(), { seq: seq + 1, log: [{ n: seq + 1, at: new Date().toISOString().slice(0, 19).replace('T', ' '), by: S.user, what: 'Restored the original data', details: [], count: 1 }] });
    delete S.built[S.wsId]; S.persist(); S.emit('data');
  };
  S.newId = function (table, prefix) {
    const idf = E.ID[table], have = new Set((S.ws().tables[table] || []).map(r => String(r[idf])));
    let n = (S.ws().tables[table] || []).length + 1, id;
    do { id = prefix + String(n++).padStart(3, '0'); } while (have.has(id));
    return id;
  };

  /* imported datasets are large, so they live in IndexedDB */
  function idb() { return new Promise((res, rej) => { const r = indexedDB.open('cfgc', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function idbGet(k) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function idbSet(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
  S.importDataset = async function (dataset) {
    S.datasets.imported = E.decode(dataset); S.overlays.imported = blank(); delete S.built.imported;
    let saved = true; try { await idbSet('imported', dataset); } catch (e) { saved = false; }
    lsSet('ov.imported', S.overlays.imported); S.wsId = 'imported'; S.emit('data'); return saved;
  };

  GC.store = S;
})(typeof globalThis !== 'undefined' ? globalThis : this);
