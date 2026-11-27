/* Decision rules (scale, change, stop, wait) and deterministic diagnosis. Pure functions. */
(function (root) {
  const GC = root.GC || (root.GC = {});
  const E = GC.engine || require('./engine.js');
  const M = GC.model || require('./model.js');
  const R = {};
  const inr = v => '₹' + Math.round(v).toLocaleString('en-IN');
  const pct = (v, d) => (v * 100).toFixed(d == null ? 0 : d) + '%';
  const f1 = v => (Math.round(v * 10) / 10).toString();

  /* direction 'higher': scale when value >= scale, stop when value < stop. 'lower': scale when <= scale, stop when > stop. */
  R.DEFAULTS = {
    squads: { label: 'Median registrations per college in its first 14 days', direction: 'higher', scale: 16, stop: 10, unit: 'count', minSample: 5, sampleLabel: 'colleges past day 14',
      actions: { scale: 'Sign 5 more colleges this week and release the next tranche of squad fees', change: 'Swap the incentive and add department level reps in weak colleges', stop: 'Close the weakest colleges and move their ₹2,500 fees to referrals', wait: 'Hold spend at the pilot cap until 5 colleges pass day 14' } },
    captains: { label: 'Registrations per captain per week', direction: 'higher', scale: 1.4, stop: 0.8, unit: 'rate', minSample: 20, sampleLabel: 'captains with 14+ days',
      actions: { scale: 'Recruit 10 more captains', change: 'Coach captains below pace with a new share kit and pair them with top captains', stop: 'Drop captains below 0.8 a week and stop recruiting', wait: 'Wait for 20 captains to complete 14 days' } },
    referrals: { label: 'Referred registrations for every non referred registration', direction: 'higher', scale: 0.20, stop: 0.10, unit: 'pct', minSample: 300, sampleLabel: 'non referred registrations since launch', minDays: 14,
      actions: { scale: 'Promote the crew unlock in every confirmation message', change: 'Lower the unlock from 3 friends to 2 and show progress after sign up', stop: 'Stop reward spend and keep only the share link', wait: 'Keep the unlock live and read it after 14 days and 300 registrations' } },
    showup: { label: 'Reconfirmed within the last 3 days, share of confirmed', direction: 'higher', scale: 0.70, stop: 0.50, unit: 'pct', minSample: 300, sampleLabel: 'confirmed registrants at T minus 3',
      actions: { scale: 'Send the full reminder sequence and keep the 30% holdout until the day 1 read', change: 'Ask captains to call people who have not reconfirmed', stop: 'Change message and send time; cut paid reminders for day 2 if day 1 lift is under 1 point', wait: 'Reminders open 3 days before the event' } },
    social: { label: 'Spend per confirmed registration', direction: 'lower', scale: 120, stop: 200, unit: 'inr', minSpend: 10000, minSample: 50, sampleLabel: 'confirmed registrations (or ₹10,000 spent)',
      actions: { scale: 'Move reserve money into the winning ad set and creator', change: 'Keep the cap, replace the weakest creative and narrow to retargeting', stop: 'Pause paid social now and move the unspent budget to the best passing channel', wait: 'Spend up to ₹10,000 before judging' } },
    alwayson: { label: 'Spend per confirmed registration', direction: 'lower', scale: 100, stop: 150, unit: 'inr', minSpend: 5000, minSample: 50, sampleLabel: 'confirmed registrations (or ₹5,000 spent)',
      actions: { scale: 'Keep funding and refresh community posts weekly', change: 'Review search pages and community posting times', stop: 'Cut spend to organic only', wait: 'Spend up to ₹5,000 before judging' } },
    generic: { label: 'Spend per confirmed registration', direction: 'lower', scale: 90, stop: 150, unit: 'inr', minSpend: 15000, minSample: 50, sampleLabel: 'confirmed registrations (or ₹15,000 spent)',
      actions: { scale: 'Add budget in steps of 20% while cost holds', change: 'Fix the weakest funnel stage before adding money', stop: 'Pause and move the money to channels under the scale line', wait: 'Collect more data before judging' } },
    genericFinal: { label: 'Spend per verified visitor', direction: 'lower', scale: 110, stop: 200, unit: 'inr', minSpend: 5000, minSample: 50, sampleLabel: 'verified visitors (or ₹5,000 spent)', showGuard: 0.6,
      actions: { scale: 'Repeat next edition with more budget', change: 'Repeat only after fixing show up or cost', stop: 'Do not repeat in this form; redesign before spending', wait: 'Not enough data to judge' } }
  };

  R.fmtValue = (v, unit) => v == null ? 'no data' : unit === 'inr' ? inr(v) : unit === 'pct' ? pct(v) : unit === 'rate' ? (Math.round(v * 100) / 100).toString() : f1(v);
  R.bands = function (c) {
    const f = v => R.fmtValue(v, c.unit);
    return c.direction === 'higher' ? { scale: `${f(c.scale)} or more`, change: `${f(c.stop)} to below ${f(c.scale)}`, stop: `below ${f(c.stop)}` }
      : { scale: `${f(c.scale)} or less`, change: `above ${f(c.scale)} up to ${f(c.stop)}`, stop: `above ${f(c.stop)}` };
  };
  R.judge = function (v, c) {
    if (v == null) return 'wait';
    if (c.direction === 'higher') return v >= c.scale ? 'scale' : v < c.stop ? 'stop' : 'change';
    return v <= c.scale ? 'scale' : v > c.stop ? 'stop' : 'change';
  };

  /* ---------- strategy specific measurements ---------- */
  const extRegs = (s, camp) => { const seen = new Set(); return s.registrations.filter(r => r.campaign_id === camp && s.isExt(r.person_id) && !seen.has(r.person_id) && seen.add(r.person_id)); };
  function measureSquads(ws, s, c, asOf, cfg) {
    const colleges = s.partners.filter(p => p.campaign_id === c.campaign_id && p.partner_type === 'college');
    const regs = extRegs(s, c.campaign_id);
    const detail = colleges.map(p => {
      const start = String(p.signed_on).slice(0, 10), end = E.addDays(start, 13);
      const mine = regs.filter(r => r.partner_id === p.partner_id);
      const d14 = mine.filter(r => String(r.registered_at).slice(0, 10) <= end).length;
      const mature = end <= asOf;
      return { id: p.partner_id, name: p.partner_name, signed_on: start, days: E.daysBetween(start, asOf) + 1, total: mine.length, first14: d14, mature, verdict: mature ? R.judge(d14, cfg) : 'wait' };
    });
    const mature = detail.filter(d => d.mature);
    return { value: mature.length ? E.median(mature.map(d => d.first14)) : null, sample: mature.length, enough: mature.length >= cfg.minSample, detail, detailCols: [['name', 'College'], ['signed_on', 'Signed'], ['days', 'Days live'], ['first14', 'First 14 days'], ['total', 'All registrations'], ['verdict', 'Verdict']] };
  }
  function measureCaptains(ws, s, c, asOf, cfg) {
    const caps = s.partners.filter(p => p.campaign_id === c.campaign_id && p.partner_type === 'captain' && p.status !== 'dropped');
    const regs = extRegs(s, c.campaign_id);
    const detail = caps.map(p => {
      const start = String(p.signed_on).slice(0, 10), days = E.daysBetween(start, asOf) + 1;
      const mine = regs.filter(r => r.partner_id === p.partner_id).length;
      const weekly = days > 0 ? mine / (days / 7) : null;
      return { id: p.partner_id, name: p.partner_name, signed_on: start, days, total: mine, weekly: weekly == null ? null : Math.round(weekly * 100) / 100, mature: days >= 14, verdict: days >= 14 ? R.judge(weekly, cfg) : 'wait' };
    }).sort((a, b) => (a.weekly ?? 0) - (b.weekly ?? 0));
    const mature = detail.filter(d => d.mature);
    const weeks = mature.reduce((a, d) => a + d.days / 7, 0), total = mature.reduce((a, d) => a + d.total, 0);
    return { value: weeks ? total / weeks : null, sample: mature.length, enough: mature.length >= cfg.minSample, detail, detailCols: [['name', 'Captain'], ['signed_on', 'Joined'], ['days', 'Days'], ['total', 'Registrations'], ['weekly', 'Per week'], ['verdict', 'Verdict']] };
  }
  function measureReferrals(ws, s, c, asOf, cfg) {
    const launch = String(c.planned_start_at || '').slice(0, 10);
    const seen = new Set();
    const since = s.registrations.filter(r => s.isExt(r.person_id) && !seen.has(r.person_id) && seen.add(r.person_id) && String(r.registered_at).slice(0, 10) >= launch);
    const referred = since.filter(r => r.campaign_id === c.campaign_id || r.referred_by).length;
    const non = since.length - referred;
    const days = E.daysBetween(launch, asOf) + 1;
    return { value: non ? referred / non : null, sample: non, enough: non >= cfg.minSample && days >= (cfg.minDays || 0), extra: `${referred} referred and ${non} non referred in ${Math.max(days, 0)} days since launch on ${launch}`, notStarted: asOf < launch };
  }
  function measureShowup(ws, s, c, asOf, cfg) {
    const ev = E.eventDates(ws), open = E.addDays(ev.start, -3);
    const confirmed = s.registrations.filter(r => s.isExt(r.person_id) && s.statusOf(r.registration_id) === 'confirmed');
    const re = new Set(s.interactions.filter(i => i.event_type === 'reconfirmed' && String(i.occurred_at).slice(0, 10) >= open).map(i => i.person_id));
    const hold = confirmed.filter(r => String(r.holdout) === '1');
    const eligible = confirmed.filter(r => String(r.holdout) !== '1');
    const value = asOf >= open && eligible.length ? eligible.filter(r => re.has(r.person_id)).length / eligible.length : null;
    let extra = asOf < open ? `Reconfirmation opens on ${open}` : `${eligible.length} contacted, ${hold.length} held out`;
    let lift = null;
    if (asOf >= ev.start && hold.length >= 100 && eligible.length >= 100) {
      const came = new Set(s.verified.filter(x => String(x.occurred_at).slice(0, 10) === ev.start).map(x => x.person_id));
      const a = eligible.filter(r => came.has(r.person_id)).length / eligible.length, h = hold.filter(r => came.has(r.person_id)).length / hold.length;
      lift = a - h; extra += `. Day 1 lift ${(lift * 100).toFixed(1)} points (${pct(a, 1)} reminded against ${pct(h, 1)} held out): ` + (lift >= 0.04 ? 'send to everyone for day 2' : lift < 0.01 ? 'stop paid reminders for day 2' : 'keep the split and keep measuring');
    }
    return { value, sample: eligible.length, enough: value != null && eligible.length >= cfg.minSample, extra, notStarted: asOf < String(c.planned_start_at || '').slice(0, 10), lift };
  }
  function measureCost(ws, s, c, asOf, cfg, m, final) {
    const n = final ? m.visitors : m.confirmed;
    const value = n ? m.spend / n : (m.spend > 0 ? Infinity : null);
    const enough = (n >= cfg.minSample) || (m.spend >= cfg.minSpend);
    return { value: value === Infinity ? 1e9 : value, sample: n, enough: enough && value != null, extra: `${inr(m.spend)} spent, ${n} ${final ? 'verified visitors' : 'confirmed registrations'}, ${m.confirmed} confirmed of ${m.registrants} registrations` };
  }

  R.config = function (ws, campaign, final, overrides) {
    const key = campaign.strategy && R.DEFAULTS[campaign.strategy] ? campaign.strategy : final ? 'genericFinal' : 'generic';
    return Object.assign({ key }, R.DEFAULTS[key], (overrides || {})[key] || {});
  };

  R.evaluate = function (ws, asOf, overrides) {
    const m = E.metrics(ws, asOf), s = E.snapshot(ws, asOf);
    const out = [];
    for (const c of m.campaigns) {
      const final = m.phase === 'final';
      const cfg = R.config(ws, c, final, overrides);
      let x;
      if (cfg.key === 'squads') x = measureSquads(ws, s, c, asOf, cfg);
      else if (cfg.key === 'captains') x = measureCaptains(ws, s, c, asOf, cfg);
      else if (cfg.key === 'referrals') x = measureReferrals(ws, s, c, asOf, cfg);
      else if (cfg.key === 'showup') x = measureShowup(ws, s, c, asOf, cfg);
      else x = measureCost(ws, s, c, asOf, cfg, c, cfg.key === 'genericFinal');
      const start = String(c.planned_start_at || '').slice(0, 10);
      let verdict = x.enough ? R.judge(x.value, cfg) : 'wait';
      let note = '', guarded = false;
      if (x.notStarted || (start && asOf < start)) { verdict = 'wait'; note = `Starts ${start}.`; }
      if (verdict === 'scale' && !final && ['squads', 'captains'].includes(cfg.key) && c.registrants >= 30 && c.confirmRate < 0.85) { verdict = 'change'; guarded = true; note = `Only ${pct(c.confirmRate)} confirm against a guard of 85%.`; }
      if (verdict === 'scale' && cfg.showGuard && c.showRate != null && c.showRate < cfg.showGuard) { verdict = 'change'; guarded = true; note = `Only ${pct(c.showRate)} of registrants attended against a guard of ${pct(cfg.showGuard)}.`; }
      const valueText = x.value === 1e9 ? 'spend with no result' : R.fmtValue(x.value, cfg.unit);
      const sampleText = x.notStarted ? 'not started yet' : `${x.sample} ${cfg.sampleLabel}` + (x.enough ? '' : `; needs ${cfg.minSample}${cfg.minDays ? ' and ' + cfg.minDays + ' days' : ''}`);
      const bands = R.bands(cfg);
      const line = guarded ? `That clears the scale line of ${bands.scale}, but the guard holds it back. ${note}` : `${verdict === 'scale' ? 'Scale' : verdict === 'stop' ? 'Stop' : 'Change'} line is ${bands[verdict]}. ${note}`;
      const reason = verdict === 'wait' ? (note || `Not enough evidence yet: ${sampleText}.`) : `${cfg.label}: ${valueText}. ${line}`.trim();
      const owner = c.owner_name || 'Om Prakash Lenka';
      out.push({
        campaign_id: c.campaign_id, campaign_name: c.campaign_name, strategy: cfg.key, owner, verdict, metric: cfg.label, value: x.value, value_text: valueText, bands, unit: cfg.unit, config: cfg,
        sample_text: sampleText, sample: x.sample, enough: x.enough, reason, extra: x.extra || '', detail: x.detail || null, detailCols: x.detailCols || null,
        action: cfg.actions[verdict], spend: c.spend, budget: c.budget_inr ?? null,
        task: { title: `${c.campaign_name}: ${cfg.actions[verdict]}`, campaign_id: c.campaign_id, owner_name: owner, due_date: E.addDays(asOf, verdict === 'stop' ? 1 : 3), priority: verdict === 'stop' ? 'high' : verdict === 'wait' ? 'low' : 'medium', notes: reason }
      });
    }
    return out;
  };

  /* expected cumulative registrations for a campaign by a date, following the pacing curve if one exists */
  R.expectedBy = function (ws, c, asOf, total) {
    const w1 = E.week1(ws), curve = (ws.meta.assumptions || {}).pacing_curve, ev = E.eventDates(ws);
    if (total == null) return null;
    if (asOf >= ev.start) return total;
    const start = String(c && c.planned_start_at || w1).slice(0, 10);
    const startWeek = Math.max(1, Math.floor(E.daysBetween(w1, start) / 7) + 1);
    if (!curve) {
      const span = E.daysBetween(start, ev.start); if (span <= 0) return null;
      return total * Math.max(0, Math.min(1, (E.daysBetween(start, asOf) + 1) / span));
    }
    const arr = M.weeklyTargets(total, curve, startWeek);
    const d = E.daysBetween(w1, asOf); if (d < 0) return 0;
    const wk = Math.floor(d / 7), frac = (d % 7 + 1) / 7;
    if (wk >= arr.length) return total;
    const prev = wk > 0 ? arr[wk - 1] : 0;
    return prev + (arr[wk] - prev) * frac;
  };

  /* Week 6 gate: a channel may buy stretch volume only after it clears these on 28 February. */
  R.STRETCH_GATE = { date: '2027-02-28', confirm: 0.88, channels: { squads: { line: 18, minSample: 10, text: 'median 18 or more in the first 14 days across at least 10 colleges' }, captains: { line: 1.55, minSample: 20, text: '1.55 or more registrations per captain per week across at least 20 captains' }, referrals: { line: 0.25, minSample: 300, text: '0.25 or more referred per non referred registration on at least 300 non referred' } } };
  R.stretchGate = function (ws, asOf, overrides) {
    const verdicts = R.evaluate(ws, asOf, overrides), m = E.metrics(ws, asOf), G = R.STRETCH_GATE;
    return Object.entries(G.channels).map(([key, g]) => {
      const v = verdicts.find(x => x.strategy === key); if (!v) return null;
      const c = m.campaigns.find(x => x.campaign_id === v.campaign_id);
      const sampleOk = v.sample >= g.minSample && v.value != null;
      const volumeOk = sampleOk && v.value >= g.line, confirmOk = c.confirmRate != null && c.confirmRate >= G.confirm;
      return { key, campaign_id: v.campaign_id, campaign_name: v.campaign_name, rule: g.text, value_text: v.value_text, sample: v.sample, minSample: g.minSample, confirmRate: c.confirmRate, status: !sampleOk ? 'pending' : volumeOk && confirmOk ? 'pass' : 'fail' };
    }).filter(Boolean);
  };

  /* ---------- diagnosis ---------- */
  R.STAGES = [
    ['ctr', 'Click through', 'impressions to clicks'], ['sessionPerClick', 'Landing', 'clicks to sessions'], ['idPerSession', 'Identification', 'sessions to identified people'],
    ['regPerId', 'Registration', 'identified to registered'], ['confirmRate', 'Confirmation', 'registered to confirmed'], ['showRate', 'Show up', 'registered to attended']
  ];
  R.diagnose = function (ws, asOf) {
    const m = E.metrics(ws, asOf);
    const live = m.campaigns.filter(c => c.spend > 0 || c.registrants > 0);
    const med = Object.fromEntries(R.STAGES.map(([k]) => [k, E.median(live.map(c => c[k]))]));
    const per = live.map(c => {
      const stages = R.STAGES.map(([k, name, desc]) => ({ key: k, name, desc, value: c[k], median: med[k], index: c[k] != null && med[k] ? c[k] / med[k] : null })).filter(x => x.value != null);
      const usable = stages.filter(x => x.index != null && (x.key === 'ctr' || x.key === 'sessionPerClick' ? c.clicks > 100 : c.registrants >= 20));
      const worst = usable.length ? usable.reduce((a, b) => (b.index < a.index ? b : a)) : null;
      const best = usable.length ? usable.reduce((a, b) => (b.index > a.index ? b : a)) : null;
      return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, stages, bottleneck: worst && worst.index < 0.9 ? worst : null, strength: best && best.index > 1.1 ? best : null, small: c.registrants < 20 };
    });
    const metricKey = m.phase === 'final' ? 'costPerVisitor' : 'costPerConfirmed';
    const ranked = live.filter(c => c[metricKey] != null && c.spend > 0).slice().sort((a, b) => a[metricKey] - b[metricKey]);
    const pacing = m.campaigns.filter(c => c.target_registrations).map(c => { const exp = R.expectedBy(ws, c, asOf, c.target_registrations); return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, expected: exp, actual: c.registrants, ratio: exp ? c.registrants / exp : null }; });
    const cmp = m.phase === 'pre' ? E.compare(ws, asOf, Math.min(14, Math.max(7, Math.floor((E.daysBetween(E.week1(ws), asOf) + 1) / 2)))) : E.compare(ws, E.addDays(m.eventStart, -1), 14);
    const findings = [];
    if (ranked.length >= 2) {
      const a = ranked[0], z = ranked[ranked.length - 1], label = m.phase === 'final' ? 'verified visitor' : 'confirmed registration';
      findings.push({ tone: 'good', title: `${a.campaign_name} is the most efficient`, body: `${inr(a[metricKey])} per ${label} on ${inr(a.spend)} spend.` });
      findings.push({ tone: 'bad', title: `${z.campaign_name} is the least efficient`, body: `${inr(z[metricKey])} per ${label}, ${f1(z[metricKey] / a[metricKey])}x the best, on ${inr(z.spend)} spend (${pct(z.spend / m.totals.spend)} of all money).` });
    }
    for (const p of per) if (p.bottleneck && p.bottleneck.index < 0.8) findings.push({ tone: 'warn', campaign_id: p.campaign_id, title: `${p.campaign_name}: weak ${p.bottleneck.name.toLowerCase()}`, body: `${pct(p.bottleneck.value, 1)} ${p.bottleneck.desc} against a campaign median of ${pct(p.bottleneck.median, 1)}.` });
    for (const p of pacing) if (p.ratio != null && p.expected >= 10 && p.ratio < 0.85) findings.push({ tone: 'warn', campaign_id: p.campaign_id, title: `${p.campaign_name} is behind pace`, body: `${p.actual} registrations against ${Math.round(p.expected)} expected by ${asOf} (${pct(p.ratio)}).` });
    const d = cmp.total;
    if (d.traffic != null) findings.push({ tone: d.change >= 0 ? 'good' : 'warn', title: `Registrations ${d.change >= 0 ? 'rose' : 'fell'} by ${Math.abs(d.change)} between the last two ${cmp.current.days} day periods`, body: `Traffic effect ${d.traffic >= 0 ? '+' : ''}${Math.round(d.traffic)}, conversion effect ${d.conversion >= 0 ? '+' : ''}${Math.round(d.conversion)} (${cmp.previous.from} to ${cmp.previous.to} against ${cmp.current.from} to ${cmp.current.to}).` });
    return { asOf, phase: m.phase, medians: med, campaigns: per, ranked: ranked.map(c => ({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, value: c[metricKey], spend: c.spend })), rankMetric: metricKey, pacing, compare: cmp, findings };
  };

  GC.rules = R;
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
})(typeof globalThis !== 'undefined' ? globalThis : this);
