// Validação sem navegador, passo 3: roda o HAND da página (ou outra versão, TERRENO=arquivo) sobre as entradas e
// grava as manchas recortadas por parte em SAIDA= (padrão "partes"), no formato de gera_partes.js.
const fs = require("fs"), path = require("path");
const O = require("../../assets/js/cenario_osm.js");
const E = require("../../assets/js/cenario_engine.js");
const VERS = { [process.env.SAIDA || "partes"]: require(process.env.TERRENO ? path.resolve(process.env.TERRENO) : "../../assets/js/cenario_terreno.js") };
const EMS = __dirname, ENT = path.join(__dirname, "entradas");
const NIVEIS = [12, 16, 20, 24];
const juntas = {};
for (const arq of fs.readdirSync(path.join(ENT, "partes")).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(ENT, "partes", arq)));
  const g = d.grade, [w, s, e, n] = g.bbox;
  const osm = JSON.parse(fs.readFileSync(path.join(ENT, "rios", d.rios + ".json")));
  const m = O.mascaraRios(osm, g.bbox, g.width, g.height);
  const cellArea = ((E.distance([w, s], [e, s]) / g.width) * E.distance([w, s], [w, n])) / g.height;
  const corta = (f) => {
    const r = f.geometry.coordinates[0], xs = r.map((q) => q[0]), ys = r.map((q) => q[1]), p = d.parte;
    const a = Math.max(Math.min(...xs), p[0]), b = Math.min(Math.max(...xs), p[2]), c = Math.max(Math.min(...ys), p[1]), dd = Math.min(Math.max(...ys), p[3]);
    return a < b && c < dd ? { ...f, geometry: { type: "Polygon", coordinates: [[[a, c], [b, c], [b, dd], [a, dd], [a, c]]] } } : null;
  };
  for (const [v, T] of Object.entries(VERS))
    for (const nivel of NIVEIS) {
      const fc = T.hand(d.values, g.width, g.height, cellArea, 10e6, nivel, g.bbox, m.celulas ? m.mascara : null);
      const k = `${v}/${d.slug}_${nivel}`;
      (juntas[k] = juntas[k] || { partes: [], features: [] }).partes.push(d.parte);
      juntas[k].features.push(...fc.features.map(corta).filter(Boolean));
    }
  console.log(arq, "rios", m.celulas || 0);
}
for (const [k, v] of Object.entries(juntas)) {
  fs.mkdirSync(path.join(EMS, path.dirname(k)), { recursive: true });
  fs.writeFileSync(path.join(EMS, k + ".json"), JSON.stringify({ type: "FeatureCollection", ...v }));
}
