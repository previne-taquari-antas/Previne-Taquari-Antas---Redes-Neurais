// Aceitação das tarefas simuladas: destinos compartilháveis, pendências e inspeção.
// Dados sintéticos declarados; engine/worker reais. CDNs fixadas servidas do npm local;
// tiles desativados para que rede externa não determine o resultado.
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const out = process.env.USABILIDADE_REPORT_DIR || '/tmp/previne-usabilidade';
fs.mkdirSync(out, { recursive: true });
const f = (type, coordinates, properties = {}) => ({ type: 'Feature', geometry: { type, coordinates }, properties });
const fc = features => ({ type: 'FeatureCollection', features });
const rect = (w, s, e, n, properties = {}) => f('Polygon', [[[w,s],[e,s],[e,n],[w,n],[w,s]]], properties);
const x = -51, y = -29;
const manual = {
  schema: 'previne-municipal-v1',
  options: { municipality:'Ensaio sintético — pendências', allBuildings:false, mode:'manual', margin:0,
    minutes:1, speed:1, peoplePerBuilding:3, enforceCapacity:false, excludeFlood:false,
    roadTypes:'residential', destinationPriority:'coverage', pointObjective:'balanced' },
  layers: {
    roads:fc([f('LineString',[[x,y],[x+.005,y]],{highway:'residential'})]),
    buildings:fc([
      rect(x+.00385,y-.00005,x+.00395,y+.00005,{id:'atendida',pessoas:2}),
      f('Point',[x+.0005,y],{id:'tempo',pessoas:4}),
      rect(x+.0029,y+.0039,x+.0031,y+.0041,{id:'acesso',pessoas:5}),
      f('Point',[x+.005,y],{id:'seca',pessoas:6}),
      f('Point',[x+.007,y],{id:'incerta',pessoas:7})
    ]),
    flood:{...fc([]),coverage:{version:1,width:4,height:1,bbox:[x,y-.01,x+.008,y+.01],classes:[2,2,1,0]}},
    destinations:fc([f('Point',[x+.0045,y],{nome:'Abrigo Municipal de Referência',tipo:'abrigo',capacidade:50,ocupacao:0})])
  }, sources:{buildings:'Fixture sintética autocontida',destinations:'Cadastro sintético'}
};
const automatic = {
  schema:'previne-municipal-v1',
  options:{...manual.options,municipality:'Ensaio sintético — nomes automáticos',allBuildings:true,mode:'automatico',minutes:2,speed:.9},
  layers:{roads:fc(Array.from({length:80},(_,i)=>f('LineString',[[x+i*.0001,y],[x+(i+1)*.0001,y]],{highway:'residential'}))),
    buildings:fc([f('Point',[x+.0075,y],{pessoas:3})])},sources:{roads:'Fixture sintética de 80 segmentos'}
};
// Leitura CSV real, preservando aspas escapadas, campos vazios e linhas internas.
function csvRows(text) {
  text=text.replace(/^\uFEFF/,'');const sep=text.startsWith('"')&&/^"[^"]*",/.test(text)?',':';',num=v=>sep===';'&&/^-?\d+,\d+$/.test(v)?v.replace(',','.'):v;
  const rows=[];let row=[], field='', quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}
    else if(!quoted&&c===sep){row.push(field);field='';}
    else if(!quoted&&(c==='\r'||c==='\n')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(Boolean))rows.push(row);row=[];field='';}
    else field+=c;
  }
  if(field||row.length){row.push(field);rows.push(row);}
  const header=rows.shift();return rows.map(values=>Object.fromEntries(header.map((key,i)=>[key,num(values[i])])));
}
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
let browser,p;const checks=[],errors=[];
async function check(name,run){try{await run();checks.push({name,pass:true});console.log('PASS',name);}catch(e){checks.push({name,pass:false,error:e.message});console.log('FAIL',name,e.message);await p.screenshot({path:path.join(out,'falha-'+checks.length+'.png')}).catch(()=>{});}}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin=process.env.USABILIDADE_ORIGIN||'http://127.0.0.1:'+server.address().port;
  const isPublic=!['localhost','127.0.0.1','::1'].includes(new URL(origin).hostname);
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--no-sandbox'],...(isPublic&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
  p=await browser.newPage({viewport:{width:1440,height:1050},ignoreHTTPSErrors:true,acceptDownloads:true});p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));
  await p.route('https://cdn.jsdelivr.net/npm/**',route=>{
    const dep=route.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''),file=path.join(__dirname,'node_modules',dep);
    if(dep==='leaflet/dist/leaflet.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(file,'utf8')+'\n;(()=>{const map=L.map;L.map=(...args)=>(window.__usabilidadeMap=map(...args));})();'});
    return route.fulfill({path:file});
  });
  await p.route('**tile.openstreetmap.org/**',route=>route.abort());
  await p.goto(origin.replace(/\/$/,'')+'/cenario_municipal.html');
  async function load(scene){await p.locator('#avancado').evaluate(n=>n.open=true);await p.locator('#load').setInputFiles({name:'ensaio.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(scene))});await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Predefinições reabertas'));}
  async function calculate(){await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);assert.match(await p.locator('#status').innerText(),/Cenário calculado|Demanda não determinada/);}
  async function download(id,name){const waiting=p.waitForEvent('download');await p.locator('#'+id).click();const d=await waiting;const file=path.join(out,name);await d.saveAs(file);return fs.readFileSync(file,'utf8');}
  async function snapshot(name){await p.screenshot({path:path.join(out,name+'.png')});fs.writeFileSync(path.join(out,name+'.txt'),await p.locator('body').innerText());}
  async function tableRows(){return p.locator('#destinationTable tbody tr').evaluateAll(rows=>rows.map(row=>({numero:Number(row.dataset.i)+1,nome:row.cells[1].querySelector('.cell-value')?.childNodes[0]?.textContent.trim(),text:row.innerText})));}
  async function matchingExports(prefix){
    const rows=await tableRows(),routes=JSON.parse(await download('routes',prefix+'-rotas.geojson')),csv=csvRows(await download('csv',prefix+'-relatorio.csv'));
    assert.equal(routes.metadata.pontos.length,rows.length);
    for(const row of rows){const point=routes.metadata.pontos.find(d=>d.numero===row.numero);assert(point);assert.equal(point.id,'ponto-'+row.numero);assert.equal(point.nome,row.nome);assert(Number.isFinite(point.latitude)&&Number.isFinite(point.longitude));
      const marker=p.locator('.leaflet-marker-icon.dest-ic:not(.sm)').filter({hasText:String(row.numero)});assert(await marker.count());}
    for(const route of routes.features){const a=route.properties,point=routes.metadata.pontos.find(d=>d.id===a.ponto_id),c=csv.find(d=>d.edificacao===String(a.edificacao));assert(point&&c);
      assert.equal(a.ponto_numero,point.numero);assert.equal(a.ponto_nome,point.nome);assert.equal(c.ponto_id,a.ponto_id);assert.equal(Number(c.ponto_numero),point.numero);assert.equal(c.ponto_nome,point.nome);
      assert.equal(Number(c.ponto_latitude),point.latitude);assert.equal(Number(c.ponto_longitude),point.longitude);assert.equal(a.ponto_latitude,point.latitude);assert.equal(a.ponto_longitude,point.longitude);
      assert.equal(Number(c.latitude_calculo),a.latitude_calculo);assert.equal(Number(c.longitude_calculo),a.longitude_calculo);assert.equal(c.destino,a.destino);assert(a.destino,'legacy destination retained');
    }
    return {rows,routes,csv};
  }
  await load(manual);await calculate();let manualExports,pending;
  await check('Manual: CSV e rotas correspondem à tabela e aos marcadores, preservando nomes e coordenadas negativas',async()=>{
    manualExports=await matchingExports('manual');assert.equal(manualExports.routes.features.length,1);assert.equal(manualExports.rows[0].nome,'Abrigo Municipal de Referência');assert.equal(manualExports.routes.features[0].properties.ponto_nome,'Abrigo Municipal de Referência');
  });
  await check('Pendências: duas não atendidas e uma indeterminada, sem origem seca nem rotas inventadas',async()=>{
    pending=JSON.parse(await download('pendingGeojson','manual-pendencias.geojson'));assert.equal(pending.features.length,3);
    const byId=Object.fromEntries(pending.features.map(feature=>[String(feature.properties.edificacao),feature]));assert.deepEqual(Object.keys(byId).sort(),['acesso','incerta','tempo']);
    assert.deepEqual(byId.acesso.geometry,manual.layers.buildings.features[2].geometry);assert.equal(byId.incerta.properties.demanda_status,'indeterminate');
    for(const feature of pending.features){assert.notEqual(feature.geometry.type,'LineString');assert(feature.properties.motivo);assert(Number.isFinite(feature.properties.latitude_calculo)&&Number.isFinite(feature.properties.longitude_calculo));assert(feature.properties.latitude_calculo<0&&feature.properties.longitude_calculo<0);}
    assert.equal(byId.tempo.properties.latitude_calculo,y);assert.equal(byId.tempo.properties.longitude_calculo,x+.0005);
  });
  await check('Filtros: não atendidas excluem seca e incerta; anterior/próxima e motivos preservam posição da base',async()=>{
    assert.equal(await p.locator('#buildingFilter').inputValue(),'all');await p.locator('#buildingFilter').selectOption('unserved');assert.match(await p.locator('#buildingMatchCount').innerText(),/\b2\b/);assert.equal(await p.locator('#buildingIndex').inputValue(),'2');
    await p.getByRole('button',{name:'Próxima edificação',exact:true}).click();assert.equal(await p.locator('#buildingIndex').inputValue(),'3');assert(await p.getByRole('button',{name:'Próxima edificação',exact:true}).isDisabled());
    await p.getByRole('button',{name:'Edificação anterior',exact:true}).click();assert.equal(await p.locator('#buildingIndex').inputValue(),'2');assert(await p.getByRole('button',{name:'Edificação anterior',exact:true}).isDisabled());
    const reasons=await p.locator('#buildingReason option').evaluateAll(options=>options.map(o=>o.value).filter(v=>v!=='all'));assert.equal(reasons.length,2);
    for(const reason of reasons){await p.locator('#buildingReason').selectOption(reason);assert.match(await p.locator('#buildingMatchCount').innerText(),/\b1\b/);assert.match(await p.locator('#buildingDetail').innerText(),new RegExp(reason.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));}
    await p.locator('#buildingFilter').selectOption('indeterminate');assert.match(await p.locator('#buildingMatchCount').innerText(),/\b1\b/);assert.equal(await p.locator('#buildingIndex').inputValue(),'5');assert(await p.locator('#buildingReason').isHidden());
    await p.locator('#showFilteredBuildings').click();await p.waitForTimeout(400);assert(await p.evaluate(([lon,lat])=>__usabilidadeMap.getBounds().contains([lat,lon]),[x+.007,y]));
    await p.getByRole('button',{name:'Ver edificação e rota no mapa',exact:true}).click();assert.match(await p.locator('.leaflet-popup-content').innerText(),/incerta|Exposição indeterminada/);assert.equal(await p.locator('path[stroke="#6c2a98"]').count(),0);await snapshot('filtro-incertas');
  });
  await check('Editar parâmetro invalida exportação antiga de pendências e recalcular a reabilita',async()=>{
    await p.locator('#minutes').fill('2');assert(await p.locator('#csv').isDisabled());assert(await p.locator('#routes').isDisabled());assert(await p.locator('#pendingGeojson').count()===0 || await p.locator('#pendingGeojson').isDisabled());
    await calculate();assert(await p.locator('#pendingGeojson').isEnabled());await download('pendingGeojson','recalculado-pendencias.geojson');assert.equal(await p.locator('#buildingFilter').inputValue(),'all');
  });
  const unknown=structuredClone(manual);unknown.layers.flood.coverage.classes=[0,0,0,0];
  await load(unknown);await calculate();
  await check('Demanda toda indeterminada continua exportável apenas como pendências',async()=>{
    assert(await p.locator('#csv').isDisabled());assert(await p.locator('#routes').isDisabled());assert(await p.locator('#pendingGeojson').isEnabled());
    const g=JSON.parse(await download('pendingGeojson','indeterminada-pendencias.geojson'));assert.equal(g.features.length,5);assert(g.features.every(feature=>feature.properties.demanda_status==='indeterminate'));
    await p.locator('#buildingFilter').selectOption('unserved');assert.match(await p.locator('#buildingMatchCount').innerText(),/\b0\b/);assert(await p.locator('#showFilteredBuildings').isDisabled());
    await p.locator('#buildingFilter').selectOption('indeterminate');assert.match(await p.locator('#buildingMatchCount').innerText(),/\b5\b/);
  });
  await check('Pendências de demanda indeterminada também são invalidadas quando o parâmetro muda',async()=>{
    await p.locator('#minutes').fill('2');
    assert(await p.locator('#pendingGeojson').count()===0 || await p.locator('#pendingGeojson').isDisabled());
    assert(await p.locator('#csv').isDisabled());assert(await p.locator('#routes').isDisabled());
    await calculate();assert(await p.locator('#pendingGeojson').isEnabled());
    const g=JSON.parse(await download('pendingGeojson','indeterminada-recalculada-pendencias.geojson'));
    assert.equal(g.features.length,5);assert(g.features.every(feature=>feature.properties.demanda_status==='indeterminate'));
  });
  await load(automatic);await calculate();
  await check('Sugestão automática original 65 corresponde ao ponto 1 exibido em todos os novos campos',async()=>{
    const {routes,rows,csv}=await matchingExports('automatico');assert.equal(rows.length,1);assert.equal(rows[0].numero,1);assert.match(csv[0].destino,/Ponto sugerido (?:[2-9]|\d{2,})/);assert.equal(csv[0].ponto_id,'ponto-1');assert.equal(csv[0].ponto_nome,'Sugerido pelo cálculo');assert.equal(routes.metadata.pontos[0].nome_original,csv[0].destino);
  });
  await load(manual);await calculate();await p.setViewportSize({width:320,height:844});
  await check('320 px: resultados cabem e palavras dos cartões não se partem',async()=>{
    await p.locator('#destinationTable').scrollIntoViewIfNeeded();await snapshot('mobile-320');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'page must fit mobile viewport');
    const broken=await p.locator('#destinationTable td .cell-value').evaluateAll(cells=>{
      const issues=[];
      for(const cell of cells){const walker=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){for(const match of node.textContent.matchAll(/[\p{L}]{4,}/gu)){const range=document.createRange();range.setStart(node,match.index);range.setEnd(node,match.index+match[0].length);if(range.getClientRects().length>1)issues.push(match[0]);}}}return issues;
    });assert.deepEqual(broken,[],'words must wrap at spaces, not between letters');
    const widths=await p.locator('#destinationTable td').evaluateAll(cells=>cells.map(cell=>cell.getBoundingClientRect().width));assert(widths.every(width=>width>180),'mobile destination rows should provide readable card widths');
  });
  await check('Filtros e exportação de pendências mantêm-se utilizáveis em inglês e espanhol',async()=>{
    for(const lang of ['en','es']){await p.locator('#buildingFilter').selectOption('all');await p.locator('[data-lang='+lang+']').click();assert.equal(await p.locator('#buildingFilter').inputValue(),'all');await p.locator('#buildingFilter').selectOption('unserved');assert.match(await p.locator('#buildingMatchCount').innerText(),/\b2\b/);assert(await p.locator('#pendingGeojson').isEnabled());assert(!/Sem atendimento/.test(await p.locator('#buildingFilter option[value=unserved]').innerText()));await p.locator('#showFilteredBuildings').click();assert(await p.locator('#map').evaluate(node=>node.getBoundingClientRect().top<innerHeight));}
    await snapshot('mobile-es');await p.locator('[data-lang=pt]').click();
  });
  await check('Nenhum erro JavaScript na execução',async()=>assert.deepEqual(errors,[]));
  const report={origin,methodology:'Synthetic fixtures; real engine/worker; pinned npm CDN dependencies; OSM tiles blocked; local requests bypass HTTPS proxy.',checks,pageErrors:errors,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length};fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(report.failed)process.exitCode=1;
})().catch(error=>{console.error(error);fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({error:error.message,stack:error.stack,checks,pageErrors:errors},null,2));process.exitCode=1;}).finally(async()=>{await browser?.close();server.close();});
