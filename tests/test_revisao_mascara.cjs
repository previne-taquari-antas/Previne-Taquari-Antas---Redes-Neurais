const {test}=require('node:test'),A=require('node:assert/strict'),E=require('../assets/js/cenario_engine.js');
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const m=x=>x/111194.92664455874,xy=(x,y=0)=>[m(x),m(y)],rect=(x,y,X,Y)=>f('Polygon',[[xy(x,y),xy(X,y),xy(X,Y),xy(x,Y),xy(x,y)]]);
const options={allBuildings:true,speed:1,minutes:3,margin:0,mode:'manual',snapMax:0,peoplePerBuilding:3,pointObjective:'balanced'};
function cellPolygons(c){const[w,s,e,n]=c.bbox,dx=(e-w)/c.width,dy=(n-s)/c.height,out=[];for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(c.classes[y*c.width+x]===2){const a=[w+x*dx,n-y*dy],b=[w+(x+1)*dx,n-(y+1)*dy];out.push(f('Polygon',[[a,[b[0],a[1]],b,[a[0],b[1]],a]]));}return out;}
test('N02 wet coverage alone triggers the permitted fastest path when the dry path misses the deadline',()=>{
 const classes=Array(144).fill(1);for(let y=10;y<12;y++)for(let x=5;x<7;x++)classes[y*12+x]=2;
 const d={roads:fc([f('LineString',[xy(0),xy(100)]),f('LineString',[xy(0),xy(0,60),xy(100,60),xy(100)])]),buildings:fc([f('Point',xy(0))]),destinations:fc([f('Point',xy(100))]),
  flood:{...fc([]),coverage:{version:1,width:12,height:12,bbox:[...xy(-10,-10),...xy(110,110)],classes}}};
 for(const withPolygons of [false,true]){d.flood.features=withPolygons?cellPolygons(d.flood.coverage):[];const r=E.plan(d,options);A.equal(r.summary.served,3);A(Math.abs(r.buildings[0].seconds-100)<1e-6);A.equal(r.buildings[0].via,'fast');A.equal(r.buildings[0].intersectsFlood,true);A(Math.abs(r.buildings[0].wetMeters-20)<1e-6);
  A.equal(E.plan(d,{...options,excludeFlood:true}).summary.served,0);}
});
test('mask setback excludes destinations but never adds a nearby dry home to demand',()=>{
 const c={version:1,width:3,height:1,bbox:[...xy(0,0),...xy(300,100)],classes:[2,1,1]},
  d={roads:fc([f('LineString',[xy(110,50),xy(290,50)])]),buildings:fc([f('Point',xy(110,50))]),destinations:fc([f('Point',xy(290,50))]),flood:{...fc([]),coverage:c}};
 let r=E.plan(d,{...options,allBuildings:false,margin:20});A.equal(r.summary.people,0);A.equal(r.summary.served,0);A.equal(r.buildings[0].node,-1);
 d.destinations.features[0].geometry.coordinates=xy(120,50);
 r=E.plan(d,{...options,margin:100});A.equal(r.summary.served,0);A.equal(r.rejected.length,1);
 d.flood.features=cellPolygons(c);A.equal(E.plan(d,{...options,margin:100}).summary.served,0);
 d.flood.coverage.classes[1]=0;A.equal(E.plan(d,{...options,allBuildings:false,margin:100}).summary.indeterminatePeople,3);
});
test('HG02 run index agrees with exact cell polygons at edges, corners, zero margins and three latitudes',()=>{
 let seed=20261204;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(const lat of [0,-30,69.65])for(const [width,height]of [[7,5],[5,7]]){
  const origin=[18.95,lat],stepX=m(20)/Math.cos(lat*Math.PI/180),stepY=m(20),bbox=[origin[0],lat,origin[0]+width*stepX,lat+height*stepY],
   classes=Array.from({length:width*height},(_,i)=>i%3===0?2:1),c={version:1,width,height,bbox,classes},polys=cellPolygons(c),
   road=fc([f('LineString',[[bbox[0],bbox[1]],[bbox[2],bbox[1]]])]);
  const queries=Array.from({length:35},()=>[bbox[0]+random()*(bbox[2]-bbox[0]),bbox[1]+random()*(bbox[3]-bbox[1])]);
  for(const x of [1,2])for(const y of [1,2])for(const epsilon of [0,.005,.02])queries.push([bbox[0]+x*stepX+m(epsilon)/Math.cos(lat*Math.PI/180),bbox[1]+y*stepY]);
  for(const p of queries)for(const margin of [0,.01,9,25,100]){
   const wetOrigin=[bbox[0]+stepX/2,bbox[3]-stepY/2],data={roads:road,buildings:fc([f('Point',wetOrigin),f('Point',p)]),destinations:fc([f('Point',p)]),flood:{...fc([]),coverage:c}},o={...options,allBuildings:false,margin},a=E.plan(data,o);
   data.flood.features=polys;const b=E.plan(data,o);
   A.equal(a.summary.required,b.summary.required,JSON.stringify({lat,width,height,p,margin,decision:'demand'}));
   A.equal(a.rejected.length,b.rejected.length,JSON.stringify({lat,width,height,p,margin,decision:'setback'}));
  }
 }
});
test('HG02 large checkerboards and a million-row single column keep mask-distance decisions usable',()=>{
 for(const [width,height]of [[512,512],[1,1000000]]){
  const classes=Array.from({length:width*height},(_,i)=>((i%width)+Math.floor(i/width))%2===0?2:1),c={version:1,width,height,bbox:[0,0,.01,.01],classes},
   p=width===1?[.005,.01*(1-1.5/height)]:[.01*(1.5/width),.01*(1-.5/height)],
   wetOrigin=width===1?[.004,.01*(1-.5/height)]:[.01*(.5/width),.01*(1-.5/height)],
   d={roads:fc([f('LineString',[wetOrigin,p])]),buildings:fc([f('Point',wetOrigin)]),destinations:fc([f('Point',p)]),flood:{...fc([]),coverage:c}},
   r=E.plan(d,{...options,allBuildings:false,margin:10});
  A.equal(r.summary.people,3);A.equal(r.summary.indeterminatePeople,0);A.equal(r.rejected.length,1);A(r.available.length>0);
 }
});

