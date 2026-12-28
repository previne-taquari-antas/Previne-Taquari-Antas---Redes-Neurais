// Traduções do fluxo principal do cenário municipal.
const test = require("node:test"),
  assert = require("node:assert/strict"),
  I = require("../assets/js/cenario_idiomas.js");

test("frases fixas e com números", () => {
  assert.equal(I.tr("Calcular", "en"), "Calculate");
  assert.equal(I.tr("Onde fica?", "es"), "¿Dónde queda?");
  assert.equal(
    I.tr("Área marcada: cerca de 2,2 km².", "en"),
    "Area marked: about 2,2 km².",
  );
  assert.equal(
    I.tr("Baixando do servidor oficial do OpenStreetMap: parte 3 de 9…", "es"),
    "Descargando del servidor oficial de OpenStreetMap: parte 3 de 9…",
  );
  assert.equal(
    I.tr("de 1,593 pessoas chegam a um ponto em até 20 min a pé", "en"),
    "of 1,593 people reach a point within 20 min on foot",
  );
});

test("aviso com várias frases é traduzido frase a frase", () => {
  const pt =
    "Mancha gerada pelo terreno, a partir dos rios mapeados. Confira no mapa e ajuste o nível acima do rio antes de calcular.";
  assert.equal(
    I.tr(pt, "en"),
    "Flood area generated from the terrain, starting from the mapped rivers. Check it on the map and adjust the level above the river before calculating.",
  );
});

test("português fica igual e o que não está na tabela não some", () => {
  assert.equal(I.tr("Calcular", "pt"), "Calcular");
  assert.equal(
    I.tr("Frase que não existe na tabela.", "en"),
    "Frase que não existe na tabela.",
  );
  assert.equal(
    I.tr("Perto de Rua Júlio de Castilhos", "en"),
    "Near Rua Júlio de Castilhos",
  );
});

test("motivos do cálculo", () => {
  assert.equal(
    I.tr("2 edificações: Sem destino alcançável no tempo escolhido", "en"),
    "2 building(s): no meeting point reachable in the chosen time",
  );
  assert.equal(
    I.tr(
      "Ponto não usado: Ginásio de Esportes — Fora dos critérios de elegibilidade, afastamento ou acesso à rede.",
      "es",
    ),
    "Punto no usado: Ginásio de Esportes — fuera de los criterios de elegibilidad, distancia o acceso a la red.",
  );
});

test("mensagem da mancha sem rios lidos: traduzida frase a frase", () => {
  const fim =
    " Confira no mapa e ajuste o nível acima do rio antes de calcular.";
  assert.equal(
    I.tr(
      "Mancha gerada pelo terreno. Não foi possível ler os rios do OpenStreetMap: a drenagem saiu só do relevo dentro da área e pode falhar para rio que vem de fora." +
        fim,
      "en",
    ),
    "Flood area generated from the terrain. The OpenStreetMap rivers could not be read: drainage came only from the terrain inside the area and may miss a river coming from outside. Check it on the map and adjust the level above the river before calculating.",
  );
});
test("terreno principal, premissas e popups ficam no idioma escolhido", () => {
  assert.equal(
    I.tr("Importar meu MDT / modelo de elevação (GeoTIFF, SRTM .hgt, DTED, ERDAS .img, ENVI, SAGA, grade .asc, .xyz, .grd, .bil ou .flt, soltos ou em ZIP)", "en"),
    "Import my DTM / elevation model (GeoTIFF, SRTM .hgt, DTED, ERDAS .img, ENVI, SAGA, .asc, .xyz, .grd, .bil or .flt grid, loose or in a ZIP)",
  );
  assert.equal(
    I.tr("Nenhum terreno carregado.", "es"),
    "Ningún terreno cargado.",
  );
  assert.equal(
    I.tr("Altura da água acima do rio (m)", "en"),
    "Water height above the river (m)",
  );
  assert.equal(
    I.tr("3/10 · ocupação não informada", "en"),
    "3/10 · occupancy not stated",
  );
  assert.equal(I.tr("381 pessoas (estimadas)", "en"), "381 people (estimated)");
  assert.equal(I.tr("capacidade não informada", "en"), "capacity not stated");
  assert.equal(I.tr("Ponto 1", "es"), "Punto 1");
  assert.equal(
    I.tr(
      "teste.tif · arquivo 64 MB · 320 × 320 pontos sobre a área (com folga em volta).",
      "en",
    ),
    "teste.tif · file 64 MB · 320 × 320 points over the area (with a surrounding margin).",
  );
});

test("frase que começa com número também é separada e traduzida", () => {
  assert.equal(
    I.tr(
      "O limiar de drenagem foi ajustado de 10 para 1 km²; o campo mostra o valor usado. 12 células sem ligação com a drenagem conhecida: não podem ser consideradas secas.",
      "en",
    ),
    "The drainage threshold was adjusted from 10 to 1 km²; the field shows the value used. 12 cells have no link to known drainage: they cannot be considered dry.",
  );
});

