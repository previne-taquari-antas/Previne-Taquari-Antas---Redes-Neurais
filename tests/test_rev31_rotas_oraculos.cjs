// Independent reference: raw input graph Floyd-Warshall + complete indivisible
// allocation enumeration. No engine graph, eligibility or shortest-path helpers.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('../assets/js/cenario_engine.js');
const out=process.argv[2]||'/workspace/scratch/revisao_31/rotas';fs.mkdirSync(out,{recursive:true});
let state=31072026;const seed=state,rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296),ri=n=>Math.floor(rnd()*n);
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
function dist(a,b){const q=Math.PI/180,x=(b[0]-a[0])*q,y=(b[1]-a[1])*q,z=Math.sin(y/2)**2+Math.cos(a[1]*q)*Math.cos(b[1]*q)*Math.sin(x/2)**2;return 12742000*Math.atan2(Math.sqrt(z),Math.sqrt(1-z));}
const groups={},failures=[];let current;
function trial(group,i,fn){const start=state;groups[group]??={cases:0,passed:0,failed:0};groups[group].cases++;try{fn();groups[group].passed++;}catch(e){groups[group].failed++;if(failures.filter(v=>v.group===group).length<8)failures.push({group,i,state:start,error:e.message,input:current});}}
function fixture(short=false){const lat=-65+130*rnd(),lon=-170+340*rnd(),m=6371000*Math.PI/180,step=short?55+ri(20):90+ri(70),xy=(x,y)=>[lon+x/(m*Math.cos(lat*Math.PI/180)),lat+y/m],points=Array.from({length:9},(_,i)=>xy(i%3*step,Math.floor(i/3)*step)),edges=[];
 for(let a=0;a<9;a++){if(a%3<2)edges.push([a,a+1]);if(a<6)edges.push([a,a+3]);}
 const closed=edges.map(()=>rnd()<.23),d=Array.from({length:9},(_,a)=>Array.from({length:9},(_,b)=>a===b?0:Infinity));
 edges.forEach(([a,b],i)=>{if(!closed[i])d[a][b]=d[b][a]=dist(points[a],points[b]);});
 for(let k=0;k<9;k++)for(let a=0;a<9;a++)for(let b=0;b<9;b++)d[a][b]=Math.min(d[a][b],d[a][k]+d[k][b]);
 const roads=fc(edges.map(([a,b])=>f('LineString',[points[a],points[b]],{highway:'residential',osm_node_ids:['v'+a,'v'+b]}))),blocks=fc(edges.flatMap(([a,b],i)=>closed[i]?[f('Point',points[a].map((x,j)=>(x+points[b][j])/2))]:[]));
 return {points,edges,closed,d,roads,blocks,xy,step};}
