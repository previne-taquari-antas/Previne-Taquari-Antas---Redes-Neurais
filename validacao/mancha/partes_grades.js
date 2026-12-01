// Validação sem navegador, passo 1: para cada cidade e parte (2 x 2), a grade do relevo e a consulta de rios,
// com o mesmo código da página (assets/js/cenario_osm.js). Grava entradas/specs.json.
const fs = require("fs"), path = require("path");
const O = require("../../assets/js/cenario_osm.js");
const prep = path.join(__dirname, "prep");
const SLUGS = "mucum santa_tereza_mup encantado_mup roca_sales_mup lajeado_mup estrela_mup arroio_do_meio_mup cruzeiro_do_sul_mup colinas_mup".split(" ");
const out = [];
for (const slug of SLUGS) {
  const g0 = JSON.parse(fs.readFileSync(path.join(prep, slug + "_area.geojson")));
  const c = (g0.features ? g0.features[0] : g0).geometry.coordinates[0];
  const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
  const [w, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const parte = [w + ((e - w) * i) / 2, s + ((n - s) * j) / 2, w + ((e - w) * (i + 1)) / 2, s + ((n - s) * (j + 1)) / 2];
    const g = O.gradeRelevo(O.folga(parte));
    out.push({ slug, parte, grade: g, consulta: O.consultaRios(g.bbox) });
  }
}
fs.mkdirSync(path.join(__dirname, "entradas"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "entradas", "specs.json"), JSON.stringify(out));
console.log(out.length, "partes; quadros de relevo distintos:", new Set(out.flatMap((o) => { const r = []; for (let y = o.grade.y0; y <= o.grade.y1; y++) for (let x = o.grade.x0; x <= o.grade.x1; x++) r.push(o.grade.z + "/" + x + "/" + y); return r; })).size);
