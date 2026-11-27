const E = require('../src/engine.js'), M = require('../src/model.js'); const fs=require('fs');
const ws = E.build(E.decode(JSON.parse(fs.readFileSync('data/attendee2025.json'))));
const b = M.baseline(E.metrics(ws,'2025-04-20'));
console.log(JSON.stringify(b,(k,v)=>typeof v==='number'?+v.toFixed(4):v));
for (const [n,d] of [['base',M.DRIVERS.base],['stretch',M.DRIVERS.stretch],['downside',M.downsideDrivers()]]) {
  const p = M.compute(d,b); console.log('=====',n);
  for (const c of Object.values(p.channels)) console.log(c.key.padEnd(10), 'regs',(c.registrants||0).toFixed(0),'conf',(c.confirmed||0).toFixed(0),'vis',c.visitors.toFixed(1),'cost',c.cost.toFixed(0),'line',c.budgetLine,'cpv',c.costPerVisitor&&c.costPerVisitor.toFixed(1),'cpc',c.costPerConfirmed&&c.costPerConfirmed.toFixed(0),'id',(c.identified||0).toFixed(0),'sess',(c.sessions||0).toFixed(0),'reach',(c.reach||0).toFixed(0));
  console.log(JSON.stringify(p.totals,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
  console.log(JSON.stringify(p.capacity,(k,v)=>typeof v==='number'?+v.toFixed(1):v));
  if(n!=='downside'){console.log(p.bridge.map(x=>x.label+':'+x.value.toFixed(0)).join(' | '));}
}
const p=M.compute(M.DRIVERS.base,b);
console.table(M.prioritise(p).map(r=>({r:r.rank,k:r.key,inc:+r.incremental.toFixed(0),d25:+r.vs2025.toFixed(0),c:r.confidence,eff:+r.effort.toFixed(1),score:+r.score.toFixed(1),cpv:+r.costPerVisitor.toFixed(0)})));
console.log(M.rankStability(p));
console.table(M.sensitivity(M.DRIVERS.base,b).map(s=>({l:s.label,lo:+s.visitorsLow.toFixed(0),hi:+s.visitorsHigh.toFixed(0),sw:+s.swing.toFixed(0)})));
const t=p.totals; console.log('holdout 30%', M.holdout(t.confirmedShow - M.DRIVERS.base.showup.lift, 0.04, 0.3), 'conf', t.confirmed, 'mde', M.mde(t.confirmedShow-0.04, t.confirmed,0.3));
const s=M.compute(M.DRIVERS.stretch,b).totals; console.log('stretch mde 30%', M.mde(s.confirmedShow-0.07, s.confirmed,0.3), 'mde20', M.mde(s.confirmedShow-0.07, s.confirmed,0.2));
console.log('pacing', b.pacing.map(v=>v.toFixed(3)).join(','));
for (const bud of [200000,300000,450000]) { const r=M.replan(b,{budget:bud}); console.log('replan',bud, r.visitors.toFixed(0), r.unspent.toFixed(0), r.personWeeks.toFixed(1), r.allocation.map(a=>a.key+':'+a.spend.toFixed(0)+'/'+a.visitors.toFixed(0)).join(' ')); }
const r=M.replan(b,{budget:300000,disabled:['squads']}); console.log('no squads', r.visitors.toFixed(0), r.unspent.toFixed(0));
console.log('--- replan tests');
const base=M.compute(M.DRIVERS.base,b);
for (const o of [{},{budget:200000},{budget:450000},{budget:600000,personWeeks:null},{budget:450000,unlocked:['squads','captains','referrals','showup','alwayson'],personWeeks:70},{disabled:['squads']},{disabled:['squads','captains']},{maxVisitors:2000},{volumeMultiplier:{squads:0.4,captains:0.5,referrals:0.5,showup:0}}, {costMultiplier:{referrals:2}},{personWeeks:25}]) { const r=M.replan(b,o); console.log(JSON.stringify(o), r.visitors.toFixed(0), 'spend',r.spend.toFixed(0), 'pw',r.personWeeks.toFixed(1), r.allocation.map(a=>a.key+':'+(a.spend/1000).toFixed(0)+'k/'+a.visitors.toFixed(0)).join(' ')); }
console.log(M.fallback(b));
