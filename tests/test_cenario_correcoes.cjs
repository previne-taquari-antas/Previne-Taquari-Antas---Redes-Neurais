// Regressões da auditoria independente de 02/12/2026. Terrenos analíticos,
// não calibração com cheias reais.
const test = require('node:test'), A = require('node:assert/strict');
const T = require('../assets/js/cenario_terreno.js'), E = require('../assets/js/cenario_engine.js');
function wet(layer, x, y, size) {
  return layer.features.some(({ geometry: { coordinates: [r] } }) =>
    x + .5 > r[0][0] && x + .5 < r[1][0] &&
    size - y - .5 > r[0][1] && size - y - .5 < r[2][1]);
}
function run(size, values, level = 2) {
  return T.hand(values, size, size, 100, 1e12, level, [0, 0, size, size],
    Uint8Array.from(values, (_, i) => i % size === Math.floor(size / 2) ? 1 : 0));
}
test('D8: interior banks drain by steepest descent to adjacent mapped channel', () => {
  const values = Array.from({length:81}, (_,i) => 100 + 3*Math.abs(i%9-4) + .2*(8-Math.floor(i/9)));
  const below = run(9, values, 2.9), above = run(9, values, 3.1);
  for (let y=1; y<8; y++) for (const x of [3,5]) {
    A.equal(wet(below,x,y,9), false);
    A.equal(wet(above,x,y,9), true, `bank ${x},${y} has HAND 3m`);
  }
  A.equal(above.metadata.unresolvedCells, 0);
});
test('mapped drainage resolves connected flat terrain, including negative elevations', () => {
  for (const z of [-5,100,1100]) {
    const layer=run(9,Array(81).fill(z));
    for(let y=0;y<9;y++)for(let x=0;x<9;x++)A.equal(wet(layer,x,y,9),true);
    A.equal(layer.metadata.unresolvedCells,0);
  }
});
test('extending a mapped flat domain leaves the same central cells unchanged', () => {
  const small=run(9,Array(81).fill(100)), large=run(13,Array(169).fill(100));
  for(let y=0;y<9;y++)for(let x=0;x<9;x++)A.equal(wet(small,x,y,9),wet(large,x+2,y+2,13));
});
test('terrain basins without a downstream reference are reported as unknown', () => {
  const z=Array.from({length:81},(_,i)=>Math.abs(i%9-4)+Math.floor(i/9));
  const mask=new Uint8Array(81);mask[0]=1;
  const layer=T.hand(z,9,9,100,1e12,2,[0,0,9,9],mask);
  A(layer.metadata.unresolvedCells>0);
  A.equal(E.validate(layer,'flood').metadata.unresolvedCells,layer.metadata.unresolvedCells);
});
const feature=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties});
const fc=features=>({type:'FeatureCollection',features});
const data=()=>({roads:fc([feature('LineString',[[0,0],[.003,0]])]),
  buildings:fc([feature('Point',[0,0],{population:3})]),
  destinations:fc([feature('Point',[.003,0],{capacity:3})])});
