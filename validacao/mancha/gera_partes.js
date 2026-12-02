// Validação nas condições de uso: cada zona é dividida em 2 x 2 partes (cerca de 13 km² cada, abaixo do
// limite de 20 km²); a página gera a mancha em cada parte e as manchas são juntadas. Exige os rios do mapa.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const BASE = process.env.BASE || "http://localhost:8771/cenario_municipal.html";
const prep = path.join(__dirname, "prep"), saida = path.join(__dirname, process.env.SAIDA || "g2");
fs.mkdirSync(saida, { recursive: true });
const SO = (process.env.SO || "mucum,santa_tereza_mup,encantado_mup,roca_sales_mup,lajeado_mup,estrela_mup,arroio_do_meio_mup,cruzeiro_do_sul_mup,colinas_mup").split(",");
const NIVEIS = (process.env.NIVEIS || "12,16,20,24").split(",").map(Number);
(async () => {
  const b = await chromium.launch();
  for (const slug of SO) {
    const g = JSON.parse(fs.readFileSync(path.join(prep, slug + "_area.geojson")));
    const c = (g.features ? g.features[0] : g).geometry.coordinates[0];
    const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
    const [w, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const juntas = Object.fromEntries(NIVEIS.map((l) => [l, []]));
    const t0 = Date.now();
    let semRios = 0;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const parte = [w + ((e - w) * i) / 2, s + ((n - s) * j) / 2, w + ((e - w) * (i + 1)) / 2, s + ((n - s) * (j + 1)) / 2];
      const area = { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[parte[0], parte[1]], [parte[2], parte[1]], [parte[2], parte[3]], [parte[0], parte[3]], [parte[0], parte[1]]]] } }] };
      const arq = path.join(saida, `_parte.geojson`);
      fs.writeFileSync(arq, JSON.stringify(area));
      let ok = false;
      for (let tent = 0; tent < 4 && !ok; tent++) {
        const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
        const p = await ctx.newPage();
        const livre = async () => { await p.waitForTimeout(500); await p.waitForFunction(() => ![...document.querySelectorAll("button")].some((x) => x.disabled && !["csv", "routes"].includes(x.id)), null, { timeout: 600000 }); };
        try {
          await p.goto(BASE); await p.waitForTimeout(1500);
          await p.evaluate(() => document.querySelectorAll("#avancado, #avancado details").forEach((d) => (d.open = true)));
          await p.selectOption("#layerKind", "aoi");
          await p.setInputFiles("#upload", arq); await p.waitForTimeout(800);
          await p.fill("#drainArea", process.env.DRAIN || "10");
          const fl = {};
          for (const nivel of NIVEIS) {
            await p.fill("#handLevel", String(nivel));
            await p.click("#generateHand"); await livre();
            const msg = (await p.textContent("#status")).replace(/\s+/g, " ");
            if (!/Mancha gerada/.test(msg)) throw Error(msg.slice(0, 120));
            if (!/a partir dos rios mapeados/.test(msg)) throw Error("sem rios");
            const [d] = await Promise.all([p.waitForEvent("download"), p.click("#save")]);
            fl[nivel] = JSON.parse(fs.readFileSync(await d.path(), "utf8")).layers.flood.features;
          }
          // só dentro da parte (retângulos da mancha recortados pela caixa da parte)
          const corta = (f) => {
            const r = f.geometry.coordinates[0], xs = r.map((q) => q[0]), ys = r.map((q) => q[1]);
            const a = Math.max(Math.min(...xs), parte[0]), bx = Math.min(Math.max(...xs), parte[2]), c2 = Math.max(Math.min(...ys), parte[1]), d2 = Math.min(Math.max(...ys), parte[3]);
            return a < bx && c2 < d2 ? { ...f, geometry: { type: "Polygon", coordinates: [[[a, c2], [bx, c2], [bx, d2], [a, d2], [a, c2]]] } } : null;
          };
          for (const l of NIVEIS) juntas[l].push({ parte, features: fl[l].map(corta).filter(Boolean) });
          ok = true;
        } catch (err) {
          if (/sem rios/.test(err.message)) semRios++;
          console.log(slug, "parte", i, j, "tentativa", tent + 1, "falhou:", err.message.slice(0, 100));
        }
        await ctx.close();
      }
      if (!ok) console.log(slug, "parte", i, j, "SEM RESULTADO");
    }
    for (const l of NIVEIS) fs.writeFileSync(path.join(saida, `${slug}_${l}.json`), JSON.stringify({ type: "FeatureCollection", partes: juntas[l].map((x) => x.parte), features: juntas[l].flatMap((x) => x.features.map((f) => ({ ...f, properties: { ...f.properties, parte: x.parte } }))) }));
    console.log(slug, "ok", Math.round((Date.now() - t0) / 1000) + " s", "falhas sem rios:", semRios);
  }
  await b.close();
})();
