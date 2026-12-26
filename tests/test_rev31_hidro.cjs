// Independent analytical hydrology/AOI experiments. No real flood calibration.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const T=require('../assets/js/cenario_terreno.js'),O=require('../assets/js/cenario_osm.js');
const out=process.argv[2]||'/workspace/scratch/revisao_31/hidro';fs.mkdirSync(out,{recursive:true});
const cities=[['Niederwerth',7.615,50.399],['Chau Doc',105.122,10.708],['Winnipeg',-97.14,49.89],['Iquitos',-73.245,-3.75],['Beira',34.84,-19.84],['Dhaka',90.407,23.71]];
let seed=310731;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const groups={},failures=[];function check(group,id,fn){groups[group]??={cases:0,passed:0,failed:0};groups[group].cases++;try{fn();groups[group].passed++;}catch(e){groups[group].failed++;if(failures.filter(f=>f.group===group).length<8)failures.push({group,id,error:e.message});}}
function inRing(p,r){let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
function edgeDistance(p,r){let best=Infinity;const c=Math.cos(p[1]*Math.PI/180);for(let i=1;i<r.length;i++){const a=r[i-1],b=r[i],vx=(b[0]-a[0])*c,vy=b[1]-a[1],px=(p[0]-a[0])*c,py=p[1]-a[1],u=Math.max(0,Math.min(1,(px*vx+py*vy)/(vx*vx+vy*vy)));best=Math.min(best,Math.hypot(px-u*vx,py-u*vy)*111195);}return best;}
const fc=features=>({type:'FeatureCollection',features}),poly=coordinates=>({type:'Feature',properties:{},geometry:{type:'Polygon',coordinates}});
for(let i=0;i<600;i++)check('independent_cell_center_aoi_oracle',i,()=>{
 const [name,lon,lat]=cities[i%cities.length],width=17+i%29,height=19+i%31,dx=.001+rand()*.025,dy=.001+rand()*.025,bbox=[lon-dx/2,lat-dy/2,lon+dx/2,lat+dy/2],
 p=(x,y)=>[bbox[0]+x*dx,bbox[1]+y*dy],theta=rand()*Math.PI,
 ring=(cx,cy,rx,ry)=>{const r=[];for(let k=0;k<7;k++){const t=theta+k/6*Math.PI*2;r.push(p(cx+rx*Math.cos(t),cy+ry*Math.sin(t)));}r[r.length-1]=r[0];return r;},
 outer=ring(.48,.51,.63,.48),hole=ring(.48,.51,.12,.15),second=ring(.82,.62,.18,.2),area=fc([poly([outer,hole]),poly([second])]),mask=T.areaMask(width,height,bbox,area);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const q=p((x+.5)/width,1-(y+.5)/height),expected=(inRing(q,outer)&&!inRing(q,hole))||inRing(q,second);if(Math.min(...[outer,hole,second].map(r=>edgeDistance(q,r)))<.011)continue;A.equal(mask[y*width+x],Number(expected),JSON.stringify({name,x,y,bbox}));}
});
for(let i=0;i<500;i++)check('analytic_planar_hand_and_level_monotonicity',i,()=>{
 const [name,lon,lat]=cities[i%cities.length],w=9+i%19,h=11+i%13,bbox=[lon-.005,lat-.005,lon+.005,lat+.005],base=-30+rand()*300,rise=.5+rand()*20,values=Array.from({length:w*h},(_,k)=>base+(k%w)*rise),rivers=Uint8Array.from(values,(_,k)=>Number(k%w===0)),level=rand()*rise*(w-1),
 low=T.hand(values,w,h,400,1e20,level,bbox,rivers),high=T.hand(values,w,h,400,1e20,level+rise,bbox,rivers),shift=T.hand(values.map(v=>v+987.125),w,h,400,1e20,level,bbox,rivers);
 A.deepEqual(shift.coverage.classes,low.coverage.classes);A.equal(low.metadata.unresolvedCells,0);
 for(let k=0;k<values.length;k++){A.equal(low.coverage.classes[k],(k%w)*rise<=level?2:1,JSON.stringify({name,k}));if(low.coverage.classes[k]===2)A.equal(high.coverage.classes[k],2);}
});
for(let i=0;i<300;i++)check('mapped_river_does_not_invent_reference_in_disjoint_catchment',i,()=>{
 const [name,lon,lat]=cities[i%cities.length],w=11,h=11,rise=2+rand()*15,bbox=[lon-.005,lat-.005,lon+.005,lat+.005],values=Array.from({length:w*h},(_,k)=>Math.min(k%w,w-1-k%w)*rise),rivers=new Uint8Array(w*h);for(let y=0;y<h;y++)rivers[y*w]=1;
 const result=T.hand(values,w,h,400,1e20,100,bbox,rivers);for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x<5)A.equal(result.coverage.classes[y*w+x],2);else if(x>5)A.equal(result.coverage.classes[y*w+x],0);A.equal(result.metadata.unresolvedCells,55);
});
// One exact segment represented with different vertex density must preserve its drainage.
for(const factor of [1,2,4])check('long_stream_representation_invariance',factor,()=>{
 const bbox=[7.61,50.39,7.62,50.40],geometry=[{lon:7.615-factor*.06,lat:50.395},{lon:7.615+factor*.06,lat:50.395}],way=g=>({elements:[{type:'way',id:1,tags:{waterway:'river'},geometry:g}]}),simple=O.mascaraRios(way(geometry),bbox,1000,3),dense=O.mascaraRios(way([...geometry.slice(0,1),{lon:bbox[0],lat:50.395},{lon:bbox[2],lat:50.395},...geometry.slice(1)]),bbox,1000,3);
 A(simple.celulas>0,'A mapped straight river crossing this raster must leave drainage cells: '+JSON.stringify({sparse:simple.celulas,densified:dense.celulas}));A.deepEqual(simple.mascara,dense.mascara);
});
const report={seed:310731,method:'Analytic synthetic rasters and polygons placed at six real city coordinates; not observed city hydrology',distinctCases:Object.values(groups).reduce((s,x)=>s+x.cases,0),groups,failures};fs.writeFileSync(path.join(out,'analytical-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(failures.length)process.exitCode=1;
