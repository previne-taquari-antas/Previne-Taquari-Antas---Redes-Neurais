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
    I.tr("Importar meu MDT / modelo de elevação (GeoTIFF)", "en"),
    "Import my DTM / elevation model (GeoTIFF)",
  );
  assert.equal(
    I.tr("Nenhum terreno carregado.", "es"),
    "Ningún terreno cargado.",
  );
  assert.equal(
    I.tr("Altura sobre a drenagem (m)", "en"),
    "Height above drainage (m)",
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
