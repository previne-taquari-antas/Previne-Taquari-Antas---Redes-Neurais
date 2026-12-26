// Reproduções de interface da auditoria de 02/12/2026, com dados sintéticos.
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict'), T = require('../../assets/js/cenario_terreno.js');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req,res) => {
  const file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type', {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'}[path.extname(file)]||'application/octet-stream');
  res.end(fs.readFileSync(file));
});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties});
const fc=features=>({type:'FeatureCollection',features});
const polygon=([w,s,e,n])=>f('Polygon',[[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
const file=(name,buffer,mimeType='application/json')=>({name,buffer:Buffer.isBuffer(buffer)?buffer:Buffer.from(buffer),mimeType});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const checks=[];
const awaitStart=async(d)=>{let timer;try{await Promise.race([d.promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Requisição de teste não iniciou em15s')),15000);})]);}finally{clearTimeout(timer);}};
let browser;
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin=process.env.CORRECOES_ORIGIN || 'http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--no-sandbox'],
    ...(process.env.CORRECOES_ORIGIN && process.env.HTTPS_PROXY ? {proxy:{server:process.env.HTTPS_PROXY}} : {})});
  const errors=[];
  async function page(){
    const p=await browser.newPage({viewport:{width:1440,height:1000}});
    p.on('pageerror',e=>errors.push(e.message));
    await p.route(u=>u.hostname!=='127.0.0.1'&&!process.env.CORRECOES_ORIGIN,r=>r.abort()); // sem complemento real da internet
    await p.route('https://cdn.jsdelivr.net/npm/**',async r=>{
      const dep=r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,'');
      await r.fulfill({path:path.join(__dirname,'node_modules',dep)});
    });
    await p.route('https://tile.openstreetmap.org/**',r=>r.abort());
    await p.goto(origin+'/cenario_municipal.html');
    await p.locator('details').evaluateAll(nodes=>nodes.forEach(el=>el.open=true));
    return p;
  }
  async function area(p,bbox){
    await p.locator('#areaUpload').setInputFiles(file('area.geojson',JSON.stringify(fc([polygon(bbox)]))));
    await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Camada importada'));
  }
  async function save(p){const d=p.waitForEvent('download');await p.locator('#save').click();return JSON.parse(fs.readFileSync(await(await d).path(),'utf8'));}
  async function load(p,s){await p.locator('#load').setInputFiles(file('cenario.json',JSON.stringify(s)));await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Predefinições reabertas'));}
  async function calculate(p){await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);assert.match(await p.locator('#status').innerText(),/Cenário calculado/);}
  const a=[-51.735,-29.17,-51.731,-29.166],b=[-51.635,-29.07,-51.631,-29.066];
  let p=await page();
  // Raster válido, depois raster com matriz de rotação válida: a falha deve
  // preservar o terreno previamente aceito, sem permitir dados mal posicionados.
  await area(p,a);
  const bytes=Buffer.from(T.writeGeoTIFF({width:9,height:9,bbox:a,values:Array(81).fill(100)}));
  await p.locator('#terrainFile').setInputFiles(file('normal.tif',bytes,'image/tiff'));
  await p.waitForFunction(()=>document.querySelector('#terrainInfo').textContent.includes('normal.tif'));
  assert((await p.locator('#roadTypes').inputValue()).split(',').includes('cycleway'));
  assert(await p.locator('#showTerrain').isEnabled());assert(await p.locator('#showTerrain').isChecked());
  await p.locator('.terrain-overlay').waitFor({state:'visible'});
  assert.match(await p.locator('.terrain-legend').innerText(),/Cotas do terreno/);
  await p.locator('#showTerrain').uncheck();assert.equal(await p.locator('.terrain-overlay').count(),0);
  await p.locator('#showTerrain').check();assert.equal(await p.locator('.terrain-overlay').count(),1);
  checks.push('terrain elevation overlay is available and can be toggled without recalculating');
  const offset=(bytes.length+7)&~7,rotated=Buffer.alloc(offset+128);bytes.copy(rotated);
  for(let i=0;i<rotated.readUInt16LE(8);i++){
    const pos=10+12*i;
    if(rotated.readUInt16LE(pos)===33550){rotated.writeUInt16LE(34264,pos);rotated.writeUInt32LE(16,pos+4);rotated.writeUInt32LE(offset,pos+8);}
  }
  [.0002,.00005,0,a[0],.00005,-.0002,0,a[3],0,0,1,0,0,0,0,1].forEach((v,i)=>rotated.writeDoubleLE(v,offset+8*i));
  const {fromArrayBuffer}=await import('geotiff');
  const verify=await fromArrayBuffer(rotated.buffer.slice(rotated.byteOffset,rotated.byteOffset+rotated.byteLength));
  assert.equal((await verify.getImage()).getFileDirectory().ModelTransformation[1],.00005);
  await p.locator('#terrainFile').setInputFiles(file('rotated.tif',rotated,'image/tiff'));
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('rotação'));
  assert.match(await p.locator('#terrainInfo').innerText(),/normal.tif/);
  checks.push('rotated GeoTIFF rejected, previous terrain preserved');
  await area(p,b);await p.locator('#downloadTerrain').click();
  assert(await p.locator('#showTerrain').isDisabled());assert.equal(await p.locator('.terrain-overlay').count(),0);
  assert.match(await p.locator('#status').innerText(),/fora da área atual/);
  checks.push('export of terrain outside current area blocked');
  await p.close();
  // Atraso controlado da imagem de terreno: trocar a área não pode instalar A.
  p=await page();await area(p,a);
  const png=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.fillStyle='rgb(128,100,0)';g.fillRect(0,0,256,256);return c.toDataURL().split(',')[1];});
  let started=deferred(),release=deferred();
  await p.route('https://s3.amazonaws.com/elevation-tiles-prod/**',async r=>{started.resolve();await release.promise;await r.fulfill({body:Buffer.from(png,'base64'),contentType:'image/png'});});
  await p.locator('#copernicus').click();await awaitStart(started);
  await area(p,b);release.resolve();
  await p.waitForFunction(()=>!document.querySelector('#copernicus').disabled);
  assert.match(await p.locator('#status').innerText(),/dados anteriores foram descartados/);
  assert.match(await p.locator('#terrainInfo').innerText(),/Nenhum terreno/);
  checks.push('terrain response discarded after area change');await p.close();
  // A mesma proteção deve existir na consulta OSM, antes de qualquer gravação.
  p=await page();await area(p,a);started=deferred();release=deferred();
  const osm={elements:[{type:'way',id:1,tags:{highway:'residential'},geometry:[{lon:a[0],lat:a[1]},{lon:a[2],lat:a[1]}]}]};
  await p.route('**/api/interpreter',async r=>{started.resolve();await release.promise;await r.fulfill({json:osm});});
  await p.locator('#osmDownload').click();await awaitStart(started);await area(p,b);release.resolve();
  await p.waitForFunction(()=>!document.querySelector('#osmDownload').disabled);
  assert.match(await p.locator('#status').innerText(),/dados anteriores foram descartados/);
  assert.equal((await save(p)).layers.roads,undefined);
  checks.push('OSM response discarded after area change');await p.close();
  // Resposta válida vazia é diferente de erro. O fallback deve mostrar seu valor.
  p=await page();const hbox=[-51.74,-29.18,-51.72,-29.16];await area(p,hbox);
  await p.locator('#terrainFile').setInputFiles(file('flat.tif',Buffer.from(T.writeGeoTIFF({width:9,height:9,bbox:hbox,values:Array(81).fill(-5)})),'image/tiff'));
  await p.waitForFunction(()=>document.querySelector('#terrainInfo').textContent.includes('flat.tif'));
  await p.route('**/api/interpreter',r=>r.fulfill({json:{elements:[]}}));
  await p.locator('#generateHand').click();await p.waitForFunction(()=>!document.querySelector('#generateHand').disabled);
  assert.match(await p.locator('#status').innerText(),/Nenhum rio mapeado encontrado/);
  assert.doesNotMatch(await p.locator('#status').innerText(),/Não foi possível ler os rios/);
  const hs=await save(p),effective=Number(await p.locator('#drainArea').inputValue());
  assert(effective<10);assert.equal(hs.layers.flood.metadata.drainageThresholdM2,effective*1e6);
  assert.match(hs.sources.flood,new RegExp('área contribuinte '+effective+' km²'));
  checks.push('empty mapped rivers distinguished and effective threshold preserved');await p.close();
  // Alerta amarelo deve sobreviver no CSV. Ocupação desconhecida é explícita.
  p=await page();
  const scene={schema:'previne-municipal-v1',options:{municipality:'Ensaio sintético',allBuildings:true,mode:'manual',margin:0,minutes:20,speed:.9,peoplePerBuilding:3,enforceCapacity:false,excludeFlood:false},layers:{
    roads:fc([f('LineString',[[0,0],[.001,0],[.002,0],[.003,0]],{highway:'residential'})]),
    buildings:fc([f('Point',[0,0],{pessoas:3})]),
    destinations:fc([f('Point',[.003,0],{nome:'Abrigo teste',tipo:'abrigo',capacidade:3})]),
    flood:fc([polygon([.0013,-.0003,.0017,.0003]),polygon([-.00005,-.00005,.00005,.00005])])}};
  await load(p,scene);await calculate(p);
  assert.match(await p.locator('#results').innerText(),/foi presumida ocupação zero/);
  assert.doesNotMatch(await p.locator('#results').innerText(),/As capacidades cadastradas foram respeitadas/);
  const download=p.waitForEvent('download');await p.locator('#csv').click();
  const csv=fs.readFileSync(await(await download).path(),'utf8').trim().split('\r\n');
  const parse=line=>line.replace(/^\ufeff/,'').slice(1,-1).split('";"');
  const cols=parse(csv[0]),row=parse(csv[1]);
  assert.equal(row[cols.indexOf('passa_pela_mancha')],'true');
  assert.equal(row[cols.indexOf('ocupacao_presumida_zero')],'true');
  assert.equal(row[cols.indexOf('ocupacao_destino')],'nao_informada');
  checks.push('CSV preserves flood crossing and assumed occupancy');
  await p.locator('#enforceCapacity').check();await calculate(p);
  assert.match(await p.locator('#results').innerText(),/0\s+de 3 pessoas/);
  assert.match(await p.locator('#results').innerText(),/Confirme a capacidade e a ocupação/);
  assert.doesNotMatch(await p.locator('#results').innerText(),/Aumente o tempo/);
  checks.push('strict capacity rejects unknown occupancy with specific action');
  // Cadastro sem clique no mapa: foco e teclado em todos os controles de entrada.
  await p.locator('#coordinateKind').selectOption('blocks');
  await p.locator('#pointLatitude').fill('0');await p.locator('#pointLongitude').fill('0.0015');
  await p.locator('#addCoordinatePoint').focus();await p.keyboard.press('Enter');
  assert.equal((await save(p)).layers.blocks.features[0].geometry.coordinates[0],.0015);
  checks.push('keyboard coordinate entry records obstruction');
  await calculate(p);
  await p.locator('[data-lang=en]').click();
  assert.match(await p.locator('#terrainStart').innerText(),/Import my DTM/);
  assert.doesNotMatch(await p.locator('#terrainStart').innerText(),/Nenhum terreno|Buscar o relevo/);
  await p.locator('#results tr[data-i]').first().focus();await p.keyboard.press('Enter');
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Point 1.*people.*capacity/);
  assert.doesNotMatch(await p.locator('.leaflet-popup-content').innerText(),/Ponto|pessoas|capacidade/);
  await p.locator('[data-lang=es]').click();
  assert.match(await p.locator('#terrainStart').innerText(),/Importar mi MDT/);
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Punto 1.*personas.*capacidad/);
  checks.push('essential terrain controls translated in English and Spanish');
  await p.setViewportSize({width:390,height:844});
  const legend=await p.locator('.map-note').evaluate(el=>({scroll:el.scrollWidth,width:el.clientWidth,children:[...el.querySelectorAll('span')].map(s=>({left:s.getBoundingClientRect().left,right:s.getBoundingClientRect().right}))}));
  assert(legend.scroll<=legend.width+1);assert(legend.children.every(c=>c.left>=0&&c.right<=391));
  checks.push('mobile legend fits all states without horizontal scrolling');
  await p.close();
  // A troca de município também invalida downloads já concluídos.
  p=await page();await area(p,a);
  let activeBox=a;
  const osmBox=box=>({elements:[
    {type:'way',id:101,tags:{highway:'residential'},geometry:[{lon:box[0],lat:box[1]},{lon:box[2],lat:box[1]}]},
    {type:'way',id:102,tags:{building:'yes'},geometry:[{lon:box[0]+.001,lat:box[1]+.0002},{lon:box[0]+.0013,lat:box[1]+.0002},{lon:box[0]+.0013,lat:box[1]+.0005},{lon:box[0]+.001,lat:box[1]+.0005},{lon:box[0]+.001,lat:box[1]+.0002}]}]});
  await p.route('**/api/interpreter',r=>r.fulfill({json:osmBox(activeBox)}));
  await p.locator('#osmDownload').click();await p.waitForFunction(()=>!document.querySelector('#osmDownload').disabled);
  assert((await save(p)).layers.buildings.features.length>0);
  await area(p,b);const afterMove=await save(p);
  assert.equal(afterMove.layers.roads,undefined);assert.equal(afterMove.layers.buildings,undefined);
  activeBox=b;await p.locator('#osmDownload').click();await p.waitForFunction(()=>!document.querySelector('#osmDownload').disabled);
  await p.locator('#allBuildings').check();await calculate(p);
  assert.match(await p.locator('#results').innerText(),/3\s+de 3 pessoas chegam a um ponto/);
  checks.push('completed downloads are discarded on municipality change; new area recalculates with new data');
  await p.close();p=await page();
  const stale=structuredClone(scene);stale.layers.aoi=fc([polygon(b)]);
  await load(p,stale);await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);
  assert.match(await p.locator('#status').innerText(),/Nenhuma edificação da base está dentro da área/);
  assert(await p.locator('#csv').isDisabled());assert(await p.locator('#results').isHidden());
  checks.push('outside-area input cannot appear as a normal zero-of-zero result');
  await p.close();p=await page();
  const denseBox=[10,10,10.00413,10.00427],dense=osmBox(denseBox);
  dense.elements=dense.elements.filter(e=>e.tags.highway);
  dense.elements[0].geometry.forEach(point=>point.lat=(denseBox[1]+denseBox[3])/2);
  for(let i=0;i<10001;i++){
    const x=denseBox[0]+((i%101)+.5)/101*(denseBox[2]-denseBox[0]),
      y=denseBox[1]+(Math.floor(i/101)+.5)/100*(denseBox[3]-denseBox[1]),r=.000003;
    dense.elements.push({type:'way',id:1000+i,tags:{building:'yes'},geometry:[{lon:x-r,lat:y-r},{lon:x+r,lat:y-r},{lon:x+r,lat:y+r},{lon:x-r,lat:y+r},{lon:x-r,lat:y-r}]});
  }
  await area(p,denseBox);await p.route('**/api/interpreter',r=>r.fulfill({json:dense}));
  await p.locator('#osmDownload').click();await p.waitForFunction(()=>!document.querySelector('#osmDownload').disabled);
  const denseSaved=await save(p);
  assert(denseSaved.layers.roads.features.length>0);assert(denseSaved.layers.buildings.features.length>0);
  assert.equal(denseSaved.layers.buildings.features.length,10001); // o limite passou de 10 mil para 100 mil: nada é cortado
  assert.match(await p.locator('#status').innerText(),/Baixado do OpenStreetMap/);
  checks.push('area with more than 10 thousand buildings keeps its whole newly downloaded base');
  await p.close();p=await page();
  const heights=structuredClone(scene);delete heights.layers.flood;heights.options.mode='automatico';heights.options.destinationPriority='higher';
  await load(p,heights);
  const terrain={width:3,height:3,bbox:[0,-.001,.003,.001],values:[5,20,40,5,20,40,5,20,40]};
  await p.locator('#terrainFile').setInputFiles(file('cotas_teste.tif',Buffer.from(T.writeGeoTIFF(terrain)),'image/tiff'));
  await p.waitForFunction(()=>document.querySelector('#terrainInfo').textContent.includes('cotas_teste.tif'));
  await calculate(p);
  assert.equal(await p.locator('#results tr[data-i] td').last().innerText(),'12,5');
  assert.match(await p.locator('#results').innerText(),/cotas do relevo são usadas para filtrar/);
  assert.match(await p.locator('.terrain-evidence').innerText(),/Desnível mínimo: 7,5 m/);
  await p.locator('#results tr[data-i]').first().focus();await p.keyboard.press('Enter');
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Terreno sugerido; não é abrigo cadastrado.*Cotas das moradias.*Desnível mínimo/);
  await p.locator('path[stroke="#be731a"]').first().dispatchEvent('click');
  await p.waitForFunction(()=>document.querySelectorAll('.leaflet-popup-content').length===1);
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Cota da moradia: 5 m.*Cota do destino: 12,5 m.*Desnível: 7,5 m/);
  const heightDownload=p.waitForEvent('download');await p.locator('#csv').click();
  const heightLines=fs.readFileSync(await(await heightDownload).path(),'utf8').trim().split('\r\n');
  const heightColumns=parse(heightLines[0]),heightValues=parse(heightLines[1]);
  assert.equal(heightValues[heightColumns.indexOf('cota_origem_m')],'5');
  assert.equal(heightValues[heightColumns.indexOf('cota_destino_m')],'12.5');
  assert.equal(heightValues[heightColumns.indexOf('desnivel_m')],'7.5');
  assert.equal(heightValues[heightColumns.indexOf('menor_desnivel_destino_m')],'7.5');
  await p.locator('#minElevation').fill('41');await calculate(p);
  assert.match(await p.locator('#results').innerText(),/0\s+de 3 pessoas/);
  checks.push('terrain controls high-ground suggestions, visible elevation, CSV and minimum elevation');
  const notExposed=structuredClone(heights);notExposed.options.allBuildings=false;
  notExposed.layers.flood=fc([polygon([.01,.01,.02,.02])]);
  await load(p,notExposed);
  await p.locator('#terrainFile').setInputFiles(file('cotas_fora_demanda.tif',Buffer.from(T.writeGeoTIFF(terrain)),'image/tiff'));
  await p.waitForFunction(()=>document.querySelector('#terrainInfo').textContent.includes('cotas_fora_demanda.tif'));
  await calculate(p);
  await p.locator('path[stroke="#87958e"]').first().dispatchEvent('click');
  await p.waitForFunction(()=>document.querySelectorAll('.leaflet-popup-content').length===1);
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Cota estimada: 5.0 m.*Fora da demanda deste cenário/);
  checks.push('building popup distinguishes a measured elevation from inclusion in evacuation demand');
  await p.close();p=await page();
  const weighted=structuredClone(scene);delete weighted.layers.flood;delete weighted.layers.destinations;
  weighted.options.mode='automatico';
  weighted.layers.roads.features[0].geometry.coordinates=[[0,0],[.001,0],[.002,0]];
  weighted.layers.buildings=fc([f('Point',[0,0],{population:9}),f('Point',[.002,0],{population:1})]);
  await load(p,weighted);await calculate(p);
  assert.equal(await p.locator('#pointTradeoffs button').count(),2);
  assert.match(await p.locator('#results').innerText(),/10\s+de 10 pessoas/);
  assert.match(await p.locator('#results').innerText(),/min de caminhada em média por pessoa atendida/);
  assert.match(await p.locator('#walkDistribution').innerText(),/90%.*0 min.*Maior caminhada: [1-9]/);
  assert.match(await p.locator('.walk-times').innerText(),/Média:.*Maior:/);
  assert.match(await p.locator('[data-walk-option="0"]').innerText(),/10 pessoas atendidas.*90% em até 0 min/);
  assert.match(await p.locator('[data-walk-option="1"]').innerText(),/Reduz/);
  const extra=p.locator('[data-extra-points="1"]');await extra.focus();await p.keyboard.press('Enter');
  await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);
  assert.equal(await p.locator('#pointAlternative').inputValue(),'1');
  assert.match(await p.locator('#results').innerText(),/2\s+pontos de encontro/);
  assert.match(await p.locator('[data-extra-points="1"]').innerText(),/0 min em média/);
  const savedChoice=await save(p);assert.equal(String(savedChoice.options.pointAlternative),'1');
  await load(p,savedChoice);await calculate(p);
  assert.equal(await p.locator('[data-extra-points="1"]').getAttribute('aria-pressed'),'true');
  const objectiveDownload=p.waitForEvent('download');await p.locator('#csv').click();
  const objectiveLines=fs.readFileSync(await(await objectiveDownload).path(),'utf8').trim().split('\r\n');
  assert.equal(parse(objectiveLines[1])[parse(objectiveLines[0]).indexOf('criterio_escolha')],'balanced');
  for(const key of ['tempo_90_porcento_min','maior_tempo_min','media_destino_min','maior_tempo_destino_min'])
    assert.equal(parse(objectiveLines[1])[parse(objectiveLines[0]).indexOf(key)],'0.00');
  const routesDownload=p.waitForEvent('download');await p.locator('#routes').click();
  const exportedRoutes=JSON.parse(fs.readFileSync(await(await routesDownload).path(),'utf8'));
  assert.equal(exportedRoutes.metadata.summary.p90WalkSeconds,0);
  assert.equal(exportedRoutes.metadata.alternatives.length,2);
  await p.locator('[data-lang=en]').click();
  assert.match(await p.locator('#pointTradeoffs').innerText(),/Compare location count and mean time/);
  assert.match(await p.locator('[data-extra-points="1"]').innerText(),/locations.*on average/);
  assert.match(await p.locator('#walkDistribution').innerText(),/90% of people served.*Longest walk/);
  assert.match(await p.locator('.walk-times').first().innerText(),/Mean:.*Longest:/);
  await p.locator('[data-lang=es]').click();
  assert.match(await p.locator('#pointTradeoffs').innerText(),/Comparar cantidad de lugares y tiempo medio/);
  assert.match(await p.locator('#walkDistribution').innerText(),/90% de las personas atendidas.*Caminata más larga/);
  await p.setViewportSize({width:390,height:844});
  assert(await p.locator('#pointTradeoffs').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  checks.push('weighted mean and point tradeoffs recalculate by keyboard, persist, export and translate on mobile');
  await p.close();p=await page();
  const partial=structuredClone(scene);partial.options.allBuildings=false;Object.assign(partial.options,{floodType:'hand',handLevel:2,autoLevel:2,drainArea:.1});
  partial.layers.flood=fc([polygon([.01,.01,.02,.02])]);
  partial.layers.flood.metadata={drainageThresholdM2:100000,drainageCells:10,unresolvedCells:20,totalCells:100,handConfiguration:{level:2,drainArea:.1}};
  await load(p,partial);await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);
  assert.match(await p.locator('#status').innerText(),/Demanda não determinada/);
  assert.match(await p.locator('#results h2').innerText(),/Resultado parcial/);
  assert.match(await p.locator('#results').innerText(),/1 edificações da base estão dentro/);
  assert.match(await p.locator('#results').innerText(),/20% do recorte/);
  assert.doesNotMatch(await p.locator('#results').innerText(),/0 de 0|de 0 pessoas/);
  assert(await p.locator('#csv').isDisabled());
  checks.push('zero demand with drainage gaps is partial and retains the in-area building count');
  assert.deepEqual(errors,[]);
  const out={pass:true,checks};
  fs.writeFileSync(process.env.CORRECOES_REPORT||'/tmp/previne-correcoes-auditoria.json',JSON.stringify(out,null,2));
  console.log(JSON.stringify(out));
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.close();});