const opts={allBuildings:true,mode:'manual',speed:1,minutes:20,margin:0,snapMax:0,floodPenalty:1,peoplePerBuilding:3,pointObjective:'balanced',destinationPriority:'coverage',enforceCapacity:true};
function audit(r,o){let people=0,total=0;const seen=new Set();r.destinations.forEach((d,j)=>{let used=0;for(const i of d.assigned){A(!seen.has(i));seen.add(i);const b=r.buildings[i];A.equal(b.destination,j);A(b.seconds<=o.minutes*60+1e-6);used+=b.people;total+=b.people*b.seconds;const route=E.route(r,i);let meters=0;for(let k=1;k<route.length;k++)meters+=dist(route[k-1],route[k]);A(Math.abs(meters/o.speed-b.seconds)<1e-5);}A.equal(d.used,used);if(d.capacity!==null)A(used+d.occupancy<=d.capacity);people+=used;});A.equal(r.summary.served,people);if(people)A(Math.abs(r.summary.meanWalkSeconds-total/people)<1e-6);}
for(let i=0;i<2500;i++)trial('capacitated_blocked_network_full_enumeration',i,()=>{
 const q=fixture(),homes=[0,1,3,4,6,7].filter(()=>rnd()<.8);if(!homes.length)homes.push(0);const sites=[2,5,8].filter(()=>rnd()<.85);if(!sites.length)sites.push(8);
 const pop=homes.map(()=>1+ri(10)),caps=sites.map(()=>ri(26)),occ=caps.map(c=>ri(c+1)),o={...opts,speed:.5+rnd()*1.5,minutes:.5+rnd()*7},rooms=caps.map((c,j)=>c-occ[j]);
 const data={roads:q.roads,blocks:q.blocks,buildings:fc(homes.map((h,j)=>f('Point',q.points[h],{population:pop[j]}))),destinations:fc(sites.map((s,j)=>f('Point',q.points[s],{name:'site'+s,capacity:caps[j],occupancy:occ[j]})))};
 const ways=homes.map(h=>sites.map(s=>q.d[h][s]/o.speed));let bestPeople=0,bestTotal=0;
 function enumerate(k,people,total){if(k===homes.length){if(people>bestPeople||people===bestPeople&&total<bestTotal){bestPeople=people;bestTotal=total;}return;}enumerate(k+1,people,total);for(let j=0;j<sites.length;j++)if(rooms[j]>=pop[k]&&ways[k][j]<=o.minutes*60+1e-7){rooms[j]-=pop[k];enumerate(k+1,people+pop[k],total+pop[k]*ways[k][j]);rooms[j]+=pop[k];}}
 enumerate(0,0,0);current={data,o,homes,sites,pop,expected:{people:bestPeople,total:bestTotal}};const r=E.plan(data,o);audit(r,o);A.equal(r.summary.served,bestPeople);if(bestPeople)A(Math.abs(r.summary.meanWalkSeconds*bestPeople-bestTotal)<.002);
});
for(let i=0;i<1000;i++)trial('automatic_point_count_and_weighted_time_complete_subsets',i,()=>{
 const q=fixture(true),homes=[0,3,6],sites=[1,2,4,5,7,8],pop=homes.map(()=>1+ri(30)),o={...opts,allBuildings:false,enforceCapacity:false,mode:'automatico',speed:.5+rnd()*1.5,minutes:.5+rnd()*6};
 const flood=fc(homes.map(h=>{const x=h%3*q.step,y=Math.floor(h/3)*q.step;return f('Polygon',[[q.xy(x-2,y-2),q.xy(x+2,y-2),q.xy(x+2,y+2),q.xy(x-2,y+2),q.xy(x-2,y-2)]]);}));
 const data={roads:q.roads,blocks:q.blocks,buildings:fc(homes.map((h,j)=>f('Point',q.points[h],{population:pop[j]}))),flood};let best={people:0,sites:0,total:0};
 for(let mask=0;mask<64;mask++){let people=0,total=0,count=0;for(let j=0;j<6;j++)if(mask>>j&1)count++;homes.forEach((h,k)=>{const time=Math.min(...sites.map((s,j)=>mask>>j&1?q.d[h][s]/o.speed:Infinity));if(time<=o.minutes*60+1e-7){people+=pop[k];total+=pop[k]*time;}});if(people>best.people||people===best.people&&(count<best.sites||count===best.sites&&total<best.total))best={people,sites:count,total};}
 current={data,o,expected:best};const r=E.plan(data,o);audit(r,o);A.equal(r.summary.served,best.people);A.equal(r.destinations.length,best.sites);if(best.people)A(Math.abs(r.summary.meanWalkSeconds*best.people-best.total)<.002);
});

for(let i=0;i<1000;i++)trial('bridge_tunnel_crossing_and_detour_oracle',i,()=>{
 const lat=-70+140*rnd(),lon=-170+340*rnd(),m=6371000*Math.PI/180,xy=(x,y)=>[lon+x/(m*Math.cos(lat*Math.PI/180)),lat+y/m],points=[xy(-60,0),xy(0,0),xy(60,0),xy(0,-60),xy(0,60),xy(60,60)],shared=rnd()<.5,blocked=rnd()<.5,kind=['bridge','tunnel','ground'][ri(3)],tags=kind==='ground'?{}:{[kind]:'yes',layer:kind==='bridge'?1:-1},pop=1+ri(20),o={...opts,enforceCapacity:false,speed:.5+rnd()*1.5,minutes:.5+rnd()*6};
 const data={roads:fc([f('LineString',[points[0],points[1],points[2]],{highway:'residential',osm_node_ids:['left','cross','right']}),f('LineString',[points[3],points[1],points[4]],{highway:'residential',...tags,osm_node_ids:['bottom',shared?'cross':'other','top']}),f('LineString',[points[2],points[5],points[4]],{highway:'residential',osm_node_ids:['right','corner','top']})]),blocks:fc(blocked?[f('Point',xy(60,30))]:[]),buildings:fc([f('Point',points[0],{population:pop})]),destinations:fc([f('Point',points[4],{name:'site',...tags})])};
 const direct=dist(points[0],points[1])+dist(points[1],points[4]),detour=dist(points[0],points[1])+dist(points[1],points[2])+dist(points[2],points[5])+dist(points[5],points[4]),best=(shared?direct:blocked?Infinity:detour)/o.speed,expected=best<=o.minutes*60?pop:0;
 current={data,o,expected,best};const r=E.plan(data,o);audit(r,o);A.equal(r.summary.served,expected);if(expected)A(Math.abs(r.buildings[0].seconds-best)<.002);
});

const report={seed,groups,cases:Object.values(groups).reduce((s,g)=>s+g.cases,0),failed:Object.values(groups).reduce((s,g)=>s+g.failed,0),failures};fs.writeFileSync(path.join(out,'oraculos_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,failures:failures.map(({input,...x})=>x)},null,2));if(report.failed)process.exitCode=1;
