/* App shell, shared helpers, Overview and Campaigns. */
(function (root) {
  const GC = root.GC;
  const { engine: E, model: M, rules: R, store: S, charts: C } = GC;
  const UI = { tab: 'overview', campaign: null, views: {}, actions: {}, changes: {}, forms: {}, filter: {}, state: {} };

  /* ---------- formatting ---------- */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NA = '<span class="na">n/a</span>';
  const int = v => v == null || !isFinite(v) ? NA : Math.round(v).toLocaleString('en-IN');
  const inr = v => v == null || !isFinite(v) ? NA : '₹' + Math.round(v).toLocaleString('en-IN');
  const pct = (v, d) => v == null || !isFinite(v) ? NA : (v * 100).toFixed(d == null ? 1 : d) + '%';
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = s => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return m ? `${d} ${MON[m - 1]} ${y}` : String(s); };
  const dm = s => day(s).replace(/ \d{4}$/, '');
  const VERDICT = { scale: ['▲', 'Scale'], change: ['◆', 'Change'], stop: ['■', 'Stop'], wait: ['○', 'Wait for data'], approve: ['✔', 'Approved'] };
  const chip = v => VERDICT[v] ? `<span class="chip v-${v}"><b>${VERDICT[v][0]}</b>${VERDICT[v][1]}</span>` : `<span class="chip">${esc(v)}</span>`;
  const opt = (value, label, sel) => `<option value="${esc(value)}"${String(value) === String(sel ?? '') ? ' selected' : ''}>${esc(label)}</option>`;
  const table = (head, rows, cls) => `<div class="tablewrap"><table class="${cls || ''}"><thead><tr>${head.map(h => `<th${h.num ? ' class="num"' : ''}>${h.t ?? h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr${r.attrs || ''}>${(r.cells || r).map((c, i) => `<td${head[i] && head[i].num ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}" class="empty">Nothing to show for this date.</td></tr>`}</tbody></table></div>`;
  const card = (title, body, extra, cls) => `<section class="card ${cls || ''}"><header><h2>${title}</h2>${extra ? `<div class="tools">${extra}</div>` : ''}</header>${body}</section>`;
  const n0 = t => ({ t, num: true });
  const owners = () => Array.from(new Set([S.user, ...(S.ws().tables.campaigns || []).map(c => c.owner_name), ...(S.ws().tables.tasks || []).map(c => c.owner_name), 'Meera Iyer', 'Arjun Verma', 'Nisha Rao', 'Dev Malhotra'].filter(Boolean)));
  Object.assign(UI, { esc, int, inr, pct, day, dm, chip, opt, table, card, n0, owners, NA });

  UI.toast = function (msg, tone) { const t = document.getElementById('toast'); t.textContent = msg; t.className = 'show ' + (tone || ''); clearTimeout(UI._tt); UI._tt = setTimeout(() => (t.className = ''), 4200); };
  UI.modal = function (title, body, onSubmit, submitLabel) {
    const m = document.getElementById('modal');
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button class="icon" data-act="close-modal" aria-label="Close">✕</button></header><form id="modal-form">${body}<footer><button type="button" class="ghost" data-act="close-modal">Cancel</button>${onSubmit ? `<button type="submit">${esc(submitLabel || 'Save')}</button>` : ''}</footer></form></div>`;
    m.classList.add('open');
    UI._modalSubmit = onSubmit;
    const f = m.querySelector('input,select,textarea'); if (f) f.focus();
  };
  UI.closeModal = () => { document.getElementById('modal').classList.remove('open'); UI._modalSubmit = null; };
  UI.field = (label, control, hint) => `<label class="field"><span>${esc(label)}</span>${control}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;

  /* ---------- shell ---------- */
  const TABS = [['overview', 'Overview'], ['campaigns', 'Campaigns'], ['diagnose', 'Diagnose'], ['decide', 'Decide'], ['execute', 'Execute'], ['plan', 'Plan 2027'], ['data', 'Data']];
  UI.go = function (tab) { UI.tab = tab; try { history.replaceState(null, '', '#' + tab); } catch (e) { /* sandboxed */ } UI.render(); window.scrollTo(0, 0); };

  function header() {
    const ws = S.ws(), asOf = S.asOf(), ev = E.eventDates(ws);
    const names = { pilot2027: '2027 plan + simulated pilot', actuals2025: '2025 actuals (provided data)', imported: 'Imported data' };
    const quick = S.wsId === 'actuals2025' ? [['2025-02-15', '15 Feb'], ['2025-03-15', '15 Mar'], ['2025-04-11', 'Eve'], ['2025-04-20', 'Final']] : S.wsId === 'pilot2027' ? [['2027-01-31', 'Week 2'], ['2027-02-07', 'Week 3']] : [];
    document.getElementById('controls').innerHTML = `
      <label class="ctl"><span>Workspace</span><select data-change="workspace" data-fkey="ws">${Object.keys(S.datasets).map(k => opt(k, names[k] || k, S.wsId)).join('')}</select></label>
      <label class="ctl"><span>As of</span><input type="date" data-change="asof" data-fkey="asof" value="${asOf}" min="${esc(String(ws.event.history_start || '').slice(0, 10))}" max="${esc(String(ws.event.history_end || '').slice(0, 10))}"></label>
      <span class="quick">${quick.map(([d, l]) => `<button class="mini ${d === asOf ? 'on' : ''}" data-act="asof" data-d="${d}">${l}</button>`).join('')}</span>`;
    const m = E.metrics(ws, asOf);
    const bannerText = ws.meta.simulated ? 'SIMULATED PILOT. Weeks 1 to 3 are invented records that show how the tool works. Targets come from the 2027 model.' : S.wsId === 'imported' ? 'Imported workbook. The same counting rules apply.' : 'Provided CampusFest 2025 dataset (synthetic). Only records dated on or before the selected day are used.';
    const when = m.phase === 'pre' ? `${m.daysToEvent} days to the event on ${day(ev.start)}` : m.phase === 'live' ? 'Event in progress' : `Event ran ${day(ev.start)} to ${day(ev.end)}; final view`;
    document.getElementById('banner').innerHTML = `<span class="${ws.meta.simulated ? 'sim' : ''}">${esc(bannerText)}</span><span class="when">${esc(ws.event.event_name || '')} · ${esc(when)}</span>`;
    document.getElementById('nav').innerHTML = TABS.map(([k, l]) => `<button class="${UI.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('');
    document.getElementById('save-state').textContent = S.saveState;
  }

  UI.render = function () {
    const active = document.activeElement, fkey = active && active.dataset ? active.dataset.fkey : null;
    C.queue.clear();
    const main = document.getElementById('main');
    try {
      header();
      const sc = window.scrollY;
      main.innerHTML = UI.views[UI.tab]();
      C.mount();
      window.scrollTo(0, sc);
    } catch (e) {
      console.error(e);
      main.innerHTML = card('This view could not be drawn', `<p>${esc(e.message || e)}</p><p>If this followed an edit or an import, undo it in the Data tab.</p><button data-act="undo">Undo last change</button> <button class="ghost" data-act="reset-ask">Restore original data</button>`);
    }
    if (fkey) { const el = document.querySelector(`[data-fkey="${CSS.escape(fkey)}"]`); if (el) el.focus({ preventScroll: true }); }
  };

  /* ---------- overview ---------- */
  function tile(label, value, sub, ratio, tone) {
    return `<div class="tile"><span class="tl">${label}</span><span class="tv">${value}</span>${ratio != null && isFinite(ratio) ? `<span class="meter ${tone || ''}"><i style="width:${Math.min(100, Math.max(0, ratio * 100))}%"></i></span>` : ''}<span class="ts">${sub || ''}</span></div>`;
  }
  UI.tile = tile;

  function paceSeries(ws, m) {
    const w1 = E.week1(ws), ev = m.eventStart;
    const total = Math.max(1, Math.floor(E.daysBetween(w1, ev) / 7) + 1);
    const labels = Array.from({ length: total }, (_, i) => 'W' + (i + 1));
    const goal = m.target ? m.target.registration_goal : null;
    const curve = (ws.meta.assumptions || {}).pacing_curve;
    const target = goal == null ? null : labels.map((_, i) => curve ? goal * curve[Math.min(i, curve.length - 1)] : goal * (i + 1) / total);
    let cum = 0;
    const lastWeek = Math.floor(E.daysBetween(w1, m.asOf < m.eventEnd ? m.asOf : m.eventEnd) / 7);
    const actual = labels.map((_, i) => { if (i > lastWeek || !m.weekly[i]) return null; cum += m.weekly[i].registrants; return cum; });
    if (m.weekly.length > total) { const extra = m.weekly.slice(total).reduce((a, w) => a + w.registrants, 0); if (actual[total - 1] != null) actual[total - 1] += extra; }
    const series = [{ name: 'Registrants (actual)', color: '--s1', values: actual }];
    if (target) series.push({ name: curve ? 'Target, following the 2025 weekly pattern' : 'Target, straight line (no earlier pattern at this date)', color: '--s2', values: target, dashed: true });
    if (m.phase === 'pre' && m.projection.isForecast && lastWeek >= 0 && lastWeek < total - 1) {
      const from = actual[lastWeek] || 0, to = m.projection.registrants;
      series.push({ name: 'Projection', color: '--s3', dashed: true, values: labels.map((_, i) => { if (i < lastWeek) return null; if (curve) { const a = curve[Math.min(lastWeek, curve.length - 1)], b = curve[Math.min(i, curve.length - 1)]; return from + (to - from) * (1 - a ? (b - a) / (1 - a) : 0); } return from + (to - from) * (i - lastWeek) / (total - 1 - lastWeek); }) });
    }
    return { labels, series };
  }

  function funnelCard(ws, m) {
    const t = m.totals, goal = m.target || {};
    const stages = [
      ['Impressions', t.impressions, null, null], ['Clicks', t.clicks, t.impressions, 'of impressions'], ['Landing sessions', t.sessions, t.clicks, 'of clicks'],
      ['Identified people', t.identified, t.sessions, 'per session', goal.identified_external_people_goal],
      ['Registrants', t.registrants, t.identified, 'of identified', goal.registration_goal],
      ['Confirmed', t.confirmed, t.registrants, 'of registrants'],
      ['Verified visitors', m.phase === 'pre' ? null : t.visitors, t.confirmed, 'of confirmed (visitors include walk ins)', goal.unique_external_visitors_goal]
    ];
    const logs = stages.map(s => s[1] > 0 ? Math.log10(s[1]) : 0), max = Math.max(1, ...logs);
    return `<div class="funnel">${stages.map(([name, v, prev, note, target], i) => `<div class="fr" data-tip="${esc(name)}: ${v == null ? 'not yet known' : Math.round(v).toLocaleString('en-IN')}${target ? '\nTarget ' + Math.round(target).toLocaleString('en-IN') : ''}"><span class="fl">${name}</span><span class="fb"><i style="width:${v == null ? 0 : Math.max(2, 100 * logs[i] / max)}%"></i></span><span class="fv">${v == null ? '<span class="na">after the event starts</span>' : int(v)}</span><span class="fc">${v != null && prev ? pct(v / prev) + ' ' + note : ''}</span></div>`).join('')}</div><p class="note">Bar length uses a log scale so small stages stay visible. Sessions and impressions are anonymous event counts, so the step into identified people is a ratio, not the same people followed through.</p>`;
  }

  UI.views.overview = function () {
    const ws = S.ws(), asOf = S.asOf(), m = E.metrics(ws, asOf), t = m.totals, g = m.target || {}, p = m.projection;
    const verdicts = R.evaluate(ws, asOf, S.overlay().settings.rules);
    const expRegs = g.registration_goal ? R.expectedBy(ws, { planned_start_at: E.week1(ws) }, asOf, g.registration_goal) : null;
    const pre = m.phase === 'pre';
    const visitorsShown = pre ? p.visitors : t.visitors;
    const tiles = [
      tile(pre ? 'Projected verified visitors' : 'Verified external visitors', int(visitorsShown), g.unique_external_visitors_goal ? `${pct(visitorsShown / g.unique_external_visitors_goal, 0)} of ${int(g.unique_external_visitors_goal)} target${pre ? ' · forecast' : ''}` : 'No target in force', g.unique_external_visitors_goal ? visitorsShown / g.unique_external_visitors_goal : null),
      tile('Registrants', int(t.registrants), g.registration_goal ? `${pct(t.registrants / g.registration_goal, 0)} of ${int(g.registration_goal)}${pre && expRegs ? ` · expected by now ${Math.round(expRegs).toLocaleString('en-IN')}` : ''}` : '', g.registration_goal ? t.registrants / g.registration_goal : null, pre && expRegs && t.registrants < expRegs * 0.85 ? 'warn' : ''),
      tile('Identified people', int(t.identified), g.identified_external_people_goal ? `${pct(t.identified / g.identified_external_people_goal, 0)} of ${int(g.identified_external_people_goal)}` : '', g.identified_external_people_goal ? t.identified / g.identified_external_people_goal : null),
      tile('Confirmed', int(t.confirmed), `${pct(t.confirmRate)} of registrants · ${int(t.waitlisted)} waitlisted · ${int(t.cancelled)} cancelled`),
      tile('Net marketing spend', inr(t.spend), g.marketing_budget_inr ? `${pct(t.spend / g.marketing_budget_inr, 0)} of ${inr(g.marketing_budget_inr)} approved` : 'No budget in force', g.marketing_budget_inr ? t.spend / g.marketing_budget_inr : null, g.marketing_budget_inr && t.spend > g.marketing_budget_inr ? 'bad' : ''),
      tile(pre ? 'Spend per confirmed registration' : 'Spend per verified visitor', inr(pre ? t.costPerConfirmed : t.costPerVisitor), pre ? `${inr(t.costPerRegistrant)} per registrant` : `${pct(t.showRate)} of registrants attended`)
    ].join('');

    const tv = [
      ['Identified external people', g.identified_external_people_goal, t.identified, null],
      ['Registrants', g.registration_goal, t.registrants, pre ? p.registrants : null],
      ['Verified external visitors', g.unique_external_visitors_goal, pre ? null : t.visitors, pre ? p.visitors : null],
      ['Net spend (limit)', g.marketing_budget_inr, t.spend, null]
    ].map(([name, tg, act, fc], i) => { const f = i === 3 ? inr : int; const basis = fc ?? act; const gap = tg != null && basis != null && !(pre && i < 3 && fc == null) ? basis - tg : null; return [name, tg == null ? NA : f(tg), act == null ? '<span class="na">not yet</span>' : f(act), tg && act != null ? pct(act / tg, 0) : NA, fc == null ? '' : f(fc) + ' <span class="tag">forecast</span>', gap == null ? '' : i === 3 ? `<span class="${gap <= 0 ? 'pos' : 'neg'}">${f(Math.abs(gap))} ${gap <= 0 ? 'left' : 'over'}</span>` : `<span class="${gap >= 0 ? 'pos' : 'neg'}">${gap >= 0 ? '+' : '−'}${f(Math.abs(gap))}</span>`]; });

    const pace = paceSeries(ws, m);
    const exp = c => c.target_registrations ? R.expectedBy(ws, c, asOf, c.target_registrations) : null;
    const campRows = m.campaigns.map(c => { const v = verdicts.find(x => x.campaign_id === c.campaign_id) || {}; const e = exp(c); return { attrs: ` class="click" data-act="open-campaign" data-id="${esc(c.campaign_id)}" tabindex="0"`, cells: [`<b>${esc(c.campaign_name)}</b><small>${esc(c.owner_name || '')} · ${esc(c.status || c.channel || '')}</small>`, inr(c.spend) + (c.budget_inr ? `<small>of ${inr(c.budget_inr)}</small>` : ''), int(c.registrants) + (c.target_registrations ? `<small>${e >= 1 ? pct(c.registrants / e, 0) + ' of pace' : 'target ' + int(c.target_registrations)}</small>` : ''), pct(c.confirmRate, 0), inr(c.costPerConfirmed), pre ? NA : int(c.visitors), pre ? NA : inr(c.costPerVisitor), chip(v.verdict)] }; });
    const unattributed = !pre && t.visitors - t.attributedVisitors > 0 ? `<p class="note">${int(t.visitors - t.attributedVisitors)} verified visitors have no campaign (${int(t.walkins)} walk ins without a registration).</p>` : '';

    const overdue = (ws.tables.tasks || []).filter(x => x.status !== 'done' && x.due_date && x.due_date < asOf);
    const attention = [
      ...verdicts.filter(v => v.verdict === 'stop' || v.verdict === 'change').map(v => `<li>${chip(v.verdict)}<div><b>${esc(v.campaign_name)}</b><span>${esc(v.reason)}</span></div><button class="mini" data-act="tab" data-tab="decide">Decide</button></li>`),
      ...overdue.map(x => `<li><span class="chip v-change"><b>!</b>Overdue</span><div><b>${esc(x.title)}</b><span>${esc(x.owner_name)} · due ${dm(x.due_date)}</span></div><button class="mini" data-act="tab" data-tab="execute">Open</button></li>`)
    ];
    const steps = [['overview', 'Measure', 'Funnel, targets, forecast'], ['diagnose', 'Diagnose', 'Bottlenecks and drivers'], ['decide', 'Decide', 'Scale, change, stop'], ['execute', 'Execute', 'Owners and deadlines'], ['campaigns', 'Update', 'Log new results'], ['analyst', 'Ask', 'AI analyst']];
    const q = ws.report;
    const dups = Object.entries(q.duplicates).map(([k, v]) => `${v} in ${k}`).join(', ');

    return `
    <ol class="flow" aria-label="Weekly growth review">${steps.map(([k, n, d], i) => `<li><button data-act="${k === 'analyst' ? 'chat-open' : 'tab'}" data-tab="${k}"><i>${i + 1}</i><b>${n}</b><span>${d}</span></button></li>`).join('')}</ol>
    <div class="tiles">${tiles}</div>
    ${card('Targets against actuals', table(['Measure', n0('Target'), n0('Actual to date'), n0('Attained'), n0('Projected at event'), n0('Gap to target')], tv) + `<p class="note">Target in force: <b>${esc(g.target_version || 'none')}</b>${g.effective_at ? ' from ' + day(g.effective_at) : ''}. ${m.targetVersions.length > 1 ? 'Earlier version: ' + m.targetVersions.slice(0, -1).map(v => `${esc(v.target_version)} (${int(v.registration_goal)} registrants, ${int(v.unique_external_visitors_goal)} visitors, ${inr(v.marketing_budget_inr)})`).join('; ') + '. ' : ''}${esc(p.basis)}</p>`, '<button class="mini" data-act="edit-target">Edit target</button>')}
    <div class="two">
      ${card('Funnel to date', funnelCard(ws, m))}
      ${card('Registrations against target pace', C.line(pace.labels, pace.series, { xName: 'Week', label: 'cumulative registrations by week', height: 250 }))}
    </div>
    ${card('Campaigns', table(['Campaign', n0('Spend'), n0('Registrants'), n0('Confirmed'), n0('Per confirmed'), n0('Visitors'), n0('Per visitor'), 'Verdict'], campRows) + unattributed)}
    <div class="two">
      ${card('Needs attention', attention.length ? `<ul class="attention">${attention.join('')}</ul>` : '<p class="empty">No stop or change verdicts and no overdue tasks on this date.</p>')}
      ${card('How these numbers are counted', `<ul class="plain"><li>Goals count external people only. ${Object.entries(m.peopleTypes).filter(([k]) => k !== 'external').map(([k, v]) => `${v} ${esc(k)}`).join(', ') || 'No other identity types'} excluded.</li><li>A visitor needs a check in that is admitted and verified. Denied or pending scans do not count.</li><li>Duplicate source records removed: ${dups || 'none'}.${Object.keys(q.conflicts).length ? ` <b class="neg">Conflicting rows share an ID: ${esc(JSON.stringify(q.conflicts))}</b>` : ''}</li><li>Registration status is the latest version on or before ${day(asOf)}.</li><li>Spend is the net ledger amount, so credits reduce it.</li></ul>`)}
    </div>`;
  };

  /* ---------- campaigns ---------- */
  const CHANNELS = ['college_squads', 'college_partnerships', 'ambassadors', 'referrals', 'whatsapp_reminders', 'paid_social', 'paid_social_creators', 'creators', 'organic_search', 'community_groups', 'organic_community', 'email', 'offline', 'other'];
  const STATUS = ['planned', 'active', 'paused', 'stopped', 'scaled', 'completed'];
  UI.campaignForm = function (c) {
    c = c || {};
    const f = UI.field;
    return `<div class="formgrid">
      ${f('Campaign name', `<input name="campaign_name" required value="${esc(c.campaign_name || '')}">`)}
      ${f('Channel', `<input name="channel" list="channels" value="${esc(c.channel || '')}"><datalist id="channels">${CHANNELS.map(x => `<option value="${x}">`).join('')}</datalist>`)}
      ${f('Owner', `<select name="owner_name">${owners().map(o => opt(o, o, c.owner_name || S.user)).join('')}</select>`)}
      ${f('Status', `<select name="status">${[''].concat(STATUS).map(x => opt(x, x || 'not set', c.status)).join('')}</select>`)}
      ${f('Budget (₹)', `<input name="budget_inr" type="number" min="0" value="${esc(c.budget_inr ?? '')}">`)}
      ${f('Target registrations', `<input name="target_registrations" type="number" min="0" value="${esc(c.target_registrations ?? '')}">`)}
      ${f('Target visitors', `<input name="target_visitors" type="number" min="0" value="${esc(c.target_visitors ?? '')}">`)}
      ${f('Start', `<input name="planned_start_at" type="date" value="${esc(String(c.planned_start_at || '').slice(0, 10))}">`)}
      ${f('End', `<input name="planned_end_at" type="date" value="${esc(String(c.planned_end_at || '').slice(0, 10))}">`)}
      ${f('Audience', `<input name="target_audience" value="${esc(c.target_audience || '')}">`)}
      ${f('Objective', `<input name="objective" value="${esc(c.objective || '')}">`)}
    </div>`;
  };
  UI.readCampaign = function (form) {
    const d = Object.fromEntries(new FormData(form));
    for (const k of ['budget_inr', 'target_registrations', 'target_visitors']) d[k] = d[k] === '' ? null : Math.max(0, Number(d[k]));
    if (d.planned_start_at) d.planned_start_at += ' 09:00:00'; else d.planned_start_at = null;
    if (d.planned_end_at) d.planned_end_at += ' 20:00:00'; else d.planned_end_at = null;
    d.status = d.status || null;
    const o = { 'Om Prakash Lenka': 'T01', 'Meera Iyer': 'T03', 'Arjun Verma': 'T04', 'Nisha Rao': 'T05', 'Dev Malhotra': 'T06' };
    d.owner_id = o[d.owner_name] || null;
    return d;
  };

  UI.views.campaigns = function () {
    const ws = S.ws(), asOf = S.asOf(), m = E.metrics(ws, asOf), pre = m.phase === 'pre';
    const verdicts = R.evaluate(ws, asOf, S.overlay().settings.rules);
    if (!UI.campaign || !m.campaigns.some(c => c.campaign_id === UI.campaign)) UI.campaign = m.campaigns[0] && m.campaigns[0].campaign_id;
    const hidden = (ws.tables.campaigns || []).length - m.campaigns.length;
    const rows = m.campaigns.map(c => ({ attrs: ` class="click ${c.campaign_id === UI.campaign ? 'sel' : ''}" data-act="open-campaign" data-id="${esc(c.campaign_id)}" tabindex="0"`, cells: [`<b>${esc(c.campaign_name)}</b><small>${esc(String(c.channel || '').replace(/_/g, ' '))}</small>`, esc(c.owner_name || ''), esc(c.status || 'not set'), c.budget_inr == null ? NA : inr(c.budget_inr), inr(c.spend), int(c.identified), int(c.registrants), int(c.confirmed), chip((verdicts.find(v => v.campaign_id === c.campaign_id) || {}).verdict)] }));
    const list = card('All campaigns', table(['Campaign', 'Owner', 'Status', n0('Budget'), n0('Spend'), n0('Identified'), n0('Registrants'), n0('Confirmed'), 'Verdict'], rows) + (hidden ? `<p class="note">${hidden} campaign(s) were created after ${day(asOf)} and are hidden.</p>` : ''), '<button data-act="new-campaign">New campaign</button>');
    const c = m.campaigns.find(x => x.campaign_id === UI.campaign);
    if (!c) return list;
    const v = verdicts.find(x => x.campaign_id === c.campaign_id) || {};
    const s = E.snapshot(ws, asOf);
    const daily = s.daily.filter(d => d.campaign_id === c.campaign_id).sort((a, b) => String(b.activity_date).localeCompare(String(a.activity_date)));
    const show = UI.state.allDays ? daily : daily.slice(0, 14);
    const cell = (r, k) => `<input class="cell" type="number" data-change="daily" data-id="${esc(r.activity_id)}" data-col="${k}" data-fkey="d-${esc(r.activity_id)}-${k}" value="${esc(r[k] ?? 0)}" aria-label="${k} on ${esc(r.activity_date)}">`;
    const dailyT = table(['Date', n0('Spend ₹'), n0('Impressions'), n0('Clicks'), n0('Reach'), n0('Sessions'), n0('Form starts'), ''], show.map(r => [`${dm(r.activity_date)}`, cell(r, 'marketing_spend_inr'), cell(r, 'impressions'), cell(r, 'clicks'), cell(r, 'reported_reach'), cell(r, 'landing_page_sessions'), cell(r, 'registration_starts'), `<button class="icon" data-act="del-daily" data-id="${esc(r.activity_id)}" title="Delete this daily record" aria-label="Delete ${esc(r.activity_date)}">✕</button>`]), 'edit');
    const weeks = m.weekly.map(w => (w.byCampaign[c.campaign_id] || {}).registrants || 0);
    const target = c.target_registrations ? m.weekly.map((w, i) => { const end = w.end < asOf ? w.end : asOf; const prev = i ? R.expectedBy(ws, c, m.weekly[i - 1].end, c.target_registrations) : 0; return Math.max(0, R.expectedBy(ws, c, end, c.target_registrations) - prev); }) : null;
    const chart = C.columns(m.weekly.map(w => 'W' + w.week), [{ name: 'Registrations', color: '--s1', values: weeks }].concat(target ? [{ name: 'Plan', color: '--s2', values: target.map(Math.round) }] : []), { height: 200, label: 'weekly registrations for ' + c.campaign_name });
    const partners = s.partners.filter(p => p.campaign_id === c.campaign_id);
    const tasks = (ws.tables.tasks || []).filter(t => t.campaign_id === c.campaign_id);
    const detail = `
    ${card(esc(c.campaign_name), `<p class="lead">${esc(c.objective || '')}</p><p class="note">${esc(c.target_audience || '')}</p>
      <div class="tiles small">${tile('Spend', inr(c.spend), c.budget_inr ? `of ${inr(c.budget_inr)}` : 'no budget set', c.budget_inr ? c.spend / c.budget_inr : null)}${tile('Registrants', int(c.registrants), c.target_registrations ? `of ${int(c.target_registrations)}` : 'no target set', c.target_registrations ? c.registrants / c.target_registrations : null)}${tile('Confirmed', int(c.confirmed), pct(c.confirmRate) + ' of registrants')}${tile('Per confirmed', inr(c.costPerConfirmed), `${inr(c.costPerRegistrant)} per registrant`)}${pre ? '' : tile('Visitors', int(c.visitors), `${pct(c.showRate)} show up · ${inr(c.costPerVisitor)} each`)}</div>
      <div class="verdict v-${v.verdict}">${chip(v.verdict)}<div><b>${esc(v.reason || '')}</b><span>${esc(v.action || '')}</span></div><button class="mini" data-act="task-from-verdict" data-id="${esc(c.campaign_id)}">Create task</button></div>${chart}`, `<button class="mini" data-act="edit-campaign" data-id="${esc(c.campaign_id)}">Edit campaign</button><button data-act="log-results" data-id="${esc(c.campaign_id)}">Log results</button>`)}
    ${partners.length ? card(c.strategy === 'squads' ? 'Colleges' : c.strategy === 'captains' ? 'Captains' : 'Partners', v.detail ? table(v.detailCols.map(x => x[1]), v.detail.map(r => v.detailCols.map(([k]) => k === 'verdict' ? chip(r[k]) : k === 'signed_on' ? dm(r[k]) : esc(r[k] ?? '')))) : '<p class="empty">No measurement yet.</p>', `<button class="mini" data-act="add-partner" data-id="${esc(c.campaign_id)}">Add partner</button>`) : ''}
    ${card('Daily platform and spend records', dailyT + (daily.length > 14 ? `<button class="mini ghost" data-act="toggle-days">${UI.state.allDays ? 'Show last 14' : 'Show all ' + daily.length}</button>` : ''), '<span class="note">Edit any figure; every screen recalculates.</span>')}
    ${card('Tasks for this campaign', table(['Task', 'Owner', 'Due', 'Status'], tasks.map(t => [esc(t.title), esc(t.owner_name), dm(t.due_date), esc(t.status)])), `<button class="mini" data-act="new-task" data-id="${esc(c.campaign_id)}">Add task</button>`)}`;
    return list + detail;
  };

  UI.TABS = TABS; UI.CHANNELS = CHANNELS; UI.STATUS = STATUS;
  GC.ui = UI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
