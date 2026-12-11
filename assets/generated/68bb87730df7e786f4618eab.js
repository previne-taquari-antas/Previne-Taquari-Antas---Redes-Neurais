
// O cabeçalho fica acima do mapa; esta margem impede que popups longos sejam
// automaticamente posicionados por trás dele.
const POPUP_OPTS = {
  autoPan: true,
  autoPanPaddingTopLeft: [12, 84],
  autoPanPaddingBottomRight: [12, 18],
  maxWidth: 360,
};
// Padroniza também popups de serviços e perigo, que são criados sob demanda.
const _bindPopupPrevine = L.Layer.prototype.bindPopup;
L.Layer.prototype.bindPopup = function(content, options){
  return _bindPopupPrevine.call(this, content, {...POPUP_OPTS, ...(options || {})});
};
"use strict";
const DATA = "assets/data/vulnerabilidade";
// fallback: a cópia desta página no PMRR não carrega os 12 MB de dados junto —
// quando o caminho relativo não existir, busca direto do repositório Previne
// SHA fixo para evitar misturar a pagina publicada com o branch mutavel `main`.
const DATA_FALLBACK_COMMIT = "190e62e290e7e195d9e153032e19bddc5c610c0d";
const DATA_FALLBACK = `https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fprevine-taquari-antas%2FPrevine-Taquari-Antas---Redes-Neurais-cientifico%2Fraw%2F%24%7BDATA_FALLBACK_COMMIT%7D%2Fassets%2Fdata%2Fvulnerabilidade`;
const cacheJSON = new Map();
let fallbackUsado = false;
async function fetchJSON(url){
  const r = await fetch(url, {credentials:"same-origin"});
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}
function carrega(arq, base){
  const b1 = base || DATA;
  const b2 = b1.replace(/^assets/, DATA_FALLBACK.slice(0, DATA_FALLBACK.indexOf("/assets")) + "/assets");
  const chave = `${b1}/${arq}`;
  if (!cacheJSON.has(chave)){
    const pedido = fetchJSON(chave)
      .catch(async primeiroErro=>{
        try { const dado = await fetchJSON(`${b2}/${arq}`); fallbackUsado = true; return dado; }
        catch (segundoErro){ const erro = new Error(`não foi possível carregar ${arq}`); erro.cause = segundoErro || primeiroErro; throw erro; }
      })
      .catch(erro=>{ cacheJSON.delete(chave); throw erro; });
    cacheJSON.set(chave, pedido);
  }
  return cacheJSON.get(chave);
}
const SERV = "assets/data/servicos";
const INDS = [
  {k:"mulheres", nome:"Mulheres",       pct:true, un:" pessoas", grupo:"Pessoas"},
  {k:"c0_4",     nome:"Crianças 0–4",   pct:true, un:" pessoas", grupo:"Pessoas"},
  {k:"c5_9",     nome:"Crianças 5–9",   pct:true, un:" pessoas", grupo:"Pessoas"},
  {k:"i60_69",   nome:"Idosos 60–69",   pct:true, un:" pessoas", grupo:"Pessoas"},
  {k:"i70m",     nome:"Idosos 70+",     pct:true, un:" pessoas", grupo:"Pessoas"},
  {k:"indigenas",nome:"Indígenas",      pct:true, un:" pessoas", grupo:"Pessoas"},
  {k:"pretos_pardos", nome:"Pretos e pardos", pct:true, un:" pessoas", opt:true, grupo:"Pessoas"},
  // Grupo curto e sempre visível: esses campos estavam escondidos entre os
  // agregados municipais, o que fazia TEA/PcD parecerem ausentes.
  {k:"pcd_pessoas_2mais", nome:"Pessoas com deficiência (PcD) — contagem (2+ anos)", pct:false, un:" pessoas", municipalOnly:true, agregado:true, grupo:"Deficiência e TEA"},
  {k:"pcd_pct_2mais", nome:"Pessoas com deficiência (PcD) — percentual entre pessoas de 2+ anos (%)", pct:false, un:"%", denominador:"pessoas de 2 anos ou mais", municipalOnly:true, agregado:true, grupo:"Deficiência e TEA"},
  {k:"tea_pessoas", nome:"Transtorno do espectro autista (TEA) — contagem", pct:false, un:" pessoas", municipalOnly:true, agregado:true, grupo:"Deficiência e TEA"},
  {k:"tea_pct", nome:"Transtorno do espectro autista (TEA) — percentual de residentes diagnosticados com autismo (% da população residente total)", pct:false, un:"%", denominador:"população residente total", numerador:"população residente diagnosticada com autismo", municipalOnly:true, agregado:true, grupo:"Deficiência e TEA"},
  {k:"renda_resp",    nome:"Renda do responsável", money:true, opt:true, grupo:"Condições domiciliares"},
  {k:"dom_agua",   nome:"Água — rede geral",   pct:true, base:"dom_ocupados", un:" domicílios", opt:true, grupo:"Condições domiciliares"},
  {k:"dom_esgoto", nome:"Esgoto — rede geral", pct:true, base:"dom_ocupados", un:" domicílios", opt:true, grupo:"Condições domiciliares"},
  {k:"dom_ocupados", nome:"Domicílios permanentes ocupados", pct:false, un:" domicílios", opt:true, grupo:"Condições domiciliares"},
  {k:"dens",     nome:"Densidade",      pct:false, un:" hab/km²", grupo:"Exposição"},
  {k:"dom",      nome:"Domicílios totais (setor)", pct:false, un:" domicílios", grupo:"Exposição"},
  {k:"pop",      nome:"População",      pct:false, un:" pessoas", grupo:"Exposição"},
  // Agregados oficiais municipais recebidos/recuperados no Censo 2022.
  // municipalOnly evita que estes campos sejam lidos como estimativa na bacia
  // ou como valor de cada setor no drill-down.
  {k:"dom_improvisados", nome:"Domicílios improvisados (IBGE)", pct:false, un:" domicílios", opt:true, municipalOnly:true, agregado:true, grupo:"Agregados municipais IBGE"},
  {k:"dom_coletivos_com_morador", nome:"Domicílios coletivos com morador", pct:false, un:" domicílios", opt:true, municipalOnly:true, agregado:true, grupo:"Agregados municipais IBGE"},
  {k:"entorno_pavimentada_pct", nome:"Entorno · via pavimentada (%)", pct:false, un:"%", denominador:"domicílios selecionados (V05000)", opt:true, municipalOnly:true, agregado:true, grupo:"Entorno urbano IBGE"},
  {k:"entorno_bueiro_pct", nome:"Entorno · bueiro (%)", pct:false, un:"%", denominador:"domicílios selecionados (V05000)", opt:true, municipalOnly:true, agregado:true, grupo:"Entorno urbano IBGE"},
  {k:"entorno_iluminacao_pct", nome:"Entorno · iluminação (%)", pct:false, un:"%", denominador:"domicílios selecionados (V05000)", opt:true, municipalOnly:true, agregado:true, grupo:"Entorno urbano IBGE"},
  {k:"entorno_ponto_onibus_pct", nome:"Entorno · ponto de ônibus (%)", pct:false, un:"%", denominador:"domicílios selecionados (V05000)", opt:true, municipalOnly:true, agregado:true, grupo:"Entorno urbano IBGE"},
  {k:"entorno_rampa_pct", nome:"Entorno · rampa (%)", pct:false, un:"%", denominador:"domicílios selecionados (V05000)", opt:true, municipalOnly:true, agregado:true, grupo:"Entorno urbano IBGE"},
  // densidade de serviços por 10 mil habitantes (contagem por município ÷ população)
  {k:"svc_ubs",      nome:"Saúde IEDE · pontos publicados /10 mil hab",     svc:true, parcial:true, un:" /10 mil hab", grupo:"Cadastros de serviços*"},
  {k:"svc_escolas",  nome:"Escolas IEDE · pontos publicados /10 mil hab",   svc:true, parcial:true, un:" /10 mil hab", grupo:"Cadastros de serviços*"},
  {k:"svc_hospitais",nome:"Hospitais IEDE · pontos publicados /10 mil hab", svc:true, parcial:true, un:" /10 mil hab", grupo:"Cadastros de serviços*"},
  {k:"svc_bombeiros", nome:"Bombeiros IEDE · pontos publicados /10 mil hab", svc:true, parcial:true, un:" /10 mil hab", grupo:"Cadastros de serviços*"},
  // capacidade municipal (ICM/MIDR) — categórico por faixa A–D
  {k:"icm",          nome:"Capacidade municipal (ICM)",  cat:true, grupo:"Capacidade municipal"},
];
// rampa roxa: não briga com o verde do terreno/satélite (pedido da Juliana)
const CORES_PADRAO = ["#f3eef6","#d9c7e3","#b394c9","#8759a8","#4d2a6e"];
// rampa azul–verde (melhor contraste para daltonismo de vermelho–verde)
const CORES_DALTONISMO = ["#f7fbff","#c6dbef","#6baed6","#2171b5","#08306b"];
let CORES = CORES_PADRAO.slice();
const WELCOME_KEY = "previne_vuln_welcome_v1";
const COLORBLIND_KEY = "previne_vuln_colorblind_v1";
// ICM: faixa A (mais capacidade de gestão de risco) → D (menos)
const ICM_CORES = {A:"#2166ac", B:"#67a9cf", C:"#fdae61", D:"#d73027"};
// Cores usadas em texto sobre fundo claro. As cores da rampa continuam nas
// geometrias/legendas; aqui garantimos contraste suficiente para leitura.
const ICM_TEXT_CORES = {A:"#174f86", B:"#132019", C:"#30220e", D:"#a11f1f"};
const ICM_LABEL = {A:"A · alta capacidade", B:"B · média-alta", C:"C · média-baixa", D:"D · baixa capacidade"};
const ICM_DASH = {A:null, B:"6 3", C:"2 3", D:"10 3"};
function icmFaixa(p){ return p?.icm_faixa ?? p?.mun_icm_faixa ?? null; }
function icmPontos(p){ return p?.icm_pont ?? p?.mun_icm_pontos ?? null; }
function icmPrioritario(p){
  if (p?.icm_prior != null) return !!p.icm_prior;
  if (p?.mun_icm_prioritario === "sim") return true;
  if (p?.mun_icm_prioritario === "não") return false;
  return false;
}
const fmt = n => Number(n).toLocaleString("pt-BR", {maximumFractionDigits: n < 100 ? 1 : 0});
const UNIDADE_SINGULAR = {pessoas:"pessoa", domicílios:"domicílio", domicilios:"domicílio", pontos:"ponto", áreas:"área", registros:"registro", células:"célula", municípios:"município", setores:"setor", edificações:"edificação", edifícios:"edifício"};
function quantidade(n, unidade){
  const plural=String(unidade ?? "").trim();
  if (!plural) return fmt(n);
  return `${fmt(n)} ${Number(n) === 1 ? (UNIDADE_SINGULAR[plural] || plural.replace(/s$/i,"")) : plural}`;
}
function rotuloMapaIndicador(d){
  if (!d) return "Indicador";
  if (d.k === "tea_pct") return "TEA — percentual (%)";
  if (d.k === "tea_pessoas") return "TEA — contagem";
  if (d.k === "pcd_pct_2mais") return "PcD — percentual (%)";
  if (d.k === "pcd_pessoas_2mais") return "PcD — contagem";
  return d.nome;
}
const escHTML = v => String(v ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function acessibilizaPopup(layer, rotulo){
  const el = layer?.getPopup?.()?.getElement?.();
  if (!el) return;
  const rotuloFinal = camada === "grade" && /setor/i.test(rotulo || "")
    ? String(rotulo).replace(/setor/ig, "célula da Grade IBGE")
    : (rotulo || "Informações do mapa");
  const acionador = layer.__previnePopupA11yTrigger || layer?.getElement?.();
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", rotuloFinal);
  el.setAttribute("aria-modal", "false");
  el.setAttribute("tabindex", "-1");
  el.querySelectorAll("table").forEach((table, index)=>{
    if (!table.getAttribute("aria-label")) table.setAttribute("aria-label", `${rotuloFinal} · detalhes ${index+1}`);
    table.querySelectorAll("tr").forEach(row=>{
      const first = row.firstElementChild;
      if (first && first.tagName === "TD"){
        const th = document.createElement("th");
        th.scope = "row";
        th.innerHTML = first.innerHTML;
        first.replaceWith(th);
      }
    });
  });
  if (/Open Buildings/i.test(rotuloFinal)){
    const props=layer.feature?.properties || {};
    const firstCell=el.querySelector("table tr th");
    if (firstCell && /Edifícios estimados/i.test(firstCell.textContent || "")) firstCell.textContent="Edifícios estimados na célula S2 inteira";
    if (!el.querySelector(".ob-scope-note")){
      const note=document.createElement("small");
      note.className="ob-scope-note";
      const size=Number.isFinite(Number(props.size_mb)) ? ` · arquivo ${Number(props.size_mb).toLocaleString("pt-BR",{maximumFractionDigits:1})} MB` : "";
      note.textContent=`A contagem é da célula S2 inteira, não apenas da bacia${size}.`;
      el.querySelector(".pop")?.appendChild(note);
    }
  }
  const fechar = el.querySelector(".leaflet-popup-close-button");
  if (fechar) fechar.setAttribute("aria-label", "Fechar informações");
  if (!layer.__previnePopupA11y) {
    layer.on("popupclose", ()=>{
      if (layer.__previnePopupA11yRestore) {
        (layer.__previnePopupA11yTrigger || layer.getElement?.())?.focus?.({preventScroll:true});
      }
      layer.__previnePopupA11yRestore = false;
      layer.__previnePopupA11yTrigger = null;
    });
    layer.__previnePopupA11y = true;
  }
  // O popup também precisa ser anunciado quando foi aberto por toque/mouse.
  // O elemento que abriu a ficha fica guardado para devolver o foco ao fechar.
  layer.__previnePopupA11yRestore = !!acionador;
  requestAnimationFrame(()=>el.focus({preventScroll:true}));
}
function acessibilizaFeicaoMapa(layer, rotulo){
  layer.on("add", ()=>{
    const el = layer.getElement?.();
    if (!el || el.dataset.previneA11y) return;
    el.dataset.previneA11y = "1";
    // Todas as geometrias podem ser alcançadas por teclado. A busca e a tabela
    // continuam disponíveis como caminhos mais rápidos para quem não quer
    // percorrer os municípios no mapa.
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
    el.setAttribute("aria-haspopup", "dialog");
    el.setAttribute("aria-label", rotulo || "Feição do mapa");
    el.setAttribute("focusable", "true");
    el.addEventListener("pointerdown", ()=>{ layer.__previnePopupA11yTrigger = el; }, true);
    el.addEventListener("click", ()=>{ layer.__previnePopupA11yTrigger = el; }, true);
    el.addEventListener("keydown", event=>{
      if (event.key === "Enter" || event.key === " "){
        event.preventDefault();
        (layer.__previneOpenPopup || (()=>layer.openPopup?.()))();
      }
    });
  });
}
function adicionaAcaoMunicipioPopup(layer, codMun){
  if(!layer || codMun==null) return;
  const el=layer.getPopup?.()?.getElement?.(), cod=String(codMun);
  const btn=el?.querySelector?.(".popup-municipio-action");
  if(!btn || btn.dataset.bound) return;
  btn.dataset.bound="1";
  btn.onclick=()=>{map.closePopup();document.getElementById("busca").value=cod;abreMunicipio(cod);};
}

const PARAMS = new URLSearchParams(location.search);
let ind = INDS.some(d=>d.k===PARAMS.get("indicador")) ? PARAMS.get("indicador") : "mulheres";
let modo = PARAMS.get("modo") === "pct" ? "pct" : "abs";
// A manchete da página é a população dentro da bacia; por isso o recorte
// setorial é o padrão. O botão permite voltar ao município inteiro.
let escopo = PARAMS.get("escopo") === "municipio" ? "municipio" : "bacia";
const municipioInicial = PARAMS.get("municipio");
// A grade só existe depois que um município é aberto. Links antigos que
// pediam grade na bacia inteira voltam para setores, evitando uma legenda
// de grade sobre o mapa municipal.
let camada = PARAMS.get("camada") === "grade" && municipioInicial ? "grade" : "setor";
let escala = PARAMS.get("escala") === "local" ? "local" : "bacia";
let opacidade = Math.min(1, Math.max(.25, (+PARAMS.get("opacidade") || 75) / 100));
const GRADE_INDS = new Set(["pop", "dom"]);   // únicos indicadores que a grade estatística tem
const GRADE_LABEL = "Grade Estatística IBGE 2022 (200 m urbano / 1 km rural)";
function resolucaoGrade(p){
  const id=String(p?.id_grade || p?.id_grade_previne || "").toUpperCase();
  if(/^1KME/.test(id)) return "1 km rural";
  if(/^200M/.test(id)) return "200 m urbano";
  return "resolução não identificada";
}
function rotuloGrade(p){
  const id=p?.id_grade || p?.id_grade_previne || "célula";
  return `${id} · ${resolucaoGrade(p)}`;
}
let map, munLayer, setLayer = null, munData, munAtual = null, icmData = null, catalogoData = null;
let agregadosData = null, agregadosOk = false;
// Refer\u00eancias auxiliares entram como camada municipal sem alterar os campos do Censo.
INDS.push({k:"resiliencia", nome:"Resili\u00eancia municipal (IRM V1)", cat:true, opt:true, grupo:"Resili\u00eancia municipal"});
INDS.find(d=>d.k==="dom_ocupados").nome = "Domic\u00edlios IBGE \u2014 permanentes ocupados";
if (PARAMS.get("indicador") === "resiliencia") ind = "resiliencia";
let servicosResolvidos = false, servicosOk = false, icmResolvido = false, icmOk = false;
let servicosCaptura = "";
let icmDataReferencia = "2026-08-13";
let resilienciaData = null, resilienciaOk = false;
let estradasLayer = null, estradasAtiva = false, estradasCarregando = false, estradasUltimoBBox = "";
let estradasEscolhaAberta = false, estradaPopupPendente = null, estradaPopupTravado = false;
let openBuildingsLayer = null, openBuildingsAtiva = false, openBuildingsResumo = "";
let obitosLayer = null, obitosAtiva = false, obitosCarregando = false, obitosMeta = null;
let gradeIndicadorAjustado = false;
let indAntesDaGrade = null;
let modoAntesDaGrade = null;
let detalheFocoPendente = false;
let zoomChoiceDismissed = false;
let zoomChoiceTrigger = null;
let selectionMode = false, selectionStart = null, selectionRect = null, selectionLayers = [];
let spatialLayer = null, spatialGeoData = null, spatialSummaryData = null, spatialFloodLayer = null;
let spatialMetric = "none", spatialFlood = "none";
const SPATIAL_LISA_COLORS = {HH:"#7b3294", LL:"#008837", HL:"#e66101", LH:"#0571b0", NS:"#d9dfdc"};
const SPATIAL_LISA_LABELS = {HH:"HH · alto cercado por alto", LL:"LL · baixo cercado por baixo", HL:"HL · alto cercado por baixo", LH:"LH · baixo cercado por alto", NS:"não significativo após FDR"};


function spatialMetricLabel(k){
  return ({income:"renda",water:"água — rede geral",sewage:"esgoto — rede geral",child:"crianças 0–9",elderly:"idosos 60+",blackbrown:"pretos e pardos",structural:"convergência estrutural",elderly_structural:"idosos HH + condição estrutural LL"})[k] || k;
}
async function garanteSpatialSummary(){
  if(spatialSummaryData) return spatialSummaryData;
  spatialSummaryData = await carrega("analises_spaciais/analysis_vulnerabilidade_spatial_full.json");
  return spatialSummaryData;
}
async function garanteSpatialGeo(){
  if(spatialGeoData) return spatialGeoData;
  spatialGeoData = await carrega("analises_spaciais/lisa_setores_bacia.geojson");
  return spatialGeoData;
}
function estiloSpatial(ft){
  const p=ft?.properties||{};
  if(spatialMetric==="structural"){
    const n=Number(p.structural_ll_count)||0;
    const cores=["#eef3f1","#ddd1e8","#9c70b5","#4d2a6e"];
    return {fillColor:cores[Math.min(3,n)],fillOpacity:n?0.72:0.025,color:n?"#4d2a6e":"#9da8a3",weight:n?0.7:0.25,opacity:n?0.9:0.25};
  }
  if(spatialMetric==="elderly_structural"){
    const ativo=Number(p.elderly_hh_plus_structural)===1;
    return {fillColor:ativo?"#a63d13":"#eef3f1",fillOpacity:ativo?0.76:0.02,color:ativo?"#7a2c0d":"#aab3af",weight:ativo?0.8:0.2,opacity:ativo?0.95:0.2};
  }
  const cat=p[`lisa_fdr_${spatialMetric}`]||"NS";
  return {fillColor:SPATIAL_LISA_COLORS[cat]||SPATIAL_LISA_COLORS.NS,fillOpacity:cat==="NS"?0.035:0.66,color:cat==="NS"?"#aab3af":SPATIAL_LISA_COLORS[cat],weight:cat==="NS"?0.25:0.65,opacity:cat==="NS"?0.3:0.9};
}
function popupSpatial(p){
  if(spatialMetric==="structural"){
    const n=Number(p.structural_ll_count)||0;
    return `<div class="pop"><b>${escHTML(p.municipio||"Setor")}</b><br><small>Setor ${escHTML(p.setor||"")}</small><p><b>Convergência LL:</b> ${n} de 3 dimensões (renda, água, esgoto).</p><small>É coocorrência espacial robusta, não IVS nem classificação de risco.</small></div>`;
  }
  if(spatialMetric==="elderly_structural"){
    const ativo=Number(p.elderly_hh_plus_structural)===1;
    return `<div class="pop"><b>${escHTML(p.municipio||"Setor")}</b><br><small>Setor ${escHTML(p.setor||"")}</small><p>${ativo?"Idosos em HH e ao menos uma condição estrutural em LL.":"Não pertence a esta convergência após FDR."}</p><small>Pesquisa; não é prioridade operacional automática.</small></div>`;
  }
  const cat=p[`lisa_fdr_${spatialMetric}`]||"NS";
  return `<div class="pop"><b>${escHTML(p.municipio||"Setor")}</b><br><small>Setor ${escHTML(p.setor||"")}</small><p><b>${escHTML(spatialMetricLabel(spatialMetric))}:</b> ${escHTML(SPATIAL_LISA_LABELS[cat]||cat)}</p><small>Moran Local, 9.999 permutações, FDR BH α=0,05. HH/LL não significam risco alto/baixo.</small></div>`;
}
function atualizaSpatialLegend(){
  const el=document.getElementById("spatialAnalysisLegend"); if(!el)return;
  if(spatialMetric==="none"){el.innerHTML="";return;}
  if(spatialMetric==="structural"){
    el.innerHTML=[0,1,2,3].map(n=>`<span><i style="background:${["#eef3f1","#ddd1e8","#9c70b5","#4d2a6e"][n]}"></i>${n} LL${n===3?" · renda+água+esgoto":""}</span>`).join("");
    return;
  }
  if(spatialMetric==="elderly_structural"){
    el.innerHTML=`<span><i style="background:#a63d13"></i>idosos HH + ≥1 dimensão estrutural LL</span>`;
    return;
  }
  el.innerHTML=["HH","LL","HL","LH","NS"].map(k=>`<span><i style="background:${SPATIAL_LISA_COLORS[k]}"></i>${escHTML(SPATIAL_LISA_LABELS[k])}</span>`).join("");
}
async function aplicaSpatialMetric(valor, ajustar=false){
  spatialMetric=valor||"none";
  if(spatialLayer){map.removeLayer(spatialLayer);spatialLayer=null;}
  atualizaSpatialLegend();
  if(spatialMetric==="none"){atualizaSpatialStatus();sincronizaURL();return;}
  const status=document.getElementById("spatialAnalysisStatus"); if(status)status.textContent="Carregando análise espacial dos setores…";
  try{
    const gj=await garanteSpatialGeo();
    spatialLayer=L.geoJSON(gj,{pane:"analiseEspacial",style:estiloSpatial,onEachFeature:(ft,l)=>{
      l.bindPopup(()=>popupSpatial(ft.properties),POPUP_OPTS);
      acessibilizaFeicaoMapa(l,`Análise espacial · setor ${ft.properties?.setor||""}`);
    }}).addTo(map);
    spatialLayer.bringToFront();
    if(ajustar && spatialLayer.getBounds().isValid())map.fitBounds(spatialLayer.getBounds(),{padding:[8,8]});
    await atualizaSpatialStatus();
    sincronizaURL();
  }catch(e){
    if(status)status.textContent="Não foi possível carregar a análise espacial agora. Os indicadores principais continuam disponíveis.";
  }
}
function removeFloodLayer(){
  if(spatialFloodLayer){map.removeLayer(spatialFloodLayer);spatialFloodLayer=null;}
}
function estiloFlood(){return {color:"#006d8f",weight:2,fillColor:"#2b8cbe",fillOpacity:0.16,dashArray:"7 4"};}
async function aplicaSpatialFlood(valor, ajustar=true){
  spatialFlood=valor||"none"; removeFloodLayer();
  if(spatialFlood==="none"){await atualizaSpatialStatus();sincronizaURL();return;}
  const status=document.getElementById("spatialAnalysisStatus"); if(status)status.textContent="Carregando mancha/cenário de pesquisa…";
  try{
    let gj, selecionado;
    if(spatialFlood.startsWith("santa:")){
      const id=spatialFlood.split(":")[1];
      const doc=await carrega("../estudo_caso_territorio/santa_tereza_event_spatial.json","assets/data/vulnerabilidade");
      const feats=(doc.event_contours?.features||[]).filter(f=>String(f.properties?.case_id)===id);
      gj={type:"FeatureCollection",features:feats};
      selecionado=id;
    }else{
      const nivel=Number(spatialFlood.split(":")[1]);
      const doc=await carrega("../estudo_caso_territorio/mancha_mucum.geojson","assets/data/vulnerabilidade");
      const feats=(doc.features||[]).filter(f=>Number(f.properties?.nivel_m)===nivel);
      gj={type:"FeatureCollection",features:feats};
      selecionado=`HAND ${nivel} m`;
    }
    spatialFloodLayer=L.geoJSON(gj,{pane:"analisePerigo",style:estiloFlood,onEachFeature:(ft,l)=>{
      const p=ft.properties||{};
      l.bindPopup(`<div class="pop"><b>${spatialFlood.startsWith("santa:")?"Reconstrução histórica · Santa Tereza":"Cenário HAND · Muçum"}</b><p>${escHTML(p.event_label||selecionado)}${p.contour_level_m!=null?` · HAND ${fmt(Number(p.contour_level_m))} m`:""}</p><small>Camada de pesquisa; não é limite observado de inundação nem alerta.</small></div>`,POPUP_OPTS);
    }}).addTo(map);
    spatialFloodLayer.bringToFront();
    if(spatialLayer)spatialLayer.bringToFront();
    if(ajustar && spatialFloodLayer.getBounds().isValid())map.fitBounds(spatialFloodLayer.getBounds(),{padding:[24,24]});
    await atualizaSpatialStatus();
    sincronizaURL();
  }catch(e){
    if(status)status.textContent="Não foi possível carregar esta mancha agora. A camada estatística permanece disponível.";
  }
}
async function atualizaSpatialStatus(){
  const el=document.getElementById("spatialAnalysisStatus"); if(!el)return;
  if(spatialMetric==="none" && spatialFlood==="none"){el.textContent="Escolha uma camada estatística ou uma mancha para iniciar a análise.";return;}
  try{
    const d=await garanteSpatialSummary();
    const partes=[];
    if(spatialMetric!=="none"){
      if(spatialMetric==="structural"){
        partes.push("<b>Convergência estrutural:</b> 184 setores têm ≥2 clusters LL entre renda, água e esgoto; 22 têm os três.");
      }else if(spatialMetric==="elderly_structural"){
        partes.push("<b>Idosos + estrutura:</b> 146 setores combinam idosos HH com ≥1 condição estrutural LL.");
      }else{
        const s=d.spatial_statistics?.[spatialMetric], f=s?.lisa_counts_fdr_bh||{};
        if(s)partes.push(`<b>${escHTML(spatialMetricLabel(spatialMetric))}:</b> Moran I ${Number(s.global.I).toLocaleString("pt-BR",{maximumFractionDigits:3})}; FDR: ${f.HH||0} HH, ${f.LL||0} LL, ${f.HL||0} HL e ${f.LH||0} LH.`);
      }
    }
    if(spatialFlood.startsWith("santa:")){
      const id=spatialFlood.split(":")[1],e=(d.santa_tereza_historical_events||[]).find(x=>x.case_id===id);
      if(e){
        const o=e.sector_overlay||{}, hh=o.lisa_touched?.elderly?.HH||0;
        partes.push(`<b>${escHTML(e.event_label)}:</b> ${o.sectors_touched||0} setores tocados; proxy setorial ${Number(o.population_area_weighted_proxy||0).toLocaleString("pt-BR",{maximumFractionDigits:0})} pessoas; ${hh} setores HH de idosos. Proxy geométrico ≠ pessoas observadas inundadas.`);
      }
    }else if(spatialFlood.startsWith("mucum:")){
      const nivel=Number(spatialFlood.split(":")[1]),e=(d.mucum_research_scenarios||[]).find(x=>Number(x.nivel_m)===nivel);
      if(e){
        const o=e.sector_overlay||{}, hh=o.lisa_touched?.elderly?.HH||0;
        partes.push(`<b>Muçum HAND ${nivel} m:</b> ${o.sectors_touched||0} setores tocados; proxy ${Number(o.population_area_weighted_proxy||0).toLocaleString("pt-BR",{maximumFractionDigits:0})} pessoas; ${hh} setores HH de idosos. Cenário de pesquisa, não evento observado.`);
      }
    }
    el.innerHTML=partes.join("<br>");
  }catch(_){el.textContent="Camada ativa. O resumo estatístico não pôde ser carregado, mas a geometria continua visível.";}
}
function restauraSpatialURL(){
  const sm=PARAMS.get("spatial");
  const sf=PARAMS.get("flood");
  const validM=new Set(["none","income","water","sewage","child","elderly","blackbrown","structural","elderly_structural"]);
  if(validM.has(sm)) spatialMetric=sm;
  if(sf) spatialFlood=sf;
  const m=document.getElementById("spatialMetric"),f=document.getElementById("spatialFlood");
  if(m)m.value=spatialMetric;if(f)f.value=spatialFlood;
  if(spatialMetric!=="none") aplicaSpatialMetric(spatialMetric,false);
  if(spatialFlood!=="none") aplicaSpatialFlood(spatialFlood,false);
}
function informa(msg){
  const texto = msg || "";
  const status = document.getElementById("status");
  if (status) status.textContent = texto;
  const downloadStatus = document.getElementById("downloadStatus");
  if (downloadStatus && /download|exportad|baixad|arquivo/i.test(texto)) downloadStatus.textContent = texto;
}
const totalLive = document.getElementById("tot");
if (totalLive){ totalLive.setAttribute("role", "status"); totalLive.setAttribute("aria-live", "polite"); totalLive.setAttribute("aria-atomic", "true"); }
function rotuloIcm(){
  const dt = icmDataReferencia ? new Date(`${icmDataReferencia}T00:00:00`) : null;
  return `MIDR/ICM · ${dt && !isNaN(dt) ? dt.toLocaleDateString("pt-BR") : "data não informada"}`;
}
const ehResiliencia = ()=> ind === "resiliencia";
const IRM_CORES = {verde:"#2e7d32", amarelo:"#e0a11a", vermelho:"#b42318"};
const IRM_TEXT_CORES = {verde:"#216329", amarelo:"#5f541f", vermelho:"#8f1d14"};
const IRM_LABEL = {verde:"prepara\u00e7\u00e3o consolidada", amarelo:"prepara\u00e7\u00e3o intermedi\u00e1ria", vermelho:"prepara\u00e7\u00e3o n\u00e3o consolidada"};
function rotuloResiliencia(){
  const dt = resilienciaData?.gerado_em_utc ? new Date(resilienciaData.gerado_em_utc) : null;
  return `Observat\u00f3rio da Resili\u00eancia RS \u00b7 IRM V1${dt && !isNaN(dt) ? ` \u00b7 ${dt.toLocaleDateString("pt-BR")}` : ""}`;
}
function irmStatus(p){ return p?.irm_status || p?.mun_irm_status || (p?.irm_faixa || p?.mun_irm_faixa ? "publicado" : "unknown"); }
function irmValor(p){
  const v = Number(p?.irm_score_0a100 ?? p?.mun_irm_score_0a100);
  return Number.isFinite(v) ? v : null;
}
function irmTexto(p){
  const fx = p?.irm_faixa ?? p?.mun_irm_faixa;
  if (!fx) return "sem dado publicado";
  const score = irmValor(p);
  const n = Number(p?.irm_n_indicadores ?? p?.mun_irm_n_indicadores);
  return `${IRM_LABEL[fx] || fx}${score === null ? "" : ` \u00b7 ${fmt(score)}/100`}${Number.isFinite(n) ? ` \u00b7 ${n}/7 indicadores` : ""}`;
}
function mostraErroDependencia(msg){
  const box=document.getElementById("dependenciaAviso"), txt=document.getElementById("dependenciaTexto");
  if(box && txt){txt.textContent=msg;box.hidden=false;}
}
function atualizaNotaServico(){
  const sn=document.getElementById("servicoNota");
  if(!sn) return;
  const resumo=sn.dataset.resumo || "";
  const data=servicosCaptura ? new Date(servicosCaptura).toLocaleDateString("pt-BR") : "";
  sn.textContent=`* Cadastro IEDE-RS parcial; ausência não prova ausência do serviço.`+
    (data ? ` Captura do pacote: ${data}.` : "")+(resumo ? ` ${resumo}` : "");
}
function limpaErroDependencia(){ const box=document.getElementById("dependenciaAviso"); if(box)box.hidden=true; }
function atualizaDownloads(){
  // A vista principal pode ser exportada assim que os municípios carregam;
  // IEDE/ICM são camadas auxiliares e não devem bloquear CSV/GeoJSON.
  const pronto = !!munData;
  const completo = pronto && servicosOk && icmOk;
  document.getElementById("baixar").disabled = !pronto;
  document.getElementById("baixarGeo").disabled = !pronto;
  atualizaDownloadVistaMeta();
  if (pronto && servicosResolvidos && icmResolvido && !completo){
    mostraErroDependencia("Uma camada auxiliar não carregou; CSV/GeoJSON da vista continuam disponíveis, mas sem os dados dessa camada.");
  } else if (pronto && !document.getElementById("status").textContent) informa("Vista atual pronta para exportar.");
}
function atualizaDownloadVistaMeta(){
  const el=document.getElementById("downloadVistaMeta");
  if(!el) return;
  if(!munData){ el.textContent="Aguardando a vista atual para informar quantos registros serão exportados."; return; }
  const n=typeof camadasVisiveis === "function" ? camadasVisiveis().length : 0;
  const unidade=munAtual ? (camada === "grade" ? "células da Grade IBGE (200 m urbano / 1 km rural)" : "setores censitários") : "municípios";
  const selecao=selectionLayers?.length ? ` · ${fmt(selectionLayers.length)} na seleção` : "";
  el.textContent=`Vista atual: ${fmt(n)} ${unidade} disponíveis para CSV/GeoJSON${selecao}. O arquivo mantém a fonte, a unidade e o escopo.`;
}
document.getElementById("tentarDependencias")?.addEventListener("click",()=>{ cacheJSON.clear(); location.reload(); });
document.getElementById("spatialMetric")?.addEventListener("change",e=>aplicaSpatialMetric(e.target.value,false));
document.getElementById("spatialFlood")?.addEventListener("change",e=>aplicaSpatialFlood(e.target.value,true));
document.getElementById("spatialPresetElderlyFlood")?.addEventListener("click",()=>{
  const m=document.getElementById("spatialMetric"),f=document.getElementById("spatialFlood");
  if(m)m.value="elderly"; if(f)f.value="santa:st-e4-set2023";
  aplicaSpatialMetric("elderly",false); aplicaSpatialFlood("santa:st-e4-set2023",true);
});
document.querySelectorAll(".download-links a[download]").forEach(link=>{
  link.addEventListener("click",()=>informa(`Download iniciado: ${link.textContent.trim()}.`));
});

function baseDisponivel(d){
  if (!munData) return true;
  return !d.base || !!munData?.features?.some(f=>{
    const p = f.properties || {};
    const key = campoEscopo({k:d.base});
    return Object.prototype.hasOwnProperty.call(p, key) && p[key] !== null && p[key] !== "";
  });
}
function escopoEfetivo(d){
  if (munAtual) return "local";
  if (d?.svc || d?.cat || d?.municipalOnly) return "municipio";
  return escopo;
}
function campoEscopo(d){
  const k = typeof d === "string" ? d : d?.k;
  const definicao = typeof d === "string" ? INDS.find(x=>x.k===d) : d;
  return !munAtual && escopo === "bacia" && !definicao?.svc && !definicao?.cat && !definicao?.municipalOnly ? `${k}_bacia` : k;
}
function coberturaBaciaAusente(p,d){
  const definicao = typeof d === "string" ? INDS.find(x=>x.k===d) : d;
  return !munAtual && escopo === "bacia" && !definicao?.svc && !definicao?.cat && !definicao?.municipalOnly && Number(p?.n_setores_bacia) === 0;
}
function rotuloPopBacia(p){
  if (Number(p?.n_setores_bacia) === 0) return "população dentro dela não estimada";
  // O rótulo é sempre da bacia, mesmo quando a visualização está em
  // “município inteiro”; não use campoEscopo(pop), que mudaria o denominador.
  const bruto = p?.pop_bacia;
  const v = bruto === null || bruto === "" || bruto === undefined ? null : Number(bruto);
  if (!Number.isFinite(v)) return "população dentro dela não publicada";
  return `${fmt(v)} hab. dentro dela`;
}
function bordaSemCobertura(p){
  if (!p) return false;
  if (Number(p.na_bacia) === 0) return true;
  const pct = Number(p.pct_na_bacia);
  return Number.isFinite(pct) && pct < 99.999;
}
function estiloBorda(p, setor=false){
  return bordaSemCobertura(p)
    ? {color:"#a56a14", weight:setor?1.15:1.6, dashArray:"5 3"}
    : {color:"#fff", weight:setor?.7:1, dashArray:null};
}
function valorBruto(p,d){
  if (!p || !d) return null;
  if (coberturaBaciaAusente(p,d)) return null;
  const key = campoEscopo(d);
  if (!Object.prototype.hasOwnProperty.call(p,key) || p[key] === null || p[key] === "") return null;
  const n = Number(p[key]);
  return Number.isFinite(n) ? n : null;
}
// Serviços e ICM são municipais: mesmo no modo "somente na bacia",
// o denominador continua sendo a população total do município.
function valorMunicipalBruto(p,k){
  if (!p || !Object.prototype.hasOwnProperty.call(p,k) || p[k] === null || p[k] === "") return null;
  const n=Number(p[k]); return Number.isFinite(n) ? n : null;
}
function flagCampo(p,d){
  const key = campoEscopo(d);
  return !!(p && (p[`sigilo_${key}`] === true || +p[`sigilo_${key}`] === 1));
}
function completudeCampo(p,d){
  const key = campoEscopo(d);
  const n = Number(p?.[`${key}_completude`]);
  return Number.isFinite(n) ? n : null;
}
function coberturaCampo(p,d){
  const key = campoEscopo(d);
  const n = Number(p?.[`${key}_n_validos`]), total = Number(p?.[`${key}_n_total`]);
  return Number.isFinite(n) && Number.isFinite(total) && total >= 0
    ? {n:Math.max(0,n), total:Math.max(0,total), parcial:total > 0 && n < total}
    : null;
}
function dadosConhecidos(p,d){ return valorBruto(p,d) !== null; }
function dadoIndisponivel(p,d){ return valorBruto((d?.svc || d?.municipalOnly) && munAtual ? munAtual : p,d) === null; }
function temSigilo(p, d){
  if (!p || !d) return false;
  if (flagCampo(p,d)) return true;
  // Compatibilidade com os arquivos anteriores às flags: o padrão abaixo foi
  // conferido contra os X do IBGE e só vale no setor, nunca no município/grade.
  const campos = ["mulheres","c0_4","c5_9","i60_69","i70m","indigenas",
                  "pretos_pardos","dom_agua","dom_esgoto","n_resp"];
  const legado = p.setor && +p.pop>0 && campos.every(k=>(+p[k]||0)===0);
  return legado && !["pop","dens","dom","dom_ocupados"].includes(d.k);
}
function estaSuprimido(p, d){ return !!p?.setor && temSigilo(p,d); }
function configuraPercentual(d, abrirAutomaticamente=false){
  const ab = document.querySelector('#modes [data-m="abs"]');
  const pb = document.querySelector('#modes [data-m="pct"]');
  const pode = !!d.pct && baseDisponivel(d);
  if (ab){
    ab.textContent = d.money ? "valor (R$)" : d.base ? "contagem de domicílios" : d.pct ? "contagem de pessoas" : "contagem / valor absoluto";
    ab.title = d.money ? "Valor monetário publicado" : d.base ? "Contagem de domicílios usada como numerador" : d.pct ? "Contagem absoluta do indicador" : "Valor absoluto publicado";
  }
  pb.disabled = !pode;
  pb.textContent = d.base ? "percentual dos domicílios (%)" : "percentual da população (%)";
  pb.title = d.base ? "Proporção sobre domicílios permanentes ocupados" : "Proporção sobre a população da área";
  if (!pode && modo === "pct"){ modo = "abs"; sincronizaModos(); }
  if (abrirAutomaticamente && d.base && pode && modo !== "pct"){
    modo = "pct"; sincronizaModos();
  }
}

// funde a Capacidade Municipal (ICM) nas propriedades dos municípios, casando
// cod_ibge (ICM) com cod_mun (mapa) — chamado quando qualquer um dos dois carrega
function fundeICM(){
  if (!munData) return;
  const by = {};
  (icmData || []).forEach(m => by[String(m.cod_ibge)] = m);
  munData.features.forEach(f => {
    const m = by[String(f.properties.cod_mun)];
    if (m){
      f.properties.icm_faixa = m.faixa;
      f.properties.icm_pont  = m.pontuacao_total;
      f.properties.icm_prior = !!m.prioritario;
    } else {
      // O GeoJSON legado já traz alguns aliases mun_icm_*; mantê-los como
      // fallback evita que uma falha/atraso do JSON auxiliar apague o ICM.
      if (f.properties.icm_faixa == null && icmFaixa(f.properties) != null) f.properties.icm_faixa = icmFaixa(f.properties);
      if (f.properties.icm_pont == null && icmPontos(f.properties) != null) f.properties.icm_pont = icmPontos(f.properties);
      if (f.properties.icm_prior == null && f.properties.mun_icm_prioritario != null) f.properties.icm_prior = icmPrioritario(f.properties);
    }
  });
  if (ind === "icm" && !munAtual && munLayer) pintaMunicipios();
}

function valor(p){                     // valor do indicador nas propriedades p
  const d = INDS.find(i=>i.k===ind);
  if (d.svc){                          // serviços por 10 mil hab (dado é por município)
    const src = munAtual || p;         // no drill-down, setores herdam a densidade do município
    const pop = valorMunicipalBruto(src,"pop");
    const pontos = valorBruto(src,d);
    return pop > 0 && pontos !== null ? pontos / pop * 10000 : NaN;
  }
  // Agregados municipais adicionais são repetidos apenas como contexto no
  // drill-down; o valor vem sempre do município aberto, nunca do setor.
  const src = d.municipalOnly && munAtual ? munAtual : p;
  const v = valorBruto(src,d);
  if (v === null) return NaN;
  if (d.money) return v;                 // renda: já é média (R$), não vira %
  if (modo === "pct" && d.pct){          // % sobre população OU sobre domicílios (água/esgoto)
    const base = valorBruto(p,d.base ? {k:d.base} : {k:"pop"});
    return base > 0 ? v/base*100 : NaN;
  }
  return v;
}
function rotulo(v){
  const d = INDS.find(i=>i.k===ind);
  if (d.money) return "R$ " + fmt(v);
  return modo === "pct" && d.pct ? fmt(v)+"%" : quantidade(v,d.un);
}
function fundeAgregados(payload){
  if (!payload || !munData) return;
  const rows = payload.municipios || [];
  const by = {};
  rows.forEach(m=>{ if (m?.cod_mun != null) by[String(m.cod_mun)] = m; });
  const chavesDashboard = new Set(INDS.filter(d=>d.agregado).map(d=>d.k));
  munData.features.forEach(f=>{
    const m = by[String(f.properties.cod_mun)];
    if (!m) return;
    chavesDashboard.forEach(k=>{
      if (Object.prototype.hasOwnProperty.call(m,k)) f.properties[k] = m[k];
    });
    f.properties.agregados_ibge_referencia = payload.meta?.referencia || "Censo 2022";
  });
}
function fonteIndicador(d){
  if (d?.agregado) return "IBGE Censo 2022 · agregados municipais; PcD/TEA via SIDRA 10125/10145";
  if (d?.svc) return `IEDE-RS${servicosCaptura ? ` · captura ${new Date(servicosCaptura).toLocaleDateString("pt-BR")}` : ""}`;
  if (d?.k === "icm") return rotuloIcm();
  if (d?.k === "resiliencia") return rotuloResiliencia();
  return "IBGE Censo 2022";
}
function dataReferenciaIndicador(d){
  if (d?.k === "resiliencia") return resilienciaData?.gerado_em_utc || "data não informada";
  if (d?.k === "icm") return icmDataReferencia || "data não informada";
  if (d?.svc) return servicosCaptura || "data não informada";
  return "2022";
}
function unidadeIndicador(d){
  if (!d) return "valor absoluto";
  if (d.cat) return "faixa / pontos";
  if (modo === "pct" && d.pct) return d.base ? "percentual de domicílios permanentes ocupados (%)" : "percentual da população (%)";
  if (d.money) return "R$ por mês";
  if (d.svc) return "pontos publicados por 10 mil habitantes";
  if (d.un) return String(d.un).trim();
  return "valor absoluto";
}
function interpretacaoIndicador(d){
  if (!d) return "Maior valor indica maior presença ou quantidade; não representa automaticamente maior vulnerabilidade, risco ou prioridade.";
  if (d.cat) return "As faixas são categorias da fonte; não são classificação de risco, alerta ou prioridade operacional.";
  if (d.svc) return "A taxa mede pontos publicados no cadastro; ausência de ponto não prova ausência do serviço.";
  if (d.money) return "Maior valor indica maior renda média mensal nominal; não é índice de vulnerabilidade.";
  if (d.denominador) return `Percentual calculado sobre ${d.denominador}; não é valor de setor ou da bacia.`;
  return "Maior valor indica maior presença ou quantidade no recorte; não representa automaticamente maior vulnerabilidade, risco ou prioridade.";
}
function atualizaContextoIndicador(){
  const el=document.getElementById("indicatorContext");
  if(!el) return;
  const d=INDS.find(i=>i.k===ind) || INDS[0] || {};
  const unidade=unidadeIndicador(d);
  let geografia;
  if(d.municipalOnly || d.svc || d.cat) geografia=munAtual ? `município inteiro · ${munAtual.nome} (contexto)` : "município inteiro";
  else if(munAtual) geografia=camada === "grade" ? `${GRADE_LABEL} de ${munAtual.nome}` : `setor censitário de ${munAtual.nome}`;
  else geografia=escopo === "bacia" ? "setores com ponto representativo dentro da bacia" : "município inteiro";
  const nota=d.municipalOnly
    ? `Agregado municipal: não é valor de setor, grade ou somente da bacia.${d.denominador ? ` Denominador: ${d.denominador}.` : ""}`
    : d.svc
      ? "Cadastro parcial: ponto ausente não prova ausência do serviço."
      : d.cat
        ? "Camada municipal complementar: não é componente de índice de risco, perigo ou alerta."
        : "Dado não publicado não é tratado como zero; cores são relativas ao escopo.";
  const fallbackNota = fallbackUsado ? "Fonte alternativa usada durante o carregamento; confirme a data e o caminho no catálogo." : "";
  el.innerHTML=`<strong>${escHTML(d.nome || "Indicador ativo")}</strong><span>Unidade: ${escHTML(unidade)} · Geografia: ${escHTML(geografia)}</span><small>Fonte: ${escHTML(fonteIndicador(d))}</small><small>${escHTML(nota)}</small><small>${escHTML(interpretacaoIndicador(d))}</small>${fallbackNota ? `<small class="partial-note">${escHTML(fallbackNota)}</small>` : ""}`;
}
function quantis(vals){                // 5 classes por quantis
  const s = vals.filter(v=>isFinite(v)).sort((a,b)=>a-b);
  if (!s.length) return [0,0,0,0];
  const q = p => s[Math.min(s.length-1, Math.floor(p*s.length))];
  const positivos = s.filter(v=>v>0);
  if (positivos.length && positivos.length < s.length){
    const qp = p => positivos[Math.min(positivos.length-1, Math.floor(p*positivos.length))];
    return [0, qp(.25), qp(.5), qp(.75)];
  }
  return [q(.2), q(.4), q(.6), q(.8)];
}
const manualBrks = {};                 // faixas digitadas pela usuária, por indicador/modo/escopo
function chaveBrk(){ return `${ind}|${modo}|${munAtual ? camada : "mun"}|${escala}|${escopo}`; }
function cortesBacia(){
  if (!catalogoData?.classificacoes_quantis) return null;
  const d = INDS.find(i=>i.k===ind);
  const escopo = !munAtual && escopoEfetivo(d) === "bacia"
    ? "municipio_bacia"
    : (!munAtual || d.svc ? "municipio" : camada);
  const m = modo === "pct" && d.pct ? "pct" : "abs";
  return catalogoData.classificacoes_quantis[escopo]?.[ind]?.[m] || null;
}
function getBrk(vals){
  return manualBrks[chaveBrk()] || (escala === "bacia" ? cortesBacia() : null) || quantis(vals);
}
function cor(v, brk){
  let i = 0; while (i < brk.length && v > brk[i]) i++;
  return CORES[i];
}
function htmlComponentesIRM(p){
  const src=p?.irm_P1 ? p : (munAtual?.irm_P1 ? munAtual : null);
  if(!src) return "";
  const componentes=["P1","P2","P3","P4","P5","P6","P7"];
  const valores=componentes.map(k=>src[`irm_${k}`]).filter(v=>v!=null && String(v).trim() && !/^(unknown|sem dado)$/i.test(String(v).trim()));
  if(!valores.length) return "";
  return `<details class="irm-components"><summary>Ver os 7 componentes do IRM V1</summary><ul>${componentes.map(k=>`<li><b>${k}</b> · ${escHTML(src[`irm_${k}`] || "sem dado")}</li>`).join("")}</ul><small>Os rótulos P1–P7 são os componentes publicados pela fonte; a versão V1 está em revisão técnica e não é risco, alerta ou previsão.</small></details>`;
}
function popup(p, extra){
  const naGrade = munAtual && camada === "grade" && !p.nome;
  const linhas = INDS.filter(d=>!d.cat && !(d.opt && !Object.prototype.hasOwnProperty.call(p,campoEscopo(d)) && !(d.municipalOnly && munAtual) && !estaSuprimido(p,d)) && (!naGrade || GRADE_INDS.has(d.k))).map(d=>{
    const src = (d.svc || d.municipalOnly) && munAtual ? munAtual : p;
    const val = valorBruto(src,d);
    const popSrc = d.svc ? valorMunicipalBruto(src,"pop") : valorBruto(src,{k:"pop"});
    const sigilo = estaSuprimido(src,d);
    const parcial = !src.setor && (temSigilo(src,d) || (d.base && temSigilo(src,{k:d.base})));
    const cobertura = coberturaCampo(src,d);
    const indisponivel = sigilo || val === null;
    const abs = indisponivel ? "—" : d.money ? "R$ "+fmt(val) : d.svc ? `${quantidade(val,"pontos")} no cadastro · ${fmt(popSrc>0?val/popSrc*10000:0)} /10 mil` : (d.un === "%" ? `${fmt(val)}%` : quantidade(val,d.un));
    let pc = "";
    if (d.pct && !indisponivel){ const base = valorBruto(src,d.base ? {k:d.base} : {k:"pop"});
      if (base > 0) pc = ` <span style="color:#5c6b63">(${fmt(val/base*100)}%)</span>`;
      else if (d.base) pc = ` <span class="partial-mark" title="Denominador de domicílios ocupados não publicado pelo IBGE">†</span>`; }
    const nomeBase = naGrade && d.k === "dom" ? "Domicílios IBGE (Grade Estatística 2022)" : d.nome;
    const nome = d.municipalOnly ? `${nomeBase} · município inteiro` : nomeBase;
    const serviceUnknown = d.svc && indisponivel;
    const agregadoUnknown = d.agregado && indisponivel;
    const borderUnknown = !munAtual && escopoEfetivo(d) === "bacia" && coberturaBaciaAusente(src,d);
    const nota = borderUnknown ? ` <span class="partial-note" title="Este município intersecta a bacia, mas nenhum setor tem ponto representativo dentro do recorte">· sem setor representativo na bacia</span>` : serviceUnknown ? ` <span class="partial-note" title="O cadastro IEDE não publicou ponto para este município">· sem ponto publicado</span>` : agregadoUnknown ? ` <span class="partial-note" title="O agregado municipal não publicou este valor">· não publicado</span>` : (indisponivel && !parcial && !cobertura?.parcial) ? ` <span class="partial-note" title="O IBGE não publicou este valor para esta unidade">· sem dado publicado</span>` : ((parcial || cobertura?.parcial) ? ` <span class="partial-note" title="A soma usa somente registros publicados; confira a cobertura no dicionário">· cobertura ${cobertura ? `${fmt(cobertura.n)} de ${fmt(cobertura.total)}` : "parcial"}</span>` : "");
    return `<tr><td>${escHTML(nome)}</td><td>${abs}${pc}${nota}</td></tr>`;
  });
  const cap = icmFaixa(p) ? p : (munAtual || {});
  const capFx = icmFaixa(cap), capPts = icmPontos(cap);
  if (capFx) linhas.push(`<tr><td>Capacidade (ICM)</td><td><b style="color:${ICM_TEXT_CORES[capFx]||'#132019'}">${capFx}</b>`+
    `${capPts!=null?" · "+capPts+" pts":""}${icmPrioritario(cap)?" · prioritário":""}</td></tr>`);
  const irm = (p?.irm_faixa || p?.mun_irm_faixa || !munAtual) ? p : munAtual;
  const irmFx = irm?.irm_faixa ?? irm?.mun_irm_faixa;
  if (irmFx || irm.irm_status === "unknown" || irm.mun_irm_status === "unknown"){
    const rs = irmFx ? `<b style="color:${IRM_TEXT_CORES[irmFx]||'#5c6b63'}">${escHTML(IRM_LABEL[irmFx]||irmFx)}</b> · ${irmValor(irm)===null?"—":fmt(irmValor(irm))+"/100"}` : `<span class="partial-note">sem dado publicado</span>`;
    linhas.push(`<tr><td>Resiliência municipal (IRM V1)</td><td>${rs}${Number.isFinite(Number(irm.irm_n_indicadores ?? irm.mun_irm_n_indicadores))?` · ${Number(irm.irm_n_indicadores ?? irm.mun_irm_n_indicadores)}/7 indicadores`:""}</td></tr>`);
  }
  const indicadorAtual = INDS.find(d=>d.k===ind);
  if (indicadorAtual?.agregado){
    linhas.push(`<tr><td>Fonte do agregado</td><td><small>IBGE Censo 2022 / SIDRA; município inteiro, não recorte setorial</small></td></tr>`);
  }
  const municipioPopup = !!p.nome && !munAtual;
  const valorAtual = municipioPopup ? valor(p) : NaN;
  const textoAtual = Number.isFinite(valorAtual) ? rotulo(valorAtual) : "não publicado";
  const actionSlot = municipioPopup ? `<div class="popup-action-slot" aria-label="Ações do município"></div>` : "";
  const popupSummary = municipioPopup ? `<div class="popup-summary"><strong>Indicador na vista</strong><span>${escHTML(indicadorAtual?.nome || "Indicador atual")}</span><b>${escHTML(textoAtual)}</b></div>` : "";
  const tabela = municipioPopup
    ? `<details class="popup-more"><summary>Ver mulheres, crianças e todos os dados publicados</summary><table>${linhas.join("")}</table></details>`
    : `<table>${linhas.join("")}</table>`;
  const titulo = p.nome || (naGrade ? `Célula da Grade IBGE · ${rotuloGrade(p)}` : "Setor "+p.setor);
  const contextoMunicipal = !municipioPopup && munAtual
    ? `<div class="popup-context-banner"><b>Contexto municipal</b><br>PcD, TEA, entorno, ICM e IRM são publicados para o município inteiro; não são valores desta unidade local${camada === "grade" ? " da Grade IBGE" : " setorial"}.</div>`
    : "";
  const irmDetalhe = htmlComponentesIRM(p);
  const scope = !munAtual && escopoEfetivo(INDS.find(i=>i.k===ind)) === "bacia" ? ` <span style="font-size:11px;color:#5c6b63">· somente na bacia</span>` : "";
  return `<div class="pop${municipioPopup ? " municipio-popup" : ""}"><b>${escHTML(titulo)}</b>${contextoMunicipal}${actionSlot}${popupSummary}${scope}${extra||""}${irmDetalhe}${tabela}</div>`;
}

const ehCat = ()=> !!(INDS.find(i=>i.k===ind)||{}).cat;
function legendaResiliencia(ctx){
  document.getElementById("legctx").textContent = `${ctx} · escala municipal IRM V1`;
  document.getElementById("leg").innerHTML = ["verde","amarelo","vermelho"].map(fx=>
    `<div class="row2" role="listitem"><span class="sw" style="background:${IRM_CORES[fx]}"></span>${IRM_LABEL[fx]}</div>`).join("")+
    `<div class="row2" role="listitem"><span class="sw sw-nodata"></span>sem dado publicado na fonte</div>`+
    `<div class="row2" role="listitem" style="color:#5c6b63;font-size:11px;margin-top:2px">Índice municipal auxiliar (0–100), com componentes P1–P7 da fonte; V1 em revisão técnica. Não é risco, alerta ou previsão.</div>`;
  document.getElementById("quantileNote").textContent = "IRM V1: consolida os componentes P1–P7 publicados pelo Observatório da Resiliência RS e está em revisão técnica. A fonte cobre parte dos municípios; sem dado permanece neutro.";
  defineMetadadosImpressao(`PREVINE · Resiliência municipal (IRM V1), ${ctx.replace(/^·\s*/,"")}. Fonte: ${rotuloResiliencia()}; geometrias EPSG:4326. Não é risco nem alerta.`);
}
function totalizaResiliencia(mun){
  const tot = document.getElementById("tot");
  if (!tot) return;
  if (mun){
    const score=irmValor(mun);
    tot.innerHTML = mun.irm_faixa
      ? `<b style="color:${IRM_TEXT_CORES[mun.irm_faixa]||'#5c6b63'}">${escHTML(IRM_LABEL[mun.irm_faixa]||mun.irm_faixa)}</b> <small>· ${score===null?"—":fmt(score)} /100 · ${Number(mun.irm_n_indicadores)||0}/7 indicadores</small>`
      : `<span class="unknown-total">sem dado publicado</span> <small>fonte não cobriu este município</small>`;
    return;
  }
  const c={verde:0,amarelo:0,vermelho:0,unknown:0};
  (munData?.features||[]).forEach(f=>{ const s=irmStatus(f.properties); c[s] = (c[s]||0)+1; });
  tot.innerHTML = `<small>verde ${c.verde||0} · amarelo ${c.amarelo||0} · vermelho ${c.vermelho||0} · sem dado ${c.unknown||0}</small>`;
}
function pintaMunicipios(){
  if (ehResiliencia()){
    munLayer.eachLayer(l=>{ const p=l.feature.properties, fx=p.irm_faixa, borda=estiloBorda(p);
      l.setStyle({fillColor:IRM_CORES[fx]||"#aeb8b3", fillOpacity:fx?opacidade:.25, color:borda.color, weight:borda.weight, dashArray:fx?borda.dashArray:"3 3"});
    });
    legendaResiliencia("\u00b7 munic\u00edpios"); totalizaResiliencia(null); aplicaDestaqueSelecao(); atualizaTabelaComparacao(); sincronizaApoiosMapa(); return;
  }
  if (ehCat()){                        // ICM: cor fixa por faixa A–D
    munLayer.eachLayer(l=>{ const fx = l.feature.properties.icm_faixa;
      const p=l.feature.properties, borda=estiloBorda(p);
      l.setStyle({fillColor: ICM_CORES[fx]||"#aeb8b3", fillOpacity: fx?opacidade:.25, color:borda.color, weight:borda.weight, dashArray:ICM_DASH[fx]||borda.dashArray}); });
    legendaICM("· municípios"); totalizaICM(null); aplicaDestaqueSelecao(); atualizaTabelaComparacao(); sincronizaApoiosMapa(); return;
  }
  const d = INDS.find(i=>i.k===ind);
  const brk = getBrk(munData.features.map(f=>valor(f.properties)));
  munLayer.eachLayer(l=>{
    const indisponivel = dadoIndisponivel(l.feature.properties,d);
    const p=l.feature.properties, borda=estiloBorda(p), cobertura=coberturaCampo(p,d);
    const parcial=!!cobertura?.parcial;
    l.setStyle({fillColor: indisponivel ? "#aeb8b3" : cor(valor(p), brk),
                fillOpacity:opacidade, color:indisponivel?"#59635f":(parcial?"#a56a14":borda.color), weight:borda.weight,
                dashArray:indisponivel?"3 3":(parcial?"2 2":borda.dashArray)});
  });
  legenda(brk, "· municípios");
  totaliza(munData.features.map(f=>f.properties));
  aplicaDestaqueSelecao();
  atualizaTabelaComparacao();
  sincronizaApoiosMapa();
}
function pintaSetores(){
  if (!setLayer) return;
  const feats = setLayer.getLayers().map(l=>l.feature);
  if (ehResiliencia()){
    const fx=munAtual?.irm_faixa;
    setLayer.eachLayer(l=>{ const p=l.feature.properties, borda=estiloBorda(p,true);
      l.setStyle({fillColor:IRM_CORES[fx]||"#aeb8b3", fillOpacity:p.na_bacia?opacidade:opacidade*.45, color:borda.color, weight:borda.weight, dashArray:fx?borda.dashArray:"3 3"});
    });
    legendaResiliencia("\u00b7 " + munAtual.nome); totalizaResiliencia(munAtual); aplicaDestaqueSelecao(); atualizaTabelaComparacao(); sincronizaApoiosMapa(); return;
  }
  if (ehCat()){                        // ICM é municipal: setores herdam a faixa do município
    const fx = munAtual.icm_faixa;
    setLayer.eachLayer(l=>{ const p = l.feature.properties;
      const borda=estiloBorda(p,true);
      l.setStyle({fillColor: ICM_CORES[fx]||"#aeb8b3", fillOpacity: p.na_bacia?opacidade:opacidade*.45, color:borda.color, weight:borda.weight, dashArray:ICM_DASH[fx]||borda.dashArray}); });
    legendaICM("· " + munAtual.nome); totalizaICM(munAtual); aplicaDestaqueSelecao(); atualizaTabelaComparacao(); sincronizaApoiosMapa(); return;
  }
  const dAtual = INDS.find(i=>i.k===ind);
  if (dAtual?.municipalOnly){
    // PcD/TEA, entorno e demais agregados oficiais são municipais. Não
    // pintar cada setor com o mesmo valor, pois isso sugere uma distribuição
    // setorial que a fonte não publica.
    setLayer.eachLayer(l=>{
      const p=l.feature.properties, borda=estiloBorda(p,true);
      l.setStyle({fillColor:"#eef3f1", fillOpacity:p.na_bacia?0.12:0.04,
        color:"#a56a14", weight:1.1, dashArray:"3 3"});
    });
    legendaMunicipalOnly("· " + munAtual.nome);
    totalizaMunicipalOnly(munAtual);
    aplicaDestaqueSelecao(); atualizaTabelaComparacao(); sincronizaApoiosMapa(); return;
  }
  const brk = getBrk(feats.map(f=>valor(f.properties)));
    setLayer.eachLayer(l=>{
      const p = l.feature.properties;
      const d = INDS.find(i=>i.k===ind);
      const indisponivel=estaSuprimido(p,d) || dadoIndisponivel(p,d), borda=estiloBorda(p,true), cobertura=coberturaCampo(p,d);
      const parcial=!!cobertura?.parcial;
      l.setStyle({fillColor: indisponivel ? "#9aa3a0" : cor(valor(p), brk),
                fillOpacity: p.na_bacia ? opacidade : opacidade*.45,
                color:indisponivel?"#59635f":(parcial?"#a56a14":borda.color), weight:borda.weight,
                dashArray:indisponivel?"3 3":(parcial?"2 2":borda.dashArray)});
  });
  legenda(brk, (camada==="grade" ? "· Grade IBGE de " : "· setores de ") + munAtual.nome);
  totaliza(feats.map(f=>f.properties));
  aplicaDestaqueSelecao();
  atualizaTabelaComparacao();
  sincronizaApoiosMapa();
}
function legendaMunicipalOnly(ctx){
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  document.getElementById("legctx").textContent = `${ctx} · município inteiro`;
  document.getElementById("leg").innerHTML =
    `<div class="row2" role="listitem"><span class="sw sw-nodata"></span>geometrias locais sem valor setorial publicado</div>`+
    `<div class="row2" role="listitem"><span class="sw sw-border"></span>limite/área de referência do município aberto</div>`+
    `<div class="row2" role="listitem" style="color:#5c6b63;font-size:11px;margin-top:2px">${escHTML(d.nome)} é agregado municipal IBGE/SIDRA; não é valor de setor ou grade.</div>`;
  document.getElementById("quantileNote").textContent = "Este indicador não tem distribuição por setor/grade. O cartão municipal e a tabela usam o valor do município inteiro; a camada local fica neutra para evitar uma leitura falsa.";
  defineMetadadosImpressao(`PREVINE · ${d.nome}, município inteiro de ${munAtual?.nome||"município aberto"}. Fonte: ${fonteIndicador(d)}; geometrias EPSG:4326. Não é valor setorial.`);
}
function totalizaMunicipalOnly(mun){
  const d=INDS.find(i=>i.k===ind), tot=document.getElementById("tot");
  if(!tot || !mun || !d) return;
  const v=valorBruto(mun,d);
  if(v===null){ tot.innerHTML=`<span class="unknown-total">não publicado</span> <small>agregado municipal sem valor para ${escHTML(mun.nome)}</small>`; return; }
  const unidade=d.un||"";
  tot.innerHTML=`${d.money?"R$ ":""}${fmt(v)}${unidade} <small>· município inteiro · não é valor de setor/grade</small>`;
}
function legendaICM(ctx){
  document.getElementById("legctx").textContent = ctx;
  document.getElementById("leg").innerHTML =
    ["A","B","C","D"].map(fx=>`<div class="row2" role="listitem"><span class="sw sw-icm icm-${fx}" style="background:${ICM_CORES[fx]}">${fx}</span>${ICM_LABEL[fx]}</div>`).join("")
    + `<div class="row2" role="listitem" style="color:#5c6b63;font-size:11px;margin-top:2px">Índice de Capacidade dos Municípios (MIDR) · A = mais preparo para gestão de risco</div>`
    + `<div class="row2" role="listitem"><span class="sw sw-border"></span>geometria fora/na borda da bacia</div>`
    + `<div class="row2" role="listitem"><span class="sw sw-nodata"></span>faixa ICM sem dado publicado</div>`;
  document.getElementById("quantileNote").textContent="ICM é categórico (faixas fixas A–D do MIDR), não usa quantis. Letras, cores e traços da legenda devem ser lidos em conjunto.";
  defineMetadadosImpressao(`PREVINE · Vulnerabilidade social · Capacidade municipal (ICM), ${ctx.replace(/^·\s*/,"")}. Fonte: ${rotuloIcm()}; geometrias EPSG:4326. Vulnerabilidade social ≠ perigo ≠ risco.`);
}
function totalizaICM(mun){
  const tot = document.getElementById("tot");
  if (mun){
    tot.innerHTML = `Faixa <b style="color:${ICM_TEXT_CORES[mun.icm_faixa]||'#132019'}">${mun.icm_faixa||"—"}</b>` +
      ` <small>· ${mun.icm_pont!=null?mun.icm_pont+" pts":"—"}${mun.icm_prior?" · prioritário":""}</small>`;
    return;
  }
  const c = {A:0,B:0,C:0,D:0}; let prior = 0;
  munData.features.forEach(f=>{ const fx=f.properties.icm_faixa; if(fx&&c[fx]!=null)c[fx]++; if(f.properties.icm_prior)prior++; });
  tot.innerHTML = `<small>A ${c.A} · B ${c.B} · C ${c.C} · D ${c.D} · ${prior} prioritários</small>`;
}
function legenda(brk, ctx){
  const escopoTexto = !munAtual && escopoEfetivo(INDS.find(i=>i.k===ind)) === "bacia" ? " · somente na bacia" : "";
  document.getElementById("legctx").textContent = `${ctx} · escala ${escala === "bacia" ? "da bacia" : "local"}${escopoTexto}`;
  const faixas = [];
  const unicos = [];
  brk.forEach((v,i)=>{ if (!unicos.length || v !== unicos[unicos.length-1].v) unicos.push({v,i}); });
  let anterior = null;
  unicos.forEach(({v,i})=>{
    const txt = anterior===null ? (v===0 ? "zero" : "até "+rotulo(v)) : rotulo(anterior)+" – "+rotulo(v);
    faixas.push(`<div class="row2" role="listitem"><span class="sw" style="background:${CORES[Math.min(i,CORES.length-1)]}"></span>${txt}</div>`);
    anterior = v;
  });
  if (anterior !== null){
    const ultimaCor = Math.min(brk.lastIndexOf(anterior)+1, CORES.length-1);
    faixas.push(`<div class="row2" role="listitem"><span class="sw" style="background:${CORES[ultimaCor]}"></span>acima de ${rotulo(anterior)}</div>`);
  }
  const d=INDS.find(i=>i.k===ind);
  if (d && !d.cat) faixas.push(`<div class="row2" role="listitem" style="color:#5c6b63;font-size:11px;margin-top:2px">${escHTML(interpretacaoIndicador(d))}</div>`);
  if (manualBrks[chaveBrk()]) faixas.push(`<div class="row2" role="listitem" style="color:#8a5a12">faixas manuais em uso</div>`);
  if (munAtual) faixas.push(`<div class="row2" role="listitem"><span class="sw sw-border"></span>geometria/ setor fora do limite da bacia (valor não entra no recorte)</div>`);
  if (munAtual && d?.municipalOnly) faixas.push(`<div class="row2" role="listitem" style="color:#5c6b63;font-size:11px">agregado municipal repetido como contexto; não é valor do setor/grade</div>`);
  if (!munAtual && escopoEfetivo(d) === "bacia" && !d?.svc && !d?.cat && !d?.municipalOnly)
    faixas.push(`<div class="row2" role="listitem"><span class="sw sw-border"></span>geometria municipal pode exceder a bacia; valor usa somente setores na bacia</div>`);
  if (munAtual && setLayer && setLayer.getLayers().some(l=>estaSuprimido(l.feature.properties, INDS.find(i=>i.k===ind))))
    faixas.push(`<div class="row2" role="listitem"><span class="sw sw-nodata"></span>valor não publicado / cobertura desconhecida</div>`);
  if (camadasVisiveis().some(l=>coberturaCampo(l.feature.properties,d)?.parcial))
    faixas.push(`<div class="row2" role="listitem"><span class="sw sw-border"></span>soma parcial: somente ${escopo === "bacia" ? "setores" : "registros"} publicados</div>`);
  if ((!munAtual || !d?.cat) && camadasVisiveis().some(l=>dadoIndisponivel(l.feature.properties,d)))
    faixas.push(`<div class="row2" role="listitem"><span class="sw sw-nodata"></span>sem valor publicado / sem cobertura conhecida</div>`);
  document.getElementById("leg").innerHTML = faixas.join("");
  const qn=document.getElementById("quantileNote");
  if(qn) qn.textContent = d?.municipalOnly
    ? "Agregado municipal: a classificação compara municípios inteiros; não é estimativa somente na bacia nem valor setorial."
    : escala === "bacia"
    ? "Faixas congeladas no catálogo: 5 classes por quantis do recorte completo da bacia; zeros ficam em classe própria quando presentes."
    : "Faixas locais: 5 classes por quantis dos valores visíveis; zeros ficam em classe própria quando presentes. Não compare cores locais com outro mapa.";
  const refPrint=fonteIndicador(d);
  const extrasPrint=[];
  if(typeof perigoLayer!=="undefined" && perigoLayer && map.hasLayer(perigoLayer)) extrasPrint.push("SGB: risco setorizado em Santa Tereza (2025), não é mancha contínua");
  if(typeof svcLayers!=="undefined" && Object.values(svcLayers).some(x=>x && x!=="carregando" && map.hasLayer(x))) extrasPrint.push("IEDE: pontos cadastrados; ausência não prova ausência");
  if(obitosAtiva) extrasPrint.push("Óbitos: registros pontuais do arquivo fornecido; sem data, causa ou identificação nominal no ativo");
  defineMetadadosImpressao(`PREVINE · Vulnerabilidade social · ${d?.nome||"indicador"}; ${escala === "bacia" ? "escala comparável na bacia" : "escala relativa à área"}. Fonte: ${refPrint}; geometrias EPSG:4326. Vulnerabilidade social ≠ perigo ≠ risco.${extrasPrint.length?` ${extrasPrint.join("; ")}.`:""}`);
  brk.forEach((v,i)=>{ document.getElementById("fx"+i).value = Math.round(v*100)/100; });
}
function defineMetadadosImpressao(texto){
  const extras=[];
  try{
    if (estradasAtiva && !/DAER/i.test(texto)) extras.push("DAER/RS: trechos registrados na janela visível, não recortados à bacia e sem medida de tempo de viagem");
    if (openBuildingsAtiva && !/Open Buildings/i.test(texto)) extras.push("Open Buildings v3: contagens da célula S2 inteira; footprints não indicam uso, ocupação ou endereço");
  }catch(_){ }
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  const unidade=(modo === "pct" && d?.pct)
    ? (d.base ? "percentual dos domicílios permanentes ocupados (%)" : "percentual da população (%)")
    : (d?.money ? "R$ por mês" : d?.svc ? "pontos publicados por 10 mil habitantes" : (String(d?.un || "valor absoluto").trim() || "valor absoluto"));
  const vista=munAtual
    ? `${munAtual.nome} · ${camada === "grade" ? "Grade IBGE 2022" : "setor censitário"}`
    : `visão ${escopo === "bacia" ? "somente na bacia" : "município inteiro"}`;
  const contexto=`Vista: ${vista}; unidade: ${unidade}; fonte: ${fonteIndicador(d)}`;
  const finalTexto=`${texto} ${contexto}.${extras.length ? ` ${extras.join("; ")}.` : ""}`;
  ["printMeta","printMetaHeader","comparacaoPrintMeta"].forEach(id=>{
    const el=document.getElementById(id); if(el) el.textContent=finalTexto;
  });
}
function atualizaPrintMeta(){
  const d=INDS.find(i=>i.k===ind);
  const refPrint=fonteIndicador(d);
  const extras=[];
  if(typeof perigoLayer!=="undefined" && perigoLayer && map.hasLayer(perigoLayer)) extras.push("SGB: risco setorizado em Santa Tereza (2025), não é mancha contínua");
  if(typeof svcLayers!=="undefined" && Object.values(svcLayers).some(x=>x && x!=="carregando" && map.hasLayer(x))) extras.push("IEDE: pontos cadastrados; ausência não prova ausência");
  if(obitosAtiva) extras.push("Óbitos: registros pontuais do arquivo fornecido; sem data, causa ou identificação nominal no ativo");
  defineMetadadosImpressao(`PREVINE · Vulnerabilidade social · ${d?.nome||"indicador"}; ${escala === "bacia" ? "escala comparável na bacia" : "escala relativa à área"}. Fonte: ${refPrint}; geometrias EPSG:4326. Vulnerabilidade social ≠ perigo ≠ risco.${extras.length?` ${extras.join("; ")}.`:""}`);
}
function totaliza(props){
  const d = INDS.find(i=>i.k===ind);
  const notaEscopoMunicipal = !munAtual && (escopo !== "bacia" || d?.svc || d?.cat)
    ? " <small>· municípios inteiros intersectantes</small>" : "";
  const coberturas = props.map(p=>coberturaCampo(p,d)).filter(Boolean);
  const coberturaConhecida = coberturas.reduce((s,c)=>s+c.n,0);
  const coberturaTotal = coberturas.reduce((s,c)=>s+c.total,0);
  const qtdSigilo = props.filter(p=>temSigilo(p,d) || (d.base && temSigilo(p,{k:d.base}))).length;
  const qtdConhecidos = coberturaTotal ? coberturaConhecida : props.filter(p=>valorBruto(p,d)!==null).length;
  const qtdTotal = coberturaTotal || props.length;
  const notaSigilo = (qtdSigilo || qtdConhecidos < qtdTotal) ? ` <small class="partial-note" title="A soma usa somente registros publicados; confira a cobertura no dicionário">· cobertura ${fmt(qtdConhecidos)} de ${fmt(qtdTotal)}</small>` : "";
  if (d.municipalOnly){
    const fontes = munAtual ? [munAtual] : props;
    const conhecidos = fontes.map(p=>valorBruto(p,d)).filter(v=>v !== null);
    const cobertura = `${fmt(conhecidos.length)} de ${fmt(fontes.length)} municípios com valor publicado`;
    if (!conhecidos.length){
      document.getElementById("tot").innerHTML = `<span class="unknown-total">não estimado</span> <small>agregado municipal sem valor publicado</small>`;
    } else if (d.un === "%"){
      const media = conhecidos.reduce((s,v)=>s+v,0)/conhecidos.length;
      document.getElementById("tot").innerHTML = `${fmt(media)}% <small>média simples, não ponderada, dos municípios inteiros · não é percentual agregado da bacia · cobertura ${cobertura}</small>`;
    } else {
      const somaMunicipal = conhecidos.reduce((s,v)=>s+v,0);
      document.getElementById("tot").innerHTML = `${fmt(somaMunicipal)} <small>soma dos municípios inteiros · cobertura ${cobertura}</small>`;
    }
    return;
  }
  if (ind === "dens"){
    const pesos = props.map(p=>({v:valorBruto(p,d),w:valorBruto(p,{k:"pop"})})).filter(x=>x.v!==null&&x.w>0);
    const den=pesos.reduce((s,x)=>s+x.w,0), num=pesos.reduce((s,x)=>s+x.v*x.w,0);
    document.getElementById("tot").innerHTML = den>0 ? `${fmt(num/den)} <small>hab/km² · média ponderada</small>${notaEscopoMunicipal}${notaSigilo}` : "—";
    return;
  }
  if (d.money){                        // renda: média ponderada pelo nº de responsáveis
    let num = 0, den = 0;
    props.forEach(p=>{ const w = valorBruto(p,{k:"n_resp"}), r = valorBruto(p,d); if (w>0 && r!==null){ num += r*w; den += w; } });
    document.getElementById("tot").innerHTML =
      den>0 ? `R$ ${fmt(num/den)} <small>· média mensal nominal do responsável</small>${notaEscopoMunicipal}${notaSigilo}` : "—";
    return;
  }
  if (d.base){                           // água/esgoto: % dos domicílios permanentes ocupados
    const serv = props.reduce((s,p)=>{const v=valorBruto(p,d);return s+(v===null?0:v)},0);
    const dom  = props.reduce((s,p)=>{const v=valorBruto(p,{k:d.base});return s+(v===null?0:v)},0);
    document.getElementById("tot").innerHTML =
      dom>0 ? `${fmt(serv/dom*100)}% <small>dos domicílios permanentes ocupados · ${fmt(serv)} de ${fmt(dom)}</small>${notaEscopoMunicipal}${notaSigilo}`
            : "— <small><span class=\"partial-mark\" title=\"Denominador de domicílios ocupados não publicado pelo IBGE\">†</span> percentual não calculado</small>";
    return;
  }
  if (d.svc){                          // densidade: do município aberto ou da bacia toda
    const feats = munAtual ? [munAtual] : props;
    const conhecidos = feats.filter(p=>valorBruto(p,d)!==null);
    const pontos = conhecidos.reduce((s,p)=>s+valorBruto(p,d),0);
    // Municípios sem ponto publicado não entram como zero nem no denominador;
    // a taxa é explicitamente a dos municípios com cadastro conhecido.
    const pop = conhecidos.reduce((s,p)=>{const v=valorMunicipalBruto(p,"pop");return s+(v===null?0:v)},0);
    const cobertura = conhecidos.length < feats.length ? `${fmt(conhecidos.length)} de ${fmt(feats.length)} municípios com ponto publicado` : "";
    const onde = munAtual ? `${munAtual.nome} · indicador municipal` : "municípios intersectantes";
    document.getElementById("tot").innerHTML = conhecidos.length
      ? `${fmt(pop>0?pontos/pop*10000:0)} <small>/10 mil hab · ${quantidade(pontos,"pontos")} no cadastro · ${onde}${cobertura ? " · base: municípios com ponto publicado" : ""}</small>${notaEscopoMunicipal}`
      : `<span class="unknown-total">não estimado</span> <small>cadastro IEDE sem ponto publicado${munAtual ? ` · ${escHTML(munAtual.nome)}` : ""}</small>`;
    if (cobertura) document.getElementById("tot").insertAdjacentHTML("beforeend", ` <small>· cobertura: ${cobertura}</small>`);
    return;
  }
  const soma = props.reduce((s,p)=>{const v=valorBruto(p,d);return s+(v===null?0:v)},0);
  const pop  = props.reduce((s,p)=>{const v=valorBruto(p,{k:"pop"});return s+(v===null?0:v)},0);
  const pc = d.pct && pop>0 ? ` <small>(${fmt(soma/pop*100)}% da população)</small>` : "";
  const escopoNota = !munAtual && escopo !== "bacia" ? " <small>· municípios inteiros intersectantes</small>" : "";
  document.getElementById("tot").innerHTML = (d.un === "%" ? `${fmt(soma)}%` : quantidade(soma,d.un))+pc+escopoNota+notaSigilo;
}

let reqSeq = 0;                        // invalida respostas atrasadas (troca rápida de município)
function abreMunicipio(cod){
  const f = munData.features.find(f=>String(f.properties.cod_mun)===String(cod));
  if (!f) return;
  const veioDoSeletor = document.activeElement === document.getElementById("busca");
  gradeIndicadorAjustado = false;
  limpaSelecao();
  const meu = ++reqSeq;
  const pasta = camada === "grade" ? "grade" : "setores";
  informa(`Carregando ${camada === "grade" ? "Grade IBGE 2022 (200 m urbano / 1 km rural)" : "setores censitários"} de ${f.properties.nome}…`);
  const localStatus=document.getElementById("localFlowStatus");
  if(localStatus) localStatus.textContent=`Carregando ${camada === "grade" ? "Grade IBGE 2022 (200 m urbano / 1 km rural)" : "setores censitários"} de ${f.properties.nome}…`;
  carrega(`${pasta}/${cod}.geojson`).then(gj=>{
    if (meu !== reqSeq) return;        // outra seleção (ou voltar, ou troca de camada) aconteceu depois
    if (setLayer) map.removeLayer(setLayer);
    munAtual = f.properties;
    aplicaRestricaoCamada();
    atualizaEscolhaZoom?.();
    setLayer = L.geoJSON(gj, { pane:"detalheLocal", renderer: detalheLocalSvgRenderer,
      onEachFeature: (ft,l)=>{
        const rotuloFeicao = camada === "grade"
          ? `Célula da Grade IBGE: ${rotuloGrade(ft.properties)}`
          : `Setor censitário: ${ft.properties.num_setor || ft.properties.id || "selecionado"}`;
        l.bindPopup(()=>popup(ft.properties,
          ft.properties.na_bacia ? "" : ` <span style="color:#8a5a12;font-size:11px">(fora do limite da bacia)</span>`), POPUP_OPTS);
        acessibilizaFeicaoMapa(l, rotuloFeicao);
        l.on("popupopen", ()=>acessibilizaPopup(l, rotuloFeicao));
        l.on("click", encaminhaCliqueSelecao);
      }
    }).addTo(map);
    munLayer.setStyle({fillOpacity:.06, color:"#9ab0a2", weight:1});
    map.fitBounds(setLayer.getBounds(), {padding:[18,18]});
    document.getElementById("volta").classList.add("show");
    atualizaEscopoDados();
    sincronizaCamadaUI();
    aplicaLabels();
    pintaSetores();
    restauraSelecaoURL();
    document.getElementById("busca").value = String(cod);
    sincronizaURL();
    if (detalheFocoPendente){
      detalheFocoPendente = false;
      requestAnimationFrame(()=>document.querySelector(`#camadas button[data-c="${camada}"]`)?.focus({preventScroll:true}));
    }
    informa(camada === "grade"
      ? "Grade pronta. População e domicílios vêm da Grade Estatística 2022; os totais podem diferir dos agregados por setor."
      : "Setores prontos. Áreas fora do limite da bacia aparecem com menor opacidade.");
    if (camada === "grade" && gradeIndicadorAjustado)
      informa("A Grade IBGE só publica população e domicílios; o indicador foi ajustado para o campo compatível.");
    if (veioDoSeletor){
      requestAnimationFrame(()=>document.getElementById("localFlow")?.scrollIntoView({block:"center",behavior:"smooth"}));
    }
  }).catch(()=>{ if (meu===reqSeq){ detalheFocoPendente=false; informa("Não foi possível carregar esta camada agora."); const status=document.getElementById("localFlowStatus"); if(status) status.textContent="Não foi possível carregar o detalhe local. Tente novamente."; } });
}
function voltaBacia(){
  const devolverFoco = document.activeElement === document.getElementById("volta");
  limpaSelecao();
  reqSeq++;                            // descarta qualquer carga de setores em andamento
  if (setLayer){ map.removeLayer(setLayer); setLayer = null; }
  munAtual = null;
  // A volta sempre retorna à vista municipal; a grade será escolhida de novo
  // apenas depois de abrir um município, evitando estado enganoso no link.
  camada = "setor";
  // Ao voltar da grade/setores, devolve os indicadores opcionais municipais
  // e reabilita o modo percentual conforme o indicador restaurado.
  aplicaRestricaoCamada();
  sincronizaCamadaUI();
  atualizaEscopoDados();
  document.getElementById("volta").classList.remove("show");
  pintaMunicipios();
  aplicaLabels();
  map.fitBounds(munLayer.getBounds(), {padding:[10,10]});
  atualizaEscolhaZoom?.();
  document.getElementById("busca").value = "";
  sincronizaURL();
  if (devolverFoco) requestAnimationFrame(()=>document.getElementById("ind")?.focus({preventScroll:true}));
}

function rotuloAcaoDetalhe(){
  return camada === "grade" ? "Abrir Grade IBGE" : "Abrir setores censitários";
}
function descricaoAcaoDetalhe(){
  return camada === "grade" ? "ver população e domicílios da Grade Estatística 2022" : "ver mulheres, crianças, idosos e demais campos do Censo";
}
function mantemPopupVisivel(layer){
  const mapEl=map?.getContainer?.(), popEl=layer?.getPopup?.()?.getElement?.();
  if(!mapEl || !popEl) return;
  const mr=mapEl.getBoundingClientRect(), r=popEl.getBoundingClientRect(), pad=10;
  let dx=0, dy=0;
  if(r.left < mr.left+pad) dx = mr.left+pad-r.left;
  else if(r.right > mr.right-pad) dx = mr.right-pad-r.right;
  if(r.top < mr.top+pad) dy = mr.top+pad-r.top;
  else if(r.bottom > mr.bottom-pad) dy = mr.bottom-pad-r.bottom;
  // Leaflet's panBy offset moves the map contents in the opposite direction
  // of the desired popup correction.
  if(dx || dy) map.panBy([-dx,-dy],{animate:false});
}
function sincronizaCamadaUI(){
  const escopoBox=document.getElementById("escopoMunicipalBox");
  if(escopoBox) escopoBox.hidden=!!munAtual;
  const gradeBtn = document.querySelector('#camadas [data-c="grade"]');
  const podeGrade = !!munAtual || (!!map && map.getZoom() >= 9);
  if (gradeBtn){
    gradeBtn.disabled = !podeGrade;
    gradeBtn.title = munAtual ? `Exibe a ${GRADE_LABEL.toLowerCase()} do município aberto` : `Ao aproximar, escolha um município para abrir a ${GRADE_LABEL.toLowerCase()}`;
  }
  const gradeAjuda=document.getElementById("gradeAjuda");
  if (gradeAjuda) gradeAjuda.textContent = munAtual
    ? (camada === "grade"
      ? `${GRADE_LABEL} ativa: escolha uma célula para ver população ou domicílios. A resolução aparece no ID da célula. Para TEA/PcD e os demais indicadores, volte aos setores ou à visão municipal.`
      : `Escolha setor censitário para os indicadores do Censo ou a ${GRADE_LABEL} para população e domicílios.`)
    : (podeGrade ? `Você está aproximado: clique em um município e escolha setor censitário ou a ${GRADE_LABEL}.`
                 : `Abra um município para ativar a ${GRADE_LABEL}; ao aproximar, você poderá escolher a unidade.`);
  document.querySelectorAll("#camadas button").forEach(x=>{
    const ativo=x.dataset.c===camada;
    x.classList.toggle("on",ativo); x.setAttribute("aria-pressed",ativo?"true":"false");
  });
  const popupCta=document.querySelector(".leaflet-popup button.abre.primary");
  if (popupCta){
    popupCta.textContent=`${rotuloAcaoDetalhe()} →`;
    popupCta.setAttribute("aria-label",`${rotuloAcaoDetalhe()} de ${popupCta.dataset.nomeMun || popupCta.dataset.codMun || "município selecionado"}`);
  }
  const mapHint=document.getElementById("mapHint");
  if(mapHint){
    mapHint.hidden=false;
    mapHint.setAttribute("aria-hidden", "false");
    mapHint.textContent = selectionMode
      ? "Seleção de área: clique em dois cantos do retângulo."
      : munAtual
        ? (camada === "grade" ? `Grade IBGE: clique numa célula para ver população ou domicílios; o ID informa 200 m urbano ou 1 km rural.` : "Setor censitário: clique numa área para ver os indicadores.")
        : "Escolha um município no mapa ou na busca.";
  }
  const localStatus=document.getElementById("localFlowStatus");
  const municipioAjuda=document.getElementById("municipioAjuda");
  if(municipioAjuda) municipioAjuda.textContent = munAtual
    ? `${munAtual.nome} aberto; use “Detalhe local” para alternar setores censitários e a ${GRADE_LABEL}.`
    : `Escolha um município aqui ou clique no mapa; na ficha, escolha setores censitários ou a ${GRADE_LABEL}.`;
  if(localStatus){
    if(munAtual){
      localStatus.innerHTML=`<strong>${escHTML(munAtual.nome)}</strong> · ${camada === "grade" ? "Grade IBGE ativa (200 m urbano / 1 km rural)" : "setores censitários ativos"}`;
    }else if(map?.getZoom?.() >= 9){
      localStatus.textContent="Escolha um município no centro do mapa para abrir os setores censitários ou a Grade IBGE.";
    }else{
      localStatus.textContent=`Clique em um município no mapa. No popup, escolha “${rotuloAcaoDetalhe()}”.`;
    }
  }
  atualizaStartHere();
}

// nomes dos municípios só a partir de certo zoom (e não durante o drill-down),
// senão a bacia inteira fica ilegível — pedido da Juliana ("assim tá feio")
const LBL_ZOOM = 9;
const LBL_MAX = 35;
function aplicaLabels(){
  const mostra = map.getZoom() >= LBL_ZOOM && !munAtual;
  const el = document.getElementById("map");
  if (el) el.classList.toggle("no-lbl", !mostra);
  if (!munLayer) return;

  const atualiza = ()=>{
    const candidatos = munLayer.getLayers().map(layer=>{
      const p = layer.feature?.properties || {};
      const tooltip = layer.getTooltip?.();
      return {layer, tooltip, p, node:tooltip?.getElement?.(),
        pop: Number.isFinite(+p.pop_bacia) && +p.pop_bacia > 0 ? +p.pop_bacia : (+p.pop || 0)};
    }).filter(x=>x.node).sort((a,b)=>b.pop-a.pop || String(a.p.nome||"").localeCompare(String(b.p.nome||""),"pt"));
    const ocupados=[];
    let aceitos=0;
    for (const item of candidatos){
      let visivel = mostra && aceitos < LBL_MAX;
      if (mostra) item.node.classList.remove("label-hidden");
      const r = item.node.getBoundingClientRect();
      if (visivel && r.width && r.height){
        const colide = ocupados.some(o=>!(r.right+4<o.left || r.left-4>o.right || r.bottom+3<o.top || r.top-3>o.bottom));
        if (colide) visivel=false;
        else { ocupados.push(r); aceitos++; }
      }
      item.node.classList.toggle("label-hidden", !visivel);
    }
  };
  /* Depois de mover/zoomar o mapa, os tooltips precisam de um frame para receber
     a posição final; o segundo frame torna a detecção de colisões determinística. */
  if (mostra && typeof requestAnimationFrame === "function"){
    requestAnimationFrame(()=>requestAnimationFrame(atualiza));
  } else atualiza();
}

// ---- seleção espacial e ficha exportável ----
// A seleção usa apenas as geometrias já visíveis: municípios na bacia ou,
// depois de abrir um município, setores/quadras da camada escolhida. Assim o
// resultado é reproduzível a partir do mesmo recorte que a pessoa está vendo.
function camadasVisiveis(){
  if (munAtual && setLayer) return setLayer.getLayers().filter(l=>l.feature?.geometry);
  return munLayer ? munLayer.getLayers().filter(l=>l.feature?.geometry) : [];
}
function nomeCamadaSelecao(){
  if (munAtual) return camada === "grade" ? "células da Grade IBGE" : "setores censitários";
  return "municípios";
}
function slugLocal(v){
  return String(v || "area").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^a-zA-Z0-9]+/g,"_").replace(/^_+|_+$/g,"").toLowerCase() || "area";
}
function popDaSelecao(p){
  const atual=INDS.find(i=>i.k===ind);
  if (!munAtual){
    if (atual?.svc || atual?.cat || atual?.municipalOnly) return valorMunicipalBruto(p,"pop");
    const b = valorBruto(p,{k:"pop"});
    return b === null ? null : b;
  }
  // A tabela e a seleção local incluem as unidades inteiras desenhadas, como
  // o indicador. na_bacia sinaliza o recorte; não apaga a população publicada.
  return valorMunicipalBruto(p,"pop");
}
function pontoNoRetangulo(pt,b){ return pt[0]>=b.getWest() && pt[0]<=b.getEast() && pt[1]>=b.getSouth() && pt[1]<=b.getNorth(); }
function pontoNoAnel(pt,ring){
  let dentro=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const xi=ring[i][0], yi=ring[i][1], xj=ring[j][0], yj=ring[j][1];
    const cruza=((yi>pt[1])!==(yj>pt[1])) && pt[0] < (xj-xi)*(pt[1]-yi)/(yj-yi||1e-12)+xi;
    if(cruza)dentro=!dentro;
  }
  return dentro;
}
function pontoNaGeometria(pt,g){
  if(!g)return false;
  if(g.type==="Polygon") return pontoNoAnel(pt,g.coordinates[0]||[]) && !(g.coordinates.slice(1).some(r=>pontoNoAnel(pt,r)));
  if(g.type==="MultiPolygon") return g.coordinates.some(p=>pontoNaGeometria(pt,{type:"Polygon",coordinates:p}));
  return false;
}
function orient(a,b,c){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
function caminhosGeometria(g){
  if(!g)return [];
  if(g.type==="Point")return [[g.coordinates]];
  if(g.type==="MultiPoint")return g.coordinates.map(c=>[c]);
  if(g.type==="LineString"||g.type==="MultiLineString")return g.type==="LineString"?[g.coordinates]:g.coordinates;
  if(g.type==="Polygon")return g.coordinates;
  if(g.type==="MultiPolygon")return g.coordinates.flatMap(p=>p);
  if(g.type==="GeometryCollection")return g.geometries.flatMap(caminhosGeometria);
  return [];
}
function geometriaCruzaRetangulo(feature,b){
  const g=feature?.geometry; if(!g)return false;
  const w=b.getWest(),e=b.getEast(),s=b.getSouth(),n=b.getNorth();
  const corners=[[w,s],[e,s],[e,n],[w,n]];
  if(g.type==="Point"||g.type==="MultiPoint") return caminhosGeometria(g).some(path=>pontoNoRetangulo(path[0],b));
  if(corners.some(pt=>pontoNaGeometria(pt,g)))return true;
  const rectEdges=corners.map((a,i)=>[a,corners[(i+1)%4]]);
  for(const path of caminhosGeometria(g)){
    for(const pt of path)if(pontoNoRetangulo(pt,b))return true;
    for(let i=1;i<path.length;i++){
      const a=path[i-1],bb=path[i];
      if(rectEdges.some(([c,d])=>{
        const o1=orient(a,bb,c),o2=orient(a,bb,d),o3=orient(c,d,a),o4=orient(c,d,bb), eps=1e-12;
        return ((o1>eps&&o2<-eps)||(o1<-eps&&o2>eps))&&((o3>eps&&o4<-eps)||(o3<-eps&&o4>eps));
      }))return true;
    }
  }
  return false;
}
function textoEscopoDados(){
  if (!munAtual){
    if (escopo === "bacia" && !INDS.find(i=>i.k===ind)?.svc && !INDS.find(i=>i.k===ind)?.cat && !INDS.find(i=>i.k===ind)?.municipalOnly)
      return "Escopo: somente setores com ponto representativo dentro da bacia; valores parciais aparecem com cobertura conhecida/total.";
    if (ehResiliencia()) return "Escopo: IRM V1 é municipal e tem cobertura parcial na fonte; sem dado não vira vermelho.";
    if (INDS.find(i=>i.k===ind)?.svc) return "Escopo: cadastro municipal de pontos IEDE; a ausência de ponto não prova ausência do serviço.";
    if (INDS.find(i=>i.k===ind)?.cat) return "Escopo: ICM é municipal; a faixa não é uma medição setorial.";
    if (INDS.find(i=>i.k===ind)?.municipalOnly) return "Escopo: agregado municipal IBGE/SIDRA; não é estimativa somente na bacia nem valor setorial.";
    return "Escopo: valores municipais representam o município inteiro; a população dentro da bacia aparece na ficha do município.";
  }
  if (Number(munAtual?.n_setores_bacia) === 0)
    return "Este município intersecta a bacia, mas não tem setor com ponto representativo dentro dela; os setores exibidos são municipais e não representam população na bacia.";
  if (camada === "grade") return `Escopo: ${GRADE_LABEL} do município aberto; população e domicílios vêm da Grade Estatística 2022. A resolução de cada célula aparece no identificador.`;
  if (ehResiliencia()) return "Escopo: IRM V1 é municipal; ao abrir um município, os setores apenas herdam a faixa municipal.";
  if (INDS.find(i=>i.k===ind)?.svc) return "Escopo: indicador municipal repetido apenas como contexto; não é uma medida do setor.";
  if (INDS.find(i=>i.k===ind)?.cat) return "Escopo: ICM é municipal; os setores apenas herdam a faixa do município.";
  if (INDS.find(i=>i.k===ind)?.municipalOnly) return "Escopo: agregado municipal IBGE/SIDRA; no drill-down ele aparece apenas como contexto do município aberto.";
  return "Escopo: setores censitários do município aberto; o recorte na bacia é marcado por na_bacia=1 e áreas fora dela ficam mais claras.";
}
function atualizaLegendaMini(){
  const el=document.getElementById("mapLegendMini");
  if(!el) return;
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  const modoTxt=unidadeIndicador(d);
  const camadaTxt=munAtual ? (camada === "grade" ? `Grade IBGE · ${munAtual.nome}` : `setores censitários · ${munAtual.nome}`) : "municípios da bacia";
  const aviso=d.municipalOnly ? "Dado municipal; não é valor do setor ou da grade." : d.svc ? "Taxa municipal; pontos cadastrados aparecem na camada de serviços." : d.cat ? "Índice municipal de capacidade; indicador de capacidade." : ehResiliencia() ? "Faixas municipais de resiliência." : "Maior valor = maior presença/quantidade; interpretação depende da exposição a ameaças.";
  let ramp="";
  if (ehResiliencia()){
    ramp=`<div class="mini-ramp" aria-hidden="true"><i style="background:${IRM_CORES.verde}"></i><i style="background:${IRM_CORES.amarelo}"></i><i style="background:${IRM_CORES.vermelho}"></i></div><div class="mini-scale"><span>maior resiliência</span><span>menor</span></div>`;
  } else if (d.cat){
    ramp=`<div class="mini-ramp" aria-hidden="true"><i style="background:${ICM_CORES.A}"></i><i style="background:${ICM_CORES.B}"></i><i style="background:${ICM_CORES.C}"></i><i style="background:${ICM_CORES.D}"></i></div><div class="mini-scale"><span>A · mais capacidade</span><span>D · menos</span></div>`;
  } else if (!d.municipalOnly){
    const vals=camadasVisiveis().map(l=>valor(l.feature?.properties)).filter(Number.isFinite);
    const brk=vals.length ? getBrk(vals) : null;
    const cortes=brk?.length ? `<div class="mini-cuts">cortes: ${brk.map(v=>escHTML(rotulo(v))).join(" · ")}</div>` : "";
    ramp=`<div class="mini-ramp" aria-hidden="true">${CORES.map(c=>`<i style="background:${c}"></i>`).join("")}</div><div class="mini-scale"><span>menor valor</span><span>maior valor</span></div>${cortes}`;
  }
  el.innerHTML=`<strong>${escHTML(rotuloMapaIndicador(d))}</strong><span>${escHTML(modoTxt)} · ${escHTML(camadaTxt)}</span>${ramp}<small>${escHTML(aviso)}</small>`;
  atualizaLegendaReferencias();
  atualizaContextoIndicador();
}
function atualizaLegendaReferencias(){
  const el=document.getElementById("referenceLegend");
  if(!el || !map) return;
  const itens=[];
  if(typeof estradasLayer!=="undefined" && estradasLayer && map.hasLayer(estradasLayer)) itens.push(`<div class="ref-key"><i class="ref-swatch road"></i>Estradas DAER/RS · janela visível</div>`);
  if(typeof openBuildingsLayer!=="undefined" && openBuildingsLayer && map.hasLayer(openBuildingsLayer)) itens.push(`<div class="ref-key"><i class="ref-swatch ob"></i>Open Buildings · células S2</div>`);
  if(typeof obitosLayer!=="undefined" && obitosLayer && map.hasLayer(obitosLayer)) itens.push(`<div class="ref-key"><i class="ref-swatch death"></i>Óbitos · pontos publicados</div>`);
  if(typeof svcLayers!=="undefined"){
    const ativos=Object.entries(svcLayers).filter(([,x])=>x && x!=="carregando" && map.hasLayer(x));
    if(ativos.length) itens.push(`<div class="ref-key"><i class="ref-swatch svc"></i>Serviços IEDE · ${ativos.length} camada(s) ativa(s)</div>`);
  }
  if(typeof perigoLayer!=="undefined" && perigoLayer && map.hasLayer(perigoLayer)) itens.push(`<div class="ref-key"><i class="ref-swatch sgb"></i>SGB · risco setorizado</div>`);
  if(!itens.length){el.hidden=true;el.innerHTML="";return;}
  el.hidden=false;
  el.innerHTML=`<strong>Camadas de referência ativas</strong>${itens.join("")}<small>As referências ficam separadas da escala temática.</small>`;
}
function propsVisiveisParaLeitura(){
  if (munAtual && setLayer) return setLayer.getLayers().map(l=>l.feature.properties);
  if (munData?.features) return munData.features.map(f=>f.properties);
  return [];
}
function atualizaEmptyState(){
  const el=document.getElementById("mapEmptyState");
  if(!el) return;
  const d=INDS.find(i=>i.k===ind);
  if (!d || !munData || d.cat || d.svc || ehResiliencia() || d.municipalOnly){
    el.hidden=true; el.textContent=""; return;
  }
  const props=propsVisiveisParaLeitura();
  if (!props.length){ el.hidden=true; el.textContent=""; return; }
  let positivos=0, conhecidos=0, zeros=0;
  props.forEach(p=>{
    const v=valor(p);
    if (!Number.isFinite(v)) return;
    conhecidos++;
    if (v>0) positivos++; else zeros++;
  });
  const cobertura=conhecidos/props.length;
  if (positivos===0 && conhecidos>0){
    el.hidden=false;
    el.innerHTML=munAtual
      ? `<b>Mapa quase vazio neste indicador</b>Neste município, as áreas com dado publicado estão em zero. Isso pode ser real ou cobertura esparsa — não trate cinza/zero como “sem vulnerabilidade”. Troque o indicador ou volte à bacia.`
      : `<b>Mapa quase vazio neste indicador</b>Todas as áreas com dado publicado estão em zero. Isso pode ser real (ex.: poucos registros) ou cobertura esparsa — não trate cinza/zero como “sem vulnerabilidade”. Tente outro indicador ou abra um município.`;
    return;
  }
  if (positivos>0 && positivos/Math.max(conhecidos,1) <= 0.08){
    el.hidden=false;
    el.innerHTML=`<b>Indicador esparso</b>Só ${quantidade(positivos,"áreas")} com dado têm valor positivo, de ${fmt(conhecidos)} áreas conhecidas. A cor destaca essas poucas áreas; o restante em zero ou sem publicação não significa ausência de risco social.`;
    return;
  }
  if (cobertura < 0.35){
    el.hidden=false;
    el.innerHTML=`<b>Cobertura limitada</b>Menos de ${fmt(Math.round(cobertura*100))}% das áreas têm valor publicado. Cinza = sem dado conhecido, não zero confirmado.`;
    return;
  }
  el.hidden=true; el.textContent="";
}
function atualizaLeituraMunicipio(){
  const card=document.getElementById("readingCard");
  const body=document.getElementById("readingBody");
  const next=document.getElementById("readingNext");
  const kicker=document.getElementById("readingKicker");
  if(!card||!body||!next) return;
  if(!munAtual){
    card.hidden=true; body.textContent=""; next.textContent=""; return;
  }
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  card.hidden=false;
  if(kicker) kicker.textContent=`Leitura · ${munAtual.nome}`;
  let leitura="";
  if (ehResiliencia()){
    const score=irmValor(munAtual);
    leitura=munAtual.irm_faixa
      ? `${munAtual.nome} está na faixa ${IRM_LABEL[munAtual.irm_faixa]||munAtual.irm_faixa}${score===null?"":` (${fmt(score)}/100)`} no IRM V1.`
      : `${munAtual.nome} não tem faixa IRM publicada nesta base.`;
  } else if (d.cat){
    leitura=munAtual.icm_faixa
      ? `${munAtual.nome} está na faixa ICM ${munAtual.icm_faixa}${munAtual.icm_pont!=null?` (${munAtual.icm_pont} pts)`:""}: ${ICM_LABEL[munAtual.icm_faixa]||"capacidade municipal"}.`
      : `${munAtual.nome} sem faixa ICM nesta base.`;
  } else if (d.svc){
    const pontos=valorBruto(munAtual,d);
    const pop=valorMunicipalBruto(munAtual,"pop");
    const taxa=pop>0 && pontos!==null ? pontos/pop*10000 : null;
    leitura=pontos===null
      ? `${munAtual.nome} sem ponto publicado neste cadastro IEDE (ausência ≠ inexistência do serviço).`
      : `${munAtual.nome}: ${quantidade(pontos,"pontos")} no cadastro${taxa===null?"":` · ${fmt(taxa)} /10 mil hab`}.`;
  } else if (d.municipalOnly){
    const v=valorBruto(munAtual,d);
    leitura=v===null
      ? `${d.nome} não foi publicado para ${munAtual.nome} (agregado municipal SIDRA/IBGE).`
      : `${munAtual.nome}: ${d.money?"R$ ":""}${fmt(v)}${d.un||""} no município inteiro — não é valor de setor nem só da bacia.`;
  } else {
    const v=valor(munAtual);
    const bruto=valorBruto(munAtual,d);
    if (bruto===null || !Number.isFinite(v)){
      leitura=`${d.nome} sem valor publicado para ${munAtual.nome} neste escopo.`;
    } else {
      const modoTxt=(modo==="pct" && d.pct) ? (d.base?"% dos domicílios ocupados":"% da população") : "valor absoluto";
      leitura=`Em ${munAtual.nome}, ${d.nome.toLowerCase()} = ${rotulo(v)} (${modoTxt}).`;
    }
  }
  body.textContent=leitura;
  const passos=[];
  if (camada!=="grade" && !GRADE_INDS.has(d.k) && !d.municipalOnly && !d.svc && !d.cat && !ehResiliencia())
    passos.push("explore os setores no mapa ou na tabela");
  if (GRADE_INDS.has(d.k) || d.k==="pop" || d.k==="dom")
    passos.push("compare com a Grade IBGE");
  if (!d.svc) passos.push("ative serviços IEDE se precisar de equipamentos próximos");
  passos.push("use imprimir/PDF ou downloads para levar o recorte");
  next.innerHTML=`<b>Próximo passo:</b> ${escHTML(passos.slice(0,2).join(" · "))}.`;
}
function atualizaStartHere(){
  const root=document.getElementById("startHere");
  if(!root) return;
  const d=INDS.find(i=>i.k===ind) || INDS[0] || {};
  const state=document.getElementById("startHereState");
  const note=document.getElementById("startHereNote");
  const detail1=document.getElementById("startStep1Detail");
  const detail2=document.getElementById("startStep2Detail");
  const detail3=document.getElementById("startStep3Detail");
  const links=[...root.querySelectorAll("[data-start-target]")];
  let etapa=1, texto="1 de 3 · escolha o município";
  if(munAtual && !setLayer){ etapa=2; texto="2 de 3 · confira o indicador"; }
  else if(munAtual && setLayer){ etapa=3; texto="3 de 3 · escolha a unidade"; }
  links.forEach((link,i)=>{
    const n=i+1, done=n<etapa || (n===2 && etapa===3);
    link.classList.toggle("is-current",n===etapa);
    link.classList.toggle("is-done",done);
    if(n===etapa) link.setAttribute("aria-current","step"); else link.removeAttribute("aria-current");
  });
  if(state) state.textContent=texto;
  if(detail1) detail1.textContent=munAtual ? `${munAtual.nome} selecionado` : "busque ou clique no mapa";
  if(detail2) detail2.textContent=d.nome || "indicador atual";
  if(detail3) detail3.textContent=munAtual ? (camada === "grade" ? "Grade IBGE ativa" : "setor censitário ativo") : "setor ou Grade IBGE após município";
  if(note){
    const visao=munAtual
      ? (camada === "grade" ? `${GRADE_LABEL} de ${munAtual.nome}` : `setores censitários de ${munAtual.nome}`)
      : "municípios da bacia";
    note.innerHTML=`<b>Visão atual:</b> ${escHTML(visao)} · indicador <b>${escHTML(d.nome || "selecionado")}</b>. ${munAtual ? "Clique em uma forma do mapa para abrir a ficha." : "Clique em uma área ou use a busca para começar."}`;
  }
}
function sincronizaApoiosMapa(){
  atualizaLegendaMini();
  atualizaEmptyState();
  atualizaLeituraMunicipio();
  atualizaStartHere();
  atualizaDownloadVistaMeta();
}
function aplicaPaletaDaltonismo(liga){
  CORES = liga ? CORES_DALTONISMO.slice() : CORES_PADRAO.slice();
  document.body.classList.toggle("colorblind-mode", !!liga);
  const btn=document.getElementById("colorblindToggle");
  if(btn){ btn.setAttribute("aria-pressed", liga?"true":"false"); }
  try{ localStorage.setItem(COLORBLIND_KEY, liga?"1":"0"); }catch(_){}
  document.querySelectorAll(".expl-ramp span").forEach((el,i)=>{ if(CORES[i]) el.style.background=CORES[i]; });
  if (munLayer || setLayer) repinta();
  else sincronizaApoiosMapa();
}
function normalizaBusca(s){
  return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
}
function filtraOpcoesMunicipio(){
  const sel=document.getElementById("busca");
  const inp=document.getElementById("buscaTexto");
  if(!sel||!inp) return;
  const q=normalizaBusca(inp.value);
  let visiveis=0;
  [...sel.options].forEach(o=>{
    if(!o.value){ o.hidden=false; return; }
    const ok=!q || normalizaBusca(o.textContent).includes(q);
    o.hidden=!ok;
    if(ok) visiveis++;
  });
  const ajuda=document.getElementById("municipioAjuda");
  if(ajuda && q) ajuda.textContent=visiveis ? `${visiveis} município(s) na lista filtrada. Escolha um ou limpe a busca.` : "Nenhum município com esse nome. Tente outro trecho.";
  else if(ajuda && !q) ajuda.textContent="Digite para filtrar a lista, escolha o município ou clique no mapa. Depois abra setores censitários ou a Grade IBGE.";
}
function fechaWelcome(gravar){
  const dlg=document.getElementById("welcomeDialog");
  if(dlg?.open) dlg.close();
  if(gravar){ try{ localStorage.setItem(WELCOME_KEY,"1"); }catch(_){} }
}
function prendeFocoWelcome(event){
  if(event.key !== "Tab") return;
  const dlg=event.currentTarget;
  const focaveis=[...dlg.querySelectorAll("button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")].filter(el=>!el.hidden && el.offsetParent!==null);
  if(!focaveis.length) return;
  const primeiro=focaveis[0], ultimo=focaveis[focaveis.length-1];
  if(event.shiftKey && document.activeElement===primeiro){ event.preventDefault(); ultimo.focus(); }
  else if(!event.shiftKey && document.activeElement===ultimo){ event.preventDefault(); primeiro.focus(); }
}
function abreWelcome(forcar){
  const dlg=document.getElementById("welcomeDialog");
  if(!dlg || typeof dlg.showModal!=="function") return;
  if(!forcar){
    try{ if(localStorage.getItem(WELCOME_KEY)==="1") return; }catch(_){}
  }
  if(!dlg.open) dlg.showModal();
}
function initUxApoios(){
  try{ if(localStorage.getItem(COLORBLIND_KEY)==="1") aplicaPaletaDaltonismo(true); }catch(_){}
  document.getElementById("colorblindToggle")?.addEventListener("click",()=>{
    const liga=document.getElementById("colorblindToggle")?.getAttribute("aria-pressed")!=="true";
    aplicaPaletaDaltonismo(liga);
  });
  document.getElementById("reabrirAjuda")?.addEventListener("click",()=>abreWelcome(true));
  document.getElementById("welcomeOk")?.addEventListener("click",()=>fechaWelcome(true));
  document.getElementById("welcomeSkip")?.addEventListener("click",()=>fechaWelcome(true));
  document.getElementById("welcomeDialog")?.addEventListener("keydown",prendeFocoWelcome);
  document.getElementById("buscaTexto")?.addEventListener("input",filtraOpcoesMunicipio);
  document.querySelectorAll("[data-start-target]").forEach(link=>{
    link.addEventListener("click",event=>{
      event.preventDefault();
      const alvo=document.getElementById(link.dataset.startTarget);
      if(!alvo) return;
      alvo.scrollIntoView({block:"center",behavior:"smooth"});
      const focavel=alvo.matches?.("button,input,select,textarea,[tabindex]:not([tabindex='-1'])")
        ? alvo : alvo.querySelector?.("button,input,select,textarea,[tabindex]:not([tabindex='-1'])");
      requestAnimationFrame(()=>focavel?.focus?.({preventScroll:true}));
    });
  });
  atualizaStartHere();
  // Atraso curto: deixa o mapa montar antes do diálogo.
  setTimeout(()=>abreWelcome(false), 600);
}
function atualizaEscopoDados(){
  const el=document.getElementById("escopoDados"); if(el)el.textContent=textoEscopoDados();
  const heading=document.getElementById("totalHeading");
  if(heading) heading.textContent=munAtual
    ? (Number(munAtual.n_setores_bacia) === 0 ? "Resumo municipal · sem setor representativo na bacia" : (camada === "grade" ? "Resumo da grade do município aberto" : "Resumo do município aberto"))
    : "Total no escopo escolhido";
  const ajuda=document.getElementById("escopoAjuda");
  const d=INDS.find(i=>i.k===ind);
  if(ajuda) ajuda.textContent = munAtual ? "Abra a bacia novamente para alternar o escopo; o drill-down mostra setores/grade do município." :
    (d?.svc||d?.cat||d?.municipalOnly ? "Este indicador é municipal; o escopo ‘somente na bacia’ não altera o agregado publicado." : escopo === "bacia" ? "Indicadores sociais são somados aos setores dentro da bacia; valores sem publicação ficam neutros e a cobertura aparece no resumo." : "Municípios de borda aparecem por inteiro; use ‘somente na bacia’ para o recorte setorial auditável.");
  document.querySelectorAll("#escopos button").forEach(b=>{
    const indisponivel=!!munAtual || !!d?.svc || !!d?.cat || !!d?.municipalOnly;
    const visual=indisponivel ? "municipio" : escopo;
    const ativo=b.dataset.s===visual;
    b.classList.toggle("on",ativo); b.setAttribute("aria-pressed",ativo?"true":"false");
    b.disabled=indisponivel && b.dataset.s==="bacia";
    b.title=b.disabled ? (munAtual ? "O drill-down usa a camada local do município" : "Indicador municipal sem recorte na bacia") : "";
  });
  sincronizaApoiosMapa();
}
function propsDaSelecao(){
  return selectionLayers.map(l=>l.feature.properties || {});
}
function resumoSelecao(){
  const props = propsDaSelecao();
  const d = INDS.find(i=>i.k===ind) || INDS[0];
  const popValores = props.map(popDaSelecao);
  const popParcial = popValores.some(v=>v===null);
  const pop = popValores.reduce((s,v)=>s+(Number.isFinite(v)?v:0),0);
  const popLabel = popParcial ? (pop>0 ? `${fmt(pop)} (parcial)` : "não estimada") : fmt(pop);
  const valoresIndicador = props.map(p=>valorBruto(p,d));
  const indicadorParcial = valoresIndicador.some(v=>v===null);
  const indicadorConhecido = valoresIndicador.some(v=>v!==null);
  const soma = valoresIndicador.reduce((s,v)=>s+(v===null?0:v),0);
  let detalhe = "";
  let detalheTexto = "";
  if (d.municipalOnly){
    const fontes = munAtual ? [munAtual] : props;
    const conhecidos = fontes.map(p=>valorBruto(p,d)).filter(v=>v !== null);
    if (conhecidos.length){
      if (d.un === "%"){
        const media = conhecidos.reduce((s,v)=>s+v,0)/conhecidos.length;
        detalhe = `${fmt(media)}% <small>média municipal · cobertura ${fmt(conhecidos.length)} de ${fmt(fontes.length)}</small>`;
        detalheTexto = `${fmt(media)}% média municipal · cobertura ${fmt(conhecidos.length)} de ${fmt(fontes.length)}`;
      } else {
        const totalMunicipal = conhecidos.reduce((s,v)=>s+v,0);
        detalhe = `${fmt(totalMunicipal)} <small>soma dos municípios inteiros · cobertura ${fmt(conhecidos.length)} de ${fmt(fontes.length)}</small>`;
        detalheTexto = `${fmt(totalMunicipal)} soma dos municípios inteiros · cobertura ${fmt(conhecidos.length)} de ${fmt(fontes.length)}`;
      }
    } else { detalhe = "<small>não estimado</small>"; detalheTexto = "não estimado"; }
  } else if (d.k === "resiliencia"){
    const fontesResiliencia = munAtual ? [munAtual] : props;
    const faixas=[...new Set(fontesResiliencia.map(p=>p.irm_faixa ?? p.mun_irm_faixa).filter(Boolean))];
    const scores=fontesResiliencia.map(irmValor).filter(Number.isFinite);
    if(faixas.length){
      const media=scores.length?scores.reduce((s,v)=>s+v,0)/scores.length:null;
      detalhe=`${faixas.join(", ")} <small>faixa(s) IRM${media===null?"":` · ${fmt(media)}/100 média`}</small>`;
      detalheTexto=`${faixas.join(", ")} faixa(s) IRM${media===null?"":` · ${fmt(media)}/100 média`}`;
    } else { detalhe="<small>sem dado publicado</small>"; detalheTexto="sem dado publicado"; }
  } else if (d.cat){
    const fontesIcm = munAtual ? [munAtual] : props;
    const faixas=[...new Set(fontesIcm.map(p=>p.icm_faixa ?? p.mun_icm_faixa).filter(Boolean))];
    const pontos=fontesIcm.map(p=>p.icm_pont ?? p.mun_icm_pontos).filter(v=>v!==null&&v!==undefined&&Number.isFinite(Number(v)));
    if (faixas.length){
      detalhe = `${faixas.join(", ")} <small>faixa(s) ICM${pontos.length ? ` · ${fmt(pontos.reduce((s,v)=>s+Number(v),0)/pontos.length)} pts média` : ""}</small>`;
      detalheTexto = `${faixas.join(", ")} faixa(s) ICM${pontos.length ? ` · ${fmt(pontos.reduce((s,v)=>s+Number(v),0)/pontos.length)} pts média` : ""}`;
    } else {
      detalhe = "<small>não estimado</small>";
      detalheTexto = "não estimado";
    }
  } else if (d.money){
    let num=0, den=0;
    props.forEach(p=>{const w=valorBruto(p,{k:"n_resp"}), r=valorBruto(p,d); if(w>0&&r!==null){num+=r*w;den+=w;}});
    if (den>0){ detalhe = `R$ ${fmt(num/den)} <small>média do responsável</small>`; detalheTexto=`R$ ${fmt(num/den)} média do responsável`; }
  } else if (d.base){
    const base=props.reduce((s,p)=>{const v=valorBruto(p,{k:d.base});return s+(v===null?0:v)},0);
    if(base>0){ detalhe = `${fmt(soma/base*100)}% <small>${escHTML(d.nome.toLowerCase())} · ${fmt(soma)} de ${fmt(base)}</small>`; detalheTexto=`${fmt(soma/base*100)}% · ${fmt(soma)} de ${fmt(base)}`; }
  } else if (d.svc){
    const fontes = munAtual ? [munAtual] : props;
    const publicados = fontes.map(p=>valorMunicipalBruto(p,d.k)).filter(v=>v!==null);
    const pontos = publicados.reduce((s,v)=>s+Number(v),0);
    const cobertura = `cobertura ${fmt(publicados.length)} de ${fmt(fontes.length)} municípios`;
    const contexto = munAtual ? " · município inteiro (contexto)" : "";
    const numero = publicados.length ? quantidade(pontos,"pontos") : "sem ponto publicado";
    detalhe = `${numero} <small>no cadastro IEDE · ${cobertura}${contexto}</small>`;
    detalheTexto = `${numero} no cadastro IEDE · ${cobertura}${contexto}`;
  } else if (d.k !== "dens"){
    if (!indicadorConhecido){
      detalhe = "<small>não estimado</small>"; detalheTexto = "não estimado";
    } else {
      detalhe = d.un === "%" ? `${fmt(soma)}%` : quantidade(soma,d.un);
      detalheTexto = d.un === "%" ? `${fmt(soma)}%` : quantidade(soma,d.un);
      if (indicadorParcial){ detalhe += ` <small>(cobertura parcial)</small>`; detalheTexto += " (cobertura parcial)"; }
      if (d.pct && pop>0){ detalhe += ` <small>(${fmt(soma/pop*100)}% da população)</small>`; detalheTexto += ` (${fmt(soma/pop*100)}% da população)`; }
    }
  }
  return {count:props.length, pop, popLabel, popParcial, detalhe, detalheTexto, nome:nomeCamadaSelecao(), indicador:d.nome};
}
function dadosDaSelecao(){
  if (!selectionLayers.length) return null;
  const ctx = munAtual ? contextoMunicipioAtual() : {};
  const features = selectionLayers.map(l=>({
    type:"Feature", geometry:l.feature.geometry,
    properties:{...(l.feature.properties||{}), ...ctx}
  }));
  return {features, prefixo:`selecao_${slugLocal(munAtual ? munAtual.nome : "municipios")}_${slugLocal(ind)}`};
}
function aplicaDestaqueSelecao(){
  if (!selectionLayers.length) return;
  const escolhidos = new Set(selectionLayers);
  camadasVisiveis().forEach(l=>{
    if (escolhidos.has(l)) l.setStyle({color:"#0c2a22", weight:3, dashArray:"6 4"});
  });
  atualizaEscopoDados();
}
function escopoComparacao(){
  if (munAtual) return camada === "grade" ? `${GRADE_LABEL} de ${munAtual.nome}` : `setores de ${munAtual.nome}`;
  const d=INDS.find(i=>i.k===ind);
  return escopoEfetivo(d) === "bacia" ? "municípios intersectantes · estimativa somente na bacia" : "municípios intersectantes · valor municipal inteiro";
}
function linhaComparacao(layer, pos){
  const p=layer.feature?.properties || {};
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  const src=(d.cat || d.municipalOnly || d.k === "resiliencia") && munAtual ? munAtual : p;
  const suprimido=!d.cat && estaSuprimido(p,d);
  const parcial=!d.cat && temSigilo(p,d);
  let numeric=null, display="—";
  if(d.k === "resiliencia"){
    numeric=irmValor(src);
    const faixa=src.irm_faixa ?? src.mun_irm_faixa;
    display=faixa ? `${faixa}${numeric===null?"":" · "+fmt(numeric)+"/100"}` : "sem dado publicado";
  }else if(d.cat){
    const faixa=icmFaixa(src), pontos=icmPontos(src);
    numeric=pontos==null ? null : +pontos;
    display=faixa ? `${faixa}${pontos!=null ? " · "+fmt(pontos)+" pts" : ""}` : "—";
  }else if(!suprimido){
    const calculado=valor(p);
    numeric=Number.isFinite(calculado) ? calculado : null;
    display=numeric===null ? (d.svc && valorBruto(p,d)===null ? "sem ponto publicado" : "—") : rotulo(numeric);
  }
  if (d.municipalOnly && munAtual && numeric !== null) display += " · município inteiro (contexto)";
  const nome=p.nome || (camada === "grade" ? `Célula ${rotuloGrade(p)}` : `Setor ${p.setor || "—"}`);
  const codigo=p.nome ? (p.cod_mun || "—") : (p.setor || p.id_grade || p.id_grade_previne || "—");
  return {layer, p, nome, codigo, numeric, display, pop:popDaSelecao(p), parcial, suprimido, selecionado:selectionLayers.includes(layer)};
}
let comparacaoPagina=1;
let impressaoTabela=false;
const COMPARACAO_TAMANHO=50;
function normalizaBusca(v){
  return String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}
function linhasComparacaoFiltradas(){
  const busca=normalizaBusca((document.getElementById("comparacaoBusca")?.value || "").trim());
  const somente=!!document.getElementById("comparacaoSomenteSelecao")?.checked;
  const ordem=document.getElementById("comparacaoOrdem")?.value || "desc";
  let rows=camadasVisiveis().map((l,i)=>linhaComparacao(l,i));
  if(somente) rows=rows.filter(r=>r.selecionado);
   if(busca) rows=rows.filter(r=>normalizaBusca(`${r.nome} ${r.codigo}`).includes(busca));
  rows.sort((a,b)=>{
    if(ordem==="nome") return a.nome.localeCompare(b.nome,"pt");
    if(a.numeric==null && b.numeric!=null)return 1;
    if(a.numeric!=null && b.numeric==null)return -1;
    if(a.numeric==null && b.numeric==null)return a.nome.localeCompare(b.nome,"pt");
    const delta=ordem==="asc" ? a.numeric-b.numeric : b.numeric-a.numeric;
    return delta || a.nome.localeCompare(b.nome,"pt");
  });
  return rows;
}
function alternaSelecaoTabela(layer, trigger){
  if(!layer)return;
  const i=selectionLayers.indexOf(layer);
  if(i>=0)selectionLayers.splice(i,1); else selectionLayers.push(layer);
  repinta();
  aplicaDestaqueSelecao();
  atualizaPainelSelecao();
  sincronizaURL();
  informa(selectionLayers.length ? `${fmt(selectionLayers.length)} ${nomeCamadaSelecao()} selecionado(s).` : "Seleção vazia.");
  requestAnimationFrame(()=>{
    const rows=linhasComparacaoFiltradas();
    const idx=rows.findIndex(r=>r.layer===layer);
    const next=idx>=0 ? document.querySelector(`input.comparacao-check[data-row="${idx}"]`) : null;
    (next || document.getElementById("comparacaoSomenteSelecao") || document.getElementById("comparacaoBusca") || trigger)?.focus?.({preventScroll:true});
  });
}
function unidadeTabela(d){
  if (!d) return "Valor";
  if (d.cat) return "Faixa / pontos";
  if (d.money) return "R$/mês";
  if (modo === "pct" && d.pct) return d.base ? "% domicílios ocupados" : "% população";
  if (d.svc) return "Pontos/10 mil hab.";
  if (d.un) return String(d.un).trim();
  return "Valor absoluto";
}
function atualizaAcaoSelecaoPagina(visiveis){
  const btn=document.getElementById("comparacaoSelecionarPagina");
  if(!btn) return;
  const todos=visiveis.length>0 && visiveis.every(r=>selectionLayers.includes(r.layer));
  btn.disabled=!visiveis.length;
  btn.textContent=todos ? "desmarcar página" : "selecionar página";
  btn.setAttribute("aria-pressed",todos ? "true" : "false");
  btn.title=todos ? "Remover da seleção os registros desta página" : "Adicionar à seleção os registros desta página";
}
function atualizaTabelaComparacao(){
  const body=document.getElementById("comparacaoBody");
  if(!body)return;
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  const total=camadasVisiveis().length;
  const checkbox=document.getElementById("comparacaoSomenteSelecao");
  if(checkbox){
    checkbox.disabled=!selectionLayers.length;
    if(checkbox.disabled)checkbox.checked=false;
  }
  const rows=linhasComparacaoFiltradas();
  const paginas=Math.max(1,Math.ceil(rows.length/COMPARACAO_TAMANHO));
  comparacaoPagina=Math.min(Math.max(1,comparacaoPagina),paginas);
  const inicio=impressaoTabela ? 0 : (comparacaoPagina-1)*COMPARACAO_TAMANHO;
  const visiveis=impressaoTabela ? rows : rows.slice(inicio,inicio+COMPARACAO_TAMANHO);
  atualizaAcaoSelecaoPagina(visiveis);
  const col=document.getElementById("comparacaoColValor");
  if(col)col.textContent=unidadeTabela(d);
  const popCol=document.getElementById("comparacaoColPop");
  if(popCol)popCol.textContent=munAtual ? (camada==="grade" ? "Pop. da célula" : "Pop. do setor") : (escopoEfetivo(d)==="bacia" ? "Pop. na bacia" : "Pop. municipal");
  const sub=document.getElementById("comparacaoSub");
  if(sub)sub.textContent=`${d.nome} · ${escopoComparacao()} · ${unidadeIndicador(d)}.`;
  const meta=document.getElementById("comparacaoMeta");
  if(meta)meta.textContent=`mostrando ${fmt(visiveis.length)} de ${fmt(rows.length)} registros encontrados`+(selectionLayers.length ? ` · ${fmt(selectionLayers.length)} na seleção` : "")+(rows.length>COMPARACAO_TAMANHO ? ` · página ${comparacaoPagina}/${paginas}` : "");
  if(impressaoTabela && meta) meta.textContent=`mostrando ${fmt(visiveis.length)} de ${fmt(rows.length)} registros filtrados para impressão`;
  const note=document.getElementById("comparacaoTableNote");
  if(note){
    const contextoMunicipal=d.municipalOnly && munAtual ? "O valor municipal é repetido como contexto em cada setor/célula; não é uma medição local. " : "";
    note.textContent=contextoMunicipal+(camada==="grade" ? "Grade: somente população e domicílios estão publicados nessa unidade; serviços, entorno, renda, PcD/TEA, ICM e IRM ficam na visão municipal/setorial. Exibindo os 50 primeiros por página; use os controles para percorrer. Use Tab até a caixa de seleção para incluir/remover um local. † = cobertura parcial; — = não publicado/unknown." : "Use Tab até a caixa de seleção para incluir/remover um local; o nome abre a ficha no mapa. † = cobertura parcial; — = não publicado/unknown.");
  }
  const pager=document.getElementById("comparacaoPaginacao"), prev=document.getElementById("comparacaoAnterior"), next=document.getElementById("comparacaoProxima"), pageText=document.getElementById("comparacaoPaginaTexto");
  if(pager){pager.hidden=rows.length<=COMPARACAO_TAMANHO; if(prev)prev.disabled=comparacaoPagina<=1; if(next)next.disabled=comparacaoPagina>=paginas; if(pageText)pageText.textContent=`página ${comparacaoPagina} de ${paginas}`;}
  if(impressaoTabela && pager) pager.hidden=true;
  if(!rows.length){body.innerHTML=`<tr><td colspan="7" style="color:var(--muted)">Nenhum registro corresponde ao filtro.</td></tr>`;return;}
  body.innerHTML=visiveis.map((r,i)=>{
    const idx=inicio+i;
    const cov=coberturaCampo(r.p,d);
    const mark=(r.parcial || cov?.parcial) ? ` <span class="partial-mark" title="Cobertura ${cov ? `${fmt(cov.n)} de ${fmt(cov.total)}` : "parcial"}; soma conhecida pode ser incompleta">†</span>` : "";
    const check=`<input class="comparacao-check" type="checkbox" data-row="${idx}" ${r.selecionado?"checked":""} aria-label="Selecionar ${escHTML(r.nome)}">`;
     return `<tr><td class="rank">${idx+1}</td><th scope="row" class="nome"><button class="comparacao-link" type="button" data-open-row="${idx}" aria-label="Abrir ficha de ${escHTML(r.nome)}">${escHTML(r.nome)}</button>${mark}</th><td>${escHTML(r.codigo)}</td><td>${escHTML(r.display)}</td><td>${r.pop==null?"—":fmt(r.pop)}</td><td class="${r.selecionado?"sel":""}">${check}</td><td class="acoes"><button class="comparacao-link" type="button" data-open-row="${idx}" aria-label="Abrir ficha de ${escHTML(r.nome)}">abrir</button></td></tr>`;
  }).join("");
   body.querySelectorAll("button[data-open-row]").forEach(btn=>{
     btn.onclick=()=>{
       const row=rows[+btn.dataset.openRow];
       if(row?.layer?.openPopup){
         row.layer.__previnePopupA11yTrigger = btn;
         row.layer.openPopup();
       }
     };
   });
  body.querySelectorAll("input.comparacao-check[data-row]").forEach(input=>{
    input.onchange=()=>alternaSelecaoTabela(rows[+input.dataset.row]?.layer, input);
  });
}
function baixarTabelaComparacao(){
  const rows=linhasComparacaoFiltradas();
  if(!rows.length){informa("Nenhum registro para baixar na tabela.");return;}
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  const statusEscopo=escopoEfetivo(d), fonte=fonteIndicador(d), dataReferencia=dataReferenciaIndicador(d);
  const saida=rows.map((r,i)=>{
    // No drill-down, os indicadores municipalOnly aparecem nos setores como
    // contexto do município aberto; o status deve usar a mesma fonte.
    const statusRef = d.municipalOnly && munAtual ? munAtual : r.p;
    const st = statusDadoTriagem(statusRef);
    const status = d.municipalOnly ? st : ((!munAtual && st) || (r.suprimido?"sem_dado_publicado":r.parcial?"cobertura_parcial":"publicado"));
    const completude = d.municipalOnly ? (st === "publicado" ? "publicado" : "não publicado") : (r.suprimido?"não publicado":r.parcial?"parcial":"publicado");
    return {ordem:i+1,nome:r.nome,codigo:r.codigo,indicador:d.nome,valor:r.display,valor_numerico:r.numeric,populacao:r.pop,status_dado:status,completude,n_validos:r.p?.[`${campoEscopo(d)}_n_validos`] ?? "",n_total:r.p?.[`${campoEscopo(d)}_n_total`] ?? "",escopo:statusEscopo,unidade:unidadeIndicador(d),fonte,data_referencia:dataReferencia,selecionado:r.selecionado?"sim":"não"};
  });
  const cols=["ordem","nome","codigo","indicador","valor","valor_numerico","populacao","status_dado","completude","n_validos","n_total","escopo","unidade","fonte","data_referencia","selecionado"];
  const csv=[cols.map(csvCampo).join(";")].concat(saida.map(r=>cols.map(c=>csvCampo(r[c])).join(";"))).join("\r\n");
  baixarBlob(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}),`tabela_${slugLocal(escopoComparacao())}_${slugLocal(ind)}.csv`);
  informa(`${fmt(saida.length)} registros da tabela exportados em CSV.`);
}
document.getElementById("comparacaoBusca").oninput=()=>{comparacaoPagina=1;atualizaTabelaComparacao();};
document.getElementById("comparacaoOrdem").onchange=()=>{comparacaoPagina=1;atualizaTabelaComparacao();};
document.getElementById("comparacaoSomenteSelecao").onchange=()=>{comparacaoPagina=1;atualizaTabelaComparacao();};
document.getElementById("comparacaoLimparFiltro").onclick=()=>{
  const busca=document.getElementById("comparacaoBusca");
  if(!busca?.value) return;
  busca.value=""; comparacaoPagina=1; atualizaTabelaComparacao(); busca.focus();
  informa("Filtro da tabela limpo.");
};
document.getElementById("comparacaoSelecionarPagina").onclick=()=>{
  const rows=linhasComparacaoFiltradas();
  const paginas=Math.max(1,Math.ceil(rows.length/COMPARACAO_TAMANHO));
  const pagina=Math.min(Math.max(1,comparacaoPagina),paginas);
  const visiveis=impressaoTabela ? rows : rows.slice((pagina-1)*COMPARACAO_TAMANHO,pagina*COMPARACAO_TAMANHO);
  if(!visiveis.length){ informa("Não há registros visíveis para selecionar."); return; }
  const ids=new Set(visiveis.map(r=>r.layer));
  const todos=visiveis.every(r=>selectionLayers.includes(r.layer));
  selectionLayers=todos ? selectionLayers.filter(layer=>!ids.has(layer)) : [...selectionLayers,...visiveis.filter(r=>!selectionLayers.includes(r.layer)).map(r=>r.layer)];
  repinta(); aplicaDestaqueSelecao(); atualizaPainelSelecao(); sincronizaURL();
  informa(todos ? `${fmt(visiveis.length)} registros removidos da seleção.` : `${fmt(visiveis.length)} registros adicionados à seleção.`);
};
document.getElementById("comparacaoAnterior").onclick=()=>{comparacaoPagina--;atualizaTabelaComparacao();};
document.getElementById("comparacaoProxima").onclick=()=>{comparacaoPagina++;atualizaTabelaComparacao();};
document.getElementById("comparacaoBaixar").onclick=baixarTabelaComparacao;
function atualizaPainelSelecao(){
  const panel=document.getElementById("selectionPanel"), summary=document.getElementById("selectionSummary");
  const has=selectionLayers.length>0;
  panel.hidden=!has;
  ["baixarSelecao","baixarSelecaoGeo","baixarFicha"].forEach(id=>{const b=document.getElementById(id); if(b)b.disabled=!has;});
  const printSel=document.querySelector('input[name="printMode"][value="map-selection"]');
  if(printSel)printSel.disabled=!has;
  document.getElementById("limparSelecao").disabled=!has && !selectionRect;
  if(!has){summary.textContent="";atualizaTabelaComparacao();return;}
  const r=resumoSelecao();
   summary.innerHTML=`<b>${fmt(r.count)}</b> ${r.nome} selecionado(s) · <b>${escHTML(r.popLabel)}</b> habitantes`+
    (r.detalhe ? `<br><small>${escHTML(r.indicador)}:</small> ${r.detalhe}` : "")+
    (munAtual ? "<br><small>População das unidades inteiras selecionadas, inclusive as que ficam fora da bacia.</small>" : "");
  atualizaTabelaComparacao();
}
function limpaSelecao(){
  selectionStart=null;
  selectionLayers=[];
  if(selectionRect && map){map.removeLayer(selectionRect);selectionRect=null;}
  selectionMode=false;
  document.getElementById("map")?.classList.remove("selection-mode");
  const b=document.getElementById("selecionarArea");
  if(b){b.classList.remove("on");b.setAttribute("aria-pressed","false");b.textContent="▣ selecionar área";}
  if (munLayer || setLayer) repinta();
  atualizaPainelSelecao();
  atualizaEscolhaZoom?.();
  sincronizaURL();
}
function atualizaBotaoSelecao(){
  const b=document.getElementById("selecionarArea");
  if(!b)return;
  b.classList.toggle("on",selectionMode);
  b.setAttribute("aria-pressed", selectionMode ? "true" : "false");
  b.textContent=selectionMode ? "clique nos dois cantos (Esc)" : "▣ selecionar área";
}
function alternaSelecao(){
  if(!camadasVisiveis().length){informa("Aguarde o carregamento do mapa para selecionar uma área.");return;}
  selectionMode=!selectionMode;
  selectionStart=null;
  if(selectionMode && selectionRect && map){map.removeLayer(selectionRect);selectionRect=null;}
  document.getElementById("map")?.classList.toggle("selection-mode",selectionMode);
  atualizaBotaoSelecao();
  atualizaEscolhaZoom?.();
  if(selectionMode) informa("Clique em um canto da área e depois no canto oposto. Esc cancela o desenho.");
  else informa(selectionLayers.length ? "Seleção mantida." : "Seleção desativada.");
}
function concluiSelecao(){
  if(!selectionRect)return;
  const bounds=selectionRect.getBounds();
  const novos=camadasVisiveis().filter(l=>geometriaCruzaRetangulo(l.feature,bounds));
  // repinta sem o destaque antigo antes de aplicar o novo conjunto.
  selectionLayers=[];
  repinta();
  selectionLayers=novos;
  selectionMode=false; selectionStart=null;
  document.getElementById("map")?.classList.remove("selection-mode");
  atualizaBotaoSelecao();
  atualizaEscolhaZoom?.();
  aplicaDestaqueSelecao();
  atualizaPainelSelecao();
  sincronizaURL();
  informa(novos.length ? `${fmt(novos.length)} ${nomeCamadaSelecao()} selecionado(s).` : "Nenhum elemento foi alcançado pelo retângulo.");
}
function restauraSelecaoURL(){
  const raw=PARAMS.get("selecao");
  if(!raw || !munLayer)return;
  const n=raw.split(",").map(Number);
  if(n.length!==4 || n.some(v=>!isFinite(v)))return;
  const bounds=L.latLngBounds([Math.min(n[0],n[2]),Math.min(n[1],n[3])],[Math.max(n[0],n[2]),Math.max(n[1],n[3])]);
  selectionRect=L.rectangle(bounds,{className:"selection-rect",interactive:false}).addTo(map);
  selectionLayers=camadasVisiveis().filter(l=>geometriaCruzaRetangulo(l.feature,bounds));
  aplicaDestaqueSelecao();
  atualizaPainelSelecao();
}
function fichaSelecao(){
  const vista=dadosDaSelecao(); if(!vista)return;
  const r=resumoSelecao();
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  const props=vista.features.map(f=>f.properties||{});
  const campos=munAtual
    ? [(camada === "grade" ? "id_grade" : "setor"),"cod_mun","pop",ind]
    : ["nome","cod_mun","pop","pop_bacia",ind];
  const titulo=`Ficha da seleção · ${r.nome}`;
  const campoRotulo={nome:"Local",setor:"Setor censitário",id_grade:"Célula da Grade IBGE",cod_mun:"Código IBGE",pop:"População local",pop_bacia:"População na bacia"};
  campoRotulo[ind]=d.nome;
  const cab=campos.map(c=>`<th scope="col">${escHTML(campoRotulo[c]||c)}</th>`).join("");
  const fichaValor=(p,c)=>{
     const contexto = munAtual && (d.cat || d.k === "resiliencia") ? munAtual : p;
     if(c===ind && d.k === "resiliencia"){
       const faixa=contexto.irm_faixa ?? contexto.mun_irm_faixa;
       return faixa ? `${IRM_LABEL[faixa]||faixa}${irmValor(contexto)==null ? "" : ` · ${fmt(irmValor(contexto))}/100`}` : "sem dado publicado";
     }
     if(c===ind && d.cat){
       const faixa=contexto.icm_faixa ?? contexto.mun_icm_faixa;
       const pontos=contexto.icm_pont ?? contexto.mun_icm_pontos;
       return faixa ? `${faixa}${pontos!=null ? ` · ${fmt(pontos)} pts` : ""}` : "—";
     }
    if(c===ind && d.svc){
      const tipo=ind.replace(/^svc_/i,"");
      const v=p[ind] ?? p[`mun_${tipo}_iede`];
      return v===null || v===undefined || v==="" ? "sem ponto publicado" : v;
    }
    if(c===ind && d.municipalOnly){
      const src=munAtual || p;
      return src?.[ind]===null || src?.[ind]===undefined || src?.[ind]==="" ? "não publicado" : src[ind];
    }
    if(c==="pop_bacia" && Number(p.n_setores_bacia)===0) return "não estimada";
    return p?.[c] ?? "—";
  };
  const trs=vista.features.map(f=>`<tr>${campos.map((c,i)=>`${i===0?`<th scope="row">`:`<td>`}${escHTML(fichaValor(f.properties||{},c))}${i===0?`</th>`:`</td>`}`).join("")}</tr>`).join("");
  const fontesIcmFicha = munAtual ? [munAtual] : props;
  const icm=[...new Set(fontesIcmFicha.map(p=>p.icm_faixa ?? p.mun_icm_faixa).filter(Boolean))].map(f=>{
    const fonte=fontesIcmFicha.find(p=>(p.icm_faixa ?? p.mun_icm_faixa)===f);
    const pts=fonte?.icm_pont ?? fonte?.mun_icm_pontos;
    return `${f}${pts!=null?` · ${fmt(pts)} pts`:""}`;
  }).join(", ") || "não disponível nesta seleção";
  const tiposServico=[["ubs","UBS"],["hospitais","hospitais"],["escolas","escolas"],["bombeiros","bombeiros"]];
  const svcFonte=munAtual ? [munAtual] : props;
  const servicos=tiposServico.map(([k,nome])=>{
    const conhecidos=svcFonte.map(p=>p[`svc_${k}`]).filter(v=>v!==null&&v!==""&&Number.isFinite(Number(v)));
    return `${nome}: ${conhecidos.length?fmt(conhecidos.reduce((s,v)=>s+Number(v),0)):"sem ponto publicado"} (${fmt(conhecidos.length)}/${fmt(svcFonte.length)} com ponto)`;
  }).join(" · ");
   const referencia=fonteIndicador(d);
  const limitacoes=[
    `Escopo: ${textoEscopoDados()}`,
    `Indicador: ${d.nome}; ${referencia}.`,
    "CRS das geometrias: EPSG:4326 (WGS84); use CRS métrico para área/distância.",
    `ICM municipal: ${icm}. IEDE: ${servicos}. Ausência de ponto não prova ausência do serviço.`,
    "SGB é risco setorizado, somente Santa Tereza; não é uma mancha contínua nem alerta.",
    "Nulos e ‘sem ponto publicado’ são desconhecidos; não devem ser tratados como zero."
  ];
  const metaLista=limitacoes.map(x=>`<li>${escHTML(x)}</li>`).join("");
  const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escHTML(titulo)}</title><style>
    body{font:14px Arial,sans-serif;color:#132019;margin:32px;max-width:1100px}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:24px 0 6px}p{line-height:1.5;color:#4f6157}.meta{font-size:12px;color:#5c6b63;margin-bottom:18px}.resumo{border:1px solid #dfe7e1;background:#f4f8f5;border-radius:9px;padding:12px;margin:12px 0}.resumo b{color:#0f6b4a}table{border-collapse:collapse;width:100%;font-size:12px}th,td{text-align:left;padding:7px 8px;border:1px solid #dfe7e1}th{background:#eef3f1;font-size:11px;text-transform:uppercase}td{font-variant-numeric:tabular-nums}@media print{body{margin:12mm}}
  </style></head><body><h1>${escHTML(titulo)}</h1><div class="meta">PREVINE · Vulnerabilidade social — bacia Taquari-Antas · gerada em ${new Date().toLocaleString("pt-BR")}</div>
  <div class="resumo"><b>${fmt(r.count)}</b> ${escHTML(r.nome)} · <b>${escHTML(r.popLabel)}</b> habitantes<br>${escHTML(r.indicador)}: ${escHTML(r.detalheTexto||"—")}</div>
  <h2>Proveniência, cobertura e limitações</h2><ul>${metaLista}</ul>
  <p>Esta ficha resume exatamente os elementos escolhidos no mapa atual. O arquivo espacial correspondente pode ser aberto no QGIS ou ArcGIS como GeoJSON.</p><h2>Registros selecionados</h2><table aria-label="Registros selecionados na vista atual"><caption>Registros selecionados na vista atual</caption><thead><tr>${cab}</tr></thead><tbody>${trs}</tbody></table>
  <p>A seleção é espacial por interseção do retângulo com as geometrias exibidas. Valores parciais mantêm os registros conhecidos e suas flags de cobertura; não são estimativas completas.</p></body></html>`;
  baixarBlob(new Blob([html],{type:"text/html;charset=utf-8"}),`${vista.prefixo}_ficha.html`);
  informa("Ficha HTML da seleção baixada. Abra o arquivo e use Imprimir para gerar PDF.");
}
document.getElementById("selecionarArea").onclick=alternaSelecao;
document.getElementById("limparSelecao").onclick=limpaSelecao;
document.getElementById("baixarSelecao").onclick=()=>{
  const vista=dadosDaSelecao(); if(!vista)return;
  const rows=vista.features.map(f=>f.properties), cols=[...new Set(rows.flatMap(r=>Object.keys(r)))];
  const csv=[cols.map(csvCampo).join(";")].concat(rows.map(r=>cols.map(c=>csvCampo(r[c])).join(";"))).join("\r\n");
  baixarBlob(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}),`${vista.prefixo}.csv`);
  informa(`${fmt(rows.length)} registros selecionados exportados em CSV.`);
};
document.getElementById("baixarSelecaoGeo").onclick=()=>{
  const vista=dadosDaSelecao(); if(!vista)return;
  baixarBlob(new Blob([JSON.stringify({type:"FeatureCollection",features:vista.features})],{type:"application/geo+json;charset=utf-8"}),`${vista.prefixo}.geojson`);
  informa(`${fmt(vista.features.length)} feições selecionadas exportadas em GeoJSON (EPSG:4326).`);
};
document.getElementById("baixarFicha").onclick=fichaSelecao;
document.addEventListener("keydown",e=>{if(e.key==="Escape" && selectionMode){selectionMode=false;selectionStart=null;document.getElementById("map")?.classList.remove("selection-mode");atualizaBotaoSelecao();informa("Desenho cancelado; a seleção anterior foi mantida.");}});

// Mantém o indicador IEDE e a camada de pontos sincronizados. Antes, clicar
// em um indicador de serviço apenas recoloria os municípios; os marcadores
// ficavam desligados.
function ativaServicoDoIndicador(d){
  const chave = d?.svc ? String(d.k).replace(/^svc_/, "") : "";
  if(!chave) return;
  let camadas;
  try { camadas = svcLayers; } catch (_e) { return; }
  const botao = [...document.querySelectorAll("#svc button")]
    .find(x=>x.dataset.service===chave);
  if(!botao) return;
  const camadaServico = camadas[chave];
  if(camadaServico === "carregando") return;
  if(camadaServico && map.hasLayer(camadaServico)) return;
  botao.click();
}

// ---- montagem ----
const indDiv = document.getElementById("ind");
const gruposInd = new Map();
INDS.forEach(d=>{
  if (!gruposInd.has(d.grupo)){
    const grupo = document.createElement("div");
    grupo.className = "ind-group";
    grupo.dataset.grupo = d.grupo;
    grupo.setAttribute("role", "group");
    const titulo = document.createElement("div");
    titulo.className = "ind-group-title";
    titulo.id = `indGroupTitle_${slugLocal(d.grupo)}`;
    grupo.setAttribute("aria-labelledby", titulo.id);
    titulo.textContent = d.grupo === "Deficiência e TEA" ? "Deficiência (PcD) e autismo (TEA) · município inteiro · SIDRA/IBGE" : d.grupo;
    grupo.appendChild(titulo);
    if (d.grupo === "Deficiência e TEA"){
      const ajuda=document.createElement("p");
      ajuda.className="ind-group-help";
      ajuda.setAttribute("role","note");
      ajuda.textContent="Como ler: contagem = número de pessoas; percentual = %. PcD = percentual entre pessoas de 2 anos ou mais; TEA = percentual de residentes diagnosticados com autismo sobre a população residente total. Dados preliminares do Censo 2022/SIDRA, no município inteiro — não são valores de setor ou da bacia. Sem dado publicado não significa zero.";
      grupo.appendChild(ajuda);
    }
    indDiv.appendChild(grupo);
    gruposInd.set(d.grupo, grupo);
  }
  const b = document.createElement("button");
  b.textContent = d.nome; b.dataset.k = d.k;
  b.type = "button";
  b.setAttribute("aria-pressed", d.k===ind ? "true" : "false");
  if (d.parcial){ b.dataset.parcial = "1"; b.title = "Cadastro IEDE com cobertura parcial; ausência não prova inexistência"; }
  if (d.agregado) b.title = d.k.startsWith("tea")
    ? `${d.nome}. Fonte SIDRA/IBGE; município inteiro, não é valor de setor nem da bacia.`
    : `${d.nome}. Fonte SIDRA/IBGE; município inteiro, não é valor de setor nem da bacia.`;
  if (d.opt) b.hidden = true;          // só aparece quando o robô publicar o campo
  if (d.k===ind) b.classList.add("on");
  b.onclick = ()=>{
    // PcD/TEA e os demais agregados municipais não possuem distribuição
    // publicada por setor ou por célula. Se o usuário estiver no detalhe
    // local, voltar à visão municipal torna a troca visível no mapa sem
    // pintar cada unidade com o mesmo valor (o que sugeriria uma medida
    // local inexistente na fonte).
    const saiuDoDetalheLocal = !!munAtual && !!d.municipalOnly;
    ind = d.k;
    // Se a pessoa escolher explicitamente população/domicílios dentro da
    // grade, essa escolha prevalece ao voltar para os setores.
    if (camada === "grade" && GRADE_INDS.has(d.k)){ indAntesDaGrade = null; modoAntesDaGrade = null; }
    indDiv.querySelectorAll("button").forEach(x=>{
      const ativo = x.dataset.k===ind;
      x.classList.toggle("on", ativo); x.setAttribute("aria-pressed", ativo ? "true" : "false");
    });
    if (saiuDoDetalheLocal) voltaBacia();
    configuraPercentual(d, true);
    atualizaEscopoDados();
    // ICM é categórico: 'editar faixas' não se aplica
    document.getElementById("editfx").style.display = d.cat ? "none" : "";
    if (d.cat){ document.getElementById("fxbox").hidden = true; document.getElementById("editfx").classList.remove("on"); document.getElementById("editfx").setAttribute("aria-expanded","false"); }
    repinta();
    // Os indicadores IEDE representam os mesmos pontos cadastrados que a
    // camada de serviços. Ao escolher Hospitais/UBS/Escolas/Bombeiros no
    // painel, ligamos também os marcadores correspondentes para que o clique
    // produza o detalhe espacial esperado, e não apenas a cor municipal.
    ativaServicoDoIndicador(d);
    sincronizaURL();
    informa(saiuDoDetalheLocal
      ? `Indicador ${d.nome} · mapa voltou à visão dos municípios; o valor é do município inteiro, não do setor/grade.`
      : `Indicador ${d.nome} · ${escopoComparacao()}.`);
    if(document.getElementById("triagem")?.open) geraTriagem();
  };
  gruposInd.get(d.grupo).appendChild(b);
});
// Mantém o fluxo principal curto. Pessoas, exposição, condições domiciliares
// e PcD/TEA ficam à vista; serviços, entorno, ICM e IRM ficam em um único
// grupo secundário que pode ser aberto quando necessário.
const gruposPrincipais = new Set(["Pessoas","Deficiência e TEA","Condições domiciliares","Exposição"]);
const maisIndicadores = document.createElement("details");
maisIndicadores.id = "maisIndicadores";
maisIndicadores.className = "more-indicators";
const maisResumo = document.createElement("summary");
maisResumo.textContent = "Mais indicadores · domicílios, entorno, serviços, ICM e IRM";
maisIndicadores.appendChild(maisResumo);
indDiv.querySelectorAll(".ind-group").forEach(g=>{
  if (!gruposPrincipais.has(g.dataset.grupo)) maisIndicadores.appendChild(g);
});
indDiv.appendChild(maisIndicadores);
const grupoInicial = INDS.find(d=>d.k===ind)?.grupo;
if (grupoInicial && !gruposPrincipais.has(grupoInicial)) maisIndicadores.open = true;
function atualizaMaisIndicadores(){
  const visivel = b=>!b.hidden && b.dataset.searchHidden !== "1";
  const tem = [...maisIndicadores.querySelectorAll(".ind-group")].some(g=>!g.hidden && [...g.querySelectorAll("button")].some(visivel));
  maisIndicadores.hidden = !tem;
  const atual = INDS.find(d=>d.k===ind)?.grupo;
  if (tem && atual && !gruposPrincipais.has(atual)) maisIndicadores.open = true;
}
const indicadorBusca=document.getElementById("indicadorBusca");
function filtraIndicadores(){
  const termo=normalizaBusca((indicadorBusca?.value||"").trim());
  const sinonimos={
    "hospital":"hospitais","hospitais":"hospitais","hospitalar":"hospitais",
    "autismo":"tea","autista":"tea","autistas":"tea",
    "pessoa com deficiencia":"pcd","pessoas com deficiencia":"pcd","deficiencia":"pcd",
    "casas":"domicilios","domicilio":"domicilios","domicilios":"domicilios"
  };
  const termoBusca=sinonimos[termo] || termo;
  indDiv.querySelectorAll(".ind-group").forEach(g=>{
    const botoes=[...g.querySelectorAll("button[data-k]")];
    botoes.forEach(b=>{
      const texto=normalizaBusca(b.textContent||"");
      const sinonimoAtivo=!!termo && !!termoBusca && texto.includes(termoBusca);
      const ocultar=!!termo && !texto.includes(termo) && !sinonimoAtivo;
      b.dataset.searchHidden = ocultar ? "1" : "0";
      b.classList.toggle("search-hidden", ocultar);
    });
    const visiveis=botoes.some(b=>!b.hidden && b.dataset.searchHidden!=="1");
    g.classList.toggle("search-empty", !visiveis);
  });
  if(termo) maisIndicadores.open=true;
  atualizaMaisIndicadores();
}
indicadorBusca?.addEventListener("input",filtraIndicadores);
atualizaMaisIndicadores();
// revela os indicadores opcionais que o robô já publicou (campo presente nos dados)
function revelaOpcionais(){
  if (!munData || !munData.features.length) return;
  INDS.forEach(d=>{
    if (!d.opt) return;
    const tem = d.k === "resiliencia" ? resilienciaOk : munData.features.some(f=>Object.prototype.hasOwnProperty.call(f.properties,d.k));
    const b = indDiv.querySelector(`button[data-k="${d.k}"]`);
    if (b) b.hidden = !tem;
  });
  indDiv.querySelectorAll(".ind-group").forEach(g=>{
    g.hidden = ![...g.querySelectorAll("button")].some(b=>!b.hidden);
  });
  filtraIndicadores();
  atualizaMaisIndicadores();
}
// grade estatística só tem população e domicílios — some com o resto dos botões
// enquanto essa camada estiver ativa (o setor censitário continua com tudo)
function aplicaRestricaoCamada(){
  const restringe = camada === "grade" && !!munAtual;
  let modoRestaurar = null;
  gradeIndicadorAjustado = false;
  if (!restringe && indAntesDaGrade){
    const restaurar = indAntesDaGrade;
    modoRestaurar = modoAntesDaGrade;
    indAntesDaGrade = null;
    modoAntesDaGrade = null;
    if (INDS.some(d=>d.k===restaurar)){
      ind = restaurar;
      indDiv.querySelectorAll("button").forEach(x=>{
        const ativo = x.dataset.k===ind;
        x.classList.toggle("on", ativo); x.setAttribute("aria-pressed", ativo ? "true" : "false");
      });
    }
  }
  INDS.forEach(d=>{
    const b = indDiv.querySelector(`button[data-k="${d.k}"]`);
    if (!b) return;
    b.textContent = restringe && d.k === "dom" ? "Domicílios IBGE (Grade 2022)" : d.nome;
    if (restringe) b.hidden = !GRADE_INDS.has(d.k);
    else if (!d.opt) b.hidden = false;      // devolve pro estado normal; opcionais recalculam abaixo
  });
  if (!restringe) revelaOpcionais();
  if (restringe && !GRADE_INDS.has(ind)){
    const anterior = ind;
    if (!indAntesDaGrade){ indAntesDaGrade = anterior; modoAntesDaGrade = modo; }
    ind = anterior === "dom_ocupados" ? "dom" : "pop";
    gradeIndicadorAjustado = true;
    indDiv.querySelectorAll("button").forEach(x=>{
      const ativo = x.dataset.k===ind;
      x.classList.toggle("on", ativo); x.setAttribute("aria-pressed", ativo ? "true" : "false");
    });
    const pb = document.querySelector('#modes [data-m="pct"]');
    pb.disabled = true;
    if (modo==="pct"){ modo="abs"; sincronizaModos(); }
  }
  // Recalcula a disponibilidade do modo percentual depois de qualquer
  // transição de camada. Isso reabilita "% da população" ao sair da grade
  // quando o indicador anterior volta a ser um indicador percentual.
  configuraPercentual(INDS.find(d=>d.k===ind) || INDS[0]);
  if (!restringe && typeof modoRestaurar !== "undefined" && modoRestaurar === "pct" && !document.querySelector('#modes [data-m="pct"]')?.disabled){
    modo = "pct";
    sincronizaModos();
  }
  indDiv.querySelectorAll(".ind-group").forEach(g=>{
    g.hidden = ![...g.querySelectorAll("button")].some(b=>!b.hidden);
  });
  filtraIndicadores();
  atualizaMaisIndicadores();
}
function sincronizaModos(){
  document.querySelectorAll("#modes button").forEach(x=>{
    const ativo = x.dataset.m===modo;
    x.classList.toggle("on", ativo); x.setAttribute("aria-pressed", ativo ? "true" : "false");
  });
}
document.querySelectorAll("#modes button").forEach(b=>{
  b.onclick = ()=>{ if (b.disabled) return; modo = b.dataset.m; sincronizaModos();
                    repinta(); sincronizaURL(); };
});
document.querySelectorAll("#escopos button").forEach(b=>{
  b.onclick = ()=>{
    if (b.disabled) return;
    escopo = b.dataset.s === "bacia" ? "bacia" : "municipio";
    atualizaEscopoDados();
    if (!INDS.find(i=>i.k===ind)?.pct && modo === "pct"){ modo="abs"; sincronizaModos(); }
    repinta();
    sincronizaURL();
    informa(escopo === "bacia" ? "Escopo alterado para somente na bacia." : "Escopo alterado para município inteiro.");
    if(document.getElementById("triagem")?.open) geraTriagem();
  };
});
document.getElementById("volta").onclick = voltaBacia;

// alterna setor censitário <-> grade estatística (só importa depois de abrir um município)
document.querySelectorAll("#camadas button").forEach(b=>{
  b.onclick = ()=>{
    if (camada === b.dataset.c) return;
    camada = b.dataset.c;
    document.querySelectorAll("#camadas button").forEach(x=>{
      const ativo = x.dataset.c===camada;
      x.classList.toggle("on", ativo); x.setAttribute("aria-pressed", ativo ? "true" : "false");
    });
    aplicaRestricaoCamada();
    if (munAtual) abreMunicipio(munAtual.cod_mun);   // recarrega o município já aberto na camada nova
    else sincronizaURL();
  };
});

document.querySelectorAll("#escalas button").forEach(b=>{
  b.onclick = ()=>{
    escala = b.dataset.e;
    document.querySelectorAll("#escalas button").forEach(x=>{
      const ativo = x.dataset.e===escala;
      x.classList.toggle("on", ativo); x.setAttribute("aria-pressed", ativo ? "true" : "false");
    });
    repinta(); sincronizaURL();
  };
});

const opacidadeInput = document.getElementById("opacidade");
opacidadeInput.value = Math.round(opacidade*100);
document.getElementById("opacidadeValor").value = `${Math.round(opacidade*100)}%`;
opacidadeInput.oninput = ()=>{
  opacidade = +opacidadeInput.value/100;
  document.getElementById("opacidadeValor").value = `${opacidadeInput.value}%`;
  repinta(); sincronizaURL();
};

// editor de faixas da legenda
const fxbox = document.getElementById("fxbox"), editfx = document.getElementById("editfx");
editfx.onclick = ()=>{ fxbox.hidden = !fxbox.hidden; editfx.classList.toggle("on", !fxbox.hidden); editfx.setAttribute("aria-expanded", fxbox.hidden ? "false" : "true"); };
function repinta(){
  munAtual ? pintaSetores() : pintaMunicipios();
  // O resumo da seleção depende do indicador e do escopo atuais.
  atualizaPainelSelecao();
  atualizaDownloadVistaMeta();
}
document.getElementById("fxok").onclick = ()=>{
  const fields = [0,1,2,3].map(i=>document.getElementById("fx"+i));
  const v = fields.map(el=>parseFloat(el.value));
  const invalido = v.some(x=>!isFinite(x));
  fields.forEach(el=>el.setAttribute("aria-invalid", invalido && !isFinite(parseFloat(el.value)) ? "true" : "false"));
  if (invalido){ informa("Digite um número válido em cada limite da faixa antes de aplicar."); return; }
  manualBrks[chaveBrk()] = v.sort((a,b)=>a-b);
  repinta();
};
document.getElementById("fxauto").onclick = ()=>{ [0,1,2,3].forEach(i=>document.getElementById("fx"+i)?.setAttribute("aria-invalid","false")); delete manualBrks[chaveBrk()]; repinta(); };

function sincronizaURL(){
  const u = new URL(location.href);
  u.searchParams.set("indicador", ind);
  u.searchParams.set("modo", modo);
  u.searchParams.set("camada", camada);
  u.searchParams.set("escala", escala);
  u.searchParams.set("escopo", escopo);
  u.searchParams.set("opacidade", Math.round(opacidade*100));
  if (spatialMetric && spatialMetric !== "none") u.searchParams.set("spatial", spatialMetric); else u.searchParams.delete("spatial");
  if (spatialFlood && spatialFlood !== "none") u.searchParams.set("flood", spatialFlood); else u.searchParams.delete("flood");
  if (munAtual) u.searchParams.set("municipio", munAtual.cod_mun); else u.searchParams.delete("municipio");
  if (selectionRect){
    const b=selectionRect.getBounds();
    u.searchParams.set("selecao", [b.getSouth(),b.getWest(),b.getNorth(),b.getEast()].map(v=>v.toFixed(5)).join(","));
  } else u.searchParams.delete("selecao");
  history.replaceState(null, "", u);
}

function contextoMunicipioAtual(){
  if (!munAtual) return {};
  const ctx = {
    municipio: munAtual.nome, cod_mun: munAtual.cod_mun,
    mun_pct_na_bacia: munAtual.pct_na_bacia ?? "",
    mun_pop_total: munAtual.pop ?? "", mun_pop_na_bacia: munAtual.pop_bacia ?? "",
    mun_ubs_iede: munAtual.svc_ubs ?? "", mun_hospitais_iede: munAtual.svc_hospitais ?? "",
    mun_escolas_iede: munAtual.svc_escolas ?? "", mun_bombeiros_iede: munAtual.svc_bombeiros ?? "",
    mun_servicos_cobertura: "cadastro_IEDE_parcial_nao_inventario",
    mun_icm_faixa: munAtual.icm_faixa ?? "", mun_icm_pontos: munAtual.icm_pont ?? "",
    mun_icm_prioritario: munAtual.icm_prior==null ? "" : (munAtual.icm_prior ? "sim" : "não"),
    mun_irm_faixa: munAtual.irm_faixa ?? "", mun_irm_score_0a100: munAtual.irm_score_0a100 ?? "",
    mun_irm_status: munAtual.irm_status ?? "unknown", mun_irm_n_indicadores: munAtual.irm_n_indicadores ?? "",
  };
  INDS.filter(d=>d.municipalOnly).forEach(d=>{ ctx[`mun_${d.k}`] = munAtual[d.k] ?? ""; });
  return ctx;
}

function dadosDaVista(){
  if (munAtual && setLayer){
    const ctx = contextoMunicipioAtual();
    const features = setLayer.getLayers().map(l=>({
      type:"Feature", geometry:l.feature.geometry, properties:{...l.feature.properties, ...ctx}
    }));
    return {features, prefixo:`${camada}_${munAtual.cod_mun}_${munAtual.nome.normalize("NFD").replace(/[^\w]/g,"_")}`};
  }
  return {features:munData.features.map(f=>({type:"Feature",geometry:f.geometry,properties:{...f.properties}})),
          prefixo:"municipios_bacia_taquari_antas"};
}

function baixarBlob(blob, nome){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nome; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
}
function csvCampo(v){
  const s = String(v ?? "");
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s;
}
let triagemResultado=[];
function statusDadoTriagem(p){
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  if (d.municipalOnly){
    return valorBruto(p,d) === null ? "sem_dado_publicado" : "publicado";
  }
  if(!p || Number(p.pop_bacia||0)<=0) return "sem_setor_representativo";
  if(d.k === "resiliencia") return p.irm_faixa ? (Number(p.irm_n_indicadores) < 7 ? "cobertura_parcial" : "publicado") : "sem_dado_publicado";
  if(d.cat) return p.icm_faixa ? "publicado" : "sem_dado_publicado";
  const c=coberturaCampo(p,d), v=valorBruto(p,d);
  if(v===null && (!c || c.n===0)) return "sem_dado_publicado";
  if(c?.parcial || temSigilo(p,d)) return "cobertura_parcial";
  return "publicado";
}
function rotuloStatusDado(s){
  return ({publicado:"publicado",cobertura_parcial:"cobertura parcial",sem_dado_publicado:"sem dado publicado",sem_setor_representativo:"sem setor representativo"}[s] || s);
}
function valorTriagem(p){
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  if(d.k === "resiliencia") return irmValor(p);
  if(d.cat) return p.icm_pont==null ? null : Number(p.icm_pont);
  const v=valor(p); return Number.isFinite(v) ? v : null;
}
function geraTriagem(){
  const meta=document.getElementById("triagemMeta"), body=document.getElementById("triagemBody");
  if(!munData){if(meta)meta.textContent="Aguardando os municípios.";return;}
  const criterio=document.getElementById("triagemCriterio")?.value || "icm_cd";
  const candidatos=munData.features.map(f=>f.properties).filter(p=>Number(p.pop_bacia)>0);
  const vals=candidatos.map(valorTriagem).filter(Number.isFinite), corte=vals.length?quantis(vals)[3]:Infinity;
  triagemResultado=candidatos.filter(p=>{
    const icm=["C","D"].includes(p.icm_faixa), alto=(valorTriagem(p)??-Infinity)>=corte;
    return criterio==="icm_cd" ? icm : criterio==="indicador_alto" ? alto : icm&&alto;
  }).sort((a,b)=>(Number(b.pop_bacia)||0)-(Number(a.pop_bacia)||0));
  if(meta)meta.textContent=`${fmt(triagemResultado.length)} município(s) · critério: ${criterio.replaceAll("_"," ")} · indicador: ${INDS.find(i=>i.k===ind)?.nome||ind}${vals.length?` · corte do quartil superior: ${rotulo(corte)}`:""}${INDS.find(i=>i.k===ind)?.svc ? " · municípios sem ponto publicado ficaram fora do quartil" : ""}`;
  if(!body)return;
  body.innerHTML=triagemResultado.length ? triagemResultado.slice(0,100).map(p=>{
    const v=valorTriagem(p);
    const st=statusDadoTriagem(p);
    return `<tr><th scope="row"><button class="comparacao-link" type="button" data-triagem-mun="${escHTML(p.cod_mun)}" aria-label="Abrir ficha de ${escHTML(p.nome)}">${escHTML(p.nome)}</button></th><td>${fmt(Number(p.pop_bacia)||0)}</td><td>${v==null?"—":escHTML(rotulo(v))}</td><td>${escHTML(p.icm_faixa||"—")}</td><td><span title="${st === "cobertura_parcial" ? "Soma com registros publicados; confira o dicionário" : "Escopo espacial e disponibilidade do indicador"}">${escHTML(rotuloStatusDado(st))}</span></td><td>${fmt(Number(p.area_pct_bacia)||0)}%</td></tr>`;
  }).join("") : '<tr><td colspan="6" style="color:var(--muted)">Nenhum município atende ao critério com população conhecida na bacia.</td></tr>';
  body.querySelectorAll("button[data-triagem-mun]").forEach(b=>b.onclick=()=>{document.getElementById("busca").value=b.dataset.triagemMun; abreMunicipio(b.dataset.triagemMun);});
}
document.getElementById("triagemGerar")?.addEventListener("click",geraTriagem);
document.getElementById("triagemBaixar")?.addEventListener("click",()=>{
  if(!triagemResultado.length){informa("Gere a lista de triagem antes de baixar.");return;}
  const d=INDS.find(i=>i.k===ind) || INDS[0];
  const criterio=document.getElementById("triagemCriterio")?.value || "icm_cd";
  const regra=criterio.replaceAll("_"," ");
   const rows=triagemResultado.map(p=>({nome:p.nome,cod_mun:p.cod_mun,pop_bacia:p.pop_bacia,area_pct_bacia:p.area_pct_bacia,indicador:d.nome,valor:valorTriagem(p),irm_faixa:p.irm_faixa||"",icm:p.icm_faixa||"",status_dado:rotuloStatusDado(statusDadoTriagem(p)),completude:completudeCampo(p,d) ?? "",escopo:escopoEfetivo(d),criterio:regra,rule_version:"triagem-v1",fonte:fonteIndicador(d),data_referencia:dataReferenciaIndicador(d),service_coverage_status:"cadastro_IEDE_parcial_nao_inventario"}));
   const cols=["nome","cod_mun","pop_bacia","area_pct_bacia","indicador","valor","irm_faixa","icm","status_dado","completude","escopo","criterio","rule_version","fonte","data_referencia","service_coverage_status"];
  const csv=[cols.map(csvCampo).join(";")].concat(rows.map(r=>cols.map(c=>csvCampo(r[c])).join(";"))).join("\r\n");
  baixarBlob(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}),`triagem_${slugLocal(ind)}.csv`); informa(`${fmt(rows.length)} municípios da triagem exportados.`);
});
document.getElementById("baixar").onclick = ()=>{
  const vista = dadosDaVista(), rows = vista.features.map(f=>f.properties);
  const cols = [...new Set(rows.flatMap(r=>Object.keys(r)))];
  const csv = [cols.map(csvCampo).join(";")]
    .concat(rows.map(r=>cols.map(c=>csvCampo(r[c])).join(";"))).join("\r\n");
  baixarBlob(new Blob(["﻿"+csv], {type:"text/csv;charset=utf-8"}), `${vista.prefixo}.csv`);
  informa(`${rows.length.toLocaleString("pt-BR")} registros exportados em CSV.`);
};
document.getElementById("baixarGeo").onclick = ()=>{
  const vista = dadosDaVista();
  const geo = JSON.stringify({type:"FeatureCollection",features:vista.features});
  baixarBlob(new Blob([geo], {type:"application/geo+json;charset=utf-8"}), `${vista.prefixo}.geojson`);
  informa(`${vista.features.length.toLocaleString("pt-BR")} feições exportadas em GeoJSON (EPSG:4326).`);
};
document.getElementById("copiarLink").onclick = async()=>{
  sincronizaURL();
  try { await navigator.clipboard.writeText(location.href); informa("Link do mapa copiado. Cole em outra aba para conferir a mesma vista."); }
  catch { window.prompt("Copie o link deste mapa:", location.href); }
};
const printDialog = document.getElementById("printDialog");
let printTrigger = null, printing = false;
function limpaModoImpressao(){
  const tabelaEmImpressao=impressaoTabela;
  impressaoTabela=false;
  document.body.classList.remove("print-map-only","print-map-legend","print-map-summary","print-map-selection","print-map-table");
  if(tabelaEmImpressao && typeof atualizaTabelaComparacao === "function") atualizaTabelaComparacao();
  document.querySelectorAll(".print-hide").forEach(el=>el.classList.remove("print-hide"));
}
function abreDialogImpressao(trigger){
  printTrigger=trigger || document.getElementById("imprimir");
  if (printDialog?.showModal){ printDialog.showModal(); window.setTimeout(()=>document.getElementById("printConfirm")?.focus(),0); }
  else window.print();
}
document.getElementById("imprimir").onclick = e=>abreDialogImpressao(e.currentTarget);
document.getElementById("imprimirAtalho")?.addEventListener("click",e=>abreDialogImpressao(e.currentTarget));
document.getElementById("printCancel").onclick = ()=>{ printing=false; printDialog.close(); };
printDialog?.addEventListener("close",()=>{ if(!printing)limpaModoImpressao(); if(!printing && printTrigger?.focus)printTrigger.focus(); });
document.getElementById("printConfirm").onclick = ()=>{
  const mode = document.querySelector('input[name="printMode"]:checked')?.value || "map-legend";
  limpaModoImpressao();
  document.body.classList.add(`print-${mode}`);
  if (mode === "map-table"){
    impressaoTabela=true;
    atualizaTabelaComparacao();
  }
  if (mode === "map-selection" && selectionLayers.length) document.getElementById("selectionPanel").hidden=false;
  printing=true;
  printDialog.close();
  map?.invalidateSize(true);
  window.setTimeout(()=>{ map?.invalidateSize(true); window.print(); },450);
};
window.addEventListener("afterprint",()=>{ printing=false; map?.invalidateSize(true); limpaModoImpressao(); window.setTimeout(()=>map?.invalidateSize(true),120); if(printTrigger?.focus)printTrigger.focus(); });

// aplica o estado inicial recebido pelo link compartilhado
if (!INDS.find(d=>d.k===ind)?.pct && modo==="pct") modo="abs";
sincronizaModos();
document.querySelectorAll("#camadas button").forEach(x=>{
  const ativo=x.dataset.c===camada; x.classList.toggle("on",ativo); x.setAttribute("aria-pressed",ativo?"true":"false");
});
document.querySelectorAll("#escalas button").forEach(x=>{
  const ativo=x.dataset.e===escala; x.classList.toggle("on",ativo); x.setAttribute("aria-pressed",ativo?"true":"false");
});
const indInicial = INDS.find(d=>d.k===ind);
configuraPercentual(indInicial);
aplicaRestricaoCamada();
atualizaEscopoDados();

// mapa principal: mostra o Brasil, mas com "holofote" no RS — tudo fora do
// estado ganha um véu para destacar a região (o resto fica ~30% visível)
map = L.map("map", {scrollWheelZoom:window.innerWidth > 900, minZoom:4, preferCanvas:true, zoomControl:false}).setView([-29.5,-53.5], 7);
map.createPane("analisePerigo");
map.getPane("analisePerigo").style.zIndex="465";
map.createPane("analiseEspacial");
map.getPane("analiseEspacial").style.zIndex="470";
// Escolha explícita do detalhe local: ao aproximar, a pessoa decide entre
// setores censitários e células de 200 m, sem trocar silenciosamente a unidade.
function montaEscolhaZoom(){
  const box=document.getElementById("zoomChoice");
  if (box) return box;
  const el=document.createElement("div");
  el.className="zoom-choice"; el.id="zoomChoice"; el.hidden=true; el.setAttribute("role","dialog"); el.setAttribute("aria-modal","true"); el.setAttribute("aria-hidden","true"); el.setAttribute("tabindex","-1");
  el.setAttribute("aria-labelledby","zoomChoiceTitle"); el.setAttribute("aria-describedby","zoomChoiceDesc");
  el.innerHTML=`<h2 id="zoomChoiceTitle">Você está em escala local</h2><p id="zoomChoiceDesc">Ao aproximar o mapa, escolha a unidade de detalhe que quer abrir no centro da tela.</p><div class="zoom-choice-actions"><button type="button" id="zoomSetor">setores censitários</button><button type="button" id="zoomGrade">Grade IBGE</button></div><button type="button" class="zoom-choice-close" id="zoomChoiceClose">fechar aviso</button>`;
  document.getElementById("map").appendChild(el);
  const fechaEscolha=()=>{zoomChoiceDismissed=true;el.hidden=true;el.setAttribute("aria-hidden","true");zoomChoiceTrigger?.focus?.({preventScroll:true});zoomChoiceTrigger=null;};
  el.querySelector("#zoomChoiceClose").onclick=fechaEscolha;
  el.addEventListener("keydown",event=>{
    if(event.key === "Escape"){ event.preventDefault(); fechaEscolha(); return; }
    if(event.key !== "Tab") return;
    const focaveis=[...el.querySelectorAll("button:not([disabled]), [href], input:not([disabled])")];
    if(!focaveis.length) return;
    const primeiro=focaveis[0], ultimo=focaveis[focaveis.length-1];
    if(event.shiftKey && document.activeElement===primeiro){ event.preventDefault(); ultimo.focus(); }
    else if(!event.shiftKey && document.activeElement===ultimo){ event.preventDefault(); primeiro.focus(); }
  });
  el.querySelector("#zoomSetor").onclick=()=>escolheCamadaNoZoom("setor");
  el.querySelector("#zoomGrade").onclick=()=>escolheCamadaNoZoom("grade");
  return el;
}
function municipioNoCentro(){
  if(!munLayer) return null;
  const c=map.getCenter();
  const dentro=munLayer.getLayers().find(l=>l.getBounds?.().contains(c));
  if(dentro) return dentro.feature?.properties;
  let melhor=null, distancia=Infinity;
  munLayer.getLayers().forEach(l=>{const p=l.feature?.properties, b=l.getBounds?.(); if(!p||!b)return; const d=c.distanceTo(b.getCenter()); if(d<distancia){distancia=d;melhor=p;}});
  return melhor;
}
function escolheCamadaNoZoom(tipo){
  camada=tipo; zoomChoiceDismissed=true;
  const p=municipioNoCentro();
  sincronizaCamadaUI(); aplicaRestricaoCamada();
  const box=document.getElementById("zoomChoice"); if(box){box.hidden=true;box.setAttribute("aria-hidden","true");}
  zoomChoiceTrigger?.focus?.({preventScroll:true}); zoomChoiceTrigger=null;
  if(p){ document.getElementById("busca").value=String(p.cod_mun); abreMunicipio(p.cod_mun); }
  else informa("Aproxime ou mova o mapa para dentro de um município para abrir o detalhe.");
  sincronizaURL();
}
function atualizaEscolhaZoom(){
  const box=montaEscolhaZoom();
  if(map.getZoom()<9) zoomChoiceDismissed=false;
  sincronizaCamadaUI();
  const mostrar=!munAtual && !selectionMode && map.getZoom()>=9 && !zoomChoiceDismissed;
  const estavaOculto=box.hidden;
  box.hidden=!mostrar;
  box.setAttribute("aria-hidden", mostrar ? "false" : "true");
  if(mostrar && estavaOculto){
    zoomChoiceTrigger=document.activeElement;
    requestAnimationFrame(()=>box.querySelector("button")?.focus({preventScroll:true}));
  }else if(!mostrar && !estavaOculto && zoomChoiceTrigger){
    zoomChoiceTrigger.focus?.({preventScroll:true}); zoomChoiceTrigger=null;
  }
}
map.on("zoomend", atualizaEscolhaZoom);
map.on("moveend", atualizaEscolhaZoom);
L.control.zoom({position:"topleft", zoomInTitle:"Aumentar zoom", zoomOutTitle:"Reduzir zoom"}).addTo(map);
map.on("click", e=>{
  if(!selectionMode)return;
  if(!selectionStart){
    selectionStart=e.latlng;
    selectionRect=L.rectangle([e.latlng,e.latlng],{className:"selection-rect",interactive:false}).addTo(map);
    informa("Agora clique no canto oposto para concluir a seleção.");
  }else{
    selectionRect?.setBounds(L.latLngBounds(selectionStart,e.latlng));
    concluiSelecao();
  }
});
map.on("mousemove", e=>{
  if(selectionMode && selectionStart && selectionRect) selectionRect.setBounds(L.latLngBounds(selectionStart,e.latlng));
});
function encaminhaCliqueSelecao(e){
  if(!selectionMode) return;
  L.DomEvent.stop(e);
  map.fire("click", {latlng:e.latlng, originalEvent:e.originalEvent});
}
map.createPane("servicos").style.zIndex = 450;   // pontos de serviços sempre acima dos polígonos
map.createPane("bacia").style.zIndex = 460;      // limite analítico visível sobre os municípios
map.createPane("mascara").style.zIndex = 250;    // véu abaixo dos polígonos/pontos, acima dos tiles
// A camada Open Buildings é uma cobertura S2 de referência. Mantê-la abaixo
// do detalhe local garante que a grade/setor continue recebendo o clique.
map.createPane("openBuildings").style.zIndex = 420;
map.createPane("detalheLocal").style.zIndex = 480;
map.getPane("mascara").style.pointerEvents = "none";
// O contorno da bacia e informativo e nao deve capturar cliques das camadas abaixo.
map.getPane("bacia").style.pointerEvents = "none";
const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
                        {maxZoom:19, opacity:.72, referrerPolicy:"strict-origin-when-cross-origin",
                         attribution:"&copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a> contributors"}).addTo(map);
const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                        {maxZoom:19, maxNativeZoom:19, attribution:"© Esri, Maxar"});
const semMapa = L.layerGroup();
const controleCamadas = L.control.layers({"Mapa": osm, "Satélite": sat, "Sem mapa base": semMapa}, null, {position:"topleft"}).addTo(map);
const controleCamadasEl = controleCamadas.getContainer?.();
const controleCamadasToggle = controleCamadasEl?.querySelector(".leaflet-control-layers-toggle");
if (controleCamadasToggle){
  controleCamadasToggle.setAttribute("aria-label","Camadas do mapa");
  controleCamadasToggle.setAttribute("title","Camadas");
  controleCamadasToggle.setAttribute("aria-expanded","false");
  controleCamadasToggle.addEventListener("click", ()=>{
    requestAnimationFrame(()=>controleCamadasToggle.setAttribute(
      "aria-expanded", controleCamadasEl.classList.contains("leaflet-control-layers-expanded") ? "true" : "false"));
  });
}
L.control.scale({imperial:false, position:"bottomleft"}).addTo(map);
const Norte = L.Control.extend({options:{position:"topleft"}, onAdd(){
  const el=L.DomUtil.create("div","north-control"); el.setAttribute("aria-label","Norte"); el.title="Norte"; el.innerHTML="<span>↑</span>"; return el;
}});
new Norte().addTo(map);

// Referências territoriais: são independentes do indicador temático e podem
// ficar ligadas enquanto a pessoa troca escala, modo ou camada estatística.
map.createPane("referencias").style.zIndex = 490;
const referenciasSvgRenderer = L.svg({pane:"referencias"});
const openBuildingsSvgRenderer = L.svg({pane:"openBuildings"});
const detalheLocalSvgRenderer = L.svg({pane:"detalheLocal"});
function resumoOpenBuildings(gj){
  const fs=Array.isArray(gj?.features)?gj.features:[];
  const total=fs.reduce((s,f)=>s+(Number(f.properties?.building_count)||0),0);
  const conf=fs.reduce((s,f)=>s+(Number(f.properties?.building_count_90pct)||0),0);
  const vintage=[...new Set(fs.map(f=>f.properties?.vintage_imagery).filter(Boolean))].join("; ") || "vintage não informado";
  return `${quantidade(fs.length,"células")} de cobertura Open Buildings na área de interesse · ${quantidade(total,"edifícios")} estimados na célula inteira · ${quantidade(conf,"edifícios")} com confiança ≥90% · ${vintage}. O contorno não representa edificações individuais.`;
}
function montaReferenciasUI(){
  if(document.getElementById("referencias")) return;
  const svc=document.getElementById("svc"), nota=document.getElementById("servicoNota");
  if(!svc || !nota) return;
  const group=document.createElement("div"); group.className="ind"; group.id="referencias"; group.setAttribute("role","group"); group.setAttribute("aria-label","Camadas de referência territorial");
  const roads=document.createElement("button"); roads.type="button"; roads.id="estradasBtn"; roads.textContent="Estradas DAER/RS"; roads.setAttribute("aria-pressed","false"); roads.title="Rodovias registradas pelo DAER, consultadas na janela visível";
  const buildings=document.createElement("button"); buildings.type="button"; buildings.id="openBuildingsBtn"; buildings.textContent="Cobertura Open Buildings · células S2"; buildings.setAttribute("aria-pressed","false"); buildings.title="Células S2 de cobertura do Google Open Buildings v3; não são polígonos de prédios, endereços nem uso dos imóveis";
  const obitos=document.createElement("button"); obitos.type="button"; obitos.id="obitosBtn"; obitos.textContent="Óbitos · pontos"; obitos.setAttribute("aria-pressed","false"); obitos.setAttribute("aria-busy","false"); obitos.title="Registros pontuais do arquivo fornecido; seis registros de origem não têm coordenadas";
  group.append(roads,buildings,obitos);
  const filtroObitos=document.createElement("label"); filtroObitos.className="reference-filter"; filtroObitos.innerHTML='<input type="checkbox" id="obitosSomenteBacia" checked> <span>Óbitos: mostrar apenas pontos dentro da bacia (desmarque para ver todos os pontos válidos)</span>';
  const limpar=document.createElement("button"); limpar.type="button"; limpar.id="limparCamadasBtn"; limpar.className="baixar wide"; limpar.textContent="limpar camadas de referência"; limpar.title="Desliga serviços públicos, estradas, Open Buildings, óbitos e SGB";
  limpar.addEventListener("click", desligaCamadasReferencias);
  filtroObitos.querySelector("input")?.addEventListener("change",()=>{aplicaFiltroObitos(); if(obitosAtiva) atualizaReferenciaNota(notaObitos(obitosMeta,null,obitosLayer));});
  const rn=document.createElement("div"); rn.className="reference-note"; rn.id="referenciaNota"; rn.textContent="Estradas são carregadas na janela visível a partir do DAER. Open Buildings mostra células S2 de cobertura (não cada prédio); as contagens, vintage das imagens e confiança ficam no popup. Óbitos inicia mostrando apenas pontos dentro da bacia publicada; o ativo não traz data, causa ou identificação nominal.";
  const box=document.createElement("details"); box.className="reference-box"; box.id="referenciasBox";
  const summary=document.createElement("summary"); summary.textContent="Camadas de referência";
  const sources=document.createElement("div"); sources.className="reference-sources"; sources.innerHTML=`<b>Fontes e metadados destas camadas</b><a href="assets/data/vulnerabilidade/referencias/open_buildings_tiles.geojson" target="_blank" rel="noopener">Open Buildings · catálogo de células</a><a href="https://sites.research.google/gr/open-buildings/" target="_blank" rel="noopener">Google Open Buildings v3 · fonte externa</a><a href="assets/data/vulnerabilidade/referencias/obitos_metadata.json" target="_blank" rel="noopener">Óbitos · metadados</a><a href="assets/data/vulnerabilidade/referencias/README_OBITOS.md" target="_blank" rel="noopener">Óbitos · README e limitações</a>`;
  box.append(summary,group,filtroObitos,limpar,rn,sources);
  nota.after(box);
  const daerLink=document.createElement("a"); daerLink.href="https://iede.rs.gov.br/server/rest/services/DAER/Rodovias_RS/MapServer/0"; daerLink.target="_blank"; daerLink.rel="noopener"; daerLink.textContent=" serviço REST DAER"; rn.append(daerLink);
  const links=document.querySelector(".download-links");
  if(links && !links.querySelector("[data-reference-link]")){
    const adds=[
      ["assets/data/vulnerabilidade/referencias/resiliencia_municipios.json","Resiliência municipal (IRM V1) · JSON para juntar ao mapa"],
      ["assets/data/vulnerabilidade/referencias/open_buildings_tiles.geojson","Open Buildings v3 · cobertura de células (GeoJSON)"],
      ["assets/data/vulnerabilidade/referencias/obitos.geojson","Óbitos · pontos válidos (GeoJSON)"],
      ["assets/data/vulnerabilidade/referencias/obitos_metadata.json","Óbitos · metadados e cobertura (JSON)"],
      ["assets/data/vulnerabilidade/referencias/obitos_source.zip","Óbitos · arquivo fonte Shapefile (ZIP)"],
      ["assets/data/vulnerabilidade/referencias/README_OBITOS.md","Óbitos · fonte, CRS e limitações"],
      ["assets/data/vulnerabilidade/referencias/README.md","Referências: resiliência, estradas, Open Buildings e óbitos"]
    ];
    adds.forEach(([href,text])=>{const a=document.createElement("a");a.href=href;a.textContent=text;a.target="_blank";a.rel="noopener";a.setAttribute("data-reference-link","");links.insertBefore(a,links.querySelector("a[href='#proveniencia']")||null);});
  }
  const pl=document.getElementById("provenienciaLista");
  if(pl && !pl.querySelector("[data-reference-provenance]")){
    const items=[
      ["Observatório da Resiliência RS: IRM V1 consolidado a partir de sete indicadores municipais; os municípios sem correspondência na fonte ficam como sem dado.","https://observatoriodaresiliencia.org/indicadores/"],
      ["DAER/RS: estradas consultadas sob demanda na janela visível; a camada não é uma estimativa de acessibilidade ou tempo de viagem.","https://daer.rs.gov.br/mapas"],
      ["Google Open Buildings v3: footprints e confiança derivados de imagens; esta interface mostra cobertura e links, não uso ou ocupação dos edifícios.","https://sites.research.google/gr/open-buildings/"],
      ["Óbitos: arquivo fornecido em EPSG:4674, publicado como pontos EPSG:4326; seis registros sem coordenada ficam fora do mapa e o ativo não informa data, causa ou identificação nominal.","assets/data/vulnerabilidade/referencias/README_OBITOS.md"]
    ];
    items.forEach(([text,href])=>{const li=document.createElement("li");li.dataset.referenceProvenance="1";const a=document.createElement("a");a.href=href;a.target="_blank";a.rel="noopener";a.textContent="fonte";li.append(document.createTextNode(text+" "),a);pl.appendChild(li);});
  }
}
function desligaCamadasReferencias(){
  Object.entries(svcLayers || {}).forEach(([k,layer])=>{
    if(layer && layer !== "carregando" && map?.hasLayer(layer)) map.removeLayer(layer);
    const btn=document.querySelector(`#svc button[data-service="${k}"]`);
    if(btn){ btn.classList.remove("on"); btn.setAttribute("aria-pressed","false"); }
  });
  if(estradasLayer && map?.hasLayer(estradasLayer)) map.removeLayer(estradasLayer);
  estradasAtiva=false;
  const roads=document.getElementById("estradasBtn");
  if(roads){ roads.classList.remove("on"); roads.setAttribute("aria-pressed","false"); roads.setAttribute("aria-busy","false"); }
  if(openBuildingsLayer && map?.hasLayer(openBuildingsLayer)) map.removeLayer(openBuildingsLayer);
  openBuildingsAtiva=false; openBuildingsResumo="";
  const buildings=document.getElementById("openBuildingsBtn");
  if(buildings){ buildings.classList.remove("on"); buildings.setAttribute("aria-pressed","false"); }
  if(obitosLayer && map?.hasLayer(obitosLayer)) map.removeLayer(obitosLayer);
  obitosAtiva=false;
  const obitos=document.getElementById("obitosBtn");
  if(obitos){ obitos.classList.remove("on"); obitos.setAttribute("aria-pressed","false"); }
  if(typeof perigoLayer !== "undefined" && perigoLayer && map?.hasLayer(perigoLayer)) map.removeLayer(perigoLayer);
  const perigo=document.querySelector("#perigo button");
  if(perigo){ perigo.classList.remove("on"); perigo.setAttribute("aria-pressed","false"); }
  atualizaReferenciaNota("Todas as camadas de referência foram desligadas.");
  atualizaPrintMeta();
}
montaReferenciasUI();
function focaDestino(link, destino){
  const el=document.getElementById(destino);
  if(!el) return;
  requestAnimationFrame(()=>{el.setAttribute("tabindex","-1");el.focus({preventScroll:true});el.scrollIntoView({block:"start",behavior:"smooth"});});
}
document.querySelectorAll(".skip-link").forEach(link=>link.addEventListener("click",e=>{
  const destino=String(link.getAttribute("href")||"").replace(/^#/ ,"");
  if(!destino) return;
  e.preventDefault();
  focaDestino(link,destino);
  history.replaceState(null,"",`#${destino}`);
}));
document.getElementById("atalhoReferencias")?.addEventListener("click",e=>{
  e.preventDefault();
  const box=document.getElementById("referenciasBox"), summary=box?.querySelector("summary");
  if(box) box.open=true;
  requestAnimationFrame(()=>{summary?.focus({preventScroll:true});box?.scrollIntoView({block:"start",behavior:"smooth"});});
});
document.getElementById("atalhoLegenda")?.addEventListener("click",e=>{e.preventDefault();focaDestino(e.currentTarget,"legendHeading");});
document.getElementById("atalhoDetalhe")?.addEventListener("click",e=>{e.preventDefault();focaDestino(e.currentTarget,"localFlow");});
document.getElementById("atalhoServicos")?.addEventListener("click",e=>{e.preventDefault();focaDestino(e.currentTarget,"servicosHeading");});
function preparaNotaReferencia(){
  const rn=document.getElementById("referenciaNota");
  if(!rn || rn.dataset.statusReady) return;
  const firstText=rn.firstChild?.textContent || rn.textContent || "";
  rn.textContent="";
  const status=document.createElement("span");
  status.id="referenciaStatus";
  status.setAttribute("role","status");
  status.setAttribute("aria-live","polite");
  status.setAttribute("aria-atomic","true");
  status.textContent=firstText;
  rn.appendChild(status);
  const source=document.createElement("span");
  source.className="reference-source";
  source.append(" Fontes e metadados:");
  const link=document.createElement("a");
  link.href="#referenciasBox"; link.textContent=" abrir a seção de fontes";
  source.appendChild(link); rn.appendChild(source);
  rn.dataset.statusReady="1";
}
preparaNotaReferencia();
function atualizaReferenciaNota(texto){
  const el=document.getElementById("referenciaStatus") || document.getElementById("referenciaNota");
  if(el)el.textContent=texto;
  atualizaLegendaReferencias();
  if(typeof atualizaPrintMeta === "function") atualizaPrintMeta();
}
const DAER_RODOVIAS_URL="https://iede.rs.gov.br/server/rest/services/DAER/Rodovias_RS/MapServer/0/query";
function bboxDaVista(){ const b=map.getBounds(); return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].map(v=>Number(v.toFixed(5))).join(","); }
function chaveTrechoDAER(layer){
  const p=layer?.feature?.properties||{};
  for(const k of ["OBJECTID","objectid","id","ID","codigo_sre","cod_sre","codigo"]){
    if(p[k] != null && String(p[k]).trim() !== "") return `${k}:${p[k]}`;
  }
  return `nome:${layer?.__previneRoadLabel||""}`;
}
function mesmoTrechoDAER(layer,pendente){
  return !!layer && !!pendente && (chaveTrechoDAER(layer)===pendente.key ||
    (!!pendente.label && layer.__previneRoadLabel===pendente.label));
}
function tentaAbrirTrechoDAERPendente(){
  const pendente=estradaPopupPendente;
  if(!pendente || !estradasAtiva) return false;
  let atual=null;
  // Quando a escolha provocou autopan, a camada antiga pode continuar no mapa
  // por alguns frames, mas será removida no próximo recarregamento. Aguarde a
  // camada nova nesses casos para não abrir um popup que desapareceria logo em
  // seguida.
  if(!pendente.forceRefresh && pendente.layer && map.hasLayer(pendente.layer)) atual=pendente.layer;
  if(!atual && estradasLayer?.eachLayer){
    estradasLayer.eachLayer(l=>{if(!atual && (!pendente.forceRefresh || pendente.reloaded) && mesmoTrechoDAER(l,pendente)) atual=l;});
  }
  if(!atual || !map.hasLayer(atual)) return false;
  estradaPopupPendente=null;
  estradaPopupTravado=true;
  atual.openPopup();
  return true;
}
function abrePopupDAERFallback(pendente){
  if(!pendente?.html || !pendente?.latlng) return false;
  estradaPopupPendente=null;
  estradaPopupTravado=true;
  const popup=L.popup(POPUP_OPTS).setLatLng(pendente.latlng).setContent(pendente.html).openOn(map);
  popup.on("remove",()=>{estradaPopupTravado=false;});
  requestAnimationFrame(()=>{
    const el=popup.getElement?.();
    if(!el) return;
    el.setAttribute("role","dialog");
    el.setAttribute("aria-label",`Estrada DAER: ${pendente.label||"trecho registrado"}`);
    el.querySelector(".leaflet-popup-close-button")?.setAttribute("aria-label","Fechar informações");
  });
  return true;
}
function agendaAberturaTrechoDAER(layer,latlng){
  const html=layer?.getPopup?.()?.getContent?.() || "";
  estradaPopupPendente={layer,key:chaveTrechoDAER(layer),label:layer?.__previneRoadLabel||"",latlng:latlng||layer?.getLatLng?.(),html,forceRefresh:true,reloaded:false};
  const tentar=(permitirFallback=false)=>{
    if(tentaAbrirTrechoDAERPendente()) return;
    if(permitirFallback && abrePopupDAERFallback(estradaPopupPendente)) return;
    if(!estradasCarregando && estradasAtiva){
      estradasUltimoBBox="";
      carregaEstradas();
    }
  };
  // Reconsulta a janela atual antes de abrir: o popup do chooser pode ter
  // provocado autopan e o layer anterior pode estar prestes a ser trocado.
  requestAnimationFrame(()=>{if(!estradasCarregando && estradasAtiva){estradasUltimoBBox="";carregaEstradas();}});
  setTimeout(()=>tentar(false),120);
  setTimeout(()=>tentar(true),700);
}
function carregaEstradas(){
  if(!estradasAtiva || estradasCarregando || estradasEscolhaAberta) return;
  if(map.getZoom()<8){ atualizaReferenciaNota("Aproxime um pouco mais (zoom 8 ou maior) para consultar as estradas DAER na janela visível."); return; }
  const bbox=bboxDaVista();
  if(bbox===estradasUltimoBBox && estradasLayer){ if(!map.hasLayer(estradasLayer)) estradasLayer.addTo(map); return; }
  estradasCarregando=true; estradasUltimoBBox=bbox;
  document.getElementById("estradasBtn")?.setAttribute("aria-busy","true");
  atualizaReferenciaNota("Carregando estradas DAER na janela visível…");
  const qs=new URLSearchParams({where:"1=1",geometry:bbox,geometryType:"esriGeometryEnvelope",inSR:"4326",spatialRel:"esriSpatialRelIntersects",outFields:"*",returnGeometry:"true",outSR:"4326",resultRecordCount:"2000",f:"geojson"});
  fetch(`${DAER_RODOVIAS_URL}?${qs.toString()}`,{credentials:"omit"}).then(r=>{if(!r.ok)throw new Error("DAER "+r.status);return r.json();}).then(gj=>{
    if(!estradasAtiva) return;
    if(estradasLayer)map.removeLayer(estradasLayer);
    estradasLayer=L.geoJSON(gj,{pane:"referencias",renderer:referenciasSvgRenderer,bubblingMouseEvents:false,style:f=>({color:"#e36c18",weight:map.getZoom()>=11?4.5:3.8,opacity:.9,lineCap:"round",lineJoin:"round"}),onEachFeature:(f,l)=>{
      const p=f.properties||{}, nome=p.nome||p.nome_rodovia||p.codigo_sre||"trecho DAER";
      l.__previneRoadLabel=nome;
      l.bindPopup(`<div class="pop"><b>${escHTML(nome)}</b><table><tr><td>Situação</td><td>${escHTML(p.situacao_fisica||"—")}</td></tr><tr><td>Administração</td><td>${escHTML(p.administracao||"—")}</td></tr><tr><td>Extensão SRE</td><td>${p.extensao_sre_km==null?"—":escHTML(p.extensao_sre_km)+" km"}</td></tr></table><small>DAER/RS · trecho registrado, não é tempo de viagem.</small>${p.cod_mun?`<button type="button" class="popup-municipio-action" data-cod-mun="${escHTML(p.cod_mun)}">abrir ficha municipal</button>`:""}</div>`);
      acessibilizaFeicaoMapa(l, `Estrada DAER: ${nome}`);
      l.on("add",()=>{const el=l.getElement?.();if(el && !el.dataset.previneRoadClick){
        el.__previneRoadLayer=l; el.dataset.previneRoadClick="1";
        el.addEventListener("click",ev=>{ev.preventDefault();ev.stopPropagation();l.openPopup();},true);
      }});
      l.on("click", e=>{L.DomEvent.stop(e);l.openPopup();});
      l.on("popupopen",()=>{estradaPopupTravado=true;acessibilizaPopup(l,`Estrada DAER: ${nome}`);adicionaAcaoMunicipioPopup(l,p.cod_mun);});
      l.on("popupclose",()=>{estradaPopupTravado=false;});
    }}).addTo(map);
    if(estradaPopupPendente) estradaPopupPendente.reloaded=true;
    setTimeout(tentaAbrirTrechoDAERPendente,0);
    const truncado=!!gj.exceededTransferLimit || (gj.features?.length||0)>=2000;
    atualizaReferenciaNota(`${fmt(gj.features?.length||0)} trecho(s) DAER na janela visível${truncado?" (limite da consulta atingido; aproxime o mapa)":""}; não é recorte da bacia. Fonte oficial; mova o mapa para atualizar.`);
    document.getElementById("estradasBtn")?.focus({preventScroll:true});
    if (estradasAtiva && bboxDaVista() !== bbox && !estradaPopupPendente && !estradaPopupTravado){
      estradasUltimoBBox = "";
      setTimeout(()=>{ if (estradasAtiva) carregaEstradas(); }, 0);
    }
  }).catch(()=>{
    estradasUltimoBBox="";
    estradasAtiva=false;
    const b=document.getElementById("estradasBtn");
    b?.setAttribute("aria-pressed","false"); b?.classList.remove("on");
    atualizaReferenciaNota("Não foi possível carregar as estradas DAER agora. A camada foi desligada; tente novamente.");
  }).finally(()=>{estradasCarregando=false;document.getElementById("estradasBtn")?.setAttribute("aria-busy","false");});
}
document.getElementById("estradasBtn")?.addEventListener("click",()=>{
  const b=document.getElementById("estradasBtn"); estradasAtiva=!estradasAtiva; b.setAttribute("aria-pressed",estradasAtiva?"true":"false"); b.classList.toggle("on",estradasAtiva);
  if(!estradasAtiva){b.setAttribute("aria-busy","false");estradaPopupPendente=null;estradaPopupTravado=false;if(estradasLayer)map.removeLayer(estradasLayer);atualizaReferenciaNota("Estradas DAER desligadas.");return;}
  carregaEstradas();
});
map.on("moveend",()=>{if(estradasAtiva && !estradaPopupTravado)carregaEstradas();});
function abreEscolhaReferenciaSobreposta(road,obitos,latlng){
  const pontos=(Array.isArray(obitos)?obitos:[obitos]).filter(Boolean);
  if(!pontos.length){ if(road?.openPopup) road.openPopup(); return; }
  estradasEscolhaAberta=true;
  const itens=`<li><button type="button" data-ref-choice="road">Estrada DAER · ${escHTML(road.__previneRoadLabel||"trecho registrado")}</button></li>`+
    pontos.map((p,i)=>`<li><button type="button" data-ref-choice="obito" data-obito-index="${i}">${escHTML(p.__previneObitoLabel||`Óbito · registro ${i+1}`)}</button></li>`).join("");
  const chooser=L.popup(POPUP_OPTS).setLatLng(latlng).setContent(`<div class="pop"><b>Mais de uma referência neste ponto</b><br><small>Estrada DAER e ${fmt(pontos.length)} ${pontos.length===1?"registro de óbito":"registros de óbito"}. Escolha o que deseja consultar:</small><ul class="svc-overlap-list">${itens}</ul></div>`).openOn(map);
  chooser.on("remove",()=>{estradasEscolhaAberta=false;});
  requestAnimationFrame(()=>{
    const el=chooser.getElement?.();
    if(!el)return;
    el.setAttribute("role","dialog");el.setAttribute("aria-label","Escolha de referência sobreposta");
    el.querySelectorAll("[data-ref-choice]").forEach(btn=>btn.addEventListener("click",ev=>{
      ev.preventDefault();ev.stopPropagation();const escolhido=btn.dataset.refChoice==="obito"?pontos[Number(btn.dataset.obitoIndex)]:road;
      estradasEscolhaAberta=false;
      map.closePopup();
      if(btn.dataset.refChoice==="obito") requestAnimationFrame(()=>escolhido?.openPopup());
      else {
        // A consulta DAER pode substituir a camada durante o autopan do
        // popup. Abra a ficha do trecho como popup independente, usando o
        // conteúdo já capturado, para que a escolha não desapareça quando a
        // janela visível for atualizada.
        const pendente={
          key:chaveTrechoDAER(escolhido),
          label:escolhido.__previneRoadLabel||"",
          latlng,
          html:escolhido.getPopup?.()?.getContent?.()||""
        };
        estradaPopupPendente=null;
        requestAnimationFrame(()=>abrePopupDAERFallback(pendente));
      }
    }));
    el.querySelector("button")?.focus({preventScroll:true});
  });
}
// Em telas pequenas um clique na linha pode atingir primeiro o polígono
// municipal subjacente. A captura no mapa reconstrói o alvo geométrico DAER
// antes do bubbling e abre o trecho correto sem alterar a seleção municipal.
map.getContainer().addEventListener("click",ev=>{
  if(!estradasAtiva || !estradasLayer || !map.hasLayer(estradasLayer)) return;
  if(ev.target?.closest?.(".leaflet-popup")) return;
  const rect=map.getContainer().getBoundingClientRect();
  const cp=L.point(ev.clientX-rect.left,ev.clientY-rect.top);
  const lp=map.containerPointToLayerPoint(cp);
  let hit=null;
  estradasLayer.eachLayer(l=>{if(!hit && typeof l._containsPoint === "function" && l._containsPoint(lp)) hit=l;});
  let hitObito=null;
  if(obitosAtiva && obitosLayer && map.hasLayer(obitosLayer)) obitosLayer.eachLayer(l=>{
    const el=l.getElement?.();
    const visivel=!el || (el.style.display!=="none" && el.getAttribute("aria-hidden")!=="true");
    if(!hitObito && visivel && typeof l._containsPoint === "function" && l._containsPoint(lp)) hitObito=l;
  });
  if(hit && hitObito){ev.preventDefault();ev.stopImmediatePropagation();abreEscolhaReferenciaSobreposta(hit,obitosNoMesmoPonto(hitObito),map.containerPointToLatLng(cp));return;}
  const alvoObito=ev.target?.closest?.(".obitos-marker")?.__previneObitoLayer;
  if(alvoObito){ev.preventDefault();ev.stopImmediatePropagation();abreEscolhaObitos(obitosNoMesmoPonto(alvoObito),map.containerPointToLatLng(cp));return;}
  if(hit){ev.preventDefault();ev.stopImmediatePropagation();hit.openPopup();}
},true);

