const {test}=require('node:test'),A=require('node:assert/strict'),O=require('../assets/js/cenario_osm.js');
const f=(type,coordinates)=>({type:'Feature',geometry:{type,coordinates},properties:{}}),fc=features=>({type:'FeatureCollection',features});
const cut=features=>O.recorta({roads:fc(features),buildings:fc(features)},[-1,-1,1,1]);
test('multipart roads crossing the AOI survive even with both endpoints outside',()=>{
 const crossing=f('MultiLineString',[[[-2,0,12],[2,0,14]],[[3,3],[4,4]]]),outside=f('MultiLineString',[[[2,2],[3,3]]]);
 const r=cut([crossing,outside]);A.deepEqual(r.roads.features,[crossing]);A.deepEqual(r.buildings.features,[crossing]);
});
test('clipping supports valid position nesting for all coordinate geometry types',()=>{
 const ring=[[-2,-2],[2,-2],[2,2],[-2,2],[-2,-2]],features=[f('Point',[0,0,8]),f('MultiPoint',[[2,2],[0,0]]),f('LineString',[[-2,0],[2,0]]),f('Polygon',[ring]),f('MultiPolygon',[[ring]])];
 A.deepEqual(cut(features).roads.features,features);
});
test('200,001-vertex footprint does not overflow the JavaScript argument stack',()=>{
 const ring=Array.from({length:200000},(_,i)=>[2*Math.cos(i*Math.PI/100000),2*Math.sin(i*Math.PI/100000)]);ring.push(ring[0]);
 const footprint=f('Polygon',[ring]),r=cut([footprint]);A.equal(r.buildings.features[0],footprint);A.equal(r.roads.features[0],footprint);
});
test('empty geometries and outside footprints are not retained',()=>{
 A.deepEqual(cut([f('MultiLineString',[]),f('Point',[2,2])]).roads.features,[]);
});
