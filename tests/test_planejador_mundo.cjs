// Achados dos testes com 64 cidades reais: rede densa (Jacarta), aviso de saída antes da água e textos.
const test = require("node:test"), A = require("node:assert/strict");
const E = require("../assets/js/cenario_engine.js"), I = require("../assets/js/cenario_idiomas.js");
const col = (features) => ({ type: "FeatureCollection", features });
const feat = (type, coordinates, properties = {}) => ({ type: "Feature", properties, geometry: { type, coordinates } });
const D = 0.0004; // ~44 m
const casa = (x, y, p = {}) => feat("Polygon", [[[x, y], [x + 4e-5, y], [x + 4e-5, y + 4e-5], [x, y + 4e-5], [x, y]]], { building: "house", pessoas: 3, ...p });
const caixa = (w, s, e, n) => feat("Polygon", [[[w, s], [e, s], [e, n], [w, n], [w, s]]]);
const base = { municipality: "Teste", minutes: 20, speed: 0.9, peoplePerBuilding: 3, roadTypes: "residential", margin: 10,
  mode: "automatico", demandMode: "floodIntersection", excludeFlood: false };
function malha(n) {
  const f = [];
  for (let i = 0; i <= n; i++) {
    f.push(feat("LineString", Array.from({ length: n + 1 }, (_, j) => [j * D, i * D]), { highway: "residential" }));
    f.push(feat("LineString", Array.from({ length: n + 1 }, (_, j) => [i * D, j * D]), { highway: "residential" }));
  }
  return f;
}

test("rede com mais de 30 mil nós é calculada", () => {
  // 175 ruas de 200 trechos ligadas por três transversais
  const L = 200 * D, linha = (n, p) => feat("LineString", Array.from({ length: n + 1 }, (_, j) => p(j)), { highway: "residential" }),
    ruas = [...Array.from({ length: 175 }, (_, i) => linha(200, (j) => [j * D, i * D])), ...[0, 11, 200].map((x) => linha(174, (j) => [x * D, j * D]))],
    r = E.plan({ roads: col(ruas), buildings: col([casa(10.3 * D, 10.2 * D), casa(12.3 * D, 9.2 * D)]),
    flood: col([caixa(9 * D, 8 * D, 14 * D, 12 * D)]), aoi: col([caixa(-D, -D, L + D, L + D)]) }, { ...base, speed: 5, minutes: 60, networkMargin: 0 });
  A.equal(r.summary.required, 2); A.equal(r.summary.served, 6); A.ok(r.graph.nodes.length > 30000, String(r.graph.nodes.length));
});

test("rede acima do limite pede uma área menor, com tradução", () => {
  const n = 250, L = n * D;
  let msg = "";
  try { E.plan({ roads: col(malha(n)), buildings: col([casa(10.3 * D, 10.2 * D)]), flood: col([caixa(9 * D, 8 * D, 14 * D, 12 * D)]),
    aoi: col([caixa(-D, -D, L + D, L + D)]) }, { ...base, speed: 5, minutes: 60, networkMargin: 0 }); } catch (e) { msg = e.message; }
  A.match(msg, /60 mil/);
  for (const l of ["en", "es"]) A.notEqual(I.tr(msg, l), msg);
});

test("pessoas com caminho pela mancha são contadas para o aviso", () => {
  const r = E.plan({ roads: col(malha(20)), buildings: col([casa(5.3 * D, 5.2 * D, { pessoas: 4 }), casa(6.3 * D, 5.2 * D, { pessoas: 7 })]),
    flood: col([caixa(4 * D, 4 * D, 8 * D, 7 * D)]), aoi: col([caixa(-D, -D, 21 * D, 21 * D)]) }, { ...base, networkMargin: 0 }), s = r.summary;
  A.equal(s.served, 11);
  A.equal(s.crossingPeople, r.buildings.filter((b) => b.required && b.destination != null && b.crossesFlood).reduce((n, b) => n + b.people, 0));
  A.equal(s.crossingPeople, 11);
});

test("condomínio com portão trancado: a casa sai pela rua da frente, não fica sem destino", () => {
  // caso real de Lajeado: a via interna fica a 9 m da casa e só se liga à rua por um portão trancado
  const cena = (bloqueio) => ({ roads: col([
      feat("LineString", [[0, 0], [5 * D, 0], [20 * D, 0]], { highway: "residential", osm_node_ids: ["a", "b", "c"] }),
      feat("LineString", [[5 * D, 0], [5 * D, 0.3 * D], [5 * D, 0.9 * D]], { highway: "service", osm_node_ids: ["b", "p", "f"],
        osm_node_tags: [{}, { barrier: "gate", locked: "yes" }, {}] }) ]),
    buildings: col([casa(5.2 * D, 0.7 * D)]), flood: col([caixa(4 * D, -0.5 * D, 6 * D, 2 * D)]), aoi: col([caixa(-D, -D, 21 * D, 3 * D)]),
    ...(bloqueio ? { blocks: col([caixa(-D, 0.1 * D, 21 * D, 0.2 * D)]) } : {}) });
  const r = E.plan(cena(false), { ...base, networkMargin: 0 }), b = r.buildings[0];
  A.equal(r.summary.served, 3); A.ok(b.d > 20 && b.d < 45, String(b.d));
  // um bloqueio marcado pela pessoa entre a casa e a rua continua valendo
  A.equal(E.plan(cena(true), { ...base, networkMargin: 0 }).summary.served, 0);
});

