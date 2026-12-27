/* Motor municipal independente de Leaflet. Coordenadas GeoJSON WGS84. */
(function (root) {
  "use strict";
  const R = 6371000,
    rad = Math.PI / 180;
  // Municipal DBF/GeoJSON field names frequently arrive in upper case. Normalize
  // only supported fields, keeping arbitrary attributes and human-readable text.
  const FIELD_NAMES = new Set(["id", "nome", "name", "tipo", "pessoas", "population", "ocupantes", "moradias",
    "capacidade", "capacity", "ocupacao", "occupancy", "highway", "access", "foot", "barrier",
    "locked", "layer", "level", "bridge", "tunnel", "building", "building:levels", "building:flats",
    "oneway:foot", "foot:forward", "foot:backward", "motorroad",
    "node_ids", "osm_node_ids", "osm_node_tags", "modelo"]);
  const TOKEN_FIELDS = new Set(["tipo", "highway", "access", "foot", "barrier", "locked",
    "bridge", "tunnel", "building", "oneway:foot", "foot:forward", "foot:backward", "motorroad"]);
  // Número em branco é "não informado", não é zero nem erro.
  const CAPACITY_FIELDS = new Set(["capacity", "capacidade", "occupancy", "ocupacao", "pessoas", "population", "ocupantes", "moradias"]);
  // Jeitos de dizer "não é ponte" nas bases municipais e da Geofabrik (F de falso).
  const NOT_STRUCTURE = new Set(["", "f", "false", "0", "n", "nao", "não", "none", "null"]);
  function canonicalProperties(input = {}) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return input || {};
    const fields = new Map(); let changed = false;
    for (const [key, raw] of Object.entries(input)) {
      const name = key.trim().toLowerCase();
      if (!FIELD_NAMES.has(name)) continue;
      let value = typeof raw === "string" && CAPACITY_FIELDS.has(name) && !raw.trim() ? null
        : typeof raw === "string" && TOKEN_FIELDS.has(name) ? raw.trim().toLowerCase()
        : typeof raw === "string" && ["layer", "level"].includes(name) ? raw.trim() : raw;
      if ((name === "bridge" || name === "tunnel") && NOT_STRUCTURE.has(String(value))) value = "no";
      if (name === "osm_node_tags" && Array.isArray(raw)) {
        const normalizeTags = list => {
          let modified = false;
          const next = list.map(tag => {
            const normalized = Array.isArray(tag) ? normalizeTags(tag) : canonicalProperties(tag);
            modified ||= normalized !== tag; return normalized;
          });
          return modified ? next : list;
        };
        value = normalizeTags(raw);
      }
      // Entre duas colunas do mesmo dado, a em branco não contradiz a preenchida.
      if (fields.has(name) && CAPACITY_FIELDS.has(name) && (fields.get(name) == null || value == null)) value = fields.get(name) ?? value;
      else if (fields.has(name) && JSON.stringify(fields.get(name)) !== JSON.stringify(value))
        throw Error("Campos equivalentes com valores diferentes: " + name + ". Revise a base antes de importar.");
      fields.set(name, value);
      changed ||= key !== name || value !== raw;
    }
    if (!changed) return input;
    const out = { ...input };
    for (const key of Object.keys(out))
      if (FIELD_NAMES.has(key.trim().toLowerCase())) delete out[key];
    for (const [name, value] of fields) out[name] = value;
    return out;
  }
  // Limite da rede de ruas do cálculo. Um recorte de 2,7 km em cidade muito densa (Jacarta) passa de 36 mil nós.
  const MAX_REDE = 60000,
    REDE_GRANDE = "A rede de ruas desta área passa de 60 mil nós, o limite do cálculo. Marque uma área menor.";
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
  // Linhas longas (um mapa oficial de inundação tem anéis com dezenas de milhares de vértices) ganham uma
  // quadrícula dos seus trechos na primeira consulta. ring(), near(), hit() e geometryIntersects() olham só
  // os trechos perto do ponto, com o mesmo resultado de percorrer a linha inteira.
  const LONG_LINE = 200, segmentGrids = new WeakMap();
  function segmentGrid(l) {
    let g = segmentGrids.get(l);
    if (g && g.length === l.length && g.last === l[l.length - 1]) return g;
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of l) {
      if (x < box[0]) box[0] = x;
      if (y < box[1]) box[1] = y;
      if (x > box[2]) box[2] = x;
      if (y > box[3]) box[3] = y;
    }
    const side = Math.ceil(Math.sqrt(l.length)), dx = (box[2] - box[0]) / side || 1, dy = (box[3] - box[1]) / side || 1,
      col = x => Math.max(0, Math.min(side, Math.floor((x - box[0]) / dx))),
      row = y => Math.max(0, Math.min(side, Math.floor((y - box[1]) / dy))),
      cells = new Map(), rows = Array.from({ length: side + 1 }, () => []);
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i], x1 = col(Math.max(a[0], b[0])), y1 = row(Math.max(a[1], b[1]));
      for (let y = row(Math.min(a[1], b[1])); y <= y1; y++) {
        rows[y].push(i);
        for (let x = col(Math.min(a[0], b[0])); x <= x1; x++) {
          const k = x * (side + 1) + y, list = cells.get(k);
          if (list) list.push(i); else cells.set(k, [i]);
        }
      }
    }
    g = { length: l.length, last: l[l.length - 1], box, side, col, row, cells, rows };
    segmentGrids.set(l, g);
    return g;
  }
  // Trechos (índice do vértice final) cujas células tocam a caixa [w, s, e, n].
  function segmentsAt(l, w, s, e, n) {
    const g = segmentGrid(l), out = new Set();
    if (w > g.box[2] || e < g.box[0] || s > g.box[3] || n < g.box[1]) return out;
    for (let x = g.col(w), x1 = g.col(e), y1 = g.row(n); x <= x1; x++)
      for (let y = g.row(s); y <= y1; y++) for (const i of g.cells.get(x * (g.side + 1) + y) || []) out.add(i);
    return out;
  }
  const someOf = (set, test) => { for (const i of set) if (test(i)) return true; return false; };
  function ring(p, r) {
    let yes = false;
    if (r.length > LONG_LINE) {
      const x = grausLon(0.01, p[1]), y = grausLat(0.01), g = segmentGrid(r);
      if (someOf(segmentsAt(r, p[0] - x, p[1] - y, p[0] + x, p[1] + y), i => project(p, r[i - 1], r[i]).d < 0.01)) return true;
      if (p[1] < g.box[1] || p[1] > g.box[3]) return false;
      for (const i of g.rows[g.row(p[1])]) {
        const a = r[i], b = r[i - 1];
        if (a[1] > p[1] !== b[1] > p[1] &&
          p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
      }
      return yes;
    }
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
        lines(f.geometry).some((l) => {
          if (l.length <= LONG_LINE) return l.some((q, i) => i && project(p, l[i - 1], q).d < margin);
          const x = grausLon(margin, Math.abs(p[1]) + grausLat(margin)), y = grausLat(margin);
          return someOf(segmentsAt(l, p[0] - x, p[1] - y, p[0] + x, p[1] + y), i => project(p, l[i - 1], l[i]).d < margin);
        }),
    );
  }
  // Caixa [oeste, sul, leste, norte] de uma geometria.
  function caixa(g) {
    const b = [Infinity, Infinity, -Infinity, -Infinity],
      add = ([x, y]) => { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); };
    if (g.type === "Point") add(g.coordinates);
    else for (const l of lines(g)) l.forEach(add);
    return b;
  }
  // Graus que cobrem com folga uma distância em metros perto da latitude lat (para os índices abaixo).
  const grausLat = (m) => (m / 110540) * 1.1 + 1e-9,
    grausLon = (m, lat) => (m / (111320 * Math.max(0.01, Math.cos(Math.min(89, Math.abs(lat)) * rad)))) * 1.1 + 1e-9;
  // Grade com a caixa de cada feição aumentada por m (graus com folga): cada consulta só olha as feições cuja
  // caixa toca a dela. Usada por nearIndex e hitIndex, que dão o mesmo resultado de near e hit.
  function gradeCaixas(features, folga) {
    const size = 0.002, cells = new Map(), key = (i, j) => i + "," + j;
    let n = 0;
    for (const f of features) {
      const b = caixa(f.geometry);
      if (!(b[0] <= b[2])) continue;
      const m = folga(f), lat = Math.max(Math.abs(b[1]), Math.abs(b[3])) + grausLat(m),
        dx = grausLon(m, lat), dy = grausLat(m), it = { f, e: [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy] };
      n++;
      for (let i = Math.floor(it.e[0] / size); i <= Math.floor(it.e[2] / size); i++)
        for (let j = Math.floor(it.e[1] / size); j <= Math.floor(it.e[3] / size); j++) {
          const k = key(i, j);
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k).push(it);
        }
    }
    return { n, perto(w, s, e, nn) {
      const vistos = new Set();
      for (let i = Math.floor(w / size); i <= Math.floor(e / size); i++)
        for (let j = Math.floor(s / size); j <= Math.floor(nn / size); j++)
          for (const it of cells.get(key(i, j)) || [])
            if (it.e[0] <= e && it.e[2] >= w && it.e[1] <= nn && it.e[3] >= s) vistos.add(it.f);
      return [...vistos];
    } };
  }
  // near() com índice: o mesmo resultado de near(p, features, margin), sem percorrer a camada inteira.
  function nearIndex(features, margin) {
    const g = gradeCaixas(features, () => margin);
    return (p) => { const c = g.perto(p[0], p[1], p[0], p[1]); return c.length > 0 && near(p, c, margin); };
  }
  // hit() com índice: o mesmo resultado de hit(a, b, features, pointRadius).
  function hitIndex(features, pointRadius = 15) {
    const g = gradeCaixas(features, (f) => (f.geometry.type === "Point" ? pointRadius : 0.05));
    if (!g.n) return () => false;
    return (a, b) => {
      const c = g.perto(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
      return c.length > 0 && hit(a, b, c, pointRadius);
    };
  }
  function hit(a, b, features, pointRadius = 15) {
    return features.some((f) => {
      const g = f.geometry;
      if (g.type === "Point")
        return project(g.coordinates, a, b).d <= pointRadius;
      if (inside(a, g) || inside(b, g) || inside(lerp(a, b, 0.5), g))
        return true;
      return lines(g).some((l) => {
        const touches = (i) =>
          i &&
          (intersects(a, b, l[i - 1], l[i]) ||
            project(a, l[i - 1], l[i]).d < 0.01 ||
            project(b, l[i - 1], l[i]).d < 0.01 ||
            project(l[i - 1], a, b).d < 0.01 ||
            project(l[i], a, b).d < 0.01);
        if (l.length <= LONG_LINE) return l.some((_, i) => touches(i));
        const x = grausLon(0.01, Math.max(Math.abs(a[1]), Math.abs(b[1]))), y = grausLat(0.01);
        return someOf(segmentsAt(l, Math.min(a[0], b[0]) - x, Math.min(a[1], b[1]) - y, Math.max(a[0], b[0]) + x, Math.max(a[1], b[1]) + y), touches);
      });
    });
  }
  // Exact footprint membership, without the safety distance used for destinations.
  // The tiny coordinate tolerance only resolves shared boundaries; it is not a buffer.
  // Edificação sem cadastro de população: o OpenStreetMap diz o tipo (building=*) e às vezes os andares.
  // Cobertura, garagem, galpão, ruína e obra não são moradia e não entram na demanda.
  const NOT_DWELLING = new Set(["roof", "garage", "garages", "carport", "shed", "ruins", "construction",
    "parking", "storage_tank", "silo", "greenhouse", "bunker", "toilets", "transformer_tower",
    "service", "water_tower", "tank", "kiosk", "bridge", "cowshed", "sty", "barn", "stable", "farm_auxiliary"]);
  function zeroPopulation(props = {}) {
    const raw = props.pessoas ?? props.population ?? props.ocupantes;
    return raw === 0 || typeof raw === "string" && raw.trim() !== "" && Number(raw) === 0;
  }
  // Número de domicílios do cadastro (coluna moradias). Fora de 0 a 5.000 não é uma contagem.
  function dwellingsOf(props) {
    const n = props.moradias == null || props.moradias === "" ? NaN : Number(props.moradias);
    return Number.isInteger(n) && n >= 0 && n <= 5000 ? n : null;
  }
  function notDwelling(props = {}) {
    // A municipal register may explicitly record a vacant building. It has
    // known zero demand, even when its footprint intersects the flood.
    if (zeroPopulation(props)) return true;
    if ((props.pessoas ?? props.population ?? props.ocupantes) != null) return false;
    if (dwellingsOf(props) != null) return dwellingsOf(props) === 0;
    return NOT_DWELLING.has(String(props.building || "").toLowerCase());
  }
  // Prédio de apartamentos: uma moradia a cada 100 m² de cada andar (no máximo 400). Sem os andares, conta 3:
  // em 980 cidades do mundo, dois terços estão sem esse dado, e os que têm ficam em 3 (primeiro quarto) e 4 (metade).
  // O resto conta uma moradia, com o número de pessoas por edificação das opções.
  const ASSUMED_FLOORS = 3, SHARED_BUILDING = new Set(["apartments", "dormitory"]);
  function flatsOf(props) {
    // building:flats é a contagem do próprio mapa; zero ali costuma ser dado que falta, não prédio vazio.
    const n = props["building:flats"] == null || props["building:flats"] === "" ? NaN : Number(props["building:flats"]);
    return Number.isInteger(n) && n > 0 && n <= 5000 ? n : null;
  }
  function assumesFloors(f) {
    const props = f.properties || {};
    return SHARED_BUILDING.has(String(props.building || "").toLowerCase()) && /Polygon$/.test(f.geometry?.type || "") &&
      !(Number.parseFloat(props["building:levels"]) >= 1) && dwellingsOf(props) == null && flatsOf(props) == null;
  }
  function householdsIn(f) {
    const props = f.properties || {}, type = String(props.building || "").toLowerCase(), shared = SHARED_BUILDING.has(type),
      levels = assumesFloors(f) ? ASSUMED_FLOORS : Number.parseFloat(props["building:levels"]), dwellings = dwellingsOf(props) ?? flatsOf(props);
    if (dwellings != null) return Math.max(1, dwellings);
    if (!(levels >= (shared ? 1 : 2)) || !/Polygon$/.test(f.geometry?.type || "")) return 1;
    if (!["apartments", "residential", "dormitory"].includes(type) && !(["yes", ""].includes(type) && levels >= 4)) return 1;
    // Pátio interno (anel de dentro) não é andar; prédio em várias partes soma todas.
    let floorM2 = 0;
    for (const poly of polygons(f.geometry)) poly.forEach((ring, r) => {
      const kx = 111320 * Math.cos(ring[0][1] * rad), ky = 110540;
      let a = 0;
      for (let i = 1; i < ring.length; i++)
        a += ((ring[i - 1][0] - ring[0][0]) * kx) * ((ring[i][1] - ring[0][1]) * ky) -
          ((ring[i][0] - ring[0][0]) * kx) * ((ring[i - 1][1] - ring[0][1]) * ky);
      floorM2 += (r ? -1 : 1) * Math.abs(a) / 2;
    });
    return Math.max(1, Math.min(400, Math.round(Math.min(levels, 60) * floorM2 / 100)));
  }
  function geometryBounds(g) {
    if (g.type === "Point") return [...g.coordinates, ...g.coordinates];
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const line of lines(g)) for (const [x,y] of line.length > LONG_LINE ? [segmentGrid(line).box.slice(0,2),segmentGrid(line).box.slice(2)] : line) {
      b[0]=Math.min(b[0],x); b[1]=Math.min(b[1],y);
      b[2]=Math.max(b[2],x); b[3]=Math.max(b[3],y);
    }
    return b;
  }
  function geometryIntersects(a,b) {
    const eps=1e-12, boxA=geometryBounds(a),boxB=geometryBounds(b),
      overlap=(x,y)=>x[0]<=y[2]+eps&&x[2]+eps>=y[0]&&x[1]<=y[3]+eps&&x[3]+eps>=y[1],
      cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]),
      on=(p,x,y)=>Math.abs(cross(x,y,p))<=eps*Math.max(eps,Math.abs(y[0]-x[0]),Math.abs(y[1]-x[1])) &&
        p[0]>=Math.min(x[0],y[0])-eps&&p[0]<=Math.max(x[0],y[0])+eps&&p[1]>=Math.min(x[1],y[1])-eps&&p[1]<=Math.max(x[1],y[1])+eps;
    if (!overlap(boxA,boxB)) return false;
    const folga=1e-9, around=(l,p,q)=>l.length>LONG_LINE
      ? segmentsAt(l,Math.min(p[0],q[0])-folga,Math.min(p[1],q[1])-folga,Math.max(p[0],q[0])+folga,Math.max(p[1],q[1])+folga) : null;
    const inRing=(p,r)=>{
      let yes=false;
      if(r.length>LONG_LINE) {
        const g=segmentGrid(r);
        if(p[1]>=g.box[1]&&p[1]<=g.box[3])for(const i of g.rows[g.row(p[1])])if((r[i][1]>p[1])!==(r[i-1][1]>p[1]) &&
          p[0]<(r[i-1][0]-r[i][0])*(p[1]-r[i][1])/(r[i-1][1]-r[i][1])+r[i][0])yes=!yes;
        return yes;
      }
      for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i][1]>p[1])!==(r[j][1]>p[1]) &&
        p[0]<(r[j][0]-r[i][0])*(p[1]-r[i][1])/(r[j][1]-r[i][1])+r[i][0])yes=!yes;
      return yes;
    };
    const contains=(p,g)=>{
      if(g.type==='Point')return Math.abs(p[0]-g.coordinates[0])<=eps&&Math.abs(p[1]-g.coordinates[1])<=eps;
      for(const line of lines(g)) {
        const near=around(line,p,p);
        if(near){if(someOf(near,i=>on(p,line[i-1],line[i])))return true;}
        else for(let i=1;i<line.length;i++)if(on(p,line[i-1],line[i]))return true;
      }
      return polygons(g).some(poly=>inRing(p,poly[0])&&!poly.slice(1).some(r=>inRing(p,r)));
    };
    if(a.type==='Point')return contains(a.coordinates,b);
    if(b.type==='Point')return contains(b.coordinates,a);
    const aa=lines(a),bb=lines(b);
    if(aa.some(l=>contains(l[0],b))||bb.some(l=>contains(l[0],a)))return true;
    const meet=(p,q,r,s)=>on(p,r,s)||on(q,r,s)||on(r,p,q)||on(s,p,q)||
      cross(p,q,r)*cross(p,q,s)<0&&cross(r,s,p)*cross(r,s,q)<0;
    for(const x of aa)for(const y of bb) {
      const [few,many]=x.length>y.length?[y,x]:[x,y];
      for(let i=1;i<few.length;i++) {
        const near=around(many,few[i-1],few[i]);
        if(near){if(someOf(near,j=>meet(few[i-1],few[i],many[j-1],many[j])))return true;}
        else for(let j=1;j<many.length;j++)if(meet(few[i-1],few[i],many[j-1],many[j]))return true;
      }
    }
    return false;
  }
  // Node attributes are positional. A flattened or truncated list must not
  // silently lose a gate, and two ID aliases must describe the same topology.
  function checkRoadNodes(geometry, props, coordinates) {
    const ls = lines(geometry), lists = {};
    for (const field of ["node_ids", "osm_node_ids", "osm_node_tags"]) {
      if (props[field] == null) continue;
      const rows = geometry.type === "MultiLineString" ? props[field] : [props[field]],
        tags = field === "osm_node_tags";
      if (!Array.isArray(rows) || rows.length !== ls.length ||
          rows.some((row,i) => !Array.isArray(row) || row.length !== ls[i].length))
        throw Error(tags ? "Metadados de nós inválidos: osm_node_tags deve acompanhar cada coordenada das vias, com um objeto ou null por nó." : "node_ids deve ter um identificador por coordenada.");
      for (const row of rows) for (const value of row) {
        if (value == null) continue;
        if (tags ? typeof value !== "object" || Array.isArray(value)
          : !["string","number"].includes(typeof value) || !String(value).trim() ||
            typeof value === "number" && !Number.isSafeInteger(value))
          throw Error(tags ? "Metadados de nós inválidos: osm_node_tags deve acompanhar cada coordenada das vias, com um objeto ou null por nó." : "Identificador de nó inválido.");
      }
      lists[field] = rows;
    }
    const normalized = rows => rows.map(row => row.map(id => id == null ? null : String(id)));
    if (lists.node_ids && lists.osm_node_ids &&
        JSON.stringify(normalized(lists.node_ids)) !== JSON.stringify(normalized(lists.osm_node_ids)))
      throw Error("node_ids e osm_node_ids descrevem conexões diferentes. Revise a base antes de importar.");
    const ids = lists.node_ids || lists.osm_node_ids;
    if (coordinates && ids) ids.forEach((row,j) => row.forEach((id,i) => {
      if (id == null) return;
      const key = String(id), position = ls[j][i], signature = position[0]+","+position[1],
        record = coordinates.records.get(key);
      if (record?.seen.has(signature)) return;
      // Compare all distinct positions, so acceptance cannot depend on which
      // road was imported or sorted first. Exact repeated coordinates are O(1).
      for (const previous of record?.points || []) {
        if (++coordinates.work > 2000000)
          throw Error("Metadados de nós muito complexos. Revise identificadores repetidos com coordenadas diferentes.");
        if (distance(previous, position) > 0.05)
          throw Error("Mesmo identificador OSM com coordenadas diferentes.");
      }
      if (record) { record.points.push(position); record.seen.add(signature); }
      else coordinates.records.set(key, {points:[position],seen:new Set([signature])});
    }));
  }
  function capacityValues(props, fallbackName = "Destino") {
    const raw = Object.hasOwn(props, "capacidade") ? props.capacidade : props.capacity,
      rawOcc = Object.hasOwn(props, "ocupacao") ? props.ocupacao : props.occupancy,
      parse = value => value == null || typeof value === "string" && !value.trim() ? null
        : ["number","string"].includes(typeof value) ? Number(value) : NaN,
      cap = parse(raw), occ = parse(rawOcc);
    if (cap !== null && (!Number.isInteger(cap) || cap < 0) ||
        occ !== null && (!Number.isInteger(occ) || occ < 0) ||
        cap !== null && occ !== null && occ > cap)
      throw Error("Capacidade/ocupação inválida: " + String(props.nome || props.name || fallbackName));
    return {cap,occ};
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
    // Legacy GeoJSON may declare a CRS even when its numeric coordinates fit
    // longitude/latitude bounds. Check the whole layer before changing features.
    function checkCRS(object) {
      if (!object || !Object.hasOwn(object, "crs")) return;
      const crs = object.crs, name = crs?.properties?.name;
      if (crs?.type !== "name" || typeof name !== "string" ||
          !/^(?:EPSG:4326|urn:(?:x-)?ogc:def:crs:EPSG:(?:[0-9]+(?:\.[0-9]+)*)?:4326|urn:(?:x-)?ogc:def:crs:OGC:(?:[0-9]+(?:\.[0-9]+)*)?:CRS84|https?:\/\/www\.opengis\.net\/def\/crs\/(?:EPSG\/0\/4326|OGC\/1\.3\/CRS84))$/i.test(name))
        throw Error("GeoJSON com referência incompatível ou desconhecida. Converta para WGS84 (longitude, latitude) no SIG e importe novamente. A base carregada foi mantida.");
    }
    checkCRS(input);
    for (const feature of fs) { checkCRS(feature); checkCRS(feature?.geometry); }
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
    const roadSourceCoordinates = {records:new Map(),work:0};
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
      if (++count > (kind === "buildings" ? 2000000 : 500000))
        throw Error(kind === "buildings" ? "Limite: 2 milhões de coordenadas na camada de edificações." : "Limite: 500 mil coordenadas por camada.");
      return c.slice(0, 2);
    }
    function line(c, min = 2) {
      if (!Array.isArray(c) || c.length < min)
        throw Error("Linha ou anel incompleto.");
      return c.map(position);
    }
    // Cada anel guarda seus trechos numa quadrícula: só os vizinhos são comparados, e um mapa
    // oficial com dezenas de milhares de vértices é conferido em segundos.
    const grades = new Map(), LADO = 1048576;
    function cells(a, b, g) {
      const at = (v, from) => Math.min(g.n, Math.max(0, Math.floor((v - from) / g.cell))), out = [],
        y0 = at(Math.min(a[1], b[1]), g.south), y1 = at(Math.max(a[1], b[1]), g.south),
        x1 = at(Math.max(a[0], b[0]), g.west);
      for (let x = at(Math.min(a[0], b[0]), g.west); x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          if (++work > 3000000)
            throw Error("Polígono muito complexo. Simplifique e valide a camada antes de importar.");
          out.push(x * LADO + y);
        }
      return out;
    }
    const boxesApart = (a, b, c, d) =>
      Math.max(a[0], b[0]) + 1e-7 < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) + 1e-7 < Math.min(a[0], b[0]) ||
      Math.max(a[1], b[1]) + 1e-7 < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) + 1e-7 < Math.min(a[1], b[1]);
    function simpleRing(r) {
      if (r[0][0] !== r.at(-1)[0] || r[0][1] !== r.at(-1)[1])
        throw Error("Polígono deve ter anéis fechados.");
      const seen = new Set(),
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
        side = Math.max(1, Math.ceil(Math.sqrt(r.length))),
        cell = span / side;
      if (!cell) throw Error("Anel sem área.");
      const grade = { grid, west, south, cell, n: side };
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
          mine = cells(a, b, grade);
        for (const k of mine) for (const j of grid.get(k) || []) candidates.add(j);
        for (const j of candidates) {
          if (j === i - 1 || (j === 0 && i === r.length - 2)) continue;
          const c = r[j], d = r[j + 1];
          if (boxesApart(a, b, c, d)) continue;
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
        for (const k of mine) {
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(i);
        }
      }
      if (Math.abs(area) < 1e-16)
        throw Error("Anel sem área ou com auto-interseção.");
      grades.set(r, grade);
      return r;
    }
    function polygon(c) {
      if (!Array.isArray(c) || !c.length) throw Error("Polígono vazio.");
      const rings = c.map((r) => simpleRing(line(r, 4)));
      if (rings.length === 1) return rings;
      // Só trechos vizinhos podem se tocar: prédio com muitos pátios ou mancha com muitas ilhas
      // não gasta o limite de trabalho da camada comparando anéis distantes entre si.
      const PAD = 1e-7, boxes = new Map(rings.map((r) => {
        const b = [Infinity, Infinity, -Infinity, -Infinity];
        for (const [x, y] of r) {
          if (x < b[0]) b[0] = x;
          if (y < b[1]) b[1] = y;
          if (x > b[2]) b[2] = x;
          if (y > b[3]) b[3] = y;
        }
        return [r, [b[0] - PAD, b[1] - PAD, b[2] + PAD, b[3] + PAD]];
      }));
      const apart = (a, b) => {
        const p = boxes.get(a), q = boxes.get(b);
        return p[0] > q[2] || q[0] > p[2] || p[1] > q[3] || q[1] > p[3];
      };
      function segmentsNear(r, other) {
        const [w, s, e, n] = boxes.get(other), out = [];
        work += r.length / 8;
        for (let i = 1; i < r.length; i++) {
          const p = r[i - 1], q = r[i];
          if (Math.max(p[0], q[0]) >= w && Math.min(p[0], q[0]) <= e && Math.max(p[1], q[1]) >= s && Math.min(p[1], q[1]) <= n) out.push(i);
        }
        return out;
      }
      // A hole may touch its shell at one isolated point (valid OGC geometry).
      function relation(a, b) {
        let invalid = false;
        const contacts = new Set(), g = grades.get(b);
        for (const i of segmentsNear(a, b)) {
          const p = a[i - 1], q = a[i], near = new Set();
          for (const k of cells(p, q, g)) for (const j of g.grid.get(k) || []) near.add(j);
          for (const j of near) {
            if (++work > 3000000)
              throw Error("Polígono muito complexo. Simplifique a camada.");
            const r = b[j],
              t = b[j + 1];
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
        }
        return invalid || contacts.size > 1;
      }
      // Anéis que não se cruzam estão inteiros de um lado só: basta situar um ponto que não encoste no outro.
      const bands = new Map();
      function band(r, y) {
        const g = grades.get(r), at = v => Math.floor((v - g.south) / g.cell);
        if (!bands.has(r)) {
          const rows = Array.from({ length: g.n + 2 }, () => []);
          for (let i = 1; i < r.length; i++)
            for (let k = at(Math.min(r[i - 1][1], r[i][1])), last = at(Math.max(r[i - 1][1], r[i][1])); k <= last; k++) rows[k]?.push(i);
          bands.set(r, rows);
        }
        return [bands.get(r), at(y)];
      }
      function inside(a, b) {
        for (let i = 1; i < a.length; i++) for (const p of [a[i - 1], lerp(a[i - 1], a[i], 0.5)]) {
          const [rows, k] = band(b, p[1]), touches = [k - 1, k, k + 1].some(y => (rows[y] || []).some(j =>
            !boxesApart(p, p, b[j - 1], b[j]) && project(p, b[j - 1], b[j]).d < 0.001));
          if (touches) continue;
          let yes = false;
          for (const j of rows[k] || []) {
            const c = b[j - 1], d = b[j];
            if (c[1] > p[1] !== d[1] > p[1] && p[0] < (d[0] - c[0]) * (p[1] - c[1]) / (d[1] - c[1]) + c[0]) yes = !yes;
          }
          return yes;
        }
        return null;
      }
      for (let i = 1; i < rings.length; i++) {
        if (relation(rings[i], rings[0]) || inside(rings[i], rings[0]) === false)
          throw Error("Furo fora do anel exterior ou cruzando seu limite.");
        for (let j = 1; j < i; j++)
          if (!apart(rings[i], rings[j]) &&
            (relation(rings[i], rings[j]) || inside(rings[i], rings[j]) || inside(rings[j], rings[i])))
            throw Error("Furos sobrepostos ou aninhados no polígono.");
      }
      return rings;
    }
    for (const [featureIndex, f] of fs.entries()) {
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
      f.properties = canonicalProperties(f.properties || {});
      if (kind === "roads") checkRoadNodes(g, f.properties, roadSourceCoordinates);
      if (kind === "destinations") capacityValues(f.properties, "Destino " + (featureIndex+1));
    }
    const out = { type: "FeatureCollection", features: fs };
    if (kind === "flood") {
      const keys = ["drainageThresholdM2", "drainageCells", "unresolvedCells", "totalCells"];
      if (input.metadata && keys.some(key => Object.hasOwn(input.metadata, key))) {
        if (!keys.every(key => Number.isFinite(input.metadata[key]) && input.metadata[key] >= 0) ||
          !keys.slice(1).every(key => Number.isInteger(input.metadata[key])) ||
          input.metadata.unresolvedCells > input.metadata.totalCells ||
          input.metadata.drainageCells > input.metadata.totalCells)
          throw Error("Metadados de cobertura da inundação inválidos. Regenere a mancha.");
        out.metadata = Object.fromEntries(keys.map(key => [key, input.metadata[key]]));
      }
      const configuration = input.metadata?.handConfiguration;
      if (configuration != null) {
        const invalid = () => Error("Configuração HAND inválida ou incompatível com a mancha. Revise o nível e a área de drenagem, ou regenere a mancha.");
        if (typeof configuration !== "object" || Array.isArray(configuration) ||
          !Number.isFinite(configuration.level) || configuration.level < 0 || configuration.level > 200 ||
          !Number.isFinite(configuration.drainArea) || configuration.drainArea < .001 ||
          configuration.requestedDrainArea != null && (!Number.isFinite(configuration.requestedDrainArea) || configuration.requestedDrainArea < .001))
          throw invalid();
        for (const feature of fs) if (/HAND/i.test(feature.properties.modelo || "") && feature.properties.nivel_m != null &&
          (!Number.isFinite(feature.properties.nivel_m) || Math.abs(feature.properties.nivel_m - configuration.level) > 1e-9))
          throw invalid();
        if (out.metadata?.drainageThresholdM2 != null &&
          Math.abs(out.metadata.drainageThresholdM2 / 1e6 - configuration.drainArea) > 1e-9)
          throw invalid();
        out.metadata = { ...out.metadata, handConfiguration: { ...configuration } };
      }
      if (input.coverage != null) {
        const c = input.coverage;
        if (c.version !== 1 || !Number.isInteger(c.width) || !Number.isInteger(c.height) ||
          c.width < 1 || c.height < 1 || c.width * c.height > 4000000 ||
          !Array.isArray(c.bbox) || c.bbox.length !== 4 || !c.bbox.every(Number.isFinite) ||
          c.bbox[0] >= c.bbox[2] || c.bbox[1] >= c.bbox[3] || c.bbox[0] < -180 ||
          c.bbox[2] > 180 || c.bbox[1] < -90 || c.bbox[3] > 90 ||
          !Array.isArray(c.classes) || c.classes.length !== c.width * c.height ||
          !c.classes.every(value => value === 0 || value === 1 || value === 2))
          throw Error("Grade de cobertura da inundação inválida. Regenere a mancha.");
        if (out.metadata?.totalCells != null && (out.metadata.totalCells !== c.classes.length ||
          out.metadata.unresolvedCells !== c.classes.filter(value => value === 0).length))
          throw Error("Contagem da cobertura da inundação incompatível com a grade.");
        out.coverage = { version: 1, width: c.width, height: c.height,
          bbox: c.bbox.slice(), classes: c.classes.slice() };
      }
    }
    return out;
  }
  // célula sem drenagem conhecida dentro da área de interesse (a folga do recorte do relevo, em volta,
  // não torna o resultado parcial)
  function unknownInArea(coverage, inArea) {
    if (!coverage?.classes) return false;
    const { width, height, bbox: [w, s, e, n], classes } = coverage,
      dx = (e - w) / width, dy = (n - s) / height;
    for (let k = 0; k < classes.length; k++)
      if (classes[k] === 0 && inArea([w + (k % width + 0.5) * dx, n - (Math.floor(k / width) + 0.5) * dy]))
        return true;
    return false;
  }
  function legacyFloodCoverage(layer) {
    return !!layer && !layer.coverage && (!!layer.metadata &&
      Object.hasOwn(layer.metadata, "drainageThresholdM2") ||
      (layer.features || []).some(f => /HAND/i.test(String(f.properties?.modelo || ""))));
  }
  // A ausência de polígono só significa seco se a cobertura da drenagem for conhecida.
  function floodClassAt(layer, p) {
    const c = layer?.coverage;
    if (!c) {
      if (legacyFloodCoverage(layer) || layer?.metadata?.unresolvedCells > 0) return "unknown";
      return (layer?.features || []).some(f => inside(p, f.geometry)) ? "wet" : "dry";
    }
    const [w,s,e,n] = c.bbox;
    if (p[0] < w || p[0] > e || p[1] < s || p[1] > n) return "unknown";
    const gx = (p[0] - w) / (e - w) * c.width,
      gy = (n - p[1]) / (n - s) * c.height,
      x = Math.min(c.width - 1, Math.floor(gx)), y = Math.min(c.height - 1, Math.floor(gy)),
      xs = Math.abs(gx - Math.round(gx)) < 1e-9 && gx > 0 && gx < c.width
        ? [Math.round(gx)-1,Math.round(gx)] : [x],
      ys = Math.abs(gy - Math.round(gy)) < 1e-9 && gy > 0 && gy < c.height
        ? [Math.round(gy)-1,Math.round(gy)] : [y];
    // Sobre uma divisória, desconhecido em qualquer célula tocada prevalece.
    let wet = false;
    for (const xx of xs) for (const yy of ys) {
      const code = c.classes[yy*c.width+xx];
      if (code === 0) return "unknown";
      if (code === 2) wet = true;
    }
    return wet ? "wet" : "dry";
  }
  // floodClassAt() com índice, para mancha sem grade de cobertura: o mesmo resultado sem percorrer a camada inteira
  // a cada ponto (uma mancha própria com milhares de polígonos levava o cálculo de 30 para 80 s).
  function floodClassIndex(layer) {
    if (layer?.coverage) return p => floodClassAt(layer, p);
    if (legacyFloodCoverage(layer) || layer?.metadata?.unresolvedCells > 0) return () => "unknown";
    const g = gradeCaixas(layer?.features || [], () => 0.05);
    return p => g.n && g.perto(p[0], p[1], p[0], p[1]).some(f => inside(p, f.geometry)) ? "wet" : "dry";
  }
  function floodSegmentUnknown(layer, p, q) {
    const c = layer?.coverage;
    // Sem grade, apenas HAND legado pode ser desconhecido; não é necessário consultar polígonos.
    if (!c) return legacyFloodCoverage(layer) || layer?.metadata?.unresolvedCells > 0;
    const [w,s,e,n] = c.bbox, width = c.width, height = c.height, cells = c.classes,
      dx = q[0]-p[0], dy = q[1]-p[1], sx = (e-w)/width, sy = (n-s)/height;
    function unknown(x,y) {
      if (x < w || x > e || y < s || y > n) return true;
      const gx = (x-w)/(e-w)*width, gy = (n-y)/(n-s)*height,
        rx = Math.round(gx), ry = Math.round(gy),
        bx = Math.abs(gx-rx) < 1e-9 && gx > 0 && gx < width,
        by = Math.abs(gy-ry) < 1e-9 && gy > 0 && gy < height,
        x0 = bx ? rx-1 : Math.min(width-1,Math.floor(gx)), x1 = bx ? rx : x0,
        y0 = by ? ry-1 : Math.min(height-1,Math.floor(gy)), y1 = by ? ry : y0;
      return cells[y0*width+x0] === 0 || cells[y0*width+x1] === 0 ||
        cells[y1*width+x0] === 0 || cells[y1*width+x1] === 0;
    }
    if (unknown(p[0],p[1]) || unknown(q[0],q[1])) return true;
    const xlo = Math.max(1,Math.ceil((Math.min(p[0],q[0])-w)/sx)),
      xhi = Math.min(width-1,Math.floor((Math.max(p[0],q[0])-w)/sx)),
      ylo = Math.max(1,Math.ceil((Math.min(p[1],q[1])-s)/sy)),
      yhi = Math.min(height-1,Math.floor((Math.max(p[1],q[1])-s)/sy)),
      xdir = dx > 0 ? 1 : -1, ydir = dy > 0 ? 1 : -1;
    let xi = xdir > 0 ? xlo : xhi, yi = ydir > 0 ? ylo : yhi;
    function nextX() {
      if (dx) while (xi >= xlo && xi <= xhi) {
        const t = (w+xi*sx-p[0])/dx; xi += xdir;
        if (t > 0 && t < 1) return t;
      }
      return Infinity;
    }
    function nextY() {
      if (dy) while (yi >= ylo && yi <= yhi) {
        const t = (s+yi*sy-p[1])/dy; yi += ydir;
        if (t > 0 && t < 1) return t;
      }
      return Infinity;
    }
    // Merge DDA das duas sequências: só fronteiras atravessadas, sem arrays ou ordenação.
    let tx = nextX(), ty = nextY(), previous = 0;
    for (;;) {
      const t = Math.min(tx,ty,1), middle = (previous+t)/2;
      if (unknown(p[0]+dx*t,p[1]+dy*t) || unknown(p[0]+dx*middle,p[1]+dy*middle)) return true;
      if (t === 1) return false;
      if (tx === t) tx = nextX();
      if (ty === t) ty = nextY();
      previous = t;
    }
  }
  function floodCoverageWetAt(layer, p, code = 2) {
    const c = layer?.coverage;
    if (!c) return false;
    const [w,s,e,n] = c.bbox;
    if (p[0] < w || p[0] > e || p[1] < s || p[1] > n) return false;
    const gx = (p[0]-w)/(e-w)*c.width, gy = (n-p[1])/(n-s)*c.height,
      rx = Math.round(gx), ry = Math.round(gy),
      bx = Math.abs(gx-rx)<1e-9 && gx>0 && gx<c.width,
      by = Math.abs(gy-ry)<1e-9 && gy>0 && gy<c.height,
      x0 = bx ? rx-1 : Math.min(c.width-1,Math.floor(gx)), x1 = bx ? rx : x0,
      y0 = by ? ry-1 : Math.min(c.height-1,Math.floor(gy)), y1 = by ? ry : y0;
    return c.classes[y0*c.width+x0]===code || c.classes[y0*c.width+x1]===code ||
      c.classes[y1*c.width+x0]===code || c.classes[y1*c.width+x1]===code;
  }
  function floodCoverageCuts(layer, p, q, ts) {
    const c = layer?.coverage;
    if (!c) return ts;
    const [w,s,e,n] = c.bbox;
    // Apenas linhas entre os extremos do segmento, incluindo a fronteira externa da grade.
    for (const [axis,start,step,count] of [[0,w,(e-w)/c.width,c.width],[1,s,(n-s)/c.height,c.height]]) {
      if (p[axis]===q[axis]) continue;
      const lo=Math.max(0,Math.ceil((Math.min(p[axis],q[axis])-start)/step)),
        hi=Math.min(count,Math.floor((Math.max(p[axis],q[axis])-start)/step));
      for(let i=lo;i<=hi;i++) {
        const t=(start+i*step-p[axis])/(q[axis]-p[axis]);
        if(t>0 && t<1)ts.push(t);
      }
    }
    return ts;
  }
  function floodSegmentWet(layer, p, q) {
    if (!layer?.coverage) return false;
    const ts=floodCoverageCuts(layer,p,q,[0,1]).sort((a,b)=>a-b);
    return ts.some((t,i)=>floodCoverageWetAt(layer,lerp(p,q,t)) ||
      i && floodCoverageWetAt(layer,lerp(p,q,(ts[i-1]+t)/2)));
  }
  function floodCoverageNearIndex(layer, code = 2) {
    const c = layer?.coverage, rows = [], rowIds = [];
    if (!c) return { hasWet: false, near: () => false, intersectsGeometry: () => false };
    // Sweep along the longer dimension: even a 1 x 4M grid has one row index,
    // not millions of JS objects. Wet runs use <= about 16 MB of typed storage
    // at the 4M-cell limit; no polygon is allocated per wet cell.
    const transposed = c.height > c.width,
      runSize = transposed ? c.height : c.width, rowSize = transposed ? c.width : c.height,
      wetAt = (x,y) => c.classes[transposed ? x*c.width+y : y*c.width+x] === code;
    for (let y = 0; y < rowSize; y++) {
      let count = 0, previous = false;
      for (let x = 0; x < runSize; x++) { const wet = wetAt(x,y); if (wet && !previous) count++; previous = wet; }
      if (!count) continue;
      const runs = new Uint32Array(count*2); let offset = 0;
      for (let x = 0; x < runSize;) {
        if (!wetAt(x,y)) { x++; continue; }
        const start = x++;
        while (x < runSize && wetAt(x,y)) x++;
        runs[offset++] = start; runs[offset++] = x;
      }
      rowIds.push(y); rows.push(runs);
    }
    const [w,s,e,n] = c.bbox, dx = (e-w)/c.width, dy = (n-s)/c.height;
    function lowerBound(a, target) {
      let lo = 0, hi = a.length;
      while (lo < hi) { const mid = (lo+hi) >>> 1; if (a[mid] < target) lo = mid+1; else hi = mid; }
      return lo;
    }
    return { hasWet: !!rows.length, intersectsGeometry(g) {
      if(g.type==='Point')return floodCoverageWetAt(layer,g.coordinates,code);
      if(!rows.length)return false;
      const b=geometryBounds(g),xlo=(b[0]-w)/dx,xhi=(b[2]-w)/dx,
        ylo=(n-b[3])/dy,yhi=(n-b[1])/dy,
        rowlo=Math.max(0,Math.floor(transposed?xlo:ylo)-1),
        rowhi=Math.min(rowSize-1,Math.floor(transposed?xhi:yhi)),
        runlo=transposed?ylo:xlo,runhi=transposed?yhi:xhi;
      for(let i=lowerBound(rowIds,rowlo);i<rowIds.length&&rowIds[i]<=rowhi;i++) {
        const runs=rows[i];let lo=0,hi=runs.length/2;
        while(lo<hi){const mid=(lo+hi)>>>1;if(runs[mid*2+1]<runlo)lo=mid+1;else hi=mid;}
        for(let j=lo*2;j<runs.length&&runs[j]<=runhi;j+=2){
          const west=w+(transposed?rowIds[i]:runs[j])*dx,
            east=transposed?west+dx:w+runs[j+1]*dx,
            north=n-(transposed?runs[j]:rowIds[i])*dy,
            south=transposed?n-runs[j+1]*dy:north-dy;
          if(geometryIntersects(g,{type:'Polygon',coordinates:[[[west,south],[east,south],[east,north],[west,north],[west,south]]]}))return true;
        }
      }
      return false;
    }, near(p, margin) {
      if (!rows.length) return false;
      if (floodCoverageWetAt(layer,p)) return true;
      // Polygon membership uses the same 1 cm boundary tolerance, including
      // a requested margin of zero. Raster and polygon representations agree.
      margin = Math.max(.01,margin);
      const angular = margin/R,
        latRadius = margin/110000,
        lonRadius = angular >= Math.PI/2-Math.abs(p[1]*rad) ? 180 :
          Math.asin(Math.min(1,Math.sin(angular)/Math.abs(Math.cos(p[1]*rad))))/rad+1e-9,
        ylo = (n-p[1]-latRadius)/dy, yhi = (n-p[1]+latRadius)/dy,
        longitudeBoxes = lonRadius >= 180 ? [[-180,180]] : [[p[0]-lonRadius,p[0]+lonRadius]];
      // A distance disk can cross the antimeridian although the raster bbox
      // itself is non-wrapping. Query both longitude intervals in that case.
      if (lonRadius < 180 && p[0]-lonRadius < -180) longitudeBoxes.push([p[0]-lonRadius+360,180]);
      if (lonRadius < 180 && p[0]+lonRadius > 180) longitudeBoxes.push([-180,p[0]+lonRadius-360]);
      for (const [westLimit,eastLimit] of longitudeBoxes) {
      const xlo = (westLimit-w)/dx, xhi = (eastLimit-w)/dx,
        rowlo = Math.max(0,Math.floor(transposed ? xlo : ylo)),
        rowhi = Math.min(rowSize-1,Math.floor(transposed ? xhi : yhi)),
        runlo = transposed ? ylo : xlo, runhi = transposed ? yhi : xhi;
      for (let i = lowerBound(rowIds,rowlo); i < rowIds.length && rowIds[i] <= rowhi; i++) {
        const runs = rows[i];
        let lo = 0, hi = runs.length/2;
        while (lo < hi) { const mid = (lo+hi) >>> 1; if (runs[mid*2+1] < runlo) lo = mid+1; else hi = mid; }
        for (let j = lo*2; j < runs.length && runs[j] <= runhi; j += 2) {
          const west = w+(transposed ? rowIds[i] : runs[j])*dx,
            east = transposed ? west+dx : w+runs[j+1]*dx,
            north = n-(transposed ? runs[j] : rowIds[i])*dy,
            south = transposed ? n-runs[j+1]*dy : north-dy,
            a = [west,south], b = [east,south], d = [west,north], z = [east,north];
          if (project(p,a,b).d < margin || project(p,b,z).d < margin ||
              project(p,z,d).d < margin || project(p,d,a).d < margin) return true;
        }
      }
      }
      return false;
    } };
  }
  function representative(g) {
    if (g.type === "Point") return g.coordinates;
    const r = polygons(g)[0][0], origin = r[0];
    let sx = 0,
      sy = 0,
      ar = 0;
    for (let i = 1; i < r.length; i++) {
      // Small footprints at large geographic coordinates otherwise subtract
      // nearly equal longitude/latitude products and lose their centroid.
      const a = [r[i - 1][0] - origin[0], r[i - 1][1] - origin[1]],
        b = [r[i][0] - origin[0], r[i][1] - origin[1]],
        z = a[0] * b[1] - b[0] * a[1];
      ar += z;
      sx += (a[0] + b[0]) * z;
      sy += (a[1] + b[1]) * z;
    }
    const p = ar ? [origin[0] + sx / (3 * ar), origin[1] + sy / (3 * ar)] : r[0];
    if (inside(p, g)) return p;
    return r[0];
  }
  function pedestrianAccess(p, options = {}) {
    p = canonicalProperties(p);
    const value = String(p.foot || p.access || "yes").toLowerCase();
    if (value === "no" || value === "use_sidepath") return false;
    if (value === "private") return options.allowPrivateAccess === true;
    if (["customers", "destination", "delivery", "permit", "agricultural", "forestry"].includes(value))
      return options.allowRestrictedAccess === true;
    return true;
  }
  function pedestrianDirections(p, options) {
    // Vehicle oneway is deliberately ignored: pedestrian direction has its
    // own tag, relative to the source geometry, and directional access tags.
    const value = p["oneway:foot"];
    const oneWay = value == null || value === "" ? "no" : String(value).trim().toLowerCase();
    if (!["yes", "1", "true", "-1", "no", "0", "false"].includes(oneWay))
      throw Error("Sentido de circulação a pé não suportado em oneway:foot. Use yes, -1 ou no e revise restrições variáveis antes de calcular.");
    const baseAccess = pedestrianAccess(p, options),
      access = key => p[key] == null || p[key] === "" ? baseAccess
        : pedestrianAccess({ ...p, foot: p[key] }, options);
    return {
      forward: oneWay !== "-1" && access("foot:forward"),
      backward: !["yes", "1", "true"].includes(oneWay) && access("foot:backward"),
    };
  }
  function nodeBarrier(p, options) {
    p = canonicalProperties(p);
    if (!pedestrianAccess(p, options)) return true;
    const barrier = p.barrier;
    if (p.locked === "yes") return true;
    // Só obstáculos contínuos param quem anda a pé; portão, catraca, jardineira e limitador de altura não.
    return ["wall", "fence", "hedge", "retaining_wall", "city_wall", "ditch", "guard_rail", "debris"].includes(barrier) &&
      !p.foot && !p.access;
  }
  // Lugar ruim para reunir gente parada: rodovia e avenida principal, ponte, túnel, escada e entrada particular.
  // Serve de caminho; como ponto sugerido, só quando não há outro lugar por perto que atenda as mesmas pessoas.
  const BUSY_ROAD = /^(motorway|trunk|primary)(_link)?$/;
  function poorPlace(p) {
    const yes = (v) => !!v && v !== "no";
    return BUSY_ROAD.test(p.highway || "") || p.highway === "steps" || p.service === "driveway" ||
      yes(p.bridge) || yes(p.tunnel) || ["private", "no"].includes(p.foot || p.access);
  }
  function graph(features, options = {}) {
    let segments = [];
    const roadTypes = (Array.isArray(options.roadTypes) ? options.roadTypes
      : typeof options.roadTypes === "string" ? options.roadTypes.split(",") : [])
      .map(type => String(type).trim().toLowerCase()).filter(Boolean);
    const terminals = new Set(),
      sourceJunctions = new Map(),
      gradeGroups = new Map(), sourceCoordinates = {records:new Map(),work:0}, barriers = [];
    const coordKey = (p) => p.map((v) => v.toFixed(7)).join(",");
    for (const f of features) {
      const p = canonicalProperties(f.properties || {}),
        type = p.highway || "sem_classificacao";
      if (roadTypes.length && !roadTypes.includes(type))
        continue;
      // Uma ciclovia só integra a rede a pé com permissão explícita no dado.
      // Não se presume que toda ciclovia permita circulação de pedestres.
      const explicitFoot = value => ["yes","designated","permissive","official"].includes(value);
      if (type === "cycleway" && ![p.foot,p["foot:forward"],p["foot:backward"]].some(explicitFoot)) continue;
      // Via só para veículos, mesmo quando a classe dela entra na rede.
      if (p.motorroad === "yes" && !explicitFoot(p.foot)) continue;
      const directions = pedestrianDirections(p, options);
      if (type === "cycleway") {
        directions.forward &&= explicitFoot(p["foot:forward"] || p.foot);
        directions.backward &&= explicitFoot(p["foot:backward"] || p.foot);
      }
      if (!directions.forward && !directions.backward) continue;
      checkRoadNodes(f.geometry, p, sourceCoordinates);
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
      // Texto em "layer" é o nome da camada do desenho (CAD), não uma altura.
      const layer = String(Number(p.layer ?? 0) || 0);
      const floor = String(p.level ?? "0"), grade = layer + "|" + floor,
        bridge = p.bridge && p.bridge !== "no", tunnel = p.tunnel && p.tunnel !== "no",
        ground = layer === "0" && floor === "0" && !bridge && !tunnel;
      for (const [lineIndex, l] of geometryLines.entries()) {
        const nodeIds = nodeLists?.[lineIndex];
        const tags = f.geometry.type === "MultiLineString" ? p.osm_node_tags?.[lineIndex] : p.osm_node_tags;
        if (nodeIds && (!Array.isArray(nodeIds) || nodeIds.length !== l.length))
          throw Error("node_ids deve ter um identificador por coordenada.");
        const completeIds = nodeIds?.every(id => id != null);
        if (nodeIds)
          l.forEach((position, i) => {
            const id = nodeIds[i];
            if (id == null) return;
            const key = coordKey(position);
            if (nodeBarrier(tags?.[i] || {}, options))
              barriers.push({ type: "Feature", properties: tags[i], geometry: { type: "Point", coordinates: position },
                sourceId: String(id), grade, bridge: !!bridge, tunnel: !!tunnel });
            if (!sourceJunctions.has(key)) sourceJunctions.set(key, new Map());
            const byId = sourceJunctions.get(key),
              nodeId = String(id);
            if (!byId.has(nodeId)) byId.set(nodeId, new Set());
            byId.get(nodeId).add(grade);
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
            ...directions,
            floor, grade, ground, bridge: !!bridge, tunnel: !!tunnel, poor: poorPlace(p),
            lineStart: i === 1, lineEnd: i === l.length - 1,
            source: segments.length,
            sourceA: completeIds ? String(nodeIds[i - 1]) : null,
            sourceB: completeIds ? String(nodeIds[i]) : null,
            barrierA: nodeBarrier(tags?.[i-1] || {}, options),
            barrierB: nodeBarrier(tags?.[i] || {}, options),
            level:
              grade +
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
    if (segments.length > MAX_REDE)
      throw Error("A rede próxima das edificações expostas excede 60 mil segmentos. Planeje por setores ou importe uma rede viária revisada.");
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
          // Complete source topology is authoritative, including non-junction crossings.
          if (s.sourceA !== null || o.sourceA !== null) continue;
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
      nodeMeta = [], edgeMeta = [],
      ids = new Map();
    const node = (p, s, t) => {
      const coord = coordKey(p),
        endpoint = t < 1e-10 && s.lineStart || t > 1 - 1e-10 && s.lineEnd,
        sourceId = t < 1e-10 ? s.sourceA : t > 1 - 1e-10 ? s.sourceB : null,
        k = sourceId !== null ? "osm:" + sourceId : s.sourceA !== null
          ? "segment:" + s.source + ":" + coord
          : coord + "|" + (terminals.has(coord) && (!s.bridge && !s.tunnel || endpoint)
            ? "endpoint:" + s.grade : s.level);
      if (!ids.has(k)) {
        ids.set(k, nodes.length);
        nodes.push(p);
        nodeMeta.push({ ground: false, grades: [], sourceId, terminal: false, blocked: false });
      }
      const id = ids.get(k);
      nodeMeta[id].ground ||= s.ground;
      nodeMeta[id].terminal ||= endpoint;
      nodeMeta[id].blocked ||= t < 1e-10 && s.barrierA || t > 1-1e-10 && s.barrierB;
      if (!nodeMeta[id].grades.includes(s.grade)) nodeMeta[id].grades.push(s.grade);
      return id;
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
        if (n > MAX_REDE || nodes.length + n > MAX_REDE)
          throw Error(REDE_GRANDE);
        for (let j = 0; j < n; j++) {
          const p = lerp(a, b, j / n),
            q = lerp(a, b, (j + 1) / n);
          if (distance(p, q) > 0.05) {
            edges.push([
              node(p, s, ts[i - 1] + (ts[i] - ts[i - 1]) * j / n),
              node(q, s, ts[i - 1] + (ts[i] - ts[i - 1]) * (j + 1) / n),
              distance(p, q),
            ]);
            edgeMeta.push({ layer: s.layer, level: s.floor, grade: s.grade, ground: s.ground,
              bridge: s.bridge, tunnel: s.tunnel, source: s.source, ...(s.poor ? {poor:true} : {}),
              ...(!s.forward || !s.backward ? {forward:s.forward,backward:s.backward} : {}) });
          }
        }
      }
    }
    if (!edges.length && (!options.clipAreas?.length || !segments.length))
      throw Error("Nenhuma via utilizável com os filtros escolhidos.");
    if (nodes.length > MAX_REDE)
      throw Error("Rede muito grande. Reduza a área de interesse.");
    return { nodes, edges, nodeMeta, edgeMeta, barriers };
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
  // Arithmetic residue from summed geographic distances is not extra walking.
  // Allow at most 0.1 microsecond; keep the measured durations unchanged.
  function withinTimeLimit(seconds, limit) {
    return Number.isFinite(seconds) && (seconds <= limit || seconds - limit <= 1e-7);
  }
  // Rede em vetores numéricos, na mesma ordem das listas: a busca roda centenas de vezes sobre ela.
  function compacta(adj) {
    const inicio = new Int32Array(adj.length + 1); let n = 0;
    for (let u = 0; u < adj.length; u++) { inicio[u] = n; n += adj[u].length; }
    inicio[adj.length] = n;
    const alvo = new Int32Array(n), custo = new Float64Array(n), tempo = new Float64Array(n); n = 0;
    for (let u = 0; u < adj.length; u++) for (const e of adj[u]) { alvo[n] = e[0]; custo[n] = e[1]; tempo[n++] = e[2]; }
    return { length: adj.length, inicio, alvo, custo, tempo };
  }
  let filaV = new Float64Array(4096), filaNo = new Int32Array(4096);
  // t = custo (o tempo, mais caro dentro da mancha); s = tempo real a pé, em segundos.
  // Com fast, a árvore é a do menor tempo real (t continua sendo o custo desse caminho).
  function shortest(rede, start, fast = false, maxSeconds = Infinity) {
    const adj = rede.alvo ? rede : compacta(rede), { inicio, alvo, custo, tempo } = adj;
    // Float64: com Float32 o custo arredondado difere do valor na fila e o nó volta a ser expandido.
    const t = new Float64Array(adj.length).fill(Infinity),
      s = new Float64Array(adj.length).fill(Infinity),
      next = new Int32Array(adj.length).fill(-1),
      key = fast ? s : t;
    // Mesma fila de Heap, com valores e nós em vetores numéricos: a busca roda centenas de vezes por cálculo.
    let size = 0;
    function push(v, node) {
      if (size === filaNo.length) {
        const maisV = new Float64Array(size * 2), maisNo = new Int32Array(size * 2);
        maisV.set(filaV); maisNo.set(filaNo); filaV = maisV; filaNo = maisNo;
      }
      let i = size++;
      while (i) {
        const p = (i - 1) >> 1;
        if (filaV[p] <= v) break;
        filaV[i] = filaV[p]; filaNo[i] = filaNo[p];
        i = p;
      }
      filaV[i] = v; filaNo[i] = node;
    }
    // start pode ser uma lista: distância até o mais próximo deles
    for (const i of [].concat(start)) {
      t[i] = 0;
      s[i] = 0;
      push(0, i);
    }
    while (size) {
      const v = filaV[0], u = filaNo[0], lastV = filaV[--size], lastNo = filaNo[size];
      if (size) {
        let i = 0;
        while (i * 2 + 1 < size) {
          let j = i * 2 + 1;
          if (j + 1 < size && filaV[j + 1] < filaV[j]) j++;
          if (filaV[j] >= lastV) break;
          filaV[i] = filaV[j]; filaNo[i] = filaNo[j];
          i = j;
        }
        filaV[i] = lastV; filaNo[i] = lastNo;
      }
      if (v !== key[u]) continue;
      const tu = t[u], su = s[u];
      for (let k = inicio[u], fim = inicio[u + 1]; k < fim; k++) {
        const n = alvo[k], tn = tu + custo[k], sn = su + tempo[k];
        if (fast ? sn < s[n] && withinTimeLimit(sn, maxSeconds) : tn < t[n]) {
          t[n] = tn;
          s[n] = sn;
          next[n] = u;
          push(fast ? sn : tn, n);
        }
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
    const size=0.002,cells=new Map(),large=[],key=(i,j)=>i+','+j;
    for(const it of items){
      const x0=Math.floor(it.b[0]/size),x1=Math.floor(it.b[2]/size),
        y0=Math.floor(it.b[1]/size),y1=Math.floor(it.b[3]/size);
      if((x1-x0+1)*(y1-y0+1)>10000){large.push(it);continue;}
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
        const k=key(x,y);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(it);
      }
    }
    const candidates=b=>{
      const x0=Math.floor(b[0]/size),x1=Math.floor(b[2]/size),y0=Math.floor(b[1]/size),y1=Math.floor(b[3]/size);
      if((x1-x0+1)*(y1-y0+1)>10000)return items;
      const found=new Set(large);
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(const it of cells.get(key(x,y))||[])found.add(it);
      return [...found];
    };
    const test=p=>candidates([p[0],p[1],p[0],p[1]]).some(it=>
      p[0]>=it.b[0]&&p[0]<=it.b[2]&&p[1]>=it.b[1]&&p[1]<=it.b[3]&&inside(p,it.g));
    test.intersectsGeometry=g=>{
      const b=geometryBounds(g);
      return candidates(b).some(it=>b[0]<=it.b[2]&&b[2]>=it.b[0]&&b[1]<=it.b[3]&&b[3]>=it.b[1]&&geometryIntersects(g,it.g));
    };
    return test;
  }
  function elevationAt(terrain, p) {
    if (!terrain) return null;
    const { width, height, bbox, values } = terrain;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      !bbox || bbox.length !== 4 || !bbox.every(Number.isFinite) ||
      !(bbox[2] > bbox[0] && bbox[3] > bbox[1]) || !values || values.length !== width * height)
      throw Error("Grade de elevação inválida.");
    const [w,s,e,n] = bbox;
    if (p[0] < w || p[0] > e || p[1] < s || p[1] > n) return null;
    const snapIndex = (value, coordinate, low, high, count) => {
      // Subtracting geographic coordinates can leave a cell centre a few ULPs
      // from its integer index. Scale that arithmetic tolerance by cell size;
      // it is not a spatial or vertical accuracy allowance for the DEM.
      const tolerance = 8 * Number.EPSILON * Math.max(1, Math.abs(coordinate), Math.abs(low), Math.abs(high)) * count / (high - low),
        nearest = Math.round(value);
      return Math.abs(value - nearest) <= tolerance ? nearest : value;
    };
    const x = snapIndex(Math.max(0, Math.min(width - 1, (p[0]-w)/(e-w)*width-.5)),p[0],w,e,width),
      y = snapIndex(Math.max(0, Math.min(height - 1, (n-p[1])/(n-s)*height-.5)),p[1],s,n,height),
      x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(width-1,x0+1), y1 = Math.min(height-1,y0+1),
      samples = [values[y0*width+x0],values[y0*width+x1],values[y1*width+x0],values[y1*width+x1]],
      weights = [(1-(x-x0))*(1-(y-y0)),(x-x0)*(1-(y-y0)),(1-(x-x0))*(y-y0),(x-x0)*(y-y0)];
    let elevation = 0;
    for (let i = 0; i < samples.length; i++) {
      // A missing neighbour outside the interpolation support must not erase a
      // valid cell centre (and NaN * 0 would still contaminate the result).
      if (weights[i] === 0) continue;
      if (typeof samples[i] !== "number" || !Number.isFinite(samples[i])) return null;
      elevation += samples[i] * weights[i];
    }
    return elevation;
  }
  function walkStats(rows) {
    const ordered=rows.filter(b=>Number.isFinite(b.seconds) && b.people>0).slice().sort((a,b)=>a.seconds-b.seconds);
    const people=ordered.reduce((sum,b)=>sum+b.people,0);
    if(!people)return {people:0,meanSeconds:null,p90Seconds:null,maxSeconds:null};
    let cumulative=0,p90Seconds=null;
    for(const b of ordered){cumulative+=b.people;if(p90Seconds===null && cumulative>=people*.9)p90Seconds=b.seconds;}
    return {people,meanSeconds:ordered.reduce((sum,b)=>sum+b.people*b.seconds,0)/people,p90Seconds,maxSeconds:ordered.at(-1).seconds};
  }
  function streetSegments(features) {
    return features.reduce((n,f)=>n+lines(f.geometry).reduce((s,l)=>s+Math.max(0,l.length-1),0),0);
  }
  // Um trajeto dentro do tempo não pode se afastar da origem mais que velocidade × tempo.
  // As caixas e células abaixo são maiores que esse alcance: só retiram vias impossíveis
  // de usar. Conservam coordenadas, IDs de nós, barreiras, pontes e túneis dos trechos retidos.
  function focusRoads(features, origins, meters) {
    if (!origins.length) return [];
    const cell=.01, cells=new Set(), radius=meters+1;
    for(const p of origins) {
      const dy=radius/110000, dx=Math.min(360,radius/(110000*Math.max(.001,Math.cos(Math.min(89.9,Math.abs(p[1])+dy)*rad)))),
        x0=Math.floor((p[0]-dx)/cell),x1=Math.floor((p[0]+dx)/cell),y0=Math.floor((p[1]-dy)/cell),y1=Math.floor((p[1]+dy)/cell);
      if((x1-x0+1)*(y1-y0+1)>200000)return features;
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)cells.add(x+","+y);
      if(cells.size>200000)return features;
    }
    const close=(a,b)=>{
      const x0=Math.floor(Math.min(a[0],b[0])/cell),x1=Math.floor(Math.max(a[0],b[0])/cell),
        y0=Math.floor(Math.min(a[1],b[1])/cell),y1=Math.floor(Math.max(a[1],b[1])/cell);
      if((x1-x0+1)*(y1-y0+1)>200000)return true;
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)if(cells.has(x+","+y))return true;
      return false;
    },out=[];
    for(const f of features) {
      const p=f.properties||{},multi=f.geometry.type==="MultiLineString",ls=lines(f.geometry);
      for(const [k,l] of ls.entries()) {
        let first=-1;
        const emit=end=>{
          if(first<0)return;
          const props={...p};
          for(const key of ["node_ids","osm_node_ids","osm_node_tags"])
            if(p[key])props[key]=(multi?p[key][k]:p[key]).slice(first,end+1);
          out.push({...f,properties:props,geometry:{type:"LineString",coordinates:l.slice(first,end+1)}});first=-1;
        };
        for(let i=1;i<l.length;i++){
          if(close(l[i-1],l[i])){if(first<0)first=i-1;}
          else emit(i-1);
        }
        emit(l.length-1);
      }
    }
    return out;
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
      floodLayer = data.flood || null,
      hazardClass = floodClassIndex(floodLayer),
      semGrade = floodLayer?.coverage ? null : !!floodSegmentUnknown(floodLayer),
      hazardUnknown = (p,q) => semGrade ?? floodSegmentUnknown(floodLayer, p, q),
      flood = data.flood?.features || [],
      blocks = data.blocks?.features || [],
      aoi = data.aoi?.features || [],
      elig = data.eligible?.features || [];
    if (!data.roads || !data.buildings)
      throw Error("Importe vias e edificações antes de calcular.");
    if (minimum !== null && !Number.isFinite(minimum)) throw Error("Cota mínima inválida.");
    if (!Number.isFinite(minimumGain) || minimumGain < 0) throw Error("Diferença mínima de cota inválida.");
    if (minimum !== null && !terrain) throw Error("Carregue o relevo para verificar a cota mínima dos destinos.");
    if (!flood.length && !o.allBuildings && !floodLayer?.coverage && !legacyFloodCoverage(floodLayer))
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
    // Rede e destinos podem ir além da área de interesse (a demanda não): o terreno alto muitas vezes
    // fica logo fora dela. Só com cobertura da mancha calculada, que diz o que é seco lá fora.
    const networkMargin = Number(o.networkMargin ?? 0);
    if (!Number.isFinite(networkMargin) || networkMargin < 0) throw Error("Margem da rede inválida.");
    const networkAreas = !aoi.length || !networkMargin || !data.flood?.coverage ? aoi : aoi.map((f) => {
      let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
      for (const line of lines(f.geometry)) for (const [x, y] of line) {
        w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y);
      }
      const dy = networkMargin / 110570,
        dx = networkMargin / (111320 * Math.max(0.01, Math.cos(Math.max(Math.abs(s), Math.abs(n)) * rad)));
      w = Math.max(-180, w - dx); e = Math.min(180, e + dx); s = Math.max(-90, s - dy); n = Math.min(90, n + dy);
      return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } };
    });
    const inNetwork = (p) => !networkAreas.length || networkAreas.some((f) => inside(p, f.geometry));
    function withinArea(p, q) {
      if (!aoi.length) return true;
      if (!inNetwork(p) || !inNetwork(q)) return false;
      const ts = [0, 1];
      for (const f of networkAreas)
        for (const l of lines(f.geometry))
          for (let i = 1; i < l.length; i++) {
            const cross = intersects(p, q, l[i - 1], l[i]);
            if (cross) ts.push(cross.t);
          }
      ts.sort((a, b) => a - b);
      return ts.every((t, i) => !i || inNetwork(lerp(p, q, (t + ts[i - 1]) / 2)));
    }
    const wetIndex=flood.length?pointIndex(flood):null,wetCoverage=floodCoverageNearIndex(floodLayer),
      unknownCoverage=floodLayer?.coverage?.classes.includes(0)?floodCoverageNearIndex(floodLayer,0):null,
      unassessed=legacyFloodCoverage(floodLayer)||!floodLayer?.coverage&&floodLayer?.metadata?.unresolvedCells>0;
    const demandInfo=data.buildings.features.map(f=>{
      const naoMora=notDwelling(f.properties),
        p=representative(f.geometry),bounds=geometryBounds(f.geometry),c=floodLayer?.coverage,
        exposed=!unassessed&&!!(wetIndex?.intersectsGeometry(f.geometry)||wetCoverage.intersectsGeometry(f.geometry)),
        unknown=!!(unassessed||c&&(bounds[0]<c.bbox[0]||bounds[1]<c.bbox[1]||bounds[2]>c.bbox[2]||bounds[3]>c.bbox[3]||unknownCoverage?.intersectsGeometry(f.geometry))),
        exposureClass=exposed?'wet':unknown?'unknown':'dry',
        required=inArea(p)&&!!(o.allBuildings||exposed)&&!naoMora;
      return {p,exposureClass,floodIntersects:exposed,required,notDwelling:naoMora,
        demandStatus:!inArea(p)?'outside_area':required?'required':unknown&&!naoMora?'indeterminate':'outside_scope'};
    });
    // A ordem das feições no GeoJSON não é um parâmetro do planejamento.
    // Canoniza antes de criar nós, cruzamentos, amostras e desempates.
    const inputStreetSegments=streetSegments(data.roads.features),
      origins=demandInfo.filter(b=>b.required).map(b=>b.p),
      focused=origins.length && inputStreetSegments>15000 ? focusRoads(data.roads.features,origins,speed*limit) : data.roads.features;
    const roads = balanced ? focused.map(f => ({f,key:JSON.stringify([
      f.geometry.type,f.geometry.coordinates,f.properties.layer ?? 0,f.properties.level ?? "0",
      f.properties.bridge ?? "no",f.properties.tunnel ?? "no",
      f.properties.node_ids ?? f.properties.osm_node_ids ?? null,
    ])})).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0).map(x=>x.f) : focused;
    const g = !origins.length || !roads.length ? {nodes:[],edges:[],nodeMeta:[],edgeMeta:[],barriers:[]} : graph(roads, {
        ...o,
        clipAreas: networkAreas,
        roadTypes:
          typeof o.roadTypes === "string"
            ? o.roadTypes
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : o.roadTypes,
      }),
      adj = g.nodes.map(() => []), reverseAdj = g.nodes.map(() => []), incidence = g.nodes.map(() => []),
      available = [], activeEdges = [], blockedEdges = [];
    let removed = 0, unknownRemovedEdges = 0;
    // Andar dentro da mancha custa mais na escolha do caminho: a rota sai dela pelo caminho
    // mais curto e não volta a entrar. O tempo mostrado continua sendo o real.
    const pen = Number(o.floodPenalty ?? 10),
      wetCost = Number.isFinite(pen) && pen > 1 ? pen : 1,
      wet = wetIndex,
      hasWet = !!wet || wetCoverage.hasWet,
      // índice por distância (montado uma vez): mesmo resultado de near(p, flood, distance)
      indicesMancha = new Map(),
      nearFlood = (p, distance) => {
        if (!indicesMancha.has(distance)) indicesMancha.set(distance, nearIndex(flood, distance));
        return indicesMancha.get(distance)(p) || wetCoverage.near(p,distance);
      },
      cruzaBloqueio = hitIndex(blocks), cruzaMancha = o.excludeFlood ? hitIndex(flood) : () => false;
    const wetPoint = p => !!wet?.(p) || floodCoverageWetAt(floodLayer,p);
    function wetShare(p, q, d) {
      if (!wet && !floodLayer?.coverage) return 0;
      const n = Math.max(1, Math.min(50, Math.round(d / 15)));
      let k = 0;
      for (let i = 0; i < n; i++) if (wetPoint(lerp(p, q, (i + 0.5) / n))) k++;
      return k / n;
    }
    // Project requests before hazard filtering: an unknown patch in one part of a
    // parent edge must not erase a proven dry path between two interior projections.
    for (const [edgeIndex] of g.edges.entries()) activeEdges.push(edgeIndex);
    // All projections are inserted before routing/candidate sampling. A virtual node belongs
    // to its source edge; coincident projections on separate levels never join components.
    const snapResults = new Map(), projections = new Map(),
      requestKey = (p, props = {}) => JSON.stringify([p, props.layer ?? null, props.level ?? null,
        props.bridge ?? null, props.tunnel ?? null]),
      snapMax = o.snapMax == null ? 150 : Number(o.snapMax), snapGrid = new Map(), snapCell = 0.002;
    if (!Number.isFinite(snapMax) || snapMax < 0) throw Error("Distância máxima de acesso inválida.");
    function indexSnapEdges(edges) {
      snapGrid.clear();
      for (const edge of edges) {
      const [a, b] = g.edges[edge], p = g.nodes[a], q = g.nodes[b];
      for (let x = Math.floor(Math.min(p[0], q[0]) / snapCell); x <= Math.floor(Math.max(p[0], q[0]) / snapCell); x++)
        for (let y = Math.floor(Math.min(p[1], q[1]) / snapCell); y <= Math.floor(Math.max(p[1], q[1]) / snapCell); y++) {
          const key = x + "," + y;
          if (!snapGrid.has(key)) snapGrid.set(key, []);
          snapGrid.get(key).push(edge);
        }
      }
    }
    indexSnapEdges(activeEdges);
    // Cursos d'água: a ligação da casa à rua não atravessa rio nem canal. Córrego só se não houver
    // rua do mesmo lado (muitos são canalizados sob o lote), e a casa fica marcada.
    const waterGrid = new Map(), waterCell = 0.002;
    for (const course of o.watercourses || []) for (let i = 1; i < course.line.length; i++) {
      const a = course.line[i - 1], b = course.line[i], item = { a, b, stream: course.kind === "stream" };
      for (let x = Math.floor(Math.min(a[0], b[0]) / waterCell); x <= Math.floor(Math.max(a[0], b[0]) / waterCell); x++)
        for (let y = Math.floor(Math.min(a[1], b[1]) / waterCell); y <= Math.floor(Math.max(a[1], b[1]) / waterCell); y++) {
          const key = x + "," + y;
          if (!waterGrid.has(key)) waterGrid.set(key, []);
          waterGrid.get(key).push(item);
        }
    }
    // 0 = não cruza água; 1 = cruza córrego; 2 = cruza rio ou canal
    function waterCrossing(p, q) {
      let level = 0;
      if (!waterGrid.size) return level;
      for (let x = Math.floor(Math.min(p[0], q[0]) / waterCell); x <= Math.floor(Math.max(p[0], q[0]) / waterCell); x++)
        for (let y = Math.floor(Math.min(p[1], q[1]) / waterCell); y <= Math.floor(Math.max(p[1], q[1]) / waterCell); y++)
          for (const { a, b, stream } of waterGrid.get(x + "," + y) || []) if (intersects(p, q, a, b)) {
            if (!stream) return 2;
            level = 1;
          }
      return level;
    }
    // Barreiras separadas por nível, ponte e túnel, com índice: cada acesso só olha as que estão perto dele.
    const barreirasPorNivel = new Map();
    function barreirasEm(grade, bridge, tunnel) {
      const k = grade + "|" + bridge + "|" + tunnel;
      if (!barreirasPorNivel.has(k))
        barreirasPorNivel.set(k, hitIndex(g.barriers.filter(b => b.grade === grade && b.bridge === bridge && b.tunnel === tunnel), 0.05));
      return barreirasPorNivel.get(k);
    }
    function accessAllowed(p, q, props) {
      const grade = String(Number(props.layer ?? 0) || 0)+"|"+String(props.level ?? 0),
        bridge = !!props.bridge && props.bridge !== "no", tunnel = !!props.tunnel && props.tunnel !== "no";
      return withinArea(p, q) && !cruzaBloqueio(p, q) && !barreirasEm(grade, bridge, tunnel)(p, q) &&
        !hazardUnknown(p, q) && (!o.excludeFlood ||
          !(cruzaMancha(p,q) || floodSegmentWet(floodLayer,p,q)));
    }
    // Item com nível no cadastro (ordem de desenho do OpenStreetMap, camada do CAD, andar do prédio):
    // se não há via nesse nível por perto, a porta é a da rua, no chão. Abrigo em ponte ou túnel não desce nem sobe para outra via.
    const temNivel = props => [props.layer, props.level, props.bridge, props.tunnel].some(v => v != null), comViaNoNivel = new Set(),
      emPonteOuTunel = props => [props.bridge, props.tunnel].some(v => v && v !== "no");
    function prepareSnap(p, props = {}, accepts = null) {
      const key = requestKey(p, props);
      if (snapResults.has(key)) return;
      let best = null;
      const candidates = new Set(), latRadius = snapMax / 110000,
        lonRadius = Math.min(360, snapMax / (110000 * Math.max(0.001, Math.cos(p[1] * rad))));
      for (let x = Math.floor((p[0] - lonRadius) / snapCell); x <= Math.floor((p[0] + lonRadius) / snapCell); x++)
        for (let y = Math.floor((p[1] - latRadius) / snapCell); y <= Math.floor((p[1] + latRadius) / snapCell); y++)
          for (const edge of snapGrid.get(x + "," + y) || []) candidates.add(edge);
      const consider = (edge, t, q, meta) => {
        const d = distance(p, q);
        if (d > snapMax + 1e-6 || (best && !best.crossesStream && d >= best.d - 1e-8)) return;
        const water = waterCrossing(p, q);
        if (water === 2 || (water && best && (!best.crossesStream || d >= best.d - 1e-8)) || !accessAllowed(p, q, props)) return;
        best = { edge, t, q, d, node: -1, crossesStream: water === 1,
          accessCost: d / speed * (1 + (wetCost - 1) * wetShare(p, q, d)) };
      };
      for (const edge of [...candidates].sort((a, b) => a - b)) {
        if (accepts && !accepts(edge)) continue;
        const [a, b] = g.edges[edge], meta = g.edgeMeta[edge],
          hasExplicitGrade = props.layer != null && Number.isFinite(Number(props.layer)) || props.level != null,
          explicitGrade = hasExplicitGrade &&
            String(Number(props.layer ?? 0)) === meta.layer && String(props.level ?? 0) === meta.level,
          requestedBridge = !!props.bridge && props.bridge !== "no",
          requestedTunnel = !!props.tunnel && props.tunnel !== "no",
          compatibleStructure = requestedBridge === meta.bridge && requestedTunnel === meta.tunnel,
          sameSurface = compatibleStructure && (hasExplicitGrade ? explicitGrade : meta.layer === "0" && meta.level === "0");
        if (sameSurface) {
          const projection = project(p, g.nodes[a], g.nodes[b]);
          if (temNivel(props) && distance(p, projection.q) <= snapMax + 1e-6) comViaNoNivel.add(key);
          consider(edge, projection.t, projection.q, meta);
        } else if (!hasExplicitGrade && !requestedBridge && !requestedTunnel) {
          if (g.nodeMeta[a].ground) consider(edge, 0, g.nodes[a], meta);
          if (g.nodeMeta[b].ground) consider(edge, 1, g.nodes[b], meta);
          // An exact endpoint anchor on an unlayered bridge needs no off-network
          // movement. Elevated/underground levels still require a declared access.
          if (meta.layer === "0" && meta.level === "0") {
            if (g.nodeMeta[a].terminal && distance(p, g.nodes[a]) < 0.01) consider(edge, 0, g.nodes[a], meta);
            if (g.nodeMeta[b].terminal && distance(p, g.nodes[b]) < 0.01) consider(edge, 1, g.nodes[b], meta);
          }
        }
      }
      if (!best) { snapResults.set(key, { node: -1, d: Infinity, accessCost: Infinity }); return; }
      const [a, b] = g.edges[best.edge];
      if (best.t < 1e-10) best.node = a;
      else if (best.t > 1 - 1e-10) best.node = b;
      else {
        if (!projections.has(best.edge)) projections.set(best.edge, new Map());
        const cutKey = best.t.toFixed(12), cuts = projections.get(best.edge);
        if (!cuts.has(cutKey)) {
          if (g.nodes.length >= MAX_REDE) throw Error(REDE_GRANDE);
          const node = g.nodes.length;
          g.nodes.push(best.q);
          const meta = g.edgeMeta[best.edge];
          g.nodeMeta.push({ ground: meta.ground, grades: [meta.grade], sourceId: null, virtual: true });
          cuts.set(cutKey, { t: best.t, node });
        }
        best.node = cuts.get(cutKey).node;
      }
      snapResults.set(key, best);
    }
    const pedidos = (f, destino) => { const p = f.properties || {}; return temNivel(p) && !emPonteOuTunel(p) ? [[f, destino], [f, destino, {}]] : [[f, destino]]; };
    const snapRequests = [...data.buildings.features.filter((_,i)=>demandInfo[i].required).flatMap(f => pedidos(f, false)),
      ...(o.mode !== "automatico" ? data.destinations?.features || [] : []).flatMap(f => pedidos(f, true))]
      .map(([f, destination, props = f.properties || {}]) => ({ p: representative(f.geometry), props, destination }))
      .map(request => ({ ...request, key: requestKey(request.p, request.props) }))
      .sort((a,b) => a.p[0]-b.p[0] || a.p[1]-b.p[1] || (a.key<b.key?-1:a.key>b.key?1:0));
    for (const request of snapRequests) prepareSnap(request.p, request.props);
    let usableEdgeIds = [];
    // vias que ligam as ruas no mapa e saíram só pelo bloqueio manual
    const cutEdges = [];
    function installProjections() {
      const splitEdges = [], splitMeta = [];
      for (const [index, [a, b]] of g.edges.entries()) {
        const cuts = [{ t: 0, node: a }, ...[...(projections.get(index)?.values() || [])].sort((x, y) => x.t - y.t), { t: 1, node: b }];
        for (let i = 1; i < cuts.length; i++) {
          const u = cuts[i - 1].node, v = cuts[i].node;
          splitEdges.push([u, v, distance(g.nodes[u], g.nodes[v])]);
          splitMeta.push(g.edgeMeta[index]);
        }
      }
      g.edges = splitEdges; g.edgeMeta = splitMeta;
      adj.splice(0, adj.length, ...g.nodes.map(() => [])); available.length = 0;
      reverseAdj.splice(0, reverseAdj.length, ...g.nodes.map(() => []));
      incidence.splice(0, incidence.length, ...g.nodes.map(() => []));
      removed = 0; unknownRemovedEdges = 0; usableEdgeIds = []; blockedEdges.length = 0; cutEdges.length = 0;
      for (const [index, [a, b, d]] of g.edges.entries()) {
        const p = g.nodes[a], q = g.nodes[b], unknown = hazardUnknown(p,q),
          inStudyArea = withinArea(p,q), manuallyBlocked = cruzaBloqueio(p,q);
        // Keep the final edge IDs, including after access projections are retried.
        // A manually blocked edge may also have another exclusion reason.
        if (inStudyArea && manuallyBlocked) blockedEdges.push(index);
        if (unknown) unknownRemovedEdges++;
        if (!inStudyArea || manuallyBlocked || g.nodeMeta[a].blocked || g.nodeMeta[b].blocked || unknown ||
          o.excludeFlood && (cruzaMancha(p,q) || floodSegmentWet(floodLayer,p,q))) {
          if (manuallyBlocked && inStudyArea && !unknown && !g.nodeMeta[a].blocked && !g.nodeMeta[b].blocked) cutEdges.push([a,b]);
          removed++; continue;
        }
        const sec = d / speed, cost = sec * (1 + (wetCost - 1) * wetShare(p, q, d));
        if (g.edgeMeta[index].forward !== false) {
          adj[a].push([b, cost, sec]); reverseAdj[b].push([a, cost, sec]);
        }
        if (g.edgeMeta[index].backward !== false) {
          adj[b].push([a, cost, sec]); reverseAdj[a].push([b, cost, sec]);
        }
        incidence[a].push(b); incidence[b].push(a); available.push([a, b]);
        usableEdgeIds.push(index);
      }
      projections.clear();
    }
    installProjections();
    // Initial projections must precede pruning to retain short proven subpaths.
    // Retry only isolated snaps, and only against the remaining usable edges;
    // this adds at most one further projection per request, not every candidate.
    const disconnectedRequests = snapRequests.filter(request => {
      const s = snapResults.get(request.key);
      return !s || s.node < 0 || !incidence[s.node]?.length;
    });
    if (disconnectedRequests.length && usableEdgeIds.length) {
      indexSnapEdges(usableEdgeIds);
      for (const request of disconnectedRequests) {
        snapResults.delete(request.key);
        prepareSnap(request.p,request.props);
      }
      if (projections.size) installProjections();
    }
    function components() {
      const component=new Int32Array(adj.length).fill(-1),componentSizes=[];
      for(let node=0;node<adj.length;node++)if(component[node]<0){
        const id=componentSizes.length,stack=[node];component[node]=id;let count=0;
        while(stack.length){const u=stack.pop();count++;for(const v of incidence[u])if(component[v]<0){component[v]=id;stack.push(v);}}
        componentSizes.push(count);
      }
      return {component,componentSizes};
    }
    // Local onde um ponto de encontro é aceito; guardado por nó, porque é consultado mais de uma vez.
    const safe = (p) =>
      inNetwork(p) &&
      hazardClass(p) === "dry" &&
      !nearFlood(p, Math.max(0.01, margin)) &&
      !near(p, blocks, 15) &&
      (!elig.length || elig.some((f) => inside(p, f.geometry))) &&
      (minimum === null || (heightAt(p) !== null && heightAt(p) >= minimum));
    const goodNodes = new Set(), safeNodes = new Map(), safeNode = (p) => {
      if (!safeNodes.has(p)) safeNodes.set(p, safe(p));
      return safeNodes.get(p);
    };
    let {component,componentSizes}=components();
    // Casa ligada a um trecho solto do mapa que não tem, para ela, nenhum ponto possível (seco, mais alto
    // quando isso é exigido, dentro do tempo) nunca teria destino. Procura outra rua, também até o limite
    // de acesso, de onde exista um. Sem outra, fica onde estava. Trecho separado só por um bloqueio não é
    // falha do mapa: a casa não troca de rua por isso, senão bloquear uma via atenderia mais gente.
    if (componentSizes.length > 1) {
      const joined = componentSizes.map((_, i) => i),
        piece = (id) => { while (joined[id] !== id) id = joined[id] = joined[joined[id]]; return id; };
      for (const [a, b] of cutEdges) joined[piece(component[a])] = piece(component[b]);
      const goals = new Map(), highest = new Map();
      const goal = (node, elevation, extra) => {
        if (!goals.has(node)) goals.set(node, []);
        goals.get(node).push({ elevation, extra });
        highest.set(component[node], Math.max(highest.get(component[node]) ?? -Infinity, elevation));
      };
      // Local cadastrado vale em qualquer cota: a exigência de ser mais alto é só dos sugeridos.
      if (o.mode !== "automatico") for (const f of data.destinations?.features || []) {
        const p = representative(f.geometry), s = snapSite(p, f.properties || {});
        if (s.node >= 0 && safe(p)) goal(s.node, Infinity, s.d / speed);
      }
      if (o.mode !== "manual" && !o.enforceCapacity) for (let i = 0; i < g.nodes.length; i++)
        if (g.nodeMeta[i].ground && incidence[i].length && safeNode(g.nodes[i])) {
          const elevation = higherGround ? heightAt(g.nodes[i]) : Infinity;
          if (elevation !== null) goal(i, elevation, 0);
        }
      const suits = (elevation, base) => elevation === Infinity ||
          base !== null && elevation > base && elevation - base >= minimumGain,
        requests = snapRequests.filter(r => !r.destination && snapResults.get(r.key)?.node >= 0)
          .map(request => ({ request, base: higherGround ? heightAt(request.p) : null })),
        // Tempo mínimo de cada nó a um ponto, por faixa de cota das casas. A faixa começa na cota mais baixa
        // dela, então o tempo nunca é maior que o real e serve para descartar buscas inúteis.
        bases = requests.map(r => r.base).filter(b => b !== null).sort((a, b) => a - b),
        floors = [...new Set(Array.from({ length: 12 }, (_, i) => bases[Math.floor(i * bases.length / 12)]).filter(b => b !== undefined))],
        nearestBy = new Map(),
        nearest = (base) => {
          let floor = null;
          if (base !== null) for (const f of floors) if (f <= base) floor = f;
          if (!nearestBy.has(floor)) nearestBy.set(floor, shortest(reverseAdj,
            [...goals].filter(([, list]) => list.some(c => suits(c.elevation, floor))).map(([node]) => node), true, limit).s);
          return nearestBy.get(floor);
        },
        hopeful = (node, base) => suits(highest.get(component[node]) ?? -Infinity, base) && Number.isFinite(nearest(base)[node]);
      // Busca exata a partir da casa; para no primeiro ponto que serve. O total de nós visitados é
      // limitado; passado o limite, a resposta é null e vale a estimativa por faixa.
      let budget = 4000000;
      function reaches(starts, base) {
        const least = nearest(base);
        const seconds = new Map(), h = new Heap();
        for (const [node, sec] of starts)
          if (withinTimeLimit(sec + least[node], limit + 1e-3) && sec < (seconds.get(node) ?? Infinity)) { seconds.set(node, sec); h.push([sec, node]); }
        while (h.h.length) {
          const [sec, u] = h.pop();
          if (sec !== seconds.get(u)) continue;
          if (--budget < 0) return null;
          for (const c of goals.get(u) || []) if (suits(c.elevation, base) && withinTimeLimit(sec + c.extra, limit)) return true;
          for (const [n, , w] of adj[u]) {
            const next = sec + w;
            if (withinTimeLimit(next + least[n], limit + 1e-3) && next < (seconds.get(n) ?? Infinity)) { seconds.set(n, next); h.push([next, n]); }
          }
        }
        return false;
      }
      if (goals.size) {
        const moving = [];
        for (const { request, base } of requests) {
          const s = snapResults.get(request.key);
          if (hopeful(s.node, base) && reaches([[s.node, s.d / speed]], base) !== false) continue;
          moving.push({ request, base, before: s });
        }
        if (moving.length) indexSnapEdges(usableEdgeIds);
        for (const { request, base, before } of moving) {
          const own = piece(component[before.node]), tried = new Set();
          let found = false;
          while (!found && tried.size < 40) {
            snapResults.delete(request.key);
            prepareSnap(request.p, request.props, edge => {
              const [a, b] = g.edges[edge];
              return piece(component[a]) !== own && !tried.has(edge) && (hopeful(a, base) || hopeful(b, base));
            });
            const s = snapResults.get(request.key);
            if (s.node < 0) break;
            const [a, b, length] = g.edges[s.edge], meta = g.edgeMeta[s.edge], access = s.d / speed, starts = [];
            if (s.t < 1e-10 || meta.backward !== false) starts.push([a, access + s.t * length / speed]);
            if (s.t > 1 - 1e-10 || meta.forward !== false) starts.push([b, access + (1 - s.t) * length / speed]);
            found = reaches(starts, base) !== false;
            tried.add(s.edge);
          }
          if (!found) snapResults.set(request.key, before);
        }
        if (projections.size) { installProjections(); ({component,componentSizes}=components()); }
      }
    }
    const mainComponent=componentSizes.reduce((best,size,i)=>size>(componentSizes[best]||0)?i:best,0);
    function snap(p, props) {
      const result=snapResults.get(requestKey(p,props));
      return result && result.node>=0 && incidence[result.node].length ? result : {node:-1,d:Infinity,accessCost:Infinity};
    }
    function snapOnStreet(p, props) {
      const s = snap(p, props);
      return s.node < 0 && temNivel(props) && !comViaNoNivel.has(requestKey(p, props)) ? snap(p, {}) : s;
    }
    function snapSite(p, props) { return emPonteOuTunel(props) ? snap(p, props) : snapOnStreet(p, props); }
    const buildings = data.buildings.features.map((f, i) => {
      const {p,...demand} = demandInfo[i],
        props = f.properties || {},
        raw = props.pessoas ?? props.population ?? props.ocupantes,
        n = raw == null ? Number(o.peoplePerBuilding) * householdsIn(f) : Number(raw);
      if (raw != null && !(typeof raw === "number" || typeof raw === "string" && raw.trim() !== "") ||
          !Number.isFinite(n) || n < 0 || n === 0 && !zeroPopulation(props))
        throw Error("População inválida na edificação " + (i + 1));
      return {
        id: String(f.id ?? props.id ?? i + 1),
        p,
        people: Math.ceil(n),
        elevation: heightAt(p),
        estimated: raw == null,
        assumedFloors: raw == null && assumesFloors(f),
        floodClass: hazardClass(p),
        ...demand,
        ...(demand.required ? snapSite(p, props) : {node:-1,d:Infinity,accessCost:Infinity}),
      };
    });
    const hasDemand=buildings.some(b=>b.required);
    const destinations = [],
      rejected = [];
    for (const f of !hasDemand || o.mode === "automatico"
      ? []
      : data.destinations?.features || []) {
      const p = representative(f.geometry),
        props = f.properties || {},
        s = snapSite(p, props),
        name = String(
          props.nome || props.name || "Destino " + (destinations.length + 1),
        ),
        {cap,occ} = capacityValues(props, name);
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
        capacityArea: ["Polygon","MultiPolygon"].includes(f.geometry.type)?f.geometry:null,
      });
    }
    let automaticNodes = [];
    const sameAutomaticLocation=(d,c)=>d.capacityArea && inside(c.p,d.capacityArea) ||
      // Até 30 m de um local cadastrado, na mesma rede, é o mesmo lugar para quem chega a pé: um ponto
      // improvisado sem limite ali do lado tirava todo mundo do abrigo com vagas.
      d.origin==="usuario" && component[d.node]===component[c.node] && distance(d.p,c.p)<30 ||
      d.node===c.node && d.d<.05 && distance(d.p,c.p)<.05;
    if (hasDemand && o.mode !== "manual") {
      for (const edge of usableEdgeIds) if (!g.edgeMeta[edge].poor) for (const node of g.edges[edge].slice(0, 2)) goodNodes.add(node);
      const nodes = g.nodes
        .map((p, node) => ({ p, node, elevation: heightAt(p), good: goodNodes.has(node) }))
        .filter((x) => g.nodeMeta[x.node].ground && incidence[x.node].length && safeNode(x.p) && (!higherGround || x.elevation !== null))
        .sort((a,b)=>a.p[0]-b.p[0] || a.p[1]-b.p[1] ||
          String(g.nodeMeta[a.node].sourceId??"").localeCompare(String(g.nodeMeta[b.node].sourceId??"")));
      automaticNodes = nodes;
      let candidates;
      if (higherGround) {
        // Soma altos locais a uma amostra de cobertura: um alto inacessível
        // não deve apagar as alternativas mais baixas de uma rede vizinha.
        const bins = new Map(), [w,s,e,n] = terrain.bbox;
        for (const node of nodes) {
          const key = Math.min(9,Math.floor((node.p[0]-w)/(e-w)*10)) + "/" + Math.min(9,Math.floor((node.p[1]-s)/(n-s)*10));
          if (!bins.has(key) || node.elevation > bins.get(key).elevation) bins.set(key,node);
        }
        const stride = Math.max(1, Math.ceil(nodes.length / 100));
        candidates = [...new Map([...nodes.filter((_,i) => i % stride === 0), ...bins.values()].map(c => [c.node,c])).values()];
      } else {
        const stride = Math.max(1, Math.ceil(nodes.length / 200));
        candidates = nodes.filter((_,i) => i % stride === 0);
      }
      for (const [i,c] of candidates.entries()) {
        // Sharing a projection node does not make an off-road shelter the
        // same physical location. Conversely, do not create an unlimited
        // automatic twin at the exact position of a capacity-limited site.
        if (destinations.some((d) => sameAutomaticLocation(d,c))) continue;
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
    const volta = compacta(reverseAdj);
    for (const d of destinations) {
      d.route = shortest(volta, d.node);
      d.assigned = [];
      d.used = 0;
    }
    const textOrder=(a,b)=>a<b?-1:a>b?1:0,
      buildingOrder=(i,j)=>buildings[i].p[0]-buildings[j].p[0] ||
        buildings[i].p[1]-buildings[j].p[1] || buildings[i].people-buildings[j].people ||
        textOrder(String(buildings[i].id),String(buildings[j].id)),
      destinationOrder=(a,b)=>a.p[0]-b.p[0] || a.p[1]-b.p[1] ||
        textOrder(a.name,b.name) || (a.capacity??Infinity)-(b.capacity??Infinity) ||
        (a.occupancy??-1)-(b.occupancy??-1) || textOrder(a.origin,b.origin),
      requiredIds=buildings.map((b,i)=>b.required?i:-1).filter(i=>i>=0);
    if(balanced)requiredIds.sort(buildingOrder);
    const pending = new Set(requiredIds),
      selected = [];
    // Caminho da casa até o ponto: o mais seco se couber no tempo; senão, o mais rápido.
    // Devolve null se nenhum couber.
    function way(d, b) {
      if (b.node < 0) return null;
      const extra = b.d / speed + d.d / speed,
        extraCost = (b.accessCost ?? b.d / speed) + (d.accessCost ?? d.d / speed),
        dry = d.route.s[b.node] + extra;
      if (withinTimeLimit(dry, limit))
        return { via: "route", sec: dry, cost: d.route.t[b.node] + extraCost };
      const quick = d.quick ? d.quick.s[b.node] + extra : Infinity;
      return withinTimeLimit(quick, limit)
        ? { via: "fast", sec: quick, cost: d.quick.t[b.node] + extraCost }
        : null;
    }
    // Escolha entre pontos: cada minuto andando dentro da mancha conta como três no seco.
    // O peso maior (wetCost) serve para o traçado do caminho até um ponto; na escolha do ponto
    // ele trocaria muitos minutos a mais de caminhada por poucos metros a menos de água.
    const WET_CHOICE = 3,
      wetSeconds = (w) => wetCost > 1 ? Math.max(0, (w.cost - w.sec) / (wetCost - 1)) : 0,
      choiceCost = (w) => Number.isFinite(w.cost) && Number.isFinite(w.sec) ? w.sec + (WET_CHOICE - 1) * wetSeconds(w) : Infinity;
    function permittedWay(d, b) {
      const w = way(d, b);
      return w &&
        (!higherGround || d.origin === "usuario" || verifiedGain(d,b)) &&
        (!o.enforceCapacity || (d.capacity !== null && d.occupancy !== null))
        ? { ...w, choice: choiceCost(w) }
        : null;
    }
    // Families compete only with origins sharing an individually usable shelter.
    // A long road connection alone does not couple their allocation problems.
    // Complete screening is required before splitting a network: a later origin
    // may bridge two apparent groups. On budget exhaustion, keep its incumbent.
    function allocationGroups(sites) {
      const networks = new Map(), groups = [];
      for (const i of requiredIds) if (buildings[i].node >= 0) {
        const id = component[buildings[i].node];
        if (!networks.has(id)) networks.set(id, { ids: [], sites: [] });
        networks.get(id).ids.push(i);
      }
      for (const d of sites) networks.get(component[d.node])?.sites.push(d);
      let pairBudget = 250000;
      for (const network of networks.values()) {
        if (!network.sites.length || pairBudget <= 0) continue;
        const parents = network.sites.map((_,j) => j), candidates = [];
        const root = j => {
          while (parents[j] !== j) { parents[j] = parents[parents[j]]; j = parents[j]; }
          return j;
        };
        let complete = true;
        screening: for (const i of network.ids) {
          const pairs = new Map(), b = buildings[i];
          for (let j = 0; j < network.sites.length; j++) {
            if (--pairBudget < 0) { complete = false; break screening; }
            const d = network.sites[j];
            if (d.capacity !== null && d.capacity - (d.occupancy ?? 0) < b.people) continue;
            const w = permittedWay(d, b);
            if (w) pairs.set(j, w);
          }
          if (!pairs.size) continue;
          const first = pairs.keys().next().value;
          for (const j of pairs.keys()) parents[root(j)] = root(first);
          candidates.push({i,pairs});
        }
        if (!complete) continue;
        const partitions = new Map();
        for (const candidate of candidates) {
          const id = root(candidate.pairs.keys().next().value);
          if (!partitions.has(id)) partitions.set(id, { candidates: [], active: new Set() });
          const group = partitions.get(id); group.candidates.push(candidate);
          for (const j of candidate.pairs.keys()) group.active.add(j);
        }
        for (const {candidates,active} of partitions.values()) {
          const siteIds = [...active].sort((a,b) => a-b),
            rows = candidates.map(({i,pairs}) => ({i,ways:siteIds.map(j => pairs.get(j) || null)}));
          groups.push({sites:siteIds.map(j => network.sites[j]),rows,
            totalPeople:rows.reduce((sum,{i}) => sum + buildings[i].people, 0)});
        }
      }
      return groups;
    }
    function feasible(d,b) {
      const w=permittedWay(d,b);
      return w && b.people<=d.remaining ? w : null;
    }
    // Só os segundos de feasible(d,b).sec, sem criar objeto: a escolha gulosa pergunta isso milhões de vezes.
    function secondsTo(d,b) {
      if (b.node < 0 || !(b.people <= d.remaining) || (higherGround && d.origin !== "usuario" && !verifiedGain(d,b)) ||
        (o.enforceCapacity && (d.capacity === null || d.occupancy === null))) return Infinity;
      const extra = b.d / speed + d.d / speed, dry = d.route.s[b.node] + extra;
      if (withinTimeLimit(dry, limit)) return dry;
      const quick = d.quick ? d.quick.s[b.node] + extra : Infinity;
      return withinTimeLimit(quick, limit) ? quick : Infinity;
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
      b.choice = w.choice;
      b.via = w.via;
    }
    function take(d) {
      const order = [...pending]
        .map((i) => [i, feasible(d, buildings[i])])
        .filter((x) => x[1])
        .sort((a, b) => (balanced ? a[1].choice - b[1].choice : a[1].sec - b[1].sec) || (balanced?buildingOrder(a[0],b[0]):0));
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
      // quem um ponto atende só diminui de uma volta para a outra: abaixo do melhor da vez, nem precisa contar de novo
      const teto = new Map(), porAltura = higherGround && !balanced;
      while (o.mode !== "manual" && pending.size) {
        let best = null,
          score = 0, bestSeconds = Infinity;
        for (const d of destinations) {
          if (selected.includes(d) || best && !porAltura && teto.get(d) < score) continue;
          let s = 0, seconds = 0;
          for (const i of pending) {
            const b = buildings[i], sec = secondsTo(d,b);
            if (sec !== Infinity) { s += b.people; seconds += b.people*sec; }
          }
          teto.set(d,s);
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
    const registered=destinations.filter(d=>d.origin==="usuario");
    selected.push(...registered);
    for(const d of balanced?registered.slice().sort(destinationOrder):registered)take(d);
    greedy();
    // Primeiro os pontos são escolhidos pelos caminhos secos; quem ficou sem destino tenta o
    // caminho mais rápido, mesmo passando pela mancha.
    if (hasWet && pending.size) {
      for (const d of destinations) {
        const q = shortest(volta, d.node, true, limit);
        d.quick = { s: q.s, t: q.t };
      }
      for (const d of balanced?selected.slice().sort(destinationOrder):selected) take(d);
      greedy();
    }
    // Uma amostra espacial pode ignorar o único acesso a terreno elegível.
    // Busca na rede os destinos dos moradores ainda pendentes antes de reduzir
    // a quantidade de locais. Mantém o limite de 300 candidatos do motor.
    if (balanced && o.mode !== "manual" && !o.enforceCapacity && pending.size) {
      const groups=new Map();
      for(const c of automaticNodes){const k=component[c.node];if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
      // os destinos só aumentam: cada lugar é comparado uma vez com cada um
      const ida=compacta(adj), vistos=new Int32Array(g.nodes.length), ocupados=new Uint8Array(g.nodes.length),
        livre=c=>{for(;!ocupados[c.node] && vistos[c.node]<destinations.length;vistos[c.node]++)if(sameAutomaticLocation(destinations[vistos[c.node]],c))ocupados[c.node]=1;return !ocupados[c.node];};
      const missing=[...pending].sort(buildingOrder),
        // tempo de cada nó até o candidato mais próximo: quem não alcança nenhum não precisa de busca própria
        nearest=shortest(volta,automaticNodes.map(c=>c.node),true,limit).s;
      for(const i of missing){
        if(!pending.has(i) || destinations.length>=300)continue;
        const b=buildings[i];if(b.node<0 || !withinTimeLimit(nearest[b.node]+b.d/speed,limit+1e-3))continue;
        const eligible=(groups.get(component[b.node])||[]).filter(c=>(!higherGround || verifiedGain(c,b)) && livre(c));
        if(!eligible.length)continue;
        const fromOrigin=shortest(ida,b.node,true,Math.max(0,limit-b.d/speed));
        let best=null,seconds=Infinity;
        for(const c of eligible){const sec=fromOrigin.s[c.node]+b.d/speed;if(withinTimeLimit(sec,limit) && sec<seconds){best=c;seconds=sec;}}
        if(!best)continue;
        const d={...best,d:0,name:"Ponto sugerido "+(g.nodes.length+best.node+1),kind:"ponto_de_encontro",capacity:null,remaining:Infinity,occupancy:0,origin:"algoritmo",assigned:[],used:0,route:shortest(volta,best.node)};
        if(hasWet){const q=shortest(volta,best.node,true,limit);d.quick={s:q.s,t:q.t};}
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
          if (w && (balanced ? choiceCost(w) < choiceCost(bw) : higherGround && d.elevation !== null && best.elevation !== null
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
      const ids = requiredIds,
        count = ids.length,
        weights = ids.map(i=>buildings[i].people),
        // A casa fica com o ponto de menor custo de escolha: o tempo a pé com cada minuto
        // dentro da mancha contando três. Comparar só o tempo do caminho mais seco mandava a
        // casa a um ponto longe, pela água, quando o ponto perto exigia uma volta pelo seco.
        times = destinations.map(()=>new Float64Array(count)),
        costs = destinations.map(()=>new Float64Array(count)),
        fast = destinations.map(()=>new Uint8Array(count)),
        fixed = destinations.map((d,i)=>d.origin === "usuario"?i:-1).filter(i=>i>=0),
        fixedSet = new Set(fixed);
      const measure=(d,c)=>ids.forEach((i,r)=>{
        const w=feasible(d,buildings[i]);
        times[c][r]=w?w.sec:Infinity; costs[c][r]=w?choiceCost(w):Infinity; fast[c][r]=w?.via==="fast"?1:0;
      });
      destinations.forEach(measure);
      // Ponto em lugar ruim (avenida, ponte, escada, entrada particular): troca pelo lugar bom a até
      // 300 m que atenda as mesmas pessoas com o menor tempo. Sem um assim, o ponto fica e é marcado.
      const near = new Map();
      function goodNear(c) {
        const d=destinations[c];
        if(near.has(d.node))return near.get(d.node);
        const list=[], open=automaticNodes.filter(n=>n.good && component[n.node]===component[d.node])
          .map(n=>({n,m:distance(n.p,d.p)})).filter(x=>x.m<=300).sort((a,b)=>a.m-b.m||a.n.node-b.n.node);
        // os mais próximos e, para não ficar só na mesma esquina, uma amostra do resto
        const stride=Math.max(1,Math.ceil((open.length-8)/8));
        for(const {n} of open.filter((_,i)=>i<8 || (i-8)%stride===0)) {
          let k=destinations.findIndex(x=>x.origin==="algoritmo" && x.node===n.node);
          if(k<0) {
            const e={...n,d:0,name:"Ponto sugerido "+(g.nodes.length+n.node+1),kind:"ponto_de_encontro",capacity:null,
              remaining:Infinity,occupancy:0,origin:"algoritmo",assigned:[],used:0,route:shortest(volta,n.node)};
            if(hasWet){const q=shortest(volta,n.node,true,limit);e.quick={s:q.s,t:q.t};}
            k=destinations.push(e)-1;
            times[k]=new Float64Array(count);costs[k]=new Float64Array(count);fast[k]=new Uint8Array(count);measure(e,k);
          }
          list.push(k);
        }
        near.set(d.node,list);
        return list;
      }
      function settle(set) {
        for(const c of set.filter(c=>destinations[c].origin==="algoritmo" && destinations[c].good===false)) {
          const now=evaluate(set), people=now.people;
          let moved=0;
          for(let r=0;r<count;r++)if(now.owners[r]===c)moved+=weights[r];
          // no máximo 2 min a mais por pessoa daquele ponto; nenhum ponto pode ficar sem ninguém por causa da troca
          const inUse=v=>new Set(v.owners.filter(x=>x>=0)).size, used=inUse(now);
          let best=null, total=now.total+120*moved+1e-6;
          for(const k of goodNear(c)) {
            if(set.includes(k))continue;
            const trial=set.map(x=>x===c?k:x), v=evaluate(trial);
            if(v.people===people && v.total<total && inUse(v)>=used){best=trial;total=v.total;}
          }
          if(best)set=best;
        }
        return set;
      }
      function evaluate(set) {
        const owners = new Int32Array(count).fill(-1), seconds = new Float64Array(count).fill(Infinity),
          spent = new Float64Array(count).fill(Infinity);
        let people = 0, total = 0, maximum = 0;
        for (const c of set) {
          const cost=costs[c], time=times[c];
          for (let r=0;r<count;r++) if (cost[r] < spent[r] ||
            (cost[r]===spent[r] && owners[r]>=0 && destinationOrder(destinations[c],destinations[owners[r]])<0)) {
            spent[r]=cost[r];seconds[r]=time[r];owners[r]=c;
          }
        }
        for (let r=0;r<count;r++) {
          if (owners[r]>=0) { people+=weights[r]; total+=weights[r]*spent[r]; maximum=Math.max(maximum,seconds[r]); }
        }
        return {owners,seconds,spent,people,total,maximum};
      }
      // menor custo de cada casa entre os pontos que não são o dela
      function runnerUp(set,current) {
        const second=new Float64Array(count).fill(Infinity);
        for(const c of set){const cost=costs[c],own=current.owners;for(let r=0;r<count;r++)if(cost[r]<second[r] && own[r]!==c)second[r]=cost[r];}
        return second;
      }
      function prune(set) {
        let current=evaluate(set), changed=true;
        while(changed) {
          changed=false;
          let remove=-1, least=Infinity;
          // sem o ponto c, cada casa dele vai para o segundo melhor; as outras ficam onde estão
          const second=runnerUp(set,current);
          for(const c of set) {
            if(fixedSet.has(c))continue;
            let people=0,total=0;
            for(let r=0;r<count;r++) {
              const cost=current.owners[r]===c?second[r]:current.spent[r];
              if(cost<Infinity){people+=weights[r];total+=weights[r]*cost;}
            }
            if(people===current.people && (remove<0 || total<least)) {remove=c;least=total;}
          }
          if(remove>=0){set=set.filter(x=>x!==remove);current=evaluate(set);changed=true;}
        }
        return set;
      }
      function improve(set) {
        // Limite de trabalho: mantém o cálculo interativo em áreas densas.
        let budget=20000000;
        for(let pass=0;pass<4 && count;pass++) {
          const current=evaluate(set), used=new Set(set), second=runnerUp(set,current);
          let best=null, bestTotal=current.total;
          outer:for(const out of set) {
            if(fixedSet.has(out))continue;
            for(let c=0;c<destinations.length;c++) {
              if(used.has(c))continue;
              if((budget-=count)<0)break outer;
              let people=0,total=0;
              for(let r=0;r<count;r++) {
                const cost=Math.min(current.owners[r]===out?second[r]:current.spent[r],costs[c][r]);
                if(Number.isFinite(cost)){people+=weights[r];total+=weights[r]*cost;}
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
            total+=weights[r]*Math.min(current.spent[r],costs[c][r]);
          if(total<bestTotal-1e-6){best=c;bestTotal=total;}
        }
        if(best<0)break;
        const set=improve([...previous,best]), evaluated=evaluate(set);
        if(evaluated.people!==current.people)break;
        choices.push({set,extraPoints:extra});
      }
      for(const c of choices)c.set=settle(c.set);
      alternatives=choices.map(c=>{const v=evaluate(c.set),stats=walkStats(ids.map((i,r)=>({people:weights[r],seconds:v.seconds[r]})));return {extraPoints:c.extraPoints,points:c.set.length,served:v.people,meanSeconds:stats.meanSeconds,p90Seconds:stats.p90Seconds,maxSeconds:stats.maxSeconds};});
      const wanted=Number(o.pointAlternative || 0), chosen=choices.find(c=>c.extraPoints===wanted)||choices[0];
      selectedAlternative=chosen.extraPoints;
      const evaluated=evaluate(chosen.set);
      selected.splice(0,selected.length,...chosen.set.map(i=>destinations[i]));
      for(const d of selected){d.assigned=[];d.used=0;}
      pending.clear();
      for(let r=0;r<count;r++) {
        const i=ids[r],b=buildings[i],c=evaluated.owners[r];
        delete b.destination;delete b.seconds;delete b.choice;delete b.via;
        if(c<0)pending.add(i);
        else put(destinations[c],i,{sec:times[c][r],choice:costs[c][r],via:fast[c][r]?"fast":"route"});
      }
    }
    if (balanced && selected.some(d=>d.capacity!==null)) {
      function release(d,i) {
        const b=buildings[i];d.assigned.splice(d.assigned.indexOf(i),1);d.used-=b.people;
        if(d.capacity!==null)d.remaining+=b.people;
      }
      const allocationSites=selected.slice().sort(destinationOrder);
      let budget=100000;
      // Realoca famílias já atendidas para abrir as vagas necessárias a uma
      // família pendente, sem perder atendimento nem dividir seus moradores.
      for(const i of [...pending].sort(buildingOrder)) {
        const b=buildings[i];
        for(const target of allocationSites) {
          const w=permittedWay(target,b);
          if(!w || target.remaining>=b.people || (target.capacity!==null && target.capacity-(target.occupancy??0)<b.people))continue;
          const free=selected.map(d=>d.remaining), planned=[], moved=new Set();
          const ti=selected.indexOf(target);
          while(free[ti]<b.people && budget>0) {
            let best=null,extra=Infinity;
            for(const j of target.assigned) {
              if(moved.has(j))continue;
              const household=buildings[j];
              for(const alternative of allocationSites) {
                if(--budget<0)break;
                const k=selected.indexOf(alternative);
                if(k===ti || free[k]<household.people)continue;
                const route=permittedWay(selected[k],household);
                const cost=route?(route.choice-household.choice)*household.people:Infinity;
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
      // Recupera combinações de famílias que a escolha por proximidade não
      // encaixou. Estados esparsos e orçamento global evitam alocar uma tabela
      // proporcional à capacidade cadastral. Só aplica ganho estrito de pessoas.
      let packingBudget=100000;
      for(const target of allocationSites) {
        if(!pending.size || packingBudget<=0)break;
        if(target.capacity===null)continue;
        const room=target.capacity-(target.occupancy??0),
          candidates=[...target.assigned,...pending].sort(buildingOrder)
            .map(i=>({i,w:permittedWay(target,buildings[i])}))
            .filter(({i,w})=>w && buildings[i].people<=room),
          states=new Map([[0,{people:0,total:0,previous:null}]]);
        let best=null;
        outer:for(const {i,w} of candidates) {
          const b=buildings[i];
          for(const state of [...states.values()]) {
            if(--packingBudget<0)break outer;
            const people=state.people+b.people,total=state.total+b.people*w.choice;
            if(people>room || (states.has(people) && states.get(people).total<=total))continue;
            const next={people,total,previous:state,i,w};states.set(people,next);
            if(people>target.used && (!best || people>best.people || (people===best.people && total<best.total)))best=next;
          }
        }
        if(!best)continue;
        for(const i of target.assigned.slice()) {
          release(target,i);pending.add(i);
          delete buildings[i].destination;delete buildings[i].seconds;delete buildings[i].choice;delete buildings[i].via;
        }
        const recovered=[];
        for(let state=best;state.previous;state=state.previous)recovered.push(state);
        for(const {i,w} of recovered.reverse()){put(target,i,w);pending.delete(i);}
      }
      for(let pass=0;pass<3;pass++) {
        let changed=false;
        for(const i of requiredIds) {
          const b=buildings[i];if(b.destination==null)continue;
          const current=selected[b.destination];let best=null,bestWay=null;
          for(const d of allocationSites) {
            if(d===current)continue;
            const w=feasible(d,b);
            if(w && w.choice<b.choice-1e-6 && (!bestWay || w.choice<bestWay.choice)){best=d;bestWay=w;}
          }
          if(best){release(current,i);put(best,i,bestWay);changed=true;}
        }
        // Trocas entre locais lotados também podem diminuir a média.
        let swaps=50000;
        for(let x=0;x<selected.length && swaps>0;x++)for(let y=x+1;y<selected.length && swaps>0;y++) {
          const a=allocationSites[x],b=allocationSites[y],ai=selected.indexOf(a),bi=selected.indexOf(b),left=a.assigned.slice().sort((i,j)=>buildings[j].choice-buildings[i].choice || buildingOrder(i,j)).slice(0,32),right=b.assigned.slice().sort((i,j)=>buildings[j].choice-buildings[i].choice || buildingOrder(i,j)).slice(0,32);
          for(const i of left)for(const j of right) {
            if(--swaps<0)break;
            const u=buildings[i],v=buildings[j];
            if(u.destination!==ai || v.destination!==bi || a.remaining+u.people<v.people || b.remaining+v.people<u.people)continue;
            const uw=permittedWay(b,u),vw=permittedWay(a,v);
            if(uw && vw && u.people*uw.choice+v.people*vw.choice<u.people*u.choice+v.people*v.choice-1e-6){release(a,i);release(b,j);put(b,i,uw);put(a,j,vw);changed=true;}
          }
        }
        for(const d of allocationSites)take(d);
        if(!changed)break;
      }
      // Limits apply to each complete group of feasible origin/shelter pairs.
      // Screening and search still have fixed budgets across the whole scene.
      const jointGroups = allocationGroups(allocationSites).filter(group =>
        group.sites.length <= 8 && group.rows.length <= 16 && Number.isSafeInteger(group.totalPeople));
      let visitsRemaining = 100000;
      for (const [groupIndex, group] of jointGroups.entries()) {
        if (visitsRemaining <= 0) break;
        const allocationSites = group.sites, totalPeople = group.totalPeople,
          rooms = allocationSites.map(d => Math.min(totalPeople, d.capacity === null ? totalPeople : d.capacity - (d.occupancy ?? 0))),
          rows = group.rows.sort((a,b) => a.ways.filter(Boolean).length - b.ways.filter(Boolean).length ||
            buildings[b.i].people - buildings[a.i].people || buildingOrder(a.i,b.i)),
          remaining = new Array(rows.length+1).fill(0), owners = new Int16Array(rows.length).fill(-1),
          free = rooms.slice(), used = new Array(allocationSites.length).fill(0), memo = new Map(),
          visitLimit = Math.max(1, Math.floor(visitsRemaining / (jointGroups.length - groupIndex)));
        for (let k = rows.length-1; k >= 0; k--) remaining[k] = remaining[k+1] + buildings[rows[k].i].people;
        const fixed=allocationSites.filter(d=>d.origin==='usuario').length,
          baselineOwners=rows.map(({i})=>buildings[i].destination==null?-1:allocationSites.indexOf(selected[buildings[i].destination]));
        let best={people:0,total:0,sites:fixed,owners:baselineOwners},visited=0;
        const baselineAutomatic=new Set();
        for(const [k,j] of baselineOwners.entries())if(j>=0){
          const b=buildings[rows[k].i];best.people+=b.people;best.total+=b.people*b.choice;
          if(allocationSites[j].origin!=='usuario')baselineAutomatic.add(j);
        }
        best.sites+=baselineAutomatic.size;
        function search(k,people,total,sites) {
          if(visited++>=visitLimit || people+remaining[k]<best.people)return;
          if(people+remaining[k]===best.people && (sites>best.sites ||
            sites===best.sites && total>=best.total-1e-6))return;
          const key=k+'|'+free.join(','),previous=memo.get(key);
          if(previous!==undefined && previous<=total+1e-6)return;
          memo.set(key,total);
          if(k===rows.length){
            if(people>best.people || people===best.people && (sites<best.sites ||
              sites===best.sites && total<best.total-1e-6))best={people,total,sites,owners:Array.from(owners)};
            return;
          }
          const {i,ways}=rows[k],b=buildings[i],choices=ways.map((w,j)=>w && free[j]>=b.people?j:-1)
            .filter(j=>j>=0).sort((a,c)=>Number(!used[a])-Number(!used[c]) || ways[a].choice-ways[c].choice || a-c);
          for(const j of choices){
            if(visited>=visitLimit)break;
            const extraSite=!used[j] && allocationSites[j].origin!=='usuario'?1:0;
            free[j]-=b.people;used[j]+=b.people;owners[k]=j;
            search(k+1,people+b.people,total+b.people*ways[j].choice,sites+extraSite);
            free[j]+=b.people;used[j]-=b.people;owners[k]=-1;
          }
          if(visited<visitLimit)search(k+1,people,total,sites);
        }
        search(0,0,0,fixed);
        // The incumbent is the already valid allocation. A budget interruption
        // can therefore keep or improve coverage, never discard served people.
        for(const d of allocationSites){
          d.assigned=[];d.used=0;d.remaining=d.capacity===null?Infinity:d.capacity-(d.occupancy??0);
        }
        visitsRemaining-=Math.min(visited,visitLimit);
        for(const [k,{i,ways}] of rows.entries()){
          const b=buildings[i],j=best.owners[k];delete b.destination;delete b.seconds;delete b.choice;delete b.via;
          if(j<0)pending.add(i);else { put(allocationSites[j],i,ways[j]); pending.delete(i); }
        }
      }
      const kept=selected.filter(d=>d.origin==="usuario" || d.assigned.length);
      for(const b of buildings)if(b.destination!=null)b.destination=kept.indexOf(selected[b.destination]);
      selected.splice(0,selected.length,...kept);
    }
    // A shortage can be proven only against origins that actually compete
    // for these places. Unreachable or individually ineligible pairs contribute
    // neither demand nor capacity. Incomplete screening cannot prove a shortage.
    const allocationShortage = new Set();
    if (pending.size) for (const group of allocationGroups(destinations.slice().sort(destinationOrder))) {
      const capacity = group.sites.reduce((sum,d) => sum +
        (d.capacity === null ? Infinity : d.capacity - (d.occupancy ?? 0)), 0);
      if (capacity < group.totalPeople) for (const {i} of group.rows) allocationShortage.add(i);
    }
    // Comparação com os outros pontos escolhidos ao alcance, para o morador ver por que foi
    // para este: tempo a pé e metros estimados dentro da mancha, pelo mesmo custo da escolha.
    for (const b of buildings) {
      delete b.choice;
      delete b.options;
      if (b.destination == null || selected.length < 2) continue;
      const options = [];
      selected.forEach((d, k) => {
        const w = permittedWay(d, b);
        if (w) options.push({ destination: k, seconds: w.sec, cost: choiceCost(w), wetMeters: wetSeconds(w) * speed });
      });
      options.sort((x, y) => (x.destination === b.destination ? -1 : y.destination === b.destination ? 1 : 0) ||
        x.cost - y.cost || x.destination - y.destination);
      if (options.length > 1) b.options = options.slice(0, 4).map(({ cost, ...x }) => x);
    }
    // Capture viable paths before releasing temporary fast-route trees.
    const pendingReachable = new Map([...pending].map(i =>
      [i,destinations.filter(d => way(d,buildings[i]))]));
    for (const d of selected) {
      if (d.assigned.some((i) => buildings[i].via === "fast"))
        d.fast = shortest(volta, d.node, true, limit);
      delete d.quick;
    }
    // Inspect the complete exported route, including both access connectors. Exact
    // polygon intervals retain short wet crossings instead of losing them to sampling.
    // Index boundary segments once; routes share network edges, so their exact oriented
    // interval classification is also reusable. Neither index nor cache changes geometry.
    const boundaryCell = 0.002, boundaryGrid = new Map(), boundaryItems = [], longBoundaries = [],
      routeSegmentCache = new WeakMap();
    for (const f of flood) for (const boundary of lines(f.geometry))
      for (let j = 1; j < boundary.length; j++) {
        const p = boundary[j - 1], q = boundary[j], index = boundaryItems.length,
          bbox = [Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])],
          x0 = Math.floor(bbox[0]/boundaryCell), y0 = Math.floor(bbox[1]/boundaryCell),
          x1 = Math.floor(bbox[2]/boundaryCell), y1 = Math.floor(bbox[3]/boundaryCell);
        boundaryItems.push({p,q,bbox});
        if ((x1-x0+1)*(y1-y0+1)>10000) { longBoundaries.push(index); continue; }
        for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++) {
          const key=x+","+y;
          if(!boundaryGrid.has(key))boundaryGrid.set(key,[]);
          boundaryGrid.get(key).push(index);
        }
      }
    function routeSegmentMetrics(p,q) {
      let from=routeSegmentCache.get(p);
      if(!from){from=new WeakMap();routeSegmentCache.set(p,from);}
      if(from.has(q))return from.get(q);
      const length=distance(p,q), ts=floodCoverageCuts(floodLayer,p,q,[0,1]), candidates=new Set(longBoundaries),
        // The margin retains the original hit() boundary tolerance, including at poles.
        padX=Math.max(1e-6,.02/(111000*Math.max(1e-6,Math.cos(Math.max(Math.abs(p[1]),Math.abs(q[1]))*rad)))),
        padY=1e-6,
        bbox=[Math.min(p[0],q[0])-padX,Math.min(p[1],q[1])-padY,Math.max(p[0],q[0])+padX,Math.max(p[1],q[1])+padY];
      for(let x=Math.floor(bbox[0]/boundaryCell);x<=Math.floor(bbox[2]/boundaryCell);x++)
        for(let y=Math.floor(bbox[1]/boundaryCell);y<=Math.floor(bbox[3]/boundaryCell);y++)
          for(const index of boundaryGrid.get(x+","+y)||[])candidates.add(index);
      let touches=wetPoint(p)||wetPoint(q)||wetPoint(lerp(p,q,.5));
      for(const index of [...candidates].sort((a,c)=>a-c)) {
        const item=boundaryItems[index], b=item.bbox;
        if(b[0]>bbox[2]||b[2]<bbox[0]||b[1]>bbox[3]||b[3]<bbox[1])continue;
        const cross=intersects(p,q,item.p,item.q);
        if(cross){ts.push(cross.t);touches=true;}
        else if(!touches && (project(p,item.p,item.q).d<.01||project(q,item.p,item.q).d<.01||
          project(item.p,p,q).d<.01||project(item.q,p,q).d<.01))touches=true;
      }
      const ordered=[...new Set(ts)].sort((a,c)=>a-c), intervals=[];
      if (!touches && floodLayer?.coverage)
        touches=ordered.some(t=>floodCoverageWetAt(floodLayer,lerp(p,q,t)));
      for(let j=1;j<ordered.length;j++) {
        if(ordered[j]-ordered[j-1]<1e-12||length<.001)continue;
        const isWet=wetPoint(lerp(p,q,(ordered[j]+ordered[j-1])/2));
        touches ||= isWet;
        intervals.push({wet:isWet,meters:length*(ordered[j]-ordered[j-1])});
      }
      const metrics={unknown:hazardUnknown(p,q),touches,intervals};from.set(q,metrics);return metrics;
    }
    for (const [index, b] of buildings.entries()) {
      b.intersectsFlood = false; b.reentersFlood = false; b.wetMeters = 0; b.routeUnknown = null;
      if (b.destination == null) { b.crossesFlood = false; continue; }
      b.routeUnknown = false;
      const path = route({ buildings, destinations: selected, graph: g }, index);
      let seenWet = wetPoint(b.p), leftWet = false;
      for (let i = 1; i < path.length; i++) {
        const metrics=routeSegmentMetrics(path[i-1],path[i]);
        b.routeUnknown ||= metrics.unknown;
        b.intersectsFlood ||= metrics.touches;
        for (const interval of metrics.intervals) {
          if (interval.wet) {
            b.wetMeters += interval.meters;
            b.reentersFlood ||= leftWet; seenWet = true;
          } else if (seenWet) leftWet = true;
        }
      }
      b.crossesFlood = b.intersectsFlood;
    }
    for (const i of pending) {
      const b = buildings[i];
      const reachable = pendingReachable.get(i);
      b.reason =
        b.floodClass === "unknown"
          ? "Cobertura de inundação indeterminada na origem"
          : b.node < 0 && o.excludeFlood
          ? "Sem rua seca de acesso (vias inundadas excluídas)"
          : b.node < 0
          ? "Sem acesso à rede de ruas"
          : higherGround && b.elevation === null
            ? "Cota da origem não verificada no relevo"
          : higherGround && reachable.length && reachable.every(d => d.origin !== "usuario" && !verifiedGain(d,b))
            ? "Sem destino com a diferença de cota exigida no tempo escolhido"
          : reachable.length
            ? reachable.some(d=>(!higherGround || d.origin==='usuario' || verifiedGain(d,b)) &&
                (!o.enforceCapacity || d.capacity!==null && d.occupancy!==null) &&
                (d.capacity===null || d.capacity-(d.occupancy??0)>=b.people)) &&
                !allocationShortage.has(i)
              ? "Distribuição de vagas não resolvida"
              : "Sem capacidade disponível ou informada"
            : "Sem destino alcançável no tempo escolhido";
    }
    const required = buildings.filter((b) => b.required),
      assigned = required.filter((b) => b.destination != null),
      walking = walkStats(assigned);
    for(const d of selected){
      const origins=d.assigned.map(i=>buildings[i]),heights=origins.map(b=>b.elevation).filter(v=>v!==null);
      d.walking=walkStats(origins);
      d.originElevation={min:heights.length?Math.min(...heights):null,max:heights.length?Math.max(...heights):null,
        minGain:heights.length && d.elevation!==null?d.elevation-Math.max(...heights):null};
      d.network={component:component[d.node],nodes:componentSizes[component[d.node]],connectedToMain:component[d.node]===mainComponent};
    }
    return {
      graph: g,
      available,
      blockedEdges,
      removed,
      buildings,
      destinations: selected,
      rejected,
      alternatives,
      summary: {
        demandRule: o.allBuildings ? "all_buildings" : "flood_intersection",
        intersectingBuildings: buildings.filter(b=>inArea(b.p)&&b.floodIntersects).length,
        outsideFloodBuildings: buildings.filter(b=>b.demandStatus==='outside_scope').length,
        manualBlockedEdges: blockedEdges.length,
        unknownRemovedEdges,
        objective: balanced ? "balanced" : "legacy",
        selectedAlternative,
        meanWalkSeconds: walking.meanSeconds,
        p90WalkSeconds: walking.p90Seconds,
        maxWalkSeconds: walking.maxSeconds,
        inputBuildings: buildings.length,
        inputStreetSegments,
        routingStreetSegments: origins.length ? streetSegments(roads) : 0,
        roadFocusApplied: !!origins.length && focused !== data.roads.features,
        inAreaBuildings: buildings.filter(b => inArea(b.p)).length,
        indeterminateBuildings: buildings.filter(b => b.demandStatus === "indeterminate").length,
        indeterminatePeople: buildings.filter(b => b.demandStatus === "indeterminate").reduce((sum,b)=>sum+b.people,0),
        unknownCoverageBuildings: buildings.filter(b => inArea(b.p) && (b.exposureClass === "unknown" || b.floodClass === "unknown")).length,
        floodCoverageLegacy: legacyFloodCoverage(floodLayer),
        floodCoveragePartial: !!floodLayer && (legacyFloodCoverage(floodLayer) ||
          unknownInArea(floodLayer.coverage, inArea) ||
          buildings.some(b => inArea(b.p) && (b.exposureClass === "unknown" || b.floodClass === "unknown"))),
        terrainUsed: !!terrain,
        destinationPriorityApplied: higherGround ? "higher" : "coverage",
        minElevationGain: higherGround ? minimumGain : null,
        elevationUnverified: selected.filter(d => d.elevation === null).length,
        unverifiedOrigins: required.filter(b => b.elevation === null).length,
        downhill: assigned.filter(b => b.elevation !== null && selected[b.destination].elevation !== null && selected[b.destination].elevation < b.elevation).length,
        isolatedSuggestions: selected.filter(d=>d.origin==="algoritmo" && !d.network.connectedToMain).length,
        required: required.length,
        assigned: assigned.length,
        unassigned: pending.size,
        crossing: assigned.filter((b) => b.crossesFlood).length,
        crossingPeople: assigned.reduce((n, b) => n + (b.crossesFlood ? b.people : 0), 0),
        people: required.reduce((s, b) => s + b.people, 0),
        served: assigned.reduce((s, b) => s + b.people, 0),
        estimated: required.filter((b) => b.estimated).length,
        assumedFloors: required.filter((b) => b.assumedFloors).length,
        capacityVerified: selected.every((d) => d.capacity !== null && d.occupancy !== null),
      },
      options: Object.fromEntries(Object.entries(o).filter(([key]) => key !== "terrain")),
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
    project,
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
    floodClassAt,
    floodSegmentUnknown,
    focusRoads,
    streetSegments,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.CenarioEngine = api;
})(typeof self !== "undefined" ? self : this);
