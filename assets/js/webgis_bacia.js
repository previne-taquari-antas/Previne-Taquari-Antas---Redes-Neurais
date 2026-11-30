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

  // Escala sequencial (um matiz, claro → escuro) para chuva em mm.
  var RAIN_BREAKS = [0.2, 1, 5, 10, 25, 50, 100];
  var RAIN_COLORS = ['#eef3f8', '#cfe1f2', '#a3c8e6', '#6ea8d6', '#3d85c2', '#1d5fa0', '#0d3f78', '#08264d'];
  var PROB_BREAKS = [10, 25, 50, 75, 90];
  var PROB_COLORS = ['#eef3f8', '#cfe1f2', '#8dbbe0', '#4a90c9', '#1d5fa0', '#0b3466'];
  var NODATA = '#b9bfba';

  var VARS = {
    obs24: { label: 'Chuva observada · últimas 24 h', unit: 'mm', kind: 'rain' },
    obs72: { label: 'Chuva observada · últimas 72 h', unit: 'mm', kind: 'rain' },
    fc24: { label: 'Chuva prevista · próximas 24 h (mediana dos modelos)', unit: 'mm', kind: 'rain' },
    fc72: { label: 'Chuva prevista · próximas 72 h (mediana dos modelos)', unit: 'mm', kind: 'rain' },
    fcmax: { label: 'Chuva prevista · maior modelo em 72 h', unit: 'mm', kind: 'rain' },
    prob: { label: 'Probabilidade de chuva · máximo nas próximas 24 h', unit: '%', kind: 'prob' },
    level: { label: 'Nível observado do rio', unit: 'cm', kind: 'level' }
  };

  var state = {
    feed: null, source: '', stations: [], byId: {}, markers: {}, colocated: {},
    variable: 'fc24', filter: 'all', query: '', selected: null, chartSpan: 72,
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

  // Índice do primeiro horário de previsão que ainda não passou. Mesmo com a
  // rodada atrasada, os horários futuros da última rodada continuam sendo
  // previsão válida — só ficam marcados como "rodada atrasada".
  var fcIndex = function (st) {
    var f = st && st.forecast;
    if (!f || f.state !== 'available' || !Array.isArray(f.times)) return -1;
    var now = Date.now();
    for (var i = 0; i < f.times.length; i++) {
      var t = parseT(f.times[i]);
      if (Number.isFinite(t) && t >= now - 30 * 60000) return i;
    }
    return -1;
  };
  var modelSeries = function (st, modelId, key, win) {
    var m = st && st.forecast && st.forecast.models && st.forecast.models[modelId];
    if (!m) return null;
    if (win) return m.precipitation_windows && Array.isArray(m.precipitation_windows[win]) ? m.precipitation_windows[win] : null;
    return Array.isArray(m[key]) ? m[key] : null;
  };
  var windowStats = function (st, hours) {
    var idx = fcIndex(st), vals = [], per = {};
    models().forEach(function (m) {
      var s = idx < 0 ? null : modelSeries(st, m.id, null, hours + 'h');
      var v = s ? num(s[idx]) : null;
      per[m.id] = v;
      if (v !== null) vals.push(v);
    });
    return {
      median: median(vals), min: vals.length ? Math.min.apply(null, vals) : null,
      max: vals.length ? Math.max.apply(null, vals) : null, count: vals.length, total: models().length, per: per,
      start: idx < 0 ? NaN : parseT(st.forecast.times[idx])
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
  var cemaden24 = function (st) {
    var o = (st.source_observations || []).find(function (x) {
      return x && x.metric === 'chuva_acumulada_24h_mm' && String(x.source_status) === '0' && fin(x.value) && Number(x.value) >= 0;
    });
    return o ? { mm: Number(o.value), at: parseT(o.updated_at_utc), source: o.source || 'CEMADEN', url: o.source_url } : null;
  };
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
    return c ? { mm: c.mm, partial: false, src: 'CEMADEN 24 h' } : null;
  };
  var levelOk = function (st) {
    var l = st.level;
    return !!(l && (l.state === 'available' || l.state === 'partial') && fin(l.current_cm));
  };
  var hasObserved = function (st) { return !!(obsWindow(st, 72) || cemaden24(st) || levelOk(st)); };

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
      case 'level': return levelOk(st) ? Number(st.level.current_cm) : null;
    }
    return null;
  };
  var colorFor = function (v, val) {
    if (!fin(val)) return NODATA;
    var kind = VARS[v].kind, i;
    if (kind === 'level') return '#1d5fa0';
    var br = kind === 'prob' ? PROB_BREAKS : RAIN_BREAKS, cs = kind === 'prob' ? PROB_COLORS : RAIN_COLORS;
    for (i = 0; i < br.length; i++) if (val < br[i]) return cs[i];
    return cs[cs.length - 1];
  };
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
  var matches = function (st) {
    var f = state.filter;
    if (f === 'observed' && !(obsWindow(st, 72) || cemaden24(st))) return false;
    if (f === 'level' && !levelOk(st)) return false;
    if (['ANA', 'CEMADEN', 'INMET'].indexOf(f) >= 0 && !stNetworks(st).some(function (n) { return fold(n).indexOf(fold(f)) >= 0; })) return false;
    if (!state.query) return true;
    var hay = fold([st.name, st.code, st.id, st.upg_label, st.network, st.municipality, st.city].join(' '));
    return fold(state.query).split(/\s+/).every(function (q) { return hay.indexOf(q) >= 0; });
  };

  // ---------------------------------------------------------------- mapa
  function initMap() {
    var map = L.map('gis-map', { zoomControl: false, preferCanvas: true, minZoom: 6 }).setView([-29.05, -51.75], 8);
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);
    var bases = {
      'Mapa claro': L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 19, subdomains: 'abcd', attribution: '© OpenStreetMap · © CARTO'
      }),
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
    state.layer = L.layerGroup().addTo(map);
    state.layerControl = control;

    var ugs = fetch(BASE + 'ugs_g040.geojson', { cache: 'force-cache' }).then(function (r) { return r.json(); }).then(function (gj) {
      var lyr = L.geoJSON(gj, {
        style: { color: '#155c47', weight: 2, fill: true, fillColor: '#155c47', fillOpacity: 0.04 },
        interactive: false
      }).addTo(map);
      lyr.bringToBack();
      control.addOverlay(lyr, 'Sub-bacias G040 (7 UGs)');
      try { map.fitBounds(lyr.getBounds(), { padding: [20, 20] }); } catch (e) { /* mantém a vista inicial */ }
      fitForPanels(lyr.getBounds());
    }).catch(function () { /* camada opcional */ });
    fetch(BASE + 'sub_bacias_q040_enquadramento.geojson', { cache: 'force-cache' }).then(function (r) { return r.json(); }).then(function (gj) {
      var lyr = L.geoJSON(gj, { style: { color: '#4a7f6c', weight: 0.8, dashArray: '3 3', fill: false }, interactive: false });
      control.addOverlay(lyr, 'Sub-bacias de enquadramento (32)');
    }).catch(function () {});
    fetch(BASE + 'upgs_rs_175.geojson', { cache: 'force-cache' }).then(function (r) { return r.json(); }).then(function (gj) {
      gj.features = gj.features.filter(function (f) { return f.properties && f.properties.cod_bacia === 'G040'; });
      var lyr = L.geoJSON(gj, {
        style: { color: '#8a5a12', weight: 1, fill: false },
        onEachFeature: function (f, l) { l.bindTooltip(f.properties.upg || '', { sticky: true, className: 'gis-tip' }); }
      });
      control.addOverlay(lyr, 'UPGs da G040');
    }).catch(function () {});
    return ugs;
  }
  function fitForPanels(bounds) {
    if (!bounds || window.innerWidth <= 760) return;
    state.map.fitBounds(bounds, { paddingTopLeft: [330, 20], paddingBottomRight: [20, 20] });
  }

  function drawMarkers() {
    state.layer.clearLayers();
    state.markers = {};
    var v = state.variable;
    var rows = state.stations.filter(matches).map(function (st) { return { st: st, val: valueOf(st, v) }; });
    // Desenha os postos sem dado primeiro e os maiores valores por cima.
    rows.sort(function (a, b) { return (fin(a.val) ? a.val : -1) - (fin(b.val) ? b.val : -1); });
    rows.forEach(function (r) {
      var st = r.st, lat = num(st.latitude), lon = num(st.longitude);
      if (lat === null || lon === null) return;
      var isLevel = levelOk(st);
      var sel = state.selected && state.selected.id === st.id;
      var m = L.circleMarker([lat, lon], {
        radius: sel ? 10 : isLevel ? 8 : (fin(r.val) ? 6 : 4),
        color: sel ? '#f5a623' : isLevel ? '#0c2a22' : 'rgba(20,40,35,.55)',
        weight: sel ? 3 : isLevel ? 2.5 : 1,
        fillColor: colorFor(v, r.val), fillOpacity: fin(r.val) ? 0.95 : 0.6
      });
      m.bindTooltip('<b>' + esc(stLabel(st)) + '</b><br>' + esc(fmtVal(v, r.val)), { className: 'gis-tip', direction: 'top', offset: [0, -6] });
      m.on('click', function () { select(st.id, false); });
      m.addTo(state.layer);
      state.markers[st.id] = m;
    });
    renderList(rows);
    renderLegend();
  }

  function renderList(rows) {
    var v = state.variable;
    var list = rows.slice().sort(function (a, b) {
      var av = fin(a.val) ? a.val : -Infinity, bv = fin(b.val) ? b.val : -Infinity;
      return bv - av || stLabel(a.st).localeCompare(stLabel(b.st), 'pt-BR');
    });
    var withVal = list.filter(function (r) { return fin(r.val); }).length;
    $('gis-count').textContent = list.length + ' de ' + state.stations.length + ' postos · ' + withVal + ' com valor';
    var html = list.slice(0, 400).map(function (r) {
      var st = r.st, cur = state.selected && state.selected.id === st.id;
      return '<li><button type="button" data-id="' + esc(st.id) + '"' + (cur ? ' aria-current="true"' : '') + '>' +
        '<i class="dot" style="background:' + colorFor(v, r.val) + '"></i>' +
        '<span class="nm"><b>' + esc(stLabel(st)) + '</b><small>' + esc(stNetworks(st)[0] || '') + ' · ' + esc(st.code || '') + (st.upg_label ? ' · ' + esc(st.upg_label) : '') + '</small></span>' +
        '<span class="val' + (fin(r.val) ? '' : ' na') + '">' + esc(fin(r.val) ? fmtVal(v, r.val) : '—') + '</span></button></li>';
    }).join('');
    $('gis-list').innerHTML = html || '<li style="padding:12px;color:var(--muted)">Nenhum posto com esse filtro.</li>';
  }

  function renderLegend() {
    var v = state.variable, d = VARS[v], html = '<h4>' + esc(d.label) + '</h4>';
    if (d.kind === 'level') {
      html += '<div class="extra"><span><i style="background:#1d5fa0;border:2px solid #0c2a22"></i>posto com nível observado</span><span><i style="background:' + NODATA + '"></i>sem nível publicado</span></div>';
    } else {
      var br = d.kind === 'prob' ? PROB_BREAKS : RAIN_BREAKS, cs = d.kind === 'prob' ? PROB_COLORS : RAIN_COLORS;
      html += '<div class="ramp">' + cs.map(function (c, i) {
        var lab = i === 0 ? '<' + fmtN(br[0], br[0] < 1 ? 1 : 0) : (i === cs.length - 1 ? '≥' + fmtN(br[i - 1], 0) : fmtN(br[i - 1], br[i - 1] < 1 ? 1 : 0));
        return '<span><i style="background:' + c + '"></i><small>' + lab + '</small></span>';
      }).join('') + '</div>';
      html += '<div class="extra"><span>' + esc(d.unit) + '</span><span><i style="background:' + NODATA + '"></i>sem dado (não é zero)</span><span><i style="background:#fff;border:2.5px solid #0c2a22"></i>posto com nível</span></div>';
    }
    $('gis-legend').innerHTML = html;
  }

  // ---------------------------------------------------------------- detalhe
  function select(id, fly) {
    var st = state.byId[id];
    if (!st) return;
    state.selected = st;
    try { history.replaceState(null, '', '#posto=' + encodeURIComponent(id)); } catch (e) { /* sem histórico */ }
    drawMarkers();
    renderDetail(st);
    var lat = num(st.latitude), lon = num(st.longitude);
    if (fly && lat !== null && lon !== null) state.map.flyTo([lat, lon], Math.max(state.map.getZoom(), 10), { duration: 0.6 });
    if (window.innerWidth <= 760) { $('gis-left').classList.remove('open'); $('gis-toggle-left').setAttribute('aria-expanded', 'false'); }
  }

  function tile(label, value, note, cls) {
    return '<div class="tile ' + (cls || '') + '"><small>' + esc(label) + '</small><b>' + esc(value) + '</b>' + (note ? '<em title="' + esc(note) + '">' + esc(note) + '</em>' : '') + '</div>';
  }

  function renderDetail(st) {
    document.body.classList.add('has-detail');
    var panel = $('gis-detail');
    panel.hidden = false;
    $('gd-title').textContent = stLabel(st);
    var bits = [stNetworks(st).join(' · '), st.code ? 'código ' + st.code : '', st.upg_label || ''].filter(Boolean);
    $('gd-sub').textContent = bits.join(' · ');
    var html = '';
    var stale = feedStale(), gen = state.feed ? parseT(state.feed.generated_at_utc) : NaN;
    if (stale) {
      html += '<p class="gd-banner">Rodada de ' + esc(fmtT(gen)) + ' (' + esc(age(gen)) + '): a atualização automática está atrasada. ' +
        'A previsão abaixo é a da última rodada, a partir do próximo horário ainda futuro; a observação para no horário indicado em cada bloco.</p>';
    }
    html += sectionRain(st) + sectionForecastTable(st) + sectionLevel(st) + sectionMeteo(st) + sectionInfo(st);
    $('gd-body').innerHTML = html;
    $('gd-body').scrollTop = 0;
    bindDetail(st);
  }

  // --- Chuva: o que aconteceu e o que está previsto, na mesma régua (mm por 3 h)
  function sectionRain(st) {
    var obs = st.observed_rain && st.observed_rain.state === 'available' ? st.observed_rain : null;
    var c24 = cemaden24(st);
    var h = '<section class="gd-sec"><h3>Chuva que aconteceu</h3><div class="tiles">';
    [1, 3, 6, 12, 24, 48, 72].forEach(function (hh) {
      var w = obsWindow(st, hh);
      if (w) h += tile(hh + ' h', fmtMm(w.mm), w.complete ? 'completo' : w.valid + '/' + w.expected + ' h lidas', w.complete ? '' : 'part');
      else if (hh === 24 && c24) h += tile('24 h', fmtMm(c24.mm), 'CEMADEN · ' + age(c24.at));
      else if (obs || hh === 24) h += tile(hh + ' h', 'sem dado', '', 'na');
    });
    h += '</div>';
    if (obs) {
      var last = parseT(obs.last_closed_interval_end_utc);
      h += '<p class="gd-note">Série horária ' + esc((obs.source || '').split('·').slice(0, 2).join('·')) + ' · última hora fechada ' + esc(fmtT(last)) + ' (' + esc(age(last)) + '). * janela com horas faltando: o total é só das horas lidas.</p>';
    } else if (c24) {
      h += '<p class="gd-note">Acumulado de 24 h do painel CEMADEN, atualizado ' + esc(fmtT(c24.at)) + '. Este posto não publica série horária.</p>';
    } else {
      h += '<p class="gd-note">Este posto não publica chuva observada nesta rodada — <strong>sem dado não é zero</strong>.</p>';
    }
    h += '</section>';

    var ws = WINDOWS.map(function (hh) { return windowStats(st, hh); });
    h += '<section class="gd-sec"><h3>Chuva prevista <span class="pill' + (feedStale() ? ' warn">rodada atrasada' : ' ok">rodada atual') + '</span></h3><div class="tiles">';
    ws.forEach(function (s, i) {
      if (s.median === null) { h += tile('+' + WINDOWS[i] + ' h', 'sem dado', '', 'na'); return; }
      h += tile('+' + WINDOWS[i] + ' h', fmtMm(s.median), s.count > 1 ? 'modelos ' + fmtN(s.min, 0) + '–' + fmtN(s.max, s.max < 10 ? 1 : 0) : s.count + '/' + s.total + ' modelo', s.count < s.total ? 'part' : '');
    });
    var probs = metricMedians(st, 'precipitation_probability', 8).map(function (x) { return x.v; }).filter(fin);
    h += tile('Prob. 24 h', probs.length ? fmtN(Math.max.apply(null, probs), 0) + '%' : 'sem dado', 'máximo horário', probs.length ? '' : 'na');
    h += '</div><p class="gd-note">Valor grande = mediana dos ' + models().length + ' modelos; abaixo, a faixa entre o menor e o maior. A janela começa em ' +
      esc(fmtT(ws[0].start)) + '.</p></section>';

    h += '<section class="gd-sec"><h3>Passado e futuro · mm a cada 3 h <span class="seg" role="group" aria-label="Alcance da previsão no gráfico">' +
      '<button type="button" data-span="72" aria-pressed="' + (state.chartSpan === 72) + '">+72 h</button>' +
      '<button type="button" data-span="999" aria-pressed="' + (state.chartSpan !== 72) + '">até o fim</button></span></h3>' +
      '<div id="gd-rain-chart">' + rainChart(st) + '</div>' +
      '<div class="legend-row"><span><i style="background:var(--obs)"></i>observada (soma de 3 h)</span><span><i style="background:var(--fc)"></i>prevista · mediana</span><span><i style="background:var(--fc-range);height:2px"></i>faixa entre modelos</span></div>' +
      '<p class="gd-note">Toque ou passe o mouse sobre uma barra para ver o valor. Traço fino no zero = 0 mm; lacuna = sem leitura ou sem previsão para aquele horário.</p></section>';
    return h;
  }

  function rainBins(st) {
    var bins = [], obs = st.observed_rain;
    // Observado: soma das horas fechadas em blocos de 3 h alinhados a 00/03/06… UTC.
    if (obs && obs.state === 'available' && Array.isArray(obs.rows)) {
      var acc = {};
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
    h += '</tbody></table><p class="gd-note">mm acumulados a partir de ' + esc(fmtT(parseT(st.forecast.times[idx]))) +
      '. "—" = o modelo não cobre esse alcance (não é zero). Fonte: Open-Meteo, saída individual de cada modelo.</p></section>';
    return h;
  }

  function sectionLevel(st) {
    var l = st.level, src = (st.source_observations || []).find(function (o) { return o && o.metric === 'nivel_cemaden' && fin(o.value); });
    if (!levelOk(st)) {
      if (src) {
        return '<section class="gd-sec"><h3>Nível</h3><div class="tiles">' + tile('CEMADEN', fmtN(src.value, 2) + (src.unit ? ' ' + src.unit : ''), 'leitura do painel hidrológico') +
          '</div><p class="gd-note">Valor bruto do painel CEMADEN, sem série publicada neste feed.</p></section>';
      }
      return '';
    }
    var obsAt = parseT(l.observed_at_utc), fcs = Array.isArray(l.forecasts) ? l.forecasts : [];
    var h = '<section class="gd-sec"><h3>Nível do rio <span class="pill">experimental</span></h3><div class="tiles">' +
      tile('Agora', fmtN(l.current_cm, 0) + ' cm', fmtT(obsAt) + ' · ' + age(obsAt)) +
      tile('Tendência', l.trend_label || '—', fin(l.trend_cm_per_hour) ? (l.trend_cm_per_hour > 0 ? '+' : '') + fmtN(l.trend_cm_per_hour, 0) + ' cm/h' : '');
    fcs.forEach(function (f) { h += tile(f.label || 'RNA', fmtN(f.cm, 0) + ' cm', fmtT(parseT(f.time))); });
    if (fin(l.threshold_cm)) h += tile('Cota de pesquisa', fmtN(l.threshold_cm, 0) + ' cm', 'referência, não alerta');
    h += '</div>' + levelChart(l) + '<p class="gd-note">' + esc(l.message || '') + '</p></section>';
    return h;
  }

  function levelChart(l) {
    var pts = (l.series || []).map(function (p) { return { t: parseT(p.time), v: num(p.cm) }; }).filter(function (p) { return Number.isFinite(p.t) && p.v !== null; });
    if (pts.length < 2) return '';
    var fcs = (l.forecasts || []).map(function (f) { return { t: parseT(f.time), v: num(f.cm), c: f.color || '#7c3aed', lab: f.label }; }).filter(function (p) { return Number.isFinite(p.t) && p.v !== null; });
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
    if (showThr) s += '<line x1="' + L0 + '" x2="' + (W - R0) + '" y1="' + y(thr) + '" y2="' + y(thr) + '" stroke="var(--bad)" stroke-dasharray="5 3"/><text x="' + (W - R0) + '" y="' + (y(thr) - 3) + '" text-anchor="end" style="fill:var(--bad)">cota de pesquisa</text>';
    // linha observada, quebrando em lacunas > 1 h
    var path = '', prev = null;
    pts.forEach(function (p) { path += (prev && p.t - prev.t <= 3600000 ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1); prev = p; });
    s += '<path d="' + path + '" fill="none" stroke="var(--level)" stroke-width="2" stroke-linejoin="round"/>';
    var lastP = pts[pts.length - 1];
    fcs.forEach(function (f) {
      s += '<line x1="' + x(lastP.t) + '" y1="' + y(lastP.v) + '" x2="' + x(f.t) + '" y2="' + y(f.v) + '" stroke="' + esc(f.c) + '" stroke-width="1" stroke-dasharray="2 2"/>' +
        '<circle cx="' + x(f.t) + '" cy="' + y(f.v) + '" r="4.5" fill="' + esc(f.c) + '" stroke="var(--surface)" stroke-width="2"/>' +
        '<circle class="hit" cx="' + x(f.t) + '" cy="' + y(f.v) + '" r="10" data-tip="' + esc('<b>' + f.lab + '</b><br>' + fmtN(f.v, 0) + ' cm · ' + fmtT(f.t)) + '"/>';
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
      b.addEventListener('click', function () { select(b.getAttribute('data-goto'), true); });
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
    pill.className = 'pill ' + (stale ? (a > 180 ? 'bad' : 'warn') : 'ok');
    pill.textContent = stale ? 'rodada atrasada' : 'ao vivo';
    var sc = state.feed.scope || {};
    txt.textContent = 'Rodada ' + fmtT(gen) + ' (' + age(gen) + ') · ' + (sc.station_count || state.stations.length) + ' postos · ' +
      (sc.observed_any_station_count || '?') + ' com observação';
    txt.title = (state.feed.provenance && state.feed.provenance.message) || '';
  }

  function loadFeed() {
    var best = null, source = '';
    var tryOne = function (i) {
      if (i >= FEED_URLS.length) return Promise.resolve();
      var ctrl = new AbortController(), to = setTimeout(function () { ctrl.abort(); }, 30000);
      return fetch(FEED_URLS[i][1] + '?v=' + Date.now(), { cache: 'no-store', signal: ctrl.signal })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (d) {
          if (!d || !Array.isArray(d.stations) || !d.stations.length) throw new Error('snapshot inválido');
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
      if (state.feed && parseT(best.generated_at_utc) <= parseT(state.feed.generated_at_utc)) { renderStatus(); return false; }
      state.feed = best; state.source = source;
      state.stations = best.stations.filter(function (s) { return s && s.id; });
      state.byId = {}; state.colocated = {};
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
      if (state.selected) renderDetail(state.selected);
    }).catch(function (e) {
      $('gis-loading').hidden = true;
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
      if (b) select(b.getAttribute('data-id'), true);
    });
    $('gd-close').addEventListener('click', function () {
      $('gis-detail').hidden = true;
      document.body.classList.remove('has-detail', 'detail-full');
      $('gis-detail').classList.remove('full');
      state.selected = null;
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      drawMarkers();
    });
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
    // para não cobrir o mapa no celular.
    if (window.innerWidth > 760 && state.byId['ANA:86472600']) select('ANA:86472600', false);
  }

  function boot() {
    if (!window.L) { $('gis-loading').textContent = 'Não foi possível carregar a biblioteca do mapa (Leaflet).'; return; }
    initMap();
    initControls();
    initTooltip();
    refresh(true).then(initialSelection);
    setInterval(function () { refresh(false); }, REFRESH_MS);
    setInterval(renderStatus, 60000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
