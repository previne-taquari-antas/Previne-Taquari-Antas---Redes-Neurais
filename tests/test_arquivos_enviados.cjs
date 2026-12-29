// Arquivos que uma prefeitura costuma ter: SIRGAS/UTM, planilha, GeoJSON com defeito de exportação, formato errado.
const test = require("node:test"), A = require("node:assert/strict");
const E = require("../assets/js/cenario_engine.js"), O = require("../assets/js/cenario_osm.js"), I = require("../assets/js/cenario_idiomas.js");
const X = -51.96, Y = -29.46, anel = (x = X, y = Y, a = 0.01) => [[x, y], [x + a, y], [x + a, y + a], [x, y + a], [x, y]];
const feat = (type, coordinates, properties = {}) => ({ type: "Feature", properties, geometry: { type, coordinates } });
const fc = (features, extra = {}) => ({ type: "FeatureCollection", ...extra, features }), area = fc([feat("Polygon", [anel()])]);
const crs = (n) => ({ crs: { type: "name", properties: { name: n } } });
const le = (conteudo, nome, kind = "aoi", caixa = null) => O.leArquivo(new File([typeof conteudo === "object" && !(conteudo instanceof Uint8Array) ? JSON.stringify(conteudo) : conteudo], nome), kind, { E, caixa, lerShape: () => { throw Error("shape"); } });
const perto = (a, b, m = 0.01) => A.ok(E.distance(a, b) < m, JSON.stringify([a, b]));

test("SIRGAS 2000 e UTM viram longitude e latitude", async () => {
  perto(O.conversorCRS("EPSG:32633")([500000, 0]), [15, 0]); perto(O.conversorCRS("EPSG:32722")([500000, 10000000]), [-51, 0]);
  perto(O.conversorCRS("EPSG:3857")([20037508.342789244 / 2, 0]), [90, 0]);
  const r = await le({ ...area, ...crs("urn:ogc:def:crs:EPSG::4674") }, "a.geojson"); A.deepEqual(r.data.features[0].geometry.coordinates, [anel()]);
  for (const n of ["EPSG:26715", "EPSG:4230", "EPSG:24877"]) await A.rejects(le({ ...area, ...crs(n) }, "a.geojson"), /não converte com segurança a referência/);
  // referência nacional: o ponto vai para a biblioteca de projeções com a definição da tabela, e os 7 fusos da Argentina saem de uma conta
  for (const [cod, def] of [[2154, /^\+proj=lcc .*\+lon_0=3 .*\+towgs84=0,0,0 /], [27700, /^\+proj=tmerc .*\+ellps=airy \+towgs84=446\.448,/], [5347, /^\+proj=tmerc \+lat_0=-90 \+lon_0=-60 \+x_0=5500000 /], [22172, /\+lon_0=-69 \+x_0=2500000 /]]) {
    let prj = null; const c = { ...fc([feat("Point", [700000, 6600000])]), ...crs("urn:ogc:def:crs:EPSG::" + cod) };
    const r = await O.leArquivo(new File([JSON.stringify(c)], "a.geojson"), "buildings", { E, lerShape: async (u) => { prj = new TextDecoder().decode(u).match(/\+proj=[^\0]*?\+no_defs/)[0]; return fc([feat("MultiPoint", [[X, Y]])]); } });
    A.match(prj, def); A.deepEqual([r.data.features[0].geometry.coordinates, r.data.crs], [[X, Y], undefined]);
  }
  // a biblioteca devolve um ponto só fora da lista; e o desenho pode vir na raiz do arquivo, sem Feature
  const n = crs("urn:ogc:def:crs:EPSG::2154"), m = [700000, 6600000], volta = (g) => async () => fc([g]),
    abre = (d, g) => O.leArquivo(new File([JSON.stringify(d)], "a.geojson"), "destinations", { E, lerShape: volta(g) }).then((r) => r.data.features.map((f) => f.geometry.coordinates));
  const um = feat("Point", [X, Y]), dois = feat("MultiPoint", [[X, Y], [X + 0.001, Y]]);
  A.deepEqual(await abre({ ...fc([feat("Point", m)]), ...n }, um), [[X, Y]]);
  A.deepEqual(await abre({ type: "Point", coordinates: m, ...n }, um), [[X, Y]]);
  A.deepEqual(await abre({ type: "MultiPoint", coordinates: [m, m], ...n }, dois), dois.geometry.coordinates);
  A.deepEqual(await abre({ type: "GeometryCollection", geometries: [{ type: "Point", coordinates: m }, { type: "Point", coordinates: m }], ...n }, dois), dois.geometry.coordinates);
  await A.rejects(abre({ type: "Feature", properties: {}, geometry: null, ...n }, um), /Camada vazia/);
});

test("item sem atributos é aceito em todas as camadas; arquivo sem itens diz que não é um mapa", async () => {
  for (const k of ["aoi", "roads", "buildings", "flood", "destinations"]) {
    const f = k === "roads" ? feat("LineString", [[X, Y], [X + 0.001, Y]]) : k === "destinations" ? feat("Point", [X, Y]) : feat("Polygon", [anel()]);
    for (const extra of [{ properties: null }, { properties: undefined }]) A.equal((await le(fc([{ ...f, ...extra }]), "a.geojson", k)).data.features.length, 1, k);
    for (const c of [{}, crs("urn:ogc:def:crs:EPSG::2154")]) for (const features of [undefined, null, [null]])
      await A.rejects(O.leArquivo(new File([JSON.stringify({ type: "FeatureCollection", features, ...c })], "a.geojson"), k, { E, lerShape: async () => fc([]) }), /não tem um mapa em GeoJSON/, k);
  }
});

test("defeitos de exportação são arrumados e o que sobra é contado", async () => {
  const a = anel();
  for (const g of [[a.slice(0, 4)], [[a[0], a[1], a[1], ...a.slice(2)]]]) A.deepEqual((await le(fc([feat("Polygon", g)]), "a.json")).data.features[0].geometry.coordinates, [a]);
  const r = await le(fc([area.features[0], feat("Point", [X, Y]), { type: "Feature", properties: {}, geometry: null }]), "a.json");
  A.deepEqual([r.data.features.length, r.fora, r.vazias], [1, 1, 1]);
  A.equal((await le(fc([feat("LineString", a)]), "a.json")).data.features[0].geometry.type, "Polygon");
  A.equal((await le(fc([feat("MultiPoint", [[X, Y], [X + 0.001, Y]], { nome: "x" })]), "a.json", "destinations")).data.features.length, 2);
  A.equal((await le("\ufeff" + JSON.stringify(area), "a.json")).data.features.length, 1);
  A.equal((await le(area.features.concat(area.features).map((f) => JSON.stringify(f)).join("\n"), "a.geojson")).data.features.length, 2);
});

test("mancha feita de imagem: contorno que encosta em si mesmo ou no próprio furo é separado sem mudar a área; o que se cruza continua recusado", async () => {
  const p = (l) => l.map(([x, y]) => [X + x / 1000, Y + y / 1000]), an = (r) => { let s = 0; for (let i = 1; i < r.length; i++) s += (r[i - 1][0] - X) * (r[i][1] - Y) - (r[i][0] - X) * (r[i - 1][1] - Y); return Math.abs(s / 2) * 1e6; };
  const abre = async (c) => { const r = (await le(fc([feat("Polygon", c), feat("Polygon", [anel(X + 0.05, Y, 0.001)])]), "mancha.geojson")).data.features[0].geometry, ps = r.type === "Polygon" ? [r.coordinates] : r.coordinates;
    return [ps.length, ps.reduce((n, q) => n + q.length - 1, 0), +ps.reduce((s, q) => s + an(q[0]) - q.slice(1).reduce((t, h) => t + an(h), 0), 0).toFixed(6)]; };
  // dois quadros ligados só pela ponta
  A.deepEqual(await abre([p([[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [1, 2], [1, 1], [0, 1], [0, 0]])]), [2, 0, 2]);
  // volta que se fecha numa ponta e cerca um furo
  A.deepEqual(await abre([p([[0, 0], [3, 0], [3, 3], [1, 3], [1, 2], [2, 2], [2, 1], [1, 1], [1, 2], [0, 2], [0, 0]])]), [1, 1, 7]);
  // furo que encosta no contorno em duas pontas parte a área em duas
  A.deepEqual(await abre([p([[0, 0], [4, 0], [4, 2], [4, 4], [0, 4], [0, 2], [0, 0]]), p([[0, 2], [2, 1], [4, 2], [2, 3], [0, 2]])]), [2, 0, 12]);
  // vai e volta pelo mesmo caminho não tem área
  A.deepEqual(await abre([p([[0, 0], [2, 0], [2, 2], [3, 3], [2, 2], [0, 2], [0, 0]])]), [1, 0, 4]);
  // imagem grande num desenho só: 6.400 furos e um encontro de ponta, sem travar a página
  const furos = Array.from({ length: 6400 }, (_, k) => { const x = 0.1 + (k % 80) / 10, y = 0.1 + Math.floor(k / 80) / 10; return p([[x, y], [x, y + 0.05], [x + 0.05, y + 0.05], [x + 0.05, y], [x, y]]); }), t0 = Date.now();
  A.deepEqual(await abre([p([[0, 0], [9, 0], [9, 9], [10, 9], [10, 10], [9, 10], [9, 9], [0, 9], [0, 0]]), ...furos]), [2, 6400, 66]);
  A(Date.now() - t0 < 8000, "levou " + (Date.now() - t0) + " ms");
  for (const ruim of [[p([[0, 0], [2, 2], [2, 0], [0, 2], [0, 0]])], [p([[0, 0], [1, 1], [2, 2.5], [2, 0], [1, 1], [0, 2], [0, 0]])]]) await A.rejects(abre(ruim), /Confira o item 1 do arquivo/);
});

test("um contorno defeituoso não derruba a base de edificações; na mancha é recusado com o número", async () => {
  const laco = [[X, Y], [X + 1e-4, Y + 1e-4], [X + 1e-4, Y], [X, Y + 1e-4], [X, Y]], dados = fc([feat("Polygon", [anel(X, Y, 1e-4)], { pessoas: 2 }), feat("Polygon", [laco], { pessoas: 5 })]);
  const r = await le(dados, "casas.json", "buildings"); A.equal(r.pontos, 1); A.equal(r.data.features[1].geometry.type, "Point"); A.equal(r.data.features[1].properties.pessoas, 5);
  perto(r.data.features[1].geometry.coordinates, [X + 5e-5, Y + 5e-5], 5);
  await A.rejects(le(dados, "mancha.json", "flood"), /auto-interseção.*Confira o item 2 do arquivo/);
});

test("planilha CSV com vírgula decimal, aspas, graus e colunas em outra língua", async () => {
  const r = await le('\ufeffsep=;\r\nNome;Latitude;Longitude;Capacidade\r\n"Ginásio; bloco ""A""";-29,46;-51,96;200\r\nEscola;29°27\'36" S;51°57\'36" O;\r\nSem lugar;;;10\r\n', "p.csv", "destinations");
  A.equal(r.semCoordenada, 1); A.equal(r.data.features.length, 2); A.equal(r.data.features[0].properties.nome, 'Ginásio; bloco "A"'); A.equal(Number(r.data.features[0].properties.capacidade), 200);
  for (const f of r.data.features) perto(f.geometry.coordinates, [X, Y]);
  const en = await le("name,lat,lon,people\nA,-29.46,-51.96,4", "p.csv", "buildings"); A.equal(Number(en.data.features[0].properties.pessoas), 4);
  await A.rejects(le("a;b\n1;2", "p.csv", "destinations"), /coluna latitude/); await A.rejects(le("lat;lon\n1;2", "p.csv", "roads"), /só serve para pontos/);
});

test("formato errado explica o que fazer, nas três línguas", async () => {
  const utm = fc([feat("Polygon", [[[406922, 6740509], [407922, 6740509], [407922, 6741509], [406922, 6740509]]])]), japao = fc([feat("Point", [35.6, 139.7])]);
  for (const [c, n, k, re] of [["", "a.json", "aoi", /vazio/], ["{\"type\":", "a.geojson", "aoi", /incompleto/], ["oi", "a.json", "aoi", /Não reconheci/], ["Rar!", "a.rar", "aoi", /não RAR nem 7z/], ["<qgis/>", "projeto.qgs", "aoi", /projeto ou o estilo/], ["!table", "ruas.tab", "roads", /MapInfo/], ["PAR1xxxxPAR1", "casas.parquet", "buildings", /arquivo Parquet está incompleto/],
    ["x", "a.shp", "aoi", /vários arquivos/], ["SQLite format 3\0", "a.gpkg", "aoi", /GeoPackage/], ["AC1032", "a.dwg", "aoi", /CAD/], ["  0\nSECTION", "a.dxf", "aoi", /CAD não diz/], ["AutoCAD Binary DXF\r\n\x1a\0", "a.dxf", "aoi", /tipo binário/], [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), "a.xls", "destinations", /Excel/], [new Uint8Array([0x50, 0x4b, 3, 4]), "a.xlsx", "aoi", /compactado está incompleto/], [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), "a.xlsx", "destinations", /tem senha/], [new Uint8Array([0x50, 0x4b, 3, 4]), "a.kmz", "aoi", /compactado está incompleto/],
    [utm, "a.json", "aoi", /metros \(UTM\)/], [japao, "a.json", "destinations", /trocadas/], [japao, "a.json", "roads", /não tem linhas/]]) {
    let msg = ""; await le(c, n, k).catch((e) => (msg = e.message)); A.match(msg, re);
    for (const l of ["en", "es"]) A.doesNotMatch(I.tr(msg, l), /arquivo|não|planilha|coordenadas parecem/i, l + ": " + I.tr(msg, l));
  }
});

test("arquivo danificado recebe recado que a pessoa entende, nas três línguas", async () => {
  const rua = [[X, Y], [X + 0.01, Y]], boa = feat("LineString", rua), aviso = console.warn; let msg;
  const recusa = async (p, re) => { msg = ""; await p.catch((e) => (msg = e.message)); A.match(msg, re); for (const l of ["en", "es"]) A.doesNotMatch(I.tr(msg, l), /arquivo |item do|estrutura|danificado|memória/i, l + ": " + I.tr(msg, l)); };
  await recusa(le(fc([boa, feat("LineString", [[X, Y], [X, null]])]), "r.json", "roads"), /^O item 2 do arquivo tem coordenada que não é longitude e latitude em graus \(WGS84\)\. Corrija/);
  await recusa(le(fc([feat("LineString", [[X, Y], [X, 1e5]])]), "r.json", "roads"), /^O item 1 do arquivo tem coordenada/);
  await recusa(le(fc([area.features[0], feat("Polygon", [null])]), "m.json", "flood"), /item 2 do arquivo/);
  // o leitor de Shapefile falha com erro do programa: a pessoa recebe o recado e o original fica no console
  const vistos = []; console.warn = (e) => vistos.push(e.message);
  try {
    for (const [erro, re] of [[new RangeError("Offset is outside the bounds of the DataView"), /^O arquivo está incompleto ou danificado\. Baixe ou exporte de novo/], [new RangeError("Array buffer allocation failed"), /^Faltou memória para abrir este arquivo/]])
      await recusa(O.leArquivo(new File([zip([["ruas.shp", Buffer.alloc(120)], ["ruas.dbf", Buffer.alloc(40)], ["ruas.prj", "x"]])], "ruas.zip"), "roads", { E, lerShape: () => { throw erro; } }), re);
  } finally { console.warn = aviso; }
  A.ok(vistos.length === 2, JSON.stringify(vistos));
  // Shapefile ou tabela cortados no meio: o cabeçalho diz o tamanho, e a página recusa em vez de ler só um pedaço
  const shp = Buffer.alloc(156); shp.writeInt32BE(9994, 0); shp.writeInt32BE(78, 24);
  const dbf = Buffer.alloc(33 + 32 + 2 * 11, 32); dbf.fill(0, 0, 65); dbf[0] = 3; dbf.writeUInt32LE(2, 4); dbf.writeUInt16LE(65, 8); dbf.writeUInt16LE(11, 10); dbf.write("NOME", 32); dbf[43] = 67; dbf[48] = 10; dbf[64] = 13;
  const manda = (a, b) => O.leArquivo(new File([zip([["casas.shp", a], ["casas.dbf", b], ["casas.prj", "x"]])], "casas.zip"), "buildings", { E, lerShape: async () => fc([feat("Point", [X, Y]), feat("Point", [X, Y + 0.001])]) });
  A.equal((await manda(shp, dbf)).data.features.length, 2);
  const parte = Buffer.from(dbf); parte.writeUInt32LE(362007, 4); A.equal((await manda(shp, parte)).data.features.length, 2); // portal de Paris: exporta uma parte e escreve o total da cidade
  const volume = Buffer.from(shp); volume.writeInt32LE(31, 32); await recusa(manda(volume, dbf), /^Este Shapefile guarda volumes em 3D/);
  // arquivo que mudou no disco ou que está só na nuvem: o navegador recusa a leitura
  const sumiu = { name: "a.geojson", size: 9, arrayBuffer: async () => { throw new DOMException("The requested file could not be read", "NotReadableError"); } };
  await recusa(O.leArquivo(sumiu, "roads", { E }), /^O navegador não conseguiu abrir o arquivo/); await recusa(O.umArquivo([{ ...sumiu, name: "a.shp" }, { ...sumiu, name: "a.dbf" }, { ...sumiu, name: "a.prj" }]), /^O navegador não conseguiu abrir o arquivo/);
  const menos = Buffer.from(dbf.subarray(0, 76)); menos.writeUInt32LE(1, 4); // tabela inteira, com uma linha para dois desenhos
  for (const [x, y] of [[shp.subarray(0, 130), dbf], [shp, dbf.subarray(0, 80)], [shp, dbf.subarray(0, 16)], [shp, Buffer.alloc(0)], [shp, menos], [shp.subarray(0, 60), dbf]]) await recusa(manda(x, y), /^O arquivo está incompleto ou danificado/);
});

test("andar, ponte e túnel do arquivo são mantidos; nome de camada e hierarquia da via não viram altura", async () => {
  const nivel = async (kind, ...ps) => (await le(fc(ps.map((p, i) => kind === "roads" ? feat("LineString", [[X, Y + i * 0.001], [X + 0.004, Y + i * 0.001]], { highway: "residential", ...p }) : feat("Point", [X, Y + i * 0.001], p))), "r.json", kind))
    .data.features.map(({ properties: p }) => [p.layer, p.level, p.bridge]), nada = [undefined, undefined, undefined];
  A.deepEqual(await nivel("roads", { LAYER: "RUAS", LEVEL: "LOCAL" }, { LAYER: "0", LEVEL: 0 }), [nada, ["0", 0, undefined]]); // desenho do CAD
  A.deepEqual(await nivel("roads", { LEVEL: 1 }, { LEVEL: 4 }, { LEVEL: 4, BRIDGE: "F" }, { LEVEL: 2, BRIDGE: "T" }), [nada, nada, [undefined, undefined, "no"], [undefined, undefined, "t"]]); // nenhuma rua no chão: é a hierarquia
  // rede com andares, passarelas e exportação do OpenStreetMap ficam como vieram
  A.deepEqual(await nivel("roads", { level: 0 }, { level: 1 }, { level: 2 }), [0, 1, 2].map((v) => [undefined, v, undefined]));
  A.deepEqual(await nivel("roads", { layer: 1, bridge: "yes" }, { layer: 2, bridge: "yes" }), [[1, undefined, "yes"], [2, undefined, "yes"]]);
  A.deepEqual(await nivel("roads", { "@id": "way/1", level: 1 }, { "@id": "way/2", level: 2 }), [[undefined, 1, undefined], [undefined, 2, undefined]]);
  A.deepEqual(await nivel("destinations", { LAYER: "ESCOLAS", LEVEL: "Elementary" }, { level: "" }, { LEVEL: 2 }, { bridge: "yes", layer: 1 }), [nada, nada, [undefined, 2, undefined], [1, undefined, "yes"]]);
});

test("prédios com muitos pátios e mancha com muitas ilhas não esgotam o limite da camada", () => {
  const q = (x, y, a) => [[x, y], [x + a, y], [x + a, y + a], [x, y + a], [x, y]], grade = (x, y, n, u) => { const r = [q(x, y, (2 * n + 1) * u)]; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) r.push(q(x + (2 * i + 1) * u, y + (2 * j + 1) * u, u)); return r; };
  // 60 prédios com 100 pátios: antes "Polígono muito complexo" (visto em Trebaseleghe, Itália)
  const casas = fc(Array.from({ length: 60 }, (_, k) => feat("Polygon", grade(X + k * 0.001, Y, 10, 1e-5)))); A.equal(E.validate(casas, "buildings").features.length, 60);
  A.equal(E.validate(fc([feat("Polygon", grade(X, Y, 30, 1e-4))]), "flood").features[0].geometry.coordinates.length, 901);
  const ruim = grade(X, Y, 10, 1e-4); ruim.push(q(X + 1.5e-4, Y + 1.5e-4, 1e-4)); // pátio por cima de outro continua recusado
  A.throws(() => E.validate(fc([feat("Polygon", ruim)]), "flood"), /Furos sobrepostos/);
});

test("referências oficiais de outros países são lidas; as antigas e as projeções não conferidas, recusadas", async () => {
  perto(O.conversorCRS("EPSG:28356")([333510.6501, 6250800.2413]), [151.2, -33.87]); perto(O.conversorCRS("EPSG:26918")([584482.3523, 4505935.8693]), [-74, 40.7]);
  A.deepEqual(O.conversorCRS("EPSG:7844")([151.2, -33.87]), [151.2, -33.87]);
  const prj = (datum, projecao = "Transverse_Mercator") => `PROJCS["x",GEOGCS["y",DATUM["${datum}",SPHEROID["GRS_1980",6378137,298.257222101]]],PROJECTION["${projecao}"],UNIT["Meter",1]]`;
  for (const d of ["D_North_American_1983", "NAD83_National_Spatial_Reference_System_2011", "D_RGF_1993", "D_SWEREF99", "D_GDA_1994", "GDA2020", "D_NZGD_2000", "D_JGD_2011", "D_Korea_Geodetic_Datum_2002",
    "D_China_2000", "D_MAGNA", "D_POSGAR_2007", "D_Mexico_ITRF2008", "D_Hartebeesthoek_1994", "D_Datum_Geodesi_Nasional_1995", "ETRF2000_Poland", "EUREF-FIN", "D_SIRGAS_2000", "WGS_1984"]) A.equal(O.shapeDatum(prj(d)).datum, d);
  for (const d of ["D_South_American_1969", "D_Corrego_Alegre", "D_European_1950", "D_Amersfoort", "D_Belge_1972", "D_OSGB_1936", "D_North_American_1927", "D_NZGD_1949", "D_Tokyo", "Macao_1920", "D_Beijing_1954", "D_Bogota"])
    A.throws(() => O.shapeDatum(prj(d)), /Datum local/, d);
  A.throws(() => O.shapeDatum(prj("D_WGS_1984", "Equidistant_Cylindrical")), /não lê a projeção/);
  for (const l of ["en", "es"]) A.doesNotMatch(I.tr("A página não lê a projeção deste Shapefile. No QGIS, exporte de novo em EPSG:4326 e envie outra vez. A base carregada foi mantida.", l), /não|página não/);
});

test("relevo em UTM vira grade em graus no mesmo lugar e com as mesmas cotas", () => {
  for (const [c, lon, lat] of [[31982, -51.87, -29.165], [31974, -60.67, 2.82], [26913, -105.27, 40.01], [28356, 151.2, -33.87], [3067, 22.27, 60.45], [3006, 20.26, 63.83], [32717, -78.5, -0.2], [3857, 2.35, 48.85]]) {
    const ref = O.referenciaRaster({ GTModelTypeGeoKey: 1, GeographicTypeGeoKey: 4326, ProjectedCSTypeGeoKey: c }), m = ref.ida([lon, lat]);
    perto(ref.volta(m), [lon, lat], 0.002); perto(O.conversorCRS("EPSG:" + c)(m), [lon, lat], 0.002);
    // rampa em graus gravada na grade em metros: a cota de cada célula convertida confere com a do lugar
    const n = 120, r = 10, bbox = [m[0] - n * r / 2, m[1] - n * r / 2, m[0] + n * r / 2, m[1] + n * r / 2], cota = ([x, y]) => 100 + 3000 * (x - lon) + 2000 * (y - lat), values = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) values.push(x < 3 && y < 3 ? NaN : cota(ref.volta([bbox[0] + (x + 0.5) * r, bbox[3] - (y + 0.5) * r])));
    const d = 0.002, g = O.reprojetaGrade({ values, width: n, height: n, bbox }, ref, [lon - d, lat - d, lon + d, lat + d]), [w, s, e, no] = g.bbox;
    perto([w, s], [lon - d, lat - d]); perto([e, no], [lon + d, lat + d]);
    g.values.forEach((v, i) => A.ok(Math.abs(v - cota([w + (i % g.width + 0.5) / g.width * (e - w), no - (Math.floor(i / g.width) + 0.5) / g.height * (no - s)])) < 0.05, c + " " + v));
    const tudo = O.reprojetaGrade({ values, width: n, height: n, bbox }, ref, null); // sem recorte: o arquivo inteiro, com o canto sem cota preservado
    A.ok(tudo.values.some(Number.isNaN)); A.ok(tudo.values.filter(Number.isFinite).length > 0.9 * n * n);
  }
  A.deepEqual(O.referenciaRaster({ GeographicTypeGeoKey: 4674 }), { graus: true });
  for (const k of [{ ProjectedCSTypeGeoKey: 26715 }, { ProjectedCSTypeGeoKey: 32767 }, { GeographicTypeGeoKey: 4230 }, {}]) A.equal(O.referenciaRaster(k), null);
});

test("sem casa na mancha e com trecho sem avaliação, a página diz quantas avaliou, nas três línguas", () => {
  const fs = require("node:fs"), fonte = fs.readFileSync(require.resolve("../assets/js/cenario_municipal.js"), "utf8"), i = fonte.indexOf("  function motivoSemDemanda(");
  const motivo = new Function("LOC", fonte.slice(i, fonte.indexOf("  const semPonto =", i)) + "return motivoSemDemanda;")(() => "pt-BR");
  for (const [s, re] of [[{ inAreaBuildings: 1022, indeterminateBuildings: 1 }, /1\.021 edificações foram avaliadas.*Outra, em roxo/], [{ inAreaBuildings: 6118, indeterminateBuildings: 224 }, /5\.894 edificações.*Outras 224/],
    [{ inAreaBuildings: 18, indeterminateBuildings: 0 }, /18 edificações.*em cinza/], [{ inAreaBuildings: 24, indeterminateBuildings: 24 }, /não encontrou um rio/], [{ inAreaBuildings: 24, indeterminateBuildings: 0, floodCoverageLegacy: true }, /não encontrou um rio/]]) {
    const t = motivo(s); A.match(t, re); A.match(t, /^Demanda não determinada/);
    for (const l of ["en", "es"]) A.doesNotMatch(I.tr(t, l), /não|edificações|avaliad|trecho|Marque uma/, l + ": " + I.tr(t, l));
  }
});

