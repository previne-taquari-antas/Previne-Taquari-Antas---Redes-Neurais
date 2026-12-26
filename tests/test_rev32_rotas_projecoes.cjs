// New R32 oracle: continuous interior access projections on overlapping levels,
// shared/nonshared source IDs, node gates, wall blocks, indivisible families.
// Reference builds its own raw-input graph; no engine geometry/graph helpers.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('../assets/js/cenario_engine.js');
const out=process.argv[2]||'/workspace/scratch/revisao_32/rotas';fs.mkdirSync(out,{recursive:true});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
let state=32093017;const seed=state,rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296),ri=n=>Math.floor(rnd()*n);
const lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
function meters(a,b){const q=Math.PI/180,v=Math.sin((b[1]-a[1])*q/2)**2+Math.cos(a[1]*q)*Math.cos(b[1]*q)*Math.sin((b[0]-a[0])*q/2)**2;return 12742000*Math.atan2(Math.sqrt(v),Math.sqrt(1-v));}
const groups={},failures=[];
for(let trial=0;trial<900;trial++){
 const startState=state,lat=-65+130*rnd(),lon=-160+320*rnd(),m=6371000*Math.PI/180,step=55+ri(16),xy=(x,y)=>[lon+x/(m*Math.cos(lat*Math.PI/180)),lat+y/m],points=Array.from({length:6},(_,i)=>xy(i%3*step,Math.floor(i/3)*step));
 const pairs=[[0,1],[1,2],[3,4],[4,5],[0,3],[1,4],[2,5]],shared=points.map(()=>rnd()<.35),kind=trial%2?'tunnel':'bridge',tags=[{},kind==='bridge'?{bridge:'yes',layer:1}:{tunnel:'yes',layer:-1}],source=(s,v)=>shared[v]?'shared'+v:'surface'+s+'node'+v;
 const edgeList=[];for(let s=0;s<2;s++)for(const [a,b] of pairs)if(rnd()>.13)edgeList.push({s,a,b});
 const gateSources=new Set();for(let s=0;s<2;s++)for(let v=0;v<6;v++)if(rnd()<.09)gateSources.add(source(s,v));
 const gateTag=(s,v)=>gateSources.has(source(s,v))?{barrier:'gate',locked:'yes'}:null;
 const multiline=trial%3===0,roads=multiline?fc([0,1].flatMap(s=>{const es=edgeList.filter(e=>e.s===s);return es.length?[f('MultiLineString',es.map(e=>[points[e.a],points[e.b]]),{highway:'residential',...tags[s],osm_node_ids:es.map(e=>[source(s,e.a),source(s,e.b)]),osm_node_tags:es.map(e=>[gateTag(s,e.a),gateTag(s,e.b)])})]:[];})):fc(edgeList.map(e=>f('LineString',[points[e.a],points[e.b]],{highway:'residential',...tags[e.s],osm_node_ids:[source(e.s,e.a),source(e.s,e.b)],osm_node_tags:[gateTag(e.s,e.a),gateTag(e.s,e.b)]})));
 const wall=rnd()<.4,wallX=xy(step/2,0)[0],blocks=fc(wall?[f('LineString',[xy(step/2,-20),xy(step/2,step+20)])]:[]),requests=[];
 for(let i=0;i<9;i++){const edge=ri(edgeList.length),t=rnd()<.5?.14:.86,e=edgeList[edge];requests.push({edge,t,p:lerp(points[e.a],points[e.b],t),surface:e.s});}
 const homes=requests.slice(0,6),sites=requests.slice(6),pop=homes.map(()=>1+ri(8)),cap=sites.map(()=>ri(27)),occ=cap.map(c=>ri(c+1));
 const data={roads,blocks,buildings:fc(homes.map((h,i)=>f('Point',h.p,{population:pop[i],...tags[h.surface]}))),destinations:fc(sites.map((s,i)=>f('Point',s.p,{name:'s'+i,capacity:cap[i],occupancy:occ[i],...tags[s.surface]})))};
 const options={mode:'manual',allBuildings:true,speed:.6+rnd()*1.2,minutes:.1+rnd()*4,margin:0,snapMax:0,floodPenalty:1,enforceCapacity:true,pointObjective:'balanced',destinationPriority:'coverage'};
 // Explicit node labels and interior cuts are derived only from the fixture.
 const labels=new Map(),positions=[],blocked=new Set(),arcs=[],requestNodes=[],node=(label,p)=>{if(!labels.has(label)){labels.set(label,positions.length);positions.push(p);if(gateSources.has(label))blocked.add(positions.length-1);}return labels.get(label);};
 for(const [ei,e]of edgeList.entries()){
  const cuts=[{t:0,node:node(source(e.s,e.a),points[e.a])},{t:1,node:node(source(e.s,e.b),points[e.b])}],same=new Map();
  requests.forEach((r,i)=>{if(r.edge!==ei)return;const key=r.t.toString();if(!same.has(key))same.set(key,node('cut'+ei+':'+key,r.p));requestNodes[i]=same.get(key);});
  for(const [t,n]of same)cuts.push({t:Number(t),node:n});cuts.sort((a,b)=>a.t-b.t);
  for(let k=1;k<cuts.length;k++)arcs.push([cuts[k-1].node,cuts[k].node]);
 }
 const n=positions.length,degree=Array(n).fill(0),d=Array.from({length:n},(_,a)=>Array.from({length:n},(_,b)=>a===b?0:Infinity));
 for(const [a,b]of arcs){const p=positions[a],q=positions[b];if(blocked.has(a)||blocked.has(b)||wall&&Math.min(p[0],q[0])<=wallX&&Math.max(p[0],q[0])>=wallX)continue;d[a][b]=d[b][a]=meters(p,q);degree[a]++;degree[b]++;}
 for(let k=0;k<n;k++)for(let a=0;a<n;a++)for(let b=0;b<n;b++)d[a][b]=Math.min(d[a][b],d[a][k]+d[k][b]);
 // A shelter and origin both require access to a usable network edge, even
 // when their coordinates coincide; an isolated virtual cut is not access.
 const times=homes.map((_,i)=>sites.map((_,j)=>degree[requestNodes[i]]&&degree[requestNodes[j+6]]?d[requestNodes[i]][requestNodes[j+6]]/options.speed:Infinity)),free=cap.map((c,j)=>c-occ[j]);let bestPeople=0,bestTotal=0;
 function enumerate(k,people,total){if(k===6){if(people>bestPeople||people===bestPeople&&total<bestTotal){bestPeople=people;bestTotal=total;}return;}enumerate(k+1,people,total);for(let j=0;j<3;j++)if(free[j]>=pop[k]&&times[k][j]<=options.minutes*60+1e-7){free[j]-=pop[k];enumerate(k+1,people+pop[k],total+pop[k]*times[k][j]);free[j]+=pop[k];}}
 enumerate(0,0,0);const group=kind+(multiline?'_multi':'_line')+(wall?'_wall':'_no_wall');groups[group]??={cases:0,passed:0,failed:0};groups[group].cases++;
 try{
  const r=E.plan(data,options);A.equal(r.summary.served,bestPeople);if(bestPeople)A(Math.abs(r.summary.meanWalkSeconds*bestPeople-bestTotal)<.003,`weighted total ${r.summary.meanWalkSeconds*bestPeople} != ${bestTotal}`);
  const assigned=new Set();for(let j=0;j<r.destinations.length;j++){const dest=r.destinations[j];let used=0;for(const i of dest.assigned){A(!assigned.has(i));assigned.add(i);const b=r.buildings[i];A.equal(b.destination,j);used+=b.people;A(b.seconds<=options.minutes*60+1e-7);const route=E.route(r,i);let length=0;for(let k=1;k<route.length;k++){length+=meters(route[k-1],route[k]);if(wall)A(!(Math.min(route[k-1][0],route[k][0])<wallX&&Math.max(route[k-1][0],route[k][0])>wallX),'route crosses blocked wall');}A(Math.abs(length/options.speed-b.seconds)<.0001);}A.equal(used,dest.used);A(used+dest.occupancy<=dest.capacity);}
  groups[group].passed++;
 }catch(error){groups[group].failed++;if(failures.length<20)failures.push({trial,state:startState,error:error.message,data,options,oracle:{bestPeople,bestTotal,times,pop,cap,occ}});}
}
const report={seed,description:'900 new multilayer interior-projection fixtures; independent raw-input Floyd-Warshall and complete family allocation. Neither R31 fixtures nor repeats counted.',groups,cases:Object.values(groups).reduce((s,g)=>s+g.cases,0),failed:Object.values(groups).reduce((s,g)=>s+g.failed,0),failures};
fs.writeFileSync(path.join(out,'projecoes_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,failures:failures.map(({data,options,oracle,...x})=>x)},null,2));if(report.failed)process.exitCode=1;
