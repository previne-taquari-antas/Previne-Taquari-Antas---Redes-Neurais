// Diagnóstico dos trechos realmente retirados pelos bloqueios manuais.
const {test}=require('node:test'),A=require('node:assert/strict'),E=require('../assets/js/cenario_engine.js');
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties});
const fc=features=>({type:'FeatureCollection',features});
const point=(p,properties={})=>f('Point',p,properties);
const road=coordinates=>f('LineString',coordinates,{highway:'residential'});
const box=(w,s,e,n)=>f('Polygon',[[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
const o={mode:'manual',allBuildings:false,margin:0,speed:1,minutes:20,peoplePerBuilding:3};
const base=()=>({roads:fc([road([[0,0],[.004,0]]),road([[0,0],[0,.002],[.004,.002],[.004,0]])]),
 buildings:fc([point([0,0]),point([.001,0],{pessoas:20})]),destinations:fc([point([.004,0])]),flood:fc([box(-.00001,-.00001,.00001,.00001)])});
function assertDiagnosis(r,blocks){
 A.equal(r.blockedEdges.length,r.summary.manualBlockedEdges);
 A.equal(new Set(r.blockedEdges).size,r.blockedEdges.length);
 const usable=new Set(r.available.map(([a,b])=>a+','+b));
 for(const index of r.blockedEdges){
  const [a,b]=r.graph.edges[index];A(!usable.has(a+','+b));
  A(E.hit(r.graph.nodes[a],r.graph.nodes[b],blocks));
 }
 for(let i=0;i<r.buildings.length;i++){
  const route=E.route(r,i);for(let j=1;j<route.length;j++)A(!E.hit(route[j-1],route[j],blocks));
 }
}
test('a manual blockage reports excluded road sections while the wet-only demand stays unchanged',()=>{
 const d=base(),before=E.plan(d,o);d.blocks=fc([point([.002,0])]);const after=E.plan(d,o);
 A.equal(before.summary.people,3);A.equal(after.summary.people,3);A.equal(after.summary.served,3);
 A(after.buildings[0].seconds>before.buildings[0].seconds+180);A(after.blockedEdges.length>0);
 assertDiagnosis(after,d.blocks.features);A.deepEqual(E.route(after,1),[]);
 delete d.blocks;const restored=E.plan(d,o);A.equal(restored.buildings[0].seconds,before.buildings[0].seconds);A.deepEqual(restored.blockedEdges,[]);
});
test('overlapping point, line and area blockages never double-count an excluded section',()=>{
 const d=base();d.blocks=fc([point([.002,0]),f('LineString',[[.002,-.0001],[.002,.0001]]),box(.0019,-.0001,.0021,.0001)]);
 const r=E.plan(d,o);A(r.blockedEdges.length>0);assertDiagnosis(r,d.blocks.features);
});
test('a blockage can cut an off-network building access without intersecting a road',()=>{
 const d=base();d.roads.features.length=1;d.buildings=fc([point([0,.001])]);d.flood=fc([box(-.00001,.00099,.00001,.00101)]);
 const before=E.plan(d,o);A.equal(before.summary.served,3);d.blocks=fc([f('LineString',[[-.002,.0005],[.002,.0005]])]);const after=E.plan(d,o);
 A.equal(after.summary.required,1);A.equal(after.summary.served,0);A.deepEqual(after.blockedEdges,[]);assertDiagnosis(after,d.blocks.features);
});
test('flood and drainage exclusions alone are not reported as manual road blockages',()=>{
 const d=base();d.flood.features.push(box(.0019,-.0001,.0021,.0001));const r=E.plan(d,{...o,excludeFlood:true});
 A(r.removed>0);A.deepEqual(r.blockedEdges,[]);A.equal(r.summary.manualBlockedEdges,0);
 d.flood={...fc([]),coverage:{version:1,width:4,height:1,bbox:[0,-.001,.004,.001],classes:[2,0,1,1]}};
 const unknown=E.plan(d,o);A(unknown.summary.unknownRemovedEdges>0);A.deepEqual(unknown.blockedEdges,[]);
});
