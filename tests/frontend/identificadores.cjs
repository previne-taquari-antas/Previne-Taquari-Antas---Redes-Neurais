// Source IDs may repeat or be empty. Exported record references must still join
// every CSV row to its geometry, route and position in the inspector.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),A=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),out=process.env.IDENTIFICADORES_REPORT_DIR||'/tmp/previne-identificadores';
fs.mkdirSync(out,{recursive:true});
const x=-51,y=-29;
const feature=(type,coordinates,properties={},id)=>({type:'Feature',geometry:{type,coordinates},properties,...(id===undefined?{}:{id})});
const fc=features=>({type:'FeatureCollection',features});
const scene={schema:'previne-municipal-v1',options:{municipality:'Teste sintético de identificadores',allBuildings:false,mode:'manual',pointObjective:'balanced',enforceCapacity:true,minutes:20,speed:1,margin:0,peoplePerBuilding:3},
 layers:{roads:fc([feature('LineString',[[x,y],[x+.007,y]],{highway:'residential'})]),
  buildings:fc([
   feature('Point',[x+.001,y],{population:2},'cadastro'),
   feature('Point',[x+.002,y],{population:7,id:'cadastro'}),
   feature('Point',[x+.003,y],{population:5},4),
   feature('Point',[x+.004,y],{population:3}),
   feature('Point',[x+.003,y+.004],{population:4},''),
   feature('Point',[x+.008,y+.008],{population:8},'exterior'),
   feature('Point',[x+.002,y+.0002],{population:6},'=1+1'),
   feature('Point',[x+.004,y+.004],{population:1},0)
  ]),
  flood:fc([feature('Polygon',[[[x-.001,y-.001],[x+.006,y-.001],[x+.006,y+.006],[x-.001,y+.006],[x-.001,y-.001]]])]),
  destinations:fc([feature('Point',[x+.007,y],{name:'Abrigo',capacity:50,occupancy:0})])},
 sources:{buildings:'Fixture sintética; IDs repetidos, vazio, zero e fórmula'}};
function csvRows(text){text=text.replace(/^\uFEFF/,'');const sep=text.startsWith('"')&&/^"[^"]*",/.test(text)?',':';',num=v=>sep===';'&&/^-?\d+,\d+$/.test(v)?v.replace(',','.'):v;const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}
  else if(!quoted&&c===sep){row.push(field);field='';}else if(!quoted&&(c==='\r'||c==='\n')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(Boolean))rows.push(row);row=[];field='';}else field+=c;}
 if(field||row.length){row.push(field);rows.push(row);}const header=rows.shift();return rows.map(values=>Object.fromEntries(header.map((key,i)=>[key,num(values[i])])));}
