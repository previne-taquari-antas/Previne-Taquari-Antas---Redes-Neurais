// Independent reference: tagged source-node network, Floyd-Warshall, then
// exhaustive assignment of indivisible households. No engine routing helpers.
const A = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const E = require('../assets/js/cenario_engine.js');
const out = process.argv[2] || '/workspace/scratch/revisao_33/rotas';
fs.mkdirSync(out, {recursive:true});
const feature = (type,coordinates,properties={}) => ({type:'Feature',geometry:{type,coordinates},properties});
const collection = features => ({type:'FeatureCollection',features});
function meters(a,b) {
  const r=Math.PI/180, h=Math.sin((b[1]-a[1])*r/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin((b[0]-a[0])*r/2)**2;
  return 12742000*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}
let state=33110426;
const seed=state, random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296), integer=n=>Math.floor(random()*n);
// This intentionally spells out the independent input contract rather than
// invoking pedestrianAccess/nodeBarrier from the implementation.
const roadAllowed=(p,o)=>{
  const permission=p.foot||p.access||'yes';
  if(['no','use_sidepath'].includes(permission))return false;
  if(permission==='private'&&!o.allowPrivateAccess)return false;
  if(['customers','destination','permit','agricultural','forestry'].includes(permission)&&!o.allowRestrictedAccess)return false;
  if(p.highway==='cycleway'&&!['yes','designated','permissive','official'].includes(p.foot))return false;
  return true;
};
const nodeClosed=(p,o)=>{
  const permission=p.foot||p.access||'yes';
  return p.locked==='yes'||['no','use_sidepath'].includes(permission)||
    permission==='private'&&!o.allowPrivateAccess||
    ['customers','destination','permit','agricultural','forestry'].includes(permission)&&!o.allowRestrictedAccess||
    ['wall','fence','hedge','retaining_wall','city_wall','ditch','guard_rail','debris'].includes(p.barrier)&&!p.foot&&!p.access;
};
const policies=[{}, {access:'private'}, {access:'destination'}, {access:'no',foot:'yes'},
  {foot:'no'}, {foot:'use_sidepath'}, {highway:'cycleway'}, {highway:'cycleway',foot:'designated'},
  {access:'permit',foot:'permissive'}];
const barriers=[{}, {barrier:'fence'}, {barrier:'gate',foot:'yes'}, {barrier:'bollard'},
  {barrier:'gate',locked:'yes',foot:'yes'}, {access:'private'}, {foot:'destination'}];
