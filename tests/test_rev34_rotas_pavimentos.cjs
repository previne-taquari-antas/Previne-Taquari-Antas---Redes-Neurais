// Three distinct triangular walking floors, linked only by explicit source IDs
// on ramp/stair links. These are synthetic plan geometries, not vertical-speed
// or universal-accessibility models. Floyd-Warshall + full household allocation.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),E=require('../assets/js/cenario_engine.js');
const out=process.argv[2]||'/workspace/scratch/revisao_34/rotas';fs.mkdirSync(out,{recursive:true});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const anchors=[['sydney',151.209,-33.869],['santa_cruz',-63.181,-17.783],['dakar',-17.467,14.693],['kathmandu',85.324,27.717],['reykjavik',-21.942,64.147],['iqaluit',-68.52,63.746],['longyearbyen',15.634,78.223],['ushuaia',-68.303,-54.802]];
function meters(a,b){const r=Math.PI/180,h=Math.sin((b[1]-a[1])*r/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin((b[0]-a[0])*r/2)**2;return 12742000*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));}
const details=[],failures=[];
for(const [ai,[name,lon,lat]]of anchors.entries())for(let variant=0;variant<3;variant++){
 const id=name+'-pavimentos-'+variant,m=6371000*Math.PI/180,scale=.75+ai*.07,
  xy=(x,y)=>[lon+x/(m*Math.cos(lat*Math.PI/180)),lat+y/m],ground=[[0,0],[110*scale,0],[38*scale,125*scale]].map(p=>xy(...p)),points=Array.from({length:9},(_,i)=>ground[i%3]),
  homes=[0,1,3,5],sites=[7,8,2],population=[3,5,7,11],capacities=[8+ai,10+variant,5+2*variant],occupancy=[variant,2,1],
  closed=variant===1?4:null,allowPrivateAccess=ai%2===0,
  edges=Array.from({length:3},(_,level)=>[[0,1],[1,2],[2,0]].map(([a,b])=>({a:level*3+a,b:level*3+b,level:String(level),kind:'floor'}))).flat();
 edges.push({a:0,b:4,level:'0;1',kind:'stairs',access:variant===2?'private':'yes'},{a:3,b:7,level:'1;2',kind:'stairs',access:variant===2?'private':'yes'});
 // A long independent access to level 2 exists only in the middle variant.
 if(variant===1)edges.push({a:2,b:6,level:'0;2',kind:'ramp'});
 const data={roads:fc(edges.map(e=>f('LineString',[points[e.a],points[e.b]],{highway:e.kind==='stairs'?'steps':'footway',foot:e.access||'designated',level:e.level,osm_node_ids:['floor-node'+e.a,'floor-node'+e.b],osm_node_tags:[e.a===closed?{barrier:'gate',locked:'yes'}:null,e.b===closed?{barrier:'gate',locked:'yes'}:null]}))),
  buildings:fc(homes.map((node,i)=>f('Point',points[node],{population:population[i],level:String(Math.floor(node/3))}))),
  destinations:fc(sites.map((node,i)=>f('Point',points[node],{name:'site'+i,level:String(Math.floor(node/3)),capacity:capacities[i],occupancy:occupancy[i]})))},
  options={mode:'manual',allBuildings:true,speed:.65+.12*ai,minutes:(240+variant*160)/60,margin:0,snapMax:0,floodPenalty:1,enforceCapacity:true,pointObjective:'balanced',destinationPriority:'coverage',allowPrivateAccess},
  d=Array.from({length:9},(_,a)=>Array.from({length:9},(_,b)=>a===b?0:Infinity)),degree=Array(9).fill(0);
 for(const e of edges){if(e.access==='private'&&!allowPrivateAccess||e.a===closed||e.b===closed)continue;d[e.a][e.b]=d[e.b][e.a]=meters(points[e.a],points[e.b]);degree[e.a]++;degree[e.b]++;}
 for(let k=0;k<9;k++)for(let a=0;a<9;a++)for(let b=0;b<9;b++)d[a][b]=Math.min(d[a][b],d[a][k]+d[k][b]);
 const times=homes.map(h=>sites.map(s=>degree[h]&&degree[s]?d[h][s]/options.speed:Infinity)),rooms=capacities.map((n,i)=>n-occupancy[i]);let bestPeople=0,bestTotal=0;
 function enumerate(i,people,total){if(i===homes.length){if(people>bestPeople||people===bestPeople&&total<bestTotal){bestPeople=people;bestTotal=total;}return;}enumerate(i+1,people,total);for(let j=0;j<sites.length;j++)if(rooms[j]>=population[i]&&times[i][j]<=options.minutes*60+1e-7){rooms[j]-=population[i];enumerate(i+1,people+population[i],total+population[i]*times[i][j]);rooms[j]+=population[i];}}
 enumerate(0,0,0);
 try{
  const r=E.plan(data,options);A.equal(r.summary.served,bestPeople);if(bestPeople)A(Math.abs(r.summary.meanWalkSeconds*bestPeople-bestTotal)<.004);
  const assigned=new Set();for(const dest of r.destinations){const j=Number(dest.name.slice(-1));let used=0;for(const i of dest.assigned){A(!assigned.has(i));assigned.add(i);const b=r.buildings[i];A(Number.isFinite(times[i][j]));A(Math.abs(b.seconds-times[i][j])<.0005);used+=b.people;const route=E.route(r,i);let length=0;for(let k=1;k<route.length;k++)length+=meters(route[k-1],route[k]);A(Math.abs(length/options.speed-b.seconds)<.0005);}A.equal(used,dest.used);A(used+dest.occupancy<=dest.capacity);}
  details.push({id,passed:true,expected:{people:bestPeople,total:bestTotal},actual:{people:r.summary.served,mean:r.summary.meanWalkSeconds},allowPrivateAccess,closed});
 }catch(error){failures.push({id,error:error.stack,data,options,oracle:{bestPeople,bestTotal,times:times.map(row=>row.map(v=>Number.isFinite(v)?v:null))}});details.push({id,passed:false,error:error.message});}
}
const report={scenarios:details.length,passed:details.filter(d=>d.passed).length,failed:failures.length,synthetic:true,description:'24 three-floor triangular networks with explicit level-tagged access, isolated overlapping coordinates, linked stairs/private policy, a floor-specific gate, bypass, capacities and household enumeration. No vertical/accessible travel model is claimed.',details,failures};
fs.writeFileSync(path.join(out,'pavimentos_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,details:undefined,failures:failures.map(({data,options,oracle,...r})=>r)},null,2));if(failures.length)process.exitCode=1;
