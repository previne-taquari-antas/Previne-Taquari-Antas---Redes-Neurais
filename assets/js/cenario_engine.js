/* Motor municipal independente de Leaflet. Coordenadas GeoJSON WGS84. */
(function (root) {
  "use strict";
  const R = 6371000,
    rad = Math.PI / 180;
  function distance(a, b) {
    const x =
      Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 +
      Math.cos(a[1] * rad) *
        Math.cos(b[1] * rad) *
        Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  }
  const lerp = (a, b, t) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];
  function project(p, a, b) {
    const c = Math.cos(p[1] * rad),
      dx = (b[0] - a[0]) * c,
      dy = b[1] - a[1],
      den = dx * dx + dy * dy,
      t = den
        ? Math.max(
            0,
            Math.min(1, ((p[0] - a[0]) * c * dx + (p[1] - a[1]) * dy) / den),
          )
        : 0;
    const q = lerp(a, b, t);
    return { q, t, d: distance(p, q) };
  }
  function ring(p, r) {
    let yes = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i],
        b = r[j];
      if (project(p, a, b).d < 0.01) return true;
      if (
        a[1] > p[1] !== b[1] > p[1] &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
      )
        yes = !yes;
    }
    return yes;
  }
  function polygons(g) {
    return g.type === "Polygon"
      ? [g.coordinates]
      : g.type === "MultiPolygon"
        ? g.coordinates
        : [];
  }
  function inside(p, g) {
    return polygons(g).some(
      (poly) => ring(p, poly[0]) && !poly.slice(1).some((r) => ring(p, r)),
    );
  }
  function intersects(a, b, c, d) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      vx = d[0] - c[0],
      vy = d[1] - c[1],
      z = ux * vy - uy * vx;
    if (Math.abs(z) < 1e-15) return null;
    const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / z,
      u = ((c[0] - a[0]) * uy - (c[1] - a[1]) * ux) / z;
    return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9
      ? { t: Math.max(0, Math.min(1, t)), u: Math.max(0, Math.min(1, u)) }
      : null;
  }
  function lines(g) {
    if (g.type === "LineString") return [g.coordinates];
    if (g.type === "MultiLineString") return g.coordinates;
    return polygons(g).flat();
  }
  function near(p, features, margin) {
    return features.some(
      (f) =>
        (f.geometry.type === "Point" &&
          distance(p, f.geometry.coordinates) <= margin) ||
        inside(p, f.geometry) ||
        lines(f.geometry).some((l) =>
          l.some((q, i) => i && project(p, l[i - 1], q).d < margin),
        ),
    );
  }
  // Caixa [oeste, sul, leste, norte] de uma geometria.
  function caixa(g) {
    const b = [Infinity, Infinity, -Infinity, -Infinity],
      add = ([x, y]) => {
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
      };
    if (g.type === "Point") add(g.coordinates);
    else for (const l of lines(g)) l.forEach(add);
    return b;
  }
  // Graus que cobrem com folga uma distância em metros perto da latitude lat (para os índices abaixo).
  const grausLat = (m) => (m / 110540) * 1.1 + 1e-9,
    grausLon = (m, lat) =>
      (m /
        (111320 *
          Math.max(0.01, Math.cos(Math.min(89, Math.abs(lat)) * rad)))) *
        1.1 +
      1e-9;
  // near() com índice: só testa as feições cuja caixa, aumentada pela margem, contém o ponto. O resultado
  // é o mesmo de near(p, features, margin); muda só o tempo (antes, cada ponto percorria a camada inteira).
  function nearIndex(features, margin) {
    const size = 0.002,
      cells = new Map(),
      key = (i, j) => i + "," + j;
    for (const f of features) {
      const b = caixa(f.geometry);
      if (!(b[0] <= b[2])) continue;
      const lat = Math.max(Math.abs(b[1]), Math.abs(b[3])) + grausLat(margin),
        dx = grausLon(margin, lat),
        dy = grausLat(margin),
        e = [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy];
      for (let i = Math.floor(e[0] / size); i <= Math.floor(e[2] / size); i++)
        for (
          let j = Math.floor(e[1] / size);
          j <= Math.floor(e[3] / size);
          j++
        ) {
          const k = key(i, j);
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k).push({ f, e });
        }
    }
    return (p) => {
      const c = (
        cells.get(key(Math.floor(p[0] / size), Math.floor(p[1] / size))) || []
      ).filter(
        ({ e }) => p[0] >= e[0] && p[0] <= e[2] && p[1] >= e[1] && p[1] <= e[3],
      );
      return (
        c.length > 0 &&
        near(
          p,
          c.map((x) => x.f),
          margin,
        )
      );
    };
  }
  // hit() com índice: só testa as feições cuja caixa (aumentada pelo raio dos pontos, ou por poucos
  // centímetros nas linhas e polígonos) cruza a caixa do trecho. Mesmo resultado de hit(a, b, features).
  function hitIndex(features, pointRadius = 15) {
    const size = 0.002,
      cells = new Map(),
      key = (i, j) => i + "," + j,
      itens = [];
    for (const f of features) {
      const b = caixa(f.geometry);
      if (!(b[0] <= b[2])) continue;
      const m = f.geometry.type === "Point" ? pointRadius : 0.05,
        lat = Math.max(Math.abs(b[1]), Math.abs(b[3])) + grausLat(m),
        dx = grausLon(m, lat),
        dy = grausLat(m),
        it = { f, e: [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy] };
      itens.push(it);
      for (
        let i = Math.floor(it.e[0] / size);
        i <= Math.floor(it.e[2] / size);
        i++
      )
        for (
          let j = Math.floor(it.e[1] / size);
          j <= Math.floor(it.e[3] / size);
          j++
        ) {
          const k = key(i, j);
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k).push(it);
        }
    }
    if (!itens.length) return () => false;
    return (a, b) => {
      const w = Math.min(a[0], b[0]),
        e = Math.max(a[0], b[0]),
        s = Math.min(a[1], b[1]),
        n = Math.max(a[1], b[1]),
        vistos = new Set();
      for (let i = Math.floor(w / size); i <= Math.floor(e / size); i++)
        for (let j = Math.floor(s / size); j <= Math.floor(n / size); j++)
          for (const it of cells.get(key(i, j)) || [])
            if (it.e[0] <= e && it.e[2] >= w && it.e[1] <= n && it.e[3] >= s)
              vistos.add(it.f);
      return vistos.size > 0 && hit(a, b, [...vistos], pointRadius);
    };
  }
  function hit(a, b, features, pointRadius = 15) {
    return features.some((f) => {
      const g = f.geometry;
      if (g.type === "Point")
        return project(g.coordinates, a, b).d <= pointRadius;
      if (inside(a, g) || inside(b, g) || inside(lerp(a, b, 0.5), g))
        return true;
      return lines(g).some((l) =>
        l.some(
          (q, i) =>
            i &&
            (intersects(a, b, l[i - 1], q) ||
              project(a, l[i - 1], q).d < 0.01 ||
              project(b, l[i - 1], q).d < 0.01 ||
              project(l[i - 1], a, b).d < 0.01 ||
              project(q, a, b).d < 0.01),
        ),
      );
    });
  }
  function validate(input, kind, { allowEmpty = false } = {}) {
    if (!input || typeof input !== "object") throw Error("GeoJSON inválido.");
    const fs =
      input.type === "FeatureCollection"
        ? input.features
        : input.type === "Feature"
          ? [input]
          : [{ type: "Feature", properties: {}, geometry: input }];
    if (!Array.isArray(fs) || (!fs.length && !allowEmpty))
      throw Error("Camada vazia.");
    const allowed = {
      roads: ["LineString", "MultiLineString"],
      buildings: ["Point", "Polygon", "MultiPolygon"],
      flood: ["Polygon", "MultiPolygon"],
      eligible: ["Polygon", "MultiPolygon"],
      aoi: ["Polygon", "MultiPolygon"],
      destinations: ["Point", "Polygon", "MultiPolygon"],
      blocks: [
        "Point",
        "LineString",
        "MultiLineString",
        "Polygon",
        "MultiPolygon",
      ],
    }[kind];
    let count = 0,
      work = 0;
    function position(c) {
      if (
        !Array.isArray(c) ||
        c.length < 2 ||
        !c.every(Number.isFinite) ||
        Math.abs(c[0]) > 180 ||
        Math.abs(c[1]) > 90
      )
        throw Error(
          "Use coordenadas WGS84 (longitude, latitude) com a estrutura GeoJSON correta.",
        );
      if (++count > 500000)
        throw Error("Limite: 500 mil coordenadas por camada.");
      return c.slice(0, 2);
    }
    function line(c, min = 2) {
      if (!Array.isArray(c) || c.length < min)
        throw Error("Linha ou anel incompleto.");
      return c.map(position);
    }
    function simpleRing(r) {
      if (r[0][0] !== r.at(-1)[0] || r[0][1] !== r.at(-1)[1])
        throw Error("Polígono deve ter anéis fechados.");
      const seen = new Set(),
        segs = [],
        grid = new Map();
      let area = 0;
      const xs = r.map((p) => p[0]),
        ys = r.map((p) => p[1]),
        west = xs.reduce((a, b) => Math.min(a, b), Infinity),
        south = ys.reduce((a, b) => Math.min(a, b), Infinity),
        span = Math.max(
          xs.reduce((a, b) => Math.max(a, b), -Infinity) - west,
          ys.reduce((a, b) => Math.max(a, b), -Infinity) - south,
        ),
        cell = span / Math.max(1, Math.ceil(Math.sqrt(r.length)));
      if (!cell) throw Error("Anel sem área.");
      for (let i = 0; i < r.length - 1; i++) {
        const a = r[i],
          b = r[i + 1],
          key = a.join(",");
        if (seen.has(key) || distance(a, b) < 0.001)
          throw Error("Anel com vértices repetidos ou segmentos nulos.");
        seen.add(key);
        area +=
          (a[0] - r[0][0]) * (b[1] - r[0][1]) -
          (b[0] - r[0][0]) * (a[1] - r[0][1]);
        const candidates = new Set(),
          cells = [];
        for (
          let x = Math.floor((Math.min(a[0], b[0]) - west) / cell);
          x <= Math.floor((Math.max(a[0], b[0]) - west) / cell);
          x++
        )
          for (
            let y = Math.floor((Math.min(a[1], b[1]) - south) / cell);
            y <= Math.floor((Math.max(a[1], b[1]) - south) / cell);
            y++
          ) {
            if (++work > 3000000)
              throw Error(
                "Polígono muito complexo. Simplifique e valide a camada antes de importar.",
              );
            const k = x + "," + y;
            cells.push(k);
            for (const j of grid.get(k) || []) candidates.add(j);
          }
        for (const j of candidates) {
          if (j === i - 1 || (j === 0 && i === r.length - 2)) continue;
          const [c, d] = segs[j];
          if (
            intersects(a, b, c, d) ||
            project(a, c, d).d < 0.001 ||
            project(b, c, d).d < 0.001 ||
            project(c, a, b).d < 0.001 ||
            project(d, a, b).d < 0.001
          )
            throw Error(
              "Polígono com auto-interseção. Corrija a geometria antes de importar.",
            );
        }
        segs.push([a, b]);
        for (const k of cells) {
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(i);
        }
      }
      if (Math.abs(area) < 1e-16)
        throw Error("Anel sem área ou com auto-interseção.");
      return r;
    }
    function polygon(c) {
      if (!Array.isArray(c) || !c.length) throw Error("Polígono vazio.");
      const rings = c.map((r) => simpleRing(line(r, 4)));
      // A hole may touch its shell at one isolated point (valid OGC geometry).
      function relation(a, b) {
        let invalid = false;
        const contacts = new Set();
        for (let i = 1; i < a.length; i++)
          for (let j = 1; j < b.length; j++) {
            if (++work > 3000000)
              throw Error("Polígono muito complexo. Simplifique a camada.");
            const p = a[i - 1],
              q = a[i],
              r = b[j - 1],
              t = b[j];
            if (
              Math.max(p[0], q[0]) < Math.min(r[0], t[0]) ||
              Math.max(r[0], t[0]) < Math.min(p[0], q[0]) ||
              Math.max(p[1], q[1]) < Math.min(r[1], t[1]) ||
              Math.max(r[1], t[1]) < Math.min(p[1], q[1])
            )
              continue;
            const cross = intersects(p, q, r, t);
            if (cross) {
              if (
                cross.t > 1e-9 &&
                cross.t < 1 - 1e-9 &&
                cross.u > 1e-9 &&
                cross.u < 1 - 1e-9
              )
                invalid = true;
              contacts.add(
                lerp(p, q, cross.t)
                  .map((x) => x.toFixed(9))
                  .join(","),
              );
            } else if (
              project(r, p, q).d < 0.001 &&
              project(t, p, q).d < 0.001
            ) {
              const dx = q[0] - p[0],
                dy = q[1] - p[1],
                den = dx * dx + dy * dy;
              const u = ((r[0] - p[0]) * dx + (r[1] - p[1]) * dy) / den,
                v = ((t[0] - p[0]) * dx + (t[1] - p[1]) * dy) / den;
              const lo = Math.max(0, Math.min(u, v)),
                hi = Math.min(1, Math.max(u, v));
              if (hi > lo && distance(lerp(p, q, lo), lerp(p, q, hi)) > 0.001)
                invalid = true;
              if (hi >= lo)
                contacts.add(
                  lerp(p, q, lo)
                    .map((x) => x.toFixed(9))
                    .join(","),
                );
            }
          }
        return invalid || contacts.size > 1;
      }
      function samples(a, b) {
        const out = a.slice(0, -1);
        for (let i = 1; i < a.length; i++) {
          const ts = [0, 1];
          for (let j = 1; j < b.length; j++) {
            if (++work > 3000000)
              throw Error("Polígono muito complexo. Simplifique a camada.");
            const cross = intersects(a[i - 1], a[i], b[j - 1], b[j]);
            if (cross) ts.push(cross.t);
          }
          ts.sort((x, y) => x - y);
          for (let j = 1; j < ts.length; j++)
            if (ts[j] > ts[j - 1])
              out.push(lerp(a[i - 1], a[i], (ts[j] + ts[j - 1]) / 2));
        }
        return out;
      }
      const strictlyInside = (p, r) =>
        ring(p, r) && !r.some((q, i) => i && project(p, r[i - 1], q).d < 0.001);
      for (let i = 1; i < rings.length; i++) {
        if (
          relation(rings[i], rings[0]) ||
          samples(rings[i], rings[0]).some((p) => !ring(p, rings[0]))
        )
          throw Error("Furo fora do anel exterior ou cruzando seu limite.");
        for (let j = 1; j < i; j++)
          if (
            relation(rings[i], rings[j]) ||
            samples(rings[i], rings[j]).some((p) =>
              strictlyInside(p, rings[j]),
            ) ||
            samples(rings[j], rings[i]).some((p) => strictlyInside(p, rings[i]))
          )
            throw Error("Furos sobrepostos ou aninhados no polígono.");
      }
      return rings;
    }
    for (const f of fs) {
      if (
        !f ||
        f.type !== "Feature" ||
        !f.geometry ||
        !allowed?.includes(f.geometry.type)
      )
        throw Error("Geometria incompatível com " + kind + ".");
      if (
        f.properties != null &&
        (typeof f.properties !== "object" || Array.isArray(f.properties))
      )
        throw Error("Atributos GeoJSON inválidos.");
      const g = f.geometry,
        c = g.coordinates;
      if (g.type === "Point") g.coordinates = position(c);
      else if (g.type === "LineString") g.coordinates = line(c);
      else if (g.type === "Polygon") g.coordinates = polygon(c);
      else {
        if (!Array.isArray(c) || !c.length) throw Error("Geometria vazia.");
        g.coordinates = c.map(
          g.type === "MultiLineString" ? (x) => line(x) : polygon,
        );
      }
      f.properties = f.properties || {};
    }
    const out = { type: "FeatureCollection", features: fs };
    if (
      kind === "flood" &&
      input.metadata &&
      [
        "drainageThresholdM2",
        "drainageCells",
        "unresolvedCells",
        "totalCells",
      ].every(
        (key) =>
          Number.isFinite(input.metadata[key]) && input.metadata[key] >= 0,
      )
    )
      out.metadata = Object.fromEntries(
        [
          "drainageThresholdM2",
          "drainageCells",
          "unresolvedCells",
          "totalCells",
        ].map((key) => [key, input.metadata[key]]),
      );
    return out;
  }
  function representative(g) {
    if (g.type === "Point") return g.coordinates;
    const r = polygons(g)[0][0];
    let sx = 0,
      sy = 0,
      ar = 0;
    for (let i = 1; i < r.length; i++) {
      const a = r[i - 1],
        b = r[i],
        z = a[0] * b[1] - b[0] * a[1];
      ar += z;
      sx += (a[0] + b[0]) * z;
      sy += (a[1] + b[1]) * z;
    }
    const p = ar ? [sx / (3 * ar), sy / (3 * ar)] : r[0];
    if (inside(p, g)) return p;
    return r[0];
  }
  function graph(features, options) {
    let segments = [];
    const terminals = new Set(),
      sourceJunctions = new Map(),
      gradeGroups = new Map();
    const coordKey = (p) => p.map((v) => v.toFixed(7)).join(",");
    for (const f of features) {
      const p = f.properties || {},
        type = p.highway || "sem_classificacao";
      if (options.roadTypes?.length && !options.roadTypes.includes(type))
        continue;
      if (p.foot === "no" || p.access === "no") continue;
      const geometryLines = lines(f.geometry),
        rawIds = p.node_ids ?? p.osm_node_ids;
      const nodeLists =
        rawIds == null
          ? null
          : f.geometry.type === "MultiLineString"
            ? rawIds
            : [rawIds];
      if (
        nodeLists &&
        (!Array.isArray(nodeLists) || nodeLists.length !== geometryLines.length)
      )
        throw Error("node_ids deve acompanhar as coordenadas das vias.");
      const layer = Number.isFinite(Number(p.layer ?? 0))
        ? String(Number(p.layer ?? 0))
        : String(p.layer);
      for (const [lineIndex, l] of geometryLines.entries()) {
        const nodeIds = nodeLists?.[lineIndex];
        if (nodeIds && (!Array.isArray(nodeIds) || nodeIds.length !== l.length))
          throw Error("node_ids deve ter um identificador por coordenada.");
        if (nodeIds)
          l.forEach((position, i) => {
            const id = nodeIds[i];
            if (id == null) return;
            if (
              (typeof id !== "string" && typeof id !== "number") ||
              String(id).trim() === "" ||
              (typeof id === "number" && !Number.isSafeInteger(id))
            )
              throw Error("Identificador de nó inválido.");
            const key = coordKey(position);
            if (!sourceJunctions.has(key)) sourceJunctions.set(key, new Map());
            const byId = sourceJunctions.get(key),
              nodeId = String(id);
            if (!byId.has(nodeId)) byId.set(nodeId, new Set());
            byId.get(nodeId).add(layer);
          });
        terminals.add(l[0].map((v) => v.toFixed(7)).join(","));
        terminals.add(l[l.length - 1].map((v) => v.toFixed(7)).join(","));
        for (let i = 1; i < l.length; i++) {
          const a = l[i - 1],
            b = l[i];
          if (distance(a, b) < 0.05) continue;
          segments.push({
            a,
            b,
            ts: [0, 1],
            layer,
            level:
              layer +
              "|" +
              String(p.bridge || "no") +
              "|" +
              String(p.tunnel || "no"),
          });
        }
      }
    }
    // Only source node IDs can establish a junction between explicit levels.
    for (const [coord, byId] of sourceJunctions) {
      const groups = new Map();
      const find = (x) => {
        if (!groups.has(x)) groups.set(x, x);
        const p = groups.get(x);
        if (p !== x) groups.set(x, find(p));
        return groups.get(x);
      };
      let shared = false;
      for (const layers of byId.values())
        if (layers.size > 1) {
          shared = true;
          const list = [...layers];
          for (const layer of list.slice(1))
            groups.set(find(layer), find(list[0]));
        }
      if (shared) {
        for (const layer of groups.keys()) find(layer);
        gradeGroups.set(coord, groups);
        terminals.add(coord);
      }
    }
    for (const segment of segments)
      for (const area of options.clipAreas || [])
        for (const boundary of lines(area.geometry))
          for (let i = 1; i < boundary.length; i++) {
            const cross = intersects(
              segment.a,
              segment.b,
              boundary[i - 1],
              boundary[i],
            );
            if (cross) segment.ts.push(cross.t);
          }
    if (segments.length > 15000)
      throw Error("Recorte as vias para até 15 mil segmentos.");
    // Grade espacial para dividir cruzamentos no mesmo nível; pontes não viram cruzamentos em nível.
    const grid = new Map(),
      cell = 0.002;
    function cells(s) {
      const out = [];
      for (
        let x = Math.floor(Math.min(s.a[0], s.b[0]) / cell);
        x <= Math.floor(Math.max(s.a[0], s.b[0]) / cell);
        x++
      )
        for (
          let y = Math.floor(Math.min(s.a[1], s.b[1]) / cell);
          y <= Math.floor(Math.max(s.a[1], s.b[1]) / cell);
          y++
        ) {
          out.push(x + "," + y);
          if (out.length > 10000)
            throw Error("Segmento muito extenso; recorte a área.");
        }
      return out;
    }
    segments.forEach((s, i) => {
      const seen = new Set();
      for (const k of cells(s)) {
        for (const j of grid.get(k) || []) {
          if (seen.has(j)) continue;
          seen.add(j);
          const o = segments[j];
          if (o.level !== s.level) continue;
          const q = intersects(s.a, s.b, o.a, o.b);
          if (q) {
            s.ts.push(q.t);
            o.ts.push(q.u);
          } else {
            for (const p of [s.a, s.b]) {
              const x = project(p, o.a, o.b);
              if (x.d < 0.02) o.ts.push(x.t);
            }
            for (const p of [o.a, o.b]) {
              const x = project(p, s.a, s.b);
              if (x.d < 0.02) s.ts.push(x.t);
            }
          }
        }
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
    });
    const nodes = [],
      edges = [],
      ids = new Map();
    const node = (p, level, layer) => {
      const coord = coordKey(p),
        grade = gradeGroups.get(coord)?.get(layer) ?? layer,
        k = coord + "|" + (terminals.has(coord) ? "endpoint:" + grade : level);
      if (!ids.has(k)) {
        ids.set(k, nodes.length);
        nodes.push(p);
      }
      return ids.get(k);
    };
    for (const s of segments) {
      const ts = [...new Set(s.ts)].sort((a, b) => a - b);
      for (let i = 1; i < ts.length; i++) {
        const a = lerp(s.a, s.b, ts[i - 1]),
          b = lerp(s.a, s.b, ts[i]),
          n = Math.max(1, Math.ceil(distance(a, b) / 80));
        if (
          options.clipAreas?.length &&
          !options.clipAreas.some((area) =>
            inside(lerp(a, b, 0.5), area.geometry),
          )
        )
          continue;
        if (n > 30000 || nodes.length + n > 30000)
          throw Error("Recorte a rede para até 30 mil nós.");
        for (let j = 0; j < n; j++) {
          const p = lerp(a, b, j / n),
            q = lerp(a, b, (j + 1) / n);
          if (distance(p, q) > 0.05)
            edges.push([
              node(p, s.level, s.layer),
              node(q, s.level, s.layer),
              distance(p, q),
            ]);
        }
      }
    }
    if (!edges.length && (!options.clipAreas?.length || !segments.length))
      throw Error("Nenhuma via utilizável com os filtros escolhidos.");
    if (nodes.length > 30000)
      throw Error("Rede muito grande. Reduza a área de interesse.");
    return { nodes, edges };
  }
  class Heap {
    constructor() {
      this.h = [];
    }
    push(v) {
      let i = this.h.length;
      this.h.push(v);
      while (i) {
        const p = (i - 1) >> 1;
        if (this.h[p][0] <= v[0]) break;
        this.h[i] = this.h[p];
        i = p;
      }
      this.h[i] = v;
    }
    pop() {
      const top = this.h[0],
        v = this.h.pop();
      if (this.h.length) {
        let i = 0;
        while (i * 2 + 1 < this.h.length) {
          let j = i * 2 + 1;
          if (j + 1 < this.h.length && this.h[j + 1][0] < this.h[j][0]) j++;
          if (this.h[j][0] >= v[0]) break;
          this.h[i] = this.h[j];
          i = j;
        }
        this.h[i] = v;
      }
      return top;
    }
  }
  // t = custo (o tempo, mais caro dentro da mancha); s = tempo real a pé, em segundos.
  // Com fast, a árvore é a do menor tempo real (t continua sendo o custo desse caminho).
  function shortest(adj, start, fast = false, maxSeconds = Infinity) {
    const t = new Float32Array(adj.length).fill(Infinity),
      s = new Float64Array(adj.length).fill(Infinity),
      next = new Int32Array(adj.length).fill(-1),
      h = new Heap();
    t[start] = 0;
    s[start] = 0;
    h.push([0, start]);
    while (h.h.length) {
      const [v, u] = h.pop();
      if (v !== (fast ? s : t)[u]) continue;
      for (const [n, w, sec] of adj[u])
        if (fast ? s[u] + sec <= maxSeconds && s[u] + sec < s[n] : t[u] + w < t[n]) {
          t[n] = t[u] + w;
          s[n] = s[u] + sec;
          next[n] = u;
          h.push([fast ? s[n] : t[n], n]);
        }
    }
    return { t, s, next };
  }
  // Teste rápido de ponto dentro de uma camada de polígonos (grade de caixas).
  function pointIndex(features) {
    const items = [];
    for (const f of features)
      for (const poly of polygons(f.geometry)) {
        const b = [Infinity, Infinity, -Infinity, -Infinity];
        for (const [x, y] of poly[0]) {
          b[0] = Math.min(b[0], x);
          b[1] = Math.min(b[1], y);
          b[2] = Math.max(b[2], x);
          b[3] = Math.max(b[3], y);
        }
        if (b[0] <= b[2])
          items.push({ b, g: { type: "Polygon", coordinates: poly } });
      }
    const size = 0.002,
      cells = new Map(),
      key = (i, j) => i + "," + j;
    for (const it of items)
      for (
        let i = Math.floor(it.b[0] / size);
        i <= Math.floor(it.b[2] / size);
        i++
      )
        for (
          let j = Math.floor(it.b[1] / size);
          j <= Math.floor(it.b[3] / size);
          j++
        ) {
          const k = key(i, j);
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k).push(it);
        }
    return (p) =>
      (
        cells.get(key(Math.floor(p[0] / size), Math.floor(p[1] / size))) || []
      ).some(
        (it) =>
          p[0] >= it.b[0] &&
          p[0] <= it.b[2] &&
          p[1] >= it.b[1] &&
          p[1] <= it.b[3] &&
          inside(p, it.g),
      );
  }
  function elevationAt(terrain, p) {
    if (!terrain) return null;
    const { width, height, bbox, values } = terrain;
    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 1 ||
      height < 1 ||
      !bbox ||
      bbox.length !== 4 ||
      !bbox.every(Number.isFinite) ||
      !(bbox[2] > bbox[0] && bbox[3] > bbox[1]) ||
      !values ||
      values.length !== width * height
    )
      throw Error("Grade de elevação inválida.");
    const [w, s, e, n] = bbox;
    if (p[0] < w || p[0] > e || p[1] < s || p[1] > n) return null;
    const x = Math.max(
        0,
        Math.min(width - 1, ((p[0] - w) / (e - w)) * width - 0.5),
      ),
      y = Math.max(
        0,
        Math.min(height - 1, ((n - p[1]) / (n - s)) * height - 0.5),
      ),
      x0 = Math.floor(x),
      y0 = Math.floor(y),
      x1 = Math.min(width - 1, x0 + 1),
      y1 = Math.min(height - 1, y0 + 1),
      samples = [
        values[y0 * width + x0],
        values[y0 * width + x1],
        values[y1 * width + x0],
        values[y1 * width + x1],
      ];
    if (!samples.every((v) => typeof v === "number" && Number.isFinite(v)))
      return null;
    return (
      (samples[0] * (1 - (x - x0)) + samples[1] * (x - x0)) * (1 - (y - y0)) +
      (samples[2] * (1 - (x - x0)) + samples[3] * (x - x0)) * (y - y0)
    );
  }
  function walkStats(rows) {
    const ordered=rows.filter(b=>Number.isFinite(b.seconds) && b.people>0).slice().sort((a,b)=>a.seconds-b.seconds);
    const people=ordered.reduce((sum,b)=>sum+b.people,0);
    if(!people)return {people:0,meanSeconds:null,p90Seconds:null,maxSeconds:null};
    let cumulative=0,p90Seconds=null;
    for(const b of ordered){cumulative+=b.people;if(p90Seconds===null && cumulative>=people*.9)p90Seconds=b.seconds;}
    return {people,meanSeconds:ordered.reduce((sum,b)=>sum+b.people*b.seconds,0)/people,p90Seconds,maxSeconds:ordered.at(-1).seconds};
  }
  function plan(data, o) {
    for (const [kind, layer] of Object.entries(data))
      validate(layer, kind, {
        allowEmpty: !["roads", "buildings"].includes(kind),
      });
    const terrain = o.terrain || null,
      balanced = o.pointObjective === "balanced",
      higherGround = o.destinationPriority === "higher" && !!terrain,
      minimumGain = o.minElevationGain == null || o.minElevationGain === "" ? 1 : Number(o.minElevationGain),
      minimum = o.minElevation == null || o.minElevation === "" ? null : Number(o.minElevation),
      heightAt = p => elevationAt(terrain, p),
      flood = data.flood?.features || [],
      blocks = data.blocks?.features || [],
      aoi = data.aoi?.features || [],
      elig = data.eligible?.features || [];
    if (!data.roads || !data.buildings)
      throw Error("Importe vias e edificações antes de calcular.");
    if (minimum !== null && !Number.isFinite(minimum)) throw Error("Cota mínima inválida.");
    if (!Number.isFinite(minimumGain) || minimumGain < 0) throw Error("Diferença mínima de cota inválida.");
    if (minimum !== null && !terrain) throw Error("Carregue o relevo para verificar a cota mínima dos destinos.");
    if (!flood.length && !o.allBuildings)
      throw Error("Selecione uma mancha ou marque todas as edificações.");
    const speed = Number(o.speed),
      limit = Number(o.minutes) * 60,
      margin = Number(o.margin);
    if (
      ![speed, limit, margin].every(Number.isFinite) ||
      !(speed > 0 && limit > 0 && margin >= 0)
    )
      throw Error("Tempo, velocidade e afastamento inválidos.");
    const inArea = (p) => !aoi.length || aoi.some((f) => inside(p, f.geometry));
    function withinArea(p, q) {
      if (!aoi.length) return true;
      if (!inArea(p) || !inArea(q)) return false;
      const ts = [0, 1];
      for (const f of aoi)
        for (const l of lines(f.geometry))
          for (let i = 1; i < l.length; i++) {
            const cross = intersects(p, q, l[i - 1], l[i]);
            if (cross) ts.push(cross.t);
          }
      ts.sort((a, b) => a - b);
      return ts.every((t, i) => !i || inArea(lerp(p, q, (t + ts[i - 1]) / 2)));
    }
    // A ordem das feições no GeoJSON não é um parâmetro do planejamento.
    // Canoniza antes de criar nós, cruzamentos, amostras e desempates.
    const roads = balanced ? data.roads.features.map(f => ({f,key:JSON.stringify([
      f.geometry.type,f.geometry.coordinates,f.properties.layer ?? 0,
      f.properties.bridge ?? "no",f.properties.tunnel ?? "no",
      f.properties.node_ids ?? f.properties.osm_node_ids ?? null,
    ])})).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0).map(x=>x.f) : data.roads.features;
    const g = graph(roads, {
        ...o,
        clipAreas: aoi,
        roadTypes:
          typeof o.roadTypes === "string"
            ? o.roadTypes
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : o.roadTypes,
      }),
      adj = g.nodes.map(() => []),
      available = [];
    let removed = 0;
    const cruzaBloqueio = hitIndex(blocks),
      cruzaMancha = o.excludeFlood ? hitIndex(flood) : () => false;
    // Andar dentro da mancha custa mais na escolha do caminho: a rota sai dela pelo caminho
    // mais curto e não volta a entrar. O tempo mostrado continua sendo o real.
    const pen = Number(o.floodPenalty ?? 10),
      wetCost = Number.isFinite(pen) && pen > 1 ? pen : 1,
      wet =
        flood.length && !o.excludeFlood && wetCost > 1
          ? pointIndex(flood)
          : null;
    function wetShare(p, q, d) {
      if (!wet) return 0;
      const n = Math.max(1, Math.min(50, Math.round(d / 15)));
      let k = 0;
      for (let i = 0; i < n; i++) if (wet(lerp(p, q, (i + 0.5) / n))) k++;
      return k / n;
    }
    for (const [a, b, d] of g.edges) {
      const p = g.nodes[a],
        q = g.nodes[b];
      if (
        !withinArea(p, q) ||
        cruzaBloqueio(p, q) ||
        (o.excludeFlood && cruzaMancha(p, q))
      ) {
        removed++;
        continue;
      }
      const sec = d / speed,
        cost = sec * (1 + (wetCost - 1) * wetShare(p, q, d));
      adj[a].push([b, cost, sec]);
      adj[b].push([a, cost, sec]);
      available.push([a, b]);
    }
    // índice dos nós da rede: cada casa só compara com os nós a até snapMax dela (o mesmo resultado
    // de antes, quando comparava com todos os nós da rede)
    const snapMax = Number(o.snapMax || 150),
      latMax = g.nodes.reduce((m, q) => Math.max(m, Math.abs(q[1])), 0),
      cx = grausLon(snapMax, latMax + grausLat(snapMax)),
      cy = grausLat(snapMax),
      celulas = new Map();
    g.nodes.forEach((q, node) => {
      if (!adj[node].length) return;
      const k = Math.floor(q[0] / cx) + "," + Math.floor(q[1] / cy);
      if (!celulas.has(k)) celulas.set(k, []);
      celulas.get(k).push(node);
    });
    function snap(p) {
      let best = { node: -1, d: Infinity };
      const i0 = Math.floor(p[0] / cx),
        j0 = Math.floor(p[1] / cy),
        perto = [];
      for (let i = i0 - 1; i <= i0 + 1; i++)
        for (let j = j0 - 1; j <= j0 + 1; j++)
          perto.push(...(celulas.get(i + "," + j) || []));
      // mesma ordem de antes (índice do nó): no empate de distância vale o primeiro
      perto.sort((a, b) => a - b);
      for (const node of perto) {
        const q = g.nodes[node];
        const d = distance(p, q);
        if (
          d < best.d &&
          withinArea(p, q) &&
          !cruzaBloqueio(p, q) &&
          (!o.excludeFlood || !cruzaMancha(p, q))
        )
          best = { node, d };
      }
      return best.d <= snapMax ? best : { node: -1, d: Infinity };
    }
    const pertoDaMancha = nearIndex(flood, margin),
      pertoDaMancha2 = nearIndex(flood, Math.max(0.01, margin)),
      pertoDeBloqueio = nearIndex(blocks, 15);
    const buildings = data.buildings.features.map((f, i) => {
      const p = representative(f.geometry),
        props = f.properties || {},
        raw = props.pessoas ?? props.population ?? props.ocupantes,
        n = raw == null ? Number(o.peoplePerBuilding) : Number(raw);
      if (!Number.isFinite(n) || n <= 0)
        throw Error("População inválida na edificação " + (i + 1));
      return {
        id: String(f.id ?? props.id ?? i + 1),
        p,
        people: Math.ceil(n),
        elevation: heightAt(p),
        estimated: raw == null,
        required: inArea(p) && (o.allBuildings || pertoDaMancha(p)),
        ...snap(p),
      };
    });
    const safe = (p) =>
      inArea(p) &&
      !pertoDaMancha2(p) &&
      !pertoDeBloqueio(p) &&
      (!elig.length || elig.some((f) => inside(p, f.geometry))) &&
      (minimum === null || (heightAt(p) !== null && heightAt(p) >= minimum));
    const destinations = [],
      rejected = [];
    for (const f of o.mode === "automatico"
      ? []
      : data.destinations?.features || []) {
      const p = representative(f.geometry),
        props = f.properties || {},
        s = snap(p),
        raw = Object.hasOwn(props, "capacidade")
          ? props.capacidade
          : props.capacity,
        cap = raw == null || raw === "" ? null : Number(raw),
        rawOcc = Object.hasOwn(props, "ocupacao")
          ? props.ocupacao
          : props.occupancy,
        occ = rawOcc == null || rawOcc === "" ? null : Number(rawOcc),
        name = String(
          props.nome || props.name || "Destino " + (destinations.length + 1),
        );
      if (
        (cap !== null && (!Number.isInteger(cap) || cap < 0)) ||
        (occ !== null && (!Number.isInteger(occ) || occ < 0)) ||
        (cap !== null && occ !== null && occ > cap)
      )
        throw Error("Capacidade/ocupação inválida: " + name);
      if (!safe(p) || s.node < 0) {
        rejected.push({
          name,
          reason:
            "Fora dos critérios de elegibilidade, afastamento ou acesso à rede.",
        });
        continue;
      }
      destinations.push({
        p,
        ...s,
        name,
        elevation: heightAt(p),
        kind: props.tipo || "ponto_de_encontro",
        capacity: cap,
        remaining: cap === null ? Infinity : cap - (occ ?? 0),
        occupancy: occ,
        origin: "usuario",
      });
    }
    let automaticNodes = [];
    if (o.mode !== "manual") {
      const nodes = g.nodes
        .map((p, node) => ({ p, node, elevation: heightAt(p) }))
        .filter((x) => adj[x.node].length && safe(x.p) && (!higherGround || x.elevation !== null));
      automaticNodes = nodes;
      let candidates;
      if (higherGround) {
        // Soma altos locais a uma amostra de cobertura: um alto inacessível
        // não deve apagar as alternativas mais baixas de uma rede vizinha.
        const bins = new Map(),
          [w, s, e, n] = terrain.bbox;
        for (const node of nodes) {
          const key =
            Math.min(9, Math.floor(((node.p[0] - w) / (e - w)) * 10)) +
            "/" +
            Math.min(9, Math.floor(((node.p[1] - s) / (n - s)) * 10));
          if (!bins.has(key) || node.elevation > bins.get(key).elevation)
            bins.set(key, node);
        }
        const stride = Math.max(1, Math.ceil(nodes.length / 100));
        candidates = [
          ...new Map(
            [...nodes.filter((_, i) => i % stride === 0), ...bins.values()].map(
              (c) => [c.node, c],
            ),
          ).values(),
        ];
      } else {
        const stride = Math.max(1, Math.ceil(nodes.length / 200));
        candidates = nodes.filter((_, i) => i % stride === 0);
      }
      for (const [i, c] of candidates.entries()) {
        if (destinations.some((d) => d.node === c.node)) continue;
        destinations.push({
          ...c,
          d: 0,
          name: "Ponto sugerido " + (i + 1),
          kind: "ponto_de_encontro",
          capacity: null,
          remaining: Infinity,
          occupancy: 0,
          origin: "algoritmo",
        });
      }
    }
    if (destinations.length > 300)
      throw Error("Use até 300 destinos por cenário.");
    // Cada ponto guarda a árvore do caminho de menor custo (mais seco). O tempo do caminho mais
    // rápido só é calculado se faltar atender alguém; a árvore dele, no fim, se alguém usar.
    for (const d of destinations) {
      d.route = shortest(adj, d.node);
      d.assigned = [];
      d.used = 0;
    }
    const pending = new Set(
        buildings.map((b, i) => (b.required ? i : -1)).filter((i) => i >= 0),
      ),
      selected = [];
    // Caminho da casa até o ponto: o mais seco se couber no tempo; senão, o mais rápido.
    // Devolve null se nenhum couber.
    function way(d, b) {
      if (b.node < 0) return null;
      const extra = b.d / speed + d.d / speed,
        dry = d.route.s[b.node] + extra;
      if (dry <= limit)
        return { via: "route", sec: dry, cost: d.route.t[b.node] + extra };
      const quick = d.quick ? d.quick.s[b.node] + extra : Infinity;
      return quick <= limit
        ? { via: "fast", sec: quick, cost: d.quick.t[b.node] + extra }
        : null;
    }
    function permittedWay(d, b) {
      const w = way(d, b);
      return w &&
        (!higherGround || d.origin === "usuario" || verifiedGain(d,b)) &&
        (!o.enforceCapacity || (d.capacity !== null && d.occupancy !== null))
        ? w
        : null;
    }
    function feasible(d,b) {
      const w=permittedWay(d,b);
      return w && b.people<=d.remaining ? w : null;
    }
    function verifiedGain(d,b) {
      return b.elevation !== null && d.elevation !== null && d.elevation > b.elevation && d.elevation-b.elevation >= minimumGain;
    }
    function put(d, i, w) {
      const b = buildings[i];
      d.assigned.push(i);
      d.used += b.people;
      if (d.capacity !== null) d.remaining -= b.people;
      b.destination = selected.indexOf(d);
      b.seconds = w.sec;
      b.via = w.via;
    }
    function take(d) {
      const order = [...pending]
        .map((i) => [i, feasible(d, buildings[i])])
        .filter((x) => x[1])
        .sort((a, b) => a[1].sec - b[1].sec);
      for (const [i] of order) {
        const w = feasible(d, buildings[i]);
        if (!w) continue;
        put(d, i, w);
        pending.delete(i);
      }
    }
    function assign(d) {
      selected.push(d);
      take(d);
    }
    function greedy() {
      while (o.mode !== "manual" && pending.size) {
        let best = null,
          score = 0, bestSeconds = Infinity;
        for (const d of destinations) {
          if (selected.includes(d)) continue;
          let s = 0, seconds = 0;
          for (const i of pending) {
            const w = feasible(d,buildings[i]);
            if (w) { s += buildings[i].people; seconds += buildings[i].people*w.sec; }
          }
          if (s > 0 && (!best || (higherGround
            && !balanced ? d.elevation > best.elevation || (d.elevation === best.elevation && s > score)
            : s > score || (balanced && s === score && seconds < bestSeconds)))) {
            best = d;
            score = s;
            bestSeconds = seconds;
          }
        }
        if (!best) break;
        assign(best);
      }
    }
    for (const d of destinations.filter((d) => d.origin === "usuario"))
      assign(d);
    greedy();
    // Primeiro os pontos são escolhidos pelos caminhos secos; quem ficou sem destino tenta o
    // caminho mais rápido, mesmo passando pela mancha.
    if (wet && pending.size) {
      for (const d of destinations) {
        const q = shortest(adj, d.node, true);
        d.quick = { s: q.s, t: q.t };
      }
      for (const d of [...selected]) take(d);
      greedy();
    }
    // Uma amostra espacial pode ignorar o único acesso a terreno elegível.
    // Busca na rede os destinos dos moradores ainda pendentes antes de reduzir
    // a quantidade de locais. Mantém o limite de 300 candidatos do motor.
    if (balanced && o.mode !== "manual" && !o.enforceCapacity &&
      destinations.every(d=>d.capacity===null) && pending.size) {
      const component=new Int32Array(adj.length).fill(-1);
      let group=0;
      for(let node=0;node<adj.length;node++)if(component[node]<0){
        const stack=[node];component[node]=group;
        while(stack.length){const u=stack.pop();for(const [v] of adj[u])if(component[v]<0){component[v]=group;stack.push(v);}}
        group++;
      }
      const groups=new Map();
      for(const c of automaticNodes){const k=component[c.node];if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
      const missing=[...pending].sort((i,j)=>buildings[i].p[0]-buildings[j].p[0] || buildings[i].p[1]-buildings[j].p[1] || String(buildings[i].id).localeCompare(String(buildings[j].id)));
      for(const i of missing){
        if(!pending.has(i) || destinations.length>=300)continue;
        const b=buildings[i];if(b.node<0)continue;
        const eligible=(groups.get(component[b.node])||[]).filter(c=>!higherGround || verifiedGain(c,b));
        if(!eligible.length)continue;
        const fromOrigin=shortest(adj,b.node,true,Math.max(0,limit-b.d/speed));
        let best=null,seconds=limit+1e-8;
        for(const c of eligible){const sec=fromOrigin.s[c.node]+b.d/speed;if(sec<=limit && sec<seconds){best=c;seconds=sec;}}
        if(!best || destinations.some(d=>d.node===best.node))continue;
        const d={...best,d:0,name:"Ponto sugerido "+(g.nodes.length+best.node+1),kind:"ponto_de_encontro",capacity:null,remaining:Infinity,occupancy:0,origin:"algoritmo",assigned:[],used:0,route:shortest(adj,best.node)};
        if(wet){const q=shortest(adj,best.node,true);d.quick={s:q.s,t:q.t};}
        destinations.push(d);assign(d);
      }
    }
    // A escolha gulosa manda cada casa ao primeiro ponto escolhido que a alcança. Entre pontos sem
    // limite de vagas, passa cada casa ao de menor custo (o caminho mais curto e mais seco).
    const open = selected.filter((d) => d.capacity === null);
    if (open.length > 1) {
      for (const [i, b] of buildings.entries()) {
        const cur = selected[b.destination];
        if (!cur || cur.capacity !== null) continue;
        let best = cur,
          bw = feasible(cur, b) || { cost: Infinity };
        for (const d of open) {
          const w = d === cur ? null : feasible(d, b);
          if (w && (balanced ? w.sec < bw.sec : higherGround && d.elevation !== null && best.elevation !== null
            ? d.elevation > best.elevation || (d.elevation === best.elevation && w.cost < bw.cost)
            : w.cost < bw.cost)) {
            best = d;
            bw = w;
          }
        }
        if (best === cur) continue;
        cur.assigned.splice(cur.assigned.indexOf(i), 1);
        cur.used -= b.people;
        put(best, i, bw);
      }
      // pontos que ficaram sem casas saem da lista
      const kept = selected.filter(
        (d) => d.assigned.length || d.origin === "usuario",
      );
      if (kept.length < selected.length) {
        for (const b of buildings)
          if (b.destination != null)
            b.destination = kept.indexOf(selected[b.destination]);
        selected.splice(0, selected.length, ...kept);
      }
    }
    let alternatives = [], selectedAlternative = 0;
    // Instalações sem limite cadastral: cobertura primeiro, poucos locais e
    // trocas de um local por vez para reduzir o tempo ponderado por pessoas.
    // Locais cadastrados permanecem fixos. Capacidades finitas usam a seleção
    // e alocação anterior, sem relaxar vagas ou dividir famílias.
    if (balanced && o.mode !== "manual" && !o.enforceCapacity &&
      destinations.every(d => d.capacity === null)) {
      const ids = buildings.map((b,i)=>b.required?i:-1).filter(i=>i>=0),
        count = ids.length,
        weights = ids.map(i=>buildings[i].people),
        times = destinations.map(d=>Float64Array.from(ids,i=>feasible(d,buildings[i])?.sec ?? Infinity)),
        fast = destinations.map(d=>Uint8Array.from(ids,i=>feasible(d,buildings[i])?.via === "fast" ? 1 : 0)),
        fixed = destinations.map((d,i)=>d.origin === "usuario"?i:-1).filter(i=>i>=0),
        fixedSet = new Set(fixed);
      function evaluate(set) {
        const owners = new Int32Array(count).fill(-1), seconds = new Float64Array(count).fill(Infinity);
        let people = 0, total = 0, maximum = 0;
        for (let r=0;r<count;r++) {
          for (const c of set) if (times[c][r] < seconds[r]) { seconds[r]=times[c][r]; owners[r]=c; }
          if (owners[r]>=0) { people+=weights[r]; total+=weights[r]*seconds[r]; maximum=Math.max(maximum,seconds[r]); }
        }
        return {owners,seconds,people,total,maximum};
      }
      function prune(set) {
        let current=evaluate(set), changed=true;
        while(changed) {
          changed=false;
          let remove=-1, next=null;
          for(const c of set) {
            if(fixedSet.has(c))continue;
            const trial=evaluate(set.filter(x=>x!==c));
            if(trial.people===current.people && (!next || trial.total<next.total)) {remove=c;next=trial;}
          }
          if(remove>=0){set=set.filter(x=>x!==remove);current=next;changed=true;}
        }
        return set;
      }
      function improve(set) {
        // Limite de trabalho: mantém o cálculo interativo em áreas densas.
        let budget=20000000;
        for(let pass=0;pass<4 && count;pass++) {
          const current=evaluate(set), used=new Set(set), second=new Float64Array(count).fill(Infinity);
          for(let r=0;r<count;r++)for(const c of set)
            if(c!==current.owners[r] && times[c][r]<second[r])second[r]=times[c][r];
          let best=null, bestTotal=current.total;
          outer:for(const out of set) {
            if(fixedSet.has(out))continue;
            for(let c=0;c<destinations.length;c++) {
              if(used.has(c))continue;
              if((budget-=count)<0)break outer;
              let people=0,total=0;
              for(let r=0;r<count;r++) {
                const sec=Math.min(current.owners[r]===out?second[r]:current.seconds[r],times[c][r]);
                if(Number.isFinite(sec)){people+=weights[r];total+=weights[r]*sec;}
              }
              if(people===current.people && total<bestTotal-1e-6){best=[out,c];bestTotal=total;}
            }
          }
          if(!best)break;
          set=set.map(c=>c===best[0]?best[1]:c);
        }
        return set;
      }
      let base = selected.map(d=>destinations.indexOf(d));
      base=prune(improve(prune(base)));
      base=improve(base);
      const choices=[{set:base,extraPoints:0}];
      for(let extra=1;extra<=2 && count;extra++) {
        const previous=choices.at(-1).set, current=evaluate(previous), used=new Set(previous);
        let best=-1, bestTotal=current.total;
        for(let c=0;c<destinations.length;c++) {
          if(used.has(c))continue;
          let total=0;
          for(let r=0;r<count;r++)if(current.owners[r]>=0)
            total+=weights[r]*Math.min(current.seconds[r],times[c][r]);
          if(total<bestTotal-1e-6){best=c;bestTotal=total;}
        }
        if(best<0)break;
        const set=improve([...previous,best]), evaluated=evaluate(set);
        if(evaluated.people!==current.people)break;
        choices.push({set,extraPoints:extra});
      }
      alternatives=choices.map(c=>{const v=evaluate(c.set),stats=walkStats(ids.map((i,r)=>({people:weights[r],seconds:v.seconds[r]})));return {extraPoints:c.extraPoints,points:c.set.length,served:v.people,meanSeconds:stats.meanSeconds,p90Seconds:stats.p90Seconds,maxSeconds:stats.maxSeconds};});
      const wanted=Number(o.pointAlternative || 0), chosen=choices.find(c=>c.extraPoints===wanted)||choices[0];
      selectedAlternative=chosen.extraPoints;
      const evaluated=evaluate(chosen.set);
      selected.splice(0,selected.length,...chosen.set.map(i=>destinations[i]));
      for(const d of selected){d.assigned=[];d.used=0;}
      pending.clear();
      for(let r=0;r<count;r++) {
        const i=ids[r],b=buildings[i],c=evaluated.owners[r];
        delete b.destination;delete b.seconds;delete b.via;
        if(c<0)pending.add(i);
        else put(destinations[c],i,{sec:times[c][r],via:fast[c][r]?"fast":"route"});
      }
    }
    if (balanced && selected.some(d=>d.capacity!==null)) {
      function release(d,i) {
        const b=buildings[i];d.assigned.splice(d.assigned.indexOf(i),1);d.used-=b.people;
        if(d.capacity!==null)d.remaining+=b.people;
      }
      let budget=100000;
      // Realoca famílias já atendidas para abrir as vagas necessárias a uma
      // família pendente, sem perder atendimento nem dividir seus moradores.
      for(const i of [...pending]) {
        const b=buildings[i];
        for(const target of selected) {
          const w=permittedWay(target,b);
          if(!w || target.remaining>=b.people || (target.capacity!==null && target.capacity-(target.occupancy??0)<b.people))continue;
          const free=selected.map(d=>d.remaining), planned=[], moved=new Set();
          const ti=selected.indexOf(target);
          while(free[ti]<b.people && budget>0) {
            let best=null,extra=Infinity;
            for(const j of target.assigned) {
              if(moved.has(j))continue;
              const household=buildings[j];
              for(let k=0;k<selected.length;k++) {
                if(--budget<0)break;
                if(k===ti || free[k]<household.people)continue;
                const route=permittedWay(selected[k],household);
                const cost=route?(route.sec-household.seconds)*household.people:Infinity;
                if(cost<extra){extra=cost;best={j,k,route};}
              }
            }
            if(!best)break;
            moved.add(best.j);planned.push(best);
            free[ti]+=buildings[best.j].people;free[best.k]-=buildings[best.j].people;
          }
          if(free[ti]<b.people)continue;
          for(const move of planned){release(target,move.j);put(selected[move.k],move.j,move.route);}
          put(target,i,w);pending.delete(i);break;
        }
        if(budget<=0)break;
      }
      for(let pass=0;pass<3;pass++) {
        let changed=false;
        for(let i=0;i<buildings.length;i++) {
          const b=buildings[i];if(b.destination==null)continue;
          const current=selected[b.destination];let best=null,bestWay=null;
          for(const d of selected) {
            if(d===current)continue;
            const w=feasible(d,b);
            if(w && w.sec<b.seconds-1e-6 && (!bestWay || w.sec<bestWay.sec)){best=d;bestWay=w;}
          }
          if(best){release(current,i);put(best,i,bestWay);changed=true;}
        }
        // Trocas entre locais lotados também podem diminuir a média.
        let swaps=50000;
        for(let x=0;x<selected.length && swaps>0;x++)for(let y=x+1;y<selected.length && swaps>0;y++) {
          const a=selected[x],b=selected[y],left=a.assigned.slice().sort((i,j)=>buildings[j].seconds-buildings[i].seconds).slice(0,32),right=b.assigned.slice().sort((i,j)=>buildings[j].seconds-buildings[i].seconds).slice(0,32);
          for(const i of left)for(const j of right) {
            if(--swaps<0)break;
            const u=buildings[i],v=buildings[j];
            if(u.destination!==x || v.destination!==y || a.remaining+u.people<v.people || b.remaining+v.people<u.people)continue;
            const uw=permittedWay(b,u),vw=permittedWay(a,v);
            if(uw && vw && u.people*uw.sec+v.people*vw.sec<u.people*u.seconds+v.people*v.seconds-1e-6){release(a,i);release(b,j);put(b,i,uw);put(a,j,vw);changed=true;}
          }
        }
        for(const d of selected)take(d);
        if(!changed)break;
      }
      const kept=selected.filter(d=>d.origin==="usuario" || d.assigned.length);
      for(const b of buildings)if(b.destination!=null)b.destination=kept.indexOf(selected[b.destination]);
      selected.splice(0,selected.length,...kept);
    }
    for (const d of selected) {
      if (d.assigned.some((i) => buildings[i].via === "fast"))
        d.fast = shortest(adj, d.node, true);
      delete d.quick;
    }
    // Rota que entra na mancha depois de estar fora dela (50 m seguidos secos), como numa ponte
    // sobre o rio: fica marcada, para alguém conferir se a passagem estará aberta.
    if (wet)
      for (const b of buildings) {
        if (b.destination == null) continue;
        const d = selected[b.destination],
          tree = b.via === "fast" && d.fast ? d.fast : d.route;
        let n = b.node,
          fora = !wet(b.p),
          seco = 0,
          molhado = 0,
          guard = 0;
        while (n >= 0 && tree.next[n] >= 0 && guard++ < g.nodes.length) {
          const m = tree.next[n],
            p = g.nodes[n],
            q = g.nodes[m],
            dd = distance(p, q),
            k = Math.max(1, Math.min(100, Math.round(dd / 10)));
          for (let i = 0; i < k; i++)
            if (!wet(lerp(p, q, (i + 0.5) / k))) {
              seco += dd / k;
              if (seco >= 50) fora = true;
            } else {
              seco = 0;
              if (fora) molhado += dd / k;
            }
          n = m;
        }
        b.crossesFlood = molhado >= 30;
      }
    for (const i of pending) {
      const b = buildings[i];
      const reachable = destinations.filter((d) => way(d, b));
      b.reason =
        b.node < 0
          ? "Sem acesso à rede após os bloqueios"
          : higherGround && b.elevation === null
            ? "Cota da origem não verificada no relevo"
          : higherGround && reachable.length && reachable.every(d => d.origin !== "usuario" && !verifiedGain(d,b))
            ? "Sem destino com a diferença de cota exigida no tempo escolhido"
          : reachable.length
            ? "Sem capacidade disponível ou informada"
            : "Sem destino alcançável no tempo escolhido";
    }
    const required = buildings.filter((b) => b.required),
      assigned = required.filter((b) => b.destination != null),
      walking = walkStats(assigned);
    for(const d of selected)d.walking=walkStats(d.assigned.map(i=>buildings[i]));
    return {
      graph: g,
      available,
      removed,
      buildings,
      destinations: selected,
      rejected,
      alternatives,
      summary: {
        objective: balanced ? "balanced" : "legacy",
        selectedAlternative,
        meanWalkSeconds: walking.meanSeconds,
        p90WalkSeconds: walking.p90Seconds,
        maxWalkSeconds: walking.maxSeconds,
        inputBuildings: buildings.length,
        inAreaBuildings: buildings.filter((b) => inArea(b.p)).length,
        terrainUsed: !!terrain,
        destinationPriorityApplied: higherGround ? "higher" : "coverage",
        minElevationGain: higherGround ? minimumGain : null,
        elevationUnverified: selected.filter(d => d.elevation === null).length,
        unverifiedOrigins: required.filter(b => b.elevation === null).length,
        downhill: assigned.filter(b => b.elevation !== null && selected[b.destination].elevation !== null && selected[b.destination].elevation < b.elevation).length,
        required: required.length,
        assigned: assigned.length,
        unassigned: pending.size,
        crossing: assigned.filter((b) => b.crossesFlood).length,
        people: required.reduce((s, b) => s + b.people, 0),
        served: assigned.reduce((s, b) => s + b.people, 0),
        estimated: required.filter((b) => b.estimated).length,
        capacityVerified: selected.every(
          (d) => d.capacity !== null && d.occupancy !== null,
        ),
      },
      options: Object.fromEntries(
        Object.entries(o).filter(([key]) => key !== "terrain"),
      ),
      terrainSource: terrain?.source || null,
    };
  }
  function route(result, i) {
    const b = result.buildings[i];
    if (b.destination == null) return [];
    const d = result.destinations[b.destination],
      tree = b.via === "fast" && d.fast ? d.fast : d.route,
      out = [b.p];
    let n = b.node,
      guard = 0;
    while (n >= 0 && guard++ < result.graph.nodes.length) {
      out.push(result.graph.nodes[n]);
      n = tree.next[n];
    }
    out.push(d.p);
    return out;
  }
  const api = {
    distance,
    inside,
    hit,
    validate,
    representative,
    graph,
    plan,
    route,
    elevationAt,
    near,
    nearIndex,
    hitIndex,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.CenarioEngine = api;
})(typeof self !== "undefined" ? self : this);
