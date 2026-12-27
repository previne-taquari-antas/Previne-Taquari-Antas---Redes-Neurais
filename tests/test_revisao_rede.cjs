const {test}=require('node:test');
const A=require('node:assert/strict');
const E=require('../assets/js/cenario_engine.js');
const O=require('../assets/js/cenario_osm.js');
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties});
const fc=features=>({type:'FeatureCollection',features});
const m=x=>x/111194.92664455874, xy=(x,y=0)=>[m(x),m(y)];
const road=(coordinates,properties={})=>f('LineString',coordinates,{highway:'residential',...properties});
const options={allBuildings:true,speed:1,minutes:20,margin:0,mode:'manual',peoplePerBuilding:1,snapMax:150};
const data=(roads,b,d,extra={})=>({roads:fc(roads),buildings:fc([f('Point',b)]),destinations:fc([f('Point',d)]),...extra});
function components(g){const adj=g.nodes.map(()=>[]);for(const[a,b]of g.edges){adj[a].push(b);adj[b].push(a)}let count=0;const seen=new Set();for(let n=0;n<g.nodes.length;n++){if(seen.has(n))continue;count++;const q=[n];seen.add(n);while(q.length)for(const v of adj[q.pop()])if(!seen.has(v)){seen.add(v);q.push(v)}}return count;}
const rect=(x1,y1,x2,y2)=>f('Polygon',[[xy(x1,y1),xy(x2,y1),xy(x2,y2),xy(x1,y2),xy(x1,y1)]]);
test('F03 complete OSM IDs preserve non-junction crossings and coincident endpoints',()=>{
 const crossed=[road([xy(-200),xy(200)],{osm_node_ids:['1','2']}),road([xy(0,-200),xy(0,200)],{osm_node_ids:['3','4']})];
 A.equal(components(E.graph(crossed,{})),2);
 const endpoints=[road([xy(-200),xy(0)],{osm_node_ids:['1','2']}),road([xy(0),xy(200)],{bridge:'yes',osm_node_ids:['3','4']})];
 A.equal(components(E.graph(endpoints,{})),2);
});
test('F03 a shared OSM source node connects an explicit bridge approach across layers',()=>{
 const roads=[road([xy(-200),xy(0)],{osm_node_ids:['1','2']}),road([xy(0),xy(200)],{layer:1,bridge:'yes',osm_node_ids:['2','3']})];
 A.equal(components(E.graph(roads,{})),1);
});
test('F03 source coordinates cannot silently merge an ID from different positions',()=>{
 A.throws(()=>E.graph([road([xy(0),xy(100)],{osm_node_ids:['1','2']}),road([xy(200),xy(300)],{osm_node_ids:['2','3']})],{}),/coordenadas diferentes/);
});
test('F03 unknown-topology inputs infer only compatible geometric junctions',()=>{
 const roads=[road([xy(-200),xy(200)]),road([xy(0,-200),xy(0,200)])];
 A.equal(components(E.graph(roads,{})),1);
 roads[1].properties.bridge='yes';A.equal(components(E.graph(roads,{})),2);
 roads[1].properties={level:'1'};A.equal(components(E.graph(roads,{})),2);
 roads[1].properties={layer:1};A.equal(components(E.graph(roads,{})),2);
});
test('F03 mixed topological and inferred sources cannot fabricate a junction',()=>{
 const roads=[road([xy(-200),xy(200)],{osm_node_ids:['1','2']}),road([xy(0,-200),xy(0,200)])];
 A.equal(components(E.graph(roads,{})),2);
});
test('F04 foot permission overrides generic access; private access requires explicit policy',()=>{
 for(const foot of ['yes','designated','permissive','official'])
  A(E.graph([road([xy(0),xy(100)],{access:'no',foot})],{}).edges.length);
 for(const properties of [{access:'private'},{foot:'private'},{access:'yes',foot:'no'},{foot:'use_sidepath'}])
  A.throws(()=>E.graph([road([xy(0),xy(100)],properties)],{}),/Nenhuma via/);
 A(E.graph([road([xy(0),xy(100)],{access:'private'})],{allowPrivateAccess:true}).edges.length);
});
test('F04 cycleways need an explicit pedestrian permission, including overrides',()=>{
 for(const foot of ['yes','designated','permissive','official'])
  A(E.graph([road([xy(0),xy(100)],{highway:'cycleway',access:'no',foot})],{}).edges.length);
 for(const foot of [undefined,'no','private'])
  A.throws(()=>E.graph([road([xy(0),xy(100)],{highway:'cycleway',foot})],{}),/Nenhuma via/);
});
function closedGate(){return {elements:[{type:'node',id:2,lon:m(200),lat:0,tags:{barrier:'gate',foot:'no',access:'no'}},{type:'way',id:7,tags:{highway:'residential'},nodes:[1,2,3],geometry:[{lon:0,lat:0},{lon:m(200),lat:0},{lon:m(400),lat:0}]}]};}
test('F04 Overpass query and converter retain restrictive source nodes',()=>{
 A.match(O.consulta([0,0,.01,.01]),/node\(w\.roads\)/);
 const converted=O.converte(closedGate());
 A.equal(converted.roads.features[0].properties.osm_node_tags[1].foot,'no');
 const r=E.plan({roads:converted.roads,buildings:fc([f('Point',xy(0))]),destinations:fc([f('Point',xy(400))])},options);
 A.equal(r.summary.served,0);A(r.graph.barriers.length);
});
test('F04 fallback map and simplification cannot discard a tagged gate',()=>{
 const osm=closedGate();delete osm.elements[1].geometry;
 osm.elements.unshift({type:'node',id:1,lon:0,lat:0},{type:'node',id:3,lon:m(400),lat:0});
 const roads=O.simplifica(O.converte(O.deMapa(osm)).roads);
 A.deepEqual(roads.features[0].properties.osm_node_ids,['1','2','3']);
 A.equal(roads.features[0].properties.osm_node_tags[1].barrier,'gate');
});
test('F08 no lateral access from the ground to the interior of an elevated bridge',()=>{
 const elevated=road([xy(-400),xy(0),xy(400)],{bridge:'yes',layer:1,osm_node_ids:['10','11','12']});
 const d=data([elevated],xy(0,20),xy(400));Object.assign(d.destinations.features[0].properties,{layer:1,bridge:'yes'});
 const r=E.plan(d,options);A.equal(r.summary.served,0);A.equal(r.buildings[0].node,-1);
});
test('F08 overlapping bridge and surface stay disconnected in either order and objective',()=>{
 const upper=road([[-.004,0],[0,0],[.004,0]],{bridge:'yes',layer:1,osm_node_ids:['1','2','3']});
 const lower=road([[0,-.004],[0,0],[0,.004]],{layer:0,osm_node_ids:['4','5','6']});
 for(const objective of ['legacy','balanced'])for(const roads of [[upper,lower],[lower,upper]]){
  const d=data(roads,[0,.0001],[.004,0]);Object.assign(d.destinations.features[0].properties,{layer:1,bridge:'yes'});
  const r=E.plan(d,{...options,pointObjective:objective});A.equal(r.summary.served,0);
 }
});
test('F08 explicit same-level bridge anchors route through a mapped approach',()=>{
 const d=data([road([xy(-200),xy(0)],{osm_node_ids:['1','2']}),road([xy(0),xy(200)],{bridge:'yes',layer:1,osm_node_ids:['2','3']})],xy(-200),xy(200));
 Object.assign(d.destinations.features[0].properties,{layer:1,bridge:'yes'});
 A.equal(E.plan(d,options).summary.served,1);
});
test('F08 explicit upper-floor origins do not attach to a closer ground segment',()=>{
 const d=data([road([xy(-200),xy(200)]),road([xy(-200,30),xy(200,30)],{level:'1'})],xy(0),xy(200));
 d.buildings.features[0].properties.level=1;
 A.equal(E.plan(d,options).summary.served,0);
});
test('F09 interior points on the same segment take five metres, not a 55 metre detour',()=>{
 const d=data([road([xy(0),xy(78)])],xy(25),xy(30));
 const r=E.plan(d,{...options,minutes:10/60});
 A.equal(r.summary.served,1);A(Math.abs(r.buildings[0].seconds-5)<1e-8);
 const path=E.route(r,0);let length=0;for(let i=1;i<path.length;i++)length+=E.distance(path[i-1],path[i]);
 A(Math.abs(length-r.buildings[0].seconds)<1e-8);
 A.equal(r.graph.nodeMeta.filter(n=>n.virtual).length,2);
});
test('F09 snap maximum is distance to the segment and zero means exact access only',()=>{
 const d=data([road([xy(0),xy(78)])],xy(25),xy(30));
 A.equal(E.plan(d,{...options,snapMax:0}).summary.served,1);
 d.buildings.features[0].geometry.coordinates=xy(25,1);
 A.equal(E.plan(d,{...options,snapMax:0}).summary.served,0);
});
test('F09 virtual projections preserve parallel disconnected component identities',()=>{
 const d=data([road([xy(0),xy(100)],{osm_node_ids:['1','2']}),road([xy(0,10),xy(100,10)],{osm_node_ids:['3','4']})],xy(25),xy(30,10));
 // Fora do alcance de acesso, a rede vizinha não serve; dentro dele, a casa usa a rua que leva ao ponto.
 A.equal(E.plan(d,{...options,snapMax:5}).summary.served,0);
 const r=E.plan(d,options);A.equal(r.summary.served,1);A(Math.abs(r.buildings[0].d-10)<.1);
});
test('F13 route marks wet access connectors and exact wet length even without a penalty',()=>{
 for(const floodPenalty of [1,10]){
  const d=data([road([xy(100),xy(400)])],xy(0),xy(400),{flood:fc([rect(20,-20,80,20)])});
  const r=E.plan(d,{...options,floodPenalty}),b=r.buildings[0];
  A.equal(r.summary.served,1);A.equal(b.intersectsFlood,true);A.equal(b.crossesFlood,true);
  A.equal(b.reentersFlood,false);A(Math.abs(b.wetMeters-60)<1e-7);A.equal(r.summary.crossing,1);
  A.equal(E.plan(d,{...options,excludeFlood:true}).summary.served,0);
 }
});
test('F13 initial wet exit differs from reentry and narrow wet strips are retained',()=>{
 const d=data([road([xy(0),xy(400)])],xy(0),xy(400),{flood:fc([rect(-10,-20,20,20)])});
 let r=E.plan(d,options);A.equal(r.buildings[0].intersectsFlood,true);A.equal(r.buildings[0].reentersFlood,false);
 d.flood.features.push(rect(100,-20,101,20));r=E.plan(d,options);
 A.equal(r.buildings[0].reentersFlood,true);A(Math.abs(r.buildings[0].wetMeters-21)<1e-7);
});
test('F13 destination connector participates in wet geometry and route time',()=>{
 const d=data([road([xy(0),xy(100)])],xy(0),xy(200),{flood:fc([rect(120,-20,180,20)])});
 const r=E.plan(d,options);A.equal(r.summary.served,1);A(Math.abs(r.buildings[0].wetMeters-60)<1e-7);A.equal(r.buildings[0].crossesFlood,true);
 A(Math.abs(r.buildings[0].seconds-200)<1e-7);
});
test('F01 HAND unknown cells block both graph travel and off-network connectors',()=>{
 const coverage={version:1,width:3,height:1,bbox:[m(-10),m(-20),m(410),m(20)],classes:[1,0,1]};
 const flood={...fc([]),coverage};
 const r=E.plan(data([road([xy(0),xy(400)])],xy(0),xy(400),{flood}),options);
 A.equal(r.summary.served,0);A(r.summary.unknownRemovedEdges>0);A.equal(r.buildings[0].routeUnknown,null);
 const d=data([road([xy(300),xy(400)])],xy(170),xy(400),{flood});
 A.equal(E.plan(d,options).summary.served,0);
});
test('RC2 a ground street endpoint cannot join the interior of a bridge or tunnel without IDs',()=>{
 for(const structure of ['bridge','tunnel']){
  const roads=[road([xy(-200),xy(0),xy(200)],{[structure]:'yes'}),road([xy(0,-200),xy(0,200)]),road([xy(0),xy(100,100)])];
  A.equal(components(E.graph(roads.slice(0,2),{})),2);
  A.equal(components(E.graph(roads,{})),2);
 }
});
test('RC2 ground level attributes do not authorize lateral entry to an unlayered structure',()=>{
 for(const structure of ['bridge','tunnel'])for(const properties of [{},{level:0},{layer:0}]){
  const d=data([road([xy(-400),xy(0),xy(400)],{[structure]:'yes'})],xy(0,20),xy(400));
  d.buildings.features[0].properties=properties;
  A.equal(E.plan(d,options).summary.served,0);
  d.buildings.features[0].properties[structure]='yes';
  d.destinations.features[0].properties[structure]='yes';
  A.equal(E.plan(d,options).summary.served,1,'explicit matching structure may attach');
 }
});
test('RC2 a known five metre subpath survives an unknown cell elsewhere in its parent edge',()=>{
 const classes=Array(200).fill(1);classes[100]=0;
 const flood={...fc([]),coverage:{version:1,width:200,height:1,bbox:[0,m(-20),m(200),m(20)],classes}};
 const d=data([road([xy(0),xy(200)])],xy(105),xy(110),{flood}),r=E.plan(d,{...options,minutes:10/60});
 A.equal(r.summary.served,1);A(Math.abs(r.buildings[0].seconds-5)<1e-7);
 A.equal(r.buildings[0].routeUnknown,false);A(r.summary.unknownRemovedEdges>0);
 const blocked=E.plan(data([road([xy(0),xy(200)])],xy(50),xy(150),{flood}),options);
 A.equal(blocked.summary.served,0);
});
test('RC2 virtual node indices are independent of source feature order',()=>{
 const d={roads:fc([road([xy(0),xy(400)])]),buildings:fc([f('Point',xy(20)),f('Point',xy(50)),f('Point',xy(75))]),destinations:fc([f('Point',xy(200)),f('Point',xy(300))])};
 const a=E.plan(structuredClone(d),{...options,pointObjective:'balanced'});
 d.buildings.features.reverse();d.destinations.features.reverse();
 const b=E.plan(d,{...options,pointObjective:'balanced'});
 A.deepEqual(b.graph.nodes,a.graph.nodes);A.deepEqual(b.graph.edges,a.graph.edges);
});
test('RC2 coincident paths on different floors keep network warnings stable under reordering',()=>{
 const d={roads:fc([road([xy(0),xy(100)],{level:'1'}),road([xy(0),xy(100)],{level:'0'})]),buildings:fc([f('Point',xy(0))])};
 const a=E.plan(structuredClone(d),{...options,mode:'automatico',pointObjective:'balanced'});
 d.roads.features.reverse();const b=E.plan(d,{...options,mode:'automatico',pointObjective:'balanced'});
 A.deepEqual(b.summary,a.summary);A.deepEqual(b.destinations.map(x=>x.network),a.destinations.map(x=>x.network));
});

