// Oráculos analíticos de geometria; coordenadas deslocadas para cidades diferentes.
// Os dados destas provas são sintéticos, separados do ensaio com serviços reais.
const {test}=require('node:test'),A=require('node:assert/strict'),E=require('../assets/js/cenario_engine.js');
const places=[['Recife',-34.908,-8.057],['Manaus',-60.008,-3.137],['Blumenau',-49.064,-26.919],['Petrópolis',-43.178,-22.508],['Rio Branco',-67.81,-9.976],['Lisboa',-9.139,38.713],['Hoboken',-74.032,40.738],['Tromsø',18.96,69.65]];
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const opts={allBuildings:false,mode:'manual',speed:1,minutes:30,margin:0,peoplePerBuilding:3,pointObjective:'balanced'};
function fixture(lon,lat,shape){
 const kx=111194.92664455874*Math.cos(lat*Math.PI/180),ky=111194.92664455874,xy=([x,y])=>[lon+x/kx,lat+y/ky],local=([x,y])=>[(x-lon)*kx,(y-lat)*ky],
   poly=ring=>ring.map(xy),rect=(w,s,e,n)=>[[w,s],[e,s],[e,n],[w,n],[w,s]],road=ps=>f('LineString',ps.map(xy),{highway:'residential'});
 let geometry,source,target,outside,roads,inside;
 if(shape==='concave'){
  geometry={type:'Polygon',coordinates:[poly([[0,0],[1000,0],[1000,200],[200,200],[200,1000],[0,1000],[0,0]])]};source=[100,800];target=[800,100];outside=[900,900];
  roads=[road([source,[100,100],target]),road([source,target])];inside=([x,y])=>x>=-.001&&y>=-.001&&x<=1000.001&&y<=1000.001&&(x<=200.001||y<=200.001);
 }else if(shape==='hole'){
  geometry={type:'Polygon',coordinates:[poly(rect(0,0,1000,1000)),poly(rect(400,400,600,600))]};source=[100,500];target=[900,500];outside=[500,500];roads=[road([source,target]),road([source,[100,100],[900,100],target])];inside=([x,y])=>x>=-.001&&y>=-.001&&x<=1000.001&&y<=1000.001&&!(x>400.001&&x<599.999&&y>400.001&&y<599.999);
 }else if(shape==='islands'){
  geometry={type:'MultiPolygon',coordinates:[[poly(rect(0,0,400,1000))],[poly(rect(600,0,1000,1000))]]};source=[100,500];target=[900,500];outside=[500,500];roads=[road([source,target])];inside=([x,y])=>x>=-.001&&y>=-.001&&x<=1000.001&&y<=1000.001&&(x<=400.001||x>=599.999);
 }else{
  geometry={type:'Polygon',coordinates:[poly([[0,0],[1000,0],[0,1000],[0,0]])]};source=[100,700];target=[700,100];outside=[900,900];roads=[road([source,target])];inside=([x,y])=>x>=-.001&&y>=-.001&&x+y<=1000.001;
 }
 const flood=fc([source,outside].map(([x,y])=>f('Polygon',[poly(rect(x-20,y-20,x+20,y+20))]))),
   data={aoi:fc([f(geometry.type,geometry.coordinates)]),roads:fc(roads),buildings:fc([f('Point',xy(source)),f('Point',xy(outside)),f('Point',xy([100,100]))]),flood,destinations:fc([f('Point',xy(target),{capacity:100,occupancy:0})])};
 return {data,xy,local,inside,road};
}
for(const [name,lon,lat] of places)for(const shape of ['concave','hole','islands','triangle'])test(`${name}: ${shape} respeita recorte real, exclusões e conectividade`,()=>{
 const q=fixture(lon,lat,shape),r=E.plan(q.data,opts);A.equal(r.summary.required,1);A.equal(r.summary.people,3);A.equal(r.buildings[1].demandStatus,'outside_area');A.equal(r.buildings[2].demandStatus,'outside_scope');A.deepEqual(E.route(r,1),[]);A.deepEqual(E.route(r,2),[]);
 A.equal(r.summary.assigned,shape==='islands'?0:1);
 for(const [a,b] of E.route(r,0).slice(1).map((b,i)=>[E.route(r,0)[i],b]))for(let j=0;j<=20;j++)A(q.inside(q.local(a.map((v,k)=>v+(b[k]-v)*j/20))),'A rota cruza o vazio ou sai do recorte');
});
test('recorte espacial da rede mantém tempo, trajeto, ponte e IDs de origem',()=>{
 for(const [name,lon,lat] of places){
  const q=fixture(lon,lat,'concave'),before=E.plan(q.data,opts),far=Array.from({length:15001},(_,i)=>q.road([[5000,5000+i*.01],[5100,5000+i*.01]])),
    after=E.plan({...q.data,roads:fc([...q.data.roads.features,...far])},opts);
  A.equal(after.summary.inputStreetSegments,15004);A.equal(after.summary.routingStreetSegments,3);A.equal(after.summary.roadFocusApplied,true);A.equal(after.buildings[0].seconds,before.buildings[0].seconds,name);A.deepEqual(E.route(after,0),E.route(before,0));
 }
 const road=f('MultiLineString',[[[0,0],[.001,0]],[[.1,.1],[.101,.1]]],{bridge:'yes',layer:1,osm_node_ids:[['a','b'],['c','d']],osm_node_tags:[[{}, {barrier:'gate',foot:'no'}],[{},{}]]}),
   kept=E.focusRoads([road],[[0,0]],1200);
 A.equal(kept.length,1);A.equal(kept[0].properties.bridge,'yes');A.deepEqual(kept[0].properties.osm_node_ids,['a','b']);A.deepEqual(kept[0].properties.osm_node_tags,[{}, {barrier:'gate',foot:'no'}]);
});
test('nenhuma exposição: não constrói rede nem cria rotas para milhares de casas secas',()=>{
 const q=fixture(-51,-30,'triangle');q.data.flood=fc([f('Polygon',[[[10,10],[11,10],[11,11],[10,11],[10,10]]])]);
 q.data.roads=fc(Array.from({length:31000},(_,i)=>q.road([[0,i*.01],[1000,i*.01]])));
 const r=E.plan(q.data,opts);A.equal(r.summary.people,0);A.equal(r.summary.routingStreetSegments,0);A.equal(r.graph.nodes.length,0);A.equal(r.destinations.length,0);A(r.buildings.every(b=>E.route(r,r.buildings.indexOf(b)).length===0));
});
test('71.913 footprints de nove coordenadas ultrapassam o teto antigo e preservam a geometria',()=>{
 const ring=Array.from({length:8},(_,i)=>[.0001*Math.cos(i*Math.PI/4),.0001*Math.sin(i*Math.PI/4)]);ring.push(ring[0]);
 const buildings=fc(Array.from({length:71913},(_,i)=>f('Polygon',[ring.map(([x,y])=>[-51+x+i*.00000001,-30+y])]))),valid=E.validate(buildings,'buildings');
 A.equal(valid.features.length,71913);A.deepEqual(valid.features.at(-1).geometry,buildings.features.at(-1).geometry);
});