function carregaOpenBuildings(){
  const b=document.getElementById("openBuildingsBtn");
  if(openBuildingsLayer){const liga=!map.hasLayer(openBuildingsLayer);liga?openBuildingsLayer.addTo(map):map.removeLayer(openBuildingsLayer);openBuildingsAtiva=liga;b?.setAttribute("aria-pressed",liga?"true":"false");b?.classList.toggle("on",liga);atualizaReferenciaNota(liga?(openBuildingsResumo||"Cobertura Open Buildings ligada: o contorno tracejado é uma célula S2, não um prédio."):"Cobertura Open Buildings desligada.");return;}
  if(b){b.disabled=true;b.setAttribute("aria-busy","true");} atualizaReferenciaNota("Carregando células públicas do Open Buildings v3…");
  carrega("referencias/open_buildings_tiles.geojson").then(gj=>{
    openBuildingsLayer=L.geoJSON(gj,{pane:"openBuildings",renderer:openBuildingsSvgRenderer,style:{color:"#111827",weight:2.4,dashArray:"8 5",fillColor:"#67b7c9",fillOpacity:0},onEachFeature:(f,l)=>{const p=f.properties||{};const tamanho=p.size_mb==null?"tamanho não informado":`${fmt(+p.size_mb)} MB externo`;const conf90=p.building_count_90pct==null?"—":fmt(+p.building_count_90pct);const limiar=p.confidence_threshold_90pct==null?"—":Number(p.confidence_threshold_90pct).toLocaleString("pt-BR",{style:"percent",maximumFractionDigits:1});l.bindPopup(`<div class="pop"><b>Open Buildings v3 · célula de cobertura S2 ${escHTML(p.tile_id||"—")}</b><table><tr><th scope="row">Tipo</th><td>célula de cobertura, não edificação individual</td></tr><tr><th scope="row">Edifícios estimados</th><td>${p.building_count==null?"—":fmt(+p.building_count)} na célula inteira</td></tr><tr><th scope="row">Confiança ≥90%</th><td>${conf90} edifícios estimados · limiar ${limiar}</td></tr><tr><th scope="row">Imagens</th><td>${escHTML(p.vintage_imagery||"vintage não informado")}</td></tr><tr><th scope="row">Download</th><td><a href="${escHTML(p.tile_url||"#")}" target="_blank" rel="noopener">abrir download externo · ${escHTML(tamanho)}</a></td></tr></table><small>O contorno tracejado mostra a célula S2 inteira disponível; os footprints são estimativas derivadas de imagens e não indicam uso, ocupação ou endereço.</small></div>`);acessibilizaFeicaoMapa(l,`Célula de cobertura Open Buildings ${p.tile_id||""}`);l.on("click", e=>L.DomEvent.stop(e));l.on("popupopen",()=>acessibilizaPopup(l,`Célula de cobertura Open Buildings ${p.tile_id||""}`));}}).addTo(map);
    openBuildingsAtiva=true; openBuildingsResumo=resumoOpenBuildings(gj); b?.removeAttribute("disabled");b?.setAttribute("aria-busy","false");b?.setAttribute("aria-pressed","true");b?.classList.add("on");
    atualizaReferenciaNota(openBuildingsResumo);
    b?.focus({preventScroll:true});
  }).catch(()=>{if(b){b.disabled=false;b.setAttribute("aria-busy","false");b.focus({preventScroll:true});}atualizaReferenciaNota("Não foi possível carregar o catálogo Open Buildings.");});
}
document.getElementById("openBuildingsBtn")?.addEventListener("click",carregaOpenBuildings);