test("arquivo do município inteiro: com a área marcada, entra só a parte dela", async () => {
  const pontos = (n, passo) => fc(Array.from({ length: n }, (_, i) => feat("Point", [X + (i % 300) * passo, Y + Math.floor(i / 300) * passo], { i }))), caixa = [X - 0.001, Y - 0.001, X + 0.00305, Y + 0.00305];
  const ler = (d, c, kind = "buildings") => O.leArquivo(new File([JSON.stringify(d)], "m.geojson"), kind, { E, caixa: c, lerShape: null });
  const grande = await ler(pontos(61000, 1e-3), caixa); A.equal(grande.data.features.length, 16); A.equal(grande.longe, 61000 - 16); A.ok(grande.data.features.every(f => f.properties.i % 300 < 4));
  const pequeno = await ler(pontos(900, 1e-3), caixa); A.equal(pequeno.data.features.length, 900); A.equal(pequeno.longe, 0); // camada comum entra completa
  await A.rejects(ler(pontos(61000, 1e-3), [10, 10, 11, 11]), /Nenhum item do arquivo fica na área marcada/);
  const trocado = pontos(61000, 1e-3); for (const f of trocado.features) f.geometry.coordinates = [35, 139]; await A.rejects(ler(trocado, caixa), /trocadas/);
  const pesado = (tamanho) => ({ name: "m.geojson", size: tamanho, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(pontos(900, 1e-3))).buffer });
  await A.rejects(O.leArquivo(pesado(30 * 1048576), "buildings", { E }), /Marque primeiro a área/); await A.rejects(O.leArquivo(pesado(30 * 1048576), "aoi", { E, caixa }), /excede 25 MB/);
  await A.rejects(O.leArquivo(pesado(151 * 1048576), "buildings", { E, caixa }), /mais de 150 MB/); A.equal((await O.leArquivo(pesado(30 * 1048576), "buildings", { E, caixa })).data.features.length, 12);
  for (const t of ["O arquivo é grande: só a parte da área marcada foi lida. 224.649 itens de longe ficaram de fora. Se mudar a área, importe o arquivo de novo.", "O arquivo tem mais de 25 MB. Marque primeiro a área de interesse: com ela, a página lê só a parte que interessa, de arquivos de até 150 MB.",
    "O arquivo tem mais de 150 MB. No QGIS, recorte a camada pela região que interessa e envie o arquivo menor.", "Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município."])
    for (const l of ["en", "es"]) A.doesNotMatch(I.tr(t, l), /não|arquivo|longe|Marque primeiro a|marcada foi/, l + ": " + I.tr(t, l));
});

test("mancha própria com muitos polígonos: cada casa recebe a mesma classe que a conta polígono por polígono", () => {
  let k = 7; const sorte = () => (k = (k * 16807) % 2147483647) / 2147483647, caixinha = (x, y, a) => feat("Polygon", [anel(x, y, a), anel(x + a * 0.3, y + a * 0.3, a * 0.3).reverse()]);
  const mancha = fc(Array.from({ length: 300 }, () => caixinha(X + sorte() * 0.02, Y + sorte() * 0.02, 0.0003 + sorte() * 0.001))), casas = fc(Array.from({ length: 1500 }, (_, i) => feat("Point", i % 10 ? [X + sorte() * 0.021, Y + sorte() * 0.021] : mancha.features[i % 300].geometry.coordinates[0][i % 4].slice())));
  const r = E.plan({ aoi: area2(), roads: fc([feat("LineString", [[X, Y], [X + 0.021, Y + 0.021]], { highway: "residential" })]), buildings: casas, flood: mancha }, { minutes: 15, speed: 1.2, peoplePerBuilding: 3, margin: 10, mode: "automatico", allBuildings: true, roadTypes: "residential" });
  let molhadas = 0; r.buildings.forEach((b, i) => { const certo = mancha.features.some(f => E.inside(b.p, f.geometry)) ? "wet" : "dry"; A.equal(b.floodClass, certo, String(i)); molhadas += certo === "wet"; }); A.ok(molhadas > 100 && molhadas < 1400);
  function area2() { return fc([feat("Polygon", [anel(X - 0.001, Y - 0.001, 0.024)])]); }
});

test("GeoPackage: lê a camada certa pelo nome, converte de UTM e avisa o que deixou de fora", async () => {
  const b = new Uint8Array(require("node:zlib").gunzipSync(require("node:fs").readFileSync(require("node:path").join(__dirname, "fixtures/municipio.gpkg.gz"))));
  const ruas = await le(b, "municipio.gpkg", "roads");
  A.equal(ruas.data.features.length, 40); perto(ruas.data.features[3].geometry.coordinates[1], [X + 0.01, Y + 0.003]);
  A.match(ruas.data.features[3].properties.name, /^Rua 3 é longa x{300}$/); // nome maior que a página do arquivo
  A.deepEqual(ruas.camadas.lidas, ["Eixo de logradouros"]); A.ok(ruas.camadas.deixadas.includes("rios_principais"));
  const area = await le(b, "municipio.gpkg"); A.equal(area.data.features.length, 1); perto(area.data.features[0].geometry.coordinates[0][0], [X, Y]);
  const casas = await le(b, "municipio.gpkg", "buildings"); A.equal(casas.data.features.length, 1); A.equal(casas.data.features[0].geometry.type, "MultiPolygon");
  await A.rejects(le(b.slice(0, 40000), "cortado.gpkg", "roads"), /GeoPackage está incompleto/);
});

test("tabela com coluna de geometria, TopoJSON e JSON do ArcGIS", async () => {
  const csv = await le(`name;geom\nRua "A";LINESTRING (${X} ${Y}, ${X + 0.01} ${Y})\nB;SRID=4326;`.replace(/\nB.*/, `\nB;"LINESTRING Z (${X} ${Y} 5, ${X} ${Y + 0.01} 5)"`), "ruas.csv", "roads");
  A.equal(csv.data.features.length, 2); A.deepEqual(csv.data.features[1].geometry.coordinates.map((c) => c.slice(0, 2)), [[X, Y], [X, Y + 0.01]]); A.equal(csv.data.features[1].properties.name, "B");
  const topo = await le({ type: "Topology", transform: { scale: [1e-6, 1e-6], translate: [X, Y] }, arcs: [[[0, 0], [10000, 0], [0, 10000]], [[0, 0], [0, 10000], [10000, 0]]], objects: { a: { type: "Polygon", arcs: [[0, -2]] } } }, "a.topojson");
  A.equal(topo.data.features[0].geometry.coordinates[0].length, 5); perto(topo.data.features[0].geometry.coordinates[0][2], [X + 0.01, Y + 0.01]);
  const fora = anel().reverse(), furo = anel(X + 0.002, Y + 0.002, 0.001);
  const esri = await le({ geometryType: "esriGeometryPolygon", spatialReference: { wkid: 4326 }, features: [{ attributes: { a: 1 }, geometry: { rings: [fora, furo] } }] }, "a.json");
  A.equal(esri.data.features[0].geometry.type, "Polygon"); A.equal(esri.data.features[0].geometry.coordinates.length, 2);
});

test("partes soltas do Shapefile viram um arquivo só", async () => {
  const f = (n, t = "x") => new File([t], n), z = await O.umArquivo([f("a.shp"), f("a.dbf"), f("a.prj")]);
  A.deepEqual([...new Uint8Array(await z.arrayBuffer()).slice(0, 4)], [0x50, 0x4b, 3, 4]);
  const so = f("a.geojson"); A.equal(await O.umArquivo([so]), so);
});

test("referência que a página não converte é recusada; camadas com outro nome ficam de fora", async () => {
  for (const g of ["SRID=4267;POINT (-74 40)", "0101000020AB100000" + "00".repeat(16)]) await A.rejects(le(`nome;geom\na;"${g}"`, "a.csv", "destinations"), /não converte com segurança/);
  const v = await le(`geom;name\nPOINT EMPTY;vazio\nPOINT (${X} ${Y});certo`, "a.csv", "destinations"); A.equal(v.data.features.length, 1); A.equal(v.semCoordenada, 1);
  const q = (a, horario) => { const r = [[a, a], [a, 1 - a], [1 - a, 1 - a], [1 - a, a], [a, a]].map(([x, y]) => [X + x / 100, Y + y / 100]); return horario ? r : r.reverse(); };
  const ilha = await le({ geometryType: "esriGeometryPolygon", spatialReference: { wkid: 4326 }, features: [{ attributes: {}, geometry: { rings: [q(0, true), q(0.1, false), q(0.2, true), q(0.3, false)] } }] }, "a.json", "flood");
  A.deepEqual(ilha.data.features[0].geometry.coordinates.map((p) => p.length), [2, 2]);
  const linha = (y) => [[X, y], [X + 0.01, y]], topo = { type: "Topology", arcs: [linha(Y), linha(Y + 0.001)], objects: { ruas: { type: "LineString", arcs: [0] }, rios: { type: "LineString", arcs: [1] } } };
  const t = await le(topo, "a.topojson", "roads"); A.equal(t.data.features.length, 1); A.deepEqual(t.camadas, { lidas: ["ruas"], deixadas: ["rios"] });
});

// ZIP sem compressão, com os nomes e conteúdos dados
const zip = (arqs) => {
  const l = [], d = []; let at = 0;
  for (const [nome, t] of arqs) {
    const n = Buffer.from(nome), c = Buffer.from(typeof t === "string" || Buffer.isBuffer(t) ? t : JSON.stringify(t)), h = Buffer.alloc(30), k = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt32LE(c.length, 18); h.writeUInt32LE(c.length, 22); h.writeUInt16LE(n.length, 26);
    k.writeUInt32LE(0x02014b50); h.copy(k, 6, 4, 30); k.writeUInt32LE(at, 42); l.push(h, n, c); d.push(k, n); at += 30 + n.length + c.length;
  }
  const z = Buffer.concat(d), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(arqs.length, 8); e.writeUInt16LE(arqs.length, 10); e.writeUInt32LE(z.length, 12); e.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...l, z, e]));
};
const um = async (props, kind = "buildings", g = ["Point", [X, Y]]) => (await le(fc([feat(...g, props)]), "a.geojson", kind)).data.features[0].properties;

test("cadastro de edificações: moradores, domicílios e andares com o nome de coluna de cada base", async () => {
  for (const [p, q] of [[{ N_MORADORES: "4" }, { pessoas: 4 }], [{ "Nº de moradores": 7 }, { pessoas: 7 }], [{ "Qtde. Pessoas": 2 }, { pessoas: 2 }], [{ Pessoas: "", "População": 5 }, { pessoas: 5 }], [{ TOTAL_DOMICILIOS: 3 }, { moradias: 3 }],
    [{ NUM_PAV: "8" }, { "building:levels": 8 }], [{ NB_LOGTS: 12, NB_ETAGES: 3 }, { moradias: 12, "building:levels": 3 }], [{ numberOfDwellings: 2, numberOfFloorsAboveGround: 5 }, { moradias: 2, "building:levels": 5 }],
    [{ stories: "2", no_stories: "0" }, { "building:levels": 2 }], [{ "building:l": "6" }, { "building:levels": 6 }]]) {
    const r = await um(p); for (const c in q) A.equal(Number(r[c]), q[c], JSON.stringify([p, r]));
  }
  // o que não é contagem fica como está, e a coluna já certa vale mais que a outra
  for (const p of [{ N_MORADORES: "sim" }, { moradores: -1 }, { pavimentos: 0 }, { andares: 900 }]) { const r = await um(p); A.deepEqual([r.pessoas, r.moradias, r["building:levels"]], [undefined, undefined, undefined], JSON.stringify(p)); }
  A.equal((await um({ pessoas: 3, moradores: 9 })).pessoas, 3);
});

test("nome da rua nas bases oficiais do Brasil, da França, dos Estados Unidos e do Canadá", async () => {
  const L = ["LineString", [[X, Y], [X + 0.001, Y]]];
  for (const [p, nome] of [[{ NM_TIP_LOG: "RUA", NM_TIT_LOG: "", NM_LOG: "SAO JOSE" }, "RUA SAO JOSE"], [{ CDIDECAT: "AV", NMIDEPRE: "", NMIDELOG: "OSVALDO ARANHA" }, "AV OSVALDO ARANHA"], [{ pre_dir: "S", street_nam: "YALE", street_typ: "AVE", suf_dir: "", streetname: "1782" }, "S YALE AVE"],
    [{ street_name: "N", full_street_name: "AVE N" }, "AVE N"], [{ l_voie: "SINGES", l_longmin: "Passage des Singes" }, "Passage des Singes"], [{ LINEAR_NAME_FULL: "Stadium Rd" }, "Stadium Rd"], [{ name: "Já tem", rua: "outra" }, "Já tem"], [{ streetname: "1782" }, undefined]])
    A.equal((await um(p, "roads", L)).name, nome, JSON.stringify(p));
});

test("planilha com uma coluna só de coordenadas, ou com o desenho em GeoJSON", async () => {
  for (const v of [`"${Y}, ${X}"`, `"(${Y}, ${X})"`, `"29°27'36.0""S 51°57'36.0""W"`]) for (const c of ["Coordenadas", "geo_point_2d", "Lat/Lng"]) {
    const r = await le(`nome,${c}\nEscola,${v}\nSem lugar,`, "p.csv", "destinations"); A.equal(r.semCoordenada, 1, c); perto(r.data.features[0].geometry.coordinates, [X, Y]); A.equal(r.data.features[0].properties.nome, "Escola");
  }
  const g = JSON.stringify({ type: "LineString", coordinates: [[X, Y], [X + 0.01, Y]] }).replace(/"/g, '""'), r = await le(`street;geo_shape;geo_point_2d\nMain St;"${g}";"${Y}, ${X}"`, "ruas.csv", "roads");
  A.equal(r.data.features[0].geometry.type, "LineString"); A.equal(r.data.features[0].properties.name, "Main St");
});

test("arquivo compactado: .gz, planilha dentro do ZIP e muitos mapas de um estado", async () => {
  A.equal((await le(new Uint8Array(require("node:zlib").gzipSync(JSON.stringify(area))), "area.json.gz")).data.features.length, 1);
  A.equal((await le(new Uint8Array(require("node:zlib").gzipSync(JSON.stringify(area))), "area.geojson")).data.features.length, 1); // o portal compacta e não muda o nome
  await A.rejects(le(new Uint8Array(require("node:zlib").gzipSync(JSON.stringify(area)).subarray(0, 40)), "area.json.gz"), /incompleto|não lê/);
  const p = await le(zip([["leia.txt", "x"], ["dados/pontos.csv", `nome;latitude;longitude\nA;${Y};${X}`]]), "p.zip", "destinations"); A.equal(p.data.features[0].properties.nome, "A");
  // com um mapa junto, a planilha é só o dicionário das colunas
  const m = await le(zip([["dicionario.csv", "coluna;descricao\na;b"], ["ruas.geojson", fc([feat("LineString", [[X, Y], [X + 0.01, Y]])])]]), "p.zip", "roads"); A.equal(m.data.features.length, 1);
  await A.rejects(le(zip([["leia.txt", "x"]]), "p.zip", "roads"), /não tem um mapa/);
});

test("cadastro de endereços do Censo: só o domicílio tem morador", async () => {
  const linha = (e, extra = {}) => ({ COD_UNICO_ENDERECO: "1", COD_SETOR: "431260905000001", COD_ESPECIE: String(e), NOM_TIPO_SEGLOGR: "RUA", NOM_SEGLOGR: "DAS FLORES", NUM_ENDERECO: "10", LATITUDE: String(Y), LONGITUDE: String(X), ...extra });
  const linhas = [linha(1), linha(2), linha(6, { DSC_ESTABELECIMENTO: "PADARIA" }), linha(4), linha(7)], cab = [...new Set(linhas.flatMap(Object.keys))];
  const csv = [cab.join(";"), ...linhas.map((l) => cab.map((c) => l[c] ?? "").join(";"))].join("\n"), r = await le(csv, "4312609_MUCUM.csv", "buildings");
  A.deepEqual(r.censo, { domicilios: 2, outros: 3 }); A.equal(r.data.features[0].properties.endereco, "RUA DAS FLORES 10");
  const p = E.plan({ roads: fc([feat("LineString", [[X - 0.001, Y], [X + 0.02, Y]], { highway: "residential" })]), buildings: r.data, flood: fc([feat("Polygon", [anel(X - 0.002, Y - 0.002, 0.004)])]) }, { minutes: 60, speed: 1, peoplePerBuilding: 3, roadTypes: "residential", margin: 0, mode: "automatico" });
  A.equal(p.summary.people, 6); A.equal(r.data.features[2].properties.nome, "PADARIA");
  A.equal((await le("nome;latitude;longitude\nA;-29,46;-51,96", "x.csv", "buildings")).censo, null);
});

test("contorno de quadra não é rede de ruas: a página avisa", async () => {
  const quadra = (i, j) => feat("LineString", anel(X + i * 0.0012, Y + j * 0.0012, 0.001)), rua = (i, h) => feat("LineString", h ? [[X, Y + i * 0.0012], [X + 0.005, Y + i * 0.0012]] : [[X + i * 0.0012, Y], [X + i * 0.0012, Y + 0.005]]);
  const lista = [0, 1, 2, 3], s = (await le(fc(lista.flatMap((i) => lista.map((j) => quadra(i, j)))), "faces.geojson", "roads")).soltas; A.equal(s.pedacos, 16); A.ok(s.maior < 0.1);
  A.equal((await le(fc(lista.flatMap((i) => [rua(i, true), rua(i, false)])), "eixos.geojson", "roads")).soltas, null);
});

test("limites do estado inteiro: entra o município escrito na etapa 1 ou o do meio do mapa", async () => {
  const mun = (i, nome) => feat("Polygon", [anel(X + i * 0.2, Y, 0.1)], { CD_MUN: "43" + i, NM_MUN: nome, NM_UF: "Rio Grande do Sul" }), estado = fc([mun(0, "Muçum"), mun(1, "Encantado"), mun(2, "Roca Sales")]);
  const pega = (centro, lugar) => O.leArquivo(new File([JSON.stringify(estado)], "mun.geojson"), "aoi", { E, lerShape: null, centro, lugar });
  const a = await pega([X + 0.45, Y + 0.05], "Mucum, RS"); A.deepEqual(a.escolhida, { total: 3, nome: "Muçum" }); A.equal(a.data.features[0].properties.CD_MUN, "430");
  A.equal((await pega([X + 0.45, Y + 0.05], "")).escolhida.nome, "Roca Sales"); A.equal((await pega([X + 0.25, Y + 0.05], "Lugar qualquer")).escolhida.nome, "Encantado");
  await A.rejects(pega([0, 0], ""), /3 áreas.*Procure o município no mapa/);
  // área pequena com várias partes continua inteira
  const p = await O.leArquivo(new File([JSON.stringify(fc([feat("Polygon", [anel()]), feat("Polygon", [anel(X + 0.02)])]))], "a.geojson"), "aoi", { E, centro: [X, Y] }); A.equal(p.data.features.length, 2); A.equal(p.escolhida, null);
});

test("avisos da leitura têm inglês e espanhol", () => {
  for (const t of ["O arquivo tem 499 áreas. Entrou só a deste lugar: Muçum. Para trocar, procure o outro lugar no mapa e envie o arquivo de novo.", "O arquivo tem 1.499 áreas. Entrou só a que está no meio do mapa. Para trocar, procure o outro lugar no mapa e envie o arquivo de novo.",
    "O arquivo tem 499 áreas, que juntas passam do limite de 300 km². Procure o município no mapa e envie o arquivo de novo: entra a área que estiver no meio do mapa.", "1 camada de outro lugar ficou de fora.", "494 camadas de outros lugares ficaram de fora.",
    "É o cadastro de endereços do Censo (IBGE): 2.273 domicílios e 751 endereços de outros usos, como escola, comércio e obra, que entraram sem morador.",
    "As ruas deste arquivo não se ligam umas às outras: são 101 pedaços, e o maior tem 9% da extensão. Assim, o cálculo não acha caminho para muita gente. O arquivo precisa trazer o eixo das ruas; o contorno das quadras, como as faces de logradouros do IBGE, não serve. Se não houver outro, use Baixar ruas e edificações do OpenStreetMap.",
    "As edificações vieram do arquivo enviado. A casa que não está nele não entra na conta.", "Baixado do OpenStreetMap: 214 ruas e 0 edificações. A base global não trouxe contornos utilizáveis para este recorte. Nenhuma edificação mapeada nessa área: importe as edificações do município."])
    for (const l of ["en", "es"]) A.doesNotMatch(I.tr(t, l), /Entrou|arquivo|ficou|ficaram|domicílios|pedaços|ruas|não|vieram|trouxe|município(?!’)/, l + ": " + I.tr(t, l));
});

test("relevo como os portais entregam: SRTM em .hgt e GeoTIFF dentro de ZIP", async () => {
  const z = require("node:zlib"), n = 1201, hgt = Buffer.alloc(n * n * 2), cota = (r, c) => (r * 7 + c * 3) % 900 - 20;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) hgt.writeInt16BE(r === 600 && c === 610 ? -32768 : cota(r, c), 2 * (r * n + c));
  const abre = (b, nome, o = {}) => { let g = null; return O.arquivosDeRelevo([new File([b], nome)], { escreve: x => { g = x; return new Uint8Array([0x49, 0x49, 42, 0]); }, ...o }).then(r => ({ f: r[0], g, r })); };
  // inteiro: a amostra fica no canto do grau, então a célula passa meio passo para cada lado
  const t = (await abre(hgt, "S30W052.hgt")).g, d = 1 / 1200;
  A.deepEqual([t.width, t.height], [n, n]); [-52 - d / 2, -30 - d / 2, -51 + d / 2, -29 + d / 2].forEach((x, i) => A.ok(Math.abs(t.bbox[i] - x) < 1e-9, t.bbox + ""));
  A.equal(t.values[5 * n + 9], cota(5, 9)); A.ok(Number.isNaN(t.values[600 * n + 610]));
  // com a área: só o recorte dela, com as mesmas cotas no mesmo lugar, venha solto, em .gz ou em .zip (até com dois quadros)
  const caixa = [-51.5, -29.52, -51.48, -29.49], outro = Buffer.alloc(n * n * 2);
  for (const [b, nome] of [[hgt, "S30W052.hgt"], [z.gzipSync(hgt), "S30W052.hgt.gz"], [zip([["S30W052.hgt", hgt]]), "S30W052.SRTMGL3.hgt.zip"], [zip([["N10E010.hgt", outro], ["pasta/s30w052.hgt", hgt]]), "varios.zip"]]) {
    const { f, g } = await abre(b, nome, { caixa, area: caixa });
    A.ok(g.width < 40 && g.height < 60, nome); A.match(f.name, /^s30w052\.hgt$/i);
    const c0 = Math.round((g.bbox[0] + 52) / d + .5), r0 = Math.round((-29 - g.bbox[3]) / d + .5);
    for (const [r, c] of [[0, 0], [3, 7], [g.height - 1, g.width - 1]]) A.equal(g.values[r * g.width + c], cota(r + r0, c + c0), nome);
    A.ok(g.bbox[0] <= caixa[0] && g.bbox[1] <= caixa[1] && g.bbox[2] >= caixa[2] && g.bbox[3] >= caixa[3]);
  }
  const tif = (k) => Buffer.from([0x49, 0x49, 42, 0, k]), byte = async (f) => new Uint8Array(await f.arrayBuffer())[4];
  A.equal(await byte((await abre(tif(1), "a.tif")).f), 1); A.equal(await byte((await abre(zip([["29S525ZN.tif", tif(2)], ["leia.txt", "x"]]), "29S525ZN.zip")).f), 2); A.equal(await byte((await abre(z.gzipSync(tif(3)), "a.tif.gz")).f), 3);
  // máscara e contagem não são cota; entre vários quadros entra o que cobre a área
  A.equal(await byte((await abre(zip([["AW3D30_MSK.tif", tif(4)], ["AW3D30_STK.tif", tif(5)], ["AW3D30_DSM.tif", tif(6)]]), "alos.zip")).f), 6);
  const dois = zip([["a.tif", tif(7)], ["b.tif", tif(8)]]), caixa1 = { caixa, area: caixa }, cobre = (...k) => ({ ...caixa1, quadro: async (f) => k.includes(await byte(f)) ? caixa : [10, 10, 11, 11] });
  A.equal(await byte((await abre(dois, "q.zip", cobre(8))).f), 8); A.equal((await abre(dois, "q.zip", cobre(7, 8))).r.length, 2);
  A.equal((await abre("qualquer coisa", "a.tif")).f, undefined);
  for (const [b, nome, erro, o] of [[dois, "q.zip", /O ZIP tem 2 quadros de relevo/], [dois, "q.zip", /Nenhum dos 2 quadros/, cobre(9)], [zip([["leia.txt", "x"]]), "a.zip", /não tem um relevo/], [hgt, "relevo.hgt", /diz onde ele fica/],
    [hgt.subarray(0, 5000), "S30W052.hgt", /incompleto/], [tif(1), "29S525SN.tif", /não é de altitude/], [z.gzipSync(hgt).subarray(0, 900), "S30W052.hgt.gz", /corrompido|incompleto/]]) {
    const e = await abre(b, nome, o).then(() => null, (x) => x); A.ok(e && erro.test(e.message), nome + ": " + e?.message);
    for (const l of ["en", "es"]) A.doesNotMatch(I.tr(e.message, l), /quadros|arquivo|relevo|\bnão\b|incompleto\. Baixe/, l + ": " + I.tr(e.message, l));
  }
});

