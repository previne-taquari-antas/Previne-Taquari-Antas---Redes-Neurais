// Quando menos da metade chega a pé, a página diz o que mudaria o resultado e aplica a mudança pelo botão.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),A=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),tipos={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'};
const server=http.createServer((q,s)=>{const p=path.resolve(root,'.'+decodeURIComponent(q.url.split('?')[0]));if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){s.statusCode=404;return s.end();}s.setHeader('Content-Type',tipos[path.extname(p)]||'application/octet-stream');s.end(fs.readFileSync(p));});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features}),rect=(w,s,e,n)=>f('Polygon',[[[w,s],[e,s],[e,n],[w,n],[w,s]]]);
// rua de 220 m: a mancha cobre até 0,0014; o fim da rua fica a ~67 m da água, menos que a folga de 100 m
const cena=(fim,options={})=>({schema:'previne-municipal-v1',options:{municipality:'Folga',mode:'automatico',minutes:20,speed:1,margin:100,destinationPriority:'coverage',pointObjective:'balanced',floodType:'observada',...options},sources:{},
  layers:{roads:fc([f('LineString',[[0,.0005],[fim,.0005]],{highway:'residential'})]),buildings:fc([f('Point',[.0005,.0005],{pessoas:4}),f('Point',[.001,.0005],{pessoas:6})]),flood:fc([rect(-.001,-.01,.0014,.01)])}});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const b=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']}),erros=[];
  async function abre(lang,viewport){
    const p=await b.newPage({viewport});p.on('pageerror',e=>erros.push(e.message));p.setDefaultTimeout(15000);
    await p.route('https://cdn.jsdelivr.net/npm/**',r=>r.fulfill({path:path.join(__dirname,'node_modules',r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''))}));
    await p.route('https://tile.openstreetmap.org/**',r=>r.abort());
    await p.goto('http://127.0.0.1:'+server.address().port+'/cenario_municipal.html?lang='+lang);
    await p.locator('details').evaluateAll(n=>n.forEach(x=>x.open=true));
    return {p,
      async carrega(s){const antes=await p.locator('#status').innerText();await p.locator('#load').setInputFiles({name:'c.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(s))});await p.waitForFunction(t=>document.querySelector('#status').innerText!==t,antes);},
      async calcula(){await p.locator('#calculate').click();await p.waitForFunction(()=>!document.querySelector('#calculate').disabled);}};
  }
  let {p,carrega,calcula}=await abre('pt',{width:1440,height:1000});
  await carrega(cena(.002));await calcula();
  A.match(await p.locator('#status').innerText(),/a pelo menos 100 m da mancha/);
  await p.locator('#avisoLonge button').first().waitFor();
  A.match(await p.locator('#avisoLonge').innerText(),/Aceitar ponto a 30 m da água \(hoje 100 m\): 10 pessoas chegam/);
  A.equal(await p.locator('#avisoLonge button').count(),1); // mais tempo não ajuda aqui, então não aparece
  await p.locator('#avisoLonge button').click();
  await p.waitForFunction(()=>/Cenário calculado: 1 ponto/.test(document.querySelector('#status').innerText));
  A.equal(await p.locator('#margin').inputValue(),'30');A.equal(await p.locator('#avisoLonge').count(),0);
  A.match(await p.locator('#avisoSaida').innerText(),/Destas, 10 passam no caminho pela área que inunda/);
  // rua comprida: só mais tempo resolve
  await carrega(cena(.003,{minutes:2,margin:20}));await p.locator('#minutes').fill('1');await calcula();
  await p.locator('#avisoLonge button').first().waitFor();
  A.match(await p.locator('#avisoLonge').innerText(),/Caminhar até 2 min \(hoje 1 min\)/);
  // sem saída: nada muda, e a página diz isso; mudar um campo encerra a comparação sem erro
  await carrega(cena(.0013));await calcula();
  await p.waitForFunction(()=>/mesmo com pontos mais perto da água/.test(document.querySelector('#avisoLonge')?.innerText||''));
  A.equal(await p.locator('#avisoLonge button').count(),0);await p.close();
  // ponto só possível em avenida: avisa; edificação com nome dá nome ao ponto quando a rua não tem
  ({p,carrega,calcula}=await abre('pt',{width:1280,height:900}));
  const av=cena(.002,{margin:30});av.layers.roads.features[0].properties.highway='primary';
  av.layers.buildings.features.push(f('Polygon',[[[.002,.0006],[.0021,.0006],[.0021,.0007],[.002,.0007],[.002,.0006]]],{building:'school',name:'Escola Azul',pessoas:0}));
  await carrega(av);await calcula();const linha=await p.locator('#destinationTable tbody').innerText();
  A.match(linha,/Perto de Escola Azul/);A.match(linha,/Fica em avenida, ponte/);
  // dois grupos de casas, cada um só alcança a sua ponta: pontos a menos de 40 m um do outro
  await p.close();
  ({p,carrega,calcula}=await abre('pt',{width:390,height:844}));
  const viz=cena(.002,{margin:30});viz.layers.roads.features=[f('LineString',[[0,.0005],[.0019,.0005]],{highway:'residential'}),f('LineString',[[0,.0003],[.0019,.0003]],{highway:'residential'})];
  viz.layers.buildings.features[1].geometry.coordinates=[.001,.0003];await carrega(viz);await calcula();
  A.equal(await p.locator('.ponto-vizinho').count(),2);A.match(await p.locator('.ponto-vizinho').first().innerText(),/menos de 40 m do ponto 2/);
  A(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.close();
  ({p,carrega,calcula}=await abre('en',{width:390,height:844}));
  await carrega(cena(.002));await calcula();await p.locator('#avisoLonge button').first().waitFor();
  A.match(await p.locator('#avisoLonge').innerText(),/Accept a point 30 m from the water \(now 100 m\): 10 people arrive/);
  A(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.close();
  // folha impressa: a área inteira no mapa, legenda fora do mapa, tabela em linhas; depois a tela volta ao que era
  ({p,carrega,calcula}=await abre('pt',{width:390,height:844}));
  const folha=cena(.002,{margin:30});folha.layers.aoi=fc([rect(-.004,-.004,.006,.005)]);await carrega(folha);await calcula();
  const vista=()=>p.evaluate(()=>{const m=document.querySelector('#map').getBoundingClientRect(),a=[...document.querySelectorAll('#map path.leaflet-interactive')].map(x=>x.getBoundingClientRect()).sort((x,y)=>y.width*y.height-x.width*x.height)[0],l=document.querySelector('#mapLegend').getBoundingClientRect();
    return {w:Math.round(m.width),h:Math.round(m.height),dentro:a.left>=m.left-1&&a.right<=m.right+1&&a.top>=m.top-1&&a.bottom<=m.bottom+1,legenda:l.top>=m.bottom-1};}),antes=await vista();
  await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));await p.setViewportSize({width:794,height:1123});await p.emulateMedia({media:'print'});await p.waitForTimeout(400);
  const papel=await vista();A.equal(papel.h,472);A.ok(papel.dentro,'a área inteira aparece');A.ok(papel.legenda,'a legenda fica embaixo do mapa');
  A.equal(await p.locator('#destinationTable thead').evaluate(x=>getComputedStyle(x).display),'table-header-group');
  await p.emulateMedia({media:'screen'});await p.setViewportSize({width:390,height:844});await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));await p.waitForTimeout(200);
  const volta=await vista();A.deepEqual([volta.w,volta.h],[antes.w,antes.h]);
  // tocar em Calcular enquanto a página ainda prepara os dados avisa e não descarta nada
  await p.evaluate(()=>{document.querySelector('#generateHand').disabled=true;document.querySelector('#calculate').click();});
  await p.waitForFunction(()=>/ainda está preparando/.test(document.querySelector('#status').innerText));
  A.ok(await p.locator('#results').innerText().then(t=>/ponto de encontro/.test(t)));
  A.deepEqual(erros,[]);console.log('planejador_mundo: OK');
  await b.close();server.close();
})().catch(e=>{console.error(e);process.exit(1);});
