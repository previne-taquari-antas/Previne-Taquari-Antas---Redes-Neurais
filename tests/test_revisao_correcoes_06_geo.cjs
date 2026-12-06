// Geometria OSM e aritmética local: não valida cadastro, modelo de cheia nem cotas em campo.
const {test}=require('node:test'),A=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const E=require('../assets/js/cenario_engine.js'),O=require('../assets/js/cenario_osm.js');
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features}),
  ring=(w,s,e,n)=>[[w,s],[e,s],[e,n],[w,n],[w,s]],geom=r=>r.map(([lon,lat])=>({lon,lat})),
  way=(id,r,tags={building:'yes'})=>({type:'way',id,tags,geometry:geom(r)}),
  member=(ref,role,r)=>({type:'way',ref,role,...(r?{geometry:geom(r)}:{})}),
  relation=(id,members,tags={building:'yes',type:'multipolygon'})=>({type:'relation',id,tags,members});
const outer=ring(0,0,.002,.002),hole=ring(.0005,.0005,.0015,.0015),
  options={allBuildings:false,mode:'manual',margin:0,speed:1,minutes:20,peoplePerBuilding:3};
function plan(buildings,wet){return E.plan({buildings,roads:fc([f('LineString',[[0,0],[.004,0]])]),flood:fc([f('Polygon',[wet])])},options);}
test('G06-01: only a represented member exterior is replaced; IDs, orientation and input order do not double-count it',()=>{
 for(const [wayId,ref] of [[11,11],['11',11],[11,'11']])for(const reverseInput of [false,true]){
  const rotated=[...outer.slice(2,-1),...outer.slice(0,3)],elements=[way(wayId,rotated.slice().reverse()),
   relation('22',[member(ref,'outer',outer),member(12,'inner',hole)]),way(33,ring(.003,0,.004,.001))];
  if(reverseInput)elements.reverse();const b=O.converte({elements}).buildings;
  A.deepEqual(b.features.map(f=>f.id).sort(),['relation/22','way/33']);
  A.equal(b.features.find(f=>f.id==='relation/22').geometry.coordinates.length,2);E.validate(b,'buildings');
 }
});
test('G06-01: flood in a courtyard causes zero demand; flood on the structure counts it once',()=>{
 const buildings=O.converte({elements:[way(11,outer),relation(22,[member(11,'outer',outer),member(12,'inner',hole)])]}).buildings;
 A.equal(plan(buildings,ring(.0008,.0008,.0012,.0012)).summary.required,0);
 const r=plan(buildings,ring(-.0001,-.0001,.0003,.0003));A.equal(r.summary.required,1);A.equal(r.summary.people,3);
});
test('G06-01: independent footprints, complex relations and conflicting member geometry are not merged by location',()=>{
 const independent=way(99,outer),r=relation(22,[member(11,'outer',outer)]);
 let b=O.converte({elements:[way(11,outer),independent,r]}).buildings;
 A.deepEqual(b.features.map(f=>f.id).sort(),['relation/22','way/99']);
 b=O.converte({elements:[way(11,outer),way(99,ring(.003,0,.004,.001)),{...r,tags:{building:'yes',type:'building'}}]}).buildings;
 A(b.features.some(f=>f.id==='way/11'));A(b.features.some(f=>f.id==='way/99'));
 b=O.converte({elements:[way(11,ring(.005,0,.006,.001)),r]}).buildings;
 A.deepEqual(b.features.map(f=>f.id).sort(),['relation/22','way/11']);
});
test('G06-01: incomplete outer/inner, outside holes and self-crossing relations preserve valid exterior fallback',()=>{
 const bowtie=[[.0005,.0005],[.0015,.0015],[.0005,.0015],[.0015,.0005],[.0005,.0005]],
  cases=[
   [member(11,'outer',outer),member(12,'inner')],
   [member(11,'outer',outer),member(12,'inner',hole.slice(0,3))],
   [member(11,'outer',outer),member(13,'outer',outer.slice(0,3))],
   [member(11,'outer',outer),member(12,'inner',ring(.003,.003,.004,.004))],
   [member(11,'outer',outer),member(12,'inner',bowtie)],
  ];
 for(const members of cases){
  const r={...relation(22,members),center:{lon:.001,lat:.001}},b=O.converte({elements:[r,way(11,outer),way(99,ring(.003,0,.004,.001))]}).buildings;
  A.deepEqual(b.features.map(f=>f.id).sort(),['way/11','way/99']);E.validate(b,'buildings');
 }
});
test('G06-01: incomplete relation without a usable exterior uses only its supplied centre, never an invented polygon',()=>{
 const r={...relation(22,[member(11,'outer',outer),member(12,'inner')]),center:{lon:.001,lat:.001}};
 let b=O.converte({elements:[r]}).buildings;A.equal(b.features.length,1);A.equal(b.features[0].id,'relation/22');
 A.deepEqual(b.features[0].geometry,{type:'Point',coordinates:[.001,.001]});E.validate(b,'buildings');
 delete r.center;b=O.converte({elements:[r]}).buildings;A.equal(b.features.length,0);
 // A centre-only exterior remains the fallback instead of a second relation copy.
 r.center={lon:.001,lat:.001};const w={type:'way',id:11,tags:{building:'yes'},center:r.center};
 b=O.converte({elements:[r,w]}).buildings;A.deepEqual(b.features.map(f=>f.id),['way/11']);
});
test('G06-01: reversed fragments assemble outer and inner rings without losing unrelated buildings',()=>{
 const members=[member('1','outer',outer.slice(0,3)),member(2,'outer',outer.slice(2).reverse()),
  member(3,'inner',hole.slice(0,3).reverse()),member('4','inner',hole.slice(2))];
 for(const reverse of [false,true]){
  const elements=[way(1,outer.slice(0,3)),way(2,outer.slice(2)),relation(22,reverse?members.slice().reverse():members),way(99,ring(.003,0,.004,.001))],b=O.converte({elements}).buildings;
  A.equal(b.features.length,2);E.validate(b,'buildings');A.equal(b.features.find(f=>f.id==='relation/22').geometry.coordinates.length,2);
  A.equal(plan(fc(b.features.filter(f=>f.id==='relation/22')),ring(.0008,.0008,.0012,.0012)).summary.required,0);
 }
});
test('G06-01: Node standalone and browser with the engine return the same complete relation',()=>{
 const raw={elements:[way(11,outer),relation(22,[member(11,'outer',outer),member(12,'inner',hole)])]},context={self:{}};
 vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve('../assets/js/cenario_engine.js'),'utf8'),context);
 vm.runInContext(fs.readFileSync(require.resolve('../assets/js/cenario_osm.js'),'utf8'),context);
 A.deepEqual(JSON.parse(JSON.stringify(context.self.CenarioOSM.converte(raw).buildings)),O.converte(structuredClone(raw)).buildings);
 // Without a validator, a standalone browser retains both sources and suppresses neither.
 const bare={self:{}};vm.createContext(bare);vm.runInContext(fs.readFileSync(require.resolve('../assets/js/cenario_osm.js'),'utf8'),bare);
 A.equal(bare.self.CenarioOSM.converte(raw).buildings.features.length,2);
});
for(const [city,lon,lat]of [['Manaus',-60,-3],['Recife',-35,-8],['Porto Alegre',-51,-30],['Kumamoto',130.7,32.8],['Reykjavik',-21.9,64.1],['Tromso',18.9,69.6]]){
 test('G06-02: stable centroid for '+city+', small footprints and reversed orientation',()=>{
  const p=(x,y)=>[lon+x/(111194.92664455874*Math.cos(lat*Math.PI/180)),lat+y/111194.92664455874];
  for(const [width,height]of [[20,10],[1,.5],[.02,.01]])for(const reverse of [false,true]){
   const r=[p(0,0),p(width,0),p(width,height),p(0,height),p(0,0)],g={type:'Polygon',coordinates:[reverse?r.reverse():r]},expected=p(width/2,height/2),actual=E.representative(g);
   A(E.distance(expected,actual)<.00001,JSON.stringify({city,width,height,reverse,expected,actual}));
  }
 });
}
test('G06-02: safe fallback remains on the original boundary for concavities and courtyards',()=>{
 const concave={type:'Polygon',coordinates:[[[0,0],[.003,0],[.003,.001],[.001,.001],[.001,.003],[0,.003],[0,0]]]},
  courtyard={type:'Polygon',coordinates:[outer,hole]};
 for(const g of [concave,courtyard]){A.deepEqual(E.representative(g),g.coordinates[0][0]);A(E.inside(E.representative(g),g));}
 const p=[-51,-30];A.equal(E.representative({type:'Point',coordinates:p}),p);
});
test('G06-01: a single represented exterior contributes fallback tags without overriding relation population aliases',()=>{
 const rawWay=way(11,outer,{building:'yes',pessoas:'9',name:'Nome do contorno'}),members=[member(11,'outer',outer)],
  rawRelation=relation(22,members,{building:'yes',type:'multipolygon',name:'Nome da relação'});
 let b=O.converte({elements:[rawRelation,rawWay]}).buildings;
 A.equal(b.features.length,1);A.equal(b.features[0].properties.osm_id,22);A.equal(b.features[0].properties.name,'Nome da relação');
 let r=plan(b,ring(-.0001,-.0001,.0003,.0003));A.equal(r.summary.people,9);A.equal(r.summary.estimated,0);
 rawRelation.tags.population='8';b=O.converte({elements:[rawWay,rawRelation]}).buildings;
 A.equal(b.features[0].properties.pessoas,undefined);r=plan(b,ring(-.0001,-.0001,.0003,.0003));A.equal(r.summary.people,8);
 // Two separate outer components have no inferred aggregate population.
 const second=ring(.003,0,.004,.001),multiple=relation(22,[...members,member(33,'outer',second)]);
 b=O.converte({elements:[rawWay,way(33,second,{building:'yes',population:'20'}),multiple]}).buildings;
 A.equal(b.features.length,1);A.equal(b.features[0].properties.pessoas,undefined);A.equal(b.features[0].properties.population,undefined);
});
test('G06-01: real Porto Alegre outer way108660160 is represented once by relation1542405 with two courtyards',()=>{
 // OpenStreetMap contributors (ODbL), preserved2026-12-02 response. Flood below is synthetic.
 const rings=[[[-51.2358246,-30.0685083],[-51.2364235,-30.0680996],[-51.2370106,-30.0687439],[-51.2364066,-30.069156],[-51.2361631,-30.0688888],[-51.2362706,-30.0688154],[-51.2364374,-30.0689985],[-51.2365353,-30.0689316],[-51.2360974,-30.0684511],[-51.2359982,-30.0685187],[-51.236156,-30.0686918],[-51.2360548,-30.0687609],[-51.2358246,-30.0685083]],
 [[-51.2368186,-30.0687175],[-51.2366584,-30.0685417],[-51.2364934,-30.0686544],[-51.2366535,-30.0688301],[-51.2368186,-30.0687175]],
 [[-51.2365525,-30.0684384],[-51.2363923,-30.0682626],[-51.2362273,-30.0683752],[-51.2363875,-30.068551],[-51.2365525,-30.0684384]]],
  b=O.converte({elements:[way(108660160,rings[0]),relation(1542405,[member(108660160,'outer',rings[0]),member(108660152,'inner',rings[1]),member(108660158,'inner',rings[2])],{building:'yes',type:'multipolygon',amenity:'social_facility'})]}).buildings;
 A.deepEqual(b.features.map(f=>f.id),['relation/1542405']);A.equal(b.features[0].geometry.coordinates.length,3);E.validate(b,'buildings');
 const c=rings[1].slice(0,-1).reduce((s,p)=>[s[0]+p[0]/4,s[1]+p[1]/4],[0,0]),wet=rings[1].map(p=>p.map((v,i)=>(v+c[i])/2)),origin=rings[0][0];
 const r=E.plan({buildings:b,flood:fc([f('Polygon',[wet])]),roads:fc([f('LineString',[origin,[origin[0]+.005,origin[1]]])])},options);
 A.equal(r.summary.required,0);A.equal(r.summary.people,0);
});
