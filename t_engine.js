const E = require('../src/engine.js'); const fs=require('fs');
const raw = JSON.parse(fs.readFileSync('data/attendee2025.json'));
const ws = E.build(E.decode(raw));
console.log(ws.report);
const m = E.metrics(ws, '2025-04-20');
const t = m.totals; console.log({identified:t.identified, registrants:t.registrants, confirmed:t.confirmed, cancelled:t.cancelled, waitlisted:t.waitlisted, interested:t.interested, visitors:t.visitors, walkins:t.walkins, regV:t.regVisitors, confV:t.confirmedVisitors, spend:t.spend, imp:t.impressions, clicks:t.clicks, reach:t.reach, sess:t.sessions, starts:t.regStarts});
for (const c of m.campaigns) console.log(c.campaign_id, c.spend, c.identified, c.registrants, c.confirmed, c.visitors, (c.showRate||0).toFixed(3), c.costPerVisitor.toFixed(1), c.costPerConfirmed.toFixed(1));
console.log(m.attendance.byDay, m.attendance.multiDay, m.attendance.visitDays, m.attendance.manualOnly, m.attendance.deniedOrPendingOnlyPeople, m.peopleTypes);
console.log(m.weekly.map(w=>w.registrants).join(','), '|', m.weekly.map(w=>w.identified).join(','));
for (const d of ['2025-02-01','2025-02-15','2025-03-01','2025-03-15','2025-04-01','2025-04-11']) { const x=E.metrics(ws,d); console.log(d, x.totals.identified, x.totals.registrants, x.totals.confirmed, x.totals.spend, x.totals.visitors, x.target.target_version, x.projection.registrants, x.projection.visitors); }
console.log(E.segments(ws,'2025-04-20','did_brochure_download',{status:'confirmed'}).gap);
console.log(E.query(ws,'2025-04-20',{table:'registrations',filters:[{field:'person_type',op:'=',value:'external'}],group_by:['status'],metrics:[{op:'count'},{op:'sum',field:'visited'}]}));
const cmp=E.compare(ws,'2025-04-11',14); console.log(cmp.total);
