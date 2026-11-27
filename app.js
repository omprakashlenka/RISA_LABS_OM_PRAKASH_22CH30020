/* Event handling, forms and start up. */
(function (root) {
  const GC = root.GC;
  const { engine: E, model: M, rules: R, store: S, ai: A, ui: UI, charts: C, chat: K } = GC;
  const { esc, opt, field, day } = Object.assign({}, UI);
  const val = el => el.value;
  const num = (v, d) => v === '' || v == null || !isFinite(Number(v)) ? d : Number(v);
  const clone = o => JSON.parse(JSON.stringify(o));
  const camps = () => S.ws().tables.campaigns || [];
  const camp = id => camps().find(c => c.campaign_id === id);

  /* the plan is anchored on the current 2025 workspace, falling back to the original if edits make it unusable */
  GC.refreshBaseline = function () {
    const sig = JSON.stringify([S.overlays.actuals2025.edits, S.overlays.actuals2025.adds, S.overlays.actuals2025.deletes]);
    if (GC._baseSig === sig) return;
    const make = ov => M.baseline(E.metrics(E.build(S.datasets.actuals2025, ov), '2025-04-20'));
    try { const b = make(S.overlays.actuals2025); const t = M.compute(M.DRIVERS.base, b).totals.visitors; if (!isFinite(t)) throw new Error('baseline unusable'); GC.baseline = b; }
    catch (e) { console.warn('2025 edits break the planning baseline; using original data', e); GC.baseline = make(null); }
    GC._baseSig = sig;
  };

  function download(filename, text, type) {
    (async () => {
      try {
        if (root.claude && root.claude.use) { const d = await root.claude.use('downloads'); if (d) { await d.save({ filename, data: text }); return; } }
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      } catch (e) { if (!e || e.code !== 'cancelled') UI.toast('Download was not possible here: ' + (e.message || e.code || e), 'bad'); }
    })();
  }
  const csvCell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const asJson = ws => JSON.stringify({ meta: ws.meta, tables: Object.fromEntries(Object.entries(ws.tables).map(([k, rows]) => { const cols = Array.from(new Set(rows.flatMap(r => Object.keys(r)))); return [k, { cols: cols.length ? cols : [E.ID[k]], rows: rows.map(r => cols.map(c => r[c] ?? null)) }]; })), dictionary: ws.dictionary });

  /* ---------- forms ---------- */
  function taskModal(prefill, id) {
    UI.modal(id ? 'Edit task' : 'New task', UI.taskForm(prefill), form => {
      const d = Object.fromEntries(new FormData(form)); d.title = d.title.trim(); if (!d.title) return false;
      d.campaign_id = d.campaign_id || null;
      if (id) S.apply([{ op: 'set', table: 'tasks', id, fields: d }], `Edited task ${id}`);
      else { const nid = S.newId('tasks', 'TK'); S.apply([{ op: 'add', table: 'tasks', row: Object.assign({ task_id: nid, source: prefill && prefill.source || 'manual', created_at: S.asOf() + ' 12:00:00' }, d) }], `Added task: ${d.title}`); }
      UI.toast('Task saved', 'good');
    });
  }
  function decisionModal(cid, verdict, note) {
    UI.modal('Record decision', `<div class="formgrid">${field('Campaign', `<select name="campaign_id">${opt('', 'General', cid || '')}${camps().map(c => opt(c.campaign_id, c.campaign_name, cid)).join('')}</select>`)}
      ${field('Call', `<select name="verdict">${['scale', 'change', 'stop', 'wait'].map(v => opt(v, v, verdict || 'change')).join('')}</select>`)}
      ${field('Also set campaign status', `<select name="status">${opt('', 'leave as is', '')}${UI.STATUS.map(v => opt(v, v, '')).join('')}</select>`)}</div>
      ${field('Reason', `<textarea name="note" rows="3" required maxlength="500">${esc(note || '')}</textarea>`)}`, form => {
      const d = Object.fromEntries(new FormData(form)); if (!d.note.trim()) return false;
      const id = S.newId('decisions', 'DC');
      const ops = [{ op: 'add', table: 'decisions', row: { decision_id: id, decided_on: S.asOf(), campaign_id: d.campaign_id || null, verdict: d.verdict, note: d.note.trim(), decided_by: S.user } }];
      if (d.status && d.campaign_id) ops.push({ op: 'set', table: 'campaigns', id: d.campaign_id, fields: { status: d.status } });
      S.apply(ops, `Recorded ${d.verdict} decision`); UI.toast('Decision recorded', 'good');
    });
  }
  function logModal(cid) {
    const c = camp(cid), asOf = S.asOf();
    const partners = (S.ws().tables.partners || []).filter(p => p.campaign_id === cid);
    const n = (label, name) => field(label, `<input type="number" min="0" step="1" name="${name}">`);
    UI.modal('Log results: ' + c.campaign_name, `<p class="note">Enter one day of results. If that date already has a record, filled boxes replace its figures and blank boxes keep them.</p>
      <div class="formgrid three">${field('Date', `<input type="date" name="date" required value="${asOf}">`)}${n('Spend (₹)', 'marketing_spend_inr')}${n('Impressions', 'impressions')}${n('Clicks', 'clicks')}${n('Reach', 'reported_reach')}${n('Landing sessions', 'landing_page_sessions')}${n('Form starts', 'registration_starts')}</div>
      <h3>New registrations (optional)</h3><div class="formgrid three">${n('Registrations', 'regs')}${n('Of these confirmed', 'confirmed')}${partners.length ? field(c.strategy === 'squads' ? 'College' : 'Partner', `<select name="partner_id">${opt('', 'not specified', '')}${partners.map(p => opt(p.partner_id, p.partner_name, '')).join('')}</select>`) : ''}</div>
      <p class="note">Each registration creates a clearly marked manual person record, so funnel counts and verdicts update.</p>`, form => {
      const d = Object.fromEntries(new FormData(form));
      const date = d.date; if (!date) return false;
      const fields = {};
      for (const k of ['marketing_spend_inr', 'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts']) if (d[k] !== '' && d[k] != null) { const v = Number(d[k]); if (v < 0) { UI.toast('Numbers must be zero or more', 'bad'); return false; } fields[k] = v; }
      const regs = Math.floor(num(d.regs, 0)), conf = Math.floor(num(d.confirmed, 0));
      if (regs < 0 || conf < 0 || conf > regs) { UI.toast('Confirmed cannot exceed registrations', 'bad'); return false; }
      if (regs > 300) { UI.toast('Add up to 300 registrations at a time, or import a workbook', 'bad'); return false; }
      if (!Object.keys(fields).length && !regs) { UI.toast('Nothing to save', 'bad'); return false; }
      const ops = [];
      if (Object.keys(fields).length) {
        const existing = (S.ws().tables.daily || []).find(r => r.campaign_id === cid && String(r.activity_date).slice(0, 10) === date);
        if (existing) ops.push({ op: 'set', table: 'daily', id: existing.activity_id, fields });
        else ops.push({ op: 'add', table: 'daily', row: Object.assign({ activity_id: S.newId('daily', 'MAN-A'), campaign_id: cid, activity_date: date, marketing_spend_inr: 0, impressions: 0, clicks: 0, reported_reach: 0, landing_page_sessions: 0, registration_starts: 0, platform: 'manual entry' }, fields) });
      }
      if (regs) {
        const stamp = Date.now().toString(36).toUpperCase(), at = date + ' 12:00:00';
        for (let i = 0; i < regs; i++) {
          const pid = `MP${stamp}-${i + 1}`, rid = `MR${stamp}-${i + 1}`;
          ops.push({ op: 'add', table: 'people', row: { person_id: pid, person_name: `Manual entry ${i + 1}`, person_type: 'external', first_seen_at: at, first_touch_source: 'manual entry', first_campaign_id: cid, owner_id: c.owner_id || null } });
          ops.push({ op: 'add', table: 'registrations', row: { registration_id: rid, person_id: pid, campaign_id: cid, registered_at: at, partner_id: d.partner_id || null, referred_by: null } });
          ops.push({ op: 'add', table: 'history', row: { history_id: `MH${stamp}-${i + 1}`, registration_id: rid, effective_at: at, status: i < conf ? 'confirmed' : 'interested' } });
        }
      }
      S.apply(ops, `Logged results for ${c.campaign_name} on ${date}${regs ? `: ${regs} registrations, ${conf} confirmed` : ''}`);
      if (date > S.asOf()) { S.setAsOf(date); UI.toast(`Saved. The as of date moved to ${date} so the new record is counted.`, 'good'); }
      else UI.toast('Saved. Metrics and verdicts are updated.', 'good');
    });
  }
  function targetModal() {
    const m = E.metrics(S.ws(), S.asOf()), t = m.target || {}, asOf = S.asOf();
    const n = (label, name) => field(label, `<input type="number" min="0" name="${name}" value="${esc(t[name] ?? '')}">`);
    UI.modal('Edit target from ' + asOf, `<div class="formgrid">${field('Version name', `<input name="target_version" required value="Revised ${asOf}">`)}${n('Identified external people', 'identified_external_people_goal')}${n('Registrations', 'registration_goal')}${n('Verified external visitors', 'unique_external_visitors_goal')}${n('Marketing budget (₹)', 'marketing_budget_inr')}</div><p class="note">A new version takes effect on ${asOf}. Earlier versions are kept.</p>`, form => {
      const d = Object.fromEntries(new FormData(form));
      for (const k of ['identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr']) d[k] = d[k] === '' ? null : Math.max(0, Number(d[k]));
      const at = asOf + ' 00:00:00';
      const same = (S.ws().tables.targets || []).find(r => String(r.effective_at) === at);
      S.apply([same ? { op: 'set', table: 'targets', id: at, fields: d } : { op: 'add', table: 'targets', row: Object.assign({ effective_at: at }, d) }], 'Updated target');
      UI.toast('Target updated', 'good');
    });
  }
  function rowModal(id) {
    const name = UI.state.table || 'daily', idf = E.ID[name], cols = UI.columnsOf(name);
    const row = id == null ? null : (S.ws().tables[name] || []).find(r => String(r[idf]) === String(id));
    const prefix = { campaigns: 'N', daily: 'MAN-A', people: 'MAN-P', registrations: 'MAN-R', history: 'MAN-H', interactions: 'MAN-I', checkins: 'MAN-C', partners: 'MAN-PT', tasks: 'TK', decisions: 'DC' }[name];
    const fresh = row ? null : prefix ? S.newId(name, prefix) : S.asOf() + ' 00:00:00';
    const inputs = cols.map(c => field(c, `<input name="${esc(c)}" value="${esc(row ? row[c] ?? '' : c === idf ? fresh : '')}"${c === idf && row ? ' readonly' : ''}>`)).join('');
    UI.modal(`${row ? 'Edit' : 'Add'} ${name} record`, `<div class="formgrid">${inputs}</div><p class="note">Dates use YYYY-MM-DD, times YYYY-MM-DD HH:MM:SS.</p>`, form => {
      const d = Object.fromEntries(new FormData(form));
      const sample = (S.ws().tables[name] || []).slice(0, 200);
      const out = {};
      for (const c of cols) {
        let v = d[c] === undefined ? '' : d[c].trim();
        if (v === '') { out[c] = null; continue; }
        const numeric = sample.some(r => typeof r[c] === 'number') || /^(impressions|clicks|reported_reach|landing_page_sessions|registration_starts|marketing_spend_inr|budget_inr|target_registrations|target_visitors|.*_goal|holdout)/.test(c);
        if (numeric) { const n = Number(v); if (!isFinite(n)) { UI.toast(`${c} must be a number`, 'bad'); return false; } out[c] = n; continue; }
        if (/(_at|_date|_on)$/.test(c) && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(v)) { UI.toast(`${c} must look like 2027-02-01 or 2027-02-01 10:30:00`, 'bad'); return false; }
        out[c] = v;
      }
      if (out[idf] == null) { UI.toast(`${idf} is required`, 'bad'); return false; }
      if (row) { const changed = Object.fromEntries(cols.filter(c => String(out[c] ?? '') !== String(row[c] ?? '')).map(c => [c, out[c]])); if (Object.keys(changed).length) S.apply([{ op: 'set', table: name, id, fields: changed }], `Edited ${name} ${id}`); }
      else { if ((S.ws().tables[name] || []).some(r => String(r[idf]) === String(out[idf]))) { UI.toast('That ID already exists', 'bad'); return false; } S.apply([{ op: 'add', table: name, row: out }], `Added ${name} ${out[idf]}`); }
      UI.toast('Saved', 'good');
    });
  }
  function confirmModal(title, text, label, fn) { UI.modal(title, `<p>${esc(text)}</p>`, () => { fn(); }, label); }

  /* ---------- actions ---------- */
  const act = UI.actions;
  act.tab = el => { if (window.innerWidth < 900) K.open = false, K.render(); UI.go(el.dataset.tab); };
  act.asof = el => S.setAsOf(el.dataset.d);
  act['chat-open'] = () => K.open_();
  act['chat-close'] = () => { K.open = false; K.render(); };
  act['chat-toggle-settings'] = () => { K.showSettings = !K.showSettings; document.getElementById('chat-settings').dataset.built = ''; K.render(); };
  act['chat-save'] = () => { A.saveSettings({ geminiKey: document.getElementById('gem-key').value.trim(), geminiModel: document.getElementById('gem-model').value.trim() || 'gemini-3.8-flash', provider: 'gemini' }); K.showSettings = false; K.render(); UI.toast('Connection saved in this browser', 'good'); };
  act['chat-forget'] = () => { A.saveSettings({ geminiKey: '', provider: 'auto' }); document.getElementById('chat-settings').dataset.built = ''; K.render(); };
  act['chat-send'] = () => { const i = document.getElementById('chat-input'); const t = i.value; i.value = ''; K.send(t); };
  act['chat-stop'] = () => K.stop();
  act['chat-clear'] = () => K.clear();
  act['chat-suggest'] = el => { K.open_(); K.send(el.dataset.q); };
  act['prop-confirm'] = el => K.resolve(el.dataset.id, true);
  act['prop-dismiss'] = el => K.resolve(el.dataset.id, false);
  act['close-modal'] = () => UI.closeModal();
  act.undo = () => UI.toast(S.undoLast() ? 'Last change undone' : 'Nothing to undo', 'good');
  act['reset-ask'] = () => confirmModal('Restore original data', 'All edits, tasks added by you and changed settings in this workspace will be removed. You can still undo this right after.', 'Restore', () => { S.reset(); UI.toast('Original data restored', 'good'); });
  act['open-campaign'] = el => { UI.campaign = el.dataset.id; UI.state.allDays = false; if (UI.tab !== 'campaigns') UI.go('campaigns'); else UI.render(); setTimeout(() => { const h = document.querySelectorAll('#main .card')[1]; if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30); };
  act['new-campaign'] = () => UI.modal('New campaign', UI.campaignForm({ status: 'planned', planned_start_at: S.asOf() }), form => { const d = UI.readCampaign(form); if (!d.campaign_name.trim()) return false; const id = S.newId('campaigns', 'N'); UI.campaign = id; S.apply([{ op: 'add', table: 'campaigns', row: Object.assign({ campaign_id: id, created_at: S.asOf() + ' 09:00:00' }, d) }], `Created campaign ${d.campaign_name}`); UI.toast('Campaign created', 'good'); });
  act['edit-campaign'] = el => { const c = camp(el.dataset.id); UI.modal('Edit campaign', UI.campaignForm(c), form => { const d = UI.readCampaign(form); const changed = {}; for (const [k, v] of Object.entries(d)) { const old = c[k] ?? null; if (k.endsWith('_at') ? String(old || '').slice(0, 10) !== String(v || '').slice(0, 10) : String(old ?? '') !== String(v ?? '')) changed[k] = v; } if (changed.owner_name === undefined) delete changed.owner_id; if (Object.keys(changed).length) { S.apply([{ op: 'set', table: 'campaigns', id: c.campaign_id, fields: changed }], `Edited campaign ${c.campaign_name}`); UI.toast('Campaign saved', 'good'); } }); };
  act['log-results'] = el => logModal(el.dataset.id);
  act['toggle-days'] = () => { UI.state.allDays = !UI.state.allDays; UI.render(); };
  act['del-daily'] = el => confirmModal('Delete daily record', `Remove record ${el.dataset.id}? You can undo it afterwards.`, 'Delete', () => S.apply([{ op: 'remove', table: 'daily', id: el.dataset.id }], `Deleted daily record ${el.dataset.id}`));
  act['add-partner'] = el => { const c = camp(el.dataset.id), type = c.strategy === 'captains' ? 'captain' : 'college'; UI.modal('Add ' + type, `<div class="formgrid">${field('Name', '<input name="partner_name" required>')}${field('Joined on', `<input type="date" name="signed_on" required value="${S.asOf()}">`)}</div>`, form => { const d = Object.fromEntries(new FormData(form)); const id = S.newId('partners', 'PT'); S.apply([{ op: 'add', table: 'partners', row: { partner_id: id, partner_type: type, partner_name: d.partner_name, campaign_id: c.campaign_id, signed_on: d.signed_on, status: 'active' } }], `Added ${type} ${d.partner_name}`); }); };
  act['new-task'] = el => taskModal({ campaign_id: el.dataset.id || UI.filter.campaign || '' });
  act['edit-task'] = el => { const t = (S.ws().tables.tasks || []).find(x => x.task_id === el.dataset.id); taskModal(t, t.task_id); };
  act['del-task'] = el => confirmModal('Delete task', 'Remove this task? You can undo it afterwards.', 'Delete', () => S.apply([{ op: 'remove', table: 'tasks', id: el.dataset.id }], `Deleted task ${el.dataset.id}`));
  act['task-from-verdict'] = el => { const v = R.evaluate(S.ws(), S.asOf(), S.overlay().settings.rules).find(x => x.campaign_id === el.dataset.id); if (v) taskModal(Object.assign({ status: 'todo', source: 'decision rule' }, v.task)); };
  act['record-decision'] = el => { const v = el.dataset.id ? R.evaluate(S.ws(), S.asOf(), S.overlay().settings.rules).find(x => x.campaign_id === el.dataset.id) : null; decisionModal(el.dataset.id, el.dataset.verdict, v ? v.reason : ''); };
  act['edit-target'] = targetModal;
  act['rules-reset'] = () => S.apply([{ op: 'setting', key: 'rules', value: undefined }], 'Reset decision thresholds');
  act['priority-reset'] = () => S.apply([{ op: 'setting', key: 'priority', value: undefined }], 'Reset prioritisation inputs');
  act['drivers-reset'] = () => S.apply([{ op: 'setting', key: 'drivers', value: undefined }], 'Reset plan drivers');
  act['sim-reset'] = () => { UI.state.sim = null; UI.render(); };
  act['sim-observed'] = () => { const s = UI.state.sim || (UI.state.sim = UI.simDefaults()); for (const o of UI.observedCosts()) if (o.multiplier) s.cost[o.key] = o.multiplier; UI.state.showObs = true; UI.render(); UI.toast('Observed cost multipliers applied to the simulator', 'good'); };
  act['sim-apply'] = () => { const res = UI.runSim(); const list = camps().filter(c => c.strategy && res.allocation.some(a => a.key === c.strategy)); const ops = list.map(c => ({ op: 'set', table: 'campaigns', id: c.campaign_id, fields: { budget_inr: Math.round(res.allocation.find(a => a.key === c.strategy).spend / 100) * 100 } })); confirmModal('Apply budgets', 'Set campaign budgets to: ' + list.map((c, i) => `${c.campaign_name} ₹${ops[i].fields.budget_inr.toLocaleString('en-IN')}`).join('; ') + '. Targets are left unchanged.', 'Apply', () => { S.apply(ops, 'Applied simulated budget allocation'); UI.toast('Campaign budgets updated', 'good'); }); };
  act.scn = el => { UI.state.scn = el.dataset.scn; UI.render(); };
  act['table-page'] = el => { UI.state.page = Math.max(0, (UI.state.page || 0) + Number(el.dataset.d)); UI.render(); };
  act['row-edit'] = el => rowModal(el.dataset.id);
  act['row-add'] = () => rowModal(null);
  act['row-delete'] = el => S.apply([{ op: 'remove', table: UI.state.table || 'daily', id: el.dataset.id }], 'Deleted a record');
  act['export-json'] = () => download(`campusfest_${S.wsId}_current.json`, asJson(S.ws()), 'application/json');
  act['export-original'] = () => download(`campusfest_${S.wsId}_original.json`, asJson(S.original()), 'application/json');
  act['export-csv'] = () => { const name = UI.state.table || 'daily', cols = UI.columnsOf(name), rows = S.ws().tables[name] || []; download(`${name}.csv`, [cols.join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\n'), 'text/csv'); };

  /* ---------- changes ---------- */
  const ch = UI.changes;
  ch.workspace = el => { UI.campaign = null; UI.state = {}; UI.filter = {}; K.stop(); S.setWorkspace(el.value); };
  ch.asof = el => { if (el.value) S.setAsOf(el.value); };
  ch.daily = el => { const v = Number(el.value); if (el.value === '' || !isFinite(v) || (v < 0 && el.dataset.col !== 'marketing_spend_inr')) { UI.toast('Enter a number of zero or more', 'bad'); UI.render(); return; } S.apply([{ op: 'set', table: 'daily', id: el.dataset.id, fields: { [el.dataset.col]: v } }], `Edited daily ${el.dataset.col.replace(/_/g, ' ')}`); };
  ch['seg-field'] = el => { UI.state.segField = el.value; UI.render(); };
  ch['seg-status'] = el => { UI.state.segStatus = el.value; UI.render(); };
  ch['compare-days'] = el => { UI.state.days = Number(el.value); UI.render(); };
  ch.rule = el => { const v = Number(el.value); if (el.value === '' || !isFinite(v) || v < 0) { UI.render(); return; } const rules = clone(S.overlay().settings.rules || {}); (rules[el.dataset.key] = rules[el.dataset.key] || {})[el.dataset.col] = v; const c = Object.assign({}, R.DEFAULTS[el.dataset.key], rules[el.dataset.key]); const bad = c.direction === 'higher' ? c.stop > c.scale : c.stop < c.scale; if (bad) { UI.toast(c.direction === 'higher' ? 'The stop line must not sit above the scale line' : 'The stop line must not sit below the scale line', 'bad'); UI.render(); return; } S.apply([{ op: 'setting', key: 'rules', value: rules }], `Changed ${el.dataset.key} ${el.dataset.col} to ${v}`); };
  const sim = () => UI.state.sim || (UI.state.sim = UI.simDefaults());
  ch.sim = el => { sim()[el.dataset.key] = el.value === '' ? '' : Math.max(0, Number(el.value)); UI.render(); };
  const toggle = (list, k, on) => on ? Array.from(new Set(list.concat(k))) : list.filter(x => x !== k);
  ch['sim-off'] = el => { sim().disabled = toggle(sim().disabled, el.dataset.key, el.checked); UI.render(); };
  ch['sim-unlock'] = el => { sim().unlocked = toggle(sim().unlocked, el.dataset.key, el.checked); UI.render(); };
  ch['sim-cost'] = el => { sim().cost[el.dataset.key] = Math.max(0.1, num(el.value, 1)); UI.render(); };
  ch['sim-volume'] = el => { sim().volume[el.dataset.key] = Math.max(0, num(el.value, 1)); UI.render(); };
  ch.priority = el => { const p = clone(S.overlay().settings.priority || M.PRIORITY_INPUTS); let v = num(el.value, null); if (v == null) { UI.render(); return; } v = el.dataset.col === 'confidence' ? Math.min(1, Math.max(0, v)) : Math.max(0, v); p[el.dataset.key][el.dataset.col] = v; S.apply([{ op: 'setting', key: 'priority', value: p }], `Changed ${el.dataset.key} ${el.dataset.col} to ${v}`); };
  ch.driver = el => { const [s, path] = el.dataset.key.split('|'); let v = num(el.value, null); if (v == null || v < 0) { UI.render(); return; } if (/(overlap|regToVisit|lift|ratio)$/.test(path) && v > 1) { UI.toast('Shares are entered between 0 and 1', 'bad'); UI.render(); return; } const d = clone(S.overlay().settings.drivers || M.DRIVERS); const ks = path.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], d[s])[last] = v; S.apply([{ op: 'setting', key: 'drivers', value: d }], `Changed ${s} ${path} to ${v}`); };
  ch['filter-owner'] = el => { UI.filter.owner = el.value; UI.render(); };
  ch['filter-campaign'] = el => { UI.filter.campaign = el.value; UI.render(); };
  ch['task-status'] = el => S.apply([{ op: 'set', table: 'tasks', id: el.dataset.id, fields: { status: el.value } }], `Moved task ${el.dataset.id} to ${el.value}`);
  ch.table = el => { UI.state.table = el.value; UI.state.page = 0; UI.render(); };
  ch.search = el => { UI.state.search = el.value; UI.state.page = 0; UI.render(); };
  ch.import = async el => { const f = el.files && el.files[0]; if (!f) return; UI.toast('Reading ' + f.name + '…'); try { const ds = await UI.readImport(f); E.build(E.decode(ds), null); const probe = E.metrics(E.build(E.decode(ds), null), ds.meta.default_as_of || '2999-01-01'); if (!probe) throw new Error('No metrics'); UI.state = { table: 'daily' }; UI.campaign = null; const saved = await S.importDataset(ds); UI.toast(saved ? 'Imported. You are now in the Imported data workspace.' : 'Imported for this session only; this browser would not store it.', 'good'); } catch (e) { console.error(e); UI.toast('Import failed: ' + (e.message || e), 'bad'); } el.value = ''; };

  /* ---------- wiring ---------- */
  function wire() {
    document.addEventListener('click', ev => {
      const el = ev.target.closest('[data-act]');
      if (!el || el.disabled) return;
      if (el.tagName === 'TR' && ev.target.closest('input,button,select,a')) return;
      const fn = act[el.dataset.act]; if (!fn) return;
      ev.preventDefault();
      try { fn(el, ev); } catch (e) { console.error(e); UI.toast('That did not work: ' + e.message, 'bad'); }
    });
    document.addEventListener('change', ev => { const el = ev.target.closest('[data-change]'); if (!el) return; const fn = ch[el.dataset.change]; if (fn) try { fn(el); } catch (e) { console.error(e); UI.toast('That did not work: ' + e.message, 'bad'); } });
    document.addEventListener('submit', ev => {
      ev.preventDefault();
      if (ev.target.id === 'modal-form') { const fn = UI._modalSubmit; if (!fn) return; try { if (fn(ev.target) !== false) UI.closeModal(); } catch (e) { console.error(e); UI.toast('Could not save: ' + e.message, 'bad'); } }
      if (ev.target.id === 'chat-form' && !K.busy) act['chat-send']();
    });
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') { if (document.getElementById('modal').classList.contains('open')) UI.closeModal(); else if (K.open) act['chat-close'](); }
      if (ev.key === 'Enter' && ev.target.matches('tr[data-act]')) ev.target.click();
      if (ev.key === 'Enter' && !ev.shiftKey && ev.target.id === 'chat-input' && !ev.isComposing) { ev.preventDefault(); if (!K.busy) act['chat-send'](); }
    });
    const tip = document.getElementById('tip');
    const move = ev => { const el = ev.target.closest && ev.target.closest('[data-tip]'); if (!el) { tip.style.display = 'none'; return; } tip.textContent = el.getAttribute('data-tip'); tip.style.display = 'block'; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(4, Math.min(ev.clientX + 12, window.innerWidth - w - 4)) + 'px'; tip.style.top = Math.max(4, ev.clientY + h + 18 > window.innerHeight ? ev.clientY - h - 10 : ev.clientY + 14) + 'px'; };
    document.addEventListener('pointermove', move); document.addEventListener('pointerdown', move);
    window.addEventListener('scroll', () => (tip.style.display = 'none'), true);
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => UI.render(), 150); });
    window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (UI.views[t] && t !== UI.tab) { UI.tab = t; UI.render(); } });
  }

  GC.start = async function () {
    try {
      const read = id => JSON.parse(document.getElementById(id).textContent);
      await S.init([read('data-2025'), read('data-2027')]);
      GC.refreshBaseline();
      const t = location.hash.slice(1); if (UI.views[t]) UI.tab = t;
      wire();
      S.on(kind => { if (kind === 'status') { document.getElementById('save-state').textContent = S.saveState; return; } GC.refreshBaseline(); UI.render(); K.render(); });
      UI.render();
      S.connect();
      A.detect().then(() => K.render()).catch(e => console.warn(e));
    } catch (e) {
      console.error(e);
      document.getElementById('main').innerHTML = `<section class="card"><h2>The app could not start</h2><p>${String(e.message || e).replace(/</g, '&lt;')}</p></section>`;
    }
  };
  if (typeof document !== 'undefined') GC.start();
})(typeof globalThis !== 'undefined' ? globalThis : this);