test("projeções nacionais nos dois sentidos batem com o PROJ, para ler relevo", () => {
  // código EPSG, longitude, latitude, leste e norte calculados pelo PROJ 9.8 com a mesma definição
  for (const [c, lon, lat, x, y] of [[2154, -8.119689, 49.979224, -95668.324, 7042858.739], [27700, 1.1001929, 58.7574948, 579428.575, 989688.94], [28992, 3.7815434, 50.9192286, 42094.265, 326736.339], [2056, 6.4202955, 46.4086667, 2521696.399, 1140210.653], [31370, 2.5830215, 50.489524, 23295.492, 132491.263], [3035, 17.1651974, 40.5964932, 4929365.268, 1973137.622], [2180, 14.3241178, 55.4626442, 204548.155, 854371.518], [5514, 22.3717727, 49.8144359, -177001.115, -1121190.469], [3004, 16.711277, 37.3327995, 2671611.76, 4133164.751], [31287, 9.776486, 46.4056559, 126684.298, 284700.535], [23700, 20.9362405, 45.8107737, 796823.051, 53552.713], [3844, 24.0593826, 46.0238612, 427307.461, 503112.987], [2039, 34.5317062, 31.5343979, 155566.959, 604886.691], [2193, 170.0947862, -36.7240061, 1340542.281, 5931808.504], [5880, -34.8625337, 5.5409207, 7120117.417, 10646893.415], [5347, -61.3681401, -34.8079772, 5374809.747, 6147822.304], [9377, -73.8191284, 5.1705828, 4909253.211, 2129399.599], [6372, -121.1377529, 14.7194878, 432553.451, 442044.322], [3347, -51.3772018, 73.8204586, 7359140.01, 4515102.514], [5179, 122.8015208, 39.9989162, 598854.148, 2232407.084], [3826, 121.375758, 22.5999443, 288632.59, 2500033.582], [2326, 114.1036422, 22.1525588, 828714.007, 801570.894], [7755, 80.0941318, 13.2136921, 4010178.307, 2822525.133]]) {
    const r = O.referenciaRaster({ ProjectedCSTypeGeoKey: c }), m = r.ida([lon, lat]);
    A.ok(Math.hypot(m[0] - x, m[1] - y) < 0.01, c + ": " + m); perto(r.volta([x, y]), [lon, lat], 0.02);
  }
});

test("relevo em grade de texto (.asc, .xyz, .grd), com e sem .prj, em um ou vários quadros", async () => {
  const T = require("../assets/js/cenario_terreno.js"), cota = (lon, lat) => 200 + 900 * (lon - 4.84) + 700 * (lat - 45.75), n = 60, d = 25,
    F = O.projeta(O.defineNacional("EPSG:2154")), c = F.ida([4.84, 45.75]).map(v => Math.round(v / d) * d), [x0, y1] = [c[0] - n * d / 2, c[1] + n * d / 2],
    z = (i, j) => { const [a, b] = F.volta([x0 + (j + 0.5) * d, y1 - (i + 0.5) * d]); return cota(a, b).toFixed(3); }, faixa = (a, b) => Array.from({ length: b - a }, (_, k) => a + k),
    asc = (i0, i1, j0, j1) => `ncols ${j1 - j0}\r\nnrows ${i1 - i0}\r\nxllcorner ${x0 + j0 * d}\r\nyllcorner ${y1 - i1 * d}\r\ncellsize ${d}\r\nNODATA_value -9999\r\n` + faixa(i0, i1).map(i => faixa(j0, j1).map(j => i === 3 && j === 4 ? -9999 : z(i, j)).join(" ")).join("\r\n"),
    xyz = (s, v = x => x) => faixa(0, n).flatMap(i => faixa(0, n).map(j => [x0 + (j + 0.5) * d, y1 - (i + 0.5) * d, z(i, j)].map(q => v(String(q))).join(s))).join("\n"),
    grd = `DSAA\n${n} ${n}\n${x0 + d / 2} ${x0 + (n - 0.5) * d}\n${y1 - (n - 0.5) * d} ${y1 - d / 2}\n0 1\n` + faixa(0, n).reverse().map(i => faixa(0, n).map(j => z(i, j)).join(" ")).join("\n"),
    prj = 'PROJCS["RGF93_Lambert_93",GEOGCS["GCS_RGF93",DATUM["D_RGF_1993",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic"],PARAMETER["False_Easting",700000.0],PARAMETER["False_Northing",6600000.0],PARAMETER["Central_Meridian",3.0],PARAMETER["Standard_Parallel_1",49.0],PARAMETER["Standard_Parallel_2",44.0],PARAMETER["Latitude_Of_Origin",46.5],UNIT["Meter",1.0]]',
    area = [4.836, 45.747, 4.844, 45.753], caixa = [4.82, 45.74, 4.86, 45.76], virg = s => s.replace(".", ","),
    le = async (arquivos, o = { area, caixa }) => { const gs = []; const r = await O.arquivosDeRelevo(arquivos.map(([nome, b]) => new File([b], nome)), { escreve: g => { gs.push(g); return T.writeGeoTIFF(g); }, ...o }); A.equal(r.length, gs.length); return gs; };
  for (const [nome, arquivos, o] of [["asc com prj, sem área", [["a.asc", asc(0, n, 0, n)], ["a.prj", prj]], {}], ["asc sem prj", [["a.asc", asc(0, n, 0, n)]]], ["vírgula decimal", [["a.asc", asc(0, n, 0, n).replace(/(\d)\.(\d)/g, "$1,$2")]]], ["ponto no cabeçalho e vírgula nas cotas", [["a.asc", asc(0, n, 0, n).replace("cellsize 25", "cellsize 25.0").replace(/ (\d+)\.(\d{3})/g, " $1,$2")]]],
    ["xyz", [["a.xyz", xyz(" ")]]], ["xyz com ;", [["a.xyz", "X;Y;Z\n" + xyz(";", virg)]]], ["xyz com ,", [["a.csv", "x,y,z\n" + xyz(",")]]], ["surfer", [["a.grd", grd]]]]) {
    const [g] = await le(arquivos, o); A.deepEqual([g.width, g.height], [n, n], nome); A.ok(Math.abs(g.bbox[0] - x0) < 1e-6 && Math.abs(g.bbox[3] - y1) < 1e-6, nome + g.bbox);
    const P = O.projeta(g.definicao); for (const [i, j] of [[0, 0], [7, 50], [59, 59]]) { const [a, b] = P.volta([x0 + (j + 0.5) * d, y1 - (i + 0.5) * d]); A.ok(Math.abs(g.values[i * n + j] - cota(a, b)) < 0.01, nome); }
    if (/asc/.test(arquivos[0][0])) A.ok(Number.isNaN(g.values[3 * n + 4]), nome);
    // a referência vai escrita no GeoTIFF e volta igual
    const r = O.referenciaRaster({ ProjectedCSTypeGeoKey: 32767, GTCitationGeoKey: g.definicao + "|" }); perto(r.volta(c), F.volta(c), 0.01);
  }
  // quatro quadros num ZIP dentro de outro ZIP; juntos, sem fio vazio na emenda e com a cota certa
  const m = n / 2, q = [[0, m, 0, m], [0, m, m, n], [m, n, 0, m], [m, n, m, n]], gs = await le([["pais.zip", zip([["regiao.zip", Buffer.from(zip(q.flatMap((v, i) => [[`q${i}.asc`, asc(...v)], [`q${i}.prj`, prj]])))], ["leia-me.txt", "x"]])]]); A.equal(gs.length, 4);
  const graus = gs.map(g => { const P = O.projeta(g.definicao); return O.reprojetaGrade({ ...g, values: Array.from(g.values) }, P, caixa, 1.5); }), j = O.aparaBorda(O.juntaQuadros(graus, caixa), area);
  A.ok(j.bbox[0] <= area[0] && j.bbox[1] <= area[1] && j.bbox[2] >= area[2] && j.bbox[3] >= area[3]); let vazios = 0;
  j.values.forEach((v, i) => { const lon = j.bbox[0] + (i % j.width + 0.5) / j.width * (j.bbox[2] - j.bbox[0]), lat = j.bbox[3] - (Math.floor(i / j.width) + 0.5) / j.height * (j.bbox[3] - j.bbox[1]); if (Number.isFinite(v)) A.ok(Math.abs(v - cota(lon, lat)) < 0.4, lon + " " + lat + " " + v); else vazios++; });
  A.ok(vazios <= 12, "só o ponto sem cota do arquivo: " + vazios);
  const ruim = async (arquivos, erro, o) => { const e = await le(arquivos, o).then(() => null, x => x); A.ok(e && erro.test(e.message), erro + ": " + e?.message); for (const l of ["en", "es"]) A.doesNotMatch(I.tr(e.message, l), /relevo|arquivo|\bnão\b|envie/, l + ": " + I.tr(e.message, l)); };
  const inteiro = asc(0, n, 0, n), longe = { area: [20, 45, 20.1, 45.1], caixa: [19.9, 44.9, 20.2, 45.2] };
  await ruim([["a.asc", inteiro]], /sem o arquivo \.prj/, {}); await ruim([["a.asc", inteiro]], /em nenhuma referência conhecida/, longe); await ruim([["a.asc", inteiro.slice(0, 9000)]], /faltam cotas no fim/); await ruim([["a.asc", inteiro.replace("ncols 60", "ncols 50")]], /cabeçalho/);
  await ruim([["a.asc", inteiro], ["a.prj", prj.replace("Lambert_Conformal_Conic", "Bonne").replace("3.0]", "3.5]")]], /não reconhece a referência/); await ruim([["p.xyz", faixa(0, 200).map(i => [842000 + Math.sin(i) * 999, 6518000 + Math.cos(i * 7) * 999, i].join(" ")).join("\n")]], /não formam uma grade regular/);
  await ruim([["abrigos.csv", "nome;lat;lon\nEscola;45,1;4,2\n"]], /não é uma grade de relevo/); await ruim([["a.asc", inteiro], ["b.asc", inteiro]], /São 2 quadros/, {});
});

test("o .prj do relevo só vira a referência oficial do país quando tudo confere", () => {
  const prj = (datum, elipse, proj, p, extra = "", unidade = 1) => `PROJCS["x",GEOGCS["g",DATUM["${datum}",SPHEROID["e",${elipse}]${extra}],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]],PROJECTION["${proj}"],${Object.entries(p).map(([k, v]) => `PARAMETER["${k}",${v}]`).join(",")},UNIT["m",${unidade}]]`,
    GRS = "6378137,298.257222101", AIRY = "6377563.396,299.3249646", l93 = { False_Easting: 700000, False_Northing: 6600000, Central_Meridian: 3, Standard_Parallel_1: 49, Standard_Parallel_2: 44, Latitude_Of_Origin: 46.5 },
    uk = { False_Easting: 400000, False_Northing: -100000, Central_Meridian: -2, Scale_Factor: 0.9996012717, Latitude_Of_Origin: 49 }, L93 = O.projeta(O.defineNacional("EPSG:2154")), UK = O.projeta(O.defineNacional("EPSG:27700"));
  const ida = (...a) => O.projeta(O.dePRJ(prj(...a))).ida, longe = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  A.ok(longe(ida("D_RGF_1993", GRS, "Lambert_Conformal_Conic", l93)([4, 46]), L93.ida([4, 46])) < 1e-6);
  A.ok(longe(ida("D_RGF_1993", GRS, "Lambert_Conformal_Conic_2SP", { ...l93, Standard_Parallel_1: 44, Standard_Parallel_2: 49 })([4, 46]), L93.ida([4, 46])) < 1e-3);
  // mesma projeção com outra origem: vale a do arquivo
  const outra = ida("D_RGF_1993", GRS, "Lambert_Conformal_Conic", { ...l93, Latitude_Of_Origin: 45.5 }); A.ok(longe(outra([3, 45.5]), [700000, 6600000]) < 1e-3);
  for (const d of ["D_OSGB_1936", "Ordnance_Survey_of_Great_Britain_1936"]) A.ok(longe(ida(d, AIRY, "Transverse_Mercator", uk)([-1, 52]), UK.ida([-1, 52])) < 1e-6, d);
  // a troca de datum escrita no arquivo vale mais que a da tabela
  const t = ",TOWGS84[375,-111,431,0,0,0,0]", m = longe(ida("OSGB_1936", AIRY, "Transverse_Mercator", uk, t)([-1, 52]), UK.ida([-1, 52])); A.ok(m > 0.5 && m < 30, String(m));
  const grau = (datum, extra = "", meridiano = 0) => `GEOGCS["g",DATUM["${datum}",SPHEROID["e",${GRS}]${extra}],PRIMEM["p",${meridiano}],UNIT["Degree",0.0174532925199433]]`;
  A.equal(O.dePRJ(grau("D_SIRGAS_2000")), ""); A.equal(O.dePRJ(grau("D_SIRGAS_2000", ",TOWGS84[0,0,0,0,0,0,0]")), "");
  A.match(O.dePRJ(grau("OSGB_1936", ",TOWGS84[446.448,-125.157,542.06,0.15,0.247,0.842,-20.489]")), /^\+proj=longlat .*\+towgs84=446\.448,/); // em graus, com a troca de datum escrita
  for (const p of [grau("D_RGF_1993", "", 2.33722917), prj("D_European_1950", "6378388,297", "Transverse_Mercator", { False_Easting: 1500000, Central_Meridian: 9, Scale_Factor: 0.9996 }), prj("D_RGF_1993", GRS, "Lambert_Conformal_Conic", l93, "", 0.9144)]) A.throws(() => O.dePRJ(p), /não reconhece a referência/);
  A.throws(() => O.dePRJ('COMPD_CS["c",' + prj("D_RGF_1993", GRS, "Lambert_Conformal_Conic", l93) + ',VERT_CS["h",VERT_DATUM["d",2005],UNIT["foot",0.3048]]]'), /cotas não estão em metros/);
});

test("quadros pequenos dentro da área, vírgula no cabeçalho dentro do ZIP e formatos misturados", async () => {
  const T = require("../assets/js/cenario_terreno.js"), area = [-51.6, -29.6, -51.4, -29.4], caixa = [-51.65, -29.65, -51.35, -29.35], F = O.projeta("+proj=tmerc +lat_0=0 +lon_0=-51 +k=0.9996 +x_0=500000 +y_0=10000000 +ellps=GRS80"), [x, y] = F.ida([-51.55, -29.55]).map(Math.round);
  A.match(O.referenciaPelaArea([x - 100, y - 100, x + 100, y + 100], area), /lon_0=-51 .*y_0=10000000/);
  const asc = (w, s, d, v = "5,5") => `ncols 10\nnrows 10\nxllcorner ${String(w).replace(".", ",")}\nyllcorner ${String(s).replace(".", ",")}\ncellsize ${String(d).replace(".", ",")}\n` + Array(100).fill(v).join(" "),
    le = (fs, o) => O.arquivosDeRelevo(fs.map(([n, b]) => new File([b], n)), { escreve: T.writeGeoTIFF, area, caixa, ...o }).then(r => r.map(f => f.name)), prj = 'GEOGCS["g",DATUM["D_WGS_1984",SPHEROID["w",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]]';
  A.deepEqual(await le([["z.zip", zip([["a.asc", asc(-51.6, -29.6, 0.01)], ["a.prj", prj], ["b.asc", asc(-51.5, -29.6, 0.01)], ["b.prj", prj]])]]), ["a.asc", "b.asc"]);
  A.deepEqual(await le([["z.zip", zip([["a.asc", asc(x - 100, y - 100, 20)], ["b.asc", asc(x + 100, y - 100, 20)]])]]), ["a.asc", "b.asc"]);
  const tif = T.writeGeoTIFF({ width: 10, height: 10, bbox: [-51.6, -29.6, -51.5, -29.5], values: Array(100).fill(3) }), quadro = async () => [-51.6, -29.6, -51.5, -29.5];
  A.deepEqual(await le([["oeste.tif", tif], ["leste.asc", asc(-51.5, -29.6, 0.01)]], { quadro }), ["oeste.tif", "leste.asc"]);
  A.deepEqual(await le([["oeste.tif", tif], ["oeste.asc", asc(-51.6, -29.6, 0.01)], ["pontos.txt", "1 2 3"]], { area: null, caixa: null }), ["oeste.tif"]); // o mesmo quadro em dois formatos e um texto ao lado
});

test("beirada sem cota sai do relevo sem entrar na área", () => {
  const values = Array.from({ length: 100 }, (_, i) => i % 10 < 2 && i < 50 || i >= 95 ? NaN : i), t = { values, width: 10, height: 10, bbox: [0, 0, 10, 10] }, r = O.aparaBorda(t, [4, 3, 7, 6]);
  A.deepEqual([r.width, r.height, r.bbox], [8, 9, [2, 1, 10, 10]]); A.ok(r.values.every(Number.isFinite)); A.equal(r.values[0], 2);
  A.ok(O.aparaBorda(t, [0, 0, 10, 10]).values.some(Number.isNaN)); const cheio = { ...t, values: values.map((_, i) => i) }; A.equal(O.aparaBorda(cheio, [4, 3, 7, 6]), cheio);
});

test("lista JSON dos portais de dados abertos, resposta do Overpass e páginas salvas como arquivo", async () => {
  const P = [[X, Y, "Escola A", 120], [X + 0.002, Y + 0.001, "Escola B", 80]], lista = (f) => P.map(([x, y, n, c]) => f(x, y, n, c)), ponto = (x, y) => ({ type: "Point", coordinates: [x, y] });
  for (const [nome, j] of Object.entries({
    simples: lista((x, y, nome, capacidade) => ({ nome, capacidade, lat: String(y), lng: x })),
    socrata: lista((x, y, name, capacity) => ({ name, capacity: String(capacity), location: { latitude: String(y), longitude: String(x) } })),
    ckan: { success: true, result: { records: lista((x, y, nome, capacidade) => ({ nome, capacidade, LATITUDE: String(y).replace(".", ","), LONGITUDE: String(x).replace(".", ",") })) } },
    ods: { total_count: 2, results: lista((lon, lat, libelle, capacite) => ({ libelle, capacite, geo_point_2d: { lon, lat }, geo_shape: { type: "Feature", properties: {}, geometry: ponto(lon, lat) } })) },
    antigo: lista((x, y, nom, capacite) => ({ recordid: "a1", fields: { nom, capacite, geo_point_2d: [y, x] }, geometry: ponto(x, y) })),
    feicoes: lista((x, y, nome, capacidade) => feat("Point", [x, y], { nome, capacidade })) })) {
    const r = await le(j, "a.json", "destinations");
    A.deepEqual(r.data.features.map((f) => [...f.geometry.coordinates, f.properties.nome || f.properties.name, Number(f.properties.capacidade ?? f.properties.capacity)]), P, nome);
  }
  const casa = (id, extra) => ({ type: "way", id, tags: { building: "yes" }, ...extra }), q = anel(X, Y, 0.0002);
  for (const elements of [[casa(9, { geometry: q.map(([lon, lat]) => ({ lat, lon })) })], [...q.slice(0, 4).map(([lon, lat], i) => ({ type: "node", id: i + 1, lat, lon })), casa(9, { nodes: [1, 2, 3, 4, 1] })]])
    A.deepEqual((await le({ version: 0.6, elements }, "raw.json", "buildings")).data.features[0].geometry.coordinates, [q]);
  for (const [t, nome, erro] of [[[{ nome: "sem lugar" }], "a.json", /lista de dados sem coordenadas/], ["<!DOCTYPE html><html><body>Access Denied</body></html>", "escolas.csv", /página da internet/], [{ type: "CityJSON", CityObjects: {}, vertices: [] }, "a.city.json", /CityJSON não tem edificações/], ["\0\0\0\rosm", "rs.osm.pbf", /serve para as ruas/]]) {
    const e = await le(t, nome, "destinations").then(() => null, (x) => x); A.ok(e && erro.test(e.message), nome + ": " + e?.message);
    for (const l of ["en", "es"]) A.doesNotMatch(I.tr(e.message, l), /arquivo|\bnão\b/, l + ": " + I.tr(e.message, l));
  }
});

test("planilha em UTM, com título, colunas de outro nome ou cortada no meio", async () => {
  const caixa = [X - 0.03, Y - 0.03, X + 0.04, Y + 0.04], abre = (t, o = {}) => O.leArquivo(new File([t], "a.csv"), "destinations", { E, caixa, ...o }), utm = [[406910.79, 6740665.00], [407103.83, 6740777.41]];
  // valores de referência do PROJ (EPSG:31982) para os dois pontos
  const certo = (r, m = 0.05) => { A.equal(r.data.features.length, 2); [[-51.96, -29.46], [-51.958, -29.459]].forEach((c, i) => perto(r.data.features[i].geometry.coordinates, c, m)); };
  const tab = (a, b, f, sep = ";") => ["Nº", "Nome", a, b].join(sep) + "\n" + utm.map(([x, y], i) => [i + 1, "L" + i, f(x), f(y)].join(sep)).join("\n") + "\n", pt = (v) => v.toFixed(2).replace(".", ","), milhar = (v) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
  for (const [a, b, f] of [["X", "Y", pt], ["E", "N", milhar], ["Este", "Norte", (v) => v.toLocaleString("en-US")], ["UTM_X", "UTM_Y", String], ["Coordenada X", "Coordenada Y", pt], ["Longitude", "Latitude", pt]]) {
    const r = await abre(tab(a, b, f)); certo(r); A.deepEqual(r.utm, { fuso: 22, sul: true }); A.equal(r.data.features[1].properties.nome, "L1");
  }
  await A.rejects(abre(tab("X", "Y", pt), { caixa: null }), /Marque primeiro a área/); await A.rejects(abre(tab("X", "Y", pt), { caixa: [10, 45, 10.1, 45.1] }), /nenhuma cai na área marcada/);
  // país de um fuso só (Suécia): a planilha vem no fuso vizinho
  const su = await abre("E;N\n980157.97;7508298.21", { caixa: [26, 67, 26.4, 67.6] }); perto(su.data.features[0].geometry.coordinates, [26.2, 67.3], 0.05); A.deepEqual(su.utm, { fuso: 33, sul: false });
  const g = `;${Y};${X}\n`;
  for (const cab of ["n;Latitude (graus);Longitude (graus)", "n;NU_LATITUDE;NU_LONGITUDE", "n;lat_min;lat_dec;lon_min;lon_dec", "Relatório de escolas;;\n;;\nn;latitude;longitude", "n;coord_y;coord_x"]) {
    const t = cab.includes("lat_min") ? `${cab}\na;0;${Y};0;${X}\n` : cab + "\na" + g; A.deepEqual((await abre(t)).data.features[0].geometry.coordinates, [X, Y], cab);
  }
  A.deepEqual((await abre(`x;y;latitude;longitude\n406830;6740665${g}`)).data.features[0].geometry.coordinates, [X, Y]);
  for (const v of ["29 27 36 S;51 57 36 W", "29:27:36 S;51:57:36 O", "29.46 S;51.96 W"]) perto((await abre("lat;lon\n" + v)).data.features[0].geometry.coordinates, [X, Y], 0.05);
  await A.rejects(abre("nome;latitude;longitude\na;-29.466.900;-51.961.400"), /perderam a vírgula/); await A.rejects(abre("nome;latitude;longitude\na;-294669;-519614"), /perderam a vírgula/);
  const inteira = "nome,capacidade,latitude,longitude\n" + ["a", "b", "c"].map((n) => `${n},10,${Y},${X}`).join("\n");
  A.equal((await abre(inteira)).data.features.length, 3); await A.rejects(abre(inteira.slice(0, -15)), /incompleto ou danificado/); await A.rejects(abre(inteira.replace("c,", '"c,')), /incompleto ou danificado/);
  // nome e capacidade em coluna de outro nome; o nome da rua não serve, e duas capacidades deixam dúvida
  const c = await abre(`NO_ENTIDADE;street_name;capacidad;latitude;longitude\nEscola A;Rua X;50${g}Escola B;Rua Y;${g}`); A.deepEqual(c.colunas, { nome: "no_entidade" });
  A.deepEqual(c.data.features.map((f) => [f.properties.nome, f.properties.capacidade]), [["Escola A", "50"], ["Escola B", undefined]].slice(0, c.data.features.length));
  A.deepEqual((await O.leArquivo(new File([JSON.stringify(fc([feat("Point", [X, Y], { LIBELLE: "Gymnase", CAPACITE: 90 })]))], "a.geojson"), "destinations", { E })).colunas, { nome: "LIBELLE", capacidade: "CAPACITE" });
  A.equal((await abre(`street_name;capacidade_total;capacidade_maxima;latitude;longitude\nRua X;50;60${g}`)).colunas, null);
});

test("cabeçalho em outras línguas, codificação antiga, coordenada do Google Earth e número de pessoas escrito à mão", async () => {
  const abre = async (t, nome = "a.csv") => (await O.leArquivo(new File([t], nome), "destinations", { E })).data.features.map((f) => [...f.geometry.coordinates, f.properties.nome, f.properties.capacidade]), certo = [[X, Y, "A", "30"]];
  for (const c of ["Bezeichnung,Breitengrad,Längengrad,Kapazität", "Nazwa,Szerokość geograficzna,Długość geograficzna,Pojemność", "Название,Широта,Долгота,Вместимость", "施設・場所名,緯度,経度,収容人数", "名称,纬度,经度,容量", "이름,위도,경도,수용인원", "الاسم,خط العرض,خط الطول,السعة", "Nama,Lintang,Bujur,Kapasitas", "Adı,Enlem,Boylam,Kapasite"])
    A.deepEqual(await abre(`${c}\nA,${Y},${X},30`), certo, c);
  // 施設名,緯度,経度,収容人数 em Shift_JIS e Название,Широта,Долгота,Вместимость em Windows-1251
  for (const h of ["8e7b90dd96bc2c88dc93782c8c6f93782c8efb9765906c9094", "cde0e7e2e0ede8e52cd8e8f0eef2e02cc4eeebe3eef2e02cc2ece5f1f2e8eceef1f2fc"]) A.deepEqual(await abre(Buffer.concat([Buffer.from(h, "hex"), Buffer.from(`\nA,${Y},${X},30\n`)])), certo, h);
  const [g] = await abre("nome;coordenadas\nA;22 J 406910.79 m E 6740665.00 m S"); perto(g, [X, Y], 0.05);
  A.deepEqual((await abre(`nome,location\nA,"Rua X, 10\n(${Y}, ${X})"`))[0].slice(0, 2), [X, Y]);
  for (const [v, n] of [["1.200", "1200"], ["150,0", "150"], ["200 pessoas", "200"], ["-", undefined]]) A.equal((await abre(`nome;latitude;longitude;capacidade\nA;${Y};${X};${v}`))[0][3], n);
  await A.rejects(abre(`nome;latitude;longitude;capacidade\nA;${Y};${X};muita`), /Capacidade/);
  // moradores por casa podem ser estimativa com três casas decimais; "ширина" é largura, e não latitude
  A.equal((await le(`latitude;longitude;pessoas\n${Y};${X};2.345`, "a.csv", "buildings")).data.features[0].properties.pessoas, "2.345");
  await A.rejects(abre(`ширина,долгота\n${Y},${X}`), /coluna latitude/);
  // resposta de serviço com o mapa dentro, tabela com um item por linha, aviso de erro e camada vazia do ArcGIS
  const m = fc([feat("Point", [X, Y], { nome: "A", capacidade: "30" })]);
  for (const t of [JSON.stringify({ success: true, data: m }), JSON.stringify([m]), [1, 2].map(() => JSON.stringify({ nome: "A", lat: Y, lon: X, capacidade: 30 })).join("\n")]) A.deepEqual((await abre(t, "a.json"))[0], certo[0]);
  await A.rejects(abre('{"error":{"code":400}}', "a.json"), /aviso de erro do servidor/); await A.rejects(abre('{"geometryType":"esriGeometryPoint","features":[]}', "a.json"), /Camada vazia/);
});

