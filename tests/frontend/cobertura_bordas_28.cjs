// Controlled HAND coverage; verifies the displayed AOI statistics against
// deliberately placed unknown cells outside/inside non-rectangular selections.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),A=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),out=process.env.BORDAS28_REPORT_DIR||'/tmp/previne-bordas28',origin=process.env.BORDAS28_ORIGIN||'http://127.0.0.1:19928';fs.mkdirSync(out,{recursive:true});
const x=-51,y=-29,fc=features=>({type:'FeatureCollection',features}),f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),p=(a,b)=>[x+a,y+b],ring=(w,s,e,n)=>[p(w,s),p(e,s),p(e,n),p(w,n),p(w,s)],rect={type:'Polygon',coordinates:[ring(0,0,.01,.01)]},triangle={type:'Polygon',coordinates:[[p(0,0),p(.01,0),p(0,.01),p(0,0)]]};
const cx=x+8.5*((x+.01)-x)/10,cy=(y+.01)-1.5*((y+.01)-y)/10,bottom=(y+.01)-9.5*((y+.01)-y)/10;
const absoluteRect=(w,s,e,n)=>[[w,s],[e,s],[e,n],[w,n],[w,s]];
const cases=[
 ['outer_right_boundary',{type:'Polygon',coordinates:[absoluteRect(x,y,cx,y+.01)]},[18],true],
 ['outer_bottom_boundary',{type:'Polygon',coordinates:[absoluteRect(x,bottom,x+.01,y+.01)]},[91],true],
 ['hole_right_boundary',{type:'Polygon',coordinates:[absoluteRect(x,y,x+.01,y+.01),absoluteRect(cx-.0004,cy-.0004,cx,cy+.0004)]},[18],false],
 ['hole_bottom_boundary',{type:'Polygon',coordinates:[absoluteRect(x,y,x+.01,y+.01),absoluteRect(cx-.0004,cy,cx+.0004,cy+.0004)]},[18],false],
 ['triangle_out',triangle,[18],false],
 ['concave_out',{type:'Polygon',coordinates:[[p(0,0),p(.01,0),p(.01,.003),p(.003,.003),p(.003,.01),p(0,.01),p(0,0)]]},[18],false],
 ['hole_out',{type:'Polygon',coordinates:[ring(0,0,.01,.01),ring(.004,.004,.006,.006)]},[54],false],
 ['multipart_out',{type:'MultiPolygon',coordinates:[[ring(0,0,.003,.01)],[ring(.007,0,.01,.01)]]},[14],false],
 ['rectangle_in',rect,[18],true],
 ['triangle_in',triangle,[18,72],true],
 ['no_aoi',null,[18],true],
];
let browser;const rows=[];
(async()=>{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--no-sandbox'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})});
 const page=await browser.newPage({viewport:{width:1440,height:1050},ignoreHTTPSErrors:true,acceptDownloads:true});page.setDefaultTimeout(15000);
 await page.route('https://cdn.jsdelivr.net/npm/**',r=>r.fulfill({path:path.join(__dirname,'node_modules',r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''))}));await page.route('**tile.openstreetmap.org/**',r=>r.abort());
 if(!process.env.BORDAS28_ORIGIN)await page.route(origin+'/**',r=>{let file=path.resolve(root,'.'+new URL(r.request().url()).pathname);if(process.env.BORDAS28_TERRAIN&&new URL(r.request().url()).pathname==='/assets/js/cenario_terreno.js')file=process.env.BORDAS28_TERRAIN;return r.fulfill({path:file,contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(file)]||'application/octet-stream'});});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/cenario_municipal.html?lang=pt&coverage24='+Date.now());await page.locator('#avancado').evaluate(n=>n.open=true);
 for(const [id,geometry,unknown,expected]of cases){const row={id,expectedUnknownInside:expected};try{
  const classes=new Array(100).fill(1);classes[81]=2;unknown.forEach(k=>classes[k]=0);
  const scene={schema:'previne-municipal-v1',options:{municipality:id,mode:'manual',floodType:'modelada',destinationPriority:'coverage',minElevationGain:0,margin:0,excludeFlood:false},layers:{
   ...(geometry?{aoi:fc([{type:'Feature',properties:{},geometry}])}:{}),roads:fc([f('LineString',[p(.0015,.0015),p(.0025,.0015)],{highway:'residential'})]),buildings:fc([f('Point',p(.0015,.0015),{population:3})]),destinations:fc([f('Point',p(.0025,.0015),{capacity:20,occupancy:0})]),flood:{...fc([f('Polygon',[ring(.001,.001,.002,.002)])]),coverage:{version:1,width:10,height:10,bbox:[x,y,x+.01,y+.01],classes}}}};
  await page.locator('#load').setInputFiles({name:id+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(scene))});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Predefinições reabertas'));
  await page.locator('#calculate').click();await page.waitForFunction(()=>!document.querySelector('#calculate').disabled);A.match(await page.locator('#status').innerText(),/Cenário calculado/);
  const result=await page.locator('#results').innerText();row.displayedGap=/sem ligação com a drenagem conhecida/.test(result);
  const wait=page.waitForEvent('download');await page.locator('#routes').click();const download=await wait;await download.saveAs(path.join(out,id+'.geojson'));const routes=JSON.parse(fs.readFileSync(path.join(out,id+'.geojson')));
  row.enginePartial=routes.metadata.summary.floodCoveragePartial;A.equal(row.enginePartial,expected,'Cobertura do motor');A.equal(routes.features.length,1,'Rota conhecida preservada');A.equal(row.displayedGap,expected,'Aviso deve considerar somente a poligonal');
  if(id==='triangle_in')A.match(result,/0,01 km²/,'Área desconhecida exclui a célula fora do triângulo');
  A.deepEqual(errors,[]);row.passed=true;
 }catch(error){row.passed=false;row.error=error.message;await page.screenshot({path:path.join(out,id+'-failure.png')});}rows.push(row);console.log(id,row.passed,row.error||'');}
 for(const [id,geometry,expected]of [['same_grid_triangle',triangle,false],['same_grid_rectangle',rect,true]]){const row={id,expectedUnknownInside:expected};try{
  await page.locator('#areaUpload').setInputFiles({name:id+'.geojson',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fc([{type:'Feature',properties:{},geometry}])))});await page.waitForFunction(()=>document.querySelector('#areaUpload').value==='');A.match(await page.locator('#status').innerText(),/Camada importada/);
  await page.locator('#calculate').click();await page.waitForFunction(()=>!document.querySelector('#calculate').disabled);A.match(await page.locator('#status').innerText(),/Cenário calculado/);
  row.displayedGap=/sem ligação com a drenagem conhecida/.test(await page.locator('#results').innerText());A.equal(row.displayedGap,expected,'Mudar somente a área deve atualizar a contagem');row.passed=true;
 }catch(error){row.passed=false;row.error=error.message;}rows.push(row);console.log(id,row.passed,row.error||'');}
 const report={origin,synthetic:true,cases:rows,passed:rows.filter(r=>r.passed).length,failed:rows.filter(r=>!r.passed).length};fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('FINAL',report.passed,report.failed);if(report.failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close()});
