/* HAND experimental: condicionamento por priority-flood, fluxo D8 e drenagem por área contribuinte. */
(function (root) {
  "use strict";
  // rivers (opcional): 1 nas células onde há rio mapeado; elas contam como drenagem mesmo sem
  // área contribuinte dentro do recorte (o rio que vem de fora da área)
  function hand(
    values,
    width,
    height,
    cellArea,
    threshold,
    level,
    bbox,
    rivers,
  ) {
    if (values.length !== width * height || width < 3 || height < 3)
      throw Error("Raster inválido.");
    if (rivers && rivers.length !== values.length)
      throw Error("Máscara de rios com tamanho diferente do terreno.");
    if (
      !Number.isFinite(level) ||
      level < 0 ||
      !Number.isFinite(threshold) ||
      threshold <= 0 ||
      !Number.isFinite(cellArea) || cellArea <= 0
    )
      throw Error("Nível e área de drenagem inválidos.");
    const n = values.length,
      z = Float64Array.from(values),
      seen = new Uint8Array(n),
      heap = [];
    function push(v, i) {
      let k = heap.length;
      heap.push([v, i]);
      while (k) {
        const p = (k - 1) >> 1;
        if (heap[p][0] <= v) break;
        heap[k] = heap[p];
        k = p;
      }
      heap[k] = [v, i];
    }
    function pop() {
      const top = heap[0],
        v = heap.pop();
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let j = i * 2 + 1;
          if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++;
          if (heap[j][0] >= v[0]) break;
          heap[i] = heap[j];
          i = j;
        }
        heap[i] = v;
      }
      return top;
    }
    for (let i = 0; i < n; i++)
      // Check the original sample: typed-array conversion turns null/false
      // into zero and numeric strings into elevations, hiding missing data.
      if (!Number.isFinite(values[i]))
        throw Error(
          "Recorte com lacunas/nodata. Selecione uma área coberta pelo raster.",
        );
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (!x || !y || x === width - 1 || y === height - 1) {
          const i = y * width + x;
          seen[i] = 1;
          push(z[i], i);
        }
    while (heap.length) {
      const [, i] = pop();
      const x = i % width,
        y = Math.floor(i / width);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx,
            yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const j = yy * width + xx;
          if (seen[j]) continue;
          seen[j] = 1;
          z[j] = Math.max(z[j], z[i]);
          push(z[j], j);
        }
    }
    // O preenchimento de depressões não define a direção de fluxo. D8 usa o
    // maior declive do terreno condicionado; planícies seguem uma busca em
    // largura até uma saída mais baixa ou um rio mapeado na mesma cota.
    const flow = new Int32Array(n).fill(-2),
      queue = new Int32Array(n),
      [bw, bs, be, bn] = bbox,
      sx = Math.abs((be - bw) / width * 111320 * Math.cos((bs + bn) * Math.PI / 360)),
      sy = Math.abs((bn - bs) / height * 111320);
    let head = 0, tail = 0;
    for (let i = 0; i < n; i++) {
      const x = i % width, y = Math.floor(i / width);
      let slope = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const j = yy * width + xx,
            drop = (z[i] - z[j]) / Math.hypot(dx * sx, dy * sy);
          if (drop > slope) { slope = drop; flow[i] = j; }
        }
      if (flow[i] >= 0 || (rivers && rivers[i])) {
        if (flow[i] === -2) flow[i] = -1;
        queue[tail++] = i;
      }
    }
    function resolveFlats() {
      while (head < tail) {
        const i = queue[head++], x = i % width, y = Math.floor(i / width);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
            const j = yy * width + xx;
            if (flow[j] === -2 && z[j] === z[i]) {
              flow[j] = i;
              queue[tail++] = j;
            }
          }
      }
    }
    resolveFlats();
    // Só as planícies ainda sem rio/saída usam a borda como exutório.
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if ((!x || !y || x === width - 1 || y === height - 1) && flow[i] === -2) {
          flow[i] = -1;
          queue[tail++] = i;
        }
      }
    resolveFlats();
    if (tail !== n) throw Error("Não foi possível resolver a drenagem das planícies deste recorte.");
    const incoming = new Uint8Array(n),
      acc = new Float64Array(n).fill(cellArea),
      drain = new Float64Array(n).fill(NaN),
      order = new Int32Array(n);
    for (let i = 0; i < n; i++) if (flow[i] >= 0) incoming[flow[i]]++;
    head = tail = 0;
    for (let i = 0; i < n; i++) if (!incoming[i]) order[tail++] = i;
    while (head < tail) {
      const i = order[head++], j = flow[i];
      if (j >= 0) {
        acc[j] += acc[i];
        if (!--incoming[j]) order[tail++] = j;
      }
    }
    if (tail !== n) throw Error("Ciclo inesperado na drenagem do terreno.");
    const wet = new Uint8Array(n);
    let streams = 0, unknown = 0;
    for (let k = n - 1; k >= 0; k--) {
      const i = order[k];
      const stream = acc[i] >= threshold || !!(rivers && rivers[i]);
      if (stream) streams++;
      drain[i] = stream ? z[i] : flow[i] >= 0 ? drain[flow[i]] : NaN;
      const h = z[i] - drain[i];
      if (!Number.isFinite(h)) unknown++;
      if (Number.isFinite(h) && h <= level) wet[i] = 1;
    }
    if (!streams)
      throw Error(
        "Nenhuma drenagem encontrada. Amplie a área ou reduza a área contribuinte.",
      );
    const [west, south, east, north] = bbox,
      dx = (east - west) / width,
      dy = (north - south) / height,
      features = [];
    for (let y = 0; y < height; y++) {
      let start = -1;
      for (let x = 0; x <= width; x++) {
        const w = x < width && wet[y * width + x];
        if (w && start < 0) start = x;
        if (!w && start >= 0) {
          const a = west + start * dx,
            b = west + x * dx,
            c = north - (y + 1) * dy,
            d = north - y * dy;
          features.push({
            type: "Feature",
            properties: { modelo: "HAND experimental", nivel_m: level },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [a, c],
                  [b, c],
                  [b, d],
                  [a, d],
                  [a, c],
                ],
              ],
            },
          });
          start = -1;
        }
      }
    }
    return { type: "FeatureCollection", features,
      metadata: { drainageThresholdM2: threshold, drainageCells: streams,
        unresolvedCells: unknown, totalCells: n } };
  }
  function writeGeoTIFF(t) {
    if (!t || typeof t !== "object") throw Error("Terreno inválido.");
    const { width, height, bbox, values } = t;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
        !Number.isSafeInteger(width * height) ||
        !(Array.isArray(values) || ArrayBuffer.isView(values)) || values.length !== width * height)
      throw Error("Dimensões do terreno inválidas.");
    if (!(Array.isArray(bbox) || ArrayBuffer.isView(bbox)) || bbox.length !== 4)
      throw Error("Limites EPSG:4326 do terreno inválidos.");
    const [w, s, e, n] = bbox,
      scaleX = (e - w) / width, scaleY = (n - s) / height;
    if (![w, s, e, n].every(Number.isFinite) || !(w < e && s < n) ||
        w < -180 || e > 180 || s < -90 || n > 90 ||
        !Number.isFinite(scaleX) || !Number.isFinite(scaleY) || scaleX <= 0 || scaleY <= 0)
      throw Error("Limites EPSG:4326 ou escala de pixel inválidos.");
    const count = 14,
      ifdEnd = 8 + 2 + count * 12 + 4,
      scaleOffset = (ifdEnd + 7) & ~7,
      tieOffset = scaleOffset + 24,
      keysOffset = tieOffset + 48,
      pixelsOffset = keysOffset + 32;
    const bytes = pixelsOffset + values.length * 4;
    if (!Number.isSafeInteger(bytes) || bytes > 0xffffffff)
      throw Error("Dimensões do terreno inválidas para TIFF de 32 bits.");
    // Check original samples before Float32 encoding can coerce missing values
    // to zero or overflow finite elevations to infinity. NaN remains a gap.
    for (let i = 0; i < values.length; i++) {
      const x = values[i];
      if (typeof x !== "number" || (!Number.isNaN(x) &&
          (!Number.isFinite(x) || !Number.isFinite(Math.fround(x)))))
        throw Error("Amostra de elevação inválida; use número finito ou NaN para NoData.");
    }
    const buffer = new ArrayBuffer(bytes),
      v = new DataView(buffer);
    v.setUint16(0, 0x4949, true);
    v.setUint16(2, 42, true);
    v.setUint32(4, 8, true);
    v.setUint16(8, count, true);
    const tags = [
      [256, 4, 1, width],
      [257, 4, 1, height],
      [258, 3, 1, 32],
      [259, 3, 1, 1],
      [262, 3, 1, 1],
      [273, 4, 1, pixelsOffset],
      [277, 3, 1, 1],
      [278, 4, 1, height],
      [279, 4, 1, values.length * 4],
      [284, 3, 1, 1],
      [339, 3, 1, 3],
      [33550, 12, 3, scaleOffset],
      [33922, 12, 6, tieOffset],
      [34735, 3, 16, keysOffset],
    ];
    tags.forEach(([tag, type, n, value], i) => {
      const o = 10 + i * 12;
      v.setUint16(o, tag, true);
      v.setUint16(o + 2, type, true);
      v.setUint32(o + 4, n, true);
      if (type === 3 && n === 1) v.setUint16(o + 8, value, true);
      else v.setUint32(o + 8, value, true);
    });
    [scaleX, scaleY, 0].forEach((x, i) =>
      v.setFloat64(scaleOffset + i * 8, x, true),
    );
    [0, 0, 0, w, n, 0].forEach((x, i) =>
      v.setFloat64(tieOffset + i * 8, x, true),
    );
    [1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326].forEach(
      (x, i) => v.setUint16(keysOffset + i * 2, x, true),
    );
    values.forEach((x, i) => v.setFloat32(pixelsOffset + i * 4, x, true));
    return buffer;
  }
  const api = { hand, writeGeoTIFF };
  if (typeof module !== "undefined") module.exports = api;
  else root.CenarioTerreno = api;
})(typeof self !== "undefined" ? self : this);
