/* Idiomas do fluxo principal do cenário municipal (os três passos, os avisos e o resultado).
   A página é escrita em português; aqui cada frase tem a versão em inglês e em espanhol.
   As opções avançadas ficam em português. tests/test_cenario_idiomas.cjs. */
(function (raiz) {
  "use strict";
  const IDIOMAS = ["pt", "en", "es"];
  // [frase em português (expressão regular, frase inteira), inglês, espanhol]; $1, $2… repetem os números
  const N = "([\\d.,]+)";
  const FRASES = [
    ["Trechos da rede retirados por bloqueios: " + N + "\\. Confira o tracejado vermelho no mapa\\.",
      "Road sections excluded by blockages: $1. Check the red dashed lines on the map.",
      "Tramos de la red excluidos por bloqueos: $1. Revise las líneas rojas discontinuas en el mapa."],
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
      "Para qualquer cidade do mundo. A página baixa o mapa das ruas e das casas, o relevo e os rios, e mostra quantas pessoas chegam a pé a um ponto de encontro sugerido no tempo escolhido.",
      "For any city in the world. The page downloads streets, houses, terrain and rivers, and shows how many people reach a suggested meeting point on foot within the chosen time.",
      "Para cualquier ciudad del mundo. La página descarga calles, viviendas, relieve y ríos, y muestra cuántas personas llegan a pie a un punto de encuentro sugerido en el tiempo elegido.",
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
      "import municipal files, terrain, blockages, meeting points and capacity, save and reports (in Portuguese)",
      "importar archivos del municipio, relieve, bloqueos, puntos de encuentro y capacidad, guardar e informes (en portugués)",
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
    [
      "Mancha gerada pelo terreno. Não foi possível ler os rios do OpenStreetMap: a drenagem saiu só do relevo dentro da área e pode falhar para rio que vem de fora.",
      "Flood area generated from the terrain. The OpenStreetMap rivers could not be read: drainage came only from the terrain inside the area and may miss a river coming from outside.",
      "Mancha generada por el relieve. No se pudieron leer los ríos de OpenStreetMap: el drenaje salió solo del relieve dentro del área y puede fallar para un río que viene de afuera.",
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
      "Testada na cheia de maio de 2024 em 9 cidades do vale do Taquari, contra a área atingida do Mapa Único do RS: com o rio subindo de 16 a 24 m, a mancha pegou de 79% a 95% das casas atingidas\\.",
      "Tested on the May 2024 flood in 9 towns of the Taquari valley (Brazil), against the state's mapped affected area: with the river rising 16 to 24 m, the flood area caught 79% to 95% of the affected houses.",
      "Probada en la crecida de mayo de 2024 en 9 ciudades del valle del Taquari (Brasil), contra el área afectada mapeada por el estado: con el río subiendo de 16 a 24 m, la mancha detectó del 79% al 95% de las casas afectadas.",
    ],
    [
      "Das casas que ela marca, de 66% a 89% foram mesmo atingidas.",
      "Of the houses it marks, 66% to 89% were really affected.",
      "De las casas que marca, del 66% al 89% fueron realmente afectadas.",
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
  ].map(([pt, en, es]) => [new RegExp("^" + pt + "$"), en, es]);

  // Controles de terreno, avisos operacionais e textos gerados pelo mapa.
  const EXATAS = [
    ["Distribuição de vagas não resolvida", "Allocation of shelter places unresolved", "Distribución de plazas sin resolver"],
    ["Revise a distribuição entre os destinos, as capacidades e a ocupação.", "Review allocation between destinations, their capacities and occupancy.", "Revise la distribución entre destinos, sus capacidades y ocupación."],
    ["O cálculo aproximado não comprovou falta de vagas; tente redistribuir as famílias antes de cadastrar novos destinos.", "The approximate calculation has not proved a shortage of places; try reallocating households before registering new destinations.", "El cálculo aproximado no ha demostrado falta de plazas; intente redistribuir los hogares antes de registrar nuevos destinos."],
    ["Ver trechos bloqueados no mapa", "Show blocked road sections on the map", "Ver tramos bloqueados en el mapa"],
    ["trecho retirado da rede por bloqueio", "road section excluded by a blockage", "tramo excluido de la red por bloqueo"],
    ["Nenhum trecho da rede intercepta os bloqueios. Confira a posição no mapa. Eles ainda podem afetar acessos de edificações ou destinos.", "No road section intersects the blockages. Check their map locations. They can still affect building access paths or destinations.", "Ningún tramo de la red intersecta los bloqueos. Revise su ubicación en el mapa. Aun así pueden afectar accesos a edificios o destinos."],
    ["Sem mancha: simular todas as edificações", "Without a flood layer: simulate all buildings", "Sin mancha: simular todos los edificios"],
    ["Com uma mancha carregada, só entram no cálculo as edificações que a interceptam. O afastamento de segurança se aplica aos destinos, sem ampliar a demanda.", "With a flood layer loaded, only buildings intersecting it enter the calculation. The safety setback applies to destinations without expanding demand.", "Con una mancha cargada, solo entran en el cálculo los edificios que la intersectan. La distancia de seguridad se aplica a los destinos, sin ampliar la demanda."],
    ["Só as edificações que interceptam a mancha entram na demanda. As demais ficam sem rota de evacuação calculada.", "Only buildings intersecting the flood area enter demand. No evacuation route is calculated for the others.", "Solo los edificios que intersectan la mancha entran en la demanda. No se calcula ruta de evacuación para los demás."],
    ["sem cálculo de rota", "no route calculated", "sin cálculo de ruta"],
    ["(opcional)", "(optional)", "(opcional)"],
    ["Local interditado", "Closed location", "Lugar cerrado"],
    ["raio de 15 m", "15 m radius", "radio de 15 m"],
    ["Marcar ou revisar bloqueios","Mark or review blockages","Marcar o revisar bloqueos"],
    ["4 · Bloqueios de ruas","4 · Street blockages","4 · Bloqueos de calles"],
    ["1. Marque onde não há passagem","1. Mark where passage is closed","1. Marque dónde no hay paso"],
    ["Marque ruas ou áreas interditadas, como uma ponte fechada ou um trecho com escombros.","Mark closed streets or areas, such as a closed bridge or a section with debris.","Marque calles o áreas cerradas, como un puente cerrado o un tramo con escombros."],
    ["As rotas só mudam depois de recalcular. O ponto de encontro pode continuar no mesmo lugar.","Routes only change after recalculating. The meeting point may stay in the same place.","Las rutas solo cambian después de recalcular. El punto de encuentro puede seguir en el mismo lugar."],
    ["Como marcar o bloqueio","How to mark a blockage","Cómo marcar el bloqueo"],
    ["Marcar um local","Mark a location","Marcar un lugar"],
    ["Um clique na rua. Bloqueia 15 m ao redor e pode atingir ruas próximas.","Click once on the street. Blocks a 15 m radius and may affect nearby streets.","Un clic en la calle. Bloquea un radio de 15 m y puede afectar calles cercanas."],
    ["Traçar uma barreira","Draw a barrier","Trazar una barrera"],
    ["Desenhe uma linha atravessando a passagem.","Draw a line across the passage.","Dibuje una línea que cruce el paso."],
    ["Contornar uma área","Outline an area","Delimitar un área"],
    ["Marque uma região inteira sem passagem.","Mark an entire area with no passage.","Marque una región completa sin paso."],
    ["2. Confira o que foi registrado","2. Check the registered blockages","2. Revise los bloqueos registrados"],
    ["Nenhum bloqueio registrado.","No blockages registered.","Ningún bloqueo registrado."],
    ["1 bloqueio registrado.","1 blockage registered.","1 bloqueo registrado."],
    ["Bloqueios registrados","Registered blockages","Bloqueos registrados"],
    ["Remover todos os bloqueios","Remove all blockages","Eliminar todos los bloqueos"],
    ["3. Atualize as rotas","3. Update the routes","3. Actualice las rutas"],
    ["Carregue as ruas e edificações para calcular as rotas.","Load streets and buildings to calculate routes.","Cargue calles y edificios para calcular las rutas."],
    ["Este resultado já considera os bloqueios listados.","This result already includes the listed blockages.","Este resultado ya considera los bloqueos de la lista."],
    ["Este resultado foi calculado sem bloqueios manuais.","This result was calculated without manual blockages.","Este resultado se calculó sin bloqueos manuales."],
    ["Bloqueios registrados. Recalcule para atualizar as rotas.","Blockages registered. Recalculate to update the routes.","Bloqueos registrados. Recalcule para actualizar las rutas."],
    ["Marque os locais interditados e depois recalcule.","Mark the closed locations, then recalculate.","Marque los lugares cerrados y luego recalcule."],
    ["Recalcular rotas","Recalculate routes","Recalcular rutas"],
    ["Depois do cálculo, clique numa edificação para conferir o trajeto.","After calculating, click a building to check its route.","Después del cálculo, haga clic en un edificio para revisar el trayecto."],
    ["Outros desenhos e coordenadas","Other drawings and coordinates","Otros dibujos y coordenadas"],
    ["Local interditado · raio de 15 m","Closed location · 15 m radius","Lugar cerrado · radio de 15 m"],
    ["Barreira em linha","Line barrier","Barrera en línea"],
    ["Área interditada","Closed area","Área cerrada"],
    ["Ver no mapa","Show on map","Ver en el mapa"],
    ["Remover este bloqueio","Remove this blockage","Eliminar este bloqueo"],
    ["Bloqueio removido. Recalcule para atualizar as rotas.","Blockage removed. Recalculate to update the routes.","Bloqueo eliminado. Recalcule para actualizar las rutas."],
    ["Todos os bloqueios foram removidos. Recalcule para atualizar as rotas.","All blockages removed. Recalculate to update the routes.","Todos los bloqueos eliminados. Recalcule para actualizar las rutas."],
    ["Marcar bloqueio","Mark blockage","Marcar bloqueo"],
    ["Desenhar no mapa","Draw on map","Dibujar en el mapa"],
    ["Clique na rua interditada. O círculo vermelho mostra os 15 m bloqueados.","Click the closed street. The red circle shows the blocked 15 m radius.","Haga clic en la calle cerrada. El círculo rojo muestra el radio de 15 m bloqueado."],
    ["Clique em Concluir desenho para registrar ou continue adicionando pontos.","Click Finish drawing to register, or continue adding points.","Haga clic en Finalizar dibujo para registrar o siga añadiendo puntos."],
    ["Marque pelo menos 3 pontos ao redor da área interditada.","Mark at least 3 points around the closed area.","Marque al menos 3 puntos alrededor del área cerrada."],
    ["Marque pelo menos 3 pontos ao redor da área.","Mark at least 3 points around the area.","Marque al menos 3 puntos alrededor del área."],
    ["Marque pelo menos 2 pontos, atravessando a passagem que deseja fechar.","Mark at least 2 points across the passage you want to close.","Marque al menos 2 puntos que crucen el paso que desea cerrar."],
    ["Desenho cancelado. Nenhuma nova marca foi registrada.","Drawing cancelled. No new mark was registered.","Dibujo cancelado. No se registró ninguna marca nueva."],
    ["Bloqueio registrado. Recalcule para atualizar as rotas.","Blockage registered. Recalculate to update the routes.","Bloqueo registrado. Recalcule para actualizar las rutas."],
    ["Conclua ou cancele o desenho antes de calcular.","Finish or cancel the drawing before calculating.","Finalice o cancele el dibujo antes de calcular."],
    ["Desenho em andamento","Drawing in progress","Dibujo en curso"],
    ["Concluir desenho","Finish drawing","Finalizar dibujo"],
    ["Cancelar desenho","Cancel drawing","Cancelar dibujo"],
    ["Exposição indeterminada", "Exposure undetermined", "Exposición indeterminada"],
    ["exposição indeterminada", "exposure undetermined", "exposición indeterminada"],
    ["Cobertura de inundação indeterminada na origem", "Flood coverage undetermined at the origin", "Cobertura de inundación indeterminada en el origen"],
    ["Esta mancha HAND antiga não preserva a cobertura espacial. Gere novamente a mancha ou importe uma área de inundação validada.", "This legacy HAND layer does not preserve spatial coverage. Regenerate it or import a validated flood area.", "Esta mancha HAND antigua no conserva la cobertura espacial. Genérela de nuevo o importe un área de inundación validada."],
    ["Baixar cenário completo", "Download complete scenario", "Descargar escenario completo"],
    ["Copiar link da simulação automática", "Copy automatic simulation link", "Copiar enlace de simulación automática"],
    ["Link de simulação automática com bases atuais", "Automatic simulation link using current datasets", "Enlace de simulación automática con bases actuales"],
    ["O link refaz a simulação automática com as bases e o modelo disponíveis ao abrir. Para preservar todos os insumos e parâmetros desta execução, baixe o cenário completo.", "The link reruns the automatic simulation with the datasets and model available when opened. Download the complete scenario to preserve all inputs and parameters of this run.", "El enlace repite la simulación automática con las bases y el modelo disponibles al abrirlo. Descargue el escenario completo para conservar todos los datos y parámetros de esta ejecución."],
    ["Para compartilhar este cenário com suas camadas, bloqueios e parâmetros, baixe o cenário completo. Os arquivos ficam no seu dispositivo.", "Download the complete scenario to share its layers, obstructions and parameters. Files stay on your device.", "Descargue el escenario completo para compartir sus capas, bloqueos y parámetros. Los archivos permanecen en su dispositivo."],
    ["Edificação anterior", "Previous building", "Edificación anterior"],
    ["Próxima edificação", "Next building", "Siguiente edificación"],
    ["Ver edificação e rota no mapa", "Show building and route on the map", "Ver edificación y ruta en el mapa"],
    ["Mostrar cotas do terreno no mapa", "Show terrain elevations on the map", "Mostrar cotas del terreno en el mapa"],
    ["Cotas do terreno (m)", "Terrain elevation (m)", "Cotas del terreno (m)"],
    ["Claro: menor cota; escuro: maior cota. Cotas estimadas pelo modelo.", "Light: lower elevation; dark: higher elevation. Model-estimated elevations.", "Claro: menor cota; oscuro: mayor cota. Cotas estimadas por el modelo."],
    ["Fora da demanda deste cenário", "Outside this scenario's demand", "Fuera de la demanda de este escenario"],
    ["Terreno sugerido; não é abrigo cadastrado", "Suggested terrain; not a registered shelter", "Terreno sugerido; no es un refugio registrado"],
    ["Destino cadastrado", "Registered destination", "Destino registrado"],
    ["Trecho sem ligação com a rede principal", "Street segment disconnected from the main network", "Tramo sin conexión con la red principal"],
    ["Locais automáticos são sugestões de terreno para vistoria, não abrigos cadastrados. Confira o espaço disponível e a cota das moradias atendidas.", "Automatic locations are terrain suggestions for inspection, not registered shelters. Check available space and the elevations of the homes served.", "Los lugares automáticos son sugerencias de terreno para inspección, no refugios registrados. Compruebe el espacio disponible y las cotas de las viviendas atendidas."],
    ["Há sugestões em trechos sem ligação com a maior rede de ruas do recorte. Esses pontos aparecem em marrom. Confira os acessos antes de adotá-los.", "Some suggestions are on segments disconnected from the crop's largest street network. These points appear in brown. Check access before adopting them.", "Hay sugerencias en tramos sin conexión con la mayor red de calles del recorte. Estos puntos aparecen en marrón. Compruebe los accesos antes de adoptarlos."],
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
    ["Altitude não verificada", "Elevation not verified", "Altitud no verificada"],
    ["Há destinos com altitude não verificada. Carregue um MDT que cubra a área antes de confirmar os pontos.", "Some elevations have not been verified. Load a DTM covering the area before confirming meeting points.", "Hay cotas sin verificar. Cargue un MDT que cubra el área antes de confirmar los puntos."],
    ["As sugestões priorizam terrenos mais altos com rota no tempo escolhido, fora da mancha. Cotas estimadas pelo modelo de elevação; confirme o local em campo.", "Suggestions prioritize higher terrain reachable within the chosen time, outside the flood area. Elevations are estimated from the elevation model; check the location in the field.", "Las sugerencias priorizan el terreno más alto alcanzable en el tiempo elegido, fuera de la mancha. Cotas estimadas por el modelo de elevación; compruebe el lugar en campo."],
    ["A prioridade é atender mais pessoas. As cotas são apresentadas para conferência.", "The priority is to serve more people. Elevations are shown for review.", "La prioridad es atender a más personas. Las cotas se muestran para revisión."],
    ["Nenhuma edificação da base está dentro da área de interesse. Baixe as ruas e edificações desta área ou importe uma base compatível.", "No building in the dataset is within the area of interest. Download streets and buildings for this area or import a matching dataset.", "Ninguna edificación de la base está dentro del área de interés. Descargue calles y edificios de esta área o importe una base compatible."],
    ["Carregue o relevo para verificar a cota mínima dos destinos.", "Load terrain to check the minimum destination elevation.", "Cargue el relieve para verificar la cota mínima de los destinos."],
    ["Terreno (modelo de elevação, MDT)", "Terrain (elevation model, DTM)", "Terreno (modelo de elevación, MDT)"],
    ["Importar meu MDT / modelo de elevação (GeoTIFF)", "Import my DTM / elevation model (GeoTIFF)", "Importar mi MDT / modelo de elevación (GeoTIFF)"],
    ["Buscar o relevo da área (automático)", "Fetch terrain for the area (automatic)", "Buscar el relieve del área (automático)"],
    ["Salvar o relevo em arquivo", "Save terrain to a file", "Guardar el relieve en un archivo"],
    ["Nenhum terreno carregado.", "No terrain loaded.", "Ningún terreno cargado."],
    ["Terreno fora da área atual. Busque outro relevo ou importe um GeoTIFF que cubra a área.", "Terrain is outside the current area. Fetch new terrain or import a GeoTIFF covering the area.", "El terreno está fuera del área actual. Busque otro relieve o importe un GeoTIFF que cubra el área."],
    ["Relevo carregado. Agora calcule o cenário ou ajuste os parâmetros HAND nas opções avançadas.", "Terrain loaded. Now calculate the scenario or adjust the HAND parameters in advanced options.", "Relieve cargado. Ahora calcule el escenario o ajuste los parámetros HAND en las opciones avanzadas."],
    ["Terreno carregado. Revise a área e os parâmetros HAND.", "Terrain loaded. Review the area and HAND parameters.", "Terreno cargado. Revise el área y los parámetros HAND."],
    ["Lendo o GeoTIFF por partes e preparando o recorte…", "Reading GeoTIFF sections and preparing the crop…", "Leyendo partes del GeoTIFF y preparando el recorte…"],
    ["GeoTIFF com rotação ou inclinação de grade não suportado. Reprojete para EPSG:4326 com norte para cima antes de importar.", "GeoTIFF grid rotation or shear is not supported. Reproject to north-up EPSG:4326 before importing.", "No se admite rotación o inclinación de la cuadrícula GeoTIFF. Reproyecte a EPSG:4326 con el norte arriba antes de importar."],
    ["Configuração alterada durante o download. Os dados anteriores foram descartados. Inicie novamente para a área atual.", "Configuration changed during download. Previous data was discarded. Start again for the current area.", "La configuración cambió durante la descarga. Se descartaron los datos anteriores. Inicie de nuevo para el área actual."],
    ["Qual altura de inundação e quanto tempo a pé?", "What flood height and how long on foot?", "¿Qué altura de inundación y cuánto tiempo a pie?"],
    ["Altura sobre a drenagem (m)", "Height above drainage (m)", "Altura sobre el drenaje (m)"],
    ["No HAND, a altura é relativa ao terreno do canal de drenagem. Não corresponde diretamente à leitura da régua nem à subida acima da água normal. Para usar uma cheia conhecida, calibre essa relação com dados locais.", "In HAND, height is relative to the terrain of the drainage channel. It does not directly equal a gauge reading or a rise above normal water. To use a known flood, calibrate this relationship with local data.", "En HAND, la altura es relativa al terreno del canal de drenaje. No equivale directamente a la lectura limnimétrica ni al ascenso sobre el agua normal. Para usar una crecida conocida, calibre esta relación con datos locales."],
    ["A mancha HAND é experimental. A direção de drenagem foi revisada; os resultados desta versão precisam ser comparados com cheias observadas e dados do município.", "The HAND flood area is experimental. Drainage direction has been revised; results from this version need comparison with observed floods and municipal data.", "La mancha HAND es experimental. Se revisó la dirección del drenaje; los resultados de esta versión requieren comparación con crecidas observadas y datos del municipio."],
    ["Há pontos sem ocupação informada: foi presumida ocupação zero.", "Some points have no stated occupancy: zero occupancy was assumed.", "Hay puntos sin ocupación informada: se supuso ocupación cero."],
    ["Confirme as vagas disponíveis antes de usar o plano.", "Confirm available places before using the plan.", "Confirme las plazas disponibles antes de usar el plan."],
    ["Nenhuma edificação foi incluída na demanda deste cenário.", "No building was included in the demand for this scenario.", "Ninguna edificación se incluyó en la demanda de este escenario."],
    ["Revise a área, a mancha e as lacunas de drenagem antes de concluir que não há pessoas expostas.", "Review the area, flood extent and drainage gaps before concluding that nobody is exposed.", "Revise el área, la mancha y las lagunas de drenaje antes de concluir que no hay personas expuestas."],
    ["Nenhum destino elegível foi selecionado.", "No eligible destination was selected.", "No se seleccionó ningún destino elegible."],
    ["Revise os pontos cadastrados, as vagas, o afastamento da mancha e os acessos à rede.", "Review registered points, available places, flood clearance and network access.", "Revise los puntos registrados, las plazas, la distancia de la mancha y los accesos a la red."],
    ["Confira os motivos abaixo antes de ajustar o plano.", "Check the reasons below before adjusting the plan.", "Revise los motivos siguientes antes de ajustar el plan."],
    ["Confirme a capacidade e a ocupação ou cadastre outro destino com vagas.", "Confirm capacity and occupancy or register another destination with available places.", "Confirme capacidad y ocupación o registre otro destino con plazas disponibles."],
    ["Revise os acessos e bloqueios ou preveja transporte específico.", "Review access and blockages or plan dedicated transport.", "Revise accesos y bloqueos o prevea transporte específico."],
    ["Revise a conectividade e os destinos.", "Review connectivity and destinations.", "Revise la conectividad y los destinos."],
    ["Aumente o tempo somente se o trajeto estiver disponível.", "Increase the time only if the route is available.", "Aumente el tiempo solo si el trayecto está disponible."],
    ["Nenhum rio mapeado encontrado: foi usada somente a drenagem do relevo.", "No mapped river found: only terrain-derived drainage was used.", "No se encontró ningún río cartografiado: se usó solo el drenaje del relieve."],
    ["Mancha gerada pelo terreno.", "Flood area generated from the terrain.", "Mancha generada por el relieve."],
    ["Confira no mapa e ajuste a altura relativa à drenagem antes de calcular.", "Check the map and adjust the height relative to drainage before calculating.", "Revise el mapa y ajuste la altura relativa al drenaje antes de calcular."],
    ["Clique no mapa para registrar o ponto.", "Click the map to register the point.", "Haga clic en el mapa para registrar el punto."],
    ["Clique para iniciar a área.", "Click to start the area.", "Haga clic para iniciar el área."],
    ["Clique para iniciar a linha.", "Click to start the line.", "Haga clic para iniciar la línea."],
    ["Clique para adicionar um vértice.", "Click to add a vertex.", "Haga clic para añadir un vértice."],
    ["Clique no primeiro vértice para concluir.", "Click the first vertex to finish.", "Haga clic en el primer vértice para finalizar."],
    ["Clique no último vértice para concluir.", "Click the last vertex to finish.", "Haga clic en el último vértice para finalizar."],
    ["a rota passa pela mancha", "the route crosses the flood area", "la ruta cruza la mancha"],
    ["ocupação não informada", "occupancy not stated", "ocupación no informada"],
    ["Sem acesso à rede após os bloqueios", "No street access after blockages", "Sin acceso a la red tras los bloqueos"],
    ["Sem capacidade disponível ou informada", "No available or stated capacity/occupancy", "Sin capacidad/ocupación disponible o informada"],
    ["Sem destino alcançável no tempo escolhido", "No destination reachable within the chosen time", "Sin destino alcanzable en el tiempo elegido"],
  ];
  FRASES.unshift(...EXATAS.map(([pt, en, es]) => [new RegExp("^" + pt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$"), en, es]));
  FRASES.unshift(...[
    [N + " edificaç(?:ão|ões): Distribuição de vagas não resolvida\\.", "$1 building(s): allocation of shelter places unresolved.", "$1 edificación(es): distribución de plazas sin resolver."],
    ["Edificação (.+) · " + N + " pessoas · Distribuição de vagas não resolvida", "Building $1 · $2 people · Allocation of shelter places unresolved", "Edificación $1 · $2 personas · Distribución de plazas sin resolver"],
    ["Bloqueio " + N, "Blockage $1", "Bloqueo $1"],
    [N + " bloqueios registrados\\.", "$1 blockages registered.", "$1 bloqueos registrados."],
    ["de " + N + " pessoas da demanda conhecida chegam a um ponto em até " + N + " min a pé", "of $1 people in the known demand reach a point within $2 min on foot", "de $1 personas de demanda conocida llegan a un punto en hasta $2 min a pie"],
    [N + " pessoas em " + N + " edificações com exposição indeterminada", "$1 people in $2 buildings with undetermined exposure", "$1 personas en $2 edificaciones con exposición indeterminada"],
    [N + " pessoas em " + N + " edificações têm exposição indeterminada e não entram no total de demanda conhecida\\. Confira as áreas em roxo no mapa\\.", "$1 people in $2 buildings have undetermined exposure and are excluded from known demand. Check the purple areas on the map.", "$1 personas en $2 edificaciones tienen exposición indeterminada y no se incluyen en la demanda conocida. Revise las áreas moradas del mapa."],
    [N + " edificações estão em área sem avaliação HAND\\. A opção de considerar todas as edificações não libera rotas ou destinos nessas áreas\\.", "$1 buildings are in areas without HAND assessment. Including all buildings does not allow routes or destinations through those areas.", "$1 edificaciones están en áreas sin evaluación HAND. Considerar todas las edificaciones no permite rutas ni destinos en esas áreas."],
    ["Inspecionar edificação \\(posição na base, de 1 a " + N + "\\)", "Inspect building (dataset position, 1 to $1)", "Inspeccionar edificación (posición en la base, de 1 a $1)"],
    [N + " edificaç(?:ão tem|ões têm) rota que intersecta a mancha, incluindo os acessos à rede \\(em amarelo no mapa\\)\\. Confira a disponibilidade de todo o percurso\\.", "$1 building(s) have a route intersecting the flood area, including street access (yellow on the map). Check availability of the entire route.", "$1 edificación(es) tiene(n) una ruta que intersecta la inundación, incluidos los accesos (amarillo en el mapa). Compruebe la disponibilidad de todo el trayecto."],
    ["Desnível mínimo: (-?[\\d.,]+) m", "Minimum elevation gain: $1 m", "Desnivel mínimo: $1 m"],
    ["Cotas das moradias: (-?[\\d.,]+) a (-?[\\d.,]+) m", "Home elevations: $1 to $2 m", "Cotas de las viviendas: $1 a $2 m"],
    ["Cota da moradia: (-?[\\d.,]+) m", "Home elevation: $1 m", "Cota de la vivienda: $1 m"],
    ["Cota do destino: (-?[\\d.,]+) m", "Destination elevation: $1 m", "Cota del destino: $1 m"],
    ["Desnível: (-?[\\d.,]+) m", "Elevation gain: $1 m", "Desnivel: $1 m"],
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
    return String(texto)
      .split(/(?<=[.…])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/)
      .map(um)
      .join(" ");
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