test("ponto sugerido evita avenida, ponte e entrada particular quando há outro lugar", () => {
  // a rua do sul inunda; ao norte, uma esquina de cada tipo a distâncias parecidas
  const cena = (props) => ({ roads: col([
      feat("LineString", [[0, 0], [10 * D, 0]], { highway: "residential" }),
      feat("LineString", [[5 * D, 0], [5 * D, 3 * D], [5 * D, 4 * D]], props),
      feat("LineString", [[5 * D, 4 * D], [6 * D, 4 * D]], { highway: "residential" }) ]),
    buildings: col([casa(5.2 * D, 0.2 * D)]), flood: col([caixa(-D, -D, 11 * D, 2 * D)]), aoi: col([caixa(-D, -D, 11 * D, 8 * D)]) }),
    o = { ...base, roadTypes: "residential,primary,service", networkMargin: 0, pointObjective: "balanced" };
  for (const p of [{ highway: "primary" }, { highway: "residential", bridge: "yes" }, { highway: "service", service: "driveway" }]) {
    const d = E.plan(cena(p), o).destinations;
    A.equal(d.length, 1, JSON.stringify(p)); A.equal(d[0].good, true); A.ok(d[0].p[1] > 3.9 * D, JSON.stringify([p, d[0].p]));
  }
  // sem outro lugar, o ponto continua existindo e fica marcado
  const c = cena({ highway: "primary" }); c.roads.features.pop();
  const r = E.plan(c, o); A.equal(r.summary.served, 3); A.equal(r.destinations[0].good, false);
});

test("troca de lugar não esvazia o ponto extra nem alonga demais a caminhada", () => {
  // o ponto extra na avenida ajuda um grupo; o lugar bom mais perto dele não ajudaria ninguém
  const cena = { roads: col([feat("LineString", [[0, 0], [16 * D, 0]], { highway: "residential" }),
      feat("LineString", [[16 * D, 0], [16 * D, 4 * D]], { highway: "primary" }),
      feat("LineString", [[0, 0], [0, 4 * D], [0, 6 * D]], { highway: "residential" })]),
    buildings: col([casa(0.2 * D, 0.2 * D), casa(15.8 * D, 0.2 * D)]), flood: col([caixa(-D, -D, 17 * D, 2 * D)]), aoi: col([caixa(-D, -D, 17 * D, 8 * D)]) },
    o = { ...base, roadTypes: "residential,primary", networkMargin: 0, pointObjective: "balanced" },
    menos = E.plan(cena, o), mais = E.plan(cena, { ...o, pointAlternative: 1 });
  A.equal(menos.destinations.length, 1); A.equal(menos.destinations[0].good, true);
  A.equal(mais.destinations.length, 2); A.ok(mais.destinations.every((d) => d.used > 0));
  A.ok(mais.summary.meanWalkSeconds < menos.summary.meanWalkSeconds);
});

test("troca de lugar não deixa ponto de encontro sem ninguém", () => {
  // malhas sorteadas com muita avenida: nestas três, a troca de um ponto esvaziava o vizinho (visto em Klodzko)
  const malhaSorteada = (seed) => {
    let q = seed; const rnd = () => (q = (q * 48271) % 2147483647) / 2147483647, N = 24, f = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) for (const v of [0, 1]) {
      if (rnd() < 0.35) continue;
      const a = v ? [i * D, j * D] : [j * D, i * D], b = v ? [i * D, (j + 1) * D] : [(j + 1) * D, i * D];
      f.push(feat("LineString", [a, b], { highway: rnd() < 0.75 ? "primary" : "residential" }));
    }
    const casas = Array.from({ length: 14 }, () => casa((8 + rnd() * 8) * D, (8 + rnd() * 8) * D));
    return { roads: col(f), buildings: col(casas), flood: col([caixa(7 * D, 7 * D, 17 * D, 17 * D)]), aoi: col([caixa(-D, -D, (N + 1) * D, (N + 1) * D)]) };
  };
  for (const [seed, minutes, pessoas] of [[11, 6, 42], [144, 6, 39], [349, 10, 42]]) {
    const r = E.plan(malhaSorteada(seed), { ...base, roadTypes: "residential,primary", networkMargin: 0, pointObjective: "balanced", minutes });
    A.equal(r.summary.served, pessoas); A.deepEqual(r.destinations.filter((d) => !d.used), [], "malha " + seed);
  }
});

