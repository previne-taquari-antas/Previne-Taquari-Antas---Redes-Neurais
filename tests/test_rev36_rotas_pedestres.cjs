// R36: explicit pedestrian directions versus vehicle-only one-way tags.
// Independent directed Floyd + complete household allocation + route-segment audit.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('../assets/js/cenario_engine.js'),O=require('../assets/js/cenario_osm.js');
const out=process.argv[2]||'/workspace/scratch/revisao_36/rotas';fs.mkdirSync(out,{recursive:true});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const normalize=p=>Object.fromEntries(Object.entries(p||{}).map(([k,v])=>[k.trim().toLowerCase(),typeof v==='string'?v.trim().toLowerCase():v]));
const metres=(a,b)=>{const q=Math.PI/180,h=Math.sin((b[1]-a[1])*q/2)**2+Math.cos(a[1]*q)*Math.cos(b[1]*q)*Math.sin((b[0]-a[0])*q/2)**2;return 12742000*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));};
function permitted(value,o){if(['no','use_sidepath'].includes(value))return false;if(value==='private')return !!o.allowPrivateAccess;if(['customers','destination','permit','delivery','agricultural','forestry'].includes(value))return !!o.allowRestrictedAccess;return true;}
function allowed(props,o,forward){const p=normalize(props),specific=p[forward?'foot:forward':'foot:backward'],v=specific||p.foot||p.access||'yes',one=p['oneway:foot'];if(!permitted(v,o))return false;if(['yes','true','1'].includes(one)&&!forward||one==='-1'&&forward)return false;return p.highway!=='cycleway'||['yes','designated','permissive','official'].includes(specific||p.foot);}
function blockedNode(props,o){const p=normalize(props);return !permitted(p.foot||p.access||'yes',o)||p.locked==='yes'||p.barrier&&!['no','entrance','bollard','cycle_barrier','kerb','cattle_grid'].includes(p.barrier)&&!p.foot&&!p.access;}
const anchors=[['muscat',58.405,23.588],['valdivia',-73.245,-39.815],['turku',22.267,60.451],['marrakech',-7.982,31.629],['kota_kinabalu',116.073,5.98],['anchorage',-149.9,61.218]],
 local=[[0,0],[40,0],[100,0],[0,60],[100,60],[40,-45],[100,-45]],pairs=[[0,1],[1,2],[0,3],[3,4],[4,2],[1,5],[5,6],[6,2],[1,4]],homes=[1,5,3,6],sites=[0,2,4],cases=[],failures=[];