// Registros de óbitos fornecidos pelo usuário. O arquivo original tem 185
// linhas, mas seis não possuem coordenadas; os 179 pontos válidos são
// publicados como referência espacial, sem inventar data, causa ou identidade.
function aplicaFiltroObitos(){
  if(!obitosLayer) return;
  const somente=!!document.getElementById("obitosSomenteBacia")?.checked;
  obitosLayer.eachLayer(l=>{
    const dentro=Number(l.feature?.properties?.na_bacia_publicada)===1;
    const ocultar=somente && !dentro;
    const el=l.getElement?.();
    if(el){el.style.display=ocultar?"none":"";el.setAttribute("aria-hidden",ocultar?"true":"false");el.setAttribute("tabindex",ocultar?"-1":"0");}
  });
}
function notaObitos(meta, gj, layer){
  const total = Number(meta?.registros_fonte) || (gj?.features?.length || 0);
  const validos = Number(meta?.coordenadas_validas_publicadas) || (gj?.features?.length || 0);
  const semCoord = Number(meta?.registros_sem_coordenada) || Math.max(0,total-validos);
  const dentro = Number(meta?.registros_dentro_bacia_publicada);
  const dentroTxt = Number.isFinite(dentro) ? `; ${fmt(dentro)} dentro da bacia publicada` : "";
  const somente=!!document.getElementById("obitosSomenteBacia")?.checked;
  const visiveis = layer ? layer.getLayers().filter(x=>x.getLatLng && map.getBounds().contains(x.getLatLng()) && (!somente || Number(x.feature?.properties?.na_bacia_publicada)===1)).length : (somente && Number.isFinite(dentro) ? dentro : validos);
  return `Óbitos: ${quantidade(validos,"pontos")} válidos no arquivo${dentroTxt}; ${quantidade(semCoord,"registros")} de origem sem coordenada; ${quantidade(visiveis,"pontos")} na janela atual. O ativo não informa data, causa ou identificação nominal.`;
}
function chavePontoObito(layer){
  const ll=layer?.getLatLng?.();
  return ll ? `${Number(ll.lat).toFixed(6)}|${Number(ll.lng).toFixed(6)}` : "";
}
function obitosNoMesmoPonto(layer){
  const chave=chavePontoObito(layer);
  if(!chave || !obitosLayer?.eachLayer) return layer ? [layer] : [];
  const encontrados=[];
  obitosLayer.eachLayer(outro=>{if(chavePontoObito(outro)===chave) encontrados.push(outro);});
  return encontrados.length ? encontrados : [layer];
}
function abreEscolhaObitos(pontos, latlng){
  if(!pontos?.length) return;
  if(pontos.length===1){pontos[0].openPopup();return;}
  const chooser=L.popup(POPUP_OPTS).setLatLng(latlng || pontos[0].getLatLng()).setContent(`<div class="pop"><b>${fmt(pontos.length)} registros de óbito neste ponto</b><br><small>Escolha o registro para consultar. Os pontos compartilham coordenadas no arquivo publicado.</small><ul class="svc-overlap-list">${pontos.map((p,i)=>`<li><button type="button" data-obito-choice="${i}">${escHTML(p.__previneObitoLabel||"Óbito · registro")}</button></li>`).join("")}</ul></div>`).openOn(map);
  requestAnimationFrame(()=>{
    const el=chooser.getElement?.(); if(!el)return;
    el.setAttribute("role","dialog"); el.setAttribute("aria-label",`${pontos.length} registros de óbito no mesmo ponto`);
    el.querySelectorAll("[data-obito-choice]").forEach(btn=>btn.addEventListener("click",ev=>{ev.preventDefault();ev.stopPropagation();const escolhido=pontos[Number(btn.dataset.obitoChoice)];map.closePopup();requestAnimationFrame(()=>escolhido?.openPopup());}));
    el.querySelector("button")?.focus({preventScroll:true});
  });
}
function carregaObitos(){
  const b=document.getElementById("obitosBtn");
  if(obitosCarregando) return;
  if(obitosLayer){
    const liga=!map.hasLayer(obitosLayer);
    liga ? obitosLayer.addTo(map) : map.removeLayer(obitosLayer);
    obitosAtiva=liga;
    if(liga) aplicaFiltroObitos();
    b?.setAttribute("aria-pressed",liga?"true":"false");
    b?.classList.toggle("on",liga);
    atualizaReferenciaNota(liga ? notaObitos(obitosMeta, null, obitosLayer) : "Óbitos desligado.");
    atualizaPrintMeta();
    return;
  }
  obitosCarregando=true;
  if(b){b.disabled=true;b.setAttribute("aria-busy","true");}
  atualizaReferenciaNota("Carregando registros de óbitos…");
  Promise.all([
    carrega("referencias/obitos.geojson"),
    carrega("referencias/obitos_metadata.json").catch(()=>({}))
  ]).then(([gj,meta])=>{
    obitosMeta=meta||{};
    obitosLayer=L.geoJSON(gj,{pane:"referencias",renderer:referenciasSvgRenderer,pointToLayer:(f,ll)=>L.circleMarker(ll,{pane:"referencias",renderer:referenciasSvgRenderer,radius:5.5,className:"obitos-marker",color:"#7d1e33",weight:1.6,fillColor:"#d9485f",fillOpacity:.9}),onEachFeature:(f,l)=>{
      const p=f.properties||{};
      const id=p.registro_id==null?"—":String(p.registro_id);
      const lat=p.latitude==null?"—":Number(p.latitude).toFixed(6);
      const lon=p.longitude==null?"—":Number(p.longitude).toFixed(6);
      const rec=Number(p.na_bacia_publicada)===1 ? "dentro da bacia publicada" : "fora da bacia publicada";
      const rotulo=`Óbito · registro ${id}`;
      l.__previneObitoLabel=rotulo;
      l.bindPopup(`<div class="pop"><b>${escHTML(rotulo)}</b><table><tr><th scope="row">Latitude</th><td>${escHTML(lat)}</td></tr><tr><th scope="row">Longitude</th><td>${escHTML(lon)}</td></tr><tr><th scope="row">Recorte</th><td>${escHTML(rec)}</td></tr></table><small>Arquivo fornecido em EPSG:4674, publicado em EPSG:4326. O ativo não traz data, causa, município ou identificação nominal.</small></div>`);
      acessibilizaFeicaoMapa(l,rotulo);
      l.on("add",()=>{const el=l.getElement?.();if(el)el.__previneObitoLayer=l;});
      l.on("click", e=>{L.DomEvent.stop(e);abreEscolhaObitos(obitosNoMesmoPonto(l),e.latlng||l.getLatLng());});
      l.on("popupopen",()=>acessibilizaPopup(l,rotulo));
    }}).addTo(map);
    obitosAtiva=true;
    aplicaFiltroObitos();
    b?.removeAttribute("disabled"); b?.setAttribute("aria-busy","false"); b?.setAttribute("aria-pressed","true"); b?.classList.add("on");
    b?.setAttribute("title",notaObitos(meta,gj,obitosLayer));
    atualizaReferenciaNota(notaObitos(meta,gj,obitosLayer));
    atualizaPrintMeta();
    b?.focus({preventScroll:true});
  }).catch(()=>{
    obitosLayer=null; obitosAtiva=false;
    if(b){b.disabled=false;b.setAttribute("aria-busy","false");b.setAttribute("aria-pressed","false");b.title="camada de óbitos indisponível; clique para tentar novamente";}
    mostraErroDependencia("Camada de óbitos indisponível nesta atualização."); b?.focus({preventScroll:true});
  }).finally(()=>{obitosCarregando=false;b?.setAttribute("aria-busy","false");});
}
document.getElementById("obitosBtn")?.addEventListener("click",carregaObitos);

