'use strict';
const assert = require('node:assert/strict');
const {createHash, webcrypto} = require('node:crypto');
const path = require('node:path');
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const hash = text => createHash('sha256').update(text, 'utf8').digest('hex');
const pedidos = [];
let respostas = {};
globalThis.document = {baseURI: 'https://exemplo.test/site/pagina.html'};
globalThis.console = {...console, warn: () => {}};
globalThis.PrevineSiteRuntime = {fetchResource(url, options) {
  pedidos.push({url, options});
  const body = respostas[url.replace(/^https:\/\/exemplo\.test\/site\//, '').split('?')[0]];
  return Promise.resolve({ok: body !== undefined, status: body === undefined ? 404 : 200,
    json: async () => JSON.parse(body), text: async () => body});
}};
const {carregar, indiceDe} = require(path.join(__dirname, '..', 'assets/js/contornos_por_nivel.js'));
const FONTE = 'assets/data/x/contornos_extravasamento.json';
const INDEX = indiceDe(FONTE), DIR = INDEX.replace('indice.json', '');
const geometry = () => ({type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]]});
function fixture() {
  const contract = {schema_version: 'previne_contornos_por_nivel_v2', fonte_sha256: 'a'.repeat(64),
    metadata: {cidade: 'mucum'}, field_metadata: null};
  const features = [.1, .2].map(n => ({type: 'Feature', properties: {nivel_m: n, area_ha: n * 10},
    geometry: geometry(), _contornos_contract: structuredClone(contract)}));
  const entries = features.map((f, i) => ({arquivo: ['n0010.json', 'n0020.json'][i],
    properties: structuredClone(f.properties), sha256: hash(JSON.stringify(f))}));
  const index = {...contract, hash_encoding: 'sha256_bytes_utf8', fonte: 'contornos_extravasamento.json', niveis: entries};
  respostas = {[INDEX]: JSON.stringify(index)};
  features.forEach((f, i) => {respostas[DIR + entries[i].arquivo] = JSON.stringify(f);});
  pedidos.length = 0;
  return {features, index};
}
async function rejectedBody(change, resign = false) {
  const {features, index} = fixture();
  const fc = await carregar(FONTE), f = fc.features[0];
  change(features[0]);
  const text = JSON.stringify(features[0]);
  respostas[DIR + index.niveis[0].arquivo] = text;
  if (resign) {
    index.niveis[0].sha256 = hash(text);
    respostas[INDEX] = JSON.stringify(index);
    const loaded = await carregar(FONTE);
    await assert.rejects(loaded.carregarGeometria(loaded.features[0]));
    assert.equal(loaded.features[0].geometry, null);
  } else {
    await assert.rejects(fc.carregarGeometria(f));
    assert.equal(f.geometry, null);
  }
}
(async () => {
  assert.equal(INDEX, 'assets/data/x/contornos_extravasamento_niveis/indice.json');
  const {features, index} = fixture();
  const fc = await carregar(FONTE);
  assert.equal(fc._porNivel, true);
  assert.equal(fc.features[1].geometry, null);
  const [a, b] = await Promise.all([fc.carregarGeometria(fc.features[1]), fc.carregarGeometria(fc.features[1])]);
  assert.equal(a, b); assert.deepEqual(a.geometry, geometry());
  await fc.carregarGeometria(a);
  const requests = pedidos.filter(p => p.url.includes('n0020.json'));
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.endsWith('?v=' + index.niveis[1].sha256));
  delete respostas[DIR + 'n0010.json'];
  await assert.rejects(fc.carregarGeometria(fc.features[0]));
  assert.equal(fc.features[0].geometry, null);
  respostas[DIR + 'n0010.json'] = JSON.stringify(features[0]);
  await fc.carregarGeometria(fc.features[0]);
  await assert.rejects(fc.carregarGeometria({...fc.features[0]}));
  await rejectedBody(f => {f.geometry.coordinates[0][1][0] = 99;});
  await rejectedBody(f => {f.properties.nivel_m = 25;});
  await rejectedBody(f => {f.properties.nivel_m = 25;}, true);
  await rejectedBody(f => {f._contornos_contract.fonte_sha256 = 'b'.repeat(64);}, true);
  await rejectedBody(f => {f._contornos_contract.metadata.hand_zero_cm = 400;}, true);
  await rejectedBody(f => {f._contornos_contract.field_metadata = {source_id: 'legacy'};}, true);
  fixture();
  const malformed = JSON.parse(respostas[INDEX]);
  malformed.niveis[1].arquivo = malformed.niveis[0].arquivo;
  respostas[INDEX] = JSON.stringify(malformed);
  await assert.rejects(carregar(FONTE));
  assert.equal(pedidos.some(p => p.url === FONTE), false);
  fixture();
  const stz = 'assets/data/santa_tereza_inundacao/contornos_extravasamento.json';
  respostas[indiceDe(stz)] = respostas[INDEX];
  await assert.rejects(carregar(stz));
  const field = {source_id: 'santa_tereza_lidar_campo_rio_principal_zero160_v1', cidade: 'santa_tereza',
    hand_zero_cm: 160, rio: 'somente rio principal', superficie_inundacao: 'CLIP_MOSAICO_LIDAR_RS.tif (LiDAR bruto)',
    superficie_roteamento: 'FILL_CLIP_MOSAICO_LIDAR_RS.tif'};
  const metadata = {cidade: 'santa_tereza', hand_zero_cm: 160, rio: field.rio, nivel_base_hand_m: 0,
    hand_source: {source_id: field.source_id, scope: field.rio, hand_zero_cm: 160, max_hand_m: 25,
      hash_encoding: 'json_utf8_sorted_keys_compact', contours_sha256: 'c'.repeat(64)}};
  const contract = {schema_version: 'previne_contornos_por_nivel_v2', fonte_sha256: 'd'.repeat(64), metadata, field_metadata: field};
  const body = JSON.stringify({type: 'Feature', properties: {nivel_m: .1}, geometry: geometry(), _contornos_contract: contract});
  const stzIndex = {...contract, hash_encoding: 'sha256_bytes_utf8', fonte: 'contornos_extravasamento.json',
    niveis: Array.from({length: 250}, (_, i) => ({arquivo: 'n' + String((i + 1) * 10).padStart(4, '0') + '.json',
      properties: {nivel_m: (i + 1) / 10}, sha256: hash(body)}))};
  respostas = {[indiceDe(stz)]: JSON.stringify(stzIndex),
    [indiceDe(stz).replace('indice.json', 'n0010.json')]: body};
  const stzLoaded = await carregar(stz);
  await stzLoaded.carregarGeometria(stzLoaded.features[0]);
  assert.deepEqual(stzLoaded.features[0].geometry, geometry());
  for (const bad of [
    d => {d.metadata.hand_zero_cm = 400;}, d => {d.metadata.rio = 'other';},
    d => {d.field_metadata.superficie_inundacao = 'FILL';}, d => {d.niveis.pop();},
    d => {d.metadata.hand_source.source_id = 'legacy';}, d => {d.metadata.preview_only = true;}
  ]) {
    const wrong = structuredClone(stzIndex); bad(wrong);
    respostas[indiceDe(stz)] = JSON.stringify(wrong);
    await assert.rejects(carregar(stz));
  }
  fixture();
  const old = JSON.parse(respostas[INDEX]); old.schema_version = 'old';
  respostas[INDEX] = JSON.stringify(old);
  await assert.rejects(carregar(FONTE));
  respostas[INDEX] = '{malformed';
  await assert.rejects(carregar(FONTE));
  const full = {type: 'FeatureCollection', features: [{type: 'Feature', properties: {nivel_m: .1}, geometry: geometry()}]};
  respostas = {[FONTE]: JSON.stringify(full)}; pedidos.length = 0;
  assert.deepEqual(await carregar(FONTE), full);
  assert.ok(pedidos.find(p => p.url === FONTE).options.timeoutMs >= 60000);
  console.log('OK contornos v2: digest, source/datum/level binding, swap/tampering, cache/retry, fail-closed index, full fallback');
})().catch(error => {console.error(error); process.exitCode = 1;});
