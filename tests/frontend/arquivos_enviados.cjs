// KML/KMZ, GPX e CSV enviados pela página dão o mesmo cenário que o GeoJSON; avisos de arquivo trocado ou de outro lugar.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),A=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),tipos={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'};
const server=http.createServer((q,s)=>{const p=path.resolve(root,'.'+decodeURIComponent(q.url.split('?')[0]));if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){s.statusCode=404;return s.end();}s.setHeader('Content-Type',tipos[path.extname(p)]||'application/octet-stream');s.end(fs.readFileSync(p));});
const f=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties}),fc=features=>({type:'FeatureCollection',features}),rect=(w,s,e,n)=>[[[w,s],[e,s],[e,n],[w,n],[w,s]]];
const X=-51.96,Y=-29.46,C=c=>c.map(p=>p.join(',')+',0').join(' '),kml=(corpo,raiz='<kml xmlns="http://www.opengis.net/kml/2.2">')=>raiz+'<Document><Folder>'+corpo+'</Folder></Document></kml>';
const marca=(nome,g,dados='')=>`<Placemark><name>${nome}</name>${dados}${g}</Placemark>`,poli=c=>`<Polygon><outerBoundaryIs><LinearRing><coordinates>${C(c)}</coordinates></LinearRing></outerBoundaryIs></Polygon>`,linha=c=>`<LineString><coordinates>${C(c)}</coordinates></LineString>`,ponto=p=>`<Point><coordinates>${C([p])}</coordinates></Point>`;
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const b=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']}),erros=[],p=await b.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>erros.push(e.message));p.setDefaultTimeout(15000);
  await p.route('https://cdn.jsdelivr.net/npm/**',r=>r.fulfill({path:path.join(__dirname,'node_modules',r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''))}));
  await p.route('https://tile.openstreetmap.org/**',r=>r.abort());
  await p.goto('http://127.0.0.1:'+server.address().port+'/cenario_municipal.html');await p.locator('details').evaluateAll(n=>n.forEach(x=>x.open=true));
  const status=()=>p.locator('#status').innerText();
  async function envia(camada,nome,conteudo){await p.selectOption('#layerKind',camada);await p.evaluate(()=>{document.getElementById('status').textContent='…';});await p.setInputFiles('#upload',{name:nome,mimeType:'application/octet-stream',buffer:Buffer.from(conteudo)});await p.waitForFunction(()=>document.getElementById('status').textContent!=='…');return status();}
  A.equal(await p.locator('#upload').getAttribute('accept'),null); // no celular, filtrar por extensão esconde .geojson e .kml
  A.equal(await envia('aoi','area.kml',kml(marca('Área',poli(rect(X-.001,Y-.001,X+.011,Y+.011)[0])))),'Camada importada: Área de interesse.');
  // KML antigo com prefixo sem declaração, e item de outro tipo no meio
  A.match(await envia('roads','ruas.kml',kml(marca('Rua A','<gx:altitudeMode>x</gx:altitudeMode>'+linha([[X,Y+.001],[X+.01,Y+.001]]))+marca('Rua B',linha([[X+.005,Y+.001],[X+.005,Y+.009]]))+marca('x',ponto([X,Y])),'<kml>')),/^Camada importada: Vias\. 1 item de outro tipo ficou de fora\.$/);
  A.equal(await envia('buildings','casas.csv',`nome;latitude;longitude;pessoas\nA;${String(Y+.0011).replace('.',',')};${String(X+.002).replace('.',',')};4\nB;${Y+.0011};${X+.008};6`),'Camada importada: Edificações.');
  A.equal(await envia('flood','mancha.kml',kml(marca('Cheia','<MultiGeometry>'+poli(rect(X-.001,Y-.001,X+.011,Y+.003)[0])+'</MultiGeometry>'))),'Camada importada: Inundação.');
  A.equal(await envia('destinations','gps.gpx',`<gpx xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="${Y+.008}" lon="${X+.005}"><name>Ginásio</name></wpt></gpx>`),'Camada importada: Destinos.');
  await p.selectOption('#mode','manual');await p.selectOption('#floodType','observada');await p.locator('#calculate').click();await p.waitForFunction(()=>/Cenário calculado/.test(document.getElementById('status').innerText)&&!document.getElementById('calculate').disabled);
  A.match(await status(),/1 ponto de encontro; 10 de 10 pessoas/);A.match(await p.locator('#destinationTable').innerText(),/Ginásio/);
  // coluna de pessoas toda em zero: a página diz por que ninguém entrou na conta
  await envia('buildings','casas.csv',`nome;latitude;longitude;pessoas\nA;${Y+.0011};${X+.002};0\nB;${Y+.0011};${X+.008};0`);await p.evaluate(()=>{document.getElementById('status').textContent='…';});await p.locator('#calculate').click();
  await p.waitForFunction(()=>/2 edificações ficam na mancha, mas nenhuma é moradia/.test(document.getElementById('status').innerText)&&!document.getElementById('calculate').disabled);
  // a camada trocada ou de outro lugar entra com aviso
  A.match(await envia('destinations','p.geojson',JSON.stringify(fc([f('Point',[Y+.008,X+.005],{nome:'x'})]))),/Latitude e longitude parecem trocadas/);
  A.match(await envia('destinations','p.geojson',JSON.stringify(fc([f('Point',[X,Y-1],{nome:'x'})]))),/fica a cerca de 11\d km do restante do cenário/);
  A.match(await envia('aoi','a.kml',kml('<NetworkLink><Link><href>x</href></Link></NetworkLink>')),/só tem um link/);
  A.match(await envia('aoi','a.kml','<kml><Document>'),/incompleto/);
  // casa em duas partes no KML continua uma casa; KMZ do QGIS tem um doc.kml que só aponta para a camada
  const casa=kml(marca('Casa','<MultiGeometry>'+poli(rect(X+.002,Y+.0011,X+.0021,Y+.0012)[0])+poli(rect(X+.0022,Y+.0011,X+.0023,Y+.0012)[0])+'</MultiGeometry>','<ExtendedData><Data name="pessoas"><value>4</value></Data></ExtendedData>')),
    crc=b=>{let c=~0;for(const x of b){c^=x;for(let i=0;i<8;i++)c=c>>>1^(c&1?0xedb88320:0);}return ~c>>>0;},
    zip=arqs=>{const l=[],d=[];let at=0;for(const [nome,t] of arqs){const n=Buffer.from(nome),c=Buffer.from(t),h=Buffer.alloc(30),k=Buffer.alloc(46);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt32LE(crc(c),14);h.writeUInt32LE(c.length,18);h.writeUInt32LE(c.length,22);h.writeUInt16LE(n.length,26);
      k.writeUInt32LE(0x02014b50);k.writeUInt16LE(20,4);k.writeUInt16LE(20,6);h.copy(k,16,14,28);k.writeUInt32LE(at,42);l.push(h,n,c);d.push(k,n);at+=30+n.length+c.length;}
      const z=Buffer.concat(d),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(arqs.length,8);e.writeUInt16LE(arqs.length,10);e.writeUInt32LE(z.length,12);e.writeUInt32LE(at,16);return Buffer.concat([...l,z,e]);},
    // o Chromium descarta o download a partir do décimo em um segundo: a pausa mantém o teste abaixo disso
    guarda=async()=>{await p.waitForTimeout(150);const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()]);return JSON.parse(fs.readFileSync(await d.path(),'utf8')).layers;};
  // planilha do Excel: título antes do cabeçalho, outra aba na frente, vírgula decimal e coluna vazia no meio
  const xls=(...abas)=>zip([['xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+abas.map((_,i)=>`<sheet name="A${i}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')+'</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+abas.map((_,i)=>`<Relationship Id="rId${i+1}" Target="worksheets/sheet${i+1}.xml"/>`).join('')+'</Relationships>'],
    ['xl/sharedStrings.xml','<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+['Plano','Nome','LATITUDE','Longitude','Capacidade','Escola <r>'].map(t=>`<si><r><t>${t.replace('<r>','</t></r><r><t>Sul')}</t></r></si>`).join('')+'</sst>'],
    ...abas.map((x,i)=>[`xl/worksheets/sheet${i+1}.xml`,'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+x+'</sheetData></worksheet>'])]);
  const abrigos=`<row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="3"><c r="A3" t="s"><v>1</v></c><c r="C3" t="s"><v>2</v></c><c r="D3" t="s"><v>3</v></c><c r="E3" t="s"><v>4</v></c></row><row r="4"><c r="A4" t="s"><v>5</v></c><c r="C4"><v>${Y+.008}</v></c><c r="D4" t="inlineStr"><is><t>${String(X+.005).replace('.',',')}</t></is></c><c r="E4"><v>90</v></c></row><row r="5"/>`;
  A.equal(await envia('destinations','abrigos.xlsx',xls('<row r="1"><c r="A1" t="s"><v>0</v></c></row>',abrigos)),'Camada importada: Destinos.');{const d=(await guarda()).destinations.features[0];A.equal(d.properties.nome,'Escola Sul');A.equal(+d.properties.capacidade,90);A.deepEqual(d.geometry.coordinates.map(v=>+v.toFixed(6)),[+(X+.005).toFixed(6),+(Y+.008).toFixed(6)]);}
  A.equal(await envia('destinations','abrigos.ods',zip([['content.xml',`<o:d xmlns:o="o" xmlns:table="t" xmlns:text="x"><table:table><table:table-row><table:table-cell><text:p>nome</text:p></table:table-cell><table:table-cell><text:p>lat</text:p></table:table-cell><table:table-cell><text:p>lon</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16000"/></table:table-row><table:table-row><table:table-cell><text:p>Igreja</text:p></table:table-cell><table:table-cell o:value-type="float" o:value="${Y+.008}"><text:p>-29,45</text:p></table:table-cell><table:table-cell o:value-type="float" o:value="${X+.005}"><text:p>-51,96</text:p></table:table-cell></table:table-row></table:table></o:d>`]])),'Camada importada: Destinos.');{const d=(await guarda()).destinations.features;A.equal(d.length,1);A.equal(d[0].properties.nome,'Igreja');A.equal(+d[0].geometry.coordinates[1].toFixed(6),+(Y+.008).toFixed(6));}
  // Excel com graus, minutos e segundos em colunas, com o lado só na primeira linha, e Excel sem nenhum título
  {const linhas=(...L)=>L.map((l,i)=>`<row r="${i+1}">${l.map((v,j)=>typeof v==='number'?`<c r="${String.fromCharCode(65+j)}${i+1}"><v>${v}</v></c>`:v?`<c r="${String.fromCharCode(65+j)}${i+1}" t="inlineStr"><is><t>${v}</t></is></c>`:'').join('')}</row>`).join(''),gms=v=>{const a=Math.abs(v),g=Math.floor(a),m=Math.floor((a-g)*60);return [g,m,((a-g)*60-m)*60];},ponto=[X+.005,Y+.008],certo=async nomes=>{const d=(await guarda()).destinations.features;A.deepEqual(d.map(x=>x.properties.nome),nomes);A(Math.hypot(d[0].geometry.coordinates[0]-ponto[0],d[0].geometry.coordinates[1]-ponto[1])<1e-6);A(Math.hypot(d[1].geometry.coordinates[0]-ponto[0],d[1].geometry.coordinates[1]-ponto[1])<2e-3);};
   await envia('destinations','gms.xlsx',xls(linhas(['Nome','Lat G','Lat M','Lat S','Lat Dir','Long G','Long M','Long S','Long Dir'],['A',...gms(ponto[1]),'S',...gms(ponto[0]),'O'],['B',...gms(ponto[1]),'',...gms(ponto[0]),''])));await certo(['A','B']);
   await envia('destinations','solta.xlsx',xls(linhas(['Escola',ponto[1],ponto[0]],['Igreja',ponto[1],ponto[0]+.001])));await certo(['Escola','Igreja']);}
  A.match(await envia('destinations','x.xlsx',xls('<row r="1"><c r="A1" t="s"><v>0</v></c></row>')),/com esses nomes no cabeçalho/);A.match(await envia('roads','x.xlsx',xls(abrigos)),/só serve para pontos/);
  A.match(await envia('destinations','senha.xlsx',Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1])),/com senha: use Salvar como/);
  A.equal(await envia('buildings','casas.kmz',zip([['doc.kml',kml('<NetworkLink><Link><href>layers/casas.kml</href></Link></NetworkLink>')],['layers/casas.kml',casa]])),'Camada importada: Edificações.');
  const casas=(await guarda()).buildings.features;A.equal(casas.length,1);A.equal(casas[0].geometry.type,'MultiPolygon');
  // Shapefile na referência oficial da França (Lambert-93) cai no lugar certo: Paris, 2,35 L 48,85 N
  const shp=Buffer.alloc(128);shp.writeInt32BE(9994,0);shp.writeInt32BE(64,24);shp.writeInt32LE(1000,28);shp.writeInt32LE(1,32);const xy=[652301.5648,6861302.7259];[...xy,...xy].forEach((v,i)=>shp.writeDoubleLE(v,36+8*i));shp.writeInt32BE(1,100);shp.writeInt32BE(10,104);shp.writeInt32LE(1,108);xy.forEach((v,i)=>shp.writeDoubleLE(v,112+8*i));
  const dbf=Buffer.alloc(33+32+11,32);dbf.fill(0,0,64);dbf[0]=3;dbf[1]=126;dbf[2]=1;dbf[3]=1;dbf.writeUInt32LE(1,4);dbf.writeUInt16LE(65,8);dbf.writeUInt16LE(11,10);dbf.write('nome',32);dbf[43]=67;dbf[48]=10;dbf[64]=13;dbf.write('Mairie',66);
  const prj='PROJCS["RGF_1993_Lambert_93",GEOGCS["GCS_RGF_1993",DATUM["D_RGF_1993",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic"],PARAMETER["False_Easting",700000.0],PARAMETER["False_Northing",6600000.0],PARAMETER["Central_Meridian",3.0],PARAMETER["Standard_Parallel_1",49.0],PARAMETER["Standard_Parallel_2",44.0],PARAMETER["Latitude_Of_Origin",46.5],UNIT["Meter",1.0]]';
  A.match(await envia('destinations','paris.zip',zip([['p.shp',shp],['p.dbf',dbf],['p.prj',prj]])),/^Camada importada: Destinos/);
  const paris=(await guarda()).destinations.features[0];A(Math.abs(paris.geometry.coordinates[0]-2.35)<1e-4&&Math.abs(paris.geometry.coordinates[1]-48.85)<1e-4,JSON.stringify(paris));A.equal(paris.properties.nome,'Mairie');
  // ZIP com um GeoJSON por camada: o rio não vira rua; no KMZ do QGIS o doc.kml é só um índice, não uma camada
  const lin=y=>JSON.stringify(fc([f('LineString',[[X,y],[X+.01,y]])]));A.match(await envia('roads','mapas.zip',zip([['x/ruas.geojson',lin(Y)],['x/rios.geojson',lin(Y+.001)]])),/Entrou “ruas”.*ficou de fora “rios”/);A.equal((await guarda()).roads.features.length,1);
  A.equal(await envia('destinations','pontos.kmz',zip([['doc.kml',kml('<NetworkLink><Link><href>layers/pontos_rua.kml</href></Link></NetworkLink>')],['layers/pontos_rua.kml',kml(marca('Praça',ponto([X,Y])))]])),'Camada importada: Destinos.');
  // Shapefile solto (as partes escolhidas juntas) e GeoPackage do município com várias camadas
  const solta=async(...x)=>{await p.evaluate(()=>{document.getElementById('status').textContent='…';});await p.setInputFiles('#upload',x.map(([name,c])=>({name,mimeType:'',buffer:Buffer.from(c)})));await p.waitForFunction(()=>document.getElementById('status').textContent!=='…');return status();};
  await p.selectOption('#layerKind','destinations');A.match(await solta(['p.shp',shp],['p.dbf',dbf],['p.prj',prj]),/^Camada importada: Destinos/);A.equal((await guarda()).destinations.features[0].properties.nome,'Mairie');
  const gpkg=require('node:zlib').gunzipSync(fs.readFileSync(path.join(__dirname,'../fixtures/municipio.gpkg.gz')));
  await envia('aoi','municipio.gpkg',gpkg);const aviso=await envia('roads','municipio.gpkg',gpkg);A.match(aviso,/Entrou “Eixo de logradouros”/);A.match(aviso,/ficou de fora “[^”]*rios_principais/);A.equal((await guarda()).roads.features.length,40);
  // abrir cenário e relevo com o arquivo errado: explica e mantém o que estava aberto
  await p.setInputFiles('#load',{name:'mapa.kml',mimeType:'',buffer:Buffer.from('<kml/>')});await p.waitForFunction(()=>/não é um cenário salvo/.test(document.getElementById('status').innerText));
  await p.setInputFiles('#terrainFile',{name:'r.tif',mimeType:'image/tiff',buffer:Buffer.from('nada')});await p.waitForFunction(()=>/não é um relevo que a página/.test(document.getElementById('status').innerText));
  // relevo em UTM (SIRGAS 2000, fuso 22 sul): entra convertido; em referência que a página não lê, explica
  const T=require('../../assets/js/cenario_terreno.js'),O=require('../../assets/js/cenario_osm.js'),[ux,uy]=O.referenciaRaster({ProjectedCSTypeGeoKey:31982}).ida([X,Y]),
    utm=codigo=>{const n=200,b=Buffer.from(T.writeGeoTIFF({width:n,height:n,bbox:[ux-1000,uy-1000,ux+1000,uy+1000],values:Array.from({length:n*n},(_,i)=>20+i%n)})),k=b.length-n*n*4-32;b.writeUInt16LE(1,k+14);b.writeUInt16LE(3072,k+24);b.writeUInt16LE(codigo,k+30);return b;};
  await envia('aoi','area.kml',kml(marca('Área',poli(rect(X-.001,Y-.001,X+.001,Y+.001)[0]))));
  await p.setInputFiles('#terrainFile',{name:'utm.tif',mimeType:'image/tiff',buffer:utm(31982)});await p.waitForFunction(()=>/carregado e convertido/.test(document.getElementById('status').innerText));
  const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()]),t=JSON.parse(fs.readFileSync(await d.path(),'utf8')).terrain;
  A.equal(t.rasterCRS,'EPSG:4326');A.equal(t.sourceFileCRS,'EPSG:31982');A(t.bbox[0]<X-.001&&t.bbox[1]<Y-.001&&t.bbox[2]>X+.001&&t.bbox[3]>Y+.001,JSON.stringify(t.bbox));
  const cota=t.values[Math.floor((t.bbox[3]-Y)/(t.bbox[3]-t.bbox[1])*t.height)*t.width+Math.floor((X-t.bbox[0])/(t.bbox[2]-t.bbox[0])*t.width)];A(Math.abs(cota-119.5)<1.1,String(cota));
  // o mesmo relevo dentro de um ZIP, e o SRTM em .hgt: entram com as mesmas cotas
  const relevo=async(nome,buffer)=>{await p.evaluate(()=>{document.getElementById('status').textContent='…';});await p.setInputFiles('#terrainFile',{name:nome,mimeType:'application/octet-stream',buffer});await p.waitForFunction(()=>document.getElementById('status').innerText.startsWith('Terreno carregado')&&!document.getElementById('terrainFile').disabled);
    const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()]);return JSON.parse(fs.readFileSync(await d.path(),'utf8')).terrain;};
  const tz=await relevo('29S525ZN.zip',zip([['29S525ZN.tif',utm(31982)],['leia-me.txt','relevo']]));A.deepEqual([tz.values,tz.bbox,tz.source],[t.values,t.bbox,'29S525ZN.zip']);
  const hgt=Buffer.alloc(1201*1201*2);for(let r=0;r<1201;r++)for(let c=0;c<1201;c++)hgt.writeInt16BE(r+c,2*(r*1201+c));const th=await relevo('S30W052.hgt',hgt),lc=Math.floor((X-th.bbox[0])*1200),lr=Math.floor((th.bbox[3]-Y)*1200);
  A(th.width<200&&th.height<200,th.width+'x'+th.height);A(Math.abs(th.values[lr*th.width+lc]-((X+52)*1200+(-29-Y)*1200))<=1.01,String(th.values[lr*th.width+lc]));
  // quatro quadros .asc sem .prj num ZIP: a página acha a referência pela área, junta os quadros e gera a mancha mesmo com a volta incompleta
  {const L=30,d=20,x0=Math.round(ux/d)*d,y0=Math.round(uy/d)*d,q=(i,j)=>`ncols ${L}\nnrows ${L}\nxllcorner ${x0+(j-1)*L*d}\nyllcorner ${y0-i*L*d}\ncellsize ${d}\n`+Array.from({length:L},(_,r)=>Array.from({length:L},(_,c)=>i&&!j&&r<4&&c<4?-9999:(20+.02*Math.abs(c+(j-1)*L)*d+.005*(r+(i-1)*L)*d+5).toFixed(2)).join(' ')).join('\n');
   const ta=await relevo('quadros.zip',zip([0,1].flatMap(i=>[0,1].map(j=>[`q${i}${j}.asc`,q(i,j)]))));A.match(await p.locator('#status').innerText(),/^Terreno carregado: 4 quadros juntos/);const v=ta.values[Math.floor((ta.bbox[3]-Y)/(ta.bbox[3]-ta.bbox[1])*ta.height)*ta.width+Math.floor((X-ta.bbox[0])/(ta.bbox[2]-ta.bbox[0])*ta.width)];A(Math.abs(v-25)<1,String(v));A(ta.values.some(z=>z===null||!Number.isFinite(z)),'o canto fica sem cota');
   await p.route(/overpass|interpreter|api\/0\.6/,r=>r.abort());await p.evaluate(()=>{document.getElementById('status').textContent='…';});await p.locator('#generateHand').click();await p.waitForFunction(()=>/^Mancha gerada|gerou área|lacunas/.test(document.getElementById('status').innerText),null,{timeout:60000});A.match(await p.locator('#status').innerText(),/^Mancha gerada pelo terreno/);await p.unroute(/overpass|interpreter|api\/0\.6/);await relevo('S30W052.hgt',hgt);}
  await p.setInputFiles('#terrainFile',{name:'outra.tif',mimeType:'image/tiff',buffer:utm(23030)});await p.waitForFunction(()=>/não converte a referência/.test(document.getElementById('status').innerText));
  // relevo cortado no meio ou com compactação que o leitor não conhece (ZSTD): recado claro, e o relevo que estava aberto fica
  const inteiro=utm(31982),zstd=Buffer.from(inteiro),ifd=zstd.readUInt32LE(4);for(let i=0;i<zstd.readUInt16LE(ifd);i++)if(zstd.readUInt16LE(ifd+2+12*i)===259)zstd.writeUInt16LE(50000,ifd+10+12*i);
  for(const [buffer,re] of [[inteiro.subarray(0,inteiro.length*.4|0),/^O arquivo está incompleto ou danificado/],[zstd,/usa uma compactação que a página não lê/]]){await p.evaluate(()=>{document.getElementById('status').textContent='';});await p.setInputFiles('#terrainFile',{name:'r.tif',mimeType:'image/tiff',buffer});await p.waitForFunction(()=>document.getElementById('status').classList.contains('error')&&!document.getElementById('terrainFile').disabled);A.match(await p.locator('#status').innerText(),re);
    const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()]);A.equal(JSON.parse(fs.readFileSync(await d.path(),'utf8')).terrain.source,'S30W052.hgt');}
  // no celular, a barreira desenhada com o dedo aceita mais de 2 pontos (o segundo toque encerrava a linha)
  const cel=await b.newContext({viewport:{width:412,height:839},isMobile:true,hasTouch:true,deviceScaleFactor:1}),q=await cel.newPage();q.on('pageerror',e=>erros.push(e.message));q.setDefaultTimeout(15000);
  await q.route('https://cdn.jsdelivr.net/npm/**',r=>r.fulfill({path:path.join(__dirname,'node_modules',r.request().url().replace('https://cdn.jsdelivr.net/npm/','').replace(/@[^/]+/,''))}));await q.route('https://tile.openstreetmap.org/**',r=>r.abort());
  await q.goto('http://127.0.0.1:'+server.address().port+'/cenario_municipal.html');await q.locator('details').evaluateAll(n=>n.forEach(x=>x.open=true));
  await q.locator('[data-block-draw=Polyline]').tap();await q.waitForTimeout(500);const m=await q.locator('#map').boundingBox();
  for(const [i,[x,y]] of [[.3,.55],[.7,.55],[.75,.8],[.3,.8]].entries()){await q.touchscreen.tap(m.x+m.width*x,m.y+m.height*y);await q.waitForTimeout(400);A.equal(await q.locator('.leaflet-editing-icon').count(),i+1);}
  await q.locator('#finishDrawing').tap();await q.waitForFunction(()=>/Bloqueio registrado/.test(document.getElementById('status').innerText));
  const [db]=await Promise.all([q.waitForEvent('download'),q.locator('#save').click()]);A.equal(JSON.parse(fs.readFileSync(await db.path(),'utf8')).layers.blocks.features[0].geometry.coordinates.length,4);await cel.close();
  // mapa do OpenStreetMap em .osm; KML com uma pasta por camada: o rio não vira rua
  const nos=[[0,0],[.004,0],[.004,.0001],[.0041,.0001],[.0041,.0002],[.004,.0002]],osm='<osm version="0.6">'+nos.map(([x,y],i)=>`<node id="${i+1}" lat="${Y+y}" lon="${X+x}"/>`).join('')+'<way id="10"><nd ref="1"/><nd ref="2"/><tag k="highway" v="residential"/><tag k="name" v="Rua Um"/></way><way id="11"><nd ref="3"/><nd ref="4"/><nd ref="5"/><nd ref="6"/><nd ref="3"/><tag k="building" v="house"/></way><way id="12"><nd ref="1"/><nd ref="6"/><tag k="waterway" v="river"/></way></osm>';
  await envia('aoi','area.kml',kml(marca('Área',poli(rect(X-.001,Y-.001,X+.011,Y+.011)[0]))));
  A.equal(await envia('roads','mapa.osm',osm),'Camada importada: Vias.');A.equal(await envia('buildings','mapa.osm',osm),'Camada importada: Edificações.');
  {const g=await guarda();A.deepEqual([g.roads.features.length,g.roads.features[0].properties.name,g.buildings.features.length,g.buildings.features[0].geometry.type],[1,'Rua Um',1,'Polygon']);}
  A.match(await envia('destinations','mapa.osm',osm),/serve para as ruas e as edificações/);
  const pasta=(nome,...y)=>`<Folder><name>${nome}</name>${y.map(v=>marca('x',linha([[X,Y+v],[X+.01,Y+v]]))).join('')}</Folder>`;
  A.match(await envia('roads','tudo.kml','<kml xmlns="http://www.opengis.net/kml/2.2"><Document>'+pasta('Ruas do centro',.001,.002)+pasta('Rio Taquari',.003)+'</Document></kml>'),/Entrou “Ruas do centro”.*ficou de fora “Rio Taquari”/);A.equal((await guarda()).roads.features.length,2);
  // Shapefile por município num ZIP só: o de longe fica de fora; acento sem .cpg, linha apagada e a coluna de moradores
  const cabShp=(b,xy)=>{b.writeInt32BE(9994,0);b.writeInt32BE(b.length/2,24);b.writeInt32LE(1000,28);b.writeInt32LE(1,32);const x=xy.map(p=>p[0]),y=xy.map(p=>p[1]);[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)].forEach((v,i)=>b.writeDoubleLE(v,36+8*i));return b;},
    pts=xy=>{const b=cabShp(Buffer.alloc(100+28*xy.length),xy);xy.forEach(([x,y],i)=>{const o=100+28*i;b.writeInt32BE(i+1,o);b.writeInt32BE(10,o+4);b.writeInt32LE(1,o+8);b.writeDoubleLE(x,o+12);b.writeDoubleLE(y,o+20);});return b;},
    tab=(linhas,cod)=>{const h=97,r=25,b=Buffer.alloc(h+linhas.length*r+1,32);b.fill(0,0,h);b[0]=3;b.writeUInt32LE(linhas.length,4);b.writeUInt16LE(h,8);b.writeUInt16LE(r,10);b.write('NOME',32);b[43]=67;b[48]=20;b.write('N_PESSOAS',64);b[75]=78;b[80]=4;b[96]=13;linhas.forEach(([nome,n,apagada],i)=>{const o=h+i*r;if(apagada)b[o]=42;Buffer.from(nome,cod).copy(b,o+1);b.write(String(n).padStart(4),o+21);});b[b.length-1]=26;return b;},
    grau='GEOGCS["GCS_SIRGAS_2000",DATUM["D_SIRGAS_2000",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]',perto=[[X+.002,Y+.0011],[X+.003,Y+.0011],[X+.004,Y+.0011]],nomes=[['São João',4],['Apagada',9,1],['Muçum','']];
  for(const cod of ['latin1','utf8']){A.match(await envia('buildings','estado.zip',zip([['a/perto.shp',pts(perto)],['a/perto.dbf',tab(nomes,cod)],['a/perto.prj',grau],['a/longe.shp',pts([[X+5,Y]])],['a/longe.dbf',tab([['Longe',1]],cod)],['a/longe.prj',grau]])),/1 camada de outro lugar ficou de fora\./);
    const g=(await guarda()).buildings.features;A.deepEqual(g.map(x=>[x.properties.NOME??x.properties.nome,x.properties.pessoas??null]),[['São João',4],['Muçum',null]],cod);}
  // Shapefile cortado no meio do download: recado claro, sem erro do programa, e a base anterior fica
  A.match(await envia('buildings','cortado.zip',zip([['a.shp',pts(perto).subarray(0,140)],['a.dbf',tab(nomes,'utf8')],['a.prj',grau]])),/^O arquivo (?:compactado )?está incompleto/);A.equal((await guarda()).buildings.features.length,2);
  // limites do estado inteiro: entra o município escrito na etapa 1
  await p.fill('#municipality','Encantado');const mun=(i,NM_MUN)=>f('Polygon',rect(X+i*.2,Y,X+i*.2+.1,Y+.1),{NM_MUN});
  A.match(await envia('aoi','mun.geojson',JSON.stringify(fc([mun(0,'Muçum'),mun(1,'Encantado'),mun(2,'Roca Sales')]))),/O arquivo tem 3 áreas\. Entrou só a deste lugar: Encantado\./);A.equal((await guarda()).aoi.features.length,1);
  // GeoJSON na referência nacional, só com o código, como o serviço de mapas da Holanda e o da França gravam
  const nac=(cod,x,y)=>JSON.stringify({...fc([f('Polygon',rect(x,y,x+1000,y+1000))]),crs:{type:'name',properties:{name:'urn:ogc:def:crs:EPSG::'+cod}}});
  for(const [cod,x,y,lon,lat] of [[28992,155000,463000,5.387206,52.155174],[2154,700000,6600000,3,46.5],[27700,400000,100000,-2.001367,50.799561]]){A.match(await envia('aoi','nacional.geojson',nac(cod,x,y)),/^Camada importada: Área de interesse/);
    const [a,b]=(await guarda()).aoi.features[0].geometry.coordinates[0][0];A(Math.abs(a-lon)<3e-5&&Math.abs(b-lat)<3e-5,cod+': '+a+','+b);}
  A.match(await envia('aoi','nacional.geojson',nac(23030,300000,6700000)),/não converte com segurança a referência/);
  // um abrigo só, e com o desenho na raiz do arquivo
  A.match(await envia('destinations','um_ponto.geojson',JSON.stringify({type:'Point',coordinates:[652469,6862035],crs:{type:'name',properties:{name:'urn:ogc:def:crs:EPSG::2154'}}})),/^Camada importada/);
  {const [a,b]=(await guarda()).destinations.features[0].geometry.coordinates;A(Math.abs(a-2.3522)<3e-5&&Math.abs(b-48.8566)<3e-5,a+','+b);}
  // GML dos portais oficiais: servidor WFS (latitude antes), cadastro espanhol (UTM, com os domicílios) e Japão (desenho apontado por link)
  const gml=(corpo,raiz='wfs:FeatureCollection')=>`<?xml version="1.0" encoding="UTF-8"?><${raiz} xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:a="urn:a">${corpo}</${raiz}>`,lista=(r,f)=>r[0].map(f).join(' ');
  const quadro=(srs,r,f=c=>c[1]+' '+c[0])=>`<gml:Polygon srsName="${srs}"><gml:exterior><gml:LinearRing><gml:posList>${lista(r,f)}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>`,alvo=rect(X,Y,X+.01,Y+.01);
  for(const [srs,f] of [['urn:ogc:def:crs:EPSG::4326'],['http://www.opengis.net/def/crs/EPSG/0/4674'],['EPSG:4326',c=>c.join(' ')],['http://www.opengis.net/gml/srs/epsg.xml#4326',c=>c.join(' ')]]){
    A.match(await envia('flood','mancha.gml',gml(`<wfs:member><a:mancha gml:id="m1"><a:cota>12.5</a:cota><a:4wd_only>yes</a:4wd_only><a:geom>${quadro(srs,alvo,f)}</a:geom></a:mancha></wfs:member>`)),/^Camada importada/,srs);
    const m=(await guarda()).flood.features[0];A.deepEqual([m.geometry.coordinates,m.properties.cota],[alvo,'12.5'],srs);}
  const predio=(i,x,n)=>`<gml:featureMember><a:Building gml:id="b${i}"><gml:boundedBy><gml:Envelope srsName="urn:ogc:def:crs:EPSG::25830"><gml:lowerCorner>0 0</gml:lowerCorner></gml:Envelope></gml:boundedBy><a:geometry><a:BuildingGeometry><a:geometry><gml:Surface srsName="urn:ogc:def:crs:EPSG::25830"><gml:patches><gml:PolygonPatch><gml:exterior><gml:LinearRing><gml:posList srsDimension="2">${lista(rect(x,4740000,x+10,4740010),c=>c.join(' '))}</gml:posList></gml:LinearRing></gml:exterior></gml:PolygonPatch></gml:patches></gml:Surface></a:geometry></a:BuildingGeometry></a:geometry><a:numberOfDwellings>${n}</a:numberOfDwellings></a:Building></gml:featureMember>`;
  const partes=s=>gml(s,'gml:FeatureCollection'),es=zip([['A.ES.SDGC.BU.31001.building.gml',partes(predio(1,610000,3)+predio(2,610100,2))],['A.ES.SDGC.BU.31001.buildingpart.gml',partes(predio(3,610000,9).replace(/a:Building\b/g,'a:BuildingPart'))],['A.ES.SDGC.BU.MD.31001.xml','<x/>']]);
  await p.click('#reset');A.match(await envia('buildings','cadastro.zip',es),/^Camada importada/);
  {const b=(await guarda()).buildings.features;A.deepEqual(b.map(x=>x.properties.moradias),[3,2]);const [a,c]=b[0].geometry.coordinates[0][0];A(Math.abs(a+1.654709)<1e-5&&Math.abs(c-42.804655)<1e-5,a+','+c);}
  await p.click('#reset');A.match(await envia('destinations','P20.xml',gml('<gml:boundedBy><gml:EnvelopeWithTimePeriod srsName="JGD2000 / (B, L)"/></gml:boundedBy><gml:Point gml:id="pt1"><gml:pos>33.55 133.54</gml:pos></gml:Point><a:Abrigo gml:id="s1"><a:position xlink:href="#pt1"/><a:name>避難所</a:name></a:Abrigo>','a:Dataset')),/^Camada importada/);
  {const d=(await guarda()).destinations.features[0];A.deepEqual([d.geometry.coordinates,d.properties.nome],[[133.54,33.55],'避難所']);}
  await p.click('#reset');
  // referência escrita no próprio ponto, altitude sem aviso, arco de círculo; blocos de prédio sem o prédio inteiro ficam
  const um=g=>gml(`<wfs:member><a:item><a:geom>${g}</a:geom></a:item></wfs:member>`),urn='srsName="urn:ogc:def:crs:EPSG::';
  A.match(await envia('destinations','ponto.gml',um(`<gml:MultiPoint><gml:pointMember><gml:Point ${urn}4326"><gml:pos>48.8566 2.3522</gml:pos></gml:Point></gml:pointMember></gml:MultiPoint>`)),/^Camada importada/);
  A.deepEqual((await guarda()).destinations.features[0].geometry.coordinates,[2.3522,48.8566]);
  A.match(await envia('roads','tres.gml',um(`<gml:LineString ${urn}4979"><gml:posList>48.8566 2.3522 35 48.8576 2.3532 36</gml:posList></gml:LineString>`)),/^Camada importada/);
  A.deepEqual((await guarda()).roads.features[0].geometry.coordinates,[[2.3522,48.8566],[2.3532,48.8576]]);
  A.match(await envia('roads','arco.gml',um(`<gml:Curve srsName="EPSG:4326"><gml:segments><gml:Arc><gml:posList>2 48 2.001 48.001 2.002 48</gml:posList></gml:Arc></gml:segments></gml:Curve>`)),/^Camada importada/);
  {const l=(await guarda()).roads.features[0].geometry.coordinates;A(l.length>40&&l.every(([x,y])=>Math.abs(Math.hypot(x-2.001,y-48)-.001)<1e-9)&&l.some(c=>Math.abs(c[1]-48.001)<1e-9),'arco '+l.length);}
  // ponto e área no mesmo item, área com a referência no membro; trecho com 140 mil vértices
  await p.click('#reset');A.match(await envia('flood','junto.gml',um(`<gml:MultiGeometry><gml:geometryMember><gml:Point ${urn}4326"><gml:pos>${Y} ${X}</gml:pos></gml:Point></gml:geometryMember><gml:geometryMember><gml:MultiSurface><gml:surfaceMember>${quadro('urn:ogc:def:crs:EPSG::4326',alvo)}</gml:surfaceMember></gml:MultiSurface></gml:geometryMember></gml:MultiGeometry>`)),/^Camada importada/);
  A.deepEqual((await guarda()).flood.features[0].geometry.coordinates,alvo);
  A.match(await envia('roads','longa.gml',um(`<gml:Curve srsName="EPSG:4326"><gml:segments><gml:LineStringSegment><gml:posList>${Array.from({length:140000},(_,i)=>(X+i*1e-6).toFixed(6)+' '+(Y+(i%2)*1e-5).toFixed(6)).join(' ')}</gml:posList></gml:LineStringSegment></gml:segments></gml:Curve>`)),/^Camada importada/);await p.click('#reset');
  A.match(await envia('roads','curva.gml',um('<gml:Curve srsName="EPSG:4326"><gml:segments><gml:ArcByCenterPoint><gml:pos>2 48</gml:pos></gml:ArcByCenterPoint></gml:segments></gml:Curve>')),/tem curvas \(arcos\)/);
  A.match(await envia('buildings','blocos.zip',zip([['BuildingPart.geojson',JSON.stringify(fc([f('Polygon',rect(X,Y,X+.0001,Y+.0001))]))],['rivers.geojson',JSON.stringify(fc([f('LineString',[[X,Y],[X+.01,Y]])]))]])),/^Camada importada/);await p.click('#reset');
  for(const [nome,corpo,re] of [['erro.gml','<ServiceExceptionReport><ServiceException>x</ServiceException></ServiceExceptionReport>',/aviso de erro do servidor de mapas/],['vazio.gml',gml(''),/não tem itens com desenho/],['cortado.gml',gml('').slice(0,-9),/está incompleto ou com erro/]])A.match(await envia('flood',nome,corpo),re);
  // FlatGeobuf em UTM
  await p.addScriptTag({path:path.join(__dirname,'node_modules/flatgeobuf/dist/flatgeobuf-geojson.min.js')});
  const fgb=await p.evaluate(async()=>{const q=[[406800,6740500],[406900,6740500],[406900,6740600],[406800,6740500]],b=flatgeobuf.serialize({type:'FeatureCollection',features:[{type:'Feature',properties:{pessoas:4},geometry:{type:'Polygon',coordinates:[q]}}]},31982);delete window.flatgeobuf;return [...b];});
  A.match(await envia('buildings','casas.fgb',Buffer.from(fgb)),/^Camada importada/);
  {const b=(await guarda()).buildings.features[0],[a,c]=b.geometry.coordinates[0][0];A.equal(b.properties.pessoas,4);A(Math.abs(a+51.961156)<1e-5&&Math.abs(c+29.461481)<1e-5,a+','+c);}
  A.match(await envia('buildings','cortado.fgb',Buffer.from(fgb.slice(0,120))),/incompleto ou danificado/);await p.click('#reset');
  // abrigos numa planilha em UTM: com a área marcada, a página acha o fuso, avisa e lê o nome da coluna NO_ENTIDADE
  {const utm='Abrigos do município;;;\nNO_ENTIDADE;capacidade;X;Y\nGinásio;100;406910,79;6740665,00\nEscola;50;407103,83;6740777,41\n';
   await envia('aoi','area.kml',kml(marca('Área',poli(rect(X-.001,Y-.001,X+.011,Y+.011)[0]))));const t=await envia('destinations','utm.csv',utm);
   A.match(t,/lida no fuso 22 Sul/);A.match(t,/Nome lido da coluna “no_entidade”/);const d=(await guarda()).destinations.features;A.deepEqual(d.map(x=>x.properties.nome),['Ginásio','Escola']);
   A(d.every((x,i)=>Math.abs(x.geometry.coordinates[0]-(X+.002*i))<1e-6&&Math.abs(x.geometry.coordinates[1]-(Y+.001*i))<1e-6));await p.click('#reset');}
  // DXF em UTM: a camada certa entra, a outra é avisada, e a linha que não fecha é contada
  {const P=require('../../assets/js/cenario_osm.js').referenciaRaster({ProjectedCSTypeGeoKey:31982}),linha=(c,a,z)=>['0','LINE','8',c,'10',a[0],'20',a[1],'11',z[0],'21',z[1]].join('\n')+'\n',pt=(i,j)=>P.ida([X+i*.001,Y+j*.001]),dxf='0\nSECTION\n2\nENTITIES\n'+linha('EIXO_VIA',pt(0,0),pt(5,0))+linha('EDIF',pt(1,1),pt(2,1))+linha('EDIF',pt(2,2),pt(2,1))+linha('EDIF',pt(2,2),pt(1,1))+linha('EDIF',pt(5,5),pt(6,5))+'0\nENDSEC\n0\nEOF\n';
   await envia('aoi','area.kml',kml(marca('Área',poli(rect(X-.001,Y-.001,X+.011,Y+.011)[0]))));A.match(await envia('roads','base.dxf',dxf),/Entrou “EIXO_VIA”.*“EDIF”.*CAD em UTM: lido no fuso 22 Sul/);A.match(await envia('buildings','base.dxf',dxf),/Edificações\..*1 linha que não fecha uma área ficou de fora/);
   const g=await guarda();A.equal(g.roads.features.length,1);A.equal(g.buildings.features.length,1);A.match(await envia('roads','base.dwg','AC1032'),/salve como DXF/);await p.click('#reset');}
  // contorno das quadras no lugar do eixo das ruas: a página avisa antes do cálculo
  await envia('aoi','area.kml',kml(marca('Área',poli(rect(X-.001,Y-.001,X+.011,Y+.011)[0]))));
  A.match(await envia('roads','faces.geojson',JSON.stringify(fc(Array.from({length:16},(_,i)=>f('LineString',rect(X+(i%4)*.0012,Y+(i>>2)*.0012,X+(i%4)*.0012+.001,Y+(i>>2)*.0012+.001)[0]))))),/não se ligam umas às outras: são 16 pedaços/);
  // a primeira CDN fora do ar: as bibliotecas vêm da segunda, na mesma versão; as duas fora, a página avisa e oferece tentar de novo
  for(const reserva of [true,false]){const r=await b.newPage(),pedidos=[],falhas=[];r.on('pageerror',e=>falhas.push(e.message));await r.route('https://cdn.jsdelivr.net/**',x=>{pedidos.push(x.request().url().split('/npm/')[1]);return x.abort();});await r.route('https://tile.openstreetmap.org/**',x=>x.abort());
   await r.route('https://unpkg.com/**',x=>{const n=x.request().url().replace('https://unpkg.com/','');A(/\/images\//.test(n)||pedidos.includes(n),n);return reserva?x.fulfill({path:path.join(__dirname,'node_modules',n.replace(/@[^/]+/,''))}):x.abort();});
   await r.goto('http://127.0.0.1:'+server.address().port+'/cenario_municipal.html');A.equal(await r.evaluate(()=>!!(window.L&&L.Control.Draw&&window.shp&&window.GeoTIFF)),reserva);A.equal(await r.locator('#retryStartup').count(),reserva?0:1);
   if(reserva)A.equal(await r.evaluate(()=>getComputedStyle(document.querySelector('.leaflet-pane')).position),'absolute');A.deepEqual(falhas,[]);await r.close();}
  // em outra língua, a lista de camadas já sai traduzida depois do envio, sem precisar trocar a língua de novo
  await p.locator('[data-lang=en]').first().click();await envia('roads','rua.geojson',JSON.stringify(fc([f('LineString',[[X,Y],[X+.01,Y+.01]])])));
  const camadas=await p.locator('#layers').innerText();A.match(camadas,/Roads: 1/);A.match(camadas,/Area of interest: 1/);A.doesNotMatch(camadas,/Vias|Área|Remover/);A.equal(await p.locator('#drawingHelp').getAttribute('aria-label'),'Drawing in progress');await p.locator('[data-lang=pt]').first().click();A.match(await p.locator('#layers').innerText(),/Vias: 1/);
  // nomes de duas letras existem: 東京 (Tóquio), Ba (Fiji)
  let pedido='';await p.route(/nominatim|photon/,r=>{pedido=decodeURIComponent(r.request().url());return r.fulfill({json:[]});});await p.fill('#placeQuery','東京');await p.click('#placeSearch');await p.waitForFunction(()=>/Nenhum lugar/.test(document.getElementById('status').innerText));A.match(pedido,/東京/);
  A(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));A.deepEqual(erros,[]);console.log('arquivos_enviados: OK');
  await b.close();server.close();
})().catch(e=>{console.error(e);process.exit(1);});