// véu sobre tudo, menos o RS (buraco recortado no contorno do estado)
carrega("rs_contorno.geojson").then(gj=>{
  const geom = gj.features[0].geometry;
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  const buracos = polys.map(p => p[0].map(c => [c[1], c[0]]));   // anel externo de cada polígono, em lat,lng
  const mundo = [[-85,-200],[-85,200],[85,200],[85,-200]];
  L.polygon([mundo, ...buracos], {pane:"mascara", stroke:false,
             fillColor:"#eef3f1", fillOpacity:0.7, interactive:false}).addTo(map);
  L.geoJSON(gj, {pane:"mascara", interactive:false,
             style:{color:"#8a9a91", weight:1, fill:false}}).addTo(map);
}).catch(()=>{});

// mini-mapa de localização: o RS com a SILHUETA da bacia destacada
const inset = L.map("inset", {zoomControl:false, attributionControl:true, dragging:false,
  scrollWheelZoom:false, doubleClickZoom:false, boxZoom:false, keyboard:false, touchZoom:false});
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom:8,
  referrerPolicy:"strict-origin-when-cross-origin",
  attribution:"&copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a> contributors"
}).addTo(inset);
inset.fitBounds([[-33.9,-57.7],[-27.0,-49.5]]);
carrega("rs_contorno.geojson").then(gj=>{     // contorno do estado (gerado pelo robô)
  L.geoJSON(gj, {style:{color:"#8a9a91", weight:1, fillColor:"#c9d4cd", fillOpacity:.5}}).addTo(inset);
}).catch(()=>{});
carrega("bacia.geojson").then(gj=>{           // a bacia em si, preenchida em verde
  L.geoJSON(gj, {pane:"bacia", interactive:false,
    style:{color:"#0c2a22", weight:2.2, dashArray:"8 5", fill:false}}).addTo(map);
  L.geoJSON(gj, {style:{color:"#0c2a22", weight:1.4, fillColor:"#155c47", fillOpacity:.9}}).addTo(inset);
}).catch(()=>{});