test('HG02 polar distance boxes use a spherical cap and retain mask/polygon equivalence near either pole',()=>{
 for(const lat of [89.99,-89.99])for(const margin of [0,1000,2000]){
  const c={version:1,width:120,height:2,bbox:[0,lat-.001,60,lat+.001],classes:Array(240).fill(1)};
  c.classes[105]=c.classes[225]=2;
  const wetOrigin=[52.75,lat],d={roads:fc([f('LineString',[wetOrigin,[52.76,lat]]),f('LineString',[[0,lat],[.01,lat]])]),buildings:fc([f('Point',wetOrigin)]),destinations:fc([f('Point',[0,lat])]),flood:{...fc([]),coverage:c}},
   o={...options,allBuildings:false,margin},a=E.plan(d,o);
  d.flood.features=cellPolygons(c);const b=E.plan(d,o);
  A.equal(a.summary.required,b.summary.required,`polar demand at ${lat}, ${margin}m`);
  A.equal(a.rejected.length,b.rejected.length,`polar setback at ${lat}, ${margin}m`);
  A.equal(a.summary.people,3,'only the intersecting origin enters demand');
  if(margin===1000)A.equal(a.rejected.length,1,'wet boundary at about 984m excludes the destination within a 1000m setback');
 }
});
test('HG02 distance boxes query both sides of the antimeridian without wrapping the raster itself',()=>{
 for(const side of [-1,1]){
  const lat=0,classes=Array(3600).fill(1);classes[side===1?0:3599]=2;
  const c={version:1,width:3600,height:1,bbox:[-180,-.001,180,.001],classes},p=[side*179.999,lat],
   wetOrigin=[side===1?-179.95:179.95,lat],d={roads:fc([f('LineString',[wetOrigin,[wetOrigin[0]+.0005,lat]]),f('LineString',[p,[p[0]-side*.0005,lat]])]),buildings:fc([f('Point',wetOrigin)]),destinations:fc([f('Point',p)]),flood:{...fc([]),coverage:c}},
   o={...options,allBuildings:false,margin:1000},a=E.plan(d,o);
  d.flood.features=cellPolygons(c);const b=E.plan(d,o);
  A.equal(a.summary.people,3);A.equal(a.summary.required,b.summary.required);A.equal(a.rejected.length,b.rejected.length);A.equal(a.rejected.length,1);
 }
});
