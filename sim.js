/* Builds the 2027 workspace: base plan targets plus a SIMULATED weeks 1 to 3 pilot.
 * Deterministic (seeded). Every identity is invented; nothing here is observed data. */
const fs = require('fs'); const path = require('path');
const E = require('../src/engine.js'), M = require('../src/model.js');
const root = path.join(__dirname, '..');
const ws25 = E.build(E.decode(JSON.parse(fs.readFileSync(path.join(root, 'data/attendee2025.json')))));
const b = M.baseline(E.metrics(ws25, '2025-04-20'));
const plan = M.compute(M.DRIVERS.base, b);

let seed = 2027;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const int = (a, z) => a + Math.floor(rnd() * (z - a + 1));
const W1 = '2027-01-18', ASOF = '2027-02-07';
const at = (d, h, m) => `${d} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;

const OWN = { T01: 'Om Prakash Lenka', T03: 'Meera Iyer', T04: 'Arjun Verma', T05: 'Nisha Rao', T06: 'Dev Malhotra' };
const CAMPS = [
  ['P1', 'squads', 'College Club Squads', 'college_squads', 'Cultural, tech and sports clubs in 35 Bengaluru colleges', 'Squad sign ups that score points for their college on check in', 'T03', W1],
  ['P2', 'captains', 'Campus Captains', 'ambassadors', 'Peer groups reached by 60 student captains', 'Registrations paid on verified check in, not on form fills', 'T05', W1],
  ['P3', 'referrals', 'Crew Referrals', 'referrals', 'Friends of people who have registered', 'Unlock a crew perk when invited friends register and check in', 'T06', '2027-02-01'],
  ['P4', 'showup', 'Show up Engine', 'whatsapp_reminders', 'All confirmed registrants', 'Raise turnout with QR passes, reminders, reconfirmation and a 30% holdout', 'T01', '2027-03-15'],
  ['P5', 'social', 'Performance Social', 'paid_social_creators', 'Retargeting plus creators paid per check in', 'Capped test: keep only if cost per confirmed registration beats 2025', 'T04', W1],
  ['P6', 'alwayson', 'Always on search and community', 'organic_community', 'Searchers and interest communities', 'Low cost steady demand', 'T04', W1]
];
const campaigns = CAMPS.map(([id, key, name, channel, audience, objective, owner, start]) => {
  const c = plan.channels[key];
  return { campaign_id: id, strategy: key, campaign_name: name, channel, target_audience: audience, objective, owner_id: owner, owner_name: OWN[owner], created_at: '2027-01-15 09:00:00', planned_start_at: start + ' 09:00:00', planned_end_at: '2027-04-11 20:00:00',
    budget_inr: c.budgetLine, target_registrations: Math.round(c.registrants || 0), target_visitors: Math.round(c.visitors), status: start <= ASOF ? 'active' : 'planned' };
});
const cid = Object.fromEntries(campaigns.map(c => [c.strategy, c.campaign_id]));

const people = [], regs = [], history = [], inter = [], partners = [];
let np = 0, nr = 0, nh = 0, ni = 0;
const days = (from, to) => { const out = []; for (let d = from; d <= to; d = E.addDays(d, 1)) out.push(d); return out; };
function addPerson(camp, date, type) {
  const id = 'S' + String(++np).padStart(4, '0');
  people.push({ person_id: id, person_name: `Simulated person ${String(np).padStart(4, '0')}`, person_type: type || 'external', first_seen_at: at(date, int(9, 21), int(0, 59)), first_touch_source: 'campaign', first_campaign_id: camp, owner_id: campaigns.find(c => c.campaign_id === camp).owner_id });
  return people[people.length - 1];
}
function addInter(p, camp, ts, type) { inter.push({ interaction_id: 'SI' + String(++ni).padStart(6, '0'), person_id: p.person_id, campaign_id: camp, occurred_at: ts, event_type: type, detail: 'Simulated ' + type.replace(/_/g, ' ') }); }
const CONF = { squads: 0.93, captains: 0.90, referrals: 0.90, social: 0.84, alwayson: 0.91 };
function addReg(key, date, extra) {
  const camp = cid[key], p = addPerson(camp, date);
  const h = int(10, 20), m = int(0, 59);
  const ts = at(date, h, m);
  p.first_seen_at = at(date, h - 1, m);
  const id = 'SR' + String(++nr).padStart(4, '0');
  regs.push(Object.assign({ registration_id: id, person_id: p.person_id, campaign_id: camp, registered_at: ts, partner_id: null, referred_by: null }, extra || {}));
  addInter(p, camp, p.first_seen_at, 'page_visit'); addInter(p, camp, ts, 'registration_start');
  if (rnd() < 0.35) addInter(p, camp, ts, 'brochure_download');
  if (rnd() < 0.07) addInter(p, camp, ts, 'event_question_submitted');
  history.push({ history_id: 'SH' + String(++nh).padStart(5, '0'), registration_id: id, effective_at: ts, status: 'interested' });
  if (rnd() < CONF[key]) {
    const lagDays = rnd() < 0.45 ? 0 : int(1, 4); const cd = E.addDays(date, lagDays);
    if (cd <= ASOF) history.push({ history_id: 'SH' + String(++nh).padStart(5, '0'), registration_id: id, effective_at: at(cd, 22, int(0, 59)), status: 'confirmed' });
  } else if (rnd() < 0.3) history.push({ history_id: 'SH' + String(++nh).padStart(5, '0'), registration_id: id, effective_at: at(date, 23, int(0, 59)), status: 'cancelled' });
  return p;
}
const spread = (n, from, to) => { const d = days(from, to); return Array.from({ length: n }, () => d[Math.min(d.length - 1, Math.floor(Math.pow(rnd(), 1.15) * d.length))]); };

/* colleges: [signed, registrations in first 14 days, registrations after day 14] */
const COLLEGES = [['2027-01-18', 24, 7], ['2027-01-19', 21, 5], ['2027-01-19', 18, 4], ['2027-01-20', 16, 3], ['2027-01-21', 12, 2], ['2027-01-23', 8, 0], ['2027-01-27', 13, 0], ['2027-01-29', 9, 0], ['2027-02-01', 6, 0], ['2027-02-03', 4, 0]];
COLLEGES.forEach(([signed, early, late], i) => {
  const pid = 'COL' + String(i + 1).padStart(2, '0');
  partners.push({ partner_id: pid, partner_type: 'college', partner_name: 'Pilot College ' + String.fromCharCode(65 + i), campaign_id: cid.squads, signed_on: signed, status: 'active' });
  const earlyEnd = E.addDays(signed, 13) < ASOF ? E.addDays(signed, 13) : ASOF;
  spread(early, signed, earlyEnd).forEach(d => addReg('squads', d, { partner_id: pid }));
  if (late) spread(late, E.addDays(signed, 14), ASOF).forEach(d => addReg('squads', d, { partner_id: pid }));
});
/* captains: weekly rate per captain */
const RATES = [2.4, 2.0, 1.8, 1.6, 1.5, 1.4, 1.3, 1.2, 1.2, 1.1, 1.0, 1.0, 0.9, 0.9, 0.8, 0.8, 0.7, 0.6, 0.6, 0.5, 0.4, 0.3, 0.2, 0, 0, 1.5, 1.1, 0.8, 0.6, 0.4];
RATES.forEach((rate, i) => {
  const pid = 'CAP' + String(i + 1).padStart(2, '0');
  const signed = i < 20 ? E.addDays(W1, i % 5) : E.addDays(W1, 5 + (i % 5));
  partners.push({ partner_id: pid, partner_type: 'captain', partner_name: 'Captain ' + String(i + 1).padStart(2, '0'), campaign_id: cid.captains, signed_on: signed, status: 'active' });
  const weeks = (E.daysBetween(signed, ASOF) + 1) / 7;
  spread(Math.round(rate * weeks), signed, ASOF).forEach(d => addReg('captains', d, { partner_id: pid }));
});
spread(54, W1, ASOF).forEach(d => addReg('social', d));
spread(76, W1, ASOF).forEach(d => addReg('alwayson', d));
const pool = regs.slice();
spread(17, '2027-02-01', ASOF).forEach(d => addReg('referrals', d, { referred_by: pool[int(0, pool.length - 1)].person_id }));

/* identified but not registered, in line with 2025 conversion */
for (const key of ['squads', 'captains', 'referrals', 'social', 'alwayson']) {
  const n = regs.filter(r => r.campaign_id === cid[key]).length;
  const extra = Math.round(n / b.proxy[key].regPerId - n);
  spread(extra, key === 'referrals' ? '2027-02-01' : W1, ASOF).forEach(d => { const p = addPerson(cid[key], d); addInter(p, cid[key], p.first_seen_at, 'page_visit'); if (rnd() < 0.4) addInter(p, cid[key], p.first_seen_at, 'brochure_download'); });
}
addPerson(cid.alwayson, '2027-01-18', 'test'); addPerson(cid.alwayson, '2027-01-19', 'staff');

/* anonymous daily aggregates and spend */
const SPEND = { squads: 22000, captains: 9000, referrals: 1500, social: 14200, alwayson: 6300 };
const CTR = { squads: 0.044, captains: 0.036, referrals: 0.047, social: 0.019, alwayson: 0.036 };
const daily = [];
for (const key of ['squads', 'captains', 'referrals', 'social', 'alwayson']) {
  const camp = cid[key], from = key === 'referrals' ? '2027-02-01' : W1, ds = days(from, ASOF);
  const idn = people.filter(p => p.first_campaign_id === camp && p.person_type === 'external').length;
  const sessionsTotal = idn / b.proxy[key].idPerSession * (key === 'social' ? 1.2 : 1);
  const w = ds.map(() => 0.7 + rnd() * 0.6); const sw = w.reduce((a, v) => a + v, 0);
  let spentSoFar = 0;
  ds.forEach((d, i) => {
    const sessions = Math.max(1, Math.round(sessionsTotal * w[i] / sw));
    const clicks = Math.round(sessions / 0.768);
    const impressions = Math.round(clicks / CTR[key]);
    const reach = Math.round(sessions / b.proxy[key].sessionsPerReach);
    const todays = people.filter(p => p.first_campaign_id === camp && p.person_type === 'external' && p.first_seen_at.slice(0, 10) === d).length;
    let spend;
    if (key === 'social' || key === 'alwayson') spend = i === ds.length - 1 ? SPEND[key] - spentSoFar : Math.round(SPEND[key] * w[i] / sw / 100) * 100;
    else spend = i === 0 ? Math.round(SPEND[key] * 0.5) : i === 7 ? Math.round(SPEND[key] * 0.3) : i === ds.length - 1 ? SPEND[key] - spentSoFar : 0;
    spentSoFar += spend;
    daily.push({ activity_id: `SAD-${camp}-${d.slice(5).replace('-', '')}`, campaign_id: camp, activity_date: d, impressions, clicks, reported_reach: reach, landing_page_sessions: sessions, registration_starts: Math.round(todays * 1.45 + rnd() * 2), marketing_spend_inr: spend, platform: 'simulated pilot' });
  });
}

const targets = [{ effective_at: '2027-01-15 09:00:00', identified_external_people_goal: Math.round(plan.totals.identified), registration_goal: Math.round(plan.totals.registrants), unique_external_visitors_goal: Math.round(plan.totals.visitors), marketing_budget_inr: M.DRIVERS.base.budget, target_version: '2027 base plan' }];
const T = (n, title, camp, owner, due, status, priority, notes) => ({ task_id: 'TK' + String(n).padStart(2, '0'), title, campaign_id: camp, owner_name: OWN[owner], due_date: due, status, priority, source: 'plan', notes: notes || '', created_at: '2027-01-15 09:00:00' });
const tasks = [
  T(1, 'Sign the first 10 pilot colleges', cid.squads, 'T03', '2027-02-03', 'done', 'high'),
  T(2, 'Brief 30 captains and issue unique codes', cid.captains, 'T05', '2027-01-27', 'done', 'high'),
  T(3, 'Launch the 2 friend crew unlock in the registration form', cid.referrals, 'T06', '2027-02-01', 'done', 'high'),
  T(4, 'Week 3 pilot review: apply thresholds and record decisions', null, 'T01', '2027-02-08', 'todo', 'high', 'Demo workflow starts here.'),
  T(5, 'Collect exam calendars and holiday dates from signed colleges', cid.squads, 'T03', '2027-02-05', 'doing', 'high', 'April exam clashes are the biggest unvalidated risk.'),
  T(6, 'Draft the creator pay per check in agreement', cid.social, 'T04', '2027-02-12', 'doing', 'medium'),
  T(7, 'Confirm venue permit and peak concurrent capacity', null, 'T01', '2027-02-15', 'doing', 'high', 'Plan needs room for about 2,000 external visitors on the peak day (base).'),
  T(8, 'Recruit the second batch of 30 captains', cid.captains, 'T05', '2027-02-14', 'todo', 'medium', 'Only after coaching fixes the weekly rate.'),
  T(9, 'Submit WhatsApp utility message templates for approval', cid.showup, 'T01', '2027-02-26', 'todo', 'medium'),
  T(10, 'Week 6 gate review for stretch budget release', null, 'T01', '2027-03-01', 'todo', 'high'),
  T(11, 'Test QR passes and scanners with 3 lanes', cid.showup, 'T06', '2027-03-20', 'todo', 'medium'),
  T(12, 'Randomise the 30% show up holdout list', cid.showup, 'T01', '2027-03-29', 'todo', 'high')
];
const decisions = [{ decision_id: 'DC01', decided_on: '2027-01-15', campaign_id: null, verdict: 'approve', note: 'Pilot approved with a ₹60,000 spend cap for weeks 1 to 3.', decided_by: 'Om Prakash Lenka' }];
const event = [{ event_name: 'CampusFest 2027 (Bengaluru)', history_start: '2027-01-11', history_end: '2027-04-18', event_starts_at: '2027-04-10 10:00:00', event_ends_at: '2027-04-11 20:00:00', timezone: 'Asia/Kolkata', currency: 'INR', fictional: true }];

const tables = { event, targets, campaigns, daily, people, interactions: inter, registrations: regs, history, checkins: [], partners, tasks, decisions };
const COLS = { checkins: ['event_id', 'person_id', 'registration_id', 'campaign_id', 'occurred_at', 'result', 'verification', 'source', 'owner_id'] };
const out = { meta: { workspace: 'pilot2027', label: 'CampusFest 2027 plan + simulated pilot', simulated: true, week1: W1, default_as_of: ASOF,
  assumptions: { pacing_curve: b.pacing, confirm_rate: b.confirmRate, show_rate_confirmed: b.confirmedShow, walkins: b.walkins } }, tables: {} };
for (const [k, rows] of Object.entries(tables)) {
  const cols = rows.length ? Object.keys(rows[0]) : COLS[k];
  out.tables[k] = { cols, rows: rows.map(r => cols.map(c => r[c] === undefined ? null : r[c])) };
}
fs.writeFileSync(path.join(root, 'data/pilot2027.json'), JSON.stringify(out));
const ws = E.build(E.decode(out)); const m = E.metrics(ws, ASOF);
console.log('people', people.length, 'regs', regs.length, 'confirmed', m.totals.confirmed, 'spend', m.totals.spend, 'proj', m.projection.registrants, m.projection.visitors);
console.log(m.projection.basis);
for (const c of m.campaigns) console.log(c.campaign_id, c.campaign_name, 'spend', c.spend, 'id', c.identified, 'reg', c.registrants, 'conf', c.confirmed, 'cpc', c.costPerConfirmed && c.costPerConfirmed.toFixed(0), 'target', c.target_registrations, c.budget_inr);
