// Real page and worker; synthetic layers; controlled delivery delays.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),A=require('node:assert/strict');
const root=process.env.ESTADO_ROOT||path.resolve(__dirname,'../..'),out=process.env.ESTADO_REPORT_DIR||'/tmp/previne-estado';
const {chromium}=require(path.join(root,'tests/frontend/node_modules/playwright'));fs.mkdirSync(out,{recursive:true});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features});
const x=-51,y=-29,scene={schema:'previne-municipal-v1',options:{municipality:'Transações sintéticas',mode:'manual',allBuildings:false,minutes:20,speed:1,margin:0,peoplePerBuilding:3,enforceCapacity:true},layers:{
 roads:fc([f('LineString',[[x,y],[x+.005,y]],{highway:'residential'})]),
 buildings:fc([f('Point',[x+.001,y],{id:'atendida',population:3}),f('Point',[x+.002,y+.004],{id:'sem-acesso',population:4})]),
 destinations:fc([f('Point',[x+.005,y],{name:'Abrigo',capacity:20,occupancy:0})]),
 flood:fc([f('Polygon',[[[x,y-.001],[x+.004,y-.001],[x+.004,y+.006],[x,y+.006],[x,y-.001]]])])},sources:{buildings:'Dados sintéticos'}};
const checks=[],errors=[];let browser,p;
const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));});
const file=(name,data)=>({name,mimeType:'application/json',buffer:Buffer.from(typeof data==='string'?data:JSON.stringify(data))});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=process.env.ESTADO_ORIGIN||'http://127.0.0.1:'+server.address().port,isPublic=!origin.startsWith('http://127.0.0.1:');
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--no-sandbox'],...(isPublic&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
 p=await browser.newPage({viewport:{width:1440,height:1050},ignoreHTTPSErrors:true,acceptDownloads:true});p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));
 await p.route('https://cdn.jsdelivr.net/npm/**',r=>r.fulfill({path:path.join(root,'tests/frontend/node_modules',r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''))}));
 await p.route('**tile.openstreetmap.org/**',r=>r.abort());
 await p.route('**/cenario_worker.js*',async r=>{const body=isPublic?await(await r.fetch()).text():fs.readFileSync(path.join(root,'assets/js/cenario_worker.js'),'utf8');A(body.includes('self.postMessage({ id, result });'));return r.fulfill({contentType:'text/javascript',body:body.replace('self.postMessage({ id, result });','setTimeout(() => self.postMessage({ id, result }), 350);')});});
 await p.goto(origin+'/cenario_municipal.html?estado12='+Date.now());await p.locator('details').evaluateAll(ns=>ns.forEach(n=>n.open=true));
 async function load(s){await p.locator('#load').setInputFiles(file('scene.json',s));await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Predefinições reabertas'));}
 async function calc(){await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);A.match(await p.locator('#status').innerText(),/Cenário calculado|Demanda não determinada/);}
 async function download(id,name){const waiting=p.waitForEvent('download',{timeout:8000}).catch(()=>null);await p.locator('#'+id).click();const d=await waiting;if(!d)throw Error('Download '+id+' não ocorreu: '+await p.locator('#status').innerText());const target=path.join(out,name);await d.saveAs(target);return fs.readFileSync(target,'utf8');}
 async function bad(data){await p.locator('#load').setInputFiles(file('invalid.json',data));await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);A(await p.locator('#status').evaluate(n=>n.classList.contains('error')));}
 async function check(name,fn){try{await fn();checks.push({name,pass:true});console.log('PASS',name);}catch(e){checks.push({name,pass:false,error:e.stack});console.log('FAIL',name,e.message);await p.screenshot({path:path.join(out,'falha-'+checks.length+'.png')});}}
 await check('Arquivo de cenário inválido preserva CSV, rotas e download de pendências do resultado atual',async()=>{
  await load(scene);await calc();const csv=await download('csv','before.csv'),routes=JSON.parse(await download('routes','before-routes.geojson')),pending=JSON.parse(await download('pendingGeojson','before-pending.geojson'));
  const broken=structuredClone(scene);broken.sources='inválido';await bad(broken);A(await p.locator('#csv').isEnabled());A.equal(await download('csv','after.csv'),csv);A.deepEqual(JSON.parse(await download('routes','after-routes.geojson')),routes);A.deepEqual(JSON.parse(await download('pendingGeojson','after-pending.geojson')),pending);
 });
 await check('Demanda indeterminada mantém pendências exportáveis depois de recusar JSON malformado',async()=>{
  const unknown=structuredClone(scene);unknown.layers.flood={...fc([]),coverage:{version:1,width:1,height:1,bbox:[x-.001,y-.001,x+.01,y+.01],classes:[0]}};await load(unknown);await calc();const before=JSON.parse(await download('pendingGeojson','unknown-before.geojson'));await bad('{malformado');A(await p.locator('#csv').isDisabled());A(await p.locator('#routes').isDisabled());A.deepEqual(JSON.parse(await download('pendingGeojson','unknown-after.geojson')),before);
 });
 await check('Candidato inválido lido lentamente mantém resultado e pendências durante e depois da leitura',async()=>{
  await load(scene);await calc();await p.evaluate(()=>{const text=File.prototype.text;File.prototype.text=function(){if(!this.name.startsWith('slow'))return text.call(this);window.__held=true;return new Promise(resolve=>window.__release=async()=>resolve(await text.call(this)));};});
  await p.locator('#load').setInputFiles(file('slow-invalid.json',{...scene,schema:'incompatível'}));await p.waitForFunction(()=>window.__held);try{const pending=JSON.parse(await download('pendingGeojson','slow-during.geojson'));A.equal(pending.features.length,1);}finally{await p.evaluate(()=>window.__release());await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);}
  A.equal(JSON.parse(await download('pendingGeojson','slow-after.geojson')).features.length,1);
 });
 await check('Editar a ocupação durante o cálculo descarta a resposta antiga e recalcular usa a nova ocupação',async()=>{
  await load(scene);await p.locator('#calculate').click();const occupancy=p.locator('#destinationList input[type=number]').nth(1);await occupancy.fill('20');await occupancy.blur();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);A.match(await p.locator('#status').innerText(),/alterada durante o cálculo/);A(await p.locator('#csv').isDisabled());await calc();A.equal(JSON.parse(await download('routes','occupied.geojson')).features.length,0);
 });
 await check('Campo de capacidade inválido bloqueia cálculo e salvar; corrigir o campo recupera o fluxo',async()=>{
  await load(scene);await calc();const capacity=p.locator('#destinationList input[type=number]').first();await capacity.fill('2.5');await capacity.blur();A(await p.locator('#csv').isDisabled());await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);A.match(await p.locator('#status').innerText(),/inválido/);const saving=p.waitForEvent('download',{timeout:400}).catch(()=>null);await p.locator('#save').click();A.equal(await saving,null);await capacity.fill('20');await capacity.blur();await calc();A.equal(JSON.parse(await download('routes','capacity-restored.geojson')).features.length,1);
 });
 await check('Importar uma nova mancha invalida resultados; recalcular exclui as casas agora secas',async()=>{
  await load(scene);await calc();await p.locator('#layerKind').selectOption('flood');await p.locator('#upload').setInputFiles(file('dry.geojson',fc([f('Polygon',[[[x+.01,y],[x+.02,y],[x+.02,y+.01],[x+.01,y+.01],[x+.01,y]]])])));await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Camada importada'));A(await p.locator('#csv').isDisabled());A.equal(await p.locator('#pendingGeojson').count(),0);await calc();const routes=JSON.parse(await download('routes','new-flood.geojson'));A.equal(routes.features.length,0);A.equal(routes.metadata.summary.people,0);
 });
 await check('Recusas consecutivas preservam todas as pendências sem revalidar dados novos',async()=>{
  await load(scene);await calc();const pending=JSON.parse(await download('pendingGeojson','repeated-before.geojson'));
  for(const [i,candidate]of [{...scene,options:{minutes:-1}},{...scene,schema:'incompatível'},'{', {...scene,layers:{...scene.layers,buildings:fc([f('Point',[500,0])])}}].entries()){await bad(candidate);A.deepEqual(JSON.parse(await download('pendingGeojson','repeated-'+i+'.geojson')),pending);}
 });
 await check('Alterar o cenário enquanto outro arquivo é lido descarta o candidato e mantém os downloads invalidados',async()=>{
  await load(scene);await calc();await p.evaluate(()=>window.__held=false);const next=structuredClone(scene);next.options.municipality='Não deve entrar';await p.locator('#load').setInputFiles(file('slow-edit.json',next));await p.waitForFunction(()=>window.__held);await p.locator('#minutes').fill('10');await p.evaluate(()=>window.__release());await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);A.match(await p.locator('#status').innerText(),/descartados/);A.equal(await p.locator('#municipality').inputValue(),scene.options.municipality);A.equal(await p.locator('#minutes').inputValue(),'10');A(await p.locator('#csv').isDisabled());A.equal(await p.locator('#pendingGeojson').count(),0);await calc();A.equal(JSON.parse(await download('pendingGeojson','after-real-edit.geojson')).features.length,1);
 });
 await check('Recusar candidato durante cálculo impede que a resposta anterior se torne um resultado atual',async()=>{
  await load(scene);await p.locator('#calculate').click();await bad({...scene,sources:[]});await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('alterada durante o cálculo'));A(await p.locator('#csv').isDisabled());A(await p.locator('#routes').isDisabled());A.equal(await p.locator('#pendingGeojson').count(),0);await calc();A.equal(JSON.parse(await download('pendingGeojson','worker-new-run.geojson')).features.length,1);
 });
 await check('Candidato válido substitui o cenário e exige novo cálculo antes de exportar',async()=>{
  await load(scene);await calc();const next=structuredClone(scene);next.options.municipality='Cenário novo';next.layers.buildings.features.splice(1);await load(next);A(await p.locator('#csv').isDisabled());A.equal(await p.locator('#pendingGeojson').count(),0);await calc();A(await p.locator('#pendingGeojson').isDisabled());const routes=JSON.parse(await download('routes','new-valid.geojson'));A.equal(routes.features.length,1);A.equal(routes.metadata.options.municipality,'Cenário novo');
 });
 await check('Nenhuma exceção JavaScript na rodada',async()=>A.deepEqual(errors,[]));
 const report={origin,method:'Real page and worker with 350ms delayed result delivery; synthetic scenes; pinned local CDNs',checks,pageErrors:errors,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length};fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,failed:report.failed}));if(report.failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();server.close();});
