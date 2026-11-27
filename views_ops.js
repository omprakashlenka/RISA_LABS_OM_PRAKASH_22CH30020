/* Diagnose, Decide and Execute. */
(function (root) {
  const GC = root.GC;
  const { engine: E, model: M, rules: R, store: S, charts: C, ui: UI } = GC;
  const { esc, int, inr, pct, day, dm, chip, opt, table, card, n0, owners, NA, tile } = UI;
  const sg = v => v == null ? NA : (v >= 0 ? '+' : '−') + Math.abs(Math.round(v)).toLocaleString('en-IN');

  /* ---------- diagnose ---------- */
  const TONE = { good: ['▲', 'v-scale', 'Strength'], bad: ['■', 'v-stop', 'Problem'], warn: ['◆', 'v-change', 'Watch'] };
  UI.views.diagnose = function () {
    const ws = S.ws(), asOf = S.asOf(), m = E.metrics(ws, asOf), g = R.diagnose(ws, asOf), pre = m.phase === 'pre';
    const findings = g.findings.length ? `<ul class="attention">${g.findings.map(f => `<li><span class="chip ${TONE[f.tone][1]}"><b>${TONE[f.tone][0]}</b>${TONE[f.tone][2]}</span><div><b>${esc(f.title)}</b><span>${esc(f.body)}</span></div>${f.campaign_id ? `<button class="mini" data-act="open-campaign" data-id="${esc(f.campaign_id)}">Open</button>` : ''}</li>`).join('')}</ul>` : '<p class="empty">Not enough records on this date to rank or compare campaigns.</p>';

    const metricName = g.rankMetric === 'costPerVisitor' ? 'Spend per verified visitor' : 'Spend per confirmed registration';
    const rank = g.ranked.length ? C.hbars(g.ranked.map((r, i) => ({ label: r.campaign_name, value: r.value, text: '₹' + Math.round(r.value).toLocaleString('en-IN'), note: 'Spend ₹' + Math.round(r.spend).toLocaleString('en-IN'), color: '--s1' }))) + '<p class="note">Lower is better. Cheapest at the top. Campaigns with spend and no result are listed in the stage table.</p>' : '<p class="empty">No spend with results yet.</p>';

    const stages = R.STAGES.filter(([k]) => !(pre && k === 'showRate'));
    const heatRows = g.campaigns.map(p => { const by = Object.fromEntries(p.stages.map(x => [x.key, x])); return [`<b>${esc(p.campaign_name)}</b>${p.small ? '<small>under 20 registrations, read with care</small>' : ''}`, ...stages.map(([k]) => { const x = by[k]; if (!x) return NA; const cls = x.index == null ? '' : x.index < 0.8 ? 'low2' : x.index < 0.9 ? 'low1' : x.index > 1.1 ? 'high' : ''; const mark = cls.startsWith('low') ? '▼ ' : cls === 'high' ? '▲ ' : ''; return `<span class="heat ${cls}">${mark}${pct(x.value, 1)}</span>`; })]; });
    heatRows.push(['<i>Campaign median</i>', ...stages.map(([k]) => g.medians[k] == null ? NA : `<i>${pct(g.medians[k], 1)}</i>`)]);
    const heat = table(['Campaign', ...stages.map(([, n]) => n0(n))], heatRows) + '<p class="note">▼ more than 10% under the campaign median, ▲ more than 10% over. Identification and registration compare counts of different record types, so read them as ratios.</p>';

    const days = UI.state.days || 14;
    const end = pre ? asOf : E.addDays(m.eventStart, -1);
    const cmp = E.compare(ws, end, days);
    const names = Object.fromEntries(m.campaigns.map(c => [c.campaign_id, c.campaign_name]));
    const line = (name, a, b, d) => [name, int(a.sessions), int(b.sessions), int(a.registrants), int(b.registrants), sg(d && d.change), d && d.traffic != null ? sg(d.traffic) : NA, d && d.conversion != null ? sg(d.conversion) : NA, `${a.regPerSession == null ? NA : pct(a.regPerSession, 1)} → ${b.regPerSession == null ? NA : pct(b.regPerSession, 1)}`];
    const cmpRows = [line('<b>All traffic</b>', cmp.previous.total, cmp.current.total, cmp.total), ...cmp.campaigns.filter(r => names[r.campaign_id] && r.previous && (r.previous.registrants || r.current.registrants)).map(r => line(esc(names[r.campaign_id]), r.previous, r.current, r.drivers))];
    const compare = `<p class="note">${day(cmp.previous.from)} to ${day(cmp.previous.to)} against ${day(cmp.current.from)} to ${day(cmp.current.to)}. Registrations = sessions × registrations per session, so the change splits exactly into a traffic part and a conversion part.</p>` + table(['Campaign', n0('Sessions before'), n0('Sessions now'), n0('Regs before'), n0('Regs now'), n0('Change'), n0('From traffic'), n0('From conversion'), n0('Regs per session')], cmpRows);

    const weeks = m.weekly;
    const trend = `<div class="two"><div><h3>Registrations per week</h3>${C.columns(weeks.map(w => 'W' + w.week), [{ name: 'Registrants', color: '--s1', values: weeks.map(w => w.registrants) }], { label: 'registrations per week' })}</div><div><h3>Landing sessions per week</h3>${C.columns(weeks.map(w => 'W' + w.week), [{ name: 'Sessions', color: '--s3', values: weeks.map(w => w.sessions) }], { label: 'sessions per week' })}</div></div><p class="note">The last bar can be a part week.</p>`;

    let attendance = '';
    if (!pre) {
      const field = UI.state.segField || 'did_brochure_download';
      const view = E.view(ws, 'registrations', asOf);
      const fields = ['campaign_name', 'channel', 'status', 'lead_bucket', 'registered_week', ...Object.keys(view[0] || {}).filter(k => k.startsWith('did_'))];
      const seg = E.segments(ws, asOf, field, { status: UI.state.segStatus || '' });
      const label = f => f.replace(/^did_/, 'did ').replace(/_/g, ' ');
      const segName = v => field.startsWith('did_') ? (String(v) === '1' ? 'Yes' : 'No') : v;
      let inner = seg.error ? `<p class="empty">${esc(seg.error)}</p>` : table(['Segment', n0('Registrants'), n0('Attended'), n0('Show up')], seg.overall.map(o => [esc(segName(o.segment)), int(o.registrants), int(o.visitors), pct(o.show_rate)]));
      if (seg.gap) inner += `<div class="callout"><b>Gap between the two groups: ${(seg.gap.raw * 100).toFixed(1)} points overall${seg.gap.mix_adjusted != null ? `, ${(seg.gap.mix_adjusted * 100).toFixed(1)} points inside the same campaign` : ''}.</b> ${seg.gap.mix_adjusted != null && Math.abs(seg.gap.mix_adjusted) < Math.abs(seg.gap.raw) / 2 ? 'Most of the gap comes from channel mix.' : ''} This is an association; a randomised holdout is needed to claim cause.</div>`;
      if (seg.within_campaign) inner += `<details><summary>Same split inside each campaign</summary>${table(['Campaign', 'Segment', n0('Registrants'), n0('Show up')], seg.within_campaign.flatMap(c => c.segments.map(x => [esc(c.campaign), esc(segName(x.segment)), int(x.registrants), pct(x.show_rate)])))}</details>`;
      const hours = m.attendance.byHour;
      const dates = Array.from(new Set(hours.map(h => h.date)));
      const allH = Array.from(new Set(hours.map(h => h.hour))).sort((a, b) => a - b);
      const arrivals = dates.length ? C.columns(allH.map(h => h + ':00'), dates.slice(0, 2).map((d, i) => ({ name: dm(d), color: i ? '--s2' : '--s1', values: allH.map(h => (hours.find(x => x.date === d && x.hour === h) || {}).count || 0) })), { label: 'first verified scans by hour' }) : '<p class="empty">No check ins yet.</p>';
      attendance = card('Who showed up', inner, `<label class="ctl"><span>Split by</span><select data-change="seg-field" data-fkey="segf">${fields.map(f => opt(f, label(f), field)).join('')}</select></label><label class="ctl"><span>Status</span><select data-change="seg-status" data-fkey="segs">${['', 'confirmed', 'waitlisted', 'cancelled', 'interested'].map(f => opt(f, f || 'all registrants', UI.state.segStatus || '')).join('')}</select></label>`) +
        card('Arrivals at the gate', arrivals + `<p class="note">First verified scan per person per day. ${int(m.attendance.manualOnly)} visitors were verified only by manual check in; ${int(m.attendance.deniedOrPendingOnlyPeople)} people had only denied or pending records and are not counted.</p>`);
    } else attendance = card('Show up and gate flow', `<p class="empty">Attendance is unknown until the event starts on ${day(m.eventStart)}. Switch to the 2025 workspace to study show up.</p>`);

    return card('What is working and what is stuck', findings, '<button class="mini" data-act="chat-suggest" data-q="Which campaign is underperforming and why? Show the evidence.">Ask the analyst why</button>') +
      `<div class="two">${card(metricName, rank)}${card('Pace against plan', g.pacing.length ? table(['Campaign', n0('Expected by now'), n0('Actual'), n0('Of pace')], g.pacing.map(p => [esc(p.campaign_name), p.expected == null ? NA : int(p.expected), int(p.actual), p.ratio == null || p.expected < 1 ? NA : `<span class="${p.ratio < 0.85 ? 'neg' : 'pos'}">${pct(p.ratio, 0)}</span>`])) + '<p class="note">Expected pace follows the 2025 weekly pattern from each campaign’s start date.</p>' : '<p class="empty">No campaign has a registration target in this workspace. Set targets under Campaigns to track pace.</p>')}</div>` +
      card('Funnel stages by campaign', heat) +
      card('What changed', compare, `<label class="ctl"><span>Period</span><select data-change="compare-days" data-fkey="cmp">${[7, 14, 28].map(d => opt(d, d + ' days', days)).join('')}</select></label>`) +
      card('Weekly trend', trend) + attendance;
  };

  /* ---------- decide ---------- */
  const SIMKEYS = ['squads', 'captains', 'referrals', 'showup', 'social', 'alwayson'];
  const simDefaults = () => ({ budget: 300000, personWeeks: 52, venueCap: '', unlocked: [], disabled: [], cost: {}, volume: {} });
  const simState = () => UI.state.sim || (UI.state.sim = simDefaults());
  UI.simDefaults = simDefaults;
  UI.planAllowed = () => S.wsId !== 'actuals2025' || S.asOf() >= E.eventDates(S.ws()).end;
  UI.runSim = function () {
    const s = simState();
    const o = { budget: Math.max(0, Number(s.budget) || 0), unlocked: s.unlocked, disabled: s.disabled, costMultiplier: s.cost, volumeMultiplier: s.volume };
    if (s.personWeeks !== '' && s.personWeeks != null) o.personWeeks = Math.max(0, Number(s.personWeeks));
    else o.personWeeks = null;
    if (s.venueCap) o.maxVisitors = Math.max(0, Number(s.venueCap));
    return M.replan(GC.baseline, o);
  };
  /* observed against planned cost per confirmed registration, for channels with at least 50 confirmed */
  UI.observedCosts = function () {
    const ws = S.ws(), m = E.metrics(ws, S.asOf()), base = M.compute((S.overlay().settings.drivers || M.DRIVERS).base, GC.baseline);
    return m.campaigns.filter(c => c.strategy && base.channels[c.strategy] && base.channels[c.strategy].costPerConfirmed).map(c => ({ key: c.strategy, name: c.campaign_name, confirmed: c.confirmed, observed: c.costPerConfirmed, planned: base.channels[c.strategy].costPerConfirmed, multiplier: c.confirmed >= 50 && c.costPerConfirmed ? Math.round(c.costPerConfirmed / base.channels[c.strategy].costPerConfirmed * 100) / 100 : null }));
  };

  function simulator() {
    if (!UI.planAllowed()) return card('Reallocate the 2027 budget', '<p class="empty">The 2027 plan is built from final 2025 results, so it is hidden for a 2025 date before the event ended. Switch workspace or pick a date after 13 April 2025.</p>');
    const s = simState(), res = UI.runSim(), base = M.compute(M.DRIVERS.base, GC.baseline);
    const num = (key, label, v, extra) => `<label class="field"><span>${label}</span><input type="number" data-change="sim" data-key="${key}" data-fkey="sim-${key}" value="${esc(v)}" ${extra || 'min="0"'}></label>`;
    const rows = SIMKEYS.map(k => { const a = res.allocation.find(x => x.key === k), b = base.channels[k]; return [esc(M.NAMES[k]), `<label class="check"><input type="checkbox" data-change="sim-off" data-key="${k}" data-fkey="off-${k}"${s.disabled.includes(k) ? ' checked' : ''}><span>Off</span></label>`, `<label class="check"><input type="checkbox" data-change="sim-unlock" data-key="${k}" data-fkey="un-${k}"${s.unlocked.includes(k) || k === 'social' ? ' checked' : ''}${k === 'social' ? ' disabled' : ''}><span>Can grow</span></label>`, `<input class="cell" type="number" step="0.1" min="0.1" data-change="sim-cost" data-key="${k}" data-fkey="cm-${k}" value="${esc(s.cost[k] ?? 1)}" aria-label="cost multiplier ${k}">`, `<input class="cell" type="number" step="0.1" min="0" data-change="sim-volume" data-key="${k}" data-fkey="vm-${k}" value="${esc(s.volume[k] ?? 1)}" aria-label="volume multiplier ${k}">`, inr(a.spend), `<small class="inline">${inr(b.cost)}</small>`, int(a.visitors), `<small class="inline">${int(b.visitors)}</small>`, a.visitors > 0.5 ? inr(a.spend / a.visitors) : NA]; });
    const obs = S.wsId !== 'actuals2025' ? UI.observedCosts() : [];
    const observed = obs.length ? `<details${UI.state.showObs ? ' open' : ''}><summary>Observed cost against planned cost</summary>${table(['Campaign', n0('Confirmed'), n0('Observed per confirmed'), n0('Planned per confirmed'), n0('Multiplier')], obs.map(o => [esc(o.name), int(o.confirmed), o.observed == null ? NA : inr(o.observed), inr(o.planned), o.multiplier == null ? '<span class="na">needs 50</span>' : o.multiplier]))}<p class="note">Early spend includes fixed fees paid up front, so an early multiplier overstates the final cost.</p><button class="mini" data-act="sim-observed">Use observed multipliers</button></details>` : '';
    const canApply = (S.ws().tables.campaigns || []).some(c => c.strategy);
    return card('Reallocate the 2027 budget', `<div class="formgrid three">${num('budget', 'Total budget (₹)', s.budget, 'min="0" step="10000"')}${num('personWeeks', 'Team capacity (person weeks)', s.personWeeks)}${num('venueCap', 'Venue cap on visitors (blank for none)', s.venueCap)}</div>
      <div class="tiles small">${tile('Planned visitors', int(res.visitors), `${sg(res.visitors - base.totals.visitors)} against the base plan`)}${tile('Spend allocated', inr(res.spend), `of ${inr(res.allocatable)} after reserve`)}${tile('Reserve plus unspent', inr(res.budget - res.spend), res.unspent > 1000 ? `${inr(res.unspent)} has no passing use` : 'reserve held back')}${tile('Team time used', Math.round(res.personWeeks) + ' wk', s.personWeeks ? `of ${s.personWeeks}` : '')}</div>
      ${table(['Channel', 'Switch', 'Passed gate', n0('Cost ×'), n0('Volume ×'), n0('Spend'), n0('Base'), n0('Visitors'), n0('Base'), n0('Per visitor')], rows, 'edit')}
      ${observed}<p class="note">${esc(res.note)} Walk ins held at ${res.walkins}.</p>`, `<button class="mini ghost" data-act="sim-reset">Reset</button>${canApply ? '<button data-act="sim-apply">Apply as campaign budgets</button>' : ''}`);
  }

  function priorityCard() {
    if (!UI.planAllowed()) return '';
    const st = S.overlay().settings, drivers = st.drivers || M.DRIVERS, plan = M.compute(drivers.base, GC.baseline);
    const inputs = st.priority || M.PRIORITY_INPUTS, rows = M.prioritise(plan, inputs);
    return card('Which bets come first', table([n0('Rank'), 'Bet', n0('Visitors in plan'), n0('Against 2025'), n0('Confidence'), n0('Person weeks'), n0('Budget'), n0('Score')], rows.map(r => [r.rank, `<b>${esc(r.name)}</b><small>${esc(r.why)}</small>`, int(r.incremental), sg(r.vs2025), `<input class="cell" type="number" min="0" max="1" step="0.05" data-change="priority" data-key="${r.key}" data-col="confidence" data-fkey="pr-c-${r.key}" value="${r.confidence}" aria-label="confidence ${esc(r.name)}">`, `<input class="cell" type="number" min="0" step="1" data-change="priority" data-key="${r.key}" data-col="personWeeks" data-fkey="pr-w-${r.key}" value="${r.personWeeks}" aria-label="person weeks ${esc(r.name)}">`, inr(r.budget), `<b>${r.score.toFixed(1)}</b>`]), 'edit') + `<p class="note">Score = visitors × confidence ÷ (budget in ₹10,000 units + person weeks). ${esc(M.CONFIDENCE_RUBRIC)}</p>`, st.priority ? '<button class="mini ghost" data-act="priority-reset">Reset inputs</button>' : '');
  }

  UI.views.decide = function () {
    const ws = S.ws(), asOf = S.asOf(), st = S.overlay().settings;
    const verdicts = R.evaluate(ws, asOf, st.rules);
    const counts = ['scale', 'change', 'stop', 'wait'].map(k => [k, verdicts.filter(v => v.verdict === k).length]);
    const cards = verdicts.map(v => `<article class="vcard v-${v.verdict}"><header>${chip(v.verdict)}<h3>${esc(v.campaign_name)}</h3><span class="owner">${esc(v.owner)}</span></header>
      <div class="metric"><span class="big">${v.value == null ? '—' : esc(v.value_text)}</span><span>${esc(v.metric)}</span></div>
      <dl class="bands"><div><dt>▲ Scale</dt><dd>${esc(v.bands.scale)}</dd></div><div><dt>◆ Change</dt><dd>${esc(v.bands.change)}</dd></div><div><dt>■ Stop</dt><dd>${esc(v.bands.stop)}</dd></div></dl>
      <p>${esc(v.reason)}</p><p class="note">Sample: ${esc(v.sample_text)}${v.extra ? '. ' + esc(v.extra) : ''}</p><p class="todo"><b>Do next:</b> ${esc(v.action)}</p>
      ${v.detail && v.detail.length ? `<details><summary>${v.detail.length} ${v.strategy === 'squads' ? 'colleges' : 'captains'}</summary>${table(v.detailCols.map(x => x[1]), v.detail.map(r => v.detailCols.map(([k]) => k === 'verdict' ? chip(r[k]) : k === 'signed_on' ? dm(r[k]) : esc(r[k] ?? ''))))}</details>` : ''}
      <footer><button class="mini" data-act="task-from-verdict" data-id="${esc(v.campaign_id)}">Create task</button><button class="mini ghost" data-act="record-decision" data-id="${esc(v.campaign_id)}" data-verdict="${v.verdict}">Record decision</button></footer></article>`).join('');

    const used = Array.from(new Set(verdicts.map(v => v.strategy)));
    const thresholds = table(['Rule', 'Measure', 'Better', n0('Scale line'), n0('Stop line'), n0('Minimum sample')], used.map(k => { const c = Object.assign({}, R.DEFAULTS[k], (st.rules || {})[k] || {}); const inp = col => `<input class="cell" type="number" step="any" min="0" data-change="rule" data-key="${k}" data-col="${col}" data-fkey="rl-${k}-${col}" value="${c[col]}" aria-label="${col} ${k}">`; return [esc(M.NAMES[k] || (k === 'genericFinal' ? 'Other campaigns, after the event' : 'Other campaigns')), esc(c.label) + (c.unit === 'pct' ? ' <small>(enter 0.2 for 20%)</small>' : ''), c.direction === 'higher' ? 'higher' : 'lower', inp('scale'), inp('stop'), inp('minSample')]; }), 'edit');

    let gate = '';
    if (S.wsId === 'pilot2027') {
      const g = R.stretchGate(ws, asOf, st.rules);
      const mark = { pass: '<span class="chip v-scale"><b>▲</b>Passing</span>', fail: '<span class="chip v-change"><b>◆</b>Below the line</span>', pending: '<span class="chip v-wait"><b>○</b>Sample too small</span>' };
      gate = card('Stretch budget release, read on ' + day(R.STRETCH_GATE.date), table(['Channel', 'Gate', n0('Now'), n0('Sample'), n0('Confirm rate'), 'Status'], g.map(x => [esc(x.campaign_name), esc(x.rule) + ', with confirmation of 88% or more', esc(x.value_text), `${x.sample} of ${x.minSample}`, pct(x.confirmRate, 0), mark[x.status]])) + `<p class="note">${asOf < R.STRETCH_GATE.date ? 'Interim reading. The binding read is on 28 February; a channel that fails keeps its base budget.' : 'Gate date reached. Unlock passing channels in the simulator below.'}</p>`);
    }
    const log = (ws.tables.decisions || []).filter(d => !d.decided_on || d.decided_on <= asOf).slice().reverse();
    return `<div class="tiles small">${counts.map(([k, n]) => tile(chip(k), n, 'campaigns')).join('')}</div>
      <div class="vgrid">${cards || '<p class="empty">No campaigns exist on this date.</p>'}</div>
      ${gate}
      ${card('Decision thresholds', thresholds + '<p class="note">Defaults come from the plan. Edits apply to this workspace and update every verdict at once.</p>', st.rules ? '<button class="mini ghost" data-act="rules-reset">Reset thresholds</button>' : '')}
      ${simulator()}
      ${priorityCard()}
      ${card('Decision log', table(['Date', 'Campaign', 'Call', 'Note', 'By'], log.map(d => [dm(d.decided_on), esc(((ws.tables.campaigns || []).find(c => c.campaign_id === d.campaign_id) || {}).campaign_name || 'General'), chip(d.verdict), esc(d.note), esc(d.decided_by)])), '<button class="mini" data-act="record-decision">Add decision</button>')}`;
  };

  /* ---------- execute ---------- */
  const COLS = [['todo', 'To do'], ['doing', 'Doing'], ['blocked', 'Blocked'], ['done', 'Done']];
  const PRI = { high: 0, medium: 1, low: 2 };
  UI.COLS = COLS;
  UI.taskForm = function (t) {
    t = t || {};
    const camps = S.ws().tables.campaigns || [];
    const f = UI.field;
    return `${f('Task', `<input name="title" required maxlength="200" value="${esc(t.title || '')}">`)}<div class="formgrid">
      ${f('Campaign', `<select name="campaign_id">${opt('', 'General', t.campaign_id || '')}${camps.map(c => opt(c.campaign_id, c.campaign_name, t.campaign_id)).join('')}</select>`)}
      ${f('Owner', `<input name="owner_name" list="owners" required value="${esc(t.owner_name || S.user)}"><datalist id="owners">${owners().map(o => `<option value="${esc(o)}">`).join('')}</datalist>`)}
      ${f('Deadline', `<input name="due_date" type="date" required value="${esc(t.due_date || E.addDays(S.asOf(), 3))}">`)}
      ${f('Status', `<select name="status">${COLS.map(([k, l]) => opt(k, l, t.status || 'todo')).join('')}</select>`)}
      ${f('Priority', `<select name="priority">${['high', 'medium', 'low'].map(p => opt(p, p, t.priority || 'medium')).join('')}</select>`)}
    </div>${f('Notes', `<textarea name="notes" rows="3" maxlength="500">${esc(t.notes || '')}</textarea>`)}`;
  };

  UI.views.execute = function () {
    const ws = S.ws(), asOf = S.asOf();
    const all = ws.tables.tasks || [];
    const camps = Object.fromEntries((ws.tables.campaigns || []).map(c => [c.campaign_id, c.campaign_name]));
    const fo = UI.filter.owner || '', fc = UI.filter.campaign || '';
    const list = all.filter(t => (!fo || t.owner_name === fo) && (!fc || t.campaign_id === fc));
    const open = list.filter(t => t.status !== 'done'), overdue = open.filter(t => t.due_date && t.due_date < asOf), week = open.filter(t => t.due_date >= asOf && t.due_date <= E.addDays(asOf, 7));
    const taskCard = t => { const late = t.status !== 'done' && t.due_date && t.due_date < asOf; return `<article class="task ${late ? 'late' : ''}"><h4>${esc(t.title)}</h4><p>${esc(camps[t.campaign_id] || 'General')}</p><p class="meta"><span>${esc(t.owner_name)}</span><span>${late ? '! Overdue ' : 'Due '}${dm(t.due_date)}</span><span class="pri p-${esc(t.priority)}">${esc(t.priority)}</span>${t.source && t.source !== 'plan' ? `<span class="tag">${esc(t.source)}</span>` : ''}</p>${t.notes ? `<p class="note">${esc(t.notes)}</p>` : ''}<footer><select data-change="task-status" data-id="${esc(t.task_id)}" data-fkey="ts-${esc(t.task_id)}" aria-label="Status of ${esc(t.title)}">${COLS.map(([k, l]) => opt(k, l, t.status)).join('')}</select><button class="mini ghost" data-act="edit-task" data-id="${esc(t.task_id)}">Edit</button><button class="icon" data-act="del-task" data-id="${esc(t.task_id)}" aria-label="Delete task">✕</button></footer></article>`; };
    const board = `<div class="board">${COLS.map(([k, l]) => { const items = list.filter(t => t.status === k).sort((a, b) => (PRI[a.priority] - PRI[b.priority]) || String(a.due_date).localeCompare(String(b.due_date))); return `<div class="col"><h3>${l}<span>${items.length}</span></h3>${items.map(taskCard).join('') || '<p class="empty">Empty</p>'}</div>`; }).join('')}</div>`;
    const people = Array.from(new Set(all.map(t => t.owner_name)));
    const load = people.map(p => { const mine = all.filter(t => t.owner_name === p && t.status !== 'done'); const next = mine.map(t => t.due_date).filter(Boolean).sort()[0]; return [esc(p), int(mine.length), int(mine.filter(t => t.due_date < asOf).length), int(mine.filter(t => t.status === 'blocked').length), next ? dm(next) : NA]; });
    const log = (ws.tables.decisions || []).filter(d => !d.decided_on || d.decided_on <= asOf).slice().reverse().slice(0, 8);
    return `<div class="tiles small">${tile('Open tasks', open.length, `${list.length - open.length} done`)}${tile('Overdue', overdue.length, 'as of ' + dm(asOf), overdue.length ? 1 : 0, 'bad')}${tile('Due in 7 days', week.length, '')}${tile('Blocked', open.filter(t => t.status === 'blocked').length, '')}</div>
      ${card('Action board', board, `<label class="ctl"><span>Owner</span><select data-change="filter-owner" data-fkey="fo">${opt('', 'Everyone', fo)}${people.map(p => opt(p, p, fo)).join('')}</select></label><label class="ctl"><span>Campaign</span><select data-change="filter-campaign" data-fkey="fc">${opt('', 'All', fc)}${Object.entries(camps).map(([k, v]) => opt(k, v, fc)).join('')}</select></label><button data-act="new-task">Add task</button>`)}
      <div class="two">${card('Owner workload', table(['Owner', n0('Open'), n0('Overdue'), n0('Blocked'), n0('Next deadline')], load))}${card('Recent decisions', log.length ? `<ul class="attention">${log.map(d => `<li>${chip(d.verdict)}<div><b>${esc(camps[d.campaign_id] || 'General')}</b><span>${dm(d.decided_on)} · ${esc(d.note)} · ${esc(d.decided_by)}</span></div></li>`).join('')}</ul>` : '<p class="empty">No decisions recorded.</p>', '<button class="mini" data-act="record-decision">Add decision</button>')}</div>`;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
