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