for(const [anchor,[city,lon,lat]]of anchors.entries())for(let variant=0;variant<16;variant++){
 const rad=Math.PI/180,m=6371000*rad,scale=.8+variant*.025,xy=local.map(([x,y])=>[lon+x*scale/(m*Math.cos(lat*rad)),lat+y*scale/m]),
   o={mode:'manual',allBuildings:true,destinationPriority:'coverage',pointObjective:'balanced',enforceCapacity:true,speed:.65+.15*((variant+anchor)%5),minutes:1.2+.6*((variant+2*anchor)%5),margin:0,snapMax:0,floodPenalty:1,allowPrivateAccess:variant===11||variant===15&&anchor%2===1,allowRestrictedAccess:variant===12||variant===15&&anchor%2===0},
   props=pairs.map(()=>({highway:'footway',foot:'yes'})),tags=local.map(()=>({}));
 let explicitDirection=false;
 const set=(edge,p)=>Object.assign(props[edge],p);
 if(variant===1){set(0,{oneway:'yes'});set(1,{oneway:'-1'});set(8,{'oneway:bicycle':'yes',junction:'roundabout',access:'delivery'});}
 if(variant===2){explicitDirection=true;set(0,{'oneway:foot':'yes'});set(1,{'oneway:foot':'yes'});}
 if(variant===3){explicitDirection=true;set(0,{'oneway:foot':'-1'});set(1,{'oneway:foot':'-1'});}
 if(variant===4){explicitDirection=true;set(0,{'oneway:foot':'no'});set(8,{'oneway:foot':'0',oneway:'yes'});}
 if(variant===5){explicitDirection=true;set(0,{'foot:forward':'no'});set(6,{'foot:forward':'no'});}
 if(variant===6){explicitDirection=true;set(1,{'foot:backward':'no'});set(4,{'foot:backward':'no'});}
 if(variant===7){explicitDirection=true;set(0,{'foot:forward':'private'});set(8,{'foot:backward':'no'});}
 if(variant===8){explicitDirection=true;set(1,{'foot:backward':'delivery'});set(6,{'foot:forward':'no'});}
 if(variant===9){explicitDirection=true;set(0,{'foot:forward':'yes','foot:backward':'no',access:'delivery'});set(4,{'oneway:foot':'1'});}
 if(variant===10){explicitDirection=true;set(0,{'foot:forward':'no','foot:backward':'no'});set(1,{'oneway:foot':'true'});}
 if(variant===11){explicitDirection=true;set(0,{'foot:forward':'private','foot:backward':'no'});set(8,{'oneway:foot':'-1',highway:'cycleway',foot:'','foot:backward':'designated'});}
 if(variant===12){explicitDirection=true;set(1,{'foot:backward':'permit','foot:forward':'no'});set(6,{'oneway:foot':'false'});set(8,{highway:'cycleway',foot:'','foot:forward':'yes','foot:backward':''});}
 if(variant===13)tags[1]={barrier:'gate',locked:'yes',foot:'yes'};
 if(variant===14){set(0,{highway:'cycleway',foot:'designated',oneway:'yes'});set(1,{foot:'use_sidepath'});tags[4]={barrier:'bollard'};}
 if(variant===15){set(0,{access:'private',foot:''});set(1,{access:'delivery',foot:''});set(8,{access:'no',foot:'permissive'});tags[5]={barrier:'gate',access:'destination'};}
 const uppercase=anchor%2===1,rawProps=props.map(p=>uppercase?Object.fromEntries(Object.entries(p).map(([k,v])=>[k.toUpperCase(),typeof v==='string'?v.toUpperCase():v])):p),
 pops=[1+(variant+anchor)%4,2+(variant%3),1+(anchor%3),3],capacity=[4+anchor%3,7+(variant%4),5+(variant%2)],occupancy=[anchor%2,variant%2,0],
 data={roads:fc(pairs.map(([a,b],i)=>f('LineString',[xy[a],xy[b]],{...rawProps[i],osm_node_ids:['node'+a,'node'+b],osm_node_tags:[tags[a],tags[b]]}))),buildings:fc(homes.map((n,i)=>f('Point',xy[n],{population:pops[i],id:'family'+i}))),destinations:fc(sites.map((n,i)=>f('Point',xy[n],{name:'site'+i,capacity:capacity[i],occupancy:occupancy[i]})))},
 d=Array.from({length:xy.length},(_,a)=>Array.from({length:xy.length},(_,b)=>a===b?0:Infinity)),closed=new Set();
 for(const [i,[a,b]]of pairs.entries())if(allowed(props[i],o,true)||allowed(props[i],o,false)){if(blockedNode(tags[a],o))closed.add(a);if(blockedNode(tags[b],o))closed.add(b);}
 for(const [i,[a,b]]of pairs.entries())if(!closed.has(a)&&!closed.has(b)){const w=metres(xy[a],xy[b])/o.speed;if(allowed(props[i],o,true))d[a][b]=w;if(allowed(props[i],o,false))d[b][a]=w;}
 for(let k=0;k<xy.length;k++)for(let a=0;a<xy.length;a++)for(let b=0;b<xy.length;b++)d[a][b]=Math.min(d[a][b],d[a][k]+d[k][b]);
 const times=homes.map(h=>sites.map(s=>d[h][s])),rooms=capacity.map((n,i)=>n-occupancy[i]);let expected={people:0,total:0};
 function enumerate(i,people,total){if(i===homes.length){if(people>expected.people||people===expected.people&&total<expected.total)expected={people,total};return;}enumerate(i+1,people,total);for(let j=0;j<sites.length;j++)if(rooms[j]>=pops[i]&&times[i][j]<=o.minutes*60+1e-8){rooms[j]-=pops[i];enumerate(i+1,people+pops[i],total+pops[i]*times[i][j]);rooms[j]+=pops[i];}}
 enumerate(0,0,0);let actual,error,unsupported=false;
 try{
  const r=E.plan(data,o);
  if(r){actual={people:r.summary.served,total:r.summary.served*(r.summary.meanWalkSeconds||0),routes:0};A.equal(actual.people,expected.people,'maximum coverage differs from directed oracle');A(Math.abs(actual.total-expected.total)<.01,'weighted walking time differs from directed allocation');
   const position=p=>[(p[0]-lon)*m*Math.cos(lat*rad),(p[1]-lat)*m],on=(p,a,b)=>{const [x,y]=position(p),[ax,ay]=position(a),[bx,by]=position(b),vx=bx-ax,vy=by-ay,t=((x-ax)*vx+(y-ay)*vy)/(vx*vx+vy*vy);return {t,on:t>=-1e-7&&t<=1+1e-7&&Math.hypot(x-ax-t*vx,y-ay-t*vy)<.001};};
   for(const [i,b]of r.buildings.entries())if(b.destination!=null){actual.routes++;const j=Number(r.destinations[b.destination].name.slice(4));A(Math.abs(b.seconds-times[i][j])<.001);const route=E.route(r,i);let seconds=0;for(let k=1;k<route.length;k++){if(metres(route[k-1],route[k])<1e-5)continue;seconds+=metres(route[k-1],route[k])/o.speed;const valid=pairs.some(([a,b],j)=>{if(closed.has(a)||closed.has(b))return false;const x=on(route[k-1],xy[a],xy[b]),y=on(route[k],xy[a],xy[b]);return x.on&&y.on&&allowed(props[j],o,y.t>=x.t);});A(valid,'exported segment traverses unavailable road or forbidden pedestrian direction');}A(Math.abs(seconds-b.seconds)<.001);}
  }
 }catch(e){error=e.message;failures.push({id:city+'-'+variant,explicitDirection,error,expected,actual,data,options:o});}
 cases.push({id:city+'-'+variant,city,variant,uppercase,explicitDirection,expected,actual,unsupported,passed:!error,error});
}
const conversionChecks=[];
for(const [i,tag]of [{'oneway:foot':'yes'},{'oneway:foot':'-1'},{'foot:forward':'no'},{'foot:backward':'private'},{oneway:'yes','oneway:bicycle':'-1'},{'access:conditional':'no @ (22:00-06:00)',seasonal:'yes'}].entries()){
 const tags={highway:'footway',foot:'yes',...tag},raw={elements:[{type:'way',id:i+1,nodes:[1,2],tags,geometry:[{lon:0,lat:0},{lon:.001,lat:0}]}]};let error;try{const converted=O.converte(raw).roads.features[0];for(const [k,v]of Object.entries(tags))A.equal(converted.properties[k],v);}catch(e){error=e.message;}conversionChecks.push({tags,passed:!error,error});
}
const validationChecks=[];
for(const value of ['alternating','reversible','reverse','sometimes',{},[]]){let error;try{const a=[-51,-29],b=[-50.999,-29],data={roads:fc([f('LineString',[a,b],{highway:'footway',foot:'yes','oneway:foot':value})]),buildings:fc([f('Point',a,{population:3})]),destinations:fc([f('Point',b,{capacity:3,occupancy:0})])};A.throws(()=>E.plan(data,{mode:'manual',allBuildings:true,destinationPriority:'coverage',enforceCapacity:true,speed:1,minutes:20,margin:0,snapMax:0}),/oneway:foot|[Ss]entido/);}catch(e){error=e.message;}validationChecks.push({value,passed:!error,error});}
const permissionChecks=[];
for(const [name,tags,o,expectedServed,reverse]of [
 ['delivery-default',{access:'delivery'},{},0,true],
 ['delivery-operator-policy',{access:'delivery'},{allowRestrictedAccess:true},3,true],
 ['foot-overrides-delivery',{access:'delivery',foot:'yes'},{},3,true],
 ['directional-delivery',{foot:'yes','foot:backward':'delivery'},{},0,true],
 ['directional-foot-overrides-delivery',{access:'delivery','foot:forward':'yes'},{},3,false],
 ['delivery-private-control',{access:'private'},{allowRestrictedAccess:true},0,true],
]){let error,actual;try{const a=[-51,-29],b=[-50.999,-29],data={roads:fc([f('LineString',[a,b],{highway:'footway',...tags})]),buildings:fc([f('Point',reverse?b:a,{population:3})]),destinations:fc([f('Point',reverse?a:b,{capacity:3,occupancy:0})])};try{actual=E.plan(data,{mode:'manual',allBuildings:true,destinationPriority:'coverage',enforceCapacity:true,speed:1,minutes:20,margin:0,snapMax:0,...o}).summary.served;}catch(e){if(expectedServed===0&&/Nenhuma via utilizável/.test(e.message))actual=0;else throw e;}A.equal(actual,expectedServed);}catch(e){error=e.message;}permissionChecks.push({name,tags,options:o,expectedServed,actual,passed:!error,error});}
const report={review:36,permissionChecks,validationChecks,scenarios:cases.length,passed:cases.filter(c=>c.passed).length,failed:cases.filter(c=>!c.passed).length,exactRouted:cases.filter(c=>c.passed&&!c.unsupported).length,explicitUnsupported:cases.filter(c=>c.passed&&c.unsupported).length,description:'96 new explicit pedestrian-direction/permission scenarios across 6 synthetic anchors; directed Floyd, exhaustive household allocation and independent segment orientation audit. Known pedestrian restrictions must route according to the directed oracle. Unknown oneway:foot values have explicit rejection checks.',conversionChecks,conditionalScope:'Conditional/seasonal values are preserved only; no time-dependent passability is inferred or certified.',cases,failures};
fs.writeFileSync(path.join(out,'pedestres_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({scenarios:report.scenarios,passed:report.passed,failed:report.failed,exactRouted:report.exactRouted,explicitUnsupported:report.explicitUnsupported,conversionPassed:conversionChecks.filter(c=>c.passed).length,validationPassed:validationChecks.filter(c=>c.passed).length,permissionPassed:permissionChecks.filter(c=>c.passed).length,failures:failures.map(({data,options,...e})=>e)},null,2));if(report.failed||conversionChecks.some(c=>!c.passed)||validationChecks.some(c=>!c.passed)||permissionChecks.some(c=>!c.passed))process.exitCode=1;