test("linha sem coordenada na planilha em UTM, capacidade de outra coluna menor que a ocupação, prédio só com o meio e item sem desenho", async () => {
  const abre = (t, nome = "a.csv", kind = "destinations") => O.leArquivo(new File([t], nome), kind, { E, caixa: [X - 0.03, Y - 0.03, X + 0.04, Y + 0.04] });
  for (const c of ["X;Y", "Longitude;Latitude"]) { const r = await abre(`nome;${c}\nA;406910.79;6740665.00\nB;0;0\n`); A.deepEqual([r.data.features.length, r.semCoordenada], [1, 1], c); perto(r.data.features[0].geometry.coordinates, [X, Y], 0.05); }
  await A.rejects(abre(`nome;latitude;longitude;capacidade_total;ocupacao\nA;${Y};${X};50;60`), /Capacidade\/ocupação inválida/);
  const meio = (o) => ({ type: "way", id: 9, tags: { building: "yes" }, center: { lat: Y, lon: X }, ...o });
  for (const el of [meio(), meio({ nodes: [1, 2, 3, 1] })]) A.deepEqual((await abre(JSON.stringify({ elements: [el] }), "a.json", "buildings")).data.features[0].geometry, { type: "Point", coordinates: [X, Y] });
  const r = await abre(JSON.stringify([{ nome: "A", lat: Y, lon: X, capacidade: "1.200", geo_shape: { type: "Point", coordinates: [X, Y] } }, { nome: "B", lat: Y, lon: X + 0.001, geo_shape: null }]), "a.json");
  A.deepEqual(r.data.features.map((f) => [f.properties.nome, f.properties.capacidade, ...f.geometry.coordinates]), [["A", "1200", X, Y], ["B", undefined, X + 0.001, Y]]);
});

// DXF escrito à mão, em UTM fuso 22 Sul (o ponto X, Y fica em 406910.79 E, 6740665.00 N)
const DXF = (() => {
  const E0 = 406910.79, N0 = 6740665, par = (...l) => l.map((x) => x + "\n").join(""), k = { v: 1 };
  const linha = (c, a, b, d, e) => par(0, "LINE", 8, c, 10, (E0 + a) * k.v, 20, (N0 + b) * k.v, 11, (E0 + d) * k.v, 21, (N0 + e) * k.v);
  const poli = (c, v, fecha = 1, curva = {}) => par(0, "LWPOLYLINE", 8, c, 90, v.length, 70, fecha) + v.map(([x, y], i) => par(10, (E0 + x) * k.v, 20, (N0 + y) * k.v) + (curva[i] ? par(42, curva[i]) : "")).join("");
  const bloco = (nome, ents) => par(0, "BLOCK", 8, 0, 2, nome, 10, 0, 20, 0) + ents + par(0, "ENDBLK");
  const insere = (c, nome, x, y, extra = "") => par(0, "INSERT", 8, c, 2, nome, 10, E0 + x, 20, N0 + y) + extra;
  const arquivo = (ents, blocos = "") => par(0, "SECTION", 2, "HEADER", 9, "$UCSNAME", 2, "", 0, "ENDSEC") + (blocos && par(0, "SECTION", 2, "BLOCKS") + blocos + par(0, "ENDSEC")) + par(0, "SECTION", 2, "ENTITIES") + ents + par(0, "ENDSEC", 0, "EOF");
  return { par, linha, poli, bloco, insere, arquivo, k, quadra: (x = 0, y = 0) => [[x, y], [x + 10, y], [x + 10, y + 8], [x, y + 8]] };
})();
const caixaDXF = [X - 0.03, Y - 0.03, X + 0.04, Y + 0.04], leDXF = (t, kind, o = {}) => O.leArquivo(new File([t], "a.dxf"), kind, { E, caixa: caixaDXF, ...o });

test("DXF: camada certa pelo nome, fuso pela área, blocos, curvas e linhas soltas", async () => {
  const { par, linha, poli, bloco, insere, arquivo, k, quadra } = DXF, casa = poli("EDIFICAÇÃO", quadra());
  const tudo = arquivo(casa + poli("LOTES", quadra(-2, -2)) + linha("EIXO-VIA", 0, -5, 90, -5) + linha("MEIO_FIO", 0, -3, 90, -3) + linha("RIO", 0, 50, 9, 60) + par(0, "TEXT", 8, "NOMES", 10, 406911, 20, 6740666, 1, "Rua A"));
  let r = await leDXF(tudo, "roads"); A.equal(r.data.features.length, 1); A.deepEqual(r.camadas.lidas, ["EIXO-VIA"]); A.deepEqual([r.desenho.fuso, r.desenho.sul], [22, true]);
  r = await leDXF(tudo, "buildings"); A.deepEqual(r.camadas.lidas, ["EDIFICAÇÃO"]); perto(r.data.features[0].geometry.coordinates[0][0], [X, Y], 0.1); A.equal(r.data.features[0].geometry.coordinates[0].length, 5);
  // CRLF, milímetros, dentro de um ZIP e com o acento na codificação antiga
  A.equal((await leDXF(tudo.replace(/\n/g, "\r\n"), "roads")).data.features.length, 1);
  k.v = 1000; const mm = arquivo(poli("CASA", quadra())); k.v = 1; perto((await leDXF(mm, "buildings")).data.features[0].geometry.coordinates[0][0], [X, Y], 0.1);
  const z = await O.leArquivo(new File([zip([["leia.txt", "x"], ["base/a.dxf", tudo]])], "a.zip"), "roads", { E, caixa: caixaDXF }); A.equal(z.data.features.length, 1);
  const antigo = Uint8Array.from(tudo, (c) => c.charCodeAt(0)); A.deepEqual((await leDXF(antigo, "buildings")).camadas.lidas, ["EDIFICAÇÃO"]);
  // meio círculo: raio 5, comprimento 5π
  r = await leDXF(arquivo(poli("RUA", [[0, 0], [10, 0]], 0, { 0: 1 })), "roads"); const c = r.data.features[0].geometry.coordinates; let m = 0; for (let i = 1; i < c.length; i++) m += E.distance(c[i - 1], c[i]); A.ok(Math.abs(m - 5 * Math.PI) < 0.1, String(m));
  // bloco na camada 0 herda a camada de quem insere; girado 90 graus, a casa de 10 x 8 fica à esquerda do ponto
  const b = bloco("CASA_A", par(0, "LWPOLYLINE", 8, 0, 90, 4, 70, 1, 10, 0, 20, 0, 10, 10, 20, 0, 10, 10, 20, 8, 10, 0, 20, 8));
  r = await leDXF(arquivo(insere("EDIF", "CASA_A", 0, 0, par(50, 90)) + insere("EDIF", "CASA_A", 100, 0, par(41, -1))+insere("EDIF", "NAO_EXISTE", 5, 5), b), "buildings"); A.equal(r.data.features.length, 2); A.equal(r.data.features[0].properties.camada, "EDIF");
  const q = r.data.features[0].geometry.coordinates[0][2]; A.ok(q[0] < X && q[1] > Y); A.ok(Math.abs(E.distance([X, Y], q) - Math.hypot(10, 8)) < 0.1);
  // quatro linhas soltas fecham uma casa, em qualquer sentido; a que sobra é contada
  r = await leDXF(arquivo(linha("EDIF", 0, 0, 10, 0) + linha("EDIF", 10, 8, 10, 0) + linha("EDIF", 10, 8, 0, 8) + linha("EDIF", 0, 0, 0, 8) + linha("EDIF", 50, 0, 60, 0) + linha("EDIF", 70, 0, 70, 0)), "buildings"); A.equal(r.data.features.length, 1); A.equal(r.desenho.abertas, 2);
  // símbolo repetido em grade: um ponto em cada lugar
  r = await leDXF(arquivo(insere("ABRIGOS", "S", 0, 0, par(70, 2, 71, 2, 44, 100, 45, 100)), bloco("S", par(0, "CIRCLE", 8, 0, 10, 0, 20, 0, 40, 1))), "destinations");
  A.equal(r.data.features.length, 4); A.ok(Math.abs(E.distance(r.data.features[0].geometry.coordinates, r.data.features[3].geometry.coordinates) - 100 * Math.SQRT2) < 0.5);
  // símbolo com atributos é um ponto só; limite do município vale pelo meio do mapa
  r = await leDXF(arquivo(insere("ABRIGOS", "S", 0, 0, par(66, 1, 0, "ATTRIB", 8, 0, 1, "Ginásio", 2, "NOME", 0, "ATTRIB", 8, 0, 1, "300", 2, "CAPACIDADE", 0, "SEQEND")) + par(0, "POINT", 8, "POSTES", 10, 406950, 20, 6740700), bloco("S", par(0, "CIRCLE", 8, 0, 10, 0, 20, 0, 40, 1))), "destinations");
  A.deepEqual(r.data.features.map((f) => [f.geometry.type, f.properties.nome, Number(f.properties.capacidade)]), [["Point", "Ginásio", 300]]);
  const limite = arquivo(poli("LIMITE", [[0, 0], [900, 0], [900, 900]])); A.equal((await leDXF(limite, "aoi", { caixa: null, centro: [X, Y] })).data.features.length, 1); await A.rejects(leDXF(limite, "aoi", { caixa: null, centro: [-46, -23] }), /meio do mapa/);
});

test("DXF em graus, marcas de casa, rua que começa fora da área e bloco repetido demais", async () => {
  const { par, poli, bloco, insere, arquivo, quadra } = DXF, poliG = (c, v, fecha) => par(0, "LWPOLYLINE", 8, c, 90, v.length, 70, fecha) + v.map(([x, y]) => par(10, x, 20, y)).join(""), d = 1e-4;
  // contorno aberto de 10 m em graus continua aberto: não vira triângulo
  await A.rejects(leDXF(arquivo(poliG("EDIF", [[X, Y], [X + d, Y], [X + d, Y + d], [X, Y + d]], 0)), "buildings"), /não tem pontos ou polígonos/);
  A.equal((await leDXF(arquivo(poliG("EDIF", [[X, Y], [X + d, Y], [X + d, Y + d], [X, Y + d]], 1)), "buildings")).data.features[0].geometry.coordinates[0].length, 5);
  // a marca dentro da casa ou na quina é a mesma casa; a marca longe é outra
  const marca = (x, y) => par(0, "POINT", 8, "EDIF", 10, 406910.79 + x, 20, 6740665 + y);
  A.deepEqual((await leDXF(arquivo(poli("EDIF", quadra()) + marca(5, 4) + marca(10, 8) + marca(60, 40)), "buildings")).data.features.map((f) => f.geometry.type), ["Polygon", "Point"]);
  // rua que entra na área por qualquer ponta, rua que só cruza a área e mancha que cobre a área toda
  for (const v of [[[X - 0.04, Y], [X, Y]], [[X, Y], [X - 0.04, Y]], [[X - 0.04, Y], [X + 0.05, Y]]]) A.equal((await leDXF(arquivo(poliG("RUA", v, 0)), "roads")).data.features.length, 1);
  A.equal((await leDXF(arquivo(poli("MANCHA", [[-9000, -9000], [9000, -9000], [9000, 9000], [-9000, 9000]])), "flood")).data.features.length, 1);
  // bloco vazio ou enorme repetido um bilhão de vezes não trava a página
  const t0 = Date.now(), vezes = par(70, 32767, 71, 32767), rua = poli("RUAS", [[0, 0], [50, 0]], 0);
  A.equal((await leDXF(arquivo(rua + insere("RUAS", "V", 0, 0, vezes) + insere("RUAS", "V", 0, 0, par(70, "1e999")), bloco("V", "")), "roads")).data.features.length, 1);
  await A.rejects(leDXF(arquivo(rua + insere("RUAS", "T", 0, 0, vezes), bloco("T", insere("0", "NADA", 0, 0))), "roads"), /itens demais/); A.ok(Date.now() - t0 < 4000);
  // ângulo infinito ou de um bilhão de voltas e curva de grau absurdo, em arquivo danificado, também não
  const arco = (b) => par(0, "ARC", 8, "RUAS", 10, 406910.79, 20, 6740665, 40, 20, 50, 0, 51, b), nos = 6001, curva = par(0, "SPLINE", 8, "RUAS", 71, 3000) + Array.from({ length: nos + 3000 }, (_, i) => par(40, i)).join("") + Array.from({ length: nos - 1 }, (_, i) => par(10, 406910.79 + i / 100, 20, 6740665)).join("");
  for (const x of [arco("1e999"), arco("nada"), curva]) A.ok((await leDXF(arquivo(rua + x), "roads")).data.features.length >= 1);
  const voltas = (await leDXF(arquivo(arco(360 * 1e9 + 90)), "roads")).data.features[0].geometry.coordinates; let m = 0; for (let i = 1; i < voltas.length; i++) m += E.distance(voltas[i - 1], voltas[i]); A.ok(Math.abs(m - 10 * Math.PI) < 0.1, String(m)); A.ok(Date.now() - t0 < 8000);
  // a altitude antes das coordenadas não atrapalha
  perto((await O.leArquivo(new File([`105.2;${Y};${X}\n106.3;${Y};${X + 0.001}`], "a.csv"), "destinations", { E, caixa: caixaDXF })).data.features[0].geometry.coordinates, [X, Y], 0.1);
});

test("DXF que não dá para ler diz o motivo, nas três línguas", async () => {
  const { par, linha, poli, bloco, insere, arquivo, quadra } = DXF, rua = arquivo(linha("RUAS", 0, 0, 50, 0));
  for (const [t, kind, erro, o] of [[rua, "roads", /não diz em que referência/, { caixa: null }], [rua.slice(0, -30), "roads", /incompleto ou danificado/], ["isto não\né um DXF\n", "roads", /incompleto ou danificado/], [arquivo(linha("A1", 0, 0, 9, 0) + linha("B2", 0, 9, 9, 9)), "roads", /2 camadas, e pelo nome.*A1, B2/],
    [arquivo(par(0, "LINE", 8, "RUAS", 10, 0, 20, 0, 11, 90, 21, 5)), "roads", /nenhuma referência conhecida/], [arquivo(linha("EDIF", 0, 0, 5, 0)), "buildings", /não tem pontos ou polígonos/], [arquivo(poli("EDIF", quadra(), 0)), "flood", /não tem polígonos/],
    [arquivo(insere("RUAS", "B0", 0, 0), [0, 1, 2, 3, 4, 5].map((i) => bloco("B" + i, i < 5 ? par(0, "INSERT", 8, 0, 2, "B" + (i + 1), 10, 1, 20, 1, 70, 30, 71, 30) : par(0, "LINE", 8, 0, 10, 0, 20, 0, 11, 9, 21, 9))).join("")), "roads", /itens demais/]]) {
    let msg = ""; await leDXF(t, kind, o).catch((e) => (msg = e.message)); A.match(msg, erro); for (const l of ["en", "es"]) A.notEqual(I.tr(msg, l), msg, l + ": " + msg);
  }
  // bloco que chama a si mesmo não trava
  A.ok((await leDXF(arquivo(insere("RUAS", "B", 0, 0), bloco("B", par(0, "INSERT", 8, 0, 2, "B", 10, 1, 20, 1, 0, "LINE", 8, 0, 10, 0, 20, 0, 11, 9, 21, 9))), "roads")).data.features.length < 20);
});

test("listas soltas: sem títulos, graus em colunas e WKT puro", async () => {
  const abre = async (t, o = {}, nome = "a.csv", kind = "destinations") => (await O.leArquivo(new File([t], nome), kind, { E, caixa: caixaDXF, ...o })).data.features, v = (n) => String(n).replace(".", ","), certo = (fs, nome) => { perto(fs[0].geometry.coordinates, [X, Y], 0.5); A.equal(fs[0].properties.nome, nome); };
  const x2 = X + 0.001;
  for (const [t, nome] of [[`${Y}, ${X}`], [`${Y},${X}\n${Y},${x2}`], [`${X} ${Y}\n${x2} ${Y}`], [`Escola A;${v(Y)};${v(X)}\nIgreja;${v(Y)};${v(x2)}`, "Escola A"], [`${Y}\t${X}\tEscola A\n${Y}\t${x2}\tIgreja`, "Escola A"], ["406910.79 6740665.00\n406920 6740700"], ["6740665,00;406910,79;Escola A\n6740700,00;406920,00;Igreja", "Escola A"], ["29°27'36\"S 51°57'36\"W"], [`Escola A;${Y}, ${X}\nIgreja;${Y}, ${x2}`, "Escola A"], [`Escola A,"${Y}, ${X}"`, "Escola A"]]) certo(await abre(t, {}, "a.txt"), nome);
  const titulo = await abre(`Ponto;Coord 1;Coord 2\nA;${v(Y)};${v(X)}`); A.equal(titulo.length, 1); A.equal(titulo[0].properties.ponto, "A");
  await A.rejects(abre(`${Y},${X}`, { caixa: null }), /não tem títulos/); await A.rejects(abre("-10.1,-40.2"), /área marcada/); await A.rejects(abre("1,1001,2002\n2,1002,2003"), /coluna latitude/);
  // sem sinal: o lado vem da coluna N/S ou da área marcada
  for (const t of ["nome,lat_g,lat_m,lat_s,lon_g,lon_m,lon_s\nA,-29,27,36,-51,57,36", "nome;Grau Lat;Min Lat;Seg Lat;Grau Long;Min Long;Seg Long\nA;29;27;36,0;51;57;36,0", "nome,lat_deg,lat_min,lat_sec,lat_dir,lon_deg,lon_min,lon_sec,lon_dir\nA,29,27,36,S,51,57,36,W"]) certo(await abre(t), "A");
  // lado escrito só em algumas linhas: as outras seguem a área; sem área, ficam sem coordenada; em coluna com sinal, sem sinal é positivo
  const misto = "nome;lat_g;lat_m;lat_s;lat_dir;lon_g;lon_m;lon_s;lon_dir\nA;29;27;36;S;51;57;36;W\nB;29;27;36;;51;57;36;";
  for (const f of await abre(misto)) perto(f.geometry.coordinates, [X, Y], 0.5); A.equal((await abre(misto)).length, 2); A.equal((await abre(misto, { caixa: null })).length, 1);
  A.deepEqual((await abre("nome;lat_g;lat_m;lon_g;lon_m\nA;-0;30;-51;30\nB;1;30;-51;30", { caixa: null })).map((f) => f.geometry.coordinates), [[-51.5, -0.5], [-51.5, 1.5]]);
  // no nordeste do mundo, o "N" e o "E" da linha de dados não são os títulos Norte e Este
  perto((await abre("nome,lat_g,lat_m,lat_s,lat_dir,lon_g,lon_m,lon_s,lon_dir\nA,65,42,11,N,11,52,32,E", { caixa: [11.8, 65.6, 11.9, 65.8] }))[0].geometry.coordinates, [11.875556, 65.703056], 0.5);
  await A.rejects(abre("nome,lat_g,lat_m,lon_g,lon_m\nA,29,27.6,51,57.6", { caixa: null }), /Norte ou Sul/);
  A.equal((await abre(`POINT(${X} ${Y})\nPOINT(${x2} ${Y})\n`, {}, "a.wkt")).length, 2); A.equal((await abre(`SRID=4326;MULTIPOLYGON(((${anel().map((p) => p.join(" ")).join(",")})))`, { caixa: null }, "a.txt", "aoi")).length, 1); await A.rejects(abre(`POINT(${X} ${Y}`, {}, "a.wkt"), /incompleto/);
  for (const m of ["A lista de coordenadas não tem títulos nas colunas. Marque primeiro a área de interesse, para a página saber qual é a latitude, ou escreva latitude e longitude na primeira linha.", "As alturas estavam em pés e foram convertidas para metros."]) for (const l of ["en", "es"]) A.notEqual(I.tr(m, l), m);
});

test("relevo em pés vira metros só quando o arquivo declara a unidade; Porto Alegre tem projeção própria", async () => {
  const geo = 'GEOGCS["g",DATUM["D_WGS_1984",SPHEROID["e",6378137,298.257223563]],PRIMEM["p",0],UNIT["Degree",0.0174532925199433]]', asc = "ncols 2\nnrows 2\nxllcorner 10\nyllcorner 45\ncellsize 0.01\nNODATA_value -9999\n100 200\n-9999 300\n";
  for (const [u, pe] of [["1.0", 1], ["0.3048", 0.3048], ["0.3048006096012192", 1200 / 3937]]) {
    let g = null; const prj = `COMPD_CS["c",${geo},VERT_CS["h",VERT_DATUM["d",2005],UNIT["u",${u}]]]`, [f] = await O.arquivosDeRelevo([new File([asc], "a.asc"), new File([prj], "a.prj")], { escreve: (x) => ((g = x), new Uint8Array(4)) });
    A.ok([100, 200, NaN, 300].every((v, i) => (Number.isNaN(v) ? Number.isNaN(g.values[i]) : Math.abs(g.values[i] - v * pe) < 1e-3)), u); A.equal(!!f.emPes, pe !== 1);
  }
  await A.rejects(O.arquivosDeRelevo([new File([asc], "a.asc"), new File([`COMPD_CS["c",${geo},VERT_CS["h",VERT_DATUM["d",2005],UNIT["jarda",0.9144]]]`], "a.prj")], { escreve: () => new Uint8Array(4) }), /cotas não estão em metros/);
  for (const [u, pe] of [["ft", 0.3048], ["US survey foot", 1200 / 3937], ["us-ft", 1200 / 3937], [9002, 0.3048], [9003, 1200 / 3937], ["m", null], [9001, null], ["yard", null]]) A.equal(O.peEmMetros(u), pe, String(u));
  // o GDAL grava só o código da referência de altitude (6360 e 8228 são em pés): lidas como metros, as cotas ficariam 3,28 vezes maiores
  for (const [k, pe] of [[{}, 1], [{ VerticalCSTypeGeoKey: 5703 }, 1], [{ VerticalCSTypeGeoKey: 6360 }, 1200 / 3937], [{ VerticalCSTypeGeoKey: 8228 }, 0.3048], [{ VerticalUnitsGeoKey: 9001 }, 1], [{ VerticalUnitsGeoKey: 9030 }, null], [{ VerticalCitationGeoKey: "NAVD88 height - Geoid18 (ftUS)|" }, 1200 / 3937], [{ GTCitationGeoKey: "NAD83 / UTM zone 18N + NAVD88 height (ft)" }, 0.3048], [{ GTCitationGeoKey: "NAD83 / Florida East (ftUS)" }, 1]]) A.equal(O.unidadeDaCota(k), pe, JSON.stringify(k));
  for (const [k, m] of [[{}, false], [{ VerticalCSTypeGeoKey: 5703 }, true], [{ VerticalCSTypeGeoKey: 3855 }, true], [{ VerticalCSTypeGeoKey: 6360 }, false], [{ VerticalCSTypeGeoKey: 5103 }, false], [{ VerticalCSTypeGeoKey: 32767 }, false], [{ VerticalUnitsGeoKey: 9001 }, true], [{ VerticalUnitsGeoKey: 9002, VerticalCSTypeGeoKey: 5703 }, false]]) A.equal(O.cotaEmMetros(k), m, JSON.stringify(k));
  for (const k of [{ VerticalCSTypeGeoKey: 5715 }, { VerticalCSTypeGeoKey: 6357, VerticalUnitsGeoKey: 9001 }, { VerticalCitationGeoKey: "MSL depth" }]) A.throws(() => O.unidadeDaCota(k), /profundidade/);
  A.throws(() => O.dePRJ(`COMPD_CS["c",${geo},VERT_CS["h",VERT_DATUM["d",2005],UNIT["metre",1],AXIS["Depth",DOWN]]]`), /profundidade/);
  // conferido com o PROJ
  for (const [c, p, m] of [[10665, [-51.2, -30.03], [280708.6276, 1676560.7883]], [10773, [-47.81, -21.18], [12230.5388, 27214.361]]]) { const r = O.referenciaRaster({ ProjectedCSTypeGeoKey: c }), q = r.ida(p); A.ok(Math.hypot(q[0] - m[0], q[1] - m[1]) < 1e-3); perto(r.volta(q), p); }
});

