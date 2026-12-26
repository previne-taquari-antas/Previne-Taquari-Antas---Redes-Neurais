// Geometrias e orçamento do relevo em recortes ampliados, sem serviços externos.
const test = require('node:test');
const A = require('node:assert/strict');
const O = require('../assets/js/cenario_osm.js');
const I = require('../assets/js/cenario_idiomas.js');
const places = [
  ['Porto Alegre', -51.23, -30.07], ['Manaus', -60.02, -3.12],
  ['Recife', -34.9, -8.05], ['Lisboa', -9.14, 38.72],
  ['Mosfellsbær', -21.69, 64.16], ['Tromsø', 18.96, 69.65],
];
function box(lon, lat, area) {
  const dy = Math.sqrt(area) / 110.57, dx = Math.sqrt(area) / (111.32 * Math.cos(lat*Math.PI/180));
  return [lon-dx/2, lat-dy/2, lon+dx/2, lat+dy/2];
}
test('recortes até 300 km² e orçamento de aquisição separado da demanda', () => {
  A.equal(O.AREA_MAX_KM2, 300);
  A.equal(O.MAX_DOWNLOAD_BUILDINGS, 100000);
  A.equal(O.MAX_DOWNLOAD_SEGMENTS, 100000);
});
for (const [name, lon, lat] of places) for (const area of [20, 50, 100, 200, 300]) {
  test(`${name}: ${area} km² mantêm cobertura e orçamento do relevo e dos ladrilhos OSM`, () => {
    const b = box(lon,lat,area), tiles = O.ladrilhos(b);
    A(Math.abs(O.areaKm2(b)-area)<1e-7);
    A(tiles.length>0 && tiles.length<=300);
    A(tiles.every(([w,s,e,n]) => w<e && s<n && e-w<=.02000001 && n-s<=.02000001));
    A(Math.abs(tiles.reduce((sum,t)=>sum+O.areaKm2(t),0)-area)<.0001);
    const margin = O.folga(b), grid = O.gradeRelevo(margin), q = O.quadrosRelevo(margin);
    A(grid.width>0 && grid.height>0 && grid.width*grid.height<=250000);
    A(grid.bbox[0]<=margin[0] && grid.bbox[1]<=margin[1] && grid.bbox[2]>=margin[2] && grid.bbox[3]>=margin[3]);
    A((q.x1-q.x0+1)*(q.y1-q.y0+1)<=30);
  });
}
test('aviso de dados excedentes traduz contagens e preservação da área', () => {
  const pt='A área selecionada foi mantida, mas tem dados demais para o cálculo: 10.001 edificações e 15.001 trechos de rua. Os limites são 10 mil edificações e 15 mil trechos. Selecione uma área menor ou importe bases compatíveis com esses limites.';
  A.match(I.tr(pt,'en'), /^The selected area was preserved.*10\.001 buildings and 15\.001 street segments/);
  A.match(I.tr(pt,'es'), /^Se conservó el área seleccionada.*10\.001 edificaciones y 15\.001 tramos/);
});
test('espaçamento efetivo da grade aparece traduzido sem confundir resolução da fonte e amostragem',()=>{
 A.equal(I.tr('Espaçamento da grade: cerca de 67,2 × 68,1 m.','en'),'Grid spacing: about 67,2 × 68,1 m.');
 A.equal(I.tr('Espaçamento da grade: cerca de 67,2 × 68,1 m.','es'),'Espaciado de la cuadrícula: unos 67,2 × 68,1 m.');
});
