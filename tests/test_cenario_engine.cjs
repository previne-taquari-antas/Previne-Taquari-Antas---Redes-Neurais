const { test } = require("node:test");
const assert = require("node:assert/strict");
const E = require("../assets/js/cenario_engine.js"),
  T = require("../assets/js/cenario_terreno.js");
const f = (type, coordinates, properties = {}) => ({
    type: "Feature",
    geometry: { type, coordinates },
    properties,
  }),
  fc = (features) => ({ type: "FeatureCollection", features });
const base = () => ({
  roads: fc([
    f("LineString", [
      [0, 0],
      [0.004, 0],
    ]),
  ]),
  buildings: fc([
    f("Point", [0, 0], { pessoas: 3 }),
    f("Point", [0.001, 0], { pessoas: 3 }),
  ]),
  destinations: fc([
    f("Point", [0.004, 0], { nome: "Abrigo", tipo: "abrigo", capacidade: 3 }),
  ]),
});
const opts = {
  allBuildings: true,
  speed: 0.9,
  minutes: 20,
  margin: 0,
  mode: "manual",
  enforceCapacity: false,
  snapMax: 150,
  peoplePerBuilding: 3,
};
test("known capacity always enforced, households not split", () => {
  const r = E.plan(base(), opts);
  assert.equal(r.summary.assigned, 1);
  assert.equal(r.destinations[0].used, 3);
  assert.equal(r.summary.unassigned, 1);
  assert.equal(
    r.buildings.filter((b) => b.destination == null)[0].reason,
    "Sem capacidade disponível ou informada",
  );
});
test("occupancy subtracts from capacity", () => {
  const d = base();
  d.destinations.features[0].properties.ocupacao = 2;
  assert.equal(E.plan(d, opts).summary.assigned, 0);
});
test("unknown capacity is explicit; strict mode excludes it", () => {
  const d = base();
  delete d.destinations.features[0].properties.capacidade;
  assert.equal(E.plan(d, opts).summary.assigned, 2);
  assert.equal(
    E.plan(d, { ...opts, enforceCapacity: true }).summary.assigned,
    0,
  );
  assert.equal(E.plan(d, opts).destinations[0].capacity, null);
});
test("blocking the only road prevents routing across it including snap connectors", () => {
  const d = base();
  d.blocks = fc([
    f("LineString", [
      [0.002, -0.001],
      [0.002, 0.001],
    ]),
  ]);
  const r = E.plan(d, opts);
  assert.equal(r.summary.assigned, 0);
  assert(r.removed > 0);
});
test("collinear obstructions inside road segments are detected", () => {
  assert(
    E.hit(
      [0, 0],
      [1, 0],
      [
        f("LineString", [
          [0.2, 0],
          [0.4, 0],
        ]),
      ],
    ),
  );
});
test("crossing lines noded at grade; bridge crossing remains separated", () => {
  const roads = [
    f("LineString", [
      [-0.002, 0],
      [0.002, 0],
    ]),
    f("LineString", [
      [0, -0.002],
      [0, 0.002],
    ]),
  ];
  let g = E.graph(roads, {});
  assert(g.nodes.some((p) => Math.abs(p[0]) + Math.abs(p[1]) < 1e-10));
  roads[1].properties.bridge = "yes";
  g = E.graph(roads, {});
  const a = g.nodes.findIndex((p) => p[0] < -0.0019),
    b = g.nodes.findIndex((p) => p[1] > 0.0019),
    seen = new Set([a]);
  for (let change = true; change; ) {
    change = false;
    for (const [u, v] of g.edges)
      if (seen.has(u) !== seen.has(v)) {
        seen.add(u);
        seen.add(v);
        change = true;
      }
  }
  assert(!seen.has(b));
});
test("bridge connects at shared approach endpoints", () => {
  const d = base();
  d.roads = fc([
    f("LineString", [
      [0, 0],
      [0.002, 0],
    ]),
    f(
      "LineString",
      [
        [0.002, 0],
        [0.004, 0],
      ],
      { bridge: "yes" },
    ),
  ]);
  d.destinations.features[0].properties.capacidade = 20;
  assert.equal(E.plan(d, opts).summary.assigned, 2);
});
test("flood routing policy is explicit and safe destinations excluded", () => {
  const d = base();
  d.flood = fc([
    f("Polygon", [
      [
        [-0.001, -0.001],
        [0.0015, -0.001],
        [0.0015, 0.001],
        [-0.001, 0.001],
        [-0.001, -0.001],
      ],
    ]),
  ]);
  d.destinations.features[0].properties.capacidade = 20;
  assert.equal(E.plan(d, { ...opts, allBuildings: false }).summary.assigned, 2);
  assert.equal(
    E.plan(d, { ...opts, allBuildings: false, excludeFlood: true }).summary
      .assigned,
    0,
  );
  d.destinations.features[0].geometry.coordinates = [0.001, 0];
  assert.equal(E.plan(d, opts).rejected.length, 1);
});
test("holes in flood polygons are respected", () => {
  const g = f("Polygon", [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ],
    [
      [0.2, 0.2],
      [0.8, 0.2],
      [0.8, 0.8],
      [0.2, 0.8],
      [0.2, 0.2],
    ],
  ]).geometry;
  assert(E.inside([0.1, 0.1], g));
  assert(!E.inside([0.5, 0.5], g));
});
test("eligible areas restrict automatic candidates", () => {
  const d = base();
  d.eligible = fc([
    f("Polygon", [
      [
        [0.0025, -0.001],
        [0.005, -0.001],
        [0.005, 0.001],
        [0.0025, 0.001],
        [0.0025, -0.001],
      ],
    ]),
  ]);
  const r = E.plan(d, { ...opts, mode: "automatico" });
  assert(r.destinations.length > 0);
  assert(r.destinations.every((x) => x.p[0] >= 0.0025));
});
test("invalid coordinates and invalid capacity fail rather than using defaults", () => {
  assert.throws(
    () => E.validate(fc([f("Point", [500, 5])]), "buildings"),
    /WGS84/,
  );
  const d = base();
  d.destinations.features[0].properties.capacidade = -1;
  assert.throws(() => E.plan(d, opts), /Capacidade/);
});
test("route uses assigned tree and ends at chosen destination", () => {
  const r = E.plan(base(), opts),
    i = r.buildings.findIndex((b) => b.destination != null),
    p = E.route(r, i);
  assert.deepEqual(p[0], r.buildings[i].p);
  assert.deepEqual(p.at(-1), [0.004, 0]);
});
test("route leaves the flood and avoids re-entering it when a dry path fits the time", () => {
  const sq = (x0, x1, y0, y1) =>
    f("Polygon", [
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
        [x0, y0],
      ],
    ]);
  const x = {
    roads: fc([
      f("LineString", [
        [0, 0],
        [0.001, 0],
        [0.004, 0],
      ]),
      f("LineString", [
        [0.001, 0],
        [0.001, 0.001],
        [0.004, 0.001],
        [0.004, 0],
      ]),
    ]),
    buildings: fc([f("Point", [0, 0], { pessoas: 3 })]),
    destinations: fc([f("Point", [0.004, 0], { nome: "Alto" })]),
    // a casa está na mancha; uma faixa de mancha corta a rua reta mais adiante
    flood: fc([
      sq(-0.0005, 0.0005, -0.0005, 0.0005),
      sq(0.0015, 0.0025, -0.0005, 0.0005),
    ]),
  };
  const o = { ...opts, allBuildings: false, minutes: 20 };
  const r = E.plan(x, o);
  assert.equal(r.summary.assigned, 1);
  const pts = E.route(r, 0);
  assert(
    pts.some((p) => p[0] === 0.001 && p[1] === 0.001),
    "deveria contornar a faixa",
  );
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += E.distance(pts[i - 1], pts[i]);
  assert(Math.abs(len / 0.9 - r.buildings[0].seconds) < 1e-6, "tempo é o real");
  assert.equal(r.buildings[0].crossesFlood, true);
  assert.equal(r.buildings[0].reentersFlood, false);
  assert(r.buildings[0].wetMeters > 0);
  assert.equal(r.summary.crossing, 1);
  // sem tempo para contornar, usa a rua reta em vez de deixar a casa sem destino
  const r2 = E.plan(x, { ...o, minutes: 10 });
  assert.equal(r2.summary.assigned, 1);
  assert(!E.route(r2, 0).some((p) => p[1] === 0.001));
  // a rua reta sai da mancha e entra de novo na faixa: fica marcada
  assert.equal(r2.buildings[0].crossesFlood, true);
  assert.equal(r2.buildings[0].reentersFlood, true);
  assert.equal(r2.summary.crossing, 1);
  // floodPenalty 1 volta ao menor tempo
  const r3 = E.plan(x, { ...o, floodPenalty: 1 });
  assert(!E.route(r3, 0).some((p) => p[1] === 0.001));
});
test("each house goes to the cheapest chosen point, not the first one that reached it", () => {
  const x = {
    roads: fc([
      f("LineString", [
        [-0.006, 0],
        [0, 0],
        [0.006, 0],
      ]),
    ]),
    buildings: fc([
      f("Point", [-0.002, 0], { pessoas: 3 }),
      f("Point", [-0.001, 0], { pessoas: 3 }),
      f("Point", [0.002, 0], { pessoas: 3 }),
    ]),
    destinations: fc([
      f("Point", [-0.006, 0], { nome: "Oeste" }),
      f("Point", [0.006, 0], { nome: "Leste" }),
    ]),
  };
  const r = E.plan(x, { ...opts, minutes: 30 });
  assert.equal(r.summary.assigned, 3);
  const nome = (i) => r.destinations[r.buildings[i].destination].name;
  assert.equal(nome(0), "Oeste");
  assert.equal(nome(2), "Leste");
});
test("HAND uses contributing area, higher level increases extent; nodata rejected", () => {
  const w = 9,
    h = 9,
    z = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) z.push(Math.abs(x - 4) * 3 + (8 - y));
  const a = T.hand(z, w, h, 100, 300, 0, [0, 0, 1, 1]),
    b = T.hand(z, w, h, 100, 300, 10, [0, 0, 1, 1]);
  const area = (fc) =>
    fc.features.reduce((s, f) => {
      const r = f.geometry.coordinates[0];
      return s + (r[1][0] - r[0][0]) * (r[2][1] - r[1][1]);
    }, 0);
  assert(area(b) >= area(a));
  assert(b.features.length);
  z[0] = NaN;
  assert.throws(() => T.hand(z, w, h, 100, 300, 1, [0, 0, 1, 1]), /nodata/);
});

