// Correções da primeira rodada de revisores (defesa civil, hidrologia, acessibilidade, comunidade, QA).
const test = require('node:test'), A = require('node:assert/strict');
const T = require('../assets/js/cenario_terreno.js'), E = require('../assets/js/cenario_engine.js'),
  O = require('../assets/js/cenario_osm.js'), I = require('../assets/js/cenario_idiomas.js');
const feature=(type,coordinates,properties={})=>({type:'Feature',properties,geometry:{type,coordinates}}),
  fc=features=>({type:'FeatureCollection',features}),
  quadrado=(x,y,d,props)=>feature('Polygon',[[[x,y],[x+d,y],[x+d,y+d],[x,y+d],[x,y]]],props);
const options={allBuildings:false,mode:'manual',speed:.9,minutes:20,margin:0,peoplePerBuilding:3};

test('faixas desenha as células de um valor por linha, de norte a sul',()=>{
  // 3 × 2: linha norte [0,0,1], linha sul [1,0,0]
  const f=T.faixas([0,0,1,1,0,0],3,2,[0,0,3,2],0);
  A.equal(f.length,2);
  A.deepEqual(f[0].geometry.coordinates[0][0],[0,1]);A.deepEqual(f[0].geometry.coordinates[0][2],[2,2]);
  A.deepEqual(f[1].geometry.coordinates[0][0],[1,0]);A.deepEqual(f[1].geometry.coordinates[0][2],[3,1]);
});

function cena(classes,aoi){
  const flood={...fc([quadrado(0,0,.001)]),coverage:{version:1,width:3,height:1,bbox:[0,0,.003,.001],classes}};
  return {flood,aoi:fc([aoi]),roads:fc([feature('LineString',[[.0002,.0005],[.0028,.0005]])]),
    buildings:fc([quadrado(.0003,.0004,.0002,{building:'yes'})]),
    destinations:fc([feature('Point',[.0025,.0005],{nome:'Seco',capacity:100,occupancy:0})])};
}
test('resultado parcial só com célula sem drenagem dentro da área de interesse, não na folga do relevo',()=>{
  const area=quadrado(0,0,.0019);
  A.equal(E.plan(cena([2,1,0],area),options).summary.floodCoveragePartial,false);
  A.equal(E.plan(cena([2,0,1],area),options).summary.floodCoveragePartial,true);
});

test('garagem, cobertura e obra não são moradia; prédio de apartamentos conta pelos andares e pela área',()=>{
  const base={flood:fc([quadrado(0,0,.004)]),roads:fc([feature('LineString',[[0,.0005],[.006,.0005]])]),
    destinations:fc([feature('Point',[.0058,.0005],{nome:'Alto',capacity:10000,occupancy:0})])};
  const casas=[
    quadrado(.0003,.0007,.0001,{building:'house'}),
    quadrado(.0008,.0007,.0001,{building:'garage'}),
    quadrado(.0013,.0007,.0001,{building:'roof'}),
    quadrado(.0018,.0007,.0001,{building:'construction'}),
    // cerca de 20 m × 20 m e 15 andares: 400 m² × 15 / 100 = 60 moradias
    quadrado(.0023,.0007,.00018,{building:'apartments','building:levels':'15'}),
    // população cadastrada vale mais que o tipo
    quadrado(.0030,.0007,.0001,{building:'garage',pessoas:4}),
  ];
  const r=E.plan({...base,buildings:fc(casas)},options);
  A.equal(r.buildings[0].required,true);A.equal(r.buildings[0].people,3);
  for(const i of [1,2,3]){A.equal(r.buildings[i].required,false);A.equal(r.buildings[i].demandStatus,'outside_scope');}
  A(r.buildings[4].people>=150&&r.buildings[4].people<=210,'apartamentos: '+r.buildings[4].people);
  A.equal(r.buildings[5].required,true);A.equal(r.buildings[5].people,4);
});

test('com as vias inundadas excluídas, a casa sem rua seca tem motivo próprio',()=>{
  const s={flood:fc([quadrado(0,0,.002)]),roads:fc([feature('LineString',[[.0001,.0005],[.006,.0005]])]),
    buildings:fc([quadrado(.0005,.0006,.0001,{building:'house'})]),
    destinations:fc([feature('Point',[.0058,.0005],{nome:'Alto',capacity:100,occupancy:0})])};
  const r=E.plan(s,{...options,excludeFlood:true});
  A.equal(r.buildings[0].destination,undefined);
  A.equal(r.buildings[0].reason,'Sem rua seca de acesso (vias inundadas excluídas)');
});

test('a folga do recorte para na linha de data (longitude 180°)',()=>{
  const [w,,e]=O.folga([179.95,-16.8,179.99,-16.76]);A(e<=180&&w<179.95);
  const [w2,,e2]=O.folga([-179.99,65,-179.95,65.04]);A(w2>=-180&&e2>-179.95);
});

