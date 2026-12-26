// New seeded cases. Reference distances use 3D unit vectors; routing uses Floyd-Warshall.
// No external data: these cases verify software behavior, not municipal data completeness.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require(process.env.CENARIO27_BASELINE_ROOT?path.join(process.env.CENARIO27_BASELINE_ROOT,'cenario_engine.js'):'../assets/js/cenario_engine.js'),O=require(process.env.CENARIO27_BASELINE_ROOT?path.join(process.env.CENARIO27_BASELINE_ROOT,'cenario_osm.js'):'../assets/js/cenario_osm.js');
const out=process.argv[2]||'/tmp/previne-milhares27';fs.mkdirSync(out,{recursive:true});
const seed=20261227;let state=seed;const rand=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296),ri=n=>Math.floor(rand()*n);
const f=(type,coordinates,properties={})=>({type:'Feature',properties,geometry:{type,coordinates}}),fc=features=>({type:'FeatureCollection',features});
const ring=(xy,w,s,e,n)=>[xy(w,s),xy(e,s),xy(e,n),xy(w,n),xy(w,s)];
function place(){const lat=-78+156*rand(),lon=-177+354*rand(),m=6371000*Math.PI/180;return {xy:(x,y=0)=>[lon+x/(m*Math.cos(lat*Math.PI/180)),lat+y/m]};}
function distance(a,b){const vec=p=>{const l=p[0]*Math.PI/180,t=p[1]*Math.PI/180;return [Math.cos(t)*Math.cos(l),Math.cos(t)*Math.sin(l),Math.sin(t)];},u=vec(a),v=vec(b),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];return 6371000*Math.atan2(Math.hypot(...cross),u.reduce((s,x,i)=>s+x*v[i],0));}
const opts={mode:'manual',destinationPriority:'coverage',allBuildings:false,minutes:20,speed:1,margin:0,snapMax:0,floodPenalty:1,peoplePerBuilding:3,pointObjective:'balanced'};
const groups={},failures=[];let executions=0;
function trial(group,index,fn){const start=state;groups[group]||={cases:0,passed:0,failed:0};groups[group].cases++;try{fn();groups[group].passed++;}catch(e){groups[group].failed++;if(failures.filter(x=>x.group===group).length<5)failures.push({group,index,state:start,error:e.message,stack:e.stack});}}
for(let i=0;i<3000;i++)trial('four_by_four_blocked_networks',i,()=>{
 const {xy}=place(),step=45+rand()*75,points=Array.from({length:16},(_,j)=>xy((j%4)*step,Math.floor(j/4)*step)),edges=[];
 for(let j=0;j<16;j++){if(j%4<3)edges.push([j,j+1]);if(j<12)edges.push([j,j+4]);}
 const closed=edges.map(()=>rand()<.28),dist=Array.from({length:16},(_,a)=>Array.from({length:16},(_,b)=>a===b?0:Infinity));
 edges.forEach(([a,b],j)=>{if(!closed[j])dist[a][b]=dist[b][a]=distance(points[a],points[b]);});
 for(let k=0;k<16;k++)for(let a=0;a<16;a++)for(let b=0;b<16;b++)dist[a][b]=Math.min(dist[a][b],dist[a][k]+dist[k][b]);
 const sites=[3,7,11,15].filter(()=>rand()<.7);if(!sites.length)sites.push(15);
 const homes=Array.from({length:16},(_,j)=>j).filter(j=>j%4<3),pop=homes.map(()=>1+ri(12)),speed=.5+rand()*1.2,minutes=.5+rand()*8;
 const roads=edges.map(([a,b],j)=>{if((i+j)%2)[a,b]=[b,a];return f('LineString',[points[a],points[b]],{highway:'residential',osm_node_ids:['n'+a,'n'+b]});});if(i%2)roads.reverse();
 const d={roads:fc(roads),blocks:fc(edges.flatMap(([a,b],j)=>closed[j]?[f('Point',points[a].map((v,k)=>(v+points[b][k])/2))]:[])),buildings:fc(homes.map((j,k)=>f('Point',points[j],{id:'home'+j,population:pop[k]}))),destinations:fc(sites.map(j=>f('Point',points[j],{name:'site'+j}))),flood:fc([f('Polygon',[ring(xy,-10,-10,step*1.3,step*3+10)])])};
 executions++;const r=E.plan(d,{...opts,speed,minutes});let people=0,sum=0,assigned=0;
 homes.forEach((j,k)=>{const b=r.buildings.find(b=>b.id==='home'+j),wet=j%4<2,best=Math.min(...sites.map(s=>dist[j][s]))/speed;A.equal(b.required,wet);if(wet&&best<=minutes*60){A(b.destination!=null);A(Math.abs(b.seconds-best)<.002,JSON.stringify({i,j,actual:b.seconds,expected:best}));people+=pop[k];sum+=pop[k]*best;assigned++;}else A.equal(b.destination,undefined);});
 A.equal(r.summary.served,people);A.equal(r.summary.assigned,assigned);if(people)A(Math.abs(r.summary.meanWalkSeconds-sum/people)<.002);else A.equal(r.summary.meanWalkSeconds,null);
});
for(let i=0;i<1000;i++)trial('footprints_crossing_holes_and_outer_edges',i,()=>{
 const {xy}=place(),x=-20+rand()*140,y=-20+rand()*140,w=.1+rand()*30,h=.1+rand()*30;
 const wet=x+w>=0&&x<=100&&y+h>=0&&y<=100&&!(x>30&&x+w<70&&y>30&&y+h<70);
 executions++;const r=E.plan({roads:fc([f('LineString',[xy(-30),xy(180)])]),buildings:fc([f('Polygon',[ring(xy,x,y,x+w,y+h)],{id:'footprint',population:2+ri(8)})]),destinations:fc([f('Point',xy(180),{name:'dry'})]),flood:fc([f('Polygon',[ring(xy,0,0,100,100),ring(xy,30,30,70,70)])])},{...opts,snapMax:200});
 A.equal(r.buildings[0].floodIntersects,wet);A.equal(r.buildings[0].required,wet);if(!wet)A.equal(r.buildings[0].destination,undefined);
});
const validNames=['EPSG:4326','urn:ogc:def:crs:OGC:1.3:CRS84','urn:ogc:def:crs:EPSG::4326','http://www.opengis.net/def/crs/OGC/1.3/CRS84','http://www.opengis.net/def/crs/EPSG/0/4326'];
const invalidNames=['EPSG:3857','EPSG:4269','EPSG:31982','EPSG:4979','urn:ogc:def:crs:EPSG::4674','EPSG:43260','WGS84','../EPSG:4326','http://evil.example/4326'];
const kinds=['buildings','roads','flood','eligible','aoi','destinations','blocks'];
for(let i=0;i<2000;i++)trial('declared_geojson_crs_at_every_level',i,()=>{
 const {xy}=place(),kind=kinds[i%kinds.length],type=kind==='roads'?'LineString':['flood','eligible','aoi'].includes(kind)?'Polygon':'Point',geometry=type==='Point'?xy(0):type==='LineString'?[xy(0),xy(20)]:[ring(xy,-10,-10,10,10)],item=f(type,geometry,{id:'case'+i}),input=fc([item]);
 const ok=i%4===0,name=ok?validNames[ri(validNames.length)]:invalidNames[ri(invalidNames.length)],target=[input,item,item.geometry][i%3];target.crs={type:'name',properties:{name}};
 if(i%17===0){target.crs={type:'link',properties:{href:'https://example.invalid/crs'}};}
 const shouldAccept=ok&&i%17!==0,before=JSON.stringify(input);
 if(shouldAccept){const r=E.validate(input,kind);A.equal(r.features.length,1);A.deepEqual(r.features[0].geometry.coordinates,geometry);}else{A.throws(()=>E.validate(input,kind),/GeoJSON.*WGS84/);A.equal(JSON.stringify(input),before);}
});
for(let i=0;i<1000;i++)trial('towgs84_decimal_parameter_grammar',i,()=>{
 const ok=i%2===0,n=1+i*1000000+ri(999999),token=ok?[String(n),'-'+n+'.25','+'+n+'e-3','.'+n,'-'+n+'.'][ri(5)]:['0x'+n.toString(16),'0b'+n.toString(2),'0o'+n.toString(8)][ri(3)],parts=Array.from({length:i%3?3:7},(_,j)=>j===i%(i%3?3:7)?token:'0'),prj='GEOGCS["Local",DATUM["Local",TOWGS84['+parts.join(',')+']]]';
 if(ok)A.equal(O.shapeDatum(prj).explicitTransform,true);else A.throws(()=>O.shapeDatum(prj),/TOWGS84 inválida/);
});
const report={seed,newDistinctCases:Object.values(groups).reduce((s,g)=>s+g.cases,0),passed:Object.values(groups).reduce((s,g)=>s+g.passed,0),failed:Object.values(groups).reduce((s,g)=>s+g.failed,0),engineExecutions:executions,groups,failures};fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(report.failed)process.exitCode=1;
