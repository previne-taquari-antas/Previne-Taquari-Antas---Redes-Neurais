// Cliques reais: registrar, cancelar, recalcular, conferir e desfazer bloqueios.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),out=process.env.BLOQUEIOS_REPORT_DIR||'/tmp/previne-bloqueios';
fs.mkdirSync(out,{recursive:true});
const server=http.createServer((req,res)=>{
  const p=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));
  if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(p)]||'application/octet-stream');res.end(fs.readFileSync(p));
});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const scene={schema:'previne-municipal-v1',options:{municipality:'Ensaio de bloqueios',allBuildings:true,mode:'manual',margin:0,roadTypes:'residential',minutes:20,speed:1,pointObjective:'balanced',destinationPriority:'coverage'},sources:{},layers:{roads:fc([f('LineString',[[0,0],[.004,0]],{highway:'residential'}),f('LineString',[[0,0],[0,.002],[.004,.002],[.004,0]],{highway:'residential'})]),buildings:fc([f('Point',[0,0],{pessoas:3})]),destinations:fc([f('Point',[.004,0],{nome:'Abrigo teste',capacidade:20,ocupacao:0})])}};
const checks=[],errors=[];let browser;
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox'],...(process.env.BLOQUEIOS_ORIGIN&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
  const p=await browser.newPage({viewport:{width:1440,height:1000}});p.on('pageerror',e=>errors.push(e.message));
  await p.route('https://cdn.jsdelivr.net/npm/**',r=>{
    const dep=r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''),local=path.join(__dirname,'node_modules',dep);
    return dep==='leaflet/dist/leaflet.js'?r.fulfill({contentType:'text/javascript',body:fs.readFileSync(local,'utf8')+'\n;(()=>{const create=L.map;L.map=(...a)=>(window.auditMap=create(...a));})();'}):r.fulfill({path:local});
  });
  await p.route('https://tile.openstreetmap.org/**',r=>r.abort());
  const origin=process.env.BLOQUEIOS_ORIGIN||'http://127.0.0.1:'+server.address().port;
  await p.goto(origin+'/cenario_municipal.html');
  async function load(s){await p.locator('#avancado').evaluate(n=>n.open=true);await p.locator('#load').setInputFiles({name:'bloqueios.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(s))});await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Predefinições reabertas'));}
  async function download(id){const d=p.waitForEvent('download');await p.locator('#'+id).click();return JSON.parse(fs.readFileSync(await(await d).path(),'utf8'));}
  async function calculate(button='calculate'){await p.locator('#'+button).click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);assert.match(await p.locator('#status').innerText(),/Cenário calculado|Scenario calculated/);return download('routes');}
  async function click(lat,lng){const q=await p.evaluate(([lat,lng])=>{const a=auditMap.latLngToContainerPoint([lat,lng]),b=document.querySelector('#map').getBoundingClientRect();return{x:b.x+a.x,y:b.y+a.y};},[lat,lng]);await p.mouse.click(q.x,q.y);await p.waitForTimeout(100);}
  async function panel(){await p.locator('#openBlocks').click();await p.locator('#blockPanel').waitFor({state:'visible'});}
  await load(scene);const baseline=await calculate();const minutes=baseline.features[0].properties.tempo_min;
  await panel();assert(await p.locator('#clearBlocks').isDisabled());
  await p.locator('[data-block-draw=Marker]').click();assert(await p.locator('#drawingHelp').isVisible());assert(await p.locator('#finishDrawing').isHidden());
  await click(0,.002);await p.waitForFunction(()=>document.querySelector('#blockList').children.length===1);
  assert(await p.locator('#drawingHelp').isHidden());assert(await p.locator('#csv').isDisabled());assert(await p.locator('#recalculateBlocks').isEnabled());
  assert.equal(await p.evaluate(()=>Object.values(auditMap._layers).filter(l=>l instanceof L.Circle&&l.getRadius()===15).length),1);
  const blocked=await calculate('recalculateBlocks');assert(blocked.features[0].properties.tempo_min>minutes+3);
  assert.match(await p.locator('#blockEffect').innerText(),/já considera/);
  assert(blocked.metadata.summary.manualBlockedEdges>0);
  assert.match(await p.locator('#blockImpact').innerText(),/Trechos da rede retirados por bloqueios:/);
  assert.equal(await p.locator('.blocked-road-segment').count(),blocked.metadata.summary.manualBlockedEdges);
  assert(await p.locator('#blockedRoadLegend').isVisible());
  await p.locator('#showBlockedRoads').click();
  const point=await download('save');assert.equal(point.layers.blocks.features.length,1);
  checks.push({name:'Um clique registra um bloqueio de 15 m; recalcular troca o trajeto',baselineMinutes:minutes,blockedMinutes:blocked.features[0].properties.tempo_min});
  await panel();await p.locator('#blockList button').filter({hasText:'Ver no mapa'}).click();await p.waitForTimeout(400);
  assert.match(await p.locator('.leaflet-popup-content').innerText(),/Bloqueio 1.*15 m/);
  await p.screenshot({path:path.join(out,'bloqueio-registrado.png')});
  await p.locator('#blockList button').filter({hasText:'Remover este bloqueio'}).click();assert.equal(await p.locator('#blockList li').count(),0);
  const restored=await calculate('recalculateBlocks');assert(Math.abs(restored.features[0].properties.tempo_min-minutes)<1e-6);
  assert.equal(await p.locator('.blocked-road-segment').count(),0);
  assert(await p.locator('#blockedRoadLegend').isHidden());
  checks.push({name:'Ver e remover um bloqueio pela lista restaura a rota original'});
  // Cancelar um desenho parcial não destrói o último cálculo válido.
  await load(scene);await calculate();await panel();await p.locator('[data-block-draw=Polyline]').click();await click(-.0003,.002);
  assert(await p.locator('#finishDrawing').isDisabled());await p.locator('#cancelDrawing').click();assert(await p.locator('#drawingHelp').isHidden());
  assert.equal(await p.locator('#blockList li').count(),0);assert(await p.locator('#csv').isEnabled());
  await p.locator('[data-block-draw=Polyline]').click();await click(-.0003,.002);await click(.0003,.002);
  assert(await p.locator('#finishDrawing').isEnabled());await p.locator('#finishDrawing').click();assert.equal(await p.locator('#blockList li').count(),1);
  const line=await calculate('recalculateBlocks');assert(line.features[0].properties.tempo_min>minutes+3);
  const saved=await download('save');assert.equal(saved.layers.blocks.features[0].geometry.type,'LineString');await load(saved);assert.equal(await p.locator('#blockList li').count(),1);
  checks.push({name:'Cancelar preserva resultado; Concluir registra a linha e o pacote mantém o bloqueio'});
  await panel();await p.locator('[data-block-draw=Polygon]').click();
  await click(-.0003,.0018);await click(-.0003,.0022);assert(await p.locator('#finishDrawing').isDisabled());await click(.0003,.002);await p.locator('#finishDrawing').click();
  assert.equal(await p.locator('#blockList li').count(),2);const polygon=await download('save');assert.equal(polygon.layers.blocks.features[1].geometry.type,'Polygon');
  await p.locator('#clearBlocks').click();assert.equal(await p.locator('#blockList li').count(),0);assert(await p.locator('#clearBlocks').isDisabled());
  checks.push({name:'Área exige três vértices; remover todos limpa a lista e a configuração'});
  // A mancha limita a demanda; o bloqueio altera somente a rede e os acessos.
  const exposed=structuredClone(scene);
  exposed.layers.flood=fc([f('Polygon',[[[-.00001,-.00001],[.00001,-.00001],[.00001,.00001],[-.00001,.00001],[-.00001,-.00001]]])]);
  exposed.layers.buildings.features[0].id='atingida';
  exposed.layers.buildings.features.push({...f('Point',[.001,0],{pessoas:20}),id:'fora-da-mancha'});
  await load(exposed);const exposedBaseline=await calculate();
  assert.equal(exposedBaseline.metadata.summary.people,3);assert.equal(exposedBaseline.features.length,1);
  await panel();await p.locator('[data-block-draw=Marker]').click();await click(0,.002);
  assert.equal(await p.locator('.blocked-road-segment').count(),0,'Desenho novo não mantém diagnóstico do resultado antigo');
  const exposedBlocked=await calculate('recalculateBlocks');
  assert.equal(exposedBlocked.metadata.summary.people,3);assert.equal(exposedBlocked.features.length,1);
  assert.equal(exposedBlocked.features[0].properties.edificacao,'atingida');
  assert(exposedBlocked.features[0].properties.tempo_min>exposedBaseline.features[0].properties.tempo_min+3);
  assert.equal(await p.locator('.blocked-road-segment').count(),exposedBlocked.metadata.summary.manualBlockedEdges);
  await p.locator('[data-lang=en]').click();assert.match(await p.locator('#blockImpact').innerText(),/Road sections excluded by blockages:/);
  await p.locator('[data-lang=es]').click();assert.match(await p.locator('#blockImpact').innerText(),/Tramos de la red excluidos por bloqueos:/);
  await p.locator('[data-lang=pt]').click();
  await panel();await p.screenshot({path:path.join(out,'mancha-bloqueio-trechos.png')});
  await p.locator('#clearBlocks').click();assert(await p.locator('#showBlockedRoads').isHidden());
  const exposedRestored=await calculate('recalculateBlocks');assert(Math.abs(exposedRestored.features[0].properties.tempo_min-exposedBaseline.features[0].properties.tempo_min)<1e-6);
  checks.push({name:'Mancha e bloqueio juntos: só a casa atingida recebe rota; trecho excluído aparece no mapa; remover restaura o caminho'});
  const away=structuredClone(exposed);away.layers.blocks=fc([f('Point',[.003,.003])]);
  await load(away);const noRoad=await calculate();assert.equal(noRoad.metadata.summary.manualBlockedEdges,0);
  assert.equal(noRoad.features.length,1);assert.match(await p.locator('#blockImpact').innerText(),/Nenhum trecho da rede intercepta/);
  assert(await p.locator('#showBlockedRoads').isHidden());assert.equal(await p.locator('.blocked-road-segment').count(),0);
  checks.push({name:'Bloqueio fora das ruas mostra aviso de posição e não inventa trecho afetado'});
  const access=structuredClone(exposed);access.layers.roads.features.length=1;
  access.layers.buildings.features=[{...f('Point',[0,.001],{pessoas:3}),id:'acesso'}];
  access.layers.flood.features[0].geometry.coordinates[0]=[[-.00001,.00099],[.00001,.00099],[.00001,.00101],[-.00001,.00101],[-.00001,.00099]];
  access.layers.blocks=fc([f('LineString',[[-.002,.0005],[.002,.0005]])]);
  await load(access);const noAccess=await calculate();assert.equal(noAccess.metadata.summary.manualBlockedEdges,0);
  assert.equal(noAccess.metadata.summary.people,3);assert.equal(noAccess.metadata.summary.served,0);assert.equal(noAccess.features.length,0);
  assert.match(await p.locator('#blockImpact').innerText(),/ainda podem afetar acessos/);
  checks.push({name:'Bloqueio de acesso sem tocar na rua mantém o aviso correto e impede a rota'});
  // O mesmo fluxo cabe no celular, com comandos claros e instruções traduzidas.
  await p.setViewportSize({width:390,height:844});await load(scene);await p.locator('[data-lang=en]').click();await panel();
  await p.locator('[data-block-draw=Marker]').click();assert.match(await p.locator('#drawingInstructions').innerText(),/15 m radius/);
  await p.locator('#cancelDrawing').click();await p.locator('[data-lang=es]').click();await panel();await p.locator('[data-block-draw=Marker]').click();
  assert.match(await p.locator('#drawingInstructions').innerText(),/radio de 15 m/);await p.locator('#cancelDrawing').click();await p.locator('[data-lang=pt]').click();
  await panel();await p.locator('[data-block-draw=Marker]').click();await click(0,.002);assert.equal(await p.locator('#blockList li').count(),1);
  const recalcBox=await p.locator('#recalculateBlocks').boundingBox();assert(recalcBox.y>=0&&recalcBox.y+recalcBox.height<=844,'Recalcular deve ficar visível depois do toque no mapa');
  const mobileBlocked=await calculate('recalculateBlocks');assert(mobileBlocked.metadata.summary.manualBlockedEdges>0);
  assert(await p.locator('#blockedRoadLegend').isVisible());
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.locator('#showBlockedRoads').click();
  assert.equal(await p.evaluate(()=>document.querySelector('#map').getBoundingClientRect().top<innerHeight),true);
  await p.screenshot({path:path.join(out,'bloqueios-celular.png')});
  checks.push({name:'Celular registra o bloqueio com um clique; instruções em português, inglês e espanhol'});
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({origin,checks,pageErrors:errors,passed:checks.length,failed:0},null,2));console.log(JSON.stringify({passed:checks.length,failed:0,pageErrors:errors}));
})().catch(e=>{fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({error:e.message,stack:e.stack,checks,pageErrors:errors},null,2));console.error(e);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.close();});
