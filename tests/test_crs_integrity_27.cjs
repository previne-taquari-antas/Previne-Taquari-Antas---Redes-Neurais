const {test}=require('node:test'),A=require('node:assert/strict'),E=require('../assets/js/cenario_engine.js'),O=require('../assets/js/cenario_osm.js');
const feature=()=>({type:'Feature',properties:{POPULATION:5},geometry:{type:'Point',coordinates:[10,20,30]}});
for(const crs of [null,{},'EPSG:4326',{type:'link',properties:{href:'https://example.invalid/crs'}},...['EPSG:3857','EPSG:43260','urn:ogc:def:crs:EPSG:evil:4326','https://evil.example/def/crs/EPSG/0/4326','urn:ogc:def:crs:OGC:evil:CRS84'].map(name=>({type:'name',properties:{name}}))])test('Invalid CRS is rejected before any feature changes: '+JSON.stringify(crs),()=>{
 const input={type:'FeatureCollection',features:[feature(),feature()]};input.features[1].geometry.crs=crs;const before=structuredClone(input);A.throws(()=>E.validate(input,'buildings'),/GeoJSON.*WGS84/);A.deepEqual(input,before);
});
for(const name of ['EPSG:4326','urn:ogc:def:crs:EPSG:6.6:4326','urn:x-ogc:def:crs:EPSG:6.11.2:4326','urn:ogc:def:crs:OGC::CRS84','urn:ogc:def:crs:OGC:1.3:CRS84','http://www.opengis.net/def/crs/EPSG/0/4326','https://www.opengis.net/def/crs/OGC/1.3/CRS84'])test('Accepted WGS84 reference: '+name,()=>{
 const input={type:'FeatureCollection',crs:{type:'name',properties:{name}},features:[feature()]};A.deepEqual(E.validate(input,'buildings').features[0].geometry.coordinates,[10,20]);
});
test('A property called crs is ordinary municipal data',()=>{const input=feature();input.properties.crs='EPSG:3857';A.equal(E.validate(input,'buildings').features[0].properties.crs,'EPSG:3857');});
for(const p of ['0x10','0b10','0o10','Infinity','NaN','1e999','1e','--1','1 2','', '1_000'])test('TOWGS84 rejects non-decimal or non-finite token '+JSON.stringify(p),()=>A.throws(()=>O.shapeDatum('GEOGCS["local",DATUM["local",TOWGS84['+p+',0,0]]]'),/TOWGS84 inválida/));
