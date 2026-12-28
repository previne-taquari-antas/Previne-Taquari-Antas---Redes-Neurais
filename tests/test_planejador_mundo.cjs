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

test("moradias: colunas do cadastro, prédio em várias partes, pátio e andares", () => {
  const q = (x, y, m) => { const a = m / 111000; return [[x, y], [x + a, y], [x + a, y + a], [x, y + a], [x, y]]; },
    pred = (type, c, p) => feat(type, c, p), rua = feat("LineString", [[-0.001, 0.0005], [0.004, 0.0005]], { highway: "residential" }),
    pessoas = (f) => E.plan({ roads: col([rua]), buildings: col([f]), flood: col([caixa(-0.0005, -0.0005, 0.003, 0.003)]) }, base).buildings[0];
  const andares = { building: "apartments", "building:levels": 5 };
  // 20 m x 20 m x 5 andares = 20 moradias; com pátio de 10 m x 10 m sobram 15; duas partes somam 40
  A.equal(pessoas(pred("Polygon", [q(0, 0, 20)], andares)).people, 60);
  A.equal(pessoas(pred("Polygon", [q(0, 0, 20), q(0.00005, 0.00005, 10)], andares)).people, 45);
  A.equal(pessoas(pred("MultiPolygon", [[q(0, 0, 20)], [q(0.001, 0, 20)]], andares)).people, 120);
  // cadastro sem o tipo do prédio, mas com andares, e com o número de domicílios
  A.equal(pessoas(pred("Polygon", [q(0, 0, 20)], { "building:levels": 5 })).people, 60);
  A.equal(pessoas(pred("Polygon", [q(0, 0, 20)], { "building:levels": 2 })).people, 3);
  A.equal(pessoas(pred("Point", [0.0001, 0.0001], { MORADIAS: "12" })).people, 36);
  A.equal(pessoas(pred("Polygon", [q(0, 0, 20)], { ...andares, moradias: 2 })).people, 6);
  A.equal(pessoas(pred("Polygon", [q(0, 0, 20)], { building: "commercial", moradias: 2 })).people, 6); // moradia em cima da loja
  A.equal(pessoas(pred("Point", [0.0001, 0.0001], { building: "house", moradias: 0 })).required, false);
  A.equal(pessoas(pred("Point", [0.0001, 0.0001], { moradias: 1, pessoas: 7 })).people, 7);
  // sem os andares no mapa, o prédio de apartamentos conta 3 (e o resultado diz quantos foram); a contagem do mapa vale mais
  const conta = (p, g = [q(0, 0, 20)]) => { const b = pessoas(pred("Polygon", g, p)); return [b.people, b.assumedFloors]; };
  A.deepEqual(conta({ building: "apartments" }), [36, true]); A.deepEqual(conta({ building: "dormitory" }), [36, true]);
  A.deepEqual(conta({ building: "apartments", "building:levels": 1 }), [12, false]);
  A.deepEqual(conta({ building: "apartments", "BUILDING:FLATS": "8" }), [24, false]); A.deepEqual(conta({ building: "house", "building:flats": 2 }), [6, false]);
  A.deepEqual(conta({ building: "apartments", "building:flats": 0 }), [36, true]); A.deepEqual(conta({ building: "apartments", "building:flats": "A, B" }), [36, true]);
  A.deepEqual(conta({ building: "residential" }), [3, false]); A.deepEqual(conta({ building: "apartments", pessoas: 9 }), [9, false]); A.deepEqual(conta({ building: "apartments", moradias: 5 }), [15, false]);
  A.equal(pessoas(pred("Point", [0.0001, 0.0001], { building: "apartments" })).people, 3); // só um ponto: não há área para contar
  A.equal(pessoas(pred("Polygon", [q(0, 0, 20)], { building: "construction", "building:flats": 40 })).required, false);
  // coluna em branco não contradiz a preenchida; duas preenchidas e diferentes, sim
  A.equal(E.validate(col([feat("Point", [0, 0], { Pessoas: " ", pessoas: 5 })]), "buildings").features[0].properties.pessoas, 5);
  A.throws(() => E.validate(col([feat("Point", [0, 0], { Pessoas: 4, pessoas: 5 })]), "buildings"), /Campos equivalentes/);
});

