/* HAND experimental: condicionamento por priority-flood, fluxo D8 e drenagem por área contribuinte. */
(function (root) {
  "use strict";
  // Cell-centre AOI rasterization. This mask selects where to assess coverage;
  // it never changes a HAND wet/dry/unknown class.
  function areaMask(width, height, bbox, area) {
    const mask = new Uint8Array(width * height);
    if (!area?.features?.length) { mask.fill(1); return mask; }
    const [w,s,e,n] = bbox, dx = (e-w)/width, dy = (n-s)/height;
    // Match the planner's 1 cm boundary tolerance: outer edges belong to the
    // AOI, hole edges do not. Scan only cells near an edge, keeping span fills
    // for the interior instead of testing every cell against every polygon.
    const rad=Math.PI/180, tolerance=.01/6371000/rad;
    function boundary(a,b,visit) {
      const y0=Math.max(0,Math.ceil((n-Math.max(a[1],b[1])-tolerance)/dy-.5)),
        y1=Math.min(height-1,Math.floor((n-Math.min(a[1],b[1])+tolerance)/dy-.5));
      for(let y=y0;y<=y1;y++) {
        const lat=n-(y+.5)*dy,c=Math.cos(lat*rad),lonTolerance=tolerance/Math.max(Math.abs(c),1e-12),
          vertical=b[1]-a[1],horizontal=b[0]-a[0],flat=Math.abs(vertical)<=2*tolerance,
          x=flat?0:a[0]+(lat-a[1])*horizontal/vertical,
          extra=flat?0:lonTolerance+tolerance*Math.abs(horizontal/vertical),
          left=flat?Math.min(a[0],b[0])-lonTolerance:x-extra,
          right=flat?Math.max(a[0],b[0])+lonTolerance:x+extra,
          x0=Math.max(0,Math.ceil((left-w)/dx-.5)),x1=Math.min(width-1,Math.floor((right-w)/dx-.5));
        for(let j=x0;j<=x1;j++) {
          const lon=w+(j+.5)*dx,vx=horizontal*c,den=vx*vx+vertical*vertical,
            t=den?Math.max(0,Math.min(1,((lon-a[0])*c*vx+(lat-a[1])*vertical)/den)):0,
            qx=a[0]+t*horizontal,qy=a[1]+t*vertical,
            h=Math.sin((lat-qy)*rad/2)**2+Math.cos(lat*rad)*Math.cos(qy*rad)*Math.sin((lon-qx)*rad/2)**2;
          if(2*6371000*Math.asin(Math.min(1,Math.sqrt(h)))<.01)visit(y*width+j);
        }
      }
    }
    for (const feature of area.features) {
      const g = feature.geometry, polys = g.type === "Polygon" ? [g.coordinates]
        : g.type === "MultiPolygon" ? g.coordinates : [];
      for (const rings of polys) {
        const rows = new Map(),outer=new Set(),holes=new Map();
        rings.forEach((ring,index)=>{for(let i=1;i<ring.length;i++)boundary(ring[i-1],ring[i],k=>{
          if(index===0)outer.add(k);else holes.set(k,mask[k]);
        });});
        for (const ring of rings) for (let i=1;i<ring.length;i++) {
          const a=ring[i-1],b=ring[i]; if(a[1]===b[1])continue;
          const y0=Math.max(0,Math.ceil((n-Math.max(a[1],b[1]))/dy-.5)),
            y1=Math.min(height-1,Math.ceil((n-Math.min(a[1],b[1]))/dy-.5)-1);
          for(let y=y0;y<=y1;y++) {
            const lat=n-(y+.5)*dy,x=a[0]+(lat-a[1])*(b[0]-a[0])/(b[1]-a[1]);
            if(!rows.has(y))rows.set(y,[]);rows.get(y).push(x);
          }
        }
        for(const [y,xs] of rows) {
          xs.sort((a,b)=>a-b);
          for(let j=0;j+1<xs.length;j+=2) {
            const x0=Math.max(0,Math.ceil((xs[j]-w)/dx-.5)),
              x1=Math.min(width,Math.ceil((xs[j+1]-w)/dx-.5));
            mask.fill(1,y*width+x0,y*width+Math.max(x0,x1));
          }
        }
        for(const k of outer)mask[k]=1;
        // Restore prior coverage where a hole boundary crosses this polygon's
        // spans; another polygon may already include the same cell.
        for(const [k,previous] of holes)mask[k]=previous;
      }
    }
    return mask;
  }
  function coverageSummary(layer, mask) {
    const classes=layer.coverage.classes;
    if(mask&&mask.length!==classes.length)throw Error("Máscara da área incompatível com o relevo.");
    const counts={total:0,unknown:0,dry:0,wet:0};
    for(let i=0;i<classes.length;i++)if(!mask||mask[i]) {
      counts.total++;counts[classes[i]===0?"unknown":classes[i]===1?"dry":"wet"]++;
    }
    return counts;
  }
  // Keep the requested network if it already evaluates the AOI. Refine only
  // when it has unknown cells and no wet reference in the selected area.
  // The existing 1 / 0.1 km² fallbacks remain a bounded, explicit model choice.
  async function refineDrainage(run, requested, mask, automatic=true) {
    const limits=[requested,...(automatic?[1,.1].filter(x=>x<requested):[])],trials=[];
    let best=null,lastError;
    for(const limit of limits) {
      let layer;
      try { layer=await run(limit); }
      catch(error) {
        if(!/Nenhuma drenagem/.test(error.message))throw error;
        lastError=error;trials.push({limit,noDrainage:true});continue;
      }
      const coverage=coverageSummary(layer,mask),candidate={layer,used:limit,coverage};
      trials.push({limit,...coverage});
      if(!best||coverage.unknown<best.coverage.unknown||(!best.coverage.wet&&coverage.wet))best=candidate;
      if(!automatic||!coverage.total||!coverage.unknown||coverage.wet)break;
    }
    if(!best)throw lastError;
    return {...best,requested,trials};
  }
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
    if (!Number.isInteger(width) || !Number.isInteger(height) ||
      values.length !== width * height || width < 3 || height < 3 || width * height > 4000000)
      throw Error("Raster inválido.");
    if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite) ||
      bbox[0] >= bbox[2] || bbox[1] >= bbox[3] || bbox[0] < -180 || bbox[2] > 180 ||
      bbox[1] < -90 || bbox[3] > 90)
      throw Error("Extensão do raster inválida.");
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
      if (!Number.isFinite(z[i]))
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
    const wet = new Uint8Array(n), classes = new Array(n);
    let streams = 0, unknown = 0;
    for (let k = n - 1; k >= 0; k--) {
      const i = order[k];
      const stream = acc[i] >= threshold || !!(rivers && rivers[i]);
      if (stream) streams++;
      drain[i] = stream ? z[i] : flow[i] >= 0 ? drain[flow[i]] : NaN;
      const h = z[i] - drain[i];
      if (!Number.isFinite(h)) unknown++;
      if (Number.isFinite(h) && h <= level) wet[i] = 1;
      classes[i] = !Number.isFinite(h) ? 0 : wet[i] ? 2 : 1;
    }
    if (!streams)
      throw Error(
        "Nenhuma drenagem encontrada. Amplie a área ou reduza a área contribuinte.",
      );
    const features = faixas(wet, width, height, bbox, 1,
      { modelo: "HAND experimental", nivel_m: level });
    return { type: "FeatureCollection", features,
      // Grade serializável: 0 desconhecido, 1 seco, 2 molhado; linhas de norte a sul.
      coverage: { version: 1, width, height, bbox: bbox.slice(), classes },
      metadata: { drainageThresholdM2: threshold, drainageCells: streams,
        unresolvedCells: unknown, totalCells: n } };
  }
  // Retângulos por linha da grade (de norte a sul) nas células com valor `alvo`: a mancha molhada
  // (wet = 1) ou, na cobertura, as células sem drenagem conhecida (classe 0).
  function faixas(grade, width, height, bbox, alvo, properties = {}) {
    const [west, , east, north] = bbox,
      dx = (east - west) / width,
      dy = (north - bbox[1]) / height,
      features = [];
    for (let y = 0; y < height; y++) {
      let start = -1;
      for (let x = 0; x <= width; x++) {
        const w = x < width && grade[y * width + x] === alvo;
        if (w && start < 0) start = x;
        if (!w && start >= 0) {
          const a = west + start * dx,
            b = west + x * dx,
            c = north - (y + 1) * dy,
            d = north - y * dy;
          features.push({
            type: "Feature",
            properties: { ...properties },
            geometry: { type: "Polygon", coordinates: [[[a, c], [b, c], [b, d], [a, d], [a, c]]] },
          });
          start = -1;
        }
      }
    }
    return features;
  }
  function writeGeoTIFF(t) {
    // definicao: grade em metros, na projeção escrita no texto da referência (relevo enviado como .asc ou .xyz)
    const { width, height, bbox, values, definicao } = t,
      texto = definicao ? definicao + "|\0" : "",
      chaves = definicao
        ? [1, 1, 0, 4, 1024, 0, 1, 1, 1025, 0, 1, 1, 1026, 34737, texto.length - 1, 0, 3072, 0, 1, 32767]
        : [1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326];
    if (values.length !== width * height)
      throw Error("Dimensões do terreno inválidas.");
    const count = definicao ? 15 : 14,
      ifdEnd = 8 + 2 + count * 12 + 4,
      scaleOffset = (ifdEnd + 7) & ~7,
      tieOffset = scaleOffset + 24,
      keysOffset = tieOffset + 48,
      textoOffset = keysOffset + chaves.length * 2,
      pixelsOffset = (textoOffset + texto.length + 7) & ~7;
    const buffer = new ArrayBuffer(pixelsOffset + values.length * 4),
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
      [34735, 3, chaves.length, keysOffset],
      ...(definicao ? [[34737, 2, texto.length, textoOffset]] : []),
    ];
    tags.forEach(([tag, type, n, value], i) => {
      const o = 10 + i * 12;
      v.setUint16(o, tag, true);
      v.setUint16(o + 2, type, true);
      v.setUint32(o + 4, n, true);
      if (type === 3 && n === 1) v.setUint16(o + 8, value, true);
      else v.setUint32(o + 8, value, true);
    });
    const [w, s, e, n] = bbox;
    [(e - w) / width, (n - s) / height, 0].forEach((x, i) =>
      v.setFloat64(scaleOffset + i * 8, x, true),
    );
    [0, 0, 0, w, n, 0].forEach((x, i) =>
      v.setFloat64(tieOffset + i * 8, x, true),
    );
    chaves.forEach((x, i) => v.setUint16(keysOffset + i * 2, x, true));
    for (let i = 0; i < texto.length; i++) v.setUint8(textoOffset + i, texto.charCodeAt(i));
    values.forEach((x, i) => v.setFloat32(pixelsOffset + i * 4, x, true));
    return buffer;
  }
  const api = { hand, faixas, writeGeoTIFF, areaMask, coverageSummary, refineDrainage };
  if (typeof module !== "undefined") module.exports = api;
  else root.CenarioTerreno = api;
})(typeof self !== "undefined" ? self : this);