carrega("municipios.geojson").then(gj=>{
  munData = gj;
  const loading=document.getElementById("mapLoading");
  if(loading) loading.hidden=true;
  munData.features.forEach(f=>{ f.properties.resiliencia = null; f.properties.irm_status = "unknown"; });
  carrega("referencias/agregados_taquari_indicadores.json").then(r=>{
    agregadosData = r;
    fundeAgregados(r);
    agregadosOk = true;
    revelaOpcionais();
    if (munLayer || setLayer) repinta();
  }).catch(()=>{
    agregadosOk = false;
    informa("Os agregados municipais adicionais não carregaram; os indicadores opcionais ficam ocultos.");
    revelaOpcionais();
  });
  carrega("referencias/resiliencia_municipios.json").then(r=>{
    resilienciaData = r;
    const by = {};
    (r.features || r.municipios || []).forEach(m=>{ by[String(m.cod_mun)] = m; });
    munData.features.forEach(f=>{
      const m = by[String(f.properties.cod_mun)];
      if (m) Object.assign(f.properties, m, {resiliencia:m.irm_faixa || null});
    });
    resilienciaOk = true;
    revelaOpcionais();
    if (munLayer || setLayer) repinta();
  }).catch(()=>{ resilienciaOk = false; revelaOpcionais(); informa("IRM indisponível no momento; o indicador foi ocultado até a fonte responder."); });
  configuraPercentual(INDS.find(d=>d.k===ind));
  munLayer = L.geoJSON(gj, {renderer:L.svg(),
    onEachFeature: (f,l)=>{
      const p = f.properties;
      acessibilizaFeicaoMapa(l, `Município: ${p.nome || p.cod_mun || "selecionado"}`);
      l.bindPopup(()=>popup(p,
        ` <span style="color:#5c6b63;font-size:11px">· ${fmt(p.pct_na_bacia)}% na bacia · ${escHTML(rotuloPopBacia(p))}</span>`));
      l.bindTooltip(p.nome, {permanent:true, direction:"center", className:"mun-lbl"});
      l.on("click", encaminhaCliqueSelecao);
      l.on("dblclick", e=>{ if(selectionMode){ L.DomEvent.stop(e); return; } abreMunicipio(p.cod_mun); });
      l.on("popupopen", ()=>{
        document.getElementById("map")?.classList.add("popup-open");
        const el = l.getPopup().getElement();
        acessibilizaPopup(l, `Informações de ${p.nome}`);
        const localStatus=document.getElementById("localFlowStatus");
        if(localStatus) localStatus.innerHTML=`<strong>${escHTML(p.nome)}</strong> selecionado · clique em “${rotuloAcaoDetalhe()}” para abrir o detalhe local e ${descricaoAcaoDetalhe()}.`;
        if (!el) return;
        const more=el.querySelector(".popup-more");
        if (more && !more.dataset.viewportGuard){
          more.addEventListener("toggle",()=>requestAnimationFrame(()=>mantemPopupVisivel(l)));
          more.dataset.viewportGuard="1";
        }
        if (el.querySelector(".abre")){ requestAnimationFrame(()=>mantemPopupVisivel(l)); return; }
        const btn = document.createElement("button");
         btn.className = "abre primary"; btn.type = "button"; btn.dataset.codMun = String(p.cod_mun); btn.dataset.nomeMun = p.nome; btn.textContent = `${rotuloAcaoDetalhe()} →`;
        btn.setAttribute("aria-label", `${rotuloAcaoDetalhe()} de ${p.nome}`);
        btn.onclick = ()=>{ detalheFocoPendente = document.activeElement === btn; map.closePopup(); abreMunicipio(p.cod_mun); };
         const slot = el.querySelector(".popup-action-slot") || el.querySelector(".pop");
         slot?.appendChild(btn);
         requestAnimationFrame(()=>mantemPopupVisivel(l));
      });
      l.on("popupclose",()=>document.getElementById("map")?.classList.remove("popup-open"));
    }
  }).addTo(map);
  map.fitBounds(munLayer.getBounds(), {padding:[10,10]});
  sincronizaCamadaUI();
  pintaMunicipios();
  revelaOpcionais();
  if(!municipioInicial) restauraSelecaoURL();
  map.on("zoomend", aplicaLabels);
  map.on("moveend", aplicaLabels);
  aplicaLabels();
  const popB = gj.features.reduce((s,f)=>s+(+f.properties.pop_bacia||0),0);
  document.getElementById("subtit").textContent =
    `Censo IBGE 2022 · ${gj.features.length} municípios · ${(popB/1e6).toLocaleString("pt-BR",{maximumFractionDigits:2})} milhão de pessoas em setores representativos da bacia · fontes complementares têm ano próprio`;

  const sel = document.getElementById("busca");
  gj.features.map(f=>f.properties).sort((a,b)=>a.nome.localeCompare(b.nome,"pt")).forEach(p=>{
    const o = document.createElement("option");
    o.value = p.cod_mun; o.textContent = p.nome;
    sel.appendChild(o);
  });
  sel.onchange = ()=>{ if (sel.value) abreMunicipio(sel.value); };
  atualizaDownloads();

  // funde a contagem de serviços por município (robô) para o mapa de densidade
  carrega("contagem_municipios.json", SERV).then(cj=>{
    servicosCaptura = cj.gerado_em_utc || "";
    const porCod = {};
    (cj.municipios||[]).forEach(m=>{ porCod[String(m.cod_mun)] = m; });
    munData.features.forEach(f=>{
      const c = porCod[String(f.properties.cod_mun)] || {};
      for (const tipo of ["ubs","hospitais","escolas","bombeiros"]){
        const raw = c[tipo];
        const conhecido = raw !== null && raw !== undefined && raw !== "" && Number.isFinite(Number(raw));
        f.properties[`svc_${tipo}`] = conhecido ? Number(raw) : null;
        f.properties[`svc_${tipo}_status`] = c[`${tipo}_status`] || (conhecido ? "published" : "unknown");
      }
    });
    servicosOk = true;
    atualizaNotaServico();
    revelaOpcionais();
    if (munLayer || setLayer) repinta();
  }).catch(()=>{
    servicosOk = false;
    informa("Os cadastros IEDE não carregaram; a exportação seguirá sem essas contagens.");
    mostraErroDependencia("Cadastro IEDE indisponível. Os indicadores de serviços podem ficar incompletos.");
  }).finally(()=>{
    servicosResolvidos = true;
    atualizaDownloads();
  });

  fundeICM();   // se o ICM já tiver carregado, funde as faixas agora
  const linkMunicipalOnly = !!municipioInicial && !!indInicial?.municipalOnly;
  if (linkMunicipalOnly){
    // Links compartilhados de PcD/TEA (ou outro agregado municipal) não
    // devem abrir um mapa local neutro. Normalizamos para a visão municipal,
    // onde o agregado tem significado e sua unidade/denominador ficam claros.
    camada = "setor";
    sincronizaCamadaUI();
    atualizaEscopoDados();
    repinta();
    sincronizaURL();
    informa(`${indInicial.nome} é um agregado municipal; a visão municipal foi aberta. Para população ou domicílios locais, escolha setor ou a Grade IBGE.`);
  } else if (municipioInicial && munData.features.some(f=>String(f.properties.cod_mun)===String(municipioInicial))){
    abreMunicipio(String(municipioInicial));
  } else {
    sincronizaURL();
  }
}).catch(()=>{
  const loading=document.getElementById("mapLoading");
  if(loading){loading.hidden=false;loading.textContent="Não foi possível carregar os municípios. Tente novamente.";}
  informa("Os dados municipais não carregaram. Verifique a conexão e tente novamente.");
  mostraErroDependencia("Dados principais indisponíveis; o mapa não pode ser montado nesta atualização.");
});

