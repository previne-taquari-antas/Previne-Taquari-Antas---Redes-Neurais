// Arquivos que uma prefeitura costuma ter: SIRGAS/UTM, planilha, GeoJSON com defeito de exportação, formato errado.
const test = require("node:test"), A = require("node:assert/strict");
const E = require("../assets/js/cenario_engine.js"), O = require("../assets/js/cenario_osm.js"), I = require("../assets/js/cenario_idiomas.js");
const X = -51.96, Y = -29.46, anel = (x = X, y = Y, a = 0.01) => [[x, y], [x + a, y], [x + a, y + a], [x, y + a], [x, y]];
const feat = (type, coordinates, properties = {}) => ({ type: "Feature", properties, geometry: { type, coordinates } });
const fc = (features, extra = {}) => ({ type: "FeatureCollection", ...extra, features }), area = fc([feat("Polygon", [anel()])]);
const crs = (n) => ({ crs: { type: "name", properties: { name: n } } });
const le = (conteudo, nome, kind = "aoi") => O.leArquivo(new File([typeof conteudo === "object" && !(conteudo instanceof Uint8Array) ? JSON.stringify(conteudo) : conteudo], nome), kind, { E, lerShape: () => { throw Error("shape"); } });
const perto = (a, b, m = 0.01) => A.ok(E.distance(a, b) < m, JSON.stringify([a, b]));

test("SIRGAS 2000 e UTM viram longitude e latitude", async () => {
  perto(O.conversorCRS("EPSG:32633")([500000, 0]), [15, 0]); perto(O.conversorCRS("EPSG:32722")([500000, 10000000]), [-51, 0]);
  perto(O.conversorCRS("EPSG:3857")([20037508.342789244 / 2, 0]), [90, 0]);
  const r = await le({ ...area, ...crs("urn:ogc:def:crs:EPSG::4674") }, "a.geojson"); A.deepEqual(r.data.features[0].geometry.coordinates, [anel()]);
  for (const n of ["EPSG:29192", "EPSG:4230", "EPSG:31986"]) await A.rejects(le({ ...area, ...crs(n) }, "a.geojson"), /referência incompatível/);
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
  for (const [c, n, k, re] of [["", "a.json", "aoi", /vazio/], ["{\"type\":", "a.geojson", "aoi", /incompleto/], ["oi", "a.json", "aoi", /Não reconheci/], ["Rar!", "a.rar", "aoi", /Não reconheci/],
    ["x", "a.shp", "aoi", /vários arquivos/], ["SQLite format 3\0", "a.gpkg", "aoi", /GeoPackage/], ["AC1032", "a.dwg", "aoi", /CAD/], ["  0\nSECTION", "a.dxf", "aoi", /CAD/], [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), "a.xls", "destinations", /Excel/], [new Uint8Array([0x50, 0x4b, 3, 4]), "a.xlsx", "aoi", /compactado está incompleto/], [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), "a.xlsx", "destinations", /com senha/], [new Uint8Array([0x50, 0x4b, 3, 4]), "a.kmz", "aoi", /compactado está incompleto/],
    [utm, "a.json", "aoi", /metros \(UTM\)/], [japao, "a.json", "destinations", /trocadas/], [japao, "a.json", "roads", /não tem linhas/]]) {
    let msg = ""; await le(c, n, k).catch((e) => (msg = e.message)); A.match(msg, re);
    for (const l of ["en", "es"]) A.doesNotMatch(I.tr(msg, l), /arquivo|não|planilha|coordenadas parecem/i, l + ": " + I.tr(msg, l));
  }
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
  for (const k of [{ ProjectedCSTypeGeoKey: 2154 }, { ProjectedCSTypeGeoKey: 29192 }, { ProjectedCSTypeGeoKey: 32767 }, { GeographicTypeGeoKey: 4618 }, {}]) A.equal(O.referenciaRaster(k), null);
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
