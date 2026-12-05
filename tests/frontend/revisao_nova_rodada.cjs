// Regressões da segunda revisão: seis defeitos reproduzidos pela interface real.
// Fixtures analíticas; nenhum serviço externo é necessário.
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const servedRoot = process.env.NOVA_ROOT || root;
const T = require(path.join(root, 'assets/js/cenario_terreno.js'));
const out = process.env.NOVA_REPORT_DIR || '/tmp/previne-nova-rodada';
fs.mkdirSync(out, { recursive: true });
const f = (type, coordinates, properties = {}) => ({ type: 'Feature', geometry: { type, coordinates }, properties });
const fc = features => ({ type: 'FeatureCollection', features });
const rect = ([w,s,e,n]) => f('Polygon', [[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
const file = (name, data, mimeType = 'application/json') => ({ name, mimeType, buffer: Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data)) });
const checks = [], pageErrors = [];
const server = http.createServer((req, res) => {
  const p = path.resolve(servedRoot, '.' + decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(servedRoot + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) { res.statusCode = 404; return res.end(); }
  res.setHeader('Content-Type', ({ '.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.css':'text/css' })[path.extname(p)] || 'application/octet-stream');
  res.end(fs.readFileSync(p));
});
let browser;
async function page() {
  const p = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  p.on('pageerror', e => pageErrors.push(e.message));
  await p.route('https://cdn.jsdelivr.net/npm/**', r => {
    const dep = r.request().url().replace('https://cdn.jsdelivr.net/npm/', '').replace(/@[^/]+/, '');
    const depPath = path.join(__dirname, 'node_modules', dep);
    if (dep === 'leaflet/dist/leaflet.js') return r.fulfill({ contentType:'text/javascript', body: fs.readFileSync(depPath, 'utf8') + '\n;(()=>{const create=L.map;L.map=(...args)=>(window.auditMap=create(...args));})();' });
    return r.fulfill({ path: depPath });
  });
  await p.route('https://tile.openstreetmap.org/**', r => r.abort());
  const origin = process.env.NOVA_ORIGIN || 'http://127.0.0.1:' + server.address().port;
  await p.goto(origin + '/cenario_municipal.html');
  await p.locator('details').evaluateAll(ns => ns.forEach(n => n.open = true));
  return p;
}
async function load(p, s) {
  await p.locator('#load').setInputFiles(file('cenario.json', s));
  await p.waitForFunction(() => document.querySelector('#status').textContent.includes('Predefinições reabertas'));
}
async function calculate(p) {
  await p.locator('#calculate').click();
  await p.waitForFunction(() => !document.querySelector('#calculate').disabled);
  assert.match(await p.locator('#status').innerText(), /Cenário calculado/);
}
async function download(p, id) {
  const event = p.waitForEvent('download'); await p.locator('#' + id).click();
  return fs.readFileSync(await (await event).path(), 'utf8');
}
const saved = async p => JSON.parse(await download(p, 'save'));
const routes = async p => JSON.parse(await download(p, 'routes'));
const scenario = layers => ({ schema:'previne-municipal-v1', options:{ allBuildings:true, speed:1, minutes:10, margin:0, mode:'manual', peoplePerBuilding:3, pointObjective:'balanced', destinationPriority:'coverage', floodType:'modelada' }, layers, sources:{} });
const close = async (p, fn) => { try { return await fn(); } finally { await p.close(); } };
async function check(id, name, fn) {
  if(process.env.NOVA_CASE_IDS && !process.env.NOVA_CASE_IDS.split(',').includes(id)) return;
  try { checks.push({ id, name, pass:true, evidence:await fn() }); }
  catch (e) { checks.push({ id, name, pass:false, error:e.message, stack:e.stack }); }
  console.log((checks.at(-1).pass ? 'PASS ' : 'FAIL ') + id + ' ' + name);
}
function localCoordinates(lon = -48.55, lat = -27.59) {
  const xy = (x,y=0) => [lon + x/(111194.92664455874*Math.cos(lat*Math.PI/180)), lat + y/111194.92664455874];
  return { xy, point:(x,y,p={}) => f('Point', xy(x,y), p), road:(points,p={}) => f('LineString', points.map(q=>xy(...q)), {highway:'residential',...p}), box:(x,y,X,Y) => rect([...xy(x,y),...xy(X,Y)]) };
}
function crossingGate(closed) {
  const {point,road} = localCoordinates();
  return scenario({ roads:fc([
    road([[-100,0],[0,0],[100,0]], {bridge:'yes',layer:1,osm_node_ids:['a','b','c']}),
    road([[0,-100],[0,0],[0,100]], {osm_node_ids:['d','e','f'],osm_node_tags:[{},closed?{barrier:'gate',foot:'no'}:{},{}]})
  ]), buildings:fc([point(-100,0,{bridge:'yes',layer:1})]), destinations:fc([point(100,0,{bridge:'yes',layer:1})]) });
}
function wetShortcut(polygons) {
  const {xy,point,road,box} = localCoordinates(), classes = Array(144).fill(1);
  for (let row=10;row<12;row++) for (let col=5;col<7;col++) classes[row*12+col]=2;
  classes[11*12]=2; // The origin touches this wet cell; the dry detour remains open.
  const s = scenario({roads:fc([road([[0,0],[100,0]]),road([[0,0],[0,60],[100,60],[100,0]])]), buildings:fc([point(0,0)]), destinations:fc([point(100,0)]), flood:{...fc(polygons?[box(40,-10,60,10),box(-10,-10,0,0)]:[]),coverage:{version:1,width:12,height:12,bbox:[...xy(-10,-10),...xy(110,110)],classes}}});
  s.options.minutes=3; return s;
}
function removedSnap(dead) {
  const {point,road,box} = localCoordinates();
  return scenario({roads:fc([road([[-100,10],[100,10]],{osm_node_ids:['g','h']}),...(dead?[road([[-10,-1],[10,-1]],{osm_node_ids:['i','j']})]:[])]), buildings:fc([point(0,0)]),destinations:fc([point(100,10)]),blocks:fc([box(-5.1,-1.5,-4.9,-.5),box(4.9,-1.5,5.1,-.5)])});
}
function maskedMargin(polygons, nearbyDemand=false) {
  const bbox=[-48.5,-.04,-48.497,-.039],edge=bbox[0]+.001,near=[edge+.0001,bbox[1]+.0005],far=[bbox[0]+.0025,bbox[1]+.0005],wet=[bbox[0]+.0005,bbox[1]+.0005];
  const s=scenario({aoi:fc([rect(bbox)]), roads:fc([f('LineString',[wet,far])]),buildings:fc([f('Point',nearbyDemand?near:wet,{pessoas:3})]),destinations:fc([f('Point',nearbyDemand?far:near,{nome:'Destino',capacidade:10,ocupacao:0})]),flood:{...fc(polygons?[rect([bbox[0],bbox[1],edge,bbox[3]])]:[]),coverage:{version:1,width:3,height:1,bbox,classes:[2,1,1]}}});
  s.options.margin=100;s.options.allBuildings=!nearbyDemand;return s;
}
function axisTiff(axis) {
  const t={width:3,height:3,bbox:[18.9,69.6,18.903,69.603],values:[30,31,32,20,21,22,10,11,12]},buf=T.writeGeoTIFF(t),v=new DataView(buf);
  if(axis!=null) for(let i=0;i<v.getUint16(8,true);i++) {
    const pos=10+i*12,tag=v.getUint16(pos,true),off=v.getUint32(pos+8,true);
    if(tag===33550)v.setFloat64(off+axis*8,-v.getFloat64(off+axis*8,true),true);
    if(tag===33922)v.setFloat64(off+24+axis*8,axis===0?t.bbox[2]:t.bbox[1],true);
  }
  return Buffer.from(buf);
}
function rasterScenario() {
  const west=[18.9005,69.6015],east=[18.9025,69.6015],s=scenario({aoi:fc([rect([18.9,69.6,18.903,69.603])]),roads:fc([f('LineString',[west,east],{highway:'residential'})]),buildings:fc([f('Point',west,{pessoas:3})])});
  Object.assign(s.options,{mode:'automatico',destinationPriority:'higher',minElevationGain:1,floodType:'observada'});return s;
}
async function importTiff(p,axis) {
  const name='orientacao-'+(axis==null?'padrao':axis)+'.tif';
  await p.locator('#terrainFile').setInputFiles(file(name,axisTiff(axis),'image/tiff'));
  await p.waitForFunction(name=>document.querySelector('#terrainInfo').textContent.includes(name),name);
}
const placeResult=(name='Rio Branco',relation=false)=>[{lat:'-9.975',lon:'-67.812',display_name:name+', Acre, Brasil',boundingbox:relation?['-10.5','-9.5','-68','-67']:['-9.98','-9.97','-67.82','-67.81'],osm_type:relation?'relation':'node',osm_id:1}];
function deferred() { let resolve; const promise=new Promise(r=>resolve=r); return {promise,resolve}; }
async function delayGeocoder(p,relation=false) {
  const entered=deferred(),release=deferred(),finished=deferred();
  await p.route('**/nominatim.openstreetmap.org/search*',async r=>{
    if(relation)return r.fulfill({json:placeResult('Rio Branco',true)});
    entered.resolve();await release.promise;try{await r.fulfill({json:placeResult()});}catch{}finally{finished.resolve();}
  });
  if(relation) {
    await p.route('**/api/0.6/relation/1.json',r=>r.fulfill({json:{elements:[{members:[{type:'node',role:'admin_centre',ref:2}]}]}}));
    await p.route('**/api/0.6/node/2.json',async r=>{entered.resolve();await release.promise;try{await r.fulfill({json:{elements:[{lon:-67.81,lat:-9.97}]}});}catch{}finally{finished.resolve();}});
  }
  return {entered,release,finished};
}
async function view(p) {
  await p.waitForFunction(()=>!auditMap._animatingZoom && !(auditMap._panAnim && auditMap._panAnim._inProgress));
  return p.evaluate(()=>({municipality:document.querySelector('#municipality').value,status:document.querySelector('#status').textContent,results:document.querySelector('#placeResults').textContent,center:[auditMap.getCenter().lat,auditMap.getCenter().lng]}));
}
async function reset(p) {
  await p.locator('#reset').click();
  // setView can schedule an animation on the next frame; wait for the user-visible target.
  await p.waitForFunction(()=>Math.abs(auditMap.getCenter().lat+14)<1e-8 && Math.abs(auditMap.getCenter().lng+53)<1e-8);
}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--no-sandbox'],...(process.env.NOVA_ORIGIN&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
  await check('HG01','GeoTIFF assinado preserva centros e não transforma descida em destino alto',async()=>{
    const p=await page();return close(p,async()=>{
      const samples=[];
      for(const axis of [null,0,1]) {
        await load(p,rasterScenario());await importTiff(p,axis);
        const t=(await saved(p)).terrain;
        const coords=axis===1?[[18.9015,69.6005]]:[[18.9005,69.6015],[18.9025,69.6015]];
        const values=await p.evaluate(({t,coords})=>coords.map(q=>CenarioEngine.elevationAt(t,q)),{t,coords});
        samples.push({axis,values});
        const truth=axis===1?[31]:axis===0?[22,20]:[20,22];
        values.forEach((v,i)=>assert(Math.abs(v-truth[i])<1e-6,`axis ${axis}: ${v} != ${truth[i]}`));
        if(axis!==1){await calculate(p);const g=await routes(p);assert.equal(g.metadata.summary.served,axis===0?0:3);}
      }
      return samples;
    });
  });
  await check('HG02','Máscara e polígono equivalentes têm mesma margem e demanda, inclusive após salvar/reabrir',async()=>{
    const p=await page();return close(p,async()=>{
      const evidence=[];
      for(const demand of [false,true])for(const polygons of [true,false]){
        await load(p,maskedMargin(polygons,demand));const pack=await saved(p);await load(p,pack);await calculate(p);const g=await routes(p);
        assert.equal(g.metadata.summary.people,demand?0:3);assert.equal(g.metadata.summary.served,0);
        assert.deepEqual(g.metadata.floodCoverage.classes,[2,1,1]);
        evidence.push({demand,polygons,summary:g.metadata.summary});
      }return evidence;
    });
  });
  await check('N01','Portão térreo bloqueia só sua rede; ponte independente permanece utilizável',async()=>{
    const p=await page();return close(p,async()=>{
      const evidence=[];for(const closed of [false,true]){await load(p,crossingGate(closed));await calculate(p);const g=await routes(p);assert.equal(g.metadata.summary.served,3);assert(Math.abs(g.features[0].properties.tempo_min*60-200)<.01);evidence.push({closed,summary:g.metadata.summary});}return evidence;
    });
  });
  await check('N02','Atalho molhado permitido funciona com máscara e é recusado quando há exclusão de inundação',async()=>{
    const p=await page();return close(p,async()=>{
      const evidence=[];for(const polygons of [true,false]){await load(p,wetShortcut(polygons));await calculate(p);const g=await routes(p);assert.equal(g.metadata.summary.served,3);assert(g.features[0].properties.intersecta_mancha);assert(Math.abs(g.features[0].properties.tempo_min*60-100)<.01);await p.locator('#excludeFlood').check();await calculate(p);assert.equal((await routes(p)).metadata.summary.served,0);evidence.push({polygons,seconds:g.features[0].properties.tempo_min*60});}return evidence;
    });
  });
  await check('N03','Via próxima podada não oculta acesso alternativo livre nem permite saltar bloqueio',async()=>{
    const p=await page();return close(p,async()=>{
      const evidence=[];for(const dead of [false,true]){await load(p,removedSnap(dead));await calculate(p);const g=await routes(p);assert.equal(g.metadata.summary.served,3);assert(Math.abs(g.features[0].properties.tempo_min*60-110)<.01);evidence.push({dead,seconds:g.features[0].properties.tempo_min*60});}
      const blocked=removedSnap(true),{box}=localCoordinates();blocked.layers.blocks.features.push(box(-1000,4,1000,6));await load(p,blocked);await calculate(p);assert.equal((await routes(p)).metadata.summary.served,0);return evidence;
    });
  });
  await check('OI01','Busca/sede tardias respeitam reset, consulta nova e cenário carregado com exportações',async()=>{
    const cases=[],failures=[];
    for(const variant of ['reset','query','load','seat']) {
      const p=await page();try {
        const gate=await delayGeocoder(p,variant==='seat');
        await p.locator('#placeQuery').fill('Rio Branco, AC');await p.locator('#placeSearch').click();await gate.entered.promise;
        let before,csv;
        if(variant==='reset'||variant==='seat'){await reset(p);before=await view(p);}
        if(variant==='query'){await p.locator('#placeQuery').fill('Manaus, AM');before=await view(p);}
        if(variant==='load'){const s=removedSnap(false);s.options.municipality='Cenário novo de Manaus';await load(p,s);await calculate(p);before=await view(p);csv=await download(p,'csv');}
        gate.release.resolve();await gate.finished.promise;
        await p.waitForFunction(()=>!document.querySelector('#placeSearch').disabled);
        const after=await view(p);
        if(variant==='query'){assert(!after.results.includes('Rio Branco'),'resposta da consulta antiga foi aplicada');assert.notEqual(after.municipality,'Manaus','consulta nova foi usada para nomear coordenadas antigas');}
        else {assert.equal(after.municipality,before.municipality);assert.deepEqual(after.center,before.center);assert.equal(after.status,before.status);}
        if(variant==='load'){assert.equal(await download(p,'csv'),csv);assert.equal((await routes(p)).metadata.summary.served,3);}
        cases.push({variant,pass:true});
      }catch(e){cases.push({variant,pass:false,error:e.message});failures.push(variant+': '+e.message);}
      finally{await p.close();}
    }
    for(const variant of ['list','selection','selection_order']) {
      const p=await page();try {
        const selecting=variant.startsWith('selection');
        const entered=deferred(),release=deferred(),finished=deferred();
        const places=placeResult();
        if(selecting) places.push({...placeResult('Outro município',true)[0],osm_id:3});
        await p.route('**/nominatim.openstreetmap.org/search*',r=>r.fulfill({json:places}));
        if(selecting) {
          await p.route('**/api/0.6/relation/3.json',r=>r.fulfill({json:{elements:[{members:[{type:'node',role:'admin_centre',ref:4}]}]}}));
          await p.route('**/api/0.6/node/4.json',async r=>{entered.resolve();await release.promise;try{await r.fulfill({json:{elements:[{lon:-67.81,lat:-9.97}]}});}catch{}finally{finished.resolve();}});
        }
        await p.locator('#placeQuery').fill('Rio Branco, AC');await p.locator('#placeSearch').click();
        await p.waitForFunction(()=>!document.querySelector('#placeSearch').disabled);
        if(selecting){await p.locator('#placeResults button').nth(1).click();await entered.promise;if(variant==='selection')await reset(p);else await p.locator('#placeResults button').nth(0).click();}
        else {const s=removedSnap(false);s.options.municipality='Município novo';await load(p,s);await calculate(p);}
        const before=await view(p);
        if(selecting){release.resolve();await finished.promise;await p.waitForTimeout(50);}
        const after=await view(p);
        assert.equal(await p.locator('#placeResults button').count(),variant==='selection_order'?2:0,'lista antiga continuou utilizável');
        assert.equal(after.municipality,before.municipality);assert.deepEqual(after.center,before.center);assert.equal(after.status,before.status);
        cases.push({variant,pass:true});
      }catch(e){cases.push({variant,pass:false,error:e.message});failures.push(variant+': '+e.message);}
      finally{await p.close();}
    }
    fs.writeFileSync(path.join(out,'OI01-variants.json'),JSON.stringify(cases,null,2));
    assert.deepEqual(failures,[]);return cases;
  });
  assert.deepEqual(pageErrors,[],'sem erros de execução de página');
})().catch(e=>{checks.push({id:'HARNESS',pass:false,error:e.message,stack:e.stack});}).finally(async()=>{
  if(browser)await browser.close();server.close();
  const report={checks,pageErrors,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length};
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(report.failed)process.exitCode=1;
});