carrega("downloads/catalogo.json").then(d=>{
  catalogoData = d;
  const c = d.contagens || {};
  const resumoDataset={summaryMunicipios:c.municipios,summarySetores:c.setores_na_bacia,summaryGrade:c.celulas_grade_na_bacia};
  Object.entries(resumoDataset).forEach(([id,value])=>{const el=document.getElementById(id);if(el&&value!=null)el.textContent=fmt(value);});
  const dt = d.gerado_em_utc ? new Date(d.gerado_em_utc).toLocaleDateString("pt-BR") : "";
  document.getElementById("downloadMeta").textContent =
    `${fmt(c.municipios||0)} municípios · ${fmt(c.setores_na_bacia||0)} setores na bacia` +
    (dt ? ` · pacote gerado em ${dt}` : "");
  const q=d.qualidade||{};
  const cm=document.getElementById("completudeMeta");
  if(cm)cm.textContent=`${fmt(q.setores_com_dado_suprimido||0)} setor(es) com algum campo não publicado; consulte o catálogo para a definição dos campos.`;
  const sv=d.cobertura_servicos||{}, sn=document.getElementById("servicoNota");
  if(sn){
    const resumo=Object.entries(sv).map(([k,v])=>`${k}: ${quantidade(v.pontos_publicados||0,"pontos")}, ${quantidade(v.municipios_sem_ponto_na_camada||0,"municípios")} sem ponto publicado`).join(" · ");
    sn.dataset.resumo=resumo;
    atualizaNotaServico();
  }
  const borda=d.recorte_bacia?.municipios_area_pct_com_pop_bacia_zero||[];
  const lista=document.getElementById("provenienciaLista");
  if(lista && borda.length){
    const li=document.createElement("li"); li.textContent=`Revisão de borda: ${borda.map(x=>x.nome).join(" e ")} têm área intersectada, mas nenhum ponto representativo setorial no recorte atual; isso não prova população zero na bacia.`; lista.insertBefore(li,lista.firstElementChild);
  }
  if (munLayer) repinta();
}).catch(()=>{
  document.getElementById("downloadMeta").textContent = "Catálogo indisponível nesta atualização.";
  const cm=document.getElementById("completudeMeta"); if(cm)cm.textContent="Catálogo de qualidade indisponível; os valores continuam separados por escala, mas a completude não foi confirmada.";
});

