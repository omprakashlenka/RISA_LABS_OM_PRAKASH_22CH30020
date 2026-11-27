const E = require('../src/engine.js'), R = require('../src/rules.js'); const fs=require('fs');
for (const [f,dates] of [['data/pilot2027.json',['2027-01-24','2027-02-07']],['data/attendee2025.json',['2025-02-01','2025-03-01','2025-04-20']]]) {
  const ws = E.build(E.decode(JSON.parse(fs.readFileSync(f))));
  for (const d of dates) {
    console.log('=====',f,d);
    for (const v of R.evaluate(ws,d)) console.log(v.campaign_id, v.verdict.padEnd(6), v.value_text, '|', v.reason, '|', v.extra);
    const g = R.diagnose(ws,d); for (const x of g.findings) console.log('  *',x.tone,x.title,'-',x.body);
    console.log('  pacing', g.pacing.map(p=>p.campaign_id+':'+p.actual+'/'+(p.expected&&p.expected.toFixed(0))).join(' '));
  }
}
