// Regressões da classificação de cobertura. Terrenos analíticos não calibram cheias reais.
const test = require('node:test'), A = require('node:assert/strict');
const T = require('../assets/js/cenario_terreno.js'), E = require('../assets/js/cenario_engine.js');
const feature=(type,coordinates,properties={})=>({type:'Feature',properties,geometry:{type,coordinates}}),
  fc=features=>({type:'FeatureCollection',features});
function partial(){
  const size=9,values=Array.from({length:81},(_,i)=>Math.abs(i%size-4)+Math.floor(i/size)),rivers=new Uint8Array(81);
  rivers[0]=1;
  return T.hand(values,size,size,100,1e12,2,[0,0,.009,.009],rivers);
}
function layer(classes=[2,0,1]){
  return {...fc([feature('Polygon',[[[0,0],[.001,0],[.001,.001],[0,.001],[0,0]]])]),
    coverage:{version:1,width:3,height:1,bbox:[0,0,.003,.001],classes}};
}
function scene(flood=layer()){
  return {flood,roads:fc([feature('LineString',[[.0005,.0005],[.0025,.0005]])]),
    buildings:fc([.0005,.0015,.0025].map((x,i)=>feature('Point',[x,.0005],{pessoas:[3,5,7][i]}))),
    destinations:fc([feature('Point',[.0025,.0005],{nome:'Seco',capacity:100,occupancy:0}),
      feature('Point',[.0015,.0005],{nome:'Desconhecido',capacity:100,occupancy:0})])};
}
const options={allBuildings:false,mode:'manual',speed:.9,minutes:20,margin:0,peoplePerBuilding:3};
test('HAND exports serializable spatial classes without replacing unknown by dry',()=>{
  const h=partial();A.equal(h.coverage.classes[0],2);A.equal(h.coverage.classes.filter(x=>x===0).length,80);
  A.equal(h.coverage.classes.filter(x=>x===0).length,h.metadata.unresolvedCells);
  A.deepEqual(JSON.parse(JSON.stringify(h)).coverage,h.coverage);
  A.equal(E.floodClassAt(h,[.0005,.0085]),'wet');
  A.equal(E.floodClassAt(h,[.0085,.0085]),'unknown');
});
test('validate preserves independent coverage through JSON save/load and rejects malformed or inconsistent coverage',()=>{
  const h=partial(),v=E.validate(JSON.parse(JSON.stringify(h)),'flood');A.deepEqual(v.coverage,h.coverage);
  v.coverage.classes[0]=0;A.equal(h.coverage.classes[0],2);
  for(const modify of [x=>x.coverage.classes[0]=3,x=>x.coverage.width=2.5,x=>x.coverage.bbox[2]=0,
    x=>x.coverage.version=2,x=>x.coverage.classes.pop(),x=>x.metadata.unresolvedCells=0,
    x=>delete x.metadata.totalCells]){
    const bad=structuredClone(h);modify(bad);A.throws(()=>E.validate(bad,'flood'),/cobertura|Cobertura/);
  }
});
test('known dry, wet and unknown remain distinct including outside bbox and shared cell boundaries',()=>{
  const h=layer();A.equal(E.floodClassAt(h,[.0005,.0005]),'wet');
  A.equal(E.floodClassAt(h,[.0025,.0005]),'dry');A.equal(E.floodClassAt(h,[.0015,.0005]),'unknown');
  A.equal(E.floodClassAt(h,[.004,.0005]),'unknown');
  A.equal(E.floodClassAt(h,[.002,.0005]),'unknown');
});
test('exact segment coverage detects a narrow unknown cell and a path along its boundary',()=>{
  const h={...fc([]),coverage:{version:1,width:1000,height:1,bbox:[0,0,.001,.001],classes:Array(1000).fill(1)}};
  h.coverage.classes[501]=0;
  A.equal(E.floodSegmentUnknown(h,[0,.0005],[.001,.0005]),true);
  A.equal(E.floodSegmentUnknown(h,[.0001,.0005],[.0002,.0005]),false);
  A.equal(E.floodSegmentUnknown(h,[.000501,.0002],[.000501,.0008]),true);
});
test('legacy HAND with or without unresolved cells requires regeneration instead of assuming global dry coverage',()=>{
  for(const n of [0,20]){
    const h={...layer(),metadata:{drainageThresholdM2:100,drainageCells:1,unresolvedCells:n,totalCells:30}};
    delete h.coverage;A.equal(E.floodClassAt(h,[.0025,.0005]),'unknown');
    const r=E.plan(scene(h),options);A.equal(r.summary.required,0);A.equal(r.summary.indeterminateBuildings,3);
    A.equal(r.summary.indeterminatePeople,15);A.equal(r.summary.floodCoverageLegacy,true);A.equal(r.summary.served,0);
  }
  const h=layer();delete h.coverage;h.features[0].properties.modelo='HAND experimental';
  A.equal(E.floodClassAt(h,[.0025,.0005]),'unknown');
});
test('unknown demand has explicit status and population and cannot be a destination',()=>{
  const r=E.plan(scene(),options);
  A.equal(r.summary.required,1);A.equal(r.summary.people,3);
  A.equal(r.summary.indeterminateBuildings,1);A.equal(r.summary.indeterminatePeople,5);
  A.equal(r.summary.floodCoveragePartial,true);
  A.equal(r.buildings[1].required,false);A.equal(r.buildings[1].demandStatus,'indeterminate');
  A.equal(r.buildings[2].demandStatus,'outside_scope');
  A(r.rejected.some(d=>d.name==='Desconhecido'));A(!r.destinations.some(d=>d.name==='Desconhecido'));
});
test('an all-unknown mask with no flood polygons reports indeterminate demand',()=>{
  const h={...fc([]),coverage:{version:1,width:3,height:1,bbox:[0,0,.003,.001],classes:[0,0,0]}};
  const r=E.plan(scene(h),options);A.equal(r.summary.required,0);A.equal(r.summary.indeterminatePeople,15);
  A.equal(r.summary.served,0);
});
test('allBuildings requests population explicitly but does not confirm access through unknown coverage',()=>{
  const r=E.plan(scene(),{...options,allBuildings:true});
  A.equal(r.summary.required,3);A.equal(r.summary.indeterminateBuildings,0);
  A.equal(r.summary.unknownCoverageBuildings,1);
  A.equal(r.buildings[1].floodClass,'unknown');A.equal(r.buildings[1].destination,undefined);
});
test('a partial raster still serves known demand along a wholly known route',()=>{
  const h=layer();h.coverage.height=2;h.coverage.classes=[2,1,1,0,0,0];
  const d=scene(h);
  d.roads.features[0].geometry.coordinates=[[.0005,.00075],[.0025,.00075]];
  d.buildings.features=[feature('Point',[.0005,.00075],{pessoas:3}),feature('Point',[.0015,.00025],{pessoas:5})];
  d.destinations.features=[feature('Point',[.0025,.00075],{nome:'Verificado',capacity:10,occupancy:0})];
  const r=E.plan(d,options);A.equal(r.summary.people,3);A.equal(r.summary.indeterminatePeople,5);
  A.equal(r.summary.served,3);A.equal(r.summary.floodCoveragePartial,true);
  A.equal(r.destinations[0].p[0],.0025);
  const route=E.route(r,0);A(route.length>0);A(!route.some((p,i)=>i&&E.floodSegmentUnknown(h,route[i-1],p)));
});
test('DDA matches the previous exact interval implementation on random and boundary segments',()=>{
  function reference(h,p,q){
    if(E.floodClassAt(h,p)==='unknown'||E.floodClassAt(h,q)==='unknown')return true;
    const c=h?.coverage;if(!c)return false;
    const ts=[0,1],[w,s,e,n]=c.bbox;
    for(const [axis,start,step,count]of [[0,w,(e-w)/c.width,c.width],[1,s,(n-s)/c.height,c.height]]){
      if(p[axis]===q[axis])continue;
      const lo=Math.max(1,Math.ceil((Math.min(p[axis],q[axis])-start)/step)),
        hi=Math.min(count-1,Math.floor((Math.max(p[axis],q[axis])-start)/step));
      for(let i=lo;i<=hi;i++){const t=(start+i*step-p[axis])/(q[axis]-p[axis]);if(t>0&&t<1)ts.push(t);}
    }
    ts.sort((a,b)=>a-b);
    const at=t=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
    return ts.some((t,i)=>E.floodClassAt(h,at(t))==='unknown'||i&&E.floodClassAt(h,at((t+ts[i-1])/2))==='unknown');
  }
  let seed=710361;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(const [width,height,bbox]of [[1,1,[0,0,1,1]],[13,17,[-.01,-.02,.02,.01]],
    [373,288,[-51.27490997314453,-30.09909843276189,-51.210880279541016,-30.056317022770088]]]){
    const [w,s,e,n]=bbox,h={...fc([]),coverage:{version:1,width,height,bbox,classes:Array.from({length:width*height},()=>random()<.012?0:random()<.2?2:1)}};
    const cell=(x,y)=>[w+(e-w)*x/width,s+(n-s)*y/height];
    const pairs=[[cell(0,0),cell(width,height)],[cell(0,height),cell(width,0)],
      [cell(width/2,0),cell(width/2,height)],[cell(0,height/2),cell(width,height/2)],
      [cell(0,0),cell(0,0)],[cell(width,height),cell(width,height)]];
    for(let i=0;i<2000;i++){
      const point=()=>cell(random()*width,random()*height),p=point(),q=point();
      if(i%7===0)p[0]=cell(Math.floor(random()*(width+1)),0)[0];
      if(i%11===0)q[1]=cell(0,Math.floor(random()*(height+1)))[1];
      if(i%13===0)q[0]=p[0];if(i%17===0)q[1]=p[1];
      if(i%19===0)p[0]=w-(e-w)*.01;
      pairs.push([p,q]);
    }
    for(const [p,q]of pairs)A.equal(E.floodSegmentUnknown(h,p,q),!!reference(h,p,q),JSON.stringify({width,height,p,q}));
  }
  for(const h of [null,fc([]),layer(),{...fc([]),metadata:{drainageThresholdM2:100,drainageCells:1,unresolvedCells:0,totalCells:1}}]){
    for(const [p,q]of [[[0,0],[1,1]],[[-.1,-.1],[-.1,-.1]]])
      A.equal(E.floodSegmentUnknown(h,p,q),!!reference(h,p,q));
  }
});
test('wet coverage is authoritative for exclusion and complete-route metrics when polygons omit a wet cell',()=>{
  const h=layer([2,2,1]),d=scene(h);
  d.roads.features[0].geometry.coordinates=[[.0015,.0005],[.0025,.0005]];
  d.buildings.features=[feature('Point',[.0015,.0005],{pessoas:3})];
  d.destinations.features=[feature('Point',[.0025,.0005],{nome:'Seco',capacity:10,occupancy:0})];
  const r=E.plan(d,{...options,allBuildings:true});A.equal(r.summary.served,3);
  A.equal(r.buildings[0].floodClass,'wet');A.equal(r.buildings[0].intersectsFlood,true);
  A.equal(r.buildings[0].crossesFlood,true);A.equal(r.buildings[0].reentersFlood,false);
  A(Math.abs(r.buildings[0].wetMeters-E.distance([.0015,.0005],[.002,.0005]))<1e-5);
  A.equal(E.plan(d,{...options,allBuildings:true,excludeFlood:true}).summary.served,0);
});
test('wet mask stripes smaller than route sampling and access connectors are retained without polygons',()=>{
  const h={...fc([]),coverage:{version:1,width:1000,height:1,bbox:[0,0,.001,.001],classes:Array(1000).fill(1)}};
  h.coverage.classes[501]=2;
  const d={flood:h,roads:fc([feature('LineString',[[0,.0005],[.001,.0005]])]),
    buildings:fc([feature('Point',[.0001,.0005],{pessoas:3})]),
    destinations:fc([feature('Point',[.0009,.0005],{capacity:10,occupancy:0})])};
  let r=E.plan(d,{...options,allBuildings:true,snapMax:0});A.equal(r.summary.served,3);
  A.equal(r.buildings[0].intersectsFlood,true);A(r.buildings[0].wetMeters>.1);
  A.equal(E.plan(d,{...options,allBuildings:true,snapMax:0,excludeFlood:true}).summary.served,0);
  const access={...fc([]),coverage:{version:1,width:1,height:5,bbox:[-.001,0,.001,.001],classes:[1,2,2,1,1]}};
  d.flood=access;d.roads.features[0].geometry.coordinates=[[-.0005,.0001],[.0005,.0001]];
  d.buildings.features[0].geometry.coordinates=[0,.0009];
  d.destinations.features[0].geometry.coordinates=[.0005,.0001];
  r=E.plan(d,{...options,allBuildings:true});A.equal(r.summary.served,3);
  A.equal(r.buildings[0].intersectsFlood,true);A(r.buildings[0].wetMeters>40);
  A.equal(E.plan(d,{...options,allBuildings:true,excludeFlood:true}).summary.served,0);
});