// contorno oficial da bacia (gerado pelo robô; se ainda não existir, segue sem)
carrega("bacia.geojson").then(gj=>{
  L.geoJSON(gj, {pane:"bacia", interactive:false, style:{fill:false, color:"#0c2a22", weight:2.2, dashArray:"6 4"}}).addTo(map);
}).catch(()=>{});

// camadas de serviços públicos (robô do IEDE) — carregadas sob demanda
const SVC = [
  {k:"hospitais", nome:"Hospitais", cor:"#d73027", letra:"H"},
  {k:"ubs",       nome:"Unidades de saúde", cor:"#2166ac", letra:"U"},
  {k:"escolas",   nome:"Escolas",   cor:"#fdae61", letra:"E"},
  {k:"bombeiros", nome:"Bombeiros", cor:"#7b3294", letra:"B"},
  {k:"abrigos",   nome:"Abrigos cadastrados", cor:"#008c95", letra:"A"},
];
const svcLayers = {};
function pontosServicosProximos(marker, clickPoint){
  if(!marker?.getLatLng || !map) return [marker];
  const origem=clickPoint || map.latLngToContainerPoint(marker.getLatLng());
  const encontrados=[];
  // Em um clique de mouse, consulta a pilha DOM no ponto exato. Isso alcança
  // ícones que ficaram atrás do marcador superior, mesmo quando seus centros
  // não coincidem perfeitamente.
  if(clickPoint && document.elementsFromPoint){
    const rect=map.getContainer().getBoundingClientRect();
    const pilha=document.elementsFromPoint(rect.left+clickPoint.x, rect.top+clickPoint.y)
      .map(el=>el.closest?.(".leaflet-marker-icon")?.__previneServiceMarker)
      .filter(Boolean);
    pilha.forEach(x=>{if(!encontrados.includes(x))encontrados.push(x);});
    if(encontrados.length>1) return encontrados;
  }
  Object.values(svcLayers).forEach(layer=>{
    if(!layer || layer === "carregando" || !map.hasLayer(layer) || !layer.eachLayer) return;
    layer.eachLayer(outro=>{
      if(!outro?.getLatLng) return;
      const p=map.latLngToContainerPoint(outro.getLatLng());
      // Fallback para teclado/engines sem pilha DOM: cobre o diâmetro visual
      // do ícone, sem o raio excessivo que agrupava bairros inteiros.
      if(origem.distanceTo(p)<=16 && !encontrados.includes(outro)) encontrados.push(outro);
    });
  });
  return encontrados.length ? encontrados : [marker];
}
function htmlEscolhaPontosServicos(pontos){
  return `<div class="pop"><b>Mais de um ponto neste local</b><br><small>Escolha qual cadastro deseja consultar:</small><ul class="svc-overlap-list">${pontos.map((p,i)=>`<li><button type="button" data-svc-choice="${i}">${escHTML(p._svcRotulo||"Ponto cadastrado")}</button></li>`).join("")}</ul><small>Os pontos podem compartilhar coordenadas; a escolha não altera os dados publicados.</small></div>`;
}
function encontraServicoAtual(marker){
  if(marker && map.hasLayer(marker)) return marker;
  const rotulo=marker?._svcRotulo;
  if(!rotulo) return null;
  let atual=null;
  Object.values(svcLayers).forEach(layer=>{
    if(atual || !layer || layer === "carregando" || !map.hasLayer(layer) || !layer.eachLayer) return;
    layer.eachLayer(l=>{if(!atual && l?._svcRotulo===rotulo) atual=l;});
  });
  return atual;
}
function agendaPopupServico(marker){
  let abriu=false;
  const tentar=()=>{
    const atual=encontraServicoAtual(marker);
    if(abriu || !atual) return abriu;
    abriu=true;
    abrePopupServico(atual,true);
    return true;
  };
  const depoisDoFechamento=()=>requestAnimationFrame(()=>{if(!tentar())setTimeout(tentar,80);});
  map.once("popupclose", depoisDoFechamento);
  map.closePopup();
  depoisDoFechamento();
  setTimeout(tentar,300);
}
function abrePopupServico(marker, direto=false, clickPoint){
  const pontos=direto ? [marker] : pontosServicosProximos(marker, clickPoint);
  marker._svcEscolhas=pontos.length>1 ? pontos : null;
  const html=marker._svcEscolhas ? htmlEscolhaPontosServicos(pontos) : marker._svcHtml;
  marker.unbindPopup?.();
  marker.bindPopup(html, POPUP_OPTS).openPopup();
}
SVC.forEach(s=>{
  const b = document.createElement("button");
  b.dataset.service = s.k;
  b.type = "button"; b.setAttribute("aria-pressed", "false"); b.setAttribute("aria-busy", "false");
  b.innerHTML = `<span class="svc-key svc-${s.k}" aria-hidden="true">${s.letra}</span> ${s.nome} · pontos`;
  b.onclick = ()=>{
    const focoAntes = document.activeElement === b;
    if (svcLayers[s.k] === "carregando") return;
    if (svcLayers[s.k]){                 // já carregada: só liga/desliga
      if (map.hasLayer(svcLayers[s.k])){ map.removeLayer(svcLayers[s.k]); b.classList.remove("on"); b.setAttribute("aria-pressed","false"); }
      else { svcLayers[s.k].addTo(map); b.classList.add("on"); b.setAttribute("aria-pressed","true"); }
      atualizaLegendaReferencias();
      atualizaPrintMeta();
      return;
    }
    svcLayers[s.k] = "carregando";
    b.disabled = true; b.setAttribute("aria-busy", "true");
    carrega(`${s.k}.geojson`, SERV).then(gj=>{
      svcLayers[s.k] = L.geoJSON(gj, {
        pane: "servicos",
        pointToLayer: (f,ll)=>{
          const nome = f.properties?.nome || s.nome;
          const municipio = f.properties?.municipio || "município não informado";
          const rotulo = `${s.nome} — ${nome}, ${municipio}`;
          const marker = L.marker(ll, {pane:"servicos", title:rotulo, alt:rotulo,
            icon:L.divIcon({className:"svc-marker-wrap",html:`<span class="svc-marker svc-${s.k}" aria-hidden="true">${s.letra}</span>`,iconSize:[28,28],iconAnchor:[14,14]})});
          marker.__previneOpenPopup=()=>abrePopupServico(marker);
          acessibilizaFeicaoMapa(marker, rotulo);
          marker.on("add", ()=>{
            const el = marker.getElement?.();
            if (el){ el.setAttribute("aria-label", rotulo); el.setAttribute("title", rotulo); el.__previneServiceMarker=marker; }
          });
          return marker;
        },
        onEachFeature: (f,l)=>{
          const codMun=f.properties?.cod_mun ? String(f.properties.cod_mun) : "";
          const nomeMun=f.properties?.municipio || "município não informado";
          const nomePonto=f.properties.nome || s.nome;
          const rotuloPonto=`${s.nome} — ${nomePonto}, ${nomeMun}`;
          l._svcRotulo=rotuloPonto;
          l._svcHtml=
          `<div class="pop"><b>${escHTML(nomePonto)}</b><br>` +
          `<span style="font-size:11px;color:#5c6b63">${escHTML(s.nome)} · ${escHTML(nomeMun)}</span><br>`+
          `<small class="partial-note">ponto cadastrado no IEDE-RS; não é inventário completo</small>`+
          (codMun ? `<button type="button" class="popup-municipio-action" data-cod-mun="${escHTML(codMun)}">abrir ficha municipal</button>` : "")+
          `</div>`;
          l.on("click", e=>{L.DomEvent.stop(e);abrePopupServico(l,false,e.containerPoint);});
          l.on("popupopen", ()=>{
            const popupEl=l.getPopup()?.getElement?.();
            const escolhas=l._svcEscolhas;
            acessibilizaPopup(l, escolhas ? "Escolha de pontos de serviço sobrepostos" : `Ponto cadastrado: ${nomePonto}`);
            if(escolhas){
              popupEl?.querySelectorAll("[data-svc-choice]").forEach(btn=>btn.addEventListener("click", ev=>{
                ev.preventDefault(); ev.stopPropagation();
                const escolhido=escolhas[Number(btn.dataset.svcChoice)];
                if(escolhido) agendaPopupServico(escolhido);
              }));
              return;
            }
            const btn=popupEl?.querySelector(".popup-municipio-action");
            if(btn && !btn.dataset.bound){btn.dataset.bound="1";btn.onclick=()=>{map.closePopup();document.getElementById("busca").value=codMun;abreMunicipio(codMun);};}
          });
        }
      }).addTo(map);
      b.disabled = false; b.setAttribute("aria-busy", "false"); b.classList.add("on");
      b.dataset.erro = ""; b.setAttribute("aria-pressed", "true");
      const total = Array.isArray(gj.features) ? gj.features.length : 0;
      const visiveis = svcLayers[s.k].getLayers().filter(x=>x.getLatLng && map.getBounds().contains(x.getLatLng())).length;
      b.title = `${s.nome}: ${total} pontos cadastrados; ${visiveis} na janela atual`;
      informa(`${s.nome}: ${total} pontos cadastrados no mapa; ${visiveis} na janela atual. Ausência não prova ausência do serviço.`);
      // No celular o botão fica abaixo do mapa. Voltar ao mapa depois do
      // carregamento torna visível o resultado do clique imediatamente.
      if (window.matchMedia("(max-width: 760px)").matches){
        // O mapa fica no topo; voltar ao topo evita cabecalho sobreposto e
        // preserva a area de clique dos marcadores no celular.
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
        window.scrollTo(0, 0);
      }
      atualizaPrintMeta();
      atualizaLegendaReferencias();
      if (focoAntes) b.focus({preventScroll:true});
    }).catch(()=>{                       // camada ainda não publicada (ex.: UBS)
      svcLayers[s.k] = null;
      b.disabled = false; b.setAttribute("aria-busy", "false"); b.style.opacity = .7; b.dataset.erro = "1"; b.title = "camada indisponível; clique para tentar novamente";
      mostraErroDependencia(`Camada de ${s.nome} indisponível. O botão pode ser tentado novamente.`);
      if (focoAntes) b.focus({preventScroll:true});
      atualizaPrintMeta();
    });
  };
  document.getElementById("svc").appendChild(b);
});

