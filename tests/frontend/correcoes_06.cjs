// Regressões por cliques: redistribuição de vagas, exposição e mensagens de pendência.
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const A = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const out = process.env.CORRECOES06_REPORT_DIR || '/tmp/previne-correcoes06';
fs.mkdirSync(out, { recursive: true });
const origin = process.env.CORRECOES06_ORIGIN?.replace(/\/$/, '');
const feature = (type, coordinates, properties = {}) => ({ type: 'Feature', geometry: { type, coordinates }, properties });
const fc = features => ({ type: 'FeatureCollection', features });
const box = (w,s,e,n) => feature('Polygon', [[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
const scene = {
  schema: 'previne-municipal-v1',
  options: { municipality: 'Distribuição de vagas · teste sintético', allBuildings: false,
    mode: 'manual', pointObjective: 'balanced', enforceCapacity: true,
    minutes: 20, speed: 1, margin: 0, peoplePerBuilding: 3, destinationPriority: 'coverage' },
  sources: { buildings: 'Dados sintéticos para teste, sem validade operacional' },
  layers: {
    roads: fc([feature('LineString', [[0,0],[.002,0]], { highway: 'residential' })]),
    buildings: fc([6,7,9].map((population,i) => feature('Point', [.00005*(i+1),0], { id: 'H'+i, population })).concat([
      feature('Point', [.0018,0], { id: 'seca', population: 11 }),
    ])),
    destinations: fc([feature('Point', [.001,0], { name: 'D0', capacity: 14, occupancy: 0 }),
      feature('Point', [.002,0], { name: 'D1', capacity: 12, occupancy: 0 })]),
    flood: fc([box(-.00001,-.00001,.0005,.00001)]),
  },
};
const server = http.createServer((req,res) => {
  const file = path.resolve(root, '.'+decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.statusCode=404; return res.end();
  }
  res.setHeader('Content-Type', ({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css'})[path.extname(file)] || 'application/octet-stream');
  res.end(fs.readFileSync(file));
});
let browser;
const checks=[], pageErrors=[];
(async () => {
  if (!origin) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = origin || 'http://127.0.0.1:'+server.address().port;
  browser = await chromium.launch({ headless: true,
    executablePath: process.env.CHROME_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    args: ['--no-sandbox'], ...(origin && process.env.HTTPS_PROXY ? { proxy:{server:process.env.HTTPS_PROXY} } : {}) });
  const page = await browser.newPage({ viewport: {width:1440,height:1000} });
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.route('https://cdn.jsdelivr.net/npm/**', request => request.fulfill({ path: path.join(__dirname,'node_modules',request.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,'')) }));
  await page.route('https://tile.openstreetmap.org/**', request => request.abort());
  await page.goto(url+'/cenario_municipal.html');
  await page.locator('details').evaluateAll(nodes => nodes.forEach(node => node.open=true));
  async function load(data) {
    await page.locator('#load').setInputFiles({name:'correcoes06.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
    A.match(await page.locator('#status').innerText(), /Predefinições reabertas/);
  }
  async function download(id, json=true) {
    const event=page.waitForEvent('download'); await page.locator('#'+id).click();
    const text=fs.readFileSync(await(await event).path(),'utf8'); return json ? JSON.parse(text) : text;
  }
  async function calculate() {
    await page.locator('#calculate').click();
    await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
    A.match(await page.locator('#status').innerText(), /Cenário calculado/);
    return download('routes');
  }
  function assertLoads(routes, capacities) {
    const loads = Object.fromEntries(Object.keys(capacities).map(name => [name,0]));
    for (const route of routes.features) {
      A(Number.isInteger(route.properties.pessoas)); A(route.properties.edificacao_intersecta_mancha);
      A.notEqual(route.properties.edificacao,'seca'); loads[route.properties.destino]+=route.properties.pessoas;
    }
    for (const [name,capacity] of Object.entries(capacities)) A(loads[name]<=capacity, name+' excede as vagas');
    return loads;
  }
  const parseCSV = text => {
    const lines=text.trim().replace(/^\ufeff/,'').split(/\r?\n/).map(line=>line.slice(1,-1).split('";"'));
    const headers=lines.shift(); return lines.map(values=>Object.fromEntries(headers.map((header,i)=>[header,values[i]])));
  };
  await load(scene); const first=await calculate();
  A.equal(first.metadata.summary.people,22); A.equal(first.metadata.summary.served,22);
  A.equal(first.features.length,3); A.deepEqual(assertLoads(first,{D0:14,D1:12}),{D0:13,D1:9});
  A.equal(first.metadata.summary.outsideFloodBuildings,1);
  const csv=await download('csv',false), rows=parseCSV(csv), dry=rows.find(row=>row.edificacao==='seca');
  A.equal(dry.situacao,'fora_do_escopo'); A.equal(dry.destino,''); A.equal(dry.tempo_min,'');
  fs.writeFileSync(path.join(out,'redistribuicao.csv'),csv); fs.writeFileSync(path.join(out,'redistribuicao.geojson'),JSON.stringify(first));
  checks.push({name:'Famílias de 6, 7 e 9 pessoas atendidas com 14/12 vagas, sem calcular a edificação seca',passed:true});
  const saved=await download('save'); await load(saved); A(await page.locator('#routes').isDisabled());
  const reopened=await calculate(); A.deepEqual(reopened.features,first.features);
  A.deepEqual(assertLoads(reopened,{D0:14,D1:12}),{D0:13,D1:9});
  checks.push({name:'Exportar, salvar e reabrir preserva a distribuição corrigida',passed:true});
  const occupied=structuredClone(scene); occupied.layers.destinations.features[0].properties.occupancy=6;
  await load(occupied); const limited=await calculate(); assertLoads(limited,{D0:8,D1:12});
  A.equal(limited.metadata.summary.people,22); A(limited.metadata.summary.served<=20);
  const capacityInput=page.locator('#destinationList input[type=number]').first();
  await capacityInput.fill('14.5'); await capacityInput.press('Tab');
  A(await page.locator('#routes').isDisabled()); await page.locator('#calculate').click();
  await page.waitForFunction(()=>!document.querySelector('#calculate').disabled);
  A(await page.locator('#routes').isDisabled());
  checks.push({name:'Ocupação desconta vagas e capacidade fracionária impede exportar cálculo inválido',passed:true});
  const blocked=structuredClone(scene); blocked.layers.blocks=fc([feature('LineString',[[.00075,-.0001],[.00075,.0001]])]);
  await load(blocked); const cut=await calculate();
  A.equal(cut.metadata.summary.people,22); A.equal(cut.metadata.summary.served,0); A.equal(cut.features.length,0);
  A(cut.metadata.summary.manualBlockedEdges>0); await page.locator('#clearBlocks').click();
  const restored=await calculate(); A.equal(restored.metadata.summary.served,22); A.deepEqual(restored.features,first.features);
  checks.push({name:'Redistribuição respeita bloqueio real da rede; remover restaura atendimento',passed:true});
  const disconnected=structuredClone(scene);
  disconnected.layers.roads.features.push(feature('LineString',[[.02,.01],[.022,.01]],{highway:'residential'}));
  disconnected.layers.flood.features.push(box(.0199,.0099,.0221,.0101));
  for(let i=0;i<17;i++) disconnected.layers.buildings.features.push(feature('Point',[.02001+i*.00005,.01],{id:'U'+i,population:1}));
  await load(disconnected);const independent=await calculate();
  A.equal(independent.metadata.summary.served,22);A.equal(independent.features.length,3);
  A.deepEqual(assertLoads(independent,{D0:14,D1:12}),{D0:13,D1:9});
  checks.push({name:'Casas sem abrigo em outra rede não impedem a redistribuição do grupo conectado',passed:true});
  // A genuinely large group retains the approximate-allocation explanation.
  const unresolved=structuredClone(scene),weights=[9,8,23,10,21,8,23,6,17,8,11,22,25,12,11,22,17];
  unresolved.layers.buildings=fc(weights.map((population,i)=>feature('Point',[(i+1)*.00001,0],{id:'L'+i,population})));
  unresolved.layers.destinations.features.forEach((site,i)=>site.properties.capacity=[102,152][i]);
  await load(unresolved); const approximate=await calculate();
  A.equal(approximate.metadata.summary.people,253);A.equal(approximate.metadata.summary.served,247);
  const pendingRows=parseCSV(await download('csv',false));
  A(pendingRows.some(row=>row.situacao==='Distribuição de vagas não resolvida'));
  A.match(await page.locator('#results').innerText(),/O cálculo aproximado não comprovou falta de vagas/);
  for(const [lang,reason,guidance] of [
    ['en',/allocation of shelter places unresolved/i,/has not proved a shortage of places/],
    ['es',/distribución de plazas sin resolver/i,/no ha demostrado falta de plazas/],
    ['pt',/Distribuição de vagas não resolvida/,/não comprovou falta de vagas/],
  ]) {
    await page.locator('[data-lang='+lang+']').click(); const text=await page.locator('#results').innerText();
    A.match(text,reason); A.match(text,guidance);
  }
  fs.writeFileSync(path.join(out,'pendencias.geojson'),JSON.stringify(approximate));
  await page.screenshot({path:path.join(out,'distribuicao-pendente.png')});
  checks.push({name:'Caso acima do limite recebe motivo de distribuição não resolvida, com orientação nos três idiomas',passed:true});
  A.deepEqual(pageErrors,[]);
  const report={origin:url,passed:checks.length,failed:0,checks,pageErrors};
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)); console.log(JSON.stringify(report));
})().catch(error => {
  fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({error:error.message,stack:error.stack,checks,pageErrors},null,2));
  console.error(error); process.exitCode=1;
}).finally(async()=>{if(browser)await browser.close();if(server.listening)server.close();});