test('N01 closed OSM node applies to its source topology, not an independent bridge or tunnel above it',()=>{
 for(const structure of ['bridge','tunnel'])for(const layer of [0,1]){
  const roads=[road([xy(-100),xy(0),xy(100)],{[structure]:'yes',layer,osm_node_ids:['a','b','c']}),
   road([xy(0,-100),xy(0),xy(0,100)],{osm_node_ids:['d','e','f'],osm_node_tags:[{},{barrier:'gate',foot:'no'},{}]})];
  const d=data(roads,xy(-100),xy(100));
  Object.assign(d.buildings.features[0].properties,{[structure]:'yes',layer});
  Object.assign(d.destinations.features[0].properties,{[structure]:'yes',layer});
  const r=E.plan(d,options);A.equal(r.summary.served,1);A(Math.abs(r.buildings[0].seconds-200)<1e-6);
  d.buildings.features[0]=f('Point',xy(0,-100));d.destinations.features[0]=f('Point',xy(0,100));
  A.equal(E.plan(d,options).summary.served,0,'gate still closes its own source road');
 }
});
test('N01 municipal obstructions stay spatial even when a source-node barrier is scoped by level',()=>{
 const d=data([road([xy(-100),xy(0),xy(100)],{bridge:'yes',layer:1,osm_node_ids:['a','b','c']})],xy(-100),xy(100),{blocks:fc([rect(-1,-20,1,20)])});
 Object.assign(d.buildings.features[0].properties,{bridge:'yes',layer:1});
 Object.assign(d.destinations.features[0].properties,{bridge:'yes',layer:1});
 A.equal(E.plan(d,options).summary.served,0);
});
test('N03 a completely pruned closest lane does not hide a clear ten metre access to a usable street',()=>{
 const live=road([xy(-100,10),xy(100,10)],{osm_node_ids:['a','b']}),
  dead=road([xy(-10,-1),xy(10,-1)],{osm_node_ids:['c','d']}),
  blocks=fc([rect(-5.1,-1.5,-4.9,-.5),rect(4.9,-1.5,5.1,-.5)]),
  d=data([live,dead],xy(0),xy(100,10),{blocks}),o={...options,snapMax:20},r=E.plan(d,o);
 A.equal(r.summary.served,1);A(Math.abs(r.buildings[0].seconds-110)<1e-6);
 A.equal(E.hit(xy(0),xy(0,10),blocks.features),false);
 A(r.graph.nodes.length<20,'fallback adds one selected projection, not every nearby edge');
 d.roads.features.reverse();A.equal(E.plan(d,o).summary.served,1);
 d.blocks.features.push(rect(-1000,4,1000,6));
 A.equal(E.plan(d,o).summary.served,0,'a blocked alternative connector cannot be used');
});
test('N03 fallback preserves known five metre subpaths and a building recorded with a level leaves by the ground road',()=>{
 const d=data([road([xy(0),xy(200)]),road([xy(0,10),xy(200,10)])],xy(105),xy(110));
 const classes=Array(200).fill(1);classes[100]=0;
 d.flood={...fc([]),coverage:{version:1,width:200,height:1,bbox:[0,m(-20),m(200),m(20)],classes}};
 const r=E.plan(d,{...options,minutes:10/60});A.equal(r.summary.served,1);A(Math.abs(r.buildings[0].seconds-5)<1e-6);
 // layer/level em edificação é ordem de desenho, camada do CAD ou número de andares: a porta continua na rua
 for(const nivel of [{level:1},{layer:1},{layer:'EDIF'},{bridge:'N'}]){d.buildings.features[0].properties=nivel;A.equal(E.plan(d,options).summary.served,1);}
});
