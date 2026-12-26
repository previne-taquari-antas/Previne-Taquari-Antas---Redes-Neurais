// New R34 irregular seven-node meshes. The independent oracle is Python
// GEOS/PROJ + Floyd-Warshall + complete indivisible-family/subset enumeration.
// Coordinates are synthetic near named locations, not municipal observations.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),CP=require('node:child_process');
const E=require('../assets/js/cenario_engine.js');
const out=process.argv[2]||'/workspace/scratch/revisao_34/rotas';fs.mkdirSync(out,{recursive:true});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const anchors=[['sydney',151.209,-33.869],['santa_cruz',-63.181,-17.783],['dakar',-17.467,14.693],['kathmandu',85.324,27.717],['reykjavik',-21.942,64.147],['iqaluit',-68.52,63.746],['longyearbyen',15.634,78.223],['ushuaia',-68.303,-54.802]];
let state=34071126;const seed=state,rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296),ri=n=>Math.floor(rnd()*n);
const cases=[];
for(const [city,lon,lat]of anchors)for(const mode of ['manual','automatico'])for(let variant=0;variant<(mode==='manual'?12:8);variant++){
 const id=city+'-'+mode+'-'+variant,m=6371000*Math.PI/180,theta=(variant%4)*Math.PI/7,scale=.8+rnd()*.45,
 local=[[-170,-70],[-95,95],[30,175],[165,92],[210,-70],[70,-175],[-10,-20]].map(([x,y])=>[scale*(x*Math.cos(theta)-y*Math.sin(theta)),scale*(x*Math.sin(theta)+y*Math.cos(theta))]),
 xy=(x,y)=>[lon+x/(m*Math.cos(lat*Math.PI/180)),lat+y/m],points=local.map(p=>xy(...p)),
 ring=(p,size)=>[[xy(p[0]-size,p[1]-size),xy(p[0]+size,p[1]-size),xy(p[0]+size,p[1]+size),xy(p[0]-size,p[1]+size),xy(p[0]-size,p[1]-size)]],
 homes=[0,1,2,6],sites=[3,4,5],pairs=[[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[0,6],[1,6],[2,6],[3,6],[4,6],[5,6],[0,3],[1,4]],
 policies=[{}, {access:'private'}, {access:'destination'}, {access:'no',foot:'yes'}, {foot:'no'}, {highway:'cycleway'}, {highway:'cycleway',foot:'designated'}],
 closedNode=mode==='manual'&&variant%4===3?6:null,
 edges=pairs.filter((_,i)=>i<6||rnd()>.2).map(([a,b],i)=>({a,b,properties:{highway:'residential',...(i>1?policies[ri(policies.length)]:{}),...(i>=12?{bridge:'yes',layer:1}:{})}})),
 options={mode,allBuildings:false,pointObjective:'balanced',destinationPriority:mode==='manual'?'coverage':'higher',speed:.65+rnd()*1.15,minutes:(90+ri(550))/60,margin:0,snapMax:0,floodPenalty:1,enforceCapacity:mode==='manual',allowPrivateAccess:!!(variant&1),allowRestrictedAccess:!!(variant&2),minElevationGain:[1,3,8,16][variant%4]},
 population=homes.map((_,i)=>[2,5,11,31][(i+variant)%4]),
 buildings=homes.map((node,i)=>i===1?f('Polygon',ring(local[node],4),{id:'home'+i,population:population[i]}):f('Point',points[node],{id:'home'+i,population:population[i]})),
 flood=fc(homes.map((node,i)=>i===1?f('Polygon',ring([local[node][0]+3.7,local[node][1]],.5)):f('Polygon',ring(local[node],.7)))),
 blockKind=variant%6,blockFeatures=[];
 // Crossing geometries are short and centred well away from road endpoints.
 // Polygon holes also get exercised as a broad annulus enclosing this mesh.
 const targetIndices=[2+variant%3,6+variant%5].filter(i=>i<edges.length);
 for(const [k,index]of targetIndices.entries()){
  const e=edges[index],p=local[e.a],q=local[e.b],mid=[(p[0]+q[0])/2,(p[1]+q[1])/2],dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy),normal=[-dy/len,dx/len],cross=[xy(mid[0]-normal[0]*6,mid[1]-normal[1]*6),xy(mid[0]+normal[0]*6,mid[1]+normal[1]*6)];
  if(blockKind===0)blockFeatures.push(f('LineString',cross));
  if(blockKind===1)blockFeatures.push(f('Polygon',ring(mid,4)));
  if(blockKind===2)blockFeatures.push(f('Point',xy(...mid)));
  if(blockKind===3)blockFeatures.push(f('MultiLineString',[cross,[xy(650+k*20,650),xy(650+k*20,660)]]));
  if(blockKind===4)blockFeatures.push(f('MultiPolygon',[ring(mid,4),ring([650+k*20,650],4)]));
 }
 if(blockKind===5)blockFeatures.push(f('Polygon',[...ring([0,0],1000),...ring([0,0],700)]));
 // Zero-population wet and high-population dry decoys must never route.
 buildings.push(f('Point',points[homes[2]],{population:0,id:'vacant'}),f('Point',xy(600,600),{population:999999,id:'dry-decoy'}));
 const data={roads:fc(edges.map(e=>f('LineString',[points[e.a],points[e.b]],{...e.properties,osm_node_ids:['n'+e.a,'n'+e.b],osm_node_tags:[e.a===closedNode?{barrier:'gate',locked:'yes'}:null,e.b===closedNode?{barrier:'gate',locked:'yes'}:null]}))),blocks:fc(blockFeatures),buildings:fc(buildings),flood};
 const capacities=sites.map(()=>5+ri(36)),occupancy=capacities.map(c=>ri(Math.min(c,5)+1));
 if(mode==='manual')data.destinations=fc(sites.map((node,i)=>f('Point',points[node],{name:'s'+i,capacity:capacities[i],occupancy:occupancy[i]})));
 else{
  data.eligible=fc(sites.map(node=>f('Polygon',ring(local[node],.1))));
  // An analytic plane remains exactly bilinear on this cell-centred grid.
  const extent=900,width=21,height=21,gx=[.09,.02,-.06,.11][variant%4],gy=[.03,-.1,.05,-.02][variant%4],
   values=Array.from({length:width*height},(_,i)=>{const x=-extent+(i%width+.5)*2*extent/width,y=extent-(Math.floor(i/width)+.5)*2*extent/height;return 80+gx*x+gy*y;});
  options.terrain={width,height,bbox:[...xy(-extent,-extent),...xy(extent,extent)],values};
  options._oraclePlane={base:80,gx,gy};
 }
 cases.push({id,city,synthetic:true,points,local,homes,sites,edges,closedNode,population,capacities,occupancy,data,options,blockKind,projection:{lon,lat,m}});
}
const python=String.raw`
import sys,json,math,itertools
from shapely.geometry import shape,LineString,Point
from shapely.ops import transform,unary_union
from pyproj import Geod
cases=json.load(sys.stdin);sphere=Geod(a=6371000,b=6371000);results=[]
for c in cases:
 o=c['options'];p=c['points'];local=c['local'];city=c['projection'];lat=city['lat'];lon=city['lon'];m=city['m']
 def metric(x,y,z=None):return ((x-lon)*m*math.cos(math.radians(lat)),(y-lat)*m)
 blocks=[shape(f['geometry']) for f in c['data']['blocks']['features']]
 metricblocks=[transform(metric,b) for b in blocks]
 def blocked(a,b):
  segment=LineString([p[a],p[b]]);line=LineString([local[a],local[b]])
  return any(line.distance(q)<=15 if q.geom_type=='Point' else segment.intersects(original) for original,q in zip(blocks,metricblocks))
 def access(props):
  permission=props.get('foot') or props.get('access') or 'yes'
  if permission in ['no','use_sidepath']:return False
  if permission=='private' and not o['allowPrivateAccess']:return False
  if permission in ['destination','customers','permit','agricultural','forestry'] and not o['allowRestrictedAccess']:return False
  return props.get('highway')!='cycleway' or props.get('foot') in ['yes','designated','permissive','official']
 n=len(p);d=[[0 if a==b else math.inf for b in range(n)]for a in range(n)];degree=[0]*n;ground=set();closed=set()
 for e in c['edges']:
  if access(e['properties']) and c['closedNode'] in [e['a'],e['b']]:closed.add(c['closedNode'])
 for e in c['edges']:
  a,b=e['a'],e['b']
  if not access(e['properties']):continue
  if not e['properties'].get('bridge') and not e['properties'].get('tunnel') and e['properties'].get('layer',0)==0:ground.update([a,b])
  if a in closed or b in closed or blocked(a,b):continue
  length=sphere.inv(*p[a],*p[b])[2];d[a][b]=d[b][a]=length;degree[a]+=1;degree[b]+=1
 for k in range(n):
  for a in range(n):
   for b in range(n):d[a][b]=min(d[a][b],d[a][k]+d[k][b])
 wet=unary_union([shape(f['geometry'])for f in c['data']['flood']['features']]);required=[i for i,f in enumerate(c['data']['buildings']['features'])if f['properties']['population']>0 and shape(f['geometry']).intersects(wet)]
 assert required==[0,1,2,3]
 heights=[0]*n
 if o['mode']=='automatico':
  plane=o['_oraclePlane'];heights=[plane['base']+plane['gx']*x+plane['gy']*y for x,y in local]
 # All submitted site features here use the default ground surface. A source
 # ID shared with a bridge permits a junction, but does not authorize a
 # ground-level access projection onto a bridge-only incident road.
 safe=[]
 for j,s in enumerate(c['sites']):
  near=any(Point(*local[s]).distance(q)<=15 for q in metricblocks)
  if degree[s] and not near and not wet.intersects(Point(p[s])) and s in ground:safe.append(j)
 times=[]
 for home in c['homes']:
  times.append([d[home][site]/o['speed'] if degree[home] and degree[site] and (o['mode']=='manual' or heights[site]>heights[home] and heights[site]-heights[home]>=o['minElevationGain'])else math.inf for site in c['sites']])
 limit=o['minutes']*60;pop=c['population'];best={'people':0,'total':0,'count':0};alternatives=[]
 if o['mode']=='manual':
  rooms=[c['capacities'][j]-c['occupancy'][j] for j in range(3)]
  def visit(k,people,total):
   global best
   if k==4:
    if people>best['people'] or people==best['people'] and total<best['total']:best={'people':people,'total':total,'count':None}
    return
   visit(k+1,people,total)
   for j in safe:
    if rooms[j]>=pop[k] and times[k][j]<=limit+1e-7:
     rooms[j]-=pop[k];visit(k+1,people+pop[k],total+pop[k]*times[k][j]);rooms[j]+=pop[k]
  visit(0,0,0)
 else:
  candidates=[]
  for subset in itertools.chain.from_iterable(itertools.combinations(safe,r)for r in range(len(safe)+1)):
   people=0;total=0
   for k in range(4):
    seconds=min([times[k][j]for j in subset],default=math.inf)
    if seconds<=limit+1e-7:people+=pop[k];total+=pop[k]*seconds
   candidates.append({'people':people,'total':total,'count':len(subset),'subset':subset})
  candidates.sort(key=lambda q:(-q['people'],q['count'],q['total']));best=candidates[0];alternatives=[best]
  for extra in [1,2]:
   choices=[q for q in candidates if q['people']==best['people'] and q['count']==best['count']+extra]
   if not choices:break
   choice=min(choices,key=lambda q:q['total'])
   if choice['total']>=alternatives[-1]['total']-1e-6:break
   alternatives.append(choice)
 # Infinity is encoded null only after all comparisons; no JSON infinities.
 results.append({'id':c['id'],'required':required,'best':best,'alternatives':alternatives,'times':[[None if not math.isfinite(x)else x for x in row]for row in times],'safe':safe,'heights':heights,'degree':degree})
print(json.dumps(results,allow_nan=False))
`;
fs.writeFileSync(path.join(out,'malhas_inputs.json'),JSON.stringify(cases));
const expected=JSON.parse(CP.execFileSync(process.env.REV34_PYTHON||'python',['-c',python],{input:JSON.stringify(cases),env:{...process.env,PYTHONPATH:process.env.REV34_GIS_PYTHONPATH||'/workspace/scratch/cidades_24/pydeps'},maxBuffer:30*1024*1024}));
const failures=[],details=[];
function meters(a,b){const r=Math.PI/180,h=Math.sin((b[1]-a[1])*r/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin((b[0]-a[0])*r/2)**2;return 12742000*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));}
for(let index=0;index<cases.length;index++){
 const c=cases[index],oracle=expected[index],options={...c.options};delete options._oraclePlane;
 try{
  const r=E.plan(c.data,options),q=oracle.best;
  A.equal(r.summary.people,c.population.reduce((s,n)=>s+n,0),'only intersecting occupied buildings enter demand');
  A.deepEqual(r.buildings.map((b,i)=>b.required?i:null).filter(i=>i!==null),oracle.required);
  A.equal(r.summary.served,q.people);if(q.people)A(Math.abs(r.summary.meanWalkSeconds*q.people-q.total)<.005,'population weighted mean differs from GEOS/PROJ full enumeration');
  if(options.mode==='automatico'){
   A.equal(r.destinations.length,q.count);A.equal(r.alternatives.length,oracle.alternatives.length);
   for(let extra=1;extra<oracle.alternatives.length;extra++){
    const alternative=E.plan(c.data,{...options,pointAlternative:extra}),ref=oracle.alternatives[extra];A.equal(alternative.summary.served,ref.people);A.equal(alternative.destinations.length,ref.count);A(Math.abs(alternative.summary.meanWalkSeconds*ref.people-ref.total)<.005);
   }
  }
  // Manual mode retains unassigned submitted sites. A tiny safe edge stub at
  // a blocked parent road can make the site accessible without connecting it
  // to any household; require an oracle-usable site for assignments only.
  let weighted=0,total=0;const seen=new Set();
  for(const [j,d]of r.destinations.entries()){
   const site=c.sites.findIndex(s=>meters(d.p,c.points[s])<.02);A(site>=0);if(d.assigned.length)A(oracle.safe.includes(site));let used=0;
   for(const i of d.assigned){
    A(!seen.has(i));seen.add(i);A.equal(r.buildings[i].destination,j);const b=r.buildings[i],t=oracle.times[i][site];A(t!==null);A(Math.abs(b.seconds-t)<.0005);A(b.seconds<=options.minutes*60+1e-7);used+=b.people;weighted+=b.people*b.seconds;
    const route=E.route(r,i);let length=0;for(let k=1;k<route.length;k++)length+=meters(route[k-1],route[k]);A(Math.abs(length/options.speed-b.seconds)<.0005,'route geometry duration differs');
    if(options.mode==='automatico')A(d.elevation-b.elevation>=options.minElevationGain-1e-8&&d.elevation>b.elevation,'automatic destination must be higher');
   }
   A.equal(used,d.used);if(d.capacity!==null)A(used+d.occupancy<=d.capacity);total+=used;
  }
  A.equal(total,r.summary.served);if(total)A(Math.abs(weighted/total-r.summary.meanWalkSeconds)<1e-6);A.equal(r.buildings[4].destination,undefined);A.equal(r.buildings[5].destination,undefined);
  details.push({id:c.id,passed:true,blockKind:c.blockKind,expected:oracle.best,actual:{people:r.summary.served,mean:r.summary.meanWalkSeconds,sites:r.destinations.length},alternatives:oracle.alternatives.length});
 }catch(error){failures.push({id:c.id,index,error:error.stack,input:c,oracle});details.push({id:c.id,passed:false,error:error.message});}
}
const report={seed,scenarios:cases.length,passed:cases.length-failures.length,failed:failures.length,synthetic:true,description:'96 irregular mesh capacity/access/block cases plus 64 automatic higher-ground eligible-subset cases; GEOS/PROJ, explicit-node Floyd-Warshall and complete enumeration. No real municipal acquisitions. Alternative queries/assertions are not extra scenarios.',details,failures};
fs.writeFileSync(path.join(out,'malhas_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({seed,scenarios:report.scenarios,passed:report.passed,failed:report.failed,failures:failures.map(({input,oracle,...r})=>r)},null,2));if(failures.length)process.exitCode=1;