const families=[],failures=[];
for(let trial=0;trial<144;trial++) {
  const lat=-62+124*random(),lon=-155+310*random(),angle=random()*Math.PI,scale=31+integer(8),unit=6371000*Math.PI/180;
  const local=[[-2,0],[-1,0],[1,0],[2,0],[-2,1],[-1,1],[1,1],[2,1],[-1,-1],[1,-1],[0,0]],
    points=local.map(([x,y])=>[lon+scale*(x*Math.cos(angle)-y*Math.sin(angle))/(unit*Math.cos(lat*Math.PI/180)),lat+scale*(x*Math.sin(angle)+y*Math.cos(angle))/unit]);
  // A two-corridor loop, a restricted lower bypass, and an elevated chord.
  // Source IDs 10 and 1/2 make the crossing in the middle non-junctional.
  const rawEdges=[[0,1],[1,2],[2,3],[0,4],[4,5],[5,6],[6,7],[7,3],[1,8],[8,9],[9,2],[4,10],[10,7]],
    o={mode:'manual',allBuildings:true,pointObjective:'balanced',destinationPriority:'coverage',enforceCapacity:true,
      speed:.55+random()*1.35,minutes:.35+random()*2.5,margin:0,snapMax:0,floodPenalty:1,
      allowPrivateAccess:!!(trial&1),allowRestrictedAccess:!!(trial&2)},
    tags=local.map(()=>({})), barrierAt=[1,5,8][integer(3)];
  tags[barrierAt]=barriers[integer(barriers.length)];
  const edges=rawEdges.map(([a,b],i)=>({a,b,p:{highway:'residential',...(i===0||i===6?{}:policies[integer(policies.length)]),...(i>=11?{bridge:'yes',layer:1}:{})}}));
  const data={roads:collection(edges.map(({a,b,p})=>feature('LineString',[points[a],points[b]],{...p,osm_node_ids:['id'+a,'id'+b],osm_node_tags:[tags[a],tags[b]]}))),
    buildings:collection([0,1,4,5,8,9].map((h,i)=>feature('Point',points[h],{population:1+integer(9),id:'home'+i}))),
    destinations:collection([2,3,6].map((s,i)=>{const capacity=3+integer(24);return feature('Point',points[s],{capacity,occupancy:integer(Math.min(capacity,6)+1),name:'abrigo'+i});}))};
  const d=Array.from({length:points.length},(_,a)=>Array.from({length:points.length},(_,b)=>a===b?0:Infinity));
  // A node's barrier counts only when a usable road actually carries the tag.
  const closed=new Set();
  for(const {a,b,p} of edges)if(roadAllowed(p,o)){if(nodeClosed(tags[a],o))closed.add(a);if(nodeClosed(tags[b],o))closed.add(b);}
  for(const {a,b,p} of edges)if(roadAllowed(p,o)&&!closed.has(a)&&!closed.has(b))d[a][b]=d[b][a]=meters(points[a],points[b]);
  for(let k=0;k<points.length;k++)for(let a=0;a<points.length;a++)for(let b=0;b<points.length;b++)d[a][b]=Math.min(d[a][b],d[a][k]+d[k][b]);
  const homes=[0,1,4,5,8,9],sites=[2,3,6],pop=data.buildings.features.map(f=>f.properties.population),
    rooms=data.destinations.features.map(f=>f.properties.capacity-f.properties.occupancy),ways=homes.map(h=>sites.map(s=>d[h][s]/o.speed));
  let expected={people:0,total:0};
  function enumerate(k,people,total){
    if(k===homes.length){if(people>expected.people||people===expected.people&&total<expected.total)expected={people,total};return;}
    enumerate(k+1,people,total);
    for(let j=0;j<sites.length;j++)if(rooms[j]>=pop[k]&&ways[k][j]<=o.minutes*60+1e-7){rooms[j]-=pop[k];enumerate(k+1,people+pop[k],total+pop[k]*ways[k][j]);rooms[j]+=pop[k];}
  }
  enumerate(0,0,0);
  let actual,error;
  try {
    const result=E.plan(data,o);
    actual={people:result.summary.served,total:result.summary.served*result.summary.meanWalkSeconds};
    A.equal(actual.people,expected.people);
    if(expected.people)A(Math.abs(actual.total-expected.total)<.004,'population-weighted travel differs from complete allocation oracle');
    for(const [i,b] of result.buildings.entries())if(b.destination!=null){
      const dest=result.destinations[b.destination],j=Number(dest.name.slice(-1));
      A(Number.isFinite(ways[i][j]));A(Math.abs(b.seconds-ways[i][j])<.0005);
      const route=E.route(result,i);let length=0;for(let k=1;k<route.length;k++)length+=meters(route[k-1],route[k]);
      A(Math.abs(length/o.speed-b.seconds)<.0005,'exported route and stated time disagree');
    }
  }catch(e){error=e.message;failures.push({trial,error,expected,actual,data,options:o});}
  families.push({trial,latitude:lat,longitude:lon,closedNodes:[...closed],expected,actual,passed:!error,error});
}
const report={seed,cases:families.length,failed:failures.length,description:'144 transformed two-corridor networks, individually varied permissions/node gates/bridge bypass/time/population/capacity; complete household enumeration.',casesDetail:families,failures};
fs.writeFileSync(path.join(out,'acessos_report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({seed,cases:report.cases,failed:report.failed,failures:failures.map(({data,options,...f})=>f)},null,2));
if(failures.length)process.exitCode=1;