test("todo texto fixo da página do planejador tem versão em inglês e em espanhol", () => {
  const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "../cenario_municipal.html"), "utf8"),
    corpo = html.slice(html.indexOf("<body")).replace(/<(script|style|noscript)[\s\S]*?<\/\1>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<head[\s\S]*?<\/head>/g, ""),
    textos = corpo.split(/<[^>]+>/).map((t) => t.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim());
  // nomes próprios e palavras iguais nos dois idiomas
  const iguais = new Set(["Português", "English", "Español", "Santa Tereza (RS)", "Latitude", "Longitude", "Calcular", "Destino", "(opcional)",
    "Histórica observada", "Modelada / simulada", "HAND experimental"]);
  const faltam = [];
  for (const t of textos) {
    if (!/[a-zà-ú]{3}/i.test(t) || iguais.has(t) || t.includes("&")) continue;
    for (const lang of ["en", "es"]) if (I.tr(t, lang) === t) faltam.push(lang + ": " + t);
  }
  assert.ok(textos.length > 100);
  assert.deepEqual(faltam, []);
});
test("motivos de casa sem atendimento e lista de camadas saem inteiros no idioma escolhido", () => {
  const fs = require("node:fs"), path = require("node:path"),
    motor = fs.readFileSync(path.join(__dirname, "../assets/js/cenario_engine.js"), "utf8"),
    motivos = [...new Set(motor.match(/"(Sem [a-zã][^"]+|Cota da origem[^"]+|Cobertura de inund[^"]+ na origem|Distribuição de vagas[^"]+)"/g))].map((t) => t.slice(1, -1));
  assert.ok(motivos.length >= 8, motivos.join(" | "));
  for (const m of motivos)
    for (const lang of ["en", "es"]) {
      assert.notEqual(I.tr(m, lang), m);
      for (const n of ["1 edificação: ", "1.234 edificações: "]) {
        const r = I.tr(n + m + ".", lang);
        assert.ok(!/edificaç/.test(r), r);
      }
    }
  assert.equal(
    I.tr("Inundação: 658 · Terrain Tiles (AWS/Mapzen: SRTM e outras bases abertas, cerca de 30 m) · rios do OpenStreetMap · HAND D8 experimental · área contribuinte 10 km² · nível 4 m · ajuste automático: 10 → 2.5 km² ", "en"),
    "Flood: 658 · Terrain Tiles (AWS/Mapzen: SRTM and other open data, about 30 m) · rivers from OpenStreetMap · experimental D8 HAND · contributing area 10 km² · level 4 m · automatic adjustment: 10 → 2.5 km²",
  );
  assert.equal(
    I.tr("Terrain Tiles (AWS/Mapzen: SRTM e outras bases abertas, cerca de 30 m) · 300 × 301 pontos sobre a área (com folga em volta). Espaçamento da grade: cerca de 17,3 × 17,3 m.", "es"),
    "Terrain Tiles (AWS/Mapzen: SRTM y otras bases abiertas, cerca de 30 m) · 300 × 301 puntos sobre el área (con margen alrededor). Espaciado de la cuadrícula: unos 17,3 × 17,3 m.",
  );
  assert.equal(
    I.tr("Edificações: 2996 · OpenStreetMap (ODbL), dados de 2026-12-25 + VIDA v2 · Google/Microsoft Open Buildings (ODbL; contornos estimados por imagens)", "es"),
    "Edificaciones: 2996 · OpenStreetMap (ODbL), datos de 2026-12-25 + VIDA v2 · Google/Microsoft Open Buildings (ODbL; contornos estimados a partir de imágenes)",
  );
});
test("avisos de área sem casas mapeadas, arquivos e confirmações não misturam idiomas", () => {
  for (const t of ["Baixado do OpenStreetMap: 200 ruas e 0 edificações. O complemento global não foi concluído. Nenhum contorno encontrado nessa área. Importe a base de edificações do município. Nenhuma edificação mapeada nessa área: importe as edificações do município.",
    "O complemento global não foi concluído. A base global não tem cobertura catalogada nesta área. Importe a base do município.",
    "7 edificações com contorno defeituoso entraram como ponto. 2 itens com defeito no mapa ficaram de fora.",
    "Limpar o cenário atual? Baixe as predefinições antes se quiser preservá-las.", "Substituir o cenário atual pelo exemplo?",
    "Desenho registrado. Revise os parâmetros antes de calcular.",
    "r.tif · MDT selecionado. Defina uma área de interesse e calcule para ler o recorte na resolução original."])
    for (const lang of ["en", "es"])
      assert.doesNotMatch(I.tr(t, lang), /não|nenhum|importe as|foi conclu|entraram com[^o]*ponto|ficaram|atual|desenho|defina uma|selecionado/i, lang + ": " + I.tr(t, lang));
});

test("aviso de várias frases é traduzido também quando vem emendado com outros", () => {
  const avisos = [
    "As ruas deste arquivo não se ligam umas às outras: são 24 pedaços, e o maior tem 4% da extensão. Assim, o cálculo não acha caminho para muita gente. O arquivo precisa trazer o eixo das ruas; o contorno das quadras, como as faces de logradouros do IBGE, não serve. Se não houver outro, use Baixar ruas e edificações do OpenStreetMap.",
    "O arquivo tem 497 áreas. Entrou só a deste lugar: Muçum. Para trocar, procure o outro lugar no mapa e envie o arquivo de novo.",
    "O item 12 do arquivo tem coordenada que não é longitude e latitude em graus (WGS84). Corrija esse item e envie de novo.",
    "90% das pessoas atendidas chegam em até 12 min. Maior caminhada: 20 min.",
  ];
  for (const lang of ["en", "es"]) for (const a of avisos) {
    const so = I.tr(a, lang), antes = "Camada importada: Vias.", depois = "12 itens de longe ficaram de fora.";
    assert.notEqual(so, a);
    assert.equal(I.tr([antes, a, depois].join(" "), lang), [I.tr(antes, lang), so, I.tr(depois, lang)].join(" "));
  }
  assert.equal(I.tr("Texto que a tabela não conhece. Outro igual. Camada importada: Vias.", "en"), "Texto que a tabela não conhece. Outro igual. Layer imported: roads.");
});