// geodatabase gravado pelo GDAL em SAD 69 / UTM 22S: casas (com buraco, sem desenho e longe daqui) e ruas
const GDB = "UEsDBBQAAAAIAAQMnF3jC1N+4QAAAFwBAAAYAAAAdi5nZGIvYTAwMDAwMDAxLmdkYnRhYmxlY2ZgYOACYicgZmVAgBhGCG0O5XMDsbuLo4+CsZ6hkZ4JSDkLSByojJmByZPBhYGBjYWJxY8hkSGXIRUouQCsgsuNIZMhByjgxpDPUASUSmQoAWpiYWG4t3bfezGgGkF3F6f44MriktRc58SSxJz8dJCx/CBngWRcnEJK81JBQiIgYbDigsSSzMScoNS0YpA4HxBzgsQ9gUaARYSAmBcmElJZkAoWlQJiUZhoUGoO0JD8vOKMzAKwrBwQS2KThesXBtkFUhGUWpCTmZzok5/OBA081uTE4kSwIk6Qr4tKIRwAUEsDBBQAAAAIAAQMnF1M/0krQQAAACAQAAAYAAAAdi5nZGIvYTAwMDAwMDAxLmdkYnRhYmx47ctBDcAgFATRT8qhqZS6QAGK0IGHyqgGVFQFQ4KJJvOSue0eEZHookyNOj300qCPTkY3FarrIEmSJEmSfi3tlglQSwMEFAAAAAgABAycXYtjTF6YAgAAIgUAABgAAAB2LmdkYi9hMDAwMDAwMDkuZ2RidGFibGWVVE1rE1EUPU1mWqP9AQU30pWLGkzTpmbVjk3sB0lTmhT8oITapmkkzYBJdVsEURfBCIKQhRbdKCi4UXSjkbpzJyK4qVJxXduFFCrUc+9MklJoi/PmvfvezL3nnnvezPMC8LL3G4CJ5tXpLvrc9TH2oYgVOxH0B7r9PeLOG4ZXrJnEMCyMIwq0oW3WO44JJDCKQSRxCZ0cLUSQRgBhhNjTmEQKcdqLsFFAhrNutiR9uzBEnATHerQzS7PbWEQJ85xbWGDUVeQwg2kiNLEFIcL3KeaIa3zkv2KTrGOYDKSCEcY6DCaUgePXx1mK8YuMFYQS0WY1NoQg356hXwin4WfvYlVhPvHT9mKKrQuizgi5RV1+Q8TKsBVwXTnNK5YTL/6TGKN/yq0lg6zr3/QKMGsP8YOaTTIJ0zCfBdmaWWVPolQzRbwEUQVRKhEVirimqhR1N+I6d6qzOet0MSyiWMo9pRoJwjl65d24KOdFxuSImFWGveRXb/WKDscZ06yyX02kwC6kw9EGVdGSVpdvVJTjTuW0XkE8pUodjJNUFfLKShjONBRx1A9rCx2AEFMVc+yLzC44CczpKHyyWuH+Oy68S8rd0cDxmeKPhtrOzs73D03L6/bKgNorW7X91n+fbXyOXx7v32vl9cmvHRbNwK3XF8Tizc/jYmt3ZN3SOB16Bo4kcHbXxxQBWg2PUaAy8m/J2dDC88S3oFJNs2xbP9oinxsmVl+8Wz9PnK2YedRTWX9+/+6GUfv0qLy9adSq7cvlVrOy+u3pwzXf0oP31T+/fFiuti+96gB+VNtrtJVy68svXt4Ah99iOZij9soTW04zOby2PXKsSZKgabRU3q7duLcnSWXz483HjRzEZ5Z6BjNmF7IZqfgfUEsDBBQAAAAIAAQMnF2TmfyMKgAAACAUAAAYAAAAdi5nZGIvYTAwMDAwMDA5LmdkYnRhYmx47cTBCQAgDACxirq0g/p1FVtwCkngrkdEy3o2szVyu3ZqAAAAAMBn2qtcUEsDBBQAAAAIAAQMnF3/mPiVRAIAAJsEAAAYAAAAdi5nZGIvYTAwMDAwMDBhLmdkYnRhYmxllVRBaxNREP7ibqzFq4LH0osgaTBNk5pTu3ZjWmm6Ibs9qJRQ25iuxARMoteeRA/qxZOKeLQHJSfBi0T0D6jgSRQEwZvWgwgW4jezm24R2uK+zJt5+2a++WZe9hkAYpTjJhBH9DwwAz0Zrg9TCrY1P5JOpsaTE+IuHoZBQdzFLCyUkAeGMLRqlFCGg7OYgYsLGOVswUYFKeSQpVSwCA9F6vNoooEqrXEOl74JFIjjcB5EB1aF0kQHbazRtnCFUVfhYwXLRIiwBcHmvsccRY23/yvWZR2zZCAVzDE2YFBWBoHfJC2P8R3GCkKbaKsam0Wau6fol8VJJCkJVpXjmyR1BkscCUh35sgtH/IrEKvK0cB15bSmWEG8+C9igf5eWEsVtdA/8kox6wTx05pNMgnTHN+lOaKsciZ5dtMjnkNUQZRKpAstXNOutPQ0imoH1TVpjYYYFlEs5e5pjwThDL3qYVyedosxPhFryjBDfoMxqGh/nAXNKucVIaV2IO2PNqMdbWt19e2KfJ6Ur/UK4ph2am8cV7tQV1bCcGW7I0H3czqyeyDMaxd9SofZBcfBJZ2FT00r3P3EhXdbuQc9CHyW+KGh1+/3P7+KNJ+br6dVX/7d2229tbH5rnixNPWvlu0jH45Zom88P6f6cbDu3ZF1bHA5rFvThxyc3vFnsoGD5gGzwc7ItyV3Q4z3yaenL79nGLA1Zhix3reNe3c3zR9vHt7+89PsPjvK3/rb908efRnu3npx/9fX4e7HEwCneLmzPGL9BVBLAwQUAAAACAAEDJxdpu68kiYAAAAgFAAAGAAAAHYuZ2RiL2EwMDAwMDAwYS5nZGJ0YWJseO3YAQkAIBAEwRO1qP1D+IKWkBnYEtuTtNus1ggAAAAA8LH3A48NUEsBAhQDFAAAAAgABAycXeMLU37hAAAAXAEAABgAAAAAAAAAAAAAAKSBAAAAAHYuZ2RiL2EwMDAwMDAwMS5nZGJ0YWJsZVBLAQIUAxQAAAAIAAQMnF1M/0krQQAAACAQAAAYAAAAAAAAAAAAAACkgRcBAAB2LmdkYi9hMDAwMDAwMDEuZ2RidGFibHhQSwECFAMUAAAACAAEDJxdi2NMXpgCAAAiBQAAGAAAAAAAAAAAAAAApIGOAQAAdi5nZGIvYTAwMDAwMDA5LmdkYnRhYmxlUEsBAhQDFAAAAAgABAycXZOZ/IwqAAAAIBQAABgAAAAAAAAAAAAAAKSBXAQAAHYuZ2RiL2EwMDAwMDAwOS5nZGJ0YWJseFBLAQIUAxQAAAAIAAQMnF3/mPiVRAIAAJsEAAAYAAAAAAAAAAAAAACkgbwEAAB2LmdkYi9hMDAwMDAwMGEuZ2RidGFibGVQSwECFAMUAAAACAAEDJxdpu68kiYAAAAgFAAAGAAAAAAAAAAAAAAApIE2BwAAdi5nZGIvYTAwMDAwMDBhLmdkYnRhYmx4UEsFBgAAAAAGAAYApAEAAJIHAAAAAA==";
test("geodatabase do ArcGIS em ZIP: camada, atributos, buraco, área marcada e referência antiga do Brasil", async () => {
  const zip = Uint8Array.from(Buffer.from(GDB, "base64")), caixa = [-52, -29.5, -51.9, -29.4];
  const r = await le(zip, "v.gdb.zip", "buildings", caixa); A.equal(r.data.features.length, 1); A.equal(r.longe, 1); A.equal(r.vazias, 1); A.equal(r.antiga, "SAD 69"); A.deepEqual(r.camadas, null);
  const [f] = r.data.features; A.equal(f.properties.nome, "João"); A.equal(f.properties.moradores, 3); A.equal(f.geometry.coordinates.length, 2);
  // PROJ com -67,35 3,88 -38,22: 406922, 6740509 em SAD 69
  for (const p of f.geometry.coordinates[0]) A.ok(E.distance(p, [-51.9604154, -29.4618001]) < 25, String(p));
  A.equal((await le(zip, "v.zip", "buildings")).data.features.length, 2); // sem área, entram todas
  const ruas = await le(zip, "v.zip", "roads", caixa); A.equal(ruas.data.features[0].geometry.coordinates.length, 3); A.equal(ruas.data.features[0].properties.nome, "Rua A");
  for (const n of ["a00000009.gdbtable", "a00000009.gdbtablx", "a.freelist"]) await A.rejects(le("x", n, "roads"), /pasta \.gdb inteira/);
  const curto = O.fazZip([["a00000001.gdbtable", new Uint8Array(20)], ["a00000001.gdbtablx", new Uint8Array(20)]]); await A.rejects(le(curto, "v.zip", "roads"), /geodatabase está incompleto/);
});

test("arcos do geodatabase viram pedaços de linha do lado certo", () => {
  const meio = (a, b, c) => { const l = O.entortaGDB(a, b, c); return l[(l.length - 1) / 2]?.map((x) => +x.toFixed(6)); };
  A.deepEqual(meio([1, 0], [-1, 0], { arco: [0, 1], bits: 128 }), [0, 1]); A.deepEqual(meio([1, 0], [-1, 0], { arco: [0, -1], bits: 128 }).map((x) => x + 0), [0, -1]); // ponto no meio do arco
  A.deepEqual(meio([1, 0], [-1, 0], { arco: [0, 0], bits: 8 }), [0, 1]); A.deepEqual(meio([1, 0], [-1, 0], { arco: [0, 0], bits: 0 }).map((x) => x + 0), [0, -1]); // centro: anti-horário e horário
  A.equal(O.entortaGDB([1, 0], [1, 0], { arco: [0, 0], bits: 8 }).length, 35); A.deepEqual(O.entortaGDB([1, 0], [2, 0], { arco: [0, 0], bits: 32 }), []);
  A.deepEqual(O.entortaGDB([0, 0], [1, 0], { bezier: [[0, 1], [1, 1]] })[3], [0.5, 0.75]);
});

test("MapInfo em MIF e MID: desenhos, tabela, referência e buracos", async () => {
  const cab = (cs, extra = "") => `Version 450\r\nCharset "WindowsLatin1"\r\nDelimiter ","\r\n${cs}${extra}Columns 2\r\n  nome Char(30)\r\n  moradores Integer\r\nData\r\n\r\n`,
    utm = 'CoordSys Earth Projection 8, 104, "m", -51, 0, 0.9996, 500000, 10000000\r\n', latin = (t) => new Uint8Array(Buffer.from(t, "latin1"));
  const q = (x, y, a) => `  5\r\n${x} ${y}\r\n${x + a} ${y}\r\n${x + a} ${y + a}\r\n${x} ${y + a}\r\n${x} ${y}\r\n`;
  const mif = latin(cab(utm) + "Region 3\r\n" + q(406925, 6740512, 3) + q(406922, 6740509, 20) + q(407000, 6740509, 5) + "    Pen (1,2,0)\r\n    Brush (2,16777215,16777215)\r\n    Center 406932 6740519\r\nNone\r\n"), mid = latin('"João, o ""Zé""",3\r\n"B",\r\n');
  const junto = await O.umArquivo([new File([mif], "casas.MIF"), new File([mid], "casas.MID")]), r = await O.leArquivo(junto, "buildings", { E, lerShape: null, caixa: null });
  A.equal(junto.rotulo, "casas.MIF"); A.equal(r.vazias, 1); const [f] = r.data.features; A.equal(f.properties.nome, 'João, o "Zé"'); A.equal(f.properties.moradores, 3);
  A.equal(f.geometry.type, "MultiPolygon"); A.deepEqual(f.geometry.coordinates.map((p) => p.length), [2, 1]); // o buraco vinha antes do contorno
  perto(f.geometry.coordinates[0][0][0], O.conversorCRS("EPSG:32722")([406922, 6740509]));
  const linhas = await le(latin(cab("CoordSys Earth Projection 1, 104\r\n") + `Line ${X} ${Y} ${X + 0.001} ${Y}\r\n    Pen (1,2,0)\r\nPline 3\r\n${X} ${Y}\r\n${X} ${Y + 0.001}\r\n${X + 0.001} ${Y + 0.001}\r\n    Smooth\r\nPline Multiple 2\r\n2\r\n${X} ${Y}\r\n${X} ${Y - 0.001}\r\n2\r\n${X} ${Y}\r\n${X - 0.001} ${Y}\r\n`), "r.mif", "roads");
  A.deepEqual(linhas.data.features.map((x) => x.geometry.type), ["LineString", "LineString", "MultiLineString"]);
  const ponto = async (cs, x, y) => (await le(latin(cab(cs + "\r\n") + `Point ${x} ${y}\r\n    Symbol (35,0,12)\r\n`), "p.mif", "destinations"));
  // Holanda: o QGIS escreve WGS 84 (104), mas a projeção é a oficial do país; SAD 69 é o número 92
  perto((await ponto('CoordSys Earth Projection 31, 104, "m", 5.38763888888889, 52.1561605555556, 0.9999079, 155000, 463000', 155000, 463000)).data.features[0].geometry.coordinates, [5.387206, 52.155174], 1);
  const sad = await ponto('CoordSys Earth Projection 8, 92, "m", -51, 0, 0.9996, 500000, 10000000', 406922, 6740509); A.equal(sad.antiga, "SAD 69"); perto(sad.data.features[0].geometry.coordinates, O.projeta(O.defineNacional("EPSG:29192")).volta([406922, 6740509]));
  // a projeção oficial da Holanda com as coordenadas em quilômetros
  perto((await ponto('CoordSys Earth Projection 31, 104, "km", 5.38763888888889, 52.1561605555556, 0.9999079, 155, 463', 155, 463)).data.features[0].geometry.coordinates, [5.387206, 52.155174], 1);
  // linha sem nenhum atributo continua valendo pelo seu desenho; o alfabeto é o que o arquivo declara
  const baltico = async (tabela, charset) => O.leArquivo(await O.umArquivo([new File([Buffer.concat([Buffer.from(cab("CoordSys Earth Projection 1, 104\r\n").replace("WindowsLatin1", charset)), Buffer.from(`Point 21 55\r\nPoint 21.1 55\r\n`)])], "b.mif"), new File([tabela], "b.mid")]), "destinations", { E, lerShape: null, caixa: null });
  const v = await baltico(Buffer.concat([Buffer.from(",\r\n\""), Buffer.from([0xd0]), Buffer.from('ilut'), Buffer.from([0xeb]), Buffer.from('",2\r\n')]), "WindowsBaltic");
  A.deepEqual(v.data.features.map((x) => [x.properties.nome, x.properties.moradores]), [["", null], ["Šilutė", 2]]);
  // pés, e o Gauss-Krüger alemão com o datum que o QGIS não soube dizer
  perto((await ponto('CoordSys Earth Projection 3, 74, "survey ft", -74, 40.1666666666667, 40.6666666666667, 41.0333333333333, 984250, 0', 1252460.5525647984, 263192.27519998315)).data.features[0].geometry.coordinates, [-73.03, 40.885], 0.1);
  for (const cs of ['CoordSys Earth Projection 8, 104, "m", 9, 0, 1, 3500000, 0', 'CoordSys NonEarth Units "m" Bounds (0, 0) (1, 1)', 'CoordSys Earth Projection 29, 115, "m", 10, 52, 90', 'CoordSys Earth Projection 8, 62, "m", -87, 0, 0.9996, 500000, 0', 'CoordSys Earth Projection 1, 28']) await A.rejects(ponto(cs, 3500000, 5000000), /não converte com segurança/, cs);
  await A.rejects(le(mid, "casas.mid", "buildings"), /só a tabela do MapInfo/); await A.rejects(le(mif.subarray(0, 300), "casas.mif", "buildings"), /MapInfo está incompleto/);
});

test("planilha em UTM com o fuso escrito dispensa a área; hemisfério duvidoso continua pedindo", async () => {
  const pontos = async (t) => { const r = await le(t, "a.csv", "destinations"); return [r.data.features.map((f) => f.geometry.coordinates), r.utm]; };
  let [p, u] = await pontos("nome;Huso;X;Y\na;30;440000;4474000\nb;29;500000;4300000"); perto(p[0], [-3.70725, 40.41455], 30); perto(p[1], [-9, 38.84876], 30); A.deepEqual(u, { fuso: "29/30", sul: false });
  for (const t of ["nome;UTM X;UTM Y;Zona\na;406922;6740509;22J", "nome;Este;Norte;Zona UTM\na;406922;6740509;22S", "nome;X;Y;Fuso;Hemisfério\na;406922;6740509;22;Sul"]) { [p, u] = await pontos(t); perto(p[0], [-51.9599, -29.4614], 30); A.deepEqual(u, { fuso: 22, sul: true }); }
  [p] = await pontos("nome;X (ETRS89 H30);Y (ETRS89 H30)\na;440000;4474000"); perto(p[0], [-3.70725, 40.41455], 30);
  for (const t of ["nome;X;Y;Fuso\na;406922;6740509;22", "nome;X;Y;Zona\na;440000;4474000;Centro", "nome;X;Y;Zona\na;290000;4100000;18S", "nome;X;Y;Huso\na;440000;4474000;30T\nb;440000;4474000;"]) await A.rejects(le(t, "a.csv", "destinations"), /Marque primeiro a área/, t);
});
test("capacidade escrita como aproximada ou máxima vale o número; faixa e texto continuam recusados", async () => {
  const cap = async (v) => (await le("nome;lat;lon;capacidade\na;-29;-51;" + v, "a.csv", "destinations")).data.features[0].properties.capacidade;
  for (const [v, n] of [["aprox. 200", 200], ["~1.200", 1200], ["200 (aprox.)", 200], ["até 300 pessoas", 300], ["Cerca de 80", 80], ["máx. 50", 50], ["hasta 40 personas", 40]]) A.equal(+(await cap(v)), n, v);
  for (const v of ["100 a 200", "caro 200", "mapa 3"]) await A.rejects(cap(v), /Capacidade/, v);
});
// lugares certos calculados com o PROJ pelas operações publicadas na base EPSG
test("referências nacionais antigas: o ponto cai no lugar que o PROJ dá, e a página avisa a folga", async () => {
  for (const [cod, nome, xy, certo] of [
    [23030, "ED50", [704964.74, 4472844.64], [-0.5868108, 40.3791387]],
    [31467, "DHDN", [3555253.68, 5837909.69], [9.8157493, 52.6712551]],
    [27562, "NTF", [113392.9, 85508.82], [-3.9059048, 45.5959124]],
    [3912, "MGI 1901", [392326.13, 167253.22], [13.5887029, 46.6405779]],
    [2169, "LUREF", [61306.59, 65966.03], [5.9099093, 49.5281184]],
    [3021, "RT90", [1532384.94, 7045425.53], [16.4556034, 63.5159003]],
    [2393, "KKJ", [3571878.69, 6734368.47], [28.3135295, 60.7130549]],
    [28407, "Pulkovo 1942", [7319436.54, 5892272.33], [36.3006063, 53.1271004]],
    [3405, "VN-2000", [724874.79, 993335.16], [107.0471665, 8.9795884]],
    [2097, "Korean 1985", [122931.77, 312422.43], [126.1398007, 36.3094917]],
    [26191, "Merchich", [552130.73, 544806.12], [-4.823982, 35.5032037]],
    [22195, "Campo Inchauspe", [5534931.93, 6702882.4], [-59.6392644, -29.8117167]],
  ]) {
    perto(O.projeta(O.defineNacional("EPSG:" + cod)).volta(xy), certo, 0.05);
    const r = await O.leArquivo(new File([JSON.stringify({ ...fc([feat("Point", xy)]), ...crs("urn:ogc:def:crs:EPSG::" + cod) })], "a.geojson"), "destinations", { E, lerShape: async (u) => { const d = new TextDecoder().decode(u).match(/\+proj=[^\0]*?\+no_defs/)[0]; return fc([feat("Point", O.projeta(d).volta(xy))]); } });
    A.equal(r.antiga, nome); A.ok(r.folga > 0); perto(r.data.features[0].geometry.coordinates, certo, 0.05);
  }
});
test("planilha em metros numa referência antiga (Rechtswert e Hochwert) é achada pela área e avisa a folga", async () => {
  for (const [epsg, x, y, certo] of [[31467, 3472601.9, 5849495.7, [8.592928, 52.777486]], [31256, -90733.8, 328536.8, [15.114189, 48.08882]], [27572, 315268.4, 2250189.7, [-1.422314, 47.190178]], [3021, 1409606.9, 7360577.0, [13.787575, 66.330954]], [2393, 3433880.6, 6753539.2, [25.779186, 60.885995]]]) {
    const r = await le(`Name;Rechtswert;Hochwert\nA;${x};${y}`, "a.csv", "destinations", [certo[0] - 0.05, certo[1] - 0.05, certo[0] + 0.05, certo[1] + 0.05]);
    A.equal(r.nacional, epsg); A.ok(r.antiga && r.folga > 0, String(epsg)); perto(r.data.features[0].geometry.coordinates, certo, 0.3);
  }
});
test("MapInfo em referência antiga: vale o número do datum ou a projeção própria do país, e o caso duplo é avisado", async () => {
  const mif = (cs, x, y) => O.leArquivo(new File([`Version 300\n${cs}\nColumns 1\n  nome Char(9)\nData\n\nPoint ${x} ${y}\n`], "a.mif"), "destinations", { E, lerShape: null });
  for (const [cs, cod, nome] of [['8, 28, "m", -3, 0, 0.9996, 500000, 0', 23030, "ED50"], ['3, 1002, "m", 0, 46.8, 45.8989188870166, 47.6960144029662, 600000, 200000', 27562, "NTF"], ['24, 1016, "m", 27, 0, 1, 3500000, 0', 2393, "KKJ"], ['8, 1021, "m", 15, 0, 0.9999, 500000, -5000000', 3912, "MGI 1901"], ['8, 104, "m", 6, 0, 1, 2500000, 0', 31466, "DHDN"]]) {
    const { x, y, certo } = {"23030": {"x": 704964.7403377771, "y": 4472844.644859197, "certo": [-0.5868107834351297, 40.37913871892946]}, "27562": {"x": 113392.90191698784, "y": 85508.82057901994, "certo": [-3.905904845307861, 45.59591244121458]}, "2393": {"x": 3571878.685068747, "y": 6734368.474478903, "certo": [28.313529512851357, 60.71305490913907]}, "3912": {"x": 392326.1300616376, "y": 167253.21993601508, "certo": [13.588702925460836, 46.640577942160256]}, "31466": {"x": 2564622.5782929026, "y": 5838870.38469702, "certo": [6.954884813406988, 52.67884364472465]}}[cod], r = await mif("CoordSys Earth Projection " + cs, x, y);
    A.equal(r.antiga, nome, cs); A.equal(r.duvida, false); perto(r.data.features[0].geometry.coordinates, certo, 0.6);
  }
  // Coreia: a referência atual e a antiga têm a mesma projeção, e o arquivo diz WGS 84
  const r = await mif('CoordSys Earth Projection 8, 104, "m", 127, 38, 1, 200000, 500000', 200000, 450000); A.equal(r.duvida, true); A.equal(r.antiga, null);
});
test("SAD 69 e Córrego Alegre vão para SIRGAS 2000 com os números do IBGE; projeção em pés e .prj oficial sem troca de datum", async () => {
  const NY = [998114.0406406655, 194309.29569897076]; // conferido com o PROJ
  for (const [c, x, y] of [[29192, 406922, 6740509], [22522, 406922, 6740509]]) { const p = O.projeta(O.defineNacional("EPSG:" + c)), a = p.volta([x, y]), b = O.conversorCRS("EPSG:32722")([x, y]); A.ok(E.distance(a, b) > 30 && E.distance(a, b) < 120, c + " " + E.distance(a, b)); const q = p.ida(a); A.ok(Math.hypot(q[0] - x, q[1] - y) < 1e-3); }
  A.equal(O.defineNacional("EPSG:5524"), null); A.equal(O.defineNacional("EPSG:5537"), null); // o Córrego Alegre de 1961 não tem números próprios
  const prj = (d, e, p = "") => `${p}GEOGCS["g",DATUM["${d}",SPHEROID["e",${e}]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]`;
  A.match(O.dePRJ(prj("D_South_American_1969", "6378160.0,298.25")), /^\+proj=longlat .*\+towgs84=-67\.35,3\.88,-38\.22$/); A.match(O.dePRJ(prj("Corrego_Alegre_1970-72", "6378388,297")), /-206\.05,168\.28,-3\.82$/);
  for (const d of ["D_Corrego_Alegre_1961", "D_European_1950", "D_North_American_1927"]) A.throws(() => O.dePRJ(prj(d, "6378388.0,297.0")), /não reconhece a referência/);
  const ny = prj("D_North_American_1983", "6378137.0,298.257222101", 'PROJCS["NY",') + ',PROJECTION["Lambert_Conformal_Conic"],PARAMETER["False_Easting",984250.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",-74.0],PARAMETER["Standard_Parallel_1",40.66666666666666],PARAMETER["Standard_Parallel_2",41.03333333333333],PARAMETER["Latitude_Of_Origin",40.16666666666666],UNIT["Foot_US",0.3048006096012192]]';
  const p = O.projeta(O.dePRJ(ny)), [px, py] = p.ida([-73.95, 40.7]); A.ok(Math.hypot(px - NY[0], py - NY[1]) < 0.01, px + " " + py); perto(p.volta(NY), [-73.95, 40.7]);
  A.throws(() => O.dePRJ(ny.replace(/"Foot_US",[\d.]+/, '"Yard",0.9144')), /não reconhece a referência/);
  for (const m of ["O arquivo está em SAD 69, uma referência antiga. A página converteu com os números do IBGE, que valem para o Brasil: pode sobrar diferença de uns 5 metros. Confira no mapa.", "O arquivo do MapInfo está incompleto ou com erro. Exporte de novo e envie outra vez.", "O geodatabase é uma pasta com vários arquivos. Compacte a pasta .gdb inteira em um ZIP e envie o ZIP."]) for (const l of ["en", "es"]) A.notEqual(I.tr(m, l), m);
});

