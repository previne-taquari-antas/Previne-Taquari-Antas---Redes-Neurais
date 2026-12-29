"use strict";
(() => {
  const layoutOverrides = document.createElement("style");
  layoutOverrides.id = "municipal-layout-overrides";
  layoutOverrides.textContent = "fieldset{min-inline-size:0;min-width:0;max-inline-size:100%}#blockList{min-width:0;max-width:100%}#blockList li,#blockList strong,#blockList small{overflow-wrap:anywhere;word-break:break-word}#results{min-width:0;max-width:100%;overflow-wrap:anywhere}";
  document.head.append(layoutOverrides);
  // idioma do fluxo principal (assets/js/cenario_idiomas.js); sem o arquivo, fica em português
  const I = window.CenarioIdioma || {
    tr: (t) => t,
    aplica() {},
    idioma: () => "pt",
  };
  let LANG = I.idioma();
  const LOC = () =>
    LANG === "en" ? "en-US" : LANG === "es" ? "es-ES" : "pt-BR";
  const $ = (id) => document.getElementById(id);
  // Stop before binding controls or accessing modules that failed to load.
  // Optional readers keep their existing, action-specific error handling.
  if (!window.L || !window.CenarioEngine || !window.CenarioOSM || !window.CenarioTerreno) {
    const box = $("status"), message = "Não foi possível iniciar a ferramenta. Parte dos arquivos não carregou. Verifique a conexão e tente novamente.",
      retryText = "Tentar carregar novamente", retry = document.createElement("button");
    box.textContent = message;
    box.className = "status error";
    box.setAttribute("role", "alert");
    box.setAttribute("aria-live", "assertive");
    box.tabIndex = -1;
    document.querySelectorAll("button,input,select").forEach(control => {
      if (!control.hasAttribute("data-lang")) control.disabled = true;
    });
    retry.id = "retryStartup";
    retry.type = "button";
    retry.className = "primary";
    retry.textContent = retryText;
    retry.onclick = () => location.reload();
    box.after(retry);
    const language = lang => {
      LANG = lang;
      try { localStorage.setItem("previne-idioma", lang); } catch (_) {}
      I.aplica([document.body], lang);
      box.textContent = I.tr(message, lang);
      retry.textContent = I.tr(retryText, lang);
      document.querySelectorAll("[data-lang]").forEach(button =>
        button.setAttribute("aria-pressed", String(button.dataset.lang === lang)));
    };
    document.querySelectorAll("[data-lang]").forEach(button =>
      button.onclick = () => language(button.dataset.lang));
    language(LANG);
    box.focus();
    return;
  }
  const E = CenarioEngine,
    fc = (features) => ({ type: "FeatureCollection", features }),
    state = {
      layers: {},
      sources: {},
      revision: 0,
      result: null,
      snapshot: null,
      terrain: null,
      pendingTerrainFile: null,
      pendingTerrainMetadata: null,
      handConfiguration: null,
      handTerrain: null,
      handDirty: false,
      downloadAreas: {},
      generatedFloodArea: null,
      areaKey: "null",
      buildingDownload: null,
    };
  const labels = {
      aoi: "Área de interesse",
      roads: "Vias",
      buildings: "Edificações",
      flood: "Inundação",
      eligible: "Áreas elegíveis",
      destinations: "Destinos",
      blocks: "Bloqueios",
    },
    colors = {
      aoi: "#526c62",
      roads: "#667d73",
      buildings: "#be731a",
      flood: "#2479c7",
      eligible: "#669e25",
      destinations: "#116e4a",
      blocks: "#c3382c",
    };
  const drainageLabel = document.createElement("label"), drainageAuto = document.createElement("input");
  drainageAuto.type = "checkbox";
  drainageAuto.id = "adaptDrainage";
  drainageAuto.checked = true;
  drainageLabel.append(drainageAuto, document.createTextNode(" Refinar automaticamente a drenagem quando faltar referência na área"));
  $("drainArea").closest("label").after(drainageLabel);
  const drainageHelp = document.createElement("p");
  drainageHelp.className = "muted";
  drainageHelp.textContent = "Testa uma rede derivada do relevo mais detalhada quando o recorte não tem área molhada conhecida e ainda contém células sem referência. O limiar efetivo fica informado no campo e no cenário. Desative para manter um limiar manual.";
  drainageLabel.after(drainageHelp);
  const globalLabel=document.createElement("label"),globalOption=document.createElement("input");
  globalOption.type="checkbox";globalOption.id="globalBuildings";globalOption.checked=true;
  globalLabel.append(globalOption,document.createTextNode(" Complementar o download com edificações estimadas por imagens"));
  const globalHelp=document.createElement("p");globalHelp.className="muted";globalHelp.id="globalBuildingsHelp";
  globalHelp.textContent="Busca contornos ausentes na base aberta Google/Microsoft (VIDA v2, 2024). Pode haver omissões, construções antigas e falsos positivos. Não informa moradores nem uso residencial. Confira com o cadastro municipal.";
  const globalButton=document.createElement("button");globalButton.id="globalBuildingsDownload";globalButton.type="button";
  globalButton.textContent="Buscar edificações ausentes";globalButton.setAttribute("aria-describedby",globalHelp.id);
  const globalInfo=document.createElement("p");globalInfo.id="buildingCoverageInfo";globalInfo.className="notice";globalInfo.setAttribute("role","status");globalInfo.hidden=true;
  $("passo2").append(globalLabel,globalHelp,globalButton,globalInfo);
  const optionIds = [
    "municipality",
    "minutes",
    "speed",
    "peoplePerBuilding",
    "roadTypes",
    "allBuildings",
    "globalBuildings",
    "floodType",
    "floodEvent",
    "margin",
    "excludeFlood",
    "mode",
    "enforceCapacity",
    "drainArea",
    "adaptDrainage",
    "handLevel",
    "destinationPriority",
    "minElevation",
    "minElevationGain",
    "pointObjective",
    "pointAlternative",
  ];
  const defaultOptions = Object.fromEntries(
    optionIds.map((id) => [
      id,
      $(id).type === "checkbox" ? $(id).checked : $(id).value,
    ]),
  );
  function restoreDefaults() {
    for (const [id, value] of Object.entries(defaultOptions)) {
      if ($(id).type === "checkbox") $(id).checked = value;
      else $(id).value = value;
    }
    $("autoLevel").value = $("handLevel").value;
  }
  // These are uncommitted editing tools, not saved scenario parameters.
  function clearEditingDrafts() {
    for (const id of ["source", "pointLatitude", "pointLongitude"]) {
      $(id).value = "";
      $(id).setCustomValidity("");
    }
    $("coordinateKind").value = "blocks";
    $("drawKind").value = "blockLine";
  }
  const importOperations = new Map();
  let terrainReadOperation = 0;
  let placeSearchOperation = 0;
  let placeSelectionOperation = 0;
  function cancelPlaceSearch() {
    placeSearchOperation++;
    placeSelectionOperation++;
    $("placeSearch").disabled = false;
    $("placeResults").replaceChildren();
  }
  function currentPlaceSearch(context) {
    return context.operation === placeSearchOperation &&
      context.revision === state.revision && context.query === $("placeQuery").value.trim();
  }
  function clearPendingTerrain() {
    terrainReadOperation++;
    state.pendingTerrainFile = null;
    state.pendingTerrainMetadata = null;
  }
  function savedTerrain(raw) {
    if (raw == null) return null;
    const { width, height, bbox, values } = raw;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 4000000 ||
        !Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite) ||
        bbox[0] < -180 || bbox[2] > 180 || bbox[1] < -90 || bbox[3] > 90 || bbox[0] >= bbox[2] || bbox[1] >= bbox[3] ||
        (raw.rasterCRS && raw.rasterCRS !== "EPSG:4326") || raw.deferred ||
        !Array.isArray(values) || values.length !== width * height ||
        !values.every(v => v === null || (typeof v === "number" && Number.isFinite(v))) || !values.some(Number.isFinite))
      throw Error("Terreno salvo inválido: confira dimensões, extensão geográfica e células (máximo de 4 milhões).");
    return { ...raw, values: values.map(v => v === null ? NaN : v) };
  }
  function validatedScenario(data) {
    const record = value => value && typeof value === "object" && !Array.isArray(value),
      fail = message => { throw Error("Predefinições inválidas: " + message); },
      validBox = box => Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) &&
        box[0] >= -180 && box[2] <= 180 && box[1] >= -90 && box[3] <= 90 && box[0] < box[2] && box[1] < box[3];
    if (!record(data) || data.schema !== "previne-municipal-v1" || !record(data.layers) || !record(data.options))
      fail("arquivo de cenário incompatível.");
    const layers = {}, sources = {}, opts = { ...defaultOptions }, downloadAreas = {};
    for (const [kind, layer] of Object.entries(data.layers)) {
      if (!Object.hasOwn(labels, kind)) fail("camada desconhecida: " + kind);
      if (layer?.metadata != null && !record(layer.metadata)) fail("metadados da camada " + kind);
      layers[kind] = E.validate(layer, kind, { allowEmpty: !["roads", "buildings"].includes(kind) });
    }
    if (data.sources != null && !record(data.sources)) fail("fontes devem ser um objeto de textos.");
    for (const [kind, source] of Object.entries(data.sources || {})) {
      if (!Object.hasOwn(labels, kind) || typeof source !== "string") fail("fonte da camada " + kind);
      sources[kind] = source;
    }
    for (const id of optionIds) {
      const value = data.options[id];
      if (value == null) continue;
      const input = $(id).cloneNode(true);
      if (input.type === "checkbox") {
        if (typeof value !== "boolean") fail("opção " + id + " deve ser booleana.");
        opts[id] = value;
      } else {
        if (!["string", "number"].includes(typeof value) || typeof value === "number" && !Number.isFinite(value)) fail("opção " + id);
        input.value = String(value);
        if (input.tagName === "SELECT" && ![...input.options].some(option => option.value === String(value)) ||
            input.type === "number" && String(value).trim() !== "" && input.value === "" || !input.checkValidity()) fail("opção " + id);
        if (id === "pointAlternative" && !["0", "1", "2"].includes(String(value))) fail("alternativa de pontos.");
        if (id === "pointObjective" && !["balanced", "legacy"].includes(String(value))) fail("objetivo da seleção.");
        opts[id] = input.value;
      }
    }
    if (data.downloadAreas != null && !record(data.downloadAreas)) fail("extensões de download.");
    const bounds = layers.aoi?.features.length ? L.geoJSON(layers.aoi).getBounds() : null,
      aoiBox = bounds ? [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()] : null;
    if (aoiBox) O.validaCaixa(aoiBox);
    else if (layers.roads?.features.length) validaArea(layers.roads,true);
    for (const [kind, box] of Object.entries(data.downloadAreas || {})) {
      if (!["roads", "buildings"].includes(kind) || !validBox(box)) fail("extensão de download da camada " + kind);
      downloadAreas[kind] = box.slice();
    }
    for (const kind of ["roads", "buildings"])
      if (!downloadAreas[kind] && aoiBox && sources[kind]?.startsWith("OpenStreetMap (ODbL)")) downloadAreas[kind] = aoiBox.slice();
    if (data.generatedFloodArea != null && !validBox(data.generatedFloodArea)) fail("extensão da mancha gerada.");
    const layerConfiguration = layerHandConfiguration(layers.flood),
      handConfiguration = data.handConfiguration || layerConfiguration;
    if (handConfiguration != null && (!record(handConfiguration) || !Number.isFinite(handConfiguration.level) ||
        handConfiguration.level < 0 || handConfiguration.level > 200 || !Number.isFinite(handConfiguration.drainArea) || handConfiguration.drainArea < .001))
      fail("parâmetros de geração HAND.");
    if (handConfiguration && layerConfiguration &&
      (Math.abs(handConfiguration.level - layerConfiguration.level) > 1e-9 ||
        Math.abs(handConfiguration.drainArea - layerConfiguration.drainArea) > 1e-9))
      fail("parâmetros HAND incompatíveis com a camada de inundação.");
    if (data.handStale != null && typeof data.handStale !== "boolean") fail("indicador de mancha desatualizada.");
    // os rios do mapa que o cálculo não deixa a rota atravessar: sem eles, o cenário reaberto daria outro resultado
    const rios = data.watercourses; let pontosDeRio = 0;
    if (rios != null && (!record(rios) || !validBox(rios.caixa) || !Array.isArray(rios.linhas) || !rios.linhas.every(x => record(x) && ["river", "stream"].includes(x.kind) &&
        Array.isArray(x.line) && x.line.length > 1 && (pontosDeRio += x.line.length) <= 2e6 && x.line.every(c => Array.isArray(c) && c.length === 2 && c.every(Number.isFinite) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90))))
      fail("rios do mapa.");
    return { layers, sources, options: opts, downloadAreas, terrain: savedTerrain(data.terrain), rios: rios ? { caixa: rios.caixa, linhas: rios.linhas } : null,
      generatedFloodArea: data.generatedFloodArea?.slice() || (layers.flood?.metadata && aoiBox ? aoiBox : null),
      handConfiguration, handStale: !!data.handStale };
  }
  function handParameters() {
    return { level: Number($("handLevel").value), drainArea: Number($("drainArea").value) };
  }
  function isHandLayer(layer) {
    return !!layer && (!!layer.metadata?.handConfiguration || layer.metadata?.drainageThresholdM2 != null ||
      layer.features.some(feature => /HAND/i.test(feature.properties?.modelo || "")));
  }
  function layerHandConfiguration(layer) {
    if (!layer) return null;
    if (layer.metadata?.handConfiguration) return { ...layer.metadata.handConfiguration };
    const levels = layer.features.filter(feature => /HAND/i.test(feature.properties?.modelo || ""))
      .map(feature => feature.properties.nivel_m), drainArea = layer.metadata?.drainageThresholdM2 / 1e6;
    if (!levels.length || !levels.every(level => Number.isFinite(level) && level >= 0 && level <= 200 && level === levels[0]) ||
      !Number.isFinite(drainArea) || drainArea < .001) return null;
    return { level: levels[0], drainArea };
  }
  function updateFloodLegend() {
    const label = $("legInund");
    if (!label) return;
    const layer = state.layers.flood, configuration = state.handConfiguration || layerHandConfiguration(layer),
      text = !isHandLayer(layer) ? "inundação" : configuration
        ? `inundação simulada (HAND ${configuration.level} m)`
        : "inundação simulada (HAND; configuração não verificada)";
    label.textContent = I.tr(text, LANG);
  }
  function handIsStale() {
    if (!state.layers.flood) return false;
    if (state.handDirty) return true;
    if (!state.handConfiguration) return false;
    const p = handParameters(), used = state.handConfiguration;
    return state.handDirty || p.level !== used.level || p.drainArea !== used.drainArea || state.terrain !== state.handTerrain;
  }
  function rememberHand(configuration = handParameters()) {
    state.handConfiguration = { ...configuration };
    state.handTerrain = state.terrain;
    state.handDirty = false;
  }
  function forgetHand() {
    state.handConfiguration = null;
    state.handTerrain = null;
    state.handDirty = false;
  }
  function derivedFlood() {
    const layer = state.layers.flood;
    return !!layer && (!!layer.coverage || !!layer.metadata && Object.hasOwn(layer.metadata, "drainageThresholdM2") ||
      layer.features.some(feature => /HAND/i.test(feature.properties?.modelo || "")));
  }
  function floodReadOnly() {
    status("A mancha HAND ou com cobertura derivada é somente leitura. Gere novamente o HAND ou remova a camada de inundação para importar ou desenhar uma nova camada municipal.", true);
  }
  // aviso de área reduzida pela página (cidade densa), mostrado com o resultado
  let avisoArea = "";
  let statusPt = null;
  const status = (text, error = false) => {
    statusPt = text;
    $("status").textContent = I.tr(text, LANG);
    // error = true: erro; "aviso": o cálculo terminou, mas o resultado pede atenção
    $("status").className = "status" + (error === "aviso" ? " aviso" : error ? " error" : "");
  };
  function download(content, name, type = "application/json") {
    const url = URL.createObjectURL(
        content instanceof Blob ? content : new Blob([content], { type }),
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function invalidate() {
    state.buildingDownload?.abort();
    paraSonda();
    const key = JSON.stringify(state.layers.aoi || null);
    if (state.areaKey !== key) {
      state.areaKey = key;
      if (state.rios && !boxCoversArea(state.rios.caixa)) state.rios = null;
      for (const kind of ["roads", "buildings"]) {
        if (state.downloadAreas[kind] && !boxCoversArea(state.downloadAreas[kind])) {
          delete state.layers[kind];
          delete state.sources[kind];
          delete state.downloadAreas[kind];
        }
      }
      if (state.generatedFloodArea && !boxCoversArea(state.generatedFloodArea)) {
        delete state.layers.flood;
        delete state.sources.flood;
        state.generatedFloodArea = null;
      }
    }
    state.revision++;
    cancelPlaceSearch();
    const tinha = !!state.result;
    state.result = null;
    state.snapshot = null;
    buildingActions.clear();
    if (routeLayer) routeLayer.clearLayers();
    if (resultLayer) resultLayer.clearLayers();
    updateBlockedRoads();
    // sem resultado anterior, a área do resultado fica escondida até haver um
    $("results").hidden = !tinha;
    $("results").textContent =
      "Configuração alterada. Calcule novamente para atualizar os resultados.";
    $("csv").disabled = $("routes").disabled = true;
    updateBlockStatus();
    updateExposureDisplay();
  }
  function boxCoversArea(box) {
    if (!state.layers.aoi?.features.length) return false;
    const area = areaBox();
    return box[0] <= area[0] && box[1] <= area[1] && box[2] >= area[2] && box[3] >= area[3];
  }
  function assertRevision(revision) {
    if (revision !== state.revision) {
      const err = Error("Configuração alterada durante o download. Os dados anteriores foram descartados. Inicie novamente para a área atual.");
      err.code = "SCENARIO_CHANGED";
      throw err;
    }
  }
  function options() {
    syncDemandMode();
    return Object.fromEntries(
      optionIds.map((id) => [
        id,
        $(id).type === "checkbox" ? $(id).checked : $(id).value,
      ]),
    );
  }
  let map,
    editable,
    routeLayer,
    resultLayer,
    blockedRoadLayer,
    displayLayers = [],
    drawer = null,
    drawTarget = "blocks",
    drawType = null,
    drawVertices = 0,
    drawCompleted = false,
    drawRegistered = false,
    terrainOverlay = null,
    terrainLegend = null;
  const buildingActions = new Map();
  const buildingLayers = new Map();
  const blockLayers = new Map();
  const destinationLabels = new WeakMap();
  function destinationInfo(r, index, localized = false) {
    if (!Number.isInteger(index) || !r.destinations[index]) return null;
    if (!destinationLabels.has(r)) {
      const roads = (r.scenarioSnapshot?.layers.roads?.features || []).filter(f => f.properties?.name)
        .flatMap(({properties:{name},geometry:g}) => (g?.type === "LineString" ? [g.coordinates] : g?.type === "MultiLineString" ? g.coordinates : []).map(c => ({name,c}))),
        // sem rua com nome por perto, serve de referência uma edificação com nome (escola, igreja, mercado)
        marcos = (r.scenarioSnapshot?.layers.buildings?.features || []).filter(f => f.properties?.name)
          .map(f => ({name:f.properties.name,p:E.representative(f.geometry)}));
      destinationLabels.set(r, r.destinations.map((d,i) => {
        const generated = d.origin === "algoritmo" && /^Ponto sugerido \d+$/.test(String(d.name));
        let road = null, nearest = 150;
        if (generated) for (const {name,c} of roads)
          for (let j=1;j<c.length;j++) {
            const distance = E.project(d.p,c[j-1],c[j]).d;
            if (distance < nearest) { road = name; nearest = distance; }
          }
        if (generated && !road) for (const m of marcos) {
          const distance = E.distance(d.p,m.p);
          if (distance < nearest) { road = m.name; nearest = distance; }
        }
        return { generated, id: "ponto-"+(i+1), numero:i+1,
          nome: generated ? road ? "Perto de "+road : "Sugerido pelo cálculo" : d.name,
          nome_original:d.name, latitude:d.p[1], longitude:d.p[0] };
      }));
    }
    const {generated,...info} = destinationLabels.get(r)[index];
    if (localized && generated) info.nome = I.tr(info.nome,LANG);
    return info;
  }
  const isPendingBuilding = b => b.required && b.destination == null || b.demandStatus === "indeterminate";
  const BUILDING_REFERENCE_NOTE = "edificacao_id/edificacao_indice identificam cada registro pela posição na base desta execução e relacionam CSV, rotas e pendências. Nos GeoJSON, id corresponde a edificacao_id. edificacao mantém o ID de origem ou o número substituto do cálculo; pode repetir ou estar vazio. Alterar a base ou sua ordem pode renumerar as referências. O CSV mantém a proteção contra fórmulas nos campos de texto.";
  const buildingReference = i => ({edificacao_id:"edificacao-"+(i+1),edificacao_indice:i+1});
  function exportPending(r) {
    if (r.scenarioSnapshot?.revision !== state.revision)
      throw Error("Configuração alterada. Calcule novamente para atualizar os resultados.");
    const features = [];
    r.buildings.forEach((b,i) => {
      if (!isPendingBuilding(b)) return;
      const reference = buildingReference(i);
      features.push({type:"Feature",id:reference.edificacao_id,geometry:structuredClone(r.scenarioSnapshot.layers.buildings.features[i].geometry),
        properties:{edificacao:b.id,...reference,pessoas:b.people,populacao_estimada:b.estimated,
          motivo:b.demandStatus === "indeterminate" ? "Exposição indeterminada" : b.reason,
          demanda_status:b.demandStatus,classe_exposicao_edificacao:b.exposureClass,
          edificacao_intersecta_mancha:!!b.floodIntersects,
          latitude_calculo:b.p[1],longitude_calculo:b.p[0]}});
    });
    download(JSON.stringify({type:"FeatureCollection",metadata:{options:r.scenarioSnapshot.options,
      sources:r.scenarioSnapshot.sources,cenario_parcial:!!r.summary.floodCoveragePartial,
      sem_atendimento:r.buildings.filter(b=>b.required&&b.destination==null).length,
      exposicao_indeterminada:r.summary.indeterminateBuildings,
      referencia_edificacoes:BUILDING_REFERENCE_NOTE,
      referencia_espacial:"Geometria da edificação fornecida; coordenadas de cálculo são pontos representativos, não entradas validadas. Este arquivo não contém rotas."},features}),
      "pendencias_municipais.geojson","application/geo+json");
  }
  map = L.map("map", { worldCopyJump: true }).setView([10, -20], 2);
  // Canvas nas bases densas evita dezenas de milhares de elementos SVG.
  // Camadas editáveis e bloqueios conservam seus renderizadores próprios.
  const denseRenderer = L.canvas({ padding: 0.25 });
  map.createPane("terrainPane").style.zIndex=300;
  const fundo = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    referrerPolicy: "strict-origin-when-cross-origin",
  }).addTo(map);
  editable = L.featureGroup().addTo(map);
  routeLayer = L.featureGroup().addTo(map);
  resultLayer = L.featureGroup().addTo(map);
  blockedRoadLayer = L.featureGroup().addTo(map);
  if (L.Control.Draw)
    map.addControl(
      new L.Control.Draw({
        position: "topright",
        draw: false,
        edit: { featureGroup: editable },
      }),
    );
  // Folha impressa: o mapa toma o tamanho do papel e mostra a área inteira. Quem aproximou um trecho
  // de dentro da área imprime esse trecho. Depois tudo volta ao que estava na tela.
  let antesDeImprimir = null;
  function preparaImpressao() {
    if (antesDeImprimir) return;
    const caixa = $("map"), vista = map.getBounds();
    antesDeImprimir = { estilo: caixa.style.cssText, centro: map.getCenter(), zoom: map.getZoom(), legenda: $("mapLegend").open };
    let alvo = vista;
    try {
      const [w, s, e, n] = caixaTrabalho(), area = L.latLngBounds([s, w], [n, e]);
      if (!area.contains(vista)) alvo = area;
    } catch (_) { /* sem área marcada: imprime o que está na tela */ }
    $("mapLegend").open = true;
    caixa.style.width = "700px";
    caixa.style.height = "472px";
    map.invalidateSize({ animate: false, pan: false });
    map.fitBounds(alvo, { animate: false, padding: [6, 6] });
  }
  function desfazImpressao() {
    if (!antesDeImprimir) return;
    const { estilo, centro, zoom, legenda } = antesDeImprimir;
    antesDeImprimir = null;
    $("map").style.cssText = estilo;
    $("mapLegend").open = legenda;
    map.invalidateSize({ animate: false, pan: false });
    map.setView(centro, zoom, { animate: false });
  }
  let imprimiu = false; // o navegador avisou que abriu a impressão
  window.addEventListener("beforeprint", () => { imprimiu = true; preparaImpressao(); });
  window.addEventListener("afterprint", desfazImpressao);
  function popupText(text) {
    const span = document.createElement("span");
    span.dataset.popupPt = text;
    span.textContent = text.split(" · ").map((part) => I.tr(part, LANG)).join(" · ");
    return span;
  }
  map.on("popupopen", ({ popup }) => {
    const node = popup.getContent();
    if (node?.dataset?.popupPt)
      node.textContent = node.dataset.popupPt.split(" · ").map((part) => I.tr(part, LANG)).join(" · ");
  });
  // parte da área de interesse sem ligação com a drenagem conhecida (a folga do recorte do relevo não conta)
  let displayedCoverageMask = null;
  function semDrenagem(layer = state.layers.flood) {
    const c = layer?.coverage;
    if (!c?.classes?.length) return null;
    // Use the same cell-centre polygon mask as drainage refinement. A bounding
    // box would count holes, gaps between parts and excluded concave corners.
    if(!displayedCoverageMask||displayedCoverageMask.coverage!==c||
       displayedCoverageMask.areaKey!==state.areaKey||displayedCoverageMask.area!==state.layers.aoi)
      displayedCoverageMask={coverage:c,areaKey:state.areaKey,area:state.layers.aoi,
        mask:CenarioTerreno.areaMask(c.width,c.height,c.bbox,state.layers.aoi)};
    const {total,unknown:zero}=CenarioTerreno.coverageSummary(layer,displayedCoverageMask.mask);
    if (!total) return null;
    return { km2: zero * window.CenarioOSM.areaKm2(c.bbox) / c.classes.length, pct: 100 * zero / total };
  }
  // "1,2 km² (8% da área de interesse)"; vazio quando toda a área tem drenagem
  function textoSemDrenagem(layer = state.layers.flood) {
    const meta = layer?.metadata;
    // mancha sem a grade de cobertura (arquivo antigo): só a contagem do recorte inteiro
    if (!layer?.coverage && meta?.unresolvedCells && meta.totalCells)
      return `${Math.round(100 * meta.unresolvedCells / meta.totalCells)}% do recorte do relevo está sem referência de drenagem.`;
    const d = semDrenagem(layer);
    if (!d || d.km2 <= 0) return "";
    const km2 = d.km2.toLocaleString(LOC(), { maximumFractionDigits: d.km2 < 1 ? 2 : 1 }),
      pct = d.pct < 1 ? "menos de 1" : Math.round(d.pct);
    return `${km2} km² (${pct}% da área de interesse) sem ligação com a drenagem conhecida, em cinza no mapa: não podem ser consideradas secas.`;
  }
  function render() {
    const estimated=(state.layers.buildings?.features||[]).filter(f=>f.properties?.estimated_footprint===true).length;
    const buildingSource=state.sources.buildings||"";
    globalInfo.hidden=!state.layers.buildings;
    globalInfo.dataset.pt=buildingSource.includes("Sem contornos globais utilizáveis no recorte")
      ? "A base global não trouxe contornos utilizáveis para este recorte. As edificações já carregadas foram mantidas. Isso não confirma cobertura completa: importe a base municipal para completar o cadastro."
      : buildingSource.includes("Complemento global indisponível")
      ? "O complemento global não foi concluído. O cálculo usa somente as edificações carregadas; construções ausentes não entram na demanda. Tente Buscar edificações ausentes ou importe o cadastro municipal."
      : estimated
      ? `${estimated.toLocaleString(LOC())} contornos estimados por imagens complementam a base. A contagem de pessoas depende da cobertura e dos atributos das edificações; confirme em campo.`
      : buildingSource && !/OpenStreetMap|VIDA/.test(buildingSource)
      ? "As edificações vieram do arquivo enviado. A casa que não está nele não entra na conta."
      : "A cobertura de edificações pode ser incompleta. Se faltam casas no mapa, toque em Buscar edificações ausentes ou importe o cadastro municipal.";
    globalInfo.textContent=I.tr(globalInfo.dataset.pt,LANG);
    const denseBase = (state.layers.buildings?.features.length || 0) > 10000 ||
      (state.layers.roads?.features.length || 0) > 10000;
    syncDemandMode();
    if (drawer?.enabled() && !drawCompleted) drawer.disable();
    editable.clearLayers();
    blockLayers.clear();
    buildingLayers.clear();
    displayLayers.forEach((l) => map.removeLayer(l));
    displayLayers = [];
    $("layers").replaceChildren();
    for (const [kind, layer] of Object.entries(state.layers)) {
      const readOnly = kind === "flood" && derivedFlood();
      const li = document.createElement("li");
      li.append(
        document.createTextNode(
          labels[kind] +
            ": " +
            layer.features.length +
            " · " +
            (state.sources[kind] || "Fonte não informada") +
            " ",
        ),
      );
      const b = document.createElement("button");
      b.textContent = "Remover";
      b.onclick = () => {
        delete state.layers[kind];
        delete state.sources[kind];
        if (kind === "flood") forgetHand();
        invalidate();
        render();
      };
      li.append(b);
      $("layers").append(li);
      const geo = L.geoJSON(layer, {
        // Áreas e edificações compartilham o Canvas: um polígono SVG por cima
        // dele interceptaria o clique antes de chegar ao footprint da casa.
        renderer: denseBase && !["blocks", "destinations"].includes(kind) ? denseRenderer : undefined,
        style: () => ({
          color: colors[kind],
          // a mancha gerada pelo terreno vem em muitas faixas: sem contorno, ela aparece como uma área só
          weight:
            kind === "flood" &&
            layer.features[0]?.properties?.modelo === "HAND experimental"
              ? 0
              : kind === "roads"
                ? 2
                : 2.5,
          fillOpacity: kind === "flood" ? 0.35 : 0.08,
        }),
        pointToLayer: (f, p) =>
          kind === "destinations"
            ? L.marker(p)
            : L.circleMarker(p, {
                renderer: denseBase && kind !== "blocks" ? denseRenderer : undefined,
                radius: kind === "blocks" ? 4 : 3,
                color: colors[kind],
              }),
        onEachFeature: (f, l) => {
          if(kind === "buildings") buildingLayers.set(f,l);
          if (kind === "blocks") {
            const number = layer.features.indexOf(f) + 1;
            blockLayers.set(f, l);
            l.bindTooltip(I.tr("Bloqueio " + number, LANG), { direction: "top" });
            if (f.geometry.type === "Point") {
              const radius = L.circle(l.getLatLng(), { radius: 15, color: colors.blocks,
                weight: 1.5, fillOpacity: 0.16, interactive: false }).addTo(map);
              displayLayers.push(radius);
              l.on("move", () => radius.setLatLng(l.getLatLng()));
            }
          }
          const layerPopup=()=>popupText(kind === "blocks"
            ? "Bloqueio " + (layer.features.indexOf(f) + 1) + " · " + (f.geometry.type === "Point"
              ? "Local interditado · raio de 15 m" : /LineString/.test(f.geometry.type) ? "Barreira em linha" : "Área interditada")
            : [labels[kind], f.properties?.nome || f.properties?.name || f.id].filter(Boolean).join(": ") +
                (kind==="buildings"&&f.properties?.estimated_footprint===true?" · Contorno estimado por imagens (VIDA v2, 2024)":"") +
                (kind==="buildings" && state.terrain ? " · Cota estimada: "+(E.elevationAt(state.terrain,E.representative(f.geometry))?.toFixed(1) ?? "—")+" m" : "") +
                (kind==="buildings" && state.result?.buildings[layer.features.indexOf(f)]?.required===false ? " · Fora da demanda deste cenário" : "")
            );
          l.bindPopup(layerPopup);
          if(kind==="buildings")l.on("click",()=>buildingActions.get(f)?.());
          if (
            !["roads", "buildings"].includes(kind) &&
            !readOnly &&
            layer.features.length < 2000 &&
            ["Point", "Polygon", "LineString"].includes(f.geometry.type)
          ) {
            l._scenarioKind = kind;
            l._scenarioFeature = f;
            editable.addLayer(l);
          }
        },
      });
      // Editable layers belong to their feature group only.
      geo.eachLayer((l) => {
        if (!editable.hasLayer(l)) {
          l.addTo(map);
          displayLayers.push(l);
        }
      });
    }
    I.aplica([$("layers")], LANG);
    // células sem ligação com a drenagem conhecida: em cinza, para não parecerem secas
    const cobertura = state.layers.flood?.coverage;
    const temDesconhecida = !!cobertura?.classes?.includes(0);
    if (temDesconhecida) {
      const g = L.geoJSON({ type: "FeatureCollection",
        features: CenarioTerreno.faixas(cobertura.classes, cobertura.width, cobertura.height, cobertura.bbox, 0) },
        { interactive: false, style: { weight: 0, fillColor: "#4b5563", fillOpacity: 0.32 } });
      g.addTo(map);
      displayLayers.push(g);
    }
    if ($("unknownLegend")) $("unknownLegend").hidden = !temDesconhecida;
    renderDestinations();
    renderBlocks();
    updateFloodLegend();
    updateTerrain();
    updateExposureDisplay();
  }
  function hasFloodLayer() {
    const f=state.layers.flood;
    return !!f && (!!f.features.length || !!f.coverage || !!f.metadata);
  }
  function syncDemandMode() {
    const hasFlood=hasFloodLayer();
    $("allBuildings").disabled=hasFlood;
    if(hasFlood) $("allBuildings").checked=false;
  }
  function updateExposureDisplay() {
    let excluded=false;
    for(const [i,feature] of (state.layers.buildings?.features || []).entries()) {
      const b=state.result?.buildings[i],outside=b&&!b.required&&b.demandStatus!=='indeterminate';
      excluded ||= !!outside;
      const layer = buildingLayers.get(feature);
      layer?.setStyle({color:outside?'#87958e':colors.buildings,opacity:1,fillOpacity:outside ? .035 : .08});
      if (layer?.getElement()) layer.getElement().style.pointerEvents = "";
    }
    $("outsideFloodLegend").hidden=!excluded;
    if ($("isolatedDestinationLegend")) $("isolatedDestinationLegend").hidden = !state.result?.summary.isolatedSuggestions;
  }
  function updateBlockStatus() {
    const count = state.layers.blocks?.features.length || 0,
      ready = !!state.layers.roads?.features.length && !!state.layers.buildings?.features.length;
    $("blockCount").textContent = I.tr(count === 0 ? "Nenhum bloqueio registrado."
      : count === 1 ? "1 bloqueio registrado." : count.toLocaleString(LOC()) + " bloqueios registrados.", LANG);
    $("clearBlocks").disabled = count === 0;
    $("recalculateBlocks").disabled = !ready || $("calculate").disabled || !!drawer?.enabled();
    $("blockEffect").textContent = I.tr(!ready
      ? "Carregue as ruas e edificações para calcular as rotas."
      : state.result ? count ? "Este resultado já considera os bloqueios listados."
        : "Este resultado foi calculado sem bloqueios manuais."
      : count ? "Bloqueios registrados. Recalcule para atualizar as rotas."
        : "Marque os locais interditados e depois recalcule.", LANG);
    const blocked = state.result?.summary.manualBlockedEdges || 0;
    $("blockImpact").textContent = !state.result || !count ? "" : I.tr(blocked
      ? "Trechos da rede retirados por bloqueios: " + blocked.toLocaleString(LOC()) + ". Confira o tracejado vermelho no mapa."
      : "Nenhum trecho da rede intercepta os bloqueios. Confira a posição no mapa. Eles ainda podem afetar acessos de edificações ou destinos.", LANG);
    $("blockImpact").className = state.result && count && !blocked ? "notice" : "muted";
    $("showBlockedRoads").hidden = !blocked;
  }
  function updateBlockedRoads() {
    blockedRoadLayer?.clearLayers();
    const r = state.result;
    for (const index of r?.blockedEdges || []) {
      const [a,b] = r.graph.edges[index];
      L.polyline([r.graph.nodes[a],r.graph.nodes[b]].map(([lon,lat]) => [lat,lon]), {
        color: "#c3382c", weight: 5, dashArray: "7 5", opacity: 0.9,
        interactive: false, className: "blocked-road-segment",
      }).addTo(blockedRoadLayer);
    }
    $("blockedRoadLegend").hidden = !r?.blockedEdges?.length;
  }
  $("showBlockedRoads").onclick = () => {
    const bounds = blockedRoadLayer.getBounds();
    if (!bounds.isValid()) return;
    map.fitBounds(bounds, { padding: [50,50], maxZoom: 17 });
    if (celular()) mostra($("map"));
  };
  function openBlockPanel() {
    $("avancado").open = $("blockPanel").open = true;
    $("blockPanel").scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector("[data-block-draw]").focus({ preventScroll: true });
  }
  $("openBlocks").onclick = openBlockPanel;
  $("recalculateBlocks").onclick = () => $("calculate").click();
  function renderBlocks() {
    const list = $("blockList");
    list.replaceChildren();
    for (const [index, feature] of (state.layers.blocks?.features || []).entries()) {
      const row = document.createElement("li"), title = document.createElement("strong"),
        description = document.createElement("small"), show = document.createElement("button"),
        remove = document.createElement("button");
      title.textContent = I.tr("Bloqueio " + (index + 1), LANG) +
        (feature.properties?.nome || feature.properties?.name ? " · " + (feature.properties.nome || feature.properties.name) : "");
      description.textContent = I.tr(feature.geometry.type === "Point" ? "Local interditado · raio de 15 m"
        : /LineString/.test(feature.geometry.type) ? "Barreira em linha" : "Área interditada", LANG);
      show.type = remove.type = "button";
      show.textContent = I.tr("Ver no mapa", LANG);
      remove.textContent = I.tr("Remover este bloqueio", LANG);
      show.onclick = () => {
        const layer = blockLayers.get(feature);
        if (!layer) return;
        const bounds = feature.geometry.type === "Point" ? layer.getLatLng().toBounds(30)
          : L.geoJSON(feature).getBounds();
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 18 });
        layer.openPopup();
        if (celular()) mostra($("map"));
      };
      remove.onclick = () => {
        const features = state.layers.blocks?.features, i = features?.indexOf(feature) ?? -1;
        if (i < 0) return;
        if (drawer?.enabled()) drawer.disable();
        features.splice(i, 1);
        if (!features.length) { delete state.layers.blocks; delete state.sources.blocks; }
        invalidate(); render();
        status("Bloqueio removido. Recalcule para atualizar as rotas.");
      };
      row.append(title, description, show, remove);
      list.append(row);
    }
    updateBlockStatus();
  }
  function renderDestinations() {
    const box = $("destinationList");
    box.replaceChildren();
    for (const [i, f] of (
      state.layers.destinations?.features || []
    ).entries()) {
      const p = f.properties,
        wrap = document.createElement("fieldset"),
        legend = document.createElement("legend");
      p.nome ??= p.name;
      if (!Object.hasOwn(p, "capacidade")) p.capacidade = p.capacity ?? null;
      if (!Object.hasOwn(p, "ocupacao")) p.ocupacao = p.occupancy ?? null;
      legend.textContent = "Destino " + (i + 1);
      wrap.append(legend);
      for (const [key, label, type] of [
        ["nome", "Nome", "text"],
        ["tipo", "Tipo", "select"],
        ["capacidade", "Capacidade (pessoas)", "number"],
        ["ocupacao", "Ocupação atual", "number"],
      ]) {
        const l = document.createElement("label");
        l.textContent = label;
        const input = document.createElement(
          type === "select" ? "select" : "input",
        );
        if (type === "select") {
          for (const [value, text] of [
            ["ponto_de_encontro", "Ponto de encontro"],
            ["abrigo", "Abrigo"],
          ]) {
            const opt = document.createElement("option");
            opt.value = value;
            opt.textContent = text;
            input.append(opt);
          }
        } else {
          input.type = type;
          if (type === "number") {
            input.min = 0;
            input.step = 1;
            input.placeholder = "Desconhecida";
          }
        }
        input.value = p[key] ?? (key === "tipo" ? "ponto_de_encontro" : "");
        input.addEventListener("input", () => {
          input.setCustomValidity("");
          invalidate();
        });
        input.onchange = () => {
          invalidate();
          input.setCustomValidity("");
          if (
            type === "number" &&
            input.value !== "" &&
            (!Number.isInteger(Number(input.value)) || Number(input.value) < 0)
          ) {
            input.setCustomValidity(
              "Use capacidade e ocupação inteiras e não negativas.",
            );
            status("Use capacidade e ocupação inteiras e não negativas.", true);
            return;
          }
          p[key] =
            type === "number"
              ? input.value === ""
                ? null
                : Number(input.value)
              : input.value;
          invalidate();
        };
        l.append(input);
        wrap.append(l);
      }
      const del = document.createElement("button");
      del.textContent = "Excluir destino";
      del.onclick = () => {
        state.layers.destinations.features.splice(i, 1);
        invalidate();
        render();
      };
      wrap.append(del);
      box.append(wrap);
    }
    I.aplica([box], LANG);
  }
  function fit() {
    const features =
      state.layers.aoi?.features ||
      state.layers.roads?.features ||
      Object.values(state.layers).flatMap((v) => v.features);
    if (features?.length) {
      const b = L.geoJSON(fc(features)).getBounds();
      if (b.isValid()) map.fitBounds(b, { padding: [20, 20], maxZoom: 16 });
    }
  }
  let legendaAberta = false;
  function startDraw(kind, type) {
    if (drawer) drawer.disable();
    drawTarget = kind;
    if (kind === "flood" && derivedFlood()) {
      floodReadOnly();
      return;
    }
    if (!L.Draw) {
      status("Ferramenta de desenho indisponível. Importe um GeoJSON.", true);
      return;
    }
    drawer = new L.Draw[type](map, {
      allowIntersection: false,
      shapeOptions: { color: colors[kind] },
    });
    // No celular, cada toque chega duas vezes: como toque, que cria o ponto, e logo depois como clique, que
    // cai em cima do ponto recém-criado e encerrava a linha já no segundo ponto.
    if (type === "Polyline") {
      const { _onTouch: toque, _finishShape: encerra } = drawer;
      let ultimo = 0;
      drawer._onTouch = function (e) { ultimo = Date.now(); return toque.call(this, e); };
      drawer._finishShape = function (e) { if (e?.type !== "click" || Date.now() - ultimo > 1000) encerra.call(this); };
    }
    drawType = type;
    drawVertices = 0;
    drawCompleted = false;
    drawRegistered = false;
    drawer.enable();
    $("drawingHelp").hidden = false;
    $("drawingTitle").textContent = I.tr(kind === "blocks" ? "Marcar bloqueio" : "Desenhar no mapa", LANG);
    updateDrawingHelp();
    status(drawingInstruction());
    updateBlockStatus();
    if (celular()) {
      // aberta, a legenda cobre o mapa e engole os toques; volta a abrir quando o desenho termina
      legendaAberta = $("mapLegend").open;
      $("mapLegend").open = false;
      $("map").scrollIntoView({ behavior: "auto", block: "start" });
    }
  }
  function drawingInstruction() {
    const enough = drawVertices >= (drawType === "Polygon" ? 3 : 2);
    return drawType === "Marker"
      ? drawTarget === "blocks" ? "Clique na rua interditada. O círculo vermelho mostra os 15 m bloqueados."
        : "Clique no mapa para registrar o ponto."
      : enough ? "Clique em Concluir desenho para registrar ou continue adicionando pontos."
        : drawType === "Polygon" ? drawTarget === "blocks" ? "Marque pelo menos 3 pontos ao redor da área interditada."
          : "Marque pelo menos 3 pontos ao redor da área."
        : "Marque pelo menos 2 pontos, atravessando a passagem que deseja fechar.";
  }
  function updateDrawingHelp() {
    $("drawingTitle").textContent = I.tr(drawTarget === "blocks" ? "Marcar bloqueio" : "Desenhar no mapa", LANG);
    $("finishDrawing").hidden = drawType === "Marker";
    $("finishDrawing").disabled = drawVertices < (drawType === "Polygon" ? 3 : 2);
    $("drawingInstructions").textContent = I.tr(drawingInstruction(), LANG);
    document.querySelectorAll("[data-block-draw]").forEach(button =>
      button.setAttribute("aria-pressed", String(drawTarget === "blocks" && drawer?.enabled() && button.dataset.blockDraw === drawType)));
  }
  document.querySelectorAll("[data-block-draw]").forEach(button =>
    button.onclick = () => startDraw("blocks", button.dataset.blockDraw));
  $("cancelDrawing").onclick = () => drawer?.disable();
  $("finishDrawing").onclick = () => {
    if (!$("finishDrawing").disabled && drawer?.enabled()) drawer.completeShape();
  };
  map.on("draw:drawvertex", e => {
    drawVertices = e.layers.getLayers().length;
    updateDrawingHelp();
  });
  map.on("draw:drawstop", () => {
    $("drawingHelp").hidden = true;
    if (legendaAberta) $("mapLegend").open = true;
    legendaAberta = false;
    document.querySelectorAll("[data-block-draw]").forEach(button => button.setAttribute("aria-pressed", "false"));
    if (!drawCompleted) status("Desenho cancelado. Nenhuma nova marca foi registrada.");
    updateBlockStatus();
    if (drawRegistered && drawTarget === "blocks" && celular()) {
      $("avancado").open = $("blockPanel").open = true;
      $("blockCount").scrollIntoView({ behavior: "auto", block: "start" });
      $("blockCount").focus({ preventScroll: true });
    }
  });
  $("drawArea").onclick = () => startDraw("aoi", "Polygon");
  $("draw").onclick = () => {
    const k = $("drawKind").value;
    startDraw(
      k === "destination"
        ? "destinations"
        : k === "eligible"
          ? "eligible"
          : k === "flood"
            ? "flood"
            : "blocks",
      k === "destination" || k === "blockPoint"
        ? "Marker"
        : k === "blockLine"
          ? "Polyline"
          : "Polygon",
    );
  };
  function recordDrawing(f, kind) {
    if (kind === "flood" && derivedFlood()) {
      floodReadOnly();
      return;
    }
    try {
      f = E.validate(f, kind).features[0];
      if (kind === "aoi") validaArea(fc([f]));
    }
    catch (err) { status(err.message, true); return; }
    f.properties =
      kind === "destinations"
        ? {
            nome: "Novo destino",
            tipo: "ponto_de_encontro",
            capacidade: null,
            ocupacao: null,
          }
        : {};
    if (kind === "aoi") state.layers.aoi = fc([f]);
    else {
      state.layers[kind] ??= fc([]);
      state.layers[kind].features.push(f);
    }
    state.sources[kind] = "Desenho municipal";
    if (kind === "flood") {
      state.generatedFloodArea = null;
      forgetHand();
      if ($("floodType").value === "hand") {
        $("floodType").value = "modelada";
        $("floodEvent").value = "";
      }
    }
    invalidate();
    render();
    status(kind === "blocks" ? "Bloqueio registrado. Recalcule para atualizar as rotas."
      : "Desenho registrado. Revise os parâmetros antes de calcular.");
    return true;
  }
  map.on("draw:created", (e) => {
    drawCompleted = true;
    drawRegistered = recordDrawing(e.layer.toGeoJSON(), drawTarget) === true;
  });
  $("pointFromCenter").onclick = () => {
    const p = map.getCenter();
    $("pointLatitude").value = p.lat.toFixed(6);
    $("pointLongitude").value = p.lng.toFixed(6);
    $("pointLatitude").focus();
  };
  // "latitude, longitude" colado num campo só preenche os dois
  for (const id of ["pointLatitude", "pointLongitude"]) $(id).addEventListener("paste", (e) => {
    const texto = e.clipboardData?.getData("text"), curto = O.plusCurto(texto), c = map.getCenter(), p = O.pontoEscrito(texto) || curto && O.dePlus(curto.codigo, [c.lng, c.lat]);
    if (!p) return;
    e.preventDefault();
    $("pointLatitude").value = p[1].toFixed(6);
    $("pointLongitude").value = p[0].toFixed(6);
  });
  $("addCoordinatePoint").onclick = () => {
    const lat = $("pointLatitude"), lon = $("pointLongitude");
    if (!lat.value || !lon.value || !lat.checkValidity() || !lon.checkValidity()) {
      status("Informe latitude entre -90 e 90 e longitude entre -180 e 180.", true);
      (!lat.value || !lat.checkValidity() ? lat : lon).focus();
      return;
    }
    recordDrawing({ type: "Feature", geometry: { type: "Point", coordinates: [Number(lon.value), Number(lat.value)] } }, $("coordinateKind").value);
  };
  map.on("draw:edited", (e) => {
    const edits = [];
    try {
      e.layers.eachLayer((l) => {
        if (l._scenarioKind === "flood" && derivedFlood()) { floodReadOnly(); return; }
        if (!l._scenarioFeature) return;
        const candidate = E.validate({...l._scenarioFeature,geometry:l.toGeoJSON().geometry},l._scenarioKind);
        if (l._scenarioKind === "aoi") validaArea(candidate);
        edits.push({feature:l._scenarioFeature,geometry:candidate.features[0].geometry});
      });
    } catch(err) { status(err.message,true);queueMicrotask(render);return; }
    if (edits.length) {
      for(const edit of edits)edit.feature.geometry=edit.geometry;
      invalidate();queueMicrotask(render);
    }
  });
  map.on("draw:deleted", (e) => {
    let changed = false;
    e.layers.eachLayer((l) => {
      if (l._scenarioKind === "flood" && derivedFlood()) { floodReadOnly(); return; }
      const a = state.layers[l._scenarioKind]?.features;
      if (!a) return;
      const i = a.indexOf(l._scenarioFeature);
      if (i >= 0) { a.splice(i, 1); changed = true; }
    });
    if (changed) { invalidate(); queueMicrotask(render); }
  });
  $("clearBlocks").onclick = () => {
    if (drawer?.enabled()) drawer.disable();
    delete state.layers.blocks;
    delete state.sources.blocks;
    invalidate();
    render();
    status("Todos os bloqueios foram removidos. Recalcule para atualizar as rotas.");
  };
  async function fileJSON(file) {
    if (file.size > 128 * 1024 * 1024) throw Error("Arquivo de cenário excede 128 MiB.");
    let data;
    try { data = JSON.parse((await file.text()).replace(/^\uFEFF/, "")); } catch (_) { /* recusado abaixo */ }
    if (!data || typeof data !== "object" || Array.isArray(data) || !Object.hasOwn(data, "schema"))
      throw Error("Este arquivo não é um cenário salvo por esta página. Para usar um mapa seu, abra a etapa 2 e use Ou importar os seus arquivos.");
    return data;
  }
  const numero = n => Number(n).toLocaleString(LOC()), itens = (n, um, varios) => numero(n) + " " + (n === 1 ? um : varios);
  // O que a leitura deixou de fora ou mudou, e camada longe das outras (latitude e longitude trocadas).
  function avisosDaLeitura(lido, kind) {
    const saida = [], nomes = l => l.length > 6 ? l.slice(0, 6).join(", ") + "…" : l.join(", "), caixa = layer => { const b = L.geoJSON(layer).getBounds(); return b.isValid() ? b : null; };
    if (lido.camadas) {
      saida.push("O arquivo tem mais de uma camada. Entrou “" + nomes(lido.camadas.lidas) + "”.");
      if (lido.camadas.deixadas.length) saida.push("Pelo nome, ficou de fora “" + nomes(lido.camadas.deixadas) + "”.");
    }
    if (lido.abas?.lidas.length > 1) saida.push(`Entraram juntas “${nomes(lido.abas.lidas)}”.`);
    if (lido.abas?.deixadas.length) saida.push(`Ficou de fora “${nomes(lido.abas.deixadas)}”, que tem outras colunas. Para incluir, use os mesmos nomes de coluna.`);
    if (lido.abas?.repetidas) saida.push(itens(lido.abas.repetidas, "ponto repetido em outra aba entrou uma vez só, como está na primeira.", "pontos repetidos em outras abas entraram uma vez só, como estão na primeira."));
    if (lido.escolhida) saida.push(`O arquivo tem ${numero(lido.escolhida.total)} áreas. ${lido.escolhida.nome ? "Entrou só a deste lugar: " + lido.escolhida.nome : "Entrou só a que está no meio do mapa"}. Para trocar, procure o outro lugar no mapa e envie o arquivo de novo.`);
    if (lido.camadasLonge) saida.push(itens(lido.camadasLonge, "camada de outro lugar ficou de fora.", "camadas de outros lugares ficaram de fora."));
    if (lido.censo) saida.push(`É o cadastro de endereços do Censo (IBGE): ${numero(lido.censo.domicilios)} domicílios e ${numero(lido.censo.outros)} endereços de outros usos, como escola, comércio e obra, que entraram sem morador.`);
    if (lido.soltas) saida.push(`As ruas deste arquivo não se ligam umas às outras: são ${numero(lido.soltas.pedacos)} pedaços, e o maior tem ${numero(Math.max(1, Math.round(100 * lido.soltas.maior)))}% da extensão. Assim, o cálculo não acha caminho para muita gente. O arquivo precisa trazer o eixo das ruas; o contorno das quadras, como as faces de logradouros do IBGE, não serve. Se não houver outro, use Baixar ruas e edificações do OpenStreetMap.`);
    if (lido.fora) saida.push(itens(lido.fora, "item de outro tipo ficou de fora.", "itens de outro tipo ficaram de fora."));
    if (lido.vazias) saida.push(itens(lido.vazias, "item sem desenho ficou de fora.", "itens sem desenho ficaram de fora."));
    if (lido.utm) saida.push(`Planilha em UTM: lida no fuso ${lido.utm.fuso} ${lido.utm.sul ? "Sul" : "Norte"}. Confira os pontos no mapa: se ela usa uma referência antiga, como SAD 69, eles ficam dezenas de metros fora do lugar.`);
    if (lido.nacional) saida.push(`Planilha em metros, na referência oficial do país (EPSG:${lido.nacional}): a página converteu. Confira os pontos no mapa.`);
    if (lido.ajuste === "sinal") saida.push("No arquivo, faltava o sinal de menos nas coordenadas do Sul ou do Oeste. A página pôs o sinal, porque só assim os itens caem na área marcada. Confira no mapa.");
    if (lido.ajuste === "trocadas") saida.push("No arquivo, latitude e longitude estavam trocadas. A página inverteu as duas, porque só assim os itens caem na área marcada. Confira no mapa.");
    if (lido.antiga) saida.push(/^(SAD 69|Córrego Alegre)$/.test(lido.antiga) ? `O arquivo está em ${lido.antiga}, uma referência antiga. A página converteu com os números do IBGE, que valem para o Brasil: pode sobrar diferença de uns 5 metros. Confira no mapa.`
      : `O arquivo está em ${lido.antiga}, uma referência própria do país. A página converteu com os números publicados na base EPSG: pode sobrar diferença de uns ${lido.folga} metros. Confira no mapa.`);
    if (lido.duvida) saida.push("O arquivo do MapInfo serve para duas referências do mesmo país, a atual e a antiga. A página leu como a atual. Se no mapa tudo ficar centenas de metros fora do lugar, abra o arquivo no QGIS, escolha a referência antiga, exporte em EPSG:4326 e envie de novo.");
    if (lido.desenho?.fuso) saida.push(`Desenho de CAD em UTM: lido no fuso ${lido.desenho.fuso} ${lido.desenho.sul ? "Sul" : "Norte"}. Confira no mapa: se ele usa uma referência antiga, como SAD 69, fica dezenas de metros fora do lugar.`);
    if (lido.desenho?.epsg) saida.push(`Desenho de CAD lido na referência nacional EPSG:${lido.desenho.epsg}. Confira no mapa se ele ficou no lugar certo.`);
    if (lido.desenho?.abertas) saida.push(itens(lido.desenho.abertas, "linha que não fecha uma área ficou de fora.", "linhas que não fecham uma área ficaram de fora."));
    if (lido.colunas?.nome) saida.push(`Nome lido da coluna “${lido.colunas.nome}”.`);
    if (lido.colunas?.capacidade) saida.push(`Capacidade lida da coluna “${lido.colunas.capacidade}”.`);
    if (lido.semCoordenada) saida.push(itens(lido.semCoordenada, "linha sem coordenada ficou de fora.", "linhas sem coordenada ficaram de fora."));
    if (lido.longe) saida.push("O arquivo é grande: só a parte da área marcada foi lida. " + itens(lido.longe, "item de longe ficou de fora.", "itens de longe ficaram de fora.") + " Se mudar a área, importe o arquivo de novo.");
    if (lido.pontos) saida.push(itens(lido.pontos, "edificação com contorno defeituoso entrou como ponto.", "edificações com contorno defeituoso entraram como pontos."));
    const outra = ["aoi", "roads", "buildings", "flood"].find(k => k !== kind && state.layers[k]?.features.length),
      a = caixa(lido.data), b = outra && caixa(state.layers[outra]);
    if (a && b && !a.pad(.5).intersects(b)) {
      const km = Math.round(a.getCenter().distanceTo(b.getCenter()) / 1000),
        trocada = L.latLngBounds([a.getWest(), a.getSouth()], [a.getEast(), a.getNorth()]);
      if (km >= 5) saida.push(trocada.pad(.5).intersects(b)
        ? "Latitude e longitude parecem trocadas neste arquivo. Inverta as duas e importe de novo."
        : `Ela fica a cerca de ${numero(km)} km do restante do cenário. Confira se o arquivo é deste município.`);
    }
    return saida;
  }
  async function importLayer(e, fixedKind) {
    const escolhidos = [...e.target.files];
    if (!escolhidos.length) return;
    const kind = fixedKind || $("layerKind").value,
      revision = state.revision,
      operation = Symbol(kind),
      fonte = $("source").value.trim();
    importOperations.set(kind, operation);
    try {
      const file = await O.umArquivo(escolhidos), source = fonte || file.rotulo || file.name;
      const meio = map.getCenter(), lido = await O.leArquivo(file, kind, { E, centro: [meio.lng, meio.lat], lugar: $("municipality").value, caixa: state.layers.aoi?.features.length ? O.folga(areaBox()) : null, lerShape: async (buffer, escolhe) => {
        if (!window.shp) throw Error("Leitor Shapefile não carregou.");
        await O.shapeZipMetadata(buffer);
        const parsed = await shp(buffer).catch((e) => { throw O.semTecnico(e, true); });
        if (!Array.isArray(parsed)) return parsed;
        const partes = parsed.map(x => ({ nome: x.fileName || "", features: x.features }));
        return fc((escolhe ? escolhe(partes) : partes).flatMap(x => x.features));
      } });
      if (importOperations.get(kind) !== operation) return;
      assertRevision(revision);
      const data = lido.data;
      if (kind === "aoi") validaArea(data);
      if (kind === "roads" && !state.layers.aoi?.features.length) validaArea(data,true);
      if (kind === "destinations")
        for (const f of data.features) {
          const p = f.properties;
          p.nome ??= p.name;
          if (!Object.hasOwn(p, "capacidade")) p.capacidade = p.capacity ?? null;
          if (!Object.hasOwn(p, "ocupacao")) p.ocupacao = p.occupancy ?? null;
          p.tipo ??= "ponto_de_encontro";
        }
      const avisosLeitura = avisosDaLeitura(lido, kind);
      state.layers[kind] = data;
      delete state.downloadAreas[kind];
      if (kind === "flood") {
        state.generatedFloodArea = null;
        forgetHand();
        if (isHandLayer(data)) {
          const configuration = layerHandConfiguration(data);
          if (configuration) {
            rememberHand(configuration);
            $("autoLevel").value = $("handLevel").value = configuration.level;
            $("drainArea").value = configuration.drainArea;
          } else state.handDirty = true;
          $("floodType").value = "hand";
          $("floodEvent").value = "";
        }
        if (!isHandLayer(data) && $("floodType").value === "hand") {
          $("floodType").value = "modelada";
          $("floodEvent").value = "";
        }
      }
      state.sources[kind] = source;
      invalidate();
      render();
      fit();
      status(kind === "flood" && state.handDirty
        ? "Mancha HAND importada sem configuração comprovada. Gere novamente a mancha antes de calcular."
        : "Camada importada: " + labels[kind] + "." + avisosLeitura.map(x => " " + x).join(""),
        kind === "flood" && state.handDirty || avisosLeitura.length ? "aviso" : false);
    } catch (err) {
      if(importOperations.get(kind)===operation)status(err.message, true);
    } finally {
      if (importOperations.get(kind) === operation) {
        importOperations.delete(kind);
        e.target.value = "";
      }
    }
  }
  $("upload").onchange = (e) => importLayer(e);
  $("areaUpload").onchange = (e) => importLayer(e, "aoi");
  const fieldCaseHelp = document.createElement("p");
  fieldCaseHelp.id = "fieldCaseHelp";
  fieldCaseHelp.className = "muted";
  fieldCaseHelp.textContent = "Campos conhecidos, como POPULATION, CAPACITY e ACCESS, aceitam maiúsculas e minúsculas. Os demais atributos são mantidos.";
  $("upload").parentElement.after(fieldCaseHelp);
  const shapeProjectionHelp=document.createElement("p");shapeProjectionHelp.id="shapeProjectionHelp";shapeProjectionHelp.className="muted";
  shapeProjectionHelp.textContent="Shapefile: inclua a referência .prj. Datums locais históricos precisam da transformação TOWGS84; outra opção é importar GeoJSON convertido para WGS84 no SIG.";
  fieldCaseHelp.after(shapeProjectionHelp);
  // bases abertas para qualquer lugar do mundo (assets/js/cenario_osm.js)
  const O = window.CenarioOSM;
  // GeoTIFF compactado em Zstandard, comum nos relevos novos: a biblioteca não traz o descompactador
  window.GeoTIFF?.addDecoder?.([50000], async () => class extends GeoTIFF.BaseDecoder {
    decodeBlock(bloco) { return O.deZstd(new Uint8Array(bloco)).buffer; }
  });
  function validaArea(layer, allowDegenerate = false) {
    const b = L.geoJSON(layer).getBounds();
    return O.validaCaixa([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],{allowDegenerate});
  }
  // Só tolera resíduo numérico (até 1 m²), sem ampliar o limite operacional.
  const areaPermitida = (km2) => Number.isFinite(km2) && km2 <= O.AREA_MAX_KM2 + 1e-6;
  // O publicador preserva o HTML existente: mantenha a orientação sincronizada
  // com o limite do módulo, antes da primeira tradução da página.
  const osmHelp = $("osmDownload").nextElementSibling;
  if (osmHelp?.tagName === "P")
    osmHelp.textContent = `Funciona em qualquer lugar do mundo, para a área de interesse da etapa 1 (até ${O.AREA_MAX_KM2} km²). Em áreas maiores, o download pode demorar mais. O OpenStreetMap é feito por voluntários: pode faltar rua ou casa; confira no mapa. Se o município tem bases próprias, importe abaixo; elas substituem as baixadas.`;
  async function pega(url, opts, segundos = 150, fora) {
    const c = new AbortController(),
      t = setTimeout(() => c.abort(), segundos * 1000),
      solta = () => c.abort();
    if (fora) fora.addEventListener("abort", solta);
    try {
      const r = await fetch(url, { ...opts, signal: c.signal });
      if (!r.ok) throw Error("HTTP " + r.status);
      return await r.json();
    } finally {
      clearTimeout(t);
      if (fora) fora.removeEventListener("abort", solta);
    }
  }
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  // Os servidores de consulta do OpenStreetMap são gratuitos e às vezes ficam fora do ar.
  // Em vez de tentar um por vez (minutos de espera), começa pelo principal e, a cada poucos
  // segundos sem resposta, chama também o próximo; vale o primeiro que responder.
  function overpass(consulta, segundos = 60, prazo = 0) {
    const opts = {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "data=" + encodeURIComponent(consulta),
    };
    return new Promise((resolve) => {
      const geral = new AbortController(),
        timers = [];
      let feito = false,
        abertos = 0,
        prox = 0;
      const fim = (r) => {
        if (feito) return;
        feito = true;
        timers.forEach(clearTimeout);
        geral.abort();
        resolve(r);
      };
      const chama = () => {
        if (feito || prox >= O.SERVIDORES.length) return;
        const url = O.SERVIDORES[prox++],
          t0 = Date.now();
        abertos++;
        pega(url, opts, segundos, geral.signal)
          .then((v) => {
            // HTTP 200 com aviso de tempo esgotado ou falta de memória: os dados vieram pela metade
            if (v && typeof v.remark === "string" && /error|timed out|timeout|out of memory/i.test(v.remark))
              throw Error("resposta parcial: " + v.remark);
            fim(v);
          })
          .catch((err) => {
            console.warn(url, Math.round((Date.now() - t0) / 1000) + " s", err);
            chama(); // falhou: o próximo entra já
          })
          .finally(() => {
            abertos--;
            if (!feito && !abertos && prox >= O.SERVIDORES.length) fim(null);
          });
      };
      chama();
      for (let k = 1; k < O.SERVIDORES.length; k++)
        timers.push(setTimeout(chama, 6000 * k));
      // prazo total (s): passou, cancela o que ainda está aberto
      if (prazo) timers.push(setTimeout(() => fim(null), prazo * 1000));
    });
  }
  // reserva: o servidor oficial do OpenStreetMap, em ladrilhos pequenos (3 de cada vez); ladrilho
  // com coisa demais é dividido em quatro
  async function mapaOficial(bbox, aviso, sinal) {
    const fila = O.ladrilhos(bbox).map((c) => [c, 0]),
      partes = [];
    let feitos = 0,
      total = fila.length;
    const um = async () => {
      while (fila.length && !(sinal && sinal.aborted)) {
        const [c, nivel] = fila.shift();
        try {
          partes.push(await pega(O.urlMapa(c), {}, 60, sinal));
          feitos++;
          aviso(feitos, total);
        } catch (err) {
          if (/HTTP 400/.test(err.message) && nivel < 2) {
            fila.push(...O.quartos(c).map((q) => [q, nivel + 1]));
            total += 3;
          } else throw err;
        }
      }
    };
    // um ladrilho que falha de vez para os outros também
    const para = new AbortController();
    if (sinal) sinal.addEventListener("abort", () => para.abort());
    sinal = para.signal;
    await Promise.all([um(), um(), um()]).catch((err) => {
      para.abort();
      throw err;
    });
    if (para.signal.aborted) throw Error("cancelado");
    return O.juntaMapa(partes);
  }

  const vaiPara = ([w, s, e, n]) =>
    map.fitBounds(
      [
        [s, w],
        [n, e],
      ],
      { maxZoom: 16 },
    );
  function usaLimite(l, query) {
    try {
      state.layers.aoi = E.validate(
        { type: "Feature", properties: { nome: l.nome }, geometry: l.limite },
        "aoi",
      );
      state.sources.aoi = "OpenStreetMap (Nominatim): " + l.nome;
      sugereNome(l, query);
      invalidate();
      render();
      const km2 = O.areaKm2(areaBox()),
        grande = !areaPermitida(km2);
      // grande demais: a lista de resultados some com a área nova, então o mapa já abre perto do
      // centro, numa escala em que basta tocar em "Usar esta parte do mapa" (não junto com fit():
      // o Leaflet ignora setView durante a animação do fitBounds)
      if (grande) irAoLugar(l);
      else fit();
      status(
        grande
          ? `O limite tem cerca de ${Math.round(km2).toLocaleString(LOC())} km², grande para baixar as ruas e edificações. Aproxime o mapa da parte que inunda e toque em “Usar esta parte do mapa” (até ${O.AREA_MAX_KM2} km²).`
          : "Área de interesse definida. Agora baixe as ruas e edificações na etapa 2.",
        grande,
      );
    } catch (err) {
      status(err.message, true);
    }
  }
  // o nome do lugar procurado identifica o cenário, enquanto a pessoa não escrever outro
  let nomeAuto = "";
  function sugereNome(l, query) {
    const campo = $("municipality");
    if (campo.value.trim() && campo.value !== nomeAuto) return;
    // o nome que a pessoa digitou (o do serviço de busca pode vir em outra escrita, como 熊本県), se
    // ele bate com o lugar achado; se não bate ("porto alegre ilhas" achou um condomínio), o nome do lugar
    const digitado = query.split(",")[0].trim(),
      achado = l.nome.split(",")[0].trim(),
      simples = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
      nomeTodo = simples(l.nome),
      bate = !/[a-z]/i.test(simples(l.nome)) ||
        simples(digitado).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).every((w) => nomeTodo.includes(w));
    nomeAuto = campo.value = (l.curto || (bate && digitado) || achado).slice(0, 140);
  }
  // Lugar pequeno (um bairro): mostra ele inteiro. Município grande: abre já perto do centro da
  // cidade, numa escala em que a parte visível cabe no limite; aí basta tocar em "Usar esta parte".
  // município grande: troca o centro geométrico pela sede marcada no OSM (poucos segundos; se a
  // API não responder, fica o ponto do Nominatim)
  async function acertaSede(l, context) {
    if (l.sedeVista || !l.relacao || !l.centro) return;
    l.sedeVista = true;
    if (areaPermitida(O.areaKm2(l.caixa))) return;
    try {
      const ref = O.sedeDaRelacao(await pega(O.urlRelacao(l.relacao), {}, 6));
      if (!currentPlaceSearch(context)) return;
      const p = ref && O.pontoDoNo(await pega(O.urlNo(ref), {}, 6), l.caixa);
      if (currentPlaceSearch(context) && p) l.centro = p;
    } catch (e) {
      // sem a sede, vale o ponto central do Nominatim
    }
  }
  function irAoLugar(l) {
    if (l.centro && !areaPermitida(O.areaKm2(l.caixa)))
      map.setView([l.centro[1], l.centro[0]], 15);
    else vaiPara(l.caixa);
  }
  function mostraLugares(lista, context) {
    if (!currentPlaceSearch(context)) return;
    const ul = $("placeResults");
    ul.replaceChildren();
    for (const l of lista) {
      const li = document.createElement("li"),
        nome = document.createElement("div"),
        ir = document.createElement("button");
      nome.textContent = l.nome;
      ir.textContent = "Ver no mapa";
      ir.onclick = async () => {
        if (!currentPlaceSearch(context)) return;
        const selection = ++placeSelectionOperation;
        sugereNome(l, context.query);
        await acertaSede(l, context);
        if (!currentPlaceSearch(context) || selection !== placeSelectionOperation) return;
        irAoLugar(l);
      };
      li.append(nome, ir);
      if (l.limite) {
        const usar = document.createElement("button");
        usar.textContent = "Usar o limite como área";
        usar.onclick = () => {
          if (currentPlaceSearch(context)) {
            placeSelectionOperation++;
            usaLimite(l, context.query);
          }
        };
        li.append(usar);
      }
      ul.append(li);
    }
    I.aplica([ul], LANG);
    if (lista.length) {
      sugereNome(lista[0], context.query);
      irAoLugar(lista[0]);
    }
  }
  // a área que está na tela vira a área de interesse (mais fácil que desenhar, ainda mais no celular)
  // link de um cenário feito pelos três passos: lugar, área, nível do rio, tempo e idioma
  function linkDoCenario(result = state.result) {
    const used = result?.scenarioSnapshot;
    if (!used) return null;
    const layers=used.layers, sources=used.sources, f=layers.aoi?.features?.[0];
    if(layers.aoi?.features.length!==1 || f?.geometry.type!=="Polygon" || f.geometry.coordinates.length!==1) return null;
    const c=f.geometry.coordinates[0], xs=[...new Set(c.slice(0,-1).map(p=>p[0]))],ys=[...new Set(c.slice(0,-1).map(p=>p[1]))];
    if(c.length!==5 || xs.length!==2 || ys.length!==2 || c[0][0]!==c[4][0] || c[0][1]!==c[4][1] || new Set(c.slice(0,-1).map(p=>p.join(","))).size!==4) return null;
    if(["blocks","destinations","eligible"].some(k=>layers[k]?.features.length)) return null;
    if(!["roads","buildings"].every(k=>sources[k]?.startsWith("OpenStreetMap (ODbL)") && used.downloadAreas?.[k])) return null;
    if(sources.buildings.includes("VIDA v2")&&!used.options.globalBuildings)return null;
    if(!used.generatedFloodArea || !used.handConfiguration || used.handStale || used.options.floodType!=="hand" || !layers.flood?.coverage) return null;
    if(used.terrain?.sourceCRS!=="EPSG:3857" || used.terrain?.fileBytes) return null;
    const u=new URL(location.href.split("?")[0].split("#")[0]);
    u.searchParams.set("cfg","2");
    u.searchParams.set("area",[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)].join(","));
    // This URL regenerates open inputs; it never represents uploaded data or
    // a frozen result. Every supported calculation option is explicit.
    for(const id of optionIds)u.searchParams.set("o_"+id,typeof used.options[id]==="boolean"?(used.options[id]?"1":"0"):String(used.options[id]??""));
    if(LANG!=="pt")u.searchParams.set("lang",LANG);
    return u.toString();
  }
  function scenarioPackage(r) {
    const used=r.scenarioSnapshot;
    if(!used)throw Error("Recalcule o cenário antes de compartilhar o arquivo completo.");
    return {schema:"previne-municipal-v1",savedAt:new Date().toISOString(),
      options:used.options,layers:used.layers,sources:used.sources,
      terrain:used.terrain?{...used.terrain,values:Array.from(used.terrain.values)}:null,
      downloadAreas:used.downloadAreas,generatedFloodArea:used.generatedFloodArea,
      handConfiguration:used.handConfiguration,handStale:used.handStale,watercourses:used.watercourses,
      calculationVersion:"revisao-2026-12",resultSummary:r.summary};
  }
  function marcaArea(caixa) {
    // arredonda como no link (5 casas, cerca de 1 m): o link refaz exatamente a mesma área
    let rounded = caixa.map((v) => Math.round(v * 1e5) / 1e5);
    // Perto do teto, o arredondamento do link não pode criar uma área maior
    // que a aceita na seleção e depois impedir seu download.
    if (areaPermitida(O.areaKm2(caixa)) && !areaPermitida(O.areaKm2(rounded)))
      rounded = caixa.map((v,i) => (i < 2 ? Math.ceil(v*1e5) : Math.floor(v*1e5))/1e5);
    const [w, s, e, n] = rounded;
    state.layers.aoi = E.validate(
      {
        type: "Feature",
        properties: { nome: "Área visível no mapa" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [w, s],
              [e, s],
              [e, n],
              [w, n],
              [w, s],
            ],
          ],
        },
      },
      "aoi",
    );
    state.sources.aoi = "Área escolhida no mapa";
  }
  $("viewArea").onclick = () => {
    try {
      const b = map.getBounds().pad(-0.04),
        // o mapa dá a volta no mundo: traz a longitude de volta para -180..180
        volta = Math.round((b.getWest() + b.getEast()) / 2 / 360) * 360,
        [w, s, e, n] = [
          b.getWest() - volta,
          b.getSouth(),
          b.getEast() - volta,
          b.getNorth(),
        ],
        km2 = O.areaKm2([w, s, e, n]);
      if (w < -180 || e > 180)
        throw Error(
          "Essa parte do mapa cruza a linha de data (longitude 180°). Arraste o mapa para um lado só dela e toque de novo.",
        );
      // o relevo e o mapa de fundo (Web Mercator) vão só até 84° de latitude
      if (n > 84 || s < -84)
        throw Error("Essa parte do mapa fica além de 84° de latitude, fora do relevo usado pela página.");
      if (!areaPermitida(km2))
        throw Error(
          (km2 > 20000
            ? "A área na tela é grande demais."
            : `A área na tela tem cerca de ${Math.round(km2).toLocaleString(LOC())} km².`) +
            ` Aproxime o mapa até a parte que inunda (até ${O.AREA_MAX_KM2} km²) e toque de novo.`,
        );
      marcaArea([w, s, e, n]);
      avisoArea = "";
      invalidate();
      render();
      passoFeito(2);
      $("areaOk").hidden = false;
      $("areaOk").textContent = I.tr(
        `Área marcada: cerca de ${km2.toLocaleString(LOC(), { maximumFractionDigits: 1 })} km².`,
        LANG,
      );
      if (celular()) mostra($("passo3"));
      status(
        `Área marcada (cerca de ${km2.toLocaleString(LOC(), { maximumFractionDigits: 1 })} km²). Agora informe a altura da água acima do rio e toque em Calcular.`,
      );
    } catch (err) {
      status(err.message, true);
    }
  };
  // passos do topo: marca o que já foi feito e, no celular, leva a pessoa até onde precisa olhar
  const celular = () => matchMedia("(max-width: 800px)").matches;
  const passoFeito = (n, sim = true) =>
    $("passo" + n) && $("passo" + n).classList.toggle("feito", sim);
  const mostra = (el) =>
    el && el.scrollIntoView({ behavior: "smooth", block: "start" });
  $("viewAreaMap").onclick = () => $("viewArea").click();
  $("placeSearch").onclick = async () => {
    const context = { operation: ++placeSearchOperation, revision: state.revision,
      query: $("placeQuery").value.trim() }, q = context.query;
    $("placeSearch").disabled = true;
    try {
      if (!/[\p{L}\d]/u.test(q)) throw Error("Escreva o nome do lugar.");
      const ponto = O.pontoEscrito(q);
      if (!ponto && O.LINK_CURTO.test(q)) throw Error("O link curto do mapa não diz a posição. Abra o link, copie as coordenadas do lugar e cole aqui.");
      if (!ponto && O.TRES_PALAVRAS.test(q)) throw Error(O.SEM_POSICAO);
      if (!ponto && /^https?:\/\/\S+$/i.test(q)) throw Error("O link não mostra a posição de um jeito que a página entenda. Abra o link, copie as coordenadas do lugar e cole aqui.");
      const curto = ponto ? null : O.plusCurto(q), texto = curto ? curto.lugar : q;
      if (curto && !/\p{L}{2}/u.test(texto)) throw Error("Este código do Google é curto: escreva também a cidade, como em “" + curto.codigo + " Muçum, RS”.");
      if (!ponto) status("Procurando “" + q + "”…");
      let lista;
      const soPonto = (ponto) => {
        const nome = ponto[1].toFixed(5) + ", " + ponto[0].toFixed(5), dy = 0.008, dx = dy / Math.max(0.1, Math.cos((ponto[1] * Math.PI) / 180));
        return [{ nome, curto: nome, centro: ponto, limite: null, relacao: null, caixa: [Math.max(-180, ponto[0] - dx), Math.max(-90, ponto[1] - dy), Math.min(180, ponto[0] + dx), Math.min(90, ponto[1] + dy)] }];
      };
      if (ponto) lista = soPonto(ponto); // coordenadas ou link de mapa: não precisa do serviço de busca
      else try {
        try {
          lista = O.lugares(await pega(O.urlLugar(texto.slice(0, 200)), {}, 30));
        } catch (primeira) {
          if (!currentPlaceSearch(context)) return;
          // o serviço de busca limita pedidos seguidos: uma segunda tentativa costuma passar
          await espera(2500);
          if (!currentPlaceSearch(context)) return;
          lista = O.lugares(await pega(O.urlLugar(texto), {}, 30));
        }
      } catch (err) {
        if (!currentPlaceSearch(context)) return;
        throw Error(
          "A busca de lugares não respondeu. Tente de novo em instantes ou aproxime o mapa e desenhe a área.",
        );
      }
      if (!currentPlaceSearch(context)) return;
      if (curto && lista[0]) { const [o, s, l, n] = lista[0].caixa; lista = soPonto(O.dePlus(curto.codigo, lista[0].centro || [(o + l) / 2, (s + n) / 2])); }
      if (lista.length) await acertaSede(lista[0], context);
      if (!currentPlaceSearch(context)) return;
      mostraLugares(lista, context);
      passoFeito(1, lista.length > 0);
      // um lugar só: leva ao mapa; vários: a lista fica na tela para a pessoa conferir qual é o certo
      if (lista.length === 1 && celular()) mostra($("map"));
      status(
        lista.length > 1
          ? `Encontrados ${lista.length} lugares com esse nome. O mapa mostra o primeiro da lista; se não for o certo, toque em “Ver no mapa” no lugar certo. Depois aproxime o mapa da parte que inunda e toque em “Usar esta parte do mapa”.`
          : lista.length
          ? "Lugar encontrado. Agora aproxime o mapa da parte que inunda e toque em “Usar esta parte do mapa”."
          : "Nenhum lugar encontrado com esse nome. Tente incluir o estado ou o país.",
        !lista.length,
      );
    } catch (err) {
      if (currentPlaceSearch(context)) {
        status(err.message, true);
        $("status").scrollIntoView({ behavior: "smooth", block: "center" });
      }
    } finally {
      if (context.operation === placeSearchOperation) $("placeSearch").disabled = false;
    }
  };
  $("placeQuery").addEventListener("input", cancelPlaceSearch);
  $("placeQuery").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      $("placeSearch").click();
    }
  });
  async function complementBuildings(base,bbox,revision) {
    state.buildingDownload?.abort();
    const controller=new AbortController();state.buildingDownload=controller;
    const timer=setTimeout(()=>controller.abort(),120000);
    try {
      status("Buscando contornos de edificações por imagens na área escolhida…");
      const extra=await O.globalBuildings(bbox,{signal:controller.signal,
        progress:n=>{if(revision===state.revision)status(`Buscando edificações ausentes: ${n.toLocaleString(LOC())} contornos recebidos…`);}});
      assertRevision(revision);
      const merged=O.mergeBuildings(base,extra);
      if(!merged.fc.features.length)throw Object.assign(Error("Nenhum contorno encontrado nessa área. Importe a base de edificações do município."),{semContornos:true});
      return {...merged,usable:extra.features.length};
    } catch(err) {
      assertRevision(revision);
      if(controller.signal.aborted)throw Error("O complemento de edificações excedeu 2 minutos. A base anterior foi preservada. Tente novamente ou divida a área em setores.");
      throw err;
    } finally {
      clearTimeout(timer);if(state.buildingDownload===controller)state.buildingDownload=null;
    }
  }
  function complementText(r) {
    return (r.usable===0?" A base global não trouxe contornos utilizáveis para este recorte. As edificações já carregadas foram mantidas.":"")+
      ` ${r.added.toLocaleString(LOC())} contornos adicionados; ${r.withheld.toLocaleString(LOC())} sobrepostos ou repetidos não foram adicionados; ${r.rejected.toLocaleString(LOC())} contornos inválidos descartados.`;
  }
  function complementSource(source,r) {
    return (source.replace(/ · Complemento global indisponível| · Sem contornos globais utilizáveis no recorte/g,"").split(" + VIDA v2")[0]||"Base de edificações")+
      " + "+O.BUILDING_SOURCE+(r.usable===0?" · Sem contornos globais utilizáveis no recorte":"");
  }
  globalButton.onclick=()=>busy(globalButton,async()=>{
    const revision=state.revision,bbox=areaBox(),previous=state.layers.buildings||fc([]),source=state.sources.buildings||"";
    const r=await complementBuildings(previous,bbox,revision);
    state.layers.buildings=r.fc;
    // Strip a previous failed-attempt marker, but retain municipal provenance.
    state.sources.buildings=complementSource(source,r);
    // A supplemental query never proves that an imported base covers a new AOI.
    if(!previous.features.length)state.downloadAreas.buildings=bbox;
    invalidate();render();
    status("Complemento de edificações concluído."+complementText(r)+" Confira os contornos no mapa e recalcule o cenário.");
    if(r.usable===0)$("status").classList.add("aviso");
  });
  $("osmDownload").onclick = (keepImported=false) =>
    busy($("osmDownload"), async () => {
      const revision = state.revision,
        bbox = areaBox(),
        km2 = O.areaKm2(bbox),
        preserveBuildings=keepImported===true&&state.layers.buildings&&!state.sources.buildings?.startsWith("OpenStreetMap (ODbL)");
      if (!areaPermitida(km2))
        throw Error(
          `A área de interesse tem cerca de ${Math.round(km2).toLocaleString(LOC())} km². Para baixar do OpenStreetMap, use até ${O.AREA_MAX_KM2} km²: desenhe uma área menor em volta da parte que inunda.`,
        );
      status("Baixando ruas e edificações do OpenStreetMap…");
      // os rios da área (com folga) vêm junto: servem para gerar a mancha pelo terreno
      const caixaRios = O.folga(bbox),
        caixaRuas = O.folga(bbox, 0, MARGEM_REDE_KM),
        // o servidor oficial baixa a margem só se ela couber em poucos pedaços
        caixaOficial = O.ladrilhos(caixaRios).length <= 16 ? caixaRios : bbox;
      // Os servidores de consulta e o oficial correm juntos: o oficial entra se os outros não
      // responderem em 15 s, e vale o primeiro que trouxer os dados.
      let acabou = false;
      const cancelaOficial = new AbortController();
      const viaConsulta = overpass(O.consulta(bbox, caixaRios, caixaRuas)),
        // o oficial entra aos 15 s, ou antes, se todos os servidores de consulta já falharam
        viaOficial = Promise.race([
          espera(15000),
          // só a falha (null) adianta o oficial; com dados, quem resolve é a consulta
          viaConsulta.then((v) => (v ? new Promise(() => {}) : null)),
        ]).then(() => {
          if (acabou) return null;
          status(
            "Os servidores de consulta estão lentos. Baixando também do servidor oficial do OpenStreetMap…",
          );
          return mapaOficial(
            caixaOficial,
            (f, t) => {
              if (!acabou)
                status(
                  `Baixando do servidor oficial do OpenStreetMap: parte ${f} de ${t}…`,
                );
            },
            cancelaOficial.signal,
          ).catch((err) => {
            console.warn("api.openstreetmap.org", err);
            return null;
          });
        });
      const primeiro = (ps) =>
        new Promise((ok) => {
          let falta = ps.length;
          ps.forEach((p) =>
            p.then((v) => {
              if (v) ok(v);
              else if (!--falta) ok(null);
            }),
          );
        });
      let esgotou = false;
      const osm = await Promise.race([
        primeiro([
          viaConsulta.then((v) => v && { v, oficial: false }),
          viaOficial.then((v) => v && { v, oficial: true }),
        ]),
        // prazo total: depois de 2 min, desiste com uma mensagem em vez de ficar parado
        espera(120000).then(() => { esgotou = true; return null; }),
      ]);
      acabou = true;
      cancelaOficial.abort(); // o servidor oficial não segue baixando depois que outro respondeu
      assertRevision(revision);
      if (!osm)
        throw Error(esgotou
          ? "O mapa das ruas e das casas não chegou em 2 minutos. Tente uma área menor (aproxime mais o mapa) ou tente de novo em alguns minutos."
          : "Os servidores do OpenStreetMap recusaram o pedido agora (fora do ar ou ocupados). Tente de novo em alguns minutos.");
      const bruto = O.converte(osm.v),
        r = osm.oficial ? O.recorta(bruto, bbox, caixaRuas) : bruto;
      // a ordem em que cada servidor devolve as feições não pode mudar o plano: ordena pelo id do OSM
      const peloId = (a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);
      r.roads.features.sort(peloId);
      r.buildings.features.sort(peloId);
      // a caixa que de fato veio: sem a margem, a mancha busca os rios dela à parte
      state.rios = {
        caixa: osm.oficial ? caixaOficial : caixaRios,
        elements: bruto.rios,
      };
      if (!r.roads.features.length)
        throw Error(
          "O OpenStreetMap não tem ruas mapeadas nessa área. Confira a área de interesse ou importe os arquivos do município.",
        );
      // curvas com muitos pontos viram menos trechos (os cruzamentos ficam): cabe uma área maior no cálculo
      r.roads = O.simplifica(r.roads);
      const totalCasas = r.buildings.features.length,
        totalTrechos = O.trechos(r.roads);
      if (totalCasas > O.MAX_DOWNLOAD_BUILDINGS || totalTrechos > O.MAX_DOWNLOAD_SEGMENTS)
        throw Error(
          `A área foi preservada, mas a base excede o orçamento de download: ${totalCasas.toLocaleString(LOC())} edificações e ${totalTrechos.toLocaleString(LOC())} trechos. Use até 100 mil edificações e 100 mil trechos ou organize os dados por setores.`,
        );
      // O total baixado não é a demanda: a mancha define quais casas recebem rotas.
      // Não recorte silenciosamente o município para satisfazer o limite antigo.
      avisoArea = totalCasas > 10000 || totalTrechos > 15000
        ? "Área densa carregada sem reduzir o recorte. Só as edificações que interceptam a mancha entram no cálculo de rotas."
        : "";
      let fonteCasas,complemento="",complementFailed=false,complementEmpty=false;
      const fonte =
        "OpenStreetMap (ODbL)" +
        (r.data ? ", dados de " + r.data.slice(0, 10) : "");
      // uma geometria com defeito no mapa não derruba o download: prédio vira ponto, o resto sai
      const ruas = O.aproveita(r.roads, (c) => E.validate(c, "roads")),
        casas = O.aproveita(r.buildings, (c) => E.validate(c, "buildings"));
      if (!ruas.fc.features.length)
        throw Error(
          "As ruas dessa área no OpenStreetMap vieram com defeito. Importe os arquivos do município.",
        );
      r.roads = ruas.fc;
      r.buildings = casas.fc;
      fonteCasas=fonte;
      if($("globalBuildings").checked&&!preserveBuildings){
        try {
          const merged=await complementBuildings(r.buildings,bbox,revision);
          r.buildings=merged.fc;fonteCasas=complementSource(fonte,merged);complemento=complementText(merged);complementEmpty=merged.usable===0;
        } catch(err) {
          assertRevision(revision);
          // The OSM download remains useful, but its missing coverage must stay
          // visible in the results and saved provenance after status changes.
          complementFailed=!err.semContornos;complementEmpty=!!err.semContornos;
          fonteCasas+=err.semContornos?" · Sem contornos globais utilizáveis no recorte":" · Complemento global indisponível";
          complemento=err.semContornos?" A base global não trouxe contornos utilizáveis para este recorte.":" O complemento global não foi concluído. "+err.message;
        }
      }
      assertRevision(revision);
      state.layers.roads = E.validate(r.roads, "roads");
      state.sources.roads = fonte;
      state.downloadAreas.roads = bbox;
      if (!preserveBuildings&&r.buildings.features.length) {
        state.layers.buildings = E.validate(r.buildings, "buildings");
        state.sources.buildings = fonteCasas;
        state.downloadAreas.buildings = bbox;
      } else if(!preserveBuildings) {
        delete state.layers.buildings;delete state.sources.buildings;delete state.downloadAreas.buildings;
      }
      const defeito = ruas.fora + casas.fora,
        aviso =
          (casas.consertadas
            ? ` ${casas.consertadas} edificações com contorno defeituoso entraram como ponto.`
            : "") +
          (defeito
            ? ` ${defeito} itens com defeito no mapa ficaram de fora.`
            : "");
      invalidate();
      render();
      fit();
      const n0 = (v) => v.toLocaleString(LOC());
      status(
        `Baixado do OpenStreetMap: ${n0(r.roads.features.length)} ruas e ${n0(casas.fc.features.length)} edificações.` + complemento +
          (preserveBuildings?" A base de edificações importada foi mantida.":"") +
          (r.buildings.features.length
            ? aviso +
              (avisoArea ? " " + avisoArea : "") +
              " Falta a mancha de inundação (etapa 5)."
            : " Nenhuma edificação mapeada nessa área: importe as edificações do município."),
        !preserveBuildings&&!r.buildings.features.length,
      );
      if((complementFailed||complementEmpty)&&r.buildings.features.length)$("status").classList.add("aviso");
    });
  for (const id of optionIds) {
    $(id).addEventListener("change", invalidate);
    $(id).addEventListener("input", invalidate);
  }
  // Ruas e destinos até esta distância fora da área de interesse entram no cálculo (a demanda não).
  const MARGEM_REDE_KM = 0.8;
  // Rios, canais e córregos do mapa em linhas: a ligação da casa à rua não pode atravessá-los.
  function watercourses() {
    if (state.rios?.linhas) return state.rios.linhas; // cenário reaberto: já vieram prontos no arquivo
    const out = [];
    for (const el of state.rios?.elements || []) {
      const t = el.tags || {},
        kind = t.waterway === "stream" ? "stream"
          : /^(river|canal|riverbank)$/.test(t.waterway || "") || t.natural === "water" ? "river" : null;
      if (!kind || t.tunnel && t.tunnel !== "no") continue;
      for (const part of el.members ? el.members.map((m) => m.geometry) : [el.geometry]) {
        let line = [];
        for (const p of [...(part || []), null]) {
          if (p && Number.isFinite(p.lon) && Number.isFinite(p.lat)) line.push([p.lon, p.lat]);
          else { if (line.length > 1) out.push({ kind, line }); line = []; }
        }
      }
    }
    return out;
  }
  const riosParaSalvar = () => state.rios && { caixa: state.rios.caixa, linhas: watercourses() };
  let worker = null,
    request = 0;
  const jobs = new Map();
  function workerUrl() {
      const version = [...document.scripts]
        .filter((script) =>
          /\/cenario_(engine|terreno|municipal)\.js(?:\?|$)/.test(script.src),
        )
        .map(
          (script) => new URL(script.src).searchParams.get("v") || "audit-v2",
        )
        .join("-");
      const url = new URL(
        "assets/js/cenario_worker.js",
        document.baseURI,
      );
      url.searchParams.set("v", version || "audit-v2");
      return url;
  }
  // Quando menos da metade chega, refaz o cálculo à parte, uma mudança por vez, para dizer o que
  // mudaria o resultado. Usa outro worker: "Calcular" não espera por ele, e qualquer alteração o encerra.
  let sonda = null;
  function paraSonda() { sonda?.terminate(); sonda = null; }
  const FOLGA_MENOR = 30; // m; tamanho aproximado da célula do relevo mundial
  async function sondaMudancas(r, layers, o) {
    paraSonda();
    const casos = [], minutos = Number(o.minutes);
    if (Number(o.margin) > FOLGA_MENOR) casos.push({ campo: "margin", de: Number(o.margin), para: FOLGA_MENOR });
    if (minutos < 120) casos.push({ campo: "minutes", de: minutos, para: minutos * 2 });
    const w = casos.length ? (sonda = new Worker(workerUrl())) : null, achados = [];
    for (const [id, c] of casos.entries()) {
      const s = await new Promise((ok) => {
        w.onmessage = (e) => ok(e.data.result?.summary || null);
        w.onerror = () => ok(null);
        w.postMessage({ id, type: "resumo", data: layers, options: { ...o, [c.campo]: String(c.para), pointAlternative: "0" } });
      });
      if (sonda !== w || state.result !== r) return;
      // só vale mostrar o que leva pelo menos mais 5% das pessoas
      if (s && s.served - r.summary.served >= s.people * 0.05) achados.push({ ...c, served: s.served });
    }
    paraSonda();
    r.mudancas = { testadas: casos.length, achados };
    mostraMudancas(r);
  }
  function mostraMudancas(r) {
    const box = $("avisoLonge");
    if (!box) return;
    const p = (cls, t) => { const e = document.createElement("p"); if (cls) e.className = cls; e.style.margin = "4px 0"; e.textContent = t; return e; },
      n0 = (v) => Number(v).toLocaleString(LOC()), m = r.mudancas,
      saida = "Teste uma área maior. Se não mudar, preveja transporte ou abrigo em prédio alto.";
    box.replaceChildren();
    if (!m) box.append(p("", "Menos da metade chega a pé. Verificando o que mudaria o resultado…"));
    else if (!m.achados.length)
      box.append(p("", (m.testadas ? "Menos da metade chega a pé, mesmo com pontos mais perto da água ou mais tempo de caminhada. " : "Menos da metade chega a pé. ") + saida));
    else {
      box.append(p("", "Menos da metade chega a pé. O que mudaria o resultado:"));
      for (const c of m.achados) {
        const b = document.createElement("button");
        b.type = "button"; b.dataset.mudanca = c.campo;
        b.style.cssText = "display:block;width:100%;text-align:left;margin:6px 0";
        b.textContent = c.campo === "margin"
          ? `Aceitar ponto a ${n0(c.para)} m da água (hoje ${n0(c.de)} m): ${n0(c.served)} pessoas chegam`
          : `Caminhar até ${n0(c.para)} min (hoje ${n0(c.de)} min): ${n0(c.served)} pessoas chegam`;
        b.onclick = () => { $(c.campo).value = c.para; invalidate(); $("calculate").onclick(); };
        box.append(b);
      }
      if (m.achados.some((c) => c.campo === "margin"))
        box.append(p("muted", "Ponto mais perto da água tem menos segurança: confira a altura no local."));
    }
    I.aplica([box], LANG);
  }
  function compute(type, data, opts) {
    if (!worker) {
      worker = new Worker(workerUrl());
      worker.onmessage = (e) => {
        const job = jobs.get(e.data.id);
        if (!job) return;
        jobs.delete(e.data.id);
        e.data.error
          ? job.reject(Error(e.data.error))
          : job.resolve(e.data.result);
      };
      worker.onerror = () => {
        for (const job of jobs.values())
          job.reject(
            Error(
              "O cálculo foi interrompido. Reduza a área ou verifique os dados.",
            ),
          );
        jobs.clear();
        worker.terminate();
        worker = null;
      };
    }
    return new Promise((resolve, reject) => {
      const id = ++request;
      jobs.set(id, { resolve, reject });
      worker.postMessage({ id, type, data, options: opts });
    });
  }
  function validFields() {
    const invalid = [...document.querySelectorAll("input, select")].find(
      (input) => !input.disabled && !input.closest("#buildingInspector") &&
        !["pointLatitude", "pointLongitude"].includes(input.id) && !input.checkValidity(),
    );
    if (!invalid) return true;
    for (
      let parent = invalid.parentElement;
      parent;
      parent = parent.parentElement
    )
      if (parent.tagName === "DETAILS") parent.open = true;
    invalid.reportValidity();
    status(
      "Revise o campo inválido antes de calcular ou salvar o cenário.",
      true,
    );
    return false;
  }
  async function busy(button, fn) {
    // o botão desabilitado perde o foco do teclado: ao terminar, ele volta para o mesmo botão
    const focado = document.activeElement === button;
    button.disabled = true;
    updateBlockStatus();
    try {
      await fn();
    } catch (err) {
      status(err.message, true);
      // no celular o aviso pode estar fora da tela: leva a pessoa até ele
      $("status").scrollIntoView({ behavior: "smooth", block: "center" });
    } finally {
      button.disabled = false;
      updateBlockStatus();
      if (focado && (!document.activeElement || document.activeElement === document.body))
        button.focus({ preventScroll: true });
    }
  }
  $("calculate").onclick = () =>
    busy($("calculate"), async () => {
      if (drawer?.enabled()) throw Error("Conclua ou cancele o desenho antes de calcular.");
      // calcular agora descartaria o que ainda está sendo baixado ou gerado
      if (["osmDownload", "copernicus", "generateHand", "globalBuildingsDownload"].some(id => $(id)?.disabled)) {
        status("A página ainda está preparando os dados desta área. Espere terminar e toque em Calcular de novo.", "aviso");
        return;
      }
      invalidate();
      if (!validFields()) return;
      await materializePendingTerrain();
      if (handIsStale())
        throw Error("A mancha HAND está desatualizada. Gere novamente a mancha pelo terreno ou use Calcular na etapa 3.");
      const rev = state.revision,
        o = { ...options(), terrain: terrainCovers(state.terrain) ? state.terrain : null,
          watercourses: watercourses(), networkMargin: MARGEM_REDE_KM * 1000 };
      const snapshot = structuredClone({
        revision: rev, options: options(), layers: state.layers, sources: state.sources,
        floodMetadata: state.layers.flood?.metadata || null,
        terrainSource: o.terrain?.source || null,
        terrain: state.terrain,
        downloadAreas: state.downloadAreas,
        generatedFloodArea: state.generatedFloodArea,
        handConfiguration: state.handConfiguration,
        handStale: handIsStale(),
        watercourses: riosParaSalvar(),
      });
      status("Construindo a rede, aplicando bloqueios e calculando destinos…");
      // cálculo longo não fica mudo: avisa que segue trabalhando e como encurtar
      const demora = setTimeout(
        () =>
          status(
            "Ainda calculando… Áreas com muitas ruas e edificações podem levar alguns minutos. Uma área menor calcula mais rápido.",
          ),
        45000,
      );
      let r;
      try {
        r = await compute("plan", snapshot.layers, o);
      } finally {
        clearTimeout(demora);
      }
      if (rev !== state.revision) {
        status(
          "Configuração alterada durante o cálculo. Calcule novamente.",
          true,
        );
        return;
      }
      if (!r.summary.inAreaBuildings)
        throw Error("Nenhuma edificação da base está dentro da área de interesse. Baixe as ruas e edificações desta área ou importe uma base compatível.");
      state.result = r;
      $("pointAlternative").value = r.summary.selectedAlternative || 0;
      snapshot.options.pointAlternative = String(r.summary.selectedAlternative || 0);
      state.snapshot = snapshot;
      r.scenarioSnapshot = snapshot;
      updateExposureDisplay();
      if (showResults(r) === false) {
        state.result = null;
        status(motivoSemDemanda(r.summary), true);
        return;
      }
      updateBlockedRoads();
      if (poucosChegam(r)) sondaMudancas(r, snapshot.layers, o);
      // sem ponto de encontro o plano não está pronto: aviso em vez de "calculado"
      if (!r.destinations.length && r.summary.required)
        status(`Cenário calculado, sem ponto de encontro. ${semPonto(r)}`, "aviso");
      else if (!r.summary.required) {
        // "0 de 0 pessoas" parece um plano pronto: diz que a mancha não pegou nenhuma casa, ou que ninguém mora nas que ela pega
        const k = r.summary.intersectingBuildings;
        status(k ? `Cenário calculado: ${k === 1 ? "1 edificação fica na mancha, mas não é" : k.toLocaleString(LOC()) + " edificações ficam na mancha, mas nenhuma é"} moradia na base (garagem, depósito, obra ou zero morador informado). Se alguém mora ali, corrija a coluna de pessoas do arquivo e calcule de novo.`
          : "Cenário calculado: nenhuma edificação da área precisa sair com esta mancha. Confira no mapa se a área marcada inclui a parte que inunda, ou teste a água mais alta.", "aviso");
      }
      else {
        // resumo curto no aviso (o leitor de tela lê o aviso, não o resultado inteiro)
        const n = (v) => Number(v || 0).toLocaleString(LOC()), d = r.destinations.length;
        status(
          `Cenário calculado: ${n(d)} ${d === 1 ? "ponto" : "pontos"} de encontro; ${n(r.summary.served)} de ${n(r.summary.people)} pessoas chegam em até ${$("minutes").value} min a pé. Toque numa edificação no mapa para ver o caminho dela.`,
        );
      }
    });
  // Nenhuma casa na mancha e parte da área sem avaliação: não dá para dizer que ninguém precisa sair, mas diz o que se sabe.
  function motivoSemDemanda(s) {
    const n = (v) => Number(v || 0).toLocaleString(LOC()), sem = s.indeterminateBuildings, avaliadas = s.inAreaBuildings - sem;
    if (s.floodCoverageLegacy || !avaliadas)
      return "Demanda não determinada: em parte da área, a página não encontrou um rio para calcular a água. Marque uma área que inclua o rio ou importe uma mancha validada.";
    return `Demanda não determinada: ${n(avaliadas)} edificações foram avaliadas e nenhuma fica nesta mancha. ` +
      (sem === 1 ? "Outra, em roxo no mapa, fica num trecho sem rio conhecido e não pôde ser avaliada. Marque uma área maior, que inclua o rio desse trecho, ou teste a água mais alta."
        : sem ? `Outras ${n(sem)}, em roxo no mapa, ficam num trecho sem rio conhecido e não puderam ser avaliadas. Marque uma área maior, que inclua o rio desse trecho, ou teste a água mais alta.`
        : "Mas parte da área, em cinza no mapa, ficou sem avaliação. Marque uma área maior, que inclua o rio desse trecho, ou teste a água mais alta.");
  }
  const semPonto = (r) => `Nenhum ponto de encontro a pé nesta área: não há terreno mais alto, a pelo menos ${Number(r.scenarioSnapshot.options.margin)} m da mancha, que dê para alcançar no tempo escolhido. Preveja transporte para fora, abrigo em prédio alto, ou marque uma área maior que inclua terreno alto.`;
  // Com pontos ou vagas definidos pela pessoa, o motivo pode ser outro: a comparação não se aplica.
  const poucosChegam = (r) => r.summary.required > 0 && r.summary.served < r.summary.people / 2 &&
    !r.scenarioSnapshot.options.enforceCapacity && r.scenarioSnapshot.options.mode !== "manual";
  function showResults(r, inspectorState = null) {
    function el(tag, cls, text) {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    }
    const s = r.summary,
      box = $("results");
    box.hidden = false;
    box.replaceChildren();
    const h = document.createElement("h2");
    h.textContent =
      (s.floodCoveragePartial ? "Resultado parcial · " : "Resultado · ") +
      ($("municipality").value || "Município não identificado");
    box.append(h);
    if(!globalInfo.hidden)box.append(el("p","notice",globalInfo.textContent));
    // A orientação sobre a base vem antes dos números.
    if (avisoArea) box.append(el("p", "alerta", avisoArea));
    if(s.demandRule === 'flood_intersection'){
      const exposureNote=document.createElement('p');exposureNote.className='muted';
      exposureNote.textContent=I.tr('Só as edificações que interceptam a mancha entram na demanda. As demais ficam sem rota de evacuação calculada.',LANG);
      box.append(exposureNote);
    }
    const reviseBlocks = document.createElement("button");
    reviseBlocks.type = "button";
    reviseBlocks.textContent = I.tr("Marcar ou revisar bloqueios", LANG);
    reviseBlocks.onclick = openBlockPanel;
    box.append(reviseBlocks);
    const n0 = (v) => Number(v).toLocaleString(LOC()),
      elevationText = (v) => Number.isFinite(v)?v.toLocaleString(LOC(),{maximumFractionDigits:1}):"—",
      walkMinutes = (seconds) => Number.isFinite(seconds) ? (seconds/60).toLocaleString(LOC(),{maximumFractionDigits:1}) : "—",
      big = (num, text) => {
        const d = el("div", "big");
        d.append(el("b", "", n0(num)), el("span", "", text));
        return d;
      };
    const appendInspector = (inspectBuilding, markers) => {
      if (!r.buildings.length) return;
      const sourceIds = new Set(), ambiguous = r.buildings.some(b => {
        const repeated = !b.id.trim() || sourceIds.has(b.id);
        sourceIds.add(b.id); return repeated;
      });
      if (ambiguous) {
        const notice = el("p", "notice", "Há identificadores repetidos ou vazios na base. Use a posição na base para distinguir as edificações nos downloads.");
        notice.id = "buildingIdentityNotice"; box.append(notice);
      }
      const inspector = el("form", "building-inspector"),
        filterLabel = el("label", "", "Filtrar edificações"), filter = el("select"),
        reasonLabel = el("label", "", "Motivo da pendência"), reason = el("select"),
        count = el("p", "filter-summary"), zoom = el("button", "", "Ver edificações deste filtro no mapa"),
        label = el("label", "", `Inspecionar edificação (posição na base, de 1 a ${r.buildings.length})`),
        index = el("input"), detail = el("p", "muted"),
        previous = el("button", "", "Edificação anterior"), next = el("button", "", "Próxima edificação"),
        inspect = el("button", "", "Ver edificação e rota no mapa");
      inspector.id = "buildingInspector"; filter.id = "buildingFilter"; reason.id = "buildingReason";
      count.id = "buildingMatchCount"; count.setAttribute("aria-live","polite");
      zoom.id = "showFilteredBuildings"; zoom.type = "button";
      for (const [value,text] of [["all","Todas as edificações"],["unserved","Sem atendimento"],["indeterminate","Exposição indeterminada"]]) {
        const option = el("option", "", text); option.value = value; filter.append(option);
      }
      const allReasons = el("option", "", "Todos os motivos"); allReasons.value = "all"; reason.append(allReasons);
      for (const text of [...new Set(r.buildings.filter(b=>b.required&&b.destination==null).map(b=>b.reason))].sort()) {
        const option = el("option", "", text); option.value = text; reason.append(option);
      }
      filterLabel.append(filter); reasonLabel.append(reason);
      index.id = "buildingIndex"; index.type = "number"; index.min = "1";
      index.max = String(r.buildings.length); index.step = "1"; index.value = "1"; index.required = true;
      detail.id = "buildingDetail"; detail.setAttribute("aria-live", "polite");
      index.setAttribute("aria-describedby", detail.id);
      previous.type = next.type = "button"; inspect.type = "submit";
      let matches = [];
      const describe = () => {
        const i = Number(index.value)-1, b = r.buildings[i], position = matches.indexOf(i);
        const description = !matches.length ? "Nenhuma edificação neste filtro." : position<0
          ? "Escolha uma edificação deste filtro." : `Edificação ${b.id.trim() || "—"} · ${b.people} pessoas · ${b.demandStatus==="indeterminate"?"Exposição indeterminada":!b.required?"Fora da demanda deste cenário":b.destination==null?b.reason:"Ponto "+(b.destination+1)} · Posição na base: ${i+1}`;
        detail.dataset.inspectionPt = description;
        detail.textContent = description.split(" · ").map(part=>I.tr(part,LANG)).join(" · ");
        previous.disabled = position<=0; next.disabled = position<0 || position>=matches.length-1;
        inspect.disabled = position<0;
      };
      const applyFilter = (reset) => {
        matches = r.buildings.map((b,i) => filter.value === "all" || filter.value === "indeterminate"
          && b.demandStatus === "indeterminate" || filter.value === "unserved" && b.required && b.destination==null
          && (reason.value === "all" || b.reason === reason.value) ? i : -1).filter(i=>i>=0);
        const included = new Set(matches), filtering = filter.value !== "all";
        r.buildings.forEach((b,i) => {
          const visible = !filtering || included.has(i), marker = markers[i];
          if (marker) {
            if (visible && (b.required || b.demandStatus === "indeterminate")) resultLayer.addLayer(marker);
            else resultLayer.removeLayer(marker);
          }
          const layer = buildingLayers.get(state.layers.buildings?.features[i]), outside = !b.required && b.demandStatus !== "indeterminate";
          layer?.setStyle({opacity:visible?1:0,fillOpacity:visible?(outside ? .035 : .08):0});
          if (layer?.getElement()) layer.getElement().style.pointerEvents = visible?"":"none";
        });
        if (reset) { index.value = matches.length ? String(matches[0]+1) : ""; routeLayer.clearLayers(); }
        reasonLabel.style.display = filter.value === "unserved" ? "" : "none";
        count.dataset.inspectionCount = String(matches.length);
        count.textContent = I.tr("Edificações neste filtro: "+matches.length.toLocaleString(LOC())+".",LANG);
        zoom.disabled = !matches.length; describe();
      };
      previous.onclick = () => { const p=matches.indexOf(Number(index.value)-1); if(p>0)index.value=matches[p-1]+1; describe(); };
      next.onclick = () => { const p=matches.indexOf(Number(index.value)-1); if(p>=0&&p<matches.length-1)index.value=matches[p+1]+1; describe(); };
      index.oninput = describe;
      filter.onchange = () => applyFilter(true); reason.onchange = () => applyFilter(true);
      zoom.onclick = () => {
        if (!matches.length) return;
        map.fitBounds(L.latLngBounds(matches.map(i=>[r.buildings[i].p[1],r.buildings[i].p[0]])),{padding:[50,50],maxZoom:17});
        if (celular()) mostra($("map"));
      };
      inspector.onsubmit = (event) => {
        event.preventDefault();
        if (index.checkValidity() && matches.includes(Number(index.value)-1)) {
          inspectBuilding[Number(index.value)-1]?.(); if(celular())mostra($("map"));
        } else index.reportValidity();
      };
      label.append(index); inspector.append(filterLabel,reasonLabel,count,zoom,label,previous,next,inspect,detail);
      if (inspectorState) {
        if ([...filter.options].some(option => option.value === inspectorState.filter)) filter.value = inspectorState.filter;
        if ([...reason.options].some(option => option.value === inspectorState.reason)) reason.value = inspectorState.reason;
        if (inspectorState.index != null) index.value = inspectorState.index;
      }
      applyFilter(false); box.append(inspector);
      const pending = el("button", "", "Baixar pendências (GeoJSON)");
      pending.id = "pendingGeojson"; pending.type = "button";
      pending.disabled = !r.buildings.some(isPendingBuilding);
      pending.onclick = () => { try { exportPending(r); } catch(e) { status(e.message,true); } };
      box.append(pending,el("p","muted","Inclui edificações sem atendimento e com exposição indeterminada. Não contém rotas."));
    };
    const drainage = state.layers.flood?.metadata;
    if (!s.required && (s.indeterminateBuildings || s.floodCoveragePartial)) {
      box.append(el("h3", "alerta", "Demanda não determinada"));
      box.append(el("p", "", `${n0(s.inAreaBuildings)} ${s.inAreaBuildings === 1 ? "edificação da base está" : "edificações da base estão"} dentro da área de interesse.`));
      if(s.indeterminateBuildings)box.append(big(s.indeterminatePeople,`pessoas em ${n0(s.indeterminateBuildings)} ${s.indeterminateBuildings === 1 ? "edificação" : "edificações"} com exposição indeterminada`));
      if(textoSemDrenagem())box.append(el("p", "alerta", textoSemDrenagem()));
      if(s.floodCoverageLegacy)box.append(el("p","alerta","Esta mancha HAND antiga não preserva a cobertura espacial. Gere novamente a mancha ou importe uma área de inundação validada."));
      box.append(el("p", "notice", "A mancha parcial não permite concluir que não há pessoas expostas. Revise a drenagem, amplie o recorte ou importe uma mancha validada antes de quantificar a demanda."));
      buildingActions.clear();
      const reviewMarkers = [];
      appendInspector(r.buildings.map((b, i) => {
        const marker = L.circleMarker([b.p[1],b.p[0]],{renderer:r.buildings.length>10000?denseRenderer:undefined,radius:4,color:b.demandStatus==="indeterminate"?"#6b21a8":"#87958e",fillOpacity:.6});
        reviewMarkers.push(marker);
        if (b.demandStatus === "indeterminate") marker.addTo(resultLayer);
        const inspect = () => {
          routeLayer.clearLayers();
          if (b.demandStatus !== "indeterminate") marker.addTo(routeLayer);
          map.setView([b.p[1], b.p[0]], Math.max(map.getZoom(), 16), { animate: false });
          marker.bindPopup(popupText(`Edificação ${b.id.trim() || "—"} · ${b.people} pessoas · ${b.demandStatus === "indeterminate" ? "Exposição indeterminada" : "Fora da demanda deste cenário"} · Posição na base: ${i+1}`)).openPopup();
        };
        marker.on("click", inspect);
        buildingActions.set(state.layers.buildings.features[i], inspect);
        return inspect;
      }),reviewMarkers);
      $("csv").disabled = $("routes").disabled = true;
      I.aplica([box], LANG);
      box.scrollIntoView({ behavior: "smooth", block: "start" });
      return false;
    }
    const nomes = new Map(r.destinations.map((d,i)=>[d,destinationInfo(r,i).nome])),
      nomeCurto = t => { for(const [d,n] of nomes)if(d.name===t)return n; return String(t).replace(/^Ponto sugerido \d+$/,"Sugerido pelo cálculo"); };
    const minutos = $("minutes").value,
      pct = s.people ? Math.round((100 * s.served) / s.people) : 0;
    box.append(
      big(
        r.destinations.length,
        r.destinations.length === 1
          ? "ponto de encontro"
          : "pontos de encontro",
      ),
      big(
        s.served,
        s.indeterminateBuildings
          ? `de ${n0(s.people)} pessoas da demanda conhecida chegam a um ponto em até ${minutos} min a pé`
          : `de ${n0(s.people)} pessoas chegam a um ponto em até ${minutos} min a pé`,
      ),
    );
    // Logo abaixo do número de pessoas: o tempo calculado só vale enquanto a água não chegou ao caminho.
    if (s.crossingPeople) {
      const saida = el("p", "alerta", `Destas, ${n0(s.crossingPeople)} passam no caminho pela área que inunda. O tempo só vale se saírem antes de a água chegar.`);
      saida.id = "avisoSaida"; box.append(saida);
    }
    if (poucosChegam(r)) {
      const longe = el("div", "alerta"); longe.id = "avisoLonge"; box.append(longe);
      mostraMudancas(r);
    }
    if(s.indeterminateBuildings)
      box.append(el("p","alerta",`${n0(s.indeterminatePeople)} pessoas em ${n0(s.indeterminateBuildings)} ${s.indeterminateBuildings === 1 ? "edificação têm" : "edificações têm"} exposição indeterminada e não entram no total de demanda conhecida. Confira as áreas em roxo no mapa.`));
    if(s.unknownCoverageBuildings && !s.indeterminateBuildings)
      box.append(el("p","alerta",`${n0(s.unknownCoverageBuildings)} ${s.unknownCoverageBuildings === 1 ? "edificação está" : "edificações estão"} em área sem avaliação HAND. A opção de considerar todas as edificações não libera rotas ou destinos nessas áreas.`));
    if (s.meanWalkSeconds !== null)
      box.append(big(Math.round(s.meanWalkSeconds/6)/10,"min de caminhada em média por pessoa atendida"));
    if (s.p90WalkSeconds !== null && s.maxWalkSeconds !== null) {
      const distribution=el("p","",`90% das pessoas atendidas chegam em até ${walkMinutes(s.p90WalkSeconds)} min. Maior caminhada: ${walkMinutes(s.maxWalkSeconds)} min.`);
      distribution.id="walkDistribution";box.append(distribution);
      box.append(el("p","muted","Os tempos consideram o número de moradores de cada edificação. Não incluem preparação ou embarque."));
    }
    if (s.objective === "balanced") {
      box.append(el("p", "notice", "Objetivo: atender mais pessoas, usar poucos locais e reduzir o tempo médio por pessoa. A altitude funciona como filtro. Pessoas sem atendimento não entram nessa média."));
      // só entra na comparação a opção que muda o tempo médio mostrado (0,1 min); a escolhida fica sempre
      const reduz=a=>r.alternatives[0].meanSeconds-a.meanSeconds>0 && walkMinutes(r.alternatives[0].meanSeconds-a.meanSeconds)!==walkMinutes(0),
        opcoes=(r.alternatives||[]).filter(a=>a.meanSeconds!==null && (!a.extraPoints || a.extraPoints===s.selectedAlternative || reduz(a)));
      if (opcoes.length > 1) {
        const comparison=el("fieldset", ""),title=el("legend", "", "Comparar quantidade de locais e tempo médio");
        comparison.id="pointTradeoffs";comparison.append(title);
        comparison.append(el("p", "muted", "Estas opções mantêm a mesma cobertura calculada. Mais locais podem reduzir a caminhada."));
        for (const a of opcoes) {
          const option=el("div","point-option");option.dataset.walkOption=a.extraPoints;
          const button=el("button", "", `${a.points} locais · ${(a.meanSeconds/60).toLocaleString(LOC(),{maximumFractionDigits:1})} min em média`);
          button.type="button";button.dataset.extraPoints=a.extraPoints;
          button.setAttribute("aria-pressed",String(a.extraPoints === s.selectedAlternative));
          // a opção atual fica marcada (aria-pressed), não desabilitada: segue no teclado e não
          // parece "trabalhando" para quem espera os botões
          button.onclick=()=>{if(a.extraPoints === s.selectedAlternative)return;$("pointAlternative").value=a.extraPoints;invalidate();$("calculate").onclick();};
          option.append(button,el("p","muted",`${n0(a.served)} pessoas atendidas · 90% em até ${walkMinutes(a.p90Seconds)} min · maior caminhada ${walkMinutes(a.maxSeconds)} min`));
          const base=r.alternatives[0];
          if(a.extraPoints && reduz(a))
            option.append(el("p","muted",`Reduz ${walkMinutes(base.meanSeconds-a.meanSeconds)} min por pessoa em relação à opção com menos locais.`));
          else if(a.extraPoints)
            option.append(el("p","muted","O tempo médio não diminui: esta opção reduz o trecho de caminhada dentro da área que inunda."));
          comparison.append(option);
        }
        box.append(comparison);
      }
    }
    const barra = el("div", "barra");
    barra.setAttribute("role", "img");
    barra.setAttribute("aria-label", pct + "% das pessoas chegam no tempo");
    const fill = el("i");
    fill.style.width = pct + "%";
    barra.append(fill);
    box.append(
      barra,
      el(
        "p",
        "",
        `${n0(s.assigned)} de ${n0(s.required)} edificações atendidas.`,
      ),
    );
    if (s.unassigned)
      box.append(
        el(
          "p",
          "alerta",
          `${n0(s.unassigned)} ${s.unassigned === 1 ? "edificação sem atendimento" : "edificações sem atendimento"} (em vermelho no mapa). Confira os motivos abaixo antes de ajustar o plano.`,
        ),
      );
    if (s.crossing)
      box.append(
        el(
          "p",
          "notice",
          `${n0(s.crossing)} ${s.crossing === 1 ? "edificação tem" : "edificações têm"} rota que intersecta a mancha, incluindo os acessos à rede (em amarelo no mapa). Confira a disponibilidade de todo o percurso.`,
        ),
      );

    if (!s.required)
      box.append(
        el(
          "p",
          "notice",
          `${n0(s.inAreaBuildings)} ${s.inAreaBuildings === 1 ? "edificação da base está" : "edificações da base estão"} dentro da área de interesse. Nenhuma edificação foi incluída na demanda deste cenário. Revise a área, a mancha e as lacunas de drenagem antes de concluir que não há pessoas expostas.`,
        ),
      );
    if (!r.destinations.length && s.required)
      box.append(
        el(
          "p",
          "alerta",
          !state.layers.destinations?.features.length
            ? semPonto(r)
            : "Nenhum destino elegível foi selecionado. Revise os pontos cadastrados, as vagas, o afastamento da mancha e os acessos à rede.",
        ),
      );
    if (s.required && s.required < 15)
      box.append(
        el(
          "p",
          "alerta",
          `Só ${n0(s.required)} ${s.required === 1 ? "edificação" : "edificações"} na área que precisa de ponto de encontro. Confira no mapa se marcou a parte certa da cidade (a que inunda, com casas) e se a mancha azul encosta nela.`,
        ),
      );
    if (r.removed)
      box.append(
        el(
          "p",
          "muted",
          `${n0(r.removed)} trechos de rua ficaram fora da rede (fora da área calculada, bloqueados, inundados ou sem avaliação da mancha).`,
        ),
      );
    const note = document.createElement("p");
    note.className = "notice";
    note.textContent =
      (s.estimated
        ? `População estimada em ${n0(s.estimated)} edificações (sem cadastro): ${n0($("peoplePerBuilding").value)} pessoas por moradia; prédio de apartamentos conta pela área e pelos andares do mapa. ` +
          (s.assumedFloors ? (s.assumedFloors === 1 ? "Em 1 prédio, o mapa não diz os andares: contou 3. " : `Em ${n0(s.assumedFloors)} prédios, o mapa não diz os andares: contaram 3. `) : "") +
          "Garagem, cobertura, galpão, ruína e obra não entram. "
        : "") +
      (!r.destinations.length
        ? ""
        : (r.destinations.some((d) => d.capacity === null)
            ? "Há pontos sem capacidade informada: o resultado não garante que há espaço para todos. "
            : r.destinations.some((d) => d.occupancy === null)
              ? "Há pontos sem ocupação informada: foi presumida ocupação zero. Confirme as vagas disponíveis antes de usar o plano. "
              : "As capacidades cadastradas foram respeitadas. ") +
          "A escolha dos pontos é aproximada; pode existir uma solução melhor.");
    if (note.textContent) box.append(note);
    // Muita gente num ponto sem capacidade informada: alerta por ponto, com o espaço que isso pede.
    r.destinations.forEach((d, k) => {
      const people = d.used || 0;
      if (d.capacity === null && people >= 500)
        box.append(el("p", "alerta", `Ponto ${n0(k + 1)} recebe ${n0(people)} pessoas e não tem capacidade informada. Para abrigar todas seriam necessários cerca de ${n0(Math.ceil(people * 3.5 / 100) * 100)} m² cobertos (3,5 m² por pessoa, padrão Esfera). Confira o espaço ou cadastre mais pontos.`));
    });
    if(r.destinations.some(d=>d.origin==="algoritmo"))
      box.append(el("p","notice","Locais automáticos são sugestões de terreno para vistoria, não abrigos cadastrados. Confira o espaço disponível e a cota das moradias atendidas."));
    if(s.isolatedSuggestions)
      box.append(el("p","alerta","Há sugestões em trechos sem ligação com a maior rede de ruas do recorte. Esses pontos aparecem em marrom. Confira os acessos antes de adotá-los."));
    if (!s.terrainUsed || s.elevationUnverified || s.unverifiedOrigins)
      box.append(el("p", "alerta", "Há destinos com altitude não verificada. Carregue um MDT que cubra a área antes de confirmar os pontos."));
    else if (r.destinations.length)
      box.append(el("p", "notice", s.destinationPriorityApplied === "higher"
        ? "As cotas do relevo são usadas para filtrar os locais. A seleção combina cobertura, quantidade de pontos e tempo médio de caminhada. Confirme os locais em campo."
        : "A prioridade é atender mais pessoas. As cotas são apresentadas para conferência."));
    if (s.downhill) box.append(el("p", "alerta", `${s.downhill} edificações têm destino com cota inferior à origem. Revise os pontos e as rotas antes de confirmar o plano.`));
    if (s.destinationPriorityApplied === "higher") box.append(el("p", "muted", `Diferença mínima de cota usada: ${s.minElevationGain} m. Não é uma margem de segurança validada contra inundação.`));
    const unknown = textoSemDrenagem();
    if (unknown) box.append(el("p", "alerta", unknown + " A demanda e os destinos deste cenário precisam de revisão com uma mancha validada ou um recorte maior."));
    if (r.destinations.length)
      box.append(
        el(
          "p",
          "muted",
          "Toque numa linha para ver o ponto no mapa; toque numa edificação para ver o caminho dela.",
        ),
      );
    const table = document.createElement("table");
    table.id = "destinationTable"; table.className = "destination-table";
    const thead = document.createElement("thead"), tbody = document.createElement("tbody"),
      columns = ["Nº", "Ponto de encontro", "Pessoas", "Capacidade", "Cota estimada (m)"],
      head = document.createElement("tr");
    for (const [column,t] of columns.entries()) {
      const th = document.createElement("th");
      th.textContent = t; th.scope="col"; th.id="destination-column-"+column;
      head.append(th);
    }
    thead.append(head); table.append(thead,tbody);
    const PERTO_M = 40, vizinhos = r.destinations.map((d,i) => r.destinations.flatMap((o,j) =>
      j !== i && E.distance(d.p,o.p) < PERTO_M ? [j+1] : []));
    r.destinations.forEach((d, i) => {
      const tr = document.createElement("tr");
      tr.dataset.i = i;
      tr.tabIndex = 0;
      const tdn = document.createElement("td");
      tdn.append(el("span", "dest-ic sm"+(d.origin==="algoritmo"&&!d.network.connectedToMain?" isolated":""), String(i + 1)));
      tr.append(tdn);
      for (const [column,t] of [
        nomeCurto(d.name),
        n0(d.used),
        d.capacity === null
          ? "Não informada"
          : d.occupancy === null
            ? `${d.used}/${d.capacity} · ocupação não informada`
            : `${d.used + d.occupancy}/${d.capacity}`,
        d.elevation === null ? "Não verificada" : n0(Math.round(d.elevation * 10) / 10),
      ].entries()) {
        const td = document.createElement("td");
        td.textContent = t;
        if(column===0 && d.walking?.people)
          td.append(el("div","muted walk-times",`Média: ${walkMinutes(d.walking.meanSeconds)} min · Maior: ${walkMinutes(d.walking.maxSeconds)} min`));
        if(column===0 && d.originElevation.minGain!==null)
          td.append(el("div","muted terrain-evidence",`Desnível mínimo: ${elevationText(d.originElevation.minGain)} m`));
        if(column===0 && d.origin==="algoritmo" && d.good===false)
          td.append(el("div","ponto-ruim","Fica em avenida, ponte, escada ou acesso particular, e não achamos lugar melhor por perto. Procure um espaço seguro ao lado."));
        if(column===0 && vizinhos[i].length)
          td.append(el("div","muted ponto-vizinho",`Fica a menos de ${PERTO_M} m do ponto ${vizinhos[i].join(", ")}: na prática, podem ser o mesmo local.`));
        tr.append(td);
      }
      for (const [column,td] of [...tr.children].entries()) {
        const value = el("span","cell-value"), label = el("span","cell-label",columns[column]);
        label.setAttribute("aria-hidden","true"); value.append(...td.childNodes);
        td.setAttribute("headers","destination-column-"+column); td.dataset.label=columns[column]; td.append(label,value);
      }
      tbody.append(tr);
      const mk = L.marker([d.p[1], d.p[0]], {
        title: I.tr("Ponto de encontro " + (i + 1), LANG),
        alt: I.tr("Ponto de encontro " + (i + 1), LANG),
        zIndexOffset: 500,
        icon: L.divIcon({
          className: "dest-ic"+(d.origin==="algoritmo"&&!d.network.connectedToMain?" isolated":""),
          html: String(i + 1),
          iconSize: [26, 26],
        }),
      })
        .bindPopup(
          popupText(
            "Ponto " +
              (i + 1) +
              " · " +
              nomeCurto(d.name) +
              " · " +
              n0(d.used) +
              " pessoas · capacidade " +
              (d.capacity ?? "não informada") + " · " + (d.elevation === null ? "Altitude não verificada" : "Cota estimada: " + d.elevation.toFixed(1) + " m") +
              " · "+(d.origin==="algoritmo"?"Terreno sugerido; não é abrigo cadastrado":"Destino cadastrado") +
              (d.originElevation.min!==null?` · Cotas das moradias: ${elevationText(d.originElevation.min)} a ${elevationText(d.originElevation.max)} m · Desnível mínimo: ${elevationText(d.originElevation.minGain)} m`:"") +
              (!d.network.connectedToMain?" · Trecho sem ligação com a rede principal":""),
          ),
        )
        .addTo(resultLayer);
      const ir = () => {
        map.setView(mk.getLatLng(), Math.max(map.getZoom(), 16));
        mk.openPopup();
        // no celular o mapa fica bem acima da tabela
        if (celular()) mostra($("map"));
      };
      tr.onclick = ir;
      tr.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          ir();
        }
      };
    });
    if (r.destinations.length) box.append(table);
    for (const d of r.rejected) {
      const n = document.createElement("p");
      n.textContent = "Ponto não usado: " + d.name + " — " + d.reason;
      box.append(n);
    }
    const reasons = {};
    for (const b of r.buildings)
      if (b.required && b.destination == null)
        reasons[b.reason] = (reasons[b.reason] || 0) + 1;
    const actions = {
      "Sem capacidade disponível ou informada": "Confirme a capacidade e a ocupação ou cadastre outro destino com vagas.",
      "Distribuição de vagas não resolvida": "Revise a distribuição entre os destinos, as capacidades e a ocupação. O cálculo aproximado não comprovou falta de vagas; tente redistribuir as famílias antes de cadastrar novos destinos.",
      "Sem acesso à rede após os bloqueios": "Revise os acessos e bloqueios ou preveja transporte específico.",
      "Sem acesso à rede de ruas": "Revise os acessos e bloqueios ou preveja transporte específico.",
      "Sem rua seca de acesso (vias inundadas excluídas)": "A rua em frente está dentro da mancha. Desmarque “Excluir também as vias já inundadas” para ver a saída a pé, ou preveja transporte (barco, veículo alto).",
      "Sem destino alcançável no tempo escolhido": "Nenhum ponto fora da mancha é alcançado a pé nesse tempo pelas ruas carregadas. Se há terreno alto por perto, amplie a área ou confira se falta rua ou ponte no mapa; se não há, preveja transporte.",
      "Sem destino mais alto alcançável no tempo escolhido": "Amplie a área, cadastre um destino validado ou preveja transporte para terreno mais alto.",
      "Sem destino com a diferença de cota exigida no tempo escolhido": "Revise a diferença mínima e a qualidade do MDT, amplie a área ou preveja transporte para terreno mais alto.",
      "Cota da origem não verificada no relevo": "Importe um MDT que cubra as edificações e os destinos.",
      "Cobertura de inundação indeterminada na origem": "Revise a drenagem ou importe uma mancha validada; a altitude não resolve essa ausência de avaliação.",
    };
    for (const [reason, n] of Object.entries(reasons)) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent =
        n0(n) + (n === 1 ? " edificação: " : " edificações: ") + reason + ". " + (actions[reason] || "");
      box.append(p);
    }
    buildingActions.clear();
    const inspectBuilding = [], buildingMarkers = [];
    r.buildings.forEach((b, i) => {
      // casas menores e um pouco transparentes, para a mancha azul aparecer por baixo delas
      const l = L.circleMarker([b.p[1], b.p[0]], {
        renderer: r.buildings.length > 10000 ? denseRenderer : undefined,
        radius: 3.5,
        weight: 1,
        color:
          b.demandStatus==="indeterminate" ? "#6b21a8" : !b.required ? "#87958e" : b.destination == null
            ? "#b91c1c"
            : b.crossesFlood
              ? "#5c4300"
              : "#126b47",
        fillColor:
          b.crossesFlood && b.destination != null ? "#ffd60a" : undefined,
        fillOpacity: 0.6,
      });
      buildingMarkers.push(l);
      if (b.required || b.demandStatus==="indeterminate") l.addTo(resultLayer);
      const showBuilding = () => {
        routeLayer.clearLayers();
        if (!b.required) l.addTo(routeLayer);
        const pts = E.route(r, i);
        if (pts.length)
          L.polyline(
            pts.map((p) => [p[1], p[0]]),
            { color: "#6c2a98", weight: 5 },
          ).addTo(routeLayer);
        l.bindPopup(
          popupText(
            "Edificação " +
              (b.id.trim() || "—") +
              " · " +
              b.people +
              " pessoas" +
              (b.estimated ? " (estimadas)" : "") +
              (r.scenarioSnapshot.layers.buildings.features[i].properties.estimated_footprint===true?" · Contorno estimado por imagens (VIDA v2, 2024)":"") +
              (!b.required && b.elevation !== null ? " · Cota estimada: " + b.elevation.toFixed(1) + " m" : "") +
              " · " +
              (b.destination == null
                ? b.demandStatus==="indeterminate" ? "Exposição indeterminada" : !b.required ? "Fora da demanda deste cenário" : b.reason
                : "Ponto " +
                  (b.destination + 1) +
                  " (" +
                  nomeCurto(r.destinations[b.destination].name) +
                  ") · " +
                  (b.seconds / 60).toFixed(1) +
              " min" +
                  (b.elevation!==null && r.destinations[b.destination].elevation!==null?` · Cota da moradia: ${elevationText(b.elevation)} m · Cota do destino: ${elevationText(r.destinations[b.destination].elevation)} m · Desnível: ${elevationText(r.destinations[b.destination].elevation-b.elevation)} m`:"") +
                  (b.crossesFlood ? " · a rota passa pela mancha" : "") +
                  " · O caminho sai pela rua mais próxima da edificação" +
                  (b.options ? " · Comparação com os outros pontos (na escolha, cada minuto na água conta como três)" +
                    b.options.map((x) => " · Ponto " + (x.destination + 1) + (x.destination === b.destination ? " (este)" : "") +
                      ": " + (x.seconds / 60).toFixed(1) + " min, " + Math.round(x.wetMeters) + " m na mancha").join("") : "")) +
              " · Posição na base: " + (i+1),
          ),
        ).openPopup();
      };
      l.on("click",showBuilding);
      buildingActions.set(state.layers.buildings.features[i],showBuilding);
      inspectBuilding.push(() => {
        map.setView([b.p[1], b.p[0]], Math.max(map.getZoom(), 16), { animate: false });
        showBuilding();
      });
    });
    appendInspector(inspectBuilding,buildingMarkers);
    $("csv").disabled = $("routes").disabled = false;
    // o que fazer com o resultado, sem abrir as opções avançadas
    const acoes = el("div", "acoes"),
      botao = (txt, fn) => {
        const b = el("button", "", txt);
        b.type = "button";
        b.onclick = fn;
        acoes.append(b);
        return b;
      };
    botao("Imprimir ou salvar em PDF", () => {
      // o fundo do mapa no novo tamanho leva um instante; sem internet, imprime assim mesmo
      preparaImpressao();
      const inicio = Date.now(), espera = () => {
        if (fundo.isLoading() && Date.now() - inicio < 5000) return setTimeout(espera, 150);
        imprimiu = false;
        print();
        // Navegador dentro de outro aplicativo costuma não imprimir nem avisar que terminou: sem isto, o mapa ficava largo demais na tela.
        for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, desfazImpressao, { capture: true, once: true });
        setTimeout(() => {
          if (imprimiu || !antesDeImprimir) return;
          desfazImpressao();
          status("Se a janela de impressão não abriu, abra esta página no Chrome, no Firefox ou no Safari e imprima por lá.");
        }, 2000);
      };
      setTimeout(espera, 300);
    });
    botao("Baixar pontos de encontro (CSV)", () => {
      try { baixaPontos(requireResult()); } catch (e) { status(e.message, true); }
    });
    botao("Baixar planilha por edificação", () => $("csv").click());
    botao("Baixar rotas (GeoJSON)", () => $("routes").click());
    botao("Baixar cenário completo", () => {
      try { download(JSON.stringify(scenarioPackage(requireResult())),"cenario_municipal_completo.json"); }
      catch(e){status(e.message,true);}
    });
    const link = linkDoCenario(r);
    if (link) {
      const campo = el("input", "link");
      campo.readOnly = true;
      campo.value = link;
      campo.setAttribute("aria-label", "Link de simulação automática com bases atuais");
      const copia = botao("Copiar link da simulação automática", async () => {
        campo.hidden = false;
        campo.select();
        try {
          await navigator.clipboard.writeText(link);
          copia.textContent = I.tr("Link copiado", LANG);
        } catch (e) {
          copia.textContent = I.tr("Copie o link abaixo", LANG);
        }
      });
      campo.hidden = true;
      acoes.append(campo);
    }
    box.append(
      el(
        "p",
        "muted",
        link
          ? "O link refaz a simulação automática com as bases e o modelo disponíveis ao abrir. Para preservar todos os insumos e parâmetros desta execução, baixe o cenário completo."
          : "Para compartilhar este cenário com suas camadas, bloqueios e parâmetros, baixe o cenário completo. Os arquivos ficam no seu dispositivo.",
      ),
      acoes,
    );
    I.aplica([box], LANG);
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  $("save").onclick = () => {
    if (!validFields()) return;
    download(
      JSON.stringify(
        {
          schema: "previne-municipal-v1",
          savedAt: new Date().toISOString(),
          options: options(),
          layers: state.layers,
          sources: state.sources,
          downloadAreas: state.downloadAreas,
          generatedFloodArea: state.generatedFloodArea,
          handConfiguration: state.handConfiguration,
          handStale: handIsStale(),
          watercourses: riosParaSalvar(),
          terrain: state.terrain,
          terrainReference: state.terrain
            ? {
                source: state.terrain.source,
                bbox: state.terrain.bbox,
                note: "Grade materializada incluída neste arquivo. Reimporte o GeoTIFF somente para obter outro recorte.",
              }
            : state.pendingTerrainFile
              ? { source: state.pendingTerrainFile.name, bbox: state.pendingTerrainMetadata?.bbox,
                  note: "MDT selecionado sem recorte materializado. Reimporte o arquivo e defina a área de interesse." }
              : null,
        },
        null,
        2,
      ),
      "predefinicoes_municipais.json",
    );
  };
  $("load").onchange = (e) =>
    busy($("calculate"), async () => {
      try {
        if (!e.target.files[0]) return;
        // Cancel older asynchronous work without clearing the active scenario.
        // Nothing from the candidate file is committed until validation ends.
        cancelPlaceSearch();
        const revision = ++state.revision;
        // Reading a candidate cancels older asynchronous work, but does not
        // change the active inputs. Keep all exports of that result usable;
        // successful replacement or an actual edit still invalidates them.
        if (state.snapshot) state.snapshot.revision = revision;
        const data = await fileJSON(e.target.files[0]);
        assertRevision(revision);
        const candidate = validatedScenario(data), { layers, terrain } = candidate;
        clearEditingDrafts();
        for (const [id, value] of Object.entries(candidate.options)) {
          if ($(id).type === "checkbox") $(id).checked = value;
          else $(id).value = value;
        }
        $("autoLevel").value = $("handLevel").value;
        state.layers = layers;
        state.sources = candidate.sources;
        state.areaKey = JSON.stringify(layers.aoi || null);
        state.downloadAreas = candidate.downloadAreas;
        state.generatedFloodArea = candidate.generatedFloodArea;
        if (candidate.rios || !(state.rios && boxCoversArea(state.rios.caixa))) state.rios = candidate.rios;
        clearPendingTerrain();
        state.terrain = terrain;
        forgetHand();
        if (layers.flood && ($("floodType").value === "hand" || isHandLayer(layers.flood))) {
          if (candidate.handConfiguration) rememberHand(candidate.handConfiguration);
          state.handDirty = candidate.handStale || !candidate.handConfiguration;
        }
        updateTerrain();
        invalidate();
        render();
        fit();
        status(
          (terrain ? "Predefinições reabertas com terreno. Recalcule o cenário." : "Predefinições reabertas. Recalcule o cenário; reimporte o terreno para verificar as cotas ou gerar outro HAND.")
            + (!state.rios && /^OpenStreetMap/.test(state.sources.roads || "") ? " Este arquivo foi salvo sem os rios do mapa: a ligação das casas às ruas pode atravessar um rio. Para evitar isso, baixe de novo as ruas e edificações." : ""),
        );
      } finally {
        e.target.value = "";
      }
    });
  $("reset").onclick = () => {
    if (
      Object.keys(state.layers).length &&
      !confirm(I.tr("Limpar o cenário atual? Baixe as predefinições antes se quiser preservá-las.", LANG))
    )
      return;
    state.layers = {};
    state.sources = {};
    state.downloadAreas = {};
    state.generatedFloodArea = null;
    state.terrain = null;
    state.rios = null;
    clearPendingTerrain();
    forgetHand();
    restoreDefaults();
    clearEditingDrafts();
    $("placeQuery").value = "";
    nomeAuto = "";
    invalidate();
    render();
    updateTerrain();
    map.setView([-14, -53], 4);
    status("Novo cenário municipal.");
  };
  $("downloadArea").onclick = () =>
    state.layers.aoi
      ? download(
          JSON.stringify(state.layers.aoi),
          "area_interesse.geojson",
          "application/geo+json",
        )
      : status("Desenhe ou importe a área de interesse.", true);
  function requireResult() {
    if (!state.result)
      throw Error("Calcule o cenário atual antes de exportar.");
    return state.result;
  }
  // Planilha que abre direto no Excel: em português e espanhol, colunas com ";" e números com vírgula; em inglês, "," e ponto.
  // Com o ponto, o Excel do Brasil lia 5.10 como texto ou data. Os textos têm proteção contra fórmulas.
  const planilha = (rows) => {
    const ingles = LANG === "en", numero = (v) => (ingles ? String(v) : String(v).replace(".", ","));
    return "\ufeff" + rows.map((r) => r.map((v) => '"' +
      (typeof v === "number" && Number.isFinite(v) ? numero(v) : String(v).replace(/^[=+@\t\r\n-]|^\s+[=+@-]/u, "'$&"))
        .replace(/"/g, '""') + '"').join(ingles ? "," : ";")).join("\r\n");
  };
  // um ponto de encontro por linha, para levar à reunião ou abrir no celular das equipes
  function baixaPontos(r) {
    const k = LANG === "en" ? 1 : LANG === "es" ? 2 : 0,
      cab = [["numero", "number", "numero"], ["nome", "name", "nombre"], ["latitude", "latitude", "latitud"],
        ["longitude", "longitude", "longitud"], ["pessoas", "people", "personas"], ["capacidade", "capacity", "capacidad"],
        ["cota_m", "elevation_m", "cota_m"], ["desnivel_minimo_m", "min_elevation_gain_m", "desnivel_minimo_m"],
        ["caminhada_media_min", "mean_walk_min", "caminata_media_min"], ["caminhada_maior_min", "longest_walk_min", "caminata_mayor_min"],
        ["ligado_a_rede_principal", "connected_to_main_network", "conectado_a_la_red_principal"]].map((c) => c[k]),
      dec = (v, n = 1) => (Number.isFinite(v) ? Number(v.toFixed(n)) : ""),
      sim = [["sim", "nao"], ["yes", "no"], ["si", "no"]][k],
      rows = [cab, ...r.destinations.map((d, i) => {
        const info = destinationInfo(r, i, true);
        return [i + 1, info.nome, dec(d.p[1], 6), dec(d.p[0], 6), d.used, d.capacity ?? "",
          d.elevation === null ? "" : dec(d.elevation), dec(d.originElevation?.minGain),
          d.walking?.people ? dec(d.walking.meanSeconds / 60) : "", d.walking?.people ? dec(d.walking.maxSeconds / 60) : "",
          d.network?.connectedToMain === false ? sim[1] : sim[0]];
      })];
    download(planilha(rows), ["pontos_de_encontro.csv", "meeting_points.csv", "puntos_de_encuentro.csv"][k], "text/csv;charset=utf-8");
  }
  $("csv").onclick = () => {
    try {
      const r = requireResult(),
        used=r.scenarioSnapshot,
        casas = (v, n) => Number(v.toFixed(n)),
        rows = [
          [
            "edificacao",
            "pessoas",
            "populacao_estimada",
            "destino",
            "tempo_min",
            "situacao",
            "capacidade_destino",
            "municipio",
            "mancha",
            "referencia",
            "vias_inundadas_excluidas",
            "passa_pela_mancha",
            "ocupacao_destino",
            "ocupacao_presumida_zero",
            "cota_origem_m",
            "cota_destino_m",
            "desnivel_m",
            "fonte_cotas",
            "cenario_parcial",
            "criterio_escolha",
            "quantidade_pontos",
            "tempo_medio_min",
            "tempo_90_porcento_min",
            "maior_tempo_min",
            "media_destino_min",
            "maior_tempo_destino_min",
            "menor_cota_moradias_destino_m",
            "maior_cota_moradias_destino_m",
            "menor_desnivel_destino_m",
            "destino_ligado_rede_principal",
            "origem_destino",
            "demanda_status",
            "classe_inundacao_origem",
            "rota_cobertura_desconhecida",
            "reentra_mancha",
            "extensao_mancha_m",
            "pessoas_indeterminadas",
            "edificacoes_indeterminadas",
            "edificacao_intersecta_mancha",
            "classe_exposicao_edificacao",
            "ponto_numero", "ponto_id", "ponto_nome", "latitude_calculo", "longitude_calculo", "ponto_latitude", "ponto_longitude",
            "edificacao_indice", "edificacao_id",
            "contorno_estimado", "fonte_contorno",
          ],
        ];
      for (const [i,b] of r.buildings.entries()) {
        const d = r.destinations[b.destination], point = destinationInfo(r,b.destination,true);
        rows.push([
          b.id,
          b.people,
          b.estimated ? "sim" : "nao",
          d?.name || "",
          b.seconds == null ? "" : casas(b.seconds / 60, 2),
          b.demandStatus==="indeterminate"?"exposicao_indeterminada":b.required ? (d ? "atendida" : b.reason) : "fora_do_escopo",
          d?.capacity ?? "nao_informada",
          used.options.municipality,
          used.options.floodType,
          used.options.floodEvent,
          used.options.excludeFlood,
          !!b.crossesFlood,
          d?.occupancy ?? "nao_informada",
          d ? d.occupancy === null : "",
          b.elevation ?? "nao_verificada",
          d?.elevation ?? "nao_verificada",
          d?.elevation != null && b.elevation !== null ? casas(d.elevation-b.elevation, 1) : "",
          r.terrainSource || "nao_informada",
          !!r.summary.floodCoveragePartial,
          r.summary.objective,
          r.destinations.length,
          r.summary.meanWalkSeconds == null ? "" : casas(r.summary.meanWalkSeconds/60, 2),
          r.summary.p90WalkSeconds == null ? "" : casas(r.summary.p90WalkSeconds/60, 2),
          r.summary.maxWalkSeconds == null ? "" : casas(r.summary.maxWalkSeconds/60, 2),
          d?.walking?.meanSeconds == null ? "" : casas(d.walking.meanSeconds/60, 2),
          d?.walking?.maxSeconds == null ? "" : casas(d.walking.maxSeconds/60, 2),
          d?.originElevation.min ?? "",
          d?.originElevation.max ?? "",
          d?.originElevation.minGain ?? "",
          d?.network.connectedToMain ?? "",
          d?.origin ?? "",
          b.demandStatus,
          b.floodClass,
          b.routeUnknown===null?"sem_rota":b.routeUnknown,
          !!b.reentersFlood,
          b.destination==null?"":b.wetMeters,
          r.summary.indeterminatePeople||0,
          r.summary.indeterminateBuildings||0,
          !!b.floodIntersects,
          b.exposureClass,
          point?.numero ?? "", point?.id ?? "", point?.nome ?? "", b.p[1], b.p[0], point?.latitude ?? "", point?.longitude ?? "",
          i+1, buildingReference(i).edificacao_id,
          used.layers.buildings.features[i].properties.estimated_footprint===true,
          used.layers.buildings.features[i].properties.source||used.sources.buildings||"nao_informada",
        ]);
      }
      const csv = planilha(rows);
      download(csv, "relatorio_municipal.csv", "text/csv;charset=utf-8");
    } catch (e) {
      status(e.message, true);
    }
  };
  $("routes").onclick = () => {
    try {
      const r = requireResult(),
        features = [];
      r.buildings.forEach((b, i) => {
        const coordinates = E.route(r, i), reference = buildingReference(i);
        if (coordinates.length)
          features.push({
            type: "Feature",
            id: reference.edificacao_id,
            properties: {
              edificacao: b.id,
              ...reference,
              pessoas: b.people,
              estimada: b.estimated,
              contorno_estimado:r.scenarioSnapshot.layers.buildings.features[i].properties.estimated_footprint===true,
              fonte_contorno:r.scenarioSnapshot.layers.buildings.features[i].properties.source||r.scenarioSnapshot.sources.buildings||null,
              destino: r.destinations[b.destination].name,
              ponto_numero: b.destination+1, ponto_id: destinationInfo(r,b.destination).id,
              ponto_nome: destinationInfo(r,b.destination,true).nome,
              ponto_latitude: r.destinations[b.destination].p[1], ponto_longitude: r.destinations[b.destination].p[0],
              latitude_calculo:b.p[1],longitude_calculo:b.p[0],
              tempo_min: b.seconds / 60,
              passa_pela_mancha: !!b.crossesFlood,
              intersecta_mancha: !!b.intersectsFlood,
              reentra_mancha: !!b.reentersFlood,
              extensao_mancha_m: b.wetMeters,
              rota_cobertura_desconhecida: b.routeUnknown,
              demanda_status: b.demandStatus,
              classe_inundacao_origem: b.floodClass,
              edificacao_intersecta_mancha: !!b.floodIntersects,
              classe_exposicao_edificacao: b.exposureClass,
              cota_origem_m: b.elevation,
              cota_destino_m: r.destinations[b.destination].elevation,
              desnivel_m: b.elevation !== null && r.destinations[b.destination].elevation !== null ? r.destinations[b.destination].elevation-b.elevation : null,
            },
            geometry: { type: "LineString", coordinates },
          });
      });
      download(
        JSON.stringify({
          type: "FeatureCollection",
          metadata: { options: r.scenarioSnapshot.options, sources: r.scenarioSnapshot.sources,
            elevationSource: r.terrainSource, summary: r.summary, alternatives: r.alternatives,
            pontos:r.destinations.map((_,i)=>destinationInfo(r,i,true)),
            referencia_pontos:"ponto_id/ponto_numero correspondem aos marcadores e à tabela desta execução. Recalcular pode renumerar. destino preserva o nome original; ponto_nome contém o nome exibido.",
            referencia_edificacoes:BUILDING_REFERENCE_NOTE,
            cenario_parcial: !!r.summary.floodCoveragePartial,
            floodMetadata:r.scenarioSnapshot.floodMetadata,
            floodCoverage:r.scenarioSnapshot.layers.flood?.coverage||null,
            semantica_mancha:"passa_pela_mancha/intersecta_mancha: qualquer interseção; reentra_mancha: entrada após sair; extensao_mancha_m: extensão geométrica total, incluindo acessos" },
          features,
        }),
        "rotas_municipais.geojson",
        "application/geo+json",
      );
    } catch (e) {
      status(e.message, true);
    }
  };
  $("example").onclick = () =>
    busy($("example"), async () => {
      if (
        Object.keys(state.layers).length &&
        !confirm(I.tr("Substituir o cenário atual pelo exemplo?", LANG))
      )
        return;
      invalidate();
      const revision = state.revision;
      const response = await fetch(
        "assets/data/rota_fuga/santa_tereza_pontos_encontro_hand.json",
      );
      if (!response.ok) throw Error("Exemplo indisponível.");
      const d = await response.json(),
        idx = Object.fromEntries(d.casas_campos.map((k, i) => [k, i]));
      assertRevision(revision);
      restoreDefaults();
      clearEditingDrafts();
      state.downloadAreas = {};
      state.generatedFloodArea = null;
      forgetHand();
      clearPendingTerrain();
      state.layers = {
        roads: fc(
          d.arestas.map(([a, b]) => ({
            type: "Feature",
            properties: { highway: "sem_classificacao" },
            geometry: {
              type: "LineString",
              coordinates: [d.nos[a], d.nos[b]].map((p) => [p[1], p[0]]),
            },
          })),
        ),
        buildings: fc(
          d.casas.map((b, i) => ({
            type: "Feature",
            id: i + 1,
            properties: {},
            geometry: { type: "Point", coordinates: [b[idx.lon], b[idx.lat]] },
          })),
        ),
        flood: fc([
          {
            type: "Feature",
            properties: {},
            geometry:
              d.mancha.type === "Feature" ? d.mancha.geometry : d.mancha,
          },
        ]),
        destinations: fc(
          d.plano.oficiais.map((p) => ({
            type: "Feature",
            properties: {
              nome: p.nome,
              tipo: "ponto_de_encontro",
              capacidade: null,
            },
            geometry: { type: "Point", coordinates: [p.lon, p.lat] },
          })),
        ),
      };
      state.sources = {
        roads: "OpenStreetMap · exemplo do projeto",
        buildings:
          "Base do estudo de Santa Tereza; revisar cadastro e população",
        flood: d.fonte_mancha,
        destinations: "Plano de Contingência · verificar cadastro vigente",
      };
      $("municipality").value = "Santa Tereza · exemplo provisório";
      $("floodType").value = "modelada";
      $("floodEvent").value =
        "set/2023 · HAND do projeto; contornos em revisão no Arroio Marrecão";
      $("margin").value = 100;
      $("mode").value = "misto";
      state.terrain = null;
      updateTerrain();
      invalidate();
      render();
      fit();
      status(
        "Exemplo carregado: Santa Tereza, com uma mancha de inundação simulada (não é a cheia observada). Agora toque em Calcular.",
      );
    });
  function areaBox() {
    if (!state.layers.aoi?.features.length)
      throw Error(
        "Defina a área de interesse primeiro: procure o lugar na etapa 1 e toque em “Usar esta parte do mapa”.",
      );
    return validaArea(state.layers.aoi);
  }
  // área de interesse ou, sem ela (bases importadas, exemplo), a extensão das ruas
  function caixaTrabalho() {
    if (state.layers.aoi?.features.length) return areaBox();
    if (!state.layers.roads?.features.length) return areaBox();
    const b = L.geoJSON(state.layers.roads).getBounds();
    return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  }
  function updateTerrain() {
    const t = state.terrain,
      spacing = t && terrainCovers(t) ? (() => {
        const [w,s,e,n] = t.bbox, lat=(s+n)/2, lon=(w+e)/2,
          fmt = v=>v.toLocaleString(LOC(),{maximumFractionDigits:1});
        return ` Espaçamento da grade: cerca de ${fmt(E.distance([w,lat],[e,lat])/t.width)} × ${fmt(E.distance([lon,s],[lon,n])/t.height)} m.`;
      })() : "";
    $("terrainInfo").textContent = I.tr(state.terrain
      ? !terrainCovers(state.terrain)
        ? "Terreno fora da área atual. Busque outro relevo ou importe um GeoTIFF que cubra a área."
        : `${state.terrain.source}${state.terrain.fileBytes ? " · arquivo " + (state.terrain.fileBytes / 1048576).toLocaleString(LOC(), { maximumFractionDigits: 1 }) + " MB" : ""} · ${state.terrain.width} × ${state.terrain.height} pontos sobre a área (com folga em volta).${spacing}${notaCota(state.terrain)}`
      : state.pendingTerrainFile
        ? `${state.pendingTerrainFile.name} · MDT selecionado. Defina uma área de interesse e calcule para ler o recorte na resolução original.`
        : "Nenhum terreno carregado.", LANG);
    renderTerrain();
  }
  function renderTerrain() {
    if(terrainOverlay){terrainOverlay.remove();terrainOverlay=null;}
    if(terrainLegend){terrainLegend.remove();terrainLegend=null;}
    const t=state.terrain,enabled=!!t && terrainCovers(t);
    $("showTerrain").disabled=!enabled;
    if(!enabled || !$("showTerrain").checked)return;
    // Escala de 1% a 99% das cotas: no litoral, o fundo do mar (centenas de metros abaixo de
    // zero) achatava as cores da terra firme.
    const amostra=[],passo=Math.max(1,Math.floor(t.values.length/200000));
    for(let k=0;k<t.values.length;k+=passo)if(Number.isFinite(t.values[k]))amostra.push(t.values[k]);
    if(!amostra.length)return;
    amostra.sort((x,y)=>x-y);
    const low=amostra[Math.floor((amostra.length-1)*.01)],high=amostra[Math.ceil((amostra.length-1)*.99)];
    const canvas=document.createElement("canvas");
    canvas.width=Math.min(512,t.width);canvas.height=Math.min(512,t.height);
    const context=canvas.getContext("2d"),pixels=context.createImageData(canvas.width,canvas.height);
    const [w,s,e,n]=t.bbox,
      mercator = lat => Math.log(Math.tan(Math.PI/4 + Math.max(-85.05112878, Math.min(85.05112878, lat))*Math.PI/360)),
      northY = mercator(n), southY = mercator(s);
    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
      // Leaflet stretches an image in Web Mercator; sample the geographic grid
      // at the inverse-Mercator latitude of each displayed image row.
      const latitude=(2*Math.atan(Math.exp(northY+(southY-northY)*(y+.5)/canvas.height))-Math.PI/2)*180/Math.PI,
        longitude=w+(e-w)*(x+.5)/canvas.width,
        v=E.elevationAt(t,[longitude,latitude]);
      if(!Number.isFinite(v))continue;
      const f=high>low?Math.min(1,Math.max(0,(v-low)/(high-low))):0,i=(y*canvas.width+x)*4;
      pixels.data[i]=Math.round(250-168*f);pixels.data[i+1]=Math.round(243-201*f);pixels.data[i+2]=Math.round(189-79*f);pixels.data[i+3]=255;
    }
    context.putImageData(pixels,0,0);
    terrainOverlay=L.imageOverlay(canvas.toDataURL(),[[s,w],[n,e]],{pane:"terrainPane",opacity:.35,interactive:false,className:"terrain-overlay"}).addTo(map);
    terrainLegend=L.control({position:"topleft"});
    terrainLegend.onAdd=()=>{
      const box=L.DomUtil.create("div","terrain-legend");
      const title=document.createElement("div"),bar=document.createElement("div"),range=document.createElement("div");
      title.textContent=I.tr("Cotas do terreno (m)",LANG);bar.className="terrain-ramp";
      range.textContent=Math.round(low).toLocaleString(LOC())+" — "+Math.round(high).toLocaleString(LOC());
      box.append(title,bar,range);box.title=I.tr("Claro: menor cota; escuro: maior cota. Cotas estimadas pelo modelo.",LANG);
      L.DomEvent.disableClickPropagation(box);return box;
    };
    terrainLegend.addTo(map);
  }
  $("showTerrain").onchange=renderTerrain;
  function terrainCovers(t) {
    if (!t || !t.values || !t.width || !t.height) return false;
    if (!state.layers.aoi?.features.length) return true;
    const a = areaBox();
    return a[0] >= t.bbox[0] && a[1] >= t.bbox[1] && a[2] <= t.bbox[2] && a[3] <= t.bbox[3];
  }
  // Vários quadros: cada um é decidido antes de juntar, porque um pode dizer a unidade e o outro não. O quadro em que a comparação
  // não deixa claro segue os outros sem unidade do mesmo envio, se eles concordam.
  async function resolveUnidades(ts) {
    const us = await Promise.all(ts.map((t) => t.semUnidade && !t.deferred ? O.unidadePelaRegiao(t, quadro).catch(() => null) : "dita")), achadas = [...new Set(us.filter((u) => u && u !== "dita"))];
    return ts.map((t, i) => {
      if (us[i] === "dita") return t;
      const u = us[i] || (achadas.length === 1 ? achadas[0] : null), { semUnidade, ...r } = t;
      if (u !== "pes") return { ...r, cotas: u ? undefined : "sem unidade" };
      const { scale, offset } = r.sourceElevationTransform, pe = 0.3048;
      return { ...r, values: r.values.map((v) => v * pe), cotas: "pes", sourceElevationTransform: { ...r.sourceElevationTransform, scale: scale * pe, offset: offset * pe } };
    });
  }
  const notaCota = (t) => t?.cotas === "pes" ? " O arquivo não diz a unidade das alturas. Comparadas com o relevo aberto da região, elas estão em pés, e a página converteu para metros."
    : t?.cotas ? " O mapa está em pés e o arquivo não diz a unidade das alturas. A página leu as alturas em metros. Se elas estiverem em pés, converta no QGIS antes de usar." : "";
  // wide: caixa maior que se quer junto, se o arquivo tiver. A mancha precisa da volta: um rio que passa
  // logo fora da área inunda dentro dela, e sem ele parte da área ficava sem avaliação.
  // varios: um dos quadros lado a lado; o que só encosta na área, ou não tem cota nela, volta null
  async function readTerrain(tiff, bbox, wide = null, varios = false) {
    const semLeitura = (e) => { throw O.semTecnico(e, true); },
      im = await tiff.getImage().catch(semLeitura),
      keys = im.getGeoKeys();
    const ref = O.referenciaRaster(keys);
    if (!ref) throw Error("A página não converte a referência de coordenadas deste relevo. No QGIS, use Raster, Projeções, Reprojetar, escolha EPSG:4326 e envie o arquivo novo.");
    // relevo em UTM: o recorte é feito em metros e o resultado, passado para graus no fim
    const noArquivo = caixa => ref.ida ? O.envolve(caixa, ref.ida) : caixa;
    // pés viram metros junto com a escala da banda; outra unidade é recusada
    const cota = O.unidadeDaCota(keys);
    if (!cota)
      throw Error("O GeoTIFF declara uma unidade vertical diferente de metros. Converta as cotas para metros antes de importar.");
    const directory = im.getFileDirectory();
    // The importer has no band selector. Colour channels/palette indices and
    // a silently selected band of a multiband image are not elevation data.
    if ((directory.SamplesPerPixel ?? 1) !== 1 ||
      ![0, 1].includes(directory.PhotometricInterpretation ?? 1))
      throw Error("Use um GeoTIFF com uma única banda de elevação em metros. Imagens coloridas ou com paleta não são MDT; em arquivos com várias bandas, exporte somente a banda de cotas.");
    const matrix = directory.ModelTransformation,
      invalidBand = () => Error("Metadados de escala e deslocamento inválidos no GeoTIFF. Use valores finitos e cotas resultantes em metros.");
    let band;
    try {
      band = typeof im.getGDALMetadata === "function" ? im.getGDALMetadata(0) || {} : {};
      // GDAL may give a band role a custom item name. Prefer the declared
      // role over an ordinary metadata key with a similar name.
      if (typeof directory.GDAL_METADATA === "string" && typeof DOMParser !== "undefined") {
        const xml = new DOMParser().parseFromString(directory.GDAL_METADATA.replace(/\0+$/, ""), "text/xml"), roles = {};
        if (xml.getElementsByTagName("parsererror").length) throw invalidBand();
        band = {...band};
        for (const item of xml.getElementsByTagName("Item")) {
          if (item.getAttribute("sample") !== "0") continue;
          const role = (item.getAttribute("role") || "").trim().toUpperCase(), name = item.getAttribute("name");
          if (role && ["SCALE","OFFSET","UNITTYPE"].includes(name)) delete band[name];
          if (!["SCALE","OFFSET","UNITTYPE"].includes(role)) continue;
          const value = item.textContent.trim();
          if (Object.hasOwn(roles,role) && roles[role] !== value) throw invalidBand();
          roles[role] = value;
        }
        band = {...band,...roles};
      }
    } catch (_) { throw invalidBand(); }
    const coefficient = (key, fallback) => {
      const value = band[key];
      if (value == null) return fallback;
      if (!["number","string"].includes(typeof value) || typeof value === "string" && !value.trim() || !Number.isFinite(Number(value)))
        throw invalidBand();
      return Number(value);
    }, bandUnit = String(band.UNITTYPE || "").trim().toLowerCase(), emMetros = ["m","meter","meters","metre","metres"].includes(bandUnit),
      unidade = O.peEmMetros(bandUnit) || cota, sampleScale = coefficient("SCALE",1)*unidade, sampleOffset = coefficient("OFFSET",0)*unidade;
    // as duas declarações do arquivo precisam dizer a mesma coisa
    if (bandUnit && (emMetros ? cota !== 1 : !O.peEmMetros(bandUnit) || O.cotaEmMetros(keys)))
      throw Error("A unidade vertical declarada na banda do GeoTIFF não é reconhecida como metro. Converta as cotas para metros antes de importar.");
    if (matrix && (matrix[1] !== 0 || matrix[4] !== 0 || !Number.isFinite(matrix[0]) || !matrix[0] ||
      !Number.isFinite(matrix[5]) || !matrix[5] ||
      matrix[12] !== 0 || matrix[13] !== 0 || matrix[15] !== 1))
      throw Error("GeoTIFF com rotação ou inclinação de grade não suportado. Reprojete para EPSG:4326 com norte para cima antes de importar.");
    const iw = im.getWidth(), ih = im.getHeight(), scale = directory.ModelPixelScale,
      tie = directory.ModelTiepoint,
      stepX = matrix ? matrix[0] : scale?.[0],
      stepY = matrix ? matrix[5] : scale && -scale[1],
      originX = matrix ? matrix[3] : tie && tie[3] - tie[0] * stepX,
      originY = matrix ? matrix[7] : tie && tie[4] - tie[1] * stepY;
    if (![stepX, stepY, originX, originY].every(Number.isFinite) || !stepX || !stepY)
      throw Error("Georreferenciamento do GeoTIFF inválido: confira escala, origem e orientação dos eixos.");
    const rawBox = [Math.min(originX, originX + iw * stepX), Math.min(originY, originY + ih * stepY),
        Math.max(originX, originX + iw * stepX), Math.max(originY, originY + ih * stepY)],
      dx = Math.abs(stepX), dy = Math.abs(stepY), flipX = stepX < 0, flipY = stepY > 0,
      point = keys.GTRasterTypeGeoKey === 2,
      // A Point tiepoint locates a sample, not a cell edge. The correction uses
      // signed steps, including reversed axes (GeoTIFF 1.1 requirement 10.5).
      // Internal rasters always use cell-edge bounds and centre samples.
      ib = point
        ? [rawBox[0] - stepX/2, rawBox[1] - stepY/2, rawBox[2] - stepX/2, rawBox[3] - stepY/2]
        : rawBox,
      b = bbox ? noArquivo(bbox) : ib,
      inter = [
        Math.max(b[0], ib[0]),
        Math.max(b[1], ib[1]),
        Math.min(b[2], ib[2]),
        Math.min(b[3], ib[3]),
      ];
    if (varios && (inter[0] >= inter[2] || inter[1] >= inter[3])) return null;
    if (inter[0] >= inter[2] || inter[1] >= inter[3])
      throw Error("Terreno não cobre a área de interesse.");
    // Keep a cell of interpolation support around a requested AOI. Read the
    // native image window directly: automatic overview selection or resizing
    // would change the elevations used by the destination filter.
    const halo = bbox ? 1 : 0,
      windowOf = ([w, s, e, n]) => [
        Math.max(0, Math.floor((w - ib[0]) / dx) - halo),
        Math.max(0, Math.floor((ib[3] - n) / dy) - halo),
        Math.min(iw, Math.ceil((e - ib[0]) / dx) + halo),
        Math.min(ih, Math.ceil((ib[3] - s) / dy) + halo),
      ];
    let window = windowOf(inter), alvo = bbox;
    // a volta que couber em 2 milhões de células; com resolução muito fina, uma volta menor ou nenhuma
    if (bbox && wide) for (const part of [1, 0.6, 0.3, 0.1]) {
      const volta = bbox.map((v, i) => v + (wide[i] - v) * part), maior = noArquivo(volta),
        larger = windowOf(inter.map((v, i) => i < 2 ? Math.max(ib[i], Math.min(v, maior[i])) : Math.min(ib[i], Math.max(v, maior[i]))));
      if ((larger[2] - larger[0]) * (larger[3] - larger[1]) <= 2000000) { window = larger; alvo = volta; break; }
    }
    const width = window[2] - window[0],
      height = window[3] - window[1],
      nodata = im.getGDALNoData();
    if (width * height > 4000000) {
      if (!bbox) return { deferred: true, emPes: unidade !== 1, originalWidth: iw, originalHeight: ih,
        bbox: ref.volta ? O.envolve(ib, ref.volta) : ib, rasterCRS: "EPSG:4326", rasterType: "PixelIsArea",
        sourceRasterType: point ? "PixelIsPoint" : "PixelIsArea", resampling: "none" };
      throw Error("O recorte excede 4 milhões de células na resolução original. Selecione uma área de interesse menor, ou prepare um GeoTIFF com resolução explicitamente adequada ao estudo. As cotas não foram reduzidas automaticamente.");
    }
    const blockPixels = directory.TileWidth && directory.TileLength
        ? directory.TileWidth * directory.TileLength
        : iw * Math.min(ih, directory.RowsPerStrip || ih),
      bits = Array.from(directory.BitsPerSample || [64]),
      blockBytes = blockPixels * (directory.PlanarConfiguration === 2
        ? bits[0] : bits.reduce((sum, bit) => sum + bit, 0)) / 8;
    // A small output window can still require decoding an entire huge strip.
    // Reject that layout before allocating the decoder's block buffer.
    if (blockBytes > 64 * 1024 * 1024)
      throw Error("O GeoTIFF tem blocos internos maiores que 64 MiB. Reorganize o arquivo em tiles ou faixas menores, preservando a resolução e as cotas, para ler este recorte com memória limitada.");
    const actual = [
      ib[0] + (window[0] / iw) * (ib[2] - ib[0]),
      ib[3] - (window[3] / ih) * (ib[3] - ib[1]),
      ib[0] + (window[2] / iw) * (ib[2] - ib[0]),
      ib[3] - (window[1] / ih) * (ib[3] - ib[1]),
    ];
    // The window above is in canonical west-to-east/north-to-south order.
    // Convert it to native indices before reading; only then normalize the
    // returned rows/columns. This preserves both native values and the halo.
    const nativeWindow = [flipX ? iw - window[2] : window[0], flipY ? ih - window[3] : window[1],
      flipX ? iw - window[0] : window[2], flipY ? ih - window[1] : window[3]];
    const rasters = await im.readRasters({
      window: nativeWindow,
      samples: [0],
    }).catch(semLeitura);
    const values = Array.from({ length: width * height }, (_, i) => {
      const x = i % width, y = Math.floor(i / width),
        v = rasters[0][(flipY ? height - 1 - y : y) * width + (flipX ? width - 1 - x : x)];
      // NoData is a raw sample value; applying an offset first would turn a
      // sentinel (or a missing sample with scale zero) into a false elevation.
      if (!Number.isFinite(v) || v === nodata) return NaN;
      const elevation = v * sampleScale + sampleOffset;
      if (!Number.isFinite(elevation)) throw invalidBand();
      return elevation;
    });
    if (varios && !values.some(Number.isFinite)) return null;
    if (!values.some(Number.isFinite))
      throw Error("O recorte do GeoTIFF está sem cotas válidas (NoData). Selecione outra área ou importe um MDT com cobertura válida.");
    const grade = { values, width, height, bbox: actual };
    return {
      originalWidth: iw,
      originalHeight: ih,
      ...(ref.ida ? { ...O.reprojetaGrade(grade, ref, alvo, varios ? 1.5 : .5), sourceFileCRS: ref.codigo ? "EPSG:" + ref.codigo : "declarada no arquivo" } : grade),
      rasterCRS: "EPSG:4326",
      rasterType: "PixelIsArea",
      sourceRasterType: point ? "PixelIsPoint" : "PixelIsArea",
      sourceAxisDirections: { x: flipX ? "west" : "east", y: flipY ? "north" : "south" },
      resampling: ref.ida ? "bilinear" : "none",
      sourceElevationTransform: {scale:sampleScale,offset:sampleOffset,unit:bandUnit || null,appliedToValues:true},
      emPes: unidade !== 1,
      // mapa em pés e nenhuma palavra sobre a unidade das alturas
      semUnidade: !!ref.um && ref.um !== 1 && unidade === 1 && !bandUnit && !O.cotaEmMetros(keys),
    };
  }
  // Relevo em pés na horizontal que não diz a unidade das alturas: lido como metro, a área que inunda sairia errada.
  async function materializePendingTerrain() {
    const file = state.pendingTerrainFile;
    if (!file) return;
    if (!state.layers.aoi?.features.length)
      throw Error("O MDT foi selecionado. Defina uma área de interesse antes de calcular o recorte na resolução original.");
    const revision = state.revision, operation = ++terrainReadOperation;
    status("Lendo o recorte do MDT selecionado na resolução original…");
    const tiff = await GeoTIFF.fromBlob(file);
    let t;
    try { t = await readTerrain(tiff, areaBox(), O.folga(areaBox())); if (file.cotaDita) t.semUnidade = false; [t] = await resolveUnidades([t]); }
    finally { await tiff.close(); }
    assertRevision(revision);
    if (operation !== terrainReadOperation) {
      const err = Error("Leitura de terreno substituída por uma operação mais recente.");
      err.code = "SCENARIO_CHANGED";
      throw err;
    }
    state.terrain = { ...t, source: file.name, fileBytes: file.size };
    state.pendingTerrainFile = null;
    state.pendingTerrainMetadata = null;
    updateTerrain();
    invalidate();
  }
  $("terrainFile").onchange = (e) =>
    busy($("generateHand"), async () => {
      try {
        const enviados = [...e.target.files], enviado = enviados.find((f) => !/\.(prj|hdr|sgrd)$/i.test(f.name)) || enviados[0];
        if (!enviado) return;
        if (!window.GeoTIFF) throw Error("Leitor GeoTIFF indisponível.");
        $("terrainFile").disabled = true;
        const revision = state.revision, operation = ++terrainReadOperation;
        status("Lendo o relevo por partes e preparando o recorte…");
        const naoTiff = () => Error("Este arquivo não é um relevo que a página consiga ler. Envie GeoTIFF (.tif), SRTM (.hgt), DTED (.dt2), ERDAS (.img) ou grade (.asc, .xyz, .grd, .bil ou .flt), solto ou em ZIP, com alturas em metros."),
          abre = (f) => GeoTIFF.fromBlob(f).catch(() => { throw naoTiff(); });
        const area = state.layers.aoi?.features.length ? areaBox() : null, folga = area && O.folga(area);
        const files = await O.arquivosDeRelevo(enviados, {
          escreve: CenarioTerreno.writeGeoTIFF, caixa: folga, area,
          quadro: async (f) => {
            let t; try {
              t = await GeoTIFF.fromBlob(f);
              const im = await t.getImage(), ref = O.referenciaRaster(im.getGeoKeys()), c = im.getBoundingBox();
              return ref?.volta ? O.envolve(c, ref.volta) : c;
            } catch (_) { return null; } finally { await t?.close(); }
          },
        });
        if (!files.length) throw naoTiff();
        let emPes = files.some(f => f.emPes);
        const le = async (f, ...r) => { const tiff = await abre(f); try { const t = await readTerrain(tiff, ...r); emPes ||= !!t?.emPes; if (t && f.cotaDita) t.semUnidade = false; return t; } finally { await tiff.close(); } };
        let t;
        if (files.length === 1) t = await le(files[0], area, folga);
        else {
          // quadros lado a lado: a mesma volta para todos, a maior que couber em 2 milhões de células
          let amostra = null;
          for (const f of files) if ((amostra = await le(f, area, null, true))) break;
          if (!amostra) throw Error("Terreno não cobre a área de interesse.");
          const dx = (amostra.bbox[2] - amostra.bbox[0]) / amostra.width, dy = (amostra.bbox[3] - amostra.bbox[1]) / amostra.height,
            volta = (p) => area.map((v, i) => v + (folga[i] - v) * p + [-2 * dx, -2 * dy, 2 * dx, 2 * dy][i]), alvo = volta([1, 0.6, 0.3, 0.1].find((p) => { const [w, s, e2, n] = volta(p); return (e2 - w) * (n - s) / dx / dy <= 2000000; }) || 0),
            partes = [];
          for (const f of files) { const q = await le(f, alvo, null, true); if (q) partes.push(q); }
          const certas = await resolveUnidades(partes);
          t = { ...certas[0], semUnidade: undefined, fora: undefined, ...O.juntaQuadros(certas, alvo), cotas: ["sem unidade", "pes"].find((c) => certas.some((q) => q.cotas === c)), quadros: certas.length };
        }
        if (!t.quadros) [t] = await resolveUnidades([t]);
        if (revision !== state.revision || operation !== terrainReadOperation)
          throw Error(
            "Cenário alterado durante a leitura do terreno. Importe novamente para usar o recorte atual.",
          );
        state.pendingTerrainFile = t.deferred ? files[0] : null;
        state.pendingTerrainMetadata = t.deferred ? t : null;
        state.terrain = t.deferred ? null : { ...t, source: enviado.name, fileBytes: enviados.reduce((n, f) => n + f.size, 0) };
        if (state.handConfiguration) state.handDirty = true;
        updateTerrain();
        invalidate();
        status((t.deferred
          ? "MDT selecionado sem reduzir a resolução. Defina uma área de interesse e calcule para ler o recorte."
          : t.quadros > 1 ? `Terreno carregado: ${t.quadros} quadros juntos. Revise a área e os parâmetros HAND.`
          : t.sourceFileCRS ? "Terreno carregado e convertido para latitude e longitude. Revise a área e os parâmetros HAND."
          : "Terreno carregado. Revise a área e os parâmetros HAND.") + (emPes ? " As alturas estavam em pés e foram convertidas para metros." : "") + notaCota(t));
      } finally {
        $("terrainFile").disabled = false;
        e.target.value = "";
      }
    });
  // Copernicus só responde pelo servidor local (scripts/servir_cenario.py): o site não consegue ler direto
  const copernicusLocal = async () => {
    const revision = state.revision,
      bbox = areaBox(),
      [w, s, e, n] = bbox;
    if (e - w > 2 || n - s > 2)
      throw Error("Selecione uma área de até 2° por 2°.");
    const tiles = [];
    for (let lat = Math.floor(s); lat < Math.ceil(n); lat++)
      for (let lon = Math.floor(w); lon < Math.ceil(e); lon++) {
        const name = `Copernicus_DSM_COG_10_${lat < 0 ? "S" : "N"}${String(Math.abs(lat)).padStart(2, "0")}_00_${lon < 0 ? "W" : "E"}${String(Math.abs(lon)).padStart(3, "0")}_00_DEM`;
        tiles.push(
          `https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`,
        );
      }
    if (tiles.length > 4)
      throw Error("A área cruza mais de quatro tiles. Reduza o recorte.");
    status("Obtendo recorte público Copernicus GLO-30…");
    const parts = [];
    for (const url of tiles) {
      const name = url.split("/").at(-1).replace(".tif", "");
      try {
        parts.push(
          await readTerrain(
            await GeoTIFF.fromUrl(
              "/api/copernicus?tile=" + encodeURIComponent(name),
            ),
            bbox,
          ),
        );
      } catch (proxyError) {
        try {
          parts.push(await readTerrain(await GeoTIFF.fromUrl(url), bbox));
        } catch (directError) {
          assertRevision(revision);
          const box = $("terrainInfo");
          box.replaceChildren(
            document.createTextNode(I.tr("Leitura online indisponível nesta hospedagem. Baixe os tiles abaixo e importe o GeoTIFF; o recorte pela área será aplicado automaticamente.", LANG) + " "),
          );
          for (const tile of tiles) {
            const a = document.createElement("a");
            a.href = tile;
            a.textContent = I.tr("Baixar", LANG) + " " + tile.split("/").at(-1);
            a.target = "_blank";
            a.rel = "noopener";
            box.append(document.createElement("br"), a);
          }
          throw Error(
            "Não foi possível acessar o terreno online. Use os links na seção de terreno para baixar e importar, ou o servidor municipal incluído.",
          );
        }
      }
    }
    assertRevision(revision);
    const width = 320,
      height = Math.max(
        3,
        Math.min(320, Math.round((320 * (n - s)) / (e - w))),
      ),
      values = [];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const lon = w + ((x + 0.5) / width) * (e - w),
          lat = n - ((y + 0.5) / height) * (n - s),
          p = parts.find(
            (p) =>
              lon >= p.bbox[0] &&
              lon <= p.bbox[2] &&
              lat >= p.bbox[1] &&
              lat <= p.bbox[3],
          );
        if (!p) {
          values.push(NaN);
          continue;
        }
        const xx = Math.min(
            p.width - 1,
            Math.floor(((lon - p.bbox[0]) / (p.bbox[2] - p.bbox[0])) * p.width),
          ),
          yy = Math.min(
            p.height - 1,
            Math.floor(
              ((p.bbox[3] - lat) / (p.bbox[3] - p.bbox[1])) * p.height,
            ),
          );
        values.push(p.values[yy * p.width + xx]);
      }
    state.terrain = {
      values,
      width,
      height,
      bbox,
      source: "Copernicus GLO-30 (DSM) · " + tiles.join(" "),
    };
    updateTerrain();
    invalidate();
    status(
      "Recorte Copernicus obtido. Valide a resolução e a drenagem antes de gerar HAND.",
    );
  };
  // relevo carregado direto na página (sem baixar nem importar arquivo), para qualquer lugar
  // Uma falha passageira num quadro só não pode derrubar o cálculo: tenta até mais duas vezes, com uma pausa.
  async function quadro(z, x, y) {
    for (let vez = 0; ; vez++) {
      try { return await umQuadro(z, x, y); }
      catch (err) {
        if (err.semResposta || vez === 2 || navigator.onLine === false) throw err;
        await new Promise((r) => setTimeout(r, vez ? 2000 : 600));
      }
    }
  }
  function umQuadro(z, x, y) {
    return new Promise((ok, falha) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      // quadro que não responde não pode deixar a página parada em "Buscando o relevo…"
      const prazo = setTimeout(() => {
        img.onload = img.onerror = null;
        img.src = "";
        falha(Object.assign(Error("quadro de relevo " + z + "/" + x + "/" + y + " sem resposta"), { semResposta: true }));
      }, 45000);
      img.onload = () => {
        clearTimeout(prazo);
        const c = document.createElement("canvas");
        c.width = c.height = 256;
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        ok(g.getImageData(0, 0, 256, 256).data);
      };
      img.onerror = () => {
        clearTimeout(prazo);
        falha(Error("quadro de relevo " + z + "/" + x + "/" + y));
      };
      img.src = `${O.RELEVO_URL}${z}/${x}/${y}.png`;
    });
  }
  function terrenoGeografico(g, mercatorValues) {
    const { width, height, bbox, z, f, Y0 } = g,
      values = new Array(width * height),
      [w,s,e,n] = bbox;
    // Tile rows are uniform in Web Mercator, whereas all consumers (sampling,
    // HAND and GeoTIFF export) require rows uniform in EPSG:4326 latitude.
    // Longitude is already uniform in both grids, so only rows need resampling.
    for (let y = 0; y < height; y++) {
      const lat = n - (y + .5) / height * (n - s),
        r = lat * Math.PI / 180,
        globalY = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * (256 * 2 ** z),
        row = Math.max(0, Math.min(height - 1, (globalY - Y0) / f - .5)),
        y0 = Math.floor(row), y1 = Math.min(height - 1, y0 + 1), t = row - y0;
      for (let x = 0; x < width; x++) {
        const a = mercatorValues[y0 * width + x], b = mercatorValues[y1 * width + x];
        values[y * width + x] = t === 0 ? a
          : Number.isFinite(a) && Number.isFinite(b) ? a * (1 - t) + b * t : NaN;
      }
    }
    return { values, width, height, bbox: [w,s,e,n], rasterCRS: "EPSG:4326",
      rasterType: "PixelIsArea", sourceCRS: "EPSG:3857", resampling: "bilinear",
      sourceZoom: z, sourceBlockSize: f };
  }
  async function relevoAutomatico(area) {
    const revision = state.revision,
      g = O.gradeRelevo(O.folga(area)),
      { width, height, bbox, f } = g,
      quadros = new Map(),
      pedidos = [];
    status("Buscando o relevo da área…");
    for (let y = g.y0; y <= g.y1; y++)
      for (let x = g.x0; x <= g.x1; x++)
        pedidos.push(
          quadro(g.z, x, y).then((d) => quadros.set(x + "/" + y, d)),
        );
    try {
      await Promise.all(pedidos);
    } catch (err) {
      assertRevision(revision);
      throw Error(
        "Não foi possível buscar o relevo agora. Verifique a internet e tente de novo, ou importe um GeoTIFF na etapa 1.",
      );
    }
    assertRevision(revision);
    // cada ponto da grade: um pixel do relevo, ou a média de um bloco fixo de f × f pixels
    const values = new Array(width * height),
      altura = (X, Y) => {
        const d = quadros.get(((X / 256) | 0) + "/" + ((Y / 256) | 0)),
          k = ((Y % 256) * 256 + (X % 256)) * 4;
        return O.amostraTerrarium(d[k], d[k + 1], d[k + 2], d[k + 3]);
      };
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        let soma = 0;
        for (let j = 0; j < f; j++)
          for (let i = 0; i < f; i++)
            soma += altura(g.X0 + x * f + i, g.Y0 + y * f + j);
        values[y * width + x] = soma / (f * f);
      }
    const terrain = terrenoGeografico(g, values);
    if (!terrain.values.some(Number.isFinite))
      throw Error("O relevo dessa área não contém cotas válidas. Importe um MDT do município ou escolha outra fonte de relevo.");
    // mesma precisão do arquivo salvo (32 bits): enviar o relevo de volta dá o mesmo resultado
    state.terrain = { ...terrain, values: Array.from(terrain.values, Math.fround), source: O.RELEVO_FONTE };
    updateTerrain();
    invalidate();
  }
  // rios mapeados na caixa do relevo; null se o OpenStreetMap não responder (o HAND segue só com o relevo)
  async function riosDoMapa(t) {
    // a grade do relevo vai até a borda do pixel seguinte: aceita uma diferença de poucas células
    const revision = state.revision,
      g = state.rios,
      [w, s, e, n] = t.bbox,
      d = 3 * Math.max((e - w) / t.width, (n - s) / t.height);
    let osm = null;
    // já vieram com as ruas, para a mesma caixa
    if (
      g?.elements &&
      g.caixa[0] <= w + d &&
      g.caixa[1] <= s + d &&
      g.caixa[2] >= e - d &&
      g.caixa[3] >= n - d
    )
      osm = g;
    else {
      status("Buscando os rios mapeados da área…");
      // sem os rios, a mancha sai só do relevo e piora bastante: espera até 45 s (com o servidor
      // lento, uma área de 9 km levou de 20 a 26 s; com 20 s de prazo, os rios nunca chegavam)
      osm = await overpass(O.consultaRios(t.bbox), 45, 45);
      // reserva: o servidor oficial, se a caixa do relevo couber em poucos ladrilhos
      if (!osm && O.ladrilhos(t.bbox).length <= 16) {
        status("Buscando os rios no servidor oficial do OpenStreetMap…");
        osm = await mapaOficial(t.bbox, (f, n) =>
          status(
            `Buscando os rios no servidor oficial do OpenStreetMap: parte ${f} de ${n}…`,
          ),
        ).catch(() => null);
        if (osm) osm = { elements: O.converte(osm).rios };
      }
      // guarda: gerar de novo com outro nível não pede os rios outra vez
      assertRevision(revision);
      if (osm) state.rios = { caixa: t.bbox, elements: osm.elements || [] };
    }
    if (osm) {
      const r = O.mascaraRios(osm, t.bbox, t.width, t.height);
      return r;
    }
    return null;
  }
  $("copernicus").onclick = () =>
    busy($("copernicus"), async () => {
      const area = areaBox();
      try {
        await relevoAutomatico(area);
      } catch (err) {
        if (err.code === "SCENARIO_CHANGED") throw err;
        // sem a fonte direta: tenta o servidor local do Copernicus, se houver
        try {
          await copernicusLocal();
          return;
        } catch (e2) {
          if (e2.code === "SCENARIO_CHANGED") throw e2;
          throw err;
        }
      }
      status(
        "Relevo carregado. Agora calcule o cenário ou ajuste os parâmetros HAND nas opções avançadas.",
      );
    });
  $("downloadTerrain").onclick = () => {
    try {
      const t = state.terrain;
      if (!t) throw Error("Carregue um terreno primeiro.");
      if (!terrainCovers(t)) throw Error("Terreno fora da área atual. Busque outro relevo ou importe um GeoTIFF que cubra a área.");
      const [w, s, e, n] = t.bbox;
      const data = CenarioTerreno.writeGeoTIFF(t);
      download(
        new Blob([data], { type: "image/tiff" }),
        "terreno_recortado.tif",
      );
    } catch (e) {
      status(e.message, true);
    }
  };
  $("generateHand").onclick = () =>
    busy($("generateHand"), async () => {
      if (!validFields()) return;
      await materializePendingTerrain();
      // sem relevo (ou relevo de outra área): busca sozinho, sem baixar nem importar arquivo
      const cobre = (t) => {
        if (!t) return false;
        const a = caixaTrabalho();
        return (
          a[0] >= t.bbox[0] &&
          a[1] >= t.bbox[1] &&
          a[2] <= t.bbox[2] &&
          a[3] <= t.bbox[3]
        );
      };
      if (!cobre(state.terrain)) await relevoAutomatico(caixaTrabalho());
      let t = state.terrain;
      if (!cobre(t))
        throw Error(
          "O terreno não cobre a área de interesse atual. Obtenha outro recorte.",
        );
      if (t.values.some((v) => !Number.isFinite(v))) t = O.aparaBorda(t, caixaTrabalho());
      const rev = state.revision,
        configuration = handParameters(),
        rios = await riosDoMapa(t),
        [w, s, e, n] = t.bbox,
        cellArea =
          ((E.distance([w, s], [e, s]) / t.width) *
            E.distance([w, s], [w, n])) /
          t.height;
      status("Condicionando terreno e calculando HAND experimental…");
      assertRevision(rev);
      // Assess the selected AOI, not merely the existence of a mapped river
      // somewhere in the larger terrain window (e.g. coastal Maputo).
      const hand = (limiteKm2) =>
        compute("hand", [
          t.values,
          t.width,
          t.height,
          cellArea,
          limiteKm2 * 1e6,
          configuration.level,
          t.bbox,
          rios ? rios.mascara : null,
        ]);
      const solicitado = configuration.drainArea;
      const selection = await CenarioTerreno.refineDrainage(async limit => {
        const result = await hand(limit);
        assertRevision(rev);
        return result;
      }, solicitado, CenarioTerreno.areaMask(t.width,t.height,t.bbox,state.layers.aoi), $("adaptDrainage").checked);
      const limite = selection.used, layer = selection.layer;
      if (rev !== state.revision)
        throw Error("Configuração alterada durante a geração. Gere novamente.");
      if (!layer.features.length)
        throw Error("O cenário não gerou área inundada. Revise os parâmetros.");
      $("drainArea").value = limite;
      state.layers.flood = layer;
      rememberHand({ level: configuration.level, drainArea: limite,
        requestedDrainArea: solicitado, drainageTrials: selection.trials });
      layer.metadata = { ...layer.metadata, handConfiguration: { ...state.handConfiguration } };
      state.generatedFloodArea = t.bbox.slice();
      state.sources.flood =
        t.source +
        (rios?.celulas ? " · rios do OpenStreetMap" : "") +
        " · HAND D8 experimental · área contribuinte " +
        limite +
        " km² · nível " +
        configuration.level +
        " m" + (limite !== solicitado ? ` · ajuste automático: ${solicitado} → ${limite} km²` : "");
      $("floodType").value = "hand";
      $("floodEvent").value =
        I.tr("HAND experimental; não calibrado com régua ou evento histórico", LANG);
      invalidate();
      render();
      status(
        "Mancha gerada pelo terreno" +
          (rios?.celulas
            ? ", a partir dos rios mapeados."
            : rios
              ? ". Nenhum rio mapeado encontrado: foi usada somente a drenagem do relevo."
              : ". Não foi possível ler os rios do OpenStreetMap: a drenagem saiu só do relevo dentro da área e pode falhar para rio que vem de fora.") +
          (limite !== solicitado ? ` O limiar de drenagem foi ajustado de ${solicitado} para ${limite} km²; o campo mostra o valor usado.` : "") +
          (textoSemDrenagem(layer) ? " " + textoSemDrenagem(layer) : "") +
          " Confira no mapa e ajuste a altura relativa à drenagem antes de calcular.",
      );
    });
  // tudo de uma vez: ruas e edificações, relevo e rios, mancha e cálculo
  async function etapaAuto(id,...args) {
    await $(id).onclick(...args);
    if ($("status").classList.contains("error"))
      throw Error($("status").textContent);
  }
  $("autoLevel").addEventListener("input", () => {
    $("handLevel").value = $("autoLevel").value;
    invalidate();
  });
  $("handLevel").addEventListener("input", () => {
    $("autoLevel").value = $("handLevel").value;
  });
  $("autoAll").onclick = () =>
    busy($("autoAll"), async () => {
      if (drawer?.enabled()) throw Error("Conclua ou cancele o desenho antes de calcular.");
      // sem área marcada (e sem bases importadas): usa a parte do mapa que está na tela
      if (!state.layers.aoi?.features.length && !state.layers.roads) {
        if (map.getZoom() < 11) {
          $("placeQuery").focus();
          throw Error(
            "Primeiro escreva o nome da cidade no passo 1 e toque em Procurar.",
          );
        }
        $("viewArea").click();
        if ($("status").classList.contains("error")) return;
      }
      if (!state.layers.roads) areaBox();
      if (!$("autoLevel").checkValidity() || $("autoLevel").value === "")
        throw Error("Informe a altura da água acima do rio, em metros.");
      $("handLevel").value = $("autoLevel").value;
      // bases que a pessoa já importou ficam como estão
      if (!state.layers.roads || !state.layers.buildings)
        await etapaAuto("osmDownload",true);
      else if($("globalBuildings").checked&&state.sources.buildings?.startsWith("OpenStreetMap (ODbL)")&&
        !/VIDA v2|Complemento global indisponível|Sem contornos globais/.test(state.sources.buildings))
        await etapaAuto("globalBuildingsDownload");
      if (!state.layers.flood || $("floodType").value === "hand")
        await etapaAuto("generateHand");
      await etapaAuto("calculate");
    });
  // textos fixos do fluxo principal no idioma escolhido
  const traduziveis = () => [
    document.querySelector("header"),
    document.querySelector(".guia"),
    $("avancado"),
    document.querySelector(".map-note"),
    $("viewAreaMap"),
    $("blockPanel"),
    $("drawingHelp"),
    $("results"),
  ];
  // lápis, lixeira e zoom do mapa: as bibliotecas trazem os textos só em inglês
  function ferramentasDoMapa() {
    const t = (x) => I.tr(x, LANG), rotulo = (seletor, texto) => {
      for (const a of $("map").querySelectorAll(seletor)) {
        a.title = t(texto);
        if (a.hasAttribute("aria-label")) a.setAttribute("aria-label", t(texto));
        const leitor = a.querySelector(".sr-only");
        if (leitor) leitor.textContent = t(texto);
      }
    };
    rotulo(".leaflet-control-zoom-in", "Aproximar o mapa");
    rotulo(".leaflet-control-zoom-out", "Afastar o mapa");
    const e = L.drawLocal?.edit;
    if (!e) return;
    Object.assign(e.toolbar.buttons, { edit: t("Corrigir os desenhos"), editDisabled: t("Nenhum desenho para corrigir"),
      remove: t("Apagar desenhos"), removeDisabled: t("Nenhum desenho para apagar") });
    Object.assign(e.toolbar.actions, { save: { text: t("Salvar"), title: t("Salvar as alterações") },
      cancel: { text: t("Cancelar"), title: t("Cancelar e desfazer as alterações") },
      clearAll: { text: t("Apagar todos"), title: t("Apagar todos os desenhos") } });
    e.handlers.edit.tooltip = { text: t("Arraste os pontos para corrigir o desenho."), subtext: t("Toque em Cancelar para desfazer.") };
    e.handlers.remove.tooltip = { text: t("Toque no desenho que quer apagar.") };
    L.drawLocal.draw.handlers.polyline.error = t("As linhas do desenho não podem se cruzar.");
    const vazio = (s) => $("map").querySelector(s)?.classList.contains("leaflet-disabled");
    rotulo(".leaflet-draw-edit-edit", vazio(".leaflet-draw-edit-edit") ? "Nenhum desenho para corrigir" : "Corrigir os desenhos");
    rotulo(".leaflet-draw-edit-remove", vazio(".leaflet-draw-edit-remove") ? "Nenhum desenho para apagar" : "Apagar desenhos");
  }
  function trocaIdioma(lang) {
    LANG = lang;
    try {
      localStorage.setItem("previne-idioma", lang);
    } catch (e) {}
    I.aplica(traduziveis(), lang);
    if(globalInfo.dataset.pt)globalInfo.textContent=I.tr(globalInfo.dataset.pt,lang);
    // resultado na tela: refeito no idioma novo (números no formato dele, frases criadas já traduzidas)
    if (state.result && !$("results").hidden) {
      const inspectorState = { filter: $("buildingFilter")?.value,
        reason: $("buildingReason")?.value, index: $("buildingIndex")?.value };
      resultLayer.clearLayers();
      routeLayer.clearLayers();
      showResults(state.result, inspectorState);
      updateBlockedRoads();
    }
    // o mapa não entra na tradução do texto (o Leaflet escreve nele); só a descrição para leitor de tela
    const m = $("map");
    if (!m.dataset.ptLabel)
      m.dataset.ptLabel = m.getAttribute("aria-label") || "";
    m.setAttribute("aria-label", I.tr(m.dataset.ptLabel, lang));
    updateTerrain();
    renderBlocks();
    updateFloodLegend();
    if (drawer?.enabled()) updateDrawingHelp();
    document.querySelectorAll("[data-popup-pt]").forEach((node) => {
      node.textContent = node.dataset.popupPt.split(" · ").map((part) => I.tr(part, lang)).join(" · ");
    });
    const inspection = $("buildingDetail"), count = $("buildingMatchCount");
    if (inspection?.dataset.inspectionPt)
      inspection.textContent = inspection.dataset.inspectionPt.split(" · ").map(part => I.tr(part,lang)).join(" · ");
    if (count?.dataset.inspectionCount != null)
      count.textContent = I.tr("Edificações neste filtro: "+Number(count.dataset.inspectionCount).toLocaleString(LOC())+".",lang);
    ferramentasDoMapa();
    if (L.drawLocal) {
      const h = L.drawLocal.draw.handlers;
      h.marker.tooltip.start = I.tr("Clique no mapa para registrar o ponto.", lang);
      h.polygon.tooltip.start = I.tr("Clique para iniciar a área.", lang);
      h.polygon.tooltip.cont = I.tr("Clique para adicionar um vértice.", lang);
      h.polygon.tooltip.end = I.tr("Clique no primeiro vértice para concluir.", lang);
      h.polyline.tooltip.start = I.tr("Clique para iniciar a linha.", lang);
      h.polyline.tooltip.cont = I.tr("Clique para adicionar um vértice.", lang);
      h.polyline.tooltip.end = I.tr("Clique no último vértice para concluir.", lang);
    }
    if (statusPt != null) $("status").textContent = I.tr(statusPt, lang);
    document
      .querySelectorAll("[data-lang]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.lang === lang)),
      );
  }
  document
    .querySelectorAll("[data-lang]")
    .forEach((b) => (b.onclick = () => trocaIdioma(b.dataset.lang)));
  statusPt = $("status").textContent.replace(/\s+/g, " ").trim();
  // voltar ou recarregar a página perde o cenário calculado: o navegador pergunta antes
  addEventListener("beforeunload", (e) => {
    if (state.result) { e.preventDefault(); e.returnValue = ""; }
  });
  trocaIdioma(LANG);
  // no celular a legenda começa fechada: aberta, ela cobre boa parte do mapa
  if (celular()) $("mapLegend").open = false;
  $("csv").disabled = $("routes").disabled = true;
  render();
  // cenário aberto por link: marca a área, preenche os campos e calcula
  try {
    const q = new URLSearchParams(location.search),
      area = (q.get("area") || "").split(",").map(Number);
    if (area.length === 4 && area.every(Number.isFinite)) {
      const [w, s, e, n] = area;
      if (
        w < e &&
        s < n &&
        w >= -180 &&
        e <= 180 &&
        areaPermitida(O.areaKm2(area))
      ) {
        O.validaCaixa(area);
        if (q.get("lugar"))
          $("municipality").value = q.get("lugar").slice(0, 140);
        if (q.get("rio")) $("handLevel").value = q.get("rio");
        if (q.get("tempo")) $("minutes").value = q.get("tempo");
        if (["0","1","2"].includes(q.get("pontos"))) $("pointAlternative").value=q.get("pontos");
        if (q.has("ganho")) $("minElevationGain").value=q.get("ganho");
        if (["higher","coverage"].includes(q.get("cotas"))) $("destinationPriority").value=q.get("cotas");
        if (q.has("cota_min")) $("minElevation").value=q.get("cota_min");
        if(q.get("cfg")==="2")for(const id of optionIds){
          if(!q.has("o_"+id)){
            if(id==="adaptDrainage"||id==="globalBuildings")continue; // Links anteriores às opções usam o padrão automático.
            throw Error("Configuração de link incompleta. Use o arquivo do cenário.");
          }
          const value=q.get("o_"+id);
          if($(id).type==="checkbox"){
            if(!["0","1"].includes(value))throw Error("Opção inválida no link.");
            $(id).checked=value==="1";
          } else $(id).value=value;
        }
        $("autoLevel").value=$("handLevel").value;
        $("placeQuery").value = $("municipality").value;
        marcaArea(area);
        render();
        fit();
        passoFeito(1);
        passoFeito(2);
        status("Cenário aberto pelo link. Calculando…");
        setTimeout(() => $("autoAll").click(), 300);
      } else
        status(
          "O link tem uma área inválida ou grande demais. Comece pelo passo 1.",
          true,
        );
    }
  } catch (err) {
    console.warn(err);
    status(err.message,true);
  }
})();
