const {test}=require('node:test'),A=require('node:assert/strict'),O=require('../assets/js/cenario_osm.js'),I=require('../assets/js/cenario_idiomas.js');
test('limites geográficos não permitem caixas degeneradas, não finitas, polares ou globais disfarçadas de área pequena',()=>{
 for(const b of [[0,0,0,.01],[0,0,.01,0],[2,0,1,1],[0,2,1,1],[NaN,0,1,1],[0,0,Infinity,1]])A.throws(()=>O.validaCaixa(b),/Área inválida/);
 for(const b of [[18,85,18.001,85.001],[18,-85.001,18.001,-85]])A.throws(()=>O.validaCaixa(b),/84°/);
 for(const b of [[-179.999,0,179.999,.00001],[179.999,0,-179.999,.00001]])A.throws(()=>O.validaCaixa(b),/linha de data/);
});
test('parâmetros de aquisição não positivos falham imediatamente, sem laços infinitos',()=>{
 const b=[0,0,.01,.01];for(const n of [0,-1,NaN,Infinity]){
  A.throws(()=>O.ladrilhos(b,n),/positivo/);A.throws(()=>O.gradeRelevo(b,n),/positivo/);A.throws(()=>O.quadrosRelevo(b,n),/positivo/);
 }
 A.throws(()=>O.gradeRelevo([-.01,-.01,.01,.01],1),/baixo demais/);
 A.throws(()=>O.ladrilhos(b,.0000001),/ladrilhos demais/);
 A.throws(()=>O.folga(b,Infinity),/finita/);
});
test('margem de linha ou ponto gera extensão utilizável e mantém os limites do mapa',()=>{
 for(const b of [[179.999,-17.61,179.999,-17.61],[18,84,18,84],[0,-84,0,-84],[0,0,.01,0]]){
  const m=O.folga(b);A(m[0]<m[2]&&m[1]<m[3]);A(m[0]>=-180&&m[2]<=180&&m[1]>=-84&&m[3]<=84);A.doesNotThrow(()=>O.gradeRelevo(m));
 }
});
for(const lat of [-75,-60,-40,-20,-10,0,10,20,40,60,75])test(`borda 180° e latitude ${lat}: quadros válidos e grade de até 250 mil células`,()=>{
 for(const area of [20,50,100,200,300])for(const ratio of [.1,.2,.5,1,2,5,10]){
  const dy=Math.sqrt(area/ratio)/110.57,dx=Math.sqrt(area*ratio)/(111.32*Math.cos(lat*Math.PI/180)),b=O.folga([180-dx,lat-dy/2,180,lat+dy/2]),g=O.gradeRelevo(b),max=2**g.z-1;
  A(g.width>0&&g.height>0&&g.width*g.height<=250000);A(g.x0>=0&&g.x1<=max&&g.y0>=0&&g.y1<=max);A((g.x1-g.x0+1)*(g.y1-g.y0+1)<=30);A.equal(256%g.f,0);A(g.bbox[2]<=180);A(g.bbox[0]<=b[0]&&g.bbox[1]<=b[1]&&g.bbox[2]>=b[2]&&g.bbox[3]>=b[3]);
 }
});
test('bordas exatas de quadro não acrescentam coluna ou linha inexistente',()=>{
 const q=O.quadrosRelevo([179.98,0,180,.01]);A.equal(q.x1,2**q.z-1);A.equal(q.y1,2**(q.z-1)-1);
});
test('resíduos numéricos nas bordas do Web Mercator não geram índices negativos ou quadro além do mundo',()=>{
 for(const b of [[179.99999999999997,0,180,.001],[-180,85.05,-179.99,85.0511287798066],[-180,-85.0511287798066,-179.99,-85.05]]){
  const g=O.gradeRelevo(b);A(g.width>0&&g.height>0);A(g.x0>=0&&g.y0>=0&&g.x1<2**g.z&&g.y1<2**g.z);
 }
});
test('MultiLineString conta todos os segmentos, inclusive linhas de comprimentos diferentes',()=>{
 A.equal(O.trechos({features:[{geometry:{type:'MultiLineString',coordinates:[[[0,0],[1,0],[2,0]],[[0,1],[1,1],[2,1],[3,1]]]}}]}),5);
});
test('mensagens geográficas são traduzidas nos dois idiomas adicionais',()=>{
 const p='Essa área fica além de 84° de latitude, fora do mapa e do relevo automático. Escolha uma área entre -84° e 84°.';
 A.match(I.tr(p,'en'),/outside the map/);A.match(I.tr(p,'es'),/fuera del mapa/);
});
test('PNG sem cotas não inventa um vale de -32768 m: transparência e valor reservado permanecem NoData',()=>{
 A.equal(O.amostraTerrarium(128,80,0,255),80);A(Number.isNaN(O.amostraTerrarium(128,80,0,0)));A(Number.isNaN(O.amostraTerrarium(128,80,0,128)));A(Number.isNaN(O.amostraTerrarium(0,0,0,255)));
 A.equal(O.alturaTerrarium(0,0,0),-32768); // O decodificador aritmético conserva seu contrato.
});