test("referências modernas do mundo pelo código, a projeção escrita no GeoTIFF e o .prj no formato novo", async () => {
  // conferido com o PROJ
  for (const [c, p, m] of [[2232, [-104.079770993, 39.01011969], [3403539.4312, 1431734.7908]], [2263, [-71.911305725, 41.040264341], [1560394.258, 325146.3932]], [2952, [-80.543518076, 44.55716563], [221898.8098, 4935769.4557]], [3116, [-74.338888235, -0.845966831], [970906.3248, 398224.3167]], [3573, [54.096100603, 81.433916704], [417561.3112, 859784.6558]], [3879, [24.731753088, 64.671287204], [25487190.0443, 7174717.9893]], [3946, [3.500338901, 46.85012043], [1738160.7403, 5294614.3031]], [4548, [118.116672187, 38.81213366], [596989.9084, 4298240.6801]], [4647, [11.34858594, 52.584272669], [32659112.5801, 5828616.6383]], [5070, [-88.29387364, 38.410321683], [665829.3736, 1735826.1699]], [5255, [31.776317521, 38.188968924], [392795.3983, 4229181.0831]], [6677, [139.726682656, 30.148112415], [-10273.9874, -648940.761]], [7899, [143.954245763, -36.751626632], [2406628.9289, 2527046.3844]]]) {
    const r = O.referenciaRaster({ ProjectedCSTypeGeoKey: c }), q = r.ida(p); A.ok(Math.hypot(q[0] - m[0], q[1] - m[1]) < 0.002, c + " " + q); perto(r.volta(m), p, 0.002); perto(O.conversorCRS("EPSG:" + c)(m), p, 0.002);
  }
  for (const c of [6141 + 60000, 3973, 27700]) A.equal(O.conversorCRS("EPSG:" + c), null); // esfera, código inexistente e datum antigo não entram por aqui
  // código em metros com as coordenadas em pés de agrimensura: vale a unidade escrita no arquivo (igual ao GDAL)
  perto(O.referenciaRaster({ ProjectedCSTypeGeoKey: 26954, ProjLinearUnitsGeoKey: 9003 }).volta([3080000, 1700000]), [-105.21546621, 39.7549613]);
  // a mesma projeção, só com os números
  const chaves = { ProjectedCSTypeGeoKey: 32767, GeographicTypeGeoKey: 4269, ProjCoordTransGeoKey: 8, ProjLinearUnitsGeoKey: 9003, ProjFalseOriginLatGeoKey: 37 + 5 / 6, ProjFalseOriginLongGeoKey: -105.5, ProjStdParallel1GeoKey: 39.75, ProjStdParallel2GeoKey: 38.45, ProjFalseOriginEastingGeoKey: 3000000, ProjFalseOriginNorthingGeoKey: 1000000 },
    a = O.referenciaRaster(chaves), b = O.referenciaRaster({ ProjectedCSTypeGeoKey: 2232 }); A.ok(Math.abs(a.um - 1200 / 3937) < 1e-12); a.ida([-105.2, 39.7]).forEach((v, i) => A.ok(Math.abs(v - b.ida([-105.2, 39.7])[i]) < 0.01));
  for (const troca of [{ GeographicTypeGeoKey: 4267 }, { ProjCoordTransGeoKey: 3 }, { ProjLinearUnitsGeoKey: 9036 }, { ProjStdParallel1GeoKey: undefined }, { GeogPrimeMeridianGeoKey: 8903 }]) A.equal(O.referenciaRaster({ ...chaves, ...troca }), null);
  // GML com a norma do norte primeiro, e WKT do PostGIS com o código nacional
  const novo = 'PROJCRS["NAD83 / Colorado Central (ftUS)",BASEGEOGCRS["NAD83",DATUM["North American Datum 1983",ELLIPSOID["GRS 1980",6378137,298.257222101,LENGTHUNIT["metre",1]]],PRIMEM["Greenwich",0,ANGLEUNIT["degree",0.0174532925199433]]],CONVERSION["x",METHOD["Lambert Conic Conformal (2SP)",ID["EPSG",9802]],PARAMETER["Latitude of false origin",37.8333333333333,ANGLEUNIT["degree",0.0174532925199433]],PARAMETER["Longitude of false origin",-105.5,ANGLEUNIT["degree",0.0174532925199433]],PARAMETER["Latitude of 1st standard parallel",39.75,ANGLEUNIT["degree",0.0174532925199433]],PARAMETER["Latitude of 2nd standard parallel",38.45,ANGLEUNIT["degree",0.0174532925199433]],PARAMETER["Easting at false origin",914401.8289,LENGTHUNIT["metre",1]],PARAMETER["Northing at false origin",1000000,LENGTHUNIT["US survey foot",0.304800609601219]]],CS[Cartesian,2],AXIS["easting (X)",east,ORDER[1],LENGTHUNIT["US survey foot",0.304800609601219]],AXIS["northing (Y)",north,ORDER[2],LENGTHUNIT["US survey foot",0.304800609601219]],ID["EPSG",2232]]',
    c = O.projeta(O.dePRJ(novo)); c.ida([-105.2, 39.7]).forEach((v, i) => A.ok(Math.abs(v - b.ida([-105.2, 39.7])[i]) < 0.01));
  const altura = `COMPOUNDCRS["c",${novo},VERTCRS["NAVD88 height (ftUS)",VDATUM["v"],CS[vertical,1],AXIS["gravity-related height (H)",up,LENGTHUNIT["US survey foot",0.304800609601219]]]]`;
  A.match(O.wkt1(altura), /^COMPD_CS\[.*VERT_CS\[.*UNIT\["US survey foot",0\.304800609601219\],AXIS\["H",UP\]\]\]$/); A.throws(() => O.dePRJ(altura), /cotas não estão em metros/); A.ok(O.dePRJ(altura, true)); A.throws(() => O.dePRJ(altura.replace(",up,", ",down,")), /profundidade/);
  for (const x of [novo.replace("914401.8289", "9144o1"), 'PROJCS["x",GEOGCS["g",DATUM["D_WGS_1984",SPHEROID["e",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",50.0.0],UNIT["Meter",1.0]]', novo.replace(/PARAMETER\["Longitude of false origin",-105.5,ANGLEUNIT\["degree",0.0174532925199433\]\],/, ""), novo.replace("Latitude of 2nd standard parallel", "x")]) A.throws(() => O.dePRJ(x), /não reconhece a referência/); // número ilegível ou dado essencial em falta
  A.equal(O.dePRJ('GEOGCRS["WGS 84",ENSEMBLE["World Geodetic System 1984 ensemble",MEMBER["World Geodetic System 1984 (G730)"],ELLIPSOID["WGS 84",6378137,298.257223563,LENGTHUNIT["metre",1]],ENSEMBLEACCURACY[2.0]],PRIMEM["Greenwich",0],CS[ellipsoidal,2],AXIS["geodetic latitude (Lat)",north,ANGLEUNIT["degree",0.0174532925199433]]]'), "");
  for (const t of ["", "PROJCS[\"x\"]", novo.slice(0, 200), novo.replace("Lambert Conic Conformal (2SP)", "Bonne")]) A.equal(O.wkt1(t), t);
  // polares (ArcticDEM, IBCAO, REMA) e Mercator: pelo código, pelas chaves e pelo .prj do ArcGIS, do GDAL e no formato novo
  for (const [c, p, m] of [[3413, [-142.0665597, 65.6651542], [-2654564.4501, 329070.2396]], [3995, [-75.5392645, 60.4365006], [-3178490.6682, -819690.1019]], [3996, [-152.3717566, 82.9506974], [-359342.6637, 686534.646]], [3031, [16.0915538, -76.5163886], [407874.773, 1413897.543]], [3976, [-174.2803741, -74.1224533], [-172474.5226, -1722003.2719]], [3395, [73.9120232, 69.5014861], [8227848.7861, 10868295.4492]], [3832, [140.7112673, 35.8096751], [-1034016.9943, 4249463.1733]], [5936, [74.4928781, 68.7283059], [326388.4016, 3703503.0412]], [5937, [131.0090403, 71.4110927], [382260.8887, 3309596.7231]], [5938, [-5.7309813, 65.0179559], [3290487.7132, -503594.7986]], [5939, [61.8500565, 75.1076821], [3151664.8416, 801153.3516]], [5940, [-58.1185366, 80.6907123], [1699228.6084, 2991107.9004]], [3857, [81.9145673, -40.4705116], [9118687.9204, -4934553.1752]]]) { const r = O.referenciaRaster({ ProjectedCSTypeGeoKey: c }), q = r.ida(p); A.ok(Math.hypot(q[0] - m[0], q[1] - m[1]) < 0.002, c + " " + q); perto(r.volta(m), p, 0.002); perto(O.conversorCRS("EPSG:" + c)(m), p, 0.002); }
  const artico = O.referenciaRaster({ ProjectedCSTypeGeoKey: 3413 }).ida([18.95, 69.65]), igual = (d) => d.ida([18.95, 69.65]).forEach((v, i) => A.ok(Math.abs(v - artico[i]) < 0.001, v + " " + artico[i])), wgs = 'GEOGCS["g",DATUM["D_WGS_1984",SPHEROID["e",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]',
    plano = (proj, ...ps) => `PROJCS["x",${wgs},PROJECTION["${proj}"],${ps.map(([n, v]) => `PARAMETER["${n}",${v}]`).join(",")},UNIT["Meter",1.0]]`;
  igual(O.projeta(O.dePRJ(plano("Stereographic_North_Pole", ["Central_Meridian", -45], ["Standard_Parallel_1", 70])))); igual(O.projeta(O.dePRJ(plano("Polar_Stereographic", ["latitude_of_origin", 70], ["central_meridian", -45]))));
  igual(O.referenciaRaster({ ProjectedCSTypeGeoKey: 32767, GeographicTypeGeoKey: 4326, ProjCoordTransGeoKey: 15, ProjLinearUnitsGeoKey: 9001, ProjNatOriginLatGeoKey: 70, ProjStraightVertPoleLongGeoKey: -45 }));
  const B = 'PROJCRS["x",BASEGEOGCRS["WGS 84",DATUM["World Geodetic System 1984",ELLIPSOID["WGS 84",6378137,298.257223563]]],CONVERSION["c",METHOD["Polar Stereographic (variant B)"],PARAMETER["Latitude of standard parallel",70],PARAMETER["Longitude of origin",-45]],CS[Cartesian,2],AXIS["x",east],AXIS["y",north],LENGTHUNIT["metre",1]]';
  igual(O.projeta(O.dePRJ(B))); A.match(O.wkt1(B), /"central_meridian",-45/); // com outro nome, o leitor de Shapefile usaria o meridiano zero sem avisar
  A.match(O.dePRJ(plano("Mercator_Auxiliary_Sphere", ["Central_Meridian", 0], ["Standard_Parallel_1", 0], ["Auxiliary_Sphere_Type", 0])), /^\+proj=webmerc /);
  for (const x of [plano("Mercator_Auxiliary_Sphere", ["Central_Meridian", 0], ["Auxiliary_Sphere_Type", 1]), plano("Stereographic", ["Latitude_Of_Origin", 45], ["Central_Meridian", 10])]) A.throws(() => O.dePRJ(x), /não reconhece a referência/);
  // coordenadas em grados não viram graus calados, no relevo nem no Shapefile
  const grados = 'GEOGCRS["g",DATUM["World Geodetic System 1984",ELLIPSOID["WGS 84",6378137,298.257223563]],CS[ellipsoidal,2],AXIS["lat",north],AXIS["lon",east],ANGLEUNIT["grad",0.01570796326794897]]';
  A.throws(() => O.dePRJ(grados), /não reconhece a referência/); A.equal(O.dePRJ(grados.replace('"grad",0.01570796326794897', '"degree",0.0174532925199433')), "");
  // centrada no polo
  const polo = O.projeta("+proj=laea +lat_0=90 +lon_0=-150 +x_0=0 +y_0=0 +ellps=WGS84"); perto(polo.volta(polo.ida([-149, 71])), [-149, 71]);
});

test("relevo binário: .bil e .flt com .hdr, DTED e Surfer; altura sem unidade comparada com a região", async () => {
  let g = null; const le = async (...fs) => { g = null; await O.arquivosDeRelevo(fs.map(([n, c]) => new File([c], n)), { escreve: (x) => ((g = x), new Uint8Array(4)) }); return g; }, dv = (n, f) => { const b = new DataView(new ArrayBuffer(n)); f(b); return b.buffer; },
    certo = (v, box) => { A.deepEqual([...g.values].map((x) => (Number.isNaN(x) ? null : Math.round(x * 100) / 100)), v); g.bbox.forEach((x, i) => A.ok(Math.abs(x - box[i]) < 1e-9, String(g.bbox))); }, V = [1, 2, 3, 4, -5, null], caixa = [10, 45, 10.3, 45.2];
  const flt = dv(24, (b) => [1, 2, 3, 4, -5, -9999].forEach((v, i) => b.setFloat32(i * 4, v, true)));
  await le(["a.flt", flt], ["a.hdr", "ncols 3\nnrows 2\nxllcorner 10\nyllcorner 45\ncellsize 0.1\nNODATA_value -9999\nbyteorder LSBFIRST\n"]); certo(V, caixa);
  // .bil do Motorola, com sobra no fim de cada linha e o canto pelo centro da célula
  await le(["a.bil", dv(16, (b) => [1, 2, 3, 99, 4, -5, -32768, 99].forEach((v, i) => b.setInt16(i * 2, v)))], ["a.hdr", "BYTEORDER M\nLAYOUT BIL\nNROWS 2\nNCOLS 3\nNBANDS 1\nNBITS 16\nBANDROWBYTES 6\nTOTALROWBYTES 8\nPIXELTYPE SIGNEDINT\nULXMAP 10.05\nULYMAP 45.15\nXDIM 0.1\nYDIM 0.1\nNODATA -32768\n"]); certo(V, caixa);
  await A.rejects(le(["a.flt", flt]), /cabeçalho \(\.hdr ou \.sgrd\)/); await A.rejects(le(["a.flt", flt.slice(0, 20)], ["a.hdr", "ncols 3\nnrows 2\nxllcorner 10\nyllcorner 45\ncellsize 0.1\n"]), /faltam cotas/);
  await A.rejects(le(["a.bil", flt], ["a.hdr", "NROWS 2\nNCOLS 3\nNBANDS 3\n"]), /várias bandas/);
  // DTED: colunas do sul para o norte, sinal no primeiro bit
  const dt = dv(3428 + 3 * 16, (b) => { [...("UHL10100000E0450000N36003600".padEnd(47) + "000300021")].forEach((c, i) => b.setUint8(i, c.charCodeAt(0))); [[4, 1], [-5, 2], [-32767, 3]].forEach((l, c) => l.forEach((z, r) => b.setUint16(3428 + c * 16 + 8 + 2 * r, z < 0 ? 32768 | -z : z))); });
  await le(["n45_e010.dt1", dt]); certo(V, [9.95, 44.95, 10.25, 45.15]);
  // Surfer 6 e 7: linhas do sul para o norte
  await le(["a.grd", dv(56 + 24, (b) => { [..."DSBB"].forEach((c, i) => b.setUint8(i, c.charCodeAt(0))); b.setInt16(4, 3, true); b.setInt16(6, 2, true); [10.05, 10.25, 45.05, 45.15, 0, 4].forEach((v, i) => b.setFloat64(8 + 8 * i, v, true)); [4, -5, 1.70141e38, 1, 2, 3].forEach((v, i) => b.setFloat32(56 + 4 * i, v, true)); })]); certo(V, caixa);
  const s7 = (giro) => dv(12 + 80 + 8 + 48, (b) => { const t = (i, s) => [...s].forEach((c, k) => b.setUint8(i + k, c.charCodeAt(0))); t(0, "DSRB"); b.setInt32(4, 4, true); b.setInt32(8, 1, true); t(12, "GRID"); b.setInt32(16, 72, true); b.setInt32(20, 2, true); b.setInt32(24, 3, true); [10.05, 45.05, 0.1, 0.1, 0, 4, giro, 1e30].forEach((v, i) => b.setFloat64(28 + 8 * i, v, true)); t(92, "DATA"); b.setInt32(96, 48, true); [4, -5, 1e30, 1, 2, 3].forEach((v, i) => b.setFloat64(100 + 8 * i, v, true)); });
  await le(["a.grd", s7(0)]); certo(V, caixa); await A.rejects(le(["a.grd", s7(30)]), /girado/); await A.rejects(le(["a.grd", s7(0).slice(0, 120)]), /faltam cotas/);
  // 1.700 m no relevo aberto: 5.577 são pés, 1.702 são metros e 3.000 não dá para saber
  const quadro = async () => { const d = new Uint8ClampedArray(262144); for (let i = 0; i < d.length; i += 4) { d[i] = 134; d[i + 1] = 164; d[i + 3] = 255; } return d; }, t = (v) => ({ width: 100, height: 100, values: new Array(1e4).fill(v), bbox: [-105.24, 39.73, -105.2, 39.77] });
  for (const [v, u] of [[5577, "pes"], [1702, "metros"], [2700, null], [NaN, null]]) A.equal(await O.unidadePelaRegiao(t(v), quadro), u, String(v));
  for (const m of [" O arquivo não diz a unidade das alturas. Comparadas com o relevo aberto da região, elas estão em pés, e a página converteu para metros.", " O mapa está em pés e o arquivo não diz a unidade das alturas. A página leu as alturas em metros. Se elas estiverem em pés, converta no QGIS antes de usar."]) for (const l of ["en", "es"]) A.doesNotMatch(I.tr("Terreno carregado. Revise a área e os parâmetros HAND." + m, l), /arquivo|alturas estão|mapa está em pés|carregado/);
});

test("relevo do ERDAS (.img compactado), do ENVI e do SAGA", async () => {
  const fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib"), img = new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "fixtures/erdas.img.gz"))));
  let g = null; const le = async (...fs) => { g = null; await O.arquivosDeRelevo(fs.map(([n, c]) => new File([c], n)), { escreve: (x) => ((g = x), new Uint8Array(4)) }); return g; };
  const certo = (de, UTM) => { A.equal(g.width, 25); A.equal(g.height, 18); for (let r = 0; r < 18; r++) for (let c = 0; c < 25; c++) { const v = g.values[r * 25 + c]; if (r === 2 && c === 3) A.ok(Number.isNaN(v), de); else A.equal(v, 100 + 10 * r + c, de + " " + r + "," + c); } [406000, 6771460, 406750, 6772000].forEach((x, i) => A.ok(Math.abs(g.bbox[i] - x) < 1e-6, de + " " + g.bbox)); if (UTM) for (const p of ["+proj=tmerc", "+lon_0=-51", "+x_0=500000", "+y_0=10000000"]) A.ok((g.definicao + " ").includes(p + " "), de + ": " + g.definicao); };
  await le(["r.img", img]); certo("ERDAS", true); await le(["r.zip", O.fazZip([["pasta/r.img", img]])]); certo("ERDAS em ZIP", true);
  await A.rejects(le(["r.img", img.slice(0, 2500)]), /faltam cotas/); await A.rejects(le(["r.img", img.slice(0, 900)]), /faltam cotas/);
  const cota = (r, c) => (r === 2 && c === 3 ? -9999 : 100 + 10 * r + c), bruto = (T, inverte, grande) => { const n = T === "Int16" ? 2 : 4, b = new DataView(new ArrayBuffer(18 * 25 * n)); for (let r = 0; r < 18; r++) for (let c = 0; c < 25; c++) b["set" + T](((inverte ? 17 - r : r) * 25 + c) * n, cota(r, c), !grande); return b.buffer; };
  const envi = (mapa, tipo = 2, ordem = 0, bandas = 1) => `ENVI\ndescription = {\n  relevo}\nsamples = 25\nlines   = 18\nbands   = ${bandas}\nheader offset = 0\ndata type = ${tipo}\ninterleave = bsq\nbyte order = ${ordem}\nmap info = {${mapa}}\ndata ignore value = -9999\n`, utm = "UTM, 1, 1, 406000, 6772000, 30, 30, 22, South, WGS-84, units=Meters";
  await le(["r.dat", bruto("Int16")], ["r.hdr", envi(utm)]); certo("ENVI", true);
  await le(["r", bruto("Float32", false, true)], ["r.hdr", envi(utm, 4, 1)]); certo("ENVI sem extensão", true);
  await le(["r.img", bruto("Int16")], ["r.img.hdr", envi("UTM, 3, 2, 406060, 6771970, 30, 30, 22, South, WGS-84")]); certo("ENVI com outro ponto de referência", true);
  await A.rejects(le(["r.dat", bruto("Int16")], ["r.hdr", envi("UTM, 1, 1, 406000, 6772000, 30, 30, 22, South, WGS-84, rotation=12")]), /girado/); await A.rejects(le(["r.dat", bruto("Int16")], ["r.hdr", envi(utm, 2, 0, 3)]), /várias bandas/);
  await A.rejects(le(["r.dat", bruto("Int16")], ["r.hdr", envi("New Zealand Map Grid, 1, 1, 1, 1, 30, 30, WGS-84")]), /não converte a referência/); await A.rejects(le(["r.dat", bruto("Int16")]), /selecione juntos/);
  // um .dat qualquer ao lado do relevo não atrapalha
  await le(["r.zip", O.fazZip([["r.img", img], ["leia.dat", new Uint8Array(40)]])]); certo("ERDAS com .dat solto", true);
  const prj = 'PROJCS["WGS_1984_UTM_Zone_22S",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",10000000.0],PARAMETER["Central_Meridian",-51.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
  // referência que a página não lê: recusa, a não ser que venha um .prj junto
  const graus = (datum) => `Geographic Lat/Lon, 1, 1, -51.9, -29.1, 0.0003, 0.0003, ${datum}units=Degrees`; await A.rejects(le(["r.dat", bruto("Int16")], ["r.hdr", envi(graus("North America 1927, "))]), /não converte a referência/);
  for (const d of ["WGS-84, ", ""]) { await le(["r.dat", bruto("Int16")], ["r.hdr", envi(graus(d))]); A.ok(Math.abs(g.bbox[0] + 51.9) < 1e-9 && !g.definicao, d); }
  await le(["r.dat", bruto("Int16")], ["r.hdr", envi("New Zealand Map Grid, 1, 1, 406000, 6772000, 30, 30, WGS-84")], ["r.prj", prj]); certo("ENVI com .prj ao lado", true);
  // GeoTIFF com nome de .img, .dat ou .envi, solto e em ZIP
  const tif = new Uint8Array(require("../assets/js/cenario_terreno.js").writeGeoTIFF({ width: 4, height: 4, bbox: [-51.9, -29.2, -51.8, -29.1], values: Float32Array.from({ length: 16 }, (_, i) => i) }));
  for (const e of ["img", "dat", "envi"]) for (const [n, c] of [["r." + e, tif], ["r.zip", O.fazZip([["r." + e, tif]])]]) { const [s] = await O.arquivosDeRelevo([new File([c], n)], { escreve: () => A.fail("não converte") }); A.deepEqual(new Uint8Array(await s.arrayBuffer()), tif, n + e); }
  const saga = "NAME\t= r\nDATAFORMAT\t= FLOAT\nBYTEORDER_BIG\t= FALSE\nPOSITION_XMIN\t= 406015.0\nPOSITION_YMIN\t= 6771475.0\nCELLCOUNT_X\t= 25\nCELLCOUNT_Y\t= 18\nCELLSIZE\t= 30.0\nZ_FACTOR\t= 1.0\nNODATA_VALUE\t= -9999.0\nTOPTOBOTTOM\t= FALSE\n";
  await le(["r.sdat", bruto("Float32", true)], ["r.sgrd", saga], ["r.prj", prj]); certo("SAGA", true);
  await A.rejects(le(["r.sdat", bruto("Float32", true).slice(0, 900)], ["r.sgrd", saga], ["r.prj", prj]), /faltam cotas/);
});

test("MapInfo nativo (.tab, .map, .dat e .id): camada certa, buraco, partes, acento e números; .poly do OpenStreetMap", async () => {
  const fs = require("node:fs"), path = require("node:path"), zip = new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures/mapinfo.zip"))), x0 = -51.87, y0 = -29.17;
  const casas = await le(zip, "mapa.zip", "buildings"); A.deepEqual(casas.camadas, { lidas: ["edificacoes"], deixadas: ["ruas"] }); A.deepEqual(casas.data.features.map((f) => [f.properties.nome, f.properties.moradores, f.properties.altura]), [["Escola São José", 0, 0], ["Galpão", 3, 0.25], ["Duas", 6, 0.5]]);
  A.deepEqual(casas.data.features.map((f) => f.geometry.type), ["Polygon", "Polygon", "MultiPolygon"]); A.equal(casas.data.features[1].geometry.coordinates.length, 2);
  A.ok(casas.data.features[0].geometry.coordinates[0].every(([x, y]) => [x0, x0 + 0.0002].some((v) => Math.abs(v - x) < 2e-7) && [y0, y0 + 0.0002].some((v) => Math.abs(v - y) < 2e-7)));
  const ruas = await le(zip, "mapa.zip", "roads"); A.equal(ruas.data.features.length, 2); A.equal(ruas.data.features[0].properties.nome, "Rua Júlio"); A.deepEqual(ruas.data.features[1].geometry.coordinates.map((l) => l.length), [2, 2]);
  // escolhidos juntos na janela, e o que a página diz quando falta uma parte
  const f = (n, t = "x") => new File([t], n);
  const um = await O.umArquivo([f("Ruas.TAB", "!table\n"), f("Ruas.MAP"), f("Ruas.DAT"), f("Ruas.ID"), f("Ruas.IND")]); A.equal(um.rotulo, "Ruas.TAB"); A.equal(um.name, "Ruas.zip");
  await A.rejects(O.umArquivo([f("a.tab"), f("b.geojson")]), /ou de um mapa do MapInfo/);
  await A.rejects(le("!table\n!version 300\n!charset WindowsLatin1\n\nDefinition Table\n  Type NATIVE Charset \"WindowsLatin1\"\n", "a.tab", "roads"), /selecione juntos o \.tab/);
  await A.rejects(le(O.fazZip([["a.tab", new TextEncoder().encode("!table\nDefinition Table\n  Type ODBC\n")], ["a.dat", new Uint8Array(9)]]), "a.zip", "roads"), /aponta para outra fonte/);
  // .tab também é o nome de tabela separada por tabulação
  A.equal((await le(`nome\tlatitude\tlongitude\nEscola\t${y0}\t${x0}\n`, "pontos.tab", "destinations")).data.features.length, 1);
  const poly = "area\n1\n   -5.187000E+01 -2.917000E+01\n   -51.86 -29.17\n   -51.86 -29.16\n   -51.87 -29.16\nEND\n!2\n   -51.868 -29.168\n   -51.862 -29.168\n   -51.862 -29.162\nEND\nEND\n", area = await le(poly, "area.poly");
  A.equal(area.data.features[0].geometry.coordinates.flat(area.data.features[0].geometry.type === "MultiPolygon" ? 1 : 0).length, 2); 
  // o buraco vai para o contorno que o contém, mesmo com outro contorno no meio
  const q = (n, x, y, l) => `${n}\n ${x} ${y}\n ${x + l} ${y}\n ${x + l} ${y + l}\n ${x} ${y + l}\nEND\n`, dois = await le("dois\n" + q("1", -51.9, -29.2, 0.02) + q("2", -51.8, -29.2, 0.01) + q("!3", -51.895, -29.195, 0.005) + "END\n", "dois.poly"), partes = dois.data.features.flatMap((f) => (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates]));
  A.deepEqual(partes.map((p) => [p[0][0][0], p.length]).sort(), [[-51.8, 1], [-51.9, 2]]);
  await A.rejects(le(poly.slice(0, -5), "area.poly"), /\.poly está incompleto/);
});

