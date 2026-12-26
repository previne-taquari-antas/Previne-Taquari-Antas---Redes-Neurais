const {test}=require('node:test'),A=require('node:assert/strict'),E=require('../assets/js/cenario_engine.js');
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const rect=(w,s,e,n)=>f('Polygon',[[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
const options={allBuildings:false,mode:'manual',pointObjective:'balanced',enforceCapacity:true,minutes:20,speed:1,margin:0,peoplePerBuilding:3};
function scene(weights=[6,7,9],caps=[14,12]){return {roads:fc([f('LineString',[[0,0],[.004,0]],{highway:'residential'})]),
 buildings:fc(weights.map((population,i)=>f('Point',[(i+1)*.00005,0],{id:'H'+i,population}))),
 destinations:fc(caps.map((capacity,i)=>f('Point',[.001+i*.001,0],{name:'D'+i,capacity,occupancy:0}))),flood:fc([rect(-.00001,-.00001,.0008,.00001)])};}
function integrity(r,data,o=options){const seen=new Set();let people=0,total=0;
 for(const [di,d]of r.destinations.entries()){let used=0;for(const i of d.assigned){const b=r.buildings[i];A(!seen.has(i));seen.add(i);A(b.required);A.equal(b.destination,di);A(b.seconds<=o.minutes*60+1e-7);used+=b.people;people+=b.people;total+=b.people*b.seconds;}A.equal(d.used,used);if(d.capacity!==null){A(d.used+(d.occupancy??0)<=d.capacity);A.equal(d.remaining,d.capacity-(d.occupancy??0)-used);}}
 A.equal(people,r.summary.served);if(people)A(Math.abs(r.summary.meanWalkSeconds-total/people)<1e-6);
 for(const [i,b]of r.buildings.entries()){A.equal(b.destination!=null,seen.has(i));const route=E.route(r,i);for(let j=1;j<route.length;j++)A(!E.hit(route[j-1],route[j],data.blocks?.features||[]));}
}
const permutations=a=>a.length?a.flatMap((x,i)=>permutations(a.filter((_,j)=>j!==i)).map(rest=>[x,...rest])):[[]];
test('R06 three wet households fit existing shelters after a joint exchange, in every input order',()=>{
 const d=scene();let reference;
 for(const houses of permutations(d.buildings.features))for(const sites of permutations(d.destinations.features)){
  const input={...d,buildings:fc(houses),destinations:fc(sites)},r=E.plan(input,options);A.equal(r.summary.served,22);A.equal(r.summary.assigned,3);integrity(r,input);
  const normalized=r.buildings.map(b=>({id:b.id,site:r.destinations[b.destination].name,seconds:Math.round(b.seconds*1e6)})).sort((a,b)=>a.id.localeCompare(b.id));
  if(reference)A.deepEqual(normalized,reference);else reference=normalized;
 }
});
test('R06 small capacity counterexamples match an independent exhaustive population oracle',()=>{
 const cases=[[[9,4,9,6,5,4,5,10],[16,17]],[[3,8,3,2,3,4,1,8],[19,6]],[[9,8,5,4,9,2,7,10],[12,8]],[[3,8,3,6,9,2,7,2],[18,19]]];
 function oracle(weights,free,i=0){if(i===weights.length)return 0;let best=oracle(weights,free,i+1);for(let j=0;j<free.length;j++)if(free[j]>=weights[i]){free[j]-=weights[i];best=Math.max(best,weights[i]+oracle(weights,free,i+1));free[j]+=weights[i];}return best;}
 for(const [weights,caps]of cases){const d=scene(weights,caps),r=E.plan(d,options);A.equal(r.summary.served,oracle(weights,caps.slice()));integrity(r,d);}
});
test('R06 covering an additional household takes priority over the mean of those previously served',()=>{
 const d=scene();d.buildings.features.forEach((b,i)=>b.geometry.coordinates=[[.0008,0],[.0019,0],[.0009,0]][i]);
 d.flood=fc(d.buildings.features.map(b=>{const[x,y]=b.geometry.coordinates;return rect(x-.000001,y-.000001,x+.000001,y+.000001);}));
 const r=E.plan(d,options);A.equal(r.summary.served,22);A(r.summary.meanWalkSeconds>50);integrity(r,d);
});
test('R06 joint allocation respects existing shelter occupants and blocked connectivity',()=>{
 const occupied=scene();occupied.destinations.features.forEach((d,i)=>{d.properties.capacity=[20,18][i];d.properties.occupancy=6;});
 const r=E.plan(occupied,options);A.equal(r.summary.served,22);integrity(r,occupied);
 const blocked=scene();blocked.blocks=fc([f('LineString',[[.0015,-.01],[.0015,.01]])]);
 const b=E.plan(blocked,options);A.equal(b.summary.served,13);A.equal(b.destinations.find(d=>d.name==='D1').used,0);integrity(b,blocked);
});
test('R06 unreachable households do not prevent an existing connected group from being redistributed',()=>{
 const large=scene();for(let i=0;i<17;i++)large.buildings.features.push(f('Point',[.1+i*.00001,.1],{id:'remote'+i,population:1}));large.flood.features.push(rect(.099,.099,.102,.102));
 const r=E.plan(large,options);A.equal(r.summary.served,22);A.equal(r.summary.unassigned,17);A(r.buildings.filter(b=>String(b.id).startsWith('remote')).every(b=>b.destination==null));integrity(r,large);
});
test('R06 a genuinely large connected allocation retains the unresolved diagnostic without claiming global optimality',()=>{
 const weights=[9,8,23,10,21,8,23,6,17,8,11,22,25,12,11,22,17],d=scene(weights,[102,152]);
 d.buildings.features.forEach((f,i)=>f.geometry.coordinates=[(i+1)*.00001,0]);
 const r=E.plan(d,options);A.equal(r.summary.people,253);A.equal(r.summary.served,247);
 A(r.buildings.some(b=>b.reason==='Distribuição de vagas não resolvida'));integrity(r,d);
 const impossible=scene([20],[14,12]),tooLarge=E.plan(impossible,options);A.equal(tooLarge.summary.served,0);A.equal(tooLarge.buildings[0].reason,'Sem capacidade disponível ou informada');integrity(tooLarge,impossible);
});
test('R06 the bounded solver does not waive a deadline or eligibility to fill capacity',()=>{
 const d=scene(),o={...options,minutes:.5},r=E.plan(d,o);A.equal(r.summary.served,0);integrity(r,d,o);
 d.eligible=fc([rect(.0019,-.0001,.0021,.0001)]);const eligible=E.plan(d,options);A(eligible.summary.served<=12);A.equal(eligible.destinations.length,1);A.equal(eligible.destinations[0].name,'D1');integrity(eligible,d);
});
test('R06 a proven local shortage is not hidden by vacancies in a disconnected neighbourhood',()=>{
 const d=scene([3,3],[3]);
 d.roads.features.push(f('LineString',[[.02,.01],[.022,.01]],{highway:'residential'}));
 d.buildings.features.push(f('Point',[.0201,.01],{id:'remote',population:3}));
 d.destinations.features.push(f('Point',[.022,.01],{name:'Remote',capacity:100,occupancy:0}));
 d.flood.features.push(rect(.02,.0099,.0202,.0101));
 const r=E.plan(d,options);A.equal(r.summary.served,6);A.equal(r.buildings.find(b=>b.id==='remote').destination!=null,true);
 const pending=r.buildings.filter(b=>b.required&&b.destination==null);A.equal(pending.length,1);
 A.equal(pending[0].reason,'Sem capacidade disponível ou informada');integrity(r,d);
});