test("rua solta do mapa sem ponto que sirva para a casa: ela usa a outra rua próxima", () => {
  // caso real de Gibraltar: o trecho junto às casas tinha lugar seco, mas nenhum mais alto que elas
  const W = 40, H = 40, bbox = [-2 * D, -10 * D, 60 * D, 30 * D],
    relevo = (alto) => { const values = new Float32Array(W * H);
      for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) values[r * W + c] = alto(bbox[0] + (c + 0.5) / W * (bbox[2] - bbox[0]), bbox[3] - (r + 0.5) / H * (bbox[3] - bbox[1]));
      return { values, width: W, height: H, bbox }; },
    linha = (y, n) => feat("LineString", Array.from({ length: n + 1 }, (_, j) => [j * D, y * D]), { highway: "residential" }),
    cena = { roads: col([linha(0, 20), linha(1, 50)]), buildings: col([casa(1.5 * D, 0.1 * D, { pessoas: 7 })]),
      flood: col([caixa(-D, -D, 6 * D, 2 * D)]), aoi: col([caixa(-2 * D, -9 * D, 59 * D, 29 * D)]) },
    op = { ...base, networkMargin: 0, pointObjective: "balanced", destinationPriority: "higher", minElevationGain: 1 };
  // a rua junto à casa (y=0) fica toda na mesma cota; a outra (y=1) sobe a partir do meio
  const r = E.plan(cena, { ...op, terrain: relevo((x) => x > 25 * D ? 30 : 5) });
  A.equal(r.summary.served, 7); A.ok(r.buildings[0].d > 30 && r.buildings[0].d < 50, String(r.buildings[0].d));
  A.ok(r.destinations[0].elevation > r.buildings[0].elevation + 1);
  // com um ponto que serve na própria rua, a casa continua nela
  const q = E.plan(cena, { ...op, terrain: relevo((x) => x > 12 * D ? 30 : 5) });
  A.equal(q.summary.served, 7); A.ok(q.buildings[0].d < 10, String(q.buildings[0].d));
  // sem ponto que sirva em rua nenhuma, fica onde estava e segue sem destino
  const s = E.plan(cena, { ...op, terrain: relevo(() => 5) });
  A.equal(s.summary.served, 0); A.ok(s.buildings[0].d < 10);
});

test("bloquear uma via não faz a casa pular para a outra rua: atende o mesmo ou menos", () => {
  // caso real de Ndola: a rua da casa liga, dando uma volta longa demais, à rua que chega ao lugar alto
  const W = 80, H = 40, bbox = [-2 * D, -10 * D, 60 * D, 30 * D], values = new Float32Array(W * H),
    linha = (pts) => feat("LineString", pts.map(([x, y]) => [x * D, y * D]), { highway: "residential" });
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) values[r * W + c] = c > 32 ? 30 : 5;
  const passos = (n, f) => Array.from({ length: n + 1 }, (_, j) => f(j)),
    cena = { roads: col([linha(passos(20, (j) => [j, 0])), linha(passos(20, (j) => [20, -j * 0.4])),
        linha(passos(20, (j) => [20 + j, -8])), linha(passos(9, (j) => [40, -8 + j])), linha(passos(40, (j) => [j, 1]))]),
      buildings: col([casa(1.5 * D, 0.1 * D, { pessoas: 7 })]),
      flood: col([caixa(-D, -D, 6 * D, 2 * D)]), aoi: col([caixa(-2 * D, -9 * D, 59 * D, 29 * D)]) },
    op = { ...base, networkMargin: 0, pointObjective: "balanced", destinationPriority: "higher", minElevationGain: 1,
      terrain: { values, width: W, height: H, bbox } },
    longe = E.plan(cena, { ...op, minutes: 60 }), livre = E.plan(cena, { ...op, minutes: 20 }),
    corte = { ...cena, blocks: col([feat("Point", [20 * D, -4 * D])]) }, bloqueado = E.plan(corte, { ...op, minutes: 20 });
  A.equal(longe.summary.served, 7);
  A.equal(livre.summary.served, 0);
  A.equal(bloqueado.summary.served, 0);
  A.ok(bloqueado.buildings[0].d < 15, String(bloqueado.buildings[0].d));
});

test("avisos novos têm inglês e espanhol", () => {
  for (const t of ["Destas, 3.810 passam no caminho pela área que inunda. O tempo só vale se saírem antes de a água chegar.",
    "Menos da metade chega a pé. Verificando o que mudaria o resultado…",
    "Menos da metade chega a pé. O que mudaria o resultado:",
    "Menos da metade chega a pé, mesmo com pontos mais perto da água ou mais tempo de caminhada. Teste uma área maior. Se não mudar, preveja transporte ou abrigo em prédio alto.",
    "Aceitar ponto a 30 m da água (hoje 100 m): 27.510 pessoas chegam", "Caminhar até 40 min (hoje 20 min): 1.234 pessoas chegam",
    "Ponto mais perto da água tem menos segurança: confira a altura no local.",
    "Nenhum ponto de encontro a pé nesta área: não há terreno mais alto, a pelo menos 100 m da mancha, que dê para alcançar no tempo escolhido.",
    "O tempo médio não diminui: esta opção reduz o trecho de caminhada dentro da área que inunda."])
    for (const l of ["en", "es"]) A.doesNotMatch(I.tr(t, l), /passam|Menos da|Teste|preveja|médio|saírem|Verificando o|mudaria|pessoas|hoje|confira|Nenhum/, l + ": " + I.tr(t, l));
});