const amostras = () => {
  const zlib = require("node:zlib"), z = require("node:fs").readFileSync(require("node:path").join(__dirname, "fixtures/formatos.zip")), arq = {};
  for (let i = z.readUInt32LE(z.length - 6); z.readUInt32LE(i) === 0x02014b50;) { const n = z.readUInt16LE(i + 28), o = z.readUInt32LE(i + 42), de = o + 30 + z.readUInt16LE(o + 26) + z.readUInt16LE(o + 28); arq[z.toString("utf8", i + 46, i + 46 + n)] = new Uint8Array(zlib.inflateRawSync(z.subarray(de, de + z.readUInt32LE(i + 20)))); i += 46 + n + z.readUInt16LE(i + 30) + z.readUInt16LE(i + 32); }
  return arq;
};
test("planilha antiga do Excel, tabela .dbf sozinha, .bz2, .tar e prédios em CityJSON", async () => {
  const arq = amostras(), caixa = [-51.9, -29.2, -51.8, -29.1], abre = (b, nome, kind = "destinations") => le(b, nome, kind, caixa);
  for (const [nome, b] of [["velha.xls", arq["velha.xls"]], ["v.zip", O.fazZip([["pasta/velha.xls", arq["velha.xls"]]])]]) {
    const fs = (await abre(b, nome)).data.features; A.equal(fs.length, 60, nome);
    fs.forEach((f, i) => {
      A.equal(f.properties.nome, `Abrigo ${i} São José` + (i % 2 ? " Ω中" : "")); A.equal(+f.properties.capacidade, i * 10); A.deepEqual(f.geometry.coordinates, [-51.87, +(-29.17 - i * 1e-4).toFixed(6)]);
      A.equal(f.properties.obs, ((i % 2 ? "ç" : "Ω") + i + " ").repeat(i % 5 ? 1 : 200).trim());
    });
  }
  for (const corte of [0.2, 0.5, 0.8]) await A.rejects(abre(arq["velha.xls"].slice(0, arq["velha.xls"].length * corte), "v.xls"), /incompleto/);
  await A.rejects(le(arq["velha.xls"], "v.xls", "roads", caixa), /só serve para pontos/);
  { // índice de setores que aponta para ele mesmo: recusa sem encher a memória
    const b = new Uint8Array(1536).fill(255), v = new DataView(b.buffer); b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); v.setUint16(30, 9, true); v.setUint16(32, 6, true); v.setUint32(48, 0, true); v.setUint32(68, 0, true);
    for (let i = 0; i < 127; i++) v.setUint32(512 + 4 * i, 1, true); v.setUint32(512 + 508, 0, true);
    await A.rejects(abre(b, "v.xls"), /incompleto/); for (let i = 0; i < 127; i++) v.setUint32(512 + 4 * i, 0xffffffff, true); await A.rejects(abre(b, "v.xls"), /incompleto/);
  }
  // só a aba, sem a pasta de trabalho: o xlsBOF que sistemas em PHP gravam
  const u16 = (...n) => n.flatMap((x) => [x & 255, x >> 8]), txt = (l, c, s, cod) => { const b = [...Buffer.from(s, cod)]; return [...u16(0x204, 8 + b.length, l, c, 0, b.length), ...b]; }, num = (l, c, x) => [...u16(0x203, 14, l, c, 0), ...new Uint8Array(new Float64Array([x]).buffer)];
  for (const cod of ["utf8", "latin1"]) { const { data } = await abre(new Uint8Array([...u16(0x809, 8, 0, 0x10, 0, 0), ...["Nome", "Latitude", "Longitude"].flatMap((s, c) => txt(0, c, s, cod)), ...txt(1, 0, "Salão", cod), ...num(1, 1, -29.17), ...num(1, 2, -51.87), ...u16(10, 0)]), "php.xls"); A.deepEqual(data.features[0].geometry.coordinates, [-51.87, -29.17]); A.equal(data.features[0].properties.nome, "Salão"); }
  A.equal((await abre("Nome\tLatitude\tLongitude\nSalão\t-29,17\t-51,87\n", "texto.xls")).data.features.length, 1);
  await A.rejects(abre(O.fazZip([["xl/workbook.bin", new Uint8Array([1])]]), "a.xlsb"), /incompleto ou danificado/);
  // tabela sozinha
  const t = (await abre(arq["pontos.dbf"], "pontos.dbf")).data.features; A.equal(t.length, 4); A.equal(t[0].properties.nome, "Escola São José"); A.deepEqual(t[0].geometry.coordinates, [-51.8702, -29.1701]);
  await A.rejects(le(arq["pontos.dbf"], "p.dbf", "roads", caixa), /Shapefile é formado por vários arquivos/);
  { // cortada: recusa; encerrada com menos linhas do que o cabeçalho diz (portal que exporta uma parte): aceita
    const d = arq["pontos.dbf"], tam = new DataView(d.buffer, d.byteOffset).getUint16(10, true), ini = new DataView(d.buffer, d.byteOffset).getUint16(8, true);
    for (const n of [tam, tam + 1, 5]) await A.rejects(abre(d.slice(0, d.length - n), "pontos.dbf"), /incompleto/, "corte " + n);
    A.equal((await abre(new Uint8Array([...d.slice(0, ini + 3 * tam), 0x1a]), "pontos.dbf")).data.features.length, 3);
  }
  // compactados do Linux
  for (const [n, b] of [["casas.tar.bz2", arq["casas.tar.bz2"]], ["casas.geojson.bz2", arq["dois.bz2"]]]) {
    A.equal((await abre(b, n, "buildings")).data.features.length, 300, n);
    for (const ruim of [b.slice(0, -5), b.map((x, i) => (i === (b.length >> 1) ? x ^ 16 : x)), Uint8Array.from([...b, 7])]) await A.rejects(abre(ruim, n, "buildings"), /incompleto/, n);
  }
  // CityJSON: chão marcado, volume sem nome das faces, prédio em partes e um prédio por linha
  const P = (x) => [[x, 0], [x, 10], [x + 10, 10], [x + 10, 0]], V = [0, 10, 40].flatMap((x) => [0, 6].flatMap((h) => P(x).map((p) => [...p, h]))), caixote = (k) => [[[k, k + 1, k + 2, k + 3]], [[k + 7, k + 6, k + 5, k + 4]], ...[0, 1, 2, 3].map((i) => [[k + i, k + 4 + i, k + 4 + ((i + 1) % 4), k + ((i + 1) % 4)]])],
    solido = (k, marcado) => [{ type: "Solid", lod: "1", boundaries: [caixote(k)], ...(marcado ? { semantics: { surfaces: [{ type: "WallSurface" }, { type: "GroundSurface" }], values: [[1, 0, 0, 0, 0, 0]] } } : {}) }],
    j = { type: "CityJSON", version: "2.0", transform: { scale: [1, 1, 1], translate: [406000, 6773000, 0] }, metadata: { referenceSystem: "https://www.opengis.net/def/crs/EPSG/0/31982" }, vertices: V,
      CityObjects: { a: { type: "Building", attributes: { nome: "Escola", lista: [1] }, children: ["a1", "a2"] }, a1: { type: "BuildingPart", parents: ["a"], geometry: solido(0, true) }, a2: { type: "BuildingPart", parents: ["a"], geometry: solido(8, true) }, b: { type: "Building", geometry: solido(16) }, r: { type: "Road", geometry: [] } } };
  const area = (f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).reduce((s, [a]) => { const [x0, y0] = a[0], k = Math.cos((y0 * Math.PI) / 180); return s + (Math.abs(a.reduce((q, p, i) => { const b = a[(i + 1) % a.length]; return q + ((p[0] - x0) * (b[1] - y0) - (b[0] - x0) * (p[1] - y0)) * k; }, 0)) / 2) * 111195 ** 2; }, 0);
  const seq = [{ ...j, CityObjects: {}, vertices: [] }, { type: "CityJSONFeature", id: "a", CityObjects: j.CityObjects, vertices: V }].map((x) => JSON.stringify(x)).join("\n");
  for (const [n, b] of [["a.city.json", j], ["a.city.jsonl", seq]]) { const fs = (await le(b, n, "buildings")).data.features; A.equal(fs.length, 2, n); A.equal(fs[0].properties.nome, "Escola"); A.ok(Math.abs(area(fs[0]) - 200) < 3, "partes " + area(fs[0])); A.ok(Math.abs(area(fs[1]) - 100) < 1.5, "volume " + area(fs[1])); }
  { // volumes sem nome das faces: cada um com o seu chão; andar em cima de outro não conta duas vezes
    const W = [[0, 0], [40, 5], [0, 6]].flatMap(([x, z]) => [z, z + 6].flatMap((h) => P(x).map((p) => [...p, h])));
    for (const [type, k, m2] of [["MultiSolid", [0, 8], 200], ["CompositeSolid", [8, 0], 200], ["MultiSolid", [0, 16], 100]]) {
      const fs = (await le({ ...j, vertices: W, CityObjects: { a: { type: "Building", geometry: [{ type, lod: "1", boundaries: k.map((x) => [caixote(x)]) }] } } }, "a.city.json", "buildings")).data.features; A.ok(Math.abs(area(fs[0]) - m2) < 3, type + k + " " + area(fs[0]));
    }
    const Q = (x, y, l) => [[x, y], [x, y + l], [x + l, y + l], [x + l, y]], patio = [...Q(0, 0, 30), ...Q(10, 10, 10), ...Q(12, 12, 6)].map((p) => [...p, 0]); // volume solto dentro do pátio de outro
    const f = (await le({ ...j, vertices: patio, CityObjects: { a: { type: "Building", geometry: [{ type: "MultiSolid", lod: "1", boundaries: [[[[[0, 1, 2, 3], [4, 5, 6, 7]]]], [[[[8, 9, 10, 11]]]]] }] } } }, "a.city.json", "buildings")).data.features[0]; A.equal(f.geometry.type, "MultiPolygon"); A.deepEqual(f.geometry.coordinates.map((p) => p.length), [2, 1]);
    // contorno em C com outro volume no vão, no mesmo nível ou mais alto; e andar que cobre só parte do C
    const C = [[0, 0], [0, 30], [30, 30], [30, 25], [5, 25], [5, 5], [30, 5], [30, 0]], R = Q(8, 8, 14), T = Q(1, 1, 3), sobe = (l, z) => l.map((p) => [...p, z]), face = (k, n) => [[[Array.from({ length: n }, (_, i) => k + i)]]];
    for (const [zR, zT, n] of [[0, 9, 2], [9, 9, 2], [9, 0, 3]]) for (const vira of [false, true]) {
      const b = [face(0, 8), face(8, 4), face(12, 4)]; if (vira) b.reverse();
      const g = (await le({ ...j, vertices: [...sobe(C, 0), ...sobe(R, zR), ...sobe(T, zT)], CityObjects: { a: { type: "Building", geometry: [{ type: "MultiSolid", lod: "1", boundaries: b }] } } }, "a.city.json", "buildings")).data.features[0].geometry; A.equal(g.coordinates.length, n, [zR, zT, vira].join());
    }
  }
  await A.rejects(le({ ...j, metadata: {} }, "a.city.json", "buildings"), /não diz a referência/); await A.rejects(le({ ...j, CityObjects: {} }, "a.city.json", "buildings"), /não tem edificações/);
});

test("posição escrita ou link de mapa no lugar do nome; relevo em .tar.gz e .bz2", async () => {
  const la = -29.1701, lo = -51.8703;
  for (const s of ["-29.1701, -51.8703", " −29.1701 , −51.8703 ", "-29,1701; -51,8703", "-29,1701, -51,8703", "29.1701S 51.8703W", "S 29 10.206 W 51 52.218", "S 29° 10.206' W 51° 52.218'", "29°10′12.36″S 51°52′13.08″W", "29° 10' 12,36\" S, 51° 52' 13,08\" O",
    "https://www.google.com/maps/place/Mu%C3%A7um/@-29.20,-51.90,13z/data=!4m6!3m5!1s0x951c!8m2!3d-29.1701!4d-51.8703!16s", "https://www.google.com/maps/@-29.1701,-51.8703,15z?hl=pt", "https://maps.google.com/?q=-29.1701,-51.8703", "https://www.google.com/maps/search/?api=1&query=-29.1701%2C-51.8703",
    "https://www.openstreetmap.org/?mlat=-29.1701&mlon=-51.8703#map=12/-29/-51", "https://www.openstreetmap.org/#map=15/-29.1701/-51.8703", "https://waze.com/ul?ll=-29.1701%2C-51.8703&navigate=yes", "https://www.bing.com/maps?cp=-29.1701~-51.8703&lvl=15", "geo:-29.1701,-51.8703?z=15"]) {
    const p = O.pontoEscrito(s); A.ok(p, s); perto(p, [lo, la], 2);
  }
  for (const [s, p] of [["https://www.google.com/maps/place/X/@-29.20,-51.90,13z/data=!3d-29!4d-51.8703", [-51.8703, -29]], ["https://www.openstreetmap.org/#map=15/0/-51.8703", [-51.8703, 0]], ["https://www.google.com/maps/@-29,-51,13z", [-51, -29]]]) A.deepEqual(O.pontoEscrito(s), p, s);
  { const m = O.pontoEscrito("22 J 406910.00 m E 6740665.00 m S"); A.ok(m); for (const s of ["22 J 406910 m E 6740665 m S", "22J 406910 6740665", "22 J 406.910 6.740.665"]) { const p = O.pontoEscrito(s); A.ok(p, s); perto(p, m, 0.01); } }
  for (const s of ["", "Muçum", "22 J 40 60", "Rua 7 de Setembro, 1234", "90010 150", "Avenida 9, 25", "Km 12.5 BR-386", "12.5 E 5th St", "Setor O, 12", "95.2, 200.3", "https://maps.app.goo.gl/abc123"]) A.equal(O.pontoEscrito(s), null, s);
  A.ok(O.LINK_CURTO.test("https://maps.app.goo.gl/abc123"));
  // conversa do WhatsApp (Android, iPhone e o .zip dela), lista de links e fotos num .zip: quem mandou não entra
  const android = "12/05/2024 10:00 - As mensagens são protegidas.\n12/05/2024 10:01 - Maria Silva: Bom dia, \"pessoal\n12/05/2024 10:02 - Maria Silva: localização: https://maps.google.com/?q=-29.17,-51.87\n12/05/2024 10:03 - +55 51 99999-9999: Ginásio https://maps.google.com/?q=-29.18,-51.88\n12/05/2024 10:05 - Zé: Salão https://maps.app.goo.gl/abcd\n",
    iphone = "[12/05/24, 10:00:00] Defesa: \u200eAs mensagens\n\u200e[12/05/24, 10:02:11] Maria: \u200eLocalização: https://maps.google.com/?q=-29.17,-51.87\n[5/12/24, 10:03:11 PM] Ana: Ginásio https://maps.google.com/?q=-29.18,-51.88\n", bytes = (s) => new TextEncoder().encode(s);
  for (const [b, nome, sem] of [[android, "Conversa do WhatsApp com Defesa.txt", 1], [iphone, "_chat.txt", 0], [O.fazZip([["_chat.txt", bytes(iphone)], ["1-PHOTO.jpg", new Uint8Array(9)]]), "c.zip", 0], [O.fazZip([["Conversa do WhatsApp com Defesa.txt", bytes(android)]]), "c.zip", 1], [": https://maps.google.com/?q=-29.17,-51.87\nGinásio: https://maps.google.com/?q=-29.18,-51.88", "lista.txt", 0]]) {
    const r = await le(b, nome, "destinations"); A.deepEqual(r.data.features.map((f) => [f.properties.nome || "", ...f.geometry.coordinates]), [["", -51.87, -29.17], ["Ginásio", -51.88, -29.18]], nome); A.equal(r.semCoordenada || 0, sem, nome); A.ok(!/Maria|99999|Ana/.test(JSON.stringify(r.data)), nome);
  }
  A.deepEqual((await le("12/05/2024 10:01 - Equipe: Maria Silva: localização: https://maps.google.com/?q=-29.17,-51.87\n12/05/2024 10:02 - Equipe: Maria Silva: https://maps.google.com/?q=-29.18,-51.88\n12/05/2024 10:03 - Ana: Local: Ginásio https://maps.google.com/?q=-29.19,-51.88\n", "a.txt", "destinations")).data.features.map((f) => f.properties.nome || ""), ["", "", "Ginásio"]);
  await A.rejects(le(android.split("\n").slice(0, 2).join("\n"), "a.txt", "destinations"), /nenhuma localização enviada/);
  const arqs = amostras(), album = (...n) => O.fazZip(n.map((x) => ["fotos/" + x, arqs[x]]));
  A.deepEqual((await le(album("IMG_1.jpg", "sem.jpg"), "f.zip", "destinations")).data.features.map((f) => [f.properties.nome, ...f.geometry.coordinates.map((v) => +v.toFixed(4))]), [["IMG_1", -51.8703, -29.1701]]);
  await A.rejects(le(album("sem.jpg"), "f.zip", "destinations"), /foto não traz a localização/);
  // coluna "Localização" com o link, com link curto, ou com o endereço e o link noutra coluna; e abas grandes
  for (const t of ["nome;Localização\nA;https://maps.google.com/?q=-29.17,-51.87\n", "nome;Localização;Mapa\nA;Rua X, 10;https://maps.google.com/?q=-29.17,-51.87\n", "nome;Coordenadas;Obs\nA;a confirmar;-29.1700, -51.8700\n"]) A.deepEqual((await le(t, "a.csv", "destinations")).data.features.map((f) => [f.properties.nome, ...f.geometry.coordinates]), [["A", -51.87, -29.17]], t);
  await A.rejects(le("nome;Localização\nA;https://maps.app.goo.gl/x\n", "a.csv", "destinations"), /links do mapa neste arquivo/); await A.rejects(le("nome;Localização\nA;Rua X, 10\n", "a.csv", "destinations"), /precisa ter uma coluna latitude/);
  // com a geometria já escrita, o link curto ou o código curto ao lado não atrapalha
  for (const v of ["https://maps.app.goo.gl/abc", "R4HH+XV"]) A.deepEqual((await le(`Nome;WKT;Localização\nA;POINT(-51.87 -29.17);${v}\n`, "a.csv", "destinations")).data.features[0].geometry.coordinates, [-51.87, -29.17]);
  // o mesmo com as colunas E e N ao lado do link curto
  { const p = (await O.leArquivo(new File(["nome;E;N;location\nA;406910;6740665;https://maps.app.goo.gl/x\n"], "a.csv"), "destinations", {E, caixa:[-52.1,-29.6,-51.8,-29.3]})).data.features[0].geometry.coordinates; A.ok(Math.abs(p[0]+51.96) < .01 && Math.abs(p[1]+29.46) < .01, String(p)); }
  // e com o link inteiro noutra coluna; sem outra fonte, a página explica o que falta
  for (const v of ["https://maps.app.goo.gl/x", "R4HH+XV"]) A.deepEqual((await le(`nome;Localização;Mapa\nA;${v};https://maps.google.com/?q=-29.17,-51.87\n`, "a.csv", "destinations")).data.features[0].geometry.coordinates, [-51.87, -29.17]);
  await A.rejects(le("nome;WKT;Localização\nA;;https://maps.app.goo.gl/x\n", "a.csv", "destinations"), /não dizem a posição/);
  await A.rejects(le("nome;Localização\nA;R4HH+XV\nB;582CR4HH+XV\n", "a.csv", "destinations"), /são curtos/);
  // linha de título com várias células antes do cabeçalho de verdade
  { const L = (y) => "https://maps.google.com/?q=" + y + ",-51.87", f = (await le("Plano;2026;Atualizado\nNome;Capacidade;URL\n" + [1, 2, 3, 4].map((i) => `P${i};${i}0;${L("-29.1" + i)}`).join("\n"), "a.csv", "destinations")).data.features;
    A.deepEqual(f.map((x) => [x.properties.nome, x.properties.capacidade]), [["P1", "10"], ["P2", "20"], ["P3", "30"], ["P4", "40"]]); }
  // conversa do iPhone com uma mensagem só, ou com a primeira muito comprida
  for (const antes of ["", "[12/05/24, 10:01:11] Maria: " + "texto ".repeat(2000) + "\n"]) A.deepEqual((await le(antes + "[12/05/24, 10:02:11] Maria: Localização: https://maps.google.com/?q=-29.17,-51.87", "_chat.txt", "destinations")).data.features.map((x) => x.geometry.coordinates), [[-51.87, -29.17]]);
  // título solto em cima não esconde o separador do arquivo
  for (const s of ["\t", ";", "|"]) A.deepEqual((await le(`Lista de abrigos, 2026\n\nNome${s}Mapa${s}Capacidade\nA${s}https://maps.google.com/?q=-29.17,-51.87${s}16\n`, "a.csv", "destinations")).data.features.map((x) => [x.properties.nome, x.properties.capacidade]), [["A", "16"]], s);
  // HEIC com o TIFF direto, sem "Exif" antes
  { const j = arqs["IMG_1.jpg"], i = Buffer.from(j).indexOf("Exif\0\0") + 6, cab = [0, 0, 0, 24, ...Buffer.from("ftypheic"), 0, 0, 0, 0, ...Buffer.from("mif1heic"), 0, 0, 0, 0]; const h = await O.umArquivo([new File([new Uint8Array([...cab, ...j.slice(i)])], "IMG_9.heic")]);
    A.match(new TextDecoder().decode(await h.arrayBuffer()), /"IMG_9";"-29\.1701\d*";"-51\.870[23]\d*"/); }
  // lugares salvos do Google: nome dentro de location; 0,0 é lugar sem posição
  const g = await le(JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [-51.87, -29.17] }, properties: { location: { name: "Ginásio", address: "Rua X" } } }, { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { Comment: "No location information is available" } }] }), "Saved Places.json", "destinations");
  A.deepEqual(g.data.features.map((f) => [f.properties.nome, ...f.geometry.coordinates]), [["Ginásio", -51.87, -29.17]]); A.equal(g.semCoordenada, 1);
  A.equal((await le("nome;latitude;longitude\nA;-29.17;-51.87\nB;0;0\n", "a.csv", "destinations")).semCoordenada, 1);
  await A.rejects(le(O.fazZip([["Index/Document.iwa", new Uint8Array(3)], ["preview.jpg", new Uint8Array(3)]]), "a.numbers", "destinations"), /Numbers/); await A.rejects(le('{"doc_id":"1"}', "a.gsheet", "destinations"), /atalho do Google/);
  // Plus Code e coordenada militar, conferidos com openlocationcode e mgrs
  for (const s of ["582CR4HH+XV", "582cr4hh+xv Muçum", "https://plus.codes/582CR4HH+XV"]) perto(O.pontoEscrito(s), [lo, la], 12);
  for (const s of ["22JDN1537072855", "22J DN 15370 72855", "22j dn 1537072855"]) perto(O.pontoEscrito(s), [lo, la], 2);
  for (const [s, p] of [["33XVG7459443593", [14.7, 78.0]], ["1KAA", null], ["10 RUA 1234", null], ["12 RUA 12", null], ["R4HH+XV", null], ["AAAA+XV", null]]) { const q = O.pontoEscrito(s); if (p) A.ok(q && q[1] > 72, s); else A.equal(q, null, s); }
  perto(O.dePlus("R4HH+XV", [-51.95, -29.3]), [lo, la], 12); for (const p of [[-51.87, -29.2], [-51.9, -31], [-59, -21], [-60.5, -36]]) perto(O.dePlus("2CR4HH+XV", p), [lo, la], 12); perto(O.dePlus("4HH+XV".padStart(7, "R"), [-51.4, -28.8]), [lo, la], 12); A.equal(O.dePlus("R4HH+XV"), null);
  A.deepEqual(O.plusCurto("R4HH+XV Muçum, RS"), { codigo: "R4HH+XV", lugar: "Muçum, RS" }); A.equal(O.plusCurto("Rua 22+10"), null);
  // coluna de link do mapa (lista salva do Google) ou de nome qualquer com a posição escrita
  const G = (y, x) => `"https://www.google.com/maps/place/X/@-29.2,-51.9,17z/data=!4m2!3d${y}!4d${x}"`;
  const linhas = await le(`Title,Note,URL\nA,,${G(-29.17, -51.87)}\nB,,${G(-29.18, -51.88)}\nC,,https://www.google.com/maps/place/C/data=!4m2!3m1!1s0x95\n`, "lista.csv", "destinations");
  A.deepEqual(linhas.data.features.map((f) => [f.properties.title, ...f.geometry.coordinates]), [["A", -51.87, -29.17], ["B", -51.88, -29.18]]); A.equal(linhas.semCoordenada, 1);
  A.deepEqual((await le('Abrigo;Onde fica\nA;"-29.1701, -51.8703"\nB;"-29,1801; -51,8803"\n', "a.csv", "destinations")).data.features.map((f) => [f.properties.abrigo, ...f.geometry.coordinates]), [["A", -51.8703, -29.1701], ["B", -51.8803, -29.1801]]);
  await A.rejects(le("Abrigo;Link\nA;https://maps.app.goo.gl/a1\n", "a.csv", "destinations"), /links do mapa neste arquivo não dizem/); await A.rejects(le("Abrigo;Site\nA;https://exemplo.org\n", "a.csv", "destinations"), /precisa ter uma coluna latitude/);
  await A.rejects(le("Abrigo;Medida\nA;12,5 x 30\nB;10,25\n", "a.csv", "destinations"), /precisa ter uma coluna latitude/);
  const caixa = [-51.9, -29.2, -51.8, -29.1];
  for (const [cab, v] of [["Plus Code", "R4HH+XV Muçum, RS"], ["plus_code", "582CR4HH+XV"], ["MGRS", "22J DN 15370 72855"]]) perto((await le(`nome;${cab}\nA;${v}\n`, "a.csv", "destinations", caixa)).data.features[0].geometry.coordinates, [lo, la], 12);
  const arq = amostras(), tar = (nome, b, marca = true) => {
    const c = new Uint8Array(512), poe = (s, o) => c.set(Buffer.from(s, "latin1"), o); poe(nome, 0); poe("0000644\0", 100); poe(b.length.toString(8).padStart(11, "0") + "\0", 124); poe("        ", 148); poe("0", 156); if (marca) poe("ustar\x0000", 257);
    poe(c.reduce((s, x) => s + x, 0).toString(8).padStart(6, "0") + "\0 ", 148); return new Uint8Array([...c, ...b, ...new Uint8Array(1024 + (512 - b.length % 512) % 512)]);
  };
  const gz = (b) => new Uint8Array(require("node:zlib").gzipSync(b)), pacote = tar("output_SRTMGL1.tif", arq["zstd.tif"]);
  for (const [n, b] of [["dem.tar.gz", gz(pacote)], ["dem.tar", pacote], ["v7.tar", tar("dem.tif", arq["zstd.tif"], false)], ["dem.tif.gz", gz(arq["zstd.tif"])]]) { const [f, ...mais] = await O.arquivosDeRelevo([new File([b], n)], { escreve: () => A.fail() }); A.deepEqual(new Uint8Array(await f.arrayBuffer()), arq["zstd.tif"], n); A.equal(mais.length, 0); }
  { // pacote cortado no cabeçalho do segundo arquivo, ou logo antes dele
    const base = pacote.slice(0, 512 + Math.ceil(arq["zstd.tif"].length / 512) * 512);
    for (const b of [base, new Uint8Array([...base, ...pacote.slice(0, 128)]), new Uint8Array([...base, ...pacote.slice(0, 512)])]) await A.rejects(O.arquivosDeRelevo([new File([b], "dem.tar")], { escreve: () => A.fail() }), /incompleto/);
  }
  { // tamanho negativo no cabeçalho não pode prender a página
    const ruim = pacote.slice(); ruim.set(Buffer.from("-1000\0      ".slice(0, 12), "latin1"), 124); ruim.fill(32, 148, 156); let s = 0; for (let i = 0; i < 512; i++) s += ruim[i]; ruim.set(Buffer.from(s.toString(8).padStart(6, "0") + "\0 ", "latin1"), 148);
    await A.rejects(O.arquivosDeRelevo([new File([ruim], "dem.tar")], { escreve: () => A.fail() }), /incompleto/);
  }
  await A.rejects(O.arquivosDeRelevo([new File([arq["casas.tar.bz2"]], "casas.tar.bz2")], { escreve: () => A.fail() }), /não tem um relevo/);
});

