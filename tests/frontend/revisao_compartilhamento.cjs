// Independent operational acceptance: local scenario packages preserve restrictions;
// compact automatic-simulation URLs must never silently discard custom inputs.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const reportDir=process.env.OPERACAO_REPORT_DIR||'/tmp/previne-revisao-compartilhamento';
fs.mkdirSync(reportDir,{recursive:true});
const server=http.createServer((req,res)=>{
 const name=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));
 if(!name.startsWith(root+path.sep)||!fs.existsSync(name)||!fs.statSync(name).isFile()){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(name)]||'application/octet-stream');res.end(fs.readFileSync(name));
});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties});
const fc=features=>({type:'FeatureCollection',features});
const polygon=([w,s,e,n])=>f('Polygon',[[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
const scene={schema:'previne-municipal-v1',options:{municipality:'Operação sintética',minutes:'20',speed:'0.4',peoplePerBuilding:'5',roadTypes:'residential',allBuildings:false,floodType:'observada',floodEvent:'Evento local de teste',margin:'0',excludeFlood:false,mode:'manual',enforceCapacity:true,drainArea:'1',handLevel:'4',destinationPriority:'coverage',minElevation:'',minElevationGain:'1',pointObjective:'balanced',pointAlternative:'0'},layers:{
 aoi:fc([polygon([-.001,-.002,.005,.002])]),roads:fc([f('LineString',[[0,0],[.004,0]],{highway:'residential'})]),buildings:fc([f('Point',[0,0],{id:'moradia-1',pessoas:3})]),
 flood:fc([polygon([-.0002,-.0002,.0002,.0002])]),destinations:fc([f('Point',[.004,0],{nome:'Abrigo municipal',tipo:'abrigo',capacidade:10,ocupacao:2})]),eligible:fc([polygon([.0035,-.0005,.0045,.0005])]),blocks:fc([f('Point',[.001,.001],{nome:'Bloqueio distante'})])},sources:{aoi:'Área escolhida no mapa',roads:'OpenStreetMap (ODbL)',buildings:'OpenStreetMap (ODbL)',flood:'Defesa Civil — mancha importada de ensaio',destinations:'Cadastro local',eligible:'Área local',blocks:'Operação municipal'}};
let browser;const checks=[],errors=[],outboundWrites=[],overpassReads=[];
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin=process.env.OPERACAO_ORIGIN||'http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 const p=await browser.newPage({viewport:{width:1440,height:1000}});p.on('pageerror',e=>errors.push(e.message));
 p.on('request',req=>{if(!['GET','HEAD','OPTIONS'].includes(req.method())&&!req.url().startsWith(origin)){const request={url:req.url(),method:req.method()};if(/\/api\/interpreter(?:\?|$)/.test(req.url()))overpassReads.push(request);else outboundWrites.push(request);}});
 await p.route('https://cdn.jsdelivr.net/npm/**',r=>{const dep=r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,'');return r.fulfill({path:path.join(__dirname,'node_modules',dep)});});
 await p.route('https://tile.openstreetmap.org/**',r=>r.abort());
 await p.goto(origin+'/cenario_municipal.html');
 await p.locator('details').evaluateAll(ds=>ds.forEach(d=>d.open=true));
 async function load(s){await p.locator('#load').setInputFiles({name:'cenario.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(s))});await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Predefinições reabertas'));}
 async function download(id){const pending=p.waitForEvent('download');await p.locator(id).click();return fs.readFileSync(await(await pending).path(),'utf8');}
 async function calculate(){await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);assert.match(await p.locator('#status').innerText(),/Cenário calculado/);}
 async function check(name,fn){try{await fn();checks.push({name,pass:true});}catch(e){checks.push({name,pass:false,error:e.message});}}
 await load(scene);
 await check('local package preserves custom operational inputs and options',async()=>{
  const saved=JSON.parse(await download('#save'));
  for(const k of ['aoi','roads','buildings','flood','destinations','eligible','blocks'])assert.deepEqual(saved.layers[k],scene.layers[k],k+' must survive package roundtrip');
  for(const [k,v]of Object.entries(scene.options))assert.equal(saved.options[k],v,k+' must survive package roundtrip');
 });
 await calculate();
 await check('custom flood, blocks, destinations and eligibility cannot be shared as a lossy compact URL',async()=>{
  assert.equal(await p.locator('#results input.link').count(),0,'compact automatic URL must be unavailable for a custom scenario');
 });
 await check('restored speed is used in the exported route time and capacity stays explicit',async()=>{
  const out=JSON.parse(await download('#routes'));assert.equal(out.features.length,1);
  assert.equal(out.metadata.options.speed,'0.4');assert.equal(out.metadata.options.enforceCapacity,true);
  assert.equal(out.metadata.options.mode,'manual');assert.equal(out.metadata.options.excludeFlood,false);
  assert(out.features[0].properties.tempo_min>18&&out.features[0].properties.tempo_min<19);
  assert.equal(out.features[0].properties.destino,'Abrigo municipal');
 });
 const blocked=structuredClone(scene);blocked.layers.blocks=fc([f('LineString',[[.002,-.001],[.002,.001]],{nome:'Via interditada'})]);
 await load(blocked);await calculate();
 await check('a blocking line remains effective after loading the complete local package',async()=>{
  const routes=JSON.parse(await download('#routes'));assert.equal(routes.features.length,0);
  const saved=JSON.parse(await download('#save'));assert.deepEqual(saved.layers.blocks,blocked.layers.blocks);
  assert.equal(await p.locator('#results input.link').count(),0);
 });
 await check('mapped rivers survive save and reopen, block the same access and are checked on load',async()=>{
  const xs=scene.layers.buildings.features[0].geometry,c=JSON.stringify(xs).match(/-?\d+(?:\.\d+)?/g).map(Number),rios={caixa:[-1,-1,1,1],linhas:[{kind:'river',line:[[c[0]-.05,c[1]-.00001],[c[0]+.05,c[1]-.00001]]}]};
  await load({...scene,watercourses:rios});const saved=JSON.parse(await download('#save'));assert.deepEqual(saved.watercourses,rios);
  await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);
  const pending=p.waitForEvent('download');await p.getByRole('button',{name:'Baixar cenário completo'}).click();assert.deepEqual(JSON.parse(fs.readFileSync(await(await pending).path(),'utf8')).watercourses,rios);
  await p.locator('#load').setInputFiles({name:'ruim.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...scene,watercourses:{caixa:[-1,-1,1,1],linhas:[{kind:'river',line:[[0,0],[999,0]]}]}}))});await p.waitForFunction(()=>/rios do mapa/.test(document.querySelector('#status').textContent));
  const osm=structuredClone(scene);osm.sources={...osm.sources,roads:'OpenStreetMap (ODbL)'};p.once('dialog',d=>d.accept());await p.locator('#reset').click();await load(osm);assert.match(await p.locator('#status').innerText(),/salvo sem os rios do mapa/);await load(scene);
 });
 await check('source package never triggers an upload of municipal inputs',async()=>{
  assert.match(await download('#save'),/previne-municipal-v1/);
  assert.deepEqual(outboundWrites,[],'opening, calculating and downloading a local package must not transmit municipal inputs');
 });

 // Positive path: real automatic pipeline with deterministic public-data responses.
 // POST /api/interpreter is a read query, never an upload of local registers.
 const autoBox=[0,0,.004,.004];
 const autoOptions={...scene.options,municipality:'Automático — opções integrais',allBuildings:true,floodType:'hand',floodEvent:'',speed:'0.5',peoplePerBuilding:'7',minutes:'37',margin:'23',excludeFlood:true,mode:'manual',enforceCapacity:true,drainArea:'0.1',handLevel:'2',destinationPriority:'coverage',minElevation:'12',minElevationGain:'2.5',pointAlternative:'2'};
 const osm={elements:[
  {type:'way',id:1,tags:{highway:'residential',name:'Rua de ensaio'},geometry:[{lon:0,lat:.002},{lon:.004,lat:.002}]},
  {type:'way',id:2,tags:{building:'yes'},geometry:[{lon:.0008,lat:.0018},{lon:.0012,lat:.0018},{lon:.0012,lat:.0022},{lon:.0008,lat:.0022},{lon:.0008,lat:.0018}]},
  {type:'way',id:3,tags:{waterway:'river',name:'Rio de ensaio'},geometry:[{lon:0,lat:.001},{lon:.004,lat:.001}]}
 ]};
 await p.route('**/api/interpreter',r=>r.fulfill({json:osm}));
 const png=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.fillStyle='rgb(128,100,0)';g.fillRect(0,0,256,256);return c.toDataURL().split(',')[1];});
 await p.route('https://s3.amazonaws.com/elevation-tiles-prod/**',r=>r.fulfill({body:Buffer.from(png,'base64'),contentType:'image/png'}));
 await load({schema:'previne-municipal-v1',options:autoOptions,layers:{aoi:fc([polygon(autoBox)])},sources:{aoi:'Área escolhida no mapa'}});
 await p.locator('#autoAll').click();await p.waitForFunction(()=>!document.querySelector('#autoAll').disabled);
 assert.match(await p.locator('#status').innerText(),/Cenário calculado/);
 const automaticPackage=JSON.parse(await download('#results button:has-text("Baixar cenário completo")'));
 const automaticLink=await p.locator('#results input.link').inputValue();
 fs.writeFileSync(path.join(reportDir,'automatic_package.json'),JSON.stringify(automaticPackage));
 await check('automatic compact URL carries every supported calculation option, including booleans and empty values',async()=>{
  const u=new URL(automaticLink);assert.equal(u.searchParams.get('cfg'),'2');
  for(const [key,value]of Object.entries(automaticPackage.options))assert.equal(u.searchParams.get('o_'+key),typeof value==='boolean'?(value?'1':'0'):String(value??''),'URL loses '+key);
  assert.match(await p.locator('#results').innerText(),/Copiar link da simulação automática/);
  assert.match(await p.locator('#results').innerText(),/bases e o modelo disponíveis ao abrir/);
 });
 await check('complete result package embeds the terrain and spatial HAND coverage actually used',async()=>{
  assert.equal(automaticPackage.schema,'previne-municipal-v1');
  assert(automaticPackage.terrain.values.length===automaticPackage.terrain.width*automaticPackage.terrain.height);
  assert.equal(automaticPackage.layers.flood.coverage.classes.length,automaticPackage.layers.flood.coverage.width*automaticPackage.layers.flood.coverage.height);
  assert.equal(automaticPackage.handConfiguration.level,Number(automaticPackage.options.handLevel));
  assert.equal(automaticPackage.handStale,false);
 });
 await load(automaticPackage);await calculate();
 const reloadedPackage=JSON.parse(await download('#results button:has-text("Baixar cenário completo")'));
 await check('complete result package restores terrain, flood classification and actual HAND parameters without regeneration',async()=>{
  assert.deepEqual(reloadedPackage.terrain,automaticPackage.terrain);
  assert.deepEqual(reloadedPackage.layers.flood,automaticPackage.layers.flood);assert(automaticPackage.watercourses.linhas.length);assert.deepEqual(reloadedPackage.watercourses,automaticPackage.watercourses);
  assert.deepEqual(reloadedPackage.handConfiguration,automaticPackage.handConfiguration);
  assert.deepEqual(reloadedPackage.options,automaticPackage.options);
  assert.deepEqual(reloadedPackage.resultSummary,automaticPackage.resultSummary);
 });

 const customVariants=[
  ['one manual blocking point',s=>{s.layers.blocks=fc([f('Point',[.001,.003])]);}],
  ['one registered shelter',s=>{s.layers.destinations=fc([f('Point',[.004,.002],{nome:'Abrigo cadastrado',tipo:'abrigo',capacidade:10,ocupacao:0})]);}],
  ['one eligibility boundary',s=>{s.layers.eligible=fc([polygon(autoBox)]);}],
  ['an imported flood polygon',s=>{s.layers.flood=fc([polygon([0,0,.0002,.0002])]);s.options.floodType='observada';s.options.floodEvent='Observação local';s.generatedFloodArea=null;s.handConfiguration=null;}],
  ['an imported elevation grid',s=>{s.terrain.fileBytes=1234;s.terrain.source='MDT municipal importado';s.terrain.sourceCRS='EPSG:4326';}],
  ['custom municipal roads',s=>{s.sources.roads='Cadastro municipal';delete s.downloadAreas.roads;}],
  ['custom municipal buildings',s=>{s.sources.buildings='Cadastro municipal';delete s.downloadAreas.buildings;}]
 ];
 for(const [name,mutate]of customVariants){const custom=structuredClone(automaticPackage);mutate(custom);await load(custom);await calculate();await check('compact URL is unavailable with '+name,async()=>{assert.equal(await p.locator('#results input.link').count(),0);});}
 await p.goto(automaticLink);await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Cenário calculado'),{timeout:60000});
 await p.locator('details').evaluateAll(ds=>ds.forEach(d=>d.open=true));
 const replayedPackage=JSON.parse(await download('#results button:has-text("Baixar cenário completo")'));
 await check('opening cfg=2 restores all options before executing the automatic calculation',async()=>{
  assert.deepEqual(replayedPackage.options,automaticPackage.options);
  assert.deepEqual(replayedPackage.handConfiguration,automaticPackage.handConfiguration);
  assert.deepEqual(replayedPackage.layers.flood.coverage,automaticPackage.layers.flood.coverage);
  assert.deepEqual(outboundWrites,[]);
  assert(overpassReads.length>0,'automatic test must really exercise public-data read queries');
 });
 await p.screenshot({path:path.join(reportDir,'compartilhamento.png'),fullPage:true});
 fs.writeFileSync(path.join(reportDir,'compartilhamento.html'),await p.content());
 assert.deepEqual(errors,[]);
 const out={pass:checks.every(c=>c.pass),origin,checks,pageErrors:errors,outboundWrites,overpassReads};fs.writeFileSync(path.join(reportDir,'compartilhamento.json'),JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));if(!out.pass)process.exitCode=1;
})().catch(e=>{console.error(e);fs.writeFileSync(path.join(reportDir,'compartilhamento_failure.json'),JSON.stringify({error:e.message,checks,pageErrors:errors},null,2));process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.close();});