test("HAND: plano entre dois rios escoa para o rio mais perto, igual em todas as linhas", () => {
  // terraço plano (5 m) entre rio a oeste (0 m) e rio a leste (3 m), paredes de 10 m em cima e embaixo
  const w = 41,
    h = 11,
    z = [],
    rios = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const parede = y === 0 || y === h - 1;
      z.push(x === 0 ? 0 : x === w - 1 ? 3 : parede ? 10 : 5);
      rios.push(x === 0 || x === w - 1 ? 1 : 0);
    }
  // nível 3 m: o lado que escoa para o rio leste (2 m acima dele) inunda, o do rio oeste (5 m) não
  const r = T.hand(z, w, h, 100, 1e12, 3, [0, 0, w, h], rios);
  const molhada = new Set();
  for (const f of r.features) {
    const c = f.geometry.coordinates[0];
    for (let x = c[0][0]; x < c[1][0]; x++)
      molhada.add(Math.round(x) + "," + Math.round(h - c[2][1]));
  }
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++)
      assert.equal(molhada.has(x + "," + y), x >= 21, `célula ${x},${y}`);
});

test("near com índice responde igual a near em qualquer latitude e margem", () => {
  // gerador fixo (resultado repetível)
  let semente = 7;
  const sorteio = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  for (const lat of [0, -29.2, 51, 70]) {
    const fs = [];
    for (let k = 0; k < 60; k++) {
      const x = -51 + sorteio() * 0.02,
        y = lat + sorteio() * 0.02,
        w = 0.0001 + sorteio() * 0.001,
        h = 0.0001 + sorteio() * 0.001;
      fs.push(
        k % 7 === 0
          ? f("Point", [x, y])
          : f("Polygon", [
              [
                [x, y],
                [x + w, y],
                [x + w, y + h],
                [x, y + h],
                [x, y],
              ],
            ]),
      );
    }
    for (const margem of [0.01, 15, 100, 300]) {
      const perto = E.nearIndex(fs, margem);
      for (let k = 0; k < 400; k++) {
        const p = [
          -51 - 0.003 + sorteio() * 0.026,
          lat - 0.003 + sorteio() * 0.026,
        ];
        assert.equal(
          perto(p),
          E.near(p, fs, margem),
          `lat ${lat} margem ${margem} ponto ${p}`,
        );
      }
    }
  }
});

