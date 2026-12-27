/* WebGIS da bacia Taquari-Antas (G040).
 * Lê o mesmo feed do painel principal (basin_station_forecast_latest.json) e
 * mostra, para cada posto, chuva observada, chuva prevista (5 modelos), nível
 * e meteorologia num só lugar. Pesquisa — não emite alerta. */
(function () {
  'use strict';

  var FEED_URLS = [
    ['raw', 'https://raw.githubusercontent.com/previne-taquari-antas/Previne-Taquari-Antas---Redes-Neurais/main/assets/data/basin_station_forecast_latest.json'],
    ['pages', 'assets/data/basin_station_forecast_latest.json']
  ];
  var BASE = 'assets/data/estudo_bacia_taquari_antas/';
  var MODEL_DEFAULTS = [
    { id: 'ecmwf_ifs025', label: 'ECMWF IFS', color: '#1769aa' },
    { id: 'gfs_seamless', label: 'GFS', color: '#d97706' },
    { id: 'icon_seamless', label: 'ICON', color: '#7c3aed' },
    { id: 'gem_seamless', label: 'GEM', color: '#059669' },
    { id: 'meteofrance_seamless', label: 'Météo-France', color: '#dc2626' }
  ];
  var WINDOWS = [3, 6, 12, 24, 48, 72];
  var STALE_MIN = 30;
  var REFRESH_MS = 5 * 60 * 1000;

  // Chuva em classes discretas no estilo dos mapas de precipitação acumulada do INMET:
  // verdes (pouca chuva) → amarelo/laranja → vermelhos → rosa/roxo (chuva extrema).
  var RAIN_BREAKS = [1, 5, 10, 20, 30, 40, 50, 75, 100, 150, 200];
  var RAIN_CLASSES = ['#ffffff', '#c8f0c8', '#78d278', '#28a028', '#fafa50', '#f5c832', '#f08c1e', '#e6371e', '#b4141e', '#e650c8', '#a01ea0', '#5a0a78'];
  // Isoietas (linhas de mesma chuva) nos limites das classes.
  var RAIN_ISO = RAIN_BREAKS;
  var PROB_ISO = [25, 50, 75];
  var PROB_STOPS = [0, 10, 25, 50, 75, 90, 100];
  var PROB_RAMP = ['#ffffe0', '#edf8b1', '#c7e9b4', '#7fcdbb', '#1d91c0', '#225ea8', '#253494'];
  var NODATA = '#b9bfba';

  var VARS = {
    obs24: { label: 'Chuva observada · últimas 24 h', unit: 'mm', kind: 'rain' },
    obs72: { label: 'Chuva observada · últimas 72 h', unit: 'mm', kind: 'rain' },
    fc24: { label: 'Chuva prevista · próximas 24 h (mediana dos modelos)', unit: 'mm', kind: 'rain' },
    fc72: { label: 'Chuva prevista · próximas 72 h (mediana dos modelos)', unit: 'mm', kind: 'rain' },
    fcmax: { label: 'Chuva prevista · maior modelo em 72 h', unit: 'mm', kind: 'rain' },
    prob: { label: 'Probabilidade de chuva · maior valor horário nas próximas 24 h', unit: '%', kind: 'prob' },
    level: { label: 'Nível observado do rio', unit: 'cm', kind: 'level' }
  };

  var state = {
    feed: null, source: '', refreshError: false, stations: [], byId: {}, markers: {}, colocated: {},
    variable: 'fc24', mode: 'surface', showCities: true, showStations: false, filter: 'all', query: '', selected: null, chartSpan: 72,
    map: null, layer: null
  };

  // ---------------------------------------------------------------- utilidades
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  var fin = function (v) { return v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)); };
  var num = function (v) { return fin(v) ? Number(v) : null; };
  var fold = function (v) { return String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var parseT = function (v) {
    if (!v) return NaN;
    var s = String(v).trim().replace(' UTC', 'Z').replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
    return Date.parse(s);
  };
  var median = function (vals) {
    var a = vals.filter(fin).map(Number).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  var DTF = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  var HF = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  var DF = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit' });
  var fmtT = function (ms) { return Number.isFinite(ms) ? DTF.format(new Date(ms)).replace(',', '') : '—'; };
  var fmtH = function (ms) { return Number.isFinite(ms) ? HF.format(new Date(ms)) : '—'; };
  var fmtD = function (ms) { return Number.isFinite(ms) ? DF.format(new Date(ms)).replace('.', '').replace(',', '') : ''; };
  var age = function (ms) {
    if (!Number.isFinite(ms)) return '';
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'agora';
    if (m < 60) return 'há ' + m + ' min';
    var h = Math.floor(m / 60), r = m % 60;
    if (h < 48) return 'há ' + h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : '');
    return 'há ' + Math.round(h / 24) + ' dias';
  };
  var fmtN = function (v, d) {
    if (!fin(v)) return '—';
    return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  };
  var fmtMm = function (v) { return fin(v) ? fmtN(v, Number(v) < 10 ? 1 : 0) + ' mm' : '—'; };

  // ---------------------------------------------------------------- dados por posto
  var models = function () {
    var m = state.feed && Array.isArray(state.feed.models) && state.feed.models.length ? state.feed.models : MODEL_DEFAULTS;
    return m.map(function (x) {
      var d = MODEL_DEFAULTS.find(function (y) { return y.id === x.id; }) || {};
      return { id: x.id, label: x.label || d.label || x.id, color: x.color || d.color || '#666', provider: x.provider || '', resolution: x.resolution || '' };
    });
  };
  var feedAgeMin = function () {
    var g = state.feed ? parseT(state.feed.generated_at_utc) : NaN;
    return Number.isFinite(g) ? (Date.now() - g) / 60000 : null;
  };
  var feedStale = function () { var a = feedAgeMin(); return a !== null && a > STALE_MIN; };

  // Bloco de previsão (passo de 3 h) que contém o instante atual e a fração já
  // decorrida dele. Mesmo com a rodada atrasada, os horários futuros da última
  // rodada continuam sendo previsão válida — só ficam marcados como "rodada atrasada".
  var STEP_MS = 3 * 3600000;
  var blockNow = function (st) {
    var f = st && st.forecast;
    if (!f || f.state !== 'available' || !Array.isArray(f.times)) return null;
    var now = Date.now();
    for (var i = 0; i < f.times.length; i++) {
      var t = parseT(f.times[i]);
      if (Number.isFinite(t) && t + STEP_MS > now) return { i: i, t: t, f: Math.min(1, Math.max(0, (now - t) / STEP_MS)) };
    }
    return null;
  };
  var fcIndex = function (st) { var b = blockNow(st); return b ? b.i : -1; };
  var modelSeries = function (st, modelId, key, win) {
    var m = st && st.forecast && st.forecast.models && st.forecast.models[modelId];
    if (!m) return null;
    if (win) return m.precipitation_windows && Array.isArray(m.precipitation_windows[win]) ? m.precipitation_windows[win] : null;
    return Array.isArray(m[key]) ? m[key] : null;
  };
  // Chuva prevista de agora até agora + N h. As janelas do feed começam nos
  // horários de 3 em 3 h; interpolar entre a janela do bloco atual e a do
  // seguinte equivale a tirar a parte já passada do bloco atual e somar a mesma
  // fração do bloco no fim da janela. Assim não sobra buraco entre a chuva
  // observada (até a última hora fechada) e a prevista.
  var windowStats = function (st, hours) {
    var b = blockNow(st), vals = [], per = {};
    models().forEach(function (m) {
      var s = b ? modelSeries(st, m.id, null, hours + 'h') : null;
      var a = s ? num(s[b.i]) : null, n = s ? num(s[b.i + 1]) : null;
      var v = a === null ? null : (n === null ? a : a + (n - a) * b.f);
      if (v !== null) v = Math.max(0, v);
      per[m.id] = v;
      if (v !== null) vals.push(v);
    });
    return {
      median: median(vals), min: vals.length ? Math.min.apply(null, vals) : null,
      max: vals.length ? Math.max.apply(null, vals) : null, count: vals.length, total: models().length, per: per,
      start: b ? Math.max(b.t, Date.now()) : NaN
    };
  };
  // Valores de uma variável meteorológica nos horários [idx, idx+n): mediana dos modelos por horário.
  var metricMedians = function (st, key, steps) {
    var idx = fcIndex(st);
    if (idx < 0) return [];
    var out = [], times = st.forecast.times;
    for (var i = idx; i < Math.min(times.length, idx + steps); i++) {
      var vals = models().map(function (m) { var s = modelSeries(st, m.id, key); return s ? s[i] : null; });
      out.push({ t: parseT(times[i]), v: median(vals) });
    }
    return out;
  };
  // Observação publicada por uma fonte externa (CEMADEN, Defesa Civil RS): só leitura válida e recente (status 0).
  var srcObs = function (st, metric, anyStatus) {
    var o = (st.source_observations || []).find(function (x) {
      return x && x.metric === metric && (anyStatus || String(x.source_status) === '0') && fin(x.value);
    });
    return o ? { value: Number(o.value), at: parseT(o.updated_at_utc), source: o.source || '', unit: o.unit, ok: String(o.source_status) === '0' } : null;
  };
  var cemaden24 = function (st) {
    var o = srcObs(st, 'chuva_acumulada_24h_mm');
    return o && o.value >= 0 ? { mm: o.value, at: o.at, source: o.source } : null;
  };
  var riverDC = function (st) { return srcObs(st, 'nivel_rio_m'); };
  var NETS = [
    { key: 'ANA', label: 'ANA', shape: 'circle' },
    { key: 'INMET', label: 'INMET', shape: 'square' },
    { key: 'CEMADEN', label: 'CEMADEN', shape: 'triangle' },
    { key: 'Defesa Civil RS', label: 'Defesa Civil RS', shape: 'hexagon' }
  ];
  var netOf = function (st) {
    var n = String(st.network || '');
    for (var i = 0; i < NETS.length; i++) if (n.indexOf(NETS[i].key) === 0) return NETS[i];
    return NETS[0]; // SGB/SACE e demais: rede hidrometeorológica nacional (ANA)
  };
  function shapeSvg(shape, size, fill, stroke) {
    var s = size, h = s / 2, p;
    if (shape === 'square') p = '<rect x="1.5" y="1.5" width="' + (s - 3) + '" height="' + (s - 3) + '" rx="1"/>';
    else if (shape === 'triangle') p = '<polygon points="' + h + ',1 ' + (s - 1) + ',' + (s - 1.5) + ' 1,' + (s - 1.5) + '"/>';
    else if (shape === 'hexagon') {
      var pts = []; for (var k = 0; k < 6; k++) { var a = Math.PI / 3 * k; pts.push((h + (h - 1.2) * Math.cos(a)).toFixed(1) + ',' + (h + (h - 1.2) * Math.sin(a)).toFixed(1)); }
      p = '<polygon points="' + pts.join(' ') + '"/>';
    } else if (shape === 'diamond') p = '<polygon points="' + h + ',1 ' + (s - 1) + ',' + h + ' ' + h + ',' + (s - 1) + ' 1,' + h + '"/>';
    else p = '<circle cx="' + h + '" cy="' + h + '" r="' + (h - 1.3) + '"/>';
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 ' + s + ' ' + s + '" aria-hidden="true"><g fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.4">' + p + '</g></svg>';
  }
  var obsWindow = function (st, h) {
    var o = st.observed_rain;
    if (!o || o.state !== 'available' || !o.windows) return null;
    var w = o.windows[h + 'h'];
    if (!w || !fin(w.mm) || !w.valid_points) return null;
    return { mm: Number(w.mm), complete: !!w.complete, valid: w.valid_points, expected: w.expected_points, end: parseT(w.end_utc) };
  };
  var obs24 = function (st) {
    var w = obsWindow(st, 24);
    if (w) return { mm: w.mm, partial: !w.complete, src: 'série horária' };
    var c = cemaden24(st);
    return c ? { mm: c.mm, partial: false, src: c.source + ' 24 h' } : null;
  };
  var levelOk = function (st) {
    var l = st.level;
    return !!(l && (l.state === 'available' || l.state === 'partial') && fin(l.current_cm));
  };
  var hasRiver = function (st) { return levelOk(st) || !!riverDC(st); };
  var hasObserved = function (st) { return !!(obsWindow(st, 72) || cemaden24(st) || hasRiver(st)); };

  var valueOf = function (st, v) {
    switch (v) {
      case 'obs24': { var o = obs24(st); return o ? o.mm : null; }
      case 'obs72': { var w = obsWindow(st, 72); return w ? w.mm : null; }
      case 'fc24': return windowStats(st, 24).median;
      case 'fc72': return windowStats(st, 72).median;
      case 'fcmax': return windowStats(st, 72).max;
      case 'prob': {
        var s = metricMedians(st, 'precipitation_probability', 8).map(function (x) { return x.v; }).filter(fin);
        return s.length ? Math.max.apply(null, s) : null;
      }
      // Só a régua ANA/RNA (cm). A Defesa Civil publica cota em m, noutra referência:
      // aparece no mapa como posto de nível, mas não entra na mesma escala.
      case 'level': return levelOk(st) ? Number(st.level.current_cm) : null;
    }
    return null;
  };
  var colorFor = function (v, val) {
    if (!fin(val)) return NODATA;
    var kind = VARS[v].kind;
    if (kind === 'level') return '#1d5fa0';
    var c = rampRgb(kind, val);
    return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
  };
  var hexRgb = function (h) { var n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  var RAMP_CACHE = {};
  function rampRgb(kind, val) {
    if (kind === 'rain') {
      var cls = RAMP_CACHE.rain || (RAMP_CACHE.rain = RAIN_CLASSES.map(hexRgb));
      for (var k = 0; k < RAIN_BREAKS.length; k++) if (val < RAIN_BREAKS[k]) return cls[k];
      return cls[cls.length - 1];
    }
    var stops = PROB_STOPS;
    var cols = RAMP_CACHE[kind] || (RAMP_CACHE[kind] = PROB_RAMP.map(hexRgb));
    if (val <= stops[0]) return cols[0];
    for (var i = 1; i < stops.length; i++) {
      if (val < stops[i]) {
        var f = (val - stops[i - 1]) / (stops[i] - stops[i - 1]), a = cols[i - 1], b = cols[i];
        return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
      }
    }
    return cols[cols.length - 1];
  }
  var isDark = function (kind, val) { var c = rampRgb(kind, val); return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 140; };
  var fmtVal = function (v, val) {
    if (!fin(val)) return 'sem dado';
    var u = VARS[v].unit;
    if (u === 'mm') return fmtMm(val);
    return fmtN(val, 0) + ' ' + u;
  };
  var stLabel = function (st) { return st.name || st.code || st.id; };
  var stNetworks = function (st) {
    var n = Array.isArray(st.source_networks) && st.source_networks.length ? st.source_networks : [st.network];
    return Array.from(new Set(n.filter(Boolean)));
  };
  // Posto desativado na ANA e sem nenhuma leitura neste feed: fora da lista e do
  // mapa de postos. A previsão no ponto dele ainda ajuda a desenhar a mancha
  // de chuva prevista (é valor de modelo, não de posto).
  var inactive = function (st) { return st.operating === '0' && !hasObserved(st); };
  var OBS_VARS = { obs24: 1, obs72: 1, level: 1 };
  var matches = function (st, forSurface) {
    if (inactive(st) && !(forSurface && !OBS_VARS[state.variable])) return false;
    var f = state.filter;
    if (f === 'observed' && !(obsWindow(st, 72) || cemaden24(st))) return false;
    if (f === 'level' && !hasRiver(st)) return false;
    if (['ANA', 'CEMADEN', 'INMET', 'Defesa Civil'].indexOf(f) >= 0 && !stNetworks(st).some(function (n) { return fold(n).indexOf(fold(f)) >= 0; })) return false;
    if (!state.query) return true;
    var hay = fold([st.name, st.code, st.id, st.upg_label, st.network, st.municipality, st.city, st._muni].join(' '));
    return fold(state.query).split(/\s+/).every(function (q) { return hay.indexOf(q) >= 0; });
  };

  // ---------------------------------------------------------------- mapa
  function initMap() {
    var map = L.map('gis-map', { zoomControl: false, preferCanvas: true, minZoom: 6, zoomSnap: 0.25 }).setView([-29.05, -51.75], 8);
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);
    var bases = {
      // Mapa claro sem chave de API (o CARTO passou a exigir chave).
      'Mapa claro': L.layerGroup([
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 16, attribution: 'Base © Esri, HERE, Garmin, OpenStreetMap'
        }),
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 16, pane: 'shadowPane'
        })
      ]),
      'OpenStreetMap': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
      'Satélite': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19, attribution: 'Imagem © Esri, Maxar, Earthstar Geographics'
      }),
      'Relevo': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenTopoMap (CC-BY-SA) · © OpenStreetMap' })
    };
    bases['Mapa claro'].addTo(map);
    var overlays = {};
    var control = L.control.layers(bases, overlays, { position: 'topright', collapsed: true }).addTo(map);
    state.map = map;
    // Ordem das camadas: superfície de chuva < limites < postos.
    map.createPane('surface').style.zIndex = 350;
    map.createPane('outline').style.zIndex = 420;
    map.getPane('outline').style.pointerEvents = 'none';
    state.surfaceLayer = L.layerGroup().addTo(map);
    state.layer = L.layerGroup().addTo(map);
    map.createPane('cities').style.zIndex = 640;
    state.cityLayer = L.layerGroup().addTo(map);
    map.on('zoomend moveend', function () { if (state.feed) { drawStations(); drawCities(); } });
    state.citiesP = fetch(BASE + 'cidades_g040.json', { cache: 'force-cache' }).then(function (r) { return r.json(); }).then(function (d) {
      state.cities = (d && d.cidades) || [];
      if (state.feed) drawCities();
    }).catch(function () { state.cities = []; });
    map.on('click', onMapClick);
    map.on('mousemove', onMapHover);
    map.on('mouseout', function () { if (state.hoverTip) state.map.closeTooltip(state.hoverTip); });
    state.layerControl = control;

    var ugs = fetch(BASE + 'ugs_g040.geojson', { cache: 'force-cache' }).then(function (r) { return r.json(); }).then(function (gj) {
      state.ugs = gj;
      var lyr = L.geoJSON(gj, {
        pane: 'outline', style: { color: '#155c47', weight: 1.6, fill: false }, interactive: false
      }).addTo(map);
      control.addOverlay(lyr, 'Limites das 7 sub-bacias (UGs)');
      fitForPanels(lyr.getBounds());
      if (state.feed) drawMarkers();
    }).catch(function () { /* camada opcional */ });
    fetch(BASE + 'sub_bacias_q040_enquadramento.geojson', { cache: 'force-cache' }).then(function (r) { return r.json(); }).then(function (gj) {
      state.subs = gj;
      var lyr = L.geoJSON(gj, { pane: 'outline', style: { color: '#4a7f6c', weight: 0.8, dashArray: '3 3', fill: false }, interactive: false });
      control.addOverlay(lyr, 'Sub-bacias de enquadramento (32)');
      if (state.feed && state.mode === 'subs') drawMarkers();
    }).catch(function () {});
    fetch(BASE + 'upgs_rs_175.geojson', { cache: 'force-cache' }).then(function (r) { return r.json(); }).then(function (gj) {
      gj.features = gj.features.filter(function (f) { return f.properties && f.properties.cod_bacia === 'G040'; });
      var lyr = L.geoJSON(gj, {
        style: { color: '#8a5a12', weight: 1, fill: false },
        onEachFeature: function (f, l) { l.bindTooltip(esc(f.properties.upg || ''), { sticky: true, className: 'gis-tip' }); }
      });
      control.addOverlay(lyr, 'UPGs da G040');
    }).catch(function () {});
    return ugs;
  }
  function fitForPanels(bounds) {
    if (!bounds) return;
    if (window.innerWidth <= 760) { state.map.fitBounds(bounds, { padding: [8, 8] }); return; }
    state.map.fitBounds(bounds, { paddingTopLeft: [330, 20], paddingBottomRight: [20, 20] });
  }

  // ---------------------------------------------------------------- camadas de dados
  // Três modos: superfície interpolada (padrão), média por sub-bacia e postos.
  // Nos dois primeiros, os postos só aparecem como etiquetas de valor com zoom.
  var KM_LAT = 110.57;
  var mercY = function (lat) { return Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)); };
  var invMercY = function (y) { return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI; };

  function pointsFor(v) {
    var lat0 = -29.2 * Math.PI / 180, kx = 111.32 * Math.cos(lat0);
    var seen = {}, pts = [];
    state.stations.filter(function (st) { return matches(st, true); }).forEach(function (st) {
      var lat = num(st.latitude), lon = num(st.longitude), val = valueOf(st, v);
      if (lat === null || lon === null || !fin(val)) return;
      var k = lat.toFixed(3) + ',' + lon.toFixed(3);
      // Postos na mesma coordenada entram uma vez (mediana), para não pesar em dobro.
      if (seen[k]) { seen[k].vals.push(val); return; }
      seen[k] = { st: st, lat: lat, lon: lon, x: lon * kx, y: lat * KM_LAT, vals: [val] };
      pts.push(seen[k]);
    });
    pts.forEach(function (p) { p.v = median(p.vals); });
    return { pts: pts, kx: kx };
  }

  // Inverso do quadrado da distância, só com postos a até 40 km; devolve também a distância ao posto mais próximo.
  function idw(P, lat, lon) {
    var x = lon * P.kx, y = lat * KM_LAT, sw = 0, sv = 0, dmin = Infinity, near = null;
    for (var i = 0; i < P.pts.length; i++) {
      var p = P.pts[i], dx = p.x - x, dy = p.y - y, d2 = dx * dx + dy * dy;
      if (d2 < dmin) { dmin = d2; near = p; }
      if (d2 > 1600) continue;
      // Suavização de ~3 km: reduz os "olhos de boi" sem apagar o valor do próprio posto.
      var w = 1 / (d2 + 9); sw += w; sv += w * p.v;
    }
    return { v: sw ? sv / sw : null, d: Math.sqrt(dmin), near: near };
  }

  function ringsOf(gj) {
    var out = [];
    (gj && gj.features || []).forEach(function (f) {
      var g = f.geometry; if (!g) return;
      var polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      polys.forEach(function (poly) { out.push(poly); });
    });
    return out;
  }

  var MIN_POSTOS = 5;
  function drawSurface(v) {
    state.surfaceLayer.clearLayers();
    var kind = VARS[v].kind;
    if (kind === 'level' || !state.ugs) return;
    var P = pointsFor(v);
    // Com pouquíssimos postos (rodada incompleta) a mancha interpolada seria só a repetição de um deles.
    if (P.pts.length < MIN_POSTOS) return;
    var polys = ringsOf(state.ugs);
    var minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    polys.forEach(function (poly) { poly[0].forEach(function (c) {
      minLon = Math.min(minLon, c[0]); maxLon = Math.max(maxLon, c[0]); minLat = Math.min(minLat, c[1]); maxLat = Math.max(maxLat, c[1]);
    }); });
    var W = 420, y0 = mercY(minLat), y1 = mercY(maxLat);
    var H = Math.round(W * (y1 - y0) / ((maxLon - minLon) * Math.PI / 180));
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), grid = new Float32Array(W * H);
    for (var j = 0; j < H; j++) {
      var lat = invMercY(y1 - (j + 0.5) / H * (y1 - y0));
      for (var i = 0; i < W; i++) {
        var lon = minLon + (i + 0.5) / W * (maxLon - minLon);
        var r = idw(P, lat, lon), o = (j * W + i) * 4;
        grid[j * W + i] = r.v !== null && r.d < 30 ? r.v : NaN;
        if (r.v === null) continue;
        // Chuva < 1 mm fica branca e opaca como as demais classes: "sem chuva" tem que
        // se distinguir de "sem dado", que é o fundo do mapa aparecendo.
        var c = rampRgb(kind, r.v), low = kind === 'prob' && r.v < 5;
        // Longe de qualquer posto (> 20 km) a estimativa some aos poucos: sem posto não há dado.
        var fade = r.d <= 20 ? 1 : r.d >= 35 ? 0 : (35 - r.d) / 15;
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2];
        img.data[o + 3] = Math.round((low ? 90 : 210) * fade);
      }
    }
    ctx.putImageData(img, 0, 0);
    drawIsolines(ctx, grid, W, H, kind === 'prob' ? PROB_ISO : RAIN_ISO);
    // Recorta no limite da bacia.
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    var px = function (c) { return [(c[0] - minLon) / (maxLon - minLon) * W, (y1 - mercY(c[1])) / (y1 - y0) * H]; };
    polys.forEach(function (poly) { poly.forEach(function (ring) {
      ring.forEach(function (c, k) { var q = px(c); if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.closePath();
    }); });
    ctx.fill('evenodd');
    L.imageOverlay(cv.toDataURL(), [[minLat, minLon], [maxLat, maxLon]], { pane: 'surface', opacity: 0.9, className: 'gis-surface' }).addTo(state.surfaceLayer);
    state.surfaceP = P;
  }

  // Marching squares simples sobre a grade interpolada.
  function drawIsolines(ctx, g, W, H, levels) {
    ctx.save();
    ctx.lineWidth = 0.9;
    ctx.lineJoin = 'round';
    levels.forEach(function (lv) {
      ctx.strokeStyle = 'rgba(22,36,31,.5)';
      ctx.beginPath();
      for (var j = 0; j < H - 1; j++) {
        for (var i = 0; i < W - 1; i++) {
          var a = g[j * W + i], b = g[j * W + i + 1], c = g[(j + 1) * W + i + 1], d = g[(j + 1) * W + i];
          if (a !== a || b !== b || c !== c || d !== d) continue;
          var idx = (a >= lv ? 8 : 0) | (b >= lv ? 4 : 0) | (c >= lv ? 2 : 0) | (d >= lv ? 1 : 0);
          if (idx === 0 || idx === 15) continue;
          var x = i + 0.5, y = j + 0.5;
          var top = [x + (lv - a) / (b - a), y], right = [x + 1, y + (lv - b) / (c - b)];
          var bot = [x + (lv - d) / (c - d), y + 1], left = [x, y + (lv - a) / (d - a)];
          var segs = {
            1: [left, bot], 2: [bot, right], 3: [left, right], 4: [top, right], 5: [left, top, bot, right], 6: [top, bot], 7: [left, top],
            8: [left, top], 9: [top, bot], 10: [left, bot, top, right], 11: [top, right], 12: [left, right], 13: [bot, right], 14: [left, bot]
          }[idx];
          for (var k = 0; k < segs.length; k += 2) { ctx.moveTo(segs[k][0], segs[k][1]); ctx.lineTo(segs[k + 1][0], segs[k + 1][1]); }
        }
      }
      ctx.stroke();
    });
    ctx.restore();
  }

  function inRing(lon, lat, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function inFeature(f, lon, lat) {
    var g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return polys.some(function (poly) { return inRing(lon, lat, poly[0]) && !poly.slice(1).some(function (h) { return inRing(lon, lat, h); }); });
  }

  function drawSubbasins(v) {
    state.surfaceLayer.clearLayers();
    var kind = VARS[v].kind, gj = state.subs || state.ugs;
    if (kind === 'level' || !gj) return;
    var P = pointsFor(v);
    L.geoJSON(gj, {
      pane: 'surface',
      style: function (f) {
        var vals = P.pts.filter(function (p) { return inFeature(f, p.lon, p.lat); }).map(function (p) { return p.v; });
        f._agg = { med: median(vals), n: vals.length, max: vals.length ? Math.max.apply(null, vals) : null };
        var has = f._agg.med !== null;
        return { color: '#ffffff', weight: 1.2, fillColor: has ? colorFor(v, f._agg.med) : NODATA, fillOpacity: has ? 0.85 : 0.35 };
      },
      onEachFeature: function (f, l) {
        var pr = f.properties || {}, a = f._agg || {};
        var name = pr.nome_plano || pr.sub_bacia || pr.upg || 'Sub-bacia';
        l.bindTooltip('<b>' + esc(name) + '</b><br>' + (a.med !== null ? 'mediana ' + esc(fmtVal(v, a.med)) + ' · maior ' + esc(fmtVal(v, a.max)) + '<br>' + a.n + ' ponto(s) de dado' : 'sem posto com dado'), { sticky: true, className: 'gis-tip' });
        l.on('click', function (e) { L.DomEvent.stopPropagation(e); onMapClick(e); });
      }
    }).addTo(state.surfaceLayer);
    state.surfaceP = P;
  }

  function loadMunis() {
    if (state.munisLoading) return state.munisLoading;
    state.munisLoading = (state.citiesP || Promise.resolve()).then(function () {
      return fetch('assets/data/vulnerabilidade/municipios.geojson', { cache: 'force-cache' });
    }).then(function (r) { return r.json(); }).then(function (gj) {
      var keep = {};
      (state.cities || []).forEach(function (c) { keep[c.cod_ibge] = c; });
      // Todos os municípios servem para saber onde cada posto fica (busca por município).
      state.muniIndex = gj.features.filter(function (f) { return f.properties && f.geometry; }).map(function (f) {
        var b = L.geoJSON(f).getBounds();
        return { f: f, nome: f.properties.nome, s: b.getSouth(), n: b.getNorth(), w: b.getWest(), e: b.getEast() };
      });
      annotateMunis();
      gj.features = gj.features.filter(function (f) { return f.properties && keep[String(f.properties.cod_mun)]; });
      state.munis = gj;
      if (state.feed && state.mode === 'munis') drawMarkers();
    });
    return state.munisLoading;
  }
  // Nome do município de cada posto, pela posição.
  function annotateMunis() {
    if (!state.muniIndex || !state.stations.length) return;
    state.stations.forEach(function (st) {
      var lat = num(st.latitude), lon = num(st.longitude);
      if (lat === null || lon === null || st._muni !== undefined) return;
      var hit = state.muniIndex.find(function (m) { return lat >= m.s && lat <= m.n && lon >= m.w && lon <= m.e && inFeature(m.f, lon, lat); });
      st._muni = hit ? hit.nome : '';
    });
    if (state.query) drawMarkers();
  }
  var cityByCod = function (cod) { return (state.cities || []).find(function (c) { return c.cod_ibge === String(cod); }); };

  // Município: mediana dos postos dentro do limite; sem posto, estimativa na sede (até 35 km de um posto).
  function drawMunis(v) {
    state.surfaceLayer.clearLayers();
    state.muniVal = {};
    var kind = VARS[v].kind;
    if (kind === 'level') return;
    if (!state.munis) { loadMunis(); return; }
    var P = pointsFor(v);
    L.geoJSON(state.munis, {
      pane: 'surface',
      style: function (f) {
        var cod = String(f.properties.cod_mun), vals = P.pts.filter(function (p) { return inFeature(f, p.lon, p.lat); }).map(function (p) { return p.v; });
        var agg = { v: median(vals), n: vals.length, max: vals.length ? Math.max.apply(null, vals) : null, est: false };
        if (agg.v === null) {
          var c = cityByCod(cod), r = c ? idw(P, c.lat, c.lon) : null;
          if (r && r.v !== null && r.d <= 35) { agg.v = r.v; agg.est = true; agg.near = r.near; agg.d = r.d; }
        }
        f._agg = agg; state.muniVal[cod] = agg;
        var has = agg.v !== null;
        return { color: '#ffffff', weight: 1, fillColor: has ? colorFor(v, agg.v) : NODATA, fillOpacity: has ? (agg.est ? 0.55 : 0.85) : 0.3 };
      },
      onEachFeature: function (f, l) {
        var a = f._agg || {};
        var txt = a.v === null ? 'sem posto com dado por perto' :
          (a.est ? '≈ ' + esc(fmtVal(v, a.v)) + ' · estimado (sem posto no município)' : 'mediana ' + esc(fmtVal(v, a.v)) + ' · maior ' + esc(fmtVal(v, a.max)) + '<br>' + a.n + ' posto(s) no município');
        l.bindTooltip('<b>' + esc(f.properties.nome) + '</b><br>' + txt, { sticky: true, className: 'gis-tip' });
        l.on('click', function (e) { L.DomEvent.stopPropagation(e); onMapClick(e); });
      }
    }).addTo(state.surfaceLayer);
    state.surfaceP = P;
  }

  // Rótulos das cidades: caixinha com nome e valor, com seta para a sede. Mais cidades aparecem com o zoom.
  function cityValue(c, v) {
    if (VARS[v].kind === 'level') return null;
    if (state.mode === 'munis' && state.muniVal && state.muniVal[c.cod_ibge]) {
      var a = state.muniVal[c.cod_ibge]; return a.v === null ? null : { v: a.v, est: a.est };
    }
    var P = state.surfaceP || (state.cityP && state.cityP.v === v ? state.cityP.P : null);
    if (!P) { P = pointsFor(v); state.cityP = { v: v, P: P }; }
    var r = idw(P, c.lat, c.lon);
    return r.v === null || r.d > (P.pts.length < MIN_POSTOS ? 3 : 35) ? null : { v: r.v, est: r.d > 3, near: r.near, d: r.d };
  }
  function drawCities() {
    state.cityLayer.clearLayers();
    if (!state.showCities || !state.cities || !state.feed) return;
    var v = state.variable, size = state.map.getSize(), placed = [];
    var bounds = state.map.getBounds().pad(0.05);
    state.cities.forEach(function (c) {
      if (!bounds.contains([c.lat, c.lon])) return;
      var pt = state.map.latLngToContainerPoint([c.lat, c.lon]);
      var cv = cityValue(c, v);
      var vt = cv ? (cv.est ? '≈ ' : '') + (VARS[v].unit === 'mm' ? fmtN(cv.v, cv.v < 10 ? 1 : 0) + ' mm' : fmtN(cv.v, 0) + '%') : '';
      var w = c.nome.length * 6.6 + (vt ? vt.length * 6.4 + 18 : 0) + 14, h = 22;
      var box = { x: pt.x - w / 2 - 3, y: pt.y - h - 12, w: w + 6, h: h + 12 };
      if (box.x < 0 || box.x + box.w > size.x) return;
      for (var i = 0; i < placed.length; i++) {
        var q = placed[i];
        if (box.x < q.x + q.w && q.x < box.x + box.w && box.y < q.y + q.h && q.y < box.y + box.h) return;
      }
      placed.push(box);
      var dark = cv && isDark(VARS[v].kind, cv.v);
      var html = '<div class="cb"><b>' + esc(c.nome) + '</b>' + (cv ? '<span class="cv" style="background:' + colorFor(v, cv.v) + ';color:' + (dark ? '#fff' : '#16241f') + '">' + esc(vt) + '</span>' : '') + '</div><i class="cdot"></i>';
      var m = L.marker([c.lat, c.lon], { pane: 'cities', icon: L.divIcon({ className: 'gis-city', iconSize: [0, 0], iconAnchor: [0, 0], html: html }), keyboard: false });
      var tip = '<b>' + esc(c.nome) + '</b>' + (cv ? '<br>' + (cv.est ? '≈ ' : '') + esc(fmtVal(v, cv.v)) + (state.mode === 'munis' ? (cv.est ? ' · estimado (sem posto no município)' : ' · mediana dos postos do município') : (cv.near ? ' · posto mais próximo: ' + esc(stLabel(cv.near.st)) + ' (' + fmtN(cv.d, 0) + ' km)' : '')) : '<br>sem posto com dado por perto') + '<br><small>toque para abrir o posto mais próximo</small>';
      m.bindTooltip(tip, { className: 'gis-tip', direction: 'top', offset: [0, -30] });
      m.on('click', function (e) { L.DomEvent.stopPropagation(e); onMapClick({ latlng: L.latLng(c.lat, c.lon) }); });
      m.addTo(state.cityLayer);
    });
  }

  function drawStations() {
    state.layer.clearLayers();
    state.markers = {};
    var v = state.variable, mode = state.mode, z = state.map.getZoom();
    var inView = state.map.getBounds().pad(0.1);
    var rows = state.stations.filter(function (st) { return matches(st, false); }).map(function (st) { return { st: st, val: valueOf(st, v) }; });
    rows.sort(function (a, b) { return (fin(a.val) ? a.val : -1) - (fin(b.val) ? b.val : -1); });
    var chips = mode === 'points' || VARS[v].kind === 'level' ? false : z >= 10.5;
    var shown = 0, placed = [];
    var free = function (lat, lon) {
      var pt = state.map.latLngToContainerPoint([lat, lon]);
      for (var q = 0; q < placed.length; q++) if (Math.abs(placed[q].x - pt.x) < 34 && Math.abs(placed[q].y - pt.y) < 20) return false;
      placed.push(pt); return true;
    };
    // Etiquetas: maiores valores primeiro, para que não sejam as escondidas.
    if (chips) rows = rows.slice().reverse();
    var big = mode === 'points' || VARS[v].kind === 'level';
    var stationsOn = state.showStations || big;
    rows.forEach(function (r) {
      var st = r.st, lat = num(st.latitude), lon = num(st.longitude);
      if (lat === null || lon === null) return;
      var sel = state.selected && state.selected.id === st.id, river = hasRiver(st), m;
      if (!stationsOn) {
        // Camada de postos desligada: só o posto aberto no painel aparece.
        if (!sel) return;
        m = L.marker([lat, lon], { icon: L.divIcon({ className: 'gis-pin', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] }), zIndexOffset: 1000 });
      } else if (chips && fin(r.val) && inView.contains([lat, lon]) && shown < 180 && free(lat, lon)) {
        shown++;
        var txt = VARS[v].unit === 'mm' ? fmtN(r.val, r.val < 10 ? 1 : 0) : fmtN(r.val, 0) + '%';
        var dark = isDark(VARS[v].kind, r.val);
        m = L.marker([lat, lon], { icon: L.divIcon({
          className: 'gis-chip', iconSize: null,
          html: '<span style="background:' + colorFor(v, r.val) + ';color:' + (dark ? '#fff' : '#16241f') + '">' + shapeSvg(netOf(st).shape, 9, dark ? '#fff' : '#16241f', 'none') + esc(txt) + '</span>'
        }), zIndexOffset: sel ? 1000 : 0 });
      } else {
        // Todos os postos sempre visíveis: forma = rede, preenchimento = valor (branco sem dado).
        var size = river ? (big ? 18 : 15) : (big ? 13 : 9);
        var shape = river ? 'diamond' : netOf(st).shape;
        var fill = fin(r.val) && VARS[v].kind !== 'level' ? colorFor(v, r.val) : (VARS[v].kind === 'level' && river ? '#1d5fa0' : '#ffffff');
        if (VARS[v].kind === 'level' && !river) fill = '#d9ddd9';
        var stroke = river ? '#0c2a22' : 'rgba(22,36,31,.75)';
        m = L.marker([lat, lon], { icon: L.divIcon({
          className: 'gis-sym' + (sel ? ' sel' : ''), iconSize: [size, size], iconAnchor: [size / 2, size / 2],
          html: shapeSvg(shape, size, fill, stroke)
        }), zIndexOffset: sel ? 1000 : river ? 500 : (fin(r.val) ? 100 : 0) });
      }
      // Fora da ordem de Tab: são centenas; pelo teclado, a lista ao lado dá acesso aos mesmos postos.
      m.options.keyboard = false;
      var rv = riverDC(st);
      var extra = levelOk(st) ? '<br>nível ' + fmtN(st.level.current_cm, 0) + ' cm' : rv ? '<br>cota do rio ' + fmtN(rv.value, 2) + ' m (Defesa Civil RS)' : '';
      m.bindTooltip('<b>' + esc(stLabel(st)) + '</b> · ' + esc(netOf(st).label) + '<br>' + esc(fmtVal(v, r.val)) + extra, { className: 'gis-tip', direction: 'top', offset: [0, -8] });
      m.on('click', function (e) { L.DomEvent.stopPropagation(e); select(st.id, false, true); });
      m.addTo(state.layer);
      state.markers[st.id] = m;
    });
    var hint = $('gis-zoom-hint');
    if (hint) hint.hidden = !(stationsOn && !big && !chips);
    return rows;
  }

  function drawMarkers() {
    var v = state.variable;
    if (state.mode === 'surface') drawSurface(v);
    else if (state.mode === 'subs') drawSubbasins(v);
    else if (state.mode === 'munis') drawMunis(v);
    else { state.surfaceLayer.clearLayers(); state.surfaceP = null; }
    if (VARS[v].kind === 'level') { state.surfaceLayer.clearLayers(); state.surfaceP = null; }
    state.cityP = null;
    var rows = drawStations();
    drawCities();
    renderList(rows);
    renderLegend();
  }

  // Tocar em qualquer lugar da bacia abre o posto com dado mais próximo (até 25 km).
  function onMapClick(e) {
    if (!state.feed) return;
    var best = null, bd = Infinity, la = e.latlng.lat, lo = e.latlng.lng, kx = 111.32 * Math.cos(la * Math.PI / 180);
    var needVal = !!state.surfaceP;
    state.stations.filter(function (st) { return matches(st, false); }).forEach(function (st) {
      var lat = num(st.latitude), lon = num(st.longitude);
      if (lat === null || lon === null) return;
      if (needVal && !fin(valueOf(st, state.variable))) return;
      var dx = (lon - lo) * kx, dy = (lat - la) * KM_LAT, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = st; }
    });
    if (best && Math.sqrt(bd) <= 25) select(best.id, false, true);
  }
  function onMapHover(e) {
    var P = state.surfaceP;
    if (!P || state.mode !== 'surface' || window.matchMedia('(hover: none)').matches) return;
    var inside = state.ugs && state.ugs.features.some(function (f) { return inFeature(f, e.latlng.lng, e.latlng.lat); });
    if (!inside) { if (state.hoverTip) state.map.closeTooltip(state.hoverTip); return; }
    var r = idw(P, e.latlng.lat, e.latlng.lng);
    var html = r.v === null || r.d > 35 ? 'sem posto com dado por perto' :
      '<b>≈ ' + esc(fmtVal(state.variable, r.v)) + '</b><br>posto mais próximo: ' + esc(stLabel(r.near.st)) + ' (' + fmtN(r.d, 0) + ' km)<br><small>clique para abrir</small>';
    if (!state.hoverTip) state.hoverTip = L.tooltip({ className: 'gis-tip', direction: 'top', offset: [0, -10] });
    state.hoverTip.setLatLng(e.latlng).setContent(html);
    if (!state.map.hasLayer(state.hoverTip)) state.hoverTip.addTo(state.map);
  }

  function renderList(rows) {
    var v = state.variable;
    var list = rows.slice().sort(function (a, b) {
      var av = fin(a.val) ? a.val : -Infinity, bv = fin(b.val) ? b.val : -Infinity;
      return bv - av || stLabel(a.st).localeCompare(stLabel(b.st), 'pt-BR');
    });
    var withVal = list.filter(function (r) { return fin(r.val); }).length;
    var off = state.stations.filter(inactive).length;
    $('gis-count').textContent = list.length + ' de ' + (state.stations.length - off) + ' postos · ' + withVal + ' com valor' +
      (off ? ' · ' + off + ' desativados sem leitura ocultos' : '');
    var html = list.slice(0, 400).map(function (r) {
      var st = r.st, cur = state.selected && state.selected.id === st.id;
      return '<li><button type="button" data-id="' + esc(st.id) + '"' + (cur ? ' aria-current="true"' : '') + '>' +
        '<i class="dot">' + shapeSvg(hasRiver(st) ? 'diamond' : netOf(st).shape, 12, fin(r.val) ? colorFor(v, r.val) : '#ffffff', 'rgba(22,36,31,.75)') + '</i>' +
        '<span class="nm"><b>' + esc(stLabel(st)) + '</b><small>' + esc(stNetworks(st)[0] || '') + ' · ' + esc(st.code || '') + (st.upg_label ? ' · ' + esc(st.upg_label) : '') + '</small></span>' +
        '<span class="val' + (fin(r.val) ? '' : ' na') + '">' + esc(fin(r.val) ? fmtVal(v, r.val) : '—') + '</span></button></li>';
    }).join('');
    $('gis-list').innerHTML = html || '<li style="padding:12px;color:var(--muted)">Nenhum posto com esse filtro.</li>';
  }

  function renderLegend() {
    var v = state.variable, d = VARS[v], html = '<h4>' + esc(d.label) + '</h4>';
    if (d.kind === 'level') {
      html += '<div class="extra"><span>Postos com nível do rio publicado (ANA/RNA e Defesa Civil RS) em destaque; os demais em cinza.</span></div>';
    } else {
      if (d.kind === 'rain') {
        var n = RAIN_CLASSES.length, seg = [];
        RAIN_CLASSES.forEach(function (c, i) { seg.push(c + ' ' + (i / n * 100) + '%', c + ' ' + ((i + 1) / n * 100) + '%'); });
        html += '<div class="cramp" style="background:linear-gradient(90deg,' + seg.join(',') + ')"></div><div class="cramp-l">' +
          '<small style="left:0">0</small>' + RAIN_BREAKS.map(function (b, i) {
            return '<small class="mid" style="left:' + ((i + 1) / n * 100) + '%">' + b + '</small>';
          }).join('') + '</div><div class="extra">Escala de chuva no padrão de cores do INMET</div>';
      } else {
        var st = PROB_STOPS, cs = PROB_RAMP;
        html += '<div class="cramp" style="background:linear-gradient(90deg,' + cs.join(',') + ')"></div><div class="cramp-l">' +
          st.map(function (x, i) {
            var pos = i / (st.length - 1) * 100;
            return '<small style="left:' + pos + '%">' + fmtN(x, 0) + '</small>';
          }).join('') + '</div>';
      }
      var how = state.mode === 'surface' ? 'Mancha interpolada entre os postos (até 40 km); some onde não há posto por perto.' :
        state.mode === 'subs' ? 'Cor = mediana dos postos dentro de cada sub-bacia.' :
        state.mode === 'munis' ? 'Cor = mediana dos postos do município; mais clara = estimada pelos postos vizinhos (município sem posto).' : 'Cada símbolo é um posto.';
      if (d.kind === 'prob') how += ' Probabilidade publicada por cada modelo (Open-Meteo); mediana entre modelos e maior valor entre os horários a cada 3 h. Não é a chance de chover nas 24 h inteiras.';
      var none = state.mode === 'surface' ?
        (d.kind === 'rain' ? '<span><i class="sq" style="background:#fff"></i>branco = menos de 1 mm</span><span>fundo do mapa = sem posto por perto</span>' : '<span>fundo do mapa = sem posto por perto</span>') :
        '<span><i style="background:' + NODATA + '"></i>sem dado (não é zero)</span>';
      html += '<div class="extra"><span>' + esc(d.unit) + '</span>' + none + '</div><div class="extra how">' + esc(how) + '</div>';
    }
    if (state.showStations || state.mode === 'points' || d.kind === 'level') html += '<div class="nets">' + NETS.map(function (n) {
      return '<span>' + shapeSvg(n.shape, 12, '#ffffff', '#16241f') + esc(n.label) + '</span>';
    }).join('') + '<span>' + shapeSvg('diamond', 12, '#ffffff', '#0c2a22') + 'nível do rio</span></div>';
    html += '<p class="disc">' + DISCLAIMER + '</p>';
    $('gis-legend').innerHTML = html;
  }
  var DISCLAIMER = 'Pesquisa · <strong>não é alerta oficial</strong>. Em emergência: Defesa Civil 199 · Bombeiros 193.';

  // ---------------------------------------------------------------- detalhe
  // focus: true quando a escolha veio do usuário (lista, mapa): o foco vai para o
  // título do painel e volta para onde estava quando o painel fecha.
  function select(id, fly, focus) {
    var st = state.byId[id];
    if (!st) return;
    if (focus && !$('gis-detail').contains(document.activeElement)) state.returnFocus = document.activeElement;
    state.selected = st;
    try { history.replaceState(null, '', '#posto=' + encodeURIComponent(id)); } catch (e) { /* sem histórico */ }
    renderList(drawStations());
    renderDetail(st);
    var lat = num(st.latitude), lon = num(st.longitude);
    if (fly && lat !== null && lon !== null) state.map.flyTo([lat, lon], Math.max(state.map.getZoom(), 10), { duration: 0.6 });
    if (window.innerWidth <= 760) { $('gis-left').classList.remove('open'); $('gis-toggle-left').setAttribute('aria-expanded', 'false'); }
    if (focus) $('gd-title').focus({ preventScroll: true });
  }

  function tile(label, value, note, cls) {
    return '<div class="tile ' + (cls || '') + '"><small>' + esc(label) + '</small><b>' + esc(value) + '</b>' + (note ? '<em title="' + esc(note) + '">' + esc(note) + '</em>' : '') + '</div>';
  }

  // keepScroll: na atualização automática o leitor não perde a posição no painel.
  function renderDetail(st, keepScroll) {
    document.body.classList.add('has-detail');
    var panel = $('gis-detail');
    panel.hidden = false;
    $('gd-title').textContent = stLabel(st);
    var bits = [stNetworks(st).join(' · '), st.code ? 'código ' + st.code : '', st._muni || '', st.upg_label || ''].filter(Boolean);
    $('gd-sub').textContent = bits.join(' · ');
    var html = '';
    var stale = feedStale(), gen = state.feed ? parseT(state.feed.generated_at_utc) : NaN;
    if (stale) {
      html += '<p class="gd-banner">Rodada de ' + esc(fmtT(gen)) + ' (' + esc(age(gen)) + '): a atualização automática está atrasada. ' +
        'A previsão abaixo é a da última rodada, contada a partir de agora; a observação para no horário indicado em cada bloco.</p>';
    }
    html += sectionRain(st) + sectionForecastTable(st) + sectionLevel(st) + sectionMeteo(st) + sectionInfo(st);
    var body = $('gd-body'), top = body.scrollTop;
    body.innerHTML = html;
    body.scrollTop = keepScroll ? top : 0;
    bindDetail(st);
  }
  function closeDetail() {
    $('gis-detail').hidden = true;
    document.body.classList.remove('has-detail', 'detail-full');
    $('gis-detail').classList.remove('full');
    var was = state.selected;
    state.selected = null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    renderList(drawStations());
    // Devolve o foco: ao botão de origem, se ainda existe, ou ao item do posto na lista.
    var back = state.returnFocus && document.body.contains(state.returnFocus) ? state.returnFocus :
      was ? document.querySelector('#gis-list [data-id="' + (window.CSS && CSS.escape ? CSS.escape(was.id) : was.id) + '"]') : null;
    state.returnFocus = null;
    if (back && back.offsetParent !== null) back.focus({ preventScroll: true });
  }

  // --- Chuva: o que aconteceu e o que está previsto, na mesma régua (mm por 3 h)
  function sectionRain(st) {
    var obs = st.observed_rain && st.observed_rain.state === 'available' ? st.observed_rain : null;
    var c24 = cemaden24(st);
    var anySrc = [1, 3, 6, 12, 24, 48, 168].some(function (hh) { return srcObs(st, 'chuva_acumulada_' + hh + 'h_mm', true); });
    var h = '<section class="gd-sec"><h3>Chuva que aconteceu</h3><div class="tiles">';
    [1, 3, 6, 12, 24, 48, 72, 168].forEach(function (hh) {
      var w = hh <= 72 ? obsWindow(st, hh) : null, so = srcObs(st, 'chuva_acumulada_' + hh + 'h_mm');
      var lab = hh === 168 ? '7 dias' : hh + ' h';
      if (w) h += tile(lab, fmtMm(w.mm), w.complete ? 'completo' : w.valid + '/' + w.expected + ' h lidas', w.complete ? '' : 'part');
      else if (so && so.value >= 0) h += tile(lab, fmtMm(so.value), age(so.at));
      else if ((obs && hh <= 72) || (hh === 24 && !anySrc) || (anySrc && hh !== 72)) h += tile(lab, 'sem dado', '', 'na');
    });
    h += '</div>';
    var stale = !c24 && srcObs(st, 'chuva_acumulada_24h_mm', true);
    if (obs) {
      var last = parseT(obs.last_closed_interval_end_utc);
      h += '<p class="gd-note">Série horária ' + esc((obs.source || '').split('·').slice(0, 2).join('·')) + ' · última hora fechada ' + esc(fmtT(last)) + ' (' + esc(age(last)) + '). * janela com horas faltando: o total é só das horas lidas.</p>';
    } else if (c24) {
      h += '<p class="gd-note">Acumulados publicados por ' + esc(c24.source) + ', leitura de ' + esc(fmtT(c24.at)) + ' (' + esc(age(c24.at)) + '). Este posto não publica série horária neste feed.</p>';
    } else if (stale) {
      h += '<p class="gd-note">Última leitura de ' + esc(stale.source) + ' em ' + esc(fmtT(stale.at)) + ' (' + esc(age(stale.at)) + '): atrasada, em manutenção ou não validada — não é usada no mapa.</p>';
    } else {
      h += '<p class="gd-note">Este posto não publica chuva observada nesta rodada — <strong>sem dado não é zero</strong>.</p>';
    }
    h += '</section>';

    var ws = WINDOWS.map(function (hh) { return windowStats(st, hh); });
    h += '<section class="gd-sec"><h3>Chuva prevista <span class="pill' + (feedStale() ? ' warn">rodada atrasada' : ' ok">rodada atual') + '</span></h3><div class="tiles">';
    ws.forEach(function (s, i) {
      if (s.median === null) { h += tile('+' + WINDOWS[i] + ' h', 'sem dado', '', 'na'); return; }
      h += tile('+' + WINDOWS[i] + ' h', fmtMm(s.median), s.count + '/' + s.total + ' modelos' + (s.count > 1 ? ' · ' + fmtN(s.min, 0) + '–' + fmtN(s.max, s.max < 10 ? 1 : 0) : ''), s.count < s.total ? 'part' : '');
    });
    var probs = metricMedians(st, 'precipitation_probability', 8).map(function (x) { return x.v; }).filter(fin);
    h += tile('Prob. 24 h', probs.length ? fmtN(Math.max.apply(null, probs), 0) + '%' : 'sem dado', 'maior valor horário (a cada 3 h)', probs.length ? '' : 'na');
    h += '</div><p class="gd-note">Valor grande = mediana dos modelos com dados naquela janela; abaixo, a contagem e a faixa de valores. As janelas contam a partir de ' +
      esc(fmtT(ws[0].start)) + ' (agora), emendando com a chuva observada.</p></section>';

    h += '<section class="gd-sec"><h3>Passado e futuro · mm a cada 3 h <span class="seg" role="group" aria-label="Alcance da previsão no gráfico">' +
      '<button type="button" data-span="72" aria-pressed="' + (state.chartSpan === 72) + '">+72 h</button>' +
      '<button type="button" data-span="999" aria-pressed="' + (state.chartSpan !== 72) + '">até o fim</button></span></h3>' +
      '<div id="gd-rain-chart">' + rainChart(st) + '</div>' +
      '<div class="legend-row"><span><i style="background:var(--obs)"></i>observada (soma de 3 h)</span><span><i style="background:var(--fc)"></i>prevista · mediana</span><span><i style="background:var(--fc-range);height:2px"></i>faixa entre modelos</span></div>' +
      '<p class="gd-note">Toque ou passe o mouse sobre uma barra para ver o valor. Traço fino no zero = 0 mm; lacuna = sem leitura ou sem previsão para aquele horário.</p></section>';
    return h;
  }

  function rainBins(st) {
    var bins = [], obs = st.observed_rain, acc = null;
    // Observado: soma das horas fechadas em blocos de 3 h alinhados a 00/03/06… UTC.
    if (obs && obs.state === 'available' && Array.isArray(obs.rows)) {
      acc = {};
      obs.rows.forEach(function (r) {
        var t = parseT(r.time);
        if (!Number.isFinite(t) || r.partial || !fin(r.mm)) return;
        var k = Math.floor(t / 10800000) * 10800000;
        if (!acc[k]) acc[k] = { t: k, v: 0, n: 0 };
        acc[k].v += Number(r.mm); acc[k].n += 1;
      });
      Object.keys(acc).forEach(function (k) { var b = acc[k]; bins.push({ t: b.t, obs: b.v, n: b.n }); });
    }
    var idx = fcIndex(st);
    if (idx >= 0) {
      var times = st.forecast.times;
      var limit = Date.now() + state.chartSpan * 3600000;
      for (var i = idx; i < times.length; i++) {
        var t = parseT(times[i]);
        if (!Number.isFinite(t) || t > limit) break;
        if (acc && acc[t]) continue; // bloco em curso já tem barra observada

        var vals = models().map(function (m) { var s = modelSeries(st, m.id, null, '3h'); return s ? num(s[i]) : null; }).filter(fin);
        if (!vals.length) continue;
        bins.push({ t: t, fc: median(vals), lo: Math.min.apply(null, vals), hi: Math.max.apply(null, vals), n: vals.length });
      }
    }
    bins.sort(function (a, b) { return a.t - b.t; });
    return bins;
  }

  function rainChart(st) {
    var bins = rainBins(st);
    if (!bins.length) return '<p class="gd-note">Sem série observada nem previsão para desenhar.</p>';
    var W = 400, H = 170, L0 = 30, R0 = 6, T0 = 14, B0 = 30;
    var t0 = Math.min.apply(null, bins.map(function (b) { return b.t; }));
    var t1 = Math.max.apply(null, bins.map(function (b) { return b.t; })) + 10800000;
    var now = Date.now();
    t0 = Math.min(t0, now); t1 = Math.max(t1, now);
    var top = Math.max(2, Math.max.apply(null, bins.map(function (b) { return Math.max(b.obs || 0, b.hi || 0, b.fc || 0); })));
    var step = top <= 5 ? 1 : top <= 10 ? 2 : top <= 25 ? 5 : top <= 50 ? 10 : top <= 100 ? 20 : 50;
    top = Math.ceil(top / step) * step;
    var pw = W - L0 - R0, ph = H - T0 - B0;
    var x = function (t) { return L0 + (t - t0) / (t1 - t0) * pw; };
    var y = function (v) { return T0 + ph - v / top * ph; };
    var bw = Math.max(1.5, 10800000 / (t1 - t0) * pw - 2);
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Chuva observada e prevista em blocos de 3 horas">';
    for (var g = 0; g <= top; g += step) {
      s += '<line class="' + (g === 0 ? 'base' : 'grid') + '" x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + y(g) + '" y2="' + y(g) + '"/>' +
        '<text x="' + (L0 - 4) + '" y="' + (y(g) + 3) + '" text-anchor="end">' + g + '</text>';
    }
    // marcas de dia (meia-noite local)
    var d = new Date(t0); d.setUTCHours(3, 0, 0, 0); if (d.getTime() < t0) d = new Date(d.getTime() + 86400000);
    for (var tt = d.getTime(); tt < t1; tt += 86400000) {
      s += '<line class="grid" x1="' + x(tt) + '" x2="' + x(tt) + '" y1="' + T0 + '" y2="' + (T0 + ph) + '"/>' +
        (x(tt) < W - 34 ? '<text x="' + (x(tt) + 3) + '" y="' + (H - B0 + 13) + '">' + esc(fmtD(tt)) + '</text>' : '');
    }
    bins.forEach(function (b, i) {
      var bx = x(b.t) + 1, tip;
      if (b.obs != null) {
        var hgt = Math.max(b.obs > 0 ? 1.5 : 1, y(0) - y(b.obs));
        s += '<rect x="' + bx + '" y="' + (y(0) - hgt) + '" width="' + bw + '" height="' + hgt + '" rx="1.5" fill="var(--obs)"/>';
        tip = '<b>Observada</b> ' + fmtT(b.t) + '–' + fmtH(b.t + 10800000) + '<br>' + fmtMm(b.obs) + (b.n < 3 ? ' · ' + b.n + '/3 h lidas' : '');
      } else {
        var hf = Math.max(b.fc > 0 ? 1.5 : 1, y(0) - y(b.fc));
        s += '<rect x="' + bx + '" y="' + (y(0) - hf) + '" width="' + bw + '" height="' + hf + '" rx="1.5" fill="var(--fc)"/>';
        if (b.hi > b.lo) {
          var cx = bx + bw / 2;
          s += '<line x1="' + cx + '" x2="' + cx + '" y1="' + y(b.lo) + '" y2="' + y(b.hi) + '" stroke="var(--fc-range)" stroke-width="1.5"/>';
        }
        tip = '<b>Prevista</b> ' + fmtT(b.t) + '–' + fmtH(b.t + 10800000) + '<br>mediana ' + fmtMm(b.fc) + '<br>modelos ' + fmtN(b.lo, 1) + '–' + fmtN(b.hi, 1) + ' mm (' + b.n + ')';
      }
      s += '<rect class="hit" x="' + (x(b.t)) + '" y="' + T0 + '" width="' + Math.max(bw + 2, 4) + '" height="' + ph + '" data-tip="' + esc(tip) + '"/>';
    });
    var nx = x(now);
    s += '<line class="now" x1="' + nx + '" x2="' + nx + '" y1="' + (T0 - 6) + '" y2="' + (T0 + ph) + '"/>' +
      '<text class="now-l" x="' + nx + '" y="' + (T0 - 7 + 4) + '" text-anchor="' + (nx > W - 40 ? 'end' : 'middle') + '">agora</text>';
    s += '<text x="' + L0 + '" y="' + (H - 3) + '">mm / 3 h · horário de Brasília</text></svg>';
    return s;
  }

  function sectionForecastTable(st) {
    var idx = fcIndex(st);
    if (idx < 0) return '<section class="gd-sec"><h3>Chuva prevista por modelo</h3><p class="gd-note">Sem horário futuro na rodada publicada.</p></section>';
    var ms = models();
    var h = '<section class="gd-sec"><h3>Chuva prevista por modelo</h3><table class="gd-t"><thead><tr><th>Modelo</th>' +
      WINDOWS.map(function (w) { return '<th>+' + w + ' h</th>'; }).join('') + '</tr></thead><tbody>';
    var stats = WINDOWS.map(function (w) { return windowStats(st, w); });
    ms.forEach(function (m) {
      h += '<tr><td><i class="mdot" style="background:' + esc(m.color) + '"></i>' + esc(m.label) + '</td>' + stats.map(function (s) {
        var v = s.per[m.id];
        return fin(v) ? '<td>' + fmtN(v, v < 10 ? 1 : 0) + '</td>' : '<td class="na">—</td>';
      }).join('') + '</tr>';
    });
    h += '<tr class="med"><td>Mediana</td>' + stats.map(function (s) { return '<td>' + (fin(s.median) ? fmtN(s.median, s.median < 10 ? 1 : 0) : '—') + '</td>'; }).join('') + '</tr>';
    h += '</tbody></table><p class="gd-note">mm acumulados a partir de ' + esc(fmtT(stats[0].start)) + ' (agora)' +
      '. "—" = o modelo não cobre esse alcance (não é zero). Fonte: Open-Meteo, saída individual de cada modelo.</p></section>';
    return h;
  }

  function sectionLevel(st) {
    var l = st.level, src = (st.source_observations || []).find(function (o) { return o && o.metric === 'nivel_cemaden' && fin(o.value); });
    var dcr = riverDC(st) || srcObs(st, 'nivel_rio_m', true);
    if (!levelOk(st) && dcr) {
      var tend = srcObs(st, 'nivel_rio_tendencia_m', true), sit = srcObs(st, 'situacao_rio_defesa_civil', true);
      var SIT = ['normalidade', 'atenção', 'alerta', 'inundação'];
      var hd = '<section class="gd-sec"><h3>Nível do rio' + (st.river_name ? ' · ' + esc(st.river_name) : '') + ' <span class="pill">Defesa Civil RS</span></h3><div class="tiles">' +
        tile('Cota agora', fmtN(dcr.value, 2) + ' m', fmtT(dcr.at) + ' · ' + age(dcr.at), dcr.ok ? '' : 'part') +
        (tend ? tile('Variação', (tend.value > 0 ? '+' : '') + fmtN(tend.value, 2) + ' m', 'informada pela fonte') : '') +
        (sit && fin(sit.value) ? tile('Situação', SIT[Math.round(sit.value)] || String(sit.value), 'informada pela Defesa Civil', sit.value >= 2 ? 'part' : '') : '') +
        '</div><p class="gd-note">Leitura da Rede Hidrometeorológica da Defesa Civil RS, em metros na referência da própria estação (pode ser cota altimétrica) — não compare com a régua em cm da ANA. As cotas de atenção/alerta não são divulgadas pela API.' + (dcr.ok ? '' : ' * leitura atrasada, em manutenção ou não validada.') + '</p></section>';
      return hd;
    }
    if (!levelOk(st)) {
      if (src) {
        return '<section class="gd-sec"><h3>Nível</h3><div class="tiles">' + tile('CEMADEN', fmtN(src.value, 2) + (src.unit ? ' ' + src.unit : ''), 'leitura do painel hidrológico') +
          '</div><p class="gd-note">Valor bruto do painel CEMADEN, sem série publicada neste feed.</p></section>';
      }
      return '';
    }
    var obsAt = parseT(l.observed_at_utc), fcs = levelAhead(l);
    var h = '<section class="gd-sec"><h3>Nível do rio <span class="pill">experimental</span></h3><div class="tiles">' +
      tile('Agora', fmtN(l.current_cm, 0) + ' cm', fmtT(obsAt) + ' · ' + age(obsAt)) +
      tile('Tendência', l.trend_label || '—', fin(l.trend_cm_per_hour) ? (l.trend_cm_per_hour > 0 ? '+' : '') + fmtN(l.trend_cm_per_hour, 0) + ' cm/h' : '');
    fcs.forEach(function (f) { h += tile(f.label || 'RNA', fmtN(f.cm, 0) + ' cm', fmtT(parseT(f.time))); });
    // threshold_cm do feed é a cota de margem plena (calha cheia), não a cota de inundação.
    if (fin(l.threshold_cm)) h += tile('Margem plena', fmtN(l.threshold_cm, 0) + ' cm', 'calha cheia — não é cota de inundação');
    h += '</div>' + levelChart(l) + '<p class="gd-note">' + esc(l.message || '') + '</p></section>';
    return h;
  }

  // Previsão com horário já passado não é mais previsão (o arquivo pode estar parado há horas).
  function levelAhead(l) {
    var now = Date.now();
    return (Array.isArray(l.forecasts) ? l.forecasts : []).filter(function (f) { return f && parseT(f.time) > now; });
  }

  function levelChart(l) {
    var pts = (l.series || []).map(function (p) { return { t: parseT(p.time), v: num(p.cm) }; }).filter(function (p) { return Number.isFinite(p.t) && p.v !== null; });
    if (pts.length < 2) return '';
    var fcs = levelAhead(l).map(function (f) { return { t: parseT(f.time), v: num(f.cm), c: f.color || '#7c3aed', lab: f.label }; }).filter(function (p) { return Number.isFinite(p.t) && p.v !== null; });
    var all = pts.concat(fcs), W = 400, H = 150, L0 = 36, R0 = 8, T0 = 10, B0 = 22;
    var t0 = pts[0].t, t1 = Math.max(Date.now(), Math.max.apply(null, all.map(function (p) { return p.t; })) + 1800000);
    var lo = Math.min.apply(null, all.map(function (p) { return p.v; })), hi = Math.max.apply(null, all.map(function (p) { return p.v; }));
    var thr = num(l.threshold_cm), showThr = thr !== null && thr <= hi + (hi - lo) * 0.6 + 50;
    if (showThr) hi = Math.max(hi, thr);
    var pad = Math.max(10, (hi - lo) * 0.1); lo = Math.max(0, lo - pad); hi += pad;
    var pw = W - L0 - R0, ph = H - T0 - B0;
    var x = function (t) { return L0 + (t - t0) / (t1 - t0) * pw; }, y = function (v) { return T0 + ph - (v - lo) / (hi - lo) * ph; };
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Nível observado e previsões experimentais">';
    for (var i = 0; i <= 3; i++) {
      var gv = lo + (hi - lo) * i / 3;
      s += '<line class="grid" x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + y(gv) + '" y2="' + y(gv) + '"/><text x="' + (L0 - 4) + '" y="' + (y(gv) + 3) + '" text-anchor="end">' + Math.round(gv) + '</text>';
    }
    var d = new Date(t0); d.setUTCHours(3, 0, 0, 0); if (d.getTime() < t0) d = new Date(d.getTime() + 86400000);
    for (var tt = d.getTime(); tt < t1; tt += 86400000) s += '<line class="grid" x1="' + x(tt) + '" x2="' + x(tt) + '" y1="' + T0 + '" y2="' + (T0 + ph) + '"/>' + (x(tt) < W - 34 ? '<text x="' + (x(tt) + 3) + '" y="' + (H - 6) + '">' + esc(fmtD(tt)) + '</text>' : '');
    if (showThr) s += '<line x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + y(thr) + '" y2="' + y(thr) + '" stroke="var(--ink-2)" stroke-dasharray="5 3"/><text x="' + (W - R0) + '" y="' + (y(thr) - 3) + '" text-anchor="end" style="fill:var(--ink-2)">margem plena (calha cheia)</text>';
    // linha observada, quebrando em lacunas > 1 h
    var path = '', prev = null;
    pts.forEach(function (p) { path += (prev && p.t - prev.t <= 3600000 ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1); prev = p; });
    s += '<path d="' + path + '" fill="none" stroke="var(--level)" stroke-width="2" stroke-linejoin="round"/>';
    var lastP = pts[pts.length - 1];
    fcs.forEach(function (f) {
      s += '<line x1="' + x(lastP.t) + '" y1="' + y(lastP.v) + '" x2="' + x(f.t) + '" y2="' + y(f.v) + '" stroke="' + esc(f.c) + '" stroke-width="1" stroke-dasharray="2 2"/>' +
        '<circle cx="' + x(f.t) + '" cy="' + y(f.v) + '" r="4.5" fill="' + esc(f.c) + '" stroke="var(--surface)" stroke-width="2"/>' +
        '<circle class="hit" cx="' + x(f.t) + '" cy="' + y(f.v) + '" r="10" data-tip="' + esc('<b>' + esc(f.lab) + '</b><br>' + fmtN(f.v, 0) + ' cm · ' + fmtT(f.t)) + '"/>';
    });
    // alvos de toque ao longo da série observada (a cada ~1 h)
    var stepPts = Math.max(1, Math.floor(pts.length / 72));
    for (var k = 0; k < pts.length; k += stepPts) {
      var p = pts[k], nx = k + stepPts < pts.length ? x(pts[k + stepPts].t) : x(p.t) + 4;
      s += '<rect class="hit" x="' + x(p.t) + '" y="' + T0 + '" width="' + Math.max(2, nx - x(p.t)) + '" height="' + ph + '" data-tip="' + esc('<b>Observado</b><br>' + fmtN(p.v, 0) + ' cm · ' + fmtT(p.t)) + '"/>';
    }
    var nowX = x(Date.now());
    s += '<line class="now" x1="' + nowX + '" x2="' + nowX + '" y1="' + T0 + '" y2="' + (T0 + ph) + '"/></svg>';
    return s + '<div class="legend-row"><span><i style="background:var(--level);height:2px"></i>observado</span>' +
      fcs.map(function (f) { return '<span><i style="background:' + esc(f.c) + ';border-radius:50%"></i>' + esc(f.lab) + '</span>'; }).join('') + '</div>';
  }

  function sectionMeteo(st) {
    if (fcIndex(st) < 0) return '';
    var rows = [
      ['temperature_2m', 'Temperatura', '°C', 1], ['relative_humidity_2m', 'Umidade do ar', '%', 0],
      ['precipitation_probability', 'Prob. de chuva', '%', 0], ['wind_speed_10m', 'Vento', 'km/h', 0],
      ['wind_gusts_10m', 'Rajada', 'km/h', 0], ['cloud_cover', 'Nuvens', '%', 0],
      ['pressure_msl', 'Pressão', 'hPa', 0], ['soil_moisture_0_to_7cm', 'Umidade do solo 0–7 cm', 'm³/m³', 3]
    ];
    var h = '<section class="gd-sec"><h3>Tempo previsto no ponto</h3><table class="gd-t"><thead><tr><th>Variável</th><th>Próx. horário</th><th>24 h (mín–máx)</th><th>72 h (mín–máx)</th></tr></thead><tbody>';
    var any = false;
    rows.forEach(function (r) {
      var s24 = metricMedians(st, r[0], 8).map(function (x) { return x.v; }).filter(fin);
      var s72 = metricMedians(st, r[0], 24).map(function (x) { return x.v; }).filter(fin);
      if (!s72.length) return;
      any = true;
      var mm = function (a) { return a.length ? fmtN(Math.min.apply(null, a), r[3]) + '–' + fmtN(Math.max.apply(null, a), r[3]) : '—'; };
      var first = metricMedians(st, r[0], 1)[0];
      h += '<tr><td>' + esc(r[1]) + ' <small style="color:var(--muted)">' + esc(r[2]) + '</small></td><td>' + (first && fin(first.v) ? fmtN(first.v, r[3]) : '—') + '</td><td>' + mm(s24) + '</td><td>' + mm(s72) + '</td></tr>';
    });
    h += '</tbody></table><p class="gd-note">Mediana dos modelos em cada horário (amostra a cada 3 h). Umidade do solo é modelada, não medida.</p></section>';
    return any ? h : '';
  }

  function sectionInfo(st) {
    var lat = num(st.latitude), lon = num(st.longitude);
    var key = lat !== null && lon !== null ? lat.toFixed(4) + ',' + lon.toFixed(4) : '';
    var twins = key && state.colocated[key] ? state.colocated[key].filter(function (id) { return id !== st.id; }) : [];
    var h = '<section class="gd-sec"><h3>Sobre o posto</h3><dl class="kv">' +
      '<dt>Rede</dt><dd>' + esc(stNetworks(st).join(' · ') || '—') + '</dd>' +
      '<dt>Código</dt><dd>' + esc(st.code || '—') + '</dd>' +
      '<dt>Tipo</dt><dd>' + esc((st.type_label || (st.types || []).join(' + ') || '—').replace(/_/g, ' ')) + '</dd>' +
      '<dt>UPG</dt><dd>' + esc(st.upg_label || '—') + '</dd>' +
      '<dt>Coordenadas</dt><dd>' + (lat !== null ? fmtN(lat, 4) + ', ' + fmtN(lon, 4) : '—') + '</dd>' +
      (fin(st.drainage_area_km2) ? '<dt>Área drenada</dt><dd>' + fmtN(st.drainage_area_km2, 0) + ' km²</dd>' : '') +
      '<dt>Operação</dt><dd>' + esc(st.source_operating || (st.operating === '1' ? 'operante' : st.operating === '0' ? 'desativado' : '—')) + '</dd>' +
      '<dt>Previsão</dt><dd>baixada ' + esc(fmtT(parseT(st.forecast && st.forecast.fetched_at_utc))) + '</dd>' +
      '</dl>';
    if (twins.length) {
      h += '<p class="gd-note">Outros postos na mesma posição:</p><div class="twins">' + twins.map(function (id) {
        return '<button class="chip" type="button" data-goto="' + esc(id) + '">' + esc(stLabel(state.byId[id])) + ' · ' + esc(state.byId[id].network || '') + '</button>';
      }).join('') + '</div>';
    }
    if (st.code && fold(st.network).indexOf('ana') >= 0) {
      h += '<p class="gd-note"><a href="https://www.snirh.gov.br/hidroweb/serieshistoricas" target="_blank" rel="noopener">Conferir no HidroWeb (código ' + esc(st.code) + ')</a></p>';
    }
    h += '<p class="gd-note">Interface de pesquisa: previsão meteorológica e telemetria. <strong>Não é alerta oficial</strong>, ordem de evacuação nem confirmação de inundação.</p></section>';
    return h;
  }

  function bindDetail(st) {
    var body = $('gd-body');
    body.querySelectorAll('[data-span]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.chartSpan = Number(b.getAttribute('data-span'));
        body.querySelectorAll('[data-span]').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
        $('gd-rain-chart').innerHTML = rainChart(st);
      });
    });
    body.querySelectorAll('[data-goto]').forEach(function (b) {
      b.addEventListener('click', function () { select(b.getAttribute('data-goto'), true, true); });
    });
  }

  // ---------------------------------------------------------------- tooltip dos gráficos
  function initTooltip() {
    var tip = $('gis-tooltip');
    var show = function (e) {
      var t = e.target.closest && e.target.closest('[data-tip]');
      if (!t || !$('gis-detail').contains(t)) { tip.style.display = 'none'; return; }
      tip.innerHTML = t.getAttribute('data-tip');
      tip.style.display = 'block';
      var x = e.clientX, y = e.clientY, w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2)) + 'px';
      tip.style.top = Math.max(8, y - h - 14) + 'px';
    };
    document.addEventListener('pointermove', show);
    document.addEventListener('pointerdown', show);
    $('gd-body').addEventListener('scroll', function () { tip.style.display = 'none'; });
  }

  // ---------------------------------------------------------------- feed
  function renderStatus() {
    var pill = $('gis-feed-pill'), txt = $('gis-feed-text');
    if (!state.feed) return;
    var gen = parseT(state.feed.generated_at_utc), a = feedAgeMin();
    var stale = feedStale();
    var sc = state.feed.scope || {};
    var catalog = state.feed.catalog || sc.catalog || {};
    var coverage = state.feed.coverage || sc.coverage || {};
    var precip = (state.feed.metric_coverage || {}).precipitation || {};
    var rainfallModels = precip.models || {};
    var partialRain = Object.keys(rainfallModels).filter(function (id) {
      var model = rainfallModels[id];
      return model && Number.isFinite(model.coverage_ratio) && model.coverage_ratio < 1;
    }).map(function (id) {
      var model = models().find(function (m) { return m.id === id; });
      return (model ? model.label : id) + ' ' + fmtN(rainfallModels[id].coverage_ratio * 100, 1) + '%';
    });
    var partial = catalog.complete === false || coverage.forecast_complete === false || partialRain.length > 0;
    var unavailable = Object.keys(catalog.sources || {}).filter(function (key) { return catalog.sources[key].state === 'unavailable'; });
    pill.className = 'pill ' + (stale ? (a > 180 ? 'bad' : 'warn') : (partial || state.refreshError ? 'warn' : 'ok'));
    // Só reescreve se mudou: a pílula é região viva para leitor de tela.
    var pt = stale ? 'rodada atrasada' : state.refreshError ? 'falha na consulta' : partial ? 'dados parciais' : 'ao vivo';
    if (pill.textContent !== pt) pill.textContent = pt;
    txt.textContent = 'Rodada ' + fmtT(gen) + ' (' + age(gen) + ') · ' + (sc.station_count || state.stations.length) + ' postos · ' +
      (sc.observed_any_station_count == null ? '?' : sc.observed_any_station_count) + ' com observação' +
      (unavailable.length ? ' · fontes indisponíveis: ' + unavailable.map(function (key) { return ({sgb_hydrotelemetry:'SGB/SACE',cemaden_rain:'CEMADEN chuva',cemaden_hydro:'CEMADEN nível',defesa_civil_rs:'Defesa Civil RS'})[key] || key; }).join(', ') : '') +
      (partialRain.length ? ' · cobertura da chuva prevista: ' + partialRain.join(', ') : '') +
      (state.refreshError ? ' · última consulta falhou' : '');
    txt.title = [catalog.message, state.feed.provenance && state.feed.provenance.message].filter(Boolean).join(' · ');
  }

  function loadFeed() {
    var best = null, source = '';
    var tryOne = function (i) {
      if (i >= FEED_URLS.length) return Promise.resolve();
      var ctrl = new AbortController(), to = setTimeout(function () { ctrl.abort(); }, 30000);
      // 'no-cache' revalida com ETag: arquivo sem mudança volta como 304, sem baixar de novo.
      return fetch(FEED_URLS[i][1], { cache: 'no-cache', signal: ctrl.signal })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (d) {
          if (!d || !Array.isArray(d.stations) || !d.stations.length || !Number.isFinite(parseT(d.generated_at_utc)) || parseT(d.generated_at_utc) > Date.now() + 5 * 60000) throw new Error('snapshot inválido');
          if (!best || parseT(d.generated_at_utc) > parseT(best.generated_at_utc)) { best = d; source = FEED_URLS[i][0]; }
          // Raw recente basta; senão consulta também a cópia do Pages.
          if (i === 0 && Date.now() - parseT(d.generated_at_utc) < 8 * 60000) return;
          return tryOne(i + 1);
        })
        .catch(function () { return tryOne(i + 1); })
        .finally(function () { clearTimeout(to); });
    };
    return tryOne(0).then(function () {
      if (!best) throw new Error('feed indisponível');
      state.refreshError = false;
      if (state.feed && parseT(best.generated_at_utc) <= parseT(state.feed.generated_at_utc)) { renderStatus(); return false; }
      state.feed = best; state.source = source;
      state.stations = best.stations.filter(function (s) { return s && s.id; });
      state.byId = {}; state.colocated = {};
      annotateMunis();
      state.stations.forEach(function (s) {
        state.byId[s.id] = s;
        var lat = num(s.latitude), lon = num(s.longitude);
        if (lat === null || lon === null) return;
        var k = lat.toFixed(4) + ',' + lon.toFixed(4);
        (state.colocated[k] = state.colocated[k] || []).push(s.id);
      });
      renderStatus();
      return true;
    });
  }

  function refresh(first) {
    return loadFeed().then(function (changed) {
      $('gis-loading').hidden = true;
      if (!changed && !first) return;
      var keep = state.selected && state.byId[state.selected.id] ? state.selected.id : null;
      state.selected = keep ? state.byId[keep] : null;
      drawMarkers();
      if (state.selected) renderDetail(state.selected, !first);
    }).catch(function (e) {
      $('gis-loading').hidden = true;
      state.refreshError = true;
      if (state.feed) renderStatus();
      if (!state.feed) {
        $('gis-feed-pill').className = 'pill bad';
        $('gis-feed-pill').textContent = 'sem dados';
        $('gis-feed-text').textContent = 'Não foi possível baixar a rodada (' + e.message + '). Tente recarregar.';
      }
    });
  }

  // ---------------------------------------------------------------- controles
  function initControls() {
    $('gis-var').addEventListener('change', function (e) { state.variable = e.target.value; drawMarkers(); });
    $('gis-show-cities').addEventListener('change', function (e) { state.showCities = e.target.checked; drawCities(); });
    $('gis-show-stations').addEventListener('change', function (e) { state.showStations = e.target.checked; renderList(drawStations()); renderLegend(); });
    $('gis-mode').addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (!b) return;
      state.mode = b.getAttribute('data-mode');
      $('gis-mode').querySelectorAll('[data-mode]').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      if (state.mode === 'subs' && !state.subs) return; // desenha quando o arquivo chegar
      if (state.mode === 'munis' && !state.munis) { loadMunis(); return; }
      drawMarkers();
    });
    var qt;
    $('gis-search').addEventListener('input', function (e) {
      clearTimeout(qt);
      qt = setTimeout(function () { state.query = e.target.value.trim(); drawMarkers(); }, 150);
    });
    $('gis-filters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-f]');
      if (!b) return;
      state.filter = b.getAttribute('data-f');
      $('gis-filters').querySelectorAll('[data-f]').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      drawMarkers();
    });
    $('gis-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-id]');
      if (b) select(b.getAttribute('data-id'), true, true);
    });
    $('gd-close').addEventListener('click', closeDetail);
    $('gd-grip').addEventListener('click', function () { document.body.classList.toggle('detail-full', $('gis-detail').classList.toggle('full')); });
    $('gis-toggle-left').addEventListener('click', function () {
      var open = $('gis-left').classList.toggle('open');
      this.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('gis-detail').hidden) $('gd-close').click(); });
  }

  function initialSelection() {
    var m = /posto=([^&]+)/.exec(location.hash || '');
    var id = m ? decodeURIComponent(m[1]) : null;
    if (id && state.byId[id]) { select(id, true); return; }
    // Sem link direto: abre a estação-alvo (Santa Tereza) só em telas largas,
    // para não cobrir o mapa no celular nem no tablet em pé.
    if (window.innerWidth > 1100 && state.byId['ANA:86472600']) select('ANA:86472600', false);
  }
  // Link #posto= trocado depois da carga (link interno, voltar/avançar).
  function onHashChange() {
    var m = /posto=([^&]+)/.exec(location.hash || '');
    var id = m ? decodeURIComponent(m[1]) : null;
    if (id && state.byId[id] && (!state.selected || state.selected.id !== id)) select(id, true);
  }

  // A faixa institucional (logos) é injetada no deploy: mede a altura e desce o mapa e os painéis.
  function syncSignature() {
    var sig = document.getElementById('previne-institutions');
    var h = sig ? Math.ceil(sig.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--sig', h + 'px');
    if (state.map) state.map.invalidateSize();
  }

  function boot() {
    syncSignature();
    window.addEventListener('resize', syncSignature);
    window.addEventListener('load', syncSignature);
    if (!window.L) { $('gis-loading').textContent = 'Não foi possível carregar a biblioteca do mapa (Leaflet).'; return; }
    initMap();
    initControls();
    initTooltip();
    loadMunis();
    refresh(true).then(initialSelection);
    window.addEventListener('hashchange', onHashChange);
    // Aba escondida não baixa nada; ao voltar, atualiza se já passou o intervalo.
    var last = Date.now();
    var tick = function () { if (document.hidden) return; last = Date.now(); refresh(false); };
    setInterval(tick, REFRESH_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - last >= REFRESH_MS) tick(); });
    setInterval(renderStatus, 60000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
