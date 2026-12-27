// Actual UI/worker with controlled building reader and geometries. Live indexed
// downloads are covered separately by cidades_formas.cjs (including Pinhais).
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),A=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),out=process.env.EDIFICACOES23_REPORT_DIR||'/tmp/previne-edificacoes23';fs.mkdirSync(out,{recursive:true});
const x=-49.19,y=-25.44,fc=features=>({type:'FeatureCollection',features}),f=(type,coordinates,properties={},id)=>({type:'Feature',geometry:{type,coordinates},properties,...(id==null?{}:{id})}),
 ring=(w,s,e,n)=>[[w,s],[e,s],[e,n],[w,n],[w,s]],house=(id,dx)=>f('Polygon',[ring(x+dx,y-.00005,x+dx+.0001,y+.00005)],{},id),
 raw=(id,dx)=>({...house(id,dx),properties:{country_iso:'BRA',bf_source:'google',confidence:.95}});
const base=house('municipal/1',.001);base.properties.population=10;
const scene={schema:'previne-municipal-v1',options:{municipality:'Pinhais — ensaio controlado',mode:'manual',floodType:'modelada',margin:0,minElevationGain:0,destinationPriority:'coverage',globalBuildings:true},layers:{
 aoi:fc([f('Polygon',[ring(x,y-.001,x+.006,y+.001)])]),roads:fc([f('LineString',[[x,y],[x+.006,y]],{highway:'residential'})]),buildings:fc([base]),
 flood:fc([f('Polygon',[ring(x,y-.0005,x+.003,y+.0005)])]),destinations:fc([f('Point',[x+.005,y],{name:'Local de teste',capacity:100,occupancy:0})])},sources:{buildings:'Cadastro municipal de ensaio'}};
