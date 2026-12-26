const fs=require('node:fs'),path=require('node:path'),O=require('../assets/js/cenario_osm.js');
const out=process.argv[2]||'/workspace/scratch/revisao_31/hidro',bbox=[7.595,50.385,7.625,50.405],queries={main:O.consulta(bbox,bbox),river:O.consultaRios(bbox),parts:O.consultaPartes(bbox,bbox)[0]};
fs.mkdirSync(out,{recursive:true});
const failures=[];for(const [key,value]of Object.entries(queries))for(const [index,q]of [value].flat().entries()){
 if(!/relation\["type"="multipolygon"\]\["natural"="water"\]\["water"~"\^\(river\|canal\)\$"\]/.test(q))failures.push({key,index,error:'River water multipolygon absent from acquisition'});
 if(!/relation\["type"="multipolygon"\]\["waterway"="riverbank"\]/.test(q))failures.push({key,index,error:'Riverbank multipolygon absent from acquisition'});
}
for(const [key,q] of Object.entries(queries)){
 const riverTail=q.slice(q.lastIndexOf('(way[\"waterway\"'));
 const expectedBox='(50.385000,7.595000,50.405000,7.625000)';
 const relationClauses=riverTail.match(/relation[^;]+;/g)||[];
 if(relationClauses.length!==2||relationClauses.some(c=>!c.includes('[\"type\"=\"multipolygon\"]')||!c.endsWith(expectedBox+';')))failures.push({key,error:'Relation acquisition must be restricted to two multipolygon selectors with exact requested bbox'});
 if(!riverTail.includes('out tags geom'+expectedBox+';')||!riverTail.endsWith('out body geom'+expectedBox+';'))failures.push({key,error:'Ways need tags geom and relations need body geom with same requested bbox'});
 if(/(?:>>|>;|<;|\[\"type\"=\"waterway\"\])/.test(riverTail))failures.push({key,error:'Unbounded recursion or entire-waterway acquisition forbidden'});
}
const snapshot=path.join(out,'relation-11801435-full.json'),rawPath=fs.existsSync(snapshot)?snapshot:path.join(__dirname,'fixtures/rev31_river_11801435.json');let realEvidence;
if(!fs.existsSync(rawPath))failures.push({error:'Real OSM fixture absent: hydrology proof must not silently skip'});
if(fs.existsSync(rawPath)){
 const raw=JSON.parse(fs.readFileSync(rawPath)),nodes=new Map(raw.elements.filter(x=>x.type==='node').map(x=>[x.id,{lon:x.lon,lat:x.lat}])),ways=new Map(raw.elements.filter(x=>x.type==='way').map(x=>[x.id,{...x,geometry:x.nodes.map(n=>nodes.get(n))}])),r=raw.elements.find(x=>x.type==='relation'&&x.id===11801435),relation={...r,members:r.members.map(m=>({...m,geometry:ways.get(m.ref)?.geometry}))},isRiver=t=>/^(river|stream|canal|riverbank)$/.test(t?.waterway||'')||t?.natural==='water'&&/^(river|canal)$/.test(t.water||''),selected=[...ways.values()].filter(x=>isRiver(x.tags)),before=O.mascaraRios({elements:selected},bbox,150,150),after=O.mascaraRios({elements:[...selected,relation]},bbox,150,150);
 const inside=p=>p.lon>=bbox[0]&&p.lon<=bbox[2]&&p.lat>=bbox[1]&&p.lat<=bbox[3],clip=g=>g.map((p,i)=>inside(p)||g[i-1]&&inside(g[i-1])||g[i+1]&&inside(g[i+1])?p:null),clipped={...relation,members:relation.members.map(m=>({...m,geometry:clip(m.geometry)}))},bounded=O.mascaraRios({elements:[...selected,clipped]},bbox,150,150);
 realEvidence={source:'https://www.openstreetmap.org/api/0.6/relation/11801435/full.json',snapshotPath:rawPath,capturedElements:raw.elements.length,relationId:r.id,tags:r.tags,members:r.members.length,outer:r.members.filter(m=>m.role==='outer').length,inner:r.members.filter(m=>m.role==='inner').length,memberWaysQualifyingWaysOnlyQuery:selected.length,bbox,width:150,height:150,waysOnlyMemberDrainageCells:before.celulas,fullRelationDrainageCells:after.celulas,bboxClippedRelationDrainageCells:bounded.celulas,note:'Comparison restricted to actual members of relation 11801435; excludes independent Rhine centreline acquired by normal query. Clipping retains one adjacent outside point as Overpass out geom does.'};
 fs.writeFileSync(path.join(out,'real-river-relation-geometry.json'),JSON.stringify({elements:[relation]}));
}
const report={queries,queryVariantCount:3,failures,realEvidence};fs.writeFileSync(path.join(out,'relation-query-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(failures.length)process.exitCode=1;