// Perigo fica em uma família separada dos indicadores sociais. Esta camada é
// oficial, mas cobre apenas Santa Tereza; não é extrapolada para a bacia.
// Se a URL ja abrir em um indicador de servico, liga os pontos desde o
// primeiro carregamento, sem exigir um segundo clique escondido.
const indicadorInicialServico = INDS.find(d=>d.k===ind);
if (indicadorInicialServico?.svc) ativaServicoDoIndicador(indicadorInicialServico);

const perigoBtn = document.createElement("button");
perigoBtn.type = "button";
perigoBtn.textContent = "SGB · risco setorizado (Santa Tereza)";
perigoBtn.setAttribute("aria-pressed", "false");
perigoBtn.setAttribute("aria-busy", "false");
perigoBtn.title = "37 setores de risco setorizado, com tipologia e grau, mapeados pelo SGB em campo em 2025";
document.getElementById("perigo").appendChild(perigoBtn);
let perigoLayer = null, perigoCarregando = false;
perigoBtn.onclick = ()=>{
  if (perigoCarregando) return;
  if (perigoLayer){
    const liga = !map.hasLayer(perigoLayer);
    liga ? perigoLayer.addTo(map) : map.removeLayer(perigoLayer);
    perigoBtn.classList.toggle("on", liga);
    perigoBtn.setAttribute("aria-pressed", liga ? "true" : "false");
    document.getElementById("perigoLeg").hidden = !liga;
    atualizaPrintMeta();
    atualizaLegendaReferencias();
    return;
  }
  perigoCarregando = true;
  perigoBtn.disabled = true;
  perigoBtn.setAttribute("aria-busy", "true");
  carrega("perigo/setores_risco_sgb_santa_tereza.geojson").then(gj=>{
    const cores = {"Muito alto":"#b91c1c", "Alto":"#f59e0b"};
    perigoLayer = L.geoJSON(gj, {renderer:L.svg(),
      style:f=>({color:cores[f.properties.grau_risco]||"#6b7280", weight:1.4,
                 fillColor:cores[f.properties.grau_risco]||"#6b7280", fillOpacity:.42}),
      onEachFeature:(f,l)=>{
        const p=f.properties;
         l.bindTooltip(`${escHTML(p.num_setor)} · ${escHTML(p.grau_risco)} · ${escHTML(p.tipolo_g1||"tipologia não informada")}`, {sticky:true});
         acessibilizaFeicaoMapa(l, `Risco setorizado SGB: ${p.num_setor || "setor selecionado"}`);
        l.bindPopup(`<div class="pop"><b>${escHTML(p.num_setor)}</b><br>`+
          `<span style="font-size:11px;color:#5c6b63">SGB · Santa Tereza · 2025 · risco setorizado</span>`+
          `<table><tr><td>Tipologia</td><td>${escHTML(p.tipolo_g1||"—")}</td></tr>`+
          `<tr><td>Risco</td><td>${escHTML(p.grau_risco||"—")}</td></tr>`+
          `<tr><td>Vulnerabilidade SGB</td><td>${escHTML(p.grau_vulne||"—")}</td></tr>`+
          `<tr><td>Local</td><td>${escHTML(p.local||"—")}</td></tr>`+
          `<tr><td>Estimativa</td><td>${p.num_pess==null?"—":quantidade(+p.num_pess,"pessoas")} · ${p.num_edif==null?"—":quantidade(+p.num_edif,"edificações")}</td></tr></table>`+
          `<small>Risco setorizado com tipologia e grau; não é mancha contínua nem cadastro de imóveis. `+
          `<a href="https://rigeo.sgb.gov.br/items/646ab86b-280b-44f3-b279-87c6f995c0a8" target="_blank" rel="noopener">fonte SGB</a>.</small></div>`);
        l.on("popupopen", ()=>acessibilizaPopup(l, `Risco setorizado SGB: ${p.num_setor || "setor selecionado"}`));
      }
    }).addTo(map);
    perigoBtn.classList.add("on");
    perigoBtn.setAttribute("aria-pressed", "true");
    perigoBtn.disabled = false;
    perigoBtn.setAttribute("aria-busy", "false");
    document.getElementById("perigoLeg").hidden = false;
    atualizaPrintMeta();
    atualizaLegendaReferencias();
  }).catch(()=>{
    perigoBtn.disabled = false;
    perigoBtn.setAttribute("aria-busy", "false");
    perigoBtn.title = "camada SGB indisponível; clique para tentar novamente";
    mostraErroDependencia("Camada de perigo SGB indisponível nesta atualização.");
  }).finally(()=>{ perigoCarregando = false; perigoBtn.setAttribute("aria-busy", "false"); });
};

// ---- ICM: Indicador de Capacidade Municipal (MIDR/Sedec) ----
carrega("icm_municipios.json", "assets/data").then(d=>{
  icmData = d.municipios || [];
  if (d.atualizado_em) icmDataReferencia = d.atualizado_em;
  icmOk = true;
  fundeICM();   // funde as faixas no mapa (se os municípios já carregaram)
  const ordem = {A:0, B:1, C:2, D:3};
  const municipios = icmData.slice()
    .sort((a,b)=> ordem[a.faixa]-ordem[b.faixa] || a.nome.localeCompare(b.nome, "pt"));
  const linhas = municipios.map(m=>{
    const perfil = m.prioritario ? '<span class="icm-prior">Prioritário</span>' : "Não prioritário";
    const pont = m.pontuacao_total!=null ? m.pontuacao_total : "—";
    const faixa = ICM_CORES[m.faixa] ? m.faixa : "—";
    return `<tr><th scope="row" class="nome">${escHTML(m.nome)}</th>` +
           `<td><span class="icm-badge ${escHTML(faixa)}">${escHTML(faixa)}</span></td>` +
           `<td>${pont}</td><td>${perfil}</td></tr>`;
  }).join("");
  document.getElementById("icmBody").innerHTML = linhas ||
    '<tr><td colspan="4" style="color:var(--muted)">sem municípios encontrados</td></tr>';
  const dt = d.atualizado_em ? new Date(d.atualizado_em+"T00:00:00").toLocaleDateString("pt-BR") : "";
  document.getElementById("icmSub").textContent =
    `MIDR · Proteção e Defesa Civil · ${municipios.length} municípios da bacia` + (dt ? ` · atualizado em ${dt}` : "");
}).catch(()=>{
  icmOk = false;
  document.getElementById("icmBody").innerHTML =
    '<tr><td colspan="4" style="color:var(--muted)">não foi possível carregar os dados do ICM agora</td></tr>';
  mostraErroDependencia("ICM indisponível nesta atualização. A capacidade municipal não foi carregada.");
}).finally(()=>{
  icmResolvido = true;
  atualizaDownloads();
});

initUxApoios();

window.addEventListener("load",()=>{ setTimeout(restauraSpatialURL,0); },{once:true});
