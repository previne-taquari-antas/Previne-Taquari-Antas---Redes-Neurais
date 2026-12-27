// Computational georeferencing regressions; these do not validate a DEM or a flood model.
const test = require('node:test');
const A = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const E = require('../assets/js/cenario_engine.js');
const T = require('../assets/js/cenario_terreno.js');
const O = require('../assets/js/cenario_osm.js');
const source = fs.readFileSync(require.resolve('../assets/js/cenario_municipal.js'), 'utf8');
function isolated(start, end) {
  return vm.runInNewContext('(' + source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start))) + ')', { O });
}
const readTerrain = isolated('async function readTerrain(', '  async function materializePendingTerrain(');
const geographic = isolated('function terrenoGeografico(', '  async function relevoAutomatico(');
const geotiff = import('./frontend/node_modules/geotiff/dist-module/geotiff.js');
test('F20: declared non-metric vertical units are rejected before reading pixels', async () => {
  for (const unit of [9030,32767]) { // pés (9002, 9003) são convertidos: ver test_arquivos_enviados
    let reads=0;
    const image={getGeoKeys:()=>({GeographicTypeGeoKey:4326,VerticalUnitsGeoKey:unit}),readRasters:()=>{reads++;throw Error('must not read');}};
    await A.rejects(readTerrain({getImage:async()=>image},null),/unidade vertical.*metros/);
    A.equal(reads,0);
  }
});
test('F20: an entirely missing/non-finite GeoTIFF cannot become loaded terrain', async () => {
  const {fromArrayBuffer}=await geotiff;
  for (const value of [NaN,Infinity,-Infinity]) {
    const tiff=await fromArrayBuffer(T.writeGeoTIFF({width:9,height:9,bbox:[-100,40,-99.99,40.01],values:Array(81).fill(value)}));
    await A.rejects(readTerrain(tiff,null),/sem cotas válidas.*NoData/);
  }
});
test('F20: selected NoData window is rejected even when other parts of the file have heights', async () => {
  const {fromArrayBuffer}=await geotiff,tiff=await fromArrayBuffer(T.writeGeoTIFF({width:100,height:100,bbox:[10,10,11,11],values:Array.from({length:10000},(_,i)=>i%100<10?123.25:NaN)}));
  const full=await readTerrain(tiff,null);A.equal(full.values[0],123.25);A(Number.isNaN(full.values[99]));
  await A.rejects(readTerrain(tiff,[10.8,10.2,10.9,10.3]),/sem cotas válidas.*NoData/);
});
function closeTo(a, b, tolerance = 1e-8) { A.ok(Math.abs(a-b) <= tolerance, `${a} != ${b}`); }
function pointFixture() {
  const dx = 1/3600, values = Array.from({length:25}, (_,i) => [90,100,98,96,94][i%5]);
  const bbox = [-51,-30-5*dx,-51+5*dx,-30];
  const buffer = T.writeGeoTIFF({width:5,height:5,bbox,values}), view = new DataView(buffer);
  // Independent GeoTIFF convention: a Point tiepoint locates sample (0,0),
  // half a cell inside the corresponding Area bounds.
  for (let i=0; i<view.getUint16(8,true); i++) {
    const at=10+i*12, tag=view.getUint16(at,true), offset=view.getUint32(at+8,true);
    if (tag===33922) {
      view.setFloat64(offset+24,-51+dx/2,true);
      view.setFloat64(offset+32,-30-dx/2,true);
    }
    if (tag===34735) view.setUint16(offset+22,2,true);
  }
  return {buffer,bbox,values,dx};
}
test('F06: PixelIsPoint keeps native sample coordinates, gain and exported bounds', async () => {
  const {fromArrayBuffer}=await geotiff, fixture=pointFixture();
  const file=await fromArrayBuffer(fixture.buffer), t=await readTerrain(file,null);
  A.equal((await file.getImage()).getGeoKeys().GTRasterTypeGeoKey,2);
  fixture.bbox.forEach((v,i)=>closeTo(t.bbox[i],v));
  const origin=[-51+2.5*fixture.dx,-30-2.5*fixture.dx], destination=[-51+1.5*fixture.dx,origin[1]];
  closeTo(E.elevationAt(t,origin),98);
  closeTo(E.elevationAt(t,destination)-E.elevationAt(t,origin),2);
  const again=await readTerrain(await fromArrayBuffer(T.writeGeoTIFF(t)),null);
  closeTo(E.elevationAt(again,destination)-E.elevationAt(again,origin),2);
  A.equal(t.sourceRasterType,'PixelIsPoint');
  A.equal(t.rasterType,'PixelIsArea');
});
test('F06/F07: clipping Point or Area keeps interpolation support around the AOI', async () => {
  const {fromArrayBuffer}=await geotiff, f=pointFixture();
  for (const buffer of [f.buffer,T.writeGeoTIFF({width:5,height:5,bbox:f.bbox,values:f.values})]) {
    const file=await fromArrayBuffer(buffer), full=await readTerrain(file,null);
    const box=[-51+1.7*f.dx,-30-2.8*f.dx,-51+2.1*f.dx,-30-2.2*f.dx];
    const clipped=await readTerrain(file,box);
    for (const p of [[box[0],box[1]],[box[2],box[3]]])
      closeTo(E.elevationAt(clipped,p),E.elevationAt(full,p));
  }
});
test('F07: a saved 373x288 raster is imported without resampling', async () => {
  const {fromArrayBuffer}=await geotiff, width=373,height=288;
  const values=Array.from({length:width*height},(_,i)=>Math.fround(50+10*Math.sin(i/47)));
  const t=await readTerrain(await fromArrayBuffer(T.writeGeoTIFF({width,height,bbox:[-52,-31,-51,-30],values})),null);
  A.equal(t.width,width);A.equal(t.height,height);A.equal(t.resampling,'none');
  for (let i=0;i<values.length;i++) A.equal(t.values[i],values[i]);
});
function largeImage() {
  const calls=[];
  const image={getGeoKeys:()=>({GeographicTypeGeoKey:4326}),getFileDirectory:()=>({RowsPerStrip:1,BitsPerSample:[32],
    ModelPixelScale:[.001,.001,0],ModelTiepoint:[0,0,0,0,100,0]}),
    getBoundingBox:()=>[0,0,100,100],getWidth:()=>100000,getHeight:()=>100000,getGDALNoData:()=>null,
    readRasters:async (options)=>{
      calls.push(options);const [x0,y0,x1,y1]=options.window;
      return [Float32Array.from({length:(x1-x0)*(y1-y0)},(_,i)=>100+(i%(x1-x0)+x0)/1000)];
    }};
  return {calls,tiff:{getImage:async()=>image}};
}
test('F07: a large file before AOI defers materialization without reading pixels', async () => {
  const {calls,tiff}=largeImage(), pending=await readTerrain(tiff,null);
  A.equal(pending.deferred,true);A.equal(pending.originalWidth,100000);A.equal(pending.values,undefined);
  A.equal(calls.length,0);
  const t=await readTerrain(tiff,[49.99,49.99,50.01,50.01]);
  A.ok(t.width>=22 && t.width<=23);A.ok(t.height>=22 && t.height<=23);
  A.equal(calls.length,1);A.equal(calls[0].width,undefined);A.equal(calls[0].height,undefined);
  A.equal(t.resampling,'none');
});
test('F07: an oversized selected window fails explicitly without resizing/reading', async () => {
  const {calls,tiff}=largeImage();
  await A.rejects(readTerrain(tiff,[10,10,20,20]),/4 milhões.*cotas não foram reduzidas/i);
  A.equal(calls.length,0);
});
test('F07: a tiny window cannot force decoding an unbounded whole-image strip', async () => {
  let read=false;
  const image={getGeoKeys:()=>({GeographicTypeGeoKey:4326}),
    getFileDirectory:()=>({RowsPerStrip:100000,BitsPerSample:[32],
      ModelPixelScale:[.001,.001,0],ModelTiepoint:[0,0,0,0,100,0]}),
    getBoundingBox:()=>[0,0,100,100],getWidth:()=>100000,getHeight:()=>100000,getGDALNoData:()=>null,
    readRasters:async()=>{read=true;return [];}};
  const tiff={getImage:async()=>image};
  A.equal((await readTerrain(tiff,null)).deferred,true);
  await A.rejects(readTerrain(tiff,[49.99,49.99,50.01,50.01]),/blocos internos maiores que 64 MiB/);
  A.equal(read,false);
});
test('F15: Terrain Tiles are resampled to actual EPSG:4326 row centres', () => {
  const g=O.gradeRelevo(O.folga([-22,63.98,-21.94,64.02]));
  const raw=Array.from({length:g.width*g.height},(_,i)=>Math.floor(i/g.width));
  const t=geographic(g,raw);
  A.equal(t.rasterCRS,'EPSG:4326');A.equal(t.sourceCRS,'EPSG:3857');
  let changed=0;
  for (let y=0;y<t.height;y++) {
    const lat=t.bbox[3]-(y+.5)/t.height*(t.bbox[3]-t.bbox[1]);
    // Independent equivalent of the Mercator forward projection.
    const globalY=(.5-Math.asinh(Math.tan(lat*Math.PI/180))/(2*Math.PI))*256*2**g.z;
    const expected=Math.max(0,Math.min(g.height-1,(globalY-g.Y0)/g.f-.5));
    const p=[(t.bbox[0]+t.bbox[2])/2,lat];
    closeTo(E.elevationAt(t,p),expected,1e-7);
    changed=Math.max(changed,Math.abs(expected-y));
  }
  A.ok(changed>.01,'the old unchanged Mercator rows must fail this case');
  A.equal(t.resampling,'bilinear');
});
test('F16: zero-weight NoData does not erase a centre, positive-weight NoData remains unknown', () => {
  const t={width:3,height:3,bbox:[0,0,3,3],values:[100,100,100,100,100,NaN,100,100,100]};
  A.equal(E.elevationAt(t,[1.5,1.5]),100);
  A.equal(E.elevationAt(t,[1.6,1.5]),null);
  A.equal(E.elevationAt({...t,width:1,height:1,bbox:[0,0,1,1],values:[42]},[.5,.5]),42);
});
test('F16 RC2: real geographic cell centres ignore floating-point neighbour weights', () => {
  const d=1/3600;
  for (const [w,s] of [[-51,-30],[-179,-79],[170,80]]) {
    const bbox=[w,s,w+5*d,s+5*d],p=[w+2.5*d,bbox[3]-2.5*d];
    for (const [index,axis,direction] of [[11,0,-1],[13,0,1],[7,1,1],[17,1,-1]]) {
      const t={width:5,height:5,bbox,values:Array(25).fill(100)};
      t.values[index]=NaN;
      A.equal(E.elevationAt(t,p),100,`valid centre at ${p}, missing neighbour ${index}`);
      for (const cells of [1e-6,.01]) {
        const q=p.slice();q[axis]+=direction*cells*d;
        A.equal(E.elevationAt(t,q),null,`a real ${direction*cells}-cell shift toward NoData must remain unknown`);
      }
    }
  }
});
test('F16 RC2: a moderate 98m to 100m gain survives centre roundoff next to NoData', () => {
  const d=1/3600,bbox=[-51,-30-5*d,-51+5*d,-30],
    t={width:5,height:5,bbox,values:Array.from({length:25},(_,i)=>[90,100,98,96,94][i%5])},
    origin=[-51+2.5*d,-30-2.5*d],destination=[-51+1.5*d,-30-.5*d];
  t.values[11]=NaN;
  A.equal(E.elevationAt(t,origin),98);
  A.equal(E.elevationAt(t,destination),100);
  A.equal(E.elevationAt(t,destination)-E.elevationAt(t,origin),2);
});

