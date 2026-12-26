const {test}=require('node:test'), A=require('node:assert/strict'), E=require('../assets/js/cenario_engine.js');
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}), fc=features=>({type:'FeatureCollection',features});
const rect=(w,s,e,n)=>f('Polygon',[[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
const options={allBuildings:false,mode:'manual',pointObjective:'balanced',enforceCapacity:true,minutes:20,speed:1,margin:0};
function clusters(n=6,connected=false){
 const d={roads:fc([]),buildings:fc([]),destinations:fc([]),flood:fc([])};
 for(let k=0;k<n;k++){
  const x=k*.02;
  d.roads.features.push(f('LineString',[[x,0],[x+.004,0]],{highway:'residential'}));
  for(const [i,population]of [6,7,9].entries())d.buildings.features.push(f('Point',[x+(i+1)*.00005,0],{id:'C'+k+'H'+i,population}));
  for(const [i,capacity]of [14,12].entries())d.destinations.features.push(f('Point',[x+.001+i*.001,0],{name:'C'+k+'D'+i,capacity,occupancy:0}));
  d.flood.features.push(rect(x-.00001,-.00001,x+.0008,.00001));
  if(connected&&k)d.roads.features.push(f('LineString',[[(k-1)*.02+.004,0],[x,0]],{highway:'residential'}));
 }
 return d;
}
function integrity(r,o=options){
 const seen=new Set();let people=0,total=0;
 for(const [j,d]of r.destinations.entries()){
  let used=0;
  for(const i of d.assigned){const b=r.buildings[i];A(!seen.has(i),'family assigned twice');seen.add(i);A.equal(b.destination,j);A(b.required);A(b.seconds<=o.minutes*60+1e-7);used+=b.people;total+=b.people*b.seconds;}
  A.equal(d.used,used);if(d.capacity!==null)A(used+(d.occupancy??0)<=d.capacity);people+=used;
 }
 A.equal(r.summary.served,people);A.equal(r.summary.assigned,seen.size);
 r.buildings.forEach((b,i)=>A.equal(b.destination!=null,seen.has(i)));
 if(people)A(Math.abs(r.summary.meanWalkSeconds-total/people)<1e-6);
}
const normalized=r=>r.buildings.map(b=>({id:b.id,site:b.destination==null?null:r.destinations[b.destination].name,seconds:b.seconds??null,reason:b.reason??null})).sort((a,b)=>a.id.localeCompare(b.id));
test('T07 long links preserve the independent feasible assignments despite one road component',()=>{
 const separate=E.plan(clusters(),options),joined=E.plan(clusters(6,true),options);
 A.equal(separate.summary.served,132);A.equal(joined.summary.served,132);A.equal(joined.summary.people,132);
 A.deepEqual(normalized(joined),normalized(separate));integrity(joined);
 // Independent witness: 6+7 fit the 14-place site and 9 fit the 12-place site.
 for(let k=0;k<6;k++){A.equal(joined.destinations.find(d=>d.name==='C'+k+'D0').used,13);A.equal(joined.destinations.find(d=>d.name==='C'+k+'D1').used,9);}
});
test('T07 feasible-pair partition is independent of layer ordering',()=>{
 const d=clusters(6,true),a=E.plan(d,options);
 for(const layer of Object.values(d))layer.features.reverse();
 const b=E.plan(d,options);A.deepEqual(normalized(a),normalized(b));A.equal(b.summary.served,132);integrity(b);
});
test('T07 unreachable families cannot change the shortage explanation of a viable group',()=>{
 const d=clusters(1),weights=[9,8,23,10,21,8,23,6,17,8,11,22,25,12,11,22,17];
 d.buildings=fc(weights.map((population,i)=>f('Point',[(i+1)*.00001,0],{id:'H'+i,population})));
 d.destinations.features.forEach((d,i)=>d.properties.capacity=[102,152][i]);
 const a=E.plan(d,options);A.equal(a.summary.served,247);A.equal(a.buildings.find(b=>b.id==='H7').reason,'Distribuição de vagas não resolvida');
 d.roads.features[0].geometry.coordinates[1]=[.102,0];
 for(let i=0;i<17;i++)d.buildings.features.push(f('Point',[.1+i*.00001,0],{id:'far'+i,population:1}));
 d.flood.features.push(rect(.0999,-.0001,.101,.0001));
 const b=E.plan(d,options);A.equal(b.summary.served,247);
 A.equal(b.buildings.find(b=>b.id==='H7').reason,'Distribuição de vagas não resolvida');
 A(b.buildings.filter(b=>String(b.id).startsWith('far')).every(b=>b.node>=0&&b.reason==='Sem destino alcançável no tempo escolhido'));
 integrity(b);
});
test('T07 spare capacity beyond the walking deadline cannot hide a proven local shortage',()=>{
 const d=clusters(2,true);d.buildings.features=d.buildings.features.filter(b=>b.properties.id!=='C0H2');
 d.destinations.features.find(d=>d.properties.name==='C0D0').properties.capacity=7;
 d.destinations.features.find(d=>d.properties.name==='C0D1').properties.capacity=0;
 d.destinations.features.filter(d=>d.properties.name.startsWith('C1')).forEach(d=>d.properties.capacity=100);
 const r=E.plan(d,options);A.equal(r.summary.served,29);
 A.equal(r.buildings.find(b=>b.id==='C0H0').reason,'Sem capacidade disponível ou informada');integrity(r);
});
test('T07 a late family sharing two shelters must join their capacity constraints',()=>{
 const d={roads:fc([f('LineString',[[0,0],[.02,0]],{highway:'residential'})]),
  buildings:fc([f('Point',[.0001,0],{id:'left',population:6}),f('Point',[.0199,0],{id:'right',population:6}),f('Point',[.01,0],{id:'bridge',population:9})]),
  destinations:fc([f('Point',[0,0],{name:'Left',capacity:10,occupancy:0}),f('Point',[.02,0],{name:'Right',capacity:10,occupancy:0})]),
  flood:fc([.0001,.0199,.01].map(x=>rect(x-.00001,-.00001,x+.00001,.00001)))};
 const r=E.plan(d,options);A.equal(r.summary.served,15);integrity(r);
 // Exhaustive witness: the 9-person family and one 6-person family fit;
 // all21 cannot fit20 places, and families cannot be split between sites.
 const reversed=structuredClone(d);reversed.buildings.features.reverse();
 A.deepEqual(normalized(E.plan(reversed,options)),normalized(r));
});
test('T07 a large coupled group does not suppress a separate small viable group on the same road',()=>{
 const d=clusters(2,true);
 d.buildings.features=d.buildings.features.filter(b=>!b.properties.id.startsWith('C0'));
 for(let i=0;i<17;i++)d.buildings.features.unshift(f('Point',[(i+1)*.00001,0],{id:'large'+i,population:1}));
 const r=E.plan(d,options);A.equal(r.buildings.filter(b=>String(b.id).startsWith('C1')&&b.destination!=null).length,3);
 A.equal(r.destinations.find(d=>d.name==='C1D0').used,13);A.equal(r.destinations.find(d=>d.name==='C1D1').used,9);integrity(r);
});
test('T07 shortage diagnosis retains viable fast routes after temporary route trees are released',()=>{
 const d={roads:fc([f('LineString',[[0,0],[.001,0],[.004,0]],{highway:'residential'}),
   f('LineString',[[.001,0],[.001,.001],[.004,.001],[.004,0]],{highway:'residential'})]),
  buildings:fc([0,.00001].map((x,i)=>f('Point',[x,0],{id:'H'+i,population:3}))),
  destinations:fc([f('Point',[.004,0],{name:'Site',capacity:3,occupancy:0})]),
  flood:fc([rect(-.0001,-.0001,.0005,.0001),rect(.0015,-.0001,.0025,.0001)])};
 const o={...options,minutes:10},r=E.plan(d,o);
 A.equal(r.summary.served,3);A(r.buildings.some(b=>b.via==='fast'));
 A.equal(r.buildings.find(b=>b.destination==null).reason,'Sem capacidade disponível ou informada');integrity(r,o);
 const excluded=E.plan(d,{...o,excludeFlood:true});A.equal(excluded.summary.served,0);integrity(excluded,o);
});
