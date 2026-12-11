
(function(){
  "use strict";
  const PAYLOAD = JSON.parse(document.getElementById('data').textContent);
  const posOK = m => ['PERS_geral','PERS_treino','PERS_validacao','PERS_teste'].every(k=> m[k]==null || m[k]>0) && m.PERS_teste!=null && m.PERS_teste>0;
  const MODELS = PAYLOAD.models.filter(m=>posOK(m));

  const HORIZONS = ['2h','4h','8h','12h'];
  const HCOLOR = {'2h':'var(--s-2h)','4h':'var(--s-4h)','8h':'var(--s-8h)','12h':'var(--s-12h)'};
  const FAMS = ['2H_ALT','2H_CONV','4H_ALT','4H_CONV','8H_ALT','8H_CONV','12H_ALT','12H_CONV'];
  const FAMLABEL = f => f.replace('_',' ').replace('H','h');
  const FAMFULL = f => {
    const [h,t]=f.split('_');
    return h.replace('H','h')+' — '+(t==='ALT'?'alternativa':'convencional');
  };

  const nf = new Intl.NumberFormat('pt-BR');
  const fmt = (v,d=3)=> (v==null||Number.isNaN(v)) ? '—' :
    new Intl.NumberFormat('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}).format(v);
  const fmt1 = v=>fmt(v,1), fmt2 = v=>fmt(v,2);

  /* ---------------- state ---------------- */
  const state = {h:'all', tipo:'all', search:'', sortKey:'score_equilibrio', sortDir:-1};

  const filtered = () => MODELS.filter(m =>
    (state.h==='all'   || m.horizonte===state.h) &&
    (state.tipo==='all'|| m.tipo===state.tipo)
  );

  /* ---------------- svg helpers ---------------- */
  const NS='http://www.w3.org/2000/svg';
  function el(tag, attrs, parent){
    const n=document.createElementNS(NS,tag);
    for(const k in attrs) n.setAttribute(k,attrs[k]);
    if(parent) parent.appendChild(n);
    return n;
  }
  function txt(node,s){ node.textContent=s; return node; }

  /* ---------------- tooltip ---------------- */
  const tip = document.getElementById('tip');
  function tipRow(label, value, cls){
    const r=document.createElement('div'); r.className='t-row';
    const l=document.createElement('span'); l.className='t-l'; l.textContent=label;
    const v=document.createElement('span'); v.className='t-v'+(cls?' '+cls:''); v.textContent=value;
    r.append(l,v); return r;
  }
  function showTipModel(m, ev){
    tip.replaceChildren();
    const name=document.createElement('div'); name.className='t-name';
    const key=document.createElement('span'); key.className='t-key'; key.style.background=HCOLOR[m.horizonte]||'var(--accent)';
    name.append(key, document.createTextNode(m.modelo));
    tip.appendChild(name);
    tip.appendChild(tipRow('Família', FAMLABEL(m.familia)));
    tip.appendChild(tipRow('PERS geral', fmt(m.PERS_geral), m.PERS_geral<0?'neg':''));
    tip.appendChild(tipRow('PERS validação', fmt(m.PERS_validacao), m.PERS_validacao<0?'neg':''));
    tip.appendChild(tipRow('PERS teste', fmt(m.PERS_teste), m.PERS_teste<0?'neg':''));
    tip.appendChild(tipRow('Equilíbrio', fmt(m.score_equilibrio), m.score_equilibrio<0?'neg':''));
    tip.appendChild(tipRow('MAE teste', fmt1(m.MAE_teste_cm)+' cm'));
    tip.appendChild(tipRow('E95 teste', fmt1(m.E95_teste_cm)+' cm'));
    tip.appendChild(tipRow('Neurônios · inputs', m.neuronios+' · '+m.n_inputs));
    moveTip(ev); tip.style.display='block';
  }
  function showTipRows(title, rows, ev){
    tip.replaceChildren();
    const name=document.createElement('div'); name.className='t-name'; name.textContent=title;
    tip.appendChild(name);
    rows.forEach(([l,v,cls])=>tip.appendChild(tipRow(l,v,cls)));
    moveTip(ev); tip.style.display='block';
  }
  function moveTip(ev){
    const pad=14, w=tip.offsetWidth||260, h=tip.offsetHeight||120;
    let x=ev.clientX+pad, y=ev.clientY+pad;
    if(x+w>window.innerWidth-8) x=ev.clientX-w-pad;
    if(y+h>window.innerHeight-8) y=ev.clientY-h-pad;
    tip.style.left=x+'px'; tip.style.top=y+'px';
  }
  function hideTip(){ tip.style.display='none'; }
  function hoverable(node, onmove){
    node.addEventListener('pointermove', onmove);
    node.addEventListener('pointerleave', hideTip);
  }

  /* ---------------- header / KPIs / champions (static) ---------------- */
  document.getElementById('stamp').textContent =
    'Leitura deste painel: os totais são calculados ao carregar os payloads de Santa Tereza e Muçum; “rodadas históricas catalogadas” é esforço de pesquisa e treino, não atualização ao vivo. A varredura completa segue na base auditável.';
  document.getElementById('src').textContent =
    'Fontes do recorte: payloads JSON embutidos de Santa Tereza e Muçum; resultados apoiados em planilha auditável, arquivo .mat e status/CSV MATLAB. “Rodadas históricas catalogadas” vem de assets/data/rodadas_realizadas.json. Valores por modelo estão íntegros nas tabelas; os gráficos são leituras agregadas do mesmo recorte.';

  // total de redes apresentadas soma TODAS as cidades do site, não só Santa Tereza —
  // cada painel de cidade chama PREVINE_SHARED.registrarModelosCidade(n) com o próprio
  // MODELS.length assim que carrega, e o card cresce sozinho (sem hardcode de cidade)
  let totalRedesTodasCidades = 0;
  let totalAltTodasCidades = 0;
  let totalConvTodasCidades = 0;
  const modelosPorCidade = {};
  function atualizaTotalRedes(){
    const el = document.getElementById('kpi-total-redes');
    if (el) el.textContent = nf.format(totalRedesTodasCidades);
  }
  function atualizaHeroResumo(){
    const el = document.getElementById('hero-model-breakdown');
    if (!el) return;
    const cidades=[];
    if (modelosPorCidade.santa_tereza!=null) cidades.push(nf.format(modelosPorCidade.santa_tereza)+' Santa Tereza');
    if (modelosPorCidade.mucum!=null) cidades.push(nf.format(modelosPorCidade.mucum)+' Muçum');
    el.textContent = nf.format(totalRedesTodasCidades)+' modelos qualificados no recorte'+(cidades.length ? ' · '+cidades.join(' + ') : '');
  }
  function registrarModelosCidade(n,cidade){
    const valor=Number(n)||0;
    totalRedesTodasCidades += valor;
    if (cidade) modelosPorCidade[cidade]=valor;
    atualizaTotalRedes();
    atualizaHeroResumo();
  }
  function atualizaAbordagensTotal(){
    const el = document.getElementById('kpi-abordagens-total');
    if (el) el.textContent = nf.format(totalConvTodasCidades)+' CONV · '+nf.format(totalAltTodasCidades)+' ALT';
  }
  function registrarAbordagensCidade(nAlt,nConv){
    totalAltTodasCidades += Number(nAlt)||0;
    totalConvTodasCidades += Number(nConv)||0;
    atualizaAbordagensTotal();
  }

  // horizontes de previsão: união entre cidades (2h de Santa Tereza + 4h de Muçum
  // etc.) — cada painel registra os próprios horizontes, sem hardcode de cidade
  let horizontesTodasCidades = new Set();
  function atualizaHorizontesTotal(){
    const el = document.getElementById('kpi-horizontes-total');
    const nt = document.getElementById('kpi-horizontes-note');
    const ordenado = Array.from(horizontesTodasCidades).sort((a,b)=>(parseInt(a)||0)-(parseInt(b)||0));
    if (el) el.textContent = nf.format(ordenado.length);
    if (nt) nt.textContent = ordenado.join(' · ');
  }
  function registrarHorizontesCidade(lista){
    (lista||[]).forEach(h=>{ if(h) horizontesTodasCidades.add(h); });
    atualizaHorizontesTotal();
  }

  // "rodadas realizadas" é métrica de ESFORÇO/PROCESSO (todo o histórico de
  // treino), diferente de "redes apresentadas" (só os modelos qualificados) —
  // por isso não vem do payload de modelos: lê assets/data/rodadas_realizadas.json,
  // gerado por uma varredura real das pastas de rodada no disco (ver
  // codigo_python/08_resultados_modelos/gerar_rodadas_realizadas.py). Carrega uma
  // vez e atualiza o card quando chegar — cresce sozinho a cada rodada nova.
  (function carregaRodadasRealizadas(){
    fetch('assets/data/rodadas_realizadas.json', {cache:'no-store'})
      .then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
      .then(d=>{
        const dias = new Set();
        let pastas = 0;
        Object.values(d.cidades||{}).forEach(c=>{
          (c.dias||[]).forEach(dt=>dias.add(dt));
          pastas += (c.pastas||[]).length;
        });
        const el = document.getElementById('kpi-dias-total');
        if (el) el.textContent = nf.format(pastas);
        const note = el && el.parentElement ? el.parentElement.querySelector('.k-note') : null;
        if (note) note.textContent = nf.format(dias.size)+' dias distintos · todas as rodadas catalogadas de Santa Tereza e Muçum';
        const heroRounds = document.getElementById('hero-rounds-breakdown');
        if (heroRounds) heroRounds.textContent = nf.format(pastas)+' pastas de rodada em '+nf.format(dias.size)+' dias distintos.';
      })
      .catch(e=>{
        const el = document.getElementById('kpi-dias-total');
        if (el) el.textContent = '—';
        const heroRounds = document.getElementById('hero-rounds-breakdown');
        if (heroRounds) heroRounds.textContent = 'O histórico de rodadas está indisponível nesta carga.';
        console.warn('rodadas_realizadas.json indisponível:', e.message);
      });
  })();

  (function renderKpis(){
    registrarModelosCidade(MODELS.length,'santa_tereza');   // conta de Santa Tereza entra na soma total
    const isAlt = m => /ALT/i.test(m.familia||'');
    const nAlt = MODELS.filter(isAlt).length;
    const nConv = MODELS.length - nAlt;
    registrarAbordagensCidade(nAlt,nConv);
    const horizontes = Array.from(new Set(MODELS.map(m=>m.horizonte).filter(Boolean)))
      .sort((a,b)=> (parseInt(a)||0)-(parseInt(b)||0));
    registrarHorizontesCidade(horizontes);
    const data=[
      // catálogo de pesquisa: contagem calculada a partir dos modelos carregados
      {label:'Modelos qualificados', value:nf.format(totalRedesTodasCidades), note:'282 Santa Tereza + 20 Muçum · pacote q83 corrigido', id:'kpi-total-redes'},
      {label:'Horizontes de previsão', value:nf.format(horizontesTodasCidades.size), note:horizontes.join(' · '), id:'kpi-horizontes-total', noteId:'kpi-horizontes-note'},
      {label:'Tipos de modelo no recorte', value:'2 tipos', note:'Os modelos qualificados estão classificados em CONV e ALT; o histórico completo das rodadas aparece no card ao lado e no catálogo.', id:'kpi-abordagens-total'},
      {label:'Rodadas históricas catalogadas', value:'…', note:'pastas de rodada · carregando os dias distintos', id:'kpi-dias-total'}
    ];
    data[0].note='282 Santa Teresa + 20 Mu\u00e7um \u00b7 pacote q83 corrigido';
    const root=document.getElementById('kpis');
    data.forEach(d=>{
      const c=document.createElement('div'); c.className='kpi';
      const l=document.createElement('div'); l.className='k-label'; l.textContent=d.label;
      const v=document.createElement('div'); v.className='k-value'; v.textContent=d.value; if(d.id) v.id=d.id;
      const n=document.createElement('div'); n.className='k-note'; n.textContent=d.note; if(d.noteId) n.id=d.noteId;
      c.append(l,v,n); root.appendChild(c);
    });
  })();

  /* ---------------- diagrama da rede ---------------- */
  (function renderNet(){
    const box=document.getElementById('net-diagram'); if(!box) return;
    const W=340,H=170;
    const svg=el('svg',{viewBox:`0 0 ${W} ${H}`});
    const inX=26, hidX=170, outX=314;
    const inputs=[['nível Santa Tereza',30],['nível D-1h',68],['nível montante',106],['chuva 36h',144]];
    const hid=[22,53,84,115,146];
    const outY=88;
    hid.forEach(hy=>{
      inputs.forEach(([,iy])=>el('line',{x1:inX+7,y1:iy,x2:hidX-8,y2:hy,stroke:'var(--grid)','stroke-width':1},svg));
      el('line',{x1:hidX+8,y1:hy,x2:outX-9,y2:outY,stroke:'var(--grid)','stroke-width':1},svg);
    });
    inputs.forEach(([lab,iy])=>{
      el('circle',{cx:inX,cy:iy,r:6,fill:'var(--s-2h)',stroke:'var(--surface)','stroke-width':2},svg);
      txt(el('text',{x:inX+12,y:iy-8,class:'axis-t',style:'font-size:9.5px'},svg),lab);
    });
    hid.forEach(hy=>el('circle',{cx:hidX,cy:hy,r:7,fill:'var(--off)',stroke:'var(--surface)','stroke-width':2},svg));
    el('circle',{cx:outX,cy:outY,r:8,fill:'var(--accent)',stroke:'var(--surface)','stroke-width':2},svg);
    txt(el('text',{x:inX-6,y:H-6,class:'axis-t'},svg),'inputs');
    txt(el('text',{x:hidX,y:H-6,'text-anchor':'middle',class:'axis-t'},svg),'camada oculta');
    txt(el('text',{x:outX+4,y:H-6,'text-anchor':'end',class:'axis-t'},svg),'nível em N horas');
    box.appendChild(svg);
  })();

  /* ---------------- achados ---------------- */
  (function renderFinds(){
    const GROUPS=[
      {title:'Auditoria q83 — correção aplicada', color:'var(--chrome)', items:[
        {stat:'20/20', title:'Recortes temporais passaram no pré-voo', text:'Todos os modelos foram reconstruídos para manter somente linhas cujo alvo está exatamente em t+H e no mesmo evento. Nenhum alvo foi preenchido por outro evento.'},
        {stat:'20/20', title:'Proveniência do alvo disponível', text:'Cada planilha corrigida traz ALVO_EVENTO, data/hora e código sequencial do alvo. A coluna ALVO_EXATO_T_MAIS_H confirma a regra temporal.'},
        {stat:'MAT ↔ Excel', title:'Reconciliação obrigatória', text:'A publicação só é montada quando RNA_FINAL do Excel coincide com Tctot1 do MAT e a aritmética NIVEL_FUTURO = nível atual + OUTxxH_DIF fecha sem divergência.'}]},
      {title:'Leitura correta dos resultados', h:'2h', items:[
        {stat:'por evento', title:'PERS não é apenas o geral', text:'A ficha de cada modelo mostra N, PERS, MAE, viés, RMSE, E95 e correlação por evento e partição para evitar que um evento ruim desapareça na média.'}]},
      {title:'Limite da publicação', color:'var(--off)', down:true, items:[
        {stat:'pesquisa', title:'Não é promoção ao robô ao vivo', text:'Os vinte modelos ficam disponíveis para inspeção, gráficos e download. A publicação da pesquisa não altera o robô operacional nem transforma PERS em alerta.'}]}
    ];
    const limits=[
      'A fila q83 corrigiu o contrato temporal; métricas ainda devem ser interpretadas por evento, não somente pelo PERS geral.',
      'Os modelos são candidatos de pesquisa e não estão ligados ao robô ao vivo.',
      'O catálogo só deve ser considerado vigente quando os links públicos de MAT e Excel retornarem HTTP 200.'
    ];
    const root=document.getElementById('finds-root');
    GROUPS.forEach(g=>{
      const h3=document.createElement('h3'); h3.className='finds-h';
      if(g.h){ const d=document.createElement('span'); d.className='hdot'; d.style.background=HCOLOR[g.h]; h3.appendChild(d); }
      h3.appendChild(document.createTextNode(g.title));
      const grid=document.createElement('div'); grid.className='finds';
      g.items.forEach(it=>{
        const c=document.createElement('div'); c.className='find'+(g.down?' down':'');
        const accent=g.h?HCOLOR[g.h]:(g.color||'var(--chrome)');
        c.style.borderTopColor=accent;
        const st=document.createElement('div'); st.className='f-stat'; st.textContent=it.stat;
        if(g.h) st.style.color=accent;
        const t=document.createElement('div'); t.className='f-title'; t.textContent=it.title;
        const x=document.createElement('div'); x.className='f-text'; x.textContent=it.text;
        c.append(st,t,x); grid.appendChild(c);
      });
      root.append(h3,grid);
    });
    const lu=document.getElementById('limits');
    limits.forEach(l=>{ const li=document.createElement('li'); li.textContent=l; lu.appendChild(li); });
  })();

  /* ---------------- leaderboard (os melhores) ---------------- */
  const METRICS=[
    {k:'PERS_geral', tab:'Geral', title:'PERS geral'},
    {k:'PERS_treino', tab:'Treino', title:'PERS treino'},
    {k:'PERS_validacao', tab:'Validação', title:'PERS validação'},
    {k:'PERS_teste', tab:'Teste', title:'PERS teste'},
    {k:'score_equilibrio', tab:'Equilíbrio', title:'score de equilíbrio'}
  ];
  let lbMetric='PERS_geral';
  (function buildTabs(){
    const root=document.getElementById('lb-tabs');
    METRICS.forEach(mt=>{
      const b=document.createElement('button'); b.className='tab'; b.textContent=mt.tab;
      b.setAttribute('aria-pressed', mt.k===lbMetric?'true':'false');
      b.addEventListener('click',()=>{
        lbMetric=mt.k;
        root.querySelectorAll('.tab').forEach(t=>t.setAttribute('aria-pressed', t===b?'true':'false'));
        renderLb();
      });
      root.appendChild(b);
    });
  })();
  function renderLb(){
    const mt=METRICS.find(m=>m.k===lbMetric);
    const root=document.getElementById('lb'); root.replaceChildren();
    FAMS.forEach(f=>{
      const pool=MODELS.filter(m=>m.familia===f && m[lbMetric]!=null);
      if(!pool.length) return;
      const h=pool[0].horizonte;
      const sorted=[...pool].sort((a,b)=>b[lbMetric]-a[lbMetric]);
      const above=sorted.filter(m=>m[lbMetric]>0.5);
      const fallback=!above.length;
      const top=(fallback?sorted.slice(0,3):above.slice(0,10));
      const max=Math.max(top[0][lbMetric], 0.0001);
      const group=document.createElement('div'); group.className='lb-group';
      const gh=document.createElement('div'); gh.className='g-head';
      const dot=document.createElement('span'); dot.className='dot'; dot.style.background=HCOLOR[h];
      const gn=document.createElement('span'); gn.className='g-n';
      gn.textContent=fallback?'nenhum acima de 0,500 — top 3':above.length+' de '+pool.length+' acima de 0,500';
      gh.append(dot, document.createTextNode(FAMFULL(f)), gn);
      const list=document.createElement('ol'); list.className='lb';
      top.forEach((m,i)=>{
        const li=document.createElement('li'); li.style.display='contents';
        const btn=document.createElement('button'); btn.className='lb-item';
        const rk=document.createElement('span'); rk.className='lb-rank'; rk.textContent=String(i+1);
        const nm=document.createElement('span'); nm.className='lb-name'; nm.textContent=m.modelo; nm.title=m.modelo;
        if(m.novo){ const tg=document.createElement('span'); tg.className='novo-tag'; tg.textContent='jul'; nm.appendChild(tg); }
        const val=document.createElement('span'); val.className='lb-val'; val.textContent=fmt(m[lbMetric]);
        const track=document.createElement('span'); track.className='lb-track';
        const fill=document.createElement('span'); fill.className='lb-fill';
        fill.style.width=Math.max(0, m[lbMetric]/max*100)+'%';
        fill.style.background=HCOLOR[m.horizonte];
        track.appendChild(fill);
        const meta=document.createElement('span'); meta.className='lb-meta'; meta.style.gridColumn='2';
        meta.append(document.createTextNode(mt.title+' · MAE teste '+fmt1(m.MAE_teste_cm)+' cm'));
        btn.append(rk,nm,val,track,meta);
        btn.addEventListener('click',()=>openModal(m));
        li.appendChild(btn); list.appendChild(li);
      });
      group.append(gh,list); root.appendChild(group);
    });
  }
  renderLb();

  const MATDESC = {
    'EXCEL':'planilha de origem dos dados', 'PLAN':'aba da planilha usada',
    'input':'número de inputs da rede', 'faixaEntrada':'células dos inputs na planilha',
    'faixaSaida':'células da saída (alvo)', 'CEL':'células auxiliares', 'SERIE':'células da coluna de série/conjunto',
    'nh':'neurônios na camada oculta', 'nit':'inicializações independentes do treino',
    'Cic':'ciclos máximos de treinamento', 'file':'caminho do próprio arquivo .mat',
    'gravarExcel':'flag: gravar resultados no Excel', 'arquivoCSV':'CSV de resultados da rodada',
    'DADOS':'matriz completa de dados da planilha', 'f':'folga dos limites de escalonamento',
    'Prc':'precisão/taxa de aprendizado', 'Mom':'momentum do gradiente',
    'X':'vetor auxiliar da série', 'treina':'conjunto de treino', 'valida':'conjunto de validação',
    'verifica':'conjunto de teste (verificação)', 'i':'contador da inicialização retida',
    'unisig':'função de ativação sigmóide', 'dunisig':'derivada da sigmóide',
    'limsup':'limite superior com folga', 'liminf':'limite inferior com folga',
    'esclin':'escalonamento linear (normalização)', 'reclin':'reescalonamento (desnormalização)',
    'Pt':'inputs do treino (escalonados)', 'Tt':'alvo do treino', 'Ptv':'inputs da validação',
    'Ttv':'alvo da validação', 'Pv':'inputs do teste', 'Tv':'alvo do teste',
    'Ptot':'inputs da série completa', 'Ttot':'alvo da série completa',
    'EVmin':'menor erro de validação atingido', 'As':'ativação da saída', 'Ds':'derivada da ativação da saída',
    'Ah':'ativação da camada oculta', 'Dh':'derivada da ativação da oculta',
    'Ut':'nível atual no treino (persistência)', 'Utv':'nível atual na validação', 'Uv':'nível atual no teste',
    'Utot':'nível atual na série completa', 'ae':'coeficientes de escala dos inputs',
    'be':'interceptos de escala dos inputs', 'ls':'limite superior da saída', 'li':'limite inferior da saída',
    'au':'escala da saída', 'bu':'intercepto da saída',
    'pt':'inputs do treino normalizados', 'ptv':'inputs da validação normalizados', 'pv':'inputs do teste normalizados',
    'ptot':'série completa normalizada', 'tt':'alvo do treino normalizado', 'ttv':'alvo da validação normalizado',
    'tv':'alvo do teste normalizado', 'ttot':'alvo completo normalizado',
    'wh':'pesos da camada oculta', 'bh':'vieses da camada oculta',
    'ws':'pesos da camada de saída', 'bs':'viés da saída', 'J':'custo final do treino',
    'EQ':'curva do erro quadrático no treino, por ciclo', 'EV':'curva do erro na validação, por ciclo',
    'TX':'taxa de aprendizado por ciclo', 'DE':'variação do erro por ciclo',
    'ATUAL_TOT':'persistência (nível atual) na série completa', 'ATUAL_VER':'persistência no teste',
    'ATUAL_VAL':'persistência na validação', 'Tctot1':'saída calculada na série completa',
    'Tc1':'saída calculada no teste', 'Tcval1':'saída calculada na validação',
    'Tv1':'alvo do teste (cm)', 'Ttv1':'alvo da validação (cm)',
    'eabs':'erros absolutos no teste', 'p':'percentis analisados (50–100%)',
    'emed_abs':'erro absoluto médio (cm)', 'g':'erro em cada percentil (cm)',
    'e2':'erros quadráticos no teste', 'e2val':'erros quadráticos na validação',
    'NASH':'Nash-Sutcliffe no teste', 'MPERS':'série da métrica de persistência',
    'NASH_VAL':'Nash-Sutcliffe na validação', 'PERS':'índice de persistência no teste',
    'CORRELACAO':'matriz de correlação obs × RNA', 'ERRO_RELATIVO':'erro relativo médio',
    'emed_abs_mean':'erro absoluto médio normalizado', 'e95':'percentil 95 do erro absoluto (cm)',
    'RESULTS':'vetor-resumo: NASH, PERS, correlação, erros, NASH_VAL, J'
  };
  /* ---------------- mapa das estações (legado preservado) ---------------- */
  /* O bloco antigo permanece apenas como referência; o mapa ativo está logo abaixo. */
  /*
  const STATIONS=[
    {name:'Santa Tereza', code:'86472600', papel:'Estação-alvo — onde o nível é previsto', grp:'alvo', lat:-29.1781, lon:-51.7322,
     extra:'Rio Taquari, junto à antiga estação ferroviária · inputs de nível em todos os modelos'},
    {name:'Linha José Júlio (montante)', code:'86472000', papel:'Estação de montante — telemetria de alta frequência (ALT)', grp:'alt', lat:-29.0978, lon:-51.6997,
     extra:'Rio das Antas, na divisa Cotiporã / São Valentim do Sul / Santa Tereza · alimenta as defasagens da montagem alternativa'},
    {name:'Veranópolis', code:'86448000', papel:'Estação vizinha — bacia das Antas', grp:'conv', lat:-29.0292, lon:-51.5219,
     extra:'Níveis com defasagens D-12h/D-14h'},
    {name:'Carreiro', code:'86507000', papel:'Estação no rio Carreiro', grp:'conv', lat:-29.005, lon:-51.760, est:true,
     extra:'Níveis com defasagens D-14h/D-16h · posição estimada no baixo rio Carreiro'},
    {name:'Ituim', code:'86125130', papel:'Estação no rio Ituim', grp:'conv', lat:-28.5919, lon:-51.3247,
     extra:'Níveis com defasagem D-11h/D-12h · posição estimada no rio Ituim (alto Antas)'},
    {name:'Prata Caxias', code:'86125500', papel:'Estação usada como entrada do modelo 4h PRO', grp:'conv', lat:null, lon:null,
     extra:'Coordenada oficial ainda não confirmada; o ponto não é desenhado no mapa para não sugerir uma posição inventada.'},
    {name:'Estação 86298000', code:'86298000', papel:'Identificação e coordenada a confirmar', grp:'conv', lat:null, lon:null,
     extra:'Estação usada nas rodadas; confirmar ficha oficial no HidroWeb/ANA'},
    {name:'Antônio Prado', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-28.858, lon:-51.283, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'},
    {name:'Nova Roma do Sul', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-28.988, lon:-51.410, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'},
    {name:'Caxias do Sul', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-29.168, lon:-51.179, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'},
    {name:'Muitos Capões', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-28.317, lon:-51.184, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'},
    {name:'Cotiporã', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-28.987, lon:-51.697, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'}
  ];
  const GRPCOLOR={alvo:'#e8a317', alt:'#2532e4', conv:'#1b7a5a'};
  const GRPLABEL={alvo:'estação-alvo', alt:'montagem alternativa (ALT)', conv:'montagem convencional (CONV)'};
  const fmtCoord=(v,pos,neg)=> v==null?'—':(Math.abs(v).toFixed(4)+'° '+(v>=0?pos:neg));
  let MAP=null; const MARKERS={}; let SELCARD=null;
  function focusStation(st, card){
    if(SELCARD) SELCARD.classList.remove('sel');
    if(SELCARD===card){ SELCARD=null; return; } // toggle off
    card.classList.add('sel'); SELCARD=card;
    card.scrollIntoView({block:'nearest', behavior:'smooth'});
    const mk=MARKERS[st.code+'|'+st.name];
    if(MAP && mk){
      MAP.flyTo([st.lat,st.lon], st.grp==='alvo'?12:11, {duration:.6});
      mk.openPopup();
    }
  }
  (function renderStations(){
    const list=document.getElementById('stations'); if(!list) return;
    STATIONS.forEach(st=>{
      const c=document.createElement('div'); c.className='station';
      const d=document.createElement('span'); d.className='st-dot'; d.style.background=GRPCOLOR[st.grp];
      const body=document.createElement('div');
      const n=document.createElement('div'); n.className='st-name';
      const nm=document.createElement('span'); nm.textContent=st.name; n.appendChild(nm);
      const car=document.createElement('span'); car.className='st-caret'; car.textContent='▸'; n.appendChild(car);
      const meta=document.createElement('div'); meta.className='st-meta';
      meta.textContent=(st.code!=='—'?'código '+st.code+' · ':'')+st.papel;
      body.append(n,meta);
      // painel de detalhes inline — tudo ali, sem sair do site
      const det=document.createElement('div'); det.className='st-detail';
      const dl=document.createElement('dl');
      const row=(k,v)=>{ if(v==null||v==='') return; const dt=document.createElement('dt'); dt.textContent=k;
        const dd=document.createElement('dd'); dd.textContent=v; dl.append(dt,dd); };
      row('Papel', st.papel);
      row('Código ANA', st.code!=='—'?st.code:'não catalogado');
      row('Tipo', GRPLABEL[st.grp]);
      if(st.lat!=null){ row('Latitude', fmtCoord(st.lat,'N','S')); row('Longitude', fmtCoord(st.lon,'E','O')); }
      det.appendChild(dl);
      if(st.extra){ const ex=document.createElement('div'); ex.className='st-hint'; ex.textContent=st.extra; det.appendChild(ex); }
      if(st.lat!=null){ const hint=document.createElement('div'); hint.className='st-hint';
        hint.textContent=(st.est?'Posição estimada — aguardando coordenada oficial. ':'')+'Clique para localizar no mapa ao lado.';
        det.appendChild(hint); }
      else { const hint=document.createElement('div'); hint.className='st-hint';
        hint.textContent='Coordenada a confirmar no inventário ANA.'; det.appendChild(hint); }
      body.appendChild(det);
      c.append(d,body);
      c.addEventListener('click', ()=>focusStation(st,c));
      list.appendChild(c);
    });
  })();
  (function initMap(){
    const box=document.getElementById('mapa'); if(!box) return;
    const fail=msg=>{ box.replaceChildren(); const f=document.createElement('div'); f.className='map-fallback';
      f.textContent=msg; box.appendChild(f); };
    const css=document.createElement('link'); css.rel='stylesheet';
    css.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head ? document.head.appendChild(css) : document.body.appendChild(css);
    const js=document.createElement('script');
    js.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.onerror=()=>fail('O mapa interativo carrega no site publicado (requer acesso à internet para o Leaflet/OpenStreetMap).');
    js.onload=()=>{
      try{
        box.replaceChildren();
        const map=L.map(box,{scrollWheelZoom:false}).setView([-28.95,-51.45],9); MAP=map;
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
          maxZoom:17,
          referrerPolicy:'strict-origin-when-cross-origin',
          attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        }).addTo(map);
        STATIONS.filter(s=>s.lat!=null).forEach(st=>{
          const mk=L.circleMarker([st.lat,st.lon],{
            radius:st.grp==='alvo'?11:8,
            color:st.est?GRPCOLOR[st.grp]:'#fff', weight:2,
            fillColor:GRPCOLOR[st.grp], fillOpacity:st.est?0.25:0.95,
            dashArray:st.est?'4 3':null
          }).addTo(map);
          mk.bindPopup('<strong>'+st.name+'</strong><br>'+
            (st.code!=='—'?'Código ANA: '+st.code+'<br>':'')+st.papel+
            (st.extra?'<br><small>'+st.extra+'</small>':'')+
            '<br><small>lat '+fmtCoord(st.lat,'N','S')+' · lon '+fmtCoord(st.lon,'E','O')+'</small>'+
            '<br><small>'+(st.est?'posição ESTIMADA — aguardando coordenada oficial':'posição aproximada')+'</small>');
          MARKERS[st.code+'|'+st.name]=mk;
        });
      }catch(e){ fail('Não foi possível montar o mapa: '+e.message); }
    };
    document.body.appendChild(js);
  })();

  */
  /* ---------------- mapa das estações — catálogo da bacia ---------------- */
  const BASIN_STATIC_STATIONS=[
    {name:'Santa Tereza', code:'86472600', papel:'Estação-alvo — onde o nível é previsto', grp:'alvo', lat:-29.1781, lon:-51.7322,
     extra:'Rio Taquari, junto à antiga estação ferroviária · inputs de nível em todos os modelos'},
    {name:'Linha José Júlio (montante)', code:'86472000', papel:'Estação de montante — telemetria de alta frequência (ALT)', grp:'alt', lat:-29.0978, lon:-51.6997,
     extra:'Rio das Antas, na divisa Cotiporã / São Valentim do Sul / Santa Tereza · alimenta as defasagens da montagem alternativa'},
    {name:'Veranópolis', code:'86448000', papel:'Estação vizinha — bacia das Antas', grp:'conv', lat:-29.0292, lon:-51.5219,
     extra:'Níveis com defasagens D-12h/D-14h'},
    {name:'Carreiro', code:'86507000', papel:'Estação no rio Carreiro', grp:'conv', lat:-29.005, lon:-51.760, est:true,
     extra:'Níveis com defasagens D-14h/D-16h · posição estimada no baixo rio Carreiro'},
    {name:'Ituim', code:'86125130', papel:'Estação no rio Ituim', grp:'conv', lat:-28.5919, lon:-51.3247,
     extra:'Níveis com defasagem D-11h/D-12h · posição estimada no Ituim (alto Antas)'},
    {name:'Prata Caxias', code:'86125500', papel:'Estação usada como entrada do modelo 4h PRO', grp:'conv', lat:null, lon:null,
     extra:'Coordenada oficial ainda não confirmada; o ponto não é desenhado no mapa para não sugerir uma posição inventada.'},
    {name:'Estação 86298000', code:'86298000', papel:'Identificação e coordenada a confirmar', grp:'conv', lat:null, lon:null,
     extra:'Estação usada nas rodadas; confirmar ficha oficial no HidroWeb/ANA'},
    {name:'Antônio Prado', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-28.858, lon:-51.283, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'},
    {name:'Nova Roma do Sul', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-28.988, lon:-51.410, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'},
    {name:'Caxias do Sul', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-29.168, lon:-51.179, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'},
    {name:'Muitos Capões', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-28.317, lon:-51.184, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'},
    {name:'Cotiporã', code:'—', papel:'Identificação e coordenada a confirmar no HidroWeb/ANA', grp:'conv', lat:-28.987, lon:-51.697, hidro:true,
     extra:'Município de apoio usado nas rodadas; conferir código e coordenada oficial'}
  ].map((station,index)=>Object.assign({id:'fallback:'+index},station));
  const BASIN_MODEL_DEFAULTS=[
    {id:'ecmwf_ifs025',label:'ECMWF IFS',provider:'ECMWF',color:'#1769aa'},
    {id:'gfs_seamless',label:'GFS',provider:'NOAA',color:'#d97706'},
    {id:'icon_seamless',label:'ICON',provider:'DWD',color:'#7c3aed'},
    {id:'gem_seamless',label:'GEM',provider:'Environment Canada',color:'#059669'},
    {id:'meteofrance_seamless',label:'Météo-France',provider:'Météo-France',color:'#dc2626'}
  ];
  const BASIN_METRIC_DEFAULTS=[
    {id:'precipitation',label:'Chuva',unit:'mm',short:'chuva prevista'},
    {id:'level_cm',label:'Nível',unit:'cm',short:'nível observado'},
    {id:'temperature_2m',label:'Temperatura',unit:'°C',short:'temperatura'},
    {id:'relative_humidity_2m',label:'Umidade relativa',unit:'%',short:'umidade'},
    {id:'pressure_msl',label:'Pressão',unit:'hPa',short:'pressão'},
    {id:'wind_speed_10m',label:'Vento',unit:'km/h',short:'vento'},
    {id:'wind_gusts_10m',label:'Rajada',unit:'km/h',short:'rajada'},
    {id:'cloud_cover',label:'Nuvens',unit:'%',short:'cobertura de nuvens'},
    {id:'precipitation_probability',label:'Probabilidade de chuva',unit:'%',short:'probabilidade'},
    {id:'soil_moisture_0_to_7cm',label:'Umidade do solo',unit:'m³/m³',short:'umidade do solo'}
  ];
  let BASIN_STATIONS=BASIN_STATIC_STATIONS.slice();
  let BASIN_FEED=null;
  let BASIN_FEED_SOURCE='';
  let BASIN_LOADING=false;
  const BASIN_FEED_RAW_URL='https://raw.githubusercontent.com/previne-taquari-antas/Previne-Taquari-Antas---Redes-Neurais/main/assets/data/basin_station_forecast_latest.json';
  const BASIN_FEED_PAGES_URL='assets/data/basin_station_forecast_latest.json';
  const BASIN_BOUNDARY_URL='assets/data/estudo_bacia_taquari_antas/sub_bacias_q040_enquadramento.geojson';
  let BASIN_MAP=null;
  let BASIN_MARKER_LAYER=null;
  let BASIN_SUBBASIN_LAYER=null;
  let BASIN_LAYER_CONTROL=null;
  const BASIN_MARKERS={};
  let BASIN_CHART_OBSERVER=null;
  let BASIN_CHART_RESIZE_FRAME=0;
  let BASIN_SELECTED=null;
  let BASIN_FILTER='all';
  let BASIN_QUERY='';
  let BASIN_DETAIL_METRIC='precipitation';
  let BASIN_DETAIL_MODELS=[];
  const basinById=id=>document.getElementById(id);
  const basinFinite=value=>value!==null && value!=='' && Number.isFinite(Number(value));
  const basinNumber=value=>basinFinite(value)?Number(value):null;
  // Research quality gate, also applied to legacy snapshots before the new
  // producer is deployed. Unknown vertical datums are not converted to stage.
  const basinLevelNumber=value=>{const n=basinNumber(value);return n!==null&&n>=0&&n<=5000?n:null;};
  // Never reuse a legacy aggregate after rejecting its underlying readings.
  // Keep the supplied trend in the original snapshot and in this audit result.
  const basinLevelTrend=level=>{
    const result={value:null,label:null,start:null,end:null,raw_value:basinNumber(level&&level.trend_cm_per_hour),raw_label:level&&level.trend_label||null};
    const current=basinLevelNumber(level&&level.current_cm);
    if(!level||level.state!=='available'||current===null)return result;
    const byTime=new Map();
    for(const row of Array.isArray(level.series)?level.series:[]){
      const value=basinLevelNumber(row&&row.cm),time=Date.parse(row&&row.time);
      if(value===null||!Number.isFinite(time))continue;
      if(byTime.has(time)&&byTime.get(time)!==value)return result;
      byTime.set(time,value);
    }
    const rows=Array.from(byTime,([time,value])=>({time,value})).sort((a,b)=>a.time-b.time);
    if(rows.length<2)return result;
    const first=rows[rows.length-2],last=rows[rows.length-1];
    const observedAt=Date.parse(level.observed_at_utc);
    if(last.value!==current||(Number.isFinite(observedAt)&&last.time!==observedAt))return result;
    const rate=(last.value-first.value)/((last.time-first.time)/3600000);
    if(!Number.isFinite(rate))return result;
    result.value=Math.round(rate*1000)/1000;
    result.label=result.value>0.01?'subindo':result.value<-0.01?'descendo':'estável';
    result.start=new Date(first.time).toISOString();result.end=new Date(last.time).toISOString();
    return result;
  };
  const basinSourceObservationUsable=item=>!!(item&&String(item.source_status)==='0'&&basinFinite(item.value)&&(item.metric!=='chuva_acumulada_24h_mm'||Number(item.value)>=0));
  const basinFold=value=>String(value==null?'':value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const basinEscape=value=>String(value==null?'':value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const basinStationId=st=>String(st.id || ((st.network || 'ANA')+':'+(st.code&&st.code!=='—'?st.code:[st.name||'station',st.latitude??st.lat,st.longitude??st.lon].join('|'))));
  const basinCoord=(value,pos,neg)=>{
    const n=basinNumber(value);
    return n===null?'—':(Math.abs(n).toFixed(4)+'° '+(n>=0?pos:neg));
  };
  const basinDate=value=>{
    if(!value)return '—';
    const d=new Date(value);
    if(Number.isNaN(d.getTime()))return String(value);
    return d.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'});
  };
  const basinRelativeAge=value=>{
    const t=Date.parse(value);
    if(!Number.isFinite(t))return '';
    const minutes=Math.max(0,Math.round((Date.now()-t)/60000));
    if(minutes<1)return 'agora';
    if(minutes<60)return 'há '+minutes+' min';
    const hours=minutes/60;
    if(hours<24)return 'há '+hours.toLocaleString('pt-BR',{maximumFractionDigits:1})+' h';
    return 'há '+Math.round(hours/24)+' d';
  };
  const basinNextCycle=value=>{
    if(!value)return 'ciclo automático ativo';
    const d=new Date(value);
    if(Number.isNaN(d.getTime()))return String(value);
    return 'referência nominal '+basinDate(value)+(d.getTime()<Date.now()?' · referência já passada':'')+' · execução sujeita a atraso';
  };
  const basinFeedAgeHours=()=>{
    const generated=BASIN_FEED&&BASIN_FEED.generated_at_utc?Date.parse(BASIN_FEED.generated_at_utc):NaN;
    return Number.isFinite(generated)?Math.max(0,(Date.now()-generated)/3600000):null;
  };
  const basinFeedIsStale=()=>{
    const age=basinFeedAgeHours();
    return age!==null&&age>0.5;
  };
  const basinSourceNetworks=st=>{
    const values=Array.from(new Set([...(Array.isArray(st&&st.source_networks)?st.source_networks:[]),st&&st.network].filter(Boolean)));
    // ANA/HidroWeb is ANA's canonical published label; do not show the
    // legacy short label twice in the interface.
    return values.includes('ANA/HidroWeb')?values.filter(item=>item!=='ANA'):values;
  };
  const basinSourceRoles=st=>Array.from(new Set(Array.isArray(st&&st.source_roles)?st.source_roles.filter(Boolean):[]));
  const basinHasSource=(st,source)=>basinSourceNetworks(st).some(item=>basinFold(item).includes(basinFold(source)));
  const basinHasTelemetry=st=>basinHasSource(st,'SGB/SACE')||basinSourceRoles(st).some(item=>basinFold(item).includes('telemetria'))||basinFold([st&&st.type_label,st&&st.types].join(' ')).includes('telemetr');
  const basinSourceLabel=st=>basinSourceNetworks(st).join(' · ')||'rede não informada';
  const basinFormat=(value,metric)=>{
    const n=basinNumber(value);
    if(n===null)return 'indisponível';
    const def=BASIN_METRIC_DEFAULTS.find(item=>item.id===metric)||{unit:''};
    const digits=metric==='soil_moisture_0_to_7cm'?3:1;
    return n.toLocaleString('pt-BR',{maximumFractionDigits:digits})+(def.unit?' '+def.unit:'');
  };
  const basinMedian=values=>{
    const a=values.filter(basinFinite).map(Number).sort((x,y)=>x-y);
    if(!a.length)return null;
    const middle=Math.floor(a.length/2);
    return a.length%2?a[middle]:(a[middle-1]+a[middle])/2;
  };
  const basinModelSpecs=()=>{
    const models=BASIN_FEED&&Array.isArray(BASIN_FEED.models)?BASIN_FEED.models:BASIN_MODEL_DEFAULTS;
    return models.map(item=>Object.assign({},item));
  };
  const basinMetricSpecs=()=>{
    const source=BASIN_FEED&&Array.isArray(BASIN_FEED.metrics)?BASIN_FEED.metrics:[];
    const merged=BASIN_METRIC_DEFAULTS.map(item=>Object.assign({},item));
    source.forEach(item=>{
      const found=merged.find(metric=>metric.id===item.id);
      if(found)Object.assign(found,item);
    });
    return merged;
  };
  const basinMetricCoverage=metric=>BASIN_FEED&&BASIN_FEED.metric_coverage&&BASIN_FEED.metric_coverage[metric]||null;
  const basinMetricGlobalCoverageText=metric=>{
    if(metric==='level_cm'){
      const scope=BASIN_FEED&&BASIN_FEED.scope||{};
      return (scope.level_station_count||0)+'/'+(scope.station_count||0)+' estações com nível publicado';
    }
    const coverage=basinMetricCoverage(metric);
    if(!coverage||!coverage.models)return 'cobertura da variável não publicada';
    const entries=basinModelSpecs().map(model=>coverage.models[model.id]).filter(Boolean);
    const available=entries.filter(item=>Number(item.valid_points||0)>0).length;
    return available+'/'+basinModelSpecs().length+' modelos com valores · cobertura por estação disponível no detalhe';
  };
  const basinMetricStationCount=st=>{
    const coverage={};
    basinMetricSpecs().forEach(metric=>{
      const forecast=st&&st.forecast;
      let models=0;
      if(forecast&&forecast.state==='available'){
        basinModelSpecs().forEach(model=>{
          const values=forecast.models&&forecast.models[model.id]&&forecast.models[model.id][metric.id];
          if(Array.isArray(values)&&values.some(basinFinite))models++;
        });
      }
      coverage[metric.id]=models;
    });
    return coverage;
  };
  const basinObservedWindow= (st,hours)=>{
    const windows=st&&st.observed_rain&&st.observed_rain.windows;
    return windows&&windows[hours+'h']||null;
  };
  const basinSourceObservation=(st,metric)=>{
    const items=Array.isArray(st&&st.source_observations)?st.source_observations:[];
    return items.find(item=>item&&item.metric===metric)||null;
  };
  const basinCemadenRain24=st=>{
    const item=basinSourceObservation(st,'chuva_acumulada_24h_mm');
    return item&&String(item.source_status)==='0'&&basinFinite(item.value)&&Number(item.value)>=0?item:null;
  };
  const basinHasObservedRain=st=>!!(st&&st.observed_rain&&st.observed_rain.state==='available')||!!basinCemadenRain24(st);
  const basinObservedAge=(timestamp,minutes,label)=>{
    const observedMs=Date.parse(timestamp);
    const publishedMinutes=basinNumber(minutes);
    const ageMinutes=Number.isFinite(observedMs)?(Date.now()-observedMs)/60000:publishedMinutes===null?null:publishedMinutes+(basinFeedAgeHours()||0)*60;
    if(ageMinutes===null)return 'idade não informada';
    if(ageMinutes<0)return 'carimbo posterior ao relógio local';
    const prefix=label||'último intervalo encerrado no calendário há ';
    if(ageMinutes<60)return prefix+Math.floor(ageMinutes)+' min';
    if(ageMinutes<1440)return prefix+(ageMinutes/60).toFixed(1).replace('.',',')+' h';
    return prefix+(ageMinutes/1440).toFixed(1).replace('.',',')+' dias';
  };
  const basinObservedRainAge=obs=>obs&&obs.timestamp_role==='interval_start'
    ?basinObservedAge(obs.last_closed_interval_end_utc,obs.closed_interval_age_minutes)
    :basinObservedAge(obs&&obs.last_observed_at_utc,obs&&obs.observed_age_minutes,'último carimbo disponível há ');
  const basinHasAnyObserved=st=>{
    if(!st)return false;
    if(st.observed_rain&&st.observed_rain.state==='available')return true;
    if(st.level&&basinLevelNumber(st.level.current_cm)!==null&&['available','partial'].includes(st.level.state))return true;
    return Array.isArray(st.source_observations)&&st.source_observations.some(basinSourceObservationUsable);
  };
  const basinSourceObservationLabel=metric=>({
    chuva_acumulada_24h_mm:'Chuva acumulada observada · 24h',
    nivel_cemaden:'Nível hidrológico CEMADEN'
  }[metric]||String(metric||'Observação da fonte'));
  const basinSourceObservationValue=item=>{
    if(!item||!basinFinite(item.value))return 'indisponível';
    const value=Number(item.value).toLocaleString('pt-BR',{maximumFractionDigits:3});
    const measured=value+(item.unit?' '+item.unit:'');
    return basinSourceObservationUsable(item)?measured:'indisponível · valor bruto '+measured+' (não utilizável)';
  };
  const basinObservedWindowNote=(window,obs)=>{
    if(!window)return 'janela observada não publicada · intervalo não publicado · '+basinObservedRainAge(obs);
    const coverage=Math.round(Number(window.coverage_ratio||0)*100);
    const period=window.start_utc&&window.end_utc
      ?' · período '+basinDateTime(window.start_utc)+' → '+basinDateTime(window.end_utc)+' · '+basinObservedAge(window.end_utc,obs&&obs.closed_interval_age_minutes)
      :' · intervalo não publicado · '+basinObservedAge(obs&&obs.last_observed_at_utc,obs&&obs.observed_age_minutes,'último carimbo disponível há ');
    return (window.valid_points||0)+'/'+(window.expected_points||0)+' pontos válidos · cobertura '+coverage+'%'+(window.complete?'':' · janela parcial')+(window.unconfirmed_points?' · '+window.unconfirmed_points+' pontos sem consulta confirmada após o término':'')+period;
  };
  const basinMinutesNote=minutes=>{
    const n=basinNumber(minutes);
    return n===null?'idade não informada':(n<60?n.toFixed(0)+' min':(n/60).toFixed(1)+' h')+' desde a leitura';
  };
  const basinStationKind=st=>{
    const text=basinFold([st.type_label,st.types,st.papel,st.grp].join(' '));
    const isHydro=/hidrolog/.test(text)&&!/pluviometr/.test(text);
    const isLevel=st.grp==='alvo'||st.grp==='alt'||(st.level&&st.level.state==='available')||/fluviometr|telemetr|nivel|hidrolog/.test(text);
    const isRain=(st.observed_rain&&st.observed_rain.state==='available')||!!basinCemadenRain24(st)||/pluviometr|chuva|rain/.test(text);
    if(isHydro)return {category:'hydro',label:'hidrológica',color:'#7c3aed',isLevel:true,isRain:false};
    if(isLevel)return {category:'flow',label:'fluviométrica',color:'#1b7a5a',isLevel:true,isRain:isRain};
    return {category:'rain',label:'pluviométrica',color:'#2878c8',isLevel:false,isRain:true};
  };
  const basinHasData=st=>(st.forecast&&st.forecast.state==='available')||basinHasAnyObserved(st);
  const basinStateSummary=st=>{
    const bits=[];
    if(st.forecast&&st.forecast.state==='available')bits.push('previsão: '+Object.keys(st.forecast.models||{}).length+' modelos');
    else if(st.forecast)bits.push('previsão indisponível');
    if(st.observed_rain&&st.observed_rain.state==='available')bits.push('chuva observada · '+basinObservedRainAge(st.observed_rain));
    const cemaden=basinCemadenRain24(st);
    if(cemaden)bits.push('CEMADEN 24h: '+basinFormat(cemaden.value,'precipitation')+' · horário da leitura não informado');
    if(st.level&&st.level.state==='available'&&basinLevelNumber(st.level.current_cm)!==null)bits.push('nível: '+basinFormat(st.level.current_cm,'level_cm'));
    const extraObserved=Array.isArray(st.source_observations)
      ?st.source_observations.filter(item=>basinSourceObservationUsable(item)&&item.metric!=='chuva_acumulada_24h_mm')
      :[];
    if(extraObserved.length)bits.push(extraObserved.slice(0,2).map(item=>basinSourceObservationLabel(item.metric)+': '+basinSourceObservationValue(item)).join(' · '));
    return bits.join(' · ')||'sem série observada no feed atual';
  };
  const basinTypeLabel=st=>basinStationKind(st).label;
  const basinMatches=st=>{
    const kind=basinStationKind(st);
    if(BASIN_FILTER==='ana'&&!basinHasSource(st,'ANA'))return false;
    if(BASIN_FILTER==='sgb'&&!basinHasSource(st,'SGB/SACE'))return false;
    if(BASIN_FILTER==='cemaden'&&!basinHasSource(st,'CEMADEN'))return false;
    if(BASIN_FILTER==='inmet'&&!basinHasSource(st,'INMET'))return false;
    if(BASIN_FILTER==='telemetry'&&!basinHasTelemetry(st))return false;
    if(BASIN_FILTER==='flow'&&!kind.isLevel)return false;
    if(BASIN_FILTER==='rain'&&!kind.isRain)return false;
    if(BASIN_FILTER==='forecast'&&!(st.forecast&&st.forecast.state==='available'))return false;
    if(BASIN_FILTER==='observed'&&!basinHasObservedRain(st))return false;
    if(BASIN_FILTER==='level'&&!(st.level&&['available','partial'].includes(st.level.state)))return false;
    if(BASIN_FILTER==='observed-any'&&!basinHasAnyObserved(st))return false;
    if(BASIN_FILTER==='observed-missing'&&basinHasAnyObserved(st))return false;
    if(!BASIN_QUERY)return true;
    const text=basinFold([st.name,st.code,st.network,st.source_networks,st.source_roles,st.type_label,st.upg_label,st.upgs,st.papel].join(' '));
    return text.includes(basinFold(BASIN_QUERY));
  };
  const basinRefreshSelection=()=>{
    const id=BASIN_SELECTED&&basinStationId(BASIN_SELECTED);
    document.querySelectorAll('#stations .station').forEach(card=>{
      const selected=card.dataset.stationId===id;
      card.classList.toggle('sel',selected);
      card.setAttribute('aria-pressed',String(selected));
    });
  };
  function basinRenderStationList(){
    const list=basinById('stations');
    if(!list)return;
    const visible=BASIN_STATIONS.filter(basinMatches);
    const count=basinById('station-count');
    if(count)count.textContent=visible.length+' de '+BASIN_STATIONS.length;
    list.replaceChildren();
    if(!visible.length){
      const empty=document.createElement('div');
      empty.className='station-empty';
      empty.textContent='Nenhuma estação combina com este filtro.';
      list.appendChild(empty);
      return;
    }
    visible.forEach(st=>{
      const kind=basinStationKind(st);
      const card=document.createElement('button');
      card.type='button';
      card.className='station';
      card.dataset.stationId=basinStationId(st);
      card.setAttribute('aria-pressed',String(Boolean(BASIN_SELECTED&&basinStationId(BASIN_SELECTED)===basinStationId(st))));
      card.title='Abrir métricas de '+(st.name||'estação');
      const dot=document.createElement('span');
      dot.className='st-dot';
      dot.style.background=kind.color;
      const body=document.createElement('span');
      const name=document.createElement('span');
      name.className='st-name';
      const nm=document.createElement('span');
      nm.textContent=st.name||'Estação sem nome';
      name.appendChild(nm);
      const caret=document.createElement('span');
      caret.className='st-caret';
      caret.textContent='▸';
      name.appendChild(caret);
      const meta=document.createElement('span');
      meta.className='st-meta';
      const code=st.code&&st.code!=='—'?'código '+st.code:'código não informado';
      const upg=st.upg_label||(Array.isArray(st.upgs)&&st.upgs[0])||'';
      meta.textContent=code+' · '+basinSourceLabel(st)+' · '+basinTypeLabel(st)+(upg?' · '+upg:'');
      const state=document.createElement('span');
      state.className='st-state';
      state.textContent=basinStateSummary(st);
      const quality=document.createElement('span');
      quality.className='st-quality';
      const observedAge=st.observed_rain&&st.observed_rain.state==='available'
        ?'chuva · '+basinObservedRainAge(st.observed_rain)
        :'série horária de chuva indisponível';
      const levelAge=st.level&&st.level.state==='available'
        ?'nível '+basinMinutesNote(st.level.observed_age_minutes)
        :'nível indisponível';
      quality.textContent=observedAge+' · '+levelAge;
      body.append(name,meta,state,quality);
      const detail=document.createElement('span');
      detail.className='st-detail';
      const dl=document.createElement('dl');
      const addRow=(label,value)=>{
        if(value===null||value===undefined||value==='')return;
        const dt=document.createElement('dt');
        dt.textContent=label;
        const dd=document.createElement('dd');
        dd.textContent=String(value);
        dl.append(dt,dd);
      };
      addRow('Fonte(s)',basinSourceLabel(st));
      addRow('Papel(is)',basinSourceRoles(st).join(' · ')||'não informado');
      addRow('Rede principal',st.network||'—');
      addRow('Tipo',basinTypeLabel(st));
      addRow('UPG',upg||'não informada');
      addRow('Latitude',basinCoord(st.latitude!==undefined?st.latitude:st.lat,'N','S'));
      addRow('Longitude',basinCoord(st.longitude!==undefined?st.longitude:st.lon,'E','O'));
      const drainageArea=basinNumber(st.drainage_area_km2);
      if(drainageArea!==null)addRow('Área drenagem',drainageArea.toLocaleString('pt-BR')+' km²');
      detail.appendChild(dl);
      const hint=document.createElement('span');
      hint.className='st-hint';
      hint.textContent=basinHasData(st)?'Clique para abrir chuva, nível, previsão e outras métricas.':'Sem dado disponível no snapshot; a ausência é mantida como indisponível.';
      detail.appendChild(hint);
      body.appendChild(detail);
      card.append(dot,body);
      card.addEventListener('click',()=>basinSelectStation(st,true));
      list.appendChild(card);
    });
    basinRefreshSelection();
  }
  const basinForecastIndex=st=>{
    if(basinFeedIsStale())return -1;
    const times=st&&st.forecast&&st.forecast.state==='available'&&Array.isArray(st.forecast.times)?st.forecast.times:[];
    const now=Date.now();
    return times.findIndex(value=>{
      const timestamp=Date.parse(value);
      return Number.isFinite(timestamp)&&timestamp>=now;
    });
  };
  const basinModelIdsForSelection=()=>BASIN_DETAIL_MODELS.length?BASIN_DETAIL_MODELS:basinModelSpecs().map(item=>item.id);
  const basinModelLabel=id=>{
    const spec=basinModelSpecs().find(item=>item.id===id);
    return spec&&spec.label?spec.label:id;
  };
  const basinForecastStats=(st,metric,index)=>{
    const forecast=st&&st.forecast;
    const selected=basinModelIdsForSelection();
    if(!forecast||forecast.state!=='available'||index<0)return {value:null,min:null,max:null,count:0,total:selected.length,models:[],missing:selected.slice()};
    const values=[],models=[],missing=[];
    selected.forEach(modelId=>{
      const series=forecast.models&&forecast.models[modelId]&&forecast.models[modelId][metric];
      const value=Array.isArray(series)?series[index]:null;
      if(basinFinite(value)){values.push(Number(value));models.push(modelId);}
      else missing.push(modelId);
    });
    return {value:basinMedian(values),min:values.length?Math.min.apply(null,values):null,max:values.length?Math.max.apply(null,values):null,count:values.length,total:selected.length,models:models,missing:missing};
  };
  const basinForecastWindowStats=(st,hours,index)=>{
    const forecast=st&&st.forecast;
    const selected=basinModelIdsForSelection();
    if(!forecast||forecast.state!=='available'||index<0)return {value:null,min:null,max:null,count:0,total:selected.length,models:[],missing:selected.slice()};
    const values=[],models=[],missing=[];
    selected.forEach(modelId=>{
      const windows=forecast.models&&forecast.models[modelId]&&forecast.models[modelId].precipitation_windows;
      const series=windows&&Array.isArray(windows[hours+'h'])?windows[hours+'h']:[];
      const value=series[index];
      if(basinFinite(value)){values.push(Number(value));models.push(modelId);}
      else missing.push(modelId);
    });
    return {value:basinMedian(values),min:values.length?Math.min.apply(null,values):null,max:values.length?Math.max.apply(null,values):null,count:values.length,total:selected.length,models:models,missing:missing};
  };
  const basinStatsStatus=stats=>!stats||!stats.count?'unavailable':stats.count>=stats.total?'complete':'partial';
  const basinCoverageText=stats=>{
    if(!stats)return 'cobertura não publicada';
    let note=stats.count+'/'+stats.total+' modelo(s)';
    if(Array.isArray(stats.missing)&&stats.missing.length)note+=' · sem dado: '+stats.missing.map(basinModelLabel).join(', ');
    return note;
  };
  const basinWindowLabel=(time,hours)=>{
    if(!time)return 'janela sem horário';
    const start=new Date(time);
    if(Number.isNaN(start.getTime()))return 'janela sem horário';
    const end=new Date(start.getTime()+Number(hours||0)*3600000);
    return basinDate(start.toISOString())+' → '+basinDate(end.toISOString())+' BRT';
  };
  const basinValueFromModels=(st,metric,limit,mode)=>{
    const forecast=st&&st.forecast;
    if(!forecast||forecast.state!=='available')return null;
    const start=basinForecastIndex(st);
    if(start<0)return null;
    const chosen=basinModelIdsForSelection();
    const values=[];
    chosen.forEach(modelId=>{
      const series=forecast.models&&forecast.models[modelId]&&forecast.models[modelId][metric];
      if(!Array.isArray(series))return;
      const head=series.slice(start,start+(limit||1)).filter(basinFinite).map(Number);
      if(!head.length)return;
      values.push(mode==='sum'?head.reduce((sum,value)=>sum+value,0):head[0]);
    });
    return basinMedian(values);
  };
  const basinObservedRainTotal=st=>{
    const obs=st&&st.observed_rain;
    if(!obs||obs.state!=='available')return {value:null,count:0};
    const published=basinObservedWindow(st,72);
    if(published&&basinFinite(published.mm))return {value:Number(published.mm),count:Number(published.valid_points||0)};
    // Only a published closed-hour window establishes a 72 h accumulation.
    return {value:null,count:0};
  };
  const basinMetricStatusLabel=status=>({
    complete:'COMPLETO',
    partial:'PARCIAL',
    na:'NÃO SE APLICA',
    unavailable:'INDISPONÍVEL'
  }[status]||'');
  const basinMetricCard=(label,value,note,status)=>{
    const state=status||'';
    const badge=state?'<span class="station-metric-status '+basinEscape(state)+'">'+basinEscape(basinMetricStatusLabel(state))+'</span>':'';
    return '<div class="station-metric'+(state?' status-'+basinEscape(state):'')+'"><div class="station-metric-head"><span class="station-metric-label">'+basinEscape(label)+'</span>'+badge+'</div>'+
      '<strong class="station-metric-value">'+basinEscape(value)+'</strong>'+
      '<span class="station-metric-note">'+basinEscape(note||'')+'</span></div>';
  };
  const basinMetricDef=id=>basinMetricSpecs().find(item=>item.id===id)||BASIN_METRIC_DEFAULTS[0];

  const basinMakeSvg=(name,attrs)=>{
    const node=document.createElementNS('http://www.w3.org/2000/svg',name);
    Object.keys(attrs||{}).forEach(key=>node.setAttribute(key,String(attrs[key])));
    return node;
  };
  const basinChartTime=value=>{
    const d=new Date(value);
    if(Number.isNaN(d.getTime()))return '';
    return d.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',timeZone:'America/Sao_Paulo'}).replace(',','');
  };
  const basinDateTime=value=>{
    if(!value)return '—';
    const d=new Date(value);
    if(Number.isNaN(d.getTime()))return String(value);
    return d.toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'})+' BRT';
  };
  const basinTimelinePeriod=rows=>{
    const times=(Array.isArray(rows)?rows:[]).map(row=>row&&row.time).filter(value=>value&&Number.isFinite(Date.parse(value)));
    if(!times.length)return 'período não publicado';
    return basinDateTime(times[0])+' → '+basinDateTime(times[times.length-1]);
  };
  const basinTimelineObservedRows=(st,metric)=>{
    if(metric==='level_cm'){
      const rows=st&&st.level&&Array.isArray(st.level.series)?st.level.series:[];
      return rows.filter(row=>row&&Number.isFinite(Date.parse(row.time))&&basinLevelNumber(row.cm)!==null).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)).slice(-6).map(row=>({time:row.time,value:basinLevelNumber(row.cm),unit:'cm'}));
    }
    if(metric!=='precipitation')return [];
    const rows=st&&st.observed_rain&&Array.isArray(st.observed_rain.rows)?st.observed_rain.rows:[];
    return rows.filter(row=>row&&Number.isFinite(Date.parse(row.time))&&basinFinite(row.mm)).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)).slice(-6).map(row=>({time:row.time,value:Number(row.mm),unit:'mm',interval_end_utc:row.interval_end_utc,partial:row.partial===true,confirmation:row.confirmation}));
  };
  const basinObservedRowTime=(row,obs)=>obs&&obs.timestamp_role==='interval_start'&&row.interval_end_utc
    ?basinDateTime(row.time)+' → '+basinDateTime(row.interval_end_utc)+(row.partial?' · acumulado parcial; aguarda confirmação':row.confirmation==='unknown'?' · intervalo encerrado; consulta não confirmada':' · intervalo encerrado')
    :basinDateTime(row.time)+' · carimbo; intervalo não publicado';
  const basinTimelineForecastRows=(st,metric,limit)=>{
    if(metric==='level_cm'){
      const level=st&&st.level;
      const raw=level&&Array.isArray(level.forecasts)?level.forecasts:[];
      const observed=level&&Array.isArray(level.series)?level.series:[];
      const validTimes=observed.filter(row=>row&&basinLevelNumber(row.cm)!==null).map(row=>Date.parse(row.time)).filter(Number.isFinite);
      const lastObservedMs=validTimes.length?Math.max.apply(null,validTimes):NaN;
      const floorMs=Math.max(Date.now(),Number.isFinite(lastObservedMs)?lastObservedMs:0);
      const groups={};
      raw.forEach(item=>{
        const ms=Date.parse(item&&item.time);
        const value=basinLevelNumber(item&&item.cm);
        if(!Number.isFinite(ms)||ms<=floorMs||value===null)return;
        const key=new Date(ms).toISOString();
        if(!groups[key])groups[key]=[];
        groups[key].push({value:value,label:item&&item.label||'RNA'});
      });
      return Object.keys(groups).sort().slice(0,limit||6).map(time=>{
        const items=groups[time],values=items.map(item=>item.value);
        return {time:time,value:basinMedian(values),min:Math.min.apply(null,values),max:Math.max.apply(null,values),count:values.length,total:values.length,unit:'cm',labels:items.map(item=>item.label)};
      });
    }
    const start=basinForecastIndex(st);
    const forecast=st&&st.forecast;
    const times=forecast&&forecast.state==='available'&&Array.isArray(forecast.times)?forecast.times:[];
    if(start<0||!times.length)return [];
    const models=basinModelIdsForSelection();
    const rows=[];
    times.slice(start,start+(limit||6)).forEach((time,offset)=>{
      const index=start+offset;
      if(!Number.isFinite(Date.parse(time)))return;
      const items=models.map(modelId=>{
        const series=forecast.models&&forecast.models[modelId]&&forecast.models[modelId][metric];
        return {value:Array.isArray(series)?series[index]:null,label:(basinModelSpecs().find(spec=>spec.id===modelId)||{}).label||modelId};
      }).filter(item=>basinFinite(item.value));
      const values=items.map(item=>Number(item.value));
      rows.push({time:time,value:values.length?basinMedian(values):null,min:values.length?Math.min.apply(null,values):null,max:values.length?Math.max.apply(null,values):null,count:values.length,total:models.length,unit:basinMetricDef(metric).unit,labels:items.map(item=>item.label)});
    });
    return rows;
  };
  const basinTimelineDetail=metric=>{const def=basinMetricDef(metric);return def.label+(def.unit?' em '+def.unit:'');};
  function basinRenderTimeline(st,metric){
    const isLevel=metric==='level_cm';
    const isRain=metric==='precipitation';
    const obs=st&&st.observed_rain;
    const observedSource=isLevel?(st&&st.level&&Array.isArray(st.level.series)?st.level.series:[]):isRain&&obs&&Array.isArray(obs.rows)?obs.rows:[];
    const observedRows=basinTimelineObservedRows(st,metric);
    const forecastRows=basinTimelineForecastRows(st,metric,6);
    const cemadenRain=isRain?basinCemadenRain24(st):null;
    const cemadenPanelTime=cemadenRain&&cemadenRain.updated_at_utc?String(cemadenRain.updated_at_utc).replace(' UTC','Z').replace(' ','T'):null;
    const observedValid=observedSource.filter(row=>row&&(isLevel?basinLevelNumber(row.cm)!==null:basinFinite(row.mm)));
    const observedUnit=basinMetricDef(metric).unit||'';
    const lastObserved=observedRows[observedRows.length-1];
    const observedValue=lastObserved?basinFormat(lastObserved.value,metric):(cemadenRain?basinFormat(cemadenRain.value,'precipitation'):'não publicado');
    const observedNote=observedSource.length
      ?'carimbos publicados '+basinTimelinePeriod(observedSource)+' · '+observedValid.length+'/'+observedSource.length+' horários válidos'+(isRain?' · '+basinObservedRainAge(obs):'')
      :(cemadenRain?'acumulado CEMADEN de 24h · horário individual da leitura não informado':'observação direta não publicada para esta estação');
    const observedTimeNote=lastObserved
      ?(isRain?basinObservedRowTime(lastObserved,obs):'última leitura válida · '+basinDateTime(lastObserved.time))
      :cemadenRain?'painel CEMADEN atualizado '+basinDateTime(cemadenPanelTime):'sem horário observado válido';
    const forecastValue=forecastRows.length&&forecastRows[0].value!==null
      ?basinFormat(forecastRows[0].value,metric)
      :'indisponível';
    const forecastNote=forecastRows.length
      ?(isLevel
        ?'primeiro alvo '+basinDateTime(forecastRows[0].time)+' · '+forecastRows[0].count+' RNA(s) atual(is)'
        :'primeiro horário '+basinDateTime(forecastRows[0].time)+' · '+forecastRows[0].count+'/'+forecastRows[0].total+' modelo(s)')
      :basinFeedIsStale()&&!isLevel?'snapshot expirado · aguardando nova rodada':'não há horário futuro válido no snapshot';
    const rangeText=row=>row.value===null?'indisponível':basinFormat(row.value,metric)+(row.count?(isLevel?' · '+row.count+' RNA(s)':' · '+row.count+'/'+row.total+' modelo(s)'):'');
    let html='<div class="station-timeline"><div class="station-timeline-heading"><span>Linha do tempo · '+basinEscape(basinTimelineDetail(metric))+'</span><small>datas e horários em Brasília (BRT)</small></div>';
    html+='<div class="station-timeline-summary"><div class="station-timeline-card observed"><span class="station-timeline-card-label">Observado'+(lastObserved?(lastObserved.partial?' · PARCIAL':' · horário'):(cemadenRain?' · CEMADEN 24h':''))+'</span><strong class="station-timeline-card-value">'+basinEscape(observedValue)+'</strong><span class="station-timeline-card-note">'+basinEscape(observedTimeNote)+'<br>'+basinEscape(observedNote)+'</span></div>';
    html+='<div class="station-timeline-card forecast"><span class="station-timeline-card-label">Previsto</span><strong class="station-timeline-card-value">'+basinEscape(forecastValue)+'</strong><span class="station-timeline-card-note">'+basinEscape(forecastNote)+'<br>'+basinEscape(forecastRows.length?'próximos '+forecastRows.length+' horários exibidos · último '+basinDateTime(forecastRows[forecastRows.length-1].time):'')+'</span></div></div>';
    if(!observedRows.length&&!cemadenRain&&!forecastRows.length){
      html+='<div class="station-timeline-empty">Não há valores observados ou previstos válidos para esta métrica no snapshot atual.</div></div>';
      return html;
    }
    html+='<div class="station-timeline-table-wrap" tabindex="0" role="region" aria-label="Tabela rolável de '+basinEscape(basinTimelineDetail(metric))+'"><table class="station-timeline-table" aria-label="'+basinEscape(basinTimelineDetail(metric))+' observado quando publicado e previsto; datas em BRT"><thead><tr><th scope="col">Data e hora / intervalo</th><th scope="col">Estado</th><th scope="col">Valor</th><th scope="col">Fonte / modelos</th></tr></thead><tbody>';
    observedRows.forEach(row=>{
      const observedSourceLabel=isLevel?(st.level.source||'telemetria publicada'):(obs&&obs.source||'chuva observada publicada');
      html+='<tr><td>'+basinEscape(isRain?basinObservedRowTime(row,obs):basinDateTime(row.time))+'</td><td><span class="station-timeline-type '+(row.partial?'partial':'observed')+'">OBSERVADO'+(row.partial?' · PARCIAL':'')+'</span></td><td>'+basinEscape(basinFormat(row.value,metric))+'</td><td>'+basinEscape(observedSourceLabel)+'</td></tr>';
    });
    if(cemadenRain){
      html+='<tr><td>painel '+basinEscape(basinDateTime(cemadenPanelTime))+'; leitura sem hora</td><td><span class="station-timeline-type observed">OBSERVADO · 24H</span></td><td>'+basinEscape(basinFormat(cemadenRain.value,'precipitation'))+'</td><td>CEMADEN · acumulado de 24h, não série horária</td></tr>';
    }
    forecastRows.forEach(row=>{
      const detail=row.value===null?'sem valor válido nesta hora':(isLevel?'RNA experimental':'Open-Meteo')+' · mediana · '+rangeText(row)+(row.min!==null&&row.max!==null?' · faixa '+basinFormat(row.min,metric)+'–'+basinFormat(row.max,metric):'')+' · '+(row.labels||[]).join(', ');
      html+='<tr><td>'+basinEscape(basinDateTime(row.time))+'</td><td><span class="station-timeline-type forecast">PREVISTO</span></td><td>'+basinEscape(row.value===null?'indisponível':basinFormat(row.value,metric))+'</td><td>'+basinEscape(detail)+'</td></tr>';
    });
    const rainNote=isRain?' Na chuva observada, o carimbo marca o início da hora; a hora aberta é acumulado parcial e não integra as janelas de horas fechadas. O último carimbo publicado não comprova sensor em tempo real. Intervalos não publicados em snapshots legados permanecem desconhecidos. Apenas a precipitação prevista Open-Meteo corresponde a mm da hora anterior ao horário do modelo. O acumulado CEMADEN de 24h é outro produto; a hora do painel não é a hora individual do sensor.':'';
    html+='</tbody></table></div><p class="station-timeline-note">Observado é o valor publicado pela fonte; previsto é o valor do modelo para o horário futuro.'+rainNote+' Valores ausentes permanecem como indisponíveis, não como zero. Unidade: '+basinEscape(observedUnit)+'.</p></div>';
    return html;
  }
  const basinModelModelsForChart=st=>basinModelSpecs().filter(spec=>st&&st.forecast&&st.forecast.models&&st.forecast.models[spec.id]);
  const basinChartSize=host=>({width:Math.max(1,host.getBoundingClientRect().width),height:Math.max(1,host.clientHeight)});
  const basinChartInterval=times=>{
    const sorted=Array.from(new Set(times.map(time=>Date.parse(time)).filter(Number.isFinite))).sort((a,b)=>a-b);
    const steps=sorted.slice(1).map((ms,index)=>ms-sorted[index]).filter(step=>step>0);
    return basinMedian(steps)||3600000;
  };
  const basinChartBoundary=(svg,pos,label,width,right,top)=>{
    svg.appendChild(basinMakeSvg('line',{x1:pos,y1:top,x2:pos,y2:Number(svg.getAttribute('data-axis-y')),class:'forecast-boundary'}));
    const alignRight=pos+5+label.length*7>width-right;
    const text=basinMakeSvg('text',{x:alignRight?pos-5:pos+5,y:top+14,'text-anchor':alignRight?'end':'start'});
    text.textContent=label;
    svg.appendChild(text);
  };
  const basinChartTimeLabels=(svg,times,x,width,height,left,right)=>{
    const sorted=Array.from(new Set(times.filter(time=>Number.isFinite(Date.parse(time))))).sort((a,b)=>Date.parse(a)-Date.parse(b));
    if(!sorted.length)return;
    const labels=[sorted[0]];
    if(sorted.length>1)labels.push(sorted[sorted.length-1]);
    sorted.slice(1,-1).forEach(time=>{if(labels.every(other=>Math.abs(x(time)-x(other))>=115))labels.push(time);});
    labels.forEach(time=>{
      const pos=x(time);
      const text=basinMakeSvg('text',{x:pos,y:height-10,'text-anchor':pos<=left+2?'start':pos>=width-right-2?'end':'middle'});
      text.textContent=basinChartTime(time);
      const title=basinMakeSvg('title');title.textContent=basinDateTime(time);text.appendChild(title);
      svg.appendChild(text);
    });
  };
  function basinObserveChartSize(host){
    if(BASIN_CHART_OBSERVER)BASIN_CHART_OBSERVER.disconnect();
    cancelAnimationFrame(BASIN_CHART_RESIZE_FRAME);
    if(!host||!window.ResizeObserver)return;
    let previous=basinChartSize(host);
    BASIN_CHART_OBSERVER=new ResizeObserver(()=>{
      const size=basinChartSize(host);
      if(Math.abs(size.width-previous.width)<.1&&size.height===previous.height)return;
      previous=size;
      cancelAnimationFrame(BASIN_CHART_RESIZE_FRAME);
      BASIN_CHART_RESIZE_FRAME=requestAnimationFrame(()=>{
        if(host.isConnected&&size.width>0&&BASIN_SELECTED)basinRenderChart(BASIN_SELECTED,BASIN_DETAIL_METRIC,host,basinById('station-chart-legend'));
      });
    });
    BASIN_CHART_OBSERVER.observe(host);
  }
  function basinRenderLevelChart(st,chartHost,legendHost){
    chartHost.replaceChildren();
    if(legendHost)legendHost.replaceChildren();
    const level=st&&st.level;
    const observedSeries=level&&Array.isArray(level.series)?level.series.map(row=>({
      time:row&&row.time,
      value:basinLevelNumber(row&&row.cm)
    })).filter(row=>Number.isFinite(Date.parse(row.time))).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)):[];
    const observed=observedSeries.filter(row=>row.value!==null);
    const levelForecastFloor=Math.max(
      Date.now(),
      observed.length&&Number.isFinite(Date.parse(observed[observed.length-1].time))
        ?Date.parse(observed[observed.length-1].time):0
    );
    const forecasts=level&&Array.isArray(level.forecasts)?level.forecasts.map(item=>({
      time:item&&item.time,
      value:basinLevelNumber(item&&item.cm),
      label:item&&item.label||'RNA',
      color:item&&item.color||'#64748b'
    })).filter(item=>{
      const ms=Date.parse(item.time);
      return item.value!==null&&basinChartTime(item.time)&&Number.isFinite(ms)&&ms>levelForecastFloor;
    }).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)):[];
    if(!observed.length&&!forecasts.length){
      const empty=document.createElement('div');
      empty.className='station-empty';
      empty.textContent='Esta métrica está indisponível para a estação no snapshot atual.';
      chartHost.appendChild(empty);
      return;
    }
    const points=observed.concat(forecasts).map(item=>({item,ms:new Date(item.time).getTime()})).filter(item=>Number.isFinite(item.ms));
    if(!points.length)return;
    const firstMs=Math.min.apply(null,points.map(item=>item.ms));
    const lastMs=Math.max.apply(null,points.map(item=>item.ms));
    const spanMs=Math.max(60*60*1000,lastMs-firstMs);
    const allValues=observed.concat(forecasts).map(item=>item.value).filter(basinFinite);
    let min=Math.min.apply(null,allValues), max=Math.max.apply(null,allValues);
    if(!Number.isFinite(min)||!Number.isFinite(max))return;
    const pad=Math.max(1,(max-min)*.08);
    min-=pad; max+=pad;
    if(max<=min)max=min+1;
    const {width,height}=basinChartSize(chartHost),left=54,right=14,top=24,bottom=40;
    const plotW=width-left-right,plotH=height-top-bottom;
    const xTime=value=>left+((new Date(value).getTime()-firstMs)/spanMs)*plotW;
    const y=value=>top+(max-Number(value))/(max-min)*plotH;
    const svg=basinMakeSvg('svg',{viewBox:'0 0 '+width+' '+height,width:width,height:height,preserveAspectRatio:'none',role:'img','data-axis-y':top+plotH,'aria-label':observed.length?'Nível observado'+(forecasts.length?' e previsão experimental de nível':''):'Previsão experimental de nível; observação direta não publicada'});
    for(let i=0;i<=3;i++){
      const value=min+(max-min)*(i/3),yy=y(value);
      svg.appendChild(basinMakeSvg('line',{x1:left,y1:yy,x2:width-right,y2:yy,class:'grid-line'}));
      const text=basinMakeSvg('text',{x:left-7,y:yy+3,'text-anchor':'end'});
      text.textContent=Number(value).toLocaleString('pt-BR',{maximumFractionDigits:0});
      svg.appendChild(text);
    }
    svg.appendChild(basinMakeSvg('line',{x1:left,y1:top+plotH,x2:width-right,y2:top+plotH,class:'axis-line'}));
    const lastObserved=observed.length?observed[observed.length-1]:null;
    if(lastObserved&&forecasts.length){
      basinChartBoundary(svg,xTime(lastObserved.time),'última leitura',width,right,top);
    }
    if(observed.length){
      let path='',previousMs=null;
      const step=basinChartInterval(observedSeries.map(item=>item.time));
      const flush=()=>{if(path)svg.appendChild(basinMakeSvg('path',{d:path,fill:'none',stroke:'#1b7a5a','stroke-width':2.6}));path='';};
      observedSeries.forEach(item=>{
        const ms=Date.parse(item.time);
        if(item.value===null){flush();previousMs=null;return;}
        if(previousMs!==null&&ms-previousMs>step*1.5)flush();
        path+=(path?' L ':'M ')+xTime(item.time)+' '+y(item.value);
        previousMs=ms;
      });
      flush();
    }
    forecasts.forEach(item=>{
      const color=item.color||'#64748b';
      const start=lastObserved||observed[0];
      if(start){
        svg.appendChild(basinMakeSvg('path',{d:'M '+xTime(start.time)+' '+y(start.value)+' L '+xTime(item.time)+' '+y(item.value),fill:'none',stroke:color,'stroke-width':1.8,'stroke-dasharray':'5 4',opacity:.9}));
      }
      svg.appendChild(basinMakeSvg('circle',{cx:xTime(item.time),cy:y(item.value),r:4,fill:color,stroke:'#fff','stroke-width':1.5}));
    });
    const labels=[];
    if(observed.length)labels.push(observed[0]);
    // A linha vertical já marca a última leitura observada. Não repetir
    // o mesmo horário no eixo quando o primeiro alvo RNA está muito próximo.
    if(!forecasts.length&&lastObserved)labels.push(lastObserved);
    if(forecasts.length)labels.push(forecasts[forecasts.length-1]);
    basinChartTimeLabels(svg,labels.map(item=>item.time),xTime,width,height,left,right);
    chartHost.appendChild(svg);
    if(legendHost){
      if(observed.length){
        const observedKey=document.createElement('span');
        observedKey.className='station-chart-key';
        observedKey.innerHTML='<i style="--key-color:#1b7a5a"></i> observado · '+basinEscape(observed.length+' pontos');
        legendHost.appendChild(observedKey);
      }
      forecasts.forEach(item=>{
        const key=document.createElement('span');
        key.className='station-chart-key';
        key.innerHTML='<i style="--key-color:'+basinEscape(item.color||'#64748b')+'"></i>'+basinEscape(item.label);
        legendHost.appendChild(key);
      });
    }
  }
  function basinRenderChart(st,metric,chartHost,legendHost){
    chartHost.replaceChildren();
    if(legendHost)legendHost.replaceChildren();
    const def=basinMetricDef(metric);
    if(metric==='level_cm'){
      basinRenderLevelChart(st,chartHost,legendHost);
      return;
    }
    const forecast=st&&st.forecast;
    const models=basinModelModelsForChart(st);
    const selected=models.filter(item=>BASIN_DETAIL_MODELS.includes(item.id));
    const observed=metric==='precipitation'&&st&&st.observed_rain&&st.observed_rain.state==='available'&&Array.isArray(st.observed_rain.rows)
      ?st.observed_rain.rows:[];
    const hasObserved=observed.some(row=>basinFinite(row&&row.mm));
    const observedRows=hasObserved?observed.filter(row=>row&&Number.isFinite(Date.parse(row.time))).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)):[];
    const allTimes=forecast&&forecast.state==='available'&&Array.isArray(forecast.times)?forecast.times:[];
    const forecastStart=basinForecastIndex(st);
    const times=forecastStart>=0?allTimes.slice(forecastStart):[];
    const seriesStart=forecastStart>=0?forecastStart:allTimes.length;
    const series=selected.map(spec=>{
      const values=forecast&&forecast.models&&forecast.models[spec.id]&&Array.isArray(forecast.models[spec.id][metric])
        ?forecast.models[spec.id][metric].slice(seriesStart):[];
      return {spec:spec,values:values.slice(0,times.length)};
    }).filter(item=>item.values.some((value,index)=>basinFinite(value)&&Number.isFinite(Date.parse(times[index]))));
    if(!observedRows.length&&!series.length){
      const empty=document.createElement('div');
      empty.className='station-empty';
      empty.textContent='Esta métrica está indisponível para a estação no snapshot atual.';
      chartHost.appendChild(empty);
      return;
    }
    const intervalStart=st&&st.observed_rain&&st.observed_rain.timestamp_role==='interval_start';
    const plotTimes=observedRows.flatMap(row=>intervalStart&&row.interval_end_utc?[row.time,row.interval_end_utc]:[row.time]).concat(times).map(time=>Date.parse(time)).filter(Number.isFinite);
    if(!plotTimes.length)return;
    const firstMs=Math.min.apply(null,plotTimes),lastMs=Math.max.apply(null,plotTimes);
    const spanMs=Math.max(3600000,lastMs-firstMs);
    const allValues=[];
    observedRows.forEach(row=>{if(basinFinite(row&&row.mm))allValues.push(Number(row.mm));});
    series.forEach(item=>item.values.forEach(value=>{if(basinFinite(value))allValues.push(Number(value));}));
    let min=Math.min.apply(null,allValues);
    let max=Math.max.apply(null,allValues);
    if(metric==='precipitation'||metric==='relative_humidity_2m'||metric==='cloud_cover'||metric==='precipitation_probability'||metric==='soil_moisture_0_to_7cm')min=Math.min(0,min);
    if(!Number.isFinite(min))min=0;
    if(!Number.isFinite(max))max=min+1;
    if(max<=min)max=min+(metric==='precipitation'?1:(Math.abs(min)*.1+1));
    const {width,height}=basinChartSize(chartHost),left=54,right=14,top=24,bottom=40;
    const plotW=width-left-right,plotH=height-top-bottom;
    const x=time=>left+((Date.parse(time)-firstMs)/spanMs)*plotW;
    const y=value=>top+(max-Number(value))/(max-min)*plotH;
    const svg=basinMakeSvg('svg',{viewBox:'0 0 '+width+' '+height,width:width,height:height,preserveAspectRatio:'none',role:'img','data-axis-y':top+plotH,'aria-label':def.label+(hasObserved?' observado'+(series.length?' e previsto':''):' previsto; observação direta não publicada')});
    for(let i=0;i<=3;i++){
      const value=min+(max-min)*(i/3),yy=y(value);
      svg.appendChild(basinMakeSvg('line',{x1:left,y1:yy,x2:width-right,y2:yy,class:'grid-line'}));
      const text=basinMakeSvg('text',{x:left-7,y:yy+3,'text-anchor':'end'});
      text.textContent=Number(value).toLocaleString('pt-BR',{maximumFractionDigits:metric==='soil_moisture_0_to_7cm'?3:1});
      svg.appendChild(text);
    }
    svg.appendChild(basinMakeSvg('line',{x1:left,y1:top+plotH,x2:width-right,y2:top+plotH,class:'axis-line'}));
    if(hasObserved&&series.length){
      const firstForecast=times.find(time=>Number.isFinite(Date.parse(time)));
      if(firstForecast)basinChartBoundary(svg,x(firstForecast),'início previsto',width,right,top);
    }
    if(observedRows.length){
      observedRows.forEach(row=>{
        if(!basinFinite(row&&row.mm))return;
        const value=Number(row.mm),yy=y(value);
        const endMs=intervalStart?Date.parse(row.interval_end_utc):NaN;
        const hasInterval=Number.isFinite(endMs)&&endMs>Date.parse(row.time);
        const barWidth=hasInterval?(endMs-Date.parse(row.time))/spanMs*plotW:Math.min(6,3600000/spanMs*plotW*.72);
        const rect=basinMakeSvg('rect',{x:hasInterval?x(row.time):Math.max(left,x(row.time)-barWidth/2),y:yy,width:barWidth,height:Math.max(0,top+plotH-yy),rx:1,fill:row.partial?'#b7791f':'#5b8f86',opacity:.6,'data-time':row.time,'data-partial':String(row.partial===true)});
        const title=basinMakeSvg('title');title.textContent=basinObservedRowTime(row,st.observed_rain)+' · '+basinFormat(value,metric);rect.appendChild(title);
        svg.appendChild(rect);
      });
    }
    series.forEach(item=>{
      let path='',previousMs=null;
      const step=basinChartInterval(times);
      const flush=()=>{if(path)svg.appendChild(basinMakeSvg('path',{d:path,fill:'none',stroke:item.spec.color||'#1769aa','stroke-width':2,class:'forecast-series','data-model':item.spec.id}));path='';};
      item.values.forEach((value,index)=>{
        const ms=Date.parse(times[index]);
        if(!basinFinite(value)||!Number.isFinite(ms)){flush();previousMs=null;return;}
        if(previousMs!==null&&ms-previousMs>step*1.5)flush();
        path+=(path?' L ':'M ')+x(times[index])+' '+y(value);
        previousMs=ms;
        const dot=basinMakeSvg('circle',{cx:x(times[index]),cy:y(value),r:2,fill:item.spec.color||'#1769aa',class:'forecast-point','data-model':item.spec.id,'data-time':times[index]});
        const title=basinMakeSvg('title');title.textContent=item.spec.label+' · '+basinDateTime(times[index])+' · '+basinFormat(value,metric);dot.appendChild(title);svg.appendChild(dot);
      });
      flush();
    });
    const timeLabels=[];
    if(observedRows.length)timeLabels.push(observedRows[0].time,observedRows[observedRows.length-1].time);
    if(times.length)timeLabels.push(times[0],times[times.length-1]);
    basinChartTimeLabels(svg,timeLabels,x,width,height,left,right);
    chartHost.appendChild(svg);
    if(legendHost){
      if(observedRows.length){
        const observedKey=document.createElement('span');
        observedKey.className='station-chart-key';
        observedKey.innerHTML='<i class="observed" style="--key-color:#5b8f86"></i> observado';
        legendHost.appendChild(observedKey);
      }
      series.forEach(item=>{
        const key=document.createElement('span');
        key.className='station-chart-key';
        key.innerHTML='<i style="--key-color:'+basinEscape(item.spec.color||'#1769aa')+'"></i>'+basinEscape(item.spec.label);
        legendHost.appendChild(key);
      });
    }
  }
  function basinRenderDetail(st){
    const panel=basinById('station-detail');
    if(!panel)return;
    const active=document.activeElement;
    const focusedModel=panel.contains(active)&&active.getAttribute('data-basin-model');
    const focusedMetric=panel.contains(active)&&active.getAttribute('data-basin-metric');
    if(!st){panel.hidden=true;panel.replaceChildren();return;}
    panel.hidden=false;
    const kind=basinStationKind(st);
    const specs=basinModelSpecs();
    const availableModels=basinModelModelsForChart(st);
    const allIds=availableModels.length?availableModels.map(item=>item.id):specs.map(item=>item.id);
    if(!BASIN_DETAIL_MODELS.length)BASIN_DETAIL_MODELS=allIds.slice();
    BASIN_DETAIL_MODELS=BASIN_DETAIL_MODELS.filter(id=>allIds.includes(id));
    if(!BASIN_DETAIL_MODELS.length&&allIds.length)BASIN_DETAIL_MODELS=allIds.slice();
    const metrics=basinMetricSpecs();
    if(!metrics.some(item=>item.id===BASIN_DETAIL_METRIC))BASIN_DETAIL_METRIC='precipitation';
    const forecast=st.forecast;
    const level=st.level;
    const rain=basinObservedRainTotal(st);
    const observedRain24=basinObservedWindow(st,24);
    const observedRain72=basinObservedWindow(st,72);
    const observedStatus=window=>!window||!Number(window.valid_points||0)?'unavailable':window.complete&&st.observed_rain&&st.observed_rain.timestamp_role==='interval_start'&&window.unconfirmed_points===0?'complete':'partial';

    const cemadenRain=basinSourceObservation(st,'chuva_acumulada_24h_mm');
    const cemadenApplicable=!!cemadenRain||basinHasSource(st,'CEMADEN');
    const cemadenHasValue=!!basinCemadenRain24(st);
    const cemadenRainValue=cemadenHasValue?basinFormat(cemadenRain.value,'precipitation'):(cemadenApplicable?'indisponível':'—');
    const cemadenRainNote=cemadenHasValue
      ?'painel atualizado '+(cemadenRain.updated_at_utc?String(cemadenRain.updated_at_utc).replace(' UTC','')+' UTC':'sem horário')+' · horário da leitura não informado'
      :(cemadenApplicable?'CEMADEN não publicou valor para este ponto':'sem sensor CEMADEN neste ponto');
    const cemadenStatus=cemadenHasValue?'complete':cemadenApplicable?'unavailable':'na';

    const rainValue=rain.value===null?'indisponível':basinFormat(rain.value,'precipitation');
    const forecastIndex=basinForecastIndex(st);
    const forecastTime=forecastIndex>=0&&Array.isArray(forecast&&forecast.times)?forecast.times[forecastIndex]:null;
    const forecastRainStats=basinForecastStats(st,'precipitation',forecastIndex);
    const forecastRain=forecastRainStats.value;
    const forecastRain3Stats=basinForecastWindowStats(st,3,forecastIndex);
    const forecastRain6Stats=basinForecastWindowStats(st,6,forecastIndex);
    const forecastRain12Stats=basinForecastWindowStats(st,12,forecastIndex);
    const forecastRain24Stats=basinForecastWindowStats(st,24,forecastIndex);
    const forecastRain48Stats=basinForecastWindowStats(st,48,forecastIndex);
    const forecastRain72Stats=basinForecastWindowStats(st,72,forecastIndex);
    const forecastUnavailableNote=basinFeedIsStale()?'snapshot expirado · aguardando nova rodada':'sem horário futuro no snapshot';
    const forecastRainNote=forecastTime
      ?'horário '+basinDate(forecastTime)+' · mediana · '+basinCoverageText(forecastRainStats)
      :forecastUnavailableNote;
    const windowNote=(stats,hours)=>stats.count
      ?'janela '+basinWindowLabel(forecastTime,hours)+' · mediana · faixa '+basinFormat(stats.min,'precipitation')+'–'+basinFormat(stats.max,'precipitation')+' · '+basinCoverageText(stats)
      :(basinFeedIsStale()?'snapshot expirado · aguardando nova rodada':'janela '+basinWindowLabel(forecastTime,hours)+' · série horária completa não publicada · '+basinCoverageText(stats));

    const rnaFallbackApplicable=['86472600','86510000'].includes(String(st.code||''));
    const rnaApplicable=level&&typeof level.forecast_applicable==='boolean'?level.forecast_applicable:rnaFallbackApplicable;
    const rnaForecasts=level&&Array.isArray(level.forecasts)?level.forecasts:[];
    const rnaFallback=rnaForecasts.filter(item=>item&&basinLevelNumber(item.cm)!==null&&Date.parse(item.time)>Date.now()).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))[0]||null;
    const topRnaCurrent=level&&basinLevelNumber(level.forecast_cm)!==null&&Date.parse(level.forecast_at_utc)>Date.now();
    const rnaValue=topRnaCurrent?basinLevelNumber(level.forecast_cm):(rnaFallback?basinLevelNumber(rnaFallback.cm):null);
    const rnaTime=topRnaCurrent?level.forecast_at_utc:(rnaFallback&&rnaFallback.time||null);
    const rnaAvailable=rnaValue!==null;
    const forecastLevel=rnaAvailable?basinFormat(rnaValue,'level_cm'):(rnaApplicable?'indisponível':'—');
    const rnaNote=rnaAvailable
      ?'alvo em '+basinDate(rnaTime)+' · previsão experimental'
      :(rnaApplicable?'RNA de nível prevista para esta estação, mas sem saída publicada nesta rodada':'RNA de nível não publicada para esta estação');
    const rnaStatus=rnaAvailable?'complete':rnaApplicable?'unavailable':'na';

    const tempStats=basinForecastStats(st,'temperature_2m',forecastIndex);
    const humidityStats=basinForecastStats(st,'relative_humidity_2m',forecastIndex);
    const windStats=basinForecastStats(st,'wind_speed_10m',forecastIndex);
    const gustStats=basinForecastStats(st,'wind_gusts_10m',forecastIndex);
    const pressureStats=basinForecastStats(st,'pressure_msl',forecastIndex);
    const probabilityStats=basinForecastStats(st,'precipitation_probability',forecastIndex);
    const soilStats=basinForecastStats(st,'soil_moisture_0_to_7cm',forecastIndex);
    const stationMetricCounts=basinMetricStationCount(st);
    const temp=tempStats.value;
    const humidity=humidityStats.value;
    const wind=windStats.value;
    const gust=gustStats.value;
    const pressure=pressureStats.value;
    const probability=probabilityStats.value;
    const soil=soilStats.value;
    const observedLevelUsable=level&&level.state==='available'&&basinLevelNumber(level.current_cm)!==null;
    const levelTrend=basinLevelTrend(level);
    const levelTrendNote=observedLevelUsable?(levelTrend.value===null?' · tendência indisponível: leituras válidas insuficientes ou incompatíveis':' · '+levelTrend.label+' · '+basinFormat(levelTrend.value,'level_cm')+'/h · '+basinDate(levelTrend.start)+' → '+basinDate(levelTrend.end)):'';
    const levelNote=observedLevelUsable
      ?(level.observed_at_utc?'observado em '+basinDate(level.observed_at_utc)+' · '+basinMinutesNote(level.observed_age_minutes):'idade não informada')
      :'telemetria indisponível';
    const selectedCount=basinModelIdsForSelection().length;
    const generated=BASIN_FEED&&BASIN_FEED.generated_at_utc?basinDate(BASIN_FEED.generated_at_utc):'snapshot local';
    const next=BASIN_FEED&&BASIN_FEED.next_cycle_utc?basinNextCycle(BASIN_FEED.next_cycle_utc):'próximo ciclo não informado';
    const code=st.code&&st.code!=='—'?'código '+st.code:'código não informado';
    const coordinate=basinCoord(st.latitude!==undefined?st.latitude:st.lat,'N','S')+' · '+basinCoord(st.longitude!==undefined?st.longitude:st.lon,'E','O');
    const currentMetricNote=(stats,extra)=>forecastTime?(extra?extra+' · ':'')+'horário '+basinDate(forecastTime)+' · '+basinCoverageText(stats):forecastUnavailableNote;
    let html='<div class="station-detail-header"><div><h3 class="station-detail-title">'+basinEscape(st.name||'Estação')+'</h3><p class="station-detail-subtitle">'+basinEscape(st.papel||kind.label)+' · '+basinEscape(coordinate)+'</p><div class="station-detail-badges"><span class="station-detail-badge">'+basinEscape(code)+'</span><span class="station-detail-badge">'+basinEscape(basinSourceLabel(st))+'</span><span class="station-detail-badge">'+basinEscape(kind.label)+'</span><span class="station-detail-badge research">pesquisa · não é alerta oficial</span>'+(basinFeedIsStale()?'<span class="station-detail-badge stale">snapshot atrasado</span>':'')+'</div></div><div class="station-detail-update">Feed gerado: '+basinEscape(generated)+'<br>Próximo ciclo nominal: '+basinEscape(next)+'</div></div>';
    if(st.sace_report_url)html+='<p class="station-detail-source-link"><a href="'+basinEscape(st.sace_report_url)+'" target="_blank" rel="noopener">Abrir relatório hidrotelemétrico SGB/SACE desta estação</a></p>';
    html+='<div class="station-detail-controls"><div class="station-control-group"><span class="station-control-label">Modelos meteorológicos</span><div class="station-model-toggle" role="group" aria-label="Selecionar modelos meteorológicos">';
    specs.forEach(spec=>{
      const on=BASIN_DETAIL_MODELS.includes(spec.id);
      html+='<button type="button" aria-pressed="'+String(on)+'" class="station-model'+(on?' on':'')+'" data-basin-model="'+basinEscape(spec.id)+'" style="--model-color:'+basinEscape(spec.color||'#1769aa')+'">'+basinEscape(spec.label)+'</button>';
    });
    html+='</div></div><div class="station-control-group"><span class="station-control-label">Métrica do gráfico</span><div class="station-metric-tabs" role="group" aria-label="Selecionar métrica do gráfico">';
    metrics.forEach(metric=>{
      const metricCount=stationMetricCounts[metric.id]||0;
      const metricTitle=metric.label+' · '+metricCount+'/'+specs.length+' modelo(s) com algum valor nesta estação';
      html+='<button type="button" aria-pressed="'+String(metric.id===BASIN_DETAIL_METRIC)+'" title="'+basinEscape(metricTitle)+'" aria-label="'+basinEscape(metricTitle)+'" class="station-metric-tab'+(metric.id===BASIN_DETAIL_METRIC?' on':'')+'" data-basin-metric="'+basinEscape(metric.id)+'">'+basinEscape(metric.label)+'</button>';
    });
    html+='</div></div></div>';

    html+='<div class="station-summary">'+
      basinMetricCard('Chuva observada · 24h (série horária)',observedRain24&&basinFinite(observedRain24.mm)?basinFormat(observedRain24.mm,'precipitation'):'indisponível',basinObservedWindowNote(observedRain24,st.observed_rain),observedStatus(observedRain24))+
      basinMetricCard('CEMADEN · acumulado observado 24h',cemadenRainValue,cemadenRainNote,cemadenStatus)+
      basinMetricCard('Chuva observada · 72h (série horária)',rainValue,basinObservedWindowNote(observedRain72,st.observed_rain),observedStatus(observedRain72))+
      basinMetricCard('Chuva prevista · próximo horário',forecastRain===null?'indisponível':basinFormat(forecastRain,'precipitation'),forecastRainNote,basinStatsStatus(forecastRainStats))+
      basinMetricCard('Chuva prevista · 3 h',forecastRain3Stats.value===null?'indisponível':basinFormat(forecastRain3Stats.value,'precipitation'),windowNote(forecastRain3Stats,3),basinStatsStatus(forecastRain3Stats))+
      basinMetricCard('Chuva prevista · 6 h',forecastRain6Stats.value===null?'indisponível':basinFormat(forecastRain6Stats.value,'precipitation'),windowNote(forecastRain6Stats,6),basinStatsStatus(forecastRain6Stats))+
      basinMetricCard('Chuva prevista · 12 h',forecastRain12Stats.value===null?'indisponível':basinFormat(forecastRain12Stats.value,'precipitation'),windowNote(forecastRain12Stats,12),basinStatsStatus(forecastRain12Stats))+
      basinMetricCard('Chuva prevista · 24 h',forecastRain24Stats.value===null?'indisponível':basinFormat(forecastRain24Stats.value,'precipitation'),windowNote(forecastRain24Stats,24),basinStatsStatus(forecastRain24Stats))+
      basinMetricCard('Chuva prevista · 48 h',forecastRain48Stats.value===null?'indisponível':basinFormat(forecastRain48Stats.value,'precipitation'),windowNote(forecastRain48Stats,48),basinStatsStatus(forecastRain48Stats))+
      basinMetricCard('Chuva prevista · 72 h',forecastRain72Stats.value===null?'indisponível':basinFormat(forecastRain72Stats.value,'precipitation'),windowNote(forecastRain72Stats,72),basinStatsStatus(forecastRain72Stats))+
      basinMetricCard('Probabilidade de chuva',probability===null?'indisponível':basinFormat(probability,'precipitation_probability'),currentMetricNote(probabilityStats,''),basinStatsStatus(probabilityStats))+
      basinMetricCard('Nível observado',observedLevelUsable?basinFormat(level.current_cm,'level_cm'):'indisponível',levelNote+levelTrendNote,observedLevelUsable?'complete':'unavailable')+
      basinMetricCard('Nível previsto · RNA',forecastLevel,rnaNote,rnaStatus)+
      basinMetricCard('Temperatura prevista',temp===null?'indisponível':basinFormat(temp,'temperature_2m'),currentMetricNote(tempStats,''),basinStatsStatus(tempStats))+
      basinMetricCard('Umidade prevista',humidity===null?'indisponível':basinFormat(humidity,'relative_humidity_2m'),currentMetricNote(humidityStats,''),basinStatsStatus(humidityStats))+
      basinMetricCard('Vento previsto',wind===null?'indisponível':basinFormat(wind,'wind_speed_10m'),currentMetricNote(windStats,''),basinStatsStatus(windStats))+
      basinMetricCard('Rajada prevista',gust===null?'indisponível':basinFormat(gust,'wind_gusts_10m'),currentMetricNote(gustStats,''),basinStatsStatus(gustStats))+
      basinMetricCard('Pressão prevista',pressure===null?'indisponível':basinFormat(pressure,'pressure_msl'),currentMetricNote(pressureStats,''),basinStatsStatus(pressureStats))+
      basinMetricCard('Umidade do solo',soil===null?'indisponível':basinFormat(soil,'soil_moisture_0_to_7cm'),currentMetricNote(soilStats,'proxy modelado · não é sensor local'),basinStatsStatus(soilStats))+
      '</div>';

    const sourceObservations=Array.isArray(st.source_observations)
      ?st.source_observations.filter(item=>item&&item.metric)
      :[];
    if(sourceObservations.length){
      html+='<section class="station-source-observations"><h4>Observações publicadas pelas redes</h4>'+
        '<p>Valores trazidos diretamente dos painéis/fontes complementares da estação. O horário abaixo é o horário de atualização informado pela fonte; quando a fonte não publica o instante individual da medição, isso é mantido explícito.</p>'+
        '<div class="station-source-table-wrap"><table class="station-source-table"><thead><tr><th>Fonte</th><th>Variável</th><th>Valor</th><th>Atualização da fonte</th><th>Estado</th></tr></thead><tbody>';
      sourceObservations.forEach(item=>{
        const ok=basinSourceObservationUsable(item);
        const updated=item.updated_at_utc?String(item.updated_at_utc).replace(' UTC','')+' UTC':'não informado';
        html+='<tr><td>'+basinEscape(item.source||'fonte não informada')+'</td>'+
          '<td>'+basinEscape(basinSourceObservationLabel(item.metric))+'</td>'+
          '<td class="value">'+basinEscape(basinSourceObservationValue(item))+'</td>'+
          '<td>'+basinEscape(updated)+'</td>'+
          '<td><span class="station-source-status'+(ok?'':' off')+'">'+(ok?'disponível':'indisponível')+'</span></td></tr>';
      });
      html+='</tbody></table></div></section>';
    }

    const chartDef=basinMetricDef(BASIN_DETAIL_METRIC);
    const selectedIds=basinModelIdsForSelection();
    const chartModelCount=selectedIds.filter(modelId=>{
      const values=forecast&&forecast.models&&forecast.models[modelId]&&forecast.models[modelId][BASIN_DETAIL_METRIC];
      return Array.isArray(values)&&values.some(basinFinite);
    }).length;
    const currentRnas=level&&Array.isArray(level.forecasts)?level.forecasts.filter(item=>{
      const ms=Date.parse(item&&item.time);
      return basinLevelNumber(item&&item.cm)!==null&&Number.isFinite(ms)&&ms>Date.now();
    }):[];
    const chartCoverage=BASIN_DETAIL_METRIC==='level_cm'
      ?currentRnas.length+' RNA(s) com alvo futuro nesta estação'
      :chartModelCount+'/'+selectedCount+' modelo(s) selecionado(s) com valor nesta estação';
    const chartNote=BASIN_DETAIL_METRIC==='precipitation'
      ?'barras = observado · linhas = previsto; datas e horários completos estão na linha do tempo abaixo · '+chartCoverage
      :BASIN_DETAIL_METRIC==='level_cm'
        ?'linha contínua = observado · tracejado = somente RNA com alvo ainda futuro; previsões vencidas não são desenhadas' /* level-chart future-only */
        :'linhas = previsão dos modelos selecionados · '+chartCoverage+' · observação direta não publicada para esta métrica';
    const coverageTail=BASIN_DETAIL_METRIC==='level_cm'
      ?' Os modelos meteorológicos não controlam este gráfico; aqui entram apenas telemetria e RNAs de nível.'
      :' A previsão usa '+String((BASIN_FEED&&BASIN_FEED.scope&&BASIN_FEED.scope.forecast_location_count)||'—')+' pontos meteorológicos únicos para '+String((BASIN_FEED&&BASIN_FEED.scope&&BASIN_FEED.scope.station_count)||'—')+' registros de estação.';
    html+=basinRenderTimeline(st,BASIN_DETAIL_METRIC);
    html+='<div class="station-chart-wrap"><div class="station-chart-title"><span>'+basinEscape(chartDef.label)+' · '+basinEscape(chartDef.unit||'')+'</span><small>'+basinEscape(chartNote)+'</small></div><div class="station-chart" id="station-chart"></div><div class="station-chart-legend" id="station-chart-legend"></div></div>';
    html+='<div class="station-coverage-note"><strong>Cobertura desta leitura:</strong> '+basinEscape(basinMetricGlobalCoverageText(BASIN_DETAIL_METRIC))+' · nesta estação, '+basinEscape(chartCoverage)+'.'+basinEscape(coverageTail)+'</div>';
    const forecastMessage=basinFeedIsStale()
      ?'O snapshot da previsão meteorológica expirou e não é usado como previsão atual; aguardando nova rodada.'
      :forecast&&forecast.state==='available'
      ?'Previsão meteorológica disponível. Estão selecionados '+selectedCount+' de '+specs.length+' modelos neste ponto.'+(forecastTime?' Primeiro horário futuro: '+basinDate(forecastTime)+'.':' Não há horário futuro no snapshot.')
      :(forecast&&forecast.message?forecast.message:'Previsão meteorológica indisponível para este ponto.');
    const rainMessage=st.observed_rain&&st.observed_rain.message?st.observed_rain.message:'Chuva observada não publicada para esta estação.';
    const levelMessage=level&&level.message?level.message:'Telemetria de nível não publicada para esta estação.';
    const freshnessMessage=basinFeedIsStale()?' O snapshot ultrapassou a tolerância de atualização da meta nominal de cinco minutos; a previsão antiga foi retirada até a próxima rodada.':'';
     html+='<p class="station-detail-note"><strong>Leitura dos dados:</strong> '+basinEscape(forecastMessage)+' '+basinEscape(rainMessage)+' '+basinEscape(levelMessage)+basinEscape(freshnessMessage)+' A série horária observada e o acumulado CEMADEN de 24h são produtos diferentes; o horário de atualização do painel CEMADEN não comprova o horário da última leitura de cada sensor. Na chuva observada, o carimbo marca o início do intervalo; valores coletados durante a hora permanecem parciais até nova consulta após o término. Apenas a precipitação prevista Open-Meteo representa mm da hora anterior ao horário do modelo; cada acumulado previsto mostra o início e o fim da janela. Zero previsto é saída dos modelos consultados, não confirmação de ausência de chuva ou risco. Ausência de dado nunca é convertida em zero. A umidade do solo é proxy modelado, não sensor local. Os horários estão em Brasília (BRT) na interface; o feed mantém UTC. A atualização tem meta nominal de cinco minutos e é encadeada, sujeita a filas, consultas e validação de toda a rede.</p>';
    panel.innerHTML=html;
    panel.querySelectorAll('[data-basin-model]').forEach(button=>button.addEventListener('click',()=>{
      const id=button.getAttribute('data-basin-model');
      if(BASIN_DETAIL_MODELS.includes(id)){
        if(BASIN_DETAIL_MODELS.length===1)return;
        BASIN_DETAIL_MODELS=BASIN_DETAIL_MODELS.filter(item=>item!==id);
      }else{
        BASIN_DETAIL_MODELS=BASIN_DETAIL_MODELS.concat(id);
      }
      basinRenderDetail(BASIN_SELECTED);
      panel.querySelector('[data-basin-model="'+id+'"]').focus({preventScroll:true});
    }));
    panel.querySelectorAll('[data-basin-metric]').forEach(button=>button.addEventListener('click',()=>{
      BASIN_DETAIL_METRIC=button.getAttribute('data-basin-metric')||'precipitation';
      basinRenderDetail(BASIN_SELECTED);
      panel.querySelector('[data-basin-metric="'+BASIN_DETAIL_METRIC+'"]').focus({preventScroll:true});
    }));
    basinRenderChart(st,BASIN_DETAIL_METRIC,basinById('station-chart'),basinById('station-chart-legend'));
    basinObserveChartSize(basinById('station-chart'));
    const restore=focusedModel?panel.querySelector('[data-basin-model="'+focusedModel+'"]'):focusedMetric?panel.querySelector('[data-basin-metric="'+focusedMetric+'"]'):null;
    if(restore)restore.focus({preventScroll:true});
  }

  function basinSelectStation(st,center){
    BASIN_SELECTED=st;
    basinRefreshSelection();
    basinRenderDetail(st);
    const lat=st.latitude!==undefined?st.latitude:st.lat;
    const lon=st.longitude!==undefined?st.longitude:st.lon;
    if(BASIN_MAP&&basinFinite(lat)&&basinFinite(lon)){
      const openSelected=()=>{
        const marker=BASIN_MARKERS[basinStationId(st)];
        if(marker)marker.openPopup();
      };
      const currentZoom=BASIN_MAP.getZoom();
      const marker=BASIN_MARKERS[basinStationId(st)];
      if(marker){
        BASIN_MAP.flyTo([Number(lat),Number(lon)],Math.max(currentZoom,11),{duration:.45});
        setTimeout(openSelected,480);
      }else{
        BASIN_MAP.once('moveend',()=>{basinRenderMarkers(false);setTimeout(openSelected,30);});
        BASIN_MAP.flyTo([Number(lat),Number(lon)],Math.max(currentZoom,12),{duration:.5});
      }
    }
    if(center){
      const panel=basinById('station-detail');
      if(panel)panel.scrollIntoView({block:'start',behavior:'smooth'});
    }
  }
  const basinPopup=st=>{
    const kind=basinStationKind(st);
    const code=st.code&&st.code!=='—'?'Código '+st.code:'código não informado';
    const forecast=st.forecast&&st.forecast.state==='available'?'previsão disponível':'previsão indisponível';
    const level=st.level&&st.level.state==='available'&&basinLevelNumber(st.level.current_cm)!==null?('nível '+basinFormat(st.level.current_cm,'level_cm')+' · '+basinMinutesNote(st.level.observed_age_minutes)):'nível indisponível';
    const rain=st.observed_rain&&st.observed_rain.state==='available'?('chuva observada · '+basinObservedRainAge(st.observed_rain)):'chuva horária indisponível';
    return '<div class="basin-popup"><strong>'+basinEscape(st.name||'Estação')+'</strong>'+
      '<span>'+basinEscape(kind.label)+' · '+basinEscape(code)+'</span>'+
      '<span>'+basinEscape(basinSourceLabel(st))+'</span>'+
      '<span class="basin-popup-state">'+basinEscape(level)+'</span>'+
      '<span>'+basinEscape(rain)+' · '+basinEscape(forecast)+'</span></div>';
  };

  function basinMarkerPositions(){
    const groups={};
    BASIN_STATIONS.forEach(st=>{
      const lat=basinNumber(st.latitude!==undefined?st.latitude:st.lat);
      const lon=basinNumber(st.longitude!==undefined?st.longitude:st.lon);
      if(lat===null||lon===null)return;
      const key=lat.toFixed(6)+','+lon.toFixed(6);
      (groups[key]||(groups[key]=[])).push(st);
    });
    const positions={};
    Object.keys(groups).forEach(key=>{
      const group=groups[key];
      const parts=key.split(',').map(Number);
      group.forEach((st,index)=>{
        if(group.length===1){
          positions[basinStationId(st)]=[parts[0],parts[1]];
          return;
        }
        const angle=-Math.PI/2+(Math.PI*2*index/group.length);
        const spread=group.length>8?.0045:.0035;
        positions[basinStationId(st)]=[parts[0]+Math.sin(angle)*spread,parts[1]+Math.cos(angle)*spread];
        st._basin_visual_offset=true;
      });
    });
    return positions;
  }

  function basinRenderMarkers(fit=true){
    if(!BASIN_MAP||!window.L)return;
    if(!BASIN_MARKER_LAYER)BASIN_MARKER_LAYER=L.layerGroup().addTo(BASIN_MAP);
    BASIN_MARKER_LAYER.clearLayers();
    Object.keys(BASIN_MARKERS).forEach(id=>delete BASIN_MARKERS[id]);

    const positions=basinMarkerPositions();
    const visible=[];
    const bounds=[];
    BASIN_STATIONS.forEach(st=>{
      if(!basinMatches(st))return;
      const lat=basinNumber(st.latitude!==undefined?st.latitude:st.lat);
      const lon=basinNumber(st.longitude!==undefined?st.longitude:st.lon);
      if(lat===null||lon===null)return;
      const position=positions[basinStationId(st)]||[lat,lon];
      visible.push({st,lat,lon,position});
      bounds.push([lat,lon]);
    });

    if(bounds.length&&fit)BASIN_MAP.fitBounds(bounds,{padding:[22,22],maxZoom:10});
    if(!visible.length)return;

    const zoom=BASIN_MAP.getZoom();
    const cellSize=zoom<=8?82:zoom===9?66:zoom===10?54:zoom===11?44:0;
    const groups={};
    visible.forEach(item=>{
      if(!cellSize){
        groups['station:'+basinStationId(item.st)]=[item];
        return;
      }
      const point=BASIN_MAP.project(L.latLng(item.position[0],item.position[1]),zoom);
      const key=Math.floor(point.x/cellSize)+':'+Math.floor(point.y/cellSize);
      (groups[key]||(groups[key]=[])).push(item);
    });

    Object.values(groups).forEach(group=>{
      if(group.length>1){
        const lat=group.reduce((sum,item)=>sum+item.position[0],0)/group.length;
        const lon=group.reduce((sum,item)=>sum+item.position[1],0)/group.length;
        const observedCount=group.filter(item=>basinHasAnyObserved(item.st)).length;
        const icon=L.divIcon({
          className:'basin-cluster-icon',
          html:'<span class="basin-cluster-bubble'+(group.length>=50?' large':'')+'">'+group.length+'</span>',
          iconSize:[48,48],
          iconAnchor:[24,24]
        });
        const marker=L.marker([lat,lon],{icon,keyboard:true,title:group.length+' estações nesta área'}).addTo(BASIN_MARKER_LAYER);
        marker.bindTooltip(group.length+' estações · '+observedCount+' com observado · clique para aproximar',{direction:'top',className:'basin-station-tip'});
        const zoomCluster=fromKeyboard=>{
          if(fromKeyboard)BASIN_MAP.once('moveend',()=>requestAnimationFrame(()=>{
            const container=BASIN_MAP.getContainer(), bounds=container.getBoundingClientRect();
            const icons=Array.from(container.querySelectorAll('.basin-cluster-icon')).filter(node=>{
              const rect=node.getBoundingClientRect();
              return rect.right>bounds.left&&rect.left<bounds.right&&rect.bottom>bounds.top&&rect.top<bounds.bottom;
            });
            const distance=node=>(Number(node.dataset.clusterLat)-lat)**2+(Number(node.dataset.clusterLon)-lon)**2;
            icons.sort((a,b)=>distance(a)-distance(b));
            (icons[0]||container).focus({preventScroll:true});
          }));
          const groupBounds=L.latLngBounds(group.map(item=>item.position));
          const ne=groupBounds.getNorthEast(), sw=groupBounds.getSouthWest();
          if(ne.equals(sw))BASIN_MAP.setView([lat,lon],Math.min(13,zoom+2));
          else BASIN_MAP.fitBounds(groupBounds,{padding:[34,34],maxZoom:Math.min(13,zoom+3)});
          if(BASIN_MAP.getZoom()<=zoom&&zoom<13)BASIN_MAP.setView([lat,lon],zoom+1);
        };
        marker.on('click',()=>zoomCluster(false));
        const clusterNode=marker.getElement();
        clusterNode.dataset.clusterLat=String(lat);
        clusterNode.dataset.clusterLon=String(lon);
        clusterNode.setAttribute('aria-label',group.length+' estações nesta área; Enter ou espaço para aproximar');
        L.DomEvent.on(clusterNode,'keydown',event=>{
          if(event.key!=='Enter'&&event.key!==' '&&event.key!=='Spacebar')return;
          L.DomEvent.stop(event);
          if(!event.repeat)zoomCluster(true);
        });
        return;
      }
      const item=group[0];
      const st=item.st;
      const kind=basinStationKind(st);
      const hasObserved=basinHasAnyObserved(st);
      const marker=L.circleMarker(item.position,{
        radius:zoom>=12?6.2:5.2,
        color:hasObserved?'#fff':'#7f8b84',
        weight:hasObserved?1.5:1.7,
        dashArray:hasObserved?null:'3 3',
        fillColor:kind.color,
        fillOpacity:hasObserved?.90:.34,
        opacity:hasObserved?1:.82
      }).addTo(BASIN_MARKER_LAYER);
      marker.bindPopup(basinPopup(st),{maxWidth:235,minWidth:190,autoPanPadding:[18,18]});
      const code=st.code&&st.code!=='—'?' · '+st.code:'';
      marker.bindTooltip((st.name||'Estação')+code+' · '+kind.label,{direction:'top',className:'basin-station-tip',sticky:true});
      marker.on('click',()=>basinSelectStation(st,false));
      BASIN_MARKERS[basinStationId(st)]=marker;
    });

    const selected=BASIN_SELECTED&&BASIN_MARKERS[basinStationId(BASIN_SELECTED)];
    if(selected)selected.openPopup();
  }
  async function basinLoadSubbasins(){
    if(!BASIN_MAP||!window.L)return;
    try{
      const response=await fetch(BASIN_BOUNDARY_URL,{cache:'force-cache'});
      if(!response.ok)throw new Error('HTTP '+response.status);
      const data=await response.json();
      if(!data||!Array.isArray(data.features))throw new Error('GeoJSON inválido');
      if(BASIN_SUBBASIN_LAYER)BASIN_MAP.removeLayer(BASIN_SUBBASIN_LAYER);
      BASIN_SUBBASIN_LAYER=L.geoJSON(data,{
        pane:'basinBoundaryPane',
        style:()=>({
          color:'#597b75',
          weight:1.05,
          opacity:.68,
          fillColor:'#8aa49d',
          fillOpacity:.045
        }),
        onEachFeature:(feature,layer)=>{
          const p=feature&&feature.properties||{};
          const title=p.nome_plano||p.upg||'Sub-bacia G040';
          const subtitle=[p.upg,p.area_km2_approx?Number(p.area_km2_approx).toLocaleString('pt-BR',{maximumFractionDigits:0})+' km²':''].filter(Boolean).join(' · ');
          layer.bindTooltip('<strong>'+basinEscape(title)+'</strong>'+(subtitle?'<br><span>'+basinEscape(subtitle)+'</span>':''),{
            sticky:true,
            direction:'top',
            className:'basin-station-tip'
          });
        }
      }).addTo(BASIN_MAP);
      if(BASIN_LAYER_CONTROL)BASIN_LAYER_CONTROL.addOverlay(BASIN_SUBBASIN_LAYER,'Sub-bacias G040');
      if(BASIN_MARKER_LAYER)BASIN_MARKER_LAYER.bringToFront&&BASIN_MARKER_LAYER.bringToFront();
    }catch(error){
      console.warn('Sub-bacias G040 indisponíveis no mapa',error);
    }
  }

  function basinMountMap(){
    const box=basinById('mapa');
    if(!box||!window.L)return;
    try{
      box.replaceChildren();
      const desktopPointer=window.matchMedia&&window.matchMedia('(min-width:821px) and (pointer:fine)').matches;
      BASIN_MAP=L.map(box,{
        scrollWheelZoom:!!desktopPointer,
        preferCanvas:true,
        zoomSnap:1,
        wheelDebounceTime:35,
        wheelPxPerZoomLevel:90
      }).setView([-28.95,-51.45],9);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:17,
        referrerPolicy:'strict-origin-when-cross-origin',
        attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(BASIN_MAP);
      BASIN_MAP.createPane('basinBoundaryPane');
      BASIN_MAP.getPane('basinBoundaryPane').style.zIndex=240;
      BASIN_MAP.getPane('basinBoundaryPane').style.pointerEvents='auto';
      BASIN_MARKER_LAYER=L.layerGroup().addTo(BASIN_MAP);
      BASIN_LAYER_CONTROL=L.control.layers(null,{},{
        position:'topright',
        collapsed:true
      }).addTo(BASIN_MAP);
      L.control.scale({imperial:false}).addTo(BASIN_MAP);

      const fitControl=L.control({position:'topleft'});
      fitControl.onAdd=()=>{
        const div=L.DomUtil.create('div','leaflet-bar');
        const a=L.DomUtil.create('a','',div);
        a.href='#';
        a.title='Enquadrar todas as estações visíveis';
        a.setAttribute('aria-label',a.title);
        a.innerHTML='&#8634;';
        a.style.fontSize='18px';
        a.onclick=e=>{e.preventDefault();L.DomEvent.stopPropagation(e);basinRenderMarkers(true);};
        return div;
      };
      fitControl.addTo(BASIN_MAP);

      const helpControl=L.control({position:'bottomleft'});
      helpControl.onAdd=()=>{
        const div=L.DomUtil.create('div','map-inline-help');
        div.textContent=desktopPointer
          ?'Roda do mouse: zoom · clique nos grupos para aproximar'
          :'Toque nos grupos para aproximar · gesto de pinça para zoom';
        return div;
      };
      helpControl.addTo(BASIN_MAP);

      BASIN_MAP.on('zoomend',()=>basinRenderMarkers(false));
      basinRenderMarkers(true);
      basinLoadSubbasins();
      setTimeout(()=>BASIN_MAP&&BASIN_MAP.invalidateSize(),80);
    }catch(error){
      box.replaceChildren();
      const fallback=document.createElement('div');
      fallback.className='map-fallback';
      fallback.textContent='Não foi possível montar o mapa: '+error.message;
      box.appendChild(fallback);
    }
  }
  function basinInitMap(){
    const box=basinById('mapa');
    if(!box)return;
    const fail=message=>{
      box.replaceChildren();
      const fallback=document.createElement('div');
      fallback.className='map-fallback';
      fallback.textContent=message;
      box.appendChild(fallback);
    };
    if(window.L){basinMountMap();return;}
    const css=document.createElement('link');
    css.rel='stylesheet';
    css.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);
    const script=document.createElement('script');
    script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onerror=()=>fail('O mapa interativo requer acesso à internet para carregar Leaflet e OpenStreetMap.');
    script.onload=basinMountMap;
    document.body.appendChild(script);
  }
  function basinUpdateStatus(){
    const status=basinById('map-status');
    if(!status)return;
    if(!BASIN_FEED){
      status.innerHTML='<span class="map-status-main"><strong>Rede completa da G040</strong><span class="map-status-chip muted">carregando catálogo</span></span><span class="map-status-right">Todas as estações · pesquisa</span>';
      return;
    }
    const scope=BASIN_FEED.scope||{};
    const total=scope.station_count||BASIN_STATIONS.length;
    const forecast=scope.forecast_station_count||0;
    const rain=scope.observed_rain_station_count||0;
    const hourlyRain=scope.observed_rain_hourly_station_count||0;
    const cemaden24=scope.observed_rain_cemaden_24h_station_count||0;
    const levels=scope.level_station_count||0;
    const cemadenHydro=scope.cemaden_hydro_station_count||0;
    const observedAny=scope.observed_any_station_count||0;
    const sourceCounts=BASIN_FEED.source_counts||{};
    const freshness=BASIN_FEED.freshness||{};
    const rainAge=basinNumber(freshness.hourly_rain_max_age_minutes);
    const rainOld=Number(freshness.hourly_rain_over_60min_count||0);
    const levelAge=basinNumber(freshness.level_max_age_minutes);
    const levelOld=Number(freshness.level_over_60min_count||0);
    const ageShort=value=>value===null?'idade n/d':(value<60?Math.round(value)+' min':(value/60).toLocaleString('pt-BR',{maximumFractionDigits:1})+' h');
    const sourceBits=['ANA/HidroWeb','SGB/SACE','CEMADEN','INMET']
      .filter(key=>sourceCounts[key]!==undefined)
      .map(key=>'<span class="map-status-chip">'+basinEscape(key)+' '+basinEscape(sourceCounts[key])+'</span>')
      .join('');
    const generated=BASIN_FEED.generated_at_utc;
    const generatedAge=basinRelativeAge(generated);
    const nextRaw=BASIN_FEED.next_cycle_utc;
    const nextMs=nextRaw?Date.parse(nextRaw):NaN;
    const late=Number.isFinite(nextMs)&&nextMs<Date.now();
    const feedSource=BASIN_FEED_SOURCE==='pages'?' · contingência Pages':'';
    status.innerHTML='<span class="map-status-main"><strong>'+basinEscape(total)+' estações G040</strong>'+
      sourceBits+
      '<span class="map-status-chip muted">Previsto '+basinEscape(forecast)+'/'+basinEscape(total)+'</span>'+
      '<span class="map-status-chip muted">Chuva observada '+basinEscape(rain)+'</span>'+
      '<span class="map-status-chip muted">série horária '+basinEscape(hourlyRain)+'</span>'+
      (hourlyRain?'<span class="map-status-chip '+(rainOld?'stale':'fresh')+'">chuva: máx '+basinEscape(ageShort(rainAge))+(rainOld?' · '+basinEscape(rainOld)+' &gt;1h':'')+'</span>':'')+
      '<span class="map-status-chip muted">CEMADEN 24h '+basinEscape(cemaden24)+'</span>'+
      '<span class="map-status-chip muted">nível live '+basinEscape(levels)+'</span>'+
      (levels?'<span class="map-status-chip '+(levelOld?'stale':'fresh')+'">níveis: máx '+basinEscape(ageShort(levelAge))+(levelOld?' · '+basinEscape(levelOld)+' &gt;1h':'')+'</span>':'')+
      (cemadenHydro?'<span class="map-status-chip muted">nível CEMADEN '+basinEscape(cemadenHydro)+'</span>':'')+
      (observedAny?'<span class="map-status-chip muted">algum observado '+basinEscape(observedAny)+'/'+basinEscape(total)+'</span>':'')+
      '</span>'+
      '<span class="map-status-right'+(late?' is-late':'')+'">Atualizado '+basinEscape(basinDate(generated))+
      (generatedAge?' · '+basinEscape(generatedAge):'')+basinEscape(feedSource)+' · '+basinEscape(basinNextCycle(nextRaw))+'</span>';
  }
  async function basinLoadFeed(){
    if(BASIN_LOADING)return;
    BASIN_LOADING=true;
    try{
      let data=null;
      let source='';
      let lastError=null;
      for(const [name,baseUrl] of [['raw',BASIN_FEED_RAW_URL],['pages',BASIN_FEED_PAGES_URL]]){
        const controller=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),15000);
        try{
          const response=await fetch(baseUrl+'?v='+Date.now(),{cache:'no-store',signal:controller.signal});
          if(!response.ok)throw new Error('HTTP '+response.status);
          const candidate=await response.json();
          if(!candidate||!Array.isArray(candidate.stations)||!candidate.stations.length||!Number.isFinite(Date.parse(candidate.generated_at_utc)))throw new Error('snapshot inválido');
          // Raw e Pages podem ter caches em instantes diferentes. Use o
          // snapshot mais novo, sem trocar uma leitura recente por outra velha.
          if(!data||Date.parse(candidate.generated_at_utc)>Date.parse(data.generated_at_utc)){
            data=candidate;
            source=name;
          }
          // O feed completo é grande: evite baixar a cópia do Pages quando
          // Raw já entregou uma rodada recente. Consulte-a se Raw atrasar.
          if(name==='raw'&&Date.now()-Date.parse(candidate.generated_at_utc)<8*60*1000)break;
        }catch(error){lastError=error;}
        finally{clearTimeout(timeout);}
      }
      if(!data)throw lastError||new Error('feed indisponível');
      if(BASIN_FEED&&Date.parse(data.generated_at_utc)<Date.parse(BASIN_FEED.generated_at_utc)){
        basinUpdateStatus();
        return;
      }
      if(BASIN_FEED&&data.generated_at_utc===BASIN_FEED.generated_at_utc){
        BASIN_FEED_SOURCE=source;
        basinUpdateStatus();
        return;
      }
      const selectedId=BASIN_SELECTED&&basinStationId(BASIN_SELECTED);
      const firstLoad=!BASIN_FEED;
      BASIN_FEED=data;
      BASIN_FEED_SOURCE=source;
      BASIN_STATIONS=data.stations;
      basinUpdateStatus();
      const target=BASIN_STATIONS.find(st=>basinStationId(st)===selectedId)||BASIN_STATIONS.find(st=>st.code==='86472600')||BASIN_STATIONS.find(st=>st.level&&st.level.state==='available')||BASIN_STATIONS[0];
      BASIN_SELECTED=target||null;
      basinRenderStationList();
      basinRenderMarkers(firstLoad);
      basinRefreshSelection();
      basinRenderDetail(target);
    }catch(error){
      basinUpdateStatus();
      if(!BASIN_FEED){
        basinRenderStationList();
        const status=basinById('map-status');
        if(status)status.innerHTML='<span><strong>Feed da bacia indisponível neste carregamento</strong> · lista estática de contingência preservada.</span><span class="map-status-right">Detalhes: '+basinEscape(error.message)+'</span>';
      }
    }finally{
      BASIN_LOADING=false;
    }
  }
  (function initBasinStationMap(){
    const search=basinById('station-search');
    if(search)search.addEventListener('input',()=>{
      BASIN_QUERY=search.value||'';
      basinRenderStationList();
      basinRenderMarkers();
    });
    document.querySelectorAll('#station-filters [data-filter]').forEach(button=>button.addEventListener('click',()=>{
      BASIN_FILTER=button.getAttribute('data-filter')||'all';
      document.querySelectorAll('#station-filters .station-filter').forEach(item=>{
        const selected=item===button;
        item.classList.toggle('on',selected);
        item.setAttribute('aria-pressed',selected?'true':'false');
      });
      basinRenderStationList();
      basinRenderMarkers();
    }));
    basinRenderStationList();
    basinInitMap();
    basinLoadFeed();
    setInterval(basinLoadFeed,5*60*1000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)basinLoadFeed();});
  })();

  /* ---------------- base auditável (séries ponto a ponto) ---------------- */
  const WB_RAW='https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fprevine-taquari-antas%2FPrevine-Taquari-Antas---Redes-Neurais-cientifico%2Fraw%2Fmain%2F';
  const wbHref=u=>u? (u.startsWith('http')?u:WB_RAW+u) : '';
  const AUDIT_URL='assets/data/auditaveis_series.json';
  const NOVOS_URL='assets/data/novos_series.json';
  let NOVOS=null, NOVOS_LOADING=null;
  function loadNovos(){
    if(NOVOS) return Promise.resolve();
    if(!NOVOS_LOADING) NOVOS_LOADING=fetch(NOVOS_URL).then(r=>r.ok?r.json():{}).then(d=>{NOVOS=d;}).catch(()=>{NOVOS={};});
    return NOVOS_LOADING;
  }
  let AUDIT=null, AUDIT_ERR=null, AUDIT_LOADING=null, AUDIT_IDX=null;
  function loadAudit(){
    if(AUDIT||AUDIT_ERR) return Promise.resolve();
    if(!AUDIT_LOADING){
      AUDIT_LOADING = fetch(AUDIT_URL).then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
        .then(d=>{
          AUDIT=d; AUDIT_IDX=new Map();
          (d.models||[]).forEach(m=>{
            const ks=new Set([m.id,m.name].concat(m.matchKeys||[]));
            ks.forEach(k=>{ if(k) AUDIT_IDX.set(String(k).toUpperCase(), m); });
          });
        })
        .catch(e=>{ AUDIT_ERR=e; });
    }
    return AUDIT_LOADING;
  }
  setTimeout(loadAudit, 1200);
  function auditFor(m){
    if(!AUDIT_IDX) return null;
    const cands=[m.modelo, m.combo_id, m.modelo.replace(/^.*?_(?=\d)/,'')];
    for(const c of cands){ const hit=AUDIT_IDX.get(String(c).toUpperCase()); if(hit) return hit; }
    return null;
  }
  /* The active 4h PRO model has its own audited input schema. */
  const LIVE_PRO_4H_MODEL='V01_R00_BASELINE_nh52_nit10_cic100000';
  const LIVE_PRO_4H_INPUT_LABELS=[
    'Santa Tereza - nivel atual (D0h)',
    'Santa Tereza - D-1h', 'Santa Tereza - D-2h', 'Santa Tereza - D-4h',
    'Santa Tereza - aceleracao A-1h', 'Santa Tereza - aceleracao A-4h',
    'Santa Tereza - aceleracao A-12h',
    'Linha Jose Julio - nivel atual', 'Linha Jose Julio - D-1h',
    'Linha Jose Julio - D-2h', 'Linha Jose Julio - D-4h',
    'Linha Jose Julio - aceleracao A-2h', 'Linha Jose Julio - aceleracao A-8h',
    'Linha Jose Julio - aceleracao A-16h',
    '86125500 - nivel atual', '86125500 - D-2h', '86125500 - D-6h', '86125500 - D-10h', '86125500 - D-14h',
    '86298000 - nivel atual', '86298000 - D-2h', '86298000 - D-6h', '86298000 - D-10h',
    '86298000 - aceleracao A-2h', '86298000 - aceleracao A-8h',
    '86298000 - aceleracao A-16h'
  ];
  const MODEL_INPUT_LABELS={ [LIVE_PRO_4H_MODEL]:LIVE_PRO_4H_INPUT_LABELS };
  const labelsForModel=m=>MODEL_INPUT_LABELS[m.modelo]||m.input_labels||null;
  /* ctx faz o modal/tabela funcionar para qualquer cidade - Santa Tereza e o padrao */
  const DEFAULT_CTX = {
    pool: MODELS,
    inputsList: PAYLOAD.inputs,
    ready: m => (AUDIT||AUDIT_ERR) && (!m.novo || NOVOS),
    load: m => Promise.all([loadAudit(), m.novo?loadNovos():Promise.resolve()]),
    hasError: () => !!AUDIT_ERR,
    auditCount: 377,
    getAudit: m => { let au=auditFor(m); if(!au && m.novo && NOVOS && NOVOS[m.modelo]) au=NOVOS[m.modelo]; return au; },
    dlAudit: (m,btn) => {
      if(m.wb_url){ window.open(wbHref(m.wb_url),'_blank'); return; }
      btn.textContent='…';
      loadAudit().then(()=>{
        const au=auditFor(m);
        const u=(au&&au.workbookUrl)||m.wb_url;
        if(u){ btn.textContent='⬇ xlsx'; window.open(wbHref(u),'_blank'); }
        else { btn.textContent='indisponível'; }
      });
    }
  };
  const MESES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  function fmtEventoData(value){
    if(!value) return '';
    const m=String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  }
  function evLabel(ev){
    const ini=fmtEventoData(ev.start), fim=fmtEventoData(ev.end);
    const periodo=ini && fim ? ini+' a '+fim : ini;
    return 'Evento '+ev.evento+(periodo?' · '+periodo:'');
  }
  function obsRnaScatter(rows, color, label){
    const cleanRows=(rows||[])
      .map(p=>[Number(p[0]),Number(p[1])])
      .filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
    const wrap=document.createElement('div'); wrap.className='facet';
    if(!cleanRows.length){
      const empty=document.createElement('div');
      empty.className='m-load';
      empty.textContent='Sem pontos para dispersão neste recorte.';
      return empty;
    }
    const head=document.createElement('div'); head.className='f-head';
    const d=document.createElement('span'); d.className='hdot'; d.style.background=color;
    head.append(d, document.createTextNode(label+' · '+cleanRows.length+' pontos'));
    const W=310,H=290,padL=44,padR=10,padT=10,padB=36;
    const vals=cleanRows.flatMap(p=>[p[0],p[1]]);
    const lo=Math.floor(Math.min(...vals)/50)*50, hi=Math.ceil(Math.max(...vals)/50)*50||50;
    const x=v=>padL+(W-padL-padR)*((v-lo)/(hi-lo||1));
    const y=v=>padT+(H-padT-padB)*(1-(v-lo)/(hi-lo||1));
    const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'Dispersão observado × RNA — '+label});
    const step=niceStep(hi-lo);
    for(let t=Math.ceil(lo/step)*step;t<=hi;t+=step){
      el('line',{x1:x(t),x2:x(t),y1:padT,y2:H-padB,class:'gridline'},svg);
      el('line',{x1:padL,x2:W-padR,y1:y(t),y2:y(t),class:'gridline'},svg);
      txt(el('text',{x:x(t),y:H-padB+14,'text-anchor':'middle',class:'axis-t'},svg),nf.format(t));
      txt(el('text',{x:padL-5,y:y(t)+4,'text-anchor':'end',class:'axis-t'},svg),nf.format(t));
    }
    el('line',{x1:x(lo),y1:y(lo),x2:x(hi),y2:y(hi),stroke:'var(--baseline)','stroke-width':1.5,'stroke-dasharray':'none'},svg);
    cleanRows.forEach(p=>{
      el('circle',{cx:x(p[0]),cy:y(p[1]),r:3,fill:color,opacity:.55},svg);
    });
    txt(el('text',{x:(padL+W-padR)/2,y:H-3,'text-anchor':'middle',class:'axis-t'},svg),'observado (cm) → · linha = acerto perfeito');
    const yl=txt(el('text',{x:0,y:0,'text-anchor':'middle',class:'axis-t'},svg),'RNA (cm) →');
    yl.setAttribute('transform',`translate(11 ${(padT+H-padB)/2}) rotate(-90)`);
    wrap.append(head,svg); return wrap;
  }
  const AUDIT_HOUR_MS=60*60*1000;
  function parseAuditTime(value){
    const m=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if(!m) return NaN;
    return Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5]);
  }
  function auditTimeline(rows){
    const items=(rows||[]).map((row,index)=>({row,index,ms:parseAuditTime(row&&row[0])}));
    const timed=items.length>0 && items.every(item=>Number.isFinite(item.ms));
    if(!timed) return {rows:items.map(item=>item.row),times:[],timed:false,spanHours:null,missingHours:null,duplicateTimes:0};
    items.sort((a,b)=>a.ms-b.ms || a.index-b.index);
    const times=items.map(item=>item.ms);
    const uniqueTimes=new Set(times).size;
    const spanHours=Math.max(1,Math.round((times[times.length-1]-times[0])/AUDIT_HOUR_MS)+1);
    return {
      rows:items.map(item=>item.row), times, timed:true, spanHours,
      missingHours:Math.max(0,spanHours-uniqueTimes),
      duplicateTimes:Math.max(0,times.length-uniqueTimes)
    };
  }
  function shortAuditTime(ms){
    const d=new Date(ms), p=v=>String(v).padStart(2,'0');
    return p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate())+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes());
  }
  function eventCoverageText(rows){
    const tl=auditTimeline(rows), n=tl.rows.length;
    let out=n+' '+(n===1?'ponto válido':'pontos válidos');
    if(tl.timed){
      out+=' em '+tl.spanHours+' '+(tl.spanHours===1?'hora':'horas');
      if(tl.missingHours) out+=' · '+tl.missingHours+' '+(tl.missingHours===1?'horário sem ponto':'horários sem ponto')+' · lacunas não conectadas';
      if(tl.duplicateTimes) out+=' · '+tl.duplicateTimes+' '+(tl.duplicateTimes===1?'horário duplicado':'horários duplicados');
    }
    return out;
  }
  function eventLine(sourceRows, cols, colors, labels, yLabel, zero){
    const timeline=auditTimeline(sourceRows), rows=timeline.rows, times=timeline.times;
    const wrap=document.createElement('div'); wrap.className='facet';
    const W=460,H=270,padL=52,padR=12,padT=10,padB=40;
    const vals=rows.flatMap(r=>cols.map(c=>r[c])).filter(v=>typeof v==='number');
    if(!vals.length){ const d=document.createElement('div'); d.className='m-load'; d.textContent='Sem dados neste evento.'; return d; }
    let lo=Math.min(...vals), hi=Math.max(...vals);
    const span=Math.max(1,hi-lo); lo=lo-span*0.06; hi=hi+span*0.06;
    if(zero){ lo=Math.min(lo,0); hi=Math.max(hi,0); }
    const x=i=>{
      if(!timeline.timed) return padL+(W-padL-padR)*(i/Math.max(1,rows.length-1));
      return padL+(W-padL-padR)*((times[i]-times[0])/Math.max(1,times[times.length-1]-times[0]));
    };
    const xTime=ms=>padL+(W-padL-padR)*((ms-times[0])/Math.max(1,times[times.length-1]-times[0]));
    const y=v=>padT+(H-padT-padB)*(1-(v-lo)/(hi-lo||1));
    const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':yLabel});
    const step=niceStep(hi-lo);
    for(let t=Math.ceil(lo/step)*step;t<=hi;t+=step){
      el('line',{x1:padL,x2:W-padR,y1:y(t),y2:y(t),class:t===0?'baseline':'gridline'},svg);
      txt(el('text',{x:padL-7,y:y(t)+4,'text-anchor':'end',class:'axis-t'},svg),nf.format(Math.round(t)));
    }
    if(timeline.timed){
      [times[0],(times[0]+times[times.length-1])/2,times[times.length-1]].filter((v,i,a)=>a.indexOf(v)===i).forEach(ms=>{
        txt(el('text',{x:xTime(ms),y:H-padB+15,'text-anchor':'middle',class:'axis-t'},svg),shortAuditTime(ms));
      });
    }else{
      [0,Math.floor((rows.length-1)/2),rows.length-1].filter((v,i,a)=>a.indexOf(v)===i).forEach(i=>{
        txt(el('text',{x:x(i),y:H-padB+15,'text-anchor':'middle',class:'axis-t'},svg),String(rows[i][0]).slice(5,16));
      });
    }
    cols.forEach((c,ci)=>{
      const segments=[]; let segment=[];
      const flush=()=>{ if(segment.length){ segments.push(segment); segment=[]; } };
      rows.forEach((r,i)=>{
        const value=r[c];
        if(!Number.isFinite(value)){ flush(); return; }
        if(segment.length && timeline.timed && times[i]-times[i-1]>AUDIT_HOUR_MS*1.5) flush();
        segment.push([x(i),y(value)]);
      });
      flush();
      segments.forEach(pts=>{
        if(pts.length===1){
          el('circle',{cx:pts[0][0],cy:pts[0][1],r:2.2,fill:colors[ci]},svg);
          return;
        }
        el('path',{d:'M'+pts.map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join('L'),fill:'none',
          stroke:colors[ci],'stroke-width':2.2,'stroke-linejoin':'round','stroke-linecap':'round'},svg);
      });
    });
    txt(el('text',{x:14,y:padT+2,class:'axis-t'},svg),yLabel);
    const leg=document.createElement('div'); leg.className='legend'; leg.style.justifyContent='center';
    labels.forEach((l,i)=>{
      const li=document.createElement('span'); li.className='li';
      const sw=document.createElement('span'); sw.style.cssText='width:14px;height:3px;border-radius:2px;background:'+colors[i];
      li.append(sw, document.createTextNode(l)); leg.appendChild(li);
    });
    wrap.append(svg,leg); return wrap;
  }

  /* ---------------- model detail modal ---------------- */
  const modal=document.getElementById('modal');
  let lastFocus=null;
  function closeModal(){ modal.hidden=true; document.body.style.overflow=''; if(lastFocus) lastFocus.focus(); }
  document.getElementById('m-close').addEventListener('click',closeModal);
  document.getElementById('m-backdrop').addEventListener('click',closeModal);
  window.addEventListener('keydown',ev=>{ if(ev.key==='Escape'&&!modal.hidden) closeModal(); });

  function statTile(label,value){
    const s=document.createElement('div'); s.className='m-stat';
    const v=document.createElement('div'); v.className='v'; v.textContent=value;
    const l=document.createElement('div'); l.className='l'; l.textContent=label;
    s.append(v,l); return s;
  }
  function persProfileSvg(m){
    const rows=[['Geral',m.PERS_geral],['Treino',m.PERS_treino],['Validação',m.PERS_validacao],['Teste',m.PERS_teste]];
    const W=380,rowH=40,padL=78,padR=52,padT=6,padB=26,H=padT+rows.length*rowH+padB;
    const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'Persistência por recorte'});
    const lo=-1,hi=1;
    const x=v=>padL+(W-padL-padR)*((Math.max(lo,Math.min(hi,v))-lo)/(hi-lo));
    [-1,-0.5,0,0.5,1].forEach(t=>{
      el('line',{x1:x(t),x2:x(t),y1:padT,y2:H-padB,class:t===0?'baseline':'gridline'},svg);
      txt(el('text',{x:x(t),y:H-padB+15,'text-anchor':'middle',class:'axis-t'},svg),fmt1(t));
    });
    rows.forEach(([lab,v],i)=>{
      const yC=padT+i*rowH+rowH/2;
      txt(el('text',{x:padL-8,y:yC+4,'text-anchor':'end',class:'lab-t'},svg),lab);
      if(v==null) { txt(el('text',{x:x(0)+6,y:yC+4,class:'axis-t'},svg),'—'); return; }
      const neg=v<0, x0=x(0), x1=x(v);
      const bar=el('rect',{x:Math.min(x0,x1),y:yC-9,width:Math.max(Math.abs(x1-x0),1.5),height:18,
        fill:neg?'var(--off)':HCOLOR[m.horizonte],rx:4,class:neg?'anim-xr':'anim-x'},svg);
      bar.style.animationDelay=(i*0.06)+'s';
      const clampNote=(v<lo)?' (fora da escala)':'';
      const tx=neg?Math.min(x0,x1)-5:Math.max(x0,x1)+5;
      txt(el('text',{x:tx,y:yC+4,'text-anchor':neg?'end':'start',class:'val-t'},svg),fmt(v)+clampNote);
    });
    return svg;
  }
  function errSvg(m){
    const groups=[['Geral',m.MAE_geral_cm,m.E95_geral_cm],['Validação',m.MAE_validacao_cm,m.E95_validacao_cm],['Teste',m.MAE_teste_cm,m.E95_teste_cm]];
    const W=380,H=230,padL=50,padR=8,padT=18,padB=30;
    const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'Erro em centímetros por recorte'});
    const vals=groups.flatMap(g=>[g[1],g[2]]).filter(v=>v!=null);
    const maxV=Math.max(...vals,1)*1.18;
    const y=v=>padT+(H-padT-padB)*(1-v/maxV);
    const tk=niceStep(maxV);
    for(let t=tk;t<=maxV;t+=tk){
      el('line',{x1:padL,x2:W-padR,y1:y(t),y2:y(t),class:'gridline'},svg);
      txt(el('text',{x:padL-7,y:y(t)+4,'text-anchor':'end',class:'axis-t'},svg),nf.format(Math.round(t)));
    }
    el('line',{x1:padL,x2:W-padR,y1:y(0),y2:y(0),class:'baseline'},svg);
    txt(el('text',{x:12,y:padT-6,class:'axis-t'},svg),'cm');
    const band=(W-padL-padR)/groups.length, bw=Math.min(22,band*0.28);
    groups.forEach((g,i)=>{
      const xC=padL+band*i+band/2;
      [[g[1],'var(--err-mae)',-1],[g[2],'var(--err-e95)',1]].forEach(([v,color,side],si)=>{
        if(v==null) return;
        const bx=xC+side*(bw/2+1)-bw/2;
        const bar=el('rect',{x:bx,y:y(v),width:bw,height:Math.max(y(0)-y(v),1),fill:color,rx:3,class:'anim-y'},svg);
        bar.style.animationDelay=(i*0.08+si*0.04)+'s';
        txt(el('text',{x:bx+bw/2,y:y(v)-5,'text-anchor':'middle',class:'val-t',style:'font-size:10.5px'},svg),fmt1(v));
        const gl=g[0], lbl=si===0?'MAE':'E95';
        const hit=el('rect',{x:bx-2,y:padT,width:bw+4,height:H-padT-padB,fill:'transparent'},svg);
        hoverable(hit,ev=>showTipRows(gl,[[lbl,fmt1(v)+' cm']],ev));
      });
      txt(el('text',{x:xC,y:H-padB+17,'text-anchor':'middle',class:'lab-t'},svg),g[0]);
    });
    return svg;
  }
  function openModal(m, ctx){
    ctx = ctx || DEFAULT_CTX;
    lastFocus=document.activeElement;
    const body=document.getElementById('m-body'); body.replaceChildren();
    const head=document.createElement('div'); head.className='m-head';
    const nm=document.createElement('div'); nm.className='m-name';
    const key=document.createElement('span'); key.className='hdot'; key.style.background=HCOLOR[m.horizonte]; key.style.width='10px'; key.style.height='10px';
    nm.append(key, document.createTextNode(m.modelo));
    head.appendChild(nm);
    const pills=document.createElement('div'); pills.className='m-pills';
    const pieces=[FAMLABEL(m.familia), 'horizonte '+m.horizonte, m.tipo.toUpperCase()];
    if(m.rotacao) pieces.push('rotação '+m.rotacao);
    if(m.evento_teste) pieces.push('evento teste '+m.evento_teste);
    if(m.eventos_validacao) pieces.push('eventos validação '+m.eventos_validacao);
    pieces.forEach(p=>{
      const s=document.createElement('span'); s.className='m-pill'; s.textContent=p; pills.appendChild(s);
    });
    head.appendChild(pills);
    body.appendChild(head);

    const grid=document.createElement('div'); grid.className='m-grid';
    const b1=document.createElement('div'); b1.className='m-block';
    const h1=document.createElement('h4'); h1.textContent='Persistência por recorte'; b1.appendChild(h1);
    b1.appendChild(persProfileSvg(m));
    const b2=document.createElement('div'); b2.className='m-block';
    const h2=document.createElement('h4'); h2.textContent='Erro em centímetros'; b2.appendChild(h2);
    const leg=document.createElement('div'); leg.className='legend';
    [['MAE (erro médio)','var(--err-mae)'],['E95 (pior 5%)','var(--err-e95)']].forEach(([l,c])=>{
      const li=document.createElement('span'); li.className='li';
      const sw=document.createElement('span'); sw.className='sw'; sw.style.background=c;
      li.append(sw, document.createTextNode(l)); leg.appendChild(li);
    });
    b2.appendChild(leg);
    b2.appendChild(errSvg(m));
    grid.append(b1,b2);
    body.appendChild(grid);

    const b3=document.createElement('div'); b3.className='m-block'; b3.style.marginTop='18px';
    const h3=document.createElement('h4'); h3.textContent='Arquitetura, treino e qualidade'; b3.appendChild(h3);
    const stats=document.createElement('div'); stats.className='m-stats';
    const nfn = v => v==null ? '—' : nf.format(v);
    [['Score de equilíbrio',fmt(m.score_equilibrio)],
     ['Neurônios',nfn(m.neuronios)],['Inputs',nfn(m.n_inputs)],
     ['Ciclos',nfn(m.ciclos)],['nit',nfn(m.nit)],['J (custo final)',m.J!=null?nf.format(m.J):'—'],
     ['N treino',nfn(m.N_treino)],['N validação',nfn(m.N_validacao)],['N teste',nfn(m.N_teste)],
     ['NASH validação',fmt(m.NASH_validacao_csv)],['NASH teste',fmt(m.NASH_teste_csv)],
     ['Correlação teste',fmt(m.correlacao_teste_csv)]].forEach(([l,v])=>stats.appendChild(statTile(l,v)));
    b3.appendChild(stats);
    body.appendChild(b3);

    const pool=ctx.pool;
    const rankOf=k=>1+pool.filter(x=>x!==m&&(x[k]??-1e9)>(m[k]??-1e9)).length;
    const rl=document.createElement('p'); rl.className='m-rankline';
    rl.textContent='Posição entre os '+pool.length+' modelos da varredura: '+
      'nº '+rankOf('PERS_geral')+' em PERS geral · nº '+rankOf('PERS_validacao')+' em validação · '+
      'nº '+rankOf('PERS_teste')+' em teste · nº '+rankOf('score_equilibrio')+' em equilíbrio'+
      (m.fim?' · treino concluído em '+m.fim.replace('T',' '):'');
    body.appendChild(rl);

    const b6=document.createElement('div'); b6.className='m-block'; b6.style.marginTop='18px';
    const modelLabels=labelsForModel(m);
    const h6=document.createElement('h4'); h6.textContent='Inputs deste modelo ('+m.inputs.length+')'; b6.appendChild(h6);
    if(modelLabels){
      const sourceNote=document.createElement('div'); sourceNote.className='st-hint';
      sourceNote.textContent='Esquema conferido na fonte ativa V01.csv e no montador ao vivo; os rotulos abaixo sao os sinais realmente usados pela RNA.';
      b6.appendChild(sourceNote);
    }
    const il=document.createElement('div'); il.className='m-inputs';
    m.inputs.forEach((i,k)=>{ const sp=document.createElement('span'); sp.className='m-input'; sp.textContent=(modelLabels&&modelLabels[k])||ctx.inputsList[i]||('input '+(k+1)); il.appendChild(sp); });
    b6.appendChild(il); body.appendChild(b6);

    const auditBox=document.createElement('div'); auditBox.id='m-audit'; body.appendChild(auditBox);
    renderAuditBlock(m, auditBox, ctx);

    modal.hidden=false; document.body.style.overflow='hidden';
    document.getElementById('m-close').focus();
  }

  function fileRow(label, value, href){
    const d=document.createElement('div');
    if(href){ const a=document.createElement('a'); a.href=href; a.textContent=label; a.setAttribute('download',''); d.appendChild(a); }
    else { const b=document.createElement('strong'); b.textContent=label+': '; d.append(b, document.createTextNode(value)); }
    return d;
  }
  function renderAuditBlock(m, box, ctx){
    ctx = ctx || DEFAULT_CTX;
    box.replaceChildren();
    const hue=HCOLOR[m.horizonte];
    if(!ctx.ready(m)){
      const ld=document.createElement('div'); ld.className='m-load';
      ld.textContent='Carregando as séries auditáveis deste modelo…';
      box.appendChild(ld);
      ctx.load(m).then(()=>{ if(!modal.hidden && box.isConnected) renderAuditBlock(m, box, ctx); });
      return;
    }
    const files=document.createElement('div'); files.className='m-block'; files.style.marginTop='18px';
    const hf=document.createElement('h4'); hf.textContent='Arquivos de rastreio'; files.appendChild(hf);
    const fl=document.createElement('div'); fl.className='m-files';
    let au=ctx.getAudit(m);
    const wbUrl = (au && au.workbookUrl) || m.wb_url;
    if(wbUrl) fl.appendChild(fileRow('⬇ Baixar planilha auditável (.xlsx)', '', wbHref(wbUrl)));
    if(m.arquivo_auditavel) fl.appendChild(fileRow('Planilha auditável', m.arquivo_auditavel));
    if(m.mat_url){
      const mb=Math.round(((m.mat && m.mat.size)||0)/1048576*10)/10;
      fl.appendChild(fileRow('⬇ Baixar modelo treinado (.mat'+(mb?', '+mb+' MB':'')+')', '', wbHref(m.mat_url)));
    }
    if(m.arquivo_mat) fl.appendChild(fileRow('Modelo treinado (.mat) — caminho original', m.arquivo_mat));
    files.appendChild(fl);

    const _mat = m.mat || (au && au.mat);
    if(_mat){
      const mb=document.createElement('div'); mb.className='m-block'; mb.style.marginTop='18px';
      const hm=document.createElement('h4'); hm.textContent='Informações do MATLAB (.mat)'; mb.appendChild(hm);
      const grid=document.createElement('div'); grid.className='m-stats';
      const mt=_mat;
      const items=[
        ['Neurônios ocultos (nh)', mt.nh!=null?nf.format(mt.nh):'—'],
        ['Inicializações (nit)', mt.nit!=null?nf.format(mt.nit):'—'],
        ['Ciclos de treino', mt.cic!=null?nf.format(mt.cic):'—'],
        ['Custo final J', mt.J!=null?nf.format(mt.J):'—'],
        ['NASH (teste)', fmt(mt.NASH)],
        ['NASH (validação)', fmt(mt.NASH_VAL)],
        ['PERS (teste)', fmt(mt.PERS)],
        ['E95 (cm)', mt.e95!=null?fmt1(mt.e95):'—'],
        ['Erro médio abs. (cm)', mt.emed!=null?fmt1(mt.emed):'—'],
        ['Taxa de aprendizado (Prc)', mt.Prc!=null?String(mt.Prc).replace('.',','):'—'],
        ['Momentum', mt.Mom!=null?String(mt.Mom).replace('.',','):'—'],
        ['Pesos da camada oculta', mt.wh?mt.wh[0]+' × '+mt.wh[1]:'—']
      ];
      items.forEach(([l,v])=>grid.appendChild(statTile(l,v)));
      mb.appendChild(grid);
      const note=document.createElement('p'); note.className='m-note';
      note.textContent='Extraído do arquivo .mat ('+(mt.size?Math.round(mt.size/1048576*10)/10+' MB':'')+
        (mt.mod?', gravado em '+mt.mod.replace('T',' '):'')+
        '). Ativação: sigmóide logística na camada oculta, linear na saída. Métricas do MATLAB calculadas nos recortes da própria rodada.';
      mb.appendChild(note);
      if(mt.vars && mt.vars.length){
        const det=document.createElement('details'); det.className='m-det'; det.open=true;
        const sum=document.createElement('summary');
        sum.textContent='Workspace do MATLAB — todas as '+mt.vars.length+' variáveis do .mat';
        det.appendChild(sum);
        const wrap=document.createElement('div'); wrap.className='det-wrap';
        const tb=document.createElement('table');
        const thr=document.createElement('tr');
        ['Variável','O que é','Dimensões','Valor'].forEach(t=>{const th=document.createElement('th'); th.textContent=t; thr.appendChild(th);});
        tb.appendChild(thr);
        const valMap=new Map((mt.all||[]).map(([n,v])=>[n,v]));
        mt.vars.forEach(([nm,cl,sh])=>{
          const tr=document.createElement('tr');
          const t1=document.createElement('td'); t1.textContent=nm;
          const t2=document.createElement('td'); t2.textContent=MATDESC[nm]||'';
          const t3=document.createElement('td'); t3.textContent=(sh||'')+(cl?' ('+cl+')':'');
          const t4=document.createElement('td');
          t4.textContent = valMap.has(nm) ? valMap.get(nm) : 'valores completos no arquivo .mat';
          if(!valMap.has(nm)) t4.style.color='var(--muted)';
          tr.append(t1,t2,t3,t4); tb.appendChild(tr);
        });
        (mt.all||[]).forEach(([nm,v])=>{
          if(mt.vars.some(x=>x[0]===nm)) return;
          const tr=document.createElement('tr');
          const t1=document.createElement('td'); t1.textContent=nm;
          const t2=document.createElement('td'); t2.textContent=MATDESC[nm]||'';
          const t3=document.createElement('td'); t3.textContent='';
          const t4=document.createElement('td'); t4.textContent=v;
          tr.append(t1,t2,t3,t4); tb.appendChild(tr);
        });
        wrap.appendChild(tb); det.appendChild(wrap); mb.appendChild(det);
      }
      box.appendChild(mb);
    }

    if(m.site_audit_note){
      const siteNote=document.createElement('p'); siteNote.className='m-note';
      siteNote.textContent=m.site_audit_note; box.appendChild(siteNote);
    }
    if(ctx.hasError()){
      const nd=document.createElement('div'); nd.className='m-load';
      nd.textContent='As dispersões e os eventos ponto a ponto ficam disponíveis no site publicado (a base auditável é carregada do servidor).';
      box.append(nd, files); return;
    }
    if(!au){
      const nd=document.createElement('div'); nd.className='m-load';
      nd.textContent='Planilha auditável deste modelo ainda não localizada na base de séries'+(ctx.auditCount?' ('+ctx.auditCount+' disponíveis)':'')+'.';
      box.append(nd, files); return;
    }

    const bsc=document.createElement('div'); bsc.className='m-block'; bsc.style.marginTop='18px';
    const hsc=document.createElement('h4'); hsc.textContent='Dispersão observado × RNA'; bsc.appendChild(hsc);
    const row=document.createElement('div'); row.className='chart-row';
    const sv=(au.scatterBySet&&au.scatterBySet['1'])||[];
    const st=(au.scatterBySet&&au.scatterBySet['2'])||[];
    if(sv.length) row.appendChild(obsRnaScatter(sv, hue, 'Validação'));
    if(st.length) row.appendChild(obsRnaScatter(st, SOFT[m.horizonte]||hue, 'Teste'));
    if(!sv.length&&!st.length){ const d=document.createElement('div'); d.className='m-load'; d.textContent='Sem pontos de validação/teste na planilha auditável.'; row.appendChild(d); }
    bsc.appendChild(row); box.appendChild(bsc);

    const evs=(au.events||[]).filter(e=>au.series&&au.series[e.key]);
    if(evs.length){
      const bev=document.createElement('div'); bev.className='m-block'; bev.style.marginTop='18px';
      const hev=document.createElement('h4'); hev.textContent='Eventos deste modelo — hidrograma e dispersão'; bev.appendChild(hev);
      const chips=document.createElement('div'); chips.className='ev-chips';
      const chartsRow=document.createElement('div'); chartsRow.className='chart-row';
      const meta=document.createElement('div'); meta.className='m-note';
      function selectEv(ev, chip){
        chips.querySelectorAll('.ev-chip').forEach(c=>c.setAttribute('aria-pressed', c===chip?'true':'false'));
        chartsRow.replaceChildren();
        const rows=au.series[ev.key];
        chartsRow.appendChild(eventLine(rows,[1,2],['var(--ink-2)',hue],['Observado','RNA'],'nível (cm)',false));
        const eventScatter=(rows||[]).map(r=>[r[1],r[2]]);
        chartsRow.appendChild(obsRnaScatter(eventScatter,hue,'Dispersão do evento'));
        meta.textContent=evLabel(ev)+' · conjunto: '+ev.conjunto+' · '+eventCoverageText(rows)+' · pico observado '+nf.format(Math.round(ev.obsPeak))+' cm (RNA '+nf.format(Math.round(ev.rnaPeak))+' cm) · subida observada '+nf.format(Math.round(ev.riseObs))+' cm (RNA '+nf.format(Math.round(ev.riseRna))+' cm)';
      }
      evs.forEach((ev,i)=>{
        const ch=document.createElement('button'); ch.className='ev-chip';
        ch.setAttribute('aria-pressed','false');
        ch.append(document.createTextNode(evLabel(ev)+' '));
        const ss=document.createElement('span'); ss.className='ev-set'; ss.textContent='· '+ev.conjunto;
        ch.appendChild(ss);
        ch.addEventListener('click',()=>selectEv(ev,ch));
        chips.appendChild(ch);
      });
      bev.append(chips, chartsRow, meta);
      box.appendChild(bev);
      const pref=evs.findIndex(e=>e.conjunto==='Teste');
      selectEv(evs[pref>=0?pref:0], chips.children[pref>=0?pref:0]);
    }
    box.appendChild(files);
  }

  /* ---------------- legends ---------------- */
  function legend(rootId, items, round){
    const root=document.getElementById(rootId); root.replaceChildren();
    items.forEach(it=>{
      const li=document.createElement('span'); li.className='li';
      const sw=document.createElement('span'); sw.className='sw'+(round?' round':''); sw.style.background=it.color;
      li.append(sw, document.createTextNode(it.label)); root.appendChild(li);
    });
  }
  legend('leg-inputs', [{label:'25% melhores do recorte',color:'var(--accent)'},{label:'todos do recorte',color:'var(--off)'}], true);
  const HLEG = HORIZONS.map(h=>({label:h,color:HCOLOR[h]}));
  legend('leg-strip', HLEG, true);

  /* ---------------- chart: inputs most used (dumbbell) ---------------- */
  function renderInputs(rows){
    const box=document.getElementById('ch-inputs'); box.replaceChildren();
    if(rows.length<8){ empty(box); return; }
    const nTop=Math.max(8, Math.ceil(rows.length/4));
    rows=rows.filter(m=>m.inputs && m.inputs.length);
    if(rows.length<8){ empty(box); return; }
    const best=[...rows].sort((a,b)=>b.score_equilibrio-a.score_equilibrio).slice(0,nTop);
    const cntB=new Map(), cntA=new Map();
    rows.forEach(m=>m.inputs.forEach(i=>cntA.set(i,(cntA.get(i)||0)+1)));
    best.forEach(m=>m.inputs.forEach(i=>cntB.set(i,(cntB.get(i)||0)+1)));
    const items=[...cntB.entries()]
      .map(([i,c])=>({i, pb:c/best.length*100, pa:(cntA.get(i)||0)/rows.length*100, cb:c, ca:cntA.get(i)||0}))
      .sort((a,b)=>b.pb-a.pb || (b.pb-b.pa)-(a.pb-a.pa)).slice(0,10);
    if(!items.length){ empty(box); return; }
    const W=Math.max(box.clientWidth||520,360), rowH=34;
    const padL=Math.min(250,W*0.44), padR=18, padT=6, padB=30;
    const H=padT+items.length*rowH+padB;
    const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'Inputs mais usados pelos melhores modelos'});
    const x=v=>padL+(W-padL-padR)*(v/100);
    [0,25,50,75,100].forEach(t=>{
      el('line',{x1:x(t),x2:x(t),y1:padT,y2:H-padB,class:t===0?'baseline':'gridline'},svg);
      txt(el('text',{x:x(t),y:H-padB+16,'text-anchor':'middle',class:'axis-t'},svg),t+'%');
    });
    items.forEach((it,idx)=>{
      const yC=padT+idx*rowH+rowH/2;
      const name=PAYLOAD.inputs[it.i];
      const short=name.length>34?name.slice(0,33)+'…':name;
      const t=txt(el('text',{x:padL-8,y:yC+4,'text-anchor':'end',class:'lab-t',style:'font-size:11px'},svg),short);
      el('line',{x1:x(Math.min(it.pa,it.pb)),x2:x(Math.max(it.pa,it.pb)),y1:yC,y2:yC,stroke:'var(--baseline)','stroke-width':2},svg);
      el('circle',{cx:x(it.pa),cy:yC,r:5,fill:'var(--off)',stroke:'var(--surface)','stroke-width':2},svg);
      el('circle',{cx:x(it.pb),cy:yC,r:6,fill:'var(--accent)',stroke:'var(--surface)','stroke-width':2},svg);
      const hit=el('rect',{x:0,y:yC-rowH/2,width:W,height:rowH,fill:'transparent'},svg);
      hoverable(hit,ev=>showTipRows(name,[
        ['Entre os '+best.length+' melhores', Math.round(it.pb)+'% ('+it.cb+' modelos)'],
        ['Entre todos do recorte', Math.round(it.pa)+'% ('+it.ca+' de '+rows.length+')']],ev));
    });
    box.appendChild(svg);
  }

  /* ---------------- chart: PERS strip by family ---------------- */
  function renderStrip(rows){
    const box=document.getElementById('ch-strip'); box.replaceChildren();
    const fams=FAMS.filter(f=>rows.some(m=>m.familia===f));
    if(!fams.length){ empty(box); return; }
    const W=Math.max(box.clientWidth||520,360), rowH=40, padL=76, padR=16, padT=6, padB=30;
    const H=padT+fams.length*rowH+padB;
    const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'Distribuição de persistência geral por família'});
    const lo=-0.6, hi=0.9;
    const x=v=>padL+(W-padL-padR)*((Math.max(lo,Math.min(hi,v))-lo)/(hi-lo));
    for(let t=-0.5;t<=0.9001;t+=0.25){
      const tt=Math.round(t*100)/100;
      el('line',{x1:x(tt),x2:x(tt),y1:padT,y2:H-padB,class:tt===0?'baseline':'gridline'},svg);
      txt(el('text',{x:x(tt),y:H-padB+16,'text-anchor':'middle',class:'axis-t'},svg),fmt2(tt));
    }
    txt(el('text',{x:(padL+W-padR)/2,y:H-2,'text-anchor':'middle',class:'axis-t'},svg),'PERS geral (0 = igual à previsão ingênua)');
    fams.forEach((f,i)=>{
      const yC=padT+i*rowH+rowH/2;
      txt(el('text',{x:padL-8,y:yC+4,'text-anchor':'end',class:'lab-t'},svg),FAMLABEL(f));
      const sub=rows.filter(m=>m.familia===f && m.PERS_geral!=null);
      // deterministic jitter so dots don't fuse
      sub.forEach((m,j)=>{
        const jit=((j*7919)%13-6)*1.3;
        const c=el('circle',{cx:x(m.PERS_geral),cy:yC+jit,r:4.5,fill:HCOLOR[m.horizonte],
          stroke:'var(--surface)','stroke-width':2,opacity:.92},svg);
        const hit=el('circle',{cx:x(m.PERS_geral),cy:yC+jit,r:11,fill:'transparent'},svg);
        hit.style.cursor='pointer';
        hoverable(hit,ev=>showTipModel(m,ev));
        hit.addEventListener('click',()=>{hideTip();openModal(m);});
      });
      const med=median(sub.map(m=>m.PERS_geral));
      el('line',{x1:x(med),x2:x(med),y1:yC-14,y2:yC+14,stroke:'var(--ink)','stroke-width':2.5},svg);
      const hitM=el('rect',{x:x(med)-6,y:yC-14,width:12,height:28,fill:'transparent'},svg);
      hoverable(hitM,ev=>showTipRows(FAMLABEL(f),[['Mediana PERS geral',fmt(med)],['Modelos no recorte',nf.format(sub.length)]],ev));
    });
    box.appendChild(svg);
  }

  /* ---------------- chart: scatter val × teste (facetas por horizonte) ---------------- */
  const SOFT = {'2h':'var(--s-2h-soft)','8h':'var(--s-8h-soft)','12h':'var(--s-12h-soft)'};
  const MCOLOR = m => m.tipo==='alt' ? HCOLOR[m.horizonte] : (SOFT[m.horizonte]||HCOLOR[m.horizonte]);
  function renderScatter(rows){
    const box=document.getElementById('ch-scatter'); box.replaceChildren();
    const hs=HORIZONS.filter(h=>rows.some(m=>m.horizonte===h));
    if(!hs.length){ empty(box); return; }
    hs.forEach(h=>{
      const sub=rows.filter(m=>m.horizonte===h && m.PERS_teste!=null && m.PERS_validacao!=null);
      const facet=document.createElement('div'); facet.className='facet';
      const head=document.createElement('div'); head.className='f-head';
      const d=document.createElement('span'); d.className='hdot'; d.style.background=HCOLOR[h];
      head.append(d, document.createTextNode(h+' · '+sub.length+' modelos'));
      const W=300,H=280,padL=38,padR=8,padT=8,padB=34;
      const lo=-1.05,hi=1.0;
      const cl=v=>Math.max(lo,Math.min(hi,v));
      const x=v=>padL+(W-padL-padR)*((cl(v)-lo)/(hi-lo));
      const y=v=>padT+(H-padT-padB)*(1-(cl(v)-lo)/(hi-lo));
      const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'Equilíbrio validação × teste — '+h});
      [-1,0,1].forEach(t=>{
        el('line',{x1:x(t),x2:x(t),y1:padT,y2:H-padB,class:t===0?'baseline':'gridline'},svg);
        el('line',{x1:padL,x2:W-padR,y1:y(t),y2:y(t),class:t===0?'baseline':'gridline'},svg);
        txt(el('text',{x:x(t),y:H-padB+14,'text-anchor':'middle',class:'axis-t'},svg),fmt1(t));
        txt(el('text',{x:padL-6,y:y(t)+4,'text-anchor':'end',class:'axis-t'},svg),fmt1(t));
      });
      el('rect',{x:x(0.5),y:y(1),width:x(1)-x(0.5),height:y(0.5)-y(1),class:'zone'},svg);
      txt(el('text',{x:(padL+W-padR)/2,y:H-4,'text-anchor':'middle',class:'axis-t'},svg),'teste →');
      let clamped=0;
      sub.forEach(m=>{
        if(m.PERS_teste<lo||m.PERS_validacao<lo) clamped++;
        el('circle',{cx:x(m.PERS_teste),cy:y(m.PERS_validacao),r:4,fill:MCOLOR(m),
          stroke:'var(--surface)','stroke-width':1.5,opacity:.92},svg);
        const hit=el('circle',{cx:x(m.PERS_teste),cy:y(m.PERS_validacao),r:10,fill:'transparent'},svg);
        hit.style.cursor='pointer';
        hoverable(hit,ev=>showTipModel(m,ev));
        hit.addEventListener('click',()=>{hideTip();openModal(m);});
      });
      if(clamped) txt(el('text',{x:padL+4,y:padT+12,class:'axis-t'},svg),clamped+' fora da escala');
      facet.append(head,svg); box.appendChild(facet);
    });
  }
  /* ---------------- chart: MAE por família (ALT × CONV) ---------------- */
  function renderMae(rows){
    const box=document.getElementById('ch-mae'); box.replaceChildren();
    const hs=HORIZONS.filter(h=>rows.some(m=>m.horizonte===h));
    if(!hs.length){ empty(box); return; }
    const groups=hs.map(h=>({h,
      alt: rows.filter(m=>m.horizonte===h&&m.tipo==='alt'&&m.MAE_teste_cm!=null),
      conv: rows.filter(m=>m.horizonte===h&&m.tipo==='conv'&&m.MAE_teste_cm!=null)}));
    const W=Math.max(box.clientWidth||520,360), H=300, padL=56, padR=14, padT=16, padB=52;
    const svg=el('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'MAE mediano no teste por família'});
    const meds=[];
    groups.forEach(g=>{
      if(g.alt.length) meds.push({h:g.h,t:'ALT',v:median(g.alt.map(m=>m.MAE_teste_cm)),n:g.alt.length});
      if(g.conv.length) meds.push({h:g.h,t:'CONV',v:median(g.conv.map(m=>m.MAE_teste_cm)),n:g.conv.length});
    });
    if(!meds.length){ empty(box); return; }
    const maxV=Math.max(...meds.map(m=>m.v))*1.18;
    const yTick=niceStep(maxV);
    const y=v=>padT+(H-padT-padB)*(1-v/maxV);
    for(let t=yTick;t<=maxV;t+=yTick){
      el('line',{x1:padL,x2:W-padR,y1:y(t),y2:y(t),class:'gridline'},svg);
      txt(el('text',{x:padL-8,y:y(t)+4,'text-anchor':'end',class:'axis-t'},svg),nf.format(t));
    }
    el('line',{x1:padL,x2:W-padR,y1:y(0),y2:y(0),class:'baseline'},svg);
    txt(el('text',{x:14,y:padT-2,class:'axis-t'},svg),'cm');
    const band=(W-padL-padR)/groups.length, bw=Math.min(26,band*0.24);
    groups.forEach((g,gi)=>{
      const xC=padL+band*gi+band/2;
      [['alt',-1],['conv',1]].forEach(([t,side])=>{
        const arr=g[t]; if(!arr.length) return;
        const v=median(arr.map(m=>m.MAE_teste_cm));
        const bx=xC+side*(bw/2+2)-bw/2;
        const fill=t==='alt'?HCOLOR[g.h]:(SOFT[g.h]||HCOLOR[g.h]);
        el('rect',{x:bx,y:y(v),width:bw,height:Math.max(y(0)-y(v),1),fill,rx:4},svg);
        el('rect',{x:bx,y:y(0)-Math.min(5,y(0)-y(v)),width:bw,height:Math.min(5,y(0)-y(v)),fill},svg);
        txt(el('text',{x:bx+bw/2,y:y(v)-6,'text-anchor':'middle',class:'val-t'},svg),fmt1(v));
        txt(el('text',{x:bx+bw/2,y:H-padB+15,'text-anchor':'middle',class:'axis-t'},svg),t.toUpperCase());
        const hh=g.h, nn=arr.length, tt=t.toUpperCase();
        const hit=el('rect',{x:bx-2,y:padT,width:bw+4,height:H-padT-padB,fill:'transparent'},svg);
        hoverable(hit,ev=>showTipRows(hh+' '+tt,[['MAE teste (mediana)',fmt1(v)+' cm'],['Modelos',nf.format(nn)]],ev));
      });
      txt(el('text',{x:xC,y:H-padB+32,'text-anchor':'middle',class:'lab-t'},svg),g.h);
    });
    box.appendChild(svg);
  }

  /* ---------------- table ---------------- */
  const COLS=[
    {k:'modelo', label:'Modelo', cls:'model'},
    {k:'familia', label:'Família'},
    {k:'PERS_geral', label:'PERS geral', num:true, f:fmt},
    {k:'PERS_validacao', label:'PERS val.', num:true, f:fmt},
    {k:'PERS_teste', label:'PERS teste', num:true, f:fmt},
    {k:'score_equilibrio', label:'Equilíbrio', num:true, f:fmt},
    {k:'MAE_teste_cm', label:'MAE teste (cm)', num:true, f:fmt1},
    {k:'E95_teste_cm', label:'E95 teste (cm)', num:true, f:fmt1},
    {k:'neuronios', label:'Neur.', num:true, f:v=>nf.format(v)},
    {k:'n_inputs', label:'Inputs', num:true, f:v=>nf.format(v)},
    {k:'_dl', label:'Arquivos', sort:false}
  ];
  (function buildHead(){
    const tr=document.getElementById('thead-row');
    COLS.forEach(c=>{
      const th=document.createElement('th');
      if(c.sort===false){ th.textContent=c.label; tr.appendChild(th); return; }
      th.className='sortable'+(c.num?' num':''); th.tabIndex=0;
      th.setAttribute('role','columnheader');
      const s=document.createElement('span'); s.textContent=c.label; th.appendChild(s);
      const a=document.createElement('span'); a.className='arr'; th.appendChild(a);
      const act=()=>{ if(state.sortKey===c.k) state.sortDir*=-1; else {state.sortKey=c.k; state.sortDir=c.num?-1:1;} renderTable(); };
      th.addEventListener('click',act);
      th.addEventListener('keydown',ev=>{ if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();act();} });
      tr.appendChild(th);
    });
  })();

  function renderTable(){
    const rows=filtered().filter(m=>{
      if(!state.search) return true;
      const q=state.search.toLowerCase();
      return (m.modelo+' '+m.familia+' '+m.rotacao+' '+m.combo_id).toLowerCase().includes(q);
    });
    const k=state.sortKey, dir=state.sortDir;
    rows.sort((a,b)=>{
      const va=a[k], vb=b[k];
      if(va==null&&vb==null) return 0; if(va==null) return 1; if(vb==null) return -1;
      return (typeof va==='number' ? va-vb : String(va).localeCompare(String(vb)))*dir;
    });
    // header arrows
    document.querySelectorAll('#thead-row th').forEach((th,i)=>{
      const arr=th.querySelector('.arr'); if(!arr) return;
      arr.textContent = COLS[i].k===k ? (dir>0?'▲':'▼') : '';
      th.setAttribute('aria-sort', COLS[i].k===k ? (dir>0?'ascending':'descending') : 'none');
    });
    const tb=document.getElementById('tbody'); tb.replaceChildren();
    const frag=document.createDocumentFragment();
    rows.forEach(m=>{
      const tr=document.createElement('tr');
      tr.className='clickable'; tr.tabIndex=0;
      tr.addEventListener('click',()=>openModal(m));
      tr.addEventListener('keydown',ev=>{ if(ev.key==='Enter'){ev.preventDefault();openModal(m);} });
      COLS.forEach(c=>{
        const td=document.createElement('td');
        if(c.num) td.className='num';
        if(c.k==='_dl'){
          if(m.novo && !m.wb_url){ td.appendChild(document.createTextNode('—')); tr.appendChild(td); return; }
          const btn=document.createElement('button'); btn.className='dl-btn'; btn.type='button';
          btn.textContent='⬇ xlsx'; btn.title='Baixar planilha auditável';
          btn.addEventListener('click',ev=>{
            ev.stopPropagation();
            if(m.wb_url){ window.open(wbHref(m.wb_url),'_blank'); return; }
            btn.textContent='…';
            loadAudit().then(()=>{
              const au=auditFor(m);
              const u=(au&&au.workbookUrl)||m.wb_url;
              if(u){ btn.textContent='⬇ xlsx'; window.open(wbHref(u),'_blank'); }
              else { btn.textContent='indisponível'; }
            });
          });
          td.appendChild(btn);
        } else if(c.k==='modelo'){
          td.className='model'; td.title=m.modelo; td.textContent=m.modelo;
          if(m.novo){ const tg=document.createElement('span'); tg.className='novo-tag'; tg.textContent='jul'; td.appendChild(tg); }
        } else if(c.k==='familia'){
          const d=document.createElement('span'); d.className='hdot'; d.style.background=HCOLOR[m.horizonte];
          td.append(d, document.createTextNode(FAMLABEL(m.familia)));
        } else {
          const v=m[c.k];
          td.textContent=c.f?c.f(v):v;
          if((c.k.startsWith('PERS')||c.k==='score_equilibrio') && typeof v==='number' && v<0) td.classList.add('neg');
        }
        tr.appendChild(td);
      });
      frag.appendChild(tr);
    });
    tb.appendChild(frag);
    document.getElementById('tcount').textContent =
      nf.format(rows.length)+' de '+nf.format(MODELS.length)+' modelos';
  }

  /* ---------------- shared ---------------- */
  function empty(box){
    const d=document.createElement('div'); d.className='empty';
    d.textContent='Nenhum modelo no recorte atual — ajuste os filtros.';
    box.appendChild(d);
  }
  function median(arr){
    const s=[...arr].sort((a,b)=>a-b), n=s.length;
    return n%2 ? s[(n-1)/2] : (s[n/2-1]+s[n/2])/2;
  }
  function niceStep(max){
    const raw=max/4, pow=Math.pow(10,Math.floor(Math.log10(raw)));
    for(const m of [1,2,2.5,5,10]) if(raw<=m*pow) return m*pow;
    return 10*pow;
  }

  function renderCharts(){
    const rows=filtered();
    document.getElementById('fcount').textContent =
      nf.format(rows.length)+' de '+nf.format(MODELS.length)+' modelos no recorte';
    renderInputs(rows); renderStrip(rows); renderScatter(rows); renderMae(rows);
    renderTable();
  }

  /* ---------------- filter wiring ---------------- */
  document.querySelectorAll('.fgroup').forEach(g=>{
    const key=g.dataset.filter;
    g.querySelectorAll('.chip').forEach(ch=>{
      ch.addEventListener('click',()=>{
        state[key]=ch.dataset.v;
        g.querySelectorAll('.chip').forEach(c=>c.setAttribute('aria-pressed', c===ch ? 'true':'false'));
        renderCharts();
      });
      if(!ch.hasAttribute('aria-pressed')) ch.setAttribute('aria-pressed','false');
    });
  });
  let searchT;
  document.getElementById('search').addEventListener('input',ev=>{
    clearTimeout(searchT);
    searchT=setTimeout(()=>{ state.search=ev.target.value.trim(); renderTable(); },140);
  });
  let resizeT;
  window.addEventListener('resize',()=>{ clearTimeout(resizeT); resizeT=setTimeout(renderCharts,150); });

  renderCharts();

  /* ---------------- exportado p/ os painéis de outras cidades (mesmo motor) ---------------- */
  window.PREVINE_SHARED = {
    el, txt, fmt, fmt1, fmt2, nf, HCOLOR, SOFT, FAMLABEL, FAMFULL, niceStep, median, empty,
    hoverable, showTipRows, showTipModel, hideTip,
    statTile, persProfileSvg, errSvg, obsRnaScatter, eventLine, fileRow, MATDESC, wbHref,
    openModal, registrarModelosCidade, registrarHorizontesCidade, registrarAbordagensCidade
  };
})();
