
const HAND=JSON.parse(document.getElementById('hand-data').textContent);
const EVENTS=JSON.parse(document.getElementById('event-data').textContent);
const COTA_INUND=1500;
const COLS=HAND.cols, ROWS=HAND.rows;
const BOUNDS=[[HAND.S,HAND.W],[HAND.N,HAND.E]];
const CONTORNOS_URL='assets/data/santa_tereza_inundacao/contornos_extravasamento.json';
// A grade absoluta só é habilitada quando é gerada da MESMA fonte do HAND.
// O gerador local troca null pelo JSON same-source após concluir e validar a geração.
const ELEVATION_URL='assets/data/santa_tereza_inundacao/mdt/altitude_terreno_lidar_10m.json'; // same-source MDT only
let contornos=null, nowLayer=null, foreLayer=null, foreOutlineLayer=null, uncLayer=null;
let elevationMeta=null, elevationArr=null;
const latC=(HAND.S+HAND.N)/2;
// cellHa calculado do proprio raster (bounds/COLS/ROWS) -- antes era um
// literal fixo (0,0835 ha, do tamanho de celula do ANADEM 30m antigo)
const cellHa=(Math.abs(HAND.E-HAND.W)/COLS*111320*Math.cos(latC*Math.PI/180))*(Math.abs(HAND.N-HAND.S)/ROWS*111320)/1e4;
const nf=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:0});
const nf1=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
const nf2=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const sgn1=v=>Math.abs(v)<0.05?'0,0':(v>0?'+':'−')+nf1.format(Math.abs(v));
const fmtNivel=cm=>cm==null||!Number.isFinite(Number(cm))?'—':nf2.format(Number(cm)/100)+' m';
function textoDistanciaCota(cm){
  if(cm==null || !Number.isFinite(Number(cm))) return '—';
  const dif=(COTA_INUND-Number(cm))/100;
  const nivel=fmtNivel(cm);
  if(dif>0.005) return `${nivel} · faltam ${nf2.format(dif)} m`;
  if(dif<-0.005) return `${nivel} · ${nf2.format(Math.abs(dif))} m acima`;
  return `${nivel} · na cota`;
}
function classeDistanciaCota(cm){
  return cm!=null && Number.isFinite(Number(cm)) && Number(cm)>=COTA_INUND ? 'alert' : '';
}
function drawCotaChart(nowCm, foreCm, labelPrev){
  const svg=document.getElementById('s-cota-chart');
  if(!svg) return;
  if(nowCm==null || !Number.isFinite(Number(nowCm))){
    svg.innerHTML='';
    return;
  }
  const hasFore=foreCm!=null && Number.isFinite(Number(foreCm));
  const vals=[Number(nowCm),COTA_INUND];
  if(hasFore) vals.push(Number(foreCm));
  const lo=Math.max(0,Math.min(...vals)-80);
  const hi=Math.max(COTA_INUND+80,Math.max(...vals)+80);
  const W=320,H=96,padL=32,padR=12,padT=12,padB=22;
  const xNow=padL+20, xFore=W-padR-42;
  const y=v=>padT+(H-padT-padB)*(1-(Number(v)-lo)/((hi-lo)||1));
  const yC=y(COTA_INUND), yN=y(nowCm), yF=hasFore?y(foreCm):null;
  const gridVals=[lo,(lo+hi)/2,hi];
  const grid=gridVals.map(v=>`<line x1="${padL}" y1="${y(v).toFixed(1)}" x2="${W-padR}" y2="${y(v).toFixed(1)}" stroke="#e8ede9" stroke-width="1"/>`).join('');
  const labels=gridVals.map(v=>`<text x="0" y="${(y(v)+4).toFixed(1)}" font-size="9" fill="#8b9690">${nf1.format(v/100)}</text>`).join('');
  const forecastLine=hasFore?`<line x1="${xNow}" y1="${yN.toFixed(1)}" x2="${xFore}" y2="${yF.toFixed(1)}" stroke="#111" stroke-width="2" fill="none"/>`:'';
  const forecastPoint=hasFore?`<circle cx="${xFore}" cy="${yF.toFixed(1)}" r="4" fill="#d97706"/><text x="${xFore}" y="${H-5}" text-anchor="middle" font-size="10" fill="#6f7672">${labelPrev||'previsão'}</text>`:'';
  svg.innerHTML=`
    ${grid}${labels}
    <line x1="${padL}" y1="${yC.toFixed(1)}" x2="${W-padR}" y2="${yC.toFixed(1)}" stroke="#b33a32" stroke-width="1.4" stroke-dasharray="4 3"/>
    <text x="${W-padR}" y="${Math.max(10,yC-4).toFixed(1)}" text-anchor="end" font-size="10" fill="#8a2d26">cota ${fmtNivel(COTA_INUND)}</text>
    ${forecastLine}
    <circle cx="${xNow}" cy="${yN.toFixed(1)}" r="4" fill="#111"/>
    <text x="${xNow}" y="${H-5}" text-anchor="middle" font-size="10" fill="#6f7672">agora</text>
    ${forecastPoint}
  `;
}
const set=(id,t)=>{const e=document.getElementById(id); if(e)e.textContent=t;};
// margem de incerteza (m) por horizonte — cresce com o lead
const UNCERT={'2h':0.3,'2h_versao_b':0.3,'4h':0.5,'8h':0.8,'8h_v002':0.8,'12h':1.5,'—':0};
const CONF={'2h':['Principal · pesquisa','#1b7a5a'],'2h_versao_b':['Comparativa · B','#6f4aa1'],'4h':['V11 cascata · pesquisa','#c98a1a'],'8h':['Principal · pesquisa','#c78d00'],'8h_v002':['Comparativa · V2','#6f4aa1'],'12h':['Principal · pesquisa','#6f4aa1'],'—':['—','#999']};
function hzLabel(hz){ return hz==='2h_versao_b'?'2h versao B (VFINAL)':hz==='8h_v002'?'8h V002':(hz||'—'); }
function hzHours(hz,D){ return D&&D.horizonte_h?String(D.horizonte_h):(String(hz||'').match(/\d+/)||['—'])[0]; }
function parseLocalWhen(s){
  if(!s) return null;
  const raw=String(s).trim().replace(' ','T');
  const zoned=/[zZ]|[+-]\d\d:?\d\d$/.test(raw)?raw:raw+'-03:00';
  const d=new Date(zoned);
  return Number.isFinite(d.getTime())?d:null;
}
function fmtWhenDate(d){ return PrevineFmtQuando.fmtWhen(d); }
function forecastTargetLabels(ev,s,D){
  const hz=hzLabel((D&&D.rotulo)||((D&&D.horizonte)||ev.horizonte));
  if(hz==='—') return {simple:'—', tech:'—'};
  let alvo=D&&D.hora_alvo?fmtWhen(D.hora_alvo):null;
  if(!alvo || alvo==='—'){
    const h=Number(hzHours((D&&D.horizonte)||ev.horizonte,D||ev));
    const base=parseLocalWhen((D&&D.hora_modelo)||(s&&s[0]));
    if(Number.isFinite(h) && base){
      alvo=fmtWhenDate(new Date(base.getTime()+h*3600000));
    }
  }
  return alvo&&alvo!=='—'
    ? {simple:`+${hz} · para ${alvo}`, tech:`${hz} · para ${alvo}`}
    : {simple:`+${hz}`, tech:hz};
}
let handArr=null, handLoadPromise=null, curEv=Object.keys(EVENTS)[0];
let bankfull=160, tIdx=0, playing=false, timer=null, map=null, curS=null;
const calibByEvent={};
const LIVE_PAGE_URL='previsao_ao_vivo.json';
const LIVE_RAW_URL='https://raw.githubusercontent.com/previne-taquari-antas/Previne-Taquari-Antas---Redes-Neurais/main/previsao_ao_vivo.json';
// Nuvem de curvas do gráfico (como em Muçum): todos os robôs calibrados em teste da última rodada da sombra de
// Santa Tereza (previsao_sombra_santa_tereza.json: misturas v4t, partes delas e RNAs MATLAB N1..N5), em cinza ao fundo.
// Cada curva parte do nível na hora-base e passa pelos horizontes +4/+8/+12 h em que o robô existe. Não muda o número principal.
const SOMBRA_SOURCES=[
  {label:'sombra publicada',url:'previsao_sombra_santa_tereza.json'},
  {label:'sombra GitHub Raw',url:'https://raw.githubusercontent.com/previne-taquari-antas/Previne-Taquari-Antas---Redes-Neurais/main/previsao_sombra_santa_tereza.json'}
];
let sombraReq=null, sombraAt=0;
function fetchSombraStz(){
  const now=Date.now();
  if(sombraReq&&now-sombraAt<5*60000) return sombraReq;
  sombraAt=now;
  sombraReq=PrevineLiveFeed.fetchNewest(SOMBRA_SOURCES).catch(()=>null);
  return sombraReq;
}
function comSegundos(s){ s=String(s||''); return s.length===16?s+':00':s; }
// +8 h / +12 h principais: a hierarquia validada prioriza a mistura xgboost + GRU + ridge
// com todos os postos; quando faltam Ituim/86470800, usa a versão treinada sem eles.
// Apenas uma saída por horizonte; componentes e reservas MATLAB permanecem nas curvas cinzentas.
// Precisa de hora-base recente e hora-alvo no futuro; senão o botão fica oculto.
const SOMBRA_JANELA_H={'8h':4,'12h':4};
// O robô desligou o modelo publicado deste horizonte (suspensão ou erro recente acima do limite)?
function horizonteSuspenso(live,key){
  const h=live&&live.horizontes&&live.horizontes[key];
  return !!h&&h.disponivel===false&&/suspens|nao publicar|não publicar|guardrail/i.test(String(h.status||''));
}
function horizonteEmTeste(key,S,live){
  if(!['8h','12h'].includes(key)||!S||String(S.alvo)!=='86472600') return null;
  const hz=S&&S.horizontes&&S.horizontes[key];
  const p=hz&&hz.previsao;
  if(!p||![1,2].includes(Number(hz.nivel_usado))||!/xgboost/i.test(String(p.nome_exibicao||''))) return null;
  if(p.disponivel===false||p.status!=='ok'||p.fora_do_treino===true) return null;
  const prev=firstNumber(p.nivel_previsto_cm), base=firstNumber(p.nivel_base_cm);
  if(prev===null||base===null) return null;
  const hm=comSegundos(p.hora_modelo), ha=comSegundos(p.hora_alvo);
  const baseMs=parseBrtMs(hm), alvoMs=parseBrtMs(ha), now=Date.now();
  if(Number(p.horizonte_h)!==Number(key.replace('h',''))||alvoMs-baseMs!==Number(p.horizonte_h)*3600000) return null;
  if(!Number.isFinite(baseMs)||!Number.isFinite(alvoMs)||alvoMs<=now||baseMs>now+5*60000||now-baseMs>SOMBRA_JANELA_H[key]*3600000) return null;
  const prevCm=Math.round(prev);
  return {
    modo:'ao_vivo', local:'Santa Tereza', estacao:'86472600', horizonte:key, rotulo:key,
    horizonte_h:p.horizonte_h, tipo:'ALT', modelo:p.modelo, combo:p.modelo, nome_exibicao:p.nome_exibicao,
    modelo_papel:'em_teste', origem:'sombra_v4t', horizonte_suspenso:horizonteSuspenso(live,key), disponivel:true, status:'ok',
    gerado_em:S.gerado_em, hora_modelo:hm, hora_alvo:ha,
    nivel_modelo_cm:base, nivel_base_cm:base, nivel_previsto_cm:prevCm, delta_previsto_cm:Math.round(prev-base),
    faixa_incerteza:p.faixa_incerteza||null, antecedencia_efetiva_h:p.antecedencia_efetiva_h,
    bankfull_cm:live&&live.bankfull_cm, telemetria_ultima_em:live&&live.telemetria_ultima_em,
    nivel_rio_agora_cm:live&&live.nivel_rio_agora_cm, nivel_rio_agora_em:live&&live.nivel_rio_agora_em,
    passos:[[hm,base,base,prevCm]],
    aviso:'EM TESTE — modelo xgboost + GRU + ridge, em acompanhamento. Não é alerta oficial.'
  };
}
function nuvemDaSombra(S){
  const curvas=new Map(), now=Date.now();
  Object.values((S&&S.horizontes)||{}).forEach(hz=>{
    if(![4,8,12].includes(Number(hz&&hz.horizonte_h))) return;
    (hz.niveis||[]).forEach(m=>{
      if(!m||m.status!=='ok'||m.disponivel===false||m.papel==='controle') return;
      const prev=Number(m.nivel_previsto_cm), base=Number(m.nivel_base_cm);
      const bMs=parseBrtMs(comSegundos(m.hora_modelo)), aMs=parseBrtMs(comSegundos(m.hora_alvo));
      if(![prev,base,bMs,aMs].every(Number.isFinite)||now-bMs>3*3600000||aMs<=now) return;
      const nome=m.nome_exibicao||m.modelo||'modelo';
      if(!curvas.has(nome)) curvas.set(nome,{nome,pts:[{t:bMs,cm:base}]});
      curvas.get(nome).pts.push({t:aMs,cm:prev});
    });
  });
  return [...curvas.values()].map(c=>({nome:c.nome,pts:c.pts.sort((a,b)=>a.t-b.t)}));
}
async function fetchLiveJson(){
  try{
    const [data,S]=await Promise.all([PrevineLiveFeed.fetchLive(LIVE_PAGE_URL),fetchSombraStz()]);
    window.PREVINE_NUVEM={curvas:S?nuvemDaSombra(S):[]};
    liveFetchLastOkMs=Date.now();
    liveFetchLastErrorMs=0;
    liveFetchLastError='';
    if(!data) return data;
    const hs=Object.assign({},data.horizontes||{});
    ['8h','12h'].forEach(key=>{
      const item=horizonteEmTeste(key,S,data);
      if(item) hs[key]=item;
      else delete hs[key];
    });
    return Object.assign({},data,{horizontes:hs});
  }catch(err){
    liveFetchLastErrorMs=Date.now();
    liveFetchLastError=String(err&&err.message||err||'falha de rede');
    throw err;
  }
}
function fmtWhen(s){ return PrevineFmtQuando.fmtWhen(s); }
function fmtClock(s){ return PrevineFmtQuando.fmtClock(s); }
function fmtClockDate(s){ return PrevineFmtQuando.fmtClockDate(s); }
function ageText(s){ const ms=parseLocalWhen(s); if(!ms) return 'idade indisponível'; return PrevineFmtQuando.fmtAge(Math.max(0,Math.round((Date.now()-ms.getTime())/60000))); }
function telemetryLabel(age){ if(age==null||!Number.isFinite(Number(age))) return 'telemetria sem idade válida'; const mins=Number(age); if(mins<=60)return 'telemetria recente'; if(mins<=120)return 'telemetria com atraso'; return 'telemetria muito atrasada'; }
function baseLagReason(D){
  const base=parseLocalWhen(D&&D.hora_modelo);
  const telemetry=parseLocalWhen(D&&(D.telemetria_ultima_em||D.nivel_rio_agora_em));
  const diag=D&&D.proxima_base_diagnostico;
  if(diag&&diag.hora&&diag.pronta===false){
    const candidate=parseLocalWhen(diag.hora);
    const missing=Array.isArray(diag.inputs_faltantes)?diag.inputs_faltantes:[];
    const stations=[...new Set(missing.map(item=>item&&(item.estacao_nome||item.estacao)).filter(Boolean))];
    const what=stations.length
      ?` faltam leituras/horários válidos de ${stations.slice(0,3).join(', ')}${stations.length>3?' e outras dependências':''}`
      :(diag.inputs_faltantes_n?` faltam ${diag.inputs_faltantes_n} entrada(s) exata(s)`:' nem todos os inputs passaram pela auditoria temporal');
    return `a base ${fmtClock(candidate)} ainda não pode ser usada:${what}. A RNA mantém ${fmtClock(base)} até existir um conjunto completo e válido na mesma hora cheia`;
  }
  if(!base) return 'a hora-base da RNA ainda não está disponível';
  if(!telemetry) return 'a ANA ainda não trouxe uma leitura válida para formar a próxima base';
  if(telemetry<=base) return `a ANA ainda não trouxe uma leitura posterior à base ${fmtClock(base)}`;
  return `há leitura ANA posterior à base ${fmtClock(base)}, mas a RNA exige todos os inputs exatamente na mesma hora cheia`;
}
function timingRowsHtml(D){
  const telemetry=D&&(D.telemetria_ultima_em||D.nivel_rio_agora_em);
  const base=D&&D.hora_modelo;
  const consulted=D&&D.consultado_em;
  const robotAge=ageMin(consulted);
  const telemetryAge=ageMin(telemetry);
  const robotState=robotAge==null?'idade indisponível':(robotAge<=15?'atualizado':robotAge<=45?'com atraso':'muito atrasado');
  const telemetryState=telemetryLabel(telemetryAge);
  return `<span class="live-timing-rows"><span><b>Última atualização válida do robô:</b> ${escLive(fmtClockDate(consulted))} <small>(${escLive(robotState)}${robotAge==null?'':` · ${escLive(PrevineFmtQuando.fmtAge(robotAge))}`})</small></span><span><b>Última leitura ANA:</b> ${escLive(fmtClockDate(telemetry))} <small>(${escLive(telemetryState)}${telemetryAge==null?'':` · ${escLive(PrevineFmtQuando.fmtAge(telemetryAge))}`})</small></span><span><b>Hora-base dos dados da RNA:</b> ${escLive(fmtClockDate(base))}</span><span><b>Por que a base pode ficar atrás:</b> ${escLive(baseLagReason(D))}</span></span>`;
}
function firstNumber(){
  for(const v of arguments){
    if(v!==null && v!==undefined && v!=='' && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
}
function liveNowCm(D){
  return firstNumber(D&&D.nivel_rio_agora_cm, D&&D.telemetria_ultima_nivel_cm, D&&D.nivel_atual_cm);
}
function liveModelBaseCm(D){
  return firstNumber(D&&D.nivel_modelo_cm, D&&D.nivel_atual_cm);
}
let liveMode=false, liveTimer=null, liveIdx=0, liveData=null, liveHz='2h';
let liveFetchLastOkMs=0, liveFetchLastErrorMs=0, liveFetchLastError='';
let telemetryLayer=null;
const telemetryMarkers=new Map();
const TELEMETRY_STATIONS=[
  {code:'86472600',name:'Santa Tereza',lat:-29.1781,lon:-51.7322,role:'Estação alvo'},
  {code:'86472000',name:'Linha José Júlio / Rio das Antas montante',lat:-29.0978,lon:-51.6997,role:'Montante'},
  {code:'86125130',name:'Ituim',lat:-28.5919,lon:-51.3247,role:'Montante'},
  {code:'86306000',name:'Nova Roma do Sul / Rio das Antas',lat:-29.0133,lon:-51.3675,role:'Montante'},
  {code:'86448000',name:'Veranópolis / Rio das Antas',lat:-29.0292,lon:-51.5219,role:'Montante'}
];
function telemetryReadingHtml(meta,status,consultedAt){
  const cm=firstNumber(status&&status.ultima_leitura_bruta_nivel_cm);
  const when=status&&status.ultima_leitura_bruta;
  const age=firstNumber(status&&status.idade_leitura_min);
  const value=cm===null
    ? '<strong>Leitura observada indisponível</strong>'
    : `<strong>Leitura observada na régua: ${Math.round(cm).toLocaleString('pt-BR')} cm (${(cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})} m)</strong>`;
  const freshness=age===null?'':`<br>Idade da leitura: ${Math.max(0,Math.round(age))} min`;
  return `<div style="min-width:230px;line-height:1.45">
    <b>${meta.name}</b><br>
    Código da estação: ${meta.code}<br>
    ${value}<br>
    Medição: ${fmtWhen(when)}
    ${freshness}<br>
    Consulta do robô: ${fmtWhen(consultedAt)}<br>
    Fonte: SGB/ANA - Hidrotelemetria<br>
    <small>Valor observado na régua; não é profundidade total do rio nem previsão da RNA.</small>
  </div>`;
}
function updateTelemetryMarkers(D){
  if(!telemetryLayer) return;
  const rows=new Map(((D&&D.estacoes_status)||[]).map(s=>[String(s.estacao),s]));
  TELEMETRY_STATIONS.forEach(meta=>{
    const marker=telemetryMarkers.get(meta.code);
    if(marker) marker.bindPopup(telemetryReadingHtml(meta,rows.get(meta.code)||null,D&&D.consultado_em));
  });
}
// handArr fica para consulta pontual e TP/FP/FN. A mancha principal usa
// contornos_mancha.json (extensão total HAND), preservando o canal preenchido;
// o nível espacializado é régua - 1,60 m.
function loadHand(){return PrevineSiteRuntime.imageTask(res=>{
  const img=new Image();
  img.onload=()=>{
    const c=document.createElement('canvas'); c.width=COLS;c.height=ROWS; const x=c.getContext('2d'); x.drawImage(img,0,0);
    const d=x.getImageData(0,0,COLS,ROWS).data;
    handArr=new Uint8Array(COLS*ROWS);
    for(let i=0;i<COLS*ROWS;i++) handArr[i]=d[i*4];
    res();
  };
  img.onerror=()=>{handArr=null;res();};
  img.src='data:image/png;base64,'+HAND.hand_png_b64;
});}
function ensureHand(){
  if(handArr) return Promise.resolve(handArr);
  if(!handLoadPromise) handLoadPromise=loadHand().then(()=>handArr);
  return handLoadPromise;
}

function loadContornos(){return PrevineContornos.carregar(CONTORNOS_URL).then(fc=>{
  const maxNivel=Math.max(...(fc.features||[]).map(f=>Number(f.properties&&f.properties.nivel_m)));
  if(!Number.isFinite(maxNivel)||maxNivel<24.9){
    throw new Error('contornos desatualizados: máximo '+maxNivel+' m; esperado 25,0 m');
  }
  contornos=fc;
  contornos._maxNivel=maxNivel;
  console.info('contornos Santa Tereza carregados', {url:CONTORNOS_URL,maxNivel,features:fc.features.length,porNivel:!!fc._porNivel});
}).catch(e=>{console.error('falha ao carregar contornos', e); contornos=null;});}

function loadElevation(){
  if(!ELEVATION_URL){ elevationMeta=null; elevationArr=null; return Promise.resolve(); }
  return PrevineSiteRuntime.fetchResource(ELEVATION_URL).then(r=>{
    if(!r.ok) throw new Error('HTTP '+r.status);
    return r.json();
  }).then(meta=>{
    if(meta.same_source_as_hand!==true) throw new Error('MDT rejeitado: fonte não declarada como a mesma do HAND');
    return PrevineSiteRuntime.imageTask(resolve=>{
      const img=new Image();
      img.onload=()=>{
        const canvas=document.createElement('canvas'); canvas.width=meta.cols; canvas.height=meta.rows;
        const ctx=canvas.getContext('2d',{willReadFrequently:true}); ctx.drawImage(img,0,0);
        elevationMeta=meta; elevationArr=ctx.getImageData(0,0,meta.cols,meta.rows).data;
        resolve();
      };
      img.onerror=()=>{elevationMeta=null;elevationArr=null;resolve();};
      img.src=new URL(meta.png,new URL(ELEVATION_URL,document.baseURI)).href;
    });
  }).catch(e=>{console.error('falha ao carregar MDT same-source',e);elevationMeta=null;elevationArr=null;});
}



// Validação de campo: régua = 1,60 m corresponde ao HAND 0.
// O valor observado permanece bruto; a previsão espacializada usa RNA - 1,60 m.
const HAND_ZERO_DEFAULT_CM=160;
function handZeroCm(D){
  const raw=D&&D.hand_zero_cm;
  if(raw===null||raw===undefined||raw==='') return HAND_ZERO_DEFAULT_CM;
  const v=Number(raw);
  return Number.isFinite(v)?v:HAND_ZERO_DEFAULT_CM;
}
function stageToHand(cm,zeroCm=bankfull){return (cm-zeroCm)/100;}
function stageToSpatialHand(cm,zeroCm=HAND_ZERO_DEFAULT_CM){
  if(cm==null||!Number.isFinite(Number(cm))) return -1;
  return Math.max(0,(Number(cm)-Number(zeroCm))/100);
}
function pointFloodStatus(point,levelCm,zeroCm){
  if(levelCm==null || !Number.isFinite(Number(levelCm))) return '<span>indisponível</span>';
  if(point&&point.saturated) return '<span>limiar hidráulico ≥ '+nf1.format(Number(HAND.max_hand_m||25))+' m; fora da faixa quantitativa do proxy</span>';
  const pointHand=typeof point==='number'?point:point.dm/10;
  const spatialHand=stageToSpatialHand(levelCm,zeroCm);
  const depth=spatialHand-pointHand;
  return depth>0.03
    ? '<b class="pf">SIM · '+nf1.format(depth*100)+' cm acima do limiar hidráulico</b>'
    : 'não neste proxy';
}
function mapForecastHorizons(){
  const hs=liveData&&liveData.horizontes?liveData.horizontes:{};
  const keys=['2h','4h','8h','12h'];
  // O popup precisa tornar os três horizontes auditáveis. Não esconder uma
  // saída vencida/incompleta como se ela fosse uma previsão de não inundação.
  const rows=keys.map(key=>({key,D:hs[key],ready:liveHorizonReady(key,hs[key])}));
  if(!rows.some(row=>row.ready) && curS&&curS[3]!=null && !liveMode){
    const ev=EVENTS[curEv]||{};
    rows.push({key:ev.horizonte||'horizonte selecionado',ready:true,D:{nivel_previsto_cm:curS[3],hand_zero_cm:bankfull,disponivel:true,modo:'replay'}});
  }
  return rows;
}
function handAt(lat,lon){ // decimetros no ponto, ou null
  if(!handArr) return null;
  const fx=Math.floor((lon-HAND.W)/(HAND.E-HAND.W)*COLS), fy=Math.floor((HAND.N-lat)/(HAND.N-HAND.S)*ROWS);
  if(fx<0||fx>=COLS||fy<0||fy>=ROWS) return null;
  const value=handArr[fy*COLS+fx];
  if(value===255) return null;
  return {dm:value,saturated:value===Number(HAND.saturated_value)};
}
function elevationAt(lat,lon){
  if(!elevationMeta||!elevationArr) return null;
  const m=elevationMeta;
  const fx=Math.floor((lon-m.W)/(m.E-m.W)*m.cols), fy=Math.floor((m.N-lat)/(m.N-m.S)*m.rows);
  if(fx<0||fx>=m.cols||fy<0||fy>=m.rows) return null;
  const i=(fy*m.cols+fx)*4;
  if(elevationArr[i+3]===0) return null;
  return ((elevationArr[i]<<8)|elevationArr[i+1])*(m.escala||0.1);
}
function achaFeature(mLvl){
  if(!contornos||mLvl==null||!Number.isFinite(mLvl)||mLvl<=0||!contornos.features.length) return null;
  if(contornos._minNivel==null) contornos._minNivel=Math.min(...contornos.features.map(f=>Number(f.properties.nivel_m)));
  if(contornos._maxNivel==null) contornos._maxNivel=Math.max(...contornos.features.map(f=>Number(f.properties.nivel_m)));
  // A camada contém apenas o extravasamento publicado para cada nível HAND.
  if(mLvl < contornos._minNivel-0.049) return null;
  const alvo=Math.round(Math.min(contornos._maxNivel,mLvl)*10)/10;
  return contornos.features.reduce((best,f)=>{
    if(!best) return f;
    return Math.abs(Number(f.properties.nivel_m)-alvo)<Math.abs(Number(best.properties.nivel_m)-alvo)?f:best;
  },null);
}
// A geometria desenhada é exatamente a geometria publicada no GeoJSON.
function setLayer(layer, mLvl){
  const feat=achaFeature(mLvl);
  layer.clearLayers();
  if(feat&&feat.geometry) layer.addData(feat);
  // Contornos por nível: a área já vem do índice; a geometria chega em seguida e redesenha.
  else if(feat&&contornos&&contornos.carregarGeometria) contornos.carregarGeometria(feat).then(redesenharContornos,e=>console.error('falha ao carregar o contorno do nível',feat.properties.nivel_m,e));
  return feat?feat.properties.area_ha:0;
}
let redesenhoContornosPendente=false;
function redesenharContornos(){
  if(redesenhoContornosPendente) return;
  redesenhoContornosPendente=true;
  requestAnimationFrame(()=>{redesenhoContornosPendente=false; renderFrame();});
}

function renderFrame(){
  if(!contornos) return;
  const ev=EVENTS[curEv], s=ev.series[tIdx]; curS=s;
  const rawNowCm=s[1], obsCm=s[2], foreCm=s[3];
  // O modo ao vivo precisa ser resolvido antes de escolher o horizonte.
  // Antes, activeD era declarado depois de activeKey; isso acionava o
  // temporal-dead-zone do const e interrompia todo o desenho do painel.
  const activeD=liveMode?activeLiveData():null;
  const nowCm=liveMode&&activeD?firstNumber(activeD.nivel_rio_agora_cm,activeD.telemetria_ultima_nivel_cm,activeD.nivel_atual_cm,rawNowCm):rawNowCm;
  const hasNow=nowCm!=null&&Number.isFinite(Number(nowCm));
  // Espacialização operacional validada em campo: régua 1,60 m = HAND 0.
  // A cota de 15,00 m permanece como limiar de transbordamento/estado, mas
  // NÃO é subtraída da altura usada na mancha.
  const zeroCm=handZeroCm(activeD||liveData);
  const nowDm=hasNow?stageToSpatialHand(nowCm,zeroCm)*10:-1;
  const hasFore=foreCm!=null, foreDm=hasFore?stageToSpatialHand(foreCm,zeroCm)*10:-1;
  const hasObs=obsCm!=null, obsDm=hasObs?stageToSpatialHand(obsCm,zeroCm)*10:-1;
  const activeKey=(activeD&&activeD.horizonte)||ev.horizonte;
  const uDm=(UNCERT[activeKey]||0)*10, uMaxDm=foreDm+uDm; // borda de incerteza

  // mancha: 3 poligonos vetoriais empilhados (incerteza embaixo, previsto no
  // meio, agora em cima). ORDEM IMPORTA: clearLayers()+addData() reinsere o
  // <path> no fim do SVG a cada chamada, entao redesenha sempre
  // incerteza->previsto->agora pra manter a pilha visual certa.
  if(uncLayer) setLayer(uncLayer, hasFore?uMaxDm/10:-1);
  const areaFore=foreLayer?setLayer(foreLayer, hasFore?foreDm/10:-1):0;
  const areaNow=nowLayer?setLayer(nowLayer, hasNow?nowDm/10:-1):0;
  if(hasFore && foreDm/10>15 && areaFore>0 && areaFore<800){
    console.warn('Possível contorno antigo/cacheado', {foreHand:foreDm/10,areaFore,maxNivel:contornos&&contornos._maxNivel});
  }
  if(foreOutlineLayer) setLayer(foreOutlineLayer, hasFore?foreDm/10:-1);

  // TP/FP/FN vs observado ainda precisa do raster (comparacao ponto a ponto
  // com o nivel observado) -- so roda quando tem observado
  let TP=0,FP=0,FN=0;
  if(hasObs&&handArr){
    for(let i=0;i<COLS*ROWS;i++){
      const hd=handArr[i];
      const inFore=hasFore&&foreDm>=0&&hd>0&&hd<=foreDm;
      const inObs=hasObs&&obsDm>=0&&hd>0&&hd<=obsDm;
      if(inFore&&inObs)TP++; else if(inFore&&!inObs)FP++; else if(!inFore&&inObs)FN++;
    }
  }

  const areaNew=areaFore-areaNow;
  const growth=areaNow>0?(areaFore-areaNow)/areaNow*100:null;
  const targetLabels=forecastTargetLabels(ev,s,activeD);
  const telemetryForLabel=(activeD&&activeD.telemetria_ultima_em)||(liveData&&liveData.telemetria_ultima_em);
  const currentLabel=(liveMode&&telemetryForLabel&&ageMin(telemetryForLabel)>30)?'Último nível observado · telemetria com atraso':'Nível do rio agora';
  set('s-now-label',currentLabel); set('r-now-label',currentLabel);
  set('s-hz', targetLabels.simple);
  set('hz', targetLabels.tech);
  set('hz2', targetLabels.tech);
  // ---- modo simples ----
  set('s-now', fmtNivel(nowCm));
  set('s-fore', hasFore?fmtNivel(foreCm):'—');
  set('s-cota', fmtNivel(COTA_INUND));
  set('s-falta-now', textoDistanciaCota(nowCm));
  set('s-falta-fore', hasFore?textoDistanciaCota(foreCm):'—');
  const cnow=document.getElementById('s-falta-now');
  const cfore=document.getElementById('s-falta-fore');
  if(cnow)cnow.className=classeDistanciaCota(nowCm);
  if(cfore)cfore.className=hasFore?classeDistanciaCota(foreCm):'';
  drawCotaChart(nowCm,hasFore?foreCm:null,hzLabel(activeKey));
  const modelBaseCm=activeD?liveModelBaseCm(activeD):null;
  const drioFrom=(liveMode && modelBaseCm!=null && hasNow && Math.abs(modelBaseCm-nowCm)>=1)?modelBaseCm:nowCm;
  set('s-drio', hasFore&&drioFrom!=null?sgn1((foreCm-drioFrom)/100)+' m':'—');
  set('s-newarea', hasFore?sgn1(areaNew)+' ha':'—');
  set('s-atot', hasFore?nf.format(areaFore)+' ha':(hasNow?nf.format(areaNow)+' ha':'—'));
  const cf=CONF[activeKey]||CONF['—']; set('s-conf',cf[0]); const cd=document.getElementById('s-confdot'); if(cd)cd.style.background=cf[1];
  // ---- modo tecnico ----
  set('r-now', fmtNivel(nowCm));
  const modelBaseRow=document.getElementById('r-modelbase-row');
  if(modelBaseRow){
    const showBase=modelBaseCm!=null && nowCm!=null && Math.abs(modelBaseCm-nowCm)>=1;
    modelBaseRow.style.display=showBase?'':'none';
  }
  set('r-modelbase', modelBaseCm!=null?`${fmtNivel(modelBaseCm)} (${fmtWhen(activeD&&activeD.hora_modelo)})`:'—');
  set('r-fore', hasFore?fmtNivel(foreCm):'—');
  set('r-dnivel', hasFore&&drioFrom!=null?sgn1((foreCm-drioFrom)/100)+' m':'—');
  const aoVivoSemObs = liveMode && liveData && liveData.modo!=='replay' && !hasObs;
  set('r-obs', hasObs?fmtNivel(obsCm):(aoVivoSemObs?'a confirmar após '+targetLabels.tech:'—'));
  set('r-errniv', (hasFore&&hasObs)?sgn1((foreCm-obsCm)/100)+' m':(aoVivoSemObs?'aguardando observado':'—'));
  set('r-anow', hasNow?nf.format(areaNow)+' ha':'—');
  set('r-afore', hasFore?nf.format(areaFore)+' ha':'—');
  set('r-anew', hasFore?sgn1(areaNew)+' ha':'—');
  set('r-growth', hasFore&&hasNow?(growth!=null?sgn1(growth)+' %':(areaFore>0?'início do extravasamento':'0,0 %')):'—');
  const vb=document.getElementById('valblock');
  if(hasObs&&handArr){vb.style.display=''; const den=TP+FP+FN,iou=den>0?TP/den*100:0;
    set('v-iou',nf.format(iou)+' %'); set('v-fp',nf.format(FP*cellHa)+' ha'); set('v-fn',nf.format(FN*cellHa)+' ha');
  } else vb.style.display='none';
  set('tlab', s[0]);
  document.getElementById('time').setAttribute('aria-valuetext',s[0]);
  drawHydro();
  window.PREVINE_PUBLIC.update({live:liveMode?liveData:null,selected:activeD,nowCm,forecastCm:hasFore?foreCm:null,horizon:liveHz,readyKeys:['2h','4h','8h','12h'].filter(key=>liveHorizonReady(key,liveData&&liveData.horizontes&&liveData.horizontes[key]))});
}

function drawHydro(){
  const ev=EVENTS[curEv], S=ev.series, W=320,H=90,pad=6, svgEl=document.getElementById('hydro');
  if(S.length<2){const rec=S[0][1], top=Math.max(rec,COTA_INUND)+60, bot=200, Yr=v=>H-pad-(H-2*pad)*(v-bot)/((top-bot)||1);
    svgEl.innerHTML=`<line x1="${pad}" y1="${Yr(COTA_INUND).toFixed(1)}" x2="${W-pad}" y2="${Yr(COTA_INUND).toFixed(1)}" stroke="#c0392b" stroke-width="1.2" stroke-dasharray="4 2"/>
      <text x="${W-pad}" y="${(Yr(COTA_INUND)-3).toFixed(1)}" text-anchor="end" font-size="8" fill="#c0392b">cota de inundação · 15 m</text>
      <line x1="${pad}" y1="${Yr(rec).toFixed(1)}" x2="${W-pad}" y2="${Yr(rec).toFixed(1)}" stroke="#1e5fbf" stroke-width="2"/>
      <text x="${pad}" y="${(Yr(rec)-3).toFixed(1)}" font-size="8" fill="#1e5fbf">pico · ${(rec/100).toFixed(2).replace('.',',')} m</text>`; return;}
  const vals=S.map(s=>s[1]).filter(v=>v!=null), lo=Math.min(...vals), hi=Math.max(Math.max(...vals),COTA_INUND+40);
  const X=i=>pad+(W-2*pad)*i/(S.length-1), Y=v=>H-pad-(H-2*pad)*(v-lo)/((hi-lo)||1);
  const path='M'+S.map((s,i)=>X(i).toFixed(1)+','+Y(s[1]).toFixed(1)).join('L'), yi=Y(COTA_INUND), cx=X(tIdx);
  svgEl.innerHTML=`<line x1="${pad}" y1="${yi.toFixed(1)}" x2="${W-pad}" y2="${yi.toFixed(1)}" stroke="#c0392b" stroke-width="1.2" stroke-dasharray="4 2"/>
    <text x="${W-pad}" y="${(yi-3).toFixed(1)}" text-anchor="end" font-size="8" fill="#c0392b">cota de inundação · 15 m</text>
    <path d="${path}" fill="none" stroke="#1e5fbf" stroke-width="1.6"/>
    <line x1="${cx.toFixed(1)}" y1="${pad}" x2="${cx.toFixed(1)}" y2="${H-pad}" stroke="#0f6b4a" stroke-width="1.5"/>
    <circle cx="${cx.toFixed(1)}" cy="${Y(S[tIdx][1]).toFixed(1)}" r="3" fill="#0f6b4a"/>`;
}

function setEvent(ev){
  curEv=ev; tIdx=0;
  document.querySelectorAll('#scn button').forEach(b=>b.classList.toggle('on',b.dataset.ev===ev));
  const E=EVENTS[ev];
  if(playing){playing=false; clearTimeout(timer); document.getElementById('play').textContent='▶'; document.getElementById('play').setAttribute('aria-label','Reproduzir linha do tempo');}
  document.getElementById('time').max=Math.max(0,E.series.length-1);
  document.getElementById('time').value=0;
  const hzt=E.horizonte==='—'?'':'+'+hzLabel(E.horizonte);
  set('hz',hzLabel(E.horizonte)); set('hz2',hzLabel(E.horizonte)); set('s-hz',hzt||'—'); set('s-hz2',hzHours(E.horizonte,E));
  if(calibByEvent[ev]!=null) bankfull=calibByEvent[ev];
  document.getElementById('bankfull').value=bankfull;
  document.getElementById('bankfull').setAttribute('aria-valuetext',(bankfull/100).toFixed(1).replace('.',',')+' m');
  set('bfval',(bankfull/100).toFixed(1)+' m');
  set('bfevent', calibByEvent[ev]!=null?(bankfull/100).toFixed(1)+' m (ajustado)':'nível normal padrão');
  const est=!!E.estatico;
  document.getElementById('play').style.display=est?'none':'';
  document.getElementById('time').style.display=est?'none':'';
  // texto tecnico
  const ei=document.getElementById('evinfo');
  if(est) ei.innerHTML=`<b>Cena estática de referência</b> — pico de mai/2024 (${nf1.format(E.pico_obs_cm/100)} m, nivelado pelo SGB; a telemetria parou em 22,32 m). Só o pico é conhecido; a mancha mostra o alcance máximo. A maior cheia registrada é a de set/2023 (23,65 m na telemetria; 24,04 m pelo SGB).`;
  else if(E.ilustra) ei.innerHTML=`<b>Cheia de referência</b> — evento de treino (ilustração), <b>não é teste de previsão</b> · pico ${nf1.format(E.pico_obs_cm/100)} m.`;
  else ei.innerHTML=`Modelo <b>${E.combo}</b> (${E.horizonte}, ALT) · PERS teste <b>${E.pers!=null?E.pers.toFixed(2):'—'}</b> · pico ${nf1.format(E.pico_obs_cm/100)} m.`;
  renderFrame();
}
function tick(){const E=EVENTS[curEv]; tIdx=(tIdx+1)%E.series.length; document.getElementById('time').value=tIdx; renderFrame(); if(playing) timer=setTimeout(tick,300);}

// ===== MODO AO VIVO =====
function liveFromEvent(key, tipo){
  const E=EVENTS[key];
  if(!E || !Array.isArray(E.series)) return null;
  return {
    modo:'replay',
    horizonte:E.horizonte,
    modelo:E.combo,
    tipo:tipo||'ALT',
    bankfull_cm:liveData&&liveData.bankfull_cm?liveData.bankfull_cm:1500,
    hand_zero_cm:HAND_ZERO_DEFAULT_CM,
    aviso:liveData&&liveData.aviso?liveData.aviso:'',
    passos:E.series.map(s=>[s[0],s[1],s[2],s[3]])
  };
}
function horizonHasForecast(D){
  if(!D) return false;
  if(D.nivel_previsto_cm!==null && D.nivel_previsto_cm!==undefined && D.nivel_previsto_cm!=='') return true;
  return Array.isArray(D.passos) && D.passos.some(P=>Array.isArray(P)&&P.length>=3&&P[2]!==null&&P[2]!==undefined&&P[2]!=='');
}
function liveHorizonReady(key,D){
  return window.PREVINE_PUBLIC.isReady(key,D);
}

function horizonUnavailableReason(D){
  if(!D) return 'sem registro';
  if(D.disponivel===false){
    // O motivo vem no status do feed (guardrail de erro, telemetria inválida, base atrasada...).
    const motivo=String(D.status||'').replace(/^indispon[ií]vel:\s*/i,'').split(/;| \(| - /)[0].trim();
    return motivo||'marcado como indisponível';
  }
  const falt=[];
  if(!horizonHasForecast(D)) falt.push('previsão ausente');
  const base=parseLocalWhen(D.hora_modelo);
  const alvo=parseLocalWhen(D.hora_alvo);
  if(!base) falt.push('hora-base inválida');
  if(!alvo&&String(D.modo||'').toLowerCase()!=='replay') falt.push('hora-alvo inválida');
  if(alvo&&alvo.getTime()<=Date.now()) falt.push('horário-alvo '+fmtWhen(D.hora_alvo)+' já passou; saída preservada apenas para auditoria');
  const status=String(D.status||'').trim();
  if(status && /sem hora valida|sem hora válida|sem previsao|sem previsão|inputs incompletos|indisponivel|indisponível/.test(status.toLowerCase())) falt.push(status);
  return falt.join('; ')||'conjunto incompleto';
}
const LIVE_HZ_LABELS={
  '2h':'2 h',
  '2h_versao_b':'2 h — comparativa',
  '4h':'4 h V11',
  '8h':'8 h',
  '8h_v002':'8 h — comparativa',
  '12h':'12 h'
};
function updateLiveHzButtons(){
  window.PREVINE_PUBLIC.renderHorizons(liveData,liveHz,liveHorizonReady);
}

function prepareLiveData(d){
  const hs=Object.assign({},d.horizontes||{});
  if(!hs[d.horizonte||'2h'] && horizonHasForecast(d)) hs[d.horizonte||'2h']=d;
  if((d.modo||'replay')==='replay'){
    const h2=liveFromEvent('mai24_2h','ALT');
    if(h2) hs['2h']=h2;
  }
  d.horizontes=hs;
  const preferidos=[liveHz,d.horizonte,'2h','4h','8h','12h'];
  liveHz=preferidos.find(key=>key&&liveHorizonReady(key,hs[key]))||null;
  updateLiveHzButtons();
}
function activeLiveData(){
  return liveData&&liveData.horizontes&&liveData.horizontes[liveHz]?liveData.horizontes[liveHz]:liveData;
}
function setLiveHorizon(hz){
  if(!liveData || !liveData.horizontes || !liveHorizonReady(hz,liveData.horizontes[hz])) return;
  liveHz=hz; liveIdx=0; updateLiveHzButtons();
  if(window.PREVINE_PANORAMA)PREVINE_PANORAMA.update(liveData,activeLiveData());
  renderLiveStep();
}
function escLive(v){
  return String(v==null?'':v).replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
}
function liveMissingInputsHtml(D){
  const faltantes=Array.isArray(D.inputs_faltantes)?D.inputs_faltantes:[];
  if(!faltantes.length) return '';
  const itens=faltantes.map(i=>{
    const horas=(i.horarios_faltantes||[]).map(fmtWhen).join(', ');
    return `${escLive(i.input)} ${escLive(i.estacao_nome||i.estacao)}${horas?` (${escLive(horas)})`:''}`;
  }).join('; ');
  return `<b>sem RNA: faltam ${D.inputs_faltantes_n||faltantes.length}/${D.inputs_total||15} inputs</b>${itens?` — ${itens}`:''}`;
}
function parseBrtMs(v){
  if(!v) return NaN;
  const s=String(v);
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s)?s:s+'-03:00');
}
function ageMin(v){
  const ms=parseBrtMs(v);
  return Number.isFinite(ms)?Math.max(0,Math.round((Date.now()-ms)/60000)):null;
}
function durMin(min){
  return PrevineFmtQuando.fmtDuration(min);
}
function liveFreshnessHtml(D){
  const partes=[];
  const idadeRobo=ageMin(D.consultado_em);
  const idadeAna=ageMin(D.telemetria_ultima_em);
  const browserConfirmAge=liveFetchLastOkMs?Math.max(0,Math.round((Date.now()-liveFetchLastOkMs)/60000)):null;
  const fetchFailureRecent=liveFetchLastErrorMs && (!liveFetchLastOkMs || liveFetchLastErrorMs>liveFetchLastOkMs);
  if(fetchFailureRecent){
    partes.push(`<b>painel sem conseguir confirmar a atualização agora</b>`);
    if(browserConfirmAge!=null) partes.push(`última confirmação do navegador ${PrevineFmtQuando.fmtAge(browserConfirmAge)}`);
  }else if(idadeRobo!=null && idadeRobo>15){
    partes.push(`<b>último snapshot confirmado ${PrevineFmtQuando.fmtAge(idadeRobo)}</b>`);
  }
  if(idadeAna!=null && idadeAna>60) partes.push(`<b>ANA sem hora nova ${PrevineFmtQuando.fmtAge(idadeAna)}</b>`);
  if(!partes.length && idadeAna!=null) partes.push(`<b>${telemetryLabel(idadeAna)}</b>`);
  else if(!partes.length && D.status_dados) partes.push(`<b>${escLive(D.status_dados)}</b>`);
  return partes;
}
function liveInfoHtml(D,P,hz,tipoTxt,modoTxt){
  const shadowNotice=D.shadow_only?'<b>VERSAO B EM SOMBRA: comparacao experimental; nao substitui a 2h principal</b>':'';
  const provenanceNotice=D.modelo_sha256?`SHA MAT <b>${escLive(String(D.modelo_sha256).slice(0,12))}…</b>`:'';
  const workbookNotice=D.referencia_auditavel?`auditoria: <b>${escLive(D.referencia_auditavel)}</b>`:'';
  const modelo=D.modelo||'—';
  const horaModelo=D.hora_modelo||P[0];
  const hzTxt=D.rotulo||hzLabel(hz);
  const nivelModelo=liveModelBaseCm(D);
  const nivelModeloTxt=nivelModelo!=null?` (${Math.round(nivelModelo)} cm)`:'';
  const partes=[timingRowsHtml(D),`Modo ${modoTxt} · Modelo <b>${modelo}</b> (${hzTxt}${tipoTxt}) · base do cálculo <b>${fmtWhen(horaModelo)}</b>${nivelModeloTxt}`];
  if(D.hora_alvo) partes.push(`previsão para <b>${fmtWhen(D.hora_alvo)}</b>`);
  if(shadowNotice) partes.push(shadowNotice);
  if(provenanceNotice) partes.push(provenanceNotice);
  if(workbookNotice) partes.push(workbookNotice);
  partes.push(...liveFreshnessHtml(D));
  if(D.status && D.status!=='ok') partes.push(`<b>${escLive(D.status)}</b>`);
  const faltantes=liveMissingInputsHtml(D);
  if(faltantes) partes.push(faltantes);
  return partes.join(' · ')+'.';
}
function liveMatchedAudit(L){
  const A=L&&L.auditoria; if(!A) return null;
  const rows=[];
  if(A.ultima_conferida) rows.push(A.ultima_conferida);
  (A.ultimas_conferidas||[]).forEach(u=>{ if(u) rows.push(u); });
  const target=L&&L.hora_alvo;
  return rows.find(u=>u && u.observado_cm!=null && target && u.hora_alvo===target) || null;
}
function renderLiveAudit(D){
  const block=document.getElementById('audit-live-block');
  if(!block) return;
  const A=D&&D.auditoria;
  const U=A&&A.ultima_conferida;
  const recentBox=document.getElementById('a-recent');
  if(!U){
    block.style.display='';
    set('a-last','ainda sem previsão conferida');
    set('a-prevobs','—');
    set('a-err','aguardando observado');
    set('a-mae', A&&A.n_aguardando?`${A.n_aguardando} aguardando`:'—');
    set('a-quality', (D&&D.qualidade_ao_vivo&&D.qualidade_ao_vivo.status)||'sem classificacao');
    const iq=D&&D.auditoria_inputs;
    set('a-input-quality', iq ? `${iq.status} · ${iq.n_exatos||0} exatos · ${iq.n_interpolados||0} interpolados · ${iq.n_vizinhos_mais_proximos||0} vizinhos · atraso max ${iq.idade_max_input_min!=null?nf1.format(iq.idade_max_input_min)+' min':'—'}` : 'sem auditoria');
    if(recentBox){ recentBox.style.display='none'; recentBox.innerHTML=''; }
    return;
  }
  block.style.display='';
  const erro=Number(U.erro_cm);
  const sinal=Number.isFinite(erro)&&erro>0?'+':'';
  const mae6=A.mae_ultimas_6_cm!=null?`MAE últimas 6: ${nf1.format(A.mae_ultimas_6_cm)} cm`:'MAE últimas 6: —';
  const mae24=A.mae_24h_cm!=null?`24h: ${nf1.format(A.mae_24h_cm)} cm`:'24h: —';
  const q=D.qualidade_ao_vivo||{};
  const iq=D.auditoria_inputs||{};
  set('a-last', `${fmtWhen(U.hora_modelo)} → ${fmtWhen(U.hora_alvo)}`);
  set('a-prevobs', `${fmtNivel(U.nivel_previsto_cm)} × ${fmtNivel(U.observado_cm)}`);
  set('a-err', Number.isFinite(erro)?`${sinal}${nf1.format(erro)} cm`:'—');
  set('a-mae', `${mae6} · ${mae24}`);
  const quality=document.getElementById('a-quality');
  if(quality){
    const warn=q.status==='ATENCAO';
    quality.textContent=warn
      ? `ATENCAO · ${mae24} · maior erro 24h: ${q.maior_erro_abs_24h_cm!=null?nf1.format(q.maior_erro_abs_24h_cm)+' cm':'—'}`
      : (q.status||'sem classificacao');
    quality.style.color=warn?'#b42318':'';
  }
  const inputQuality=document.getElementById('a-input-quality');
  if(inputQuality){
    inputQuality.textContent=iq.status
      ? `${iq.status} · ${iq.n_exatos||0} exatos · ${iq.n_interpolados||0} interpolados · ${iq.n_vizinhos_mais_proximos||0} vizinhos · atraso max ${iq.idade_max_input_min!=null?nf1.format(iq.idade_max_input_min)+' min':'—'}`
      : 'sem auditoria';
    inputQuality.style.color=iq.status==='ATENCAO'||iq.status==='INVALIDO'?'#b42318':'';
  }
  // Lista as últimas conferidas para a visualização detalhada não ficar só com 1 linha.
  if(recentBox){
    const rows=(A.ultimas_conferidas||[]).filter(u=>u&&u.observado_cm!=null&&u.erro_cm!=null).slice(-8).reverse();
    if(!rows.length){ recentBox.style.display='none'; recentBox.innerHTML=''; }
    else{
      const items=rows.map(u=>{
        const e=Number(u.erro_cm);
        const cls=e>0?'e-pos':(e<0?'e-neg':'');
        const s=e>0?'+':'';
        return `<li><b>${fmtWhen(u.hora_modelo)} → ${fmtWhen(u.hora_alvo)}</b>: ${fmtNivel(u.nivel_previsto_cm)} × ${fmtNivel(u.observado_cm)} · erro <span class="${cls}">${s}${nf1.format(e)} cm</span></li>`;
      }).join('');
      recentBox.style.display='';
      recentBox.innerHTML=`<b>Erros recentes (previsto × observado)</b><ul class="audit-recent">${items}</ul>`;
    }
  }
}
function renderLiveStatus(D,hz){
  const box=document.getElementById('live-status-note');
  if(!box) return;
  const q=D&&D.qualidade_ao_vivo||{};
  const A=D&&D.auditoria||{};
  const mae24=A.mae_24h_cm!=null?A.mae_24h_cm:q.mae_24h_cm;
  const iq=D&&D.auditoria_inputs||{};
  const base=D&&D.hora_modelo?fmtWhen(D.hora_modelo):'—';
  const tele=D&&D.telemetria_ultima_em?fmtWhen(D.telemetria_ultima_em):'—';
  const consulted=D&&D.consultado_em?fmtWhen(D.consultado_em):'—';
  const status=String(D&&D.status||D&&D.status_dados||'').toLowerCase();
  const ageAna=ageMin(D&&D.telemetria_ultima_em);
  const stale=status.includes('aguardando')||status.includes('sem dado')||(ageAna!=null&&ageAna>60);
  const parts=[];
  const timing=timingRowsHtml(D);
  if(stale){
    parts.push(`${timing}<b>Previsão mantida da base ${escLive(base)}</b>: a consulta mais recente não trouxe uma leitura ANA nova.`);
  }else{
    parts.push(`${timing}<span class="live-timing-meta">Leituras em :15/:30/:45 servem para mostrar o nível atual; ${telemetryLabel(ageAna)}. A RNA usa somente uma base de hora cheia.</span>`);
  }
  if(q.status==='ATENCAO'){
    parts.push(`<b>${escLive(hzLabel(hz))} em atenção:</b> MAE recente ${mae24!=null?nf1.format(mae24)+' cm':'—'}; maior erro ${q.maior_erro_abs_24h_cm!=null?nf1.format(q.maior_erro_abs_24h_cm)+' cm':'—'}.`);
  }else if(q.status){
    parts.push(`<b>Qualidade recente:</b> ${escLive(q.status)} · MAE 24h ${mae24!=null?nf1.format(mae24)+' cm':'—'}.`);
  }
  if(A.mae_persistencia_24h_cm!=null){
    const persistencia=Number(A.mae_persistencia_24h_cm);
    const melhoria=Number(A.melhoria_vs_persistencia_24h_pct);
    const melhoriaTxt=Number.isFinite(melhoria)?` · ${melhoria>=0?'melhoria':'piora'} de ${nf1.format(Math.abs(melhoria))}% vs persistência`:'';
    parts.push(`Comparação causal: persistência MAE ${Number.isFinite(persistencia)?nf1.format(persistencia):'—'} cm${melhoriaTxt}.`);
  }
  if(iq.n_inputs!=null||iq.n_exatos!=null){
    parts.push(`Inputs da base ${escLive(fmtClock(D&&D.hora_modelo))}: ${iq.n_exatos||0}/${iq.n_inputs||D.inputs_total||'?'} exatos, ${iq.n_inputs_atrasados||0} atrasados.`);
  }else if(D.inputs_total!=null){
    parts.push(`Inputs declarados: ${D.inputs_total}; auditoria detalhada não publicada neste horizonte.`);
  }
  box.className='live-status-note '+(q.status==='ATENCAO'?'warn':(stale?'':'ok'));
  box.innerHTML=parts.join(' ');
  box.style.display='';
  const summary=document.getElementById('live-audit-summary');
  if(summary){
    const n=A.n_conferidas!=null?A.n_conferidas:'—';
    const last=A.ultima_conferida;
    const err=last&&last.erro_cm!=null?`${Number(last.erro_cm)>0?'+':''}${nf1.format(last.erro_cm)} cm`:'—';
    const persist=A.mae_persistencia_24h_cm!=null?` · persistência ${nf1.format(A.mae_persistencia_24h_cm)} cm` : '';
    summary.innerHTML=`<b>${escLive(hzLabel(hz))}:</b> ${n} previsões conferidas · última ${last?`${fmtWhen(last.hora_modelo)} → ${fmtWhen(last.hora_alvo)}`:'ainda não conferida'} · erro da última ${err} · MAE 24h ${mae24!=null?nf1.format(mae24)+' cm':'—'}${persist}.`;
  }
}
function updateMapAccessibleSummary(D,hz){
  const box=document.getElementById('map-accessible-summary'); if(!box) return;
  const root=liveData||D||{};
  const cm=liveNowCm(root);
  const keys=root.horizontes?Object.keys(root.horizontes).filter(k=>/^(2h|4h|8h)/.test(k)).join(', '):(hz||'nenhum');
  box.textContent=`Resumo acessível do mapa: nível observado ${fmtNivel(cm)}; horizonte selecionado ${hz||'—'}; horizontes publicados: ${keys||'nenhum'}. Cota oficial: ${fmtNivel(COTA_INUND)}. A mancha é estimativa de pesquisa e não é alerta oficial.`;
}
function liveWhenText(D,P){
  const reading=D.telemetria_ultima_em||D.hora_modelo||D.consultado_em||P[0];
  const readingAge=ageMin(D.telemetria_ultima_em||reading);
  const robotAge=ageMin(D.consultado_em);
  const stale=(readingAge!=null&&readingAge>30)||(robotAge!=null&&robotAge>15);
  document.getElementById('live-bar').classList.toggle('stale',stale);
  const label=`Última leitura ${fmtClockDate(reading)}`;
  if(readingAge!=null&&readingAge>30) return `${label} · ${PrevineFmtQuando.fmtAge(readingAge)}`;
  if(robotAge!=null&&robotAge>15) return `Última atualização ${fmtClockDate(D.consultado_em)} · ${PrevineFmtQuando.fmtAge(robotAge)}`;
  return label;
}
function liveWhenKind(D){
  const readingAge=ageMin(D&&D.telemetria_ultima_em);
  const robotAge=ageMin(D&&D.consultado_em);
  return ((readingAge!=null&&readingAge>30)||(robotAge!=null&&robotAge>15))?'atrasado':'leitura';
}
function semHorizontes(x){ return !x || !x.horizontes || !Object.keys(x.horizontes).length; }
function temPrevisao(x){
  if(!x) return false;
  if(x.nivel_previsto_cm!==null && x.nivel_previsto_cm!==undefined && x.nivel_previsto_cm!=='') return true;
  return Array.isArray(x.passos) && x.passos.some(P=>Array.isArray(P)&&P.length>=3&&P[2]!==null&&P[2]!==undefined&&P[2]!=='');
}
// falha momentânea de telemetria: NENHUM horizonte tem previsão de verdade.
// Ancorado na previsão (e não em 'horizontes'), que o prepareLiveData pode
// sintetizar vazio a partir de 'passos' — vale igual na 1ª carga e no refresh de 60 s.
function liveSemDado(){
  if(!liveData) return false;
  const hs=liveData.horizontes||{};
  const algum = Object.keys(hs).length ? Object.entries(hs).some(([key,D])=>liveHorizonReady(key,D)) : temPrevisao(liveData);
  return !algum;
}
function renderLiveStep(){
  const horizons=liveData&&liveData.horizontes||{};
  if(!liveHorizonReady(liveHz,horizons[liveHz])) liveHz=['2h','4h','8h','12h'].find(key=>liveHorizonReady(key,horizons[key]))||null;
  updateLiveHzButtons();
  if(liveSemDado()){                 // Sem previsao valida: apresentar a telemetria observada e a causa do bloqueio.
    document.body.classList.add('live');
    const now=liveNowCm(liveData);
    const leitura=liveData&&liveData.telemetria_ultima_em;
    const idade=ageMin(leitura);
    const modelo=(liveData&&liveData.horizontes&&liveData.horizontes['2h'])||liveData||{};
    const motivo=String(modelo.status||'aguardando dados horários completos')
      .replace(/^indispon[ií]vel:\s*/i,'').trim();
    const bar=document.getElementById('live-bar');
    if(bar){bar.style.display='';bar.classList.toggle('stale',idade==null||idade>60);}
    const hzsel=document.getElementById('live-hz'); if(hzsel)hzsel.style.display='none';
    set('live-kind',now==null?'indisponível':'leitura observada');
    set('live-when',leitura?('Última leitura '+fmtClockDate(leitura)+(idade!=null?' · '+PrevineFmtQuando.fmtAge(idade):'')):'Sem leitura disponível');
    set('s-now',now==null?'—':fmtNivel(now));
    set('r-now',now==null?'—':fmtNivel(now));
    set('s-fore','—'); set('r-fore','—');
    const note=document.getElementById('live-note');
    if(note){
      note.style.display='';
      note.textContent=(now==null?'Sem nível observado recente.':'Nível observado da ANA disponível; não é previsão.')
        +' RNA de 2h indisponível: '+motivo+'. Não foi publicada previsão sem entradas horárias válidas.';
    }
    EVENTS['__live__']={
      label:'AO VIVO',horizonte:'—',combo:'—',pers:null,ilustra:false,
      estatico:false,n:1,pico_obs_cm:now,
      series:[[leitura||liveData.consultado_em||liveData.gerado_em,now,null,null]]
    };
    curEv='__live__'; tIdx=0;
    updateMapAccessibleSummary(liveData,'previsão indisponível');
    renderFrame();
    return;
  }
  const L=activeLiveData();
  const passosL=L&&Array.isArray(L.passos)&&L.passos.length?L.passos:
    (L&&horizonHasForecast(L)?[[L.hora_alvo||L.gerado_em||L.hora_modelo,liveNowCm(L),L.nivel_previsto_cm]]:null);
  if(L && passosL && passosL.length){
    const P=passosL[liveIdx%passosL.length]; // [datahora, atual, previsto] ou [datahora, atual, observado, previsto]
    const matched=liveMatchedAudit(L);
    // P[2], quando existe, é a leitura disponível na hora-base; não a
    // observação do horário-alvo. Só uma auditoria target-exact pode preencher
    // “Observado” e o erro da previsão.
    const obs=(L.modo==='replay'&&P.length>3)?P[2]:(matched?matched.observado_cm:null);
    const prev=P.length>3?P[3]:P[2];
    EVENTS['__live__']={label:'AO VIVO',horizonte:L.horizonte||liveHz||'2h',combo:L.modelo||'—',pers:null,ilustra:false,estatico:false,n:1,pico_obs_cm:P[1],series:[[P[0],P[1],obs,prev]]};
    // bankfull_cm is the official cota; the HAND layer uses its own zero.
    bankfull=handZeroCm(L);
    curEv='__live__'; tIdx=0;
    const hz=L.horizonte||liveHz||'2h';
    const hzTxt=L.rotulo||hzLabel(hz);
    set('hz',hzTxt); set('hz2',hzTxt); set('s-hz','+'+hzTxt); set('s-hz2',hzHours(hz,L));
    const tipo=(L.tipo||L.modelo_tipo||'').toString().toUpperCase();
    const tipoTxt=tipo?' '+tipo:'';
    const modoTxt=(L.modo||liveData.modo)==='replay'?'replay':'ao vivo';
    const ei=document.getElementById('evinfo');
    if(ei) ei.innerHTML=liveInfoHtml(L,P,hz,tipoTxt,modoTxt);
    renderLiveAudit(L);
    renderLiveStatus(L,hz);
    updateMapAccessibleSummary(L,hz);
    set('live-kind', liveWhenKind(L));
    set('live-when', liveWhenText(L,P));
    renderFrame();
    return;
  }
  const passosFallback=liveData&&Array.isArray(liveData.passos)&&liveData.passos.length?liveData.passos:null;
  if(!passosFallback){
    updateMapAccessibleSummary(liveData,'indisponível');
    return;
  }
  const P=passosFallback[liveIdx%passosFallback.length]; // [datahora, nivel_atual_cm, nivel_previsto_cm]
  EVENTS['__live__']={label:'AO VIVO',horizonte:liveData.horizonte||'2h',combo:liveData.modelo||'—',pers:null,ilustra:false,estatico:false,n:1,pico_obs_cm:P[1],series:[[P[0],P[1],null,P[2]]]};
  // bankfull_cm is the official cota; the HAND layer uses its own zero.
  bankfull=handZeroCm(liveData);
  curEv='__live__'; tIdx=0;
  const hz=liveData.horizonte||'2h';
  const hzTxt=liveData.rotulo||hzLabel(hz);
  set('hz',hzTxt); set('hz2',hzTxt); set('s-hz','+'+hzTxt); set('s-hz2',hzHours(hz,liveData));
  const tipo=(liveData.tipo||liveData.modelo_tipo||'').toString().toUpperCase();
  const tipoTxt=tipo?' '+tipo:'';
  const modoTxt=liveData.modo==='replay'?'replay':'ao vivo';
  const ei=document.getElementById('evinfo');
  if(ei) ei.innerHTML=liveInfoHtml(liveData,P,hz,tipoTxt,modoTxt);
  renderLiveAudit(liveData);
  renderLiveStatus(liveData,hz);
  updateMapAccessibleSummary(liveData,hz);
  set('live-kind', liveWhenKind(liveData));
  set('live-when', liveWhenText(liveData,P));
  renderFrame();
}
let liveEntering=false;
let liveRetryDelay=5000;
async function enterLive(){
  if(liveEntering) return;
  liveEntering=true;
  clearTimeout(liveTimer);
  let d; try{ d=await fetchLiveJson(); }
  catch(e){
    if(window.PREVINE_PUBLIC) window.PREVINE_PUBLIC.failed(true);
    const note=document.getElementById('live-note');
    if(note){note.style.display='';note.textContent='Tentando atualizar os dados novamente…';}
    liveTimer=setTimeout(enterLive,liveRetryDelay);
    liveRetryDelay=Math.min(liveRetryDelay*2,30000);
    return;
  } finally { liveEntering=false; }
  liveRetryDelay=5000;
  if(window.PREVINE_PUBLIC) window.PREVINE_PUBLIC.recovered();
  liveData=d; prepareLiveData(liveData); updateTelemetryMarkers(liveData); if(window.PREVINE_PANORAMA)PREVINE_PANORAMA.update(liveData,activeLiveData()); liveMode=true; document.body.classList.add('live'); liveIdx=0; const toggle=document.getElementById('live-btn'); if(toggle){toggle.textContent='← Voltar ao histórico';toggle.setAttribute('aria-pressed','true');}
  document.getElementById('live-bar').style.display='';
  document.getElementById('live-hz').style.display='flex';
  const note=document.getElementById('live-note');
  const aviso=String(d.aviso||'').trim();
  const showAviso=!!aviso && !/^EXPERIMENTAL\b/i.test(aviso);
  note.style.display=showAviso?'':'none';
  note.textContent=showAviso?aviso:'';
  if(playing){playing=false; clearTimeout(timer); document.getElementById('play').textContent='▶';}
  if(d.modo==='replay' && Array.isArray(d.passos)){
    renderLiveStep(); clearInterval(liveTimer);
    liveTimer=setInterval(()=>{ const L=activeLiveData(); const n=L&&L.passos?L.passos.length:liveData.passos.length; liveIdx=(liveIdx+1)%n; renderLiveStep(); }, d.intervalo_ms||2500);
  } else { // ao_vivo real: repesca frequente e explícita; falha de rede não vira "robô atrasado"
    if(semHorizontes(d)) liveData.passos=[[d.gerado_em, liveNowCm(d), d.nivel_previsto_cm]];
    renderLiveStep();
    clearInterval(liveTimer);
    liveTimer=setInterval(async()=>{
      try{
        const j=await fetchLiveJson(); if(window.PREVINE_PUBLIC) window.PREVINE_PUBLIC.recovered();
        liveData=j;
        if(semHorizontes(j)) liveData.passos=[[j.gerado_em,liveNowCm(j),j.nivel_previsto_cm]];
        prepareLiveData(liveData);
        updateTelemetryMarkers(liveData);
        if(window.PREVINE_PANORAMA)PREVINE_PANORAMA.update(liveData,activeLiveData());
        liveIdx=0;
        renderLiveStep();
      }catch(e){
        // Mantém o último snapshot visível, mas deixa claro que o navegador
        // não conseguiu confirmar o estado atual — sem culpar o robô.
        renderLiveStep();
        window.PREVINE_PUBLIC.failed(false);
      }
    }, 30000);
  }
}
function exitLive(){ liveMode=false; clearInterval(liveTimer); liveTimer=null; document.body.classList.remove('live');
  document.getElementById('live-bar').style.display='none'; document.getElementById('live-note').style.display='none';
  document.getElementById('live-hz').style.display='none';
  const hstatus=document.getElementById('live-horizon-status'); if(hstatus){hstatus.style.display='none';hstatus.textContent='';}
  if(window.PREVINE_PANORAMA)PREVINE_PANORAMA.update(null);
  const toggle=document.getElementById('live-btn'); if(toggle){toggle.textContent='🔴 Ativar previsão ao vivo · Santa Tereza';toggle.setAttribute('aria-pressed','false');}
  delete EVENTS['__live__']; setEvent(Object.keys(EVENTS)[0]); }

function buildScenarios(){
  const scn=document.getElementById('scn'); const groups={'Cheias que transbordaram':[],'Testes de previsão':[],'Referência':[]};
  Object.keys(EVENTS).forEach(k=>{const E=EVENTS[k];
    if(E.estatico) groups['Referência'].push(k);
    else if(E.ilustra) groups['Cheias que transbordaram'].push(k);
    else groups['Testes de previsão'].push(k);});
  Object.entries(groups).forEach(([g,ks])=>{ if(!ks.length)return;
    const lab=document.createElement('div'); lab.className='grp'; lab.textContent=g; scn.appendChild(lab);
    ks.forEach(k=>{const b=document.createElement('button'); b.dataset.ev=k; b.textContent=EVENTS[k].label; b.onclick=()=>setEvent(k); scn.appendChild(b);});
  });
}

async function init(){
  if(window.PREVINE_PANORAMA)PREVINE_PANORAMA.init({
    historyRawUrl:LIVE_RAW_URL.replace('previsao_ao_vivo','historico_previsoes_ao_vivo'),
    historyFile:'historico_previsoes_ao_vivo.json',
    stationCode:'86472600',
    cotaInundCm:COTA_INUND,
    onLayout:()=>{if(map)setTimeout(()=>map.invalidateSize(),50);}
  });
  document.getElementById('mode-t').addEventListener('click',()=>ensureHand().then(renderFrame));
  PrevineSiteRuntime.bindRange(document.getElementById('time'),value=>{tIdx=value;},renderFrame);
  PrevineSiteRuntime.bindRange(document.getElementById('bankfull'),value=>{bankfull=value; calibByEvent[curEv]=bankfull; set('bfval',(bankfull/100).toFixed(1)+' m'); set('bfevent',(bankfull/100).toFixed(1)+' m (ajustado)');},renderFrame,value=>(value/100).toFixed(1).replace('.',',')+' m');
  document.getElementById('play').onclick=()=>{playing=!playing; const b=document.getElementById('play'); b.textContent=playing?'⏸':'▶'; b.setAttribute('aria-label',playing?'Pausar linha do tempo':'Reproduzir linha do tempo'); if(playing)tick(); else clearTimeout(timer);};
  document.getElementById('hydro').addEventListener('click',e=>{const E=EVENTS[curEv]; if(E.series.length<2)return;
    const r=e.currentTarget.getBoundingClientRect(), sx=(e.clientX-r.left)/r.width*320;
    let i=Math.round((sx-6)/(320-12)*(E.series.length-1)); i=Math.max(0,Math.min(E.series.length-1,i)); tIdx=i; document.getElementById('time').value=i; renderFrame();});
  document.getElementById('hydro').addEventListener('keydown',e=>{const E=EVENTS[curEv]; if(!E||E.series.length<2)return;
    if(e.key==='Enter'||e.key===' '){e.preventDefault(); document.getElementById('time').focus(); return;}
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault(); const max=E.series.length-1;
    tIdx=e.key==='Home'?0:e.key==='End'?max:Math.max(0,Math.min(max,tIdx+(e.key==='ArrowRight'?1:-1)));
    document.getElementById('time').value=tIdx; renderFrame();});
  document.querySelectorAll('.method .step').forEach(s=>{s.setAttribute('tabindex','0');s.setAttribute('role','button');const open=()=>set('method-exp',s.dataset.exp);s.onclick=open;s.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}}});
  document.getElementById('live-btn').onclick=()=>liveMode?exitLive():enterLive();
  document.querySelectorAll('[data-live-hz]').forEach(b=>b.onclick=()=>setLiveHorizon(b.dataset.liveHz));

  const spatialReady=Promise.all([loadContornos(), loadElevation()]);
  if(typeof L!=='undefined'){
    map=L.map('map',{scrollWheelZoom:false}).fitBounds(BOUNDS);
    const sat=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,maxNativeZoom:19,attribution:'© Esri, Maxar'});
    const labels=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,maxNativeZoom:19});
    const osm=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
    PrevineSiteRuntime.installTileFallback(map,sat,osm);
    sat.addTo(map); labels.addTo(map);
    if(window.PREVINE_CITY_MAP) PREVINE_CITY_MAP.init({map:map,city:'santa_tereza',bounds:BOUNDS,variant:'completa'});
    telemetryLayer=L.layerGroup().addTo(map);
    const layerControl=L.control.layers(
      {'Satélite':sat,'Ruas':osm},
      {'Rótulos':labels,'Estações hidrotelemétricas':telemetryLayer},
      {position:'topright'}
    ).addTo(map);
    spatialReady.then(()=>{ if(elevationMeta&&elevationMeta.visual_png){
      const mdtBounds=[[elevationMeta.S,elevationMeta.W],[elevationMeta.N,elevationMeta.E]];
      const mdtVisualUrl=new URL(elevationMeta.visual_png,new URL(ELEVATION_URL,document.baseURI)).href;
      const mdtVisual=L.imageOverlay(mdtVisualUrl,mdtBounds,{opacity:.48,interactive:false,alt:'MDT de Santa Tereza da mesma fonte do HAND'});
      layerControl.addOverlay(mdtVisual,'MDT atual · mesma fonte do HAND');
    }});
    // A borda prevista fica sempre acima do azul para a RNA continuar visível,
    // mesmo quando a mancha futura coincide com a atual ou fica contida nela.
    map.createPane('predictionUncertaintyPane').style.zIndex=410;
    map.createPane('predictionFillPane').style.zIndex=420;
    map.createPane('currentFloodPane').style.zIndex=430;
    map.createPane('predictionOutlinePane').style.zIndex=440;
    uncLayer=L.geoJSON(null,{pane:'predictionUncertaintyPane',style:{color:'transparent',weight:0,fillColor:'#ff8a00',fillOpacity:.2}}).addTo(map);
    foreLayer=L.geoJSON(null,{pane:'predictionFillPane',style:{color:'#f07b00',weight:.8,fillColor:'#ff8a00',fillOpacity:.42}}).addTo(map);
    nowLayer=L.geoJSON(null,{pane:'currentFloodPane',style:{color:'#123f9e',weight:1.5,fillColor:'#4a7bdb',fillOpacity:.62}}).addTo(map);
    foreOutlineLayer=L.geoJSON(null,{pane:'predictionOutlinePane',style:{color:'#f07b00',weight:2,opacity:.92,fill:false,fillOpacity:0,dashArray:'6 5',lineCap:'round'}}).addTo(map);
    layerControl.addOverlay(nowLayer,'Água estimada agora');
    layerControl.addOverlay(foreLayer,'Avanço previsto');
    layerControl.addOverlay(foreOutlineLayer,'Borda prevista');
    layerControl.addOverlay(uncLayer,'Faixa de incerteza');
    const st=HAND.station, pt=HAND.ponte;
    TELEMETRY_STATIONS.forEach(meta=>{
      const target=meta.code==='86472600';
      const marker=L.circleMarker([meta.lat,meta.lon],{
        radius:target?8:7,
        color:'#fff',
        weight:2,
        fillColor:target?'#1e5fbf':'#087f5b',
        fillOpacity:.95
      }).addTo(telemetryLayer);
      marker.bindTooltip(meta.name,{direction:'top'});
      marker.bindPopup(telemetryReadingHtml(meta,null,null));
      telemetryMarkers.set(meta.code,marker);
    });
    const stationControl=L.control({position:'topleft'});
    stationControl.onAdd=()=>{
      const div=L.DomUtil.create('div','leaflet-bar');
      const button=L.DomUtil.create('a','',div);
      button.href='#';
      button.title='Ver todas as estações hidrotelemétricas';
      button.setAttribute('aria-label',button.title);
      button.innerHTML='&#9673;';
      button.style.fontSize='20px';
      button.onclick=e=>{
        e.preventDefault();
        L.DomEvent.stopPropagation(e);
        map.fitBounds(
          L.latLngBounds(TELEMETRY_STATIONS.map(s=>[s.lat,s.lon])),
          {padding:[24,24]}
        );
      };
      return div;
    };
    stationControl.addTo(map);
    if(pt) L.circleMarker([pt.lat,pt.lon],{radius:6,color:'#fff',weight:2,fillColor:'#b04538',fillOpacity:.95}).addTo(map).bindPopup('<b>'+pt.label+'</b>');
    // Clique no terreno: mostrar só o que ajuda a ler o ponto rapidamente.
    map.on('click', async e=>{
      await ensureHand();
      const hd=handAt(e.latlng.lat,e.latlng.lng), elev=elevationAt(e.latlng.lat,e.latlng.lng);
      if(hd==null&&elev==null) return;

      const floodSimple=(row)=>{
        if(!liveMode||!row||!row.ready||!hd||String((row.D&&row.D.modo)||'').toLowerCase()==='replay') return 'Indisponível';
        const forecast=firstNumber(row.D&&row.D.nivel_previsto_cm);
        if(forecast==null) return 'Indisponível';
        const pointHand=hd.dm/10;
        const rowZero=handZeroCm(row.D||activeLiveData()||liveData);
        const spatialHand=stageToSpatialHand(forecast,rowZero);
        // O valor 25 m é o teto do payload web, não necessariamente o HAND
        // exato do ponto. Se a previsão está abaixo desse piso, sabemos que
        // NÃO alcança o ponto. Acima dele, o produto atual não permite dizer SIM.
        if(hd.saturated) return spatialHand<pointHand?'NÃO':'Fora da faixa';
        return spatialHand>pointHand+0.03?'SIM':'NÃO';
      };

      const horizons=new Map(mapForecastHorizons().map(row=>[row.key,row]));
      const statusClass=value=>value==='SIM'?'color:#b42318':(value==='NÃO'?'color:#087f5b':'color:#6b7280');
      const keys=['2h','4h'];
      if(liveMode&&liveHorizonReady('8h',(liveData&&liveData.horizontes||{})['8h'])) keys.push('8h');
      if(liveMode&&liveHorizonReady('12h',(liveData&&liveData.horizontes||{})['12h'])) keys.push('12h');
      const rows=keys.map(key=>{
        const value=floodSimple(horizons.get(key));
        return '<div style="display:flex;justify-content:space-between;gap:18px;padding:5px 0;border-top:1px solid #edf1ee"><span>Água em +'+key.replace('h',' h')+'</span><b style="'+statusClass(value)+'">'+value+'</b></div>';
      }).join('');

      const popupZeroM=handZeroCm(activeLiveData()||liveData)/100;
      const pointHandM=hd?hd.dm/10:null;
      const gaugeNeededM=pointHandM==null?null:pointHandM+popupZeroM;
      const gaugeTxt=gaugeNeededM==null
        ?'indisponível'
        :(hd.saturated?'pelo menos '+nf1.format(gaugeNeededM)+' m':'≈ '+nf1.format(gaugeNeededM)+' m');

      let html='<div class="pt-pop" style="min-width:220px;line-height:1.35">';
      html+='<b>Neste ponto</b>';
      html+='<div style="margin-top:7px"><b>Nível da régua para a água chegar aqui:</b> '+gaugeTxt+'</div>';
      html+='<div><b>Latitude:</b> '+e.latlng.lat.toFixed(5)+'</div>';
      html+='<div><b>Longitude:</b> '+e.latlng.lng.toFixed(5)+'</div>';
      html+='<div style="margin-top:8px">'+rows+'</div>';
      html+='</div>';
      L.popup({closeButton:true,maxWidth:280}).setLatLng(e.latlng).setContent(html).openOn(map);
    });
  } else {
    const box=document.getElementById('map');
    const b=document.createElement('div'); b.className='banner'; b.textContent='Mapa base (Leaflet) não carregou aqui — abra pelo GitHub Pages.'; box.appendChild(b);
  }
  spatialReady.then(()=>{ if(liveMode) renderLiveStep(); else renderFrame(); });
  setEvent(curEv);            // frame inicial (sobrescrito pelo ao vivo)
  enterLive();                // simulador = só AO VIVO (previsão real)
}

init();
