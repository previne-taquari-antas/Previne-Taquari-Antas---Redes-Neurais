const {test}=require('node:test'),A=require('node:assert/strict'),E=require('../assets/js/cenario_engine.js');
const O=require('../assets/js/cenario_osm.js');
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const rect=(w,s,e,n)=>f('Polygon',[[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
const base={roads:fc([f('LineString',[[0,.0005],[.004,.0005]])]),destinations:fc([f('Point',[.004,.0005],{capacity:100,occupancy:0})])};
const o={allBuildings:false,mode:'manual',pointObjective:'balanced',speed:1,minutes:20,margin:0,peoplePerBuilding:3,snapMax:200};
function run(buildings,flood,extra={}){return E.plan({...base,buildings:fc(buildings),flood}, {...o,...extra});}
test('a dry home one metre outside is excluded even with a 100 metre safety setback',()=>{
 for(const margin of [0,1,100,1000]){
  const r=run([f('Point',[.00101,.0005])],fc([rect(0,0,.001,.001)]),{margin});
  A.equal(r.summary.required,0);A.equal(r.summary.people,0);A.equal(r.buildings[0].node,-1);A.equal(r.buildings[0].demandStatus,'outside_scope');A.equal(r.buildings[0].destination,undefined);A.deepEqual(E.route(r,0),[]);
 }
});
test('a footprint crossing the flood boundary is exposed even when its centre is dry',()=>{
 const r=run([rect(.0009,.0002,.0015,.0008)],fc([rect(0,0,.001,.001)]));
 A.equal(r.summary.required,1);A.equal(r.buildings[0].floodIntersects,true);A.equal(r.buildings[0].floodClass,'dry');A.equal(r.buildings[0].exposureClass,'wet');
});
test('flood fully inside a large building footprint is detected, but water in a courtyard is excluded',()=>{
 const building=rect(0,0,.002,.002),flood=fc([rect(.0002,.0002,.0003,.0003)]);
 A.equal(run([building],flood).summary.required,1);
 const courtyard=rect(0,0,.002,.002);courtyard.geometry.coordinates.push(rect(.0001,.0001,.0004,.0004).geometry.coordinates[0]);
 A.equal(run([courtyard],flood).summary.required,0);
 const floodWithHole=rect(0,0,.003,.003);floodWithHole.geometry.coordinates.push(rect(.0001,.0001,.0025,.0025).geometry.coordinates[0]);
 A.equal(run([rect(.001,.001,.0015,.0015)],fc([floodWithHole])).summary.required,0);
});
test('multipolygons and touching boundaries use the actual geometry, without an added buffer',()=>{
 const multi=f('MultiPolygon',[rect(.002,.002,.0025,.0025).geometry.coordinates,rect(.0009,.0002,.0012,.0008).geometry.coordinates]);
 A.equal(run([multi],fc([rect(0,0,.001,.001)])).summary.required,1);
 A.equal(run([rect(.001,.0002,.0012,.0008)],fc([rect(0,0,.001,.001)])).summary.required,1);
 A.equal(run([rect(.001001,.0002,.0012,.0008)],fc([rect(0,0,.001,.001)])).summary.required,0);
});
test('HAND cell coverage intersects footprints and preserves unknown geometry separately',()=>{
 const h={...fc([]),coverage:{version:1,width:4,height:1,bbox:[0,0,.004,.001],classes:[2,1,0,1]}},
  r=run([rect(.0009,.0002,.0015,.0008),rect(.0019,.0002,.0025,.0008),f('Point',[.0011,.0005]),f('Point',[.0041,.0005])],h,{margin:100});
 A.equal(r.summary.required,1);A.equal(r.summary.indeterminateBuildings,2);A.equal(r.buildings[2].demandStatus,'outside_scope');
 A.equal(r.buildings[1].demandStatus,'indeterminate');A.equal(r.buildings[3].demandStatus,'indeterminate');
});
test('excluded buildings never influence access projection nodes or receive a route',()=>{
 const flood=fc([rect(0,0,.001,.001)]),wet=f('Point',[.0005,.0005],{pessoas:2}),dry=Array.from({length:100},(_,i)=>f('Point',[.0011+i*.00001,.0005]));
 const a=run([wet],flood),b=run([wet,...dry],flood);A.equal(b.summary.people,2);A.equal(a.graph.nodes.length,b.graph.nodes.length);A.equal(a.buildings[0].seconds,b.buildings[0].seconds);
 A(b.buildings.slice(1).every(x=>!x.required&&x.node===-1&&x.destination==null));
});
test('OpenStreetMap downloads and preserves footprints in preference to a supplied centre',()=>{
 const geometry=rect(.0009,.0002,.0015,.0008).geometry.coordinates[0].map(([lon,lat])=>({lon,lat}));
 const b=O.converte({elements:[{type:'way',id:1,tags:{building:'yes'},center:{lon:.0012,lat:.0005},geometry}]}).buildings;
 A.equal(b.features[0].geometry.type,'Polygon');A.equal(run(b.features,fc([rect(0,0,.001,.001)])).summary.required,1);
 A.doesNotMatch(O.consulta([0,0,.01,.01]),/out tags center/);
});
test('OSM multipolygon fragments retain courtyards, without inventing an open footprint',()=>{
 const ring=rect(0,0,.002,.002).geometry.coordinates[0],hole=rect(.0001,.0001,.0004,.0004).geometry.coordinates[0],
  way=(role,points)=>({role,geometry:points.map(([lon,lat])=>({lon,lat}))});
 const b=O.converte({elements:[{type:'relation',id:1,tags:{building:'yes'},members:[way('outer',ring.slice(0,3)),way('outer',ring.slice(2)),way('inner',hole)]}]}).buildings;
 A.equal(b.features.length,1);A.equal(b.features[0].geometry.coordinates.length,2);
 A.equal(run(b.features,fc([rect(.0002,.0002,.0003,.0003)])).summary.required,0);
 const broken=O.converte({elements:[{type:'relation',id:2,tags:{building:'yes'},members:[way('outer',ring.slice(0,3))]}]}).buildings;
 A.equal(broken.features.length,0);
});