function orientedFixture({flipX=false,flipY=false,point=false,offsetTie=false,nodata=false,matrix=false}={}) {
  const width=9,height=7,dx=.001,dy=.0005,bbox=[18.9,69.6,18.9+width*dx,69.6+height*dy],
    canonical=Array.from({length:width*height},(_,i)=>100+(i%width)+10*Math.floor(i/width));
  if(nodata)canonical[3*width+4]=NaN;
  const values=Array.from({length:width*height},(_,i)=>canonical[
      (flipY?height-1-Math.floor(i/width):Math.floor(i/width))*width+(flipX?width-1-i%width:i%width)]),
    sx=flipX?-dx:dx,sy=flipY?dy:-dy,
    origin=[(flipX?bbox[2]:bbox[0])+(point?sx/2:0),(flipY?bbox[1]:bbox[3])+(point?sy/2:0)],
    buffer=T.writeGeoTIFF({width,height,bbox,values}),view=new DataView(buffer);
  for(let i=0;i<view.getUint16(8,true);i++){
    const at=10+i*12,tag=view.getUint16(at,true),off=view.getUint32(at+8,true);
    if(tag===33550){view.setFloat64(off,sx,true);view.setFloat64(off+8,-sy,true);}
    if(tag===33922){const ix=offsetTie?3:0,iy=offsetTie?2:0;
      view.setFloat64(off,ix,true);view.setFloat64(off+8,iy,true);
      view.setFloat64(off+24,origin[0]+ix*sx,true);view.setFloat64(off+32,origin[1]+iy*sy,true);}
    if(tag===34735 && point)view.setUint16(off+22,2,true);
  }
  if(matrix){
    const off=(buffer.byteLength+7)&~7,larger=new ArrayBuffer(off+128),v=new DataView(larger);
    new Uint8Array(larger).set(new Uint8Array(buffer));
    for(let i=0;i<v.getUint16(8,true);i++){const at=10+i*12;if(v.getUint16(at,true)===33550){
      v.setUint16(at,34264,true);v.setUint32(at+4,16,true);v.setUint32(at+8,off,true);}}
    [sx,0,0,origin[0],0,sy,0,origin[1],0,0,1,0,0,0,0,1].forEach((z,i)=>v.setFloat64(off+8*i,z,true));
    return {buffer:larger,width,height,bbox,canonical,dx,dy};
  }
  return {buffer,width,height,bbox,canonical,dx,dy};
}
test('HG01: signed GeoTIFF axes preserve native values and cell centres for Area and Point',async()=>{
  const {fromArrayBuffer}=await geotiff;
  for(const flipX of [false,true])for(const flipY of [false,true])for(const point of [false,true]){
    const f=orientedFixture({flipX,flipY,point}),t=await readTerrain(await fromArrayBuffer(f.buffer),null);
    A.deepEqual(Array.from(t.values),f.canonical);f.bbox.forEach((v,i)=>closeTo(t.bbox[i],v));
    for(let y=0;y<f.height;y++)for(let x=0;x<f.width;x++){
      const p=[f.bbox[0]+(x+.5)*f.dx,f.bbox[3]-(y+.5)*f.dy];
      closeTo(E.elevationAt(t,p),f.canonical[y*f.width+x]);
    }
  }
});
test('HG01: asymmetric crops and interpolation halos are invariant to signed native axes',async()=>{
  const {fromArrayBuffer}=await geotiff;
  for(const flipX of [false,true])for(const flipY of [false,true])for(const point of [false,true]){
    const f=orientedFixture({flipX,flipY,point}),file=await fromArrayBuffer(f.buffer),full=await readTerrain(file,null),
      box=[f.bbox[0]+1.8*f.dx,f.bbox[1]+1.8*f.dy,f.bbox[0]+4.3*f.dx,f.bbox[1]+3.2*f.dy],
      crop=await readTerrain(file,box);
    A(crop.width<f.width && crop.height<f.height);
    for(let i=0;i<=10;i++)for(let j=0;j<=10;j++){
      const p=[box[0]+(box[2]-box[0])*i/10,box[1]+(box[3]-box[1])*j/10];
      closeTo(E.elevationAt(crop,p),E.elevationAt(full,p));
    }
  }
});
test('HG01: axis-aligned transformations and nonzero raster tiepoints retain their true origin',async()=>{
  const {fromArrayBuffer}=await geotiff;
  for(const flipX of [false,true])for(const flipY of [false,true])for(const point of [false,true])
    for(const extra of [{offsetTie:true},{matrix:true}]){
      const f=orientedFixture({flipX,flipY,point,...extra}),t=await readTerrain(await fromArrayBuffer(f.buffer),null);
      f.bbox.forEach((v,i)=>closeTo(t.bbox[i],v));A.deepEqual(Array.from(t.values),f.canonical);
    }
});
test('HG01: normalized NoData and exported GeoTIFF retain correct cells after both axis reversals',async()=>{
  const {fromArrayBuffer}=await geotiff,f=orientedFixture({flipX:true,flipY:true,point:true,nodata:true}),
    t=await readTerrain(await fromArrayBuffer(f.buffer),null),again=await readTerrain(await fromArrayBuffer(T.writeGeoTIFF(t)),null);
  A(Number.isNaN(t.values[3*f.width+4]));A(Number.isNaN(again.values[3*f.width+4]));
  const p=[f.bbox[0]+3.5*f.dx,f.bbox[3]-3.5*f.dy];
  A.equal(E.elevationAt(t,p),133);A.equal(E.elevationAt(again,p),133);
  A.equal(E.elevationAt(t,[p[0]+.01*f.dx,p[1]]),null);
});
