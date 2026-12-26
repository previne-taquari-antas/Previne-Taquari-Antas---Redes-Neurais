// Regressões da revisão interdisciplinar: estado, leitura assíncrona e inspeção por teclado.
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict');
const T = require('../../assets/js/cenario_terreno.js');
const root = path.resolve(__dirname, '../..');
const out = process.env.INTERFACE_REPORT_DIR || '/tmp/previne-revisao-interface';
fs.mkdirSync(out, { recursive: true });
const f = (type, coordinates, properties = {}) => ({ type: 'Feature', geometry: { type, coordinates }, properties });
const fc = features => ({ type: 'FeatureCollection', features });
const file = (name, data, mimeType = 'application/json') => ({ name, mimeType, buffer: Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data)) });
const polygon = ([w,s,e,n]) => f('Polygon', [[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
const scene = {
  schema: 'previne-municipal-v1',
  options: { municipality:'Ensaio de interface', allBuildings:true, mode:'manual', margin:0, minutes:20,
    speed:.9, peoplePerBuilding:3, enforceCapacity:false, excludeFlood:false, destinationPriority:'coverage', handLevel:8 },
  layers: { roads:fc([f('LineString', [[0,0],[.001,0],[.002,0],[.003,0]], {highway:'residential'})]),
    buildings:fc([f('Point',[0,0],{pessoas:3}),f('Point',[.001,0],{pessoas:2})]),
    destinations:fc([f('Point',[.003,0],{nome:'Abrigo de teste',tipo:'abrigo',capacidade:20,ocupacao:0})]) },
};
const server = http.createServer((req,res) => {
  const p = path.resolve(root, '.' + decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) { res.statusCode=404; return res.end(); }
  res.setHeader('Content-Type', ({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css'})[path.extname(p)] || 'application/octet-stream');
  res.end(fs.readFileSync(p));
});
let browser;
const checks=[], errors=[];
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,headless:true,args:['--no-sandbox']});
  const p=await browser.newPage({viewport:{width:1440,height:1000}});
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('https://cdn.jsdelivr.net/npm/**', r=>{
    const dependency=r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''),dependencyPath=path.join(__dirname,'node_modules',dependency);
    if(dependency==='leaflet/dist/leaflet.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(dependencyPath,'utf8')+'\n;(()=>{const map=L.map,group=L.featureGroup;L.map=(...args)=>(window.__scenarioMap=map(...args));L.featureGroup=(...args)=>{const layer=group(...args);window.__scenarioEditable ||= layer;return layer;};})();'});
    return r.fulfill({path:dependencyPath});
  });
  await p.route('https://tile.openstreetmap.org/**', r=>r.abort());
  // Adia exclusivamente a entrega do resultado, preservando engine e worker reais.
  await p.route('**/cenario_worker.js*',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,'assets/js/cenario_worker.js'),'utf8').replace('self.postMessage({ id, result });','setTimeout(() => self.postMessage({ id, result }), 250);')}));
  await p.goto(`http://127.0.0.1:${server.address().port}/cenario_municipal.html`);
  await p.locator('details').evaluateAll(ns=>ns.forEach(n=>n.open=true));
  const load=async s=>{await p.locator('#load').setInputFiles(file('scene.json',s));await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Predefinições reabertas'));};
  const download=async id=>{const d=p.waitForEvent('download');await p.locator('#'+id).click();return fs.readFileSync(await(await d).path(),'utf8');};
  const save=async()=>JSON.parse(await download('save'));
  const calculate=async()=>{await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);};
  const success=async()=>{await calculate();assert.match(await p.locator('#status').innerText(),/Cenário calculado/);};
  const reset=async()=>{p.once('dialog',d=>d.accept());await p.locator('#reset').click();};

  await load(scene);
  assert.equal(await p.locator('#handLevel').inputValue(),'8');
  assert.equal(await p.locator('#autoLevel').inputValue(),'8');
  await success();
  await p.locator('#autoLevel').fill('20');
  assert.equal(await p.locator('#handLevel').inputValue(),'20');
  assert(await p.locator('#csv').isDisabled()); assert(await p.locator('#routes').isDisabled());
  await reset();
  assert.equal(await p.locator('#autoLevel').inputValue(),'2');
  assert.equal(await p.locator('#handLevel').inputValue(),'2');
  checks.push('load/reset sincronizam alturas; editar a altura principal invalida relatórios');

  const handScene=structuredClone(scene);
  handScene.options.floodType='hand';handScene.options.handLevel=2;handScene.options.drainArea=10;
  handScene.layers.flood=fc([polygon([.0013,-.0003,.0017,.0003])]);
  handScene.handConfiguration={level:2,drainArea:10};
  await load(handScene);await success();
  await p.locator('#handLevel').fill('30');await calculate();
  assert.match(await p.locator('#status').innerText(),/mancha HAND está desatualizada/);
  assert(await p.locator('#csv').isDisabled());
  const staleSaved=await save();assert.equal(staleSaved.handStale,true);
  await load(staleSaved);await calculate();assert.match(await p.locator('#status').innerText(),/mancha HAND está desatualizada/);
  await load(handScene);await success();
  await p.locator('#drainArea').fill('1');await calculate();assert.match(await p.locator('#status').innerText(),/mancha HAND está desatualizada/);
  checks.push('mancha HAND obsoleta é recusada, inclusive após salvar/reabrir; parâmetros originais permitem reutilização');

  await load(scene);
  await p.locator('#calculate').click();
  await p.locator('#autoLevel').fill('21');
  await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);
  assert(await p.locator('#csv').isDisabled());
  assert.match(await p.locator('#status').innerText(),/alterada durante o cálculo/);
  checks.push('resposta do worker é descartada se a altura mudar durante o cálculo');

  await load(scene);await success();
  await p.locator('#buildingIndex').focus();await p.keyboard.press('ArrowUp');
  assert.equal(await p.locator('#buildingIndex').inputValue(),'2');
  await p.keyboard.press('Enter');
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Edificação 2/);
  assert(await p.locator('path[stroke="#6c2a98"]').count());
  const outside=structuredClone(scene);outside.options.allBuildings=false;outside.layers.flood=fc([polygon([.01,.01,.02,.02])]);
  await load(outside);await success();
  await p.locator('#buildingIndex').fill('2');await p.locator('#buildingIndex').press('Enter');
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Edificação 2.*Fora da demanda/);
  assert.equal(await p.locator('path[stroke="#6c2a98"]').count(),0);
  // One inspector and a fixed set of controls, including zoom-to-filter.
  assert((await p.locator('#buildingInspector button,input#buildingIndex').count())<=5);
  checks.push('teclado abre qualquer edificação e sua rota/situação, com número fixo de controles');

  // camadas são lidas com arrayBuffer; cenários salvos, com text
  await p.evaluate(()=>{for(const como of ['text','arrayBuffer']){const original=Blob.prototype[como];File.prototype[como]=function(){if(!this.name.startsWith('slow'))return original.call(this);window.__reading=this.name;return new Promise(resolve=>window.__releaseRead=async()=>resolve(await original.call(this)));};}});
  await p.locator('#layerKind').selectOption('buildings');
  await p.locator('#upload').setInputFiles(file('slow.geojson',fc([f('Point',[.002,.0001],{pessoas:99})])));
  await p.waitForFunction(()=>window.__reading==='slow.geojson');await reset();
  await p.evaluate(()=>window.__releaseRead());
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('descartados'));
  assert.deepEqual(Object.keys((await save()).layers),[]);
  checks.push('reset descarta leitura vetorial tardia');

  await p.locator('#load').setInputFiles(file('slow-preset.json',scene));
  await p.waitForFunction(()=>window.__reading==='slow-preset.json');
  await p.locator('#reset').click();await p.evaluate(()=>window.__releaseRead());
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('descartados'));
  assert.deepEqual(Object.keys((await save()).layers),[]);
  checks.push('reset descarta leitura tardia de predefinições');

  await p.locator('#upload').setInputFiles(file('slow-older.geojson',fc([f('Point',[.002,0],{pessoas:99})])));
  await p.waitForFunction(()=>window.__reading==='slow-older.geojson');
  await p.locator('#upload').setInputFiles(file('newer.geojson',fc([f('Point',[.001,0],{pessoas:7})])));
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Camada importada'));
  await p.evaluate(async()=>{await window.__releaseRead();await new Promise(r=>setTimeout(r,500));}); // a leitura antiga é ignorada em silêncio
  assert.equal((await save()).layers.buildings.features[0].properties.pessoas,7);
  checks.push('importação mais recente prevalece sobre leitura anterior');

  const n=21,bbox=[0,0,.004,.004],terrain={width:n,height:n,bbox,values:Array.from({length:n*n},(_,i)=>(20-Math.floor(i/n))*2)};
  const generated=structuredClone(scene);generated.layers.aoi=fc([polygon(bbox)]);generated.layers.roads=fc([f('LineString',[[.002,.001],[.002,.002],[.002,.0038]],{highway:'residential'})]);generated.layers.buildings=fc([f('Point',[.002,.002],{pessoas:3})]);generated.layers.destinations=fc([f('Point',[.002,.0038],{nome:'Ponto alto',capacidade:10,ocupacao:0})]);generated.options.allBuildings=false;generated.options.handLevel=2;
  await load(generated);
  await p.locator('#terrainFile').setInputFiles(file('slope.tif',Buffer.from(T.writeGeoTIFF(terrain)),'image/tiff'));
  await p.waitForFunction(()=>document.querySelector('#terrainInfo').textContent.includes('slope.tif'));
  await p.route('**/api/interpreter',r=>r.fulfill({json:{elements:[{type:'way',id:1,tags:{waterway:'river'},geometry:[{lon:0,lat:.00005},{lon:.004,lat:.00005}]}]}}));
  await p.locator('#generateHand').click();
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Condicionando terreno'));
  await p.locator('#autoLevel').fill('30');
  await p.waitForFunction(()=>!document.querySelector('#generateHand').disabled);
  assert.equal((await save()).layers.flood,undefined);
  await p.locator('#generateHand').click();await p.waitForFunction(()=>!document.querySelector('#generateHand').disabled);
  assert.match(await p.locator('#status').innerText(),/Mancha gerada pelo terreno/);
  const hand=await save();assert.equal(hand.handConfiguration.level,30);assert.equal(hand.handStale,false);
  assert.match(hand.sources.flood,/nível 30 m/);
  await success();
  assert.equal(JSON.parse(await download('routes')).metadata.summary.people,3);
  await p.screenshot({path:path.join(out,'keyboard-and-hand.png'),fullPage:true});
  checks.push('geração tardia não instala HAND antigo; regenerar usa os parâmetros e a mancha atualizados');

  const terrainSaved=await save();terrainSaved.terrain.values[0]=null;
  await load(terrainSaved);
  assert.equal((await save()).terrain.values[0],null);
  const nodataDownload=p.waitForEvent('download');await p.locator('#downloadTerrain').click();
  const nodataBytes=fs.readFileSync(await(await nodataDownload).path()),{fromArrayBuffer}=await import('geotiff');
  const nodataTiff=await fromArrayBuffer(nodataBytes.buffer.slice(nodataBytes.byteOffset,nodataBytes.byteOffset+nodataBytes.byteLength));
  assert(Number.isNaN((await(await nodataTiff.getImage()).readRasters())[0][0]));
  const malformed=structuredClone(terrainSaved);malformed.terrain.values.pop();
  await p.locator('#load').setInputFiles(file('invalid-terrain.json',malformed));
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Terreno salvo inválido'));
  assert.equal((await save()).terrain.values.length,terrainSaved.terrain.values.length);
  checks.push('save/load preserva grade e NoData; grade inconsistente é recusada sem substituir o terreno');

  await reset();
  const largeFile=path.join(out,'native-large.tif');
  fs.writeFileSync(largeFile,Buffer.from(T.writeGeoTIFF({width:3000,height:3000,bbox:[0,0,1,1],values:new Float32Array(9000000).fill(42)})));
  await p.evaluate(()=>{window.__terrainReads=[];const read=FileReader.prototype.readAsArrayBuffer;FileReader.prototype.readAsArrayBuffer=function(blob){window.__terrainReads.push(blob.size);return read.call(this,blob);};});
  await p.locator('#terrainFile').setInputFiles(largeFile);
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('MDT selecionado sem reduzir'));
  assert.equal((await save()).terrain,null);
  assert((await p.evaluate(()=>window.__terrainReads.reduce((a,b)=>a+b,0)))<1024*1024);
  await p.locator('#areaUpload').setInputFiles(file('crop.geojson',fc([polygon([.499,.499,.501,.501])])));
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Camada importada'));
  await calculate();
  const cropped=await save();
  assert(cropped.terrain.width<100 && cropped.terrain.height<100); // área com 1,5 km de folga em volta, não os 3000 × 3000 do arquivo
  assert(cropped.terrain.values.every(v=>v===42));
  assert.equal(cropped.terrain.resampling,'none');
  await reset();
  await p.locator('#terrainFile').setInputFiles(largeFile);
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('MDT selecionado sem reduzir'));
  await p.locator('#areaUpload').setInputFiles(file('late-crop.geojson',fc([polygon([.499,.499,.501,.501])])));
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Camada importada'));
  await p.evaluate(()=>{window.__holdTerrainRead=true;const read=FileReader.prototype.readAsArrayBuffer;FileReader.prototype.readAsArrayBuffer=function(blob){if(window.__holdTerrainRead){window.__terrainReadHeld=true;window.__releaseTerrainRead=()=>{window.__holdTerrainRead=false;read.call(this,blob);};return;}return read.call(this,blob);};});
  await p.locator('#calculate').click();await p.waitForFunction(()=>window.__terrainReadHeld);
  await reset();await p.evaluate(()=>window.__releaseTerrainRead());
  await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);
  assert.match(await p.locator('#terrainInfo').innerText(),/Nenhum terreno/);
  assert.deepEqual(Object.keys((await save()).layers),[]);
  checks.push('MDT nativo >4M células e >25MiB aguarda AOI sem ler pixels; recorte mantém resolução e reset cancela pendência');

  const unknownScene=structuredClone(scene);
  unknownScene.options.allBuildings=false;
  unknownScene.layers.roads=fc([f('LineString',[[.0005,.0005],[.0025,.0005]],{highway:'residential'})]);
  unknownScene.layers.buildings=fc([f('Point',[.0005,.0005],{pessoas:3}),f('Point',[.0015,.0005],{pessoas:5})]);
  unknownScene.layers.destinations=fc([f('Point',[.0025,.0005],{nome:'Exposição desconhecida',capacidade:20,ocupacao:0})]);
  unknownScene.layers.flood={...fc([]),coverage:{version:1,width:3,height:1,bbox:[0,0,.003,.001],classes:[0,0,0]}};
  await load(unknownScene);await calculate();
  assert.match(await p.locator('#status').innerText(),/Demanda não determinada/);
  assert.match(await p.locator('#results').innerText(),/8\s+pessoas em 2 edificações com exposição indeterminada/);
  assert.equal(await p.locator('#buildingInspector').count(),1);
  await p.locator('#buildingIndex').focus();await p.keyboard.press('Enter');
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Edificação 1.*3 pessoas.*Exposição indeterminada/);
  await p.locator('#buildingIndex').focus();await p.keyboard.press('ArrowUp');await p.keyboard.press('Enter');
  await p.waitForFunction(()=>document.querySelectorAll('.leaflet-popup-content').length===1);
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Edificação 2.*5 pessoas.*Exposição indeterminada/);
  assert.equal(await p.locator('path[stroke="#6c2a98"]').count(),0);
  assert(await p.locator('#csv').isDisabled());assert(await p.locator('#routes').isDisabled());
  await p.screenshot({path:path.join(out,'all-unknown-keyboard.png'),fullPage:true});
  checks.push('toda demanda indeterminada (2 edificações, 8 pessoas) permanece inspecionável por teclado sem rota ou atendimento falso');

  await load(scene);await success();
  const original=await save();delete original.savedAt;
  const originalMap=await p.locator('#layers').innerText(),originalResults=await p.locator('#results').innerText();
  const invalidMutations=[
    candidate=>{candidate.sources={roads:{name:'tipo inesperado'}};},
    candidate=>{candidate.options.allBuildings='false';},
    candidate=>{candidate.options.speed=10;},
    candidate=>{candidate.layers.flood={...fc([polygon([.01,.01,.02,.02])]),metadata:[]};},
    candidate=>{candidate.generatedFloodArea=[0,0,-1,1];},
  ];
  for(let i=0;i<invalidMutations.length;i++){
    const candidate=structuredClone(scene);
    candidate.options.municipality='Cenário inválido não deve substituir';
    candidate.layers.buildings.features.push(f('Point',[.002,0],{pessoas:99}));
    invalidMutations[i](candidate);
    await p.locator('#load').setInputFiles(file('invalid-transaction-'+i+'.json',candidate));
    await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);
    assert.match(await p.locator('#status').innerText(),/Predefinições inválidas/);
    const preserved=await save();delete preserved.savedAt;
    assert.deepEqual(preserved,original);
    assert.equal(await p.locator('#layers').innerText(),originalMap);
    assert.equal(await p.locator('#results').innerText(),originalResults);
    assert.equal(await p.locator('#municipality').inputValue(),scene.options.municipality);
    assert.equal(await p.locator('#handLevel').inputValue(),String(scene.options.handLevel));
    assert.equal(await p.locator('#autoLevel').inputValue(),String(scene.options.handLevel));
    assert(await p.locator('#csv').isEnabled());assert(await p.locator('#routes').isEnabled());
  }
  await p.screenshot({path:path.join(out,'invalid-load-preserves-scenario.png'),fullPage:true});
  checks.push('load atômico recusa sources/opções/metadados/extensões inválidos e preserva save, mapa, controles, camadas e resultado anteriores');

  const derivedScene=structuredClone(scene);
  derivedScene.options.floodType='hand';derivedScene.options.floodEvent='HAND anterior';
  derivedScene.handConfiguration={level:8,drainArea:10};
  derivedScene.layers.flood={...fc([polygon([.0005,-.0002,.0015,.0002])]),coverage:{version:1,width:3,height:1,bbox:[0,-.001,.003,.001],classes:[2,1,1]}};
  await load(derivedScene);await success();
  const derivedBefore=await save();delete derivedBefore.savedAt;
  const editableDerived=await p.evaluate(()=>window.__scenarioEditable.getLayers().filter(layer=>layer._scenarioKind==='flood').length);
  assert.equal(editableDerived,0,'camada derivada não deve integrar o grupo de edição vetorial');
  await p.locator('#drawKind').selectOption('flood');await p.locator('#draw').click();
  assert.match(await p.locator('#status').innerText(),/somente leitura/);
  const derivedAfter=await save();delete derivedAfter.savedAt;assert.deepEqual(derivedAfter,derivedBefore);
  assert(await p.locator('#csv').isEnabled());assert(await p.locator('#routes').isEnabled());
  // Um evento atrasado também não pode anexar geometria à camada derivada.
  await p.evaluate(()=>window.__scenarioMap.fire('draw:created',{layer:L.polygon([[.0005,.002],[.0005,.0025],[.0008,.0025]])}));
  const afterLateDraw=await save();delete afterLateDraw.savedAt;assert.deepEqual(afterLateDraw,derivedBefore);
  await p.locator('#layers li').filter({hasText:'Inundação:'}).getByRole('button',{name:'Remover'}).click();
  await p.locator('#draw').click();
  await p.evaluate(()=>window.__scenarioMap.fire('draw:created',{layer:L.polygon([[.0005,.002],[.0005,.0025],[.0008,.0025]])}));
  const manualReplacement=await save();
  assert.equal(manualReplacement.layers.flood.features.length,1);assert.equal(manualReplacement.layers.flood.coverage,undefined);
  assert.equal(manualReplacement.layers.flood.metadata,undefined);assert.equal(manualReplacement.handConfiguration,null);
  assert.equal(manualReplacement.options.floodType,'modelada');assert.equal(manualReplacement.options.floodEvent,'');
  assert.equal(await p.evaluate(()=>window.__scenarioEditable.getLayers().filter(layer=>layer._scenarioKind==='flood').length),1);
  await p.evaluate(()=>{const layer=window.__scenarioEditable.getLayers().find(layer=>layer._scenarioKind==='flood');layer.setLatLngs([[[.00055,.002],[.00055,.0026],[.00085,.0026]]]);window.__scenarioMap.fire('draw:edited',{layers:L.featureGroup([layer])});});
  assert.notDeepEqual((await save()).layers.flood.features[0].geometry,manualReplacement.layers.flood.features[0].geometry);
  await p.evaluate(()=>{const layer=window.__scenarioEditable.getLayers().find(layer=>layer._scenarioKind==='flood');window.__scenarioMap.fire('draw:deleted',{layers:L.featureGroup([layer])});});
  assert.equal((await save()).layers.flood.features.length,0);
  checks.push('HAND/cobertura derivados são somente leitura; desenho manual exige substituição e a camada municipal nova continua editável');

  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({checks,errors},null,2));
  console.log(checks.map((s,i)=>`${i+1}. PASS ${s}`).join('\n'));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.close();});