test("recorte .osm.pbf, GeoParquet, SpatiaLite, .geojsons e Zstandard: o mesmo desenho do arquivo de origem", async () => {
  const arq = amostras();
  const verdade = JSON.parse(new TextDecoder().decode(arq["verdade.geojson"])).features.filter((f) => f.geometry), plano = (g) => g.coordinates.flat(3);
  for (const nome of ["snappy.parquet", "zstd.parquet", "lz4.parquet", "delta.parquet", "utm.parquet", "utm.sqlite", "comp.sqlite", "wkb.sqlite"]) {
    const { data, vazias } = await le(arq[nome], nome, "buildings"); A.equal(data.features.length, 39, nome); A.equal(vazias, 1, nome);
    data.features.forEach((f, i) => {
      const v = verdade[i], a = plano(f.geometry), b = plano(v.geometry); A.equal(f.geometry.type, v.geometry.type, nome); A.equal(a.length, b.length, nome); A.ok(a.every((x, k) => Math.abs(x - b[k]) < 2e-8), nome);
      for (const c of ["nome", "moradores", "altura", "data"]) A.equal(f.properties[c] ?? null, v.properties[c], nome + " " + c);
    });
    for (const corte of [0.3, 0.7, 0.98]) await A.rejects(le(arq[nome].slice(0, arq[nome].length * corte), nome, "buildings"), /incompleto/, nome);
  }
  const casas = await le(arq["ruas.osm.pbf"], "ruas.osm.pbf", "buildings"), ruas = await le(arq["ruas.osm.pbf"], "ruas.osm.pbf", "roads");
  A.equal(casas.data.features.length, 7); A.equal(casas.data.features[0].properties.name, "Hall des Arts, Loisirs et Sports"); A.equal(ruas.data.features.length, 2); A.equal(ruas.data.features[0].properties.highway, "service");
  A.deepEqual((await le(O.fazZip([["r.osm.pbf", arq["ruas.osm.pbf"]]]), "r.zip", "roads")).data.features, ruas.data.features);
  // arquivo pequeno entra inteiro mesmo com a área marcada em outro canto, como nos outros formatos
  for (const [n, k, c, q] of [["ruas.osm.pbf", "roads", [2.4, 6.3, 2.401, 6.301], 2], ["snappy.parquet", "buildings", [-51.87, -29.17, -51.8699, -29.1699], 39]]) { const r = await O.leArquivo(new File([arq[n]], n), k, { E, caixa: c, lerShape: async () => {} }); A.deepEqual([r.data.features.length, r.longe], [q, 0], n); }
  await A.rejects(le(arq["ruas.osm.pbf"].slice(0, -40), "r.osm.pbf", "roads"), /\.pbf do OpenStreetMap está incompleto/);
  await A.rejects(le(arq["ruas.osm.pbf"], "r.osm.pbf", "destinations"), /serve para as ruas e as edificações/);
  await A.rejects(le(arq["m.mbtiles"], "m.mbtiles", "roads"), /mosaico de mapa/);
  const lista = verdade.map((f) => "\x1e" + JSON.stringify(f) + "\n").join(""); A.equal((await le(lista, "a.geojsons", "buildings")).data.features.length, 39);
  const linhas = verdade.map((f) => "\x1e" + JSON.stringify(f, null, 2) + "\n").join(""); A.equal((await le(linhas, "a.geojsons", "buildings")).data.features.length, 39); await A.rejects(le(linhas.slice(0, -30), "a.geojsons", "buildings"), /incompleto/);
  A.equal((await le(O.fazZip([["a.db", arq["utm.sqlite"]], ["Thumbs.db", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3, 4])]]), "a.zip", "buildings")).data.features.length, 39);
  // soma de conferência do Zstandard: bloco cru de "Taquari", com a soma certa, trocada e faltando
  const z7 = [0x28, 0xb5, 0x2f, 0xfd, 0x24, 7, 57, 0, 0, ...Buffer.from("Taquari")], soma = [130, 43, 136, 5]; A.equal(Buffer.from(O.deZstd(new Uint8Array([...z7, ...soma]))).toString(), "Taquari");
  for (const ruim of [[...z7, ...soma.map((x) => x ^ 1)], z7, z7.map((x, i) => (i === 10 ? x ^ 1 : x)).concat(soma)]) A.throws(() => O.deZstd(new Uint8Array(ruim)), /incompleto/);
  // recorte .pbf com a origem das coordenadas deslocada para um número negativo
  const vi = (x) => { x = BigInt.asUintN(64, BigInt(x)); const r = []; do { r.push(Number(x & 127n) | (x > 127n ? 128 : 0)); x >>= 7n; } while (x); return r; }, zz = (x) => vi(x < 0 ? -2 * x - 1 : 2 * x), num = (k, x) => [...vi(k * 8), ...vi(x)], msg = (k, d) => [...vi(k * 8 + 2), ...vi(d.length), ...d], dif = (l) => l.flatMap((x, i) => zz(i ? x - l[i - 1] : x));
  const bloco = (tipo, d) => { const corpo = msg(1, d), cab = [...msg(1, [...Buffer.from(tipo)]), ...num(3, corpo.length)]; return [0, 0, 0, cab.length, ...cab, ...corpo]; };
  const recorte = (la0, lo0) => { const P = [[-29.46, -51.96], [-29.461, -51.961]], nos = [...msg(1, dif([1, 2])), ...msg(8, dif(P.map((p) => Math.round((p[0] * 1e9 - la0) / 100)))), ...msg(9, dif(P.map((p) => Math.round((p[1] * 1e9 - lo0) / 100))))], via = [...num(1, 9), ...msg(2, [1]), ...msg(3, [2]), ...msg(8, dif([1, 2]))];
    return new Uint8Array([...bloco("OSMHeader", []), ...bloco("OSMData", [...msg(1, ["", "highway", "residential"].flatMap((s) => msg(1, [...Buffer.from(s)]))), ...msg(2, [...msg(2, nos), ...msg(3, via)]), ...num(19, la0), ...num(20, lo0)])]); };
  for (const o of [[0, 0], [-30000000000, -51000000123 + 23]]) A.deepEqual((await le(recorte(...o), "r.osm.pbf", "roads")).data.features[0].geometry.coordinates, [[-51.96, -29.46], [-51.961, -29.461]]);
  // GeoTIFF em Zstandard: o mesmo bloco que a biblioteca entrega ao descompactador
  const t = arq["zstd.tif"], v = new DataView(t.buffer, t.byteOffset), ifd = v.getUint32(4, true), campo = {}; for (let i = 0; i < v.getUint16(ifd, true); i++) { const p = ifd + 2 + 12 * i; campo[v.getUint16(p, true)] = [v.getUint32(p + 4, true), v.getUint16(p + 2, true) === 3 ? v.getUint16(p + 8, true) : v.getUint32(p + 8, true), v.getUint16(p + 2, true)]; }
  A.equal(campo[259][1], 50000); const um = campo[273][0] === 1, lista32 = (c) => um ? [campo[c][1]] : Array.from({ length: campo[c][0] }, (_, i) => campo[c][2] === 3 ? v.getUint16(campo[c][1] + 2 * i, true) : v.getUint32(campo[c][1] + 4 * i, true));
  const de = lista32(273), tam = lista32(279); A.equal(de.reduce((s, d, i) => s + O.deZstd(t.subarray(d, d + tam[i])).length, 0), 8000); A.throws(() => O.deZstd(t.subarray(de[0], de[0] + tam[0] - 9)), /incompleto/);
});

test("planilha e posição escritas em qualquer língua: algarismos, colunas, hemisfério e links de outros mapas", async () => {
  const le = async (t, n = "a.csv") => (await O.leArquivo(new File([t], n), "destinations", { E, caixa: null })).data.features, um = async (t, n) => { const f = (await le(t, n))[0]; return [f.properties.nome, f.properties.capacidade, ...f.geometry.coordinates.map((v) => +v.toFixed(4))]; };
  for (const [t, q, n] of [
    ["الاسم,خط العرض,خط الطول,السعة\nمدرسة,٣٠٫٠٤,٣١٫٢٣,٢٠٠ شخص\n", ["مدرسة", "200", 31.23, 30.04]], ["نام,عرض جغرافیایی,طول جغرافیایی,ظرفیت\nمدرسه,۳۵٫۶۸,۵۱٫۳۸,۱۰۰\n", ["مدرسه", "100", 51.38, 35.68]],
    ["नाम,अक्षांश,देशांतर\nस्कूल,२८.६१,७७.२०\n", ["स्कूल", undefined, 77.2, 28.61]], ["施設名,緯度,経度,収容人数\n学校,北緯35度41分24秒,東経139度42分,５００名\n", ["学校", "500", 139.7, 35.69]], ["名称,纬度,经度\n学校,３１．２３,１２１．４７\n", ["学校", undefined, 121.47, 31.23]],
    ["Название;Широта (град.);Долгота (град.)\nШкола;55°45′ с. ш.;37°36′ в. д.\n", ["Школа", undefined, 37.6, 55.75]], ["Název;Zeměpisná šířka;Zeměpisná délka;Kapacita\nŠkola;50,08;14,43;100\n", ["Škola", "100", 14.43, 50.08]], ["Név;Szélesség;Hosszúság;Férőhely\nIskola;47,49;19,04;150\n", ["Iskola", "150", 19.04, 47.49]],
    ["Name;Breite;Länge\nSchule;52,52;13,40\n", ["Schule", undefined, 13.4, 52.52]], ["Name;Geographische Breite;Geographische Länge;Breite;Länge\nSchule;52,52;13,40;12;30\n", ["Schule", undefined, 13.4, 52.52]], ["Jina,Latitudo,Longitudo,Uwezo\nShule,-6.79,39.20,150\n", ["Shule", "150", 39.2, -6.79]],
    ["nome;latitude;longitude\nA;−29,17;–51,87\n", ["A", undefined, -51.87, -29.17]], ["nome;latitude;longitude\nA;'-29.17;\u200e-51.87\n", ["A", undefined, -51.87, -29.17]], ["| **Nome** | Coordenadas |\n|:---|---|\n| A | -29.17, -51.87 |\n", ["A", undefined, -51.87, -29.17], "a.md"],
    ['{"abrigos":[{"nome":"A","lat":-29.17,"lng":-51.87}]}', ["A", undefined, -51.87, -29.17], "a.json"], ['{"versao":2,"abrigos":{"-Nx1":{"nome":"A","local":{"lat":-29.17,"lng":-51.87}}}}', ["A", undefined, -51.87, -29.17], "a.json"],
    [Buffer.from("nome\tlatitude\tlongitude\nA\t-29.17\t-51.87\n", "utf16le"), ["A", undefined, -51.87, -29.17]]]) A.deepEqual(await um(t, n), q);
  // texto com algarismo de outra escrita continua como está
  const [f] = await le("nome;latitude;longitude;andar;obs\n'Casa ٣;-29,17;-51,87;3º–5º;1–5\n"); A.deepEqual([f.properties.nome, f.properties.andar, f.properties.obs], ["'Casa ٣", "3º–5º", "1–5"]);
  await A.rejects(le("nome;local\nA;///filled.count.soap\n"), /what3words/);
  // trocadas: sem área marcada, a página não adivinha; com ela, inverte só quando nada caía na área
  const troca = JSON.stringify({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [31.23, 121.47] } }), comArea = (caixa) => O.leArquivo(new File([troca], "a.geojson"), "destinations", { E, caixa, lerShape: async () => {} });
  await A.rejects(comArea(null), /parecem trocadas/); const v = await comArea([121.4, 31.2, 121.5, 31.3]); A.deepEqual([v.ajuste, v.data.features[0].geometry.coordinates], ["trocadas", [121.47, 31.23]]); await A.rejects(comArea([10, 10, 11, 11]), /parecem trocadas/);
  const p = [-51.87, -29.17];
  for (const q of ["POINT(-51.87 -29.17)", "https://yandex.com/maps/?ll=-51.87%2C-29.17&z=15", "https://yandex.ru/maps/?ll=1,2&whatshere[point]=-51.87,-29.17", "https://2gis.ru/geo/-51.87,-29.17", "https://mapy.cz/zakladni?x=-51.87&y=-29.17&z=15", "https://www.windy.com/-29.170/-51.870?-29.1,-51.8,5", "https://zoom.earth/#view=-29.17,-51.87,10z", "https://wego.here.com/?map=-29.17,-51.87,15,normal", "https://site.org/x?long=-51.87&lat=-29.17",
    "lat: -29.17 lon: -51.87", "Latitud: 29.17 S Longitud: 51.87 O", "Lat. -29,17 Long. -51,87", '{"lat":-29.17,"lng":-51.87}', "−29.17, −51.87", "（-29.17，-51.87）"]) A.deepEqual(O.pontoEscrito(q), p, q);
  perto(O.pontoEscrito("SRID=3857;POINT(-5774141.987 -3397301.07)"), p, 1); perto(O.pontoEscrito("SRID=3857;POINT(51 29)"), [0.000458, 0.000261], 1); A.deepEqual(O.pontoEscrito("SRID=4326;POINT(-51.87 -29.17)"), p); A.equal(O.pontoEscrito("SRID=99999;POINT(51 29)"), null);
  // com rótulo, os minutos, os segundos e o lado contam; número pela metade não vira posição
  for (const q of ["Lat: 29 10 12 S Lon: 51 52 12 W", "Lat: 29:10:12 S, Long: 51:52:12 W", "Latitude: 29°10'12\" S Longitude: 51°52'12\" O", "Lat S 29 10.2 Lon W 51 52.2", "lon: 51 52 12 W lat: 29 10 12 S", "Latitude: 29.17 Sul Longitude: 51.87 Oeste", "Latitude 29.17° South, Longitude 51.87° West", "lat: -29.17 e lon: -51.87", "Lat -29 10 12 Lon -51 52 12",
    "29°10'12\"S 51°52'12\"Oeste", "29,17° sul, 51,87° oeste", "S29 10 12, W51 52 12", "-29°10'12\", -51°52'12\"", "51:52:12 O; 29:10:12 S", "29 10.2 South 51 52.2 West"]) perto(O.pontoEscrito(q) || [0, 0], p, 0.5);
  for (const q of ["Lat: 29 10 12 14 Lon: 51 52 13 W", "Lat: 29 70 12 S Lon: 51 52 13 W", "lat: 29.17.5 lon: 51.87", "Lat: 2917 Lon: 5187", "lat: lon: -51.87", '{"lat":2.917e1,"lng":5.187e1}', "10 Sur 20 Este", "10:30, 11:45", "29°10'12\" S 51°52'12\"", "Rua 10, 20", "29°10' S 51°52' S"]) A.equal(O.pontoEscrito(q), null, q);
  // China com coordenada deslocada, mapa que põe a longitude antes sem dizer, texto com "lat" no meio e as três palavras: nada de posição inventada
  for (const q of ["https://uri.amap.com/marker?position=121.47,31.23", "https://api.map.baidu.com/marker?location=31.23,121.47", "https://firms.modaps.eosdis.nasa.gov/map/#d:24hrs;@-51.9,-29.2,10z", "platform 29.1 along 51.2", "///filled.count.soap", "Rua 25, 1500"]) A.equal(O.pontoEscrito(q), null, q);
});

test("lista oficial de abrigos de cada país: nome, capacidade, lado no título, sinal esquecido e metros na referência nacional", async () => {
  const le = async (t, caixa = null) => { const r = await O.leArquivo(new File([t], "a.csv"), "destinations", { E, caixa, lerShape: async () => {} }), f = r.data.features[0]; return [r, [f.properties.nome, f.properties.capacidade ?? null, ...f.geometry.coordinates.map((v) => +v.toFixed(3))]]; };
  for (const [t, q] of [
    ["SHELTER_NAME,CITY,EVACUATION_CAPACITY,POST_IMPACT_CAPACITY,LATITUDE,LONGITUDE\nHIGH SCHOOL,X,500,250,29.76,-95.36\n", ["HIGH SCHOOL", "500", -95.36, 29.76]],
    ["Evacuation Center,Capacity (Families),Capacity (Persons),Lat,Long\nGym,40,200,14.59,120.98\n", ["Gym", "200", 120.98, 14.59]], ["Evacuation Center,Capacity (Families),Lat,Long\nGym,40,14.59,120.98\n", ["Gym", null, 120.98, 14.59]],
    ["MUNICIPIO,NOMBRE ALOJAMIENTO,CAPACIDAD (PERSONAS),LATITUD (N),LONGITUD (W)\nX,Coliseo,200,4.61,74.08\n", ["Coliseo", "200", -74.08, 4.61]], ["nome;Latitude (S);Longitude (W)\nA;29,17;51,87\n", ["A", null, -51.87, -29.17]],
    ["nome;Latitude (S);Longitude (W)\nA;-29,17;-51,87\n", ["A", null, -51.87, -29.17]], ["Name;Breite (N);Länge (O)\nHalle;52,52;13,40\n", ["Halle", null, 13.4, 52.52]], ["nome;Latitude (N);Longitude (E)\nA;29,17;51,87\n", ["A", null, 51.87, 29.17]],
    ["Name of Shelter,Capacity,Latitude,Longitude\nMCS,1000,N19 58 48.0,E86 16 12.0\n", ["MCS", "1000", 86.27, 19.98]], ['Shelter Name,Upazila,Capacity (person),GPS Location\nSchool,X,800,"N 22.70, E 90.35"\n', ["School", "800", 90.35, 22.7]],
    ["Designação;Concelho;Lotação;Coordenadas GPS\nPavilhão;Lisboa;300;38.72,-9.14\n", ["Pavilhão", "300", -9.14, 38.72]], ["Refugio Temporal;Capacidad de personas;Latitud;Longitud\nEscuela;150;19.43;-99.13\n", ["Escuela", "150", -99.13, 19.43]],
    ["ลำดับ,ชื่อศูนย์พักพิง,จังหวัด,ความจุ (คน),ละติจูด,ลองจิจูด\n1,โรงเรียน,ก,200,13.75,100.5\n", ["โรงเรียน", "200", 100.5, 13.75]], ["避難收容處所名稱,縣市名稱,經度,緯度,預計收容人數\n學校,台北,121.56,25.03,200\n", ["學校", "200", 121.56, 25.03]],
    ["Город;Наименование ПВР;Вместимость, чел.;Широта;Долгота\nX;Школа;200;55,75;37,61\n", ["Школа", "200", 37.61, 55.75]], ["No;Nama Pos Pengungsian;Daya Tampung;Koordinat\n1;SD 1;200;-6.20, 106.81\n", ["SD 1", "200", 106.81, -6.2]], ["Toplanma Alanı Adı;İlçe Adı;Enlem;Boylam;Kapasite (Kişi)\nPark;Y;39,92;32,85;250\n", ["Park", "250", 32.85, 39.92]]])
    A.deepEqual((await le(t))[1], q, t);
  // valores do PROJ: Reino Unido, França, Suíça, Nova Zelândia, Irlanda e Tchéquia (X para o sul e Y para o oeste, com e sem sinal)
  for (const [epsg, a, b, x, y, lo, la] of [[27700, "Easting", "Northing", 530000, 180000, -0.128, 51.504], [2154, "X (Lambert 93)", "Y (Lambert 93)", 652469, 6862035, 2.353, 48.857], [2056, "E", "N", 2600000, 1200000, 7.439, 46.951], [2193, "NZTM_X", "NZTM_Y", 1748735, 5427916, 174.776, -41.286], [2157, "ITM_E", "ITM_N", 715830, 734697, -6.26, 53.35], [5514, "X", "Y", 1043000, 743000, 14.42, 50.088], [5514, "X", "Y", -743000, -1043000, 14.42, 50.088]]) {
    const [r, p] = await le(`nome;${a};${b}\nA;${x};${y}\n`, [lo - 0.05, la - 0.05, lo + 0.05, la + 0.05]); A.equal(r.nacional, epsg); A.ok(Math.abs(p[2] - lo) < 0.003 && Math.abs(p[3] - la) < 0.003, epsg + " " + p); A.notEqual(I.tr(`Planilha em metros, na referência oficial do país (EPSG:${epsg}): a página converteu. Confira os pontos no mapa.`, "en").slice(0, 8), "Planilha");
  }
  A.deepEqual((await le("nome;Coordenada X (ETRS89 H30);Coordenada Y (ETRS89 H30)\nA;440000;4474000\n", [-3.8, 40.3, -3.6, 40.5]))[0].utm, { fuso: 30, sul: false });
  A.deepEqual((await le("Name;Breitengrad (S);Längengrad (W)\nA;29.17;51.87\nB;N/A;N/A\n"))[1], ["A", null, -51.87, -29.17]);
  // um só ponto na área, entre centenas de fora
  A.equal((await le("nome;Easting;Northing\n" + Array.from({ length: 1001 }, (_, i) => (i === 501 ? "A;530000;180000" : `X${i};${430000 + i};${380000 + i}`)).join("\n"), [-0.2, 51.4, 0, 51.6]))[0].nacional, 27700);
  // m³ não é gente, e radiano não é grau: o título fica inteiro
  A.deepEqual((await le("Name;Kapazität (m³);Breite;Länge\nHalle;80;52,52;13,40\n"))[1], ["Halle", null, 13.4, 52.52]); A.deepEqual((await le("Name;Kapazität (Personen);Breite;Länge\nHalle;80;52,52;13,40\n"))[1], ["Halle", "80", 13.4, 52.52]);
  for (const c of ["Breitengrad (rad);Längengrad (rad)", "latitude_rad;longitude_rad", "Latitude (rad);Longitude (rad)"]) await A.rejects(le(`Name;${c}\nHalle;0.9;0.2\n`), /coluna latitude/, c);
  // a tabela dentro de uma célula de observações é só texto; coordenada escrita como texto respeita a referência do arquivo
  A.deepEqual((await le('nome;latitude;longitude;obs\nA;-29.17;-51.87;"Itens:\n| Item | Quantidade |\n| --- | --- |\n| Colchão | 5 |"\nB;-29.18;-51.88;x\n'))[1], ["A", null, -51.87, -29.17]);
  A.deepEqual((await le("Lista:\n| nome | latitude | longitude |\n|---|---|---|\n| A | -29.17 | -51.87 |\n"))[1], ["A", null, -51.87, -29.17]);
  for (const c of [["-5774142", "-3397258"], [-5774142, -3397258]]) { const g = await O.leArquivo(new File([JSON.stringify({ ...fc([feat("Point", c, { nome: "A" })]), crs: { type: "name", properties: { name: "EPSG:3857" } } })], "a.geojson"), "destinations", { E }); perto(g.data.features[0].geometry.coordinates, [-51.87, -29.17], 100); }
  // sinal esquecido: só com a área marcada, e só quando nada caía nela
  const c = [-51.9, -29.2, -51.8, -29.1], s = await le("nome;latitude;longitude\nA;29,17;51,87\n", c); A.deepEqual([s[0].ajuste, s[1]], ["sinal", ["A", null, -51.87, -29.17]]); const n = await le("nome;latitude;longitude\nA;-29,17;-51,87\n", c); A.equal(n[0].ajuste, null); A.deepEqual((await le("nome;latitude;longitude\nA;29,17;51,87\n"))[1], ["A", null, 51.87, 29.17]);
});

test("textos dos formatos novos existem nas três línguas", () => {
  const osm = require("node:fs").readFileSync(require("node:path").join(__dirname, "../assets/js/cenario_osm.js"), "utf8");
  for (const c of ["A página não converte a referência de coordenadas deste relevo", "O recorte .pbf do OpenStreetMap", "Este recorte .pbf usa", "Este recorte do OpenStreetMap não tem edificações", "Este recorte do OpenStreetMap não tem ruas", "O arquivo Parquet está", "Este arquivo Parquet usa", "Este GeoParquet guarda", "A página não lê este formato", "Esta planilha do Excel tem senha", "O arquivo CityJSON não tem", "A camada não diz a referência", "Este relevo é formado por dois ou mais", "Este relevo do ENVI", "Este relevo do ERDAS não diz", "Este relevo do ERDAS guarda", "O mapa do MapInfo em .tab é", "Esta tabela do MapInfo aponta", "Esta tabela do MapInfo não tem", "Este mapa do MapInfo usa", "O arquivo .poly está", "Escolha um arquivo por vez", "Não reconheci este arquivo", "A página não lê este formato", "O ZIP não tem um relevo"]) {
    const i = osm.indexOf('"' + c); A.ok(i > 0, c); const frase = JSON.parse(osm.slice(i, osm.indexOf('"', i + 1) + 1)); for (const l of ["en", "es"]) A.notEqual(I.tr(frase, l), frase, l + ": " + frase);
  }
});
