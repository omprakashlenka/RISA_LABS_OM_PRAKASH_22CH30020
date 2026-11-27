/* CampusFest 2027 growth model. One source of truth for the slides, the README and the app.
 * Inputs: drivers (editable assumptions) and a baseline computed from the provided 2025 data. */
(function (root) {
  const GC = root.GC || (root.GC = {});
  const M = {};

  /* Which 2025 campaigns each 2027 channel inherits its funnel ratios from. */
  M.PROXY = { squads: ['C04'], captains: ['C01'], referrals: ['C05'], social: ['C02', 'C03'], alwayson: ['C06', 'C07'] };

  M.baseline = function (m25) {
    const t = m25.totals;
    const by = Object.fromEntries(m25.campaigns.map(c => [c.campaign_id, c]));
    const proxy = {};
    for (const [k, ids] of Object.entries(M.PROXY)) {
      const s = f => ids.reduce((a, id) => a + by[id][f], 0);
      proxy[k] = {
        sources: ids.map(id => by[id].campaign_name),
        spend: s('spend'), reach: s('reach'), sessions: s('sessions'), identified: s('identified'), registrants: s('registrants'), confirmed: s('confirmed'), visitors: s('visitors'),
        sessionsPerReach: s('sessions') / s('reach'), idPerSession: s('identified') / s('sessions'), regPerId: s('registrants') / s('identified'),
        confirmRate: s('confirmed') / s('registrants'), regToVisit: s('visitors') / s('registrants'), costPerVisitor: s('spend') / s('visitors')
      };
    }
    const peakDay = m25.attendance.byDay.reduce((a, b) => (b.uniques > a.uniques ? b : a));
    const peakHour = Math.max(...m25.attendance.byHour.filter(h => h.date === peakDay.date).map(h => h.count));
    const nonPaid = ['C01', 'C04', 'C05', 'C06', 'C07'];
    let cum = 0;
    return {
      visitors: t.visitors, registrants: t.registrants, confirmed: t.confirmed, identified: t.identified, spend: t.spend,
      walkins: t.walkins, confirmRate: t.confirmed / t.registrants, confirmedShow: t.confirmedVisitors / t.confirmed, regShow: t.regVisitors / t.registrants,
      nonPaidRegShow: nonPaid.reduce((a, id) => a + by[id].visitors, 0) / nonPaid.reduce((a, id) => a + by[id].registrants, 0),
      visitsPerVisitor: m25.attendance.visitDays / t.visitors, peakDayShare: peakDay.uniques / m25.attendance.visitDays, peakHourShare: peakHour / peakDay.uniques,
      campaignVisitors: Object.fromEntries(m25.campaigns.map(c => [c.campaign_id, c.visitors])),
      pacing: m25.weekly.slice(0, 12).map(w => (cum += w.registrants) / t.registrants),
      proxy
    };
  };

  M.DRIVERS = {
    base: {
      budget: 300000, overlap: 0.05, walkins: 125,
      squads: { colleges: 35, regsPerCollege: 40, regToVisit: 0.78, costPerCollege: 2500, fixed: 15000 },
      captains: { captains: 60, regsPerCaptain: 15, regToVisit: 0.72, costPerVisitor: 80, costPerCaptain: 300 },
      referrals: { ratio: 0.20, regToVisit: 0.75, costPerVisitor: 75 },
      social: { budget: 30000, costPerVisitor: 300, regToVisit: 0.50 },
      alwayson: { budget: 30000, costPerVisitor: 85, regToVisit: 0.78 },
      showup: { lift: 0.04, budget: 20000 }
    },
    stretch: {
      budget: 450000, overlap: 0.08, walkins: 200,
      squads: { colleges: 50, regsPerCollege: 45, regToVisit: 0.78, costPerCollege: 2800, fixed: 20000 },
      captains: { captains: 80, regsPerCaptain: 17, regToVisit: 0.72, costPerVisitor: 80, costPerCaptain: 300 },
      referrals: { ratio: 0.28, regToVisit: 0.75, costPerVisitor: 80 },
      social: { budget: 35000, costPerVisitor: 240, regToVisit: 0.50 },
      alwayson: { budget: 40000, costPerVisitor: 90, regToVisit: 0.78 },
      showup: { lift: 0.07, budget: 30000 }
    }
  };

  M.NAMES = { squads: 'College Club Squads', captains: 'Campus Captains', referrals: 'Crew Referrals', showup: 'Show up Engine', social: 'Performance Social', alwayson: 'Always on search and community' };

  const ceil1k = v => Math.ceil(v / 1000 - 1e-9) * 1000;

  M.compute = function (d, b) {
    const ch = {};
    ch.squads = { regs: d.squads.colleges * d.squads.regsPerCollege, r2v: d.squads.regToVisit };
    ch.squads.visitorsGross = ch.squads.regs * ch.squads.r2v;
    ch.squads.cost = d.squads.colleges * d.squads.costPerCollege + d.squads.fixed;
    ch.captains = { regs: d.captains.captains * d.captains.regsPerCaptain, r2v: d.captains.regToVisit };
    ch.captains.visitorsGross = ch.captains.regs * ch.captains.r2v;
    ch.captains.cost = ch.captains.visitorsGross * d.captains.costPerVisitor + d.captains.captains * d.captains.costPerCaptain;
    for (const k of ['social', 'alwayson']) {
      const v = d[k].costPerVisitor ? d[k].budget / d[k].costPerVisitor : 0;
      ch[k] = { visitorsGross: v, r2v: d[k].regToVisit, regs: d[k].regToVisit ? v / d[k].regToVisit : 0, cost: d[k].budget };
    }
    const nonRef = ch.squads.regs + ch.captains.regs + ch.social.regs + ch.alwayson.regs;
    ch.referrals = { regs: nonRef * d.referrals.ratio, r2v: d.referrals.regToVisit };
    ch.referrals.visitorsGross = ch.referrals.regs * ch.referrals.r2v;
    ch.referrals.cost = ch.referrals.visitorsGross * d.referrals.costPerVisitor;

    const keep = 1 - d.overlap;
    const order = ['squads', 'captains', 'referrals', 'social', 'alwayson'];
    for (const k of order) {
      const c = ch[k], p = b.proxy[k];
      c.key = k; c.name = M.NAMES[k];
      c.registrants = c.regs * keep;
      c.identified = c.registrants / p.regPerId;
      c.sessions = c.identified / p.idPerSession;
      c.reach = c.sessions / p.sessionsPerReach;
      c.confirmed = c.registrants * p.confirmRate;
      c.visitors = c.visitorsGross * keep;
      c.budgetLine = ceil1k(c.cost);
      c.costPerVisitor = c.visitors ? c.cost / c.visitors : null;
      c.costPerRegistrant = c.registrants ? c.cost / c.registrants : null;
      c.costPerConfirmed = c.confirmed ? c.cost / c.confirmed : null;
    }
    const sum = f => order.reduce((a, k) => a + ch[k][f], 0);
    const confirmed = sum('confirmed');
    const channelVisitors = sum('visitors');
    const uplift = Math.min(confirmed * d.showup.lift, Math.max(0, confirmed - channelVisitors));
    ch.showup = { key: 'showup', name: M.NAMES.showup, visitors: uplift, cost: d.showup.budget, budgetLine: ceil1k(d.showup.budget), costPerVisitor: uplift ? d.showup.budget / uplift : null, registrants: 0 };
    const totals = {
      reach: sum('reach'), sessions: sum('sessions'), identified: sum('identified'), registrants: sum('registrants'), confirmed,
      channelVisitors, uplift, walkins: d.walkins, visitors: channelVisitors + uplift + d.walkins
    };
    totals.cost = order.reduce((a, k) => a + ch[k].cost, 0) + ch.showup.cost;
    totals.allocated = order.reduce((a, k) => a + ch[k].budgetLine, 0) + ch.showup.budgetLine;
    totals.reserve = d.budget - totals.allocated;
    totals.budget = d.budget;
    totals.withinBudget = totals.reserve >= 0;
    totals.costPerVisitor = d.budget / totals.visitors;
    totals.confirmedShow = (channelVisitors + uplift) / confirmed;
    totals.regShow = (channelVisitors + uplift) / totals.registrants;
    totals.regToConfirm = confirmed / totals.registrants;
    totals.growth = totals.visitors / b.visitors - 1;

    /* capacity */
    const visits = totals.visitors * b.visitsPerVisitor, peakDay = visits * b.peakDayShare, peakHour = peakDay * b.peakHourShare;
    const laneRate = 300, buffer = 1.5;
    const capacity = { visits, peakDay, peakHour, laneRate, buffer, lanes: Math.ceil(peakHour * buffer / laneRate) + 1 };

    /* bridge from the 2025 actual to this plan */
    const v25 = b.campaignVisitors;
    const prior = { squads: v25.C04, captains: v25.C01, referrals: v25.C05, showup: 0, social: v25.C02 + v25.C03, alwayson: v25.C06 + v25.C07 };
    const bridge = [{ label: '2025 actual', value: b.visitors, type: 'total' }];
    for (const k of ['squads', 'captains', 'referrals', 'showup', 'social', 'alwayson']) bridge.push({ key: k, label: M.NAMES[k], value: ch[k].visitors - prior[k], from: prior[k], to: ch[k].visitors, type: 'delta' });
    bridge.push({ key: 'walkins', label: 'Walk ins', value: d.walkins - b.walkins, from: b.walkins, to: d.walkins, type: 'delta' });
    bridge.push({ label: '2027 plan', value: totals.visitors, type: 'total' });
    return { drivers: d, channels: ch, totals, capacity, bridge, prior };
  };

  /* Prioritisation: (incremental visitors x confidence) / effort, effort = budget in units of INR 10,000 + person weeks. */
  M.PRIORITY_INPUTS = {
    squads: { confidence: 0.60, personWeeks: 16, why: 'College Partnerships had the best 2025 show up; volume is pushed 2.7x' },
    captains: { confidence: 0.65, personWeeks: 12, why: 'Ambassadors delivered 390 visitors in 2025; pay moves to verified check ins' },
    referrals: { confidence: 0.70, personWeeks: 5, why: 'Cheapest 2025 channel; volume rises about 1.6x' },
    showup: { confidence: 0.50, personWeeks: 4, why: 'New mechanism; our data holds no causal evidence yet' },
    social: { confidence: 0.40, personWeeks: 4, why: 'Weakest 2025 economics; the redesign is untested' }
  };
  M.CONFIDENCE_RUBRIC = '0.70 repeats a proven 2025 mechanism at under 2x volume; 0.60 to 0.65 proven mechanism pushed further or redesigned; 0.50 new mechanism without causal evidence; 0.40 weak in 2025 data and untested redesign.';

  M.prioritise = function (plan, inputs) {
    inputs = inputs || M.PRIORITY_INPUTS;
    const rows = Object.entries(inputs).map(([k, p]) => {
      const c = plan.channels[k];
      const effort = c.cost / 10000 + p.personWeeks;
      return { key: k, name: M.NAMES[k], incremental: c.visitors, vs2025: c.visitors - plan.prior[k], confidence: p.confidence, budget: c.budgetLine, personWeeks: p.personWeeks, effort, costPerVisitor: c.costPerVisitor, score: c.visitors * p.confidence / effort, why: p.why };
    }).sort((a, b) => b.score - a.score);
    rows.forEach((r, i) => (r.rank = i + 1));
    return rows;
  };

  /* How often does each rank survive if confidence moves by 0.1 and person weeks by 25%? Exhaustive grid. */
  M.rankStability = function (plan) {
    const keys = Object.keys(M.PRIORITY_INPUTS);
    const base = M.prioritise(plan);
    const baseRank = Object.fromEntries(base.map(r => [r.key, r.rank]));
    const same = Object.fromEntries(keys.map(k => [k, 0])); let top3 = 0, n = 0, socialLast2 = 0;
    const opts = [[-0.1, 0.75], [-0.1, 1.25], [0, 1], [0.1, 0.75], [0.1, 1.25]];
    const rec = (i, cur) => {
      if (i === keys.length) {
        const r = M.prioritise(plan, cur); n++;
        r.forEach(x => { if (x.rank === baseRank[x.key]) same[x.key]++; });
        if (r.slice(0, 3).every(x => baseRank[x.key] <= 3)) top3++;
        if (r.findIndex(x => x.key === 'social') >= 3) socialLast2++;
        return;
      }
      const k = keys[i], p = M.PRIORITY_INPUTS[k];
      for (const [dc, mw] of opts) rec(i + 1, Object.assign({}, cur, { [k]: { confidence: p.confidence + dc, personWeeks: p.personWeeks * mw, why: p.why } }));
    };
    rec(0, {});
    return { combinations: n, sameRank: Object.fromEntries(keys.map(k => [k, same[k] / n])), topThreeStable: top3 / n, socialBottomTwo: socialLast2 / n };
  };

  const clone = o => JSON.parse(JSON.stringify(o));
  M.clone = clone;
  M.SENSITIVITY = [
    ['Regs per college', 'squads.regsPerCollege', 0.75, 1.25],
    ['Colleges signed', 'squads.colleges', 0.75, 1.25],
    ['Regs per captain', 'captains.regsPerCaptain', 0.75, 1.25],
    ['Referral ratio', 'referrals.ratio', 0.5, 1.5],
    ['Squad show up', 'squads.regToVisit', 0.85, 1.1],
    ['Reminder lift 0 to 8 pts', 'showup.lift', 0, 2],
    ['Walk ins', 'walkins', 0.5, 1.5],
    ['Overlap 0 to 15%', 'overlap', 0, 3]
  ];
  const getp = (o, p) => p.split('.').reduce((a, k) => a[k], o);
  const setp = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
  M.sensitivity = function (drivers, b) {
    const mid = M.compute(drivers, b).totals.visitors;
    return M.SENSITIVITY.map(([label, path, lo, hi]) => {
      const run = mult => { const d = clone(drivers); setp(d, path, getp(d, path) * mult); return M.compute(d, b).totals; };
      const a = run(lo), z = run(hi);
      return { label, path, low: getp(drivers, path) * lo, high: getp(drivers, path) * hi, visitorsLow: a.visitors, visitorsHigh: z.visitors, swing: Math.abs(z.visitors - a.visitors), mid, costHigh: z.cost };
    }).sort((x, y) => y.swing - x.swing);
  };

  /* Pre-mortem: the two college facing bets land at about half, referrals halve, reminders do nothing. */
  M.downsideDrivers = function () {
    const d = clone(M.DRIVERS.base);
    d.squads.colleges = 25; d.squads.regsPerCollege = 22; d.captains.captains = 45; d.captains.regsPerCaptain = 10; d.referrals.ratio = 0.10; d.showup.lift = 0; d.walkins = 100;
    return d;
  };

  /* Sample size for a two arm show up holdout (one sided 5% test, 80% power). */
  M.holdout = function (p0, lift, holdShare, zA, zB) {
    zA = zA ?? 1.644854; zB = zB ?? 0.841621;
    const p1 = p0 + lift, k = (1 - holdShare) / holdShare, pbar = (p0 + k * p1) / (1 + k);
    const n0 = Math.pow(zA * Math.sqrt(pbar * (1 - pbar) * (1 + 1 / k)) + zB * Math.sqrt(p0 * (1 - p0) + p1 * (1 - p1) / k), 2) / (lift * lift);
    return { control: Math.ceil(n0), treatment: Math.ceil(n0 * k), total: Math.ceil(n0) + Math.ceil(n0 * k) };
  };
  M.mde = function (p0, total, holdShare) {
    let lo = 0.001, hi = Math.min(0.5, 0.999 - p0);
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (M.holdout(p0, mid, holdShare).total > total) lo = mid; else hi = mid; }
    return hi;
  };

  /* Re-plan under constraints: greedy allocation over two tier channel curves.
   * Tier 1 buys visitors up to base plan volume at base cost per visitor. Tier 2 buys more at a higher marginal cost.
   * Referrals and the show up engine can only be as large as the audience the other channels bring, so their ceilings
   * are recalculated until the allocation is stable. */
  M.TEAM_WEEKS = { squads: 16, captains: 12, referrals: 5, showup: 4, social: 4, alwayson: 4 };
  M.replan = function (b, opts) {
    const o = Object.assign({ budget: 300000, disabled: [], keep: ['showup'], unlocked: [], reserveShare: 13 / 300, costMultiplier: {}, volumeMultiplier: {}, maxVisitors: null, personWeeks: 52, walkins: M.DRIVERS.base.walkins }, opts || {});
    const D = M.DRIVERS, base = M.compute(D.base, b), stretch = M.compute(D.stretch, b);
    const keys = ['squads', 'captains', 'referrals', 'showup', 'social', 'alwayson'];
    const pw = M.TEAM_WEEKS;
    const keepShare = 1 - D.base.overlap;
    const cm = k => o.costMultiplier[k] ?? 1, vm = k => o.volumeMultiplier[k] ?? 1;
    let others = { regs: base.totals.registrants - base.channels.referrals.registrants, confirmed: base.totals.confirmed };
    let result = null;
    for (let iter = 0; iter < 12; iter++) {
      const tiers = [];
      for (const k of keys) {
        if (o.disabled.includes(k)) continue;
        const B = base.channels[k], S = stretch.channels[k];
        let v1, v2, c1, c2;
        if (k === 'referrals') {
          const per = others.regs * D.base.referrals.regToVisit;
          v1 = per * D.base.referrals.ratio; v2 = per * (D.stretch.referrals.ratio - D.base.referrals.ratio);
          c1 = B.cost / B.visitors; c2 = c1 * 1.15;
        } else if (k === 'showup') {
          v1 = others.confirmed * D.base.showup.lift; v2 = others.confirmed * (D.stretch.showup.lift - D.base.showup.lift);
          c1 = v1 ? D.base.showup.budget / v1 : Infinity; c2 = v2 ? Math.max(c1, (D.stretch.showup.budget - D.base.showup.budget) / v2) * 1.15 : Infinity;
        } else if (k === 'social') {
          /* paid channels carried 515 visitors in 2025, so that volume is known to exist at about the same cost */
          v1 = B.visitors; c1 = B.cost / B.visitors; v2 = Math.max(0, b.proxy.social.visitors - v1); c2 = c1 * 1.05;
        } else {
          v1 = B.visitors; c1 = B.cost / B.visitors; v2 = Math.max(0, S.visitors - B.visitors);
          c2 = v2 ? Math.max(c1, (S.cost - B.cost) / v2) * 1.15 : Infinity;
        }
        if (v1 * vm(k) > 0) tiers.push({ k, tier: 1, visitors: v1 * vm(k), unit: c1 * cm(k), pw: pw[k] });
        if (v2 * vm(k) > 0 && (k === 'social' || o.unlocked.includes(k))) tiers.push({ k, tier: 2, visitors: v2 * vm(k), unit: c2 * cm(k), pw: pw[k] * 0.4 });
      }
      tiers.sort((a, z) => ((o.keep.includes(z.k) && z.tier === 1) - (o.keep.includes(a.k) && a.tier === 1)) || a.unit - z.unit);
      const alloc = Object.fromEntries(keys.map(k => [k, { key: k, name: M.NAMES[k], spend: 0, visitors: 0, personWeeks: 0 }]));
      const allocatable = o.budget * (1 - o.reserveShare);
      let left = allocatable, pwLeft = o.personWeeks ?? Infinity, vLeft = o.maxVisitors != null ? Math.max(0, o.maxVisitors - o.walkins) : Infinity;
      const full = new Set();
      for (const t of tiers) {
        if (left <= 1 || vLeft <= 0.5) break;
        if (t.tier === 2 && !full.has(t.k)) continue;
        let can = Math.min(t.visitors, left / t.unit, vLeft);
        if (t.pw * can / t.visitors > pwLeft) can = t.visitors * Math.max(0, pwLeft / t.pw);
        if (can <= 0.5) continue;
        const spend = can * t.unit, used = t.pw * can / t.visitors;
        alloc[t.k].spend += spend; alloc[t.k].visitors += can; alloc[t.k].personWeeks += used;
        left -= spend; vLeft -= can; pwLeft -= used;
        if (can >= t.visitors * 0.999) full.add(t.k);
      }
      const feeds = f => ['squads', 'captains', 'referrals', 'social', 'alwayson'].reduce((a, k) => a + (base.channels[k].visitors ? alloc[k].visitors / base.channels[k].visitors * base.channels[k][f] : 0), 0);
      const own = alloc.referrals.visitors && base.channels.referrals.visitors ? alloc.referrals.visitors / base.channels.referrals.visitors * base.channels.referrals.registrants : 0;
      const next = { regs: feeds('registrants') - own, confirmed: feeds('confirmed') };
      const rows = Object.values(alloc);
      const visitors = rows.reduce((a, r) => a + r.visitors, 0) + o.walkins;
      result = { budget: o.budget, allocatable, reserve: o.budget - allocatable, spend: allocatable - left, unspent: left, visitors, walkins: o.walkins, personWeeks: rows.reduce((a, r) => a + r.personWeeks, 0), allocation: rows, constraints: o,
        note: 'Planning estimate. Base cost per visitor up to base plan volume, then a higher marginal cost for diminishing returns. Referrals and reminders shrink when the channels feeding them shrink. Channels listed under keep are funded first. Volume above the base plan is bought only for channels that have passed their gate (unlocked).' };
      const stable = Math.abs(next.regs - others.regs) < 2 && Math.abs(next.confirmed - others.confirmed) < 2;
      others = { regs: (others.regs + next.regs) / 2, confirmed: (others.confirmed + next.confirmed) / 2 };
      if (stable) break;
    }
    return result;
  };

  /* If the pilot fails by the week 3 gate, unspent money goes back to the 2025 mix for the remaining weeks. */
  M.fallback = function (b) {
    const failed = M.compute(M.downsideDrivers(), b).totals.visitors;
    const done = b.pacing[2];
    return { ignored: failed, reverted: (1 - done) * b.visitors + done * failed, shareByWeek3: done, moneyNeeded: (1 - done) * b.spend, moneyLeft: M.DRIVERS.base.budget - 60000 };
  };

  /* Weekly cumulative targets for a campaign that starts in startWeek, following the 2025 registration curve. */
  M.weeklyTargets = function (total, pacing, startWeek) {
    const inc = pacing.map((v, i) => v - (i ? pacing[i - 1] : 0));
    const s = Math.max(1, startWeek || 1);
    const denom = inc.slice(s - 1).reduce((a, v) => a + v, 0);
    let cum = 0;
    return inc.map((v, i) => (cum += i >= s - 1 ? total * v / denom : 0));
  };

  GC.model = M;
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof globalThis !== 'undefined' ? globalThis : this);
