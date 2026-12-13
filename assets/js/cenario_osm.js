/* Bases abertas para qualquer lugar do mundo: procura de lugar (Nominatim) e ruas e edificações
   do OpenStreetMap (Overpass) para a área de interesse. Só monta consultas e converte respostas;
   quem chama a rede é a página (cenario_municipal.js). tests/test_cenario_osm_mundial.cjs. */
(function (raiz) {
  "use strict";
  const SERVIDORES = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  // A área não substitui os limites de edificações e trechos do motor.
  const AREA_MAX_KM2 = 300;
  // Orçamento de aquisição, separado da rede efetivamente necessária às rotas.
  const MAX_DOWNLOAD_BUILDINGS = 100000;
  const MAX_DOWNLOAD_SEGMENTS = 100000;
  // Compatibilidade com páginas antigas ainda em cache. A interface atual preserva o recorte.
  const AREA_AUTO_CROP_KM2 = 20;

  // área aproximada da caixa [oeste, sul, leste, norte] em km²
  function areaKm2([w, s, e, n]) {
    const lat = ((s + n) / 2) * (Math.PI / 180);
    return Math.abs((e - w) * 111.32 * Math.cos(lat) * (n - s) * 110.57);
  }
  // Extensão admitida pelo mapa Web Mercator e pelos serviços de aquisição.
  // Uma área junto de 180° deve ser dividida em caixas de um lado só da linha.
  function validaCaixa(caixa, { allowDegenerate = false, rasterMargin = false } = {}) {
    if (!Array.isArray(caixa) || caixa.length !== 4 || !caixa.every(Number.isFinite))
      throw Error("Área inválida: use oeste < leste e sul < norte, com coordenadas WGS84 finitas.");
    const [w,s,e,n] = caixa;
    if (w < -180 || e > 180 || w > 180 || e < -180 || s < -90 || n > 90 ||
        (allowDegenerate ? s > n : s >= n))
      throw Error("Área inválida: use oeste < leste e sul < norte, com coordenadas WGS84 finitas.");
    if (e-w > 180 || w-e > 180)
      throw Error("Essa área cruza a linha de data (longitude 180°). Divida o planejamento em áreas de um lado só dessa linha.");
    if (allowDegenerate ? w > e : w >= e)
      throw Error("Área inválida: use oeste < leste e sul < norte, com coordenadas WGS84 finitas.");
    // O pixel que cobre uma área aceita pode se estender um pouco além de 84°.
    // As consultas internas dessa margem continuam dentro do Web Mercator.
    const latitudeLimit = rasterMargin ? 85.0511287798066 : 84;
    if (s < -latitudeLimit || n > latitudeLimit)
      throw Error("Essa área fica além de 84° de latitude, fora do mapa e do relevo automático. Escolha uma área entre -84° e 84°.");
    return caixa.slice();
  }

  const caixaTxt = ([w, s, e, n]) =>
    `(${s.toFixed(6)},${w.toFixed(6)},${n.toFixed(6)},${e.toFixed(6)})`;
  // só linhas e margens de rio: a relação de um rio grande traria o rio inteiro, de fora da área.
  // geom(caixa) corta a geometria na caixa, pelo mesmo motivo.
  // rios: só etiquetas e geometria (a lista de nós não é usada; a resposta fica cerca de 20% menor)
  const RIOS = (bb) =>
    `(way["waterway"~"^(river|stream|canal)$"]${bb};way["natural"="water"]["water"~"^(river|canal)$"]${bb};way["waterway"="riverbank"]${bb};);out tags geom${bb};`;
  // ruas e edificações da caixa; com caixaRios, os rios vêm no mesmo pedido (menos idas ao servidor)
  function consulta(caixa, caixaRios) {
    const bb = caixaTxt(caixa);
    // Preserve footprints: a centre alone cannot prove whether the building
    // intersects the flood boundary, especially for large buildings/courtyards.
    return `[out:json][timeout:120];way["highway"]${bb}->.roads;.roads out body geom;node(w.roads)[~"^(barrier|access|foot|level|layer|entrance)$"~"."];out body;(way["building"]${bb};relation["building"]${bb};);out body geom;${caixaRios ? RIOS(caixaTxt(caixaRios)) : ""}`;
  }

  const anel = (g) => {
    const c = g.filter(Boolean).map((p) => [p.lon, p.lat]);
    if (c.length && (c[0][0] !== c.at(-1)[0] || c[0][1] !== c.at(-1)[1]))
      c.push(c[0]);
    return c;
  };
  const etiquetas = (el) => ({ ...(el.tags || {}), osm_id: el.id });
  function buildingRings(members, role) {
    const selected=members.filter(m=>(m.role||'outer')===role),
      usable=selected.filter(m=>Array.isArray(m.geometry)&&m.geometry.length>1&&m.geometry.every(p=>p&&Number.isFinite(p.lon)&&Number.isFinite(p.lat))),
      remaining=usable.map(m=>m.geometry.map(p=>[p.lon,p.lat])),out=[],same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
    let complete=usable.length===selected.length;
    while(remaining.length){
      const ring=remaining.shift().slice();
      while(!same(ring[0],ring.at(-1))){
        const i=remaining.findIndex(l=>same(ring.at(-1),l[0])||same(ring.at(-1),l.at(-1)));
        if(i<0)break;
        const line=remaining.splice(i,1)[0];if(!same(ring.at(-1),line[0]))line.reverse();ring.push(...line.slice(1));
      }
      if(ring.length>=4&&same(ring[0],ring.at(-1)))out.push(ring);
      else complete=false;
    }
    return {rings:out,complete};
  }
  function ringContains(p,r) {
    let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i][1]>p[1])!==(r[j][1]>p[1])&&
      p[0]<(r[j][0]-r[i][0])*(p[1]-r[i][1])/(r[j][1]-r[i][1])+r[i][0])yes=!yes;return yes;
  }

  function converte(osm) {
    const roads = [],
      buildings = [];
    const rios = [];
    const nodeTags = new Map((osm.elements || []).filter(el => el.type === "node" && el.tags)
      .map(el => [String(el.id), { ...el.tags }]));
    const validator = raiz.CenarioEngine?.validate ||
      (typeof module !== "undefined" && module.exports ? require("./cenario_engine.js").validate : null),
      relationBuildings = new Map(), representedWays = new Map();
    const buildingWays = new Map((osm.elements||[]).filter(el=>el.type==="way"&&el.tags?.building)
      .map(el=>[String(el.id),el]));
    const validBuilding = f => {
      if (!validator) return false;
      try { validator({type:"FeatureCollection",features:[f]},"buildings"); return true; }
      catch (_) { return false; }
    };
    const relationFallback = el => {
      // Prefer an independently usable exterior building over a second copy
      // at the relation's centre. Never invent a point from an open contour.
      const exteriorAvailable=(el.members||[]).some(member=>{
        if ((member.role||"outer")!=="outer" || member.type!=="way") return false;
        const way=buildingWays.get(String(member.ref));
        if (!way) return false;
        if (!Array.isArray(way.geometry)) return !!way.center &&
          Number.isFinite(way.center.lon)&&Number.isFinite(way.center.lat)&&
          Math.abs(way.center.lon)<=180&&Math.abs(way.center.lat)<=90;
        if (!way.geometry.every(p=>p&&Number.isFinite(p.lon)&&Number.isFinite(p.lat))) return false;
        return validBuilding({type:"Feature",properties:{},geometry:{type:"Polygon",
          coordinates:[way.geometry.map(p=>[p.lon,p.lat])]}});
      });
      if (exteriorAvailable || !el.center) return;
      const {lon,lat}=el.center;
      if (!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lon)>180||Math.abs(lat)>90) return;
      relationBuildings.set(el,{type:"Feature",id:"relation/"+el.id,properties:etiquetas(el),
        geometry:{type:"Point",coordinates:[lon,lat]}});
    };
    // Reconstruct first so input ordering cannot decide whether an exterior way
    // is counted twice. Only a complete, validated multipolygon may replace it.
    for (const el of osm.elements || []) {
      if (el.type !== "relation" || !el.tags?.building) continue;
      const outer=buildingRings(el.members||[],"outer"),inner=buildingRings(el.members||[],"inner"),
        polygons=outer.rings.map(r=>[r]);
      let complete=outer.complete&&inner.complete&&polygons.length>0;
      for (const hole of inner.rings) {
        const parent=polygons.find(poly=>ringContains(hole[0],poly[0]));
        if (parent) parent.push(hole); else complete=false;
      }
      const feature = polygons.length ? {
        type:"Feature",id:"relation/"+el.id,properties:etiquetas(el),
        geometry:polygons.length===1?{type:"Polygon",coordinates:polygons[0]}:{type:"MultiPolygon",coordinates:polygons},
      } : null;
      if (el.tags.type !== "multipolygon") {
        if (feature) relationBuildings.set(el,feature);
        continue;
      }
      if (!complete || !feature) { relationFallback(el); continue; }
      if (!validator) {
        relationBuildings.set(el,feature);
        continue; // Standalone browser: retain data, but do not suppress a way without validation.
      }
      if (!validBuilding(feature)) { relationFallback(el); continue; }
      const exteriorMembers=(el.members||[]).filter(member=>(member.role||"outer")==="outer");
      if (outer.rings.length===1 && exteriorMembers.length===1) {
        const member=exteriorMembers[0],way=member.type==="way" ? buildingWays.get(String(member.ref)) : null;
        if (way && (!Array.isArray(way.geometry) || way.geometry.every(Boolean) &&
          sameRing(way.geometry.map(p=>[p.lon,p.lat]),outer.rings[0]))) {
          const inherited={...way.tags},populationKeys=["pessoas","population","ocupantes"];
          // Relation population takes precedence across aliases as well. A
          // component's population is never copied into a multi-outer total.
          if (populationKeys.some(key=>Object.hasOwn(el.tags,key)))
            for (const key of populationKeys) delete inherited[key];
          feature.properties={...inherited,...etiquetas(el)};
        }
      }
      relationBuildings.set(el,feature);
      for (const member of el.members || [])
        if ((member.role||"outer")==="outer" && member.type==="way" && member.ref!=null) {
          const id=String(member.ref);
          if (!representedWays.has(id)) representedWays.set(id,[]);
          representedWays.get(id).push(member.geometry.map(p=>[p.lon,p.lat]));
        }
    }
    function sameRing(a,b) {
      if (a.length!==b.length || a.length<4) return false;
      const n=a.length-1,same=(p,q)=>p[0]===q[0]&&p[1]===q[1];
      for(let start=0;start<n;start++)if(same(a[0],b[start]))
        for(const direction of [1,-1])if(a.slice(0,n).every((p,i)=>same(p,b[(start+direction*i+n)%n])))return true;
      return false;
    }
    for (const el of osm.elements || []) {
      const t = el.tags || {};
      if (el.type === "way" && t.building && representedWays.has(String(el.id))) {
        const represented=representedWays.get(String(el.id));
        // A centre-only response is identified by its member ID. When a way
        // also supplies a footprint, require that footprint to agree as well.
        if (!Array.isArray(el.geometry) || el.geometry.every(Boolean) &&
          represented.some(r=>sameRing(el.geometry.map(p=>[p.lon,p.lat]),r))) continue;
      }
      // só o que é rio (o mesmo que a consulta pede): valas, açudes e lagoas não são drenagem do rio
      if (t.waterway || t.natural === "water") {
        if (
          /^(river|stream|canal|riverbank)$/.test(t.waterway || "") ||
          (t.natural === "water" && /^(river|canal)$/.test(t.water || ""))
        )
          rios.push(el);
        continue;
      }
      if (el.type==="relation" && t.building && t.type==="multipolygon" && !relationBuildings.has(el)) continue;
      if (t.building && el.center && !Array.isArray(el.geometry) && !(el.members||[]).some(m=>Array.isArray(m.geometry))) {
        buildings.push({
          type: "Feature",
          id: el.type + "/" + el.id,
          properties: etiquetas(el),
          geometry: {
            type: "Point",
            coordinates: [el.center.lon, el.center.lat],
          },
        });
        continue;
      }
      if (el.type === "way" && Array.isArray(el.geometry)) {
        if (t.highway && !t.building) {
          const ok = el.geometry.every(Boolean),
            coords = el.geometry.filter(Boolean).map((p) => [p.lon, p.lat]);
          if (coords.length < 2) continue;
          const props = etiquetas(el);
          // os nós do OSM dizem onde as ruas se ligam de verdade (pontes e túneis não se ligam por cima)
          if (
            ok &&
            Array.isArray(el.nodes) &&
            el.nodes.length === coords.length
          )
            props.osm_node_ids = el.nodes.map(String);
          if (props.osm_node_ids)
            props.osm_node_tags = props.osm_node_ids.map(id => nodeTags.get(id) || {});
          roads.push({
            type: "Feature",
            id: "way/" + el.id,
            properties: props,
            geometry: { type: "LineString", coordinates: coords },
          });
        } else if (t.building) {
          const c = el.geometry.every(Boolean) ? el.geometry.map(p=>[p.lon,p.lat]) : [];
          if (c.length >= 4 && c[0][0]===c.at(-1)[0] && c[0][1]===c.at(-1)[1])
            buildings.push({
              type: "Feature",
              id: "way/" + el.id,
              properties: etiquetas(el),
              geometry: { type: "Polygon", coordinates: [c] },
            });
        }
      } else if (el.type === "relation" && t.building) {
        const feature=relationBuildings.get(el);
        if (feature) buildings.push(feature);
      }
    }
    return {
      roads: { type: "FeatureCollection", features: roads },
      buildings: { type: "FeatureCollection", features: buildings },
      rios,
      data: osm.osm3s?.timestamp_osm_base || null,
    };
  }

  // reserva quando nenhum Overpass responde: o próprio servidor do OpenStreetMap entrega tudo o que
  // há numa caixa pequena (até 50 mil pontos). Vem sem geometria nas linhas; aqui ela é montada.
  const urlMapa = ([w, s, e, n]) =>
    `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w.toFixed(6)},${s.toFixed(6)},${e.toFixed(6)},${n.toFixed(6)}`;
  function deMapa(json) {
    const nos = new Map(),
      linhas = new Map(),
      elements = [];
    for (const el of json.elements || [])
      if (el.type === "node") nos.set(el.id, { lat: el.lat, lon: el.lon });
      else if (el.type === "way") linhas.set(el.id, el);
    const geom = (w) => (w.nodes || []).map((id) => nos.get(id) || null);
    for (const el of json.elements || []) {
      if (el.type === "node" && el.tags)
        elements.push(el);
      else if (el.type === "way" && el.tags)
        elements.push({ ...el, geometry: geom(el) });
      else if (el.type === "relation" && el.tags)
        elements.push({
          ...el,
          members: (el.members || []).map((m) =>
            m.type === "way" && linhas.has(m.ref)
              ? { ...m, geometry: geom(linhas.get(m.ref)) }
              : m,
          ),
        });
    }
    return { osm3s: json.osm3s, elements };
  }

  // O OpenStreetMap tem geometrias com defeito (um prédio cujo contorno se cruza, por exemplo) e uma só
  // não pode derrubar o download inteiro. valida(fc) é a validação da página, que lança erro.
  // Prédio com defeito vira um ponto no meio dele (as pessoas continuam lá); o resto sai da lista.
  function aproveita(fc, valida) {
    const features = [];
    let consertadas = 0,
      fora = 0;
    const passa = (f) => {
      try {
        valida({ type: "FeatureCollection", features: [f] });
        return true;
      } catch (e) {
        return false;
      }
    };
    for (const f of fc.features) {
      if (passa(f)) {
        features.push(f);
        continue;
      }
      const g = f.geometry,
        anel =
          g.type === "Polygon"
            ? g.coordinates[0]
            : g.type === "MultiPolygon"
              ? g.coordinates[0][0]
              : null;
      if (anel && anel.length) {
        const p = {
          ...f,
          geometry: {
            type: "Point",
            coordinates: [
              anel.reduce((t, c) => t + c[0], 0) / anel.length,
              anel.reduce((t, c) => t + c[1], 0) / anel.length,
            ],
          },
        };
        if (passa(p)) {
          features.push(p);
          consertadas++;
          continue;
        }
      }
      fora++;
    }
    return { fc: { type: "FeatureCollection", features }, consertadas, fora };
  }

  // Menos trechos por rua: tira os pontos de curva que mudam o traçado em menos de tolM metros.
  // Ficam as pontas e todo ponto onde duas ruas se encontram (os cruzamentos não mudam).
  function simplifica(roads, tolM = 4) {
    const usos = new Map();
    for (const f of roads.features)
      for (const id of f.properties.osm_node_ids || [])
        usos.set(id, (usos.get(id) || 0) + 1);
    const features = roads.features.map((f) => {
      const c = f.geometry.coordinates,
        ids = f.properties.osm_node_ids;
      if (
        f.geometry.type !== "LineString" ||
        c.length < 3 ||
        !ids ||
        ids.length !== c.length
      )
        return f;
      const kx = 111320 * Math.cos((c[0][1] * Math.PI) / 180),
        ky = 110570,
        fica = new Uint8Array(c.length);
      fica[0] = fica[c.length - 1] = 1;
      for (let i = 1; i < c.length - 1; i++)
        if (usos.get(ids[i]) > 1 || Object.keys(f.properties.osm_node_tags?.[i] || {}).length) fica[i] = 1;
      // Douglas-Peucker em cada pedaço entre dois pontos que ficam
      const pilha = [];
      let a = 0;
      for (let i = 1; i < c.length; i++)
        if (fica[i]) {
          if (i - a > 1) pilha.push([a, i]);
          a = i;
        }
      while (pilha.length) {
        const [i0, i1] = pilha.pop(),
          x0 = c[i0][0] * kx,
          y0 = c[i0][1] * ky,
          dx = c[i1][0] * kx - x0,
          dy = c[i1][1] * ky - y0,
          L2 = dx * dx + dy * dy;
        let pior = -1,
          dmax = tolM;
        for (let i = i0 + 1; i < i1; i++) {
          const px = c[i][0] * kx - x0,
            py = c[i][1] * ky - y0,
            t = L2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0,
            d = Math.hypot(px - t * dx, py - t * dy);
          if (d > dmax) {
            dmax = d;
            pior = i;
          }
        }
        if (pior > 0) {
          fica[pior] = 1;
          if (pior - i0 > 1) pilha.push([i0, pior]);
          if (i1 - pior > 1) pilha.push([pior, i1]);
        }
      }
      return {
        ...f,
        properties: {
          ...f.properties,
          osm_node_ids: ids.filter((_, i) => fica[i]),
          ...(f.properties.osm_node_tags ? { osm_node_tags: f.properties.osm_node_tags.filter((_, i) => fica[i]) } : {}),
        },
        geometry: {
          type: "LineString",
          coordinates: c.filter((_, i) => fica[i]),
        },
      };
    });
    return { type: "FeatureCollection", features };
  }

  // a área dividida em ladrilhos pequenos, para o servidor oficial (que só entrega áreas pequenas)
  function ladrilhos([w, s, e, n], passo = 0.02) {
    validaCaixa([w,s,e,n],{rasterMargin:true});
    if (!Number.isFinite(passo) || passo <= 0) throw Error("O tamanho dos ladrilhos deve ser um número positivo.");
    const nx = Math.max(1, Math.ceil((e - w) / passo)),
      ny = Math.max(1, Math.ceil((n - s) / passo)),
      dx = (e - w) / nx,
      dy = (n - s) / ny,
      out = [];
    if (nx*ny > 100000) throw Error("A área exige ladrilhos demais. Divida o planejamento em setores.");
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        out.push([w + i * dx, s + j * dy, w + (i + 1) * dx, s + (j + 1) * dy]);
    return out;
  }
  const quartos = ([w, s, e, n]) => {
    const mx = (w + e) / 2,
      my = (s + n) / 2;
    return [
      [w, s, mx, my],
      [mx, s, e, my],
      [w, my, mx, n],
      [mx, my, e, n],
    ];
  };
  // respostas de vários ladrilhos numa só, sem repetir o que aparece em dois deles
  function junta(partes) {
    const vistos = new Set(),
      elements = [];
    for (const p of partes)
      for (const el of p.elements || []) {
        const k = el.type + "/" + el.id;
        if (vistos.has(k)) continue;
        vistos.add(k);
        elements.push(el);
      }
    return { osm3s: partes.find((p) => p.osm3s)?.osm3s, elements };
  }

  // ruas e edificações só da área (o servidor oficial entrega a caixa maior, por causa dos rios)
  function recorta(r, [w, s, e, n]) {
    // entra o que encosta na área: a caixa da geometria cruza a caixa da área (uma avenida reta pode
    // atravessar a área sem ter nenhum ponto dentro dela)
    const algum = (g) => {
      let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
      // GeoJSON positions may have altitude. Walk the coordinate nesting rather than
      // assuming every multipart geometry is a MultiPolygon. Avoid spreading vertices
      // into Math.min/max: large imported footprints can exceed the argument limit.
      function visit(c) {
        if (typeof c[0] === "number" && typeof c[1] === "number") {
          west = Math.min(west, c[0]); east = Math.max(east, c[0]);
          south = Math.min(south, c[1]); north = Math.max(north, c[1]);
        } else for (const part of c) visit(part);
      }
      visit(g.coordinates);
      return east >= w && west <= e && north >= s && south <= n;
    };
    return {
      ...r,
      roads: {
        type: "FeatureCollection",
        features: r.roads.features.filter((f) => algum(f.geometry)),
      },
      buildings: {
        type: "FeatureCollection",
        features: r.buildings.features.filter((f) => algum(f.geometry)),
      },
    };
  }

  const urlLugar = (texto) =>
    "https://nominatim.openstreetmap.org/search?format=jsonv2&polygon_geojson=1&polygon_threshold=0.0005&limit=5&q=" +
    encodeURIComponent(texto);

  // respostas do Nominatim -> [{nome, caixa [o,s,l,n], limite (Polygon/MultiPolygon ou null)}]
  function lugares(lista) {
    return (lista || [])
      .map((r) => {
        const b = (r.boundingbox || []).map(Number);
        if (b.length !== 4 || !b.every(Number.isFinite)) return null;
        const g = r.geojson;
        return {
          nome: r.display_name || r.name || "",
          caixa: [b[2], b[0], b[3], b[1]],
          // ponto central do lugar (para um município, costuma ser o centro da cidade)
          centro:
            Number.isFinite(+r.lat) && Number.isFinite(+r.lon)
              ? [+r.lon, +r.lat]
              : null,
          limite:
            g && (g.type === "Polygon" || g.type === "MultiPolygon") ? g : null,
          // relação do OSM (município): permite achar a sede quando o ponto central cai no interior
          relacao: r.osm_type === "relation" && r.osm_id ? r.osm_id : null,
        };
      })
      .filter(Boolean)
      .filter((l, i, t) => t.findIndex((x) => x.nome === l.nome) === i);
  }

  // Sede do município: o Nominatim às vezes dá o centro geométrico do território (em Pelotas, a
  // 23 km da cidade). A relação no OSM costuma apontar a sede (admin_centre) ou o rótulo (label).
  const urlRelacao = (id) =>
    "https://api.openstreetmap.org/api/0.6/relation/" + id + ".json";
  const urlNo = (id) =>
    "https://api.openstreetmap.org/api/0.6/node/" + id + ".json";
  function sedeDaRelacao(resp) {
    const m = resp?.elements?.[0]?.members || [],
      no = (papel) => m.find((x) => x.type === "node" && x.role === papel);
    return (no("admin_centre") || no("label"))?.ref ?? null;
  }
  function pontoDoNo(resp, caixa) {
    const n = resp?.elements?.[0],
      p = [Number(n?.lon), Number(n?.lat)];
    return p.every(Number.isFinite) &&
      p[0] >= caixa[0] &&
      p[0] <= caixa[2] &&
      p[1] >= caixa[1] &&
      p[1] <= caixa[3]
      ? p
      : null;
  }

  // rios mapeados: a drenagem do HAND sem precisar da bacia inteira
  // o mesmo pedido em duas partes menores, para quando o servidor não dá conta dele inteiro
  function consultaPartes(caixa, caixaRios) {
    const bb = caixaTxt(caixa);
    return [
      `[out:json][timeout:120];way["highway"]${bb};out body geom;${caixaRios ? RIOS(caixaTxt(caixaRios)) : ""}`,
      `[out:json][timeout:120];(way["building"]${bb};relation["building"]${bb};);out tags center;`,
    ];
  }
  function consultaRios(caixa) {
    return `[out:json][timeout:90];${RIOS(caixaTxt(caixa))}`;
  }
  // células da grade (largura x altura sobre a caixa) por onde passa rio; devolve {mascara, celulas}
  // junta pedaços de linha pelas pontas e devolve só os anéis fechados (pedaço que não fecha não é preenchido)
  // Junta pedaços de linha pelas pontas. Pontos vazios (fora da caixa pedida) cortam o pedaço.
  // Devolve os anéis fechados e as cadeias que não fecharam.
  function aneis(pedacos) {
    const igual = (a, b) => a && b && a.lat === b.lat && a.lon === b.lon,
      livres = [],
      fechados = [],
      abertos = [];
    for (const g of pedacos) {
      let atual = [];
      for (const p of g) {
        if (p) atual.push(p);
        else {
          if (atual.length > 1) livres.push(atual);
          atual = [];
        }
      }
      if (atual.length > 1) livres.push(atual);
    }
    while (livres.length) {
      let anel = livres.shift();
      for (let mudou = true; mudou && !igual(anel[0], anel.at(-1)); ) {
        mudou = false;
        for (let i = 0; i < livres.length; i++) {
          const g = livres[i];
          if (igual(anel.at(-1), g[0])) anel = anel.concat(g.slice(1));
          else if (igual(anel.at(-1), g.at(-1)))
            anel = anel.concat(g.slice(0, -1).reverse());
          else if (igual(anel[0], g.at(-1))) anel = g.slice(0, -1).concat(anel);
          else if (igual(anel[0], g[0]))
            anel = g.slice(1).reverse().concat(anel);
          else continue;
          livres.splice(i, 1);
          mudou = true;
          break;
        }
      }
      if (anel.length >= 4 && igual(anel[0], anel.at(-1))) fechados.push(anel);
      else abertos.push(anel);
    }
    return { fechados, abertos };
  }
  function mascaraRios(osm, [w, s, e, n], largura, altura) {
    const m = new Uint8Array(largura * altura),
      cx = (lon) => ((lon - w) / (e - w)) * largura,
      cy = (lat) => ((n - lat) / (n - s)) * altura,
      marca = (x, y) => {
        x = Math.floor(x);
        y = Math.floor(y);
        if (x >= 0 && y >= 0 && x < largura && y < altura)
          m[y * largura + x] = 1;
      };
    function linha(g) {
      // pontos fora da caixa vêm vazios: o trecho que sai da área não é ligado em linha reta
      const pts = g;
      for (let i = 1; i < pts.length; i++) {
        if (!pts[i - 1] || !pts[i]) continue;
        const x0 = cx(pts[i - 1].lon),
          y0 = cy(pts[i - 1].lat),
          x1 = cx(pts[i].lon),
          y1 = cy(pts[i].lat),
          passos = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
        if (passos > 20000) continue;
        for (let k = 0; k <= passos; k++)
          marca(x0 + ((x1 - x0) * k) / passos, y0 + ((y1 - y0) * k) / passos);
      }
    }
    // Só o contorno que fecha é preenchido. Pedaço que não fecha (cortado pela borda da área ou parte
    // de um contorno maior) fica como linha: as duas margens e o eixo do rio já marcam a drenagem, e a
    // água entre elas fica na altura do rio no relevo.
    function preenche(pedacos) {
      for (const anel of aneis(pedacos).fechados) miolo(anel);
    }
    function miolo(g) {
      // interior do polígono de água, por varredura das linhas da grade
      const pts = g.filter(Boolean).map((p) => [cx(p.lon), cy(p.lat)]);
      if (pts.length < 3) return;
      const ys = pts.map((p) => p[1]),
        ya = Math.max(0, Math.floor(Math.min(...ys))),
        yb = Math.min(altura - 1, Math.ceil(Math.max(...ys)));
      for (let y = ya; y <= yb; y++) {
        const yc = y + 0.5,
          xs = [];
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i],
            [xj, yj] = pts[j];
          if (yi > yc !== yj > yc)
            xs.push(xi + ((yc - yi) * (xj - xi)) / (yj - yi));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2)
          for (
            let x = Math.max(0, Math.ceil(xs[k] - 0.5));
            x <= Math.min(largura - 1, Math.floor(xs[k + 1] - 0.5));
            x++
          )
            m[y * largura + x] = 1;
      }
    }
    for (const el of osm.elements || []) {
      const t = el.tags || {};
      if (el.type === "way" && Array.isArray(el.geometry)) {
        linha(el.geometry);
        if (t.natural === "water" || t.waterway === "riverbank")
          preenche([el.geometry]);
      } else if (el.type === "relation") {
        const fora = [];
        for (const mb of el.members || [])
          if (Array.isArray(mb.geometry)) {
            linha(mb.geometry);
            if (mb.role === "outer") fora.push(mb.geometry);
          }
        // o contorno de um rio largo vem em vários pedaços: só se preenche depois de fechado
        preenche(fora);
      }
    }
    let celulas = 0;
    for (const v of m) celulas += v;
    return { mascara: m, celulas };
  }

  // relevo do mundo todo que o navegador consegue ler direto (Terrain Tiles, formato terrarium)
  const RELEVO_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/",
    RELEVO_FONTE =
      "Terrain Tiles (AWS/Mapzen: SRTM e outras bases abertas, cerca de 30 m)";
  const tx = (lon, z) => ((lon + 180) / 360) * 2 ** z,
    ty = (lat, z) => {
      const r = (lat * Math.PI) / 180;
      return (
        ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z
      );
    };
  // maior zoom (até 13) em que a caixa cabe em poucos quadros
  function quadrosRelevo([w, s, e, n], maximo = 30) {
    validaCaixa([w,s,e,n],{rasterMargin:true});
    if (!Number.isInteger(maximo) || maximo < 1) throw Error("O limite de quadros do relevo deve ser um inteiro positivo.");
    for (let z = 13; z >= 5; z--) {
      const x0 = Math.min(2**z-1,Math.max(0,Math.floor(tx(w, z)))),
        x1 = Math.max(x0,Math.min(2**z-1,Math.ceil(tx(e, z)) - 1)),
        y0 = Math.min(2**z-1,Math.max(0,Math.floor(ty(n, z)))),
        y1 = Math.max(y0,Math.min(2**z-1,Math.ceil(ty(s, z)) - 1));
      if (x1 >= x0 && y1 >= y0 && (x1 - x0 + 1) * (y1 - y0 + 1) <= maximo) return { z, x0, x1, y0, y1 };
    }
    throw Error(
      "Área grande demais para buscar o relevo. Reduza a área de interesse.",
    );
  }
  // Grade do relevo presa aos pixels dos quadros (no zoom z): cada ponto da grade é um pixel do
  // relevo (ou a média de um bloco fixo de f × f pixels, em área grande). Assim a mesma rua cai
  // sempre no mesmo valor, qualquer que seja a área marcada; com uma grade solta, a escolha do
  // pixel mais próximo mudava o relevo em 1 a 2 m e a mancha mudava de casa em casa.
  function gradeRelevo(caixa, maxCelulas = 250000) {
    if (!Number.isInteger(maxCelulas) || maxCelulas < 1) throw Error("O limite de células do relevo deve ser um inteiro positivo.");
    const { z } = quadrosRelevo(caixa),
      P = 256,
      [w, s, e, n] = caixa,
      lon = (X) => (X / (P * 2 ** z)) * 360 - 180,
      lat = (Y) =>
        (Math.atan(Math.sinh(Math.PI * (1 - (2 * Y) / (P * 2 ** z)))) * 180) /
        Math.PI;
    // Divisores de 256 mantêm os blocos alinhados aos quadros, inclusive em
    // 180°. Um bloco de 3 pixels podia pedir um quadro inexistente além da borda.
    for (let f = 1; f <= P; f *= 2) {
      const world = P * 2 ** z,
        X0 = Math.max(0,Math.min(world-f,Math.floor((tx(w, z) * P) / f) * f)),
        X1 = Math.max(X0+f,Math.min(world,Math.ceil((tx(e, z) * P) / f) * f)),
        Y0 = Math.max(0,Math.min(world-f,Math.floor((ty(n, z) * P) / f) * f)),
        Y1 = Math.max(Y0+f,Math.min(world,Math.ceil((ty(s, z) * P) / f) * f)),
        width = (X1 - X0) / f,
        height = (Y1 - Y0) / f;
      if (width > 0 && height > 0 && width * height <= maxCelulas)
        return {
          z,
          f,
          X0,
          Y0,
          width,
          height,
          bbox: [lon(X0), lat(Y1), lon(X1), lat(Y0)],
          x0: Math.floor(X0 / P),
          x1: Math.floor((X1 - 1) / P),
          y0: Math.floor(Y0 / P),
          y1: Math.floor((Y1 - 1) / P),
        };
    }
    throw Error("O limite de células é baixo demais para amostrar esse recorte. Aumente o limite ou reduza a área.");
  }
  // metros a partir das cores de um ponto do quadro
  const alturaTerrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;
  // Transparência e o valor reservado não representam uma cota de terreno.
  const amostraTerrarium = (r,g,b,a=255) => {
    const value=alturaTerrarium(r,g,b);
    return a!==255 || value===-32768 ? NaN : value;
  };
  // caixa aumentada em volta da área (o rio e as margens costumam passar da borda)
  // Relevo e rios precisam de margem em volta da área: o rio muitas vezes passa logo fora dela, e sem
  // ele a mancha sai errada. Pelo menos minKm de cada lado.
  function folga([w, s, e, n], f = 0.25, minKm = 1.5) {
    validaCaixa([w,s,e,n],{allowDegenerate:true});
    if (![f,minKm].every(v=>Number.isFinite(v)&&v>=0)) throw Error("A margem do relevo deve ser finita e não negativa.");
    const kx = 111.32 * Math.cos((((s + n) / 2) * Math.PI) / 180),
      dx = Math.max((e - w) * f, minKm / kx),
      dy = Math.max((n - s) * f, minKm / 110.57);
    // perto da longitude 180° a folga para na linha de data (os servidores recusam longitude fora de ±180)
    return [Math.max(-180, w - dx), Math.max(-84, s - dy), Math.min(180, e + dx), Math.min(84, n + dy)];
  }
  const trechos = (roads) =>
    roads.features.reduce(
      (t, f) => t + (f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates])
        .reduce((sum,line)=>sum+Math.max(0,line.length-1),0),
      0,
    );

  const api = {
    consultaRios,
    consultaPartes,
    mascaraRios,
    RELEVO_URL,
    RELEVO_FONTE,
    tx,
    ty,
    aproveita,
    simplifica,
    urlMapa,
    ladrilhos,
    recorta,
    quartos,
    junta,
    deMapa,
    quadrosRelevo,
    gradeRelevo,
    alturaTerrarium,
    amostraTerrarium,
    folga,
    trechos,
    SERVIDORES,
    AREA_MAX_KM2,
    MAX_DOWNLOAD_BUILDINGS,
    MAX_DOWNLOAD_SEGMENTS,
    AREA_AUTO_CROP_KM2,
    areaKm2,
    validaCaixa,
    consulta,
    converte,
    urlLugar,
    lugares,
    urlRelacao,
    urlNo,
    sedeDaRelacao,
    pontoDoNo,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.CenarioOSM = api;
})(typeof self !== "undefined" ? self : this);
