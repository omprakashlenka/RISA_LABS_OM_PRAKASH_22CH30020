/* CampusFest Growth Center: data engine.
 * Pure functions, no DOM. Runs in the browser and in Node (tests, slide numbers).
 * Rules (applied to every workspace, including imported data):
 *   1. Identical source IDs count once. Conflicting rows sharing an ID are flagged; the last one wins.
 *   2. A selected date means end of that day, Asia/Kolkata. Nothing after it is read.
 *   3. Registration status = latest history version effective on or before the selected date.
 *   4. Goals count external people only (internal, staff and test identities excluded).
 *   5. A visitor is a distinct external person with at least one check-in that is admitted AND verified.
 */
(function (root) {
  const GC = root.GC || (root.GC = {});
  const E = {};

  E.ID = {
    event: 'event_name', targets: 'effective_at', campaigns: 'campaign_id', daily: 'activity_id',
    people: 'person_id', interactions: 'interaction_id', registrations: 'registration_id',
    history: 'history_id', checkins: 'event_id', partners: 'partner_id', tasks: 'task_id', decisions: 'decision_id'
  };

  /* ---------- dates ---------- */
  const DAY = 86400000;
  E.toDay = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  E.fromDay = n => new Date(n * DAY).toISOString().slice(0, 10);
  E.addDays = (s, n) => E.fromDay(E.toDay(s) + n);
  E.daysBetween = (a, b) => E.toDay(b) - E.toDay(a);
  E.endOf = d => d + ' 23:59:59';

  /* ---------- decode ---------- */
  E.decode = function (dataset) {
    const tables = {};
    for (const [name, t] of Object.entries(dataset.tables)) {
      const enc = t.enc || {};
      tables[name] = t.rows.map(r => {
        const o = {};
        t.cols.forEach((c, i) => { let v = r[i]; if (enc[c] && typeof v === 'number') v = enc[c][v]; o[c] = v === undefined ? null : v; });
        return o;
      });
    }
    return { meta: Object.assign({}, dataset.meta), tables, dictionary: dataset.dictionary || {} };
  };

  /* ---------- user changes overlay ---------- */
  E.emptyOverlay = () => ({ edits: {}, adds: {}, deletes: {} });
  E.applyOverlay = function (tables, overlay) {
    if (!overlay) return tables;
    const out = {};
    const names = new Set([...Object.keys(tables), ...Object.keys(overlay.adds || {})]);
    for (const name of names) {
      const id = E.ID[name];
      let rows = (tables[name] || []).slice();
      const del = new Set((overlay.deletes || {})[name] || []);
      const edits = (overlay.edits || {})[name] || {};
      const adds = (overlay.adds || {})[name] || [];
      if (adds.length) rows = rows.concat(adds.map(a => Object.assign({}, a)));
      if (del.size) rows = rows.filter(r => !del.has(String(r[id])));
      if (Object.keys(edits).length) rows = rows.map(r => edits[String(r[id])] ? Object.assign({}, r, edits[String(r[id])]) : r);
      out[name] = rows;
    }
    return out;
  };

  /* ---------- deduplication ---------- */
  E.dedupe = function (tables) {
    const out = {}, report = { duplicates: {}, conflicts: {} };
    for (const [name, rows] of Object.entries(tables)) {
      const id = E.ID[name];
      const seen = new Map();
      let dup = 0; const conf = [];
      for (const r of rows) {
        const k = id ? String(r[id]) : JSON.stringify(r);
        if (seen.has(k)) {
          const prev = seen.get(k);
          const same = Object.keys(r).every(c => (r[c] ?? null) === (prev[c] ?? null));
          if (same) dup++; else { conf.push(k); seen.set(k, r); }
        } else seen.set(k, r);
      }
      out[name] = Array.from(seen.values());
      if (dup) report.duplicates[name] = dup;
      if (conf.length) report.conflicts[name] = conf;
    }
    return { tables: out, report };
  };

  E.build = function (decoded, overlay) {
    const merged = E.applyOverlay(decoded.tables, overlay);
    const { tables, report } = E.dedupe(merged);
    const ev = (tables.event && tables.event[0]) || {};
    return { meta: decoded.meta, event: ev, tables, report, dictionary: decoded.dictionary, _cache: new Map() };
  };

  /* ---------- helpers ---------- */
  const sum = (rows, f) => rows.reduce((a, r) => a + (Number(r[f]) || 0), 0);
  const div = (a, b) => (b ? a / b : null);
  E.div = div;
  E.median = arr => { const a = arr.filter(v => v != null && isFinite(v)).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const groupBy = (rows, key) => { const m = new Map(); for (const r of rows) { const k = typeof key === 'function' ? key(r) : r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
  E.groupBy = groupBy;

  /* ---------- snapshot as of a date ---------- */
  E.snapshot = function (ws, asOf) {
    const key = 'snap:' + asOf;
    if (ws._cache.has(key)) return ws._cache.get(key);
    const t = ws.tables, cut = E.endOf(asOf);
    const upto = (rows, f) => (rows || []).filter(r => r[f] != null && String(r[f]) <= cut);
    const people = upto(t.people, 'first_seen_at');
    const person = new Map(people.map(p => [p.person_id, p]));
    const isExt = id => { const p = person.get(id); return !!p && p.person_type === 'external'; };
    const registrations = upto(t.registrations, 'registered_at');
    const history = upto(t.history, 'effective_at');
    const latest = new Map();
    for (const h of history) {
      const c = latest.get(h.registration_id);
      if (!c || h.effective_at > c.effective_at || (h.effective_at === c.effective_at && String(h.history_id) > String(c.history_id))) latest.set(h.registration_id, h);
    }
    const checkins = upto(t.checkins, 'occurred_at');
    const verified = checkins.filter(c => c.result === 'admitted' && c.verification === 'verified');
    const visitorIds = new Set(verified.filter(c => isExt(c.person_id)).map(c => c.person_id));
    const regByPerson = new Map();
    for (const r of registrations) if (!regByPerson.has(r.person_id)) regByPerson.set(r.person_id, r);
    const snap = {
      asOf, cut, people, person, isExt, registrations, history, latest, checkins, verified, visitorIds, regByPerson,
      statusOf: regId => { const h = latest.get(regId); return h ? h.status : null; },
      daily: (t.daily || []).filter(r => r.activity_date != null && String(r.activity_date).slice(0, 10) <= asOf),
      interactions: upto(t.interactions, 'occurred_at'),
      campaigns: (t.campaigns || []).filter(c => !c.created_at || String(c.created_at) <= cut),
      partners: (t.partners || []).filter(p => !p.signed_on || String(p.signed_on).slice(0, 10) <= asOf),
      targets: (t.targets || []).filter(r => String(r.effective_at) <= cut).sort((a, b) => String(a.effective_at).localeCompare(String(b.effective_at)))
    };
    if (ws._cache.size > 40) ws._cache.clear();
    ws._cache.set(key, snap);
    return snap;
  };

  E.eventDates = ws => ({ start: String(ws.event.event_starts_at || ws.event.history_end).slice(0, 10), end: String(ws.event.event_ends_at || ws.event.history_end).slice(0, 10) });

  E.week1 = ws => {
    if (ws.meta.week1) return ws.meta.week1;
    const dates = (ws.tables.daily || []).map(r => String(r.activity_date).slice(0, 10)).sort();
    if (!dates.length) return String(ws.event.history_start || ws.event.event_starts_at).slice(0, 10);
    const d = E.toDay(dates[0]); const dow = new Date(d * DAY).getUTCDay(); // 0 Sunday
    return E.fromDay(d - ((dow + 6) % 7));
  };

  /* ---------- core metrics ---------- */
  function funnelFor(rows) {
    return {
      spend: sum(rows, 'marketing_spend_inr'), impressions: sum(rows, 'impressions'), clicks: sum(rows, 'clicks'),
      reach: sum(rows, 'reported_reach'), sessions: sum(rows, 'landing_page_sessions'), regStarts: sum(rows, 'registration_starts')
    };
  }
  function peopleFor(s, campaignId, all) {
    const match = v => all || (v || null) === campaignId;
    const identified = s.people.filter(p => p.person_type === 'external' && match(p.first_campaign_id)).length;
    const regs = []; const seen = new Set();
    for (const r of s.registrations) { if (!match(r.campaign_id) || !s.isExt(r.person_id) || seen.has(r.person_id)) continue; seen.add(r.person_id); regs.push(r); }
    const st = { confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0, other: 0 };
    let regVisitors = 0, confirmedVisitors = 0;
    for (const r of regs) {
      const x = s.statusOf(r.registration_id); if (st[x] != null) st[x]++; else st.other++;
      if (s.visitorIds.has(r.person_id)) { regVisitors++; if (x === 'confirmed') confirmedVisitors++; }
    }
    return { identified, registrants: regs.length, ...st, regVisitors, confirmedVisitors };
  }
  function ratios(m, eventStarted) {
    return Object.assign(m, {
      ctr: div(m.clicks, m.impressions), sessionPerClick: div(m.sessions, m.clicks), idPerSession: div(m.identified, m.sessions),
      regPerId: div(m.registrants, m.identified), confirmRate: div(m.confirmed, m.registrants),
      showRate: eventStarted ? div(m.regVisitors, m.registrants) : null,
      confirmedShowRate: eventStarted ? div(m.confirmedVisitors, m.confirmed) : null,
      costPerIdentified: div(m.spend, m.identified), costPerRegistrant: div(m.spend, m.registrants),
      costPerConfirmed: div(m.spend, m.confirmed), costPerVisitor: eventStarted ? div(m.spend, m.visitors) : null
    });
  }

  E.metrics = function (ws, asOf) {
    const key = 'met:' + asOf;
    if (ws._cache.has(key)) return ws._cache.get(key);
    const s = E.snapshot(ws, asOf);
    const ev = E.eventDates(ws);
    const phase = asOf < ev.start ? 'pre' : asOf < ev.end ? 'live' : 'final';
    const started = phase !== 'pre';

    const campaigns = s.campaigns.map(c => {
      const rows = s.daily.filter(d => d.campaign_id === c.campaign_id);
      const m = Object.assign({}, c, funnelFor(rows), peopleFor(s, c.campaign_id, false));
      m.visitors = m.regVisitors;
      return ratios(m, started);
    });
    const totals = Object.assign(funnelFor(s.daily), peopleFor(s, null, true));
    totals.visitors = Array.from(s.visitorIds).length;
    totals.walkins = Array.from(s.visitorIds).filter(id => !s.regByPerson.has(id)).length;
    totals.attributedVisitors = campaigns.reduce((a, c) => a + c.visitors, 0);
    ratios(totals, started);

    /* attendance detail (external, verified) */
    const ver = s.verified.filter(c => s.isExt(c.person_id));
    const byDayMap = groupBy(ver, c => String(c.occurred_at).slice(0, 10));
    const byDay = Array.from(byDayMap.keys()).sort().map(d => ({ date: d, uniques: new Set(byDayMap.get(d).map(c => c.person_id)).size }));
    const first = new Map();
    for (const c of ver) { const k = c.person_id + '|' + String(c.occurred_at).slice(0, 10); if (!first.has(k) || c.occurred_at < first.get(k).occurred_at) first.set(k, c); }
    const hourMap = new Map();
    for (const c of first.values()) { const k = String(c.occurred_at).slice(0, 13); hourMap.set(k, (hourMap.get(k) || 0) + 1); }
    const byHour = Array.from(hourMap.keys()).sort().map(k => ({ date: k.slice(0, 10), hour: Number(k.slice(11, 13)), count: hourMap.get(k) }));
    const daysPer = new Map(); for (const k of first.keys()) { const p = k.split('|')[0]; daysPer.set(p, (daysPer.get(p) || 0) + 1); }
    const scan = new Set(ver.filter(c => c.source === 'scanner').map(c => c.person_id));
    const attendance = {
      byDay, byHour, multiDay: Array.from(daysPer.values()).filter(v => v > 1).length,
      visitDays: first.size,
      manualOnly: Array.from(s.visitorIds).filter(id => !scan.has(id)).length,
      verifiedScannerRows: s.verified.filter(c => c.source === 'scanner').length,
      verifiedManualRows: s.verified.filter(c => c.source === 'manual').length,
      deniedRows: s.checkins.filter(c => c.result === 'denied').length,
      pendingRows: s.checkins.filter(c => c.result === 'pending').length,
      deniedOrPendingOnlyPeople: new Set(s.checkins.filter(c => !s.visitorIds.has(c.person_id) && !(c.result === 'admitted' && c.verification === 'verified') && s.isExt(c.person_id)).map(c => c.person_id)).size
    };

    const peopleTypes = {}; for (const p of s.people) peopleTypes[p.person_type] = (peopleTypes[p.person_type] || 0) + 1;

    const target = s.targets.length ? s.targets[s.targets.length - 1] : null;
    const out = {
      asOf, phase, eventStart: ev.start, eventEnd: ev.end, daysToEvent: E.daysBetween(asOf, ev.start),
      target, targetVersions: s.targets, totals, campaigns, attendance, peopleTypes,
      weekly: E.weekly(ws, asOf)
    };
    out.projection = E.projection(ws, out);
    ws._cache.set(key, out);
    return out;
  };

  /* ---------- weekly series ---------- */
  E.weekly = function (ws, asOf) {
    const s = E.snapshot(ws, asOf), w1 = E.week1(ws), ev = E.eventDates(ws);
    const lastDay = asOf < ev.end ? asOf : ev.end;
    const n = Math.max(1, Math.floor(E.daysBetween(w1, lastDay) / 7) + 1);
    const weeks = Array.from({ length: n }, (_, i) => ({ week: i + 1, start: E.addDays(w1, 7 * i), end: E.addDays(w1, 7 * i + 6), spend: 0, sessions: 0, regStarts: 0, identified: 0, registrants: 0, byCampaign: {} }));
    const idx = d => { const k = Math.floor(E.daysBetween(w1, String(d).slice(0, 10)) / 7); return Math.min(Math.max(k, 0), n - 1); };
    const cell = (w, c) => w.byCampaign[c] || (w.byCampaign[c] = { spend: 0, sessions: 0, identified: 0, registrants: 0 });
    for (const r of s.daily) { const w = weeks[idx(r.activity_date)]; w.spend += +r.marketing_spend_inr || 0; w.sessions += +r.landing_page_sessions || 0; w.regStarts += +r.registration_starts || 0; const c = cell(w, r.campaign_id); c.spend += +r.marketing_spend_inr || 0; c.sessions += +r.landing_page_sessions || 0; }
    for (const p of s.people) if (p.person_type === 'external') { const w = weeks[idx(p.first_seen_at)]; w.identified++; if (p.first_campaign_id) cell(w, p.first_campaign_id).identified++; }
    const seen = new Set();
    for (const r of s.registrations.slice().sort((a, b) => String(a.registered_at).localeCompare(String(b.registered_at)))) { if (!s.isExt(r.person_id) || seen.has(r.person_id)) continue; seen.add(r.person_id); const w = weeks[idx(r.registered_at)]; w.registrants++; if (r.campaign_id) cell(w, r.campaign_id).registrants++; }
    return weeks;
  };

  /* ---------- projection (uses only data up to asOf plus declared priors) ---------- */
  E.projection = function (ws, m) {
    const a = ws.meta.assumptions || {};
    const t = m.totals;
    if (m.phase === 'final') return { basis: 'Event over. Figures are recorded actuals.', registrants: t.registrants, visitors: t.visitors, final: true };
    if (m.phase === 'live') return { basis: 'Event in progress. Visitors shown are admissions recorded so far; no end of event forecast is made.', registrants: t.registrants, visitors: t.visitors, live: true };
    const s = E.snapshot(ws, m.asOf);
    const remaining = Math.max(0, E.daysBetween(m.asOf, m.eventStart) - 1);
    const from = E.addDays(m.asOf, -13);
    const seen = new Set(); let recent = 0;
    for (const r of s.registrations) if (s.isExt(r.person_id) && !seen.has(r.person_id)) { seen.add(r.person_id); if (String(r.registered_at).slice(0, 10) >= from) recent++; }
    const elapsed = Math.max(1, Math.min(14, E.daysBetween(E.week1(ws), m.asOf) + 1));
    const runRate = recent / elapsed;
    let regs, method;
    const curve = a.pacing_curve;
    const weekNo = Math.floor(E.daysBetween(E.week1(ws), m.asOf) / 7);
    const dayInWeek = E.daysBetween(E.week1(ws), m.asOf) % 7 + 1;
    let share = null;
    if (curve && weekNo >= 0) {
      const prev = weekNo > 0 ? curve[Math.min(weekNo - 1, curve.length - 1)] : 0;
      const cur = curve[Math.min(weekNo, curve.length - 1)];
      share = prev + (cur - prev) * dayInWeek / 7;
    }
    if (share && share >= 0.05) { regs = t.registrants / share; method = `Pacing: ${(share * 100).toFixed(1)}% of final registrations had arrived by this point in 2025`; }
    else { regs = t.registrants + runRate * remaining; method = `Run rate: ${runRate.toFixed(1)} new registrants a day (last ${elapsed} days) for ${remaining} more days`; }
    const showPrior = a.show_rate_registrant ?? 0.72;
    const confirmPrior = a.confirm_rate;
    const confShow = a.show_rate_confirmed;
    const walk = a.walkins ?? 0;
    let visitors, showText;
    if (confShow != null && confirmPrior != null) {
      const cr = t.registrants >= 200 ? t.confirmRate : confirmPrior;
      visitors = regs * cr * confShow + walk;
      showText = `${(cr * 100).toFixed(1)}% confirmed × ${(confShow * 100).toFixed(1)}% confirmed show up (2025 actual) + ${walk} walk ins (2025 actual)`;
    } else {
      visitors = regs * showPrior + walk;
      showText = `${(showPrior * 100).toFixed(0)}% of registrants show up (external benchmark for free events, not this event's data); walk ins not forecast`;
    }
    return { basis: `${method}. Attendance assumption: ${showText}.`, registrants: Math.round(regs), visitors: Math.round(visitors), runRate, remaining, share, isForecast: true };
  };

  /* ---------- period comparison with driver decomposition ---------- */
  E.period = function (ws, from, to) {
    const s = E.snapshot(ws, to);
    const inR = d => { const x = String(d).slice(0, 10); return x >= from && x <= to; };
    const daily = s.daily.filter(r => inR(r.activity_date));
    const seen = new Set(), regs = [];
    for (const r of s.registrations.slice().sort((a, b) => String(a.registered_at).localeCompare(String(b.registered_at)))) { if (!s.isExt(r.person_id) || seen.has(r.person_id)) continue; seen.add(r.person_id); if (inR(r.registered_at)) regs.push(r); }
    const ids = s.people.filter(p => p.person_type === 'external' && inR(p.first_seen_at));
    const per = c => {
      const d = c == null ? daily : daily.filter(r => r.campaign_id === c);
      const rg = c == null ? regs.length : regs.filter(r => r.campaign_id === c).length;
      const idn = c == null ? ids.length : ids.filter(p => p.first_campaign_id === c).length;
      const f = funnelFor(d);
      return Object.assign(f, { identified: idn, registrants: rg, regPerSession: div(rg, f.sessions), costPerRegistrant: div(f.spend, rg) });
    };
    return { from, to, days: E.daysBetween(from, to) + 1, total: per(null), campaigns: Object.fromEntries(s.campaigns.map(c => [c.campaign_id, per(c.campaign_id)])) };
  };
  /* registrations = sessions × (registrations / session). Split the change into a traffic effect and a conversion effect (log mean decomposition, adds up exactly). */
  E.decompose = function (a, b) {
    const d = b.registrants - a.registrants;
    if (!a.registrants || !b.registrants || !a.sessions || !b.sessions) return { change: d, traffic: null, conversion: null, note: 'Too little data in one period to split the change' };
    const L = a.registrants === b.registrants ? a.registrants : (b.registrants - a.registrants) / (Math.log(b.registrants) - Math.log(a.registrants));
    const traffic = L * Math.log(b.sessions / a.sessions);
    const conversion = L * Math.log((b.registrants / b.sessions) / (a.registrants / a.sessions));
    return { change: d, traffic, conversion };
  };
  E.compare = function (ws, asOf, days) {
    days = days || 14;
    const bTo = asOf, bFrom = E.addDays(asOf, -(days - 1)), aTo = E.addDays(bFrom, -1), aFrom = E.addDays(aTo, -(days - 1));
    const A = E.period(ws, aFrom, aTo), B = E.period(ws, bFrom, bTo);
    const rows = Object.keys(B.campaigns).map(id => ({ campaign_id: id, previous: A.campaigns[id] || null, current: B.campaigns[id], drivers: A.campaigns[id] ? E.decompose(A.campaigns[id], B.campaigns[id]) : null }));
    return { previous: A, current: B, total: E.decompose(A.total, B.total), campaigns: rows };
  };

  /* ---------- enriched record views for queries and segment analysis ---------- */
  E.view = function (ws, table, asOf) {
    const key = 'view:' + table + ':' + asOf;
    if (ws._cache.has(key)) return ws._cache.get(key);
    const s = E.snapshot(ws, asOf), ev = E.eventDates(ws);
    const camp = new Map(s.campaigns.map(c => [c.campaign_id, c]));
    const cname = id => (camp.get(id) ? camp.get(id).campaign_name : id ? id : 'Unattributed');
    const evs = new Map();
    for (const i of s.interactions) { if (!evs.has(i.person_id)) evs.set(i.person_id, new Set()); evs.get(i.person_id).add(i.event_type); }
    const visitDays = new Map();
    for (const c of s.verified) { if (!visitDays.has(c.person_id)) visitDays.set(c.person_id, new Set()); visitDays.get(c.person_id).add(String(c.occurred_at).slice(0, 10)); }
    const started = asOf >= ev.start;
    let rows = null;
    if (table === 'registrations') rows = s.registrations.map(r => {
      const p = s.person.get(r.person_id) || {};
      const lead = E.daysBetween(String(r.registered_at).slice(0, 10), ev.start);
      const o = Object.assign({}, r, {
        campaign_name: cname(r.campaign_id), channel: (camp.get(r.campaign_id) || {}).channel || null, person_type: p.person_type || null,
        status: s.statusOf(r.registration_id), lead_days: lead,
        lead_bucket: lead <= 7 ? '0 to 7' : lead <= 14 ? '8 to 14' : lead <= 28 ? '15 to 28' : lead <= 42 ? '29 to 42' : lead <= 56 ? '43 to 56' : '57+',
        registered_week: Math.floor(E.daysBetween(E.week1(ws), String(r.registered_at).slice(0, 10)) / 7) + 1,
        visited: started ? (visitDays.has(r.person_id) ? 1 : 0) : null
      });
      const set = evs.get(r.person_id) || new Set();
      for (const t of ['page_visit', 'brochure_download', 'registration_start', 'event_question_submitted', 'nurture_email_sent', 'nurture_email_opened', 'nurture_email_clicked', 'opted_out']) o['did_' + t] = set.has(t) ? 1 : 0;
      return o;
    });
    else if (table === 'people') rows = s.people.map(p => {
      const r = s.regByPerson.get(p.person_id);
      return Object.assign({}, p, { campaign_name: cname(p.first_campaign_id), registered: r ? 1 : 0, status: r ? s.statusOf(r.registration_id) : null, visited: started ? (visitDays.has(p.person_id) ? 1 : 0) : null, visit_days: started ? (visitDays.get(p.person_id) || new Set()).size : null });
    });
    else if (table === 'daily') rows = s.daily.map(r => Object.assign({}, r, { campaign_name: cname(r.campaign_id), week: Math.floor(E.daysBetween(E.week1(ws), String(r.activity_date).slice(0, 10)) / 7) + 1, month: String(r.activity_date).slice(0, 7) }));
    else if (table === 'interactions') rows = s.interactions.map(r => Object.assign({}, r, { campaign_name: cname(r.campaign_id), person_type: (s.person.get(r.person_id) || {}).person_type || null, date: String(r.occurred_at).slice(0, 10) }));
    else if (table === 'history') rows = s.history.map(r => Object.assign({}, r, { date: String(r.effective_at).slice(0, 10) }));
    else if (table === 'checkins') rows = s.checkins.map(r => Object.assign({}, r, { campaign_name: cname(r.campaign_id), person_type: (s.person.get(r.person_id) || {}).person_type || null, date: String(r.occurred_at).slice(0, 10), hour: Number(String(r.occurred_at).slice(11, 13)), counts_as_visit: r.result === 'admitted' && r.verification === 'verified' ? 1 : 0 }));
    else if (table === 'campaigns') rows = s.campaigns.map(r => Object.assign({}, r));
    else if (table === 'targets') rows = s.targets.map(r => Object.assign({}, r));
    else if (table === 'partners') rows = s.partners.map(r => Object.assign({}, r, { campaign_name: cname(r.campaign_id) }));
    else return null;
    ws._cache.set(key, rows);
    return rows;
  };

  E.query = function (ws, asOf, q) {
    const rows0 = E.view(ws, q.table, asOf);
    if (!rows0) return { error: `Unknown table "${q.table}". Tables: registrations, people, daily, interactions, history, checkins, campaigns, targets, partners.` };
    const cols = new Set(rows0.length ? Object.keys(rows0[0]) : []);
    const need = [...(q.filters || []).map(f => f.field), ...(q.group_by || []), ...(q.metrics || []).filter(m => m.field).map(m => m.field), ...(q.columns || [])];
    const missing = need.filter(f => rows0.length && !cols.has(f));
    if (missing.length) return { error: `Field(s) not in the data: ${missing.join(', ')}. Available in ${q.table}: ${Array.from(cols).join(', ')}.` };
    const test = (r, f) => {
      const v = r[f.field], x = f.value;
      const n = typeof v === 'number';
      const c = n ? Number(x) : String(x);
      switch (f.op) {
        case '=': case 'eq': return v == null ? x == null : (n ? v === c : String(v).toLowerCase() === String(x).toLowerCase());
        case '!=': case 'ne': return v == null ? x != null : (n ? v !== c : String(v).toLowerCase() !== String(x).toLowerCase());
        case '>': return v != null && (n ? v > c : String(v) > c);
        case '>=': return v != null && (n ? v >= c : String(v) >= c);
        case '<': return v != null && (n ? v < c : String(v) < c);
        case '<=': return v != null && (n ? v <= c : String(v) <= c);
        case 'in': return (Array.isArray(x) ? x : [x]).map(y => String(y).toLowerCase()).includes(String(v).toLowerCase());
        case 'contains': return String(v ?? '').toLowerCase().includes(String(x).toLowerCase());
        case 'is_null': return v == null;
        case 'not_null': return v != null;
        default: return false;
      }
    };
    const OPS = ['=', 'eq', '!=', 'ne', '>', '>=', '<', '<=', 'in', 'contains', 'is_null', 'not_null'];
    const badOp = (q.filters || []).find(f => !OPS.includes(f.op));
    if (badOp) return { error: `Unknown filter operator "${badOp.op}". Use one of ${OPS.join(', ')}.` };
    const rows = rows0.filter(r => (q.filters || []).every(f => test(r, f)));
    const limit = Math.min(q.limit || 40, 100);
    if ((q.group_by && q.group_by.length) || (q.metrics && q.metrics.length)) {
      const metrics = q.metrics && q.metrics.length ? q.metrics : [{ op: 'count' }];
      const gb = q.group_by || [];
      const groups = gb.length ? groupBy(rows, r => JSON.stringify(gb.map(g => r[g]))) : new Map([['[]', rows]]);
      let out = Array.from(groups.entries()).map(([k, g]) => {
        const vals = JSON.parse(k); const o = {}; gb.forEach((f, i) => (o[f] = vals[i]));
        for (const m of metrics) {
          const label = m.field ? `${m.op}_${m.field}` : m.op;
          const nums = m.field ? g.map(r => r[m.field]).filter(v => v != null && v !== '').map(Number).filter(isFinite) : [];
          let v = null;
          if (m.op === 'count') v = m.field ? g.filter(r => r[m.field] != null).length : g.length;
          else if (m.op === 'distinct') v = new Set(g.map(r => r[m.field]).filter(x => x != null)).size;
          else if (m.op === 'sum') v = nums.reduce((a, b) => a + b, 0);
          else if (m.op === 'avg') v = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
          else if (m.op === 'min') v = nums.length ? nums.reduce((a, b) => Math.min(a, b)) : null;
          else if (m.op === 'max') v = nums.length ? nums.reduce((a, b) => Math.max(a, b)) : null;
          else if (m.op === 'median') v = E.median(nums);
          else return { error: 'Unknown metric op ' + m.op };
          o[label] = typeof v === 'number' ? Math.round(v * 10000) / 10000 : v;
        }
        o._rows = g.length;
        return o;
      });
      const sortKey = q.sort && q.sort.field;
      if (sortKey) out.sort((a, b) => ((a[sortKey] > b[sortKey]) - (a[sortKey] < b[sortKey])) * (q.sort.dir === 'desc' ? -1 : 1));
      else out.sort((a, b) => String(JSON.stringify(gb.map(g => a[g]))).localeCompare(JSON.stringify(gb.map(g => b[g])), undefined, { numeric: true }));
      return { table: q.table, as_of: asOf, matched_rows: rows.length, groups: out.length, truncated: out.length > limit, results: out.slice(0, limit) };
    }
    let out = rows;
    if (q.sort && q.sort.field) out = rows.slice().sort((a, b) => ((a[q.sort.field] > b[q.sort.field]) - (a[q.sort.field] < b[q.sort.field])) * (q.sort.dir === 'desc' ? -1 : 1));
    const pick = q.columns && q.columns.length ? q.columns : null;
    return { table: q.table, as_of: asOf, matched_rows: rows.length, truncated: rows.length > limit, results: out.slice(0, limit).map(r => pick ? Object.fromEntries(pick.map(c => [c, r[c]])) : r) };
  };

  /* Attendance by segment, with the same comparison held inside each campaign to expose mix effects. */
  E.segments = function (ws, asOf, field, opts) {
    opts = opts || {};
    const ev = E.eventDates(ws);
    if (asOf < ev.start) return { error: `Attendance is unknown on ${asOf}: the event starts ${ev.start}. Show up analysis needs check ins.` };
    const rows0 = E.view(ws, 'registrations', asOf).filter(r => r.person_type === 'external' && (!opts.status || r.status === opts.status));
    if (rows0.length && !(field in rows0[0])) return { error: `"${field}" is not a recorded attribute. Segments available: campaign_name, channel, status, lead_bucket, registered_week, ${Object.keys(rows0[0]).filter(k => k.startsWith('did_')).join(', ')}.` };
    const rate = g => ({ registrants: g.length, visitors: g.filter(r => r.visited).length, show_rate: g.length ? Math.round(g.filter(r => r.visited).length / g.length * 10000) / 10000 : null });
    const overall = Array.from(groupBy(rows0, field).entries()).map(([k, g]) => Object.assign({ segment: k }, rate(g))).sort((a, b) => String(a.segment).localeCompare(String(b.segment), undefined, { numeric: true }));
    const result = { field, as_of: asOf, population: `external registrants${opts.status ? ' with status ' + opts.status : ''}`, overall };
    if (field !== 'campaign_name' && field !== 'channel') {
      result.within_campaign = Array.from(groupBy(rows0, 'campaign_name').entries()).map(([c, g]) => ({ campaign: c, segments: Array.from(groupBy(g, field).entries()).map(([k, x]) => Object.assign({ segment: k }, rate(x))).sort((a, b) => String(a.segment).localeCompare(String(b.segment), undefined, { numeric: true })) }));
      if (overall.length === 2) {
        /* mix adjusted gap: weight each campaign's gap by its size */
        let w = 0, acc = 0; const [s0, s1] = overall.map(o => o.segment);
        for (const c of result.within_campaign) { const a = c.segments.find(x => x.segment === s0), b = c.segments.find(x => x.segment === s1); if (a && b && a.registrants >= 15 && b.registrants >= 15) { const n = a.registrants + b.registrants; acc += (b.show_rate - a.show_rate) * n; w += n; } }
        result.gap = { raw: Math.round((overall[1].show_rate - overall[0].show_rate) * 10000) / 10000, mix_adjusted: w ? Math.round(acc / w * 10000) / 10000 : null, direction: `${s1} minus ${s0}` };
      }
    }
    result.caution = 'These are observed associations in one event, not causal effects. Only a randomised holdout can show that an action caused attendance.';
    return result;
  };

  GC.engine = E;
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
