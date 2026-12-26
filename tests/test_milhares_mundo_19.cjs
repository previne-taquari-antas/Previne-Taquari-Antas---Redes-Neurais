// Reproducible generated cases; reference calculations do not call the engine's solvers.
// Run: node tests/test_milhares_mundo_19.cjs [report-directory]
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('../assets/js/cenario_engine.js'),O=require('../assets/js/cenario_osm.js'),T=require('../assets/js/cenario_terreno.js');
const out=process.argv[2]||'/tmp/previne-milhares19';fs.mkdirSync(out,{recursive:true});
const seed=20261213;let state=seed;
const rand=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296),ri=n=>Math.floor(rand()*n);
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const rect=(xy,w,s,e,n)=>[xy(w,s),xy(e,s),xy(e,n),xy(w,n),xy(w,s)];
function location(){const lat=-83+166*rand(),lon=-179+358*rand(),ky=6371000*Math.PI/180,kx=ky*Math.cos(lat*Math.PI/180);return {lat,lon,xy:(x,y)=>[lon+x/kx,lat+y/ky]};}
const options={mode:'manual',destinationPriority:'coverage',allBuildings:false,minutes:20,speed:1,margin:0,snapMax:0,floodPenalty:1,peoplePerBuilding:3,pointObjective:'balanced'};
function distance(a,b){const rad=Math.PI/180,dy=(b[1]-a[1])*rad,dx=(b[0]-a[0])*rad,v=Math.sin(dy/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dx/2)**2;return 12742000*Math.atan2(Math.sqrt(v),Math.sqrt(1-v));}
function invariants(r,o){let people=0,sum=0,count=0;const assigned=new Set();
 for(const [di,d]of r.destinations.entries()){let used=0;for(const i of d.assigned){A(!assigned.has(i));assigned.add(i);const b=r.buildings[i];A(b.required);A.equal(b.destination,di);A(b.seconds<=o.minutes*60+1e-6);used+=b.people;sum+=b.people*b.seconds;count++;}A.equal(used,d.used);people+=used;if(d.capacity!==null)A(used+(d.occupancy||0)<=d.capacity);}
 A.equal(r.summary.served,people);A.equal(r.summary.assigned,count);if(people)A(Math.abs(r.summary.meanWalkSeconds-sum/people)<1e-7);else A.equal(r.summary.meanWalkSeconds,null);
 for(const b of r.buildings)if(!b.required)A.equal(b.destination,undefined);
}
const groups={},failures=[];let executions=0;
function trial(group,index,fn){const before=state;groups[group]||={cases:0,passed:0,failed:0};groups[group].cases++;try{fn();groups[group].passed++;}catch(e){groups[group].failed++;if(failures.length<40)failures.push({group,index,state:before,error:e.message,stack:e.stack});}}
function plan(d,o){executions++;const r=E.plan(d,o);invariants(r,o);return r;}

for(let i=0;i<2000;i++)trial('capacity_exhaustive',i,()=>{
 const {xy}=location(),n=3+ri(4),m=1+ri(3),pop=Array.from({length:n},()=>1+ri(9)),homes=pop.map((p,j)=>20+j*25),sites=Array.from({length:m},(_,j)=>250+j*125),capacities=sites.map(()=>ri(25)),occupancies=capacities.map(c=>ri(c+1)),speed=.6+rand(),minutes=1+rand()*12;
 const d={roads:fc([f('LineString',[xy(0,0),xy(600,0)])]),buildings:fc(homes.map((x,j)=>f('Point',xy(x,0),{id:'h'+j,population:pop[j]}))),destinations:fc(sites.map((x,j)=>f('Point',xy(x,0),{name:'s'+j,capacity:capacities[j],occupancy:occupancies[j]}))),flood:fc([f('Polygon',[rect(xy,-10,-10,200,10)])])},o={...options,speed,minutes,enforceCapacity:true},r=plan(d,o);
 const available=capacities.map((c,j)=>c-occupancies[j]);let best=0;
 function enumerate(j,served){if(j===n){best=Math.max(best,served);return;}enumerate(j+1,served);for(let k=0;k<m;k++)if(available[k]>=pop[j]&&distance(xy(homes[j],0),xy(sites[k],0))/speed<=minutes*60){available[k]-=pop[j];enumerate(j+1,served+pop[j]);available[k]+=pop[j];}}
 enumerate(0,0);A.equal(r.summary.served,best,JSON.stringify({pop,capacities,occupancies,homes,sites,speed,minutes,served:r.summary.served,best}));
});