test('textos novos traduzidos para inglês e espanhol',()=>{
  for(const t of [
    'Altura da água acima do rio (m)',
    'Informe a altura da água acima do rio, em metros.',
    'Área marcada (cerca de 2,8 km²). Agora informe a altura da água acima do rio e toque em Calcular.',
    'Cenário calculado: 3 pontos de encontro; 1.200 de 1.500 pessoas chegam em até 20 min a pé. Toque numa edificação no mapa para ver o caminho dela.',
    'Cenário calculado, sem ponto de encontro. Nenhum ponto de encontro a pé nesta área: não há terreno mais alto, a pelo menos 100 m da mancha, que dê para alcançar no tempo escolhido. Preveja transporte para fora, abrigo em prédio alto, ou marque uma área maior que inclua terreno alto.',
    '1,2 km² (8% da área de interesse) sem ligação com a drenagem conhecida, em cinza no mapa: não podem ser consideradas secas.',
    'Encontrados 5 lugares com esse nome. O mapa mostra o primeiro da lista; se não for o certo, toque em “Ver no mapa” no lugar certo. Depois aproxime o mapa da parte que inunda e toque em “Usar esta parte do mapa”.',
    'Os servidores do OpenStreetMap recusaram o pedido agora (fora do ar ou ocupados). Tente de novo em alguns minutos.',
    'Essa parte do mapa fica além de 84° de latitude, fora do relevo usado pela página.',
    '3 edificações: Sem rua seca de acesso (vias inundadas excluídas).',
    'População estimada em 40 edificações (sem cadastro): 3 pessoas por moradia; prédio de apartamentos conta pela área e pelos andares do mapa. Garagem, cobertura, galpão, ruína e obra não entram.',
    'Imprimir ou salvar em PDF','Baixar pontos de encontro (CSV)','Legenda','sem drenagem conhecida (não avaliado)',
  ])for(const l of ['en','es']){
    const out=I.tr(t,l);
    A.notEqual(out,t,l+': '+t);
    A.doesNotMatch(out,/ não | da área | Toque numa | edificações|pessoas|Cenário/,l+': '+out);
  }
});

test('a casa vai ao ponto de menor custo (tempo com a água pesando mais), não ao longe pela água',()=>{
  // Casa dentro da mancha. "Perto": 220 m pela água ou volta de 890 m quase toda no seco.
  // "Longe": 670 m em linha reta, quase tudo dentro da mancha. Comparar só o tempo do caminho
  // mais seco mandava a casa para "Longe".
  const s={flood:fc([feature('Polygon',[[[-.0058,-.0005],[.0018,-.0005],[.0018,.0005],[-.0058,.0005],[-.0058,-.0005]]])]),
    roads:fc([
      feature('LineString',[[-.006,0],[0,0],[.002,0]]),
      feature('LineString',[[0,0],[0,.003],[.002,.003],[.002,0]]),
    ]),
    buildings:fc([quadrado(-.00005,-.00025,.0001,{building:'house'})]),
    destinations:fc([feature('Point',[.002,0],{nome:'Perto'}),feature('Point',[-.006,0],{nome:'Longe'})])};
  for(const mode of ['manual','automatico']){
    const r=E.plan(s,{...options,mode,pointObjective:'balanced'}),b=r.buildings[0];
    // no automático pode surgir um ponto sugerido ainda mais perto, na esquina seca da volta
    A.notEqual(r.destinations[b.destination].name,'Longe',mode);
    A(b.wetMeters<200,mode+': '+b.wetMeters);
    if(mode!=='manual')continue;
    A.equal(r.destinations[b.destination].name,'Perto');
    // o quadro da casa compara os pontos: este primeiro, depois o outro com a água que cada um exige
    A.equal(b.options[0].destination,b.destination);
    const longe=b.options.find(x=>r.destinations[x.destination].name==='Longe');
    A(longe&&longe.wetMeters>500,mode+': '+JSON.stringify(b.options));
    A(b.options[0].wetMeters<200,mode+': '+JSON.stringify(b.options));
  }
});

test('não troca 7 minutos a mais de caminhada por poucos metros a menos de água',()=>{
  // Oeste: 400 m na água + 650 m no seco (19 min). Leste: 450 m na água + 220 m no seco (12 min).
  const g=1/111320, s={flood:fc([feature('Polygon',[[[-400*g,-.0005],[450*g,-.0005],[450*g,.0005],[-400*g,.0005],[-400*g,-.0005]]])]),
    roads:fc([feature('LineString',[[-1050*g,0],[0,0],[670*g,0]])]),
    buildings:fc([quadrado(-.00005,-.00025,.0001,{building:'house'})]),
    destinations:fc([feature('Point',[-1050*g,0],{nome:'Oeste'}),feature('Point',[670*g,0],{nome:'Leste'})])};
  const r=E.plan(s,{...options,mode:'manual',pointObjective:'balanced'}),b=r.buildings[0];
  A.equal(r.destinations[b.destination].name,'Leste');
  A(b.seconds<13*60,String(b.seconds));
});