const options={allBuildings:true,minutes:20,speed:.9,margin:0,mode:'manual',peoplePerBuilding:3};
test('unknown occupancy remains distinguishable from confirmed zero',()=>{
  const d=data();let r=E.plan(d,options);
  A.equal(r.summary.served,3);A.equal(r.destinations[0].occupancy,null);A.equal(r.summary.capacityVerified,false);
  d.destinations.features[0].properties.occupancy=0;r=E.plan(d,options);
  A.equal(r.summary.served,3);A.equal(r.destinations[0].occupancy,0);A.equal(r.summary.capacityVerified,true);
});
test('strict capacity requires occupancy; a full shelter cannot accept people',()=>{
  const d=data();A.equal(E.plan(d,{...options,enforceCapacity:true}).summary.served,0);
  d.destinations.features[0].properties.occupancy=0;
  A.equal(E.plan(d,{...options,enforceCapacity:true}).summary.served,3);
  d.destinations.features[0].properties.occupancy=3;
  A.equal(E.plan(d,options).summary.served,0);
});
test('clearing canonical occupancy overrides a previous imported alias',()=>{
  const d=data();d.destinations.features[0].properties.occupancy=0;
  d.destinations.features[0].properties.ocupacao=null;
  A.equal(E.plan(d,options).destinations[0].occupancy,null);
  A.equal(E.plan(d,{...options,enforceCapacity:true}).summary.served,0);
});
const slopeTerrain={width:3,height:3,bbox:[0,-.001,.003,.001],values:[5,20,40,5,20,40,5,20,40],source:'Terrain sintético'};
test('elevation sampling preserves zero/negative altitude and rejects gaps or outside coverage',()=>{
  A.equal(E.elevationAt({...slopeTerrain,values:Array(9).fill(0)},[.001,0]),0);
  A.equal(E.elevationAt({...slopeTerrain,values:Array(9).fill(-5)},[.001,0]),-5);
  A.equal(E.elevationAt(slopeTerrain,[1,1]),null);
  A.equal(E.elevationAt({...slopeTerrain,values:Array(9).fill(NaN)},[.001,0]),null);
});
test('higher-ground suggestions use the highest reachable road point, not the nearest point',()=>{
  const d=data();const r=E.plan(d,{...options,mode:'automatico',destinationPriority:'higher',terrain:slopeTerrain});
  A.equal(r.summary.served,3);A.equal(r.destinations.length,1);A.equal(r.destinations[0].elevation,40);
  A.equal(r.buildings[0].elevation,5);A.equal(r.summary.destinationPriorityApplied,'higher');
  A(!Object.hasOwn(r.options,'terrain'));
});
test('a higher point outside the walking deadline cannot replace a reachable destination',()=>{
  const d=data();d.roads.features[0].geometry.coordinates=[[0,0],[.0008,0],[.003,0]];
  const r=E.plan(d,{...options,mode:'automatico',minutes:2,destinationPriority:'higher',terrain:slopeTerrain});
  A.equal(r.summary.served,3);A(r.destinations[0].elevation<40);
  A(r.destinations[0].elevation>r.buildings[0].elevation);A(r.buildings[0].seconds<=120);
});
test('minimum elevation filters registered destinations and requires an elevation model',()=>{
  A.throws(()=>E.plan(data(),{...options,minElevation:30}),/Carregue o relevo/);
  A.equal(E.plan(data(),{...options,minElevation:30,terrain:slopeTerrain}).summary.served,3);
  A.equal(E.plan(data(),{...options,minElevation:41,terrain:slopeTerrain}).summary.served,0);
});
test('missing elevation is explicit, not converted to a zero-metre measurement',()=>{
  const r=E.plan(data(),{...options,destinationPriority:'higher'});
  A.equal(r.destinations[0].elevation,null);A.equal(r.summary.terrainUsed,false);
  A.equal(r.summary.elevationUnverified,1);A.equal(r.summary.destinationPriorityApplied,'coverage');
});
test('base outside the selected area is distinguishable from valid zero demand',()=>{
  const d=data();d.aoi=fc([feature('Polygon',[[[1,1],[2,1],[2,2],[1,2],[1,1]]])]);
  const r=E.plan(d,options);A.equal(r.summary.inAreaBuildings,0);A.equal(r.summary.inputBuildings,1);
  delete d.aoi;A.equal(E.plan(d,options).summary.inAreaBuildings,1);
});
test('automatic higher-ground destinations cannot be level with or below the origin',()=>{
  const r=E.plan(data(),{...options,mode:'automatico',destinationPriority:'higher',terrain:{...slopeTerrain,values:Array(9).fill(5)}});
  A.equal(r.summary.served,0);
  A.equal(r.buildings[0].reason,'Sem destino com a diferença de cota exigida no tempo escolhido');
});
test('centimetre differences do not qualify under the default elevation gain',()=>{
  const terrain={...slopeTerrain,values:[5,5.1,5.2,5,5.1,5.2,5,5.1,5.2]},d=data();
  A.equal(E.plan(d,{...options,mode:'automatico',destinationPriority:'higher',terrain}).summary.served,0);
  const r=E.plan(d,{...options,mode:'automatico',destinationPriority:'higher',terrain,minElevationGain:.1});
  A.equal(r.summary.served,3);A.equal(r.summary.minElevationGain,.1);
  A.throws(()=>E.plan(d,{...options,minElevationGain:-1}),/Diferença mínima/);
});
const balancedOptions={...options,pointObjective:'balanced',mode:'automatico',speed:1};
function medianData(){return {roads:fc([feature('LineString',[[0,0],[.001,0],[.002,0]])]),buildings:fc([feature('Point',[0,0],{population:9,id:'left'}),feature('Point',[.002,0],{population:1,id:'right'})])};}
test('few-points objective uses the population-weighted median, not the highest or farthest vertex',()=>{
 const d=medianData(),r=E.plan(d,balancedOptions);
 A.equal(r.destinations.length,1);A.equal(r.summary.served,10);A.equal(r.destinations[0].p[0],0);
 const independentlyWeighted=r.buildings.reduce((s,b)=>s+b.people*b.seconds,0)/10;
 A.equal(r.summary.meanWalkSeconds,independentlyWeighted);A(r.summary.maxWalkSeconds<=1200);
 A.equal(r.alternatives[0].points,1);A.equal(r.alternatives[1].points,2);
 A(r.alternatives[1].meanSeconds<r.alternatives[0].meanSeconds);
});
test('additional-point comparison keeps coverage and exports the chosen assignment',()=>{
 const d=medianData(),few=E.plan(d,balancedOptions),extra=E.plan(d,{...balancedOptions,pointAlternative:1});
 A.equal(extra.summary.served,few.summary.served);A.equal(extra.destinations.length,2);
 A.equal(extra.summary.meanWalkSeconds,0);A.equal(extra.summary.selectedAlternative,1);
 A.deepEqual(extra.buildings.map(b=>E.route(extra,extra.buildings.indexOf(b)).at(-1)),extra.buildings.map(b=>b.p));
});
test('coverage and the walking deadline cannot be traded for a smaller point count',()=>{
 const d=medianData(),r=E.plan(d,{...balancedOptions,minutes:.5});
 A.equal(r.summary.served,10);A.equal(r.destinations.length,2);
 A(r.buildings.every(b=>b.seconds<=30));
});
test('a blocked network cannot be merged by point-count minimization',()=>{
 const d=medianData();d.blocks=fc([feature('Point',[.001,0])]);
 const r=E.plan(d,balancedOptions);A.equal(r.summary.served,10);A.equal(r.destinations.length,2);
 for(let i=0;i<r.buildings.length;i++){const route=E.route(r,i);for(let j=1;j<route.length;j++)A(!E.hit(route[j-1],route[j],d.blocks.features));}
});
test('altitude is a feasibility filter while mean walking time chooses among eligible locations',()=>{
 const d=data();delete d.destinations;d.roads.features[0].geometry.coordinates=[[0,0],[.001,0],[.002,0],[.003,0]];
 const r=E.plan(d,{...balancedOptions,destinationPriority:'higher',terrain:slopeTerrain,minElevationGain:1});
 A.equal(r.summary.served,3);A.equal(r.destinations.length,1);A.equal(r.destinations[0].p[0],.001);
 A.equal(r.destinations[0].elevation,12.5);A(r.destinations[0].elevation>r.buildings[0].elevation+1);
});
test('registered destinations stay fixed even when another coordinate would improve the mean',()=>{
 const d=medianData();d.destinations=fc([feature('Point',[.001,0],{name:'Fixed destination'})]);
 for(const pointAlternative of [0,1,2]){
  const r=E.plan(d,{...balancedOptions,mode:'misto',pointAlternative});
  A(r.destinations.some(d=>d.name==='Fixed destination'&&d.origin==='usuario'));A.equal(r.summary.served,10);
 }
});
test('unreachable people are explicit and are not counted as zero-time walks in the average',()=>{
 const d=medianData();d.buildings.features[1].geometry.coordinates=[1,1];
 const r=E.plan(d,balancedOptions);A.equal(r.summary.served,9);A.equal(r.summary.people,10);A.equal(r.summary.unassigned,1);
 A.equal(r.summary.meanWalkSeconds,r.buildings[0].seconds);
});
test('capacity-aware moves can free a shelter for a whole pending household',()=>{
 const d=medianData();d.destinations=fc([feature('Point',[.002,0],{name:'Large',capacity:9,occupancy:0}),feature('Point',[0,0],{name:'Small',capacity:1,occupancy:0})]);
 const r=E.plan(d,{...balancedOptions,mode:'manual',enforceCapacity:true});
 A.equal(r.summary.served,10);A.equal(r.summary.unassigned,0);
 A.equal(r.destinations[0].used,9);A.equal(r.destinations[1].used,1);
 for(const target of r.destinations)A(target.used+target.occupancy<=target.capacity);
});
test('swapping households between full shelters reduces mean time without exceeding capacity',()=>{
 const d=medianData();d.roads.features[0].geometry.coordinates=[[0,0],[.0014,0],[.003,0]];
 d.buildings.features[0].properties.population=1;d.buildings.features[1].properties.population=1;d.buildings.features[1].geometry.coordinates=[.003,0];
 d.destinations=fc([feature('Point',[.0014,0],{name:'Middle',capacity:1,occupancy:0}),feature('Point',[0,0],{name:'Left',capacity:1,occupancy:0})]);
 const legacy=E.plan(structuredClone(d),{...balancedOptions,mode:'manual',pointObjective:'legacy'}),r=E.plan(d,{...balancedOptions,mode:'manual'});
 A.equal(r.summary.served,2);A(r.summary.meanWalkSeconds<legacy.summary.meanWalkSeconds);
 A.equal(r.destinations[r.buildings[0].destination].name,'Left');A.equal(r.destinations[r.buildings[1].destination].name,'Middle');
 A(r.destinations.every(d=>d.used<=d.capacity));
});
test('household indivisibility and occupied shelter slots remain hard constraints',()=>{
 const d=medianData();d.buildings.features=[feature('Point',[0,0],{population:2})];
 d.destinations=fc([feature('Point',[0,0],{capacity:2,occupancy:1}),feature('Point',[.002,0],{capacity:1,occupancy:0})]);
 const r=E.plan(d,{...balancedOptions,mode:'manual',enforceCapacity:true});A.equal(r.summary.served,0);A.equal(r.summary.meanWalkSeconds,null);
 A(r.destinations.every(d=>d.used===0));
});
test('reported Porto Alegre scenario: optimize only known demand, preserving coverage and complete-route constraints',()=>{
 const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
 const fixture=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'fixtures/brasil_osm/porto_alegre_planejamento.json.gz'))));
 A.equal(fixture.data.flood.coverage.classes.filter(v=>v===0).length,70997);
 const legacy=E.plan(structuredClone(fixture.data),{...fixture.options,terrain:fixture.terrain,pointObjective:'legacy'}),
  r=E.plan(fixture.data,{...fixture.options,terrain:fixture.terrain,pointObjective:'balanced'});
 A(r.destinations.length<=legacy.destinations.length);
 A(r.summary.served>=legacy.summary.served);
 A(r.summary.meanWalkSeconds<=legacy.summary.meanWalkSeconds);
 A(r.summary.indeterminateBuildings>0);A(r.summary.indeterminatePeople>0);A.equal(r.summary.floodCoverageLegacy,false);
 const covered=new Set(legacy.buildings.filter(b=>b.destination!=null).map(b=>b.id));
 for(const b of r.buildings){
  if(covered.has(b.id))A(b.destination!=null,`known coverage lost for${b.id}`);
  if(b.demandStatus==='indeterminate')A.equal(b.destination,undefined);
  if(b.destination!=null){
   A(b.seconds<=1200+1e-7);A(r.destinations[b.destination].elevation-b.elevation>=1-1e-8);
   A.equal(b.routeUnknown,false);
   const route=E.route(r,r.buildings.indexOf(b));
   for(let i=1;i<route.length;i++)A.equal(E.floodSegmentUnknown(fixture.data.flood,route[i-1],route[i]),false);
  }
 }
 for(const d of r.destinations)A.equal(E.floodClassAt(fixture.data.flood,d.p),'dry');
 for(let i=1;i<r.alternatives.length;i++){
  A.equal(r.alternatives[i].served,r.alternatives[0].served);
  A(r.alternatives[i].meanSeconds<r.alternatives[i-1].meanSeconds);
 }
 const reversed=structuredClone(fixture.data);reversed.roads.features.reverse();
 const repeat=E.plan(reversed,{...fixture.options,terrain:fixture.terrain,pointObjective:'balanced'});
 A.deepEqual(repeat.summary,r.summary);
 A.deepEqual(repeat.destinations.map(d=>d.p),r.destinations.map(d=>d.p));
 A.deepEqual(repeat.alternatives,r.alternatives);
 // Physical connectivity is independent of the HAND eligibility decision.
 // The permitted cycleway connects the two actual OSM source nodes; never
 // manufacture that connection by proximity or by changing elevations.
 function connected(includeCycleway){
  const roadTypes=fixture.options.roadTypes.split(',');if(includeCycleway)roadTypes.push('cycleway');
  const g=E.graph(fixture.data.roads.features,{roadTypes}),
   a=g.nodeMeta.findIndex(n=>n.sourceId==='5433533706'),b=g.nodeMeta.findIndex(n=>n.sourceId==='4472811253');
  A(a>=0&&b>=0);const adj=g.nodes.map(()=>[]);for(const[u,v]of g.edges){adj[u].push(v);adj[v].push(u);}
  const seen=new Set([a]),stack=[a];while(stack.length){for(const v of adj[stack.pop()])if(!seen.has(v)){seen.add(v);stack.push(v);}}
  return seen.has(b);
 }
 A.equal(connected(false),false);A.equal(connected(true),true);
});
test('weighted 90th percentile distinguishes nine residents from one distant household',()=>{
 const d=medianData();d.destinations=fc([feature('Point',[0,0],{name:'Fixed'})]);
 let r=E.plan(d,{...balancedOptions,mode:'manual'});
 A.equal(r.summary.p90WalkSeconds,0);A(r.summary.maxWalkSeconds>200);
 A.equal(r.destinations[0].walking.people,10);
 A.equal(r.destinations[0].walking.p90Seconds,0);
 d.buildings.features[0].properties.population=8;d.buildings.features[1].properties.population=2;
 r=E.plan(d,{...balancedOptions,mode:'manual'});
 A.equal(r.summary.p90WalkSeconds,r.summary.maxWalkSeconds);
 A(Math.abs(r.summary.meanWalkSeconds-r.summary.maxWalkSeconds*.2)<1e-8);
});
test('unserved residents and empty registered points have no fabricated walking percentile',()=>{
 const d=medianData();d.destinations=fc([feature('Point',[.001,0],{name:'Fixed'})]);
 const r=E.plan(d,{...balancedOptions,mode:'manual',minutes:.1});
 A.equal(r.summary.served,0);A.equal(r.summary.p90WalkSeconds,null);A.equal(r.summary.maxWalkSeconds,null);
 A.deepEqual(r.destinations[0].walking,{people:0,meanSeconds:null,p90Seconds:null,maxSeconds:null});
});
test('automatic sampling cannot discard reachable demand in small disconnected neighborhoods',()=>{
 const d={roads:fc([]),buildings:fc([])};
 for(let i=0;i<201;i++){
  const x=i*.01;d.roads.features.push(feature('LineString',[[x,0],[x+.0001,0]]));
  d.buildings.features.push(feature('Point',[x,0],{population:1,id:'house-'+i}));
 }
 const r=E.plan(d,balancedOptions);
 A.equal(r.summary.served,201);A.equal(r.summary.unassigned,0);A.equal(r.destinations.length,201);
 A(r.destinations.every(d=>d.walking.people===1));
});
test('every alternative reports resident-weighted distribution for its own assignment',()=>{
 const d=medianData();const base=E.plan(d,balancedOptions);
 for(const a of base.alternatives){
  const r=E.plan(d,{...balancedOptions,pointAlternative:a.extraPoints});
  A.equal(a.meanSeconds,r.summary.meanWalkSeconds);A.equal(a.p90Seconds,r.summary.p90WalkSeconds);A.equal(a.maxSeconds,r.summary.maxWalkSeconds);
  A(r.summary.p90WalkSeconds<=r.summary.maxWalkSeconds);
  const weighted=r.destinations.reduce((sum,d)=>sum+d.walking.people*d.walking.meanSeconds,0)/r.summary.served;
  A(Math.abs(weighted-r.summary.meanWalkSeconds)<1e-8);
 }
});
test('supplementary network search cannot offer an eligible point beyond the walking deadline',()=>{
 const d={roads:fc([feature('LineString',[[0,0],[.01,0]])]),buildings:fc([feature('Point',[0,0],{population:3})]),
  eligible:fc([feature('Polygon',[[[.009,-.001],[.011,-.001],[.011,.001],[.009,.001],[.009,-.001]]])])};
 const r=E.plan(d,{...balancedOptions,minutes:1});
 A.equal(r.summary.served,0);A.equal(r.summary.unassigned,1);A.equal(r.destinations.length,0);
 A.equal(r.summary.meanWalkSeconds,null);A.equal(r.summary.p90WalkSeconds,null);
 A.equal(r.buildings[0].reason,'Sem destino alcançável no tempo escolhido');
});
test('pedestrian-permitted cycleways connect the walking network while prohibitions and street choices remain effective',()=>{
 const d={roads:fc([feature('LineString',[[0,0],[.001,0]],{highway:'residential'}),feature('LineString',[[.001,0],[.004,0]],{highway:'cycleway',foot:'designated'})]),
  buildings:fc([feature('Point',[0,0],{population:3})]),destinations:fc([feature('Point',[.004,0],{name:'Destination'})])};
 const o={...balancedOptions,mode:'manual',roadTypes:'residential,cycleway'};
 for(const foot of ['yes','designated','permissive']){d.roads.features[1].properties.foot=foot;A.equal(E.plan(d,o).summary.served,3);}
 for(const foot of ['no',undefined]){d.roads.features[1].properties.foot=foot;A.equal(E.plan(d,o).summary.served,0);}
 d.roads.features[1].properties.foot='designated';
 A.equal(E.plan(d,{...o,roadTypes:'residential'}).summary.served,0);
 d.roads.features[1].properties.access='no';A.equal(E.plan(d,o).summary.served,3);
 d.roads.features[1].properties.foot='no';A.equal(E.plan(d,o).summary.served,0);
});
test('origin elevations and disconnected suggestions are explicit for inspection',()=>{
 const d={roads:fc([feature('LineString',[[0,0],[.001,0],[.002,0]]),feature('LineString',[[.01,0],[.011,0]])]),
  buildings:fc([feature('Point',[0,0],{population:3}),feature('Point',[.01,0],{population:2})])};
 const terrain={width:2,height:2,bbox:[-.001,-.001,.012,.001],values:[10,20,10,20]},r=E.plan(d,{...balancedOptions,terrain,destinationPriority:'coverage'});
 A(r.summary.isolatedSuggestions>0);
 for(const target of r.destinations){const h=target.assigned.map(i=>r.buildings[i].elevation);A.equal(target.originElevation.min,Math.min(...h));A.equal(target.originElevation.max,Math.max(...h));A.equal(target.originElevation.minGain,target.elevation-Math.max(...h));A(target.network.nodes>=2);}
});
