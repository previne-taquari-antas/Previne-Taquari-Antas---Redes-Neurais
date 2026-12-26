const {test}=require('node:test'), A=require('node:assert/strict'), E=require('../assets/js/cenario_engine.js');
const M=6371000*Math.PI/180;
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties});
const fc=features=>({type:'FeatureCollection',features});
const p=(x,y=0,offset=0)=>[offset+x/M,y/M];
const rect=(w,s,e,n,offset=0)=>f('Polygon',[[p(w,s,offset),p(e,s,offset),p(e,n,offset),p(w,n,offset),p(w,s,offset)]]);
const options={allBuildings:false,mode:'manual',pointObjective:'balanced',enforceCapacity:true,minutes:20,speed:.6,margin:0,snapMax:0};
function scene({seconds=1200,speed=.6,offset=0,segments=2}={}){
 const metres=seconds*speed;
 const coords=segments===2?[p(0,0,offset),p(1,0,offset),p(metres,0,offset)]:Array.from({length:segments+1},(_,i)=>p(metres*i/segments,0,offset));
 return {roads:fc([f('LineString',coords,{highway:'residential'})]),
  buildings:fc([f('Point',p(0,0,offset),{id:'H',population:3})]),
  destinations:fc([f('Point',p(metres,0,offset),{name:'Abrigo',capacity:10,occupancy:0})]),
  flood:fc([rect(-.1,-.1,.1,.1,offset)])};
}
function valid(r,o,served){
 A.equal(r.summary.served,served);A.equal(r.summary.assigned,served?1:0);
 for(const d of r.destinations)A(d.used+(d.occupancy??0)<=d.capacity||d.capacity===null);
 if(served){
  const b=r.buildings[0],route=E.route(r,0);
  const measured=route.slice(1).reduce((sum,q,i)=>sum+E.distance(route[i],q),0)/o.speed;
  A(Math.abs(b.seconds-measured)<1e-6,'reported duration retains the actual full path');
  A(Math.abs(r.summary.meanWalkSeconds-b.seconds)<1e-9);
 }else A.equal(r.buildings[0].destination,undefined);
}
test('T09 a 20-minute path is not rejected for a floating-point excess of a few ULPs',()=>{
 const r=E.plan(scene(),options);valid(r,options,3);
 A(r.buildings[0].seconds>1200,'fixture exercises the positive arithmetic residue');
 A(r.buildings[0].seconds<1200.000001);
});
test('T09 time admission stays stable when the same street is segmented or reversed',()=>{
 for(const segments of [1,2,7,33,200]){
  const d=scene({segments}),r=E.plan(d,options);valid(r,options,3);
  d.roads.features[0].geometry.coordinates.reverse();valid(E.plan(d,options),options,3);
 }
});
test('T09 the exact deadline is inclusive across speeds and locations; a millisecond above is excluded',()=>{
 for(const speed of [.6,.9,1,1.4])for(const minutes of [1,20,240])for(const offset of [0,-51]){
  const o={...options,speed,minutes};
  for(const extra of [-.001,0,.001]){
   const d=scene({seconds:minutes*60+extra,speed,offset});valid(E.plan(d,o),o,extra>0?0:3);
  }
 }
});
test('T09 even one microsecond of genuine additional walking still exceeds the deadline',()=>{
 for(const speed of [.6,1,1.4])for(const offset of [0,-51]){
  const o={...options,speed},d=scene({seconds:1200.000001,speed,offset});valid(E.plan(d,o),o,0);
 }
});
test('T09 north-south routes keep the inclusive deadline at Brazilian and international latitudes',()=>{
 // Meridians are great circles, so metres/M gives an independent angular
 // distance oracle without treating a parallel of latitude as a straight path.
 for(const [longitude,latitude] of [[-51,-30],[-60,-3],[-46,-23],[-74,40],[-22,65]])
  for(const speed of [.6,1,1.4])for(const seconds of [60,1200])for(const extra of [0,.000001,.001]){
   const d=scene({seconds:seconds+extra,speed});
   const rotate=coordinates=>typeof coordinates[0]==='number'
    ? [longitude-coordinates[1],latitude+coordinates[0]] : coordinates.map(rotate);
   for(const layer of Object.values(d))for(const feature of layer.features)
    feature.geometry.coordinates=rotate(feature.geometry.coordinates);
   const o={...options,speed,minutes:seconds/60};valid(E.plan(d,o),o,extra?0:3);
  }
});
test('T09 the full walking time includes both off-road access connectors',()=>{
 for(const extra of [0,.000001]){
  const distance=720-7+extra*.6;
  const d=scene();d.roads=fc([f('LineString',[p(-10),p(0),p(1),p(distance),p(distance+10)],{highway:'residential'})]);
  d.buildings.features[0].geometry.coordinates=p(0,3);d.destinations.features[0].geometry.coordinates=p(distance,4);
  d.flood=fc([rect(-.1,2.9,.1,3.1)]);
  const o={...options,snapMax:10};valid(E.plan(d,o),o,extra?0:3);
 }
});
test('T09 the permitted fast route at the exact deadline works without waiving flood exclusion',()=>{
 const d=scene();d.roads.features[0].geometry.coordinates=[p(0),p(1),p(100),p(500),p(720)];
 d.roads.features.push(f('LineString',[p(100),p(100,100),p(500,100),p(500)],{highway:'residential'}));
 d.flood.features.push(rect(250,-10,350,10));
 const r=E.plan(d,options);valid(r,options,3);A.equal(r.buildings[0].via,'fast');
 A(r.buildings[0].intersectsFlood);valid(E.plan(d,{...options,excludeFlood:true}),options,0);
});
test('T09 recovery of an unsampled automatic location uses the same exact deadline',()=>{
 // 401 eligible nodes give stride3. The last, nearest one (x=0) is omitted
 // by the initial sample; all sampled locations lie beyond the time limit.
 const d={roads:fc([f('LineString',[...Array.from({length:401},(_,i)=>p(i-400)),p(1),p(720)],{highway:'residential'})]),
  buildings:fc([f('Point',p(720),{population:3})]),flood:fc([rect(719.9,-.1,720.1,.1)]),eligible:fc([rect(-401,-1,.01,1)])};
 const o={...options,mode:'automatico',enforceCapacity:false},r=E.plan(d,o);valid(r,o,3);
 A.equal(r.destinations.length,1);A.deepEqual(r.destinations[0].p,p(0));
 d.buildings.features[0].geometry.coordinates=p(720+.000001*.6);
 // Extend the road too, keeping a true one-microsecond excess rather than a snap correction.
 d.roads.features[0].geometry.coordinates.at(-1)[0]=p(720+.000001*.6)[0];
 valid(E.plan(d,o),o,0);
});
test('T09 time roundoff cannot bypass blockages, elevation criteria or flood intersection demand',()=>{
 const blocked=scene();blocked.blocks=fc([f('Point',p(360))]);valid(E.plan(blocked,options),options,0);
 const d=scene(),terrain={width:2,height:1,bbox:[0,-1,720/M,1],values:[100,101]};
 const o={...options,mode:'automatico',enforceCapacity:false,destinationPriority:'higher',minElevationGain:1,terrain};
 valid(E.plan(d,o),o,3);
 valid(E.plan(d,{...o,minElevationGain:1.0001}),o,0);
 valid(E.plan(d,{...o,terrain:{...terrain,values:[100,100]}}),o,0);
 const outside=scene();outside.buildings.features[0].geometry.coordinates=p(5);
 const r=E.plan(outside,{...options,mode:'automatico',enforceCapacity:false});valid(r,options,0);
 A.equal(r.summary.required,0);A.equal(r.destinations.length,0);A.deepEqual(E.route(r,0),[]);
});