for(let i=0;i<2000;i++)trial('routing_floyd_warshall',i,()=>{
 const {xy}=location(),step=45+rand()*20,coords=Array.from({length:9},(_,j)=>xy((j%3)*step,Math.floor(j/3)*step)),edges=[];
 for(let j=0;j<9;j++){if(j%3<2)edges.push([j,j+1]);if(j<6)edges.push([j,j+3]);}
 const blocked=edges.map(()=>rand()<.23),dist=Array.from({length:9},(_,j)=>Array.from({length:9},(_,k)=>j===k?0:Infinity));
 edges.forEach(([a,b],j)=>{if(!blocked[j])dist[a][b]=dist[b][a]=distance(coords[a],coords[b]);});
 for(let k=0;k<9;k++)for(let a=0;a<9;a++)for(let b=0;b<9;b++)dist[a][b]=Math.min(dist[a][b],dist[a][k]+dist[k][b]);
 const homeIds=[0,1,3,4,6,7],siteIds=[2,5,8].filter(()=>rand()<.65);if(!siteIds.length)siteIds.push(8);
 const speed=.6+rand(),minutes=.5+rand()*4,pop=homeIds.map(()=>1+ri(8)),d={roads:fc(edges.map(([a,b])=>f('LineString',[coords[a],coords[b]],{node_ids:['n'+a,'n'+b]}))),blocks:fc(edges.flatMap(([a,b],j)=>blocked[j]?[f('Point',coords[a].map((v,k)=>(v+coords[b][k])/2))]:[])),buildings:fc(homeIds.map((j,k)=>f('Point',coords[j],{id:'h'+j,population:pop[k]}))),destinations:fc(siteIds.map(j=>f('Point',coords[j],{name:'s'+j}))),flood:fc([f('Polygon',[rect(xy,-10,-10,step+1,step*2+10)])])},o={...options,speed,minutes},r=plan(d,o);let people=0;
 homeIds.forEach((j,k)=>{const expected=Math.min(...siteIds.map(s=>dist[j][s]))/speed,b=r.buildings.find(b=>b.id==='h'+j);if(expected<=minutes*60){people+=pop[k];A(b.destination!=null,'reachable building unassigned');A(Math.abs(b.seconds-expected)<.001,JSON.stringify({j,expected,actual:b.seconds}));}else A.equal(b.destination,undefined);});A.equal(r.summary.served,people);
});

for(let i=0;i<2000;i++)trial('exposure_geometry',i,()=>{
 const {xy}=location(),flood=fc([f('Polygon',[rect(xy,0,0,100,100),rect(xy,35,35,65,65)])]),x=-20+rand()*140,y=-20+rand()*140,w=rand()*25,h=rand()*25,isPoint=i%3===0;
 const wet=isPoint?x>=0&&x<=100&&y>=0&&y<=100&&!(x>35&&x<65&&y>35&&y<65):x+w>=0&&x<=100&&y+h>=0&&y<=100&&!(x>35&&x+w<65&&y>35&&y+h<65);
 const d={flood,roads:fc([f('LineString',[xy(-30,0),xy(180,0)])]),buildings:fc([isPoint?f('Point',xy(x,y),{id:'h',population:4}):f('Polygon',[rect(xy,x,y,x+w,y+h)],{id:'h',population:4})]),destinations:fc([f('Point',xy(180,0),{name:'safe'})])},o={...options,snapMax:200},r=plan(d,o);A.equal(r.summary.required,wet?1:0,JSON.stringify({x,y,w,h,isPoint,wet}));A.equal(r.buildings[0].floodIntersects,wet);
});

for(let i=0;i<2000;i++)trial('hand_analytic_plane',i,()=>{
 const {lon,lat}=location(),width=3+ri(20),height=3+ri(20),step=.1+rand()*3,base=-200+rand()*1000,level=rand()*step*width,dx=.00015/Math.cos(lat*Math.PI/180),bbox=[lon,lat,lon+width*dx,lat+height*.00015],values=Float64Array.from({length:width*height},(_,j)=>base+(j%width)*step),rivers=Uint8Array.from(values,(_,j)=>j%width===0?1:0);
 // Without mapped rivers, a plane with a contributing-area threshold above the whole grid must reject.
 if(i%4===0){A.throws(()=>T.hand(values,width,height,250,1e12,level,bbox),/Nenhuma drenagem/);return;}
 const r=T.hand(values,width,height,250,1e12,level,bbox,rivers);A.equal(r.metadata.unresolvedCells,0);A.equal(r.metadata.drainageCells,height);
 for(let j=0;j<values.length;j++){const wet=(j%width)*step<=level;A.equal(r.coverage.classes[j],wet?2:1);const x=j%width,y=Math.floor(j/width),p=[bbox[0]+(x+.5)*dx,bbox[3]-(y+.5)*.00015];A.equal(r.features.some(f=>E.inside(p,f.geometry)),wet);}
});

for(let i=0;i<2000;i++)trial('global_raster_and_clipping',i,()=>{
 const lat=-83.7+167.4*rand(),area=.01+299.99*rand(),ratio=.2+4.8*rand(),dy=Math.sqrt(area/ratio)/111.32,dx=Math.sqrt(area*ratio)/(111.32*Math.cos(lat*Math.PI/180)),west=-180+(360-dx)*rand(),bbox=[west,lat,west+dx,lat+dy],g=O.gradeRelevo(bbox),tiles=O.quadrosRelevo(bbox),max=2**g.z;
 A(g.width*g.height<=250000);A(g.width>0&&g.height>0);A(256%g.f===0);A(g.x0>=0&&g.x1<max&&g.y0>=0&&g.y1<max);A(g.bbox[0]<=bbox[0]+1e-10&&g.bbox[1]<=bbox[1]+1e-10&&g.bbox[2]>=bbox[2]-1e-10&&g.bbox[3]>=bbox[3]-1e-10);A((tiles.x1-tiles.x0+1)*(tiles.y1-tiles.y0+1)<=30);
 const y=(bbox[1]+bbox[3])/2,parts=[[[bbox[0]-.001,y],[bbox[2]+.001,y]],[[bbox[0]-.002,y],[bbox[0]-.001,y]]],roads=fc([f('MultiLineString',parts)]),r=O.recorta({roads,buildings:fc([])},bbox);A.equal(r.roads.features.length,1,'crossing MultiLineString omitted');
});

const result={seed,uniqueCases:Object.values(groups).reduce((n,g)=>n+g.cases,0),passed:Object.values(groups).reduce((n,g)=>n+g.passed,0),failed:Object.values(groups).reduce((n,g)=>n+g.failed,0),engineExecutions:executions,groups,failures};fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));if(result.failed)process.exitCode=1;
