// R35: lake detour / clipped transect / isolated island. Synthetic layouts;
// independent GEOS clipping and projection, PROJ lengths, Floyd and allocation.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),CP=require('node:child_process');
const E=require('../assets/js/cenario_engine.js'),out=process.argv[2]||'/workspace/scratch/revisao_35/rotas';fs.mkdirSync(out,{recursive:true});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const anchors=[['tarawa',173.0,1.35],['tromso',18.955,69.649],['la_paz',-68.15,-16.5],['dunedin',170.5,-45.87],['alexandria',29.92,31.2],['asuncion',-57.58,-25.3]],cases=[];
for(const [ai,[city,lon,lat]]of anchors.entries())for(let variant=0;variant<20;variant++){
 const m=6371000*Math.PI/180,s=.65+variant*.015,xy=(x,y)=>[lon+x*s/(m*Math.cos(lat*Math.PI/180)),lat+y*s/m],rect=(w,b,e,n)=>[[xy(w,b),xy(e,b),xy(e,n),xy(w,n),xy(w,b)]],point=(x,y,props)=>f('Point',xy(x,y),props),
 local=[[-180,0],[-120,0],[-60,0],[0,0],[60,0],[120,0],[180,0],[-60,60],[0,60],[60,60],[-120,-60],[-60,-60],[0,-60],[60,-60],[90,-30],[-140,150],[-80,150],[-20,150]],
 pts=local.map(p=>xy(...p)),pairs=[[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[2,7],[7,8],[8,9],[9,4],[1,10],[10,11],[11,12],[12,13],[13,14],[14,5],[15,16],[16,17]],
 shape=variant%4,outer=rect(-160,-90,160,190),hole=rect(-19-variant*.15,-28,19+variant*.15,28),
 aoi=shape===0?f('Polygon',[...outer,...hole]):shape===1?f('MultiPolygon',[rect(-160,-90,-25,190),rect(25,-90,160,190)]):shape===2?f('Polygon',[[xy(-160,-90),xy(160,-90),xy(160,190),xy(-160,190),xy(-160,90),xy(-35,90),xy(-35,35),xy(35,35),xy(35,-35),xy(-160,-35),xy(-160,-90)]]):f('Polygon',outer),
 elevated=variant%5===4,grade=elevated?{layer:1,bridge:'yes'}:{},
 homes=[{p:xy(-120,0),g:point(-120,0).geometry},{p:xy(-60,-6),g:f('Polygon',rect(-64,-10,-56,-2)).geometry},{p:xy(60,0),g:point(60,0).geometry},{p:xy(-60,-60),g:f('MultiPolygon',[rect(-64,-64,-56,-56),rect(-120.3,-.3,-119.7,.3)]).geometry},{p:xy(-140,150),g:point(-140,150).geometry,props:grade}],
 pops=[2+variant%3,5,11,17,7],sites=[{p:pts[5],node:5},{p:pts[16],node:16,props:grade},{p:pts[10],node:10}],
 caps=[9+variant%5,25+ai,18+variant%4],occ=[variant%3,2,1],blocks=[],blockKind=variant%8;
 if(blockKind===1)blocks.push(f('LineString',[xy(-30,54),xy(-30,66)]));
 if(blockKind===2)blocks.push(f('Polygon',rect(-34,-64,-26,-56)));
 if(blockKind===3)blocks.push(f('MultiLineString',[[xy(-64,-3),xy(-56,-3)],[xy(220,210),xy(230,220)]]));
 if(blockKind===4)blocks.push(f('MultiPolygon',[rect(86,-4,94,4),rect(230,210,240,220)]));
 if(blockKind===5)blocks.push(point(-90,-60));
 if(blockKind===6)blocks.push(f('Polygon',[...rect(-250,-120,250,240),...rect(-200,-100,200,200)]));
 if(blockKind===7)blocks.push(f('LineString',[xy(210,-120),xy(210,240)]));
 const floods=[f('Polygon',rect(-120.6,-.6,-119.4,.6)),f('Polygon',rect(-56.4,-5.6,-55.6,-4.4)),f('Polygon',rect(59.4,-.6,60.6,.6)),f('Polygon',rect(-140.6,149.4,-139.4,150.6))];
 // Later wet patch on a unique lower/upper route exercises reentry metrics.
 if(variant%3===0)floods.push(f('Polygon',rect(-10,-64,10,-56)));
 if(variant%3===1)floods.push(f('Polygon',rect(-10,56,10,64)));
 const eligible=variant%5===0?null:variant%5===1?fc([f('Polygon',rect(-160,-90,160,190))]):variant%5===2?fc([f('MultiPolygon',[rect(119,-1,121,1),rect(-81,149,-79,151)])]):variant%5===3?fc([f('Polygon',[...rect(-160,-90,160,190),...rect(-125,-65,-115,-55)])]):fc([f('Polygon',rect(-120,-61,-119,-59)),f('MultiPolygon',[rect(119,-1,121,1),rect(-81,149,-79,151)])]);
 const data={aoi:fc([aoi]),roads:fc(pairs.map(([a,b],j)=>f('LineString',[pts[a],pts[b]],{highway:'footway',foot:'yes',...(a>=15&&elevated?grade:{}),osm_node_ids:['n'+a,'n'+b]}))),buildings:fc(homes.map((h,i)=>({...f(h.g.type,h.g.coordinates,{id:'home'+i,population:pops[i],...(h.props||{})})})).concat([point(120,120,{id:'dry-decoy',population:999999}),point(-120,0,{id:'vacant',population:0})])),flood:fc(floods),blocks:fc(blocks),destinations:fc(sites.map((d,i)=>f('Point',d.p,{name:'site'+i,capacity:caps[i],occupancy:occ[i],...(d.props||{})}))) };if(eligible)data.eligible=eligible;
 const options={mode:'manual',allBuildings:false,pointObjective:'balanced',destinationPriority:'coverage',enforceCapacity:true,speed:.7+(variant%5)*.15,minutes:(90+(variant%6)*75)/60,margin:0,snapMax:12*s,floodPenalty:1,excludeFlood:variant%4===3};
 cases.push({id:city+'-recorte-'+variant,city,variant,shape,blockKind,elevated,data,options,requests:homes.map((h,i)=>({p:h.p,props:h.props||{},i})),sites:sites.map((d,i)=>({...d,props:d.props||{},i})),projection:{lon,lat,m},scale:s});
}
const oracle=String.raw`
import json,sys,math,itertools
from shapely.geometry import shape,Point,LineString,Polygon
from shapely.ops import transform,unary_union
from pyproj import Geod
cases=json.load(sys.stdin);earth=Geod(a=6371000,b=6371000);results=[]
for c in cases:
 o=c['options'];origin=c['projection'];lon=origin['lon'];lat=origin['lat'];m=origin['m']
 def metric(x,y,z=None):return ((x-lon)*m*math.cos(math.radians(lat)),(y-lat)*m)
 def length(a,b):return earth.inv(*a,*b)[2]
 aois=[shape(f['geometry'])for f in c['data']['aoi']['features']];aoi=unary_union(aois)
 def polyparts(g):return [g]if g.geom_type=='Polygon'else list(g.geoms)
 def in_area(p):
  point=Point(p)
  return any(Polygon(poly.exterior).covers(point) and not any(Polygon(h).covers(point)for h in poly.interiors)for geom in aois for poly in polyparts(geom))
 def inside(p,layer):
  return any(Polygon(poly.exterior).covers(Point(p))and not any(Polygon(h).covers(Point(p))for h in poly.interiors)for f in layer['features']for poly in polyparts(shape(f['geometry'])))
 wet=unary_union([shape(f['geometry'])for f in c['data']['flood']['features']]);blocks=[shape(f['geometry'])for f in c['data']['blocks']['features']];mb=[transform(metric,b)for b in blocks]
 def blocked(a,b):
  line=LineString([a,b]);local=transform(metric,line)
  return any(local.distance(q)<=15 if q.geom_type=='Point'else line.intersects(r)for r,q in zip(blocks,mb))
 def access(a,b):
  line=LineString([a,b]) if a!=b else Point(a)
  return in_area(a)and in_area(b)and aoi.covers(line)and not blocked(a,b)and (not o['excludeFlood']or not wet.intersects(line))
 def grade(p):return (str(p.get('layer',0)),bool(p.get('bridge')and p['bridge']!='no'))
 edges=[]
 for i,f in enumerate(c['data']['roads']['features']):
  p=f['properties'];a,b=f['geometry']['coordinates'];line=LineString([a,b]);g=line.intersection(aoi)
  parts=[g]if g.geom_type=='LineString'else [x for x in getattr(g,'geoms',[])if x.geom_type=='LineString']
  for k,part in enumerate(parts):
   coords=list(part.coords)
   if len(coords)<2 or part.length<1e-14:continue
   x,y=list(coords[0]),list(coords[-1]);ta=line.project(Point(x),normalized=True);tb=line.project(Point(y),normalized=True)
   if ta>tb:x,y,ta,tb=y,x,tb,ta
   ka='id:'+str(p['osm_node_ids'][0])if ta<1e-8 else 'clip:'+str(i)+':'+str(ta)
   kb='id:'+str(p['osm_node_ids'][1])if tb>1-1e-8 else 'clip:'+str(i)+':'+str(tb)
   edges.append({'a':x,'b':y,'ka':ka,'kb':kb,'grade':grade(p),'cuts':[],'idx':len(edges)})
 required=[i for i,h in enumerate(c['requests']) if in_area(h['p'])and wet.intersects(shape(c['data']['buildings']['features'][i]['geometry']))]
 requests=[('home'+str(i),c['requests'][i])for i in required]+[('site'+str(i),s)for i,s in enumerate(c['sites'])];snaps={}
 # Axis-aligned off-road requests avoid ambiguity between local metric and
 # geographic orthogonal projection; the final lengths use geodesic PROJ.
 for key,h in requests:
  p=h['p'];best=None
  for e in edges:
   if grade(h['props'])!=e['grade']:continue
   line=LineString([metric(*e['a']),metric(*e['b'])]);point=Point(metric(*p));t=line.project(point,normalized=True);q=[e['a'][j]+t*(e['b'][j]-e['a'][j])for j in [0,1]];d=length(p,q)
   if d>o['snapMax']+1e-6 or not access(p,q):continue
   if best is None or d<best['distance']-1e-7:best={'edge':e,'t':t,'q':q,'distance':d}
  if best is None:continue
  e=best['edge'];t=best['t'];node=e['ka']if t<1e-8 else e['kb']if t>1-1e-8 else 'projection:'+str(e['idx'])+':'+str(round(t,10))
  best['node']=node;snaps[key]=best;e['cuts'].append((t,node,best['q']))
 adjacency={};coords={};usable=[]
 for e in edges:
  cuts=[(0,e['ka'],e['a']),(1,e['kb'],e['b'])]+e['cuts'];cuts.sort();unique=[]
  for item in cuts:
   if not unique or abs(item[0]-unique[-1][0])>1e-9:unique.append(item)
  for (_,a,p),(_,b,q)in zip(unique,unique[1:]):
   if a==b or not access(p,q):continue
   dist=length(p,q);adjacency.setdefault(a,[]).append((b,dist));adjacency.setdefault(b,[]).append((a,dist));coords[a]=p;coords[b]=q;usable.append(LineString([p,q]))
 nodes=list(adjacency);ix={n:i for i,n in enumerate(nodes)};n=len(nodes);d=[[0 if i==j else math.inf for j in range(n)]for i in range(n)]
 for a,rows in adjacency.items():
  for b,v in rows:d[ix[a]][ix[b]]=min(d[ix[a]][ix[b]],v)
 for k in range(n):
  for i in range(n):
   for j in range(n):d[i][j]=min(d[i][j],d[i][k]+d[k][j])
 safe=[]
 for i,site in enumerate(c['sites']):
  p=site['p'];key='site'+str(i);s=snaps.get(key)
  if not s or s['node']not in ix or not in_area(p)or wet.intersects(Point(p)):continue
  if any(transform(metric,Point(p)).distance(b)<15 for b in mb):continue
  if 'eligible'in c['data']and not inside(p,c['data']['eligible']):continue
  safe.append(i)
 times=[]
 for i,h in enumerate(c['requests']):
  sh=snaps.get('home'+str(i));row=[]
  for j,site in enumerate(c['sites']):
   ss=snaps.get('site'+str(j));value=math.inf
   if i in required and j in safe and sh and ss and sh['node']in ix and ss['node']in ix:value=(sh['distance']+d[ix[sh['node']]][ix[ss['node']]]+ss['distance'])/o['speed']
   row.append(value)
  times.append(row)
 populations=[f['properties']['population']for f in c['data']['buildings']['features'][:5]];capacity=[f['properties']['capacity']-f['properties']['occupancy']for f in c['data']['destinations']['features']];best={'people':0,'total':0}
 def enum(k,people,total):
  global best
  if k==len(required):
   if people>best['people']or people==best['people']and total<best['total']:best={'people':people,'total':total}
   return
  i=required[k];enum(k+1,people,total)
  for j in safe:
   if capacity[j]>=populations[i]and times[i][j]<=o['minutes']*60+1e-7:
    capacity[j]-=populations[i];enum(k+1,people+populations[i],total+populations[i]*times[i][j]);capacity[j]+=populations[i]
 enum(0,0,0)
 results.append({'id':c['id'],'required':required,'best':best,'safe':safe,'times':[[None if not math.isfinite(v)else v for v in row]for row in times],'nodes':n})
print(json.dumps(results,allow_nan=False))
`;
fs.writeFileSync(path.join(out,'recortes_inputs.json'),JSON.stringify(cases));const expected=JSON.parse(CP.execFileSync(process.env.REV35_PYTHON||'python',['-c',oracle],{input:JSON.stringify(cases),env:{...process.env,PYTHONPATH:process.env.REV35_GIS_PYTHONPATH||'/workspace/scratch/cidades_24/pydeps'},maxBuffer:40*1024*1024}));
const details=[],failures=[],routes=[];
for(let ci=0;ci<cases.length;ci++){
 const c=cases[ci],ref=expected[ci];let result;
 try{
  result=E.plan(c.data,c.options);const r=result;
  for(let i=0;i<c.requests.length;i++)A(E.distance(r.buildings[i].p,c.requests[i].p)<.01,'declared analytic centre must agree');
  A.deepEqual(r.buildings.map((b,i)=>b.required?i:null).filter(i=>i!==null),ref.required,'AOI and footprint intersection demand differs');
  A.equal(r.summary.served,ref.best.people,'served differs from independent allocation');
  if(ref.best.people)A(Math.abs(r.summary.meanWalkSeconds*ref.best.people-ref.best.total)<.01,'weighted walking differs from independent allocation');
  const seen=new Set();let people=0,weighted=0;
  for(const [di,d]of r.destinations.entries()){
   const j=Number(d.name.slice(4));let used=0;
   for(const i of d.assigned){A(!seen.has(i));seen.add(i);A(ref.required.includes(i));A(ref.safe.includes(j));const b=r.buildings[i],t=ref.times[i][j];A(t!==null);A(Math.abs(b.seconds-t)<.002,'individual duration differs');A(b.seconds<=c.options.minutes*60+1e-7);A.equal(b.destination,di);used+=b.people;people+=b.people;weighted+=b.people*b.seconds;
    routes.push({id:c.id,index:i,path:E.route(r,i),seconds:b.seconds,intersects:b.intersectsFlood,reenters:b.reentersFlood,wetMeters:b.wetMeters});
   }
   A.equal(d.used,used);A(used+d.occupancy<=d.capacity);
  }
  A.equal(people,r.summary.served);if(people)A(Math.abs(weighted/people-r.summary.meanWalkSeconds)<1e-8);A.equal(r.buildings[5].destination,undefined);A.equal(r.buildings[6].destination,undefined);
  details.push({id:c.id,passed:true,shape:c.shape,blocks:c.blockKind,excludeFlood:c.options.excludeFlood,expected:ref.best,actual:{people:r.summary.served,mean:r.summary.meanWalkSeconds,sites:r.destinations.length},manualBlockedEdges:r.summary.manualBlockedEdges});
 }catch(error){failures.push({id:c.id,error:error.stack,input:c,oracle:ref,result:result?{summary:result.summary,buildings:result.buildings,destinations:result.destinations.map(d=>({p:d.p,name:d.name,node:d.node,assigned:d.assigned}))}:null});details.push({id:c.id,passed:false,error:error.message});}
}
fs.writeFileSync(path.join(out,'recortes_routes.json'),JSON.stringify(routes));
const geometryAudit=JSON.parse(CP.execFileSync(process.env.REV35_PYTHON||'python',[path.join(__dirname,'helpers/rev35_route_geometry.py'),path.join(out,'recortes_inputs.json'),path.join(out,'recortes_routes.json')],{env:{...process.env,PYTHONPATH:process.env.REV35_GIS_PYTHONPATH||'/workspace/scratch/cidades_24/pydeps'},maxBuffer:20*1024*1024}));
fs.writeFileSync(path.join(out,'geometry-audit.json'),JSON.stringify(geometryAudit,null,2));
for(const row of geometryAudit.rows.filter(r=>!r.passed))if(!failures.some(f=>f.id===row.id)){
 failures.push({id:row.id,error:row.error,geometryAudit:row,input:cases.find(c=>c.id===row.id)});
 const detail=details.find(c=>c.id===row.id);if(detail){detail.passed=false;detail.error=row.error;}
}
const failedIds=new Set(failures.map(f=>f.id));
const report={scenarios:cases.length,passed:cases.length-failedIds.size,failed:failedIds.size,geometryAudit:{routes:geometryAudit.routes,passed:geometryAudit.passed,failed:geometryAudit.failed,reenteringRoutes:geometryAudit.reenteringRoutes},synthetic:true,description:'Lake-detour transect, clipped AOIs and isolated island: independent GEOS clipping/access/demand, PROJ lengths, Floyd and full household allocation. Six coordinate anchors are synthetic, not acquisitions.',details,failures};fs.writeFileSync(path.join(out,'recortes_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,details:undefined,failures:failures.map(({input,oracle,result,...x})=>x)},null,2));if(failures.length)process.exitCode=1;
