// Contornos HAND por nível para as páginas de previsão.
// Baixa um índice leve (propriedades de todos os níveis, sem geometria) e busca a geometria de
// cada nível só quando ela vai ser desenhada. Se o índice não existir (ex.: arquivo aberto fora
// do Pages), baixa o arquivo completo, como antes. O índice e os arquivos por nível são gerados
// no deploy por codigo_python/02_mdt_hand_mancha/dividir_contornos_por_nivel.py.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PrevineContornos = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const SCHEMA = 'previne_contornos_por_nivel_v2';
  const HEX = /^[a-f0-9]{64}$/;

  function igual(a, b) {
    const ordenar = x => x && typeof x === 'object' ? Array.isArray(x) ? x.map(ordenar) :
      Object.fromEntries(Object.keys(x).sort().map(k => [k, ordenar(x[k])])) : x;
    return JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b));
  }

  function validarIndice(indice, url) {
    if (!indice || indice.schema_version !== SCHEMA || indice.hash_encoding !== 'sha256_bytes_utf8' ||
        !HEX.test(indice.fonte_sha256) || indice.fonte !== String(url).split(/[?#]/)[0].split('/').pop() ||
        !Array.isArray(indice.niveis) || !indice.niveis.length) {
      throw new Error('contrato do índice de contornos inválido');
    }
    const vistos = new Set();
    for (const n of indice.niveis) {
      const level = n.properties && n.properties.nivel_m;
      if (!/^n\d{4}\.json$/.test(n.arquivo) || !HEX.test(n.sha256) || typeof level !== 'number' ||
          !Number.isFinite(level) || vistos.has(n.arquivo) || n.arquivo !== 'n' + String(Math.round(level * 100)).padStart(4, '0') + '.json') {
        throw new Error('entrada de nível inválida ou repetida');
      }
      vistos.add(n.arquivo);
    }
    const m = indice.metadata || {}, f = indice.field_metadata || {}, h = m.hand_source || {};
    if (/santa_tereza_inundacao\//.test(url) || m.cidade === 'santa_tereza') {
      if (m.cidade !== 'santa_tereza' || m.hand_zero_cm !== 160 || m.rio !== 'somente rio principal' ||
          m.nivel_base_hand_m !== 0 || m.preview_only === true ||
          f.source_id !== 'santa_tereza_lidar_campo_rio_principal_zero160_v1' ||
          f.cidade !== m.cidade || f.hand_zero_cm !== 160 || f.rio !== m.rio ||
          f.superficie_inundacao !== 'CLIP_MOSAICO_LIDAR_RS.tif (LiDAR bruto)' ||
          f.superficie_roteamento !== 'FILL_CLIP_MOSAICO_LIDAR_RS.tif' ||
          h.source_id !== f.source_id || h.scope !== f.rio || h.hand_zero_cm !== 160 || h.max_hand_m !== 25 ||
          h.hash_encoding !== 'json_utf8_sorted_keys_compact' || !HEX.test(h.contours_sha256) ||
          indice.niveis.length !== 250 || indice.niveis.some((n, i) => Math.abs(n.properties.nivel_m - (i + 1) / 10) > 1e-10)) {
        throw new Error('índice STZ incompatível com a fonte de campo/extravasamento HAND 0');
      }
    }
  }

  async function digest(texto) {
    if (!root.crypto || !root.crypto.subtle) throw new Error('SHA-256 indisponível; geometria não verificada');
    const bytes = new TextEncoder().encode(texto);
    const hash = await root.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  }

  function indiceDe(url) {
    return String(url).replace(/\.json(?:\?.*)?$/, '_niveis/indice.json');
  }

  function buscar(url, opcoes) {
    const runtime = root.PrevineSiteRuntime;
    const pedido = runtime ? runtime.fetchResource(url, opcoes) : root.fetch(url, opcoes);
    return pedido.then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' em ' + url);
      return r;
    });
  }

  function buscarJson(url, opcoes) { return buscar(url, opcoes).then(r => r.json()); }

  function colecaoPorNivel(indice, urlIndice) {
    const base = new URL('.', new URL(urlIndice, root.document ? root.document.baseURI : urlIndice)).href;
    // A versão no endereço deixa o navegador guardar cada nível até a fonte mudar.
    const pendentes = {};
    const features = indice.niveis.map(function (n) {
      return { type: 'Feature', properties: n.properties, geometry: null, _arquivo: n.arquivo };
    });
    return {
      type: 'FeatureCollection',
      features: features,
      metadata: indice.metadata,
      _porNivel: true,
      carregarGeometria: function (feat) {
        if (!features.includes(feat)) return Promise.reject(new Error('feature não pertence a este índice'));
        if (feat.geometry) return Promise.resolve(feat);
        const arquivo = feat._arquivo;
        const entry = indice.niveis[features.indexOf(feat)];
        if (!pendentes[arquivo]) {
          pendentes[arquivo] = buscar(base + arquivo + '?v=' + entry.sha256, {}).then(r => r.text()).then(async function (body) {
            if (await digest(body) !== entry.sha256) throw new Error('hash da geometria incompatível: ' + arquivo);
            const f = JSON.parse(body), c = f._contornos_contract;
            if (f.type !== 'Feature' || !f.geometry || !igual(f.properties, entry.properties) || !c ||
                c.schema_version !== SCHEMA || c.fonte_sha256 !== indice.fonte_sha256 ||
                !igual(c.metadata, indice.metadata) || !igual(c.field_metadata, indice.field_metadata)) {
              throw new Error('geometria sem vínculo com nível/fonte/datum do índice: ' + arquivo);
            }
            feat.geometry = f.geometry;
            return feat;
          }).catch(function (erro) {
            delete pendentes[arquivo];
            throw erro;
          });
        }
        return pendentes[arquivo];
      },
    };
  }

  async function carregar(urlCompleto) {
    const urlIndice = indiceDe(urlCompleto);
    let resposta;
    try {
      resposta = await buscar(urlIndice, { cache: 'no-store' });
    } catch (erro) {
      if (root.console) root.console.warn('contornos por nível indisponíveis; usando o arquivo completo', erro);
      // O arquivo completo tem dezenas de MB: 12 s (padrão do runtime) não bastam numa rede lenta.
      return buscarJson(urlCompleto, { cache: 'no-store', timeoutMs: 90000 });
    }
    // Índice presente mas incompatível não autoriza downgrade silencioso.
    const indice = await resposta.json();
    validarIndice(indice, urlCompleto);
    return colecaoPorNivel(indice, urlIndice);
  }

  return { carregar: carregar, indiceDe: indiceDe };
});
