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

test('incomplete drainage cannot classify demand or assign destinations in any planning mode',()=>{
  for(const allBuildings of [false,true]) for(const mode of ['manual','automatico','misto']) {
    const d=data();
    d.flood=fc([feature('Polygon',[[[.01,.01],[.02,.01],[.02,.02],[.01,.02],[.01,.01]]])]);
    d.flood.metadata={drainageThresholdM2:100000,drainageCells:10,unresolvedCells:20,totalCells:100};
    for(const flood of [d.flood,E.validate(d.flood,'flood'),JSON.parse(JSON.stringify(d.flood))]) {
      A.throws(()=>E.plan({...d,flood},{...options,allBuildings,mode,margin:100}), /Cobertura de drenagem incompleta/);
    }
  }
});

test('invalid drainage coverage metadata cannot be discarded during import',()=>{
  for(const metadata of [{unresolvedCells:3},
    {drainageThresholdM2:1,drainageCells:2,unresolvedCells:null,totalCells:9},
    {drainageThresholdM2:1,drainageCells:2,unresolvedCells:10,totalCells:9}]) {
    A.throws(()=>E.validate({...fc([]),metadata},'flood',{allowEmpty:true}), /cobertura de drenagem/);
  }
});

test('legacy experimental HAND and explicitly blocked previews cannot enter quantitative planning',()=>{
  const model={...fc([feature('Polygon',[[[.01,.01],[.02,.01],[.02,.02],[.01,.02],[.01,.01]]],{modelo:'HAND experimental',nivel_m:2})])};
  for(const metadata of [undefined,{status:'blocked_unvalidated'},{preview_only:true},
    {usable_for_building_risk:false}]) {
    const flood={...model,...(metadata?{metadata}:{})};
    A.throws(()=>E.validate(flood,'flood'),/cobertura|bloquead|prévia/);
    for(const allBuildings of [false,true]) for(const mode of ['manual','automatico','misto'])
      A.throws(()=>E.plan({...data(),flood},{...options,allBuildings,mode}),/cobertura|bloquead|prévia/);
  }
  const observed=JSON.parse(JSON.stringify(model));
  delete observed.features[0].properties.modelo;
  A.doesNotThrow(()=>E.plan({...data(),flood:observed},options));
});

test('a stale HAND snapshot remains blocked after JSON export and validation',()=>{
  const d=data();
  d.flood=fc([feature('Polygon',[[[.01,.01],[.02,.01],[.02,.02],[.01,.02],[.01,.01]]])]);
  d.flood.metadata={drainageThresholdM2:100000,drainageCells:10,unresolvedCells:0,totalCells:100,requiresRegeneration:true};
  for(const flood of [d.flood,E.validate(d.flood,'flood'),JSON.parse(JSON.stringify(E.validate(d.flood,'flood')))]) {
    A.equal(flood.metadata.requiresRegeneration,true);
    for(const mode of ['manual','automatico','misto'])
      A.throws(()=>E.plan({...d,flood},{...options,mode}),/Mancha HAND desatualizada/);
  }
  d.flood.metadata.requiresRegeneration=false;
  A.equal(E.plan(d,options).summary.served,3);
  d.flood.metadata.requiresRegeneration='false';
  A.throws(()=>E.validate(d.flood,'flood'),/Estado de atualização da mancha inválido/);
});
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