test("hit com índice responde igual a hit (polígonos, linhas e pontos de bloqueio)", () => {
  let semente = 11;
  const sorteio = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  for (const lat of [0, -29.2, 51, 70]) {
    const fs = [];
    for (let k = 0; k < 60; k++) {
      const x = -51 + sorteio() * 0.02,
        y = lat + sorteio() * 0.02,
        w = 0.0001 + sorteio() * 0.001,
        h = 0.0001 + sorteio() * 0.001;
      fs.push(
        k % 5 === 0
          ? f("Point", [x, y])
          : k % 5 === 1
            ? f("LineString", [
                [x, y],
                [x + w, y + h],
              ])
            : f("Polygon", [
                [
                  [x, y],
                  [x + w, y],
                  [x + w, y + h],
                  [x, y + h],
                  [x, y],
                ],
              ]),
      );
    }
    const cruza = E.hitIndex(fs);
    let sim = 0;
    for (let k = 0; k < 600; k++) {
      const a = [
          -51 - 0.002 + sorteio() * 0.024,
          lat - 0.002 + sorteio() * 0.024,
        ],
        // trechos curtos (rua comum) e alguns longos, que passam por várias células do índice
        L = k % 10 === 0 ? 0.01 : 0.0008,
        b = [a[0] + (sorteio() - 0.5) * L, a[1] + (sorteio() - 0.5) * L],
        esperado = E.hit(a, b, fs);
      if (esperado) sim++;
      assert.equal(cruza(a, b), esperado, `lat ${lat} trecho ${a} ${b}`);
    }
    assert(sim > 30 && sim < 570, `casos dos dois lados (${sim})`);
  }
  assert.equal(E.hitIndex([])([0, 0], [1, 1]), false);
});
