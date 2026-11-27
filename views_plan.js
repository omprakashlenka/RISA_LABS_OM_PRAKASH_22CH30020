/* Plan 2027 and Data. */
(function (root) {
  const GC = root.GC;
  const { engine: E, model: M, rules: R, store: S, charts: C, ui: UI } = GC;
  const { esc, int, inr, pct, day, dm, opt, table, card, n0, NA, tile } = UI;
  const CH = ['squads', 'captains', 'referrals', 'showup', 'social', 'alwayson'];

  const DRIVER_ROWS = [
    ['Budget (₹)', 'budget'], ['Overlap between channels (share)', 'overlap'], ['Walk ins', 'walkins'],
    ['Squads: colleges signed', 'squads.colleges'], ['Squads: registrations per college', 'squads.regsPerCollege'], ['Squads: registrants who attend (share)', 'squads.regToVisit'], ['Squads: fee per college (₹)', 'squads.costPerCollege'], ['Squads: fixed cost (₹)', 'squads.fixed'],
    ['Captains: number', 'captains.captains'], ['Captains: registrations each', 'captains.regsPerCaptain'], ['Captains: registrants who attend (share)', 'captains.regToVisit'], ['Captains: pay per verified visitor (₹)', 'captains.costPerVisitor'], ['Captains: kit per captain (₹)', 'captains.costPerCaptain'],
    ['Referrals: referred per other registration', 'referrals.ratio'], ['Referrals: registrants who attend (share)', 'referrals.regToVisit'], ['Referrals: reward per verified visitor (₹)', 'referrals.costPerVisitor'],
    ['Performance social: budget (₹)', 'social.budget'], ['Performance social: cost per visitor (₹)', 'social.costPerVisitor'], ['Performance social: registrants who attend (share)', 'social.regToVisit'],
    ['Search and community: budget (₹)', 'alwayson.budget'], ['Search and community: cost per visitor (₹)', 'alwayson.costPerVisitor'], ['Search and community: registrants who attend (share)', 'alwayson.regToVisit'],
    ['Show up engine: extra attendance (share of confirmed)', 'showup.lift'], ['Show up engine: budget (₹)', 'showup.budget']
  ];
  const getp = (o, p) => p.split('.').reduce((a, k) => a[k], o);
  UI.DRIVER_PATHS = DRIVER_ROWS.map(r => r[1]);

  UI.views.plan = function () {
    if (!UI.planAllowed()) return card('2027 plan', '<p class="empty">The 2027 plan is built from final 2025 results, so it is hidden for a 2025 date before the event ended. This keeps later outcomes out of a mid campaign view. Switch to the 2027 workspace or pick a date after 13 April 2025.</p>');
    const b = GC.baseline, st = S.overlay().settings, drivers = st.drivers || M.DRIVERS;
    const scn = UI.state.scn || 'base', plan = M.compute(drivers[scn], b), base = M.compute(drivers.base, b), stretch = M.compute(drivers.stretch, b), t = plan.totals;
    const tiles = [
      tile('Verified external visitors', int(t.visitors), `${pct(t.growth, 0)} over 2025 actual of ${int(b.visitors)} · forecast`),
      tile('Registrations', int(t.registrants), `${int(t.confirmed)} confirmed`),
      tile('Budget', inr(t.budget), `${inr(t.allocated)} allocated · ${inr(t.reserve)} reserve`, t.allocated / t.budget, t.withinBudget ? '' : 'bad'),
      tile('Budget per visitor', inr(t.costPerVisitor), `2025 actual ${inr(b.spend / b.visitors)}`),
      tile('Show up', pct(t.confirmedShow), `of confirmed · 2025 actual ${pct(b.confirmedShow)}`),
      tile('Gate lanes needed', plan.capacity.lanes, `peak hour ${int(plan.capacity.peakHour)} arrivals`)
    ].join('');
    const proxyCPV = k => k === 'showup' ? null : b.proxy[k].costPerVisitor;
    const chRows = CH.map(k => { const c = plan.channels[k]; return [esc(c.name), k === 'showup' ? NA : int(c.sessions), k === 'showup' ? NA : int(c.identified), k === 'showup' ? NA : int(c.registrants), k === 'showup' ? NA : int(c.confirmed), `<b>${int(c.visitors)}</b>`, inr(c.cost), inr(c.budgetLine), c.costPerVisitor == null ? NA : inr(c.costPerVisitor), proxyCPV(k) == null ? '<span class="na">no 2025 data</span>' : inr(proxyCPV(k))]; });
    chRows.push(['Walk ins', NA, NA, NA, NA, `<b>${int(t.walkins)}</b>`, NA, NA, NA, NA]);
    chRows.push({ attrs: ' class="total"', cells: ['<b>Total</b>', int(t.sessions), int(t.identified), int(t.registrants), int(t.confirmed), `<b>${int(t.visitors)}</b>`, inr(t.cost), inr(t.allocated), inr(t.costPerVisitor), inr(b.spend / b.visitors)] });
    const funnel = [['Reported reach (not unique people)', t.reach], ['Landing sessions', t.sessions], ['Identified people', t.identified], ['Registrants', t.registrants], ['Confirmed', t.confirmed], ['Verified visitors', t.visitors]];
    const maxL = Math.log10(funnel[0][1]);
    const funnelHtml = `<div class="funnel">${funnel.map(([n, v], i) => `<div class="fr"><span class="fl">${n}</span><span class="fb"><i style="width:${100 * Math.log10(Math.max(1, v)) / maxL}%"></i></span><span class="fv">${int(v)}</span><span class="fc">${i ? pct(v / funnel[i - 1][1]) + (i === 5 ? ' (includes walk ins)' : ' of previous') : ''}</span></div>`).join('')}</div>`;
    const sens = M.sensitivity(drivers.base, b);
    const total = base.totals.confirmed, p0 = base.totals.channelVisitors / total, mde = M.mde(p0, Math.round(total), 0.3), need = M.holdout(p0, 0.04, 0.3);
    const fb = M.fallback(b);
    const camps = (S.ws().tables.campaigns || []).filter(c => c.strategy && c.target_registrations);
    const curve = (S.ws().meta.assumptions || {}).pacing_curve;
    let weekly = '';
    if (camps.length && curve) {
      const rows = camps.map(c => { const start = Math.max(1, Math.floor(E.daysBetween(E.week1(S.ws()), String(c.planned_start_at).slice(0, 10)) / 7) + 1); return [esc(c.campaign_name), ...M.weeklyTargets(c.target_registrations, curve, start).map(v => int(v))]; });
      weekly = card('Weekly cumulative registration targets by campaign', table(['Campaign', ...curve.map((_, i) => n0('W' + (i + 1)))], rows) + '<p class="note">Campaign targets spread over the weeks with the 2025 registration pattern, starting from each campaign’s start week.</p>');
    }
    const inputs = table(['Driver', n0('Base'), n0('Stretch')], DRIVER_ROWS.map(([label, path]) => [label, ...['base', 'stretch'].map(s => `<input class="cell wide" type="number" step="any" min="0" data-change="driver" data-key="${s}|${path}" data-fkey="dr-${s}-${path}" value="${getp(drivers[s], path)}" aria-label="${esc(label)} ${s}">`)]), 'edit');
    const edited = !!st.drivers;
    return `<div class="seg" role="tablist">${[['base', `Base · ${int(base.totals.visitors)}`], ['stretch', `Stretch · ${int(stretch.totals.visitors)}`]].map(([k, l]) => `<button class="${scn === k ? 'on' : ''}" data-act="scn" data-scn="${k}">${l}</button>`).join('')}</div>
      ${edited ? '<div class="callout">Drivers have been edited, so these figures differ from the submitted slides. Reset drivers to return to the plan.</div>' : ''}
      ${!t.withinBudget ? `<div class="callout bad">Budget lines exceed the budget by ${inr(-t.reserve)}.</div>` : ''}
      <div class="tiles">${tiles}</div>
      ${card('Channel build up', table(['Channel', n0('Sessions'), n0('Identified'), n0('Registrants'), n0('Confirmed'), n0('Visitors'), n0('Cost'), n0('Budget line'), n0('Per visitor'), n0('2025 per visitor')], chRows) + `<p class="note">Every figure here is a forecast. Channel ratios come from the 2025 campaigns each channel resembles; volumes are assumptions listed below. Overlap of ${pct(drivers[scn].overlap, 0)} is removed from channel results.</p>`)}
      <div class="two">${card('Funnel', funnelHtml)}${card('From 2025 actual to this plan', C.waterfall(plan.bridge.map(x => ({ label: x.key === 'alwayson' ? 'Search and community' : x.label, value: x.value, type: x.type })), { label: 'bridge from 2025 to plan' }))}</div>
      <div class="two">${card('What moves the base plan most', C.tornado(sens.map(x => ({ label: x.label, visitorsLow: x.visitorsLow, visitorsHigh: x.visitorsHigh, mid: x.mid }))) + '<p class="note">Each driver moved alone between a weak and a strong value.</p>')}
      ${card('Capacity, testing and downside', `<ul class="plain">
        <li><b>Gate.</b> ${int(plan.capacity.visits)} visits over two days, ${int(plan.capacity.peakDay)} on the peak day, ${int(plan.capacity.peakHour)} in the peak hour. At ${plan.capacity.laneRate} scans a lane per hour with a ${plan.capacity.buffer}× buffer plus one spare, plan ${plan.capacity.lanes} lanes. Venue capacity must be confirmed with the host college.</li>
        <li><b>Reminder holdout.</b> Keep 30% of confirmed people without reminders. Detecting a 4 point lift needs ${int(need.total)} confirmed (${int(need.control)} held out, ${int(need.treatment)} reminded; one sided 5% test, 80% power, held out group showing up at ${pct(p0)}). The base plan’s ${int(total)} confirmed can detect about ${(mde * 100).toFixed(1)} points.</li>
        <li><b>Downside.</b> If the college facing bets land near half, referrals halve and reminders do nothing, visitors fall to ${int(fb.ignored)}. Moving the remaining weeks back to the 2025 mix at the week 3 gate holds about ${int(fb.reverted)}. That needs about ₹${(fb.moneyNeeded / 100000).toFixed(1)} lakh, matching the ₹${(fb.moneyLeft / 100000).toFixed(1)} lakh left after the ₹60,000 pilot cap.</li></ul>`)}</div>
      ${weekly}
      ${card('Driver assumptions', inputs + '<p class="note">Change any value to see the plan recalculate. Decision tools use these base drivers for prioritisation.</p>', edited ? '<button class="mini ghost" data-act="drivers-reset">Reset drivers</button>' : '')}`;
  };

  /* ---------- data ---------- */
  const TABLES = [['campaigns', 'Campaigns'], ['targets', 'Targets'], ['daily', 'Daily marketing'], ['people', 'People'], ['registrations', 'Registrations'], ['history', 'Registration history'], ['interactions', 'Interactions'], ['checkins', 'Check ins'], ['partners', 'Partners'], ['tasks', 'Tasks'], ['decisions', 'Decisions'], ['event', 'Event']];
  const PAGE = 25;
  UI.TABLE_NAMES = TABLES;
  UI.columnsOf = function (name) {
    const ws = S.ws();
    const rows = ws.tables[name] || [];
    if (rows.length) return Array.from(new Set(rows.slice(0, 50).concat(rows.slice(-50)).flatMap(r => Object.keys(r))));
    const orig = (S.datasets[S.wsId].tables[name] || [])[0] || (S.datasets.pilot2027 && (S.datasets.pilot2027.tables[name] || [])[0]);
    return orig ? Object.keys(orig) : [E.ID[name]];
  };

  UI.views.data = function () {
    const ws = S.ws(), o = S.overlay();
    const name = UI.state.table || 'daily', q = (UI.state.search || '').trim().toLowerCase();
    const cols = UI.columnsOf(name), idf = E.ID[name];
    let rows = ws.tables[name] || [];
    if (q) rows = rows.filter(r => cols.some(c => String(r[c] ?? '').toLowerCase().includes(q)));
    const pages = Math.max(1, Math.ceil(rows.length / PAGE)), page = Math.min(UI.state.page || 0, pages - 1);
    const touched = new Set([...Object.keys((o.edits || {})[name] || {}), ...((o.adds || {})[name] || []).map(r => String(r[idf]))]);
    const body = rows.slice(page * PAGE, page * PAGE + PAGE).map(r => ({ attrs: touched.has(String(r[idf])) ? ' class="touched"' : '', cells: [`<button class="mini ghost" data-act="row-edit" data-id="${esc(r[idf])}">Edit</button>`, ...cols.map(c => r[c] == null ? '<span class="na">empty</span>' : esc(r[c]))] }));
    const grid = table(['', ...cols.map(c => ({ t: esc(c) }))], body, 'data');
    const pager = `<div class="pager"><span>${int(rows.length)} rows · page ${page + 1} of ${pages}</span><button class="mini ghost" data-act="table-page" data-d="-1"${page === 0 ? ' disabled' : ''}>Previous</button><button class="mini ghost" data-act="table-page" data-d="1"${page >= pages - 1 ? ' disabled' : ''}>Next</button></div>`;
    const dups = Object.entries(ws.report.duplicates).map(([k, v]) => `${v} in ${k}`).join(', ');
    const dict = ((ws.dictionary || {}).fields || {}).rows || ((S.datasets.actuals2025.dictionary || {}).fields || {}).rows || [];
    const readme = ((S.datasets.actuals2025.dictionary || {}).readme || {}).rows || [];
    return `${card('Your changes', `<p>The original data stays untouched. Every edit is stored as a change on top of it. <b>${esc(S.saveState)}.</b></p>
        <div class="row"><button data-act="undo"${S.canUndo() ? '' : ' disabled'}>Undo last change</button><button class="ghost" data-act="reset-ask">Restore original data</button><button class="ghost" data-act="export-json">Download current data (JSON)</button><button class="ghost" data-act="export-original">Download original data (JSON)</button></div>
        ${o.log.length ? table(['When (UTC)', 'By', 'Change', 'Detail'], o.log.slice(0, 15).map(l => [esc(l.at), esc(l.by), esc(l.what), esc(l.details.join('; ').slice(0, 220)) + (l.count > l.details.length ? ` (+${l.count - l.details.length} more)` : '')])) : '<p class="empty">No changes yet in this workspace.</p>'}`)}
      ${card('Records', grid + pager, `<label class="ctl"><span>Table</span><select data-change="table" data-fkey="tbl">${TABLES.map(([k, l]) => opt(k, `${l} (${(ws.tables[k] || []).length})`, name)).join('')}</select></label><label class="ctl"><span>Search</span><input type="search" data-change="search" data-fkey="search" value="${esc(UI.state.search || '')}" placeholder="ID, name, date"></label><button class="mini ghost" data-act="export-csv">CSV</button><button data-act="row-add">Add row</button>`)}
      ${card('Import a workbook', `<p>Load an Excel file with the same sheets as the provided attendee dataset (Event, Targets, Campaigns, Daily Marketing, People, Interest and Engagement, Registrations, Registration History, Check-ins), or a JSON file downloaded from this page. It opens as a separate workspace called Imported data, so the original stays available. Imports stay in this browser.</p><input type="file" accept=".xlsx,.json" data-change="import" aria-label="Choose a workbook or JSON file">`)}
      <div class="two">${card('Data quality checks', `<ul class="plain"><li>Duplicate source rows removed: ${dups || 'none'}.</li><li>Conflicting rows sharing an ID: ${Object.keys(ws.report.conflicts).length ? esc(JSON.stringify(ws.report.conflicts)) : 'none'}.</li><li>Not recorded in this data: ${GC.ai.NOT_RECORDED.map(esc).join('; ')}.</li></ul>`)}
      ${card('Field guide', `<details><summary>Source notes from the dataset</summary>${table(['Topic', 'Description'], readme.map(r => [esc(r[0]), esc(r[1])]))}</details><details><summary>${dict.length} field definitions</summary>${table(['Sheet', 'Field', 'Type', 'Meaning'], dict.map(r => [esc(r[0]), esc(r[1]), esc(r[2]), esc(r[3])]))}</details>`)}</div>`;
  };

  /* ---------- import ---------- */
  const SHEETS = { event: 'Event', targets: 'Targets', campaigns: 'Campaigns', daily: 'Daily Marketing', people: 'People', interactions: 'Interest and Engagement', registrations: 'Registrations', history: 'Registration History', checkins: 'Check-ins' };
  const REQUIRED = { event: ['event_name', 'event_starts_at'], targets: ['effective_at', 'registration_goal'], campaigns: ['campaign_id', 'campaign_name'], daily: ['activity_id', 'campaign_id', 'activity_date', 'marketing_spend_inr'], people: ['person_id', 'person_type', 'first_seen_at'], interactions: ['interaction_id', 'person_id', 'occurred_at', 'event_type'], registrations: ['registration_id', 'person_id', 'registered_at'], history: ['history_id', 'registration_id', 'effective_at', 'status'], checkins: ['event_id', 'person_id', 'occurred_at', 'result', 'verification'] };
  const DATE_ONLY = ['activity_date', 'history_start', 'history_end'];
  const NUMERIC = ['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr', 'identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr', 'budget_inr', 'target_registrations', 'target_visitors'];
  const pad = n => String(n).padStart(2, '0');
  function normalise(col, v) {
    if (v === undefined || v === null || v === '') return null;
    const isDate = /(_at|_date|history_start|history_end|signed_on|decided_on)$/.test(col);
    if (isDate) {
      if (typeof v === 'number') { const d = root.XLSX.SSF.parse_date_code(v); const date = `${d.y}-${pad(d.m)}-${pad(d.d)}`; return DATE_ONLY.includes(col) ? date : `${date} ${pad(d.H)}:${pad(d.M)}:${pad(Math.floor(d.S))}`; }
      const s = String(v).trim().replace('T', ' ').replace(/(\+05:30|Z)$/, '');
      if (!/^\d{4}-\d{2}-\d{2}/.test(s)) throw new Error(`"${s}" in column ${col} is not a YYYY-MM-DD date`);
      return DATE_ONLY.includes(col) ? s.slice(0, 10) : s;
    }
    if (NUMERIC.includes(col)) { const n = Number(String(v).replace(/[,₹]/g, '')); if (!isFinite(n)) throw new Error(`"${v}" in column ${col} is not a number`); return n; }
    return v;
  }
  function validate(tables) {
    const problems = [];
    for (const [k, need] of Object.entries(REQUIRED)) {
      const t = tables[k];
      if (!t || !t.rows.length) { if (['event', 'campaigns', 'daily', 'people', 'registrations', 'history'].includes(k)) problems.push(`Sheet "${SHEETS[k]}" is missing or empty`); continue; }
      const miss = need.filter(c => !t.cols.includes(c)); if (miss.length) problems.push(`Sheet "${SHEETS[k]}" lacks column(s) ${miss.join(', ')}`);
    }
    if (problems.length) throw new Error(problems.join('. '));
  }
  function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the Excel reader. Check the connection or import a JSON file instead.')); document.head.appendChild(s); }); }

  UI.readImport = async function (file) {
    if (file.size > 25 * 1024 * 1024) throw new Error('File is larger than 25 MB');
    const base = S.datasets.actuals2025;
    let tables = {}, dictionary = base.dictionary;
    if (/\.json$/i.test(file.name)) {
      const j = JSON.parse(await file.text());
      if (!j || !j.tables) throw new Error('This JSON has no "tables" object');
      for (const [k, t] of Object.entries(j.tables)) {
        if (Array.isArray(t)) { const cols = Array.from(new Set(t.flatMap(r => Object.keys(r)))); tables[k] = { cols, rows: t.map(r => cols.map(c => r[c] ?? null)) }; }
        else tables[k] = t;
        if (!Array.isArray(tables[k].cols) || !Array.isArray(tables[k].rows)) throw new Error('Table ' + k + ' is not in a readable shape');
      }
      validate(tables);
      return { meta: Object.assign({}, j.meta || {}, { workspace: 'imported', label: 'Imported data: ' + file.name, week1: (j.meta || {}).week1, default_as_of: (j.meta || {}).default_as_of }), tables, dictionary: j.dictionary || dictionary };
    }
    if (!root.XLSX) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    const wb = root.XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
    for (const [k, sheet] of Object.entries(SHEETS)) {
      const ws = wb.Sheets[sheet]; if (!ws) continue;
      const grid = root.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
      if (!grid.length) continue;
      const cols = grid[0].filter(c => c != null).map(String);
      const idx = cols.map(c => grid[0].indexOf(c));
      tables[k] = { cols, rows: grid.slice(1).filter(r => idx.some(i => r[i] != null && r[i] !== '')).map(r => cols.map((c, j) => normalise(c, r[idx[j]]))) };
    }
    validate(tables);
    for (const k of ['interactions', 'checkins', 'targets']) if (!tables[k]) tables[k] = { cols: REQUIRED[k], rows: [] };
    const dates = tables.history.rows.map(r => String(r[tables.history.cols.indexOf('effective_at')])).concat(tables.daily.rows.map(r => String(r[tables.daily.cols.indexOf('activity_date')]))).sort();
    const end = String((tables.event.rows[0] || [])[tables.event.cols.indexOf('history_end')] || dates[dates.length - 1]).slice(0, 10);
    return { meta: { workspace: 'imported', label: 'Imported data: ' + file.name, default_as_of: end, assumptions: base.meta.assumptions }, tables, dictionary };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