const sourceId=(s,i)=>String(s.layers.buildings.features[i].id??s.layers.buildings.features[i].properties.id??i+1);
const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));});
const checks=[],errors=[];let browser,p;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=process.env.IDENTIFICADORES_ORIGIN||'http://127.0.0.1:'+server.address().port,isPublic=!origin.startsWith('http://127.0.0.1:');
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--no-sandbox'],...(isPublic&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
 p=await browser.newPage({viewport:{width:1440,height:1050},ignoreHTTPSErrors:true,acceptDownloads:true});p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));
 await p.route('https://cdn.jsdelivr.net/npm/**',r=>r.fulfill({path:path.join(__dirname,'node_modules',r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''))}));
 await p.route('**tile.openstreetmap.org/**',r=>r.abort());A.equal((await p.goto(origin+'/cenario_municipal.html?identificadores10='+Date.now())).status(),200);
 async function load(s){await p.locator('[data-lang=pt]').click();await p.locator('#avancado').evaluate(n=>n.open=true);await p.locator('#load').setInputFiles({name:'identificadores.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(s))});await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Predefinições reabertas'));}
 async function calc(){await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);A.match(await p.locator('#status').innerText(),/Cenário calculado|Demanda não determinada/);}
 async function download(id,name){const waiting=p.waitForEvent('download');await p.locator('#'+id).click();const d=await waiting,file=path.join(out,name);await d.saveAs(file);return fs.readFileSync(file,'utf8');}
 async function check(name,fn){try{await fn();checks.push({name,pass:true});console.log('PASS',name);}catch(e){checks.push({name,pass:false,error:e.message});console.log('FAIL',name,e.message);await p.screenshot({path:path.join(out,'failure-'+checks.length+'.png')});}}
 async function exports(prefix){return {rows:csvRows(await download('csv',prefix+'.csv')),routes:JSON.parse(await download('routes',prefix+'-rotas.geojson')),pending:JSON.parse(await download('pendingGeojson',prefix+'-pendencias.geojson'))};}
 function verify(s,e){
  A.equal(e.rows.length,s.layers.buildings.features.length);A.equal(new Set(e.rows.map(b=>b.edificacao_id)).size,e.rows.length);
  for(const [i,row]of e.rows.entries()){
   A.equal(row.edificacao_id,'edificacao-'+(i+1));A.equal(Number(row.edificacao_indice),i+1);
   const raw=sourceId(s,i),safe=/^[=+@-]/.test(raw)?"'"+raw:raw;A.equal(row.edificacao,safe);
  }
  for(const file of [e.routes,e.pending]){
   A.match(file.metadata.referencia_edificacoes,/edificacao_id.*edificacao_indice/);
   A.equal(new Set(file.features.map(f=>f.id)).size,file.features.length);
   for(const f of file.features){const b=f.properties,i=b.edificacao_indice-1,row=e.rows[i];A(row);A.equal(f.id,b.edificacao_id);A.equal(b.edificacao_id,row.edificacao_id);A.equal(b.edificacao,sourceId(s,i));A.equal(b.pessoas,Number(row.pessoas));}
  }
 }
 await load(scene);await calc();let first=await exports('inicial');
 await check('CSV, rotas e pendências têm referências únicas, apesar de IDs originais repetidos/vazios',async()=>{verify(scene,first);A.equal(first.routes.features.length,5);A.equal(first.pending.features.length,2);A.equal(first.rows[0].edificacao,first.rows[1].edificacao);A.equal(first.rows[2].edificacao,first.rows[3].edificacao);A.equal(first.rows[4].edificacao,'');A.equal(first.rows[7].edificacao,'0');});
 await check('Somente casas da demanda recebem rotas; pendências preservam geometrias e posições globais',async()=>{A.equal(first.rows[5].situacao,'fora_do_escopo');A(!first.routes.features.some(f=>f.properties.edificacao_indice===6));A.deepEqual(first.pending.features.map(f=>f.properties.edificacao_indice),[5,8]);for(const f of first.pending.features)A.deepEqual(f.geometry,scene.layers.buildings.features[f.properties.edificacao_indice-1].geometry);});
 await check('Aviso e inspeção no mapa distinguem duas edificações com o mesmo ID pela posição',async()=>{A.equal(await p.locator('#buildingIdentityNotice').count(),1);for(const i of [1,2]){await p.locator('#buildingIndex').fill(String(i));A.match(await p.locator('#buildingDetail').innerText(),new RegExp('Posição na base: '+i+'\\b'));await p.locator('#buildingIndex').press('Enter');A.match(await p.locator('.leaflet-popup-content').last().innerText(),new RegExp('Posição na base: '+i+'\\b'));}await p.screenshot({path:path.join(out,'posicao-no-mapa.png')});});
 await check('Salvar/reabrir mantém os identificadores de origem e as referências da mesma base',async()=>{const saved=JSON.parse(await download('save','cenario.json'));A.deepEqual(saved.layers.buildings,scene.layers.buildings);await load(saved);await calc();const next=await exports('reaberto');verify(saved,next);A.deepEqual(next.rows.map(b=>b.edificacao_id),first.rows.map(b=>b.edificacao_id));});
 await check('Uma base reordenada usa novas posições e mantém os cruzamentos corretos em cada arquivo',async()=>{const s=structuredClone(scene);s.layers.buildings.features.reverse();await load(s);await calc();verify(s,await exports('reordenado'));});
 await check('Aviso e posição são traduzidos em inglês e espanhol',async()=>{await load(scene);await calc();for(const [lang,notice,position]of [['en',/duplicate|empty/i,'Dataset position: '],['es',/repetidos|vacíos/i,'Posición en la base: ']]){await p.locator('[data-lang='+lang+']').click();A.equal(await p.locator('#buildingIdentityNotice').count(),1);A.match(await p.locator('#buildingIdentityNotice').innerText(),notice);A.match(await p.locator('#buildingDetail').innerText(),new RegExp(position+await p.locator('#buildingIndex').inputValue()+'\\b'));A.match(await p.locator('#buildingMatchCount').innerText(),lang==='en'?/Buildings in this filter/:/Edificaciones en este filtro/);await p.locator('#buildingFilter').selectOption('unserved');await p.locator('#buildingIndex').fill('8');A.match(await p.locator('#buildingDetail').innerText(),new RegExp(position+'8\\b'));await p.locator('#buildingIndex').press('Enter');A.match(await p.locator('.leaflet-popup-content').last().innerText(),new RegExp(position+'8\\b'));verify(scene,await exports('idioma-'+lang));}await p.locator('[data-lang=pt]').click();});
 await check('Exposição toda indeterminada exporta referências únicas sem fabricar rotas',async()=>{const s=structuredClone(scene);s.layers.flood={...fc([]),coverage:{version:1,width:1,height:1,bbox:[x-.001,y-.001,x+.009,y+.009],classes:[0]}};await load(s);await calc();A(await p.locator('#routes').isDisabled());A(await p.locator('#csv').isDisabled());const file=JSON.parse(await download('pendingGeojson','indeterminadas.geojson'));A.equal(file.features.length,8);A.equal(new Set(file.features.map(f=>f.id)).size,8);for(const [i,f]of file.features.entries()){A.equal(f.id,'edificacao-'+(i+1));A.equal(f.properties.edificacao_id,f.id);A.equal(f.properties.edificacao_indice,i+1);A.equal(f.properties.edificacao,sourceId(s,i));A.deepEqual(f.geometry,s.layers.buildings.features[i].geometry);}for(const [lang,text]of [['en',/Dataset position: 1/],['es',/Posición en la base: 1/]]){await p.locator('[data-lang='+lang+']').click();A.match(await p.locator('#buildingDetail').innerText(),text);A(await p.locator('#routes').isDisabled());}});
 await check('Base com IDs únicos não recebe aviso de ambiguidade',async()=>{const s=structuredClone(scene);s.layers.buildings.features.forEach((f,i)=>f.id='unico-'+i);await load(s);await calc();A.equal(await p.locator('#buildingIdentityNotice').count(),0);verify(s,await exports('unicos'));});
 await check('320 px: aviso, posição e controles de inspeção não causam transbordo horizontal',async()=>{await p.setViewportSize({width:320,height:850});await load(scene);await calc();await p.locator('#buildingInspector').scrollIntoViewIfNeeded();const size=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));A(size.scroll<=size.width+1);A.equal(await p.locator('#buildingIdentityNotice').count(),1);await p.screenshot({path:path.join(out,'identificadores-320.png')});});
 await check('Nenhuma exceção JavaScript',async()=>A.deepEqual(errors,[]));
 const report={origin,synthetic:true,method:'Actual page/worker; pinned npm CDN versions; OSM tiles blocked',checks,pageErrors:errors,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length};fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));if(report.failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();server.close();});