test("casa com nível no cadastro sai pela rua; via expressa só de carros não é caminho", () => {
  const rua = (y, p = {}) => feat("LineString", [[-0.001, y], [0.004, y]], { highway: "residential", ...p }),
    plano = (ruas, casas, o = {}) => E.plan({ roads: col(ruas), buildings: col(casas), flood: col([caixa(-0.0005, -0.0005, 0.002, 0.002)]) }, { ...base, ...o });
  // camada do CAD em texto, andar, ordem de desenho e o "F" de falso da Geofabrik
  for (const p of [{ layer: "EDIFICACOES" }, { level: 3 }, { layer: 1 }, { bridge: "F", tunnel: "N", layer: "0" }]) {
    const r = plano([rua(0.0002, { bridge: "F", tunnel: "F" })], [casa(0.001, 0.0001, p)]);
    A.equal(r.summary.served, 3, JSON.stringify(p));
  }
  // na ponte que existe no mapa, a casa da ponte não pula para a rua de baixo
  const ponte = rua(0.00012, { bridge: "yes", layer: 1, osm_node_ids: ["a", "b"], osm_node_tags: [{ barrier: "wall" }, { barrier: "wall" }] });
  A.equal(plano([rua(0.0002), ponte], [casa(0.001, 0.0001, { bridge: "yes", layer: 1 })]).summary.served, 0);
  const o = { roadTypes: "residential,trunk" }, exp = (p) => plano([rua(0.0002, { highway: "trunk", ...p }), rua(0.0095)], [casa(0.001, 0.0001)], o).summary.served;
  A.deepEqual([exp({}), exp({ motorroad: "yes" }), exp({ motorroad: "yes", foot: "yes" }), exp({ MOTORROAD: " YES " })], [3, 0, 3, 0]);
});

test("abrigo em andar de prédio entra pela rua; abrigo em ponte ou túnel não desce para a rua de baixo", () => {
  const rua = (y, p = {}, ids = null) => feat("LineString", [[-0.001, y], [0.006, y]], { highway: "residential", ...(ids && { osm_node_ids: ids }), ...p }),
    leva = (abrigo, ...outras) => E.plan({ roads: col([rua(0.0002), ...outras]), buildings: col([casa(0.001, 0.0001)]), flood: col([caixa(-0.0005, -0.0005, 0.002, 0.002)]),
      destinations: col([feat("Point", [0.0055, 0.0001], { nome: "Escola", capacidade: 50, ...abrigo })]) }, { ...base, mode: "manual" }).summary.served;
  for (const p of [{}, { level: 2 }, { layer: 1 }, { layer: "ESCOLAS" }, { bridge: "F", tunnel: "" }]) A.equal(leva(p), 3, JSON.stringify(p));
  for (const p of [{ bridge: "yes", layer: 1 }, { bridge: "yes" }, { tunnel: "yes", layer: -1 }]) A.equal(leva(p), 0, JSON.stringify(p));
  // há via naquele andar, sem ligação com a rua: o abrigo é de lá, e não do chão
  A.equal(leva({ level: 2 }, rua(0.00015, { level: 2 }, ["a", "b"])), 0);
  // a mesma regra vale para a casa de onde as pessoas saem
  const sai = (p) => E.plan({ roads: col([rua(0.0002)]), buildings: col([{ ...casa(0.001, 0.0001), properties: { ...casa(0.001, 0.0001).properties, ...p } }]), flood: col([caixa(-0.0005, -0.0005, 0.002, 0.002)]),
    destinations: col([feat("Point", [0.0055, 0.0001], { nome: "Escola", capacidade: 50 })]) }, { ...base, mode: "manual" }).summary.served;
  for (const p of [{}, { level: 3 }, { layer: 1 }, { bridge: "no" }]) A.equal(sai(p), 3, JSON.stringify(p));
  for (const p of [{ bridge: "yes", layer: 1 }, { tunnel: "yes", layer: -1 }]) A.equal(sai(p), 0, JSON.stringify(p));
});