const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));});
const checks=[],errors=[];let browser,p;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=process.env.EDIFICACOES23_ORIGIN||'http://127.0.0.1:'+server.address().port,isPublic=!origin.startsWith('http://127.0.0.1:');
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--no-sandbox'],...(isPublic&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
 p=await browser.newPage({viewport:{width:1440,height:1050},ignoreHTTPSErrors:true,acceptDownloads:true});p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
 await p.route('https://cdn.jsdelivr.net/npm/**',r=>r.fulfill({path:path.join(__dirname,'node_modules',r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''))}));await p.route('**tile.openstreetmap.org/**',r=>r.abort());
 await p.goto(origin+'/cenario_municipal.html?edificacoes23='+Date.now());
 async function download(id,name){const waiting=p.waitForEvent('download');await p.locator('#'+id).click();const d=await waiting;await d.saveAs(path.join(out,name));return fs.readFileSync(path.join(out,name),'utf8');}
 async function load(data){await p.locator('#avancado').evaluate(n=>n.open=true);await p.locator('#load').setInputFiles({name:'ensaio.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Predefinições reabertas'));}
 async function step(id){await p.locator('#'+id).click();await p.waitForFunction(id=>!document.getElementById(id).disabled,id);return p.locator('#status').innerText();}
 async function check(name,fn){try{await fn();checks.push({name,pass:true});console.log('PASS',name);}catch(e){checks.push({name,pass:false,error:e.stack});console.log('FAIL',name,e.message);await p.screenshot({path:path.join(out,'failure-'+checks.length+'.png')});}}
 await check('Complemento disponível no fluxo principal antes das opções avançadas',async()=>{A(await p.locator('#globalBuildings').isChecked());A(await p.locator('#globalBuildingsDownload').isVisible());A(!(await p.locator('#avancado').evaluate(n=>n.open)));});
 await load(scene);
 await p.evaluate(rows=>{window.flatgeobuf={deserialize:async function*(url){if(url.includes('country_iso=BRA/'))for(const row of rows)yield structuredClone(row);}}},[raw(1,.001),raw(2,.002),raw(3,.004)]);
 await check('Complementar preserva cadastro e população e não soma contorno sobreposto',async()=>{A.match(await step('globalBuildingsDownload'),/2 contornos adicionados; 1 sobrepostos/);const saved=JSON.parse(await download('save','complementado.json'));A.equal(saved.layers.buildings.features.length,3);A.equal(saved.layers.buildings.features[0].properties.population,10);A.equal(saved.layers.buildings.features.filter(f=>f.properties.estimated_footprint===true).length,2);A.match(saved.sources.buildings,/Cadastro municipal.*VIDA v2/);});
 await check('Repetir complemento não duplica construções ou população',async()=>{A.match(await step('globalBuildingsDownload'),/0 contornos adicionados/);const saved=JSON.parse(await download('save','repetido.json'));A.equal(saved.layers.buildings.features.length,3);A(!saved.sources.buildings.includes('Sem contornos globais utilizáveis'));});
 await check('Aviso dinâmico muda de idioma após um download em inglês',async()=>{await p.locator('[data-lang=en]').click();await step('globalBuildingsDownload');A.match(await p.locator('#buildingCoverageInfo').innerText(),/image-derived footprints/);await p.locator('[data-lang=es]').click();A.match(await p.locator('#buildingCoverageInfo').innerText(),/contornos estimados por imágenes/);await p.locator('[data-lang=pt]').click();A.match(await p.locator('#buildingCoverageInfo').innerText(),/contornos estimados por imagens/);});
 await check('Edificação estimada seca fica fora da demanda e não recebe rota',async()=>{A.match(await step('calculate'),/Cenário calculado/);const routes=JSON.parse(await download('routes','rotas.geojson'));A.equal(routes.metadata.summary.required,2);A.equal(routes.metadata.summary.people,13);A.equal(routes.features.length,2);A(routes.features.every(f=>f.properties.edificacao_intersecta_mancha===true));A.equal(routes.features.filter(f=>f.properties.contorno_estimado===true).length,1);A(!routes.features.some(f=>f.properties.edificacao==='vida-v2/BRA/3'));});
 await check('Planilha informa fonte e natureza estimada de cada contorno',async()=>{const csv=await download('csv','edificacoes.csv');A.match(csv,/"contorno_estimado";"fonte_contorno"/);A.match(csv,/vida-v2\/BRA\/3/);A.match(csv,/VIDA v2/);});
 const complemented=JSON.parse(await download('save','reabrir.json'));
 await check('Reabrir cenário mantém os contornos e sua origem',async()=>{await load(complemented);const reopened=JSON.parse(await download('save','reaberto.json'));A.deepEqual(reopened.layers.buildings,complemented.layers.buildings);A.equal(reopened.sources.buildings,complemented.sources.buildings);});
 await check('Falha no complemento preserva integralmente a base carregada',async()=>{await p.evaluate(()=>window.flatgeobuf={deserialize:async function*(){throw Error('Serviço indisponível no ensaio');}});A.match(await step('globalBuildingsDownload'),/Serviço indisponível/);A(await p.locator('#status').evaluate(n=>n.classList.contains('error')));const after=JSON.parse(await download('save','falha-preservada.json'));A.deepEqual(after.layers.buildings,complemented.layers.buildings);});
 await check('Trocar configuração durante aquisição cancela e descarta resultado antigo',async()=>{await p.evaluate(rows=>window.flatgeobuf={deserialize:async function*(){await new Promise(r=>setTimeout(r,500));yield rows;}},raw(4,.0045));await p.locator('#globalBuildingsDownload').click();await p.locator('#minutes').fill('21');await p.waitForFunction(()=>!document.querySelector('#globalBuildingsDownload').disabled);A.match(await p.locator('#status').innerText(),/Configuração alterada durante/);const after=JSON.parse(await download('save','corrida-preservada.json'));A.deepEqual(after.layers.buildings,complemented.layers.buildings);});
 await check('Controles do complemento traduzidos em inglês e espanhol',async()=>{for(const [lang,text]of [['en','Find missing buildings'],['es','Buscar edificios ausentes'],['pt','Buscar edificações ausentes']]){await p.locator('[data-lang='+lang+']').click();A.equal((await p.locator('#globalBuildingsDownload').innerText()).trim(),text);}});
 await check('Aviso de falha da base automática continua no resultado',async()=>{const a=structuredClone(scene);a.sources.buildings='OpenStreetMap (ODbL) · Complemento global indisponível';await load(a);A.match(await step('calculate'),/Cenário calculado/);A.match(await p.locator('#results').innerText(),/O complemento global não foi concluído/);});
 await check('Calcular com ruas ausentes mantém a base municipal importada',async()=>{
  const a=structuredClone(scene);delete a.layers.roads;await load(a);
  const osm={elements:[{type:'way',id:5,nodes:[1,2],tags:{highway:'residential'},geometry:[{lon:x,lat:y},{lon:x+.006,lat:y}]},{type:'way',id:9,tags:{building:'yes',population:'999'},geometry:ring(x+.001,y-.00005,x+.0011,y+.00005).map(([lon,lat])=>({lon,lat}))}]};
  await p.route('**/interpreter',r=>r.fulfill({json:osm}));
  await p.evaluate(()=>window.flatgeobuf={deserialize:async function*(){throw Error('Não deve substituir a base importada');}});
  A.match(await step('autoAll'),/Cenário calculado/);
  const after=JSON.parse(await download('save','cadastro-preservado.json'));A.deepEqual(after.layers.buildings,scene.layers.buildings);A.equal(after.sources.buildings,scene.sources.buildings);
 });
 await check('Consulta sem contornos mantém cadastro e aviso após cálculo e reabertura',async()=>{
  await load(scene);await p.evaluate(()=>window.flatgeobuf={deserialize:async function*(){}});
  A.match(await step('globalBuildingsDownload'),/não trouxe contornos utilizáveis/);A(await p.locator('#status').evaluate(n=>n.classList.contains('aviso')));
  const saved=JSON.parse(await download('save','sem-contornos.json'));A.deepEqual(saved.layers.buildings,scene.layers.buildings);A.match(saved.sources.buildings,/Sem contornos globais utilizáveis no recorte/);
  A.match(await step('calculate'),/Cenário calculado/);A.match(await p.locator('#results').innerText(),/não confirma cobertura completa/);
  await load(saved);A.match(await p.locator('#buildingCoverageInfo').innerText(),/não confirma cobertura completa/);
  for(const [lang,text]of [['en',/no usable footprints/],['es',/contornos utilizables/],['pt',/contornos utilizáveis/]]){await p.locator('[data-lang='+lang+']').click();A.match(await p.locator('#buildingCoverageInfo').innerText(),text);}
  await p.evaluate(row=>window.flatgeobuf={deserialize:async function*(url){if(url.includes('country_iso=BRA/'))yield row;}},raw(2,.002));
  A.match(await step('globalBuildingsDownload'),/1 contornos adicionados/);const recovered=JSON.parse(await download('save','cobertura-recuperada.json'));A.equal(recovered.layers.buildings.features.length,2);A(!recovered.sources.buildings.includes('Sem contornos globais utilizáveis'));
 });
 await check('País fora da base global: a busca terminou, não falhou, e não é repetida',async()=>{
  // Nova Caledônia
  const muda=o=>JSON.parse(JSON.stringify(o),(k,v)=>Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==='number')?[v[0]-x+166.4,v[1]-y-22.3]:v),a=muda(scene);delete a.layers.roads;delete a.layers.buildings;delete a.sources.buildings;await load(a);
  let pedidos=0;const q=r=>{pedidos++;return r.fulfill({json:{elements:[{type:'way',id:5,nodes:[1,2],tags:{highway:'residential'},geometry:[{lon:166.4,lat:-22.3},{lon:166.406,lat:-22.3}]},{type:'way',id:9,tags:{building:'house'},geometry:ring(166.401,-22.30005,166.4011,-22.29995).map(([lon,lat])=>({lon,lat}))}]}});};
  await p.unroute('**/interpreter');await p.route('**/interpreter',q);await p.evaluate(()=>window.flatgeobuf={deserialize:async function*(){throw Error('Não há base para consultar');}});
  for(let i=0;i<2;i++){A.match(await step('autoAll'),/Cenário calculado/);A.match(await p.locator('#buildingCoverageInfo').innerText(),/não trouxe contornos utilizáveis/);A.equal(pedidos,1);}
  A.match(JSON.parse(await download('save','sem-cobertura.json')).sources.buildings,/^OpenStreetMap \(ODbL\).* · Sem contornos globais utilizáveis no recorte$/);
 });
 await check('Nenhuma exceção JavaScript durante os fluxos',()=>A.deepEqual(errors,[]));
 const report={origin,method:'Actual browser/worker; synthetic footprints and controlled reader; base map tiles disabled',checks,pageErrors:errors,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length};fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,failed:report.failed}));if(report.failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.close();});
