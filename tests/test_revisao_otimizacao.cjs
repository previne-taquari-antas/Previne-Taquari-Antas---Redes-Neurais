const {test}=require('node:test'),A=require('node:assert/strict');
const E=require('../assets/js/cenario_engine.js');
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const options={allBuildings:true,speed:1,minutes:20,margin:0,mode:'misto',enforceCapacity:false,snapMax:150,peoplePerBuilding:3,pointObjective:'balanced'};
function check(r,o){
 const assigned=new Set();let people=0,total=0;const walks=[];
 for(const [di,d] of r.destinations.entries()){
  let used=0;
  for(const i of d.assigned){
   A(!assigned.has(i),'household assigned twice');assigned.add(i);const b=r.buildings[i];
   A.equal(b.destination,di);A(b.required);A(b.seconds<=o.minutes*60+1e-7);
   used+=b.people;people+=b.people;total+=b.people*b.seconds;
   for(let p=0;p<b.people;p++)walks.push(b.seconds);
  }
  A.equal(d.used,used);
  if(d.capacity!==null){A(used+(d.occupancy??0)<=d.capacity);A.equal(d.remaining,d.capacity-(d.occupancy??0)-used);}
  if(o.enforceCapacity && used)A(d.capacity!==null&&d.occupancy!==null);
 }
 A.equal(r.summary.served,people);A.equal(r.summary.assigned,assigned.size);
 A.equal(r.summary.unassigned,r.buildings.reduce((n,b,i)=>n+(b.required&&!assigned.has(i)?1:0),0));
 for(let i=0;i<r.buildings.length;i++)A.equal(r.buildings[i].destination!=null,assigned.has(i));
 if(people){A(Math.abs(r.summary.meanWalkSeconds-total/people)<1e-7);walks.sort((a,b)=>a-b);A.equal(r.summary.p90WalkSeconds,walks[Math.ceil(people*.9)-1]);}
 else A.equal(r.summary.meanWalkSeconds,null);
}
function disconnected(){return {roads:fc([f('LineString',Array.from({length:400},(_,i)=>[i*.00001,0])),f('LineString',[[.01,0],[.01001,0]])]),buildings:fc([f('Point',[0,0],{id:'main',population:3}),f('Point',[.01,0],{id:'isolated',population:3})])};}
test('F10: finite registered sites do not disable supplementary automatic coverage',()=>{
 const d=disconnected(),base=E.plan(d,options);A.equal(base.summary.served,6);
 for(const capacity of [0,1,3]){
  const next=structuredClone(d);next.destinations=fc([f('Point',[0,0],{name:'Registered',capacity,occupancy:0})]);
  const r=E.plan(next,options);A.equal(r.summary.served,base.summary.served);A.equal(r.summary.unassigned,0);
  A(r.destinations.some(d=>d.name==='Registered'&&d.capacity===capacity));check(r,options);
 }
});
test('F10: strict capacity still excludes unregistered automatic capacity',()=>{
 const d=disconnected();d.destinations=fc([f('Point',[0,0],{name:'Registered',capacity:3,occupancy:0})]);
 const o={...options,enforceCapacity:true},r=E.plan(d,o);A.equal(r.summary.served,3);A.equal(r.summary.unassigned,1);check(r,o);
});
test('F10: an off-road registered site cannot suppress the separate street destination',()=>{
 const d={roads:fc([f('LineString',[[0,0],[.0002,0]])]),buildings:fc([f('Point',[0,0],{id:'house',population:3})])};
 const o={...options,minutes:.1},base=E.plan(d,o);
 d.destinations=fc([f('Point',[0,.0009],{name:'Off-road unknown capacity'})]);
 const r=E.plan(d,o);A.equal(r.summary.served,base.summary.served);A.equal(r.summary.served,3);
 A(r.destinations.some(d=>d.origin==='usuario'&&d.used===0));check(r,o);
});
test('F10: an automatic twin cannot bypass a registered point or polygon capacity',()=>{
 for(const geometry of [f('Point',[0,0]).geometry,f('Polygon',[[[-.0001,-.0001],[.0011,-.0001],[.0011,.0001],[-.0001,.0001],[-.0001,-.0001]]]).geometry]){
  const d={roads:fc([f('LineString',[[0,0],[.001,0]])]),buildings:fc([f('Point',[0,0],{id:'family',population:6})]),
   destinations:fc([{type:'Feature',geometry,properties:{name:'Three places',capacity:3,occupancy:0}}])};
  const o={...options,minutes:.01},r=E.plan(d,o);
  A.equal(r.summary.served,0);A.equal(r.destinations.find(d=>d.origin==='usuario').used,0);check(r,o);
 }
});
test('F14: dense virtual projections retain the weighted solution across building permutations',()=>{
 const houses=[];
 for(let i=0;i<100;i++){
  houses.push(f('Point',[.00034+i*.0000001,0],{id:'near'+i,population:i===50?1000:1}));
  houses.push(f('Point',[.00064+i*.0000001,0],{id:'far'+i,population:1}));
 }
 const data={roads:fc([f('LineString',[[0,0],[.0007,0]])]),buildings:fc(houses)},o={...options,mode:'automatico'};
 let expected;
 for(const order of [houses,houses.slice().reverse(),houses.filter((_,i)=>i%2===0).concat(houses.filter((_,i)=>i%2))]){
  const r=E.plan({...data,buildings:fc(order)},o);check(r,o);
  const result={people:r.summary.served,mean:r.summary.meanWalkSeconds,points:r.destinations.map(d=>d.p),
   heavySeconds:r.buildings.find(b=>b.id==='near50').seconds};
  if(expected)A.deepEqual(result,expected);else expected=result;
 }
});
function packing(separated=false){return {roads:fc([f('LineString',[[0,0],[.001,0]])]),buildings:fc([f('Point',[0,0],{id:'six',population:6}),f('Point',[separated ? .0001 : 0,0],{id:'five-a',population:5}),f('Point',[separated ? .0002 : 0,0],{id:'five-b',population:5})]),destinations:fc([f('Point',[0,0],{name:'Registered',capacity:10,occupancy:0})])};}
const permutations=a=>a.length?a.flatMap((x,i)=>permutations(a.filter((_,j)=>i!==j)).map(rest=>[x,...rest])):[[]];
test('F14: all GeoJSON permutations serve ten whole residents for 6/5/5 in ten slots',()=>{
 for(const separated of [false,true])for(const houses of permutations(packing(separated).buildings.features)){
  const d=packing(separated);d.buildings.features=houses;const o={...options,mode:'manual',enforceCapacity:true},r=E.plan(d,o);
  A.equal(r.summary.served,10);A.deepEqual(r.buildings.filter(b=>b.destination!=null).map(b=>b.id).sort(),['five-a','five-b']);
  A.equal(r.buildings.find(b=>b.id==='six').destination,undefined);A.equal(r.summary.unassigned,1);check(r,o);
 }
});
test('F14: registered feature order does not change allocations or remove fixed sites',()=>{
 const d=packing(true);d.destinations.features.push(f('Point',[.001,0],{name:'Full',capacity:7,occupancy:7}));
 let expected;
 for(const destinations of permutations(d.destinations.features)){
  const next=structuredClone(d);next.destinations.features=destinations;const o={...options,mode:'manual',enforceCapacity:true},r=E.plan(next,o);
  const actual=r.buildings.map(b=>({id:b.id,destination:r.destinations[b.destination]?.name,seconds:b.seconds})).sort((a,b)=>a.id.localeCompare(b.id));
  if(expected)A.deepEqual(actual,expected);else expected=actual;
  A.equal(r.destinations.length,2);A.equal(r.destinations.find(d=>d.name==='Full').used,0);check(r,o);
 }
});
test('F14: recovery respects occupied slots and household deadlines',()=>{
 const d=packing(true);d.destinations.features[0].properties.ocupacao=1;
 let o={...options,mode:'manual',enforceCapacity:true},r=E.plan(d,o);A.equal(r.summary.served,6);check(r,o);
 delete d.destinations.features[0].properties.ocupacao;o={...o,minutes:.2};r=E.plan(d,o);A.equal(r.summary.served,6);check(r,o);
});
test('F14: 600 seeded allocation invariants remain true across capacity modes',()=>{
 let state=20261203;const rand=()=>((state=(1664525*state+1013904223)>>>0)/4294967296),ri=n=>Math.floor(rand()*n);
 for(let trial=0;trial<600;trial++){
  const n=2+ri(9),coords=Array.from({length:n},(_,i)=>[i*.0002,0]),d={roads:fc([f('LineString',coords)]),buildings:fc([]),destinations:fc([])};
  for(let j=0,count=1+ri(12);j<count;j++)d.buildings.features.push(f('Point',coords[ri(n)],{id:'b'+j,population:1+ri(8)}));
  for(let j=0,count=1+ri(5);j<count;j++){const cap=2+ri(25);d.destinations.features.push(f('Point',coords[ri(n)],{name:'d'+j,...(rand()<.8?{capacity:cap,occupancy:ri(cap+1)}:{})}));}
  const o={...options,minutes:.1+rand()*3,mode:['manual','misto','automatico'][ri(3)],enforceCapacity:rand()<.5,pointAlternative:ri(3)},r=E.plan(d,o);check(r,o);
  if(o.mode!=='automatico')for(const f of d.destinations.features)A(r.destinations.some(x=>x.name===f.properties.name));
  const reversed=structuredClone(d);reversed.buildings.features.reverse();reversed.destinations.features.reverse();
  const repeat=E.plan(reversed,o);check(repeat,o);A.equal(repeat.summary.served,r.summary.served,`permuted coverage at trial ${trial}`);
  const allocation=result=>result.buildings.map(b=>({id:b.id,destination:result.destinations[b.destination]?.p,seconds:b.seconds})).sort((a,b)=>a.id.localeCompare(b.id));
  A.deepEqual(allocation(repeat),allocation(r),`permuted assignment at trial ${trial}`);
 }
});
