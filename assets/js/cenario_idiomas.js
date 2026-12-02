/* Idiomas do fluxo principal do cenário municipal (os três passos, os avisos e o resultado).
   A página é escrita em português; aqui cada frase tem a versão em inglês e em espanhol.
   As opções avançadas estão na lista AVANCADO. tests/test_cenario_idiomas.cjs. */
(function (raiz) {
  "use strict";
  const IDIOMAS = ["pt", "en", "es"];
  // [frase em português (expressão regular, frase inteira), inglês, espanhol]; $1, $2… repetem os números
  const N = "([\\d.,]+)";
  // Opções avançadas: frases inteiras, sem números variáveis (o texto é comparado literalmente)
  const AVANCADO = [
    [
      "Importar meu MDT / modelo de elevação (GeoTIFF)",
      "Import my DTM / elevation model (GeoTIFF)",
      "Importar mi MDT / modelo de elevación (GeoTIFF)",
    ],
    [
      "Mapa para configuração do cenário municipal",
      "Map for setting up the municipal scenario",
      "Mapa para configurar el escenario municipal",
    ],
    [
      "Depois de calcular, dá para ajustar qualquer etapa aqui e tocar em “Calcular cenário e rotas” no fim.",
      "After calculating, you can adjust any step here and tap “Calculate scenario and routes” at the end.",
      "Después de calcular, puede ajustar cualquier etapa aquí y tocar “Calcular escenario y rutas” al final.",
    ],
    [
      "Começar um município novo",
      "Start a new municipality",
      "Empezar un municipio nuevo",
    ],
    [
      "1 · Município, área e terreno",
      "1 · Municipality, area and terrain",
      "1 · Municipio, área y terreno",
    ],
    [
      "Município / identificação do cenário",
      "Municipality / scenario name",
      "Municipio / identificación del escenario",
    ],
    [
      "Importar área de interesse (GeoJSON ou Shapefile ZIP)",
      "Import area of interest (GeoJSON or Shapefile ZIP)",
      "Importar área de interés (GeoJSON o Shapefile ZIP)",
    ],
    [
      "A poligonal define o recorte do terreno e a área do planejamento. Arquivos vetoriais de área: até 25 MB; este limite não se aplica ao MDT.",
      "The polygon defines the terrain clip and the planning area. Vector area files: up to 25 MB; this limit does not apply to the DTM.",
      "El polígono define el recorte del terreno y el área de planificación. Archivos vectoriales de área: hasta 25 MB; este límite no se aplica al MDT.",
    ],
    ["Desenhar área", "Draw area", "Dibujar área"],
    ["Baixar poligonal", "Download polygon", "Descargar polígono"],
    [
      "Terreno (modelo de elevação, MDT)",
      "Terrain (elevation model, DTM)",
      "Terreno (modelo de elevación, MDT)",
    ],
    [
      "Opcional: só é preciso para gerar a mancha pelo terreno (etapa 5), e a página busca sozinha quando precisa. Para baixar um modelo ou ler somente o recorte de um arquivo grande, desenhe ou importe a área de interesse primeiro.",
      "Optional: only needed to generate the flood area from the terrain (step 5), and the page fetches it on its own when needed. To download a model or read only the clip of a large file, draw or import the area of interest first.",
      "Opcional: solo se necesita para generar la mancha desde el terreno (etapa 5), y la página lo busca sola cuando hace falta. Para descargar un modelo o leer solo el recorte de un archivo grande, dibuje o importe primero el área de interés.",
    ],
    [
      "GeoTIFF sem limite fixo de 25 MB ou 100 MB. Leitura por partes, com recorte pela área selecionada e uso de versões reduzidas quando disponíveis. O tamanho suportado depende da memória do navegador e da organização do arquivo. Use EPSG:4326 e alturas em metros.",
      "GeoTIFF with no fixed 25 MB or 100 MB limit. Read in parts, clipped to the selected area, using reduced versions when available. The supported size depends on the browser's memory and on how the file is organized. Use EPSG:4326 and heights in meters.",
      "GeoTIFF sin límite fijo de 25 MB o 100 MB. Lectura por partes, con recorte por el área seleccionada y uso de versiones reducidas cuando existen. El tamaño admitido depende de la memoria del navegador y de la organización del archivo. Use EPSG:4326 y alturas en metros.",
    ],
    [
      "O relevo é carregado direto na página, sem baixar nem importar arquivo. Vem de bases abertas que cobrem o mundo (cerca de 30 m por ponto); se o município tem um MDT melhor, importe acima. Ao gerar a mancha na etapa 5, o relevo também é buscado sozinho.",
      "The terrain is loaded straight into the page, with no file to download or import. It comes from open data covering the world (about 30 m per point); if the municipality has a better DTM, import it above. When generating the flood area in step 5, the terrain is also fetched on its own.",
      "El relieve se carga directamente en la página, sin descargar ni importar archivos. Viene de bases abiertas que cubren el mundo (unos 30 m por punto); si el municipio tiene un MDT mejor, impórtelo arriba. Al generar la mancha en la etapa 5, el relieve también se busca solo.",
    ],
    [
      "2 · Mapas do município (ruas, edificações, mancha)",
      "2 · Municipal maps (streets, buildings, flood area)",
      "2 · Mapas del municipio (calles, edificaciones, mancha)",
    ],
    [
      "Baixar ruas e edificações do OpenStreetMap",
      "Download streets and buildings from OpenStreetMap",
      "Descargar calles y edificaciones de OpenStreetMap",
    ],
    [
      "Funciona em qualquer lugar do mundo, para a área de interesse da etapa 1 (até 20 km²). O OpenStreetMap é feito por voluntários: pode faltar rua ou casa; confira no mapa. Se o município tem bases próprias, importe abaixo; elas substituem as baixadas.",
      "Works anywhere in the world, for the area of interest from step 1 (up to 20 km²). OpenStreetMap is made by volunteers: streets or houses may be missing; check on the map. If the municipality has its own data, import it below; it replaces the downloaded data.",
      "Funciona en cualquier lugar del mundo, para el área de interés de la etapa 1 (hasta 20 km²). OpenStreetMap lo hacen voluntarios: pueden faltar calles o casas; revise en el mapa. Si el municipio tiene bases propias, impórtelas abajo; reemplazan las descargadas.",
    ],
    [
      "Ou importar os seus arquivos",
      "Or import your own files",
      "O importar sus propios archivos",
    ],
    ["Camada a importar", "Layer to import", "Capa a importar"],
    ["Área de interesse", "Area of interest", "Área de interés"],
    ["Vias", "Streets", "Vías"],
    ["Edificações", "Buildings", "Edificaciones"],
    ["Mancha de inundação", "Flood area", "Mancha de inundación"],
    [
      "Áreas elegíveis para destinos",
      "Eligible areas for destinations",
      "Áreas elegibles para destinos",
    ],
    [
      "Pontos de encontro e abrigos",
      "Meeting points and shelters",
      "Puntos de encuentro y refugios",
    ],
    ["Bloqueios", "Blockages", "Bloqueos"],
    [
      "Arquivo GeoJSON ou Shapefile ZIP",
      "GeoJSON or Shapefile ZIP file",
      "Archivo GeoJSON o Shapefile ZIP",
    ],
    [
      "O ZIP deve incluir .shp, .shx, .dbf e .prj. Cada importação substitui apenas a camada selecionada. Coordenadas internas em WGS84. Limite para estas camadas vetoriais: 25 MB. Esse limite não se aplica ao GeoTIFF do MDT, importado na etapa 1.",
      "The ZIP must include .shp, .shx, .dbf and .prj. Each import replaces only the selected layer. Coordinates are handled in WGS84. Limit for these vector layers: 25 MB. This limit does not apply to the DTM GeoTIFF, imported in step 1.",
      "El ZIP debe incluir .shp, .shx, .dbf y .prj. Cada importación reemplaza solo la capa seleccionada. Coordenadas internas en WGS84. Límite para estas capas vectoriales: 25 MB. Ese límite no se aplica al GeoTIFF del MDT, importado en la etapa 1.",
    ],
    [
      "Fonte / identificação da base",
      "Source / data identification",
      "Fuente / identificación de la base",
    ],
    [
      "Tipos de vias utilizados",
      "Street types used",
      "Tipos de vías utilizados",
    ],
    [
      "Classes highway separadas por vírgula",
      "Highway classes separated by commas",
      "Clases highway separadas por comas",
    ],
    [
      "Usa acesso a pé; exclui foot=no e access=no. Pontes e túneis em níveis distintos não são conectados nos cruzamentos. A rede é refeita ao calcular. Para ligar níveis diferentes em acessos de pontes, forneça identificadores de nó compartilhados na base (node_ids ou osm_node_ids no GeoJSON). Só a coincidência de coordenadas não confirma uma ligação entre níveis.",
      "Uses walking access; excludes foot=no and access=no. Bridges and tunnels on different levels are not connected at crossings. The network is rebuilt when calculating. To connect different levels at bridge approaches, provide shared node identifiers in the data (node_ids or osm_node_ids in the GeoJSON). Matching coordinates alone do not confirm a connection between levels.",
      "Usa acceso a pie; excluye foot=no y access=no. Puentes y túneles en niveles distintos no se conectan en los cruces. La red se rehace al calcular. Para unir niveles distintos en accesos de puentes, proporcione identificadores de nodo compartidos en la base (node_ids u osm_node_ids en el GeoJSON). La sola coincidencia de coordenadas no confirma una unión entre niveles.",
    ],
    [
      "3 · Tempo e população",
      "3 · Time and population",
      "3 · Tiempo y población",
    ],
    ["Velocidade (m/s)", "Speed (m/s)", "Velocidad (m/s)"],
    [
      "Pessoas por edificação sem cadastro populacional",
      "People per building without population records",
      "Personas por edificación sin registro de población",
    ],
    [
      "Tempo de deslocamento na rede, com velocidade constante. Não estima quando a água chega nem ajusta a velocidade à declividade. O cadastro pode informar pessoas/population/ocupantes por edificação.",
      "Travel time along the network, at constant speed. It does not estimate when the water arrives or adjust speed to the slope. The records may give pessoas/population/ocupantes per building.",
      "Tiempo de desplazamiento por la red, a velocidad constante. No estima cuándo llega el agua ni ajusta la velocidad a la pendiente. El registro puede informar pessoas/population/ocupantes por edificación.",
    ],
    [
      "Considerar todas as edificações da área de interesse",
      "Include all buildings in the area of interest",
      "Considerar todas las edificaciones del área de interés",
    ],
    [
      "4 · Bloqueios e desenhos no mapa",
      "4 · Blockages and drawings on the map",
      "4 · Bloqueos y dibujos en el mapa",
    ],
    ["(opcional)", "(optional)", "(opcional)"],
    [
      "Ruas fechadas, pontos e áreas desenhados à mão",
      "Closed streets, points and areas drawn by hand",
      "Calles cerradas, puntos y áreas dibujados a mano",
    ],
    ["Desenhar no mapa", "Draw on the map", "Dibujar en el mapa"],
    ["Bloqueio por linha", "Line blockage", "Bloqueo por línea"],
    ["Área obstruída", "Obstructed area", "Área obstruida"],
    [
      "Bloqueio pontual (raio de 15 m)",
      "Point blockage (15 m radius)",
      "Bloqueo puntual (radio de 15 m)",
    ],
    ["Destino", "Destination", "Destino"],
    ["Área elegível", "Eligible area", "Área elegible"],
    ["Iniciar desenho", "Start drawing", "Empezar a dibujar"],
    [
      "Remover todos os bloqueios",
      "Remove all blockages",
      "Quitar todos los bloqueos",
    ],
    [
      "Edite ou exclua os desenhos pelas ferramentas no mapa. Alterações invalidam os resultados anteriores.",
      "Edit or delete drawings with the map tools. Changes invalidate previous results.",
      "Edite o elimine los dibujos con las herramientas del mapa. Los cambios invalidan los resultados anteriores.",
    ],
    ["5 · Mancha de inundação", "5 · Flood area", "5 · Mancha de inundación"],
    [
      "Importe a mancha na etapa 2 ou desenhe na etapa 4. Se não houver nenhuma, baixe o relevo na etapa 1 e gere uma mancha aproximada aqui embaixo.",
      "Import the flood area in step 2 or draw it in step 4. If there is none, get the terrain in step 1 and generate an approximate flood area below.",
      "Importe la mancha en la etapa 2 o dibújela en la etapa 4. Si no hay ninguna, obtenga el relieve en la etapa 1 y genere una mancha aproximada aquí abajo.",
    ],
    ["Natureza da mancha", "Type of flood area", "Naturaleza de la mancha"],
    ["Histórica observada", "Observed (historical)", "Histórica observada"],
    ["Modelada / simulada", "Modeled / simulated", "Modelada / simulada"],
    ["HAND experimental", "Experimental HAND", "HAND experimental"],
    ["Evento / referência", "Event / reference", "Evento / referencia"],
    [
      "Afastamento mínimo dos destinos (m)",
      "Minimum distance of destinations from the flood (m)",
      "Distancia mínima de los destinos (m)",
    ],
    [
      "Excluir também as vias já inundadas",
      "Also exclude streets already flooded",
      "Excluir también las vías ya inundadas",
    ],
    [
      "Sem essa opção, o cenário representa deslocamento antes da inundação: as vias na mancha permanecem disponíveis. Bloqueios manuais sempre são excluídos. Uma mancha histórica não é o limite de uma cheia futura.",
      "Without this option, the scenario represents moving before the flood: streets in the flood area stay available. Manual blockages are always excluded. A historical flood area is not the limit of a future flood.",
      "Sin esta opción, el escenario representa el desplazamiento antes de la inundación: las vías en la mancha siguen disponibles. Los bloqueos manuales siempre se excluyen. Una mancha histórica no es el límite de una crecida futura.",
    ],
    [
      "Não tenho a mancha: gerar pelo terreno (HAND, experimental)",
      "I don't have a flood area: generate it from the terrain (HAND, experimental)",
      "No tengo la mancha: generarla desde el terreno (HAND, experimental)",
    ],
    [
      "A página busca o relevo e os rios mapeados (OpenStreetMap) da área e marca como inundado tudo o que fica até o nível escolhido acima do rio mais próximo. Como os rios vêm do mapa, não é preciso ter a bacia inteira para achar o rio. O que o terreno não diz é quanto o rio sobe: informe o nível com base na régua ou numa cheia conhecida.",
      "The page fetches the terrain and the mapped rivers (OpenStreetMap) of the area and marks as flooded everything up to the chosen level above the nearest river. Since the rivers come from the map, the whole basin is not needed to find the river. What the terrain does not tell is how much the river rises: enter the level from the river gauge or a known flood.",
      "La página busca el relieve y los ríos mapeados (OpenStreetMap) del área y marca como inundado todo lo que queda hasta el nivel elegido sobre el río más cercano. Como los ríos vienen del mapa, no hace falta tener toda la cuenca para encontrar el río. Lo que el terreno no dice es cuánto sube el río: indique el nivel según la regla o una crecida conocida.",
    ],
    [
      "Córregos sem nome no mapa: área mínima que drena para eles (km²)",
      "Streams not on the map: minimum area draining into them (km²)",
      "Arroyos que no están en el mapa: área mínima que drena hacia ellos (km²)",
    ],
    [
      "Quanto o rio sobe acima do nível normal (m)",
      "How much the river rises above its normal level (m)",
      "Cuánto sube el río sobre su nivel normal (m)",
    ],
    [
      "Gerar a mancha pelo terreno",
      "Generate the flood area from the terrain",
      "Generar la mancha desde el terreno",
    ],
    [
      "Modelo experimental (HAND, fluxo D8), na grade do próprio relevo (cerca de 15 a 30 m por ponto) sobre a área e uma margem em volta. Rio que não está no OpenStreetMap só aparece se a área que drena para ele estiver dentro do recorte. Não representa propagação, velocidade ou horário de chegada da cheia e não usa cotas de régua sem calibração.",
      "Experimental model (HAND, D8 flow), on the terrain's own grid (about 15 to 30 m per point) over the area and a margin around it. A river that is not in OpenStreetMap only appears if the area draining into it is inside the clip. It does not represent how the flood spreads, its speed or arrival time, and it does not use gauge levels without calibration.",
      "Modelo experimental (HAND, flujo D8), en la grilla del propio relieve (unos 15 a 30 m por punto) sobre el área y un margen alrededor. Un río que no está en OpenStreetMap solo aparece si el área que drena hacia él está dentro del recorte. No representa la propagación, la velocidad ni la hora de llegada de la crecida y no usa cotas de regla sin calibración.",
    ],
    [
      "6 · Pontos de encontro e capacidade",
      "6 · Meeting points and capacity",
      "6 · Puntos de encuentro y capacidad",
    ],
    [
      "Seleção dos destinos",
      "Choice of destinations",
      "Selección de los destinos",
    ],
    [
      "Destinos cadastrados + sugestões",
      "Registered destinations + suggestions",
      "Destinos registrados + sugerencias",
    ],
    [
      "Somente destinos cadastrados",
      "Registered destinations only",
      "Solo destinos registrados",
    ],
    ["Somente sugestões", "Suggestions only", "Solo sugerencias"],
    [
      "Clique em “Destino” na etapa 4 para cadastrar no mapa. Polígonos de abrigos importados recebem um ponto representativo para ligação à rede; revise o acesso real.",
      "Click “Destination” in step 4 to add one on the map. Imported shelter polygons get a representative point to connect to the network; check the real access.",
      "Haga clic en “Destino” en la etapa 4 para registrarlo en el mapa. Los polígonos de refugios importados reciben un punto representativo para conectarse a la red; revise el acceso real.",
    ],
    [
      "Exigir capacidade informada em todos os destinos",
      "Require a stated capacity for every destination",
      "Exigir capacidad informada en todos los destinos",
    ],
    [
      "Capacidades conhecidas sempre são respeitadas. Sem a exigência acima, destinos com capacidade desconhecida podem receber pessoas e ficam destacados como pendentes de validação. Sugestões automáticas não têm capacidade cadastrada. Grupos de uma edificação permanecem juntos.",
      "Known capacities are always respected. Without the requirement above, destinations with unknown capacity can receive people and are flagged as pending validation. Automatic suggestions have no registered capacity. People from one building stay together.",
      "Las capacidades conocidas siempre se respetan. Sin la exigencia anterior, los destinos con capacidad desconocida pueden recibir personas y quedan marcados como pendientes de validación. Las sugerencias automáticas no tienen capacidad registrada. Los grupos de una edificación permanecen juntos.",
    ],
    [
      "Calcular cenário e rotas",
      "Calculate scenario and routes",
      "Calcular escenario y rutas",
    ],
    [
      "7 · Salvar o cenário e baixar relatórios",
      "7 · Save the scenario and download reports",
      "7 · Guardar el escenario y descargar informes",
    ],
    [
      "Salvar este cenário (arquivo)",
      "Save this scenario (file)",
      "Guardar este escenario (archivo)",
    ],
    ["Reabrir cenário JSON", "Reopen scenario JSON", "Reabrir escenario JSON"],
    ["Baixar relatório CSV", "Download CSV report", "Descargar informe CSV"],
    [
      "Baixar rotas GeoJSON",
      "Download routes GeoJSON",
      "Descargar rutas GeoJSON",
    ],
    [
      "Os arquivos ficam no seu dispositivo. O cenário inclui bases, fontes, parâmetros e bloqueios; o terreno é salvo separadamente. Nenhum cadastro é enviado ao servidor.",
      "Files stay on your device. The scenario includes data, sources, parameters and blockages; the terrain is saved separately. No records are sent to the server.",
      "Los archivos quedan en su dispositivo. El escenario incluye bases, fuentes, parámetros y bloqueos; el terreno se guarda por separado. Ningún registro se envía al servidor.",
    ],
    [
      "Ex.: Município · cenário de planejamento",
      "E.g.: Municipality · planning scenario",
      "Ej.: Municipio · escenario de planificación",
    ],
    [
      "Órgão, levantamento e data",
      "Agency, survey and date",
      "Organismo, levantamiento y fecha",
    ],
    [
      "Data, nível de referência e fonte",
      "Date, reference level and source",
      "Fecha, nivel de referencia y fuente",
    ],
    ["Nome", "Name", "Nombre"],
    ["Tipo", "Type", "Tipo"],
    ["Capacidade (pessoas)", "Capacity (people)", "Capacidad (personas)"],
    ["Ocupação atual", "Current occupancy", "Ocupación actual"],
    ["Excluir destino", "Delete destination", "Eliminar destino"],
    ["Abrigo", "Shelter", "Refugio"],
    ["Desconhecida", "Unknown", "Desconocida"],
  ];
  const literal = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const FRASES = [
    // cabeçalho e passos
    [
      "PREVINE · APOIO À DECISÃO",
      "PREVINE · DECISION SUPPORT",
      "PREVINE · APOYO A LA DECISIÓN",
    ],
    [
      "Planejamento municipal de evacuação",
      "Municipal evacuation planning",
      "Planificación municipal de evacuación",
    ],
    [
      "Ver o estudo pronto de Santa Tereza",
      "See the finished Santa Tereza study",
      "Ver el estudio de Santa Tereza",
    ],
    ["Calcule em 3 passos", "Calculate in 3 steps", "Calcule en 3 pasos"],
    [
      "Para qualquer cidade do mundo. A página baixa o mapa das ruas e das casas, o relevo e os rios, e mostra quantas pessoas chegam a pé a um lugar seguro no tempo escolhido.",
      "For any city in the world. The page downloads the map of streets and houses, the terrain and the rivers, and shows how many people reach a safe place on foot within the chosen time.",
      "Para cualquier ciudad del mundo. La página descarga el mapa de calles y casas, el relieve y los ríos, y muestra cuántas personas llegan a pie a un lugar seguro en el tiempo elegido.",
    ],
    ["Onde fica\\?", "Where is it?", "¿Dónde queda?"],
    ["Procurar", "Search", "Buscar"],
    [
      "Qual parte da cidade\\?",
      "Which part of the city?",
      "¿Qué parte de la ciudad?",
    ],
    [
      "Aproxime o mapa até ver só a parte que inunda \\(o centro, um bairro perto do rio\\) e toque em “Usar esta parte do mapa”.",
      "Zoom the map until you see only the part that floods (downtown, a neighborhood by the river) and tap “Use this part of the map”.",
      "Acerque el mapa hasta ver solo la parte que se inunda (el centro, un barrio junto al río) y toque “Usar esta parte del mapa”.",
    ],
    [
      "Usar esta parte do mapa",
      "Use this part of the map",
      "Usar esta parte del mapa",
    ],
    [
      "Quanto o rio sobe e quanto tempo a pé\\?",
      "How much does the river rise, and how long on foot?",
      "¿Cuánto sube el río y cuánto tiempo a pie?",
    ],
    ["Rio sobe \\(m\\)", "River rises (m)", "El río sube (m)"],
    ["Tempo a pé \\(min\\)", "Time on foot (min)", "Tiempo a pie (min)"],
    [
      "O quanto o rio sobe vem da régua ou de uma cheia conhecida: a ferramenta não prevê a cheia.",
      "How much the river rises comes from the river gauge or a known flood: the tool does not forecast floods.",
      "Cuánto sube el río viene de la regla limnimétrica o de una crecida conocida: la herramienta no pronostica la crecida.",
    ],
    ["Calcular", "Calculate", "Calcular"],
    [
      "Comece pelo passo 1: escreva o nome da cidade e toque em Procurar.",
      "Start with step 1: type the city name and tap Search.",
      "Empiece por el paso 1: escriba el nombre de la ciudad y toque Buscar.",
    ],
    [
      "Ou veja um exemplo pronto:",
      "Or see a ready example:",
      "O vea un ejemplo listo:",
    ],
    [
      "Estudo técnico para planejar e comparar cenários, com bases abertas que podem ter falhas. Não é instrução de evacuação à população.",
      "Technical study to plan and compare scenarios, using open data that may have gaps. It is not an evacuation instruction for the public.",
      "Estudio técnico para planificar y comparar escenarios, con datos abiertos que pueden tener fallas. No es una instrucción de evacuación a la población.",
    ],
    ["Opções avançadas", "Advanced options", "Opciones avanzadas"],
    [
      "importar arquivos do município, relevo, bloqueios, pontos de encontro e capacidade, salvar e relatórios",
      "import municipal files, terrain, blockages, meeting points and capacity, save and reports",
      "importar archivos del municipio, relieve, bloqueos, puntos de encuentro y capacidad, guardar e informes",
    ],
    [
      "Nome da cidade, bairro ou endereço",
      "City, neighborhood or address",
      "Ciudad, barrio o dirección",
    ],
    [
      "Ex\\.: Lajeado, Brasil",
      "E.g.: Valencia, Spain",
      "Ej.: Valencia, España",
    ],
    // legenda do mapa
    ["inundação", "flooding", "inundación"],
    ["edificação", "building", "edificación"],
    [
      "chega a um ponto no tempo",
      "reaches a point in time",
      "llega a un punto a tiempo",
    ],
    ["não chega no tempo", "does not reach in time", "no llega a tiempo"],
    [
      "chega, mas a rota passa pela mancha",
      "reaches, but the route crosses the flood",
      "llega, pero la ruta cruza la mancha",
    ],
    ["ponto de encontro", "meeting point", "punto de encuentro"],
    ["bloqueio", "blockage", "bloqueo"],
    ["caminho", "route", "camino"],
    // busca e área
    [
      "Escreva o nome do lugar.",
      "Type the name of the place.",
      "Escriba el nombre del lugar.",
    ],
    ["Procurando “(.+)”…", "Searching for “$1”…", "Buscando “$1”…"],
    [
      "Lugar encontrado. Agora aproxime o mapa da parte que inunda e toque em “Usar esta parte do mapa”.",
      "Place found. Now zoom the map to the part that floods and tap “Use this part of the map”.",
      "Lugar encontrado. Ahora acerque el mapa a la parte que se inunda y toque “Usar esta parte del mapa”.",
    ],
    [
      "Nenhum lugar encontrado com esse nome. Tente incluir o estado ou o país.",
      "No place found with that name. Try adding the state or country.",
      "No se encontró ningún lugar con ese nombre. Pruebe agregando la provincia o el país.",
    ],
    [
      "A busca de lugares não respondeu. Tente de novo em instantes ou aproxime o mapa e desenhe a área.",
      "The place search did not respond. Try again in a moment.",
      "La búsqueda de lugares no respondió. Intente de nuevo en un momento.",
    ],
    ["Ver no mapa", "Show on map", "Ver en el mapa"],
    [
      "Usar o limite como área",
      "Use its boundary as the area",
      "Usar su límite como área",
    ],
    [
      "Primeiro escreva o nome da cidade no passo 1 e toque em Procurar.",
      "First type the city name in step 1 and tap Search.",
      "Primero escriba el nombre de la ciudad en el paso 1 y toque Buscar.",
    ],
    [
      "Área marcada: cerca de " + N + " km².",
      "Area marked: about $1 km².",
      "Área marcada: unos $1 km².",
    ],
    [
      "Área marcada \\(cerca de " +
        N +
        " km²\\). Agora informe quanto o rio sobe e toque em Calcular.",
      "Area marked (about $1 km²). Now enter how much the river rises and tap Calculate.",
      "Área marcada (unos $1 km²). Ahora indique cuánto sube el río y toque Calcular.",
    ],
    [
      "A área na tela é grande demais.",
      "The area on screen is too large.",
      "El área en pantalla es demasiado grande.",
    ],
    [
      "A área na tela tem cerca de " + N + " km².",
      "The area on screen is about $1 km².",
      "El área en pantalla tiene unos $1 km².",
    ],
    [
      "Aproxime o mapa até a parte que inunda \\(até " +
        N +
        " km²\\) e toque de novo.",
      "Zoom the map to the part that floods (up to $1 km²) and tap again.",
      "Acerque el mapa a la parte que se inunda (hasta $1 km²) y toque de nuevo.",
    ],
    [
      "Essa parte do mapa cruza a linha de data \\(longitude 180°\\). Arraste o mapa para um lado só dela e toque de novo.",
      "This part of the map crosses the date line (longitude 180°). Drag the map to one side of it and tap again.",
      "Esta parte del mapa cruza la línea de cambio de fecha (longitud 180°). Arrastre el mapa a un solo lado y toque de nuevo.",
    ],
    [
      "Informe quanto o rio sobe, em metros.",
      "Enter how much the river rises, in meters.",
      "Indique cuánto sube el río, en metros.",
    ],
    // download, relevo, rios
    [
      "Baixando ruas e edificações do OpenStreetMap…",
      "Downloading streets and buildings from OpenStreetMap…",
      "Descargando calles y edificaciones de OpenStreetMap…",
    ],
    [
      "Os servidores de consulta estão lentos. Baixando também do servidor oficial do OpenStreetMap…",
      "The query servers are slow. Also downloading from the official OpenStreetMap server…",
      "Los servidores de consulta están lentos. Descargando también del servidor oficial de OpenStreetMap…",
    ],
    [
      "Baixando do servidor oficial do OpenStreetMap: parte " +
        N +
        " de " +
        N +
        "…",
      "Downloading from the official OpenStreetMap server: part $1 of $2…",
      "Descargando del servidor oficial de OpenStreetMap: parte $1 de $2…",
    ],
    [
      "O mapa das ruas e das casas não chegou em 2 minutos. Tente uma área menor \\(aproxime mais o mapa\\) ou tente de novo em alguns minutos.",
      "The map of streets and houses did not arrive within 2 minutes. Try a smaller area (zoom in more) or try again in a few minutes.",
      "El mapa de calles y casas no llegó en 2 minutos. Pruebe un área más pequeña (acerque más el mapa) o intente de nuevo en unos minutos.",
    ],
    [
      "Baixado do OpenStreetMap: " + N + " ruas e " + N + " edificações.",
      "Downloaded from OpenStreetMap: $1 streets and $2 buildings.",
      "Descargado de OpenStreetMap: $1 calles y $2 edificaciones.",
    ],
    [
      "Falta a mancha de inundação \\(etapa 5\\).",
      "The flood area is still missing.",
      "Falta la mancha de inundación.",
    ],
    [
      "Essa área tem (ruas|edificações) demais para o cálculo \\((.+)\\). Aproxime o mapa da parte que inunda, toque em “Usar esta parte do mapa” e baixe de novo.",
      "This area has too many $1 for the calculation ($2). Zoom to the part that floods and tap “Use this part of the map” again.",
      "Esta área tiene demasiadas $1 para el cálculo ($2). Acerque el mapa a la parte que se inunda y toque “Usar esta parte del mapa” de nuevo.",
    ],
    [
      "Buscando o relevo da área…",
      "Fetching the terrain of the area…",
      "Buscando el relieve del área…",
    ],
    [
      "Buscando os rios mapeados da área…",
      "Fetching the mapped rivers of the area…",
      "Buscando los ríos mapeados del área…",
    ],
    [
      "Buscando os rios no servidor oficial do OpenStreetMap…",
      "Fetching rivers from the official OpenStreetMap server…",
      "Buscando los ríos en el servidor oficial de OpenStreetMap…",
    ],
    [
      "Buscando os rios no servidor oficial do OpenStreetMap: parte " +
        N +
        " de " +
        N +
        "…",
      "Fetching rivers from the official OpenStreetMap server: part $1 of $2…",
      "Buscando los ríos en el servidor oficial de OpenStreetMap: parte $1 de $2…",
    ],
    [
      "Condicionando terreno e calculando HAND experimental…",
      "Preparing the terrain and computing the flood area…",
      "Preparando el relieve y calculando la mancha…",
    ],
    [
      "Mancha gerada pelo terreno, a partir dos rios mapeados.",
      "Flood area generated from the terrain, starting from the mapped rivers.",
      "Mancha generada por el relieve, a partir de los ríos mapeados.",
    ],
    // a mensagem é traduzida frase a frase: cada frase numa entrada
    [
      "Mancha gerada pelo terreno\\.",
      "Flood area generated from the terrain.",
      "Mancha generada por el relieve.",
    ],
    [
      "Não foi possível ler os rios do OpenStreetMap: a drenagem saiu só do relevo dentro da área e pode falhar para rio que vem de fora\\.",
      "The OpenStreetMap rivers could not be read: drainage came only from the terrain inside the area and may miss a river coming from outside.",
      "No se pudieron leer los ríos de OpenStreetMap: el drenaje salió solo del relieve dentro del área y puede fallar para un río que viene de afuera.",
    ],
    [
      "Não há rio mapeado no OpenStreetMap nesta área: a drenagem saiu só do relevo e pode falhar para rio que vem de fora\\.",
      "There is no river mapped in OpenStreetMap in this area: drainage came only from the terrain and may miss a river coming from outside.",
      "No hay ningún río mapeado en OpenStreetMap en esta área: el drenaje salió solo del relieve y puede fallar para un río que viene de afuera.",
    ],
    [
      "Confira se o rio aparece no mapa\\.",
      "Check whether the river shows on the map.",
      "Revise si el río aparece en el mapa.",
    ],
    [
      "Confira no mapa e ajuste o nível acima do rio antes de calcular.",
      "Check it on the map and adjust the level above the river before calculating.",
      "Revísela en el mapa y ajuste el nivel sobre el río antes de calcular.",
    ],
    [
      "Construindo a rede, aplicando bloqueios e calculando destinos…",
      "Building the street network and calculating meeting points…",
      "Construyendo la red de calles y calculando puntos de encuentro…",
    ],
    [
      "Ainda calculando… Áreas com muitas ruas e edificações podem levar alguns minutos. Uma área menor calcula mais rápido.",
      "Still calculating… Areas with many streets and buildings can take a few minutes. A smaller area is faster.",
      "Todavía calculando… Áreas con muchas calles y edificaciones pueden tardar unos minutos. Un área más pequeña es más rápida.",
    ],
    [
      "Cenário calculado. Toque numa edificação no mapa para ver o caminho dela.",
      "Scenario calculated. Tap a building on the map to see its route.",
      "Escenario calculado. Toque una edificación en el mapa para ver su camino.",
    ],
    [
      "O OpenStreetMap não respondeu agora. Tente de novo em alguns minutos ou importe os arquivos do município.",
      "OpenStreetMap did not respond now. Try again in a few minutes.",
      "OpenStreetMap no respondió ahora. Intente de nuevo en unos minutos.",
    ],
    [
      "Exemplo carregado: Santa Tereza, com uma mancha de inundação simulada \\(não é a cheia observada\\). Agora toque em Calcular.",
      "Example loaded: Santa Tereza, with a simulated flood area (not the observed flood). Now tap Calculate.",
      "Ejemplo cargado: Santa Tereza, con una mancha de inundación simulada (no es la crecida observada). Ahora toque Calcular.",
    ],
    // resultado
    ["Resultado · (.+)", "Result · $1", "Resultado · $1"],
    ["pontos de encontro", "meeting points", "puntos de encuentro"],
    [
      "de " + N + " pessoas chegam a um ponto em até " + N + " min a pé",
      "of $1 people reach a point within $2 min on foot",
      "de $1 personas llegan a un punto en hasta $2 min a pie",
    ],
    [
      N + " de " + N + " edificações atendidas.",
      "$1 of $2 buildings reach a point.",
      "$1 de $2 edificaciones llegan a un punto.",
    ],
    [
      N +
        " (edificação não chega|edificações não chegam) a nenhum ponto no tempo escolhido \\(em vermelho no mapa\\). Aumente o tempo, cadastre outro ponto ou preveja transporte.",
      "$1 building(s) do not reach any point in the chosen time (red on the map). Increase the time, add another point or plan transport.",
      "$1 edificación(es) no llegan a ningún punto en el tiempo elegido (en rojo en el mapa). Aumente el tiempo, agregue otro punto o prevea transporte.",
    ],
    [
      N +
        " (edificação tem|edificações têm) a rota passando por dentro da mancha depois de estar fora dela, por exemplo numa ponte \\(em amarelo no mapa\\)\\. Confira se essa passagem estará aberta durante a retirada\\.",
      "$1 building(s) have a route that goes back into the flood after leaving it, for example over a bridge (yellow on the map). Check that this crossing will be open during the evacuation.",
      "$1 edificación(es) tienen la ruta pasando por dentro de la mancha después de haber salido, por ejemplo por un puente (en amarillo en el mapa). Verifique que ese paso esté abierto durante la evacuación.",
    ],
    [
      "Só " +
        N +
        " (edificação|edificações) na área que precisa de ponto de encontro. Confira no mapa se marcou a parte certa da cidade \\(a que inunda, com casas\\) e se a mancha azul encosta nela.",
      "Only $1 building(s) in the area need a meeting point. Check on the map that you marked the right part of the city (the part that floods, with houses) and that the blue area touches it.",
      "Solo $1 edificación(es) en el área necesitan un punto de encuentro. Revise en el mapa si marcó la parte correcta de la ciudad (la que se inunda, con casas) y si la mancha azul la toca.",
    ],
    [
      "População estimada em " + N + " edificações \\(sem cadastro\\).",
      "Population estimated for $1 buildings (no census data).",
      "Población estimada en $1 edificaciones (sin catastro).",
    ],
    [
      "Há pontos sem capacidade informada: o resultado não garante que há espaço para todos.",
      "Some points have no stated capacity: the result does not guarantee room for everyone.",
      "Hay puntos sin capacidad informada: el resultado no garantiza espacio para todos.",
    ],
    [
      "As capacidades cadastradas foram respeitadas.",
      "The registered capacities were respected.",
      "Se respetaron las capacidades registradas.",
    ],
    [
      "A escolha dos pontos é aproximada; pode existir uma solução melhor.",
      "The choice of points is approximate; a better solution may exist.",
      "La elección de los puntos es aproximada; puede existir una solución mejor.",
    ],
    [
      "Toque numa linha para ver o ponto no mapa; toque numa edificação para ver o caminho dela.",
      "Tap a row to see the point on the map; tap a building to see its route.",
      "Toque una fila para ver el punto en el mapa; toque una edificación para ver su camino.",
    ],
    ["Nº", "No.", "N.º"],
    ["Ponto de encontro", "Meeting point", "Punto de encuentro"],
    ["Pessoas", "People", "Personas"],
    ["Capacidade", "Capacity", "Capacidad"],
    ["Não informada", "Not stated", "No informada"],
    [
      "Sugerido pelo cálculo",
      "Suggested by the calculation",
      "Sugerido por el cálculo",
    ],
    ["Perto de (.+)", "Near $1", "Cerca de $1"],
    [
      "Nenhuma edificação da área fica na mancha nem a menos de " +
        N +
        " m dela: com o rio subindo " +
        N +
        " m, ninguém aqui precisa sair\\. Para outra cheia, mude quanto o rio sobe e calcule de novo\\.",
      "No building in the area is in the flood area or less than $1 m from it: with the river rising $2 m, nobody here needs to leave. For another flood, change how much the river rises and calculate again.",
      "Ninguna edificación del área queda en la mancha ni a menos de $1 m de ella: con el río subiendo $2 m, nadie aquí necesita salir. Para otra crecida, cambie cuánto sube el río y calcule de nuevo.",
    ],
    [
      "A área tinha casas e ruas demais para o cálculo e foi reduzida para cerca de " +
        N +
        " km² em volta do centro\\.",
      "The area had too many houses and streets for the calculation and was reduced to about $1 km² around its center.",
      "El área tenía demasiadas casas y calles para el cálculo y se redujo a unos $1 km² alrededor del centro.",
    ],
    [
      "Nenhum lugar seguro dentro da área marcada: ela fica toda na mancha ou a menos de " +
        N +
        " m dela\\. Marque uma área maior, que inclua terreno mais alto, ou confira quanto o rio sobe\\.",
      "No safe place inside the marked area: all of it is in the flood area or less than $1 m from it. Mark a larger area that includes higher ground, or check how much the river rises.",
      "Ningún lugar seguro dentro del área marcada: toda queda en la mancha o a menos de $1 m de ella. Marque un área más grande, que incluya terreno más alto, o revise cuánto sube el río.",
    ],
    [
      "Quanto dá para confiar na mancha\\?",
      "How far can the flood area be trusted?",
      "¿Cuánto se puede confiar en la mancha?",
    ],
    [
      "Testada na cheia de maio de 2024 em 9 cidades do vale do Taquari, contra a área atingida do Mapa Único do RS: com o rio subindo de 16 a 24 m, a mancha pegou de 80% a 95% das casas atingidas\\.",
      "Tested on the May 2024 flood in 9 towns of the Taquari valley (Brazil), against the state's mapped affected area: with the river rising 16 to 24 m, the flood area caught 80% to 95% of the affected houses.",
      "Probada en la crecida de mayo de 2024 en 9 ciudades del valle del Taquari (Brasil), contra el área afectada mapeada por el estado: con el río subiendo de 16 a 24 m, la mancha detectó del 80% al 95% de las casas afectadas.",
    ],
    [
      "Das casas que ela marca, de 64% a 82% foram mesmo atingidas.",
      "Of the houses it marks, 64% to 82% were really affected.",
      "De las casas que marca, del 64% al 82% fueron realmente afectadas.",
    ],
    [
      "Não prevê a água que vem da chuva longe do rio, de diques que rompem ou de enxurradas, e é menos precisa em planícies. Um modelo de terreno do município \\(MDT\\) melhora o resultado.",
      "It does not predict water from rain far from the river, levee breaches or flash floods, and is less precise on flat plains. A municipal terrain model (DTM) improves the result.",
      "No predice el agua de lluvia lejos del río, de diques que se rompen o de riadas, y es menos precisa en llanuras. Un modelo de terreno del municipio (MDT) mejora el resultado.",
    ],
    [
      "Baixar planilha por edificação",
      "Download spreadsheet by building",
      "Descargar planilla por edificación",
    ],
    [
      "Baixar rotas \\(GeoJSON\\)",
      "Download routes (GeoJSON)",
      "Descargar rutas (GeoJSON)",
    ],
    [
      "Copiar link deste cenário",
      "Copy link to this scenario",
      "Copiar enlace de este escenario",
    ],
    ["Link copiado", "Link copied", "Enlace copiado"],
    ["Copie o link abaixo", "Copy the link below", "Copie el enlace de abajo"],
    [
      "O link refaz o cálculo com o mesmo lugar, a mesma área, o mesmo nível do rio e o mesmo tempo, com os dados do mapa do dia em que for aberto.",
      "The link redoes the calculation with the same place, area, river level and time, using the map data of the day it is opened.",
      "El enlace rehace el cálculo con el mismo lugar, la misma área, el mismo nivel del río y el mismo tiempo, con los datos del mapa del día en que se abra.",
    ],
    [
      "Cenário aberto pelo link. Calculando…",
      "Scenario opened from the link. Calculating…",
      "Escenario abierto desde el enlace. Calculando…",
    ],
    [
      "O link tem uma área inválida ou grande demais. Comece pelo passo 1.",
      "The link has an invalid or too large area. Start with step 1.",
      "El enlace tiene un área inválida o demasiado grande. Empiece por el paso 1.",
    ],
    [
      "inundação simulada \\(rio \\+" + N + " m\\)",
      "simulated flooding (river +$1 m)",
      "inundación simulada (río +$1 m)",
    ],
    [
      N + " edificaç(?:ão|ões): Sem destino alcançável no tempo escolhido",
      "$1 building(s): no meeting point reachable in the chosen time",
      "$1 edificación(es): sin destino alcanzable en el tiempo elegido",
    ],
    [
      N + " edificaç(?:ão|ões): Sem acesso à rede após os bloqueios",
      "$1 building(s): no street access after the blockages",
      "$1 edificación(es): sin acceso a la red tras los bloqueos",
    ],
    [
      N + " edificaç(?:ão|ões): Sem capacidade disponível ou informada",
      "$1 building(s): no available or stated capacity",
      "$1 edificación(es): sin capacidad disponible o informada",
    ],
    [
      "Ponto não usado: (.+) — Fora dos critérios de elegibilidade, afastamento ou acesso à rede\\.",
      "Point not used: $1 — outside the eligibility, distance or street-access criteria.",
      "Punto no usado: $1 — fuera de los criterios de elegibilidad, distancia o acceso a la red.",
    ],
  ]
    .concat(AVANCADO.map(([pt, en, es]) => [literal(pt), en, es]))
    .map(([pt, en, es]) => [new RegExp("^" + pt + "$"), en, es]);

  // Controles de terreno, avisos operacionais e textos gerados pelo mapa.
  const EXATAS = [
    ["Os tempos consideram o número de moradores de cada edificação. Não incluem preparação ou embarque.", "Times account for the number of residents in each building. They exclude preparation and boarding.", "Los tiempos consideran el número de residentes de cada edificio. No incluyen preparación ni embarque."],
    ["min de caminhada em média por pessoa atendida", "min average walk per person served", "min de caminata media por persona atendida"],
    ["Objetivo: atender mais pessoas, usar poucos locais e reduzir o tempo médio por pessoa. A altitude funciona como filtro. Pessoas sem atendimento não entram nessa média.", "Objective: serve more people, use few locations and reduce mean time per person. Elevation is an eligibility filter. Unserved people are excluded from this average.", "Objetivo: atender a más personas, usar pocos lugares y reducir el tiempo medio por persona. La altitud es un filtro. Las personas sin atención no entran en esta media."],
    ["Comparar quantidade de locais e tempo médio", "Compare location count and mean time", "Comparar cantidad de lugares y tiempo medio"],
    ["Estas opções mantêm a mesma cobertura calculada. Mais locais podem reduzir a caminhada.", "These options retain the same calculated coverage. More locations can shorten walks.", "Estas opciones mantienen la misma cobertura calculada. Más lugares pueden reducir la caminata."],
    ["As cotas do relevo são usadas para filtrar os locais. A seleção combina cobertura, quantidade de pontos e tempo médio de caminhada. Confirme os locais em campo.", "Terrain elevations filter eligible locations. Selection combines coverage, point count and mean walking time. Check locations in the field.", "Las cotas del relieve filtran los lugares. La selección combina cobertura, cantidad de puntos y tiempo medio de caminata. Compruebe los lugares en campo."],
    ["Demanda não determinada", "Demand not determined", "Demanda no determinada"],
    ["Demanda não determinada: revise a cobertura da drenagem ou importe uma mancha validada.", "Demand not determined: review drainage coverage or import a validated flood area.", "Demanda no determinada: revise la cobertura del drenaje o importe una mancha validada."],
    ["A mancha parcial não permite concluir que não há pessoas expostas. Revise a drenagem, amplie o recorte ou importe uma mancha validada antes de quantificar a demanda.", "The partial flood area does not establish that nobody is exposed. Review drainage, enlarge the crop or import a validated flood area before quantifying demand.", "La mancha parcial no permite concluir que no hay personas expuestas. Revise el drenaje, amplíe el recorte o importe una mancha validada antes de cuantificar la demanda."],
    ["Não é uma margem de segurança validada contra inundação.", "This is not a validated flood safety margin.", "No es un margen de seguridad validado contra inundaciones."],
    ["Revise a diferença mínima e a qualidade do MDT, amplie a área ou preveja transporte para terreno mais alto.", "Review the minimum elevation gain and DTM quality, enlarge the area or plan transport to higher ground.", "Revise la diferencia mínima y la calidad del MDT, amplíe el área o prevea transporte a terreno más alto."],
    ["Sem destino mais alto alcançável no tempo escolhido", "No higher destination reachable within the chosen time", "Sin destino más alto alcanzable en el tiempo elegido"],
    ["Cota da origem não verificada no relevo", "Origin elevation not verified in the terrain", "Cota de origen no verificada en el relieve"],
    ["Amplie a área, cadastre um destino validado ou preveja transporte para terreno mais alto.", "Enlarge the area, register a validated destination or plan transport to higher ground.", "Amplíe el área, registre un destino validado o prevea transporte a terreno más alto."],
    ["Importe um MDT que cubra as edificações e os destinos.", "Import a DTM covering the buildings and destinations.", "Importe un MDT que cubra los edificios y los destinos."],
    ["Cota estimada (m)", "Estimated elevation (m)", "Cota estimada (m)"],
    ["Não verificada", "Not verified", "No verificada"],
    [
      "Altitude não verificada",
      "Elevation not verified",
      "Altitud no verificada",
    ],
    [
      "Há destinos com altitude não verificada. Carregue um MDT que cubra a área antes de confirmar os pontos.",
      "Some elevations have not been verified. Load a DTM covering the area before confirming meeting points.",
      "Hay cotas sin verificar. Cargue un MDT que cubra el área antes de confirmar los puntos.",
    ],
    [
      "As sugestões priorizam terrenos mais altos com rota no tempo escolhido, fora da mancha. Cotas estimadas pelo modelo de elevação; confirme o local em campo.",
      "Suggestions prioritize higher terrain reachable within the chosen time, outside the flood area. Elevations are estimated from the elevation model; check the location in the field.",
      "Las sugerencias priorizan el terreno más alto alcanzable en el tiempo elegido, fuera de la mancha. Cotas estimadas por el modelo de elevación; compruebe el lugar en campo.",
    ],
    [
      "A prioridade é atender mais pessoas. As cotas são apresentadas para conferência.",
      "The priority is to serve more people. Elevations are shown for review.",
      "La prioridad es atender a más personas. Las cotas se muestran para revisión.",
    ],
    [
      "Nenhuma edificação da base está dentro da área de interesse. Baixe as ruas e edificações desta área ou importe uma base compatível.",
      "No building in the dataset is within the area of interest. Download streets and buildings for this area or import a matching dataset.",
      "Ninguna edificación de la base está dentro del área de interés. Descargue calles y edificios de esta área o importe una base compatible.",
    ],
    [
      "Carregue o relevo para verificar a cota mínima dos destinos.",
      "Load terrain to check the minimum destination elevation.",
      "Cargue el relieve para verificar la cota mínima de los destinos.",
    ],
    [
      "Terreno (modelo de elevação, MDT)",
      "Terrain (elevation model, DTM)",
      "Terreno (modelo de elevación, MDT)",
    ],
    [
      "Importar meu MDT / modelo de elevação (GeoTIFF)",
      "Import my DTM / elevation model (GeoTIFF)",
      "Importar mi MDT / modelo de elevación (GeoTIFF)",
    ],
    [
      "Buscar o relevo da área (automático)",
      "Fetch terrain for the area (automatic)",
      "Buscar el relieve del área (automático)",
    ],
    [
      "Salvar o relevo em arquivo",
      "Save terrain to a file",
      "Guardar el relieve en un archivo",
    ],
    [
      "Nenhum terreno carregado.",
      "No terrain loaded.",
      "Ningún terreno cargado.",
    ],
    [
      "Terreno fora da área atual. Busque outro relevo ou importe um GeoTIFF que cubra a área.",
      "Terrain is outside the current area. Fetch new terrain or import a GeoTIFF covering the area.",
      "El terreno está fuera del área actual. Busque otro relieve o importe un GeoTIFF que cubra el área.",
    ],
    [
      "Relevo carregado. Agora calcule o cenário ou ajuste os parâmetros HAND nas opções avançadas.",
      "Terrain loaded. Now calculate the scenario or adjust the HAND parameters in advanced options.",
      "Relieve cargado. Ahora calcule el escenario o ajuste los parámetros HAND en las opciones avanzadas.",
    ],
    [
      "Terreno carregado. Revise a área e os parâmetros HAND.",
      "Terrain loaded. Review the area and HAND parameters.",
      "Terreno cargado. Revise el área y los parámetros HAND.",
    ],
    [
      "Lendo o GeoTIFF por partes e preparando o recorte…",
      "Reading GeoTIFF sections and preparing the crop…",
      "Leyendo partes del GeoTIFF y preparando el recorte…",
    ],
    [
      "GeoTIFF com rotação ou inclinação de grade não suportado. Reprojete para EPSG:4326 com norte para cima antes de importar.",
      "GeoTIFF grid rotation or shear is not supported. Reproject to north-up EPSG:4326 before importing.",
      "No se admite rotación o inclinación de la cuadrícula GeoTIFF. Reproyecte a EPSG:4326 con el norte arriba antes de importar.",
    ],
    [
      "Configuração alterada durante o download. Os dados anteriores foram descartados. Inicie novamente para a área atual.",
      "Configuration changed during download. Previous data was discarded. Start again for the current area.",
      "La configuración cambió durante la descarga. Se descartaron los datos anteriores. Inicie de nuevo para el área actual.",
    ],
    [
      "Qual altura de inundação e quanto tempo a pé?",
      "What flood height and how long on foot?",
      "¿Qué altura de inundación y cuánto tiempo a pie?",
    ],
    [
      "Altura sobre a drenagem (m)",
      "Height above drainage (m)",
      "Altura sobre el drenaje (m)",
    ],
    [
      "No HAND, a altura é relativa ao terreno do canal de drenagem. Não corresponde diretamente à leitura da régua nem à subida acima da água normal. Para usar uma cheia conhecida, calibre essa relação com dados locais.",
      "In HAND, height is relative to the terrain of the drainage channel. It does not directly equal a gauge reading or a rise above normal water. To use a known flood, calibrate this relationship with local data.",
      "En HAND, la altura es relativa al terreno del canal de drenaje. No equivale directamente a la lectura limnimétrica ni al ascenso sobre el agua normal. Para usar una crecida conocida, calibre esta relación con datos locales.",
    ],
    [
      "A mancha HAND é experimental.",
      "The HAND flood area is experimental.",
      "La mancha HAND es experimental.",
    ],
    [
      "Há pontos sem ocupação informada: foi presumida ocupação zero.",
      "Some points have no stated occupancy: zero occupancy was assumed.",
      "Hay puntos sin ocupación informada: se supuso ocupación cero.",
    ],
    [
      "Confirme as vagas disponíveis antes de usar o plano.",
      "Confirm available places before using the plan.",
      "Confirme las plazas disponibles antes de usar el plan.",
    ],
    [
      "Nenhuma edificação foi incluída na demanda deste cenário.",
      "No building was included in the demand for this scenario.",
      "Ninguna edificación se incluyó en la demanda de este escenario.",
    ],
    [
      "Revise a área, a mancha e as lacunas de drenagem antes de concluir que não há pessoas expostas.",
      "Review the area, flood extent and drainage gaps before concluding that nobody is exposed.",
      "Revise el área, la mancha y las lagunas de drenaje antes de concluir que no hay personas expuestas.",
    ],
    [
      "Nenhum destino elegível foi selecionado.",
      "No eligible destination was selected.",
      "No se seleccionó ningún destino elegible.",
    ],
    [
      "Revise os pontos cadastrados, as vagas, o afastamento da mancha e os acessos à rede.",
      "Review registered points, available places, flood clearance and network access.",
      "Revise los puntos registrados, las plazas, la distancia de la mancha y los accesos a la red.",
    ],
    [
      "Confira os motivos abaixo antes de ajustar o plano.",
      "Check the reasons below before adjusting the plan.",
      "Revise los motivos siguientes antes de ajustar el plan.",
    ],
    [
      "Confirme a capacidade e a ocupação ou cadastre outro destino com vagas.",
      "Confirm capacity and occupancy or register another destination with available places.",
      "Confirme capacidad y ocupación o registre otro destino con plazas disponibles.",
    ],
    [
      "Revise os acessos e bloqueios ou preveja transporte específico.",
      "Review access and blockages or plan dedicated transport.",
      "Revise accesos y bloqueos o prevea transporte específico.",
    ],
    [
      "Revise a conectividade e os destinos.",
      "Review connectivity and destinations.",
      "Revise la conectividad y los destinos.",
    ],
    [
      "Aumente o tempo somente se o trajeto estiver disponível.",
      "Increase the time only if the route is available.",
      "Aumente el tiempo solo si el trayecto está disponible.",
    ],
    [
      "Nenhum rio mapeado encontrado: foi usada somente a drenagem do relevo.",
      "No mapped river found: only terrain-derived drainage was used.",
      "No se encontró ningún río cartografiado: se usó solo el drenaje del relieve.",
    ],
    [
      "Mancha gerada pelo terreno.",
      "Flood area generated from the terrain.",
      "Mancha generada por el relieve.",
    ],
    [
      "Confira no mapa e ajuste a altura relativa à drenagem antes de calcular.",
      "Check the map and adjust the height relative to drainage before calculating.",
      "Revise el mapa y ajuste la altura relativa al drenaje antes de calcular.",
    ],
    [
      "Clique no mapa para registrar o ponto.",
      "Click the map to register the point.",
      "Haga clic en el mapa para registrar el punto.",
    ],
    [
      "Clique para iniciar a área.",
      "Click to start the area.",
      "Haga clic para iniciar el área.",
    ],
    [
      "Clique para iniciar a linha.",
      "Click to start the line.",
      "Haga clic para iniciar la línea.",
    ],
    [
      "Clique para adicionar um vértice.",
      "Click to add a vertex.",
      "Haga clic para añadir un vértice.",
    ],
    [
      "Clique no primeiro vértice para concluir.",
      "Click the first vertex to finish.",
      "Haga clic en el primer vértice para finalizar.",
    ],
    [
      "Clique no último vértice para concluir.",
      "Click the last vertex to finish.",
      "Haga clic en el último vértice para finalizar.",
    ],
    [
      "a rota passa pela mancha",
      "the route crosses the flood area",
      "la ruta cruza la mancha",
    ],
    [
      "ocupação não informada",
      "occupancy not stated",
      "ocupación no informada",
    ],
    [
      "Sem acesso à rede após os bloqueios",
      "No street access after blockages",
      "Sin acceso a la red tras los bloqueos",
    ],
    [
      "Sem capacidade disponível ou informada",
      "No available or stated capacity/occupancy",
      "Sin capacidad/ocupación disponible o informada",
    ],
    [
      "Sem destino alcançável no tempo escolhido",
      "No destination reachable within the chosen time",
      "Sin destino alcanzable en el tiempo elegido",
    ],
  ];
  FRASES.unshift(...EXATAS.map(([pt, en, es]) => [new RegExp("^" + pt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$"), en, es]));
  FRASES.unshift(...[
    ["90% das pessoas atendidas chegam em até " + N + " min\\. Maior caminhada: " + N + " min\\.", "90% of people served arrive within $1 min. Longest walk: $2 min.", "El 90% de las personas atendidas llega en hasta $1 min. Caminata más larga: $2 min."],
    [N + " pessoas atendidas · 90% em até " + N + " min · maior caminhada " + N + " min", "$1 people served · 90% within $2 min · longest walk $3 min", "$1 personas atendidas · 90% en hasta $2 min · caminata más larga $3 min"],
    ["Reduz " + N + " min por pessoa em relação à opção com menos locais\\.", "Saves $1 min per person compared with the option with fewest locations.", "Reduce $1 min por persona respecto a la opción con menos lugares."],
    ["Média: " + N + " min · Maior: " + N + " min", "Mean: $1 min · Longest: $2 min", "Media: $1 min · Mayor: $2 min"],
    [N + " locais · " + N + " min em média", "$1 locations · $2 min on average", "$1 lugares · $2 min de media"],
    ["Diferença mínima de cota usada: " + N + " m\\.", "Minimum elevation gain used: $1 m.", "Diferencia mínima de cota usada: $1 m."],
    ["Resultado parcial · (.+)", "Partial result · $1", "Resultado parcial · $1"],
    ["Cota estimada: (-?[\\d.,]+) m", "Estimated elevation: $1 m", "Cota estimada: $1 m"],
    [N + " edificações da base estão dentro da área de interesse\\.", "$1 buildings from the dataset are within the area of interest.", "$1 edificaciones de la base están dentro del área de interés."],
    [N + "% do recorte do relevo está sem referência de drenagem\\.", "$1% of the terrain crop has no drainage reference.", "$1% del recorte del relieve no tiene referencia de drenaje."],
    ["A demanda e os destinos deste cenário precisam de revisão com uma mancha validada ou um recorte maior\\.", "Demand and destinations in this scenario need review using a validated flood area or a larger terrain crop.", "La demanda y los destinos de este escenario requieren revisión con una mancha validada o un recorte mayor."],
    [N + " edificaç(?:ão|ões): Sem capacidade disponível ou informada\\.", "$1 building(s): no available or confirmed capacity/occupancy.", "$1 edificación(es): sin capacidad/ocupación disponible o confirmada."],
    [N + " edificaç(?:ão|ões): Sem acesso à rede após os bloqueios\\.", "$1 building(s): no street access after blockages.", "$1 edificación(es): sin acceso a la red tras los bloqueos."],
    [N + " edificaç(?:ão|ões): Sem destino alcançável no tempo escolhido\\.", "$1 building(s): no destination reachable within the chosen time.", "$1 edificación(es): sin destino alcanzable en el tiempo elegido."],
    [N + " edificaç(?:ão|ões) sem atendimento \\(em vermelho no mapa\\)\\.", "$1 building(s) without service (red on the map).", "$1 edificación(es) sin atención (en rojo en el mapa)."],
    ["(.+) · arquivo " + N + " MB · " + N + " × " + N + " pontos sobre a área \\(com folga em volta\\)\\.", "$1 · file $2 MB · $3 × $4 points over the area (with a surrounding margin).", "$1 · archivo $2 MB · $3 × $4 puntos sobre el área (con margen alrededor)."],
    ["(.+) · " + N + " × " + N + " pontos sobre a área \\(com folga em volta\\)\\.", "$1 · $2 × $3 points over the area (with a surrounding margin).", "$1 · $2 × $3 puntos sobre el área (con margen alrededor)."],
    ["O limiar de drenagem foi ajustado de " + N + " para " + N + " km²; o campo mostra o valor usado\\.", "The drainage threshold was adjusted from $1 to $2 km²; the field shows the value used.", "El umbral de drenaje se ajustó de $1 a $2 km²; el campo muestra el valor usado."],
    [N + " células sem ligação com a drenagem conhecida: não podem ser consideradas secas\\.", "$1 cells have no link to known drainage: they cannot be considered dry.", "$1 celdas sin vínculo con drenaje conocido: no pueden considerarse secas."],
    [N + "/" + N + " · ocupação não informada", "$1/$2 · occupancy not stated", "$1/$2 · ocupación no informada"],
    ["inundação simulada \\(HAND " + N + " m\\)", "simulated flooding (HAND $1 m)", "inundación simulada (HAND $1 m)"],
    ["Ponto " + N + "(.*)", "Point $1$2", "Punto $1$2"],
    ["Edificação (.+)", "Building $1", "Edificación $1"],
    [N + " pessoas \\(estimadas\\)", "$1 people (estimated)", "$1 personas (estimadas)"],
    [N + " pessoas", "$1 people", "$1 personas"],
    ["capacidade não informada", "capacity not stated", "capacidad no informada"],
    ["capacidade (.+)", "capacity $1", "capacidad $1"],
    ["não informada", "not stated", "no informada"],
  ].map(([pt, en, es]) => [new RegExp("^" + pt + "$"), en, es]));

  // abre em português; muda pelo endereço (?lang=en) ou pela escolha da pessoa, que fica guardada
  function idioma() {
    try {
      const q = new URLSearchParams(location.search).get("lang");
      if (IDIOMAS.includes(q)) return q;
      const salvo = localStorage.getItem("previne-idioma");
      if (IDIOMAS.includes(salvo)) return salvo;
    } catch (e) {}
    return "pt";
  }
  let atual = "pt";
  // traduz frase por frase; o que não estiver na tabela fica em português
  function tr(texto, lang = atual) {
    if (lang === "pt" || texto == null) return texto;
    const k = lang === "en" ? 1 : 2,
      um = (f) => {
        const limpo = f.replace(/\s+/g, " ").trim();
        for (const linha of FRASES)
          if (linha[0].test(limpo)) return limpo.replace(linha[0], linha[k]);
        return f;
      },
      inteiro = um(String(texto));
    if (inteiro !== String(texto)) return inteiro;
    return (
      String(texto)
        // nova frase: depois de ponto, começa com maiúscula ou número ("… usado. 12 células …")
        .split(/(?<=[.…])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ\d])/)
        .map(um)
        .join(" ")
    );
  }
  const original = new WeakMap();
  // troca os textos fixos dentro dos elementos indicados (guarda o português para voltar)
  function aplica(raizes, lang = atual) {
    atual = lang;
    for (const r of raizes) {
      if (!r) continue;
      const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!n.nodeValue.trim()) continue;
        if (!original.has(n)) original.set(n, n.nodeValue);
        const pt = original.get(n),
          novo = tr(pt, lang);
        n.nodeValue = novo === pt ? pt : " " + novo + " ";
      }
      for (const el of r.querySelectorAll("[placeholder],[aria-label]"))
        for (const a of ["placeholder", "aria-label"])
          if (el.hasAttribute(a)) {
            const chave = "data-pt-" + a;
            if (!el.hasAttribute(chave))
              el.setAttribute(chave, el.getAttribute(a));
            el.setAttribute(a, tr(el.getAttribute(chave), lang));
          }
    }
    document.documentElement.lang = lang === "pt" ? "pt-BR" : lang;
  }
  const api = {
    IDIOMAS,
    idioma,
    tr,
    aplica,
    get atual() {
      return atual;
    },
    set atual(v) {
      atual = v;
    },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.CenarioIdioma = api;
})(typeof self !== "undefined" ? self : this);