test("contorno com milhares de vértices: conferido depressa e com a mesma resposta da conta ponto a ponto", () => {
  let s = 7; const ale = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const roda = (n, r, ruido, cx = 0, cy = 0) => { const c = Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n, k = r * (1 + ruido * (ale() - 0.5)); return [cx + k * Math.cos(a), cy + k * Math.sin(a)]; }); return [...c, c[0]]; };
  const cruza = (a, b, c, d) => { const v = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return v(a, b, c) * v(a, b, d) < 0 && v(c, d, a) * v(c, d, b) < 0; };
  const dentro = (p, r) => { let y = false; for (let i = 1; i < r.length; i++) if ((r[i][1] > p[1]) !== (r[i - 1][1] > p[1]) && p[0] < (r[i - 1][0] - r[i][0]) * (p[1] - r[i][1]) / (r[i - 1][1] - r[i][1]) + r[i][0]) y = !y; return y; };
  const aceita = (g) => { try { E.validate(col([feat("Polygon", g)]), "flood"); return true; } catch (_) { return false; } };
  // laços ao acaso: aceito só quando nenhum lado cruza outro
  let bons = 0, ruins = 0;
  for (let k = 0; k < 400; k++) {
    const r = k % 2 ? roda(5 + k % 60, 0.01, ale() < 0.5 ? 0.3 : 1.6) : (() => { const c = Array.from({ length: 4 + k % 5 }, () => [ale() * 0.01, ale() * 0.01]); return [...c, c[0]]; })();
    if (k % 3 === 0) { const i = 1 + Math.floor(ale() * (r.length - 3)); [r[i], r[i + 1]] = [r[i + 1], r[i]]; }
    let x = false; for (let i = 1; i < r.length; i++) for (let j = i + 1; j < r.length; j++) x ||= cruza(r[i - 1], r[i], r[j - 1], r[j]);
    A.equal(aceita([r]), !x, JSON.stringify(r)); x ? ruins++ : bons++;
  }
  A.ok(bons > 50 && ruins > 50, bons + "/" + ruins);
  // mancha oficial com 40 mil vértices e 60 ilhas; ilha para fora ou por cima de outra continua recusada
  const t0 = Date.now(), fora = roda(40000, 0.05, 0.002), ilhas = Array.from({ length: 60 }, (_, i) => roda(300, 0.0012, 0.05, -0.028 + (i % 10) * 0.006, -0.016 + Math.floor(i / 10) * 0.006));
  A.equal(aceita([fora, ...ilhas]), true); A.equal(aceita([fora, ...ilhas, roda(300, 0.0012, 0.05, 0.05, 0)]), false); A.equal(aceita([fora, ...ilhas, roda(300, 0.0012, 0.05, -0.027, -0.016)]), false);
  A.ok(Date.now() - t0 < 15000, String(Date.now() - t0));
  const g = { type: "Polygon", coordinates: [fora, ...ilhas] };
  for (let i = 0; i < 1500; i++) { const p = [(ale() - 0.5) * 0.11, (ale() - 0.5) * 0.11]; A.equal(E.inside(p, g), dentro(p, fora) && !ilhas.some((r) => dentro(p, r)), JSON.stringify(p)); }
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

test("frases com o número em separado, singular e rótulos dos pontos saem nas três línguas", () => {
  for (const [pt, en, es] of [
    ["pessoas em 1.234 edificações com exposição indeterminada", "people in 1.234 buildings with undetermined exposure", "personas en 1.234 edificaciones con exposición indeterminada"],
    ["pessoas em 1 edificação com exposição indeterminada", "people in 1 building with undetermined exposure", "personas en 1 edificación con exposición indeterminada"],
    ["95% das pessoas chegam no tempo", "95% of people arrive in time", "95% de las personas llegan a tiempo"],
    ["Ponto de encontro 3", "Meeting point 3", "Punto de encuentro 3"], ["Ponto 2 (Sugerido pelo cálculo)", "Point 2 (Suggested by the calculation)", "Punto 2 (Sugerido por el cálculo)"],
    ["Edificações: Casa azul", "Buildings: Casa azul", "Edificaciones: Casa azul"], ["Edificações: 12", "Buildings: 12", "Edificaciones: 12"], ["Inundação", "Flood", "Inundación"], ["Áreas elegíveis", "Eligible areas", "Áreas elegibles"], ["Destinos", "Destinations", "Destinos"]]) { A.equal(I.tr(pt, "en"), en); A.equal(I.tr(pt, "es"), es); }
  for (const t of ["3 pessoas em 1 edificação têm exposição indeterminada e não entram no total de demanda conhecida. Confira as áreas em roxo no mapa.", "1 edificação está em área sem avaliação HAND. A opção de considerar todas as edificações não libera rotas ou destinos nessas áreas.",
    "1 edificação da base está dentro da área de interesse. Nenhuma edificação foi incluída na demanda deste cenário. Revise a área, a mancha e as lacunas de drenagem antes de concluir que não há pessoas expostas."])
    for (const l of ["en", "es"]) A.doesNotMatch(I.tr(t, l), /edificação|pessoas|não|dentro da|roxo/, l + ": " + I.tr(t, l));
});
