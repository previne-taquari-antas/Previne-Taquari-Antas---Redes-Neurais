/* Bases abertas para qualquer lugar do mundo: procura de lugar (Nominatim) e ruas e edificações
   do OpenStreetMap (Overpass) para a área de interesse. Só monta consultas e converte respostas;
   quem chama a rede é a página (cenario_municipal.js). tests/test_cenario_osm_mundial.cjs. */
(function (raiz) {
  "use strict";
  const SERVIDORES = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  // A área não substitui os limites de edificações e trechos do motor.
  const AREA_MAX_KM2 = 300;
  // Orçamento de aquisição, separado da rede efetivamente necessária às rotas.
  const MAX_DOWNLOAD_BUILDINGS = 100000;
  const MAX_DOWNLOAD_SEGMENTS = 100000;
  // VIDA v2 combines Google/Microsoft predictions (ODbL). The country envelopes
  // below come from the 183 indexed source files, not from place names or the
  // centre of the AOI: a border selection must query both sides.
  const BUILDING_SOURCE = "VIDA v2 · Google/Microsoft Open Buildings (ODbL; contornos estimados por imagens)";
  const BUILDING_BASE = "https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/vida/google-microsoft-open-buildings/flatgeobuf/by_country/";
  const BUILDING_CATALOG = [
    ["AFG",60.54658834921783,29.37741000085616,74.84896288340687,37.90077045167208],
    ["AGO",11.659833928622716,-18.038115494754596,24.063304,-4.30906528021364],
    ["ALB",19.270034811733478,39.651247815659204,21.055403156925408,42.60615718589115],
    ["AND",1.4235867627780958,42.433233171257235,1.7846499664009567,42.64700652013151],
    ["ARE",51.53495835837062,22.675617092001733,56.37334956891938,26.056752157020878],
    ["ARG",-73.534644778118,-55.0230968695815,-53.6376634363617,-21.789345981393453],
    ["ARM",43.465279247386306,38.8706396960811,46.59648713402095,41.297014164923475],
    ["ATG",-61.911058143382206,16.981409118514904,-61.6709039215056,17.7256870935482],
    ["AUS",105.6072056293488,-54.73565992134066,159.0825301239157,-9.951348407894677],
    ["AUT",9.535217919405275,46.408356557967174,17.146840276800717,49.01650351811082],
    ["AZE",44.77211523730424,38.40506178923887,50.36660863534206,41.80993881527122],
    ["BDI",29.001624243459432,-4.46863117634733,30.844387715995797,-2.3190014903485396],
    ["BEL",2.5497439066776106,49.49949131380896,6.40720314983856,51.505184339226595],
    ["BEN",0.775481778251201,6.2357562,3.8416451442717414,12.4055536189295],
    ["BFA",-5.511478653925648,9.414536293541419,2.395507345805709,15.0839063976024],
    ["BGD",88.0133175310635,20.7539502582153,92.67266564303425,26.63319422548461],
    ["BGR",22.38198933531258,41.26488154625198,28.60726253336189,44.200782534043135],
    ["BHR",50.31699654923183,25.59410118967702,50.801722475756456,26.331144750658122],
    ["BHS",-79.3052764876827,20.8830513710717,-72.8572815127076,27.2614551729869],
    ["BIH",15.744619556553726,42.562111612703745,19.61991969248256,45.272542565078915],
    ["BLR",23.20939191509574,51.28956036150358,32.748865013857895,56.09064980148583],
    ["BLZ",-89.22257501306728,15.894601173365,-87.5312331381576,18.4922894237477],
    ["BOL",-69.6137967767897,-22.8952053584266,-57.48841276714576,-9.673809439630952],
    ["BRA",-73.93730305108846,-33.8233594045252,-29.310211068494,5.21872081597676],
    ["BRB",-59.6529811504725,13.045058463003299,-59.422182061444,13.3349353699916],
    ["BRN",114.076158320741,4.011569135525988,115.35484977611301,5.06709550669652],
    ["BTN",88.7494600149524,26.7043837097926,92.1209766359724,28.2253240038182],
    ["BWA",20.0000653432636,-26.9056853,29.364220547289875,-17.780453973735604],
    ["CAF",14.427111268429401,2.32871499458716,27.455867519630498,11.009969448894834],
    ["CAN",-140.8866897157258,41.73538399756528,-52.62149292643421,74.77311688844823],
    ["CHE",5.959610668579852,45.82017071353863,10.018608946379523,47.80392407365559],
    ["CHL",-109.51772679281902,-55.9756776289873,-66.5448869220381,-17.500003274357752],
    ["CHN",74.4749851025501,21.1452651647361,130.63401238410904,53.48219953592868],
    ["CIV",-8.56494275583649,4.317260568895589,-2.5282748347838595,10.732178648972802],
    ["CMR",8.443280591382084,1.66017108107384,16.143078863991004,13.078077656994703],
    ["COD",12.1088146418836,-13.45219413270842,31.2756924378239,5.351774612786169],
    ["COG",11.1545170092334,-5.04353183381532,18.6382330019669,3.693975933945438],
    ["COL",-81.7615417279197,-4.226088799999999,-66.8628946654576,13.3893126353796],
    ["COM",43.2306204238328,-12.396242414675472,44.53630667271082,-11.362262651497351],
    ["CPV",-25.377717026096104,14.783856588062605,-22.6670810395494,17.2036595862694],
    ["CRI",-87.0648000482914,5.541772454480536,-82.5572229331698,11.216521152381798],
    ["CUB",-84.9514864674764,19.834898347503398,-74.1325881922688,23.695962224148705],
    ["CYP",32.28213924208492,34.63329590602056,34.60995129458986,35.7212507435323],
    ["CZE",12.113857593628213,48.56143160578622,18.855050780371414,51.053993372561386],
    ["DEU",5.872833667022715,47.278149800380525,15.033953549788734,55.05256510956809],
    ["DJI",41.78277472979091,10.931214343244804,43.4165473026652,12.712232616432898],
    ["DMA",-61.47681634562683,15.210294280099506,-61.24195497131449,15.6375033841472],
    ["DNK",-7.6494898854075535,54.55948340907347,14.76562815884974,62.36957246134489],
    ["DOM",-71.9795556804719,17.4599843035994,-68.3235113052269,19.942901854539],
    ["DZA",-8.667576576836671,18.976803345512,11.9794762598799,37.087662636234306],
    ["ECU",-91.6319250964665,-5.01304002283783,-75.1995878672051,1.4475396903001099],
    ["EGY",24.7063017755271,21.7295358907174,35.7885340483557,31.6652395956779],
    ["ERI",36.437422938535306,12.365968573359455,43.1316509665368,17.9754857528383],
    ["ESH",-17.09469947288575,20.828725978719028,-8.79848557372743,27.663629929040916],
    ["ESP",-18.1523069272207,27.6394656592965,3.477643150838981,43.786505987990836],
    ["EST",21.811368210735864,57.52128950216659,28.20660017454815,59.6279495684748],
    ["ETH",32.99805684790861,3.4066326098816115,47.9611232362787,14.8526304963951],
    ["FIN",19.474422321874712,59.765498407085616,31.565979828193818,70.09070978248273],
    ["FRA",-63.156970907296106,-21.458571191033396,55.8301619995207,51.07851492149647],
    ["GAB",8.59706397120766,-3.9475197698481406,14.484914781334849,2.3147713289139102],
    ["GBR",-81.4229983019501,-37.4176775270225,72.482390317359,60.85549672613683],
    ["GEO",40.00849144005464,41.07639413046604,46.7310476258782,43.56544618264872],
    ["GHA",-3.2544901615429,4.74007079099885,1.1994520177996,11.1688048088844],
    ["GIN",-15.1367915068792,7.20689514661534,-7.677143859649327,12.6748100969797],
    ["GMB",-16.813194116737,13.0682758604451,-13.7928534701697,13.8236483443544],
    ["GNB",-16.712157224896,10.844558441391,-13.6312589028435,12.6843157063458],
    ["GNQ",5.620351958922641,-1.46370081910683,11.333464321390903,3.787525531139748],
    ["GRC",19.37893582207364,34.810586827997426,28.245847588589903,41.746838663119334],
    ["GRD",-61.8016893307111,11.987049743169898,-61.3799115166053,12.539278750693],
    ["GTM",-92.229786590391,13.741733613159182,-88.2522275501129,17.815681631938897],
    ["GUY",-61.39844786173267,1.1997399500668302,-56.72075200451239,8.406548204389052],
    ["HND",-89.3525949310267,12.986546008692098,-83.1346678300869,17.406304855622064],
    ["HRV",13.490373287903795,42.39303150967969,19.446253695351622,46.552162191125845],
    ["HTI",-74.4740558543576,18.0178290179697,-71.622083447456,20.0875428553238],
    ["HUN",16.14131803449049,45.75649516055202,22.884080754789295,48.58086797424905],
    ["IDN",94.97788006129811,-10.990192894056564,141.019015979036,5.900380284632576],
    ["IND",68.16914889583408,6.751319142743981,97.3706994202576,35.48791927344588],
    ["IRL",-10.465808895846397,51.42987872592339,-5.998536862479578,55.381222520814894],
    ["IRN",44.042705979116796,25.642608162417822,63.3242358985223,39.7808246689392],
    ["IRQ",38.83221756213379,29.06568069807892,48.60672514657823,37.38071065696783],
    ["ISL",-24.531924198051563,63.36062273913926,-13.515463120591269,66.53119310050961],
    ["ISR",34.268112863740626,29.490623757676175,35.66617968868705,33.286319575868504],
    ["ITA",6.66105646207157,36.648594150754654,18.503561108064083,47.08062828657755],
    ["JAM",-78.3685979552751,17.7061801908207,-76.1812762707463,18.5328962665113],
    ["JOR",34.958494754315595,29.186439297097827,39.19777593786607,32.753671797361314],
    ["JPN",126.71641842559553,24.766766224322446,145.72265356779099,45.52234152005304],
    ["KAZ",46.64187015392372,40.699529927984756,87.01026439530372,55.391159444841705],
    ["KEN",33.9127282093321,-4.70755217116297,41.9024355263332,5.017521431280941],
    ["KGZ",69.36212365196347,39.44868464213018,79.28920434031352,43.12941108847651],
    ["KHM",102.3353513449,9.91690132728565,107.608839976499,14.6872364407265],
    ["KNA",-62.8608192400681,17.0980848375794,-62.54058729718211,17.417934634741602],
    ["KWT",46.559573590027895,29.04867333743768,48.3752335293595,30.10052916650891],
    ["LAO",100.08507722635589,13.911456642838132,107.62951907500162,22.5090426682178],
    ["LBN",35.10500106144122,33.060146920315226,36.622715265931795,34.69193435102862],
    ["LBR",-11.4756383885926,4.35656813046464,-7.422042144010618,8.54880923395933],
    ["LBY",9.442240344587418,20.341666451974035,25.138823874300996,33.15897972573433],
    ["LCA",-61.08045048608591,13.711124807110453,-60.87811386221587,14.1082958069317],
    ["LIE",9.476166418662341,47.050016293171296,9.631676110034185,47.26435840742554],
    ["LKA",79.4487957390772,5.871655149029349,81.9447078649096,9.835527374564698],
    ["LSO",27.01483533363986,-30.6676945910869,29.403166821746794,-28.5751801826836],
    ["LTU",21.014408070062316,53.90086823668898,26.71745233822872,56.44440140298973],
    ["LUX",5.7416605293618455,49.45000727732252,6.517673630527568,50.18209449314773],
    ["LVA",20.975228995709795,55.67575819433253,28.235872078324835,58.07079429824025],
    ["MAR",-12.281415618725019,27.671625271405134,-1.666539790546983,35.92110828962873],
    ["MCO",7.409198638767571,43.725494706396006,7.439594526690451,43.75098210091788],
    ["MDA",26.62518885773398,45.46852226269627,30.155982085647352,48.48847358346521],
    ["MDG",43.1897549717787,-25.59194323462678,50.482557563388525,-11.9289578041032],
    ["MDV",72.6122115574665,-0.703390548583605,73.7221678278405,7.1058139480938305],
    ["MEX",-118.32803260000001,14.534656576919598,-86.7129955306408,32.71824607527941],
    ["MKD",20.46400481118698,40.85595079796975,22.98954674341527,42.284279867330014],
    ["MLI",-12.233108866968006,10.149528693567614,4.265638523699518,24.99846883857952],
    ["MLT",14.18409277018577,35.80722166821609,14.574437800926265,36.08036396753362],
    ["MMR",92.17315303326262,9.937585505636433,101.15944865950858,28.466118097107664],
    ["MNE",18.443002261108305,41.86181010591319,20.34415577628809,43.54900144140485],
    ["MNG",90.82348271242614,42.58560418307752,116.85023021213125,51.64229035107891],
    ["MOZ",30.218720567005025,-26.8674098793056,40.8361364208308,-10.481018032336253],
    ["MRT",-17.062697049754398,14.722073463060202,-4.86564177323057,27.2889629449771],
    ["MUS",56.5865721046009,-20.573147202828203,63.498430044480806,-10.3376162962848],
    ["MWI",32.6800124681585,-17.12939882351,35.91761361554762,-9.369728575614102],
    ["MYS",99.4545430221119,0.8654271299200921,119.260736573757,7.52174461308668],
    ["NAM",11.742620685713892,-28.9672484253758,25.245508630470802,-16.9804667491496],
    ["NER",0.16517565384901703,11.7094593923958,15.996659292624331,23.49717623843604],
    ["NGA",2.68266761415161,4.27527688037111,14.675187958955096,13.884683607604202],
    ["NIC",-87.70647520794931,10.714029468678998,-82.7241413828707,15.008185694700002],
    ["NLD",-70.0705933465722,11.979196490623067,7.22271747331979,53.50106083518803],
    ["NOR",4.647281373544332,58.04887975949302,31.156721375939217,80.75300464083092],
    ["NPL",80.0592783290216,26.347475886765896,88.1849401805717,30.420111882425797],
    ["OMN",52.735049525092265,16.650444274717074,59.5109107705111,26.371687877735276],
    ["PAK",60.903038111383474,23.723667905483556,76.9863949778312,37.0796172872594],
    ["PAN",-83.0498203740187,7.20657000457881,-77.21414624580167,9.63797284536597],
    ["PER",-81.3434127473064,-18.350149574522,-68.655609308075,-0.0453010236306188],
    ["PHL",116.90893933450599,4.56826641023547,126.60396541913902,20.8320215331034],
    ["PNG",141.018936644532,-9.422046979933441,143.0081557317808,-8.42895074957685],
    ["POL",14.12594904772202,49.049749105234824,24.141177078112136,54.83535393092219],
    ["PRK",130.6505928062099,42.38563063683835,130.6617762240254,42.40210446737839],
    ["PRT",-17.2630630501037,32.4835992593584,-6.188832456243789,42.153187845822686],
    ["PRY",-62.6342051025729,-27.4922973262414,-54.2700449540527,-19.299561795373904],
    ["QAT",50.75051359989704,24.47284240032072,51.73220215701458,26.160532968545706],
    ["ROU",20.26528863039705,43.62216077570323,29.700215434705882,48.25088294595838],
    ["RUS",19.651450366800375,41.26662128849828,166.70968501727685,69.77309316242966],
    ["RWA",28.861944991549304,-2.83213832067198,30.883621747163165,-1.0491519805996499],
    ["SAU",34.57559456828917,16.297812180979303,54.824918862172005,32.145153513975664],
    ["SDN",21.83793220182702,9.4925200296788,38.51376450381651,23.132563900025755],
    ["SEN",-17.529115456507,12.3088495452105,-11.355974629791802,16.6905772844087],
    ["SGP",103.56531083862,1.1060007018559297,104.089826836761,1.4728581405677226],
    ["SLE",-13.3002566596529,6.93174488713652,-10.2727902605764,9.999949395144142],
    ["SLV",-90.13129196914842,13.119712623164599,-87.6934231991761,14.4475107595405],
    ["SMR",12.403723554890682,43.89379315129133,12.51541136419792,43.99075465753847],
    ["SOM",40.9943493243461,-1.68868585805449,51.3922120838653,11.969500473882498],
    ["SRB",18.855015984259296,42.23592511543445,22.975626920340076,46.17696794074155],
    ["SSD",23.5073919903853,3.4906122979682603,35.915944800199,12.2362380105402],
    ["STP",6.464004700000001,-0.00624577337936198,7.458204894858521,1.69216051405205],
    ["SUR",-58.06580386960951,2.1699674420517794,-53.9829143835584,5.99269308357702],
    ["SVK",16.835064625327988,47.737804230274406,22.539246403021764,49.58927138130831],
    ["SVN",13.406483838236573,45.42187087965702,16.56841804313002,46.8722208069422],
    ["SWE",10.997621226175442,55.37787456333546,24.1508847655518,68.9066303172724],
    ["SWZ",30.791320584532798,-27.317308614847004,32.1344969926888,-25.734040872396204],
    ["SYC",46.2039222877548,-10.2458229996063,56.28056492177281,-4.21363450541686],
    ["SYR",35.59009550076936,32.35562070161243,42.372848700884695,37.31619463752294],
    ["TCD",13.475931667992462,7.452147490849371,23.999385011735246,23.026932611803694],
    ["TGO",-0.14265216063232,6.07650748700296,1.8082589126528104,11.1374798278706],
    ["THA",97.3623359,5.614842276110436,105.63531042446756,20.464313839143],
    ["TJK",67.39956415340757,36.67281484885613,75.11444112221052,41.015514153243195],
    ["TKM",52.71310651967741,35.228117919227955,66.670956270826,42.711880938346354],
    ["TLS",124.04432171015,-9.502340997423127,127.301978103947,-8.13325228457578],
    ["TTO",-61.9307637847312,10.043350709178481,-60.5040977845148,11.340025077568912],
    ["TUN",7.5350977636722,30.2337862485019,11.590436626587103,37.5312400184908],
    ["TUR",25.675209540540454,35.81322085256097,44.81374759058845,42.097125706674916],
    ["TZA",29.389255803180134,-11.760339957670755,40.44072210788727,-0.988472622537481],
    ["UGA",29.573546961362403,-1.4817875482695197,35.0300063673665,4.18948609972915],
    ["UKR",22.142440836529858,44.38698441847959,40.21050428265531,52.367892832041825],
    ["URY",-58.4377086352908,-35.1082167377568,-53.19013399615005,-30.0990073894391],
    ["USA",-160.221701,17.6776910561366,-64.5834275166391,71.360579],
    ["UZB",55.9992815555338,37.19346561557292,73.0686639760359,45.32524607255166],
    ["VAT",12.446409943314496,41.90022362548802,12.458324386883916,41.90723584076519],
    ["VCT",-61.46447446503701,12.575403677429302,-61.115463450951005,13.3823733238985],
    ["VEN",-73.3573899479753,0.711917188768981,-59.8070990982512,12.196571413824502],
    ["VNM",102.152956128661,8.42588040106196,109.466471364813,23.3847865300656],
    ["XKX",20.028541549066503,41.88684999997307,21.771640728044478,43.26185602180049],
    ["YEM",42.15365715027681,12.183046596772396,53.09921951504352,17.549181531194495],
    ["ZAF",16.465756165914872,-46.966934619102396,37.9561793395022,-22.128769305500505],
    ["ZMB",22.0015649934514,-18.056766478533095,33.7047281749211,-8.23158034210432],
    ["ZWE",25.245318069654598,-22.408323779643712,33.06460662767999,-15.613022803798598]
  ];

  function buildingCountries(bbox) {
    validaCaixa(bbox);
    return BUILDING_CATALOG.filter(([,w,s,e,n])=>w<=bbox[2]&&e>=bbox[0]&&s<=bbox[3]&&n>=bbox[1]).map(r=>r[0]);
  }
  let buildingReaderPromise;
  function buildingReader() {
    if (raiz.flatgeobuf?.deserialize) return Promise.resolve(raiz.flatgeobuf);
    if (buildingReaderPromise) return buildingReaderPromise;
    buildingReaderPromise = new Promise((resolve,reject)=>{
      const script = document.createElement("script");
      const timer = setTimeout(()=>done(Error("O leitor da base de edificações não respondeu.")),30000);
      function done(err) {
        clearTimeout(timer);script.onload=script.onerror=null;
        if(err){script.remove();buildingReaderPromise=null;reject(err);}else resolve(raiz.flatgeobuf);
      }
      script.src="https://cdn.jsdelivr.net/npm/flatgeobuf@4.7.0/dist/flatgeobuf-geojson.min.js";
      script.crossOrigin="anonymous";
      script.integrity="sha384-UvrpGCIa+nzT7Tm38jcpL9/qN4PpMqpmo0/ELV0EYQ7lEZH21/hT4s//Iw+60q6T";
      script.onload=()=>done(raiz.flatgeobuf?.deserialize?null:Error("Leitor de edificações incompatível."));
      script.onerror=()=>done(Error("Não foi possível carregar o leitor da base de edificações."));
      document.head.append(script);
    });
    return buildingReaderPromise;
  }
  const buildingEngine = () => raiz.CenarioEngine || (typeof module!=="undefined"&&module.exports?require("./cenario_engine.js"):null);
  async function globalBuildings(bbox,{signal,progress=()=>{},reader,countries}={}) {
    validaCaixa(bbox);
    if(areaKm2(bbox)>AREA_MAX_KM2+1e-6)throw Error("Use até 300 km² para complementar as edificações.");
    const codes=countries||buildingCountries(bbox);
    // semContornos: a busca terminou e não há o que trazer; não é falha de rede, e repetir não adianta.
    if(!codes.length)throw Object.assign(Error("A base global não tem cobertura catalogada nesta área. Importe a base do município."),{semContornos:true});
    const decode=reader||(await buildingReader()).deserialize, E=buildingEngine(),features=[];
    let rejected=0, coordinates=0,received=0;
    const count=g=>g.type==="Polygon"?g.coordinates.reduce((n,r)=>n+r.length,0):g.coordinates.reduce((n,p)=>n+p.reduce((s,r)=>s+r.length,0),0);
    for(const iso of codes){
      signal?.throwIfAborted();
      if(!/^[A-Z]{3}$/.test(iso))throw Error("Catálogo de edificações inválido.");
      const url=BUILDING_BASE+"country_iso="+iso+"/"+iso+".fgb";
      const rect={minX:bbox[0],minY:bbox[1],maxX:bbox[2],maxY:bbox[3]};
      for await(const raw of decode(url,{rect,signal})){
        signal?.throwIfAborted();
        if(++received>MAX_DOWNLOAD_BUILDINGS)throw Error("A base global excede 100 mil contornos neste recorte. Divida o planejamento em setores. A base anterior foi preservada.");
        const p=raw.properties||{},g=raw.geometry;
        if(!["Polygon","MultiPolygon"].includes(g?.type)||!Number.isSafeInteger(raw.id)||p.country_iso!==iso){rejected++;continue;}
        let positions;
        try {positions=count(g);}catch(_){rejected++;continue;}
        if(!Number.isSafeInteger(positions)||positions<4){rejected++;continue;}
        coordinates+=positions;
        if(coordinates>2000000)throw Error("A base global excede 2 milhões de coordenadas. Divida o planejamento em setores. A base anterior foi preservada.");
        // Do not import roof heights or infer measured occupants/building use.
        const f={type:"Feature",id:"vida-v2/"+iso+"/"+raw.id,geometry:g,properties:{building:"yes",
          estimated_footprint:true,source:BUILDING_SOURCE,source_version:"2.0 (2024)",source_license:"ODbL-1.0",
          source_url:"https://source.coop/vida/google-microsoft-open-buildings",country_iso:iso,
          provider:["google","microsoft"].includes(p.bf_source)?p.bf_source:"unknown",
          confidence:Number.isFinite(p.confidence)?p.confidence:null}};
        try {E.validate({type:"FeatureCollection",features:[f]},"buildings");}catch(_){rejected++;continue;}
        features.push(f);
        if(received%500===0)progress(features.length,iso);
      }
      progress(features.length,iso);
    }
    return {type:"FeatureCollection",features,rejected,countries:codes.slice()};
  }
  // Conservative complement: existing cadastral/OSM features always win.
  // Positive-area overlaps are withheld for review; merely touching neighbours
  // and footprints in courtyards/holes remain separate. Grid bounds memory for
  // very large footprints and avoids a quadratic all-city comparison.
  function mergeBuildings(base,extra) {
    const E=buildingEngine(),features=(base?.features||[]).slice(),cells=new Map(),large=[],ids=new Set(features.map(f=>String(f.id))),size=.002;
    const polys=g=>g.type==="Polygon"?[g.coordinates]:g.type==="MultiPolygon"?g.coordinates:[],
      rings=g=>polys(g).flat(), bounds=g=>{
        const b=[Infinity,Infinity,-Infinity,-Infinity];
        for(const [x,y] of g.type==="Point"?[g.coordinates]:rings(g).flat()){b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);}return b;
      },range=b=>[Math.floor(b[0]/size),Math.floor(b[1]/size),Math.floor(b[2]/size),Math.floor(b[3]/size)],
      many=r=>(r[2]-r[0]+1)*(r[3]-r[1]+1)>10000;
    const put=f=>{const it={f,b:bounds(f.geometry)},r=range(it.b);if(many(r)){large.push(it);return;}
      for(let x=r[0];x<=r[2];x++)for(let y=r[1];y<=r[3];y++){const k=x+","+y;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(it);}};
    features.forEach(put);
    const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    function interior(p,g){
      if(!polys(g).some(poly=>ringContains(p,poly[0])&&!poly.slice(1).some(r=>ringContains(p,r))))return false;
      return !rings(g).some(r=>r.some((q,i)=>i&&Math.abs(cross(r[i-1],q,p))<1e-16&&
        p[0]>=Math.min(r[i-1][0],q[0])-1e-12&&p[0]<=Math.max(r[i-1][0],q[0])+1e-12&&
        p[1]>=Math.min(r[i-1][1],q[1])-1e-12&&p[1]<=Math.max(r[i-1][1],q[1])+1e-12));
    }
    function overlaps(a,b){
      if(a.type==="Point")return E.inside(a.coordinates,b);
      if(b.type==="Point")return E.inside(b.coordinates,a);
      if(interior(E.representative(a),b)||interior(E.representative(b),a))return true;
      const aa=rings(a),bb=rings(b);
      if(aa.some(r=>r.some(p=>interior(p,b)))||bb.some(r=>r.some(p=>interior(p,a))))return true;
      for(const r of aa)for(let i=1;i<r.length;i++)for(const s of bb)for(let j=1;j<s.length;j++){
        const p=r[i-1],q=r[i],u=s[j-1],v=s[j],cu=cross(p,q,u),cv=cross(p,q,v);
        if(cu*cv<0&&cross(u,v,p)*cross(u,v,q)<0)return true;
        // Collinear walls can bound overlapping interiors or two distinct
        // neighbours. Probe both sides of the shared interval to distinguish.
        if(Math.abs(cu)<1e-20&&Math.abs(cv)<1e-20){
          const dx=q[0]-p[0],dy=q[1]-p[1],axis=Math.abs(dx)>Math.abs(dy)?0:1,d=axis===0?dx:dy;
          if(!d)continue;
          const low=Math.max(0,Math.min((u[axis]-p[axis])/d,(v[axis]-p[axis])/d)),
            high=Math.min(1,Math.max((u[axis]-p[axis])/d,(v[axis]-p[axis])/d));
          if(high<=low)continue;
          const t=(low+high)/2,m=[p[0]+t*dx,p[1]+t*dy];
          for(const side of [-1,1]){const h=[m[0]-side*dy*1e-6,m[1]+side*dx*1e-6];if(interior(h,a)&&interior(h,b))return true;}
        }
      }
      return false;
    }
    let withheld=0,added=0;
    for(const f of extra.features.slice().sort((a,b)=>String(a.id)<String(b.id)?-1:String(a.id)>String(b.id)?1:0)){
      const b=bounds(f.geometry),r=range(b),candidates=new Set(large);
      if(many(r)){for(const row of cells.values())for(const it of row)candidates.add(it);}
      else for(let x=r[0];x<=r[2];x++)for(let y=r[1];y<=r[3];y++)for(const it of cells.get(x+","+y)||[])candidates.add(it);
      if(ids.has(String(f.id))||[...candidates].some(it=>b[0]<=it.b[2]&&b[2]>=it.b[0]&&b[1]<=it.b[3]&&b[3]>=it.b[1]&&overlaps(f.geometry,it.f.geometry))){withheld++;continue;}
      if(features.length>=MAX_DOWNLOAD_BUILDINGS)throw Error("A combinação excede 100 mil edificações. Divida o planejamento em setores. A base anterior foi preservada.");
      features.push(f);ids.add(String(f.id));put(f);added++;
    }
    // Check the combined coordinate budget, not just each source separately.
    const merged=E.validate({type:"FeatureCollection",features},"buildings",{allowEmpty:true});
    return {fc:merged,added,withheld,rejected:extra.rejected||0};
  }
  // Compatibilidade com páginas antigas ainda em cache. A interface atual preserva o recorte.
  const AREA_AUTO_CROP_KM2 = 20;

  // Referências nacionais ligadas ao centro da Terra (levantadas na base EPSG): ficam a no máximo
  // uns 2 m do WGS84, menos que o erro do próprio traçado. As antigas (SAD69, ED50, Holanda, Bélgica)
  // erram de 70 a 200 m sem a transformação e continuam recusadas.
  const DATUM_ATUAL = new RegExp("^(?:"+[
    "wgs(?:19)?84|worldgeodeticsystem1984|sirgas|sistemadereferenciageocentrico(?:paralasamericas2000|paraamericadelsur1995)",
    "etrs(?:19)?89|europeanterrestrialreference(?:system|frame)|etrf|itrf|internationalterrestrialreferenceframe|nad(?:19)?83",
    "northamerican(?:datum(?:of)?)?1983|northamericanterrestrial|reseaugeodesique|rgf|rgr1992|rgfg|rraf|gda",
    "geocentricdatumofaustralia|nzgd2000|newzealandgeodeticdatum2000|jgd|japanesegeodeticdatum|koreageodeticdatum",
    "koreangeodeticdatum|china(?:geodeticcoordinatesystem)?2000|cgcs2000|twd1997|taiwandatum1997|svy21|hongkonggeodetic|magna",
    "marcogeocentriconacional|posgar|posicionesgeodesicasargentinas|costarica2005|crsirgas|mexic(?:o|andatumof)(?:itrf|1993)",
    "peru96|regven|redgeodesicavenezolana|sweref99|eureffin|irenet95|slovenia(?:geodeticdatum)?1996|croatianterrestrial",
    "lithuania1994|latvia1992|estonia1997|turkishnationalreference|retedinamicanazionale|igm1995",
    "istitutogeograficomilitaire1995|islandsnet(?:work)?(?:1993|2004|2016)|gdm2000|geodeticdatumofmalaysia2000",
    "datumgeodesinasional1995|sistemreferensigeospasial|hartebeesthoek|serbian(?:referencenetwork1998|spatial)|moldref99",
    "omannationalgeodetic|bulgariageodeticsystem2005|latvian|iraqigeospatial|redgeodesicadecanarias1995|moznet|jamaica2001",
    "bermuda2000|greenland(?:reference)?1996|papuanewguineageodeticdatum1994|marcogeodesiconacional",
    "sistemageodesiconacionaldepanama|sgnpmar|momraterrestrial|kingdomofsaudiarabia|kosovoreferencesystem2001",
    "israeligeodeticdatum2005|macao2008|macaogeodetic|autonomousregionsofportugal2008|ptra08|kyrgyz|kazakhstanterrestrial",
    "uzbekistangeodeticdatum2024|georgiageodeticdatum|bhutannational|ugandageodetic|caymanislandsgeodeticdatum2011",
    "yemen(?:ngn|nationalgeodeticnetwork)1996|reseaudereferencedesantilles|estonia1992|mauritania1999|pitcairn2006|rosssearegion",
    "fehmarnbelt|tongageodeticdatum2005|sthelena(?:tritan|geodeticdatum2015)|referencesystemdeangola|redgeodesicaparamineria",
    "mayottegeodetic|liberiareferenceframe|californiaspatialreferencenetwork|sonatrachreferenceframe|st87ouvea|nakhleghanem|bhetrs89",
  ].join("|")+")");
  // Projeções conferidas em 7.800 sistemas da base EPSG/ESRI (diferença até 2 m). Nas demais o leitor de
  // Shapefile pode deslocar o mapa em quilômetros sem avisar.
  const PROJECAO_LIDA = /^(?:transverse_mercator|gauss_kruger|lambert_conformal_conic(?:_[12]sp(?:_belgium)?)?|albers(?:_conic_equal_area)?|lambert_azimuthal_equal_area|(?:oblique|double|polar)_stereographic|stereographic_south_pole|hotine_oblique_mercator(?:_azimuth_(?:center|natural_origin))?|polyconic|cassini(?:_soldner)?|mercator(?:_1sp|_auxiliary_sphere)?|krovak)$/i;
  const PROJECAO_NAO_LIDA = "A página não lê a projeção deste Shapefile. No QGIS, exporte de novo em EPSG:4326 e envie outra vez. A base carregada foi mantida.";
  // Inspect only projection sidecars before the Shapefile reader chooses a
  // built-in datum shift. Historical local datums can have several regional
  // operations; a CRS name alone does not identify the operation used by a SIG.
  function shapeDatum(prj) {
    if(typeof prj!=="string"||!prj.trim())throw Error("Shapefile sem referência de coordenadas. Inclua o arquivo .prj ou importe GeoJSON convertido para WGS84 no SIG do município.");
    const projecao=/\bPROJECTION\s*\[\s*["']([^"']+)["']/i.exec(prj)?.[1];
    if(projecao&&!PROJECAO_LIDA.test(projecao))
      throw Error(PROJECAO_NAO_LIDA);
    const tokens=prj.replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'/g,s=>" ".repeat(s.length)),
      position=tokens.search(/\b(?:DATUM|ENSEMBLE)\s*\[/i),
      wkt=position<0?null:prj.slice(position).match(/(?:DATUM|ENSEMBLE)\s*\[\s*["']([^"']+)["']/i),
      proj=tokens.match(/\+datum=([^\s]+)/i),datum=wkt?.[1]||proj?.[1]||"",
      name=datum.toLowerCase().replace(/^d_/,"").replace(/[^a-z0-9]/g,""),
      transform=tokens.match(/\bTOWGS84\s*\[([^\]]*)\]/i)||tokens.match(/\+towgs84=([^\s]*)/i);
    if(transform){
      const parts=transform[1].split(",").map(s=>s.trim());
      if(![3,7].includes(parts.length)||parts.some(s=>!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)||!Number.isFinite(Number(s))))
        throw Error("Transformação TOWGS84 inválida no .prj. Use três ou sete parâmetros finitos ou importe GeoJSON convertido para WGS84.");
      return {datum:datum||"declarado no .prj",explicitTransform:true};
    }
    if(DATUM_ATUAL.test(name))return {datum,explicitTransform:false};
    throw Error("Datum local sem transformação explícita no .prj. Para evitar deslocamentos, inclua os parâmetros TOWGS84 usados no SIG ou importe GeoJSON convertido para WGS84. A base carregada foi mantida.");
  }
  async function shapeZipMetadata(buffer) {
    const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer),v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),
      fail=()=>{throw Error("ZIP de Shapefile inválido ou incompatível. Gere um ZIP comum com .shp, .dbf e .prj correspondentes.");},
      within=(p,n)=>Number.isInteger(p)&&p>=0&&n>=0&&p+n<=bytes.length,
      u16=p=>{if(!within(p,2))return fail();return v.getUint16(p,true);},
      u32=p=>{if(!within(p,4))return fail();return v.getUint32(p,true);};
    let end=-1;
    for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)
      if(u32(p)===0x06054b50&&p+22+u16(p+20)===bytes.length){end=p;break;}
    if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))return fail();
    const count=u16(end+10),size=u32(end+12),offset=u32(end+16);
    if(count===65535||count>10000||size===0xffffffff||offset===0xffffffff||offset+size>end)return fail();
    const files=new Map(),decoder=new TextDecoder();let at=offset,total=0;
    for(let i=0;i<count;i++){
      if(!within(at,46)||u32(at)!==0x02014b50)return fail();
      const flags=u16(at+8),method=u16(at+10),crc=u32(at+16),compressed=u32(at+20),length=u32(at+24),
        names=u16(at+28),extra=u16(at+30),comment=u16(at+32),local=u32(at+42);
      if(!within(at+46,names+extra+comment)||at+46+names+extra+comment>offset+size)return fail();
      const name=decoder.decode(bytes.subarray(at+46,at+46+names));at+=46+names+extra+comment;
      if(name.includes('__MACOSX')||!/\.(?:shp|dbf|prj|cpg|json)$/i.test(name))continue;
      if(flags&1||![0,8].includes(method)||length===0xffffffff||compressed===0xffffffff||!within(local,30)||u32(local)!==0x04034b50)return fail();
      const start=local+30+u16(local+26)+u16(local+28);
      if(!within(start,compressed)||start+compressed>offset||u16(local+8)!==method)return fail();
      const key=name.slice(0,-4)+name.slice(-4).toLowerCase();
      if(files.has(key))return fail();
      total+=length;
      if(total>128*1024*1024)throw Error("O conteúdo descompactado do ZIP excede 128 MiB. Divida os dados em setores ou importe GeoJSON menor.");
      files.set(key,{name,start,compressed,length,method,crc});
    }
    function verifyProjection(data,entry){
      let crc=0xffffffff;
      for(const b of data){crc^=b;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
      if(((crc^0xffffffff)>>>0)!==entry.crc)return fail();
      return decoder.decode(data);
    }
    async function projection(entry){
      if(entry.length>65536)throw Error("Arquivo .prj excede 64 KiB. Exporte a referência de coordenadas padrão do SIG.");
      const raw=bytes.subarray(entry.start,entry.start+entry.compressed);
      if(entry.method===0){if(raw.length!==entry.length)return fail();return verifyProjection(raw,entry);}
      let stream;
      try{stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));}
      catch(_){throw Error("Este navegador não consegue ler ZIP compactado. Atualize o navegador ou importe GeoJSON convertido para WGS84.");}
      const reader=stream.getReader(),chunks=[];
      let used=0;
      try{for(;;){const {done,value}=await reader.read();if(done)break;used+=value.length;if(used>65536){await reader.cancel();return fail();}chunks.push(value);}}
      catch(_){await reader.cancel().catch(()=>{});return fail();}finally{reader.releaseLock();}
      if(used!==entry.length)return fail();
      const out=new Uint8Array(used);let k=0;for(const c of chunks){out.set(c,k);k+=c.length;}return verifyProjection(out,entry);
    }
    const result=[];
    for(const [name,entry]of files)if(name.endsWith('.shp')){
      const prj=files.get(name.slice(0,-4)+'.prj');
      if(!prj)throw Error("Shapefile sem referência de coordenadas. Inclua o arquivo .prj ou importe GeoJSON convertido para WGS84 no SIG do município.");
      result.push({file:entry.name,...shapeDatum(await projection(prj))});
    }
    return result;
  }

  // ---- Leitura de arquivos de mapa: o formato é reconhecido pelo conteúdo, não pela extensão ----
  const ZIP_MAX = 128 * 1024 * 1024;
  const ERRO_APPLE = "Arquivo do Numbers ou do Pages, da Apple: a página não lê este formato. No menu Arquivo, escolha Exportar para Excel ou Word, e envie o arquivo novo.",
    ERRO_ATALHO = "Este arquivo é só um atalho do Google Planilhas. Abra a planilha, escolha Arquivo, Fazer download, Microsoft Excel (.xlsx), e envie o arquivo baixado.";
  const ERRO_DOCUMENTO = "A página não lê PDF nem o Word antigo (.doc). Copie a tabela para o Excel, ou salve o documento em .docx, e envie o arquivo novo.";
  const FOTO_SEM_LUGAR = "A foto não traz a localização. O WhatsApp e alguns celulares apagam esse dado: envie a foto original, tirada com a localização da câmera ligada.";
  const ERRO_FORMATO = "Não reconheci este arquivo. Envie GeoJSON, GeoPackage, Shapefile, FlatGeobuf, GeoParquet, GML, KML ou KMZ (Google Earth), GPX, DXF (CAD), geodatabase (ZIP), MapInfo (.tab ou .mif), recorte do OpenStreetMap (.osm ou .osm.pbf) ou planilha (Excel ou CSV) com latitude e longitude.";
  // enganos comuns: o projeto do QGIS ou do ArcGIS no lugar do mapa, e formatos que o navegador não abre
  const PROJETO = /\.(qgs|qgz|qml|qlr|mxd|aprx|lyrx?)$/i, OUTRO_SIG = /\.(gdb|mbtiles|pmtiles|e00|mdb)$/i,
    ERRO_PROJETO = "O arquivo é o projeto ou o estilo do programa de mapas, que só aponta para a camada. No QGIS, clique na camada com o botão direito, escolha Exportar e envie em GeoPackage ou GeoJSON.",
    ERRO_OUTRO_SIG = "A página não lê este formato (geodatabase antigo em .mdb ou mosaico de mapa). Abra no QGIS, exporte a camada em GeoPackage ou GeoJSON e envie o arquivo novo.";
  const XML_LOCAL = (no, nome) => [...no.children].filter(x => x.localName === nome);
  // UTF-8 (com ou sem marca), UTF-16 com marca e, se não for UTF-8 válido, a codificação antiga do Windows.
  function textoDe(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
    if (bytes.length > 7 && [1,3,5,7].every(i => !bytes[i] && bytes[i-1])) return new TextDecoder("utf-16le").decode(bytes); // UTF-16 sem marca
    try { return new TextDecoder("utf-8", {fatal:true}).decode(bytes); }
    catch (_) { return new TextDecoder("windows-1252").decode(bytes); }
  }
  // UTM para longitude/latitude, e o caminho de volta, para ler relevo em UTM.
  function deUTM(fuso, sul) {
    const T = tmerc(6378137,1/298.257222101,.9996), lon0 = fuso*6-183;
    return ([x,y]) => { const [l,p] = T.volta([x-5e5,y-(sul ? 1e7 : 0)]); return [lon0+l*180/Math.PI,p*180/Math.PI]; };
  }
  function paraUTM(fuso, sul) {
    const T = tmerc(6378137,1/298.257222101,.9996), lon0 = fuso*6-183;
    return ([lon,lat]) => { const [x,y] = T.ida([(lon-lon0)*Math.PI/180,lat*Math.PI/180]); return [5e5+x,(sul ? 1e7 : 0)+y]; };
  }
  // SIRGAS 2000, ETRS89, NAD83 (e versões), RGF93, SWEREF99, GDA94/2020, NZGD2000, JGD2000/2011, KGD2002, CGCS2000, MAGNA, POSGAR
  const GRAUS_ATUAIS = new Set([4674,4258,4269,4617,4759,6318,4171,4619,4283,7844,4167,4612,6668,4737,4490,4686,5340]);
  // [fuso, sul] dos sistemas UTM sobre WGS84, SIRGAS 2000, ETRS89, NAD83, GDA94 e GDA2020; null nos demais.
  // Finlândia (3067) e Suécia (3006) usam os fusos 35 e 33 com nome próprio.
  function utmDe(c) {
    for (const [de,ate,zero,sul] of [[32601,32660,32600,false],[32701,32760,32700,true],[31965,31976,31954,false],[31977,31985,31960,true],
      [25828,25838,25800,false],[26901,26923,26900,false],[28348,28358,28300,true],[7846,7859,7800,true],[3067,3067,3032,false],[3006,3006,2973,false]])
      if (c >= de && c <= ate) return [c-zero,sul];
    return null;
  }
  // Referência de um GeoTIFF: {graus:true}, {codigo, ida, volta} para as projeções conhecidas, ou null se a página não converte.
  function referenciaRaster(chaves) {
    const p = chaves.ProjectedCSTypeGeoKey, c = COM_ALTITUDE[p] || p, g = chaves.GeographicTypeGeoKey, u = PES_CHAVE[chaves.ProjLinearUnitsGeoKey];
    // o arquivo pode guardar em pés uma projeção cujo código é em metros: vale a unidade escrita nele
    const naUnidade = r => { const de = r.um || 1; return !u || Math.abs(u-de) < 1e-9 ? r : {...r,um:u,ida:v => r.ida(v).map(x => x*de/u),volta:([x,y]) => r.volta([x*u/de,y*u/de])}; };
    if (!c && defineAntiga(g)) return {codigo:g,...projeta("+proj="+defineAntiga(g))};
    if (!c) return g === 4326 || GRAUS_ATUAIS.has(g) ? {graus:true} : null;
    if (c === 3857) return {codigo:c,volta:conversorCRS("EPSG:3857"),ida:([lon,lat]) => [lon*Math.PI/180*6378137,Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))*6378137]};
    const utm = utmDe(c);
    if (utm) return naUnidade({codigo:c,ida:paraUTM(...utm),volta:deUTM(...utm)});
    const nacional = defineNacional("EPSG:"+c);
    if (nacional) return naUnidade({codigo:c,...projeta(nacional)});
    // sem código: vale o texto da referência (o ArcGIS escreve ali o .prj inteiro) ou, sem ele, os números da projeção
    const texto = String(chaves.PCSCitationGeoKey || "")+" "+String(chaves.GTCitationGeoKey || ""), wkt = c === 32767 && /PROJCS\s*\[[\s\S]*/i.exec(texto)?.[0], solta = c === 32767 && /\+proj=[^|\0]*/.exec(texto)?.[0];
    try { const d = solta || wkt && dePRJ(wkt) || c === 32767 && !wkt && dasChaves(chaves); return d ? {codigo:null,...projeta(d)} : null; } catch (_) { return null; }
  }
  // Projeção descrita número a número no GeoTIFF, como o GDAL e o ArcGIS gravam quando ela não tem código.
  const PES_CHAVE = {9001:1,9002:.3048,9003:1200/3937};
  function dasChaves(k) {
    const g = k.GeographicTypeGeoKey, datum = k.GeogGeodeticDatumGeoKey, tipo = {1:"tmerc",8:"lcc",9:"lcc",10:"laea",11:"aea",15:"stere"}[k.ProjCoordTransGeoKey], u = PES_CHAVE[k.ProjLinearUnitsGeoKey];
    // só sobre datum atual, medido de Greenwich e em graus
    if (!tipo || !u || !(g === 4326 || GRAUS_ATUAIS.has(g) || (g === undefined || g === 32767) && [6326,6269,6258,6674].includes(datum))
      || ![undefined,8901].includes(k.GeogPrimeMeridianGeoKey) || ![undefined,9102].includes(k.GeogAngularUnitsGeoKey)) return null;
    const n = (...nomes) => nomes.map(x => k[x]).find(Number.isFinite), lat = n("ProjFalseOriginLatGeoKey","ProjNatOriginLatGeoKey","ProjCenterLatGeoKey"), lon = n("ProjFalseOriginLongGeoKey","ProjNatOriginLongGeoKey","ProjCenterLongGeoKey","ProjStraightVertPoleLongGeoKey"),
      a = n("ProjStdParallel1GeoKey"), b = n("ProjStdParallel2GeoKey"), escala = n("ProjScaleAtNatOriginGeoKey","ProjScaleAtCenterGeoKey");
    if (![lat,lon].every(Number.isFinite) || tipo === "aea" && !Number.isFinite(a) || k.ProjCoordTransGeoKey === 8 && !Number.isFinite(a)) return null;
    const x = `+x_0=${(n("ProjFalseEastingGeoKey") || 0)*u} +y_0=${(n("ProjFalseNorthingGeoKey") || 0)*u} +ellps=WGS84 +to_meter=${u}`;
    if (tipo === "stere") return `+proj=stere +lat_0=${lat < 0 ? -90 : 90} +lon_0=${lon} ${Math.abs(lat) === 90 ? "+k="+(escala ?? 1) : "+lat_ts="+lat} ${x}`;
    return `+proj=${tipo} +lat_0=${lat} +lon_0=${lon} +x_0=${(n("ProjFalseOriginEastingGeoKey","ProjFalseEastingGeoKey","ProjCenterEastingGeoKey") || 0)*u} +y_0=${(n("ProjFalseOriginNorthingGeoKey","ProjFalseNorthingGeoKey","ProjCenterNorthingGeoKey") || 0)*u}`
      +(tipo === "tmerc" || k.ProjCoordTransGeoKey === 9 ? ` +k=${escala ?? 1}` : "")+(k.ProjCoordTransGeoKey === 9 ? ` +lat_1=${lat}` : tipo === "lcc" || tipo === "aea" ? ` +lat_1=${a} +lat_2=${b ?? a}` : "")+" +ellps=GRS80 +to_meter="+u;
  }
  // O .prj que acompanha o relevo, como definição de projeção; "" quando está em graus. Referência antiga (Reino Unido, Holanda,
  // Suíça) vale quando projeção, elipse e datum são os oficiais do país, que a tabela NACIONAIS já traz com a troca de datum.
  const DATUM_DO_PAIS = {27700:/osgb|ordnancesurvey/,28992:/amersfoort/,2056:/ch1903/,21781:/ch1903/,31370:/belge/,5514:/jtsk|hermannskogel|trigonometric/,3003:/montemario|rome/,3004:/montemario|rome/,31287:/mgi|hermannskogel|militar/,2100:/ggrs|greek/,23700:/hungarian|hd72/,3844:/dealul|pulkovo|1970/,2039:/israel/,2326:/hongkong/};
  // Pé internacional (0,3048 m) e pé de agrimensura dos EUA (1200/3937 m): quanto vale em metros; null nas outras unidades.
  const PES = [.3048,1200/3937], PE_ESCRITO = /^(?:ft|foot|feet|international[ _-]?(?:foot|feet)|(?:us|u\.s\.)[ _-]?(?:survey[ _-]?)?(?:ft|foot|feet)|(?:us[ _-]?)?survey[ _-]?(?:ft|foot|feet)|ft[ _-]?us|foot_us)$/i;
  const peEmMetros = u => typeof u === "string" ? PE_ESCRITO.test(u.trim()) ? PES[/us|u\.s|survey/i.test(u) ? 1 : 0] : null : u === 9002 ? PES[0] : u === 9003 ? PES[1] : null;
  const unidadeVertical = prj => { const v = +(/\bVERT(?:_CS|CS|CRS)\s*\[[\s\S]*?\bUNIT\s*\[\s*"[^"]*"\s*,\s*([-+.\deE]+)/i.exec(prj)?.[1] ?? 1); return PES.find(p => Math.abs(p-v) < 5e-8) ?? v; };
  // Unidade das cotas de um GeoTIFF, em metros: pela chave de unidade ou, quando ela falta, pelo código e pelo nome da referência
  // de altitude, que é como o GDAL grava. 1 quando o arquivo não diz nada; null quando a unidade não é metro nem pé.
  const ALTITUDE_PES = {6130:0,6131:0,6132:0,8050:0,8228:0,5702:1,5754:1,6360:1,8052:1,10919:1}, FUNDO = "Este arquivo é de profundidade da água, em que o número cresce para baixo, e não de altitude do terreno. Envie um modelo de altitude.",
    PROFUNDIDADE = new Set([5336,5612,5614,5706,5715,5734,5739,5789,5831,5861,5862,5863,5864,5865,5866,5867,5873,6357,6358,6359,7976,8051,8053,8358,8378,8897,9287,9288,9672,10150,10151,10349,10364,10370,10371,10372,10373,10374,10375,10376,10377,10378,10379,10547,10548,10549,10550,10551,10552,10649,10650,10678]);
  function unidadeDaCota(chaves) {
    const u = chaves.VerticalUnitsGeoKey, c = chaves.VerticalCSTypeGeoKey, nome = String(chaves.VerticalCitationGeoKey || "")+" "+(/\+(.*)/s.exec(String(chaves.GTCitationGeoKey || ""))?.[1] || "");
    if (PROFUNDIDADE.has(c) || /\bdepth\b/i.test(nome)) throw Error(FUNDO);
    if (u != null) return u === 9001 ? 1 : peEmMetros(u);
    if (c in ALTITUDE_PES) return PES[ALTITUDE_PES[c]];
    return /ft[ _-]?us\b|\bus[ _-]?ft\b|survey (?:foot|feet)/i.test(nome) ? PES[1] : /\b(?:ft|foot|feet)\b/i.test(nome) ? PES[0] : 1;
  }
  // o arquivo diz que as cotas são em metros (e não só deixa de dizer): pela unidade ou pelo código da referência de altitude.
  // De 5001 a 5106 são códigos antigos do GeoTIFF, sem unidade; 32767 é "definida pelo usuário".
  const cotaEmMetros = ({VerticalUnitsGeoKey:u,VerticalCSTypeGeoKey:c}) => u != null ? u === 9001 : c > 1024 && c < 32767 && !(c > 5000 && c < 5200) && !(c in ALTITUDE_PES);
  // O .prj no formato novo (WKT2, de 2015 e 2019) passa para o antigo, que é o que esta página e o leitor de Shapefile entendem.
  // Devolve o texto como veio se já é o antigo, ou se traz algo que não tem par no antigo (quem lê explica a recusa).
  const METODO_WKT = {"transverse mercator":"Transverse_Mercator","lambert conic conformal (2sp)":"Lambert_Conformal_Conic_2SP","lambert conic conformal (1sp)":"Lambert_Conformal_Conic_1SP","lambert conic conformal (2sp belgium)":"Lambert_Conformal_Conic_2SP_Belgium","albers equal area":"Albers_Conic_Equal_Area","lambert azimuthal equal area":"Lambert_Azimuthal_Equal_Area","oblique stereographic":"Oblique_Stereographic","american polyconic":"Polyconic","hotine oblique mercator (variant b)":"Hotine_Oblique_Mercator_Azimuth_Center","popular visualisation pseudo mercator":"Mercator_Auxiliary_Sphere","krovak (north orientated)":"Krovak","polar stereographic (variant a)":"Polar_Stereographic","polar stereographic (variant b)":"Polar_Stereographic","mercator (variant a)":"Mercator_1SP","mercator (variant b)":"Mercator_2SP"},
    PARAMETRO_WKT = [[/^latitude of (?:natural|false) origin$/,"latitude_of_origin"],[/^longitude of (?:natural|false) origin$/,"central_meridian"],[/^latitude of standard parallel$/,"latitude_of_origin"],[/^latitude of projection centre$/,"latitude_of_center"],[/^longitude of (?:projection centre|origin)$/,"longitude_of_center"],[/^latitude of 1st standard parallel$/,"standard_parallel_1"],[/^latitude of 2nd standard parallel$/,"standard_parallel_2"],[/^scale factor/,"scale_factor"],[/^(?:false easting|easting at)/,"false_easting"],[/^(?:false northing|northing at)/,"false_northing"],[/^(?:azimuth of initial line|azimuth at projection centre|co-latitude of cone axis)$/,"azimuth"],[/^angle from rectified/,"rectified_grid_angle"],[/^latitude of pseudo standard parallel$/,"pseudo_standard_parallel_1"]];
  const WKT2 = /^\s*(?:PROJ|GEOG|GEOD|COMPOUND|BOUND)(?:ETIC|RAPHIC|ECTED)?CRS\s*\[/i;
  function wkt1(texto) {
    if (!WKT2.test(String(texto || ""))) return texto;
    let i = 0; const no = () => {
      const m = /^\s*([A-Za-z_]\w*)\s*\[/.exec(texto.slice(i,i+80)); if (!m) return null; i += m[0].length; const r = {n:m[1].toUpperCase(),v:[],f:[]};
      for (;;) {
        while (/[\s,]/.test(texto[i] || "")) i++;
        if (i >= texto.length) throw Error(); if (texto[i] === "]") { i++; return r; }
        if (texto[i] === '"') { let s = ""; for (i++;i < texto.length;i++) { if (texto[i] === '"') { if (texto[i+1] !== '"') break; i++; } s += texto[i]; } i++; r.v.push(s); continue; }
        const x = no(); if (x) { r.f.push(x); continue; }
        const v = /^[^\],\s[]+/.exec(texto.slice(i,i+80)); if (!v) throw Error(); i += v[0].length; r.v.push(v[0]);
      }
    }, acha = (x,...ns) => x?.f.find(y => ns.includes(y.n)), nome = s => '"'+String(s).replace(/"/g,"").replace(/ ensemble$/i,"").replace(/[^\w.+-]+/g,"_").replace(/_$/,"")+'"', junta = (n,...l) => `${n}[${l.filter(x => x != null).join(",")}]`,
      unidade = x => { const u = acha(x,"LENGTHUNIT","UNIT") || x.f.filter(y => y.n === "AXIS").map(y => acha(y,"LENGTHUNIT","UNIT")).find(Boolean); return u ? [u.v[0],+u.v[1]] : ["metre",1]; };
    const geo = (x,troca) => {
      const d = acha(x,"DATUM","ENSEMBLE","GEODETICDATUM","TRF"), e = acha(d,"ELLIPSOID","SPHEROID"), m = acha(x,"PRIMEM"), g = x.n.startsWith("BASE") ? null : acha(x,"ANGLEUNIT","UNIT") || x.f.filter(y => y.n === "AXIS").map(y => acha(y,"ANGLEUNIT","UNIT")).find(Boolean);
      if (g && Math.abs(g.v[1]-Math.PI/180) > 1e-9) throw Error(); // grados e radianos não são graus
      if (!e || +(acha(e,"LENGTHUNIT")?.v[1] ?? 1) !== 1) throw Error();
      return junta("GEOGCS",nome(x.v[0]),junta("DATUM",nome(d.v[0]),junta("SPHEROID",nome(e.v[0]),e.v[1],e.v[2]),troca && `TOWGS84[${troca}]`),`PRIMEM["${m ? m.v[0] : "Greenwich"}",${m?.v[1] || 0}]`,'UNIT["degree",0.0174532925199433]');
    }, plana = (x,troca) => {
      const base = acha(x,"BASEGEOGCRS","BASEGEODCRS"), c = acha(x,"CONVERSION"), metodo = METODO_WKT[acha(c,"METHOD","PROJECTION").v[0].toLowerCase()], [nu,u] = unidade(x); if (!metodo) throw Error();
      return junta("PROJCS",nome(x.v[0]),geo(base,troca),`PROJECTION["${metodo}"]`,...c.f.filter(p => p.n === "PARAMETER").map(p => {
        const k = PARAMETRO_WKT.find(([r]) => r.test(p.v[0].toLowerCase()))?.[1].replace(/^longitude_of_center$/,x => metodo === "Polar_Stereographic" ? "central_meridian" : x), ang = acha(p,"ANGLEUNIT"), un = acha(p,"LENGTHUNIT"); if (!k || !Number.isFinite(+p.v[1])) throw Error();
        return `PARAMETER["${k}",${ang ? +(p.v[1]*ang.v[1]*180/Math.PI).toFixed(12) : un && +un.v[1] !== u ? p.v[1]*un.v[1]/u : p.v[1]}]`;
      }),`UNIT["${nu}",${u}]`);
    }, passa = (x,troca) => {
      if (/^GEO/.test(x.n)) return geo(x,troca);
      if (/^PROJ/.test(x.n)) return plana(x,troca);
      if (x.n === "COMPOUNDCRS") {
        const [h,v] = x.f, eixo = acha(v,"AXIS"); if (!/^VERT/.test(v?.n)) throw Error(); const [nu,u] = unidade(v);
        return junta("COMPD_CS",nome(x.v[0]),passa(h,troca),`VERT_CS[${nome(v.v[0])},VERT_DATUM[${nome(v.v[0])},2005],UNIT["${nu}",${u}],AXIS["H",${eixo?.v.some(y => /^down$/i.test(y)) ? "DOWN" : "UP"}]]`);
      }
      if (x.n === "BOUNDCRS") {
        const a = acha(x,"ABRIDGEDTRANSFORMATION"), m = acha(a,"METHOD").v[0], p = a.f.filter(y => y.n === "PARAMETER").map(y => +y.v[1]); if (!/geocentric translations|position vector/i.test(m) || ![3,7].includes(p.length)) throw Error();
        if (p.length === 7) p[6] = +((p[6]-1)*1e6).toFixed(9); return passa(acha(x,"SOURCECRS").f[0],p.join(","));
      }
      throw Error();
    };
    try { return passa(no()); } catch (_) { return texto; }
  }
  // comPes: quem chama converte as cotas em pés; os outros continuam recusando
  function dePRJ(prj, comPes = false) {
    prj = wkt1(prj);
    const RUIM = "A página não reconhece a referência do arquivo .prj deste relevo. No QGIS, use Raster, Projeções, Reprojetar, escolha EPSG:4326 e envie o arquivo novo.";
    const datum = () => { try { return shapeDatum(prj.replace(/\bPROJECTION\s*\[\s*"[^"]*"/i,'PROJECTION["Transverse_Mercator"')); } catch (_) { throw Error(RUIM); } }, nome = /\bPROJECTION\s*\[\s*"([^"]+)"/i.exec(prj)?.[1]?.toLowerCase(),
      perto = (a,b,d) => Math.abs((a || 0)-(b || 0)) < d, unidade = t => /\bUNIT\s*\[\s*"[^"]*"\s*,\s*([-+.\deE]+)/i.exec(t)?.[1], declarada = /TOWGS84\s*\[([^\]]*)\]/i.exec(prj)?.[1].replace(/\s/g,""), nomeDatum = (/\bDATUM\s*\[\s*"([^"]*)"/i.exec(prj)?.[1] || "").toLowerCase().replace(/^d_/,"").replace(/[^a-z0-9]/g,"");
    const v = {}, grados = perto(unidade(prj),Math.PI/200,1e-9), chave = {latitude_of_origin:"lat_0",latitude_of_center:"lat_0",central_meridian:"lon_0",longitude_of_center:"lon_0",longitude_of_origin:"lon_0",standard_parallel_1:"lat_1",standard_parallel_2:"lat_2",scale_factor:"k",false_easting:"x_0",false_northing:"y_0"};
    for (const m of prj.matchAll(/\bPARAMETER\s*\[\s*"([^"]+)"\s*,\s*([-+.\deE]+)/gi)) { const k = chave[m[1].toLowerCase()]; if (k) v[k] = +m[2]; }
    if (grados) for (const k of ["lat_0","lon_0","lat_1","lat_2"]) if (k in v) v[k] *= .9;
    // o mesmo datum tem números diferentes em cada país (ED50, MGI 1901): vale o do país que usa esta projeção
    const ehDele = a => nome && [...a.codigos.values()].some(({d}) => { if (d === "G") return false; const o = {}; for (const m of formaDe(d).matchAll(/\+(\w+)=(\S+)/g)) o[m[1]] = +m[2]; return ["lat_0","lon_0"].every(k => perto(o[k],v[k],1e-5)) && ["x_0","y_0"].every(k => perto(o[k],v[k],.01)) && perto(o.k ?? 1,v.k ?? 1,1e-8); }),
      doPais = declarada ? [] : locais().filter(a => a.datum.test(nomeDatum)), antiga = !declarada && (Object.values(ANTIGAS).find(a => a.datum.test(nomeDatum)) || (doPais.length > 1 ? doPais.find(a => ehDele(a)) : doPais[0])), troca = antiga ? antiga.troca : declarada, elipse = /\bSPHEROID\s*\[\s*"[^"]*"\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(prj),
      meridiano = +(/\bPRIMEM\s*\[\s*"[^"]*"\s*,\s*([-+.\deE]+)/i.exec(prj)?.[1] || 0), greenwich = !meridiano, altura = /\bVERT(?:_CS|CS|CRS)\s*\[[\s\S]*/i.exec(prj)?.[0];
    if (altura && /AXIS\s*\[[^\]]*\bDOWN\b|"Direction"\s*,\s*-1/i.test(altura)) throw Error(FUNDO);
    if (altura && !perto(unidade(altura) ?? 1,1,1e-9) && !(comPes && PES.includes(unidadeVertical(prj)))) throw Error("O .prj deste relevo diz que as cotas não estão em metros. Converta as cotas para metros antes de importar.");
    if (!nome) { 
      // em graus, só o que já é WGS84 na prática: a página não desloca datum antigo nem conta de outro meridiano
      if (!/^\s*(?:COMPD_CS\s*\[\s*"[^"]*"\s*,\s*)?GEOG(CS|CRS)\b/i.test(prj) || !greenwich || !perto(unidade(prj),Math.PI/180,1e-6)) throw Error(RUIM);
      if (!antiga) datum(); if (!troca?.split(",").some(x => +x)) return "";
      if (!elipse) throw Error(RUIM); return `+proj=longlat +a=${elipse[1]} +rf=${elipse[2]} +towgs84=${troca}`; }
    if (Object.values(v).some(x => !Number.isFinite(x))) throw Error(RUIM);
    const proj = /^(transverse_mercator|gauss_kruger)$/.test(nome) ? "tmerc" : /^lambert_conformal_conic/.test(nome) ? "lcc" : /^albers/.test(nome) ? "aea" : nome === "lambert_azimuthal_equal_area" ? "laea" : /^(oblique|double)_stereographic$/.test(nome) ? "sterea" : /^hotine_oblique_mercator/.test(nome) ? "somerc" : nome === "polyconic" ? "poly"
      : nome === "mercator_auxiliary_sphere" || nome === "mercator_1sp" && /\+a=6378137(?:\.0)? \+b=6378137(?:\.0)?\s/.test(prj) ? "webmerc" : /^mercator(?:_[12]sp)?$/.test(nome) ? "merc" : /^(?:polar_)?stereographic(?:_(?:north|south)_pole)?$/.test(nome) ? "stere" : nome;
    if (!elipse || !greenwich && !(antiga && perto(meridiano,2.33722917,1e-6))) throw Error(RUIM); // a França conta a longitude a partir de Paris
    if (!greenwich) v.lon_0 = (v.lon_0 || 0)+meridiano;
    const u = +(unidade(prj.slice(prj.search(/\bPROJECTION\s*\[/i)).replace(/\bVERT(?:_CS|CS|CRS)\s*\[[\s\S]*/i,"")) ?? NaN), metro = perto(u,1,1e-9) ? 1 : PES.find(p => perto(p,u,5e-8)); // metro ou pé: nos EUA o relevo costuma vir em pés
    if (!metro) throw Error(RUIM);
    for (const k of ["x_0","y_0"]) if (k in v) v[k] *= metro;
    const paralelos = o => [+(o.lat_1 ?? o.lat_0 ?? 0),+(o.lat_2 ?? o.lat_1 ?? o.lat_0 ?? 0)].sort((a,b) => a-b), pais = (/\bDATUM\s*\[\s*"([^"]*)"/i.exec(prj)?.[1] || "").toLowerCase().replace(/[^a-z0-9]/g,""),
      oficial = Object.entries(NACIONAIS).find(([c,d]) => {
        const [p,...r] = d.split(/\s+/), o = Object.fromEntries(r.map(x => x.slice(1).split("="))), [a,rf] = ELIPSES[o.ellps], cone = p === "lcc" || p === "aea";
        return p === proj && ["lat_0","lon_0"].every(k => perto(o[k],v[k],1e-5)) && perto(o.x_0,v.x_0,.01) && perto(o.y_0,v.y_0,.01) && perto(o.k ?? o.k_0 ?? 1,v.k ?? 1,1e-8)
          && (!cone || paralelos(o).every((x,i) => perto(x,paralelos(v)[i],1e-5))) && perto(a,elipse[1],.01) && perto(rf,elipse[2],1e-4) && (!DATUM_DO_PAIS[c] || DATUM_DO_PAIS[c].test(pais));
      })?.[1];
    if (declarada) datum(); // confere os números da troca de datum
    const pe = metro === 1 ? "" : " +to_meter="+metro;
    if (oficial) return "+proj="+(troca ? oficial.replace(/ \+towgs84=\S+/,"")+" +towgs84="+troca : oficial)+pe;
    if (!antiga) datum();
    if (proj === "webmerc" && (v.lat_1 || v.lat_0 || +(/"Auxiliary_Sphere_Type"\s*,\s*([\d.]+)/i.exec(prj)?.[1] || 0))) throw Error(RUIM);
    if (proj === "merc") { if (v.lat_0) throw Error(RUIM); if (v.lat_1) v.lat_ts = v.lat_1; delete v.lat_1; }
    if (proj === "stere") {
      // o ArcGIS diz o polo no nome; o GDAL põe a latitude sem deformação no lugar da origem
      const sul = /south_pole/.test(nome), certa = /_pole$/.test(nome) ? v.lat_1 : Math.abs(v.lat_0) < 90 && /^polar/.test(nome) ? v.lat_0 : null;
      if (certa != null && Math.abs(certa) < 90) v.lat_ts = certa; if (/_pole$/.test(nome) || certa != null) v.lat_0 = sul || certa < 0 ? -90 : 90; delete v.lat_1;
      if (Math.abs(v.lat_0) !== 90) throw Error(RUIM);
    }
    if (!["tmerc","lcc","aea","laea","sterea","poly","webmerc","merc","stere"].includes(proj) || !("lon_0" in v) || /^(?:lcc|aea|laea|sterea|poly)$/.test(proj) && !("lat_0" in v) || (proj === "aea" || /_2sp/.test(nome)) && !("lat_1" in v && "lat_2" in v)) throw Error(RUIM); // sem um dado essencial, o mapa cairia noutro lugar
    return `+proj=${proj} `+Object.entries(v).map(([k,x]) => `+${k}=${x}`).join(" ")+` +a=${elipse[1]} +rf=${elipse[2]}`+pe+(troca ? " +towgs84="+troca : "");
  }
  // Grade de texto: ESRI/QGIS (.asc, .txt), Surfer (.grd) e pontos x y z em grade regular (.xyz, .csv). Lê byte a byte, sem
  // montar o texto inteiro. Devolve {width, height, values, bbox} nas unidades do arquivo, ou null se não for uma grade.
  function gradeDeTexto(b) {
    let i = 0; const n = b.length, inicio = new TextDecoder("windows-1252").decode(b.subarray(0,2000));
    const esri = /^\uFEFF?(?:ï»¿)?\s*ncols\s/i.test(inicio) || /^\s*(?:nrows|xll\w+)\s[\s\S]*\bncols\s/i.test(inicio), surfer = /^\s*DSAA\s/.test(inicio), xyz = !esri && !surfer;
    // na grade ESRI e Surfer os números vêm separados por espaço, então a vírgula é decimal; nos pontos, só quando não há ponto e outro sinal separa
    const amostra = inicio.replace(/[^\n]*$/,"") || inicio, decimal = !xyz || !/\d\.\d/.test(amostra) && /[ \t;]-?\d+,\d/.test(amostra) ? 44 : 0,
      fimDe = c => c <= 32 || c === 59 || c === 44 && !decimal;
    const numero = () => {
      while (i < n && fimDe(b[i])) i++;
      if (i >= n) return undefined;
      let s = 1, x = 0, casas = 0, ponto = false, d = 0; const de = i;
      if (b[i] === 45) { s = -1; i++; } else if (b[i] === 43) i++;
      for (;i<n;i++) { const c = b[i]; if (c >= 48 && c <= 57) { x = x*10+c-48; d++; if (ponto) casas++; } else if (!ponto && (c === 46 || c === decimal)) ponto = true; else break; }
      if (d && (i >= n || fimDe(b[i])) && d < 16) return s*x/10**casas;
      while (i < n && !fimDe(b[i])) i++;
      const t = new TextDecoder().decode(b.subarray(de,i)).replace(",","."); return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ? Number(t) : NaN;
    };
    const CORTADO = () => Error("O arquivo de relevo está incompleto: faltam cotas no fim. Baixe de novo e envie outra vez."), CABECA = () => Error("O cabeçalho da grade de relevo está incompleto. Exporte de novo e envie outra vez."), GRANDE = () => Error("O relevo tem células demais para o navegador. No QGIS, recorte a sua região e envie o arquivo menor.");
    if (/^DS[BR]B/.test(inicio)) return gradeSurfer(b);
    if (esri || surfer) {
      let width, height, bbox, nodata = -9999;
      if (surfer) {
        i = inicio.indexOf("DSAA")+4; width = numero(); height = numero();
        const [w,e,s,nn] = [numero(),numero(),numero(),numero()], dx = (e-w)/(width-1), dy = (nn-s)/(height-1); numero(); numero(); bbox = [w-dx/2,s-dy/2,e+dx/2,nn+dy/2]; nodata = 1.70141e38;
      } else {
        const c = {}; let m; const linha = /^(?:\uFEFF|ï»¿)?[ \t]*([a-z_]+)[ \t]+([-+.,\deE]+|nan)[ \t]*\r?\n/i; let resto = inicio;
        while ((m = linha.exec(resto))) { c[m[1].toLowerCase()] = Number(m[2].replace(",",".")); resto = resto.slice(m[0].length); i += m[0].length; }
        width = c.ncols; height = c.nrows; const dx = c.cellsize ?? c.dx, dy = c.cellsize ?? c.dy, w = c.xllcorner ?? c.xllcenter-dx/2, s = c.yllcorner ?? c.yllcenter-dy/2;
        if ("nodata_value" in c) nodata = c.nodata_value; else if ("nodata" in c) nodata = c.nodata; bbox = [w,s,w+width*dx,s+height*dy];
      }
      if (!(width > 1 && height > 1 && Number.isInteger(width) && Number.isInteger(height)) || !bbox.every(Number.isFinite) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) throw CABECA();
      if (width*height > 6e7) throw GRANDE();
      const values = new Float32Array(width*height);
      for (let k=0;k<values.length;k++) { const x = numero(); if (x === undefined) throw CORTADO(); const at = surfer ? (height-1-Math.floor(k/width))*width+k%width : k; values[at] = x === nodata || surfer && x > 1e38 ? NaN : x; }
      if (numero() !== undefined) throw CABECA(); // sobraram cotas: largura ou altura erradas no cabeçalho
      return {width,height,values,bbox};
    }
    // pontos: pula o cabeçalho e confere que cada linha traz três números
    const primeira = amostra.split(/\r?\n/).findIndex(l => /^\s*[-+]?\d/.test(l)); if (primeira < 0 || primeira > 5) return null;
    for (let k=0;k<primeira;k++) i = b.indexOf(10,i)+1;
    const linha = amostra.split(/\r?\n/)[primeira].trim().split(decimal ? /[ \t;]+/ : /[ \t;,]+/); if (linha.length !== 3 || !linha.every(x => Number.isFinite(Number(x.replace(",","."))))) return null;
    let cap = 1<<16, p = new Float64Array(cap*3), k = 0;
    for (;;) { const x = numero(); if (x === undefined) break; const y = numero(), z = numero(); if (z === undefined || !Number.isFinite(x+y)) return null; if (k === cap) { if (cap > 5e7) throw GRANDE(); const q = new Float64Array((cap *= 2)*3); q.set(p); p = q; } p[3*k] = x; p[3*k+1] = y; p[3*k+2] = z; k++; }
    if (k < 9) return null;
    const passo = c => { let a = Infinity, z = -Infinity; for (let j=0;j<k;j++) { const v = p[3*j+c]; if (v < a) a = v; if (v > z) z = v; } let d = Infinity, ant = p[c]; for (let j=1;j<k;j++) { const v = p[3*j+c], q = Math.abs(v-ant); if (q > (z-a)*1e-7 && q < d) d = q; ant = v; } return [a,z,(z-a)/Math.round((z-a)/d)]; },
      [x0,x1,dx] = passo(0), [y0,y1,dy] = passo(1), width = Math.round((x1-x0)/dx)+1, height = Math.round((y1-y0)/dy)+1, SOLTOS = "Os pontos de altitude não formam uma grade regular. No QGIS, gere um raster com eles (Interpolação) e envie o GeoTIFF.";
    if (!(width > 1 && height > 1) || width*height > 6e7 || width*height > 20*k) throw Error(SOLTOS);
    const values = new Float32Array(width*height).fill(NaN);
    for (let j=0;j<k;j++) { const c = (p[3*j]-x0)/dx, r = (y1-p[3*j+1])/dy, z = p[3*j+2]; if (Math.abs(c-Math.round(c)) > .05 || Math.abs(r-Math.round(r)) > .05) throw Error(SOLTOS); values[Math.round(r)*width+Math.round(c)] = z <= -9999 ? NaN : z; }
    return {width,height,values,bbox:[x0-dx/2,y0-dy/2,x1+dx/2,y1+dy/2]};
  }
  // Grade em metros sem .prj: entre UTM e as referências nacionais, vale a única que põe o relevo em cima da área marcada.
  function referenciaPelaArea([x0,y0,x1,y1], caixa) {
    const c = [(caixa[0]+caixa[2])/2,(caixa[1]+caixa[3])/2], z = Math.floor((c[0]+180)/6)+1, UTM = (f,sul) => `+proj=tmerc +lat_0=0 +lon_0=${f*6-183} +k=0.9996 +x_0=500000 +y_0=${sul ? 1e7 : 0} +ellps=GRS80`,
      dentro = d => { const [a,b,e,g] = envolve(caixa,projeta(d).ida); return a <= x1 && e >= x0 && b <= y1 && g >= y0; }, // o quadro pode ser menor que a área
      nomes = [...[-3,-2,-1,0,1,2,3].flatMap(d => [false,true].map(sul => UTM((z+d+59)%60+1,sul))),...[...Object.keys(NACIONAIS),...[1,2,3,4,5,6,7].map(k => 22180+k)].map(k => defineNacional("EPSG:"+k))];
    const servem = nomes.filter(dentro); return servem.length === 1 ? servem[0] : null;
  }
  // Caixa que contém a caixa dada depois da conversão (as bordas viram curvas leves).
  function envolve([w,s,e,n], f) {
    const p = [];
    for (let i=0;i<=16;i++) { const x = w+(e-w)*i/16, y = s+(n-s)*i/16; p.push(f([x,s]),f([x,n]),f([w,y]),f([e,y])); }
    return [Math.min(...p.map(q => q[0])),Math.min(...p.map(q => q[1])),Math.max(...p.map(q => q[0])),Math.max(...p.map(q => q[1]))];
  }
  // Relevo em metros para uma grade regular em graus, do mesmo espaçamento, por interpolação entre os 4 pontos vizinhos.
  // Entre quadros vizinhos (borda 1,5), cada um avança uma célula, para a emenda não ficar com um fio sem cota; "fora" marca essas células.
  function reprojetaGrade({values,width,height,bbox}, {ida,volta}, alvo, borda = .5) {
    const caixa = envolve(bbox,volta), b = alvo ? [Math.max(caixa[0],alvo[0]),Math.max(caixa[1],alvo[1]),Math.min(caixa[2],alvo[2]),Math.min(caixa[3],alvo[3])] : caixa,
      dx = (bbox[2]-bbox[0])/width, dy = (bbox[3]-bbox[1])/height, m = envolve(b,ida),
      W = Math.max(1,Math.round((m[2]-m[0])/dx)), H = Math.max(1,Math.round((m[3]-m[1])/dy)), saida = new Array(W*H), fora = borda > .5 ? new Uint8Array(W*H) : null, PASSO = 16;
    const nos = (y) => { const l = []; for (let x=0;x<W+PASSO;x+=PASSO) { const q = ida([b[0]+(x+.5)/W*(b[2]-b[0]),y]); l.push((q[0]-bbox[0])/dx-.5,(bbox[3]-q[1])/dy-.5); } return l; };
    for (let y=0;y<H;y++) {
      const l = nos(b[3]-(y+.5)/H*(b[3]-b[1]));
      for (let x=0;x<W;x++) {
        const k = Math.floor(x/PASSO)*2, t = (x%PASSO)/PASSO, c = l[k]+(l[k+2]-l[k])*t, r = l[k+1]+(l[k+3]-l[k+1])*t;
        // fora do arquivo não há cota; a meia célula da borda usa a célula da borda
        if (c < -borda || r < -borda || c > width-1+borda || r > height-1+borda) { saida[y*W+x] = NaN; continue; }
        if (fora && (c < -.5 || r < -.5 || c > width-.5 || r > height-.5)) fora[y*W+x] = 1;
        // a célula avançada segue a inclinação das duas últimas
        const g = fora && width > 1 && height > 1 ? 1 : 0, c0 = Math.min(width-1-g,Math.max(0,Math.floor(c))), r0 = Math.min(height-1-g,Math.max(0,Math.floor(r))), c1 = Math.min(width-1,c0+1), r1 = Math.min(height-1,r0+1),
          u = g ? c-c0 : Math.min(1,Math.max(0,c-c0)), v = g ? r-r0 : Math.min(1,Math.max(0,r-r0)), q = [[r0,c0,(1-u)*(1-v)],[r0,c1,u*(1-v)],[r1,c0,(1-u)*v],[r1,c1,u*v]];
        let soma = 0;
        for (const [i,j,peso] of q) if (Math.abs(peso) > 1e-9) soma += peso*values[i*width+j]; // vizinho sem cota deixa a célula sem cota
        saida[y*W+x] = soma;
      }
    }
    return {values:saida,width:W,height:H,bbox:b,...(fora ? {fora} : {})};
  }
  // Referências modernas, coincidentes com WGS84 na precisão deste plano (as mesmas aceitas no Shapefile).
  // Devolve null se a referência não for conhecida e a identidade se já for longitude/latitude.
  function conversorCRS(nome) {
    const m = /EPSG(?::[\d.]*)?[:/](?:0\/)?(\d+)$/i.exec(String(nome || "").trim());
    if (!m) return null;
    const c = Number(m[1]);
    if (GRAUS_ATUAIS.has(c)) return p => p;
    const utm = utmDe(c);
    if (utm) return deUTM(...utm);
    if (c === 3857) return ([x,y]) => [x/6378137*180/Math.PI,(2*Math.atan(Math.exp(y/6378137))-Math.PI/2)*180/Math.PI];
    const d = defineModerna(c); return d ? projeta("+proj="+d).volta : null;
  }
  const mapeia = (c, f) => Array.isArray(c?.[0]) ? c.map(x => mapeia(x,f)) : Array.isArray(c) && c.length > 1 && c.every(Number.isFinite) ? f(c) : c;
  // Referências nacionais que o QGIS e os servidores de mapas gravam só pelo código. Conferidas com a base EPSG.
  const NACIONAIS = {
    2154:"lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80", // França
    27700:"tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489", // Reino Unido
    28992:"sterea +lat_0=52.1561605555556 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel +towgs84=565.4171,50.3319,465.5524,-0.398957,0.343988,-1.877402,4.0725", // Holanda
    2056:"somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346", // Suíça
    21781:"somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +x_0=600000 +y_0=200000 +ellps=bessel +towgs84=674.374,15.056,405.346",
    31370:"lcc +lat_0=90 +lon_0=4.36748666666667 +lat_1=51.1666672333333 +lat_2=49.8333339 +x_0=150000.013 +y_0=5400088.438 +ellps=intl +towgs84=-106.8686,52.2978,-103.7239,0.3366,-0.457,1.8422,-1.2747", // Bélgica
    3812:"lcc +lat_0=50.797815 +lon_0=4.35921583333333 +lat_1=49.8333333333333 +lat_2=51.1666666666667 +x_0=649328 +y_0=665262 +ellps=GRS80",
    3035:"laea +lat_0=52 +lon_0=10 +x_0=4321000 +y_0=3210000 +ellps=GRS80", // União Europeia
    2180:"tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80", // Polônia
    3763:"tmerc +lat_0=39.6682583333333 +lon_0=-8.13310833333333 +x_0=0 +y_0=0 +ellps=GRS80", // Portugal
    5514:"krovak +lat_0=49.5 +lon_0=24.8333333333333 +alpha=30.2881397527778 +k=0.9999 +x_0=0 +y_0=0 +ellps=bessel +towgs84=570.8,85.7,462.8,4.998,1.587,5.261,3.56", // Tchéquia e Eslováquia
    3003:"tmerc +lat_0=0 +lon_0=9 +k=0.9996 +x_0=1500000 +y_0=0 +ellps=intl +towgs84=-104.1,-49.1,-9.9,0.971,-2.917,0.714,-11.68", // Itália
    3004:"tmerc +lat_0=0 +lon_0=15 +k=0.9996 +x_0=2520000 +y_0=0 +ellps=intl +towgs84=-104.1,-49.1,-9.9,0.971,-2.917,0.714,-11.68",
    31287:"lcc +lat_0=47.5 +lon_0=13.3333333333333 +lat_1=49 +lat_2=46 +x_0=400000 +y_0=400000 +ellps=bessel +towgs84=577.326,90.129,463.919,5.137,1.474,5.297,2.4232", // Áustria
    2100:"tmerc +lat_0=0 +lon_0=24 +k=0.9996 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=-199.87,74.79,246.62", // Grécia
    23700:"somerc +lat_0=47.1443937222222 +lon_0=19.0485717777778 +k_0=0.99993 +x_0=650000 +y_0=200000 +ellps=GRS67 +towgs84=52.17,-71.82,-14.9", // Hungria
    3844:"sterea +lat_0=46 +lon_0=25 +k=0.99975 +x_0=500000 +y_0=500000 +ellps=krass +towgs84=2.329,-147.042,-92.08,-0.309,0.325,0.497,5.69", // Romênia
    3765:"tmerc +lat_0=0 +lon_0=16.5 +k=0.9999 +x_0=500000 +y_0=0 +ellps=GRS80", // Croácia
    3794:"tmerc +lat_0=0 +lon_0=15 +k=0.9999 +x_0=500000 +y_0=-5000000 +ellps=GRS80", // Eslovênia
    2039:"tmerc +lat_0=31.7343936111111 +lon_0=35.2045169444444 +k=1.0000067 +x_0=219529.584 +y_0=626907.39 +ellps=GRS80 +towgs84=23.772,17.49,17.859,-0.3132,-1.85274,1.67299,-5.4262", // Israel
    2193:"tmerc +lat_0=0 +lon_0=173 +k=0.9996 +x_0=1600000 +y_0=10000000 +ellps=GRS80", // Nova Zelândia
    5880:"poly +lat_0=0 +lon_0=-54 +x_0=5000000 +y_0=10000000 +ellps=GRS80", // Brasil, policônica
    10665:"tmerc +lat_0=0 +lon_0=-51 +k=0.999995 +x_0=300000 +y_0=5000000 +ellps=GRS80", // Porto Alegre (TM-POA)
    10773:"tmerc +lat_0=-21.2 +lon_0=-47.7833333333333 +k=1.000092 +x_0=15000 +y_0=25000 +ellps=GRS80", // Ribeirão Preto
    9377:"tmerc +lat_0=4 +lon_0=-73 +k=0.9992 +x_0=5000000 +y_0=2000000 +ellps=GRS80", // Colômbia
    6372:"lcc +lat_0=12 +lon_0=-102 +lat_1=17.5 +lat_2=29.5 +x_0=2500000 +y_0=0 +ellps=GRS80", // México
    3347:"lcc +lat_0=63.390675 +lon_0=-91.8666666666667 +lat_1=49 +lat_2=77 +x_0=6200000 +y_0=3000000 +ellps=GRS80", // Canadá
    3978:"lcc +lat_0=49 +lon_0=-95 +lat_1=49 +lat_2=77 +x_0=0 +y_0=0 +ellps=GRS80",
    5179:"tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80", // Coreia do Sul
    5186:"tmerc +lat_0=38 +lon_0=127 +x_0=200000 +y_0=600000 +ellps=GRS80",
    3826:"tmerc +lat_0=0 +lon_0=121 +k=0.9999 +x_0=250000 +y_0=0 +ellps=GRS80", // Taiwan
    3414:"tmerc +lat_0=1.36666666666667 +lon_0=103.833333333333 +x_0=28001.642 +y_0=38744.572 +ellps=WGS84", // Singapura
    2326:"tmerc +lat_0=22.3121333333333 +lon_0=114.178555555556 +x_0=836694.05 +y_0=819069.8 +ellps=intl +towgs84=-162.619,-276.959,-161.764,0.067753,-2.243649,-1.158827,-1.094246", // Hong Kong
    7755:"lcc +lat_0=24 +lon_0=80 +lat_1=12.472955 +lat_2=35.1728044444444 +x_0=4000000 +y_0=4000000 +ellps=WGS84", // Índia
  };
  // Referências antigas do Brasil, ainda comuns em prefeituras: vão para SIRGAS 2000 com os números do IBGE (EPSG, 5 m). O Córrego
  // Alegre de 1961 não tem números próprios e continua recusado.
  const ANTIGAS = {"SAD 69":{troca:"-67.35,3.88,-38.22",elipse:"aust_SA",datum:/^(?:southamerican(?:datum)?|sad)(?:19)?69(?:96)?$/},"Córrego Alegre":{troca:"-206.05,168.28,-3.82",elipse:"intl",datum:/^corregoalegre(?:197072)?$/}},
    antigaDe = d => { const t = String(d).split("+towgs84=")[1]?.split(" ")[0], a = Object.keys(ANTIGAS).find(k => ANTIGAS[k].troca === t); return a ? {nome:a,folga:5} : t && locais().find(x => x.troca === t) || null; };
  // Referências próprias de outros países, que prefeituras e institutos ainda usam (Turquia, Espanha, Alemanha, França, Filipinas, Vietnã,
  // Ucrânia, Coreia, Japão, Argentina...). Cada linha: nome; elipse (a e 1/f); troca de datum publicada na base EPSG, para WGS84; precisão dela
  // em metros; nome do datum no .prj; projeções e códigos. A projeção segue o jeito de MODERNAS, mais K (Lambert de um paralelo, com escala) e
  // G (em graus). a~b:c~n é uma sequência: n códigos a partir de c, somando b a cada um.
  const LOCAIS = `
ED50;6378388;297;-131,-100.3,-163.4,-1.244,-0.02,-1.144,9.39;2;european1950|europeandatum1950;T0,-540~360,500000,0:23029~3
ED50;6378388;297;-84.1,-101.8,-129.7,0,0,0.468,1.05;2;european1950|europeandatum1950;T0,1620~360,500000,0:23035~4/T0,1620~180,9500000~1e+06,0,1:2206~7n/T0,1620~180,500000,0,1:2319~7n
ED50;6378388;297;-87,-98,-121;10;european1950|europeandatum1950;T0,540~360,500000,0:23032~3
DHDN;6377397.155;299.1528128;598.1,73.7,418.2,0.202,0.045,-2.455,6.7;3;deutscheshauptdreiecksnetz;T0,360,2500000,0,1:31466n,5676/T0,540,3500000,0,1:31467n,5677/T0,720,4500000,0,1:31468n,5678/T0,900,5500000,0,1:31469n,5679/G:4314n
Pulkovo 1942/83;6378245;298.3;24.9,-126.4,-93.2,-0.063,-0.247,-0.041,1.01;1;pulkovo194283|pulkovo1942adj1983;T0,540,3500000,0,1:2397n,5673/T0,720,4500000,0,1:2398n,5674/T0,900,5500000,0,1:2399n,5675/T0,540~360,2500000~1e+06,0,1:3834~3n/G:4178n
MGI;6377397.155;299.1528128;577.326,90.129,463.919,5.137,1.474,5.297,2.4232;2;mgi|militargeographischeinstitut;T0,620~180,0,-5000000,1:31254~3n/T0,620~180,150000~300000,-5000000,1:31257~3n/T0,620~180,0,0,1:9271~3n/G:4312n
MGI 1901;6377397.155;299.1528128;426.9,142.6,460.1,4.91,4.49,-12.42,17.1;1;mgi1901;T0,900,500000,-5000000,0.9999:3912/T0,900,500000,0,0.9999:8686
MGI 1901;6377397.155;299.1528128;551.7,162.9,467.9,6.04,1.96,-11.38,-4.82;1;mgi1901;T0,900,5500000,0,0.9999:8677/T0,1080,6500000,0,0.9999:8678
MGI 1901;6377397.155;299.1528128;577.88891,165.22205,391.18289,4.9145,-0.94729,-13.05098,7.78664;1;mgi1901;T0,1260,7500000,0,0.9999:6316/T0,1440,8500000,0,0.9999:8679
NTF;6378249.2;293.466021294;-168,-60,320;2;ntf|nouvelletriangulationfrancaise(?:paris)?;K2970~-162,140.2337502,600000,200000,0.999877341~7.9e-08:27561~3/K2529.9,140.2337502,234.358,185861.369,0.99994471:27564/K2970~-162,140.2337502,600000,1200000~1e+06,0.999877341~7.9e-08:27571~3/K2529.9,140.2337502,234.358,4185861.369,0.99994471:27574/G:4275n
LUREF;6378388;297;-193,13.7,-39.3,-0.41,-2.933,2.688,0.43;1;luxembourgreferenceframe;T2990,370,80000,100000,1:2169n/G:4181n
TM65/TM75;6377340.189;299.3249646;482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15;1;geodeticdatumof1965|tm65|tm75;T3210,-480,200000,250000,1.000035:29902,29903/G:4300n
Datum 73;6378388;297;-238.2,85.2,29.9,0.166,0.046,1.248,2.03;2;datum73;T2380,-487.91436667,180.598,-86.99,1:27493/G:4274n
RT90;6377397.155;299.1528128;419.3836,99.3335,591.3451,0.850389,1.817277,-7.862238,-0.99496;1;riketskoordinatsystem1990|rt1990;T0,678.49666667~135,1500000,0,1:3019~6n/G:4124n
KKJ;6378388;297;-96.062,-82.428,-121.753,4.801,0.345,-1.376,1.496;1;kartastokoordinaattijarjestelma1966|kkj;T0,1260~180,1500000~1e+06,0,1:2391~4n/T0,1080,500000,0,1:3386n/T0,1980,5500000,0,1:3387n/G:4123n
Pulkovo 1942/58;6378245;298.3;33.4,-146.6,-76.3,-0.359,-0.053,0.844,-0.84;1;pulkovo194258|pulkovo1942adj1958;T0,1137.5,237000,-4700000,0.999983:2175n/G:4179n
UCS-2000;6378245;298.3;24,-121,-76;1;ukraine2000;T0,1440,300000,0,1:6382n,9851n/T0,1620,300000,0,1:6383n,9855n,9860n/T0,1800,300000,0,1:6384n,9853n/T0,1980,300000,0,1:6385n,9865n/T0,2160,300000,0,1:6386n,9838n/T0,2340,300000,0,1:6387n,9841n/T0,1830,300000,0,1:9821n,9864n/T0,2070,300000,0,1:9831n,9856n/T0,1920,300000,0,1:9840n,9863n/T0,1260~360,4500000~1e+06,0,1:5562~4n/T0,1260~360,500000,0,1:5566~4n/T0,1260,300000,0,1:6381n/T0,1720,300000,0,1:9832n/T0,1490,300000,0,1:9833n/T0,2100,300000,0,1:9834n/T0,2250,300000,0,1:9835n/T0,1710,300000,0,1:9836n/T0,1410,300000,0,1:9837n/T0,1485,300000,0,1:9839n/T0,1910,300000,0,1:9852n/T0,2030,300000,0,1:9854n/T0,1530,300000,0,1:9857n/T0,2190,300000,0,1:9858n/T0,2010,300000,0,1:9859n/T0,1890,300000,0,1:9861n/T0,1560,300000,0,1:9862n/G:5561n
Pulkovo 1942;6378245;298.3;23.57,-140.95,-79.8,0,0.35,0.79,-0.22;3;pulkovo1942;T0,1260~360,4500000~1e+06,0,1:28404~29n/G:4284n
Pulkovo 1995;6378245;298.3;24.47,-130.89,-81.56,0,0,0.13,-0.22;1;pulkovo1995;T0,1260~360,4500000~1e+06,0,1:20004~29n/G:4200n
PRS92;6378206.4;294.978698214;-127.62,-67.24,-47.04,-3.068,4.903,1.578,-1.06;1;philippinereferencesystem1992;T0,7020~120,500000,0,0.99995:3121~5/G:4683n
VN-2000;6378137;298.257223563;-191.9044143,-39.3031828,-111.4503284,0.0092884,-0.0197548,0.0042737,0.2529063;1;vietnam2000;T0,6300,500000,0:3405/T0,6660,500000,0:3406/T0,6120~180,500000,0,0.9999:5896~3/T0,6465,500000,0,0.9999:5899/T0,6180,500000,0,0.9999:9205/T0,6240,500000,0,0.9999:9206/T0,6270,500000,0,0.9999:9207/T0,6285,500000,0,0.9999:9208/T0,6330~15,500000,0,0.9999:9209~5/T0,6420~15,500000,0,0.9999:9214~3/T0,6495,500000,0,0.9999:9217/T0,6510,500000,0,0.9999:9218/G:4756n
Korean 1985;6377397.155;299.1528128;-114.6199851,475.9629699,675.0183287,1.162,-2.347,-1.592,6.342;1;koreandatum1985;T2280,7740~-120,200000,500000,1:2096~3n/T2280,7860,200000,500000,1:5167n/T2280,7620,200000,550000,1:5168n/T2280,7500.17341667,200000,500000,1:5173n/T2280,7620.17341667,200000,500000,1:5174n/T2280,7620.17341667,200000,550000,1:5175n/T2280,7740.17341667,200000,500000,1:5176n/T2280,7860.17341667,200000,500000,1:5177n/T2280,7650,1000000,2000000:5178n/G:4162n
Tokyo;6377397.155;299.1528128;-146.414,507.337,680.507;9;tokyo;T1980,7770,0,0,0.9999:30161n/T1980,7860,0,0,0.9999:30162n/T2160,7930,0,0,0.9999:30163n/T1980,8010,0,0,0.9999:30164n/T2160,8060,0,0,0.9999:30165n/T2160,8160,0,0,0.9999:30166n/T2160,8230~80,0,0,0.9999:30167~3n/T2400,8450,0,0,0.9999:30170n/T2640,8415~120,0,0,0.9999:30171~3n/T1560,8520,0,0,0.9999:30174n/T1560,7650,0,0,0.9999:30175n/T1560,7440,0,0,0.9999:30176n/T1560,7860,0,0,0.9999:30177n/T1200,8160,0,0,0.9999:30178n/T1560,9240,0,0,0.9999:30179n/G:4301n
Indian 1975;6377276.345;300.8017;293,836,318,0.5,1.6,-2.8,2.1;3;indian1975;T0,5940,500000,0:24047/T0,6300,500000,0:24048/G:4240n
Gulshan 303;6377276.345;300.8017;283.7,735.9,261.1;1;gulshan303;T0,5400,500000,0:3106/G:4682n
ID74;6378160;298.247;-1.977,-13.06,-9.993,0.364,0.254,0.689,-1.037;3;indonesian1974|indonesiandatum1974;T0,5580~360,500000,0:23846~7/T0,5940~360,500000,10000000:23887~8/G:4238n
Nord Sahara 1959;6378249.145;293.465;-209.3622,-87.8162,404.6198,0.0046,3.4784,0.5805,-1.4547;1;nordsahara1959;T0,-540~360,500000,0:30729~4/G:4307n
Merchich;6378249.2;293.466021294;31,146,47;7;merchich;K1998,-324,500000,300000,0.999625769:26191/K1782,-324,500000,300000,0.999615596:26192/K1566,-324,1200000,400000,0.999616304:26194/K1350,-324,1500000,400000,0.999616437:26195/G:4261n
Egypt 1907;6378200;298.3;-78.9778834,-50.7953015,-1.4921914,-1.603747,0.153612,5.364408,5.33745;2;egypt1907;T1800,2100,300000,1100000,1:22991/T1800,1860,615000,810000,1:22992/T1800,1620,700000,200000,1:22993/T1800,1620,700000,1200000,1:22994/G:4229n
Abidjan 1987;6378249.145;293.465;-124.76,53,466.79;2;abidjan1987;T0,-180,500000,0:2041/T0,-540,500000,0:2043/T0,-300,500000,0:2165/G:4143n
Leigon;6378249.145;293.465;-130,29,364;5;leigon;T280,-60,274319.51,0,0.99975:25000/G:4250n
Arc 1960;6378249.145;293.465;-157,-2,-299;6;arc1960;T0,1980,500000,10000000:21036/T0,2340,500000,10000000:21037/T0,1980,500000,0:21096/T0,2340,500000,0:21097/G:4210n
Adindan;6378249.145;293.465;-165,-11,206;6;adindan;T0,1980~360,500000,0:20136~3/G:4201n
Campo Inchauspe;6378388;297;-148,136,90;9;campoinchauspe;T-5400,-4320~180,1500000~1e+06,0,1:22191~7n/G:4221n
AGD66;6378160;298.25;-117.808,-51.536,137.784,0.303,0.446,0.234,-0.29;3;australian1966|australiangeodeticdatum1966;T0,6660~360,500000,10000000:20249~8/G:4202n
AGD84;6378160;298.25;-117.763,-51.51,139.061,0.292,0.443,0.277,-0.191;1;australian1984|australiangeodeticdatum1984;T0,6660~360,500000,10000000:20349~8/G:4203n`;
  let lidas = null;
  function locais() {
    return lidas ||= LOCAIS.trim().split("\n").map(l => {
      const [nome,a,rf,troca,erro,datum,projecoes] = l.split(";"), codigos = new Map();
      for (const x of projecoes.split("/")) {
        const [d,cs] = x.split(":"), lista = cs.split(",");
        for (const c of lista) {
          const norte = c.endsWith("n"), [de,n] = c.replace("n","").split("~").map(Number);
          for (let i=0;i<(n || 1);i++) codigos.set(de+i,{norte,d:d.split(",").map(v => { const [,letra,u,passo] = /^([A-Z]?)([^~]*)(?:~(.*))?$/.exec(v); return letra+(passo ? +(+u+i*passo).toFixed(10) : u); }).join(",")});
        }
      }
      return {nome,a,rf,troca,folga:Math.max(2,+erro),datum:RegExp("^(?:"+datum+")$"),codigos};
    });
  }
  const local = c => locais().find(x => x.codigos.has(c)) || null;
  function defineLocal(c) {
    const x = local(c); if (!x) return null; const {d} = x.codigos.get(c);
    return (d === "G" ? "longlat" : formaDe(d))+` +a=${x.a} +rf=${x.rf} +towgs84=${x.troca}`;
  }
  function defineAntiga(c) {
    const sad = {5527:0,4618:0,5530:1,29101:1,5531:21,5533:23,5534:24,5535:25,5858:22,5875:18,5876:19,5877:20}[c] ?? (c >= 29187 && c <= 29195 ? c-29170 : c >= 29168 && c <= 29172 ? 29150-c : null),
      z = sad ?? (c === 4225 ? 0 : c >= 22521 && c <= 22525 ? c-22500 : null); if (z === null) return null;
    const a = ANTIGAS[sad === null ? "Córrego Alegre" : "SAD 69"], n = Math.abs(z);
    return (z === 0 ? "longlat" : z === 1 ? "poly +lat_0=0 +lon_0=-54 +x_0=5000000 +y_0=10000000" : `tmerc +lat_0=0 +lon_0=${6*n-183} +k=0.9996 +x_0=500000 +y_0=${z < 0 ? 0 : 1e7}`)+` +ellps=${a.elipse} +towgs84=${a.troca}`;
  }
  // Referências modernas do mundo pelo código (base EPSG), coincidentes com WGS84 na precisão deste plano: estados dos EUA, Canadá,
  // México, Europa, Japão, China, Austrália, Nova Zelândia, Colômbia, Indonésia e outras. Cada trecho é projeção:códigos. A projeção é
  // U e o fuso UTM (negativo no sul), ou T (Mercator transversa), L (Lambert cônica), A (Albers) ou E (Lambert azimutal), mais u (pé
  // de agrimensura) ou f (pé internacional), seguida de latitude e longitude de origem em minutos (s: segundos), deslocamentos na
  // unidade do mapa e escala (vazia: 0,9996) ou os dois paralelos. O n depois do código: na norma, o norte vem primeiro.
  const MODERNAS = `
U19:2037,2202,2960,3179,3726,3749,6348,22219,22319,22419,22619,22719,22819,31988|U20:2038,2203,2961,2989,3180,4559,5490,22220,22320,22420,22620,22720,22820,31989|U38:2089,3891,8838,9358,10837n|U39:2090,3307,3892,7374,8839,9295,9359|T-132767s,629151s,400000,800000,0.9999:2105n|
T-135940s,635278s,400000,800000,1:2106n|T-139048s,640388s,400000,800000,1:2107n|T-142743s,636025s,400000,800000,1:2108n|T-140888s,627220s,400000,800000,1:2109n|T-142244s,632304s,400000,800000,1:2110n|T-144871s,631757s,400000,800000,1:2111n|T-147331s,632330s,400000,800000,1:2112n|
T-148684s,629195s,400000,800000,1:2113n|T-146573s,621619s,400000,800000,1:2114n|T-148588s,623877s,400000,800000,1:2115n|T-148643s,619592s,400000,800000,1:2116n|T-150518s,617692s,400000,800000,1:2117n|T-152401s,617579s,400000,800000,1:2118n|T-153680s,622836s,400000,800000,1:2119n|
T-149560s,625687s,400000,800000,1:2120n|T-154390s,615527s,400000,800000,1:2121n|T-155196s,612939s,400000,800000,1:2122n|T-158320s,606982s,400000,800000,1:2123n|T-156926s,621817s,400000,800000,1:2124n|T-157495s,616898s,400000,800000,1:2125n|T-159847s,615806s,400000,800000,1:2126n|
T-161046s,610083s,400000,800000,1:2127n|T-162478s,606235s,400000,800000,1:2128n|T-164029s,603859s,400000,800000,1:2129n|T-164938s,614262s,400000,800000,1:2130n|T-165101s,613017s,400000,800000,0.99996:2131n|T-2796,606034s,400000,800000,1:2132n|U-58:2133,3164,3170,9875,10316|
U-59:2134,2156,3171,6738,10317|U-60:2135|T0,-3330,304800,0,0.9999:2139,2944,32180|T0,-3510,304800,0,0.9999:2140,2945,22243,22643,32183|T0,-3690,304800,0,0.9999:2141,2946,22244,22644,32184|T0,-3870,304800,0,0.9999:2142,2947,22245,22645,32185|T0,-4050,304800,0,0.9999:2143,2948,22246,22646,32186|
T0,-4230,304800,0,0.9999:2144,2949,22247,32187|T0,-4410,304800,0,0.9999:2145,2950,22248,22348,22648,32188|T0,-4590,304800,0,0.9999:2146,2951,22249,22349,22649,32189|T0,-4770,304800,0,0.9999:2147,2952,22250,22350,22650,32190|U21:2148,2962,3181,3313,4467,22221,22321,22421,22621,22721,22821,31990|
U18:2149,2201,2959,3178,3450,3725,3748,6347,22218,22318,22418,22618,22718,22818,31987|U17:2150,2958,3449,3724,3747,5388,6346,8910,22217,22317,22417,22617,22717,22817,31986|U13:2151,2957,3720,3743,4486,6342,6368,22213,22213,22313,22413,22613,22713,22813|
U12:2152,2956,3719,3742,4485,6341,6367,22212,22312,22412,22612,22712,22812|U11:2153,2955,3718,3741,4484,6340,6366,22211,22311,22411,22611,22711,22811|T3210,-480,600000,750000,0.99982:2157|U29:2158,3041n,3189,3344,10802,22229|T0,900,5500000,0,0.999923:2176n|T0,1080,6500000,0,0.999923:2177n|
T0,1260,7500000,0,0.999923:2178n|T0,1440,8500000,0,0.999923:2179n|U-2:2195,6636|T0,570,200000,0,0.99995:2196|T0,720,500000,0,0.99995:2197|T0,900,900000,0,1:2198|L2250,-5055,500000,0,2278,2338:2205,2798,3544,6470|T0,1800,500000,0:2213|Tf1860,-6610,700000,0,0.9999:2222,2867,3481,6407|
Tf1860,-6715,700000,0,0.9999:2223,2868,3479,6405|Tf1860,-6825,700000,0,0.999933333:2224,2869,3483,6409|Lu2360,-7320,6561666.667,1640416.667,2500,2400:2225,2870,3490,6416,10911|Lu2260,-7320,6561666.667,1640416.667,2390,2300:2226,2871,3492,6418,10912|
Lu2190,-7230,6561666.667,1640416.667,2306,2224:2227,2872,3494,6420,10913|Lu2120,-7140,6561666.667,1640416.667,2235,2160:2228,2873,3496,6422,10914|Lu2010,-7080,6561666.667,1640416.667,2128,2042:2229,2874,3498,6424,10915|Lu1930,-6975,6561666.667,1640416.667,2033,1967:2230,2875,3500,6426,10916|
Lu2360,-6330,3000000,1000000,2447,2383:2231,2876,3504,6430|Lu2270,-6330,3000000,1000000,2385,2307:2232,2877,3502,6428|Lu2200,-6330,3000000,1000000,2306,2234:2233,2878,3506,6432|Lu2450,-4365,1000000,500000,2512,2472:2234,2879,3508,6434|Tu2280,-4525,656166.667,0,0.999995:2235,2880,3510,6436|
Tu1460,-4860,656166.667,0,0.999941177:2236,2881,3512,6438|Tu1460,-4920,656166.667,0,0.999941177:2237,2882,3517,6443|Lu1740,-5070,1968500,0,1845,1775:2238,2883,3515,6441|Tu1800,-4930,656166.667,0,0.9999:2239,2884,3519,6445|Tu1800,-5050,2296583.333,0,0.9999:2240,2885,3521,6447|
Tu2500,-6730,656166.667,0,0.999947368:2241,2886,3525,6451|Tu2500,-6840,1640416.667,0,0.999947368:2242,2887,3523,6449|Tu2500,-6945,2624666.667,0,0.999933333:2243,2888,3527,6453|Tu2250,-5140,328083.333,818125,0.999966667:2244,2889|Tu2250,-5225,2952750,818125,0.999966667:2245,2890|
Lu2250,-5055,1640416.667,0,2278,2338:2246,2891,3545,6471|Lu2180,-5145,1640416.667,1640416.667,2276,2204:2247,2892,3549,6475|Lu2260,-4620,1312333.333,0,2367,2298:2248,2893,3582,6488|Lu2460,-4290,656166.667,2460625,2561,2503:2249,2894,3586,6492|Lu2460,-4230,1640416.667,0,2489,2477:2250,2895,3584,6490|
Lf2687,-5220,26246719.16,0,2825,2729:2251,2896,3590,6496|Lf2599,-5062,19685039.37,0,2742,2651:2252,2897,3588,6494|Lf2490,-5062,13123359.58,0,2620,2526:2253,2898,3593,6499|Tu1770,-5330,984250,0,0.99995:2254,2899,3598,6507|Tu1770,-5420,2296583.333,0,0.99995:2255,2900,3600,6510|
Lf2655,-6570,1968503.937,0,2940,2700:2256,2901,3605,6515|Tu1860,-6260,541337.5,0,0.999909091:2257,2902,3620,6531|Tu1860,-6375,1640416.667,0,0.9999:2258,2903,3618,6529|Tu1860,-6470,2723091.667,0,0.999916667:2259,2904,3622,6533|Tu2330,-4470,492125,0,0.9999:2260,2905,3424,3432,3616,3626,6527,6537|
Tu2400,-4595,820208.333,0,0.9999375:2261,2906,3624,6535|Tu2400,-4715,1148291.667,0,0.9999375:2262,2907,3630,6541|Lu2410,-4440,984250,0,2462,2440:2263,2908,3628,6539|Lu2025,-4740,2000000,0,2170,2060:2264,3404,3632,6543|Lf2820,-6030,1968503.937,0,2924,2846:2265,2909,3634,6545|
Lf2740,-6030,1968503.937,0,2849,2771:2266,2910,3636,6547|Lu2100,-5880,1968500,0,2206,2134:2267,2911,3640,6553|Lu2000,-5880,1968500,0,2114,2036:2268,2912,3642,6555|Lf2620,-7230,8202099.738,0,2760,2660:2269,2913,3646,6559,6885|Lf2500,-7230,4921259.843,0,2640,2540:2270,2914,3648,6561,6887|
Lu2410,-4665,1968500,0,2517,2453:2271,3363,3650,6563|Lu2360,-4665,1968500,0,2458,2396:2272,3365,3652,6565|Lf1910,-4860,2000000,0,2090,1950:2273,3361,3656,6570|Lu2060,-5160,1968500,0,2185,2115:2274,2915,3662,6576|Lu2040,-6090,656166.667,3280833.333,2171,2079:2275,2916,3668,6582|
Lu1900,-5910,1968500,6561666.667,2038,1928:2276,2917,3670,6584|Lu1780,-6020,2296583.333,9842500,1913,1807:2277,2918,3664,6578|Lu1670,-5940,1968500,13123333.333,1817,1703:2278,2919,3674,6588|Lu1540,-5910,984250,16404166.667,1670,1570:2279,2920,3672,6586|
Lu2260,-4710,11482916.667,6561666.667,2352,2282:2283,2924,3686,6593|Lu2180,-4710,11482916.667,3280833.333,2278,2206:2284,2925,3688,6595|Lu2820,-7250,1640416.667,0,2924,2850:2285,2926,3690,6597|Lu2720,-7230,1640416.667,0,2840,2750:2286,2927,3692,6599|
Lu2710,-5400,1968500,0,2806,2734:2287,2928,3698,6607|Lu2630,-5400,1968500,0,2730,2655:2288,2929,3696,6605|Lu2520,-5400,1968500,0,2644,2564:2289,2930,3700,6609|T0,6960,500000,10000000:2309|T0,7920,500000,10000000:2310|T0,360,500000,0:2311|T1980,7770,0,0,0.9999:2443n,6669n|
T1980,7860,0,0,0.9999:2444n,6670n|T2160,7930,0,0,0.9999:2445n,6671n|T1980,8010,0,0,0.9999:2446n,6672n|T2160,8060,0,0,0.9999:2447n,6673n|T2160,8160,0,0,0.9999:2448n,6674n|T2160,8230,0,0,0.9999:2449n,6675n|T2160,8310,0,0,0.9999:2450n,6676n|T2160,8390,0,0,0.9999:2451n,6677n|
T2400,8450,0,0,0.9999:2452n,6678n|T2640,8415,0,0,0.9999:2453n,6679n|T2640,8535,0,0,0.9999:2454n,6680n|T2640,8655,0,0,0.9999:2455n,6681n|T1560,8520,0,0,0.9999:2456n,6682n|T1560,7650,0,0,0.9999:2457n,6683n|T1560,7440,0,0,0.9999:2458n,6684n|T1560,7860,0,0,0.9999:2459n,6685n|
T1200,8160,0,0,0.9999:2460n,6686n|T1560,9240,0,0,0.9999:2461n,6687n|T0,1440,500000,0,0.9998:2600n,3346n|T1830,-5150,200000,0,0.99996:2759,3465,6355,26929|T1800,-5250,600000,0,0.999933333:2760,3466,6356,26930|T1860,-6610,213360,0,0.9999:2761,3480,6406,26948|
T1860,-6715,213360,0,0.9999:2762,3478,6404,26949|T1860,-6825,213360,0,0.999933333:2763,3482,6408,26950|L2060,-5520,400000,0,2174,2096:2764,3484,6410,26951|L1960,-5520,400000,400000,2086,1998:2765,3486,6412,26952|L2360,-7320,2000000,500000,2500,2400:2766,3489,6415,10921,26941|
L2260,-7320,2000000,500000,2390,2300:2767,3491,6417,10922,26942|L2190,-7230,2000000,500000,2306,2224:2768,3493,6419,10923,26943|L2120,-7140,2000000,500000,2235,2160:2769,3495,6421,10924,26944|L2010,-7080,2000000,500000,2128,2042:2770,3497,6423,10925,26945|
L1930,-6975,2000000,500000,2033,1967:2771,3499,6425,10926,26946|L2360,-6330,914401.8289,304800.6096,2447,2383:2772,3503,6429,26953|L2270,-6330,914401.8289,304800.6096,2385,2307:2773,3501,6427,26954|L2200,-6330,914401.8289,304800.6096,2306,2234:2774,3505,6431,26955|
L2450,-4365,304800.6096,152400.3048,2512,2472:2775,3507,6433,26956|T2280,-4525,200000,0,0.999995:2776,3509,6435,26957|T1460,-4860,200000,0,0.999941177:2777,3511,6437,26958|T1460,-4920,200000,0,0.999941177:2778,3516,6442,26959|L1740,-5070,600000,0,1845,1775:2779,3514,6440,26960|
T1800,-4930,200000,0,0.9999:2780,3518,6444,26966|T1800,-5050,700000,0,0.9999:2781,3520,6446,26967|T1130,-9330,500000,0,0.999966667:2782,6628,26961|T1220,-9400,500000,0,0.999966667:2783,6629,26962|T1270,-9480,500000,0,0.99999:2784,6630,26963|T1310,-9570,500000,0,0.99999:2785,6631,26964|
T1300,-9610,500000,0,1:2786,6632,26965|T2500,-6730,200000,0,0.999947368:2787,3524,6450,26968|T2500,-6840,500000,0,0.999947368:2788,3522,6448,26969|T2500,-6945,800000,0,0.999933333:2789,3526,6452,26970|T2200,-5300,300000,0,0.999975:2790,3528,6454,26971|
T2200,-5410,700000,0,0.999941177:2791,3530,6456,26972|T2250,-5140,100000,250000,0.999966667:2792,3532,6458,26973|T2250,-5225,900000,250000,0.999966667:2793,3534,6460,26974|L2300,-5880,400000,0,2387,2323:2796,3540,6466,26977|L2200,-5910,400000,400000,2314,2236:2797,3542,6468,26978|
L2180,-5145,500000,500000,2276,2204:2799,3548,6474,26980|L1830,-5550,1000000,0,1960,1870:2800,3550,6476,26981|L1710,-5480,1000000,0,1842,1758:2801,3552,6478,26982|T2620,-4110,300000,0,0.9999:2802,3557,6483,26814,26825,26836,26983|T2570,-4210,900000,0,0.999966667:2803,3558,6485,26815,26826,26837,26984|
L2260,-4620,400000,0,2367,2298:2804,3559,6487,26985|L2460,-4290,200000,750000,2561,2503:2805,3585,6491,26986|L2460,-4230,500000,0,2489,2477:2806,3583,6489,26987|L2687,-5220,8000000,0,2825,2729:2807,3589,6495,26988|L2599,-5062,6000000,0,2742,2651:2808,3587,6493,26989|
L2490,-5062,4000000,0,2620,2526:2809,3592,6498,26990|L2790,-5586,800000,100000,2918,2822:2810,3595,6502,26819,26830,26841,26991|L2700,-5655,800000,100000,2823,2737:2811,3594,6500,26820,26831,26842,26992|L2580,-5640,800000,100000,2713,2627:2812,3596,6504,26821,26832,26843,26993|
T1770,-5330,300000,0,0.99995:2813,3597,6506,26994|T1770,-5420,700000,0,0.99995:2814,3599,6509,26995|T2150,-5430,250000,0,0.999933333:2815,3602,6512,26996|T2150,-5550,500000,0,0.999933333:2816,3601,6511,26997|T2170,-5670,850000,0,0.999941177:2817,3603,6513,26998|
L2655,-6570,600000,0,2940,2700:2818,3604,6514,32100|L2390,-6000,500000,0,2580,2400:2819,3606,6516,26822,26833,26844,32104|T2085,-6935,200000,8000000,0.9999:2820,3609,6520,32107|T2085,-7000,500000,6000000,0.9999:2821,3607,6518,32108|T2085,-7115,800000,4000000,0.9999:2822,3611,6522,32109|
T2550,-4300,300000,0,0.999966667:2823,3613,6524,32110|T2330,-4470,150000,0,0.9999:2824,2828,3615,3625,6526,6536,32111,32115|T1860,-6260,165000,0,0.999909091:2825,3619,6530,32112|T1860,-6375,500000,0,0.9999:2826,3617,6528,32113|T1860,-6470,830000,0,0.999916667:2827,3621,6532,32114|
T2400,-4595,250000,0,0.9999375:2829,3623,6534,32116|T2400,-4715,350000,0,0.9999375:2830,3629,6540,32117|L2410,-4440,300000,0,2462,2440:2831,3627,6538,32118|L2820,-6030,600000,0,2924,2846:2832,3633,6544,32120|L2740,-6030,600000,0,2849,2771:2833,3635,6546,32121|
L2380,-4950,600000,0,2502,2426:2834,3637,6548,32122|L2280,-4950,600000,0,2402,2324:2835,3638,6550,32123|L2100,-5880,600000,0,2206,2134:2836,3639,6552,32124|L2000,-5880,600000,0,2114,2036:2837,3641,6554,32125|L2620,-7230,2500000,0,2760,2660:2838,3645,6558,6884,32126|
L2500,-7230,1500000,0,2640,2540:2839,3647,6560,6886,32127|T2465,-4290,100000,0,0.99999375:2840,3653,6567,32130|L2630,-6000,600000,0,2741,2665:2841,3657,6571,32134|L2540,-6020,600000,0,2664,2570:2842,3659,6573,32135|L2060,-5160,600000,0,2185,2115:2843,3661,6575,32136|
L2040,-6090,200000,1000000,2171,2079:2844,3667,6581,32137|L1900,-5910,600000,2000000,2038,1928:2845,3669,6583,32138|L1780,-6020,700000,3000000,1913,1807:2846,3663,6577,32139|L1670,-5940,600000,4000000,1817,1703:2847,3673,6587,32140|L1540,-5910,300000,5000000,1670,1570:2848,3671,6585,32141|
L2420,-6690,500000,1000000,2507,2443:2849,3678,6620,32142|L2300,-6690,500000,2000000,2439,2341:2850,3675,6619,32143|L2200,-6690,500000,3000000,2301,2233:2851,3681,6621,32144|T2550,-4350,500000,0,0.999964286:2852,3684,6589,32145|L2260,-4710,3500000,2000000,2352,2282:2853,3685,6592,32146|
L2180,-4710,3500000,1000000,2278,2206:2854,3687,6594,32147|L2820,-7250,500000,0,2924,2850:2855,3689,6596,32148|L2720,-7230,500000,0,2840,2750:2856,3691,6598,32149|L2310,-4770,600000,0,2415,2340:2857,3693,6600,32150|L2220,-4860,600000,0,2333,2249:2858,3694,6602,32151|
L2710,-5400,600000,0,2806,2734:2859,3697,6606,32152|L2630,-5400,600000,0,2730,2655:2860,3695,6604,6879,32153|L2520,-5400,600000,0,2644,2564:2861,3699,6608,32154|T2430,-6310,200000,0,0.9999375:2862,3702,6611,32155|T2430,-6440,400000,100000,0.9999375:2863,3703,6613,32156|
T2430,-6525,600000,0,0.9999375:2864,3704,6617,32157|T2430,-6605,800000,100000,0.9999375:2865,3705,6615,32158|L1070,-3986,200000,200000,1106,1082:2866,4437,6307,6566,32161|Tu2250,-5140,328083.333,820208.333,0.999966667:2965,2967,3533,6459|Tu2250,-5225,2952750,820208.333,0.999966667:2966,2968,3535,6461|
U22:2972,3182,3761,22222,22322,22422,22622,22722,22822,31991|U-40:2975,7077|L2505,-7230,400000,0,2580,2730:2991,2993,3643,6556,6867|Lf2505,-7230,1312335.958,0,2580,2730:2992,2994,3644,6557,6868|A2700,-7560,1000000,0,3000,3510:3005,3153|T0,720,150000,0,1:3007n|T0,810,150000,0,1:3008n|
T0,900,150000,0,1:3009n|T0,990,150000,0,1:3010n|T0,1080,150000,0,1:3011n|T0,855,150000,0,1:3012n|T0,945,150000,0,1:3013n|T0,1035,150000,0,1:3014n|T0,1125,150000,0,1:3015n|T0,1215,150000,0,1:3016n|T0,1305,150000,0,1:3017n|T0,1395,150000,0,1:3018n|L-3000,4200,6000000,6000000,-4110,-4470:3033|
L3120,600,4000000,2800000,2100,3900:3034n,5632n,5634n,5637n,5639n,9040n|U-36:3036,10794|U-37:3037,7074|U28:3040n,3188,3343,4083,5016,10801|U30:3042n,3345,11012n,11020,22230|U31:3043n,10731,11013n,11021,22231|U32:3044n,3064,6707n,7791,10732,11014n,11022,22232|
U33:3045n,3065,3767,6708n,7792,8687,10733,11015n,11023|U34:3046n,3768,6709n,7793,7799n,7803,7804,8682,9716,10699,11016n,11024|U35:3047n,4037n,5048n,7800n,9391,10792,11017n,11025|U36:3048n,4038n,7805,8836,9356,10702,10793,11018n,11026|U37:3049n,3890,5836,8837,9357,10836n,11019n,11027|
L3900,-1140,500000,500000,3855,3945:3057|T0,1440,500000,-6000000:3059n,10306n|T0,-5400,520000,-4480000:3070,3071,3701,6610|T2630,-244350s,700000,0,0.99998:3072,3075,3555,6481|T2580,-248850s,500000,0,0.99998:3073,3076|T2570,-253350s,300000,0,0.99998:3074,3077,3556,6482|
L1870,-6000,1000000,1000000,1645,2095:3081|L1080,-6000,1500000,5000000,1650,2100:3082,3084,3666,6580|A1080,-6000,1500000,6000000,1650,2100:3083,3085,3665,6579|A1440,-5040,400000,0,1440,1890:3086,3087,3513,6439|L2180,-5145,1500000,1000000,2225,2320:3088,3090,3546,6472|
Lu2180,-5145,4921250,3280833.333,2225,2320:3089,3091,3547,6473|U51:3097,6688,9481,23871|U52:3098,6689,9482,23872|U53:3099,6690|U54:3100,6691,8692|U55:3101,6692,8693|L-1920,8100,1000000,2000000,-1680,-2160:3107,8059|T2970,-145,47000,50000,0.999997:3108|T177210s,-7686s,40000,70000,0.9999999:3109|
L-2220,8700,2500000,2500000,-2160,-2280:3111,7899|L0,8040,0,0,-1080,-2160:3112,7845|T-1680,9180,50000,100000,0.99999:3113|T16546.3215s,-288279.0285s,1000000,1000000,1:3114n|T16546.3215s,-277479.0285s,1000000,1000000,1:3115n|T16546.3215s,-266679.0285s,1000000,1000000,1:3116n|
T16546.3215s,-255879.0285s,1000000,1000000,1:3117n|T16546.3215s,-245079.0285s,1000000,1000000,1:3118n|T0,1140,500000,0,1:3126n|T0,1200,500000,0,1:3127n,6870n|T0,1260,500000,0,1:3128n|T0,1320,500000,0,1:3129n|T0,1380,500000,0,1:3130n|T0,1440,500000,0,1:3131n|T0,1500,500000,0,1:3132n|
T0,1560,500000,0,1:3133n|T0,1620,500000,0,1:3134n,5253n|T0,1680,500000,0,1:3135n|T0,1740,500000,0,1:3136n|T0,1800,500000,0,1:3137n,5254n|T0,1860,500000,0,1:3138n|T0,65008.044s,100178.1808,-6500614.7836,0.99999425:3152n|U7:3154,3714,6336,22207,22307,22407,22607,22707,22807|
U8:3155,3715,6337,22208,22308,22408,22608,22708,22808|U9:3156,3716,6338,22209,22309,22409,22609,22709,22809|U10:3157,3717,3740,6339,22210,22310,22410,22610,22710,22810|U14:3158,3721,3744,4487,6343,6369,22214,22314,22414,22614,22714,22814|
U15:3159,3722,3745,4488,6344,6370,22215,22315,22415,22615,22715,22815|U16:3160,3723,3746,4489,6345,6371,8909,22216,22316,22416,22616,22716,22816|L0,-5100,930000,6430000,2670,3210:3161,3162|L-1290,9960,400000,300000,-1240,-1340:3163|U-57:3169,9874,10315|
A164048.3172s,-304041.438s,1000000,1000000,151641.9864s,176454.648s:3174|A164048.3172s,-299695.0572s,1000000,1000000,151641.9864s,176454.648s:3175|U23:3183,6210,9709|U24:3184,6211,9712,9713|U25:3185,5014|U26:3186,5015|U27:3187,4082|L-5400,-3960,0,0,-3640,-3800:3204|L-5400,-3240,0,0,-3640,-3800:3205|
L-5400,-2520,0,0,-3640,-3800:3206|L-5400,-10440,0,0,-3880,-4040:3207|L-5400,-3960,0,0,-3880,-4040:3208|L-5400,-3240,0,0,-3880,-4040:3209|L-5400,2520,0,0,-3880,-4040:3210|L-5400,3240,0,0,-3880,-4040:3211|L-5400,3960,0,0,-3880,-4040:3212|L-5400,4680,0,0,-3880,-4040:3213|L-5400,5400,0,0,-3880,-4040:3214|
L-5400,6120,0,0,-3880,-4040:3215|L-5400,6840,0,0,-3880,-4040:3216|L-5400,7560,0,0,-3880,-4040:3217|L-5400,8280,0,0,-3880,-4040:3218|L-5400,9000,0,0,-3880,-4040:3219|L-5400,9720,0,0,-3880,-4040:3220|L-5400,-6120,0,0,-4120,-4280:3221|L-5400,-5400,0,0,-4120,-4280:3222|L-5400,-4680,0,0,-4120,-4280:3223|
L-5400,-3960,0,0,-4120,-4280:3224|L-5400,-1080,0,0,-4120,-4280:3225|L-5400,-360,0,0,-4120,-4280:3226|L-5400,360,0,0,-4120,-4280:3227|L-5400,1080,0,0,-4120,-4280:3228|L-5400,1800,0,0,-4120,-4280:3229|L-5400,2520,0,0,-4120,-4280:3230|L-5400,3240,0,0,-4120,-4280:3231|L-5400,3960,0,0,-4120,-4280:3232|
L-5400,4680,0,0,-4120,-4280:3233|L-5400,5400,0,0,-4120,-4280:3234|L-5400,6120,0,0,-4120,-4280:3235|L-5400,6840,0,0,-4120,-4280:3236|L-5400,7560,0,0,-4120,-4280:3237|L-5400,8280,0,0,-4120,-4280:3238|L-5400,9000,0,0,-4120,-4280:3239|L-5400,9720,0,0,-4120,-4280:3240|L-5400,10440,0,0,-4120,-4280:3241|
L-5400,-9180,0,0,-4360,-4520:3242|L-5400,-8100,0,0,-4360,-4520:3243|L-5400,-7020,0,0,-4360,-4520:3244|L-5400,-5940,0,0,-4360,-4520:3245|L-5400,-4860,0,0,-4360,-4520:3246|L-5400,-3780,0,0,-4360,-4520:3247|L-5400,-1620,0,0,-4360,-4520:3248|L-5400,-540,0,0,-4360,-4520:3249|
L-5400,540,0,0,-4360,-4520:3250|L-5400,1620,0,0,-4360,-4520:3251|L-5400,2700,0,0,-4360,-4520:3252|L-5400,3780,0,0,-4360,-4520:3253|L-5400,4860,0,0,-4360,-4520:3254|L-5400,5940,0,0,-4360,-4520:3255|L-5400,7020,0,0,-4360,-4520:3256|L-5400,8100,0,0,-4360,-4520:3257|L-5400,9180,0,0,-4360,-4520:3258|
L-5400,10260,0,0,-4360,-4520:3259|L-5400,-10080,0,0,-4600,-4760:3260|L-5400,-8640,0,0,-4600,-4760:3261|L-5400,-7200,0,0,-4600,-4760:3262|L-5400,-5760,0,0,-4600,-4760:3263|L-5400,-4320,0,0,-4600,-4760:3264|L-5400,-2880,0,0,-4600,-4760:3265|L-5400,-1440,0,0,-4600,-4760:3266|
L-5400,0,0,0,-4600,-4760:3267|L-5400,1440,0,0,-4600,-4760:3268|L-5400,2880,0,0,-4600,-4760:3269|L-5400,4320,0,0,-4600,-4760:3270|L-5400,5760,0,0,-4600,-4760:3271|L-5400,7200,0,0,-4600,-4760:3272|L-5400,8640,0,0,-4600,-4760:3273|L-5400,10080,0,0,-4600,-4760:3274|L-4680,9720,0,0,-4600,-4760:3294|
U-5:3296|U-6:3297|U-7:3298|U-8:3299|L207063.19415s,1440,500000,6375000,3560,3480:3300n,3301n|L-1995,8820,9300000,4500000,-1845,-2145:3308,8058|A0,-7200,0,-4000000,2040,2430:3310,3311,3488,6414,10917|A3000,-9240,0,0,3300,3900:3338,3467,6393|L228206.43s,-5512,6200000,3000000,2940,4620:3348|
L2025,-4740,609601.22,0,2170,2060:3358,3631,6542,32119|Lf2025,-4740,2000004,0,2170,2060:3359|L1910,-4860,609600,0,2090,1950:3360,3655,6569,32133|L2410,-4665,600000,0,2517,2453:3362,3649,6562,32128|L2360,-4665,600000,0,2458,2396:3364,3651,6564,32129|U59:3372,3706,6328|U60:3373,3707,6329|
T0,-6900,500000,0,0.9992:3400,3402|T0,-6900,0,0,0.9992:3401,3403|L2850,800,400000,400000,2940,2760:3416n|Lu2300,-5880,1312333.3333,0,2387,2323:3419,3427,3541,6467|Lu2200,-5910,1312333.3333,1312333.3333,2314,2236:3420,3428,3543,6469|Tu2085,-6935,656166.6667,26246666.6667,0.9999:3421,3429,3610,6521|
Tu2085,-7000,1640416.6667,19685000,0.9999:3422,3430,3608,6519|Tu2085,-7115,2624666.6667,13123333.3333,0.9999:3423,3431,3612,6523|Lu2060,-5520,1312333.3333,0,2174,2096:3433,3441,3485,6411|Lu1960,-5520,1312333.3333,1312333.3333,2086,1998:3434,3442,3487,6413|
Tu2200,-5300,984250,0,0.999975:3435,3443,3529,6455|Tu2200,-5410,2296583.3333,0,0.999941177:3436,3444,3531,6457|Tu2550,-4300,984250,0,0.999966667:3437,3445,3614,6525|Tu2465,-4290,328083.3333,0,0.99999375:3438,3446,3654,6568|L182872.134s,15693.177s,150328,166262,2990,3070:3447|
L1080,-4620,750000,650000,1080,1080:3448|Lu1830,-5550,3280833.3333,0,1960,1870:3451,3456,3551,6477|Lu1710,-5480,3280833.3333,0,1842,1758:3452,3457,3553,6479|Lu1530,-5480,3280833.3333,0,1670,1570:3453|Lu2540,-6020,1968500,0,2664,2570:3454,3455,3459,3660,6574|
Lu2630,-6000,1968500,0,2741,2665:3458,3658,4457,6572|T2610,-248850s,500000,0,0.99998:3463,3464,3554,6480|T3240,-8520,500000,0,0.9999:3469,6395,26932|T3240,-8760,500000,0,0.9999:3470,6396,26933|T3240,-9000,500000,0,0.9999:3471,6397,26934|T3240,-9240,500000,0,0.9999:3472,6398,26935|
T3240,-9480,500000,0,0.9999:3473,6399,26936|T3240,-9720,500000,0,0.9999:3474,6400,26937|T3240,-9960,500000,0,0.9999:3475,6401,26938|T3240,-10200,500000,0,0.9999:3476,6402,26939|L3060,-10560,1000000,0,3230,3110:3477,6403,26940|Lu2420,-6690,1640416.6667,3280833.3333,2507,2443:3560,3568,3680,6626|
Lu2300,-6690,1640416.6667,6561666.6667,2439,2341:3566,3569,3677,6625|Lu2200,-6690,1640416.6667,9842500,2301,2233:3567,3570,3683,6627|E5400,10800,0,0:3571|E5400,-9000,0,0:3572|E5400,-6000,0,0:3573|E5400,-2400,0,0:3574|E5400,600,0,0:3575|E5400,5400,0,0:3576|A0,7920,0,0,-1080,-2160:3577,9473|
A3540,-7950,500000,500000,3700,4080:3578,3579|L0,-6720,0,0,3720,4200:3580,3581|U1:3708,6330|U2:3709,6331|U3:3710,6332|U4:3711,3750,6333,6634|U5:3712,3751,6334,6635|U6:3713,6335|Lu2380,-4950,1968500,0,2502,2426:3728,3734,3753,6549|Lu2280,-4950,1968500,0,2402,2324:3729,3735,3754,6551|
Tu2430,-6310,656166.6667,0,0.9999375:3730,3736,3755,6612|Tu2430,-6440,1312333.3333,328083.3333,0.9999375:3731,3737,3756,6614|Tu2430,-6525,1968500,0,0.9999375:3732,3738,3757,6618|Tu2430,-6605,2624666.6667,328083.3333,0.9999375:3733,3739,3758,6616|Tu1270,-9480,1640416.6667,0,0.99999:3759,3760,6633|
L-3300,-2220,0,0,-3240,-3285:3762|T-2640,-10590,400000,800000,1:3764n|L0,990,0,0,2755,2585:3766|T1920,-3885,550000,100000,1:3770|T0,-6660,0,0,0.9999:3775,3779,22262,22462,22762|T0,-6840,0,0,0.9999:3776,3780,22263,22463,22763|T0,-7020,0,0,0.9999:3777,3781,22264,22464,22764|
T0,-7200,0,0,0.9999:3778,3782,3801,3802,22265,22465,22765|T-90246.7894s,-468406.6816s,14200,15500,1:3783|T0,9960,3500000,10000000,1:3788n|T0,10140,3500000,10000000,1:3789n|T0,10740,3500000,10000000,1:3790n|T0,-10680,3500000,10000000,1:3791n|T0,-10590,3500000,10000000,1:3793n|
L2640,-4200,800000,0,3000,2760:3798,3799|T1950,-5385,500000,1300000,0.9998335:3814,3815,3816,6508|T0,7140,250000,0,0.9999:3825|T0,40702.5s,1500025.141,-667.282,1.000006:3845n|T0,48802.56s,1500044.695,-667.13,1.0000058:3846n|T0,56902.624306s,1500064.274,-667.711,1.00000561024:3847n|
T0,65002.68s,1500083.521,-668.844,1.0000054:3848n|T0,73102.74s,1500102.765,-670.706,1.0000052:3849n|T0,81202.8s,1500121.846,-672.557,1.0000049:3850n|L-2460,10380,3000000,7000000,-2250,-2670:3851n|L-5400,9420,500000,0,-4600,-4760:3852n|T0,1140,19500000,0,1:3873n|T0,1200,20500000,0,1:3874n|
T0,1260,21500000,0,1:3875n|T0,1320,22500000,0,1:3876n|T0,1380,23500000,0,1:3877n|T0,1440,24500000,0,1:3878n|T0,1500,25500000,0,1:3879n|T0,1560,26500000,0,1:3880n|T0,1620,27500000,0,1:3881n|T0,1680,28500000,0,1:3882n|T0,1740,29500000,0,1:3883n|T0,1800,30500000,0,1:3884n|T0,1860,31500000,0,1:3885n|
L2520,180,1700000,1200000,2475,2565:3942,9822,9842|L2580,180,1700000,2200000,2535,2625:3943,9823,9843|L2640,180,1700000,3200000,2595,2685:3944,9824,9844|L2700,180,1700000,4200000,2655,2745:3945,9825,9845|L2760,180,1700000,5200000,2715,2805:3946,9826,9846|
L2820,180,1700000,6200000,2775,2865:3947,9827,9847|L2880,180,1700000,7200000,2835,2925:3948,9828,9848|L2940,180,1700000,8200000,2895,2985:3949,9829,9849|L3000,180,1700000,9200000,2955,3045:3950,9830,9850|L2160,-4770,0,0,2220,2370:3968,3969,3970,6591|E5400,0,0,0:6931|E-5400,0,0,0:6932n|
L2940,-5700,0,0,2940,4620:3979|T0,3320,500000,0,1:3997|T0,1704,200000,-5000000,0.99994:4026n|T0,720,500000,10000000,0.9999:4048|T0,840,500000,10000000,0.9999:4049|T0,960,500000,10000000,0.9999:4050|T0,1080,500000,10000000,0.9999:4051|T0,1200,500000,10000000,0.9999:4056|
T0,1320,500000,10000000,0.9999:4057|T0,1440,500000,10000000,0.9999:4058|T0,1560,500000,10000000,0.9999:4059|T0,1680,500000,10000000,0.9999:4060|U-33:4061,9157|U-34:4062,9158|U-35:4063,10795|T0,540,200000,-5000000,0.99998:4093|T0,600,400000,-5000000,0.99998:4094|T0,705,600000,-5000000,0.99998:4095|
T0,900,800000,-5000000,1:4096|T810,8685,100000,200000,1:4414,6637|L-1620,7920,0,0,-1080,-2160:4462|U-38:4471,5629,7075,10674|T0,4500,13500000,0,1:4491n,10947|T0,4860,14500000,0,1:4492n,10948|T0,5220,15500000,0,1:4493n,10949|T0,5580,16500000,0,1:4494n|T0,5940,17500000,0,1:4495n|
T0,6300,18500000,0,1:4496n|T0,6660,19500000,0,1:4497n|T0,7020,20500000,0,1:4498n|T0,7380,21500000,0,1:4499n|T0,7740,22500000,0,1:4500n|T0,8100,23500000,0,1:4501n|T0,4500,500000,0,1:4502n,4534n|T0,4860,500000,0,1:4503n,4536n|T0,5220,500000,0,1:4504n,4538n|T0,5580,500000,0,1:4505n,4540n|
T0,5940,500000,0,1:4506n,4542n|T0,6300,500000,0,1:4507n,4544n|T0,6660,500000,0,1:4508n,4546n|T0,7020,500000,0,1:4509n,4548n|T0,7380,500000,0,1:4510n,4550n|T0,7740,500000,0,1:4511n,4552n|T0,8100,500000,0,1:4512n,4554n|T0,4500,25500000,0,1:4513n|T0,4680,26500000,0,1:4514n|T0,4860,27500000,0,1:4515n|
T0,5040,28500000,0,1:4516n|T0,5220,29500000,0,1:4517n|T0,5400,30500000,0,1:4518n|T0,5580,31500000,0,1:4519n|T0,5760,32500000,0,1:4520n|T0,5940,33500000,0,1:4521n|T0,6120,34500000,0,1:4522n|T0,6300,35500000,0,1:4523n|T0,6480,36500000,0,1:4524n|T0,6660,37500000,0,1:4525n|T0,6840,38500000,0,1:4526n|
T0,7020,39500000,0,1:4527n|T0,7200,40500000,0,1:4528n|T0,7380,41500000,0,1:4529n|T0,7560,42500000,0,1:4530n|T0,7740,43500000,0,1:4531n|T0,7920,44500000,0,1:4532n|T0,8100,45500000,0,1:4533n|T0,4680,500000,0,1:4535n|T0,5040,500000,0,1:4537n|T0,5400,500000,0,1:4539n|T0,5760,500000,0,1:4541n|
T0,6120,500000,0,1:4543n|T0,6480,500000,0,1:4545n|T0,6840,500000,0,1:4547n|T0,7200,500000,0,1:4549n|T0,7560,500000,0,1:4551n|T0,7920,500000,0,1:4553n|T0,540,32500000,0:4647,5652n,10288n,10289|L950,-1440,161587.83,128511.202,900,1000:4826|L3060,630,0,0,2920,3220:4839n,5243|
T0,330,100000,1000000,1:4855n|T0,390,100000,1000000,1:4856n|T0,450,100000,1000000,1:4857n|T0,510,100000,1000000,1:4858n|T0,570,100000,1000000,1:4859n|T0,630,100000,1000000,1:4860n|T0,690,100000,1000000,1:4861n|T0,750,100000,1000000,1:4862n|T0,810,100000,1000000,1:4863n|T0,870,100000,1000000,1:4864n|
T0,930,100000,1000000,1:4865n|T0,990,100000,1000000,1:4866n|T0,1050,100000,1000000,1:4867n|T0,1110,100000,1000000,1:4868n|T0,1170,100000,1000000,1:4869n|T0,1230,100000,1000000,1:4870n|T0,1290,100000,1000000,1:4871n|T0,1350,100000,1000000,1:4872n|T0,1410,100000,1000000,1:4873n|
T0,1470,100000,1000000,1:4874n|T0,1530,100000,1000000,1:4875n|T0,1590,100000,1000000,1:4876n|T0,1650,100000,1000000,1:4877n|T0,1710,100000,1000000,1:4878n|T0,1770,100000,1000000,1:4879n|T0,1830,100000,1000000,1:4880n|A1380,-5760,0,0,1770,2730:5070,5071,5072,6350|T3480,330,100000,1000000,1:5105n|
T3480,390,100000,1000000,1:5106n|T3480,450,100000,1000000,1:5107n|T3480,510,100000,1000000,1:5108n|T3480,570,100000,1000000,1:5109n|T3480,630,100000,1000000,1:5110n|T3480,690,100000,1000000,1:5111n|T3480,750,100000,1000000,1:5112n|T3480,810,100000,1000000,1:5113n|T3480,870,100000,1000000,1:5114n|
T3480,930,100000,1000000,1:5115n|T3480,990,100000,1000000,1:5116n|T3480,1050,100000,1000000,1:5117n|T3480,1110,100000,1000000,1:5118n|T3480,1170,100000,1000000,1:5119n|T3480,1230,100000,1000000,1:5120n|T3480,1290,100000,1000000,1:5121n|T3480,1350,100000,1000000,1:5122n|
T3480,1410,100000,1000000,1:5123n|T3480,1470,100000,1000000,1:5124n|T3480,1530,100000,1000000,1:5125n|T3480,1590,100000,1000000,1:5126n|T3480,1650,100000,1000000,1:5127n|T3480,1710,100000,1000000,1:5128n|T3480,1770,100000,1000000,1:5129n|T3480,1830,100000,1000000,1:5130n|
T2280,7500,200000,500000,1:5180n|T2280,7620,200000,500000,1:5181n|T2280,7620,200000,550000,1:5182n|T2280,7740,200000,500000,1:5183n|T2280,7860,200000,500000,1:5184n|T2280,7500,200000,600000,1:5185n|T2280,7740,200000,600000,1:5187n|T2280,7860,200000,600000,1:5188n|T0,720,500000,500000:5223|
T0,1980,500000,0,1:5255n|T0,2160,500000,0,1:5256n|T0,2340,500000,0,1:5257n|T0,2520,500000,0,1:5258n|T0,2700,500000,0,1:5259n|T0,1620,9500000,0,1:5269n|T0,1800,10500000,0,1:5270n|T0,1980,11500000,0,1:5271n|T0,2160,12500000,0,1:5272n|T0,2340,13500000,0,1:5273n|T0,2520,14500000,0,1:5274n|
T0,2700,15500000,0,1:5275n|T0,-420,200000,-6000000,0.999997:5316|L0,-5040,1000000,0,2670,3270:5320,5321|L3900,-1140,1700000,300000,3855,3945:5325|U-20:5355,31995|U-19:5356,5361,5389,8951,9150,9155,9265,9699,20049,31994|U-21:5357,5382,31996|U-18:5362,5387,8950,9149,9154,9698,20048,31993|
T0,-5040,500000,0,0.9999:5367n,8908|U-22:5383,31997|U-26:5396|L-4680,9780,7000000,5000000,-4600,-4760:5479n|L-4470,9900,5000000,3000000,-4420,-4520:5480n|L-4290,9960,3000000,1000000,-4240,-4340:5481n|T0,690,1500000,5500000:5523|U-54:5550,8456,9494,23884|U-55:5551|U-56:5552|T0,680,1000000,0,1:5596|
E3120,600,4321000,3210000:5633n,5635n,5636n,5638n,9039n|U-39:5644,7076|Tu2550,-4350,1640416.6667,0,0.999964286:5646,5654,5655,6590|T0,180,31500000,0:5649,5651n,10286n,10287|T0,900,33500000,0:5650,5653n,10290n,10291|U-1:5700,8903|U40:5837,7375,8840,9296,9360|U-17:5839,31992|
T0,720,500000,10000000:5842,9159|T0,1800,500000,10000000,0.9999:5844|T0,-10620,1500000,5000000:5887|L292742.0136s,-6660,0,0,5100,4620:5921|L292742.0136s,-2340,0,0,5100,4620:5922|L292742.0136s,1980,0,0,5100,4620:5923|L292742.0136s,6300,0,0,5100,4620:5924|L292742.0136s,10620,0,0,5100,4620:5925|
L263360.6671s,-6660,0,0,4620,4140:5926|L263360.6671s,-2340,0,0,4620,4140:5927|L263360.6671s,1980,0,0,4620,4140:5928|L263360.6671s,6300,0,0,4620,4140:5929|L263360.6671s,10620,0,0,4620,4140:5930|L234364.5752s,-6660,0,0,4140,3660:5931|L234364.5752s,-2340,0,0,4140,3660:5932|
L234364.5752s,1980,0,0,4140,3660:5933|L234364.5752s,6300,0,0,4140,3660:5934|L234364.5752s,10620,0,0,4140,3660:5935|L307573.626s,-1800,25500000,1500000,5220,5020:6050|L295410.3296s,-3120,18500000,2500000,5020,4820:6051|L295410.3296s,-720,20500000,2500000,5020,4820:6052|
L283346.4151s,-4140,29500000,3500000,4820,4620:6053,6103|L283346.4151s,-2340,31500000,3500000,4820,4620:6054|L283346.4151s,-600,33500000,3500000,4820,4620:6055|L271311.8519s,-3840,20500000,4500000,4620,4420:6056|L271311.8519s,-2340,22500000,4500000,4620,4420:6057|
L271311.8519s,-840,24500000,4500000,4620,4420:6058|L259290.0331s,-3720,41500000,5500000,4420,4220:6059|L259290.0331s,-2520,43500000,5500000,4420,4220:6060|L259290.0331s,-1320,45500000,5500000,4420,4220:6061|L247274.912s,-3360,26500000,6500000,4220,4020:6062|
L247274.912s,-2280,28500000,6500000,4220,4020:6063|L247274.912s,-1200,30500000,6500000,4220,4020:6064|L235263.7415s,-3060,11500000,7500000,4020,3820:6065|L235263.7415s,-2040,13500000,7500000,4020,3820:6066|L223255.1048s,-3120,20500000,8500000,3820,3620:6067|
L223255.1048s,-2220,22500000,8500000,3820,3620:6068|L295410.3296s,960,22500000,2500000,5020,4820:6069|L283346.4151s,1260,11500000,3500000,4820,4620:6070|L271311.8519s,600,26500000,4500000,4620,4420:6071|L271311.8519s,2040,28500000,4500000,4620,4420:6072|
L259290.0331s,840,11500000,5500000,4420,4220:6073|L259290.0331s,2040,13500000,5500000,4420,4220:6074|L295410.3296s,3180,24500000,2500000,5020,4820:6075|L295410.3296s,5580,26500000,2500000,5020,4820:6076|L283346.4151s,3120,13500000,3500000,4820,4620:6077|
L283346.4151s,4980,15500000,3500000,4820,4620:6078|L283346.4151s,6840,17500000,3500000,4820,4620:6079|L283346.4151s,8700,19500000,3500000,4820,4620:6080|L271311.8519s,3480,30500000,4500000,4620,4420:6081|L271311.8519s,4920,32500000,4500000,4620,4420:6082|
L271311.8519s,6360,34500000,4500000,4620,4420:6083|L271311.8519s,7800,36500000,4500000,4620,4420:6084|L271311.8519s,9240,38500000,4500000,4620,4420:6085|L271311.8519s,10740,40500000,4500000,4620,4420:6086|L259290.0331s,3240,15500000,5500000,4420,4220:6087|
L259290.0331s,4440,17500000,5500000,4420,4220:6088|L259290.0331s,5700,19500000,5500000,4420,4220:6089|L259290.0331s,6960,21500000,5500000,4420,4220:6090|L259290.0331s,8220,23500000,5500000,4420,4220:6091|L259290.0331s,9480,25500000,5500000,4420,4220:6092|
L259290.0331s,10740,27500000,5500000,4420,4220:6093|L259290.0331s,-9780,29500000,5500000,4420,4220:6094,6351|L259290.0331s,-8820,31500000,5500000,4420,4220:6095,6352|L247274.912s,-9900,14500000,6500000,4220,4020:6096,6353|L247274.912s,-8820,16500000,6500000,4220,4020:6097,6354|
L307573.626s,-5400,23500000,1500000,5220,5020:6098|L295410.3296s,-6900,14500000,2500000,5020,4820:6099|L295410.3296s,-4500,16500000,2500000,5020,4820:6100|L283346.4151s,-7740,25500000,3500000,4820,4620:6101|L283346.4151s,-5940,27500000,3500000,4820,4620:6102|
L271311.8519s,-7740,14500000,4500000,4620,4420:6104|L271311.8519s,-6240,16500000,4500000,4620,4420:6105|L271311.8519s,-4740,18500000,4500000,4620,4420:6106|L259290.0331s,-7860,33500000,5500000,4420,4220:6107|L259290.0331s,-6660,35500000,5500000,4420,4220:6108|
L259290.0331s,-5460,37500000,5500000,4420,4220:6109|L259290.0331s,-4260,39500000,5500000,4420,4220:6110|L247274.912s,-7920,18500000,6500000,4220,4020:6111|L247274.912s,-6780,20500000,6500000,4220,4020:6112|L247274.912s,-5640,22500000,6500000,4220,4020:6113|
L247274.912s,-4500,24500000,6500000,4220,4020:6114|L307573.626s,1800,27500000,1500000,5220,5020:6115|L307573.626s,5400,29500000,1500000,5220,5020:6116|L307573.626s,9000,31500000,1500000,5220,5020:6117|L307573.626s,-9000,21500000,1500000,5220,5020:6118|
L295410.3296s,7980,28500000,2500000,5020,4820:6119|L295410.3296s,9960,10500000,2500000,5020,4820:6120|L295410.3296s,-9240,12500000,2500000,5020,4820:6121|L283346.4151s,10560,21500000,3500000,4820,4620:6122|L283346.4151s,-9180,23500000,3500000,4820,4620:6123|
L271311.8519s,-9300,12500000,4500000,4620,4420:6124|L259290.0331s,-300,47500000,5500000,4420,4220:6125|Lf1160,4834,2950000,1900000,1160,1182:6141|L720,-6120,2500000,0,1050,1770:6362n|Lf1160,-4834,2950000,1900000,1160,1182:6391|Tu2620,-4110,984250,0,0.9999:6484,26847,26855,26863|
Tu2570,-4210,2952750,0,0.999966667:6486,26848,26856,26864|Lu2700,-5655,2624666.6667,328083.3333,2823,2737:6501,26850,26858,26866|Lu2790,-5586,2624666.6667,328083.3333,2918,2822:6503,26849,26857,26865|Lu2580,-5640,2624666.6667,328083.3333,2713,2627:6505,26851,26859,26867|
Lu2390,-6000,1640416.6667,0,2580,2400:6517,6880,26852,26860,26868|Lu2310,-4770,1968500,0,2415,2340:6601,26853,26861,26869|Lu2220,-4860,1968500,0,2333,2249:6603,26854,26862,26870|L2640,-4110,0,0,3600,2760:6622,32198|A2640,-4110,0,0,3600,2760:6623,6624|T0,-3600,500000,10000000:6703|
T0,380250s,50000,1300000,1.000024:6720|T0,380250s,50000,1300000,1.00002514:6721|T0,348750s,50000,1400000,1:6722|T0,348750s,50000,1500000,0.99999387:6723|U-41:6732,7078|U-42:6733,7079|U-43:6734,7080|U-44:6735,7081|U-46:6736|U-47:6737,9487,23877|T0,720,7000000,0,0.9985:6875n,7794|
T0,720,3000000,0,1:6876n,7795|L2160,-5895,400000,0,2370,2250:6922,6924|Lu2160,-5895,1312333.3333,0,2370,2250:6923,6925|L2460,1200,0,0,2340,2580:6962n|U41:7376,9297|T0,4111,1300000,14743.5,1:7692|T0,4291,2300000,14743.5,1:7693|T0,4471,3300000,14743.5,1:7694|T0,4651,4300000,14743.5,1:7695|
T0,4831,5300000,14743.5,1:7696|L58519.558728s,291150s,1000000,1000000,825,1125:7756|L100805.684292s,5670,1000000,1000000,1620,1740:7757|L93609.277308s,5565,1000000,1000000,1480,1640:7758|L93158.108892s,309150s,1000000,1000000,88650s,97650s:7759|
L103050.364536s,4620,1000000,1000000,102150s,103950s:7760|L80561.056356s,256950s,1000000,1000000,74850s,86250s:7761|L105308.145576s,4560,1000000,1000000,1685,1825:7762|L114306.605892s,278550s,1000000,1000000,1845,1965:7763|L125120.551464s,4590,1000000,1000000,1985,2185:7764|
L85055.496552s,308250s,1000000,1000000,81150s,88950s:7765|L86419.073556s,282150s,1000000,1000000,1320,1560:7766|L67968.567864s,4605,1000000,1000000,59850s,76050s:7767|L89102.192796s,5640,1000000,1000000,1445,1525:7768|L92250.890892s,328950s,1000000,1000000,90750s,93750s:7769|
L94052.951064s,339750s,1000000,1000000,91350s,96750s:7770|L92284.27686s,5610,1000000,1000000,82950s,101550s:7771|L72910.986264s,303750s,1000000,1000000,1115,1315:7772|L111606.416136s,271350s,1000000,1000000,1800,1920:7773|L96786.199656s,265950s,1000000,1000000,87450s,106050s:7774|
L97677.749628s,291150s,1000000,1000000,89550s,105750s:7775|L108006.16752s,285750s,1000000,1000000,1740,1860:7776|T615,5595,1000000,1000000,0.9999428:7777|T1260,4935,1000000,1000000,0.9998332:7778|T55350s,4440,1000000,1000000,0.9999913:7779|T54450s,274950s,1000000,1000000,0.9998012:7780|
T630,4560,1000000,1000000,0.9999177:7781|T600,263250s,1000000,1000000,0.9999536:7782|T83250s,5565,1000000,1000000,0.9999821:7783|T99450s,5310,1000000,1000000,0.9999926:7784|T39150s,282150s,1000000,1000000,0.9997942:7785|T1425,5505,1000000,1000000,0.9999822:7786|
T87750s,316350s,1000000,1000000,0.9998584:7787|L153604.35246s,1530,500000,4725824.3591,2520,2600:7801n|T-958,-343,299483.737,2000527.879,1:7882|U-30:7883,7887|T0,7073,50000,4100000,1.0000044:8013|T0,6915,60000,2700000,1.0000022:8014|T0,7340,50000,2300000,1.00000298:8015|
T0,6926,50000,4000000,0.99999592:8016|T0,6820,50000,3050000,0.99999796:8017|T0,380250s,50000,1400000,1.00002514:8018|T0,348750s,50000,1600000,0.99999387:8019|T0,6956,40000,4100000,1.000019:8020|T0,7313,50000,4050000,1.0000055:8021|T0,6844,50000,2750000,1.00000236:8022|
T0,6875,50000,3450000,1.00000628:8023|T0,7290,60000,3800000,1.00004949:8024|T0,6899,50000,3650000,1.00000314:8025|T0,411535s,55000,3700000,1.000014:8026|T0,7016,50000,2550000,0.9999989:8027|T0,7725,50000,2100000,1.0000165:8028|T0,6922,50000,3750000,1.00000157:8029|T0,6910,50000,4050000,1.0000055:8030|
T0,6949,50000,3900000,0.99999906:8031|T0,7116,50000,2500000,1.00000135:8032|Tu0,-3780,1640416.667,0:8035|Tu0,-3420,1640416.667,0:8036|Tf1875,-6730,1800000,1000000,1.00009:8066|Tf1890,-6790,600000,0,1.000055:8067|T0,-3690,24500000,0,0.9999:8082|T0,-3870,25500000,0,0.9999:8083|
L3900,-1140,2700000,300000,3855,3945:8088|L2770,-7230,100000,140000,2770,2770:8327|Lf2770,-7230,328083.9895,459317.5853,2770,2770:8328|T2175,-6898,100000,200000,1.0001:8379,8383|Tu2175,-6898,328083.3333,656166.6667,1.0001:8380,8384|T2175,-6898,300000,400000,1.000135:8381,8385|
Tu2175,-6898,984250,1312333.3333,1.000135:8382,8387|T0,8460,300000,2000000,0.999929:8391|T0,540,500000,0,1:8395|U-53:8455,9493,23883|T2520,-6840,2500000,1200000:8826|T0,1260,7500000,0,0.9999:9141|U-32:9156|A-2400,10500,0,0,-1800,-3000:9191|A-1800,1500,1400000,1300000,-1320,-2280:9221n|
A-2520,2640,1200000,1300000,-2040,-3000:9222n|U46:9476,23866|U47:9477,23867|U48:9478,23868|U49:9479,23869|U50:9480,23870|U-48:9488,23878|U-49:9489,23879|U-50:9490,23880|U-51:9491,23881|U-52:9492,23882|T-124665.36s,-210467.91s,20000,70000,1:9498n|A2040,-7200,600000,0,2580,2880:9674|
T0,5400,500000,0:9680|U-12:9697,20042|Tu1830,-5150,656166.667,0,0.99996:9748|Tu1800,-5250,1968500,0,0.999933333:9749|L2790,180,700000,6600000,2940,2640:9793,9794|E3900,-1140,1700000,1300000:9947|T0,540,3500000,0,1:10285|L-1290,9960,2400000,2300000,-1240,-1340:10314|T0,1080,500000,0,0.9999:10329n|
T0,7073,50000,4000000,1.0000044:10448|T0,6915,60000,2600000,1.0000022:10449|T0,7340,50000,2200000,1.00000298:10450|T0,6926,50000,3900000,0.99999592:10451|T0,6820,50000,2950000,0.99999796:10452|T0,6956,40000,4000000,1.000019:10453|T0,7313,50000,3950000,1.0000055:10454|
T0,6844,50000,2650000,1.00000236:10455|T0,6875,50000,3350000,1.00000628:10456|T0,7290,60000,3700000,1.00004949:10457|T0,6899,50000,3550000,1.00000314:10458|T0,411535s,55000,3600000,1.000014:10459|T0,7016,50000,2450000,0.9999989:10460|T0,7725,50000,2000000,1.0000165:10461|
T0,6922,50000,3650000,1.00000157:10462|T0,6910,50000,3950000,1.0000055:10463|T0,6949,50000,3800000,0.99999906:10464|T0,7116,50000,2400000,1.00000135:10465|T169130.7947s,41502.5775s,20000,100000,1.000121:10477|A1875,-6000,1500000,6000000,1650,2100:10480|Au1875,-6000,4921250,19685000,1650,2100:10481|
E300,1200,0,0:10592|E2700,6000,0,0:10594|E3300,1200,0,0:10596|E3000,-6000,0,0:10598|E-900,8100,0,0:10601|E-900,-3600,0,0:10603|T2400,3420,350000,0,0.9999984965:10726|T2220,3780,350000,0,0.99999730738:10727|T2160,4140,350000,0,0.9999962402:10728|T2340,4500,350000,0,0.999995546:10729|
A2400,-5760,0,0,2715,3375:10788|A2400,-5760,0,0,2685,3345:10820|L2550,2610,1300000,400000,2500,2560:10833n|A-720,-3240,5000000,10000000,-120,-1320:10857|T0,2700,8500000,0,1:10942|T0,3060,9500000,0,1:10943|T0,3420,10500000,0,1:10944|T0,3780,11500000,0,1:10945|T0,4140,12500000,0,1:10946|
Tf0,-5940,1640525,-528.75,0.999584:10984|Tf0,-5580,1640461.25,-548.75,0.9995867:10985|Tf0,-5220,1640403.75,-585,0.9995904:10986|Tf0,-4860,1640355,-676.25,0.9995987:10987|T16546.3316s,-288279.02797s,1000000,1000000,1:11114n|T16546.3316s,-277479.02797s,1000000,1000000,1:11115n|
T16546.3316s,-266679.02797s,1000000,1000000,1:11116n|T16546.3316s,-255879.02797s,1000000,1000000,1:11117n|T16546.3316s,-245079.02797s,1000000,1000000,1:11118n|T-1680,9180,150000,200000,0.99999:20047|T0,-3870,15500000,0,0.9999:22337|T0,-3690,14500000,0,0.9999:22338|
T0,-4950,304800,0,0.9999:22351,22651,26891,32191|T0,-4860,304800,0,0.9999:22352,22652,26892,32192|T0,-5040,304800,0,0.9999:22353,22653,26893,32193|T0,-5220,304800,0,0.9999:22354,22654,26894,32194|T0,-5400,304800,0,0.9999:22355,22655,26895,32195|T0,-5580,304800,0,0.9999:22356,22656,26896,32196|
T0,-5760,304800,0,0.9999:22357,22657,26897,32197|T0,-3180,304800,0,0.9999:22641,26898,32181|T0,-3360,304800,0,0.9999:22642,26899,32182|Tu2475,-5355,2822000,492000,1.000029:23302n|Tu2475,-5310,3773000,492000,1.00003:23303n|Tu2475,-5268,4757000,492000,1.000023:23304n|
Tu2433,-5280,8694000,492000,1.000022:23308n|Tu2412,-5451,9678000,492000,1.000024:23309n|Tu2235,-5406,230000,492000,1.000023:23310n|Tu2244,-5379,1378000,622000,1.000023:23311n|Tu2247,-5358,2756000,427000,1.000025:23312n|Tu2205,-5475,6726000,492000,1.000023:23316n|
Tu2208,-5436,7710000,492000,1.000024:23317n|Tu2178,-5328,9678000,492000,1.000024:23319n|Tu1971,-5430,4757000,492000,1.000019:23324n|Tu1989,-5364,6726000,492000,1.000023:23326n|Tu1941,-5400,9678000,492000,1.000016:23329n|T0,5670,200000,1500000,0.9999:23830|T0,5850,200000,1500000,0.9999:23831|
T0,6030,200000,1500000,0.9999:23832|T0,6210,200000,1500000,0.9999:23833|T0,6390,200000,1500000,0.9999:23834|T0,6570,200000,1500000,0.9999:23835|T0,6750,200000,1500000,0.9999:23836|T0,6930,200000,1500000,0.9999:23837|T0,7110,200000,1500000,0.9999:23838|T0,7290,200000,1500000,0.9999:23839|
T0,7470,200000,1500000,0.9999:23840|T0,7650,200000,1500000,0.9999:23841|T0,7830,200000,1500000,0.9999:23842|T0,8010,200000,1500000,0.9999:23843|T0,8190,200000,1500000,0.9999:23844|T0,8370,200000,1500000,0.9999:23845|T0,1440,500000,0:25884n|L2310,-4770,1968500,0,2415,2340:26823,26834,26845|
L2220,-4860,1968500,0,2333,2249:26824,26835,26846|L2250,-5055,500000,0,2278,2278:26979|U-23:31998|U-24:31999|U-25:32000|L2460,-6450,500000,200000,2460,2700:32159|L1530,-5480,1000000,0,1670,1570:32199|T0,2160,500000,10000000:32766`;
  let modernas = null;
  const moderna = c => modernas_().get(c) || null;
  function modernas_() {
    if (!modernas) {
      modernas = new Map();
      for (const x of MODERNAS.replace(/\n/g,"").split("|")) { const [d,cs] = x.split(":"); for (const k of cs.split(",")) modernas.set(parseInt(k,10),{d,norte:k.endsWith("n")}); }
    }
    return modernas;
  }
  // Relevo do Ártico e da Antártida (ArcticDEM, IBCAO, REMA) e Mercator de verdade, sobre WGS 84
  const POLARES = {3413:"stere +lat_0=90 +lat_ts=70 +lon_0=-45",3995:"stere +lat_0=90 +lat_ts=71 +lon_0=0",3996:"stere +lat_0=90 +lat_ts=75 +lon_0=0",3031:"stere +lat_0=-90 +lat_ts=-71 +lon_0=0",3976:"stere +lat_0=-90 +lat_ts=-70 +lon_0=0",3395:"merc +lon_0=0",3832:"merc +lon_0=150"};
  [-150,-100,-33,18,105].forEach((l,i) => POLARES[5936+i] = `stere +lat_0=90 +lon_0=${l} +k=0.994 +x_0=2000000 +y_0=2000000`);
  function defineModerna(c) {
    if (POLARES[c]) return POLARES[c]+(/x_0/.test(POLARES[c]) ? "" : " +x_0=0 +y_0=0")+" +ellps=WGS84";
    const m = moderna(c); if (!m) return null;
    if (m.d[0] === "U") { const z = +m.d.slice(1); return `tmerc +lat_0=0 +lon_0=${6*Math.abs(z)-183} +k=0.9996 +x_0=500000 +y_0=${z < 0 ? 1e7 : 0} +ellps=GRS80`; }
    return formaDe(m.d)+" +ellps=GRS80"+(/^.[uf]/.test(m.d) ? " +to_meter="+PES[m.d[1] === "u" ? 1 : 0] : "");
  }
  function formaDe(d) {
    const [,tipo,pe,resto] = /^([TLAEK])([uf]?)(.*)$/.exec(d), v = resto.split(","), g = x => parseFloat(x || 0)/(/s$/.test(x || "") ? 3600 : 60), um = pe ? PES[pe === "u" ? 1 : 0] : 1;
    return `${{T:"tmerc",L:"lcc",A:"aea",E:"laea",K:"lcc"}[tipo]} +lat_0=${g(v[0])} +lon_0=${g(v[1])} +x_0=${(v[2] || 0)*um} +y_0=${(v[3] || 0)*um}`
      +(tipo === "T" ? ` +k=${v[4] || .9996}` : tipo === "E" ? "" : tipo === "K" ? ` +lat_1=${g(v[0])} +k=${v[4]}` : ` +lat_1=${g(v[4])} +lat_2=${g(v[5])}`);
  }
  function defineNacional(nome) {
    const c = Number(/EPSG(?::[\d.]*)?[:/](?:0\/)?(\d+)$/i.exec(String(nome || "").trim())?.[1]),
      faixa = [5342,22170,22180].map(b => c-b).find(n => n >= 1 && n <= 7), // Argentina: 7 faixas de 3 graus
      d = faixa ? `tmerc +lat_0=-90 +lon_0=${3*faixa-75} +x_0=${faixa*1e6+5e5} +y_0=0 +ellps=WGS84` : NACIONAIS[c] || defineAntiga(c) || defineModerna(c) || defineLocal(c);
    return d ? "+proj="+d+(/towgs84/.test(d) ? "" : " +towgs84=0,0,0")+(/to_meter/.test(d) ? "" : " +units=m")+" +no_defs" : null;
  }
  // Projeções nacionais nos dois sentidos, para ler relevo: um GeoTIFF tem milhões de células e o leitor de Shapefile só volta.
  // Fórmulas de Snyder e da EPSG, conferidas com o PROJ. Devolve {ida, volta} entre longitude/latitude WGS84 e metros, ou null.
  const ELIPSES = {GRS80:[6378137,298.257222101],WGS84:[6378137,298.257223563],airy:[6377563.396,299.3249646],bessel:[6377397.155,299.1528128],intl:[6378388,297],GRS67:[6378160,298.247167427],aust_SA:[6378160,298.25],krass:[6378245,298.3]};
  function projeta(definicao) {
    const q = {}; String(definicao).split(/\s+/).forEach(x => { const m = /^\+?([\w]+)=(.+)$/.exec(x); if (m) q[m[1]] = m[2]; });
    const R = Math.PI/180, n = (k,d = 0) => k in q ? +q[k] : d, [a,rf] = q.a ? [+q.a,+q.rf] : ELIPSES[q.ellps] || [], f = 1/rf, e2 = 2*f-f*f, e = Math.sqrt(e2),
      l0 = n("lon_0")*R, p0 = n("lat_0")*R, k0 = n("k",n("k_0",1)), x0 = n("x_0"), y0 = n("y_0"), um = n("to_meter",1), {sin,cos,tan,atan,atan2,asin,sqrt,hypot,exp,log,PI} = Math;
    if (!a) return null;
    const ts = p => tan(PI/4-p/2)/((1-e*sin(p))/(1+e*sin(p)))**(e/2), ms = p => cos(p)/sqrt(1-e2*sin(p)**2),
      deTs = t => { let p = PI/2-2*atan(t); for (let i=0;i<8;i++) p = PI/2-2*atan(t*((1-e*sin(p))/(1+e*sin(p)))**(e/2)); return p; },
      qs = p => { const s = sin(p); return (1-e2)*(s/(1-e2*s*s)-log((1-e*s)/(1+e*s))/(2*e)); },
      deQs = v => { let p = asin(Math.max(-1,Math.min(1,v/2))); for (let i=0;i<12;i++) { const s = sin(p), c = 1-e2*s*s; if (cos(p) < 1e-9) break; p += c*c/(2*cos(p))*(v/(1-e2)-s/c+log((1-e*s)/(1+e*s))/(2*e)); } return p; },
      // esfera de Gauss, comum à Suíça, Holanda, Romênia, Hungria e Tchéquia
      gauss = (p1,C) => { const g = p => tan(p/2+PI/4)**C*((1-e*sin(p))/(1+e*sin(p)))**(C*e/2), b0 = asin(sin(p1)/C), K = tan(b0/2+PI/4)/g(p1);
        return {b0,ida:p => 2*atan(K*g(p))-PI/2,volta:b => { const t = (tan(b/2+PI/4)/K)**(1/C); let p = b; for (let i=0;i<12;i++) p = 2*atan(t*((1+e*sin(p))/(1-e*sin(p)))**(e/2))-PI/2; return p; }}; };
    const polo = Math.sign(p0) || 1, kPolo = "lat_ts" in q ? ms(polo*n("lat_ts")*R)/ts(polo*n("lat_ts")*R) : 2/sqrt((1+e)**(1+e)*(1-e)**(1-e)), kMerc = "lat_ts" in q ? ms(n("lat_ts")*R) : 1;
    let ida, volta; // [longitude menos a central, latitude] em radianos <-> metros antes do deslocamento
    if (q.proj === "longlat") { ida = ([l,p]) => [l/R,p/R]; volta = ([x,y]) => [x*R,y*R]; }
    else if (q.proj === "tmerc") {
      const T = tmerc(a,f,k0), base = T.ida([0,p0])[1];
      ida = v => { const r = T.ida(v); return [r[0],r[1]-base]; }; volta = ([x,y]) => T.volta([x,y+base]);
    } else if (q.proj === "lcc") {
      const p1 = n("lat_1",n("lat_0"))*R, p2 = n("lat_2",n("lat_1",n("lat_0")))*R, N = Math.abs(p1-p2) > 1e-10 ? log(ms(p1)/ms(p2))/log(ts(p1)/ts(p2)) : sin(p1), F = ms(p1)/(N*ts(p1)**N), r = p => a*k0*F*Math.max(0,ts(p))**N, r0 = Math.abs(p0) > PI/2-1e-9 ? 0 : r(p0);
      ida = ([l,p]) => [r(p)*sin(N*l),r0-r(p)*cos(N*l)];
      volta = ([x,y]) => { const s = Math.sign(N), rr = s*hypot(x,r0-y); return [atan2(s*x,s*(r0-y))/N,deTs((rr/(a*k0*F))**(1/N))]; };
    } else if (q.proj === "aea") {
      const p1 = n("lat_1")*R, p2 = n("lat_2")*R, N = Math.abs(p1-p2) > 1e-10 ? (ms(p1)**2-ms(p2)**2)/(qs(p2)-qs(p1)) : sin(p1), C = ms(p1)**2+N*qs(p1), r = p => a*sqrt(Math.max(0,C-N*qs(p)))/N, r0 = r(p0);
      ida = ([l,p]) => [r(p)*sin(N*l),r0-r(p)*cos(N*l)];
      volta = ([x,y]) => { const s = Math.sign(N); return [atan2(s*x,s*(r0-y))/N,deQs((C-(hypot(x,r0-y)*N/a)**2)/N)]; };
    } else if (q.proj === "stere") { // só a centrada no polo
      if (Math.abs(p0) < PI/2-1e-9) return null;
      ida = ([l,p]) => { const r = a*k0*kPolo*Math.max(0,ts(polo*p)); return [r*sin(l),-polo*r*cos(l)]; };
      volta = ([x,y]) => [atan2(x,-polo*y),polo*deTs(hypot(x,y)/(a*k0*kPolo))];
    } else if (q.proj === "merc") {
      ida = ([l,p]) => [a*k0*kMerc*l,-a*k0*kMerc*log(ts(p))]; volta = ([x,y]) => [x/(a*k0*kMerc),deTs(exp(-y/(a*k0*kMerc)))];
    } else if (q.proj === "webmerc") {
      ida = ([l,p]) => [a*l,a*log(tan(PI/4+p/2))]; volta = ([x,y]) => [x/a,2*atan(exp(y/a))-PI/2];
    } else if (q.proj === "laea" && Math.abs(p0) > PI/2-1e-9) { // centrada no polo
      const s = Math.sign(p0), qp = qs(PI/2);
      ida = ([l,p]) => { const r = a*sqrt(Math.max(0,qp-s*qs(p))); return [r*sin(l),-s*r*cos(l)]; };
      volta = ([x,y]) => [atan2(x,-s*y),s*deQs(qp-(hypot(x,y)/a)**2)];
    } else if (q.proj === "laea") {
      const qp = qs(PI/2), b = p => asin(Math.max(-1,Math.min(1,qs(p)/qp))), b1 = b(p0), Rq = a*sqrt(qp/2), D = a*ms(p0)/(Rq*cos(b1));
      ida = ([l,p]) => { const y = b(p), B = Rq*sqrt(2/(1+sin(b1)*sin(y)+cos(b1)*cos(y)*cos(l))); return [B*D*cos(y)*sin(l),B/D*(cos(b1)*sin(y)-sin(b1)*cos(y)*cos(l))]; };
      volta = ([x,y]) => { const r = hypot(x/D,D*y); if (r < 1e-9) return [0,p0]; const c = 2*asin(r/(2*Rq)); return [atan2(x*sin(c),D*r*cos(b1)*cos(c)-D*D*y*sin(b1)*sin(c)),deQs(qp*(cos(c)*sin(b1)+D*y*sin(c)*cos(b1)/r))]; };
    } else if (q.proj === "somerc" || q.proj === "sterea") {
      const C = sqrt(1+e2*cos(p0)**4/(1-e2)), G = gauss(p0,C), b0 = G.b0, Rc = a*sqrt(1-e2)/(1-e2*sin(p0)**2)*k0;
      if (q.proj === "somerc") {
        ida = ([l,p]) => { const b = G.ida(p), L = C*l, bb = asin(cos(b0)*sin(b)-sin(b0)*cos(b)*cos(L)); return [Rc*atan2(cos(b)*sin(L),sin(b0)*sin(b)+cos(b0)*cos(b)*cos(L)),Rc*Math.atanh(sin(bb))]; };
        volta = ([x,y]) => { const L = x/Rc, bb = 2*atan(exp(y/Rc))-PI/2, b = asin(cos(b0)*sin(bb)+sin(b0)*cos(bb)*cos(L)); return [atan2(cos(bb)*sin(L),cos(b0)*cos(bb)*cos(L)-sin(b0)*sin(bb))/C,G.volta(b)]; };
      } else {
        ida = ([l,p]) => { const b = G.ida(p), L = C*l, k = 2*Rc/(1+sin(b0)*sin(b)+cos(b0)*cos(b)*cos(L)); return [k*cos(b)*sin(L),k*(cos(b0)*sin(b)-sin(b0)*cos(b)*cos(L))]; };
        volta = ([x,y]) => { const r = hypot(x,y); if (r < 1e-9) return [0,p0]; const c = 2*atan2(r,2*Rc); return [atan2(x*sin(c),r*cos(b0)*cos(c)-y*sin(b0)*sin(c))/C,G.volta(asin(cos(c)*sin(b0)+y*sin(c)*cos(b0)/r))]; };
      }
    } else if (q.proj === "krovak") {
      const C = sqrt(1+e2*cos(p0)**4/(1-e2)), G = gauss(p0,C), al = n("alpha")*R, s0 = 78.5*R, N = sin(s0), r0 = k0*a*sqrt(1-e2)/(1-e2*sin(p0)**2)/tan(s0), T0 = tan(s0/2+PI/4);
      ida = ([l,p]) => { const u = G.ida(p), v = -C*l, s = asin(cos(al)*sin(u)+sin(al)*cos(u)*cos(v)), d = asin(cos(u)*sin(v)/cos(s)), r = r0*(T0/tan(s/2+PI/4))**N; return [-r*sin(N*d),-r*cos(N*d)]; };
      volta = ([x,y]) => { const r = hypot(x,y), d = atan2(-x,-y)/N, s = 2*atan((r0/r)**(1/N)*T0)-PI/2, u = asin(cos(al)*sin(s)-sin(al)*cos(s)*cos(d)); return [-asin(cos(s)*sin(d)/cos(u))/C,G.volta(u)]; };
    } else if (q.proj === "poly") {
      const T = tmerc(a,f,1), M = p => T.ida([0,p])[1], m0 = M(p0), Nu = p => a/sqrt(1-e2*sin(p)**2);
      ida = ([l,p]) => Math.abs(p) < 1e-12 ? [a*l,-m0] : [Nu(p)/tan(p)*sin(l*sin(p)),M(p)-m0+Nu(p)/tan(p)*(1-cos(l*sin(p)))];
      volta = ([x,y]) => { let l = x/a, p = T.volta([0,y+m0])[1]; // Newton com a derivada medida
        for (let i=0;i<12;i++) { const h = 1e-6, o = ida([l,p]), u = ida([l+h,p]), w = ida([l,p+h]), A = (u[0]-o[0])/h, B = (w[0]-o[0])/h, C = (u[1]-o[1])/h, D = (w[1]-o[1])/h, d = A*D-B*C, rx = x-o[0], ry = y-o[1]; l += (rx*D-ry*B)/d; p += (A*ry-C*rx)/d; if (hypot(rx,ry) < 1e-5) break; }
        return [l,p]; };
    } else return null;
    // troca de datum (TOWGS84, 3 ou 7 parâmetros): passa pelas coordenadas ligadas ao centro da Terra
    const h = (q.towgs84 || "").split(",").map(Number), muda = h.some(v => v), S = 1+(h[6] || 0)*1e-6, [rx,ry,rz] = [3,4,5].map(i => (h[i] || 0)*R/3600),
      xyz = ([l,p],A,E) => { const v = A/sqrt(1-E*sin(p)**2); return [v*cos(p)*cos(l),v*cos(p)*sin(l),v*(1-E)*sin(p)]; },
      geo = ([X,Y,Z],A,E) => { const d = hypot(X,Y); let p = atan2(Z,d*(1-E)); for (let i=0;i<6;i++) p = atan2(Z+E*A/sqrt(1-E*sin(p)**2)*sin(p),d); return [atan2(Y,X),p]; },
      W = [6378137,.0066943799901413165],
      paraW = v => { const [X,Y,Z] = xyz(v,a,e2); return geo([h[0]+S*(X-rz*Y+ry*Z),h[1]+S*(rz*X+Y-rx*Z),h[2]+S*(-ry*X+rx*Y+Z)],...W); },
      deW = v => { const c = xyz(v,...W), [X,Y,Z] = c.map((u,i) => (u-h[i])/S); return geo([X+rz*Y-ry*Z,-rz*X+Y+rx*Z,ry*X-rx*Y+Z],a,e2); };
    return {um,ida:([lon,lat]) => { let v = [lon*R,lat*R]; if (muda) v = deW(v); let l = v[0]-l0; if (l > PI) l -= 2*PI; else if (l < -PI) l += 2*PI; const r = ida([l,v[1]]); return [(r[0]+x0)/um,(r[1]+y0)/um]; },
      volta:([x,y]) => { let v = volta([x*um-x0,y*um-y0]); v = [v[0]+l0,v[1]]; if (muda) v = paraW(v); return [((v[0]/R+540)%360+360)%360-180,v[1]/R]; }};
  }
  // Mercator transversa de Krüger (erro abaixo de 1 mm dentro do fuso): longitude contada do meridiano central, em radianos.
  function tmerc(a, f, k0) {
    const n = f/(2-f), A = k0*a/(1+n)*(1+n*n/4+n**4/64), g = 2*Math.sqrt(n)/(1+n),
      b = [n/2-2*n*n/3+37*n**3/96, n*n/48+n**3/15, 17*n**3/480], d = [2*n-2*n*n/3-2*n**3, 7*n*n/3-8*n**3/5, 56*n**3/15], c = [n/2-2*n*n/3+5*n**3/16, 13*n*n/48-3*n**3/5, 61*n**3/240];
    return {ida:([l,p]) => {
      const t = Math.sinh(Math.atanh(Math.sin(p))-g*Math.atanh(g*Math.sin(p))), xi = Math.atan2(t,Math.cos(l)), eta = Math.asinh(Math.sin(l)/Math.hypot(t,Math.cos(l)));
      let x = eta, y = xi;
      c.forEach((v,i) => { const j = 2*(i+1); x += v*Math.cos(j*xi)*Math.sinh(j*eta); y += v*Math.sin(j*xi)*Math.cosh(j*eta); });
      return [A*x,A*y];
    },volta:([x,y]) => {
      const xi = y/A, eta = x/A; let u = xi, v = eta;
      b.forEach((q,i) => { const j = 2*(i+1); u -= q*Math.sin(j*xi)*Math.cosh(j*eta); v -= q*Math.cos(j*xi)*Math.sinh(j*eta); });
      const chi = Math.asin(Math.sin(u)/Math.cosh(v));
      return [Math.atan2(Math.sinh(v),Math.cos(u)),chi+d.reduce((s,q,i) => s+q*Math.sin(2*(i+1)*chi),0)];
    }};
  }
  // Coordenada guardada como texto vira número antes da troca de referência, senão os metros passariam por graus.
  function semTexto(data) {
    const texto = c => { while (Array.isArray(c)) c = c[0]; return typeof c === "string"; }, geo = g => !g || typeof g !== "object" ? g : Array.isArray(g.geometries) ? {...g,geometries:g.geometries.map(geo)} : texto(g.coordinates) ? {...g,coordinates:emNumero(g.coordinates)} : g;
    if (data?.type === "FeatureCollection" && Array.isArray(data.features)) return data.features.some(f => f?.geometry && (f.geometry.geometries || texto(f.geometry.coordinates))) ? {...data,features:data.features.map(f => f?.geometry ? {...f,geometry:geo(f.geometry)} : f)} : data;
    return data?.type === "Feature" ? {...data,geometry:geo(data.geometry)} : data?.coordinates || data?.geometries ? geo(data) : data;
  }
  async function paraGraus(data, lerShape) {
    data = semTexto(data);
    if (data?.emGraus) { const {emGraus,...resto} = data, d = await paraGraus(resto,lerShape); return {...d,features:[...d.features,...emGraus]}; }
    const nome = data?.crs?.type === "name" ? data.crs.properties?.name : null, converte = nome && conversorCRS(nome), nacional = nome && !converte && defineNacional(nome);
    if (nacional) {
      const {crs,...resto} = data;
      const solto = /^Feature/.test(resto.type) ? null : {geometry:resto}, fs = solto ? [solto] : resto.type === "Feature" ? [resto] : resto.features;
      if (Array.isArray(fs)) await reprojeta(fs.filter(f => f?.geometry),nacional,lerShape);
      return solto ? solto.geometry : resto;
    }
    if (!converte) {
      if (/EPSG/i.test(nome || "") && !/4326$/.test(String(nome).trim())) throw Error(SEM_CONVERSAO);
      return data; // o motor confere o resto
    }
    const {crs,...resto} = data, geo = g => !g ? g : g.geometries ? {...g,geometries:g.geometries.map(geo)} : {...g,coordinates:mapeia(g.coordinates,converte)};
    if (resto.type === "FeatureCollection" && Array.isArray(resto.features)) resto.features = resto.features.map(f => f?.geometry ? {...f,geometry:geo(f.geometry)} : f);
    else if (resto.type === "Feature") resto.geometry = geo(resto.geometry);
    else return geo(resto);
    return resto;
  }
  // O mapa dentro de um arquivo de página (o qgis2web grava "var json_Abrigos_1 = {...}") ou de uma resposta "callback({...})".
  function semJS(t) {
    const i = /^\uFEFF?(?:\s|\/\/[^\n]*\n|\/\*[\s\S]{0,2000}?\*\/)*(?:(?:var|let|const|window\.|export\s+default)\s*[\w$.]*\s*=?|[\w$.]+\s*(?:=|\())?\s*(?=[{[])/.exec(t.slice(0,5000))?.[0].length;
    return i > 1 && t.slice(0,i).trim().length > 1 ? t.slice(i).replace(/\s*\)?\s*;?\s*$/,"") : t;
  }
  // Número escrito como texto ("-51.87") nas coordenadas.
  const emNumero = c => Array.isArray(c) ? c.map(emNumero) : typeof c === "string" && /^\s*[-+]?\d+(\.\d+)?\s*$/.test(c) ? Number(c) : c;
  function deJSON(texto) {
    const t = texto.replace(/^\uFEFF/,"").trim();
    if (!t) throw Error("O arquivo está vazio.");
    try { return JSON.parse(t); }
    catch (_) {
      // vírgula sobrando no fim da lista, como sai de um arquivo feito à mão
      try { return JSON.parse(t.replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[\]}])/g,m => m === "," ? "" : m)); } catch (_) { /* segue */ }
      // GeoJSON com uma feição por linha
      const linhas = t.split(/\r?\n/).map(x => x.replace(/^\x1e/,"").trim()).filter(Boolean);
      if (linhas.length > 1) try {
        const fs = linhas.map(x => JSON.parse(x));
        if (fs.every(f => f?.type === "Feature")) return {type:"FeatureCollection",features:fs};
        if (fs.every(f => f && typeof f === "object" && !Array.isArray(f))) return fs; // uma linha da tabela por linha do arquivo
      } catch (_) { /* cai no erro abaixo */ }
      throw Error("O arquivo começa como GeoJSON, mas está incompleto ou com erro. Exporte de novo e envie outra vez.");
    }
  }
  // "Capacidade: 120 pessoas" ou a linha "Capacidade | 120" da tabela que o ArcGIS e o Google Earth põem na descrição do ponto.
  function vagasEscritas(t) {
    const linhas = String(t || "").slice(0,20000).replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi,": ").replace(/<br\s*\/?>|<\/(?:p|div|li|tr)>/gi,"\n").replace(/<[^>]*>/g,"").replace(/&nbsp;/g," ").split(/[\r\n;|]+/);
    for (const l of linhas) {
      const m = /^\s*([^:=\d]{3,40}?)\s*[:=]?\s*(\p{Nd}[\p{Nd}.,٬]*(?:\s*\p{L}{1,9}\.?)?)\s*[.,]?\s*$/u.exec(l); if (!m) continue;
      const c = coluna(m[1]), v = gente(m[2].replace(/[.,]$/,"")); if ((c === "capacidade" || c === "capacity" || CAPACIDADE_PONTO.test(c)) && /^\d+$/.test(v)) return v;
    }
    return "";
  }
  function deXML(texto) {
    const le = t => new DOMParser().parseFromString(t,"application/xml");
    let doc = le(texto.replace(/^\uFEFF/,"").trim());
    // GML do QGIS com coluna do OpenStreetMap que começa por número (4wd_only): o navegador recusa o nome
    if (doc.getElementsByTagName("parsererror").length && /<[\w.-]+:\d/.test(texto))
      doc = le(texto.replace(/^\uFEFF/,"").trim().replace(/<(\/?[\w.-]+:)(?=\d)/g,"<$1_"));
    // KML antigo usa prefixos sem declarar (gx:, atom:); sem eles o conteúdo é legível
    if (doc.getElementsByTagName("parsererror").length)
      doc = le(texto.replace(/^\uFEFF/,"").trim().replace(/<(\/?)[\w.-]+:/g,"<$1").replace(/\s[\w.-]+:[\w.-]+\s*=\s*("[^"]*"|'[^']*')/g,""));
    if (doc.getElementsByTagName("parsererror").length) throw Error("O arquivo KML, GPX ou GML está incompleto ou com erro. Baixe ou exporte de novo e envie outra vez.");
    const todos = nome => [...doc.getElementsByTagNameNS("*",nome)], tipo = doc.documentElement.localName.toLowerCase(),
      feicao = (type,coordinates,properties) => ({type:"Feature",properties,geometry:{type,coordinates}}),
      texto1 = (no,nome) => XML_LOCAL(no,nome)[0]?.textContent.trim() || "";
    if (tipo === "gpx") {
      const p = no => [Number(no.getAttribute("lon")),Number(no.getAttribute("lat"))],
        props = no => { const n = texto1(no,"name"), c = vagasEscritas(texto1(no,"desc") || texto1(no,"cmt")); return {...(n ? {nome:n,name:n} : {}),...(c ? {capacidade:c} : {})}; }, saida = [];
      for (const w of todos("wpt")) saida.push(feicao("Point",p(w),props(w)));
      for (const r of todos("rte")) saida.push(feicao("LineString",XML_LOCAL(r,"rtept").map(p),props(r)));
      for (const t of todos("trk")) for (const s of XML_LOCAL(t,"trkseg")) saida.push(feicao("LineString",XML_LOCAL(s,"trkpt").map(p),props(t)));
      return {type:"FeatureCollection",features:saida.filter(f => f.geometry.type === "Point" || f.geometry.coordinates.length > 1)};
    }
    if (tipo === "osm") return {elements:[...doc.documentElement.children].filter(no => no.getAttribute("action") !== "delete").map(no => {
      const num = a => Number(no.getAttribute(a)), tags = XML_LOCAL(no,"tag");
      return {type:no.localName,id:num("id"),...(no.localName === "node" ? {lat:num("lat"),lon:num("lon")} : no.localName === "way" ? {nodes:XML_LOCAL(no,"nd").map(n => Number(n.getAttribute("ref")))}
        : {members:XML_LOCAL(no,"member").map(m => ({type:m.getAttribute("type"),ref:Number(m.getAttribute("ref")),role:m.getAttribute("role")}))}),
        ...(tags.length ? {tags:Object.fromEntries(tags.map(t => [t.getAttribute("k"),t.getAttribute("v")]))} : {})};
    })};
    if (/^(service)?exceptionreport$/.test(tipo)) throw Error("O arquivo é um aviso de erro do servidor de mapas, e não um mapa. Baixe a camada de novo no portal e envie outra vez.");
    // Aviso oficial de emergência (CAP: Defesa Civil, INMET, FEMA) e notícias com lugar (GeoRSS: GDACS, USGS): a latitude vem antes.
    const pares = t => { const v = t.trim().split(/[\s,]+/).map(Number), c = []; for (let i=0;i+1<v.length;i+=2) c.push([v[i+1],v[i]]); return c; }, fecha = c => c.length && !igual(c[0],c.at(-1)) ? [...c,c[0]] : c;
    if (tipo === "alert" || todos("alert").some(a => /emergency:cap/.test(a.namespaceURI || ""))) {
      const fs = todos("area").flatMap(a => { const nome = texto1(a,"areaDesc"), p = nome ? {nome,name:nome} : {}; return [...XML_LOCAL(a,"polygon").map(x => feicao("Polygon",[fecha(pares(x.textContent))],{...p})),
        ...XML_LOCAL(a,"circle").map(x => { const [c,r] = x.textContent.trim().split(/\s+/), [la,lo] = c.split(",").map(Number), dy = r/110.57, dx = dy/Math.max(.05,Math.cos(la*Math.PI/180)); return r > 0 ? feicao("Polygon",[Array.from({length:65},(_,i) => [lo+dx*Math.cos(i%64*Math.PI/32),la+dy*Math.sin(i%64*Math.PI/32)])],{...p}) : null; }).filter(Boolean)]; });
      if (!fs.length) throw Error("Este aviso oficial não traz o desenho da área, só o nome do lugar.");
      return {type:"FeatureCollection",features:fs};
    }
    if (/^(rss|feed|rdf)$/.test(tipo)) {
      const fs = [...todos("item"),...todos("entry")].flatMap(x => { const nome = texto1(x,"title"), p = nome ? {nome,name:nome} : {}, lat = [...x.getElementsByTagNameNS("*","lat")][0], lon = [...x.getElementsByTagNameNS("*","long")][0] || [...x.getElementsByTagNameNS("*","lon")][0], de = n => [...x.getElementsByTagNameNS("*",n)].filter(y => /georss/.test(y.namespaceURI || ""));
        const g = [...de("point").map(y => feicao("Point",pares(y.textContent)[0],{...p})),...de("line").map(y => feicao("LineString",pares(y.textContent),{...p})),...de("polygon").map(y => feicao("Polygon",[fecha(pares(y.textContent))],{...p}))]; return g.length || !lat || !lon ? g : [feicao("Point",[Number(lon.textContent),Number(lat.textContent)],{...p})]; });
      // <georss:where> traz um desenho em GML. Pela norma do GeoRSS, em graus a latitude vem antes, com ou sem a referência escrita.
      const onde = todos("where").filter(x => /georss/.test(x.namespaceURI || "") && x.children.length);
      if (onde.length) {
        const graus = "urn:ogc:def:crs:EPSG::4326";
        for (const w of onde) for (const x of [...w.children,...w.querySelectorAll("[srsName]")]) if (/(^|\D)4326\s*$/.test(x.getAttribute("srsName") || "4326")) x.setAttribute("srsName",graus);
        const g = deGML(doc); return {...g,features:g.features.map(f => f.properties?.title && !f.properties.nome ? {...f,properties:{...f.properties,nome:f.properties.title}} : f),emGraus:fs}; // só o GML está na referência dele
      }
      if (!fs.length) throw Error("Este arquivo de notícias (RSS) não traz a posição dos lugares.");
      return {type:"FeatureCollection",features:fs};
    }
    if (tipo !== "kml") return deGML(doc);
    const coords = no => { const c = XML_LOCAL(no,"coordinates")[0]; return (c?.textContent || "").trim().replace(/\s*,\s*/g,",").split(/\s+/).filter(Boolean).map(x => x.split(",").slice(0,2).map(Number)); };
    function geometrias(no) {
      const saida = [];
      for (const g of no.children) {
        const n = g.localName;
        if (n === "Point") { const c = coords(g)[0]; if (c) saida.push({type:"Point",coordinates:c}); }
        else if (n === "LineString" || n === "LinearRing") saida.push({type:"LineString",coordinates:coords(g)});
        else if (n === "Polygon") saida.push({type:"Polygon",coordinates:["outerBoundaryIs","innerBoundaryIs"]
          .flatMap(b => XML_LOCAL(g,b).flatMap(x => XML_LOCAL(x,"LinearRing"))).map(coords)});
        else if (n === "Track") { const c = XML_LOCAL(g,"coord").map(x => x.textContent.trim().split(/\s+/).slice(0,2).map(Number)); if (c.length > 1) saida.push({type:"LineString",coordinates:c}); } // caminho gravado pelo Google Earth ou pelo GPS
        else if (n === "MultiTrack") saida.push(...geometrias(g));
        else if (n === "MultiGeometry") {
          // várias áreas juntas são um item só: uma casa em duas partes não vira duas casas
          const partes = geometrias(g);
          if (partes.length > 1 && partes.every(x => x.type === "Polygon")) saida.push({type:"MultiPolygon",coordinates:partes.map(x => x.coordinates)});
          else saida.push(...partes);
        }
      }
      return saida;
    }
    // A pasta diz o que é o desenho; vale a mais próxima com nome de camada conhecida, senão a mais próxima.
    const pastaDe = marca => {
      const nomes = [];
      for (let no=marca.parentElement; no?.parentElement && no.parentElement.localName !== "kml"; no=no.parentElement) if (/^(Folder|Document)$/.test(no.localName)) nomes.push(texto1(no,"name"));
      return nomes.find(n => Object.values(NOMES_CAMADA).some(l => temNome(n,l))) || nomes[0] || "";
    };
    const saida = [], pastas = new Map();
    for (const marca of todos("Placemark")) {
      const props = {}, nome = texto1(marca,"name"), ext = XML_LOCAL(marca,"ExtendedData")[0];
      if (ext) {
        for (const d of XML_LOCAL(ext,"Data")) props[d.getAttribute("name")] = texto1(d,"value");
        for (const s of XML_LOCAL(ext,"SchemaData")) for (const d of XML_LOCAL(s,"SimpleData")) props[d.getAttribute("name")] = d.textContent.trim();
      }
      if (nome) { props.nome ??= nome; props.name ??= nome; }
      if (!Object.keys(props).some(c => coluna(c) === "capacidade" || CAPACIDADE_PONTO.test(semAcento(c)) || semAcento(c) === "capacity")) { const c = vagasEscritas(texto1(marca,"description")); if (c) props.capacidade = c; }
      const pasta = pastaDe(marca);
      for (const g of geometrias(marca)) {
        const f = {type:"Feature",properties:{...props},geometry:g};
        saida.push(f); if (!pastas.has(pasta)) pastas.set(pasta,[]); pastas.get(pasta).push(f);
      }
    }
    if (!saida.length && todos("NetworkLink").length)
      throw Object.assign(Error("Este KML só tem um link para o mapa, sem os desenhos. No Google Maps ou Earth, exporte com a opção de incluir os dados no arquivo."),{soLink:true});
    if (!saida.length && todos("GroundOverlay").length) throw Error("Este KML só tem uma imagem por cima do mapa, sem desenho. Contorne a área no Google Earth ou no QGIS e envie o desenho.");
    if (!saida.length && todos("address").length) throw Error("Os itens deste KML só têm o endereço escrito, sem a posição. No Google Earth, marque cada um no mapa e salve de novo, ou envie uma planilha com latitude e longitude.");
    return {type:"FeatureCollection",features:saida,pastas:[...pastas].map(([nome,features]) => ({nome:nome || "–",features}))};
  }
  // GML: como o INSPIRE europeu, o cadastro espanhol, o Japão e os servidores WFS entregam os mapas oficiais.
  const NORTE_LESTE = new Set([4326,3035,2180,31287,3844,2193,9377,6372,5179,5186,3414,2326]), // na forma urn: a primeira coordenada é o norte (base EPSG)
    COM_ALTITUDE = {4979:4326,6697:6668,4937:4258,7415:28992,5554:25831,5555:25832,5556:25833};
  function crsDoGML(nome) {
    const n = String(nome || "").trim(), estrita = /^urn:|\/def\/crs/i.test(n);
    if (/CRS84$/i.test(n)) return {codigo:4326,troca:false};
    if (/JGD ?20|jgd20/.test(n)) return {codigo:4326,troca:/B, ?L|\.bl/i.test(n)};
    const m = /EPSG[^,]*?[:\/#](\d{4,5})([,+&]|$)/i.exec(n), c = Number(m?.[1]), codigo = COM_ALTITUDE[c] || c;
    return codigo ? {codigo,tres:!!(m[2] || COM_ALTITUDE[c]),troca:estrita && (GRAUS_ATUAIS.has(codigo) || [4618,5527,4225].includes(codigo) || NORTE_LESTE.has(codigo) || (moderna(codigo) || local(codigo)?.codigos.get(codigo))?.norte || codigo > 5342 && codigo < 5350 || codigo > 22170 && codigo < 22178)} : null;
  }
  function deGML(doc) {
    const raiz = doc.documentElement, filho = (no,...nomes) => [...no.children].filter(x => nomes.includes(x.localName)), doGML = no => /opengis\.net\/gml/.test(no.namespaceURI || "") || no.prefix === "gml";
    const LINHA = /^(LineString|LinearRing|Curve|Ring|CompositeCurve|OrientableCurve|MultiCurve|MultiLineString|LineStringSegment|Arc|ArcString|Circle|GeodesicString)$/, AREA = /^(Polygon|PolygonPatch|Rectangle|Triangle|Surface|CompositeSurface|OrientableSurface|MultiSurface|MultiPolygon|PolyhedralSurface|Solid|CompositeSolid|MultiSolid)$/;
    const eDesenho = no => LINHA.test(no.localName) || AREA.test(no.localName) || /^(Point|MultiPoint|MultiGeometry)$/.test(no.localName) && doGML(no);
    let ids = null; const aponta = no => {
      const h = [...no.attributes].find(a => a.localName === "href")?.value; if (h?.[0] !== "#") return null;
      if (!ids) { ids = new Map(); for (const x of doc.getElementsByTagName("*")) { const i = [...x.attributes].find(a => a.localName === "id"); if (i && !ids.has(i.value)) ids.set(i.value,x); } }
      return ids.get(h.slice(1)) || null;
    };
    // o que há dentro de uma propriedade: os filhos, ou o desenho apontado por xlink:href
    const dentro = no => no.children.length ? [...no.children] : [aponta(no)].filter(Boolean);
    let caixaDoc; const crsDe = no => {
      for (let x=no; x?.getAttribute; x=x.parentElement) { const s = x.getAttribute("srsName"); if (s) return s; }
      if (caixaDoc === undefined) caixaDoc = [...doc.getElementsByTagNameNS("*","Envelope"),...doc.getElementsByTagNameNS("*","EnvelopeWithTimePeriod")].map(x => x.getAttribute("srsName")).find(Boolean) || null;
      return caixaDoc;
    };
    let lidas = new Set(); const crs = new Map(), refDe = no => { const n = crsDe(no); if (!crs.has(n)) crs.set(n,crsDoGML(n)); return crs.get(n); };
    function numeros(no) {
      const todos = [], lista = x => x.textContent.trim().split(/\s+/).filter(Boolean).map(Number);
      for (const x of no.children) {
        // a referência pode estar no próprio par de coordenadas: a ordem dos eixos sai dali
        const n = x.localName, pares = [], r = /^(pos|posList|coordinates|coord)$/.test(n) ? refDe(x) : null;
        if (n === "pos") pares.push(lista(x));
        else if (n === "posList") {
          const l = lista(x); let d = 0; for (let y=x; y?.getAttribute && !d; y=y.parentElement) d = Number(y.getAttribute("srsDimension") || 0);
          const fecha = k => l.length > 5 && l[0] === l.at(-k) && l[1] === l.at(1-k);
          if (!d) d = l.length%2 || l.length%3 === 0 && (r?.tres ? fecha(3) || !fecha(2) : fecha(3) && !fecha(2)) ? 3 : 2;
          for (let i=0;i+d<=l.length;i+=d) pares.push(l.slice(i,i+d));
        } else if (n === "coordinates") {
          const cs = x.getAttribute("cs") || ",", ts = x.getAttribute("ts") || " ", dec = x.getAttribute("decimal") || ".";
          for (const t of x.textContent.trim().split(/\s/.test(ts) ? /\s+/ : ts)) if (t.trim()) pares.push(t.trim().split(/\s/.test(cs) ? /\s+/ : cs).map(v => Number(dec === "." ? v : v.replace(dec,"."))));
        } else if (n === "coord") pares.push(["X","Y"].map(k => Number(filho(x,k)[0]?.textContent ?? NaN)));
        else if (n === "pointProperty" || n === "pointRep") for (const p of dentro(x)) pares.push(...numeros(p));
        if (pares.length && /^(pos|posList|coordinates|coord)$/.test(n)) lidas.add(r?.codigo);
        for (const p of pares) todos.push(r?.troca ? [p[1],p[0],...p.slice(2)] : p);
      }
      return todos;
    }
    // trecho em arco (três pontos por arco) vira linha com um vértice a cada 4 graus; curva de outro tipo a página não refaz
    function trecho(no) {
      const n = no.localName, ps = numeros(no);
      if (/Bulge|CenterPoint|Spline|Bezier|Clothoid|OffsetCurve/.test(n)) throw Error("A camada tem curvas (arcos), que a página não lê. No QGIS, exporte de novo em GeoJSON e envie outra vez.");
      if (!/^(Arc|ArcString|Circle)$/.test(n) || ps.length < 3) return ps;
      const l = [ps[0]], volta = 2*Math.PI;
      for (let i=2;i<ps.length;i+=2) {
        const [a,b,c] = [ps[i-2],ps[i-1],ps[i]], bx = b[0]-a[0], by = b[1]-a[1], cx = c[0]-a[0], cy = c[1]-a[1], k = 2*(bx*cy-by*cx), inteiro = !cx && !cy;
        if (!inteiro && Math.abs(k) < 1e-9*(bx*bx+by*by+cx*cx+cy*cy)) { l.push(b,c); continue; }
        const B = bx*bx+by*by, C = cx*cx+cy*cy, ox = inteiro ? bx/2 : (cy*B-by*C)/k, oy = inteiro ? by/2 : (bx*C-cx*B)/k, R = Math.hypot(ox,oy), ang = p => Math.atan2(p[1]-a[1]-oy,p[0]-a[0]-ox);
        for (const [p,q] of n === "Circle" ? [[a,b],[b,c],[c,a]] : [[a,b],[b,c]]) {
          const de = ang(p); let g = ang(q)-de; if (inteiro || k > 0) { while (g <= 0) g += volta; } else while (g >= 0) g -= volta;
          const passos = Math.ceil(Math.abs(g)/volta*90); for (let j=1;j<passos;j++) l.push([a[0]+ox+R*Math.cos(de+g*j/passos),a[1]+oy+R*Math.sin(de+g*j/passos)]);
          l.push(q);
        }
      }
      return l;
    }
    const junta = partes => partes.reduce((l,p) => { const u = l.at(-1); for (let i=u && p.length && u[0] === p[0][0] && u[1] === p[0][1] ? 1 : 0;i<p.length;i++) l.push(p[i]); return l; },[]);
    // cada desenho vira uma lista de linhas ou de polígonos, com a altitude quando houver
    function linhas(no) {
      const n = no.localName;
      if (n === "Curve") return [junta(filho(no,"segments").flatMap(s => [...s.children]).map(trecho))];
      if (n === "Ring" || n === "CompositeCurve") return [junta(filho(no,"curveMember","curveMembers").flatMap(dentro).flatMap(linhas))];
      if (n === "OrientableCurve") return filho(no,"baseCurve").flatMap(dentro).flatMap(linhas).map(l => no.getAttribute("orientation") === "-" ? [...l].reverse() : l);
      if (n === "MultiCurve" || n === "MultiLineString") return filho(no,"curveMember","curveMembers","lineStringMember").flatMap(dentro).flatMap(linhas);
      return [trecho(no)];
    }
    function areas(no) {
      const n = no.localName;
      if (n === "Polygon" || n === "PolygonPatch" || n === "Rectangle" || n === "Triangle") {
        const anel = (...nomes) => filho(no,...nomes).flatMap(dentro).flatMap(linhas).filter(l => l.length);
        return [[...anel("exterior","outerBoundaryIs"),...anel("interior","innerBoundaryIs")]];
      }
      if (/Solid$/.test(n)) { // volume: só o piso interessa
        const lados = filho(no,"exterior","solidMember","solidMembers").flatMap(dentro).flatMap(areas).filter(a => a[0]?.length), z = a => a[0].map(p => p[2] ?? 0), piso = Math.min(...lados.flatMap(z));
        return lados.filter(a => z(a).every(v => v-piso < .05));
      }
      if (n === "Shell") return filho(no,"surfaceMember").flatMap(dentro).flatMap(areas);
      return filho(no,"patches","polygonPatches","surfaceMember","surfaceMembers","polygonMember","baseSurface").flatMap(dentro).flatMap(areas);
    }
    function pontos(no) {
      if (no.localName === "Point") return numeros(no).slice(0,1);
      return filho(no,"pointMember","pointMembers").flatMap(dentro).flatMap(numeros);
    }
    function desenho(no) {
      const g = (type,coordinates) => ({type,coordinates}), chao = c => typeof c?.[0] === "number" ? c.slice(0,2) : c.map(chao);
      if (no.localName === "MultiGeometry") return filho(no,"geometryMember","geometryMembers").flatMap(dentro).flatMap(desenho);
      if (AREA.test(no.localName)) return areas(no).filter(a => a.length).map(a => g("Polygon",chao(a)));
      if (LINHA.test(no.localName)) return linhas(no).filter(l => l.length).map(l => g("LineString",chao(l)));
      return pontos(no).map(p => g("Point",chao(p)));
    }
    // desenhos de um item, por propriedade; as propriedades em texto viram atributos
    function item(no) {
      const grupos = new Map(), props = {};
      const anda = (x,caminho) => {
        for (const y of x.children) {
          if (y.localName === "boundedBy" && doGML(y)) continue;
          const alvo = !y.children.length ? aponta(y) : null;
          if (eDesenho(y) || alvo && eDesenho(alvo)) { if (!grupos.has(caminho)) grupos.set(caminho,[]); grupos.get(caminho).push(alvo || y); }
          else if (y.children.length) anda(y,caminho+"/"+y.localName);
          else { const v = y.textContent.trim(); if (v && !Object.hasOwn(props,y.localName)) props[y.localName] = v; }
        }
      };
      anda(no,"");
      let ks = [...grupos.keys()]; // num prédio em 3D, a pegada no chão vem antes do telhado e das paredes
      for (const re of [/foot_?print/i,/GroundSurface/i,/lod0/i]) if (ks.some(k => re.test(k))) { ks = ks.filter(k => re.test(k)); break; }
      const feitos = ks.map(k => { lidas = new Set(); const l = grupos.get(k).flatMap(desenho); l.refs = lidas; return l; }).filter(l => l.length), type = ["Polygon","LineString","Point"].find(t => feitos.some(l => l.some(g => g.type === t))), usa = feitos.find(l => l.some(g => g.type === type));
      if (!usa) return grupos.size ? [{props,geometry:null}] : [];
      const mesmos = usa.filter(g => g.type === type);
      const geometry = mesmos.length === 1 ? {type,coordinates:mesmos[0].coordinates} : {type:"Multi"+type,coordinates:mesmos.map(g => g.coordinates)};
      return [{props,geometry,refs:usa.refs}];
    }
    const camadas = new Map(), poe = no => { for (const x of item(no)) { if (!camadas.has(no.localName)) camadas.set(no.localName,[]); camadas.get(no.localName).push(x); } };
    const colecao = no => /Collection$/.test(no.localName), membro = no => /^(members?|featureMembers?|cityObjectMember)$/.test(no.localName);
    const abre = no => { for (const x of no.children) if (membro(x)) for (const y of x.children) colecao(y) ? abre(y) : poe(y); else if (colecao(x)) abre(x); };
    abre(raiz);
    if (!camadas.size) for (const x of raiz.children) if (!doGML(x)) poe(x); // sem lista de membros: Japão e servidores antigos
    if (!camadas.size) { // recipiente desconhecido: o item é quem tem a propriedade com o desenho
      const desce = no => { if ([...no.children].some(p => !eDesenho(p) && [...p.children].some(eDesenho))) poe(no); else for (const x of no.children) desce(x); };
      desce(raiz);
    }
    const lidos = [...camadas.values()].flat(), refs = new Set(lidos.flatMap(x => x.geometry ? [...x.refs] : []));
    if (!lidos.length) throw Error(raiz.getElementsByTagNameNS("http://www.opengis.net/gml","*").length+raiz.getElementsByTagNameNS("http://www.opengis.net/gml/3.2","*").length || /Collection$/.test(raiz.localName) ? "O arquivo GML não tem itens com desenho. Confira no portal se a camada escolhida não veio vazia." : ERRO_FORMATO);
    if (refs.size > 1) throw Error("O arquivo GML mistura referências de coordenadas diferentes. No QGIS, exporte a camada em EPSG:4326 e envie outra vez.");
    const [codigo] = refs, pastas = [...camadas].map(([nome,l]) => ({nome,features:l.map(x => ({type:"Feature",properties:x.props,geometry:x.geometry}))}));
    return {type:"FeatureCollection",features:pastas.flatMap(p => p.features),pastas,...(codigo && codigo !== 4326 ? {crs:{type:"name",properties:{name:"EPSG:"+codigo}}} : {})};
  }
  // FlatGeobuf, com o mesmo leitor que a página usa nas edificações por satélite.
  async function deFlatGeobuf(bytes, lerShape) {
    const leitor = await buildingReader(), features = []; let codigo = 0;
    try { for await (const f of leitor.deserialize(bytes,{headerMetaFn:h => { codigo = h?.crs?.code || 0; }})) features.push(f); }
    catch (e) { throw semTecnico(e,true); }
    return paraGraus({type:"FeatureCollection",features,...(codigo && codigo !== 4326 ? {crs:{type:"name",properties:{name:"EPSG:"+codigo}}} : {})},lerShape);
  }
  const semAcento = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");
  // Nome da coluna como a página usa: sem acento e, nas quatro que importam, em português, venha em que língua vier.
  const OUTRAS_LINGUAS = [["latitude",/^(breitengrad|(geogr(aphische)?_)breite|breedtegraad|szerokosc(_geograficzna|_geogr)?|enlem|lintang|garis_lintang|(zemepisna|geograficka)_sirka|zem_sirka|(geografska|zemljepisna|geogr)_sirina|(foldrajzi_)?szelesseg(i_fok)?|latitudo|latitudea|latitid|breddegrad|breddgrad|breiddargrad|leveysaste|leveyspiiri|laiuskraad|(geografinis_)?platuma|(geografiskais_)?platums|gjeresia?_gjeografike|enlik|kenglik)$/,
      /^(緯度|纬度|北緯|北纬|위도|широта|географическая широта|географічна широта|географска ширина|ендік|кеңдик|өргөрөг|خط العرض|دائرة العرض|عرض جغرافیایی|عرض جغرافيايي|عرض بلد|अक्षांश|অক্ষাংশ|அட்சரேகை|అక్షాంశం|અક્ષાંશ|ละติจูด|πλάτος|γεωγραφικό πλάτος|vĩ độ|קו רוחב|განედი|լայնություն|ኬክሮስ|រយៈទទឹង)$/],
    ["longitude",/^(langengrad|laengengrad|(geogr(aphische)?_)(lange|laenge)|lengtegraad|d_ugosc(_geograficzna|_geogr)?|dlugosc(_geograficzna|_geogr)?|boylam|bujur|garis_bujur|(zemepisna|geograficka)_(delka|dlzka)|zem_delka|(geografska|zemljepisna|geogr)_(duzina|dolzina)|(foldrajzi_)?hosszusag(i_fok)?|longitudo|longitudea|lonxitude|lonjitid|l_ngdegrad|lengdegrad|langdgrad|lengdargrad|pituusaste|pituuspiiri|pikkuskraad|(geografine_)?ilguma|(geografiskais_)?garums|gjatesia?_gjeografike|uzunluq|uzunlik)$/,
      /^(経度|经度|經度|東経|东经|경도|долгота|географическая долгота|довгота|географічна довгота|географска (дължина|дужина|должина)|бойлық|узундук|уртраг|خط الطول|طول جغرافیایی|طول جغرافيايي|طول بلد|देशांतर|देशान्तर|रेखांश|দ্রাঘিমাংশ|தீர்க்கரேகை|రేఖాంశం|રેખાંશ|ลองจิจูด|μήκος|γεωγραφικό μήκος|kinh độ|קו אורך|გრძედი|երկայնություն|ኬንትሮስ|រយៈបណ្តោយ)$/],
    ["nome",/^(naam|nama|nazwa|naziv|nazev|nazov|nev|bezeichnung|namn|navn|nimi|nimetus|nosaukums|pavadinimas|denumire|jina|emri|izena)$/,/^(名称|名稱|名前|施設名|施設名称|施設・場所名|避難所名|避難場所名|避難施設名|이름|명칭|시설명|название|наименование|назва|назив|наименувание|атауы|нэр|الاسم|اسم|نام|नाम|নাম|பெயர்|పేరు|નામ|ชื่อ|όνομα|ονομασία|adı|tên|שם|სახელი|անվանում|ስም|ឈ្មោះ)$/],
    ["capacidade",/^(kapazitat|kapazitaet|capaciteit|capienza|pojemnosc|liczba_miejsc|kapasite|kapasitas|kapacitet|kapasitet|kapacita|kapacitas|kapasiteetti|ferohely(ek)?|capacitate|uwezo)$/,/^(収容人数|収容可能人数|想定収容人数|容量|容纳人数|容納人數|수용인원|수용가능인원|вместимость|місткість|вместимост|капацитет|السعة|ظرفیت|گنجائش|क्षमता|ধারণক্ষমতা|ความจุ|χωρητικότητα|sức chứa|קיבולת|최대수용인원|최대수용인원수|可容纳人数|可容納人數|预计收容人数|預計收容人數|最大収容人数)$/],
    ["coordenadas",/^((geo)?koordinat(en|a|y|e|i|er|ai|lar)?|coordonnees?|coordinate|coordenadas?_(gps|geograficas?)|coordonnees?_(gps|geographiques?)|gps_(location|coordinates?|coords?|koordinat(en)?|position)|lokasi_gps|toa_o)$/,/^(координаты|координати|좌표|座標|坐标|إحداثيات|الإحداثيات|مختصات|พิกัด|συντεταγμένες|निर्देशांक)$/]];
  // "Capacidade (pessoas)" é a capacidade; "Capacity (Families)" e "Area (m²)" são outra coisa
  // Só sai do título o que não muda o sentido: gente e graus. "Kapazität (m³)" e "Breitengrad (rad)" ficam inteiros.
  const NAO_MUDA = /^(pess(oas?|\.)?|personas?|people|persons?|persone|personnes?|personen|pers\.?|pax|hab(itantes)?\.?|lugares|places|plazas|posti|miejsc|ki[sş]i|orang|jiwa|người|чел(овек|\.)?|осіб|ос\.?|os[oó]b|osoby|osob[ay]?|fő|άτομ(α|ων)|hl[öo]|henkil[öo]ä?|osôb|lid[íi]|oseb|лица|лиц|души|особи|адам|watu|אנשים|名|人|명|คน|نفر|شخص|أشخاص|فرد|أفراد|व्यक्ति|লোক|জন|graus?( decimais)?|grados?( decimales)?|degr[eé]s?( d[eé]cimaux)?|degrees?|dec(imal)?( degrees?)?|deg|grad|dezimalgrad|dd|dms|gms|gps|°|º|град(усы|\.)?|度|derece|[nsewlo]|[ns]\/[ns]|[ewo]\/[ewo]|north|south|east|west|norte|sul|sur|leste|este|oeste|x|y|lat(itude)?|lon(gitude)?|wgs ?-?_?84|sirgas ?_?2000|etrs ?_?89|epsg:? ?4326)$/i;
  const semUnidade = c => { const s = String(c), m = /\s*[(（\[]([^)）\]]*)[)）\]]\s*$/.exec(s) || /,\s*(\S{1,7})\s*$/.exec(s); return m && NAO_MUDA.test(m[1].trim()) ? s.slice(0,m.index) : s; };
  function coluna(c) {
    const n = semAcento(c), curto = semAcento(semUnidade(c)), bruto = semUnidade(String(c).normalize("NFC").replace(MARCAS,"").replace(/ي/g,"ی")).replace(/[\s_]+/g," ").replace(/[\s:*]+$/,"").trim().toLowerCase();
    return OUTRAS_LINGUAS.find(([,latino,outro]) => latino.test(n) || latino.test(curto) || outro.test(bruto))?.[0] || n || bruto;
  }
  // O número como se escreve no resto do mundo: algarismos árabes, persas, indianos ou de largura inteira, sinal de menos tipográfico, 北緯35度41分,
  // 55,75° с. ш., apóstrofo do Excel e marcas invisíveis de direção. Só mexe na célula que é número ou coordenada; texto fica como está.
  const MARCAS = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ZEROS = [0x660,0x6f0,0x7c0,0x966,0x9e6,0xa66,0xae6,0xb66,0xbe6,0xc66,0xce6,0xd66,0xe50,0xed0,0xf20,0x1040,0x17e0,0x1810,0xff10];
  function numeroDe(v) {
    const s = String(v ?? ""); if (s.length > 80 || !/^\s*'|[^\x00-\x7f]/.test(s) || !/\p{Nd}/u.test(s)) return s;
    let t = s.replace(MARCAS,"").replace(/（/g,"(").replace(/）/g,")").replace(/；/g,";").replace(/：/g,":").replace(/，/g,",").replace(/\p{Nd}/gu,d => { const c = d.codePointAt(0), z = ZEROS.find(z => c >= z && c < z+10); return z ? String(c-z) : d; })
      .replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g," ").trim().replace(/^['’´`]\s*(?=[-+−–\d])/,"").replace(/(\d)[٫．](?=\d)/g,"$1.").replace(/(\d)٬(?=\d{3})/g,"$1,").replace(/\s*[،，、]\s*/g,", ")
      .replace(/(^|[\s,;(])[−–—‐‑－﹣](?=\s?\d)\s?/g,"$1-");
    t = t.replace(/([北南])[緯纬]\s*([\d.,°º度分秒′″'"’”\s]*[\d度分秒°′″'"])/g,(_,l,n) => n+(l === "北" ? "N" : "S")).replace(/([東东西])[経经經]\s*([\d.,°º度分秒′″'"’”\s]*[\d度分秒°′″'"])/g,(_,l,n) => n+(l === "西" ? "W" : "E"))
      .replace(/(\d)\s*度/g,"$1°").replace(/(\d)\s*分/g,"$1'").replace(/(\d)\s*秒/g,'$1"').replace(/\s*(с|п[нв]|ю|в|з|пд|сх|зх)\.?\s*([шд])\.?/gi,(m,l,e) => { const k = l.toLowerCase(), r = {сш:"N",пнш:"N",юш:"S",пдш:"S",вд:"E",схд:"E",зд:"W",зхд:"W"}[k+e.toLowerCase()]; return r ? " "+r : m; });
    return /^[-+\d.,:;\s°º'"′″’”NSLEOW()]+$/.test(t) ? t : s;
  }
  // Planilha salva na codificação antiga do Japão, da China, da Coreia ou do mundo eslavo: vale a que faz aparecer as colunas de coordenada.
  function textoDaTabela(bytes) {
    const t = textoDe(bytes), cabeca = t => t.split(/[\r\n]+/,30).some(l => temCoordenada(l.split(/[;,\t|]/).map(c => coluna(c.replace(/"/g,"")))));
    if (bytes[0] === 0xff || bytes[0] === 0xfe || cabeca(t)) return t;
    for (const nome of ["shift_jis","gb18030","euc-kr","big5","windows-1251","windows-1254","windows-1256"]) try {
      const outro = new TextDecoder(nome,{fatal:true}).decode(bytes); if (cabeca(outro)) return outro;
    } catch (_) { /* não é esta */ }
    return t;
  }
  function linhasCSV(texto, sep, comVazias = false) {
    const linhas = []; let linha = [], campo = "", aspas = false;
    for (let i=0;i<texto.length;i++) {
      const c = texto[i];
      if (aspas) { if (c !== '"') campo += c; else if (texto[i+1] === '"') { campo += c; i++; } else aspas = false; }
      else if (c === '"' && !campo) aspas = true;
      else if (c === sep) { linha.push(campo); campo = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && texto[i+1] === "\n") i++; linha.push(campo); linhas.push(linha); linha = []; campo = ""; }
      else campo += c;
    }
    linha.push(campo); linhas.push(linha);
    for (const l of linhas) for (let i=0;i<l.length;i++) l[i] = numeroDe(l[i]);
    const saida = comVazias ? linhas : linhas.filter(l => l.some(x => x.trim()));
    saida.aberta = aspas; // acabou no meio de um campo entre aspas
    return saida;
  }
  // Aceita -29.46, -29,46, 29.46 S, 29°27'36" S, 29 27 36 S e 29:27:36 S. O = oeste, em português e espanhol.
  function grau(v) {
    const t = numeroDe(v).trim().replace(/^([NSLEOW])\s*(\d[^a-z]*)$/i,"$2$1"); // N 19 58 48
    if (/[°º]/.test(t) || /^-?\d{1,3}(?:[.,]\d+\s*[NSLEOW]|(?:\s*:\s*|\s+)\d{1,2}[.,]\d+\s*[NSLEOW]|\s*:\s*\d{1,2}(?:\s*:\s*\d{1,2}(?:[.,]\d+)?)?\s*[NSLEOW]?|\s+\d{1,2}(?:\s+\d{1,2}(?:[.,]\d+)?)?\s*[NSLEOW]?)$/i.test(t)) {
      const n = (t.match(/\d+(?:[.,]\d+)?/g) || []).map(x => Number(x.replace(",","."))), lado = /([NSLEOW])\s*$/i.exec(t)?.[1].toUpperCase();
      if (!n.length || n.length > 3) return NaN;
      const g = n[0]+(n[1]||0)/60+(n[2]||0)/3600;
      return /^\s*-/.test(t) || ["S","O","W"].includes(lado) ? -g : g;
    }
    return /^[+-]?\d+(?:[.,]\d+)?$/.test(t) ? Number(t.replace(",",".")) : NaN;
  }
  const CSV_CAMPOS = {nome:"nome",name:"nome",nombre:"nome",capacidade:"capacidade",capacity:"capacidade",capacidad:"capacidade",
    ocupacao:"ocupacao",occupancy:"ocupacao",ocupacion:"ocupacao",pessoas:"pessoas",people:"pessoas",personas:"pessoas"};
  // Lista colada do Google Maps ou do GPS, sem linha de títulos: acha o par de colunas que são coordenadas. A ordem (latitude ou
  // longitude primeiro) é a que põe os pontos na área marcada. Devolve cabeçalho e linhas, ou null se não for uma lista assim.
  // Lista de links do mapa em texto corrido ("Ginásio: https://...") e conversa exportada do WhatsApp com localizações.
  // Da conversa entra só o lugar e o que foi escrito ao lado do link: quem mandou fica de fora.
  const E_LINK = /^\s*(https?:\/\/|www\.|maps\.|geo:)/i;
  const DE_MAPA = /google\.[a-z.]+\/maps|maps\.|goo\.gl|waze\.|openstreetmap\.|osm\.org|^geo:/i, CONVERSA = /^\[?\d{1,4}[\/.-]\d{1,2}[\/.-]\d{2,4},?\s[^\]a-z]{0,8}\d{1,2}[:.h]\d{2}[^\]]{0,14}?(?:\]| -)\s/i;
  const UTM_LONGE = "As coordenadas da planilha estão em metros (UTM), e nenhuma cai na área marcada. Confira se o arquivo é deste município ou exporte a planilha com latitude e longitude em graus.",
    SEM_LATLON = "A planilha precisa ter uma coluna latitude e uma coluna longitude, com esses nomes na primeira linha.";
  // what3words: as três palavras só viram posição no serviço pago deles
  const TRES_PALAVRAS = /^\s*(?:https?:\/\/(?:w3w\.co|what3words\.com)\/|\/\/\/)\p{L}+[.。・]\p{L}+[.。・]\p{L}+\s*$/u,
    SEM_POSICAO = "O endereço de três palavras (what3words) não diz a posição a esta página. No aplicativo what3words, toque em compartilhar, copie as coordenadas e use a latitude e a longitude.";
  const LINKS_NESTE = "Os links do mapa neste arquivo não dizem a posição. No Google Maps, toque no lugar, copie as coordenadas e cole numa planilha, na coluna coordenadas.";
  // no iPhone a linha já começa com [data, hora], e uma basta; sem o colchete pode ser uma lista com datas
  const eConversa = t => CONVERSA.test(/^[\s\ufeff\u200e\u200f]*(\[[^\r\n]{0,99})/.exec(t)?.[1] || "") || t.slice(0,5000).split(/[\r\n]+/).filter(l => CONVERSA.test(l.replace(/[\ufeff\u200e\u200f]/g,""))).length > 1;
  function deMensagens(t) {
    const LINK = /(?:https?:\/\/|geo:)\S+/gi, linhas = new Map(); let achou = false;
    for (const bruta of t.split(/\r\n|\n|\r/)) {
      const l = bruta.replace(/[\ufeff\u200e\u200f\u202a-\u202c]/g,"").trim(), c = CONVERSA.exec(l), corpo = c ? l.slice(c[0].length).replace(/^[^:]{1,60}:\s+/,"") : l, links = (corpo.match(LINK) || []).map(x => x.replace(/[)\]>.,;"']+$/,"")).filter(x => DE_MAPA.test(x) || pontoEscrito(x));
      if (!links.length) continue;
      const p = links.map(pontoEscrito).find(Boolean), i = corpo.search(LINK), limpa = s => s.replace(/(localiza[cç][aã]o|location|ubicaci[oó]n)\s*:?\s*$/i,"").replace(/^[\s:;,|>"(–-]+|[\s:;,|>"(–-]+$/g,"");
      // na conversa, o que vem antes do último ": " pode ser o nome de quem mandou ("Equipe: Maria: ..."): não vira nome do lugar
      const nome = limpa((c ? corpo.slice(0,i).replace(/^.*:\s/,"") : corpo.slice(0,i)).split(/[\t;]/)[0].slice(-300)) || limpa(corpo.slice(i).replace(LINK,"").slice(0,300).split(/[\t;]/).find(s => s.trim()) || ""), onde = p ? p[1].toFixed(7)+", "+p[0].toFixed(7) : "";
      achou ||= !!p; linhas.set(nome+"|"+(onde || links[0]),[nome,onde]);
    }
    if (linhas.size && !achou) throw Error(LINKS_NESTE);
    return achou ? {cab:["nome","coordenadas"],linhas:[...linhas.values()]} : null;
  }
  // Nenhuma coluna com nome de coordenada: procura pelo conteúdo a que traz links do mapa ou "latitude, longitude".
  // Devolve as abas em que achou, já com a coluna chamada "coordenadas"; a leitura segue como nas outras.
  function porConteudo(abas) {
    const eLink = v => E_LINK.test(v), le = v => eLink(v) ? pontoEscrito(v) : /\d[.,]\d{3}|\d\s*[°º]/.test(v) ? parLatLon(v) : null, achadas = []; let semLugar = false;
    const conhecido = l => l.some(x => { const k = coluna(x); return Object.hasOwn(CSV_CAMPOS,k) || /^(url|links?|mapas?|maps?|enlace|google_maps)(_|$)/.test(k) || !OUTRO_NOME.test(k) && NOME_PONTO.some(r => r.test(k)); });
    for (const linhas of abas) for (let i=0;i<Math.min(30,linhas.length-1);i++) {
      const cab = linhas[i]; if (cab.some(le)) break; // já são os dados
      if (cab.filter(x => x.trim()).length < 2 || deDados(cab) || cab.some(x => eLink(x) || parLatLon(x))) continue;
      const cheia = l => l.some(x => x.trim() !== ""), corpo = linhas.slice(i+1,i+2001).filter(cheia); let achou = false;
      for (let c=0;c<Math.min(60,cab.length);c++) {
        const v = corpo.map(l => String(l[c] ?? "").trim()).filter(Boolean), amostra = v.slice(0,200), links = amostra.filter(eLink).length >= amostra.length*.8; if (!v.length) continue;
        if (links && !v.some(le)) { semLugar ||= v.some(x => DE_MAPA.test(x)); continue; }
        if (!links && amostra.filter(le).length < amostra.length*.8) continue;
        // "Plano; 2026; Atualizado" antes de "Nome; Capacidade; URL": o cabeçalho é a linha que tem nomes de coluna
        if (!conhecido(cab) && corpo.slice(0,corpo.findIndex(l => le(String(l[c] ?? "").trim()))).some(l => String(l[c] ?? "").trim() && !deDados(l) && conhecido(l))) break;
        achadas.push(Object.assign([cab.map((x,k) => k === c ? "coordenadas" : temCoordenada([coluna(x)]) || colunaPar([coluna(x)]) >= 0 ? "outra_coluna_"+x : x),...linhas.slice(i+1).filter(cheia).map(l => l.map((x,k) => { if (k !== c) return x; const p = le(x.trim()); return p ? p[1].toFixed(7)+", "+p[0].toFixed(7) : ""; }))],{nome:linhas.nome})); achou = true; break;
      }
      if (achou) break; // senão, a linha era um título ("Plano; 2026"), e o cabeçalho vem depois
    }
    if (!achadas.length && semLugar) throw Error(LINKS_NESTE);
    return achadas;
  }
  function semTitulos(t, caixa) {
    const brutas = t.split(/\r\n|\n|\r/).filter(l => l.trim()); if (!brutas.length || brutas.length > 2e5) return null;
    const quase = (n,total) => n > 0 && n >= total*.8, dentro = p => p && p[0] >= caixa[0] && p[0] <= caixa[2] && p[1] >= caixa[1] && p[1] <= caixa[3], decimal = v => /[.,°º:]\d|\d\s*[°º]/.test(v);
    const jeitos = [brutas.map(l => { const p = parLatLon(l); return p ? [String(p[1]),String(p[0])] : [l]; }),...[";","\t","|",","].filter(s => t.includes(s)).map(s => linhasCSV(t,s)),brutas.map(l => l.trim().split(/\s+/)),
      // "Escola;-29.46, -51.96": as duas coordenadas numa coluna só
      ...[";","\t","|",","].filter(s => t.includes(s)).map(s => linhasCSV(t,s).map(l => l.flatMap(v => { const p = parLatLon(v); return p ? [String(p[1]),String(p[0])] : [v]; })))];
    let fora = false;
    for (const linhas of jeitos) {
      const largura = Math.min(40,linhas.reduce((n,l) => Math.max(n,l.length),0));
      for (let i=0;i+1<largura;i++) {
        // a primeira linha pode ser um título que a página não conhece ("Ponto;Coord 1;Coord 2")
        const graus = l => { const a = grau(l[i]), b = grau(l[i+1]); return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 180 && Math.abs(b) <= 180 && decimal(l[i]) && decimal(l[i+1]) ? [a,b] : null; },
          emMetros = l => { const a = metros(l[i]), b = metros(l[i+1]); return Math.abs(a) > 1000 && Math.abs(b) > 1000 ? [a,b] : null; };
        for (const le of [graus,emMetros]) {
          const p = linhas.map(le), corpo = p[0] ? linhas : linhas.slice(1), n = p.filter(Boolean).length; if (!quase(n,corpo.length)) continue;
          if (!caixa && !p[0]) return null; // há título, mas a página não conhece: o recado geral explica
          if (!caixa) throw Error("A lista de coordenadas não tem títulos nas colunas. Marque primeiro a área de interesse, para a página saber qual é a latitude, ou escreva latitude e longitude na primeira linha.");
          let ordem = null, utm = null;
          if (le === graus) { const a = p.filter(q => q && dentro([q[1],q[0]])).length, b = p.filter(q => q && dentro(q)).length; if (a || b) ordem = a >= b ? ["latitude","longitude"] : ["longitude","latitude"]; }
          else for (const o of [["utm_e","utm_n"],["utm_n","utm_e"]]) { const cab = []; cab[i] = o[0]; cab[i+1] = o[1]; let x = null; try { x = leitorXY(Array.from(cab,c => c || ""),corpo,caixa); } catch (_) { /* não cai na área nesta ordem */ } if (x?.utm && (!utm || corpo.filter(l => dentro(x.le(l))).length > utm)) { ordem = o; utm = corpo.filter(l => dentro(x.le(l))).length; } }
          if (!ordem) { fora ||= le === graus; continue; } // outra coluna com vírgula, como a altitude, pode vir antes
          // o primeiro texto com letras vira o nome
          const cab = Array.from({length:largura},(_,c) => p[0] ? "" : String(linhas[0][c] ?? "").trim()), letras = c => corpo.filter(l => /\p{L}{2}/u.test(l[c] ?? "")).length > corpo.length/2;
          cab[i] = ordem[0]; cab[i+1] = ordem[1];
          if (p[0]) { const nome = cab.findIndex((_,c) => c !== i && c !== i+1 && letras(c)); cab.forEach((v,c) => { if (!v) cab[c] = c === nome ? "nome" : "coluna_"+(c+1); }); }
          return {cab,linhas:corpo};
        }
      }
    }
    if (fora) throw Error("Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município.");
    return null;
  }
  // Graus, minutos e segundos em colunas separadas viram uma coluna só. Sem sinal nem N/S/L/O, vale o lado em que está a área marcada.
  function juntaGMS(cab, linhas, caixa) {
    const parte = (eixo,p) => cab.findIndex(c => new RegExp(`^(?:${eixo})_?(?:${p})$|^(?:${p})_?(?:de_|da_)?(?:${eixo})$`).test(c)), LA = "lat|latitude|latitud", LO = "lon|long|lng|longitude|longitud",
      cols = [LA,LO].map(e => [parte(e,"g|gr|grau|graus|grados?|d|deg|degs?|degrees?"),parte(e,"m|min|mins|minutos?|minutes?"),parte(e,"s|seg|segs|sec|secs|segundos?|seconds?"),parte(e,"h|hem|hemisferio|hemisphere|dir|direcao|sentido|ref|sinal")]);
    if (cols.some(c => c[0] < 0 || c[1] < 0)) return [cab,linhas];
    const num = v => Math.abs(Number(String(v ?? "").trim().replace(",","."))), lado = (l,[g,,,h]) => /^\s*-/.test(l[g] ?? "") ? -1 : h >= 0 && /^\s*[NSLEOW]/i.test(l[h] ?? "") ? /^\s*[SOW]/i.test(l[h]) ? -1 : 1 : 0;
    const semLado = cols.map(c => !linhas.some(l => lado(l,c))), comMenos = cols.map(c => linhas.some(l => /^\s*-/.test(l[c[0]] ?? "")));
    // linha sem lado escrito: o que cai na área marcada. Numa coluna que usa o sinal de menos, número sem sinal é positivo. Sem área nem sinal, a linha fica sem coordenada
    const falta = (g,k) => { const cai = v => caixa && v >= caixa[k ? 0 : 1] && v <= caixa[k ? 2 : 3], mais = cai(g), menos = cai(-g); return mais !== menos ? mais ? 1 : -1 : comMenos[k] ? 1 : caixa ? Math.sign(k ? caixa[0]+caixa[2] : caixa[1]+caixa[3]) || 1 : NaN; };
    if (semLado.some(Boolean) && !caixa) throw Error("As coordenadas em graus, minutos e segundos não dizem se são Norte ou Sul, Leste ou Oeste. Marque primeiro a área de interesse, ou escreva os graus com sinal de menos.");
    const valor = (l,k) => { const c = cols[k], [g,m,s] = c.slice(0,3).map(i => i < 0 || !String(l[i] ?? "").trim() ? 0 : num(l[i])); return !String(l[c[0]] ?? "").trim() || !(m < 60 && s < 60) || !Number.isFinite(g) ? "" : String((lado(l,c) || falta(g+m/60+s/3600,k))*(g+m/60+s/3600)); },
      usadas = new Set(cols.flat());
    return [[...cab.filter((_,i) => !usadas.has(i)),"latitude","longitude"],linhas.map(l => [...cab.flatMap((_,i) => usadas.has(i) ? [] : [l[i]]),valor(l,0),valor(l,1)])];
  }
  const temGMS = cabeca => juntaGMS(cabeca.map(coluna),[],[0,0,1,1])[0].length !== cabeca.length;
  // o N e o E de "65;42;11;N;11;52;32;E" são lados, e não os títulos Norte e Este: linha com mais números que textos não é cabeçalho
  const deDados = l => l.filter(v => /^\s*"?[-+]?\d+([.,]\d+)?"?\s*$/.test(v)).length > l.length/2;
  function deCSV(texto, caixa) {
    let t = texto.replace(/^\uFEFF/,"").replace(/^sep=.\r?\n/i,"");
    // tabela com | nas pontas e uma linha de traços embaixo do título, como sai de um chat ou de um arquivo .md
    // fora de aspas: dentro de uma célula de observações, a tabela é só texto
    const tracos = /^[ \t]*\|?[ \t]*:?-{2,}:?[ \t]*(\|[ \t]*:?-{2,}:?[ \t]*)+\|?[ \t]*$/m.exec(t.slice(0,20000));
    if (tracos && t.slice(0,tracos.index).split('"').length%2) t = t.split(/\r\n|\n|\r/).filter(l => l.includes("|") && !/^[\s|:-]*$/.test(l)).map(l => l.trim().replace(/^\||\|$/g,"").split("|").map(v => v.replace(/\*\*/g,"").trim()).join("|")).join("\n")+"\n";
    const separa = l => [";","\t",",","|"].map(s => [l.split(s).length,s]).sort((a,b) => b[0]-a[0])[0], cabeDe = l => l.split(separa(l)[1]).map(c => coluna(c.replace(/"/g,"")));
    // relatório com título antes do cabeçalho: começa na primeira linha que tem as colunas de coordenada
    for (let i=0,de=0;i<30 && de<t.length;i++) {
      const fim = de+(t.slice(de,de+20000)+"\n").search(/[\r\n]/), l = t.slice(de,fim);
      if ((!i || separa(l)[0] > 1) && temCoordenada(cabeDe(l)) && !(i && deDados(l.split(separa(l)[1])))) { t = t.slice(de); break; }
      de = fim+1;
    }
    if (eConversa(t)) { const x = deMensagens(t); if (x) return deLinhas(x.cab,x.linhas,caixa); throw Error("A conversa não tem nenhuma localização enviada."); }
    const sep = separa(t.slice(0,t.search(/[\r\n]/) < 0 ? t.length : t.search(/[\r\n]/)))[1], linhas = linhasCSV(t,sep), cabeca = linhas.shift() || [], ultima = linhas.at(-1);
    // cortado no meio: aspas que não fecham ou última linha sem fim e com menos colunas que todas as outras
    if (linhas.aberta || linhas.length > 1 && !/[\r\n]$/.test(t.slice(-2)) && ultima.length < cabeca.length && linhas.slice(0,-1).every(l => l.length >= cabeca.length)) throw Error(DANIFICADO);
    if (!temCoordenada(cabeca.map(coluna)) && !temGMS(cabeca)) {
      // com um título solto em cima ("Lista de abrigos, 2026"), a primeira linha não mostra o separador do arquivo
      for (const s of [sep,...[";","\t",",","|"].filter(s => s !== sep && t.slice(0,5000).includes(s))]) { const [y] = porConteudo([s === sep ? [cabeca,...linhas] : linhasCSV(t,s)]); if (y) return deLinhas(y[0],y.slice(1),caixa); }
      const x = semTitulos(t,caixa) || deMensagens(t); if (x) return deLinhas(x.cab,x.linhas,caixa);
    }
    return deLinhas(cabeca,linhas,caixa);
  }
  // latitude, lat, NU_LATITUDE, "Latitude (graus)", lat_dec... O nome exato vale mais; nome parecido, só quando não deixa dúvida.
  const LAT = ["latitude","lat","latitud","latitudine","y","breite","bredde","bredd","leveys","sirka","sirina"], LON = ["longitude","lon","long","lng","longitud","longitudine","x","lange","laenge","lengde","langd","pituus","delka","dlzka","duzina","dolzina"];
  const colunasLatLon = cab => [[LAT,LON],[LON,LAT]].map(([nomes,outros]) => {
    const exata = nomes.map(n => cab.indexOf(n)).find(i => i >= 0); if (exata !== undefined) return exata;
    const tem = (c,l) => !/(^|_)rad(ian\w*)?(_|$)/.test(c) && c.split("_").some(p => p !== "x" && p !== "y" && l.includes(p)), i = cab.flatMap((c,i) => tem(c,nomes) && !tem(c,outros) ? [i] : []), dec = i.filter(k => /(^|_)(dec|decimal|decimais|dd|gd)(_|$)/.test(cab[k]));
    return i.length === 1 ? i[0] : dec.length === 1 ? dec[0] : -1;
  });
  // Colunas de coordenada em metros (UTM): E e N, X e Y, Este e Norte, UTM_X, COORD_X... Os números é que dizem se são metros.
  // O fuso no fim do título ("X (ETRS89 H30)") entra uma vez só: repetido, um título comprido só de números travaria a página.
  const REF_EIXO = "(?:_?(?:utm|coord|metros|meters|metres|mts|m|sirgas|sirgas_?2000|wgs_?84|etrs_?89|osgb|osgb_?36|bng|itm|nztm|nztm_?2000|rd|l93|lambert_?93|lambert))",
    eixo = nomes => new RegExp("^(?:(?:utm|coord|coor|coordenada|coordenadas|coordinate|coordonnee|koordinate|point|ponto|punto|pos|nztm|itm|bng|osgb|lambert_?93|l93|rd|etrs_?89)_?)*(?:"+nomes+")"+REF_EIXO+"{0,4}(?:_?(?:h|huso|fuso|zona|zone)?_?\\d{1,2}[a-z]?)?"+REF_EIXO+"{0,3}$"),
    EIXOS = [eixo("x|e|este|leste|east|easting|eastings|est|ost|ostwert|rechtswert"),eixo("y|n|norte|north|northing|northings|nord|nordwert|hochwert")];
  const colunasXY = cab => EIXOS.map(r => cab.flatMap((c,i) => r.test(c) ? [i] : []));
  const temCoordenada = cab => colunasLatLon(cab).every(i => i >= 0) || colunaWKT(cab) >= 0 || colunaPar(cab) >= 0 || colunasXY(cab).every(l => l.length);
  // 6739123.45, 6.739.123,45 e 6,739,123.45
  function metros(v) {
    const t = numeroDe(v).replace(/\s/g,"").replace(/m$/i,"");
    return /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? Number(t.replace(/\./g,"").replace(",",".")) : /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? Number(t.replace(/,/g,"")) : /^-?\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",",".")) : NaN;
  }
  // Fuso escrito na planilha: coluna Huso, Fuso ou Zona ("30", "30T", "22S"), ou o título "X (ETRS89 H30)". Sem certeza do hemisfério, null.
  function zonaUTM(cab, titulo) {
    const iz = cab.findIndex(c => /^(utm_?)?(huso|fuso|zona|zone|uso)(_?utm)?$/.test(c)), ih = cab.findIndex(c => /^(hemisferio|hemisphere|hemisphaere|banda|banda_utm|utm_banda|band)$/.test(c)),
      no = /_(?:h|huso|fuso|zona|zone|utm)_?(\d{1,2})([a-z])?(?=_|$)/.exec("_"+titulo) || /_(\d{1,2})([c-hj-np-x])(?=_|$)/.exec("_"+titulo);
    return (l,p) => {
      const m = /^(?:utm|huso|fuso|zona|zone|h)?[\s.:-]*(\d{1,2})\s*[ºª°]?\s*([C-HJ-NP-X]|norte|north|nord|sul|sur|south|sud)?$/i.exec(numeroDe(l[iz]).trim()) || no, fuso = +m?.[1]; if (!(fuso >= 1 && fuso <= 60) || p[0] < 1e5 || p[0] > 9e5 || p[1] < 0) return null;
      const h = (m[2] || String(l[ih] ?? "").trim()).toLowerCase();
      if (/^(sul|sur|south|sud|[c-hj-m])$/.test(h)) return {fuso,sul:true};
      if (/^(norte|north|nord|[npqrt-x])$/.test(h)) return {fuso,sul:false};
      // S é "Sul" ou a faixa S, entre 32 e 40 graus norte: só a altura decide
      if (h === "s") return p[1] > 3.5e6 && p[1] < 4.5e6 ? fuso >= 18 && fuso <= 21 ? null : {fuso,sul:false} : {fuso,sul:true};
      return !h && fuso >= 27 && fuso <= 31 && p[1] > 2.9e6 && p[1] < 4.9e6 ? {fuso,sul:false} : null; // Espanha e Portugal: no sul, ali só há mar
    };
  }
  // Leitor de coordenada para as colunas X e Y: graus, ou UTM no fuso em que os pontos caem na área marcada.
  function leitorXY(cab, linhas, caixa) {
    const boa = (i,ok) => { const cheias = linhas.map(l => String(l[i] ?? "").trim()).filter(Boolean), semZero = cheias.filter(x => !/^0+([.,]0+)?$/.test(x)), v = semZero.length ? semZero : cheias; return v.filter(ok).length > v.length/2; }, acha = (l,ok) => l.find(i => boa(i,ok)), [xs,ys] = colunasXY(cab), [la,lo] = colunasLatLon(cab),
      gx = acha(xs,v => Math.abs(grau(v)) <= 180), gy = acha(ys,v => Math.abs(grau(v)) <= 90);
    if (gx !== undefined && gy !== undefined) return {colunas:[gx,gy],le:l => [grau(l[gx]),grau(l[gy])]};
    const ex = acha([...xs,lo],v => Math.abs(metros(v)) > 1000 && Math.abs(metros(v)) < 1e7), ny = acha(ys,v => Math.abs(metros(v)) > 1000 && Math.abs(metros(v)) <= 1.1e7) ?? acha([la],v => metros(v) > 1000 && metros(v) <= 1.1e7); // na Tchéquia, os dois números são negativos
    if (ex === undefined || ny === undefined) return null;
    if (!caixa) { // com o fuso escrito em cada linha ou no título, não precisa da área
      const zona = zonaUTM(cab,cab[ex]+"_"+cab[ny]), tem = linhas.flatMap(l => { const p = [metros(l[ex]),metros(l[ny])]; return p.every(Number.isFinite) && Math.abs(p[0]) > 1000 ? [zona(l,p)] : []; });
      if (tem.length && tem.every(Boolean)) {
        const fusos = [...new Set(tem.map(j => j.fuso))].sort((a,b) => a-b);
        return {colunas:[ex,ny],utm:{fuso:fusos.length > 1 ? fusos.join("/") : fusos[0],sul:tem[0].sul},le:l => { const p = [metros(l[ex]),metros(l[ny])], j = p.every(Number.isFinite) && Math.abs(p[0]) > 1000 && zona(l,p); return j ? deUTM(j.fuso,j.sul)(p) : null; }};
      }
    }
    if (!caixa) throw Error("As coordenadas da planilha estão em metros (UTM). Marque primeiro a área de interesse: com ela, a página descobre o fuso.");
    const [w,s,e,n] = caixa, z = Math.floor(((w+e)/2+180)/6)+1, sul = s+n < 0,
      // Noruega, Suécia e Finlândia usam um fuso só no país inteiro; por isso valem também os vizinhos
      jeitos = [z,z-1,z+1,z-2,z+2,z-3,z+3].flatMap(f => [sul,...(s < 0 && n > 0 ? [!sul] : [])].map(a => ({fuso:(f+119)%60+1,sul:a}))).map(j => ({...j,f:deUTM(j.fuso,j.sul),vezes:0})),
      dentro = p => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n;
    for (const l of linhas) { const p = [metros(l[ex]),metros(l[ny])], j = p.every(Number.isFinite) && jeitos.find(j => dentro(j.f(p))); if (j) j.vezes++; }
    const melhor = jeitos.reduce((a,b) => b.vezes > a.vezes ? b : a);
    if (!melhor.vezes) { const pais = noSistemaDoPais(linhas.map(l => [metros(l[ex]),metros(l[ny])]).filter(p => p.every(Number.isFinite) && Math.abs(p[0]) > 1000),caixa); if (!pais) throw Error(UTM_LONGE); return {colunas:[ex,ny],nacional:pais.epsg,le:l => { const p = [metros(l[ex]),metros(l[ny])]; return p.every(Number.isFinite) && Math.abs(p[0]) > 1000 ? pais.volta(p) : null; }}; }
    return {colunas:[ex,ny],utm:{fuso:melhor.fuso,sul:melhor.sul},le:l => {
      const p = [metros(l[ex]),metros(l[ny])]; if (!p.every(Number.isFinite) || Math.abs(p[0]) <= 1000) return null;
      return (jeitos.find(j => j.vezes && dentro(j.f(p))) || melhor).f(p);
    }};
  }
  // Referências antigas ainda comuns em planilha, com números que nenhuma outra do mesmo país tem: Gauss-Krüger da Alemanha e da Áustria,
  // RT90, KKJ, Lambert da França e do Marrocos e Luxemburgo. As que se confundem com a atual (Coreia, Eslovênia, Argentina) ficam de fora.
  const VELHAS_EM_PLANILHA = [31466,31467,31468,31469,31254,31255,31256,31257,31258,31259,3021,2391,2392,2393,2394,27561,27562,27563,27572,26191,26192,2169];
  // Metros que não são UTM: a referência oficial de um país (Reino Unido, França, Suíça, Nova Zelândia...) que põe os pontos na área marcada.
  // Na Tchéquia e na Eslováquia, X é para o sul e Y para o oeste, sem sinal. Duas referências em lugares diferentes: não escolhe.
  function noSistemaDoPais(pontos, caixa) {
    if (!pontos.length) return null;
    const [w,s,e,n] = caixa, jeitos = [];
    for (const epsg of [...Object.keys(NACIONAIS),2157,...[1,2,3,4,5,6,7].map(k => 22180+k),...VELHAS_EM_PLANILHA]) {
      const lon0 = /^tmerc .*\+lon_0=(\S+)/.exec(NACIONAIS[epsg] || VELHAS_EM_PLANILHA.includes(epsg) && defineLocal(epsg) || "")?.[1]; if (lon0 && Math.abs((w+e)/2-lon0) > (+epsg === 9377 ? 10 : 7)) continue; // longe do país dessa referência
      const r = projeta(defineNacional("EPSG:"+epsg)); if (!r) continue;
      const b = envolve([w,s,e,n],r.ida); if (!b.every(Number.isFinite)) continue;
      for (const vira of +epsg === 5514 ? [p => p,([x,y]) => [-y,-x],([x,y]) => [-x,-y]] : [p => p]) {
        const volta = p => r.volta(vira(p)), dentro = pontos.filter(p => { const q = vira(p); if (q[0] < b[0] || q[0] > b[2] || q[1] < b[1] || q[1] > b[3]) return false; const g = volta(p); return g[0] >= w && g[0] <= e && g[1] >= s && g[1] <= n; });
        if (dentro.length) jeitos.push({epsg:+epsg,volta,dentro});
      }
    }
    jeitos.sort((a,b) => b.dentro.length-a.dentro.length); const [a] = jeitos; if (!a) return null;
    const g = a.volta(a.dentro[0]), longe = x => { const h = x.volta(a.dentro[0]); return !(Math.hypot((g[0]-h[0])*Math.cos(g[1]*Math.PI/180),g[1]-h[1])*111320 < 300); };
    return jeitos.some(x => x !== a && x.dentro.length > a.dentro.length/2 && longe(x)) ? null : a;
  }
  const colunaWKT = cab => cab.findIndex(c => /^(wkt|wkt_geom|geom_wkt|geometry|geometria|geom|the_geom|wkb_geometry|geo_shape|geojson|st_asgeojson)$/.test(c));
  // Uma coluna só com "latitude, longitude", como no Google Maps e nos portais de dados abertos.
  const colunaPar = cab => cab.findIndex(c => /^(geo_point(_2d)?|geopoint|coordenadas?|coordinates?|coord|coords|lat_?(lon|long|lng)|latitude_(e_|y_|and_)?longitude|(coordenadas?_)?mgrs|(codigo_?|google_?)?plus(_?codes?)?|(open_)?location_code|location|localizacao|ubicacion|gps|(coordenadas?|coord)_utm|utm)$/.test(c));
  // Coordenada militar (MGRS): 22J DN 15370 72855. A letra da faixa diz qual das repetições de 2.000 km ao norte vale.
  function deMGRS(texto) {
    const m = /^(\d{1,2})\s*([C-HJ-NP-X])\s*([A-HJ-NP-Z])([A-HJ-NP-V])\s*(\d{2,5}\s+\d{2,5}|\d{4,10})$/i.exec(texto); if (!m) return null;
    const fuso = +m[1], faixa = "CDEFGHJKLMNPQRSTUVWX".indexOf(m[2].toUpperCase()), junto = m[5].replace(/\s+/,""), n = junto.length/2, meios = m[5].split(/\s+/);
    const col = ["ABCDEFGH","JKLMNPQR","STUVWXYZ"][(fuso+2)%3].indexOf(m[3].toUpperCase()), lin = "ABCDEFGHJKLMNPQRSTUV".indexOf(m[4].toUpperCase());
    if (fuso < 1 || fuso > 60 || col < 0 || n%1 || n < 3 || meios.length === 2 && meios[0].length !== meios[1].length) return null;
    const passo = 10**(5-n), sul = faixa < 10, f = deUTM(fuso,sul), x = (col+1)*1e5+(+junto.slice(0,n)+.5)*passo, y = (lin+(fuso%2 ? 0 : 15))%20*1e5+(+junto.slice(n)+.5)*passo, de = faixa*8-80, ate = faixa === 19 ? 84 : de+8;
    for (let k=0;k<5;k++) { const p = f([x,y+k*2e6]); if (p[1] > de-.05 && p[1] < ate+.05) return p; }
    return null;
  }
  // Código do Google Maps (Plus Code): 582CR4HH+XV inteiro, ou R4HH+XV com uma posição por perto. Devolve o centro do quadrinho.
  const PLUS = "23456789CFGHJMPQRVWX";
  function dePlus(codigo, perto) {
    const m = /^((?:[2-9CFGHJMPQRVWX]{2}){2,4})\+([2-9CFGHJMPQRVWX]{2,7})$/i.exec(String(codigo ?? "").trim()); if (!m) return null;
    let [a,fim] = [m[1].toUpperCase(),m[2].toUpperCase()]; const faltam = 8-a.length;
    if (faltam && !perto?.every(Number.isFinite)) return null;
    // as primeiras letras saem da posição de perto
    if (faltam) { let la = Math.min(179.99999,Math.max(0,perto[1]+90)), lo = ((perto[0]+180)%360+360)%360, t = ""; for (const passo of [20,1,.05,.0025]) { t += PLUS[Math.floor(la/passo)]+PLUS[Math.floor(lo/passo)]; la %= passo; lo %= passo; } a = t.slice(0,faltam)+a; }
    let la = -90, lo = -180, pa = 400, po = 400; const d = a+fim.slice(0,2);
    for (let i=0;i<10;i+=2) { pa /= 20; po /= 20; la += PLUS.indexOf(d[i])*pa; lo += PLUS.indexOf(d[i+1])*po; }
    for (const c of fim.slice(2)) { const k = PLUS.indexOf(c); pa /= 5; po /= 4; la += Math.floor(k/4)*pa; lo += k%4*po; }
    la += pa/2; lo += po/2;
    if (faltam) { const vao = faltam === 4 ? 1 : 20; if (perto[1]-la > vao/2 && la+vao < 90) la += vao; else if (la-perto[1] > vao/2 && la-vao > -90) la -= vao; if (perto[0]-lo > vao/2) lo += vao; else if (lo-perto[0] > vao/2) lo -= vao; }
    return la > 90 || lo > 180 && !faltam ? null : [lo > 180 ? lo-360 : lo < -180 ? lo+360 : lo,la];
  }
  // "R4HH+XV Muçum, RS": o código curto que o Google mostra, com a cidade ao lado
  function plusCurto(texto) {
    const m = /^((?:[2-9CFGHJMPQRVWX]{2}){2,3}\+[2-9CFGHJMPQRVWX]{2,7})(?:[\s,;-]+(.*))?$/i.exec(String(texto ?? "").trim());
    return m && {codigo:m[1].toUpperCase(),lugar:(m[2] || "").trim()};
  }
  function parLatLon(v, perto) {
    const codigo = numeroDe(v).trim(), curto = codigo.includes("+") && perto && plusCurto(codigo), p = deMGRS(codigo) || codigo.includes("+") && dePlus(codigo.split(/[\s,;]/)[0]) || curto && dePlus(curto.codigo,perto);
    if (p) return p;
    // UTM com o fuso escrito, como o Google Earth copia: 22 J 406910.79 m E 6740665.00 m S
    const u = /^(\d{1,2})\s*([C-HJ-NP-X])[\s,;]+(\d[\d.,]*)\s*(?:m\s*)?E?[\s,;]+(\d[\d.,]*)\s*(?:m\s*)?[NS]?$/i.exec(String(v ?? "").trim());
    if (u && +u[1] >= 1 && +u[1] <= 60) { const p = [metros(u[3].replace(/[.,]$/,"")),metros(u[4].replace(/[.,]$/,""))]; return p[0] > 1e4 && p[0] < 1e6 && p[1] <= 1e7 ? deUTM(+u[1],u[2].toUpperCase() < "N")(p) : null; }
    // S 29 10.2 W 51 52.2: o GPS de mão escreve o lado antes
    const virgula = /^([+-]?\d{1,3},\d{2,})\s*[,;\/|\s]\s*([+-]?\d{1,3},\d{2,})$/.exec(codigo); if (virgula) return parLatLon(virgula[1].replace(",",".")+" "+virgula[2].replace(",",".")); // -29,1701; -51,8703
    const t = codigo.replace(/^[^()]*\(([^()]*)\)$/,"$1").trim().replace(/^([NS])\s*(\d[^A-Z]*?)[\s,;]*([LEOW])\s*(\d[^A-Z]*)$/i,"$2$1 $4$3"), m = /^([+-]?\d+(?:\.\d+)?)\s*[,;\s]\s*([+-]?\d+(?:\.\d+)?)$/.exec(t) || /^([+-]?\d+\.\d+)\s*[\/|]\s*([+-]?\d+\.\d+)$/.exec(t) || /^([^NS]*[NS])[\s,;]+(.*[LEOW])$/i.exec(t);
    if (!m) return null;
    const a = grau(m[1]), b = grau(m[2]);
    return !Number.isFinite(a) || !Number.isFinite(b) ? null : Math.abs(a) > 90 ? [a,b] : [b,a];
  }
  // Vaga é número inteiro (moradores por casa não: 2.345 pode ser uma estimativa): "1.200" e "1,200" são mil e duzentos, "150,0" é 150, "200 pessoas" é 200 e traço é sem informação.
  function gente(v) {
    if (String(v ?? "").length > 200) return v;
    const t = numeroDe(numeroDe(v).replace(/^\s*(?:(?:aprox(?:\.|imad\S*)?|approx(?:\.|imat\S*)?|cerca de|em torno de|por volta de|alrededor de|about|around|circa|ca\.?|environ|etwa|até|hasta|up to|jusqu'à|bis zu|m[aá]x(?:\.|im\S*)?)\s*:?\s*|[~≈±]\s*)(?=\d)/i,"").replace(/[\s(,]*(aprox(\.|imad\S*)?|approx(\.|imat\S*)?)\)?$/i,"").replace(/\s*(pessoas|personas|people|persons|persone|personnes|personen|pax|lugares|vagas|places|plazas|hab\.?|os[oó]b|kişi|orang|người|чел(овек|\.)?|осіб|名|人|명|نفر|شخص)$/iu,""));
    return /^\d{1,3}([.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g,"") : /^\d+[.,]0+$/.test(t) ? t.replace(/[.,].*/,"") : /^\d+$/.test(t) ? t : /^(-+|–|—|n\/?a|n\/?d|s\/?i)$/i.test(t) ? "" : v;
  }
  // "Longitude (W)" ou "LATITUDE S" com números sem sinal: o lado está no título. Em alemão, O é leste (Ost).
  function viraPeloTitulo(titulo, valores) {
    valores = valores.filter(v => Number.isFinite(grau(v))); // "N/A" não diz o lado
    const l = /[\s(\[_°-]([NSEWLO]|north|south|east|west|norte|sul|sur|sud|leste|este|oeste|ouest|ovest)[)\]]?\s*$/i.exec(String(titulo ?? ""))?.[1].toLowerCase();
    return /^(s|w|o|south|west|sul|sur|sud|oeste|ouest|ovest)$/.test(l || "") && !(l === "o" && /^\s*(geogr\S*\s+)?l(ä|ae|a)n/i.test(titulo)) && !valores.some(v => grau(v) < 0) && !valores.some(v => /[a-z]\s*$|^\s*[a-z]/i.test(numeroDe(v)));
  }
  function deLinhas(cabeca, linhas, caixa) {
    let cab = cabeca.map(coluna); const [tla,tlo] = colunasLatLon(cab);
    if (tla >= 0 && tlo >= 0) { // só mexe em graus: em metros o número é grande
      const vira = [tla,tlo].filter(i => viraPeloTitulo(cabeca[i],linhas.map(l => l[i]))); if (vira.length) linhas = linhas.map(l => { const n = l.slice(); for (const i of vira) { const g = grau(n[i]); if (g > 0 && g <= 180) n[i] = String(-g); } return n; });
    }
    if (!temCoordenada(cab)) [cab,linhas] = juntaGMS(cab,linhas,caixa);
    const [la,lo] = colunasLatLon(cab), wk = colunaWKT(cab), par = la < 0 || lo < 0 ? colunaPar(cab) : -1, perto = caixa && [(caixa[0]+caixa[2])/2,(caixa[1]+caixa[3])/2]; let curto = ""; // só reclama do link curto depois de procurar a posição em todo lugar
    if (par >= 0 && linhas.some(l => E_LINK.test(l[par]))) { // coluna "Localização" com o link do mapa
      const antes = linhas; linhas = linhas.map(l => { if (!E_LINK.test(l[par])) return l; const n = l.slice(), p = pontoEscrito(l[par].trim()); n[par] = p ? p[1].toFixed(7)+", "+p[0].toFixed(7) : ""; return n; });
      if (!linhas.some(l => parLatLon(l[par],perto)) && antes.some(l => DE_MAPA.test(l[par]))) curto = LINKS_NESTE;
    }
    if (!caixa && par >= 0 && linhas.some(l => String(l[par] ?? "").includes("+") && !parLatLon(l[par]) && plusCurto(l[par]))) curto = "Os códigos do Google (Plus Code) da planilha são curtos. Marque primeiro a área de interesse: com ela, a página sabe de que cidade são.";
    if (wk >= 0 && linhas.some(l => deWKT(l[wk]))) {
      const saida = []; let semCoordenada = 0;
      for (const l of linhas) {
        const lugar = par >= 0 ? parLatLon(l[par],perto) : [grau(l[lo]),grau(l[la])], // item sem desenho, mas com latitude e longitude
          geometry = deWKT(l[wk]) || (lugar?.every(Number.isFinite) && lugar.some(Boolean) ? {type:"Point",coordinates:lugar} : null), props = {};
        if (!geometry) { semCoordenada++; continue; }
        cab.forEach((c,i) => { const v = i === wk || !c ? "" : (l[i] ?? "").trim(); if (v !== "") props[c] = v; });
        for (const c in CSV_CAMPOS) if (c in props) props[CSV_CAMPOS[c]] ??= props[c];
        for (const c of ["capacidade","ocupacao"]) if (c in props && (props[c] = gente(props[c])) === "") delete props[c];
        saida.push({type:"Feature",properties:props,geometry});
      }
      return {data:{type:"FeatureCollection",features:saida,desenhos:true},semCoordenada};
    }
    // 0;0 numa planilha em metros é falta de coordenada: decide a unidade o que a maioria das linhas traz
    const conta = f => linhas.filter(f).length, graus = la < 0 || lo < 0 ? 0 : conta(l => Math.abs(grau(l[la])) <= 180 && Math.abs(grau(l[lo])) <= 180),
      zeros = graus && conta(l => grau(l[la]) === 0 && grau(l[lo]) === 0), emMetros = graus && conta(l => Math.abs(metros(l[la])) > 1000 && Math.abs(metros(l[lo])) > 1000),
      emGraus = graus > 0 && graus-zeros >= emMetros, xy = emGraus || linhas.some(l => parLatLon(l[par],perto)) ? null : leitorXY(cab,linhas,caixa);
    // -29,4669 vira -294669 ou -29.466.900 quando o Excel toma o ponto por separador de milhar
    if (!emGraus && !xy && la >= 0 && lo >= 0 && linhas.some(l => [l[la],l[lo]].every(v => /^-?(\d{4,}|\d{1,3}(\.\d{3}){2,})$/.test(String(v ?? "").trim())))) throw Error("As coordenadas da planilha perderam a vírgula: -29,4669 virou -294669. Formate as colunas latitude e longitude como texto, cole os valores de novo e envie outra vez.");
    if (par >= 0 && !xy && !linhas.some(l => parLatLon(l[par],perto))) { const [y] = porConteudo([[cab,...linhas]]); if (y) return deLinhas(y[0],y.slice(1),caixa); } // "Localização" é o endereço, e o link está noutra coluna
    if (curto && !xy) throw Error(curto);
    if ((la < 0 || lo < 0) && !xy && !linhas.some(l => parLatLon(l[par],perto))) throw Error(linhas.some(l => l.some(v => TRES_PALAVRAS.test(v))) ? SEM_POSICAO : SEM_LATLON);
    const saida = []; let semCoordenada = 0;
    for (const l of linhas) {
      const p = xy ? xy.le(l) : par >= 0 ? parLatLon(l[par],perto) : [grau(l[lo]),grau(l[la])];
      if (!p?.every(Number.isFinite)) { semCoordenada++; continue; }
      const props = {};
      cab.forEach((c,i) => { if ((xy ? xy.colunas.includes(i) : i === la || i === lo || i === par) || !c) return; const campo = Object.hasOwn(CSV_CAMPOS,c) ? CSV_CAMPOS[c] : c, bruto = (l[i] ?? "").trim(), v = campo === "capacidade" || campo === "ocupacao" ? gente(bruto) : bruto; if (v !== "") props[campo] = v; });
      saida.push({type:"Feature",properties:props,geometry:{type:"Point",coordinates:p}});
    }
    return {data:{type:"FeatureCollection",features:saida},semCoordenada,...(xy?.utm ? {utm:xy.utm} : {}),...(xy?.nacional ? {nacional:xy.nacional} : {})};
  }
  // Lista dos portais de dados abertos (CKAN, Socrata, Opendatasoft): JSON que é tabela, e não mapa. Vira cabeçalho e linhas.
  const GEOJSON = /^(Feature|FeatureCollection|Topology|GeometryCollection|(Multi)?(Point|LineString|Polygon))$/;
  function listaJSON(j) {
    // o mapa inteiro dentro da resposta de um serviço, ou uma lista de mapas
    const mapas = Array.isArray(j) ? j : [j?.data,j?.result,j?.geojson,j?.response].filter(v => v?.type === "FeatureCollection");
    if (!GEOJSON.test(j?.type) && mapas.length && mapas.every(v => v?.type === "FeatureCollection" && Array.isArray(v.features))) return {mapa:mapas.length === 1 ? mapas[0] : {type:"FeatureCollection",features:mapas.flatMap(v => v.features)}};
    if (!j || typeof j !== "object" || !Array.isArray(j) && (GEOJSON.test(j.type) || j.features || j.elements)) return null;
    const itens = v => Array.isArray(v) && v.length > 0 && v.every(x => x && typeof x === "object" && !Array.isArray(x));
    let lista = [j,j.records,j.results,j.data,j.items,j.rows,j.value,j.result?.records,j.result?.results,j.result].find(itens);
    if (!lista && !Array.isArray(j)) { // lista com outro nome ({"abrigos":[...]}) ou itens guardados pelo código ({"id1":{...},"id2":{...}})
      const temLugar = x => Object.values({x,...x}).some(o => o && typeof o === "object" && !Array.isArray(o) && (o.coordinates || o.type === "Feature" || temCoordenada(Object.keys(o).map(coluna)))), serve = v => itens(v) && v.slice(0,50).some(temLugar), grupos = [j,...Object.values(j)].filter(v => v && typeof v === "object");
      lista = grupos.find(serve) || grupos.filter(v => !Array.isArray(v)).map(v => Object.values(v)).find(serve);
    }
    if (!lista) return null;
    if (lista.every(x => GEOJSON.test(x.type) && (x.type === "Feature" || x.coordinates))) return {mapa:{type:"FeatureCollection",features:lista.map(x => x.type === "Feature" ? x : {type:"Feature",properties:{},geometry:x})}};
    const cab = new Map(), linhas = lista.map(x => {
      const l = [], poe = (k,v) => { if (!cab.has(k)) cab.set(k,cab.size); l[cab.get(k)] ??= String(v); };
      (function abre(o) {
        for (const [k,v] of Object.entries(o)) {
          if (v == null) continue;
          if (typeof v !== "object") poe(k,v);
          else if (Array.isArray(v)) { if (/^geo_?point/i.test(k) && v.length === 2) poe(k,v.join(", ")); }
          else if (v.type === "Feature" ? v.geometry : v.coordinates) poe("geometry",JSON.stringify(v));
          else if ((v.latitude ?? v.lat) != null && (v.longitude ?? v.lon ?? v.lng) != null) { poe("latitude",v.latitude ?? v.lat); poe("longitude",v.longitude ?? v.lon ?? v.lng); }
          else if (/^(fields|attributes|properties)$/.test(k)) abre(v);
        }
      })(x);
      return l;
    }), nomes = [...cab.keys()];
    if (!temCoordenada(nomes.map(coluna))) throw Error("O arquivo é uma lista de dados sem coordenadas. Cada item precisa de latitude e longitude.");
    return {nomes,linhas:linhas.map(l => nomes.map((_,i) => l[i] ?? ""))};
  }
  // Conteúdo de um ZIP comum (KMZ ou GeoJSON compactado), com limite do tamanho descompactado.
  const ZIP_RUIM = () => Error("O arquivo compactado está incompleto ou usa um formato que a página não lê. Gere um ZIP ou KMZ comum."),
    ZIP_GRANDE = "O conteúdo descompactado do ZIP excede 128 MiB. Divida os dados em setores ou importe GeoJSON menor.";
  function indiceZip(bytes) {
    const v = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), itens = []; let fim = -1;
    for (let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--) if (v.getUint32(p,true) === 0x06054b50) { fim = p; break; }
    if (fim < 0) throw ZIP_RUIM();
    let at = v.getUint32(fim+16,true);
    for (let i=0,n=v.getUint16(fim+10,true);i<n;i++) {
      if (v.getUint32(at,true) !== 0x02014b50) throw ZIP_RUIM();
      const nl = v.getUint16(at+28,true), local = v.getUint32(at+42,true), nome = new TextDecoder().decode(bytes.subarray(at+46,at+46+nl)), de = at;
      at += 46+nl+v.getUint16(at+30,true)+v.getUint16(at+32,true);
      if (nome.includes("__MACOSX") || nome.endsWith("/")) continue;
      itens.push({nome,sinais:v.getUint16(de+8,true),metodo:v.getUint16(de+10,true),comp:v.getUint32(de+20,true),tam:v.getUint32(de+24,true),local,
        ini:local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true),registro:bytes.subarray(de,at)});
    }
    return itens;
  }
  // Descompacta um item. Com "basta", para depois dos primeiros bytes (cabeçalho do .shp).
  async function itemZip(bytes, item, limite, basta = Infinity) {
    if (item.sinais & 1) throw Error("O arquivo compactado tem senha. Gere outro sem senha.");
    if (![0,8,"gzip"].includes(item.metodo)) throw ZIP_RUIM();
    const bruto = bytes.subarray(item.ini,item.ini+item.comp), partes = []; let total = 0;
    if (bruto.length !== item.comp) throw ZIP_RUIM();
    const leitor = (item.metodo ? new Blob([bruto]).stream().pipeThrough(new DecompressionStream(item.metodo === 8 ? "deflate-raw" : "gzip")) : new Blob([bruto]).stream()).getReader();
    while (total < basta) {
      const {done,value} = await leitor.read().catch(() => { throw ZIP_RUIM(); }); if (done) break; // cortado no meio
      if ((total += value.length) > limite) { await leitor.cancel(); throw Error(ZIP_GRANDE); }
      partes.push(value);
    }
    if (total >= basta) await leitor.cancel();
    return new Uint8Array(await new Blob(partes).arrayBuffer());
  }
  // Relevo como os portais entregam: GeoTIFF, SRTM (.hgt) e grade de texto (.asc, .xyz, .grd), soltos, em .gz ou em ZIP (mesmo ZIP dentro de ZIP).
  // Devolve os GeoTIFF que tocam a caixa, um por quadro, ou lista vazia se não for relevo. escreve(grade) grava em GeoTIFF;
  // quadro(arquivo) devolve a caixa dele em graus, ou null se não der para saber.
  const RELEVO_MAX = 4*ZIP_MAX, FORA_DA_COTA = /(?:^|[^a-z])(?:stk|msk|mask|edm|wbm|hem|flm|fil|num|sou)(?:[^a-z]|$)/i, // máscaras que vêm ao lado das cotas
    GRADE_TEXTO = /\.(asc|xyz|grd|txt|csv)$/i, GRADE_BINARIA = /\.(bil|bsq|bip|flt|dem|dt[012]|img|dat|sdat|envi)$/i, CABECA_AO_LADO = /\.(hdr|sgrd)$/i, QUADROS_MAX = 64;
  const arquivosDeRelevo = (files, opcoes) => leRelevo(files,opcoes).catch(e => { throw semTecnico(e); });
  async function leRelevo(files, {escreve, quadro = null, caixa = null, area = null}) {
    const abre = (b,item) => itemZip(b,item,RELEVO_MAX).catch(e => { throw e.message === ZIP_GRANDE ? Error("O relevo descompactado passa de 512 MB. No QGIS, recorte a sua região e envie o arquivo menor.") : e; }),
      base = n => n.replace(/^.*\//,""), tronco = n => base(n).replace(/\.[^.]+$/,"").toLowerCase(), prjs = new Map(), hdrs = new Map(), itens = [],
      tipoDe = n => /\.hgt$/i.test(n) ? "hgt" : GRADE_BINARIA.test(n) || !/\./.test(base(n)) ? "bin" : GRADE_TEXTO.test(n) ? "txt" : "tif";
    // cada item: {nome, bytes()}; os bytes só saem do ZIP quando o quadro é lido
    const entra = async (nome, bytes, fundo = 0) => {
      const [a,b] = bytes, tiff = a === 0x49 && b === 0x49 || a === 0x4d && b === 0x4d;
      if (tiff) itens.push({nome,tipo:"tif",le:async () => bytes});
      else if (a === 0x1f && b === 0x8b) await entra(nome.replace(/\.gz$/i,""),await abre(bytes,{sinais:0,metodo:"gzip",ini:0,comp:bytes.length}),fundo);
      else if (eBzip2(bytes)) await entra(nome.replace(/\.t?bz2?$/i,""),deBzip2(bytes,RELEVO_MAX),fundo);
      else if (eTar(bytes)) { zipado.push(nome); await entra(nome,deTar(bytes),fundo); } // o OpenTopography entrega .tar.gz
      else if (a === 0x50 && b === 0x4b) {
        if (fundo > 1) return;
        const lista = indiceZip(bytes); for (const i of lista) {
          if (/\.zip$/i.test(i.nome)) await entra(i.nome,await abre(bytes,i),fundo+1);
          else if (/\.prj$/i.test(i.nome) || CABECA_AO_LADO.test(i.nome)) (CABECA_AO_LADO.test(i.nome) ? hdrs : prjs).set(tronco(i.nome),wkt1(textoDe(await itemZip(bytes,i,65536))));
          else if (/\.(tiff?|hgt)$/i.test(i.nome) || GRADE_BINARIA.test(i.nome) || dupla(i.nome,lista.map(x => x.nome)) || GRADE_TEXTO.test(i.nome) && !/meta|readme|leia|licen/i.test(i.nome)) itens.push({nome:i.nome,tipo:tipoDe(i.nome),le:() => abre(bytes,i),
            comeco:() => itemZip(bytes,i,RELEVO_MAX,600).catch(() => new Uint8Array(0))});
        }
      } else if (/\.prj$/i.test(nome) || CABECA_AO_LADO.test(nome)) (CABECA_AO_LADO.test(nome) ? hdrs : prjs).set(tronco(nome),wkt1(textoDe(bytes)));
      else if (tipoDe(nome) !== "tif") itens.push({nome,tipo:tipoDe(nome),le:async () => bytes});
    };
    const zipado = [], dupla = (n,todos) => !/\./.test(base(n)) && todos.some(h => CABECA_AO_LADO.test(h) && tronco(h) === tronco(n)); // o ENVI grava as alturas num arquivo sem extensão
    for (const f of files) {
      if (/^\d\d[NS]\d{3}(?!ZN)[A-Z]{2}[^a-z]/i.test(base(f.name))) throw Error("Este arquivo do TOPODATA não é de altitude. O de altitude tem ZN no nome, como 29S525ZN.");
      const [a,b] = new Uint8Array(await f.slice(0,2).arrayBuffer());
      if (a === 0x50 && b === 0x4b) zipado.push(f);
      // GeoTIFF solto fica no disco: a página lê só o recorte
      if (a === 0x49 && b === 0x49 || a === 0x4d && b === 0x4d) itens.push({nome:f.name,tipo:"tif",arquivo:f});
      else if (GRADE_BINARIA.test(f.name) && f.size > RELEVO_MAX) throw Error("O relevo passa de 512 MB. No QGIS, recorte a sua região e envie o arquivo menor.");
      else if (a === 0x50 && b === 0x4b || a === 0x1f && b === 0x8b || a === 0x42 && b === 0x5a || /\.(hgt|prj|tar)$/i.test(f.name) || CABECA_AO_LADO.test(f.name) || GRADE_BINARIA.test(f.name) || dupla(f.name,files.map(x => x.name)) || GRADE_TEXTO.test(f.name)) await entra(f.name,new Uint8Array(await f.arrayBuffer()));
    }
    let usa = itens; if (usa.some(i => !FORA_DA_COTA.test(base(i.nome)))) usa = usa.filter(i => !FORA_DA_COTA.test(base(i.nome)));
    // .dat e .img servem para muita coisa: sem cabeçalho ao lado e sem a marca do ERDAS, saem se houver outro relevo
    const solto = new Set(); for (const i of usa) {
      if (i.tipo !== "bin" || !/\.(dat|img|envi)$/i.test(i.nome) || hdrs.has(tronco(i.nome)) || hdrs.has(base(i.nome).toLowerCase())) continue;
      const c = String.fromCharCode(...(await (i.comeco || i.le)()).subarray(0,4)); if (/^(II|MM)/.test(c)) i.tipo = "tif"; else if (c !== "EHFA") solto.add(i); // há GeoTIFF com essas terminações
    }
    if (solto.size < usa.length) usa = usa.filter(i => !solto.has(i));
    // .txt e .csv ao lado do relevo costumam ser a descrição; e o mesmo quadro em dois formatos entra uma vez só
    const certo = i => i.tipo !== "txt" || /\.(asc|xyz|grd)$/i.test(i.nome), binarios = new Set(usa.filter(i => i.tipo !== "txt").map(i => tronco(i.nome)));
    if (usa.some(certo)) usa = usa.filter(i => certo(i) && !(i.tipo === "txt" && binarios.has(tronco(i.nome))));
    if (!usa.length) { if (zipado.length) throw Error("O ZIP não tem um relevo que a página leia. Ele precisa trazer um GeoTIFF (.tif), um SRTM (.hgt), um DTED (.dt2), um ERDAS (.img) ou uma grade (.asc, .xyz, .grd, .bil ou .flt)."); if (hdrs.size) throw Error(SO_HDR); return []; }
    if (usa.length > 1 && !caixa) throw Error(`${zipado.length === 1 && files.length === 1 ? "O ZIP tem" : "São"} ${usa.length} quadros de relevo. Marque primeiro a área de interesse: com ela, a página escolhe os quadros certos.`);
    const toca = (q,c) => q[0] < c[2] && q[2] > c[0] && q[1] < c[3] && q[3] > c[1], achadas = new Map(); let saida = [], semPrj = false, cobre = false;
    const daBinaria = async (i,nome) => gradeBinaria(await i.le(),nome,hdrs.get(tronco(nome)) ?? hdrs.get(nome.toLowerCase()) ?? (hdrs.size === 1 && usa.length === 1 ? [...hdrs.values()][0] : null));
    for (const i of usa) {
      const nome = base(i.nome); let f = i.arquivo, q = null, adivinhada = null;
      if (i.tipo === "hgt") { const c = cantoHGT(nome); if (c) q = [c[0],c[1],c[0]+1,c[1]+1]; if (usa.length > 1 && q && !toca(q,caixa)) continue; f = new File([deHGT(await i.le(),nome,caixa,escreve)],nome); }
      else if (i.tipo === "txt" || i.tipo === "bin") {
        const pronta = i.tipo === "bin" && !(usa.length > 1 && i.comeco && prjs.has(tronco(nome))) ? await daBinaria(i,nome) : null, prj = prjs.get(tronco(nome)) ?? (pronta?.prj || (prjs.size === 1 ? [...prjs.values()][0] : null)), ref = prj == null ? null : dePRJ(prj,true), pes = prj == null ? 1 : unidadeVertical(prj), dita = /\bVERT(?:_CS|CS|CRS)\s*\[/i.test(prj || "");
        if (prj == null && pronta?.prj === false) throw Error(RELEVO_SEM_PROJECAO);
        // num ZIP com o país inteiro, o cabeçalho já diz se o quadro interessa
        if (usa.length > 1 && i.comeco && ref != null) { const c = cabecaESRI(new TextDecoder().decode(await i.comeco())); if (c && !toca(ref ? envolve(c,projeta(ref).volta) : c,caixa)) continue; }
        const g = pronta || (i.tipo === "bin" ? await daBinaria(i,nome) : gradeDeTexto(await i.le()));
        if (!g) { if (usa.length === 1) throw Error("O arquivo de texto não é uma grade de relevo. Envie .asc (ESRI ou QGIS), .grd do Surfer ou .xyz com x, y e altitude em grade regular."); continue; }
        const graus = g.bbox[0] >= -180.01 && g.bbox[2] <= 360.01 && g.bbox[1] >= -90.01 && g.bbox[3] <= 90.01;
        let d = ref ?? (graus ? "" : null);
        if (d == null) {
          if (!area) throw Error("Este relevo está em metros e veio sem o arquivo .prj, que diz a referência. Marque primeiro a área de interesse, ou envie o .prj junto.");
          d = referenciaPelaArea(g.bbox,area); if (!d) { semPrj = true; continue; } adivinhada = d;
        }
        if (!d && !graus) throw Error("O .prj deste relevo diz que ele está em graus, mas as coordenadas estão em metros. Confira se o .prj é deste arquivo.");
        if (!d && g.bbox[0] >= 180) { g.bbox[0] -= 360; g.bbox[2] -= 360; }
        q = d ? envolve(g.bbox,projeta(d).volta) : g.bbox; if (usa.length > 1 && !toca(q,caixa)) continue;
        const corte = caixa ? recortaGrade(g,d ? envolve(caixa,projeta(d).ida) : caixa) : g;
        if (corte.le) corte.values = corte.width*corte.height > 1.6e7 ? [] : corte.le(0,0,corte.width,corte.height);
        if (corte.width*corte.height > 1.6e7) throw Error("O relevo tem células demais para o navegador. No QGIS, recorte a sua região e envie o arquivo menor.");
        if (pes !== 1) corte.values = corte.values.map(v => v*pes);
        f = new File([escreve({...corte,...(d ? {definicao:d} : {})})],nome); f.emPes = pes !== 1; f.cotaDita = dita;
      } else { f ||= new File([await i.le()],nome); if (usa.length > 1) { q = quadro && await quadro(f); if (!q || !toca(q,caixa)) continue; } }
      if (area && q && toca(q,area)) cobre = true;
      saida.push(f); if (adivinhada) achadas.set(f,adivinhada);
      if (saida.length > QUADROS_MAX) throw Error(`Mais de ${QUADROS_MAX} quadros de relevo tocam a área. Marque uma área menor, ou junte os quadros no QGIS (Raster, Miscelânea, Mosaico) e envie um arquivo só.`);
    }
    // sem .prj, os quadros são do mesmo levantamento: vale a referência da maioria; se empatar, não há como saber
    const votos = {}; for (const d of achadas.values()) votos[d] = (votos[d] || 0)+1;
    const [um,dois] = Object.entries(votos).sort((a,b) => b[1]-a[1]);
    if (dois) { semPrj = true; saida = saida.filter(f => !achadas.has(f) || um[1] > dois[1] && achadas.get(f) === um[0]); }
    if (!saida.length) throw Error(semPrj ? "Este relevo está em metros e, em nenhuma referência conhecida, cai na área marcada. Confira a área, ou envie junto o arquivo .prj." : `Nenhum dos ${usa.length} quadros de relevo cobre a área marcada.`);
    if (usa.length > 1 && area && !cobre) throw Error(`Nenhum dos ${usa.length} quadros de relevo cobre a área marcada.`);
    return saida;
  }
  // Só a parte da grade em volta da caixa (nas unidades dela), com 3 células de sobra; a grade inteira se não se tocam.
  function recortaGrade(g, c) {
    const [w,s,e,n] = g.bbox, dx = (e-w)/g.width, dy = (n-s)/g.height, c0 = Math.max(0,Math.floor((c[0]-w)/dx)-3), r0 = Math.max(0,Math.floor((n-c[3])/dy)-3), c1 = Math.min(g.width,Math.ceil((c[2]-w)/dx)+3), r1 = Math.min(g.height,Math.ceil((n-c[1])/dy)+3), W = c1-c0, H = r1-r0;
    if (W < 2 || H < 2 || W === g.width && H === g.height) return g;
    if (g.le && W*H > 1.6e7) return {width:W,height:H,values:[]}; // grande demais: quem chamou recusa
    const values = g.le ? g.le(c0,r0,W,H) : new Float32Array(W*H); if (!g.le) for (let r=0;r<H;r++) values.set(g.values.subarray((r+r0)*g.width+c0,(r+r0)*g.width+c1),r*W);
    return {width:W,height:H,values,bbox:[w+c0*dx,n-r1*dy,w+c1*dx,n-r0*dy]};
  }
  // Relevo em binário: .bil, .bsq, .flt e .dem com o .hdr ao lado (ESRI e USGS) e DTED (.dt0 a .dt2). Devolve o tamanho, a caixa e
  // le(coluna, linha, largura, altura), que só converte o recorte pedido.
  const RELEVO_SEM_PROJECAO = "A página não converte a referência de coordenadas deste relevo. No QGIS, use Raster, Projeções, Reprojetar, escolha EPSG:4326 e envie o arquivo novo.",
    VARIAS_BANDAS = "Este relevo tem várias bandas. No QGIS, exporte só a banda das alturas em GeoTIFF e envie o arquivo novo.",
    SO_HDR = "Este relevo é formado por dois ou mais arquivos: o das alturas (.bil, .flt, .sdat, .dat ou .img) e o cabeçalho (.hdr ou .sgrd). Na janela de escolher arquivo, selecione juntos os dois (e o .prj, se houver), ou envie um ZIP com eles.";
  function gradeBinaria(b, nome, hdr) {
    const v = new DataView(b.buffer,b.byteOffset,b.byteLength), CORTADO = () => Error("O arquivo de relevo está incompleto: faltam cotas no fim. Baixe de novo e envie outra vez."), CABECA = () => Error("O cabeçalho da grade de relevo está incompleto. Exporte de novo e envie outra vez."),
      fim = (width,height,bbox,cota) => { if (!(width > 1 && height > 1 && Number.isInteger(width) && Number.isInteger(height)) || !bbox.every(Number.isFinite) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) throw CABECA();
        return {width,height,bbox,le:(c0,r0,W,H) => { const s = new Float32Array(W*H); for (let r=0;r<H;r++) for (let c=0;c<W;c++) s[r*W+c] = cota(c+c0,r+r0); return s; }}; };
    if (/\.dt[012]$/i.test(nome)) {
      const t = new TextDecoder("latin1").decode(b.subarray(0,80)), graus = (s,k) => { const m = new RegExp(`^(\\d{${k}})(\\d\\d)(\\d\\d)([NSEW])$`).exec(s); return m ? (/[SW]/.test(m[4]) ? -1 : 1)*(+m[1]+m[2]/60+m[3]/3600) : NaN; };
      if (!t.startsWith("UHL1")) throw CABECA();
      const w = graus(t.slice(4,12),3), s = graus(t.slice(12,20).replace(/^0(?=\d{6}[NS])/,""),2), dx = t.slice(20,24)/36000, dy = t.slice(24,28)/36000, nc = +t.slice(47,51), nl = +t.slice(51,55), passo = 12+2*nl;
      if (b.length < 3428+passo*nc) throw CORTADO();
      // uma coluna por registro, do sul para o norte; o sinal fica no primeiro bit
      return fim(nc,nl,[w-dx/2,s-dy/2,w+(nc-.5)*dx,s+(nl-.5)*dy],(c,r) => { const x = v.getUint16(3428+c*passo+8+2*(nl-1-r)), z = x & 32768 ? -(x & 32767) : x; return z === -32767 ? NaN : z; });
    }
    if (/^EHFA_HEADER_TAG/.test(String.fromCharCode(...b.subarray(0,15)))) try { return gradeHFA(b,fim); } catch (e) { throw e instanceof RangeError ? CORTADO() : e; }
    if (hdr == null) throw Error(SO_HDR);
    const h = /^\uFEFF?ENVI\b/.test(hdr) ? cabecaENVI(hdr) : /^\s*CELLCOUNT_X\s*=/m.test(hdr) ? cabecaSAGA(hdr) : null;
    if (h) {
      const {nc,nl,w,s,dx,dy,ini,vazio,fator = 1} = h, B = +(/\d+$/.exec(h.le || "")?.[0] || 0)/8; if (!B || !(nc > 1 && nl > 1 && ini >= 0)) throw CABECA(); if (b.length < ini+nc*nl*B) throw CORTADO();
      const cota = v["get"+h.le].bind(v), falta = vazio.concat(vazio.map(Math.fround)), real = /^F/.test(h.le);
      return Object.assign(fim(nc,nl,[w,s,w+nc*dx,s+nl*dy],(c,r) => { const z = cota(ini+((h.sobe ? nl-1-r : r)*nc+c)*B,h.pouco); return falta.includes(z) || real && z < -1e30 ? NaN : z*fator; }),{prj:h.prj});
    }
    const q = {}; for (const m of hdr.matchAll(/^[ \t]*([a-z_]+)[ \t]+(\S+)/gim)) q[m[1].toLowerCase()] = m[2];
    const n = k => k in q ? Number(q[k]) : undefined, nc = n("ncols"), nl = n("nrows"), flt = /\.flt$/i.test(nome), bits = n("nbits") ?? (flt ? 32 : 16), real = flt || /float/i.test(q.pixeltype || ""), semSinal = /^unsigned/i.test(q.pixeltype || "") || bits === 8 && !/^signed/i.test(q.pixeltype || ""), pouco = !/^m/i.test(q.byteorder || "L");
    if ((n("nbands") ?? 1) !== 1) throw Error(VARIAS_BANDAS);
    const le = {"32r":"Float32","64r":"Float64","8s":"Int8","8u":"Uint8","16s":"Int16","16u":"Uint16","32s":"Int32","32u":"Uint32"}[bits+(real ? "r" : semSinal ? "u" : "s")]; if (!le || !(nc > 1 && nl > 1)) throw CABECA();
    const linha = n("totalrowbytes") ?? n("bandrowbytes") ?? nc*bits/8, ini = n("skipbytes") ?? 0, vazio = n("nodata") ?? n("nodata_value") ?? -9999, dx = n("xdim") ?? n("cellsize"), dy = n("ydim") ?? n("cellsize"),
      w = q.ulxmap ? n("ulxmap")-dx/2 : n("xllcorner") ?? n("xllcenter")-dx/2, s = q.ulymap ? n("ulymap")+dy/2-nl*dy : n("yllcorner") ?? n("yllcenter")-dy/2;
    if (b.length < ini+linha*(nl-1)+nc*bits/8) throw CORTADO();
    const cota = v["get"+le].bind(v), B = bits/8, falta = real ? Math.fround(vazio) : vazio;
    return fim(nc,nl,[w,s,w+nc*dx,s+nl*dy],(c,r) => { const z = cota(ini+r*linha+c*B,pouco); return z === falta || z === vazio || real && z < -1e30 ? NaN : z; });
  }
  // Cabeçalho do SAGA (.sgrd, ao lado do .sdat): NOME = valor. A posição é o centro da célula do canto de baixo.
  function cabecaSAGA(t) {
    const q = {}; for (const m of t.matchAll(/^[ \t]*([A-Z_]+)[ \t]*=[ \t]*(.*?)[ \t]*$/gm)) q[m[1]] = m[2];
    const lado = +q.CELLSIZE, fator = +(q.Z_FACTOR || 1);
    return {nc:+q.CELLCOUNT_X,nl:+q.CELLCOUNT_Y,w:q.POSITION_XMIN-lado/2,s:q.POSITION_YMIN-lado/2,dx:lado,dy:lado,ini:+(q.DATAFILE_OFFSET || 0),pouco:!/^true$/i.test(q.BYTEORDER_BIG || ""),sobe:!/^true$/i.test(q.TOPTOBOTTOM || ""),vazio:[+(q.NODATA_VALUE ?? "").split(";")[0]].filter(() => q.NODATA_VALUE),fator:fator || 1,
      le:{BIT:"",BYTE_UNSIGNED:"Uint8",BYTE:"Int8",SHORTINT_UNSIGNED:"Uint16",SHORTINT:"Int16",INTEGER_UNSIGNED:"Uint32",INTEGER:"Int32",FLOAT:"Float32",DOUBLE:"Float64"}[(q.DATAFORMAT || "").toUpperCase()]};
  }
  // prj sai null se o arquivo não diz a referência, e false se ele diz uma que a página não lê.
  // Cabeçalho do ENVI (.hdr que começa com ENVI). map info: projeção, coluna e linha de referência (1,1 é o canto do primeiro ponto), leste, norte, passos.
  function cabecaENVI(t) {
    const q = {}; for (const m of t.matchAll(/^[ \t]*([a-z][a-z0-9 _]*?)[ \t]*=[ \t]*(\{[^}]*\}|.*)$/gim)) q[m[1].toLowerCase()] = m[2].replace(/^\{\s*|\s*\}$/g,"").trim();
    const nc = +q.samples, nl = +q.lines, m = (q["map info"] || "").split(",").map(x => x.trim()), giro = m.find(x => /^rotation\s*=/i.test(x)), x = {};
    if (+(q.bands || 1) !== 1) throw Error(VARIAS_BANDAS);
    if (m.length < 7 || giro && +giro.split("=")[1]) throw Error("Este relevo do ENVI não diz onde fica no mapa, ou está girado. Abra no QGIS, exporte em GeoTIFF e envie o arquivo novo.");
    const [cx,cy,e,n,dx,dy] = m.slice(1,7).map(Number), un = m.find(y => /^units\s*=/i.test(y))?.split("=")[1].trim() || "", datum = {"WGS-84":["WGS_1984","WGS_1984",6378137,298.257223563],"North America 1983":["North_American_1983","GRS_1980",6378137,298.257222101]}[m.find(y => /^(WGS-84|North America 1983)$/i.test(y)) || ""];
    x.prj = q["coordinate system string"] || null;
    const metro = /survey/i.test(un) ? 1200/3937 : /f(ee|oo)t/i.test(un) ? .3048 : 1;
    if (x.prj || /^arbitrary/i.test(m[0])) ;
    else if (/^geographic/i.test(m[0])) x.prj = datum ? wktDe(datum) : m[7] && !/=/.test(m[7]) ? false : null;
    else x.prj = /^utm$/i.test(m[0]) && datum && +m[7] >= 1 && +m[7] <= 60 && wktDe(datum,["Transverse_Mercator",{Latitude_Of_Origin:0,Central_Meridian:6*m[7]-183,Scale_Factor:.9996,False_Easting:5e5,False_Northing:/^s/i.test(m[8] || "") ? 1e7 : 0}],metro);
    return {...x,nc,nl,w:e-(cx-1)*dx,s:n+(cy-1)*dy-nl*dy,dx,dy,ini:+(q["header offset"] || 0),pouco:q["byte order"] !== "1",vazio:"data ignore value" in q ? [+q["data ignore value"]] : [],
      le:{1:"Uint8",2:"Int16",3:"Int32",4:"Float32",5:"Float64",12:"Uint16",13:"Uint32"}[q["data type"]]};
  }
  // Monta um .prj a partir dos números soltos. O falso leste e o falso norte chegam em metros e o .prj os quer na unidade do mapa.
  function wktDe([datum,elipse,a,rf], proj, metro = 1) {
    const g = `GEOGCS["GCS_${datum}",DATUM["D_${datum}",SPHEROID["${elipse}",${a},${rf}]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]`; if (!proj) return g;
    return `PROJCS["mapa",${g},PROJECTION["${proj[0]}"],`+Object.entries(proj[1]).map(([k,x]) => `PARAMETER["${k}",${/^False/.test(k) ? x/metro : x}]`).join()+`,UNIT["${metro === 1 ? "Meter" : "Foot"}",${metro}]]`;
  }
  // ERDAS Imagine (.img). Uma árvore de nós, cada um com um tipo e um pedaço de dados; a imagem é guardada em blocos, soltos ou compactados.
  function gradeHFA(b, fim) {
    const v = new DataView(b.buffer,b.byteOffset,b.byteLength), u4 = o => v.getUint32(o,true), i4 = o => v.getInt32(o,true), u2 = o => v.getUint16(o,true), f8 = o => v.getFloat64(o,true), latim = new TextDecoder("latin1"),
      CORTADO = () => Error("O arquivo de relevo está incompleto: faltam cotas no fim. Baixe de novo e envie outra vez."), CABECA = () => Error("O cabeçalho da grade de relevo está incompleto. Exporte de novo e envie outra vez.");
    const letras = (o,n) => { if (o+n > b.length) throw new RangeError; return latim.decode(b.subarray(o,o+n)).replace(/\0[\s\S]*$/,""); }, texto = o => ({t:u4(o) ? letras(o+8,u4(o)) : "",fim:o+8+u4(o)}),
      no = o => ({prox:u4(o),filho:u4(o+12),dado:u4(o+16),tam:u4(o+20),nome:letras(o+24,64),tipo:letras(o+88,32)}), filhos = x => { const r = []; for (let o=x.filho;o;) { if (r.length > 9999) throw CABECA(); const y = no(o); r.push(y); o = y.prox; } return r; };
    const camadas = filhos(no(u4(u4(16)+8))).filter(x => x.tipo === "Eimg_Layer"); if (!camadas.length) throw CABECA(); if (camadas.length > 1) throw Error(VARIAS_BANDAS);
    const c = camadas[0], ramos = filhos(c), acha = t => ramos.find(x => x.tipo === t), d = c.dado, W = i4(d), H = i4(d+4), tipo = u2(d+10), LB = i4(d+12), AB = i4(d+16), blocos = acha("Edms_State"), mapa = acha("Eprj_MapInfo");
    const [le,B] = {3:["Uint8",1],4:["Int8",1],5:["Uint16",2],6:["Int16",2],7:["Uint32",4],8:["Int32",4],9:["Float32",4],10:["Float64",8]}[tipo] || []; if (!le || !(W > 1 && H > 1 && LB > 0 && AB > 0 && LB*AB <= 1<<22)) throw CABECA();
    if (!blocos) throw Error("Este relevo do ERDAS guarda as alturas em outro arquivo (.ige), que a página não lê. Abra no QGIS, exporte em GeoTIFF e envie o arquivo novo.");
    if (!mapa) throw Error("Este relevo do ERDAS não diz onde fica no mapa, ou está girado. Abra no QGIS, exporte em GeoTIFF e envie o arquivo novo.");
    let p = texto(mapa.dado).fim; const x0 = f8(p+8), y0 = f8(p+16), dx = f8(p+56), dy = f8(p+64), unidade = texto(p+72).t, prj = projecaoHFA();
    let vazio = NaN; const nulo = acha("Eimg_NonInitializedValue"); if (nulo && u4(nulo.dado)) { const o = nulo.dado+20, g = [,,,"Uint8","Int8","Uint16","Int16","Uint32","Int32","Float32","Float64"][u2(nulo.dado+16)]; if (g) vazio = v["get"+g](o,true); }
    const nx = Math.ceil(W/LB), ny = Math.ceil(H/AB); if (u4(blocos.dado+14) < nx*ny) throw CORTADO();
    const guarda = new Map(), cru = v["get"+le].bind(v);
    // bloco compactado: menor valor, repetições (1 a 4 bytes cada) e valores com poucos bits, somados ao menor
    const abre = (o,tam) => {
      if (o+13 > b.length) throw CORTADO();
      const s = new Float64Array(LB*AB), menor = i4(o), n = i4(o+4), dados = o+i4(o+8), bits = b[o+12], fora = o+tam; if (fora > b.length || ![0,1,2,4,8,16,32].includes(bits)) throw CORTADO();
      const troca = new DataView(new ArrayBuffer(4)), valor = k => {
        if (bits && dados+((k+1)*bits+7>>3) > fora) throw CORTADO();
        const q = bits < 8 ? bits && b[dados+(k*bits>>3)]>>(k*bits&7)&(1<<bits)-1 : bits === 8 ? b[dados+k] : bits === 16 ? v.getUint16(dados+2*k) : v.getUint32(dados+4*k), z = q+menor | 0;
        if (tipo === 9) { troca.setInt32(0,z); return troca.getFloat32(0); } return tipo === 7 ? z>>>0 : tipo === 6 ? z<<16>>16 : tipo === 5 ? z&65535 : tipo === 4 ? z<<24>>24 : tipo === 3 ? z&255 : z; // a soma dá a volta no tamanho do número
      };
      if (n === -1) { for (let k=0;k<s.length;k++) s[k] = valor(k); return s; }
      let at = o+13, k = 0; for (let j=0;j<n && k<s.length;j++) { const y = b[at++], mais = y>>6; let vezes = y&63; for (let q=0;q<mais;q++) vezes = vezes*256+b[at++]; if (at > fora) throw CORTADO(); const z = valor(j); s.fill(z,k,Math.min(s.length,k+vezes)); k += vezes; }
      if (k < s.length) throw CORTADO(); return s;
    };
    const cota = (col,lin) => {
      const k = Math.floor(lin/AB)*nx+Math.floor(col/LB), j = lin%AB*LB+col%LB; let g = guarda.get(k);
      if (g === undefined) { const o = blocos.dado+22+14*k, onde = u4(o+2), tam = u4(o+6); g = !u2(o+10) ? null : u2(o+12) ? abre(onde,tam) : onde+LB*AB*B > b.length ? (() => { throw CORTADO(); })() : onde; if (guarda.size > nx) guarda.clear(); guarda.set(k,g); }
      const z = g === null ? NaN : typeof g === "number" ? cru(g+j*B,true) : g[j]; return z === vazio || z < -1e30 ? NaN : z;
    };
    return Object.assign(fim(W,H,[x0-dx/2,y0+dy/2-H*dy,x0-dx/2+W*dx,y0+dy/2],cota),{prj});
    function projecaoHFA() {
      const pe = acha("Eprj_MapProjection842"), t = pe && /(?:PROJCS|GEOGCS)\s*\[[^\0]*\]/.exec(latim.decode(b.subarray(pe.dado,pe.dado+pe.tam)))?.[0]; if (t) return t;
      const x = acha("Eprj_ProParameters"); if (!x) return null;
      let o = x.dado; const tipo = u2(o), numero = i4(o+2); o = texto(o+6).fim; const nome = texto(o); o = nome.fim; const zona = i4(o), n = u4(o+4), P = Array.from({length:Math.min(n,15)},(_,k) => f8(o+12+8*k)); o += 12+8*n;
      const el = texto(o+8), a = f8(el.fim), r = f8(el.fim+8), dat = filhos(x).find(y => y.tipo === "Eprj_Datum"), nd = dat ? texto(dat.dado).t : el.t, datum = [{"WGS84":"WGS_1984","WGS1984":"WGS_1984","NAD83":"North_American_1983","NAD27":"North_American_1927"}[nd.replace(/[\s_]/g,"").toUpperCase()] || nd.trim().replace(/\W+/g,"_"),el.t.replace(/\W+/g,"_"),a,a === r ? 0 : a/(a-r)],
        g = k => (P[k] || 0)*180/Math.PI, metro = /survey/i.test(unidade) || /^feet$/i.test(unidade) && /^North_American/.test(datum[0]) ? 1200/3937 : /f(ee|oo)t/i.test(unidade) ? .3048 : 1, falso = {False_Easting:P[6] || 0,False_Northing:P[7] || 0};
      if (tipo !== 0) return false; if (numero === 0) return wktDe(datum);
      const proj = {1:["Transverse_Mercator",{Latitude_Of_Origin:0,Central_Meridian:6*zona-183,Scale_Factor:.9996,False_Easting:5e5,False_Northing:P[3] < 0 ? 1e7 : 0}],3:["Albers",{...falso,Central_Meridian:g(4),Standard_Parallel_1:g(2),Standard_Parallel_2:g(3),Latitude_Of_Origin:g(5)}],
        4:["Lambert_Conformal_Conic",{...falso,Central_Meridian:g(4),Standard_Parallel_1:g(2),Standard_Parallel_2:g(3),Latitude_Of_Origin:g(5)}],9:["Transverse_Mercator",{...falso,Central_Meridian:g(4),Scale_Factor:P[2],Latitude_Of_Origin:g(5)}],11:["Lambert_Azimuthal_Equal_Area",{...falso,Central_Meridian:g(4),Latitude_Of_Origin:g(5)}]}[numero];
      if (!proj || numero === 1 && !(zona >= 1 && zona <= 60)) return false; return wktDe(datum,proj,metro);
    }
  }
  // Surfer binário: versão 6 (DSBB) e versão 7 em diante (DSRB). As linhas vêm do sul para o norte.
  function gradeSurfer(b) {
    const v = new DataView(b.buffer,b.byteOffset,b.byteLength), CORTADO = () => Error("O arquivo de relevo está incompleto: faltam cotas no fim. Baixe de novo e envie outra vez."); let nc, nl, x0, y0, dx, dy, vazio = 1.70141e38, ini, passo;
    try {
      if (b[2] === 66) { nc = v.getInt16(4,true); nl = v.getInt16(6,true); const f = i => v.getFloat64(8+8*i,true); x0 = f(0); y0 = f(2); dx = (f(1)-x0)/(nc-1); dy = (f(3)-y0)/(nl-1); ini = 56; passo = 4; }
      else for (let i=0;i+8<=b.length;) {
        const nome = String.fromCharCode(...b.subarray(i,i+4)), tam = v.getInt32(i+4,true), a = i+8; if (tam < 0) throw CORTADO();
        if (nome === "GRID") { nl = v.getInt32(a,true); nc = v.getInt32(a+4,true); const f = k => v.getFloat64(a+8+8*k,true); [x0,y0,dx,dy] = [0,1,2,3].map(f); vazio = f(7); if (f(6)) throw Error("Este relevo do Surfer está girado. Exporte de novo sem rotação e envie outra vez."); }
        if (nome === "DATA") { ini = a; passo = 8; break; }
        i = a+tam;
      }
    } catch (e) { throw e instanceof RangeError ? CORTADO() : e; }
    if (!(nc > 1 && nl > 1 && dx > 0 && dy > 0) || ini === undefined || b.length < ini+nc*nl*passo) throw CORTADO();
    if (nc*nl > 6e7) throw Error("O relevo tem células demais para o navegador. No QGIS, recorte a sua região e envie o arquivo menor.");
    const values = new Float32Array(nc*nl); for (let r=0;r<nl;r++) for (let c=0;c<nc;c++) { const k = ini+((nl-1-r)*nc+c)*passo, z = passo === 4 ? v.getFloat32(k,true) : v.getFloat64(k,true); values[r*nc+c] = z >= vazio*.999 ? NaN : z; }
    return {width:nc,height:nl,values,bbox:[x0-dx/2,y0-dy/2,x0+(nc-.5)*dx,y0+(nl-.5)*dy]};
  }
  // O mapa está em pés e o arquivo não diz a unidade das alturas: compara com o relevo aberto da região (um quadro só).
  // Devolve "pes", "metros" ou null, se a diferença não deixa claro.
  async function unidadePelaRegiao(t, quadro, z = 11) {
    const [w,s,e,n] = t.bbox, lat = (s+n)/2*Math.PI/180, lado = 256*2**z, px = lon => (lon+180)/360*lado, py = l => { const r = l*Math.PI/180; return (1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*lado; },
      X = Math.floor(px((w+e)/2)/256), Y = Math.floor(py(lat*180/Math.PI)/256), d = await quadro(z,X,Y), comPes = [], comMetros = [], P = 60;
    for (let i=0;i<P;i++) for (let j=0;j<P;j++) {
      const c = Math.floor((i+.5)/P*t.width), r = Math.floor((j+.5)/P*t.height), v = t.values[r*t.width+c], x = Math.floor(px(w+(c+.5)/t.width*(e-w)))-X*256, y = Math.floor(py(n-(r+.5)/t.height*(n-s)))-Y*256;
      if (!Number.isFinite(v) || x < 0 || y < 0 || x > 255 || y > 255) continue;
      const k = (y*256+x)*4, g = amostraTerrarium(d[k],d[k+1],d[k+2],d[k+3]); if (!Number.isFinite(g)) continue;
      comPes.push(Math.abs(v*.3048-g)); comMetros.push(Math.abs(v-g));
    }
    if (comPes.length < 20) return null;
    const meio = l => l.sort((a,b) => a-b)[l.length >> 1], a = meio(comPes), b = meio(comMetros);
    return Math.max(a,b) < 4 || Math.min(a,b) > .5*Math.max(a,b) ? null : a < b ? "pes" : "metros";
  }
  function cabecaESRI(t) {
    const c = {}; for (const m of t.matchAll(/^[ \t]*(ncols|nrows|xllcorner|yllcorner|xllcenter|yllcenter|cellsize)[ \t]+([-+.,\deE]+)/gim)) c[m[1].toLowerCase()] = +m[2].replace(",",".");
    const {ncols:w,nrows:h,cellsize:d} = c, x = c.xllcorner ?? c.xllcenter-d/2, y = c.yllcorner ?? c.yllcenter-d/2, q = [x,y,x+w*d,y+h*d]; return q.every(Number.isFinite) ? q : null;
  }
  // Relevo com cantos vazios (convertido de metros, ou recortado no contorno do município): tira linhas e colunas da beirada até
  // não haver vazio nela, sem entrar na área. Buraco no meio continua, e o cálculo avisa.
  function aparaBorda(t, area) {
    const {values:v,width:W,height:H,bbox:[w,s,e,n]} = t, dx = (e-w)/W, dy = (n-s)/H, vazio = (r,c) => !Number.isFinite(v[r*W+c]);
    let [c0,r0,c1,r1] = [0,0,W-1,H-1];
    const ate = [Math.floor((area[0]-w)/dx),Math.floor((n-area[3])/dy),Math.ceil((area[2]-w)/dx)-1,Math.ceil((n-area[1])/dy)-1],
      col = c => { let q = 0; for (let r=r0;r<=r1;r++) q += vazio(r,c); return q/(r1-r0+1); }, lin = r => { let q = 0; for (let c=c0;c<=c1;c++) q += vazio(r,c); return q/(c1-c0+1); };
    for (;;) {
      const f = [c0 < ate[0] ? col(c0) : 0,r0 < ate[1] ? lin(r0) : 0,c1 > ate[2] ? col(c1) : 0,r1 > ate[3] ? lin(r1) : 0], m = Math.max(...f), k = f.indexOf(m);
      if (!m) break;
      if (k === 0) c0++; else if (k === 1) r0++; else if (k === 2) c1--; else r1--;
    }
    if (!c0 && !r0 && c1 === W-1 && r1 === H-1) return t;
    const width = c1-c0+1, height = r1-r0+1, values = new Array(width*height);
    for (let r=0;r<height;r++) for (let c=0;c<width;c++) values[r*width+c] = v[(r+r0)*W+c+c0];
    return {...t,values,width,height,bbox:[w+c0*dx,n-(r1+1)*dy,w+(c1+1)*dx,n-r0*dy]};
  }
  // Vários quadros já em graus viram uma grade só, no passo do primeiro. Onde dois se cruzam vale o primeiro com cota.
  function juntaQuadros(gs, alvo) {
    const g0 = gs[0], dx = (g0.bbox[2]-g0.bbox[0])/g0.width, dy = (g0.bbox[3]-g0.bbox[1])/g0.height, u = [0,1,2,3].map(i => Math[i < 2 ? "min" : "max"](...gs.map(g => g.bbox[i]))),
      b = [Math.max(u[0],alvo[0]),Math.max(u[1],alvo[1]),Math.min(u[2],alvo[2]),Math.min(u[3],alvo[3])],
      c0 = Math.ceil((b[0]-g0.bbox[0])/dx-.5-1e-6), r0 = Math.ceil((g0.bbox[3]-b[3])/dy-.5-1e-6), width = Math.floor((b[2]-g0.bbox[0])/dx+.5+1e-6)-c0, height = Math.floor((g0.bbox[3]-b[1])/dy+.5+1e-6)-r0;
    if (width*height > 4e6) throw Error("O recorte excede 4 milhões de células na resolução original. Selecione uma área de interesse menor, ou prepare um GeoTIFF com resolução explicitamente adequada ao estudo. As cotas não foram reduzidas automaticamente.");
    const w = g0.bbox[0]+c0*dx, n = g0.bbox[3]-r0*dy, values = new Array(width*height).fill(NaN);
    // primeiro as cotas de dentro de cada quadro; depois, na emenda, as da célula avançada
    for (const avanco of [false,true]) for (const g of gs) {
      if (avanco && !g.fora) continue;
      const gx = (g.bbox[2]-g.bbox[0])/g.width, gy = (g.bbox[3]-g.bbox[1])/g.height,
        de = Math.max(0,Math.floor((g.bbox[0]-w)/dx)-1), ate = Math.min(width,Math.ceil((g.bbox[2]-w)/dx)+1), cima = Math.max(0,Math.floor((n-g.bbox[3])/dy)-1), baixo = Math.min(height,Math.ceil((n-g.bbox[1])/dy)+1);
      for (let r=cima;r<baixo;r++) for (let c=de;c<ate;c++) {
        const k = r*width+c; if (Number.isFinite(values[k])) continue;
        const x = (w+(c+.5)*dx-g.bbox[0])/gx-.5, y = (g.bbox[3]-n+(r+.5)*dy)/gy-.5; if (x < -.5-1e-6 || y < -.5-1e-6 || x > g.width-.5+1e-6 || y > g.height-.5+1e-6) continue;
        const px = Math.min(g.width-1,Math.max(0,Math.round(x))), py = Math.min(g.height-1,Math.max(0,Math.round(y))); if (!avanco && g.fora?.[py*g.width+px]) continue;
        const a = Math.min(g.width-1,Math.max(0,Math.floor(x))), d = Math.min(g.height-1,Math.max(0,Math.floor(y))), a1 = Math.min(g.width-1,a+1), d1 = Math.min(g.height-1,d+1), s = Math.min(1,Math.max(0,x-a)), t = Math.min(1,Math.max(0,y-d)), G = g.values,
          v = Math.abs(x-px) < 1e-3 && Math.abs(y-py) < 1e-3 ? G[py*g.width+px] : (1-t)*((1-s)*G[d*g.width+a]+s*G[d*g.width+a1])+t*((1-s)*G[d1*g.width+a]+s*G[d1*g.width+a1]);
        values[k] = Number.isFinite(v) ? v : G[py*g.width+px];
      }
    }
    return {values,width,height,bbox:[w,n-height*dy,w+width*dx,n]};
  }
  // SRTM: o nome diz o canto sudoeste do quadro de 1 grau; as cotas são inteiros de 2 bytes, do norte para o sul, com a amostra no canto.
  function cantoHGT(nome) {
    const m = /([NS])(\d{2})([EW])(\d{3})/i.exec(nome);
    return m && [(/w/i.test(m[3]) ? -1 : 1)*m[4],(/s/i.test(m[1]) ? -1 : 1)*m[2]];
  }
  function deHGT(bytes, nome, caixa, escreve) {
    const canto = cantoHGT(nome), total = bytes.length/2, nl = [3601,1201].find(n => total === n*n || total === n*(n+1)/2);
    if (!canto) throw Error("O nome do arquivo .hgt diz onde ele fica, como S30W052.hgt. Volte ao nome original e envie de novo.");
    if (!nl) throw Error("O arquivo .hgt está incompleto. Baixe de novo e envie outra vez.");
    const [w,s] = canto, nc = total/nl, dx = 1/(nc-1), dy = 1/(nl-1), v = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let [c0,r0,c1,r1] = [0,0,nc-1,nl-1];
    if (caixa) {
      const j = [Math.max(0,Math.floor((caixa[0]-w)/dx)-3),Math.max(0,Math.floor((s+1-caixa[3])/dy)-3),Math.min(nc-1,Math.ceil((caixa[2]-w)/dx)+3),Math.min(nl-1,Math.ceil((s+1-caixa[1])/dy)+3)];
      if (j[0] < j[2] && j[1] < j[3]) [c0,r0,c1,r1] = j;
    }
    const width = c1-c0+1, height = r1-r0+1, values = new Float32Array(width*height);
    for (let r=0;r<height;r++) for (let c=0;c<width;c++) { const x = v.getInt16(2*((r+r0)*nc+c+c0),false); values[r*width+c] = x === -32768 ? NaN : x; }
    return escreve({width,height,values,bbox:[w+(c0-.5)*dx,s+1-(r1+.5)*dy,w+(c1+.5)*dx,s+1-(r0-.5)*dy]});
  }
  // Com "cada", um ZIP grande (os mapas de todos os municípios do estado) é lido arquivo por arquivo, sem juntar tudo na memória.
  async function abreZip(bytes, quer, cada = null) {
    try {
      // o .dbf de um Shapefile ou de um MapInfo é lido depois, só com o que cai na área marcada
      const itens = indiceZip(bytes), saida = [], acompanha = itens.some(i => /\.(shp|tab)$/i.test(i.nome)), usa = itens.filter(i => quer.test(i.nome) && !/(^|\/)(eh)?thumbs[^/]*\.db$/i.test(i.nome) && !(acompanha && /\.dbf$/i.test(i.nome))), aosPoucos = cada && usa.length > 1 && usa.every(i => /json$/i.test(i.nome)) && usa.reduce((n,i) => n+i.tam,0) > ZIP_MAX;
      let total = 0;
      for (const item of usa) {
        const b = await itemZip(bytes,item,aosPoucos ? ZIP_MAX : ZIP_MAX-total);
        if ((total += b.length) > 8*ZIP_MAX) throw Error(ZIP_GRANDE);
        if (aosPoucos) await cada({nome:item.nome,bytes:b}); else saida.push({nome:item.nome,bytes:b});
      }
      return {arquivos:saida,nomes:itens.map(i => i.nome)};
    } catch (e) { throw e instanceof RangeError || e instanceof TypeError ? ZIP_RUIM() : e; }
  }
  // Tabela do Shapefile (.dbf). Lê só a linha pedida, com um decodificador para o arquivo todo: a biblioteca abria um
  // por célula, e os prédios de Paris (20 mil linhas, 47 colunas) levavam 17 s. Sem .cpg, descobre se o acento é UTF-8 ou Windows.
  function deDBF(b, cpg) {
    if (b.length < 32) throw Error(DANIFICADO);
    const v = new DataView(b.buffer,b.byteOffset,b.byteLength), ini = v.getUint16(8,true), tam = v.getUint16(10,true), campos = [], um = new TextDecoder("windows-1252"),
      n = tam ? Math.min(v.getUint32(4,true),Math.floor((b.length-ini)/tam)) : 0, abre = e => { try { return new TextDecoder(e); } catch (_) { return null; } },
      c = String(cpg || "").trim(), iso = /8859-?(\d{1,2})/.exec(c)?.[1], num = /\d{3,5}/.exec(c)?.[0];
    for (let p=32,at=1;p+32<=ini && b[p]!==13;p+=32) { campos.push({nome:b.subarray(p,p+11),tipo:String.fromCharCode(b[p+11]),at,len:b[p+16]}); at += b[p+16]; }
    let dec = c ? iso ? abre("iso-8859-"+iso) : abre(c) || num && abre({65001:"utf-8",932:"shift_jis",936:"gbk",949:"euc-kr",950:"big5"}[num] || "windows-"+num) : null;
    if (!dec) {
      const rigido = new TextDecoder("utf-8",{fatal:true}); let bons = 0, ruins = 0;
      for (let i=0;i<Math.min(n,2000);i++) for (const x of campos) if (x.tipo === "C") {
        const t = b.subarray(ini+i*tam+x.at,ini+i*tam+x.at+x.len);
        if (t.some(y => y > 127)) try { rigido.decode(t); bons++; } catch (_) { ruins++; }
      }
      dec = ruins > bons ? um : new TextDecoder();
    }
    for (const x of campos) x.nome = dec.decode(x.nome).replace(/\0[\s\S]*$/,"").trim();
    let de = 0, ate = 0, bloco = "";
    return Object.assign(i => {
      const p = {};
      if (i >= n) return p;
      if (i < de || i >= ate) { de = i; ate = Math.min(n,i+1000); bloco = um.decode(b.subarray(ini+de*tam,ini+ate*tam)); } // um byte, uma letra
      const o = (i-de)*tam;
      if (bloco[o] === "*") return null; // linha apagada: o QGIS também não mostra
      for (const x of campos) {
        let t = bloco.slice(o+x.at,o+x.at+x.len);
        if (dec !== um && /[^\0-\x7f]/.test(t)) t = dec.decode(b.subarray(ini+i*tam+x.at,ini+i*tam+x.at+x.len));
        t = t.replace(/\0[\s\S]*$/,"").trim();
        if (x.tipo === "N" || x.tipo === "F") { const y = parseFloat(t); p[x.nome] = Number.isFinite(y) ? y : null; }
        else p[x.nome] = x.tipo === "L" ? /^[yt]/i.test(t) || (/^[nf]/i.test(t) ? false : null) : x.tipo === "D" ? /^\d{8}$/.test(t) ? t.replace(/(....)(..)(..)/,"$1-$2-$3") : null : t;
      }
      return p;
    },{total:n});
  }
  // ZIP de Shapefile. O cabeçalho do .shp diz que área ele cobre: num ZIP com um Shapefile por município (IBGE), os de
  // longe saem antes de abrir, e o arquivo do estado inteiro cabe no limite. A biblioteca recebe só o desenho e a referência.
  // o que o leitor de Shapefile não entende pelo .prj, mas a página sabe descrever: datum antigo com a troca, e projeção polar
  const paraLeitor = prj => { const d = dePRJ(prj); return /towgs84/.test(d) ? d : /=stere /.test(d) ? d+" +towgs84=0,0,0" : null; };
  async function abreShapes(bytes, caixa) {
    const itens = indiceZip(bytes), tronco = i => i.nome.replace(/\.[^./]+$/,"").toLowerCase(), por = t => new Map(itens.filter(i => i.nome.toLowerCase().endsWith("."+t)).map(i => [tronco(i),i])),
      shp = por("shp"), prj = por("prj"), dbf = por("dbf"), cpg = por("cpg"), longe = new Set(), peso = ks => ks.reduce((n,k) => n+shp.get(k).tam+(dbf.get(k)?.tam || 0),0);
    if (caixa && shp.size > 1) for (const [k,i] of shp) {
      const p = prj.get(k);
      if (!p || !/^\s*GEOG(CS|CRS)\b/i.test(textoDe(await itemZip(bytes,p,65536)))) continue; // em metros não dá para comparar
      const c = await itemZip(bytes,i,ZIP_MAX,100);
      if (c.length < 100) throw ZIP_RUIM();
      const v = new DataView(c.buffer), [w,s,e,n] = [36,44,52,60].map(o => v.getFloat64(o,true));
      if (w > caixa[2] || e < caixa[0] || s > caixa[3] || n < caixa[1]) longe.add(k);
    }
    if (longe.size === shp.size) {
      if (peso([...shp.keys()]) > ZIP_MAX) throw Error("Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município.");
      longe.clear();
    }
    const ficam = [...shp.keys()].filter(k => !longe.has(k)), tabelas = new Map(), partes = [], indice = []; let at = 0, antiga = null;
    if (peso(ficam) > ZIP_MAX) throw Error(ZIP_GRANDE);
    for (const k of ficam) {
      // o cabeçalho diz o tamanho: arquivo cortado entraria com menos itens, sem ninguém perceber
      const c = await itemZip(bytes,shp.get(k),ZIP_MAX,100), v = new DataView(c.buffer);
      if (c.length < 100 || 2*v.getInt32(24) > shp.get(k).tam) throw Error(DANIFICADO);
      if (v.getInt32(32,true) === 31) throw Error("Este Shapefile guarda volumes em 3D (MultiPatch), que a página não lê. No QGIS, exporte a camada em GeoPackage e envie o arquivo novo.");
      if (dbf.has(k)) tabelas.set(k,deDBF(await itemZip(bytes,dbf.get(k),ZIP_MAX),cpg.has(k) ? textoDe(await itemZip(bytes,cpg.get(k),4096)) : ""));
      // Reino Unido, Holanda, Suíça, Tchéquia: o .prj não traz a troca de datum, mas a projeção oficial do país é conhecida
      let zipPRJ = null; const cru = prj.has(k) ? textoDe(await itemZip(bytes,prj.get(k),65536)) : "", texto = wkt1(cru), novo = x => fazZip([[prj.get(k).nome,new TextEncoder().encode(x)]]);
      if (WKT2.test(texto)) throw Error(PROJECAO_NAO_LIDA);
      if (texto !== cru) zipPRJ = novo(texto);
      if (texto) try { shapeDatum(texto); } catch (_) { try { const d = paraLeitor(texto); if (d) { antiga ||= antigaDe(d); zipPRJ = novo(d+" +no_defs"); } } catch (_) { /* a conferência do leitor explica */ } }
      for (const i of [shp.get(k),zipPRJ ? indiceZip(zipPRJ)[0] : prj.get(k)]) if (i) {
        const corpo = (i !== shp.get(k) && zipPRJ || bytes).subarray(i.local,i.ini+i.comp), r = i.registro.slice();
        new DataView(r.buffer).setUint32(42,at,true); partes.push(corpo); indice.push(r); at += corpo.length;
      }
    }
    const fim = new Uint8Array(22), f = new DataView(fim.buffer), tam = indice.reduce((n,r) => n+r.length,0);
    f.setUint32(0,0x06054b50,true); f.setUint16(8,indice.length,true); f.setUint16(10,indice.length,true); f.setUint32(12,tam,true); f.setUint32(16,at,true);
    return {bytes:new Uint8Array(await new Blob([...partes,...indice,fim]).arrayBuffer()),antiga,longe:longe.size,tabela:nome => tabelas.get(String(nome ?? "").toLowerCase()) || (ficam.length === 1 ? tabelas.get(ficam[0]) : null)};
  }
  // Planilha do Excel (.xlsx) ou do LibreOffice (.ods): a primeira aba com colunas latitude e longitude, mesmo
  // que haja título ou linhas vazias antes do cabeçalho (até a 30ª linha).
  const umValor = v => v !== "" && Number.isFinite(Number(v)) ? String(Number(v)) : v; // 29.460000000000001 no arquivo é 29.46 na tela
  async function dePlanilha(bytes, caixa) {
    const {arquivos} = await abreZip(bytes,/^(xl\/(workbook|sharedStrings|_rels\/workbook)\.(xml|bin)(\.rels)?|xl\/worksheets\/([^/]+\.(xml|bin)|_rels\/[^/]+\.xml\.rels)|content\.xml|word\/document\.xml)$/i),
      xml = nome => { const a = arquivos.find(x => x.nome.toLowerCase() === nome.toLowerCase()); return a ? new DOMParser().parseFromString(textoDe(a.bytes),"application/xml") : null; },
      nos = (no,nome) => no ? [...no.getElementsByTagNameNS("*",nome)] : [], abas = [];
    if (xml("xl/workbook.xml")) {
      const textos = nos(xml("xl/sharedStrings.xml"),"si").map(si => nos(si,"t").filter(t => t.parentNode.localName !== "rPh").map(t => t.textContent).join("")),
        caminhos = new Map(nos(xml("xl/_rels/workbook.xml.rels"),"Relationship").map(x => [x.getAttribute("Id"),x.getAttribute("Target").replace(/^\/?(xl\/)?/,"xl/")]));
      for (const aba of nos(xml("xl/workbook.xml"),"sheet")) {
        const id = [...aba.attributes].find(a => a.localName === "id" && a.name !== "id")?.value, doc = caminhos.has(id) ? xml(caminhos.get(id)) : null;
        // "Ver no mapa" com o link por trás da célula: o link vai para uma coluna a mais, no fim
        const alvos = new Map(nos(doc && xml(caminhos.get(id).replace(/([^/]+)$/,"_rels/$1.rels")),"Relationship").map(x => [x.getAttribute("Id"),x.getAttribute("Target") || ""])), atras = new Map(nos(doc,"hyperlink").map(x => [String(x.getAttribute("ref")).split(":")[0],alvos.get([...x.attributes].find(a => a.localName === "id")?.value) || ""]).filter(([,u]) => DE_MAPA.test(u)));
        const linhas = nos(doc,"row").map(l => {
          const linha = [];
          for (const c of XML_LOCAL(l,"c")) {
            const u = atras.get(c.getAttribute("r")) || /^\s*HYPERLINK\(\s*"([^"]+)"/i.exec(XML_LOCAL(c,"f")[0]?.textContent ?? "")?.[1]; if (u && DE_MAPA.test(u)) linha.mapa ||= u;
            const letras = /^[A-Z]+/.exec(c.getAttribute("r") || ""), t = c.getAttribute("t"), v = XML_LOCAL(c,"v")[0]?.textContent ?? "";
            linha[letras ? [...letras[0]].reduce((n,x) => n*26+x.charCodeAt(0)-64,0)-1 : linha.length] = t === "s" ? textos[+v] ?? "" : t === "inlineStr" ? nos(c,"t").map(x => x.textContent).join("") : t === "e" ? "" : t === "str" ? v : umValor(v);
          }
          return Object.assign(Array.from(linha,x => x ?? ""),{mapa:linha.mapa});
        });
        abas.push(Object.assign(linhas,{nome:aba.getAttribute("name"),oculta:/hidden/i.test(aba.getAttribute("state") || "")}));
      }
    } else if (arquivos.some(a => /^xl\/workbook\.bin$/i.test(a.nome))) abas.push(...abasXLSB(arquivos));
    else if (xml("word/document.xml")) abas.push(...abasDOCX(xml("word/document.xml")));
    else abas.push(...abasODS(xml("content.xml")));
    if (!abas.length) throw Error(arquivos.some(a => /^xl\//i.test(a.nome)) ? DANIFICADO : SEM_TABELA);
    return dasAbas(abas,caixa);
  }
  const atributo = (no,nome) => [...no.attributes].find(a => a.localName === nome)?.value;
  // conteúdo de .ods, ou o mesmo num XML só (.fods)
  function abasODS(doc) {
    // a aba escondida é marcada no estilo dela
    const escondidos = new Set((doc ? [...doc.getElementsByTagNameNS("*","style")] : []).filter(s => XML_LOCAL(s,"table-properties").some(p => atributo(p,"display") === "false")).map(s => atributo(s,"name")));
    return (doc ? [...doc.getElementsByTagNameNS("*","table")] : []).map(aba => Object.assign([...aba.getElementsByTagNameNS("*","table-row")].map(l => {
      const linha = [];
      for (const c of XML_LOCAL(l,"table-cell")) {
        const v = atributo(c,"value"), t = v != null && atributo(c,"value-type") !== "string" ? umValor(v) : XML_LOCAL(c,"p").map(x => x.textContent).join(" "),
          n = Math.min(Number(atributo(c,"number-columns-repeated") || 1),Math.max(0,500-linha.length));
        for (const a of c.getElementsByTagNameNS("*","a")) if (DE_MAPA.test(atributo(a,"href") || "")) linha.mapa ||= atributo(a,"href");
        for (let i=0;i<n;i++) linha.push(t);
      }
      return linha;
    }),{nome:atributo(aba,"name"),oculta:escondidos.has(atributo(aba,"style-name"))}));
  }
  // Tabelas de um documento do Word (.docx), como as listas de abrigos dos planos de contingência
  const abasDOCX = doc => [...doc.getElementsByTagNameNS("*","tbl")].map(t => {
    const dela = (no,nome,pai) => [...no.getElementsByTagNameNS("*",nome)].filter(x => { for (let p=x.parentNode;p;p=p.parentNode) if (p.localName === pai) return p === no; return false; });
    return dela(t,"tr","tbl").map(l => dela(l,"tc","tr").flatMap(c => {
      const prop = nome => XML_LOCAL(c,"tcPr").flatMap(p => XML_LOCAL(p,nome))[0], mescla = prop("vMerge"), vale = prop("gridSpan");
      const texto = mescla && atributo(mescla,"val") !== "restart" ? "" : dela(c,"p","tc").map(p => [...p.getElementsByTagNameNS("*","*")].map(x => x.localName === "t" ? x.textContent : /^(tab|br|cr)$/.test(x.localName) && x.parentNode.localName === "r" ? " " : x.localName === "noBreakHyphen" ? "-" : "").join("")).join(" ").replace(/\s+/g," ").trim();
      return [texto,...Array(Math.min(100,Math.max(0,(+(vale && atributo(vale,"val")) || 1)-1))).fill("")];
    }));
  });
  // Planilha binária do Excel (.xlsb): os mesmos dados do .xlsx, em registros {tipo, tamanho, conteúdo}
  function abasXLSB(arquivos) {
    const arq = nome => arquivos.find(x => x.nome.toLowerCase() === nome.toLowerCase())?.bytes, UTF = new TextDecoder("utf-16le");
    const registros = function* (b) {
      if (!b) throw Error(DANIFICADO);
      const v = new DataView(b.buffer,b.byteOffset,b.byteLength); let p = 0;
      const n = max => { let r = 0; for (let k=0;k<max;k++) { if (p >= b.length) throw Error(DANIFICADO); const x = b[p++]; r += (x&127)*2**(7*k); if (!(x&128)) break; } return r; };
      while (p < b.length) {
        const a = b[p++]; let tipo = a; if (a&128) { if (p >= b.length) throw Error(DANIFICADO); tipo = a&127|(b[p++]&127)<<7; }
        const tam = n(4); if (p+tam > b.length) throw Error(DANIFICADO);
        yield {tipo,v,o:p,fim:p+tam,texto:o => { if (o+4 > p+tam) throw Error(DANIFICADO); const q = v.getUint32(o,true); if (q === 0xffffffff) return ["",o+4]; if (o+4+2*q > p+tam) throw Error(DANIFICADO); return [UTF.decode(b.subarray(o+4,o+4+2*q)),o+4+2*q]; }};
        p += tam;
      }
    };
    const textos = [], sst = arq("xl/sharedStrings.bin"); if (sst) for (const r of registros(sst)) if (r.tipo === 19) textos.push(r.texto(r.o+1)[0]);
    const rels = arq("xl/_rels/workbook.bin.rels"), doc = rels && new DOMParser().parseFromString(textoDe(rels),"application/xml"),
      caminhos = new Map(doc ? [...doc.getElementsByTagNameNS("*","Relationship")].map(x => [x.getAttribute("Id"),x.getAttribute("Target").replace(/^\/?(xl\/)?/,"xl/")]) : []), abas = [];
    for (const r of registros(arq("xl/workbook.bin"))) if (r.tipo === 156) {
      const [id,o] = r.texto(r.o+8), [nome] = r.texto(o), alvo = caminhos.get(id); if (!alvo || !/worksheets\//i.test(alvo)) continue; // gráfico em aba própria
      const linhas = []; let l = 0, c = -1, acabou = false;
      for (const {tipo:t,v,o,fim,texto} of registros(arq(alvo))) {
        const curto = t >= 12 && t <= 18, tipo = curto ? t-11 : t; // o registro curto não diz a coluna: é a seguinte à anterior
        if (tipo === 146) { acabou = true; break; }
        if (tipo === 0) { c = -1; l = v.getUint32(o,true); if (l > 1048575) throw Error(DANIFICADO); }
        else if (tipo >= 1 && tipo <= 11) {
          const q = o+(curto ? 4 : 8); c = curto ? c+1 : v.getUint32(o,true); if (c > 16383 || q > fim) throw Error(DANIFICADO);
          const x = tipo === 2 ? rkExcel(v.getInt32(q,true)) : tipo === 5 || tipo === 9 ? numeroExcel(v.getFloat64(q,true)) : tipo === 4 || tipo === 10 ? String(v.getUint8(q)) : tipo === 6 || tipo === 8 ? texto(q)[0] : tipo === 7 ? textos[v.getUint32(q,true)] ?? "" : "";
          if (x !== "") (linhas[l] ||= [])[c] = x;
        }
      }
      if (!acabou) throw Error(DANIFICADO);
      abas.push(Object.assign(Array.from(linhas,l => Array.from(l || [],x => x ?? "")),{nome,oculta:r.v.getUint32(r.o,true) > 0}));
    }
    return abas;
  }
  const numeroExcel = x => String(Number(x.toPrecision(15))); // o Excel guarda 15 algarismos
  function rkExcel(x) { const d = new DataView(new ArrayBuffer(8)); d.setInt32(4,x&~3,true); return numeroExcel((x&2 ? x>>2 : d.getFloat64(0,true))/(x&1 ? 100 : 1)); }
  // Uma aba por bairro, com as mesmas colunas, entra inteira; aba com outras colunas fica de fora, e a página avisa.
  // O ponto que se repete de uma aba para outra (a aba "Todos", ou uma aba por ano) entra uma vez só. Aba escondida só vale se não houver outra.
  const cheias = l => l.filter(x => x.trim() !== "").length;
  function dasAbas(todas, caixa) {
    for (const linhas of todas) for (const l of linhas) for (let i=0;i<l.length;i++) l[i] = numeroDe(l[i]);
    for (const linhas of todas) if (linhas.some(l => l.mapa)) { // link por trás da célula
      const cab = linhas.slice(0,30).map(l => l.map(coluna)).find(temCoordenada), par = cab ? colunaPar(cab) : -1;
      if (!cab) { const n = linhas.reduce((n,l) => Math.max(n,l.length),0); for (const l of linhas) { while (l.length < n) l.push(""); l.push(l.mapa || ""); } }
      else if (par >= 0) for (const l of linhas) if (l.mapa) { // coluna "Localização" com "Ver no mapa", ou ficha com "Localização | Ver no mapa"
        const campo = coluna(l[par] ?? "") === cab[par], c = campo ? l.findLastIndex(v => v.trim()) : par;
        if (!(campo && (c === par || cheias(l) !== 2)) && !parLatLon(l[c])) l[c] = l.mapa;
      }
    }
    const r = lerAbas(todas.filter(a => !a.oculta),caixa) || lerAbas(todas.filter(a => a.oculta),caixa); if (!r) throw Error(SEM_COLUNAS);
    return r;
  }
  function lerAbas(todas, caixa) {
    const nomes = l => l.map(coluna).filter(Boolean), chave = l => nomes(l).sort().join("|"); let recado = null;
    // onde está o cabeçalho da aba
    const dado = v => DE_MAPA.test(v) || /^\s*(SRID=\d+;)?\s*(MULTI)?(POINT|POLYGON|LINESTRING)\s*(Z|M|ZM)?\s*\(/i.test(v) || !/^\s*\d+[\s,;]+\d+\s*$/.test(v) && !!(parLatLon(v) || plusCurto(v)); // "Coordenadas | -29.17, -51.87" é ficha, não cabeçalho
    const titulo = linhas => { for (const serve of [l => temCoordenada(l.map(coluna)),temGMS]) { const i = linhas.slice(0,30).findIndex((l,k) => serve(l) && !(k && deDados(l)) && !l.some(dado)); if (i >= 0) return {cab:linhas[i],linhas:linhas.slice(i+1).filter(cheias)}; } return null; };
    // ficha de um abrigo por tabela, com os nomes dos campos na primeira coluna: troca linhas por colunas. O campo em branco fica se outra ficha o traz preenchido.
    const campos = new Set(todas.flatMap(a => a.length > 1000 ? [] : a.filter(l => cheias(l) > 1).map(l => coluna(l[0] ?? ""))));
    const deitada = a => { const l = a.length > 1000 ? [] : a.filter(x => cheias(x) > 1 || cheias(x) === 1 && campos.has(coluna(x[0]))), n = l.reduce((n,x) => Math.max(n,x.length),0); return l.length > 200 || n > 200 ? [] : Array.from({length:n},(_,c) => l.map(x => x[c] ?? "")); };
    const porLink = a => { try { return porConteudo([a])[0] || []; } catch (e) { recado ||= e; return []; } };
    const todasAchadas = todas.flatMap((a,k) => { const x = titulo(a) || titulo(deitada(a)) || titulo(porLink(a)); return x ? [{nome:a.nome || "Tabela "+(k+1),...x}] : []; }),
      comDados = todasAchadas.filter(a => a.linhas.length), achadas = comDados.length ? comDados : todasAchadas.slice(0,1);
    if (achadas.length) {
      const cab = achadas[0].cab, ordem = cab.map(coluna), igual = chave(cab), semDupla = new Set(nomes(cab)).size === nomes(cab).length, iguais = achadas.filter((a,i) => !i || semDupla && chave(a.cab) === igual), fora = achadas.filter(a => !iguais.includes(a));
      const saida = r => ({...r,...(iguais.length > 1 || fora.length ? {abas:{lidas:iguais.map(a => a.nome),deixadas:fora.map(a => a.nome),repetidas:r.repetidas || 0}} : {})});
      if (iguais.length === 1) return saida(deLinhas(cab,iguais[0].linhas,caixa));
      // Cada aba é lida sozinha, porque uma pode trazer graus e outra UTM, link ou desenho. Depois os pontos são somados.
      const partes = iguais.map((a,k) => {
        const onde = a.cab.map(coluna), linhas = k ? a.linhas.map(l => ordem.map(c => c ? l[onde.indexOf(c)] ?? "" : "")).filter(l => chave(l) !== igual) : a.linhas;
        try { const lido = deLinhas(cab,linhas,caixa); return {linhas,lido,boa:lido.data.features.length > 0}; } catch (erro) { return {linhas,erro}; }
      }), boas = partes.filter(p => p.boa), emUTM = boas.find(p => p.lido.utm || p.lido.nacional); // UTM ou a referência do país
      if (!boas.length) return saida(deLinhas(cab,partes.flatMap(p => p.linhas),caixa));
      for (const p of partes) if (p.erro) {
        if (p.erro.message === UTM_LONGE && emUTM) { // bairro vizinho, todo fora da área marcada: vale o fuso achado na outra aba
          const {linhas,lido} = emUTM, junto = deLinhas(cab,linhas.concat(p.linhas),caixa);
          p.lido = {data:{features:junto.data.features.slice(lido.data.features.length)},semCoordenada:junto.semCoordenada-lido.semCoordenada};
        } else if ([SEM_LATLON,LINKS_NESTE].includes(p.erro.message)) p.lido = {data:{features:[]},semCoordenada:p.linhas.length}; // aba só com endereços: conta como linha sem coordenada
        else throw p.erro;
      }
      // o mesmo nome no mesmo lugar (até 1 m) em outra aba entra uma vez só, não importa como cada aba escreveu a posição
      const nome = ordem.find(c => c && (/^(nome|name)$/.test(c) || !OUTRO_NOME.test(c) && NOME_PONTO.some(r => r.test(c)))), campo = Object.hasOwn(CSV_CAMPOS,nome ?? "") ? CSV_CAMPOS[nome] : nome, vistos = new Map(); let repetidas = 0;
      const features = partes.flatMap((p,k) => p.lido.data.features.filter(f => {
        const quem = f.properties[campo], id = JSON.stringify([quem ? String(quem).toLowerCase() : f.properties,f.geometry],(_,v) => typeof v === "number" ? Math.round(v*1e5) : v);
        if (!vistos.has(id)) vistos.set(id,k); else if (vistos.get(id) !== k) { repetidas++; return false; }
        return true;
      }));
      return saida({data:{type:"FeatureCollection",features,...(boas.some(p => p.lido.data.desenhos) ? {desenhos:true} : {})},semCoordenada:partes.reduce((n,p) => n+p.lido.semCoordenada,0),...(emUTM ? {utm:emUTM.lido.utm,nacional:emUTM.lido.nacional} : {}),repetidas});
    }
    if (recado) throw recado;
    // sem título nenhum: a mesma procura das listas de texto
    for (const linhas of todas) { const t = linhas.map(l => l.map(v => v.replace(/[\t\r\n]+/g," ")).join("\t")).join("\n"), x = semTitulos(t,caixa) || deMensagens(t); if (x) return deLinhas(x.cab,x.linhas,caixa); }
    return null;
  }
  // Planilha antiga do Excel (.xls, de 1993 a 2003): um pequeno sistema de arquivos (OLE) com a pasta de trabalho dentro.
  // Devolve o conteúdo de um dos itens pelo nome, ou null se não houver.
  function deOLE(b) {
    if (b.length < 512) throw Error(ERRO_XLS);
    const v = new DataView(b.buffer,b.byteOffset,b.byteLength), S = 1<<v.getUint16(30,true), M = 1<<v.getUint16(32,true), por = S/4, onde = s => (s+1)*S, LIVRE = 0xfffffffa;
    if (S < 128 || S > 65536 || M > S) throw Error(DANIFICADO);
    const fat = [], vistos = new Set(), novo = s => { if (onde(s)+S > b.length || vistos.has(s)) throw Error(DANIFICADO); vistos.add(s); }, poe = s => { novo(s); for (let i=0;i<por;i++) fat.push(v.getUint32(onde(s)+4*i,true)); };
    for (let i=0;i<109;i++) { const s = v.getUint32(76+4*i,true); if (s < LIVRE) poe(s); }
    for (let s=v.getUint32(68,true);s < LIVRE;) {
      novo(s); // índice que volta para ele mesmo não termina
      for (let i=0;i<por-1;i++) { const x = v.getUint32(onde(s)+4*i,true); if (x < LIVRE) poe(x); }
      s = v.getUint32(onde(s)+S-4,true);
    }
    const junta = (de,ini,tab,tam,lugar) => {
      const p = [];
      for (let s=ini;s < LIVRE;s=tab[s]) { const o = lugar(s); if (p.length*tam > de.length || s >= tab.length || o >= de.length) throw Error(DANIFICADO); p.push(de.subarray(o,o+tam)); }
      const r = new Uint8Array(p.reduce((n,x) => n+x.length,0)); let at = 0; for (const x of p) { r.set(x,at); at += x.length; } return r;
    };
    const dir = junta(b,v.getUint32(48,true),fat,S,onde), d = new DataView(dir.buffer), itens = new Map(); let raiz = null;
    for (let o=0;o+128<=dir.length;o+=128) {
      const n = d.getUint16(o+64,true), i = {tipo:dir[o+66],ini:d.getUint32(o+116,true),tam:d.getUint32(o+120,true)}; if (!i.tipo || n < 2 || n > 64) continue;
      if (i.tipo === 5) raiz = i; else if (i.tipo === 2) itens.set(new TextDecoder("utf-16le").decode(dir.subarray(o,o+n-2)).toLowerCase(),i);
    }
    return nome => {
      const i = itens.get(nome); if (!i) return null;
      let r;
      if (i.tam >= v.getUint32(56,true)) r = junta(b,i.ini,fat,S,onde);
      else { const m = junta(b,v.getUint32(60,true),fat,S,onde), w = new DataView(m.buffer), mini = Array.from({length:m.length>>2},(_,k) => w.getUint32(4*k,true)); r = junta(junta(b,raiz?.ini ?? LIVRE,fat,S,onde),i.ini,mini,M,s => s*M); }
      if (r.length < i.tam) throw Error(DANIFICADO);
      return r.subarray(0,i.tam);
    };
  }
  const SEM_TABELA = "O documento não tem nenhuma tabela. A página lê do Word uma tabela com as colunas nome, latitude e longitude.";
  const SEM_COLUNAS = "A planilha precisa ter uma coluna latitude e uma coluna longitude, com esses nomes no cabeçalho.";
  const ERRO_XLS = "Esta planilha do Excel tem senha ou usa um formato que a página não abre: use Salvar como, escolha Pasta de Trabalho do Excel (.xlsx) sem senha, ou CSV, e envie o arquivo novo.";
  const eXLSCrua = b => b[0] === 9 && (b[1] === 8 || b[1] === 4 || b[1] === 2) && b[3] === 0 && b[2] >= 4 && b[2] <= 16;
  function abasXLS(b) {
    // sistemas antigos (o xlsBOF do PHP) gravam só a aba, sem o OLE nem a pasta de trabalho
    const crua = eXLSCrua(b), acha = crua ? null : deOLE(b), w = crua ? b : acha("workbook") || acha("book"); if (!w) throw Error(ERRO_XLS); // com senha, o .xlsx também vem dentro de um OLE
    const v = new DataView(w.buffer,w.byteOffset,w.byteLength); let novo = true, dec = new TextDecoder("windows-1252"), textos = [];
    // cada registro vem com os pedaços que o continuam: um só passa de 8 KB em partes
    const registros = function* (p) {
      while (p+4 <= w.length) {
        const tipo = v.getUint16(p,true), partes = []; let n = v.getUint16(p+2,true);
        for (;;) { if (p+4+n > w.length) throw Error(DANIFICADO); partes.push([p+4,p+4+n]); p += 4+n; if (tipo === 0x3c || p+4 > w.length || v.getUint16(p,true) !== 0x3c) break; n = v.getUint16(p+2,true); }
        yield {tipo,partes,o:partes[0][0],fim:partes[0][1]};
      }
    };
    // Texto Unicode, com a mudança de pedaço no meio: cada pedaço diz de novo se as letras têm um ou dois bytes
    const leitor = (partes,o) => {
      let k = 0, p = o, fim = partes[0][1];
      const passa = () => { if (++k >= partes.length) throw Error(DANIFICADO); [p,fim] = partes[k]; }, um = () => { if (p >= fim) passa(); return w[p++]; }, dois = () => um()|um()<<8;
      return largo => {
        let n = largo ? dois() : um(), dupla, t = ""; const s = um(), formatos = s&8 ? dois() : 0, extra = s&4 ? (dois()|dois()<<16)>>>0 : 0; dupla = s&1;
        while (n > 0) {
          if (p >= fim) { passa(); dupla = w[p++]&1; }
          const q = Math.min(n,dupla ? fim-p>>1 : fim-p); if (!q) throw Error(DANIFICADO);
          for (let i=0;i<q;i++) { t += String.fromCharCode(dupla ? w[p]|w[p+1]<<8 : w[p]); p += dupla ? 2 : 1; }
          n -= q;
        }
        for (let pula=4*formatos+extra;pula > 0;) { if (p >= fim) passa(); const q = Math.min(pula,fim-p); p += q; pula -= q; }
        return t;
      };
    };
    const texto = (r,o) => { if (novo) return leitor(r.partes,o)(true); const n = v.getUint16(o,true); if (o+2+n > r.fim) throw Error(DANIFICADO); const s = w.subarray(o+2,o+2+n); if (crua) try { return new TextDecoder("utf-8",{fatal:true}).decode(s); } catch (_) { /* codificação do Windows */ } return dec.decode(s); };
    const numero = numeroExcel, rk = rkExcel;
    const abas = [], onde = [];
    if (crua) { onde.push([0]); novo = v.getUint16(4,true) === 0x600; }
    else for (const r of registros(0)) {
      const {tipo,o} = r;
      if (tipo === 0x809) { const x = v.getUint16(o,true); if (x !== 0x600 && x !== 0x500) throw Error(ERRO_XLS); novo = x === 0x600; }
      else if (tipo === 0x2f) throw Error(ERRO_XLS); // senha
      else if (tipo === 0x42) { const c = v.getUint16(o,true); try { dec = new TextDecoder({932:"shift_jis",936:"gbk",949:"euc-kr",950:"big5",10000:"macintosh",32768:"macintosh",32769:"windows-1252"}[c] || "windows-"+c); } catch (_) { /* fica a do Windows ocidental */ } }
      else if (tipo === 0x85) { if (w[o+5] === 0) { let nome = ""; try { nome = novo ? leitor(r.partes,o+6)(false) : dec.decode(w.subarray(o+7,o+7+w[o+6])); } catch (_) { /* aba sem nome legível */ } onde.push(Object.assign([v.getUint32(o,true)],{nome,oculta:(w[o+4]&3) > 0})); } } // só planilhas, não gráficos
      else if (tipo === 0xfc) { const n = v.getUint32(o+4,true), le = leitor(r.partes,o+8); for (let i=0;i<n;i++) textos.push(le(true)); }
      else if (tipo === 0x0a) break;
    }
    for (const {0:ini,nome,oculta} of onde) {
      const linhas = [], poe = (l,c,x) => { (linhas[l] ||= [])[c] = x; }; let dentro = 0, espera = null;
      for (const r of registros(ini)) {
        const {tipo,o,fim} = r, l = fim-o >= 4 ? v.getUint16(o,true) : 0, c = fim-o >= 4 ? v.getUint16(o+2,true) : 0;
        if (tipo === 0x809 || tipo === 0x409 || tipo === 0x209) { dentro++; continue; }
        if (tipo === 0x0a) { if (--dentro <= 0) break; continue; }
        if (dentro > 1) continue; // gráfico dentro da planilha
        if (tipo === 0x203) poe(l,c,numero(v.getFloat64(o+6,true)));
        else if (tipo === 0x27e) poe(l,c,rk(v.getInt32(o+6,true)));
        else if (tipo === 0xbd) for (let k=0;o+10+6*k <= fim-2;k++) poe(l,c+k,rk(v.getInt32(o+6+6*k,true)));
        else if (tipo === 0xfd) poe(l,c,textos[v.getUint32(o+6,true)] ?? "");
        else if (tipo === 0x204 || tipo === 0xd6) poe(l,c,texto(r,o+6));
        else if (tipo === 0x06 || tipo === 0x206 || tipo === 0x406) { if (v.getUint16(o+12,true) !== 0xffff) poe(l,c,numero(v.getFloat64(o+6,true))); else if (w[o+6] === 0) espera = [l,c]; else if (w[o+6] === 1) poe(l,c,String(w[o+8])); }
        else if (tipo === 0x207) { if (espera) poe(...espera,texto(r,o)); espera = null; }
        else if (tipo === 0x205 && !w[o+7]) poe(l,c,String(w[o+6]));
      }
      if (dentro > 0) throw Error(DANIFICADO); // faltou o fim da aba
      abas.push(Object.assign(Array.from(linhas,l => Array.from(l || [],x => x ?? "")),{nome,oculta}));
    }
    return abas;
  }
  // Sistemas de prefeituras e portais gravam com o nome .xls uma página com a tabela, ou o XML do Excel 2003. O navegador
  // só monta a árvore do texto: nada da página é executado nem baixado. Devolve null quando não é uma coisa nem outra.
  function abasDeTexto(t) {
    if (/<(?:\w+:)?Workbook\b[^>]*schemas-microsoft-com:office:spreadsheet/i.test(t.slice(0,5000)) || /<office:document\b/.test(t.slice(0,5000))) {
      const doc = new DOMParser().parseFromString(t.replace(/^\uFEFF/,"").trim(),"application/xml"), nos = (no,nome) => [...no.getElementsByTagNameNS("*",nome)];
      if (doc.getElementsByTagName("parsererror").length) throw Error(DANIFICADO);
      if (doc.documentElement.localName === "document") return abasODS(doc);
      return nos(doc,"Worksheet").map(aba => Object.assign(nos(aba,"Row").map(l => {
        const linha = []; let c = 0;
        for (const x of XML_LOCAL(l,"Cell")) {
          const i = +atributo(x,"Index"), d = XML_LOCAL(x,"Data")[0]; if (i > 0) c = i-1;
          if (c > 16384) break;
          if (d) linha[c] = atributo(d,"Type") === "Number" ? umValor(d.textContent) : d.textContent;
          c += 1+(+atributo(x,"MergeAcross") || 0);
        }
        return Array.from(linha,x => x ?? "");
      }),{nome:atributo(aba,"Name"),oculta:/hidden/i.test(XML_LOCAL(aba,"WorksheetOptions").flatMap(o => XML_LOCAL(o,"Visible"))[0]?.textContent || "")}));
    }
    if (!/<table[\s>]/i.test(t) || !/^\uFEFF?\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)?<(!doctype\s+html|html|head|meta|style|body|div|center|table)\b/i.test(t)) return null;
    const doc = new DOMParser().parseFromString(t,"text/html");
    return [...doc.querySelectorAll("table")].map(tabela => {
      let ocupa = [], grupo = null; // até que linha cada coluna está tomada por uma célula mesclada para baixo; não passa do bloco (thead, tbody)
      return [...tabela.rows].map((l,r) => {
        const linha = []; let k = 0; if (l.parentNode !== grupo) { grupo = l.parentNode; ocupa = []; }
        for (const c of l.cells) {
          const exato = c.getAttribute("x:num") || c.getAttribute("sdval"), x = exato ? umValor(exato) : c.textContent.replace(/\s+/g," ").trim(); // a tela arredonda; o Excel e o LibreOffice guardam o número inteiro ao lado
          while (ocupa[k] > r) k++;
          linha[k] = x; for (const fim = k+Math.min(101,Math.max(1,c.colSpan));k < fim;k++) ocupa[k] = r+(c.rowSpan || Infinity);
        }
        return Array.from(linha,x => x ?? "");
      });
    });
  }
  // Tabela .dbf sozinha, com as coordenadas em colunas (IBGE, DATASUS)
  function deTabelaDBF(b, caixa) {
    const linha = deDBF(b,""), linhas = [], v = new DataView(b.buffer,b.byteOffset), fim = v.getUint16(8,true)+linha.total*v.getUint16(10,true); let nomes = null;
    // faltam linhas: só vale se o arquivo foi mesmo encerrado ali (0x1A), porque há portal que escreve o total da cidade ao exportar uma parte
    if (v.getUint32(4,true) > linha.total && !(b.length === fim+1 && b[fim] === 0x1a)) throw Error(DANIFICADO);
    for (let i=0;i<linha.total;i++) { const p = linha(i); if (p) { nomes ||= Object.keys(p); linhas.push(nomes.map(k => p[k] == null ? "" : String(p[k]))); } }
    return nomes && (temCoordenada(nomes.map(coluna)) || temGMS(nomes)) ? deLinhas(nomes,linhas,caixa) : null;
  }
  // .bz2, como o OpenStreetMap distribui os recortes de texto. Confere a soma de cada bloco e a do arquivo.
  const eBzip2 = b => /^BZh[1-9]/.test(String.fromCharCode(...b.subarray(0,4)));
  function deBzip2(b, limite = ZIP_MAX) {
    const saida = []; let total = 0, p = 0, acum = 0, tem = 0; // acum guarda até 32 bits ainda não usados
    const enche = n => { while (tem < n && p < b.length) { acum = acum<<8|b[p++]; tem += 8; } },
      bits = n => { if (n > 24) { const alto = bits(n-24); return alto*0x1000000+bits(24); } enche(n); if (tem < n) throw Error(DANIFICADO); tem -= n; return acum>>>tem&(1<<n)-1; };
    const CRC = deBzip2.crc ||= Uint32Array.from({length:256},(_,i) => { let c = i<<24; for (let k=0;k<8;k++) c = c<<1^(c<0 ? 0x04c11db7 : 0); return c>>>0; });
    while (p < b.length || tem >= 8) {
      if (saida.length && b.subarray(p-(tem>>3)).every(x => !x)) break; // zeros depois do fim
      if (bits(24) !== 0x425a68) throw Error(DANIFICADO);
      const cabe = (bits(8)-48)*1e5; let soma = 0; if (!(cabe >= 1e5 && cabe <= 9e5)) throw Error(DANIFICADO);
      for (;;) {
        const marca = bits(48), crc = bits(32);
        if (marca === 0x177245385090) { if (crc !== soma>>>0) throw Error(DANIFICADO); tem -= tem&7; break; }
        if (marca !== 0x314159265359 || bits(1)) throw Error(DANIFICADO);
        const origem = bits(24), grupos = bits(16), usados = [], filas = [];
        for (let i=0;i<16;i++) if (grupos&0x8000>>i) { const m = bits(16); for (let j=0;j<16;j++) if (m&0x8000>>j) usados.push(16*i+j); }
        const nt = bits(3), ns = bits(15), alfa = usados.length+2, mtf = [0,1,2,3,4,5], escolha = new Uint8Array(ns), conta = new Int32Array(256);
        if (!usados.length || nt < 2 || nt > 6 || !ns) throw Error(DANIFICADO);
        for (let i=0;i<ns;i++) { let j = 0; while (bits(1)) if (++j >= nt) throw Error(DANIFICADO); const [x] = mtf.splice(j,1); mtf.unshift(x); escolha[i] = x; }
        for (let t=0;t<nt;t++) {
          const len = new Uint8Array(alfa), lim = new Int32Array(22).fill(-1), base = new Int32Array(22), ordem = []; let l = bits(5), codigo = 0;
          for (let i=0;i<alfa;i++) { for (;;) { if (l < 1 || l > 20) throw Error(DANIFICADO); if (!bits(1)) break; l += bits(1) ? -1 : 1; } len[i] = l; }
          for (let k=1;k<=20;k++) { base[k] = ordem.length-codigo; for (let i=0;i<alfa;i++) if (len[i] === k) { ordem.push(i); codigo++; } lim[k] = codigo-1; codigo <<= 1; }
          const curto = new Uint16Array(1024); for (let k=1,c=0;k<=10;k++) { for (let i=0;i<alfa;i++) if (len[i] === k) { curto.fill(i<<4|k,c<<10-k,c+1<<10-k); c++; } c <<= 1; } // códigos de até 10 bits saem de uma vez
          filas.push({lim,base,ordem,curto});
        }
        const bloco = new Uint32Array(cabe), lista = Uint8Array.from(usados); let n = 0, grupo = -1, resta = 0, fila, corrida = 0, peso = 1;
        for (;;) {
          if (!resta) { if (++grupo >= ns) throw Error(DANIFICADO); fila = filas[escolha[grupo]]; resta = 50; }
          resta--;
          let s; enche(20); const e = tem >= 10 ? fila.curto[acum>>>tem-10&1023] : 0;
          if (e) { s = e>>4; tem -= e&15; }
          else { let k = 1, c = bits(1); while (c > fila.lim[k]) { if (++k > 20) throw Error(DANIFICADO); c = c<<1|bits(1); } s = fila.ordem[c+fila.base[k]]; if (s === undefined) throw Error(DANIFICADO); }
          if (s < 2) { corrida += peso<<s; peso *= 2; if (corrida > cabe) throw Error(DANIFICADO); continue; }
          if (corrida) { if (n+corrida > cabe) throw Error(DANIFICADO); bloco.fill(lista[0],n,n+corrida); conta[lista[0]] += corrida; n += corrida; corrida = 0; peso = 1; }
          if (s === alfa-1) break;
          if (n >= cabe) throw Error(DANIFICADO);
          const x = lista[s-1]; lista.copyWithin(1,0,s-1); lista[0] = x; bloco[n++] = x; conta[x]++;
        }
        if (origem >= n) throw Error(DANIFICADO);
        for (let i=0,s=0;i<256;i++) { const c = conta[i]; conta[i] = s; s += c; }
        for (let i=0;i<n;i++) bloco[conta[bloco[i]&255]++] |= i<<8;
        // a mesma letra quatro vezes é seguida do número de repetições
        let fora = new Uint8Array(2*n+1024), m = 0, q = bloco[origem]>>>8, ant = -1, vezes = 0, c = -1;
        for (let i=0;i<n;i++) {
          const e = bloco[q], x = e&255; q = e>>>8;
          if (m+256 > fora.length) { if (total+m > limite) throw Error(ZIP_GRANDE); const maior = new Uint8Array(2*fora.length); maior.set(fora); fora = maior; }
          if (vezes === 4) { for (let k=0;k<x;k++) { fora[m++] = ant; c = c<<8^CRC[(c>>>24^ant)&255]; } vezes = 0; ant = -1; continue; }
          vezes = x === ant ? vezes+1 : 1; ant = x; fora[m++] = x; c = c<<8^CRC[(c>>>24^x)&255];
        }
        if (~c>>>0 !== crc) throw Error(DANIFICADO);
        soma = (soma<<1|soma>>>31)^crc; if ((total += m) > limite) throw Error(ZIP_GRANDE); saida.push(fora.subarray(0,m));
      }
    }
    const r = new Uint8Array(total); let at = 0; for (const x of saida) { r.set(x,at); at += x.length; } return r;
  }
  // .tar (também .tar.gz e .tar.bz2): os mesmos arquivos viram um ZIP, que a página já sabe abrir
  // os .tar antigos não trazem "ustar"; a soma do cabeçalho serve para todos
  const eTar = b => { if (b.length <= 512 || !b[0]) return false; let s = 256; for (let i=0;i<512;i++) if (i < 148 || i > 155) s += b[i]; return parseInt(String.fromCharCode(...b.subarray(148,156)).replace(/\0/g," ").trim(),8) === s; };
  function deTar(b) {
    const arquivos = [], letras = (o,n) => textoDe(b.subarray(o,o+n)).replace(/\0[\s\S]*$/,""); let longo = null;
    let o = 0; while (b[o]) {
      if (!eTar(b.subarray(o))) throw Error(DANIFICADO);
      const tam = parseInt(letras(o+124,12).trim() || "0",8), tipo = String.fromCharCode(b[o+156] || 48), ini = o+512; if (!(tam >= 0) || ini+tam > b.length) throw Error(DANIFICADO);
      const corpo = b.subarray(ini,ini+tam), pasta = letras(o+345,155), nome = longo || (pasta && b[o+263] === 48 ? pasta+"/" : "")+letras(o,100);
      if (tipo === "L") longo = textoDe(corpo).replace(/\0[\s\S]*$/,"");
      else if (tipo === "x") longo = /^\d+ path=(.*)$/m.exec(textoDe(corpo))?.[1] || null;
      else { longo = null; if (tipo === "0" && !/(^|\/)\._/.test(nome)) arquivos.push([nome,corpo]); }
      o = ini+Math.ceil(tam/512)*512;
    }
    if (o >= b.length) throw Error(DANIFICADO); // sem o bloco vazio que fecha o pacote, a cópia parou no meio
    return fazZip(arquivos);
  }
  // Prédios em 3D (CityJSON): fica o contorno no chão. As partes de um prédio formam uma edificação só.
  function deCityJSON(j, partes = [j]) {
    const saida = [], pilha = l => Array.isArray(l?.[0]) && Array.isArray(l[0][0]);
    for (const d of partes) {
      const {scale:e = [1,1,1],translate:t = [0,0,0]} = d.transform || j.transform || {}, V = (d.vertices || []).map(p => p.map((x,i) => x*e[i]+t[i])), obj = d.CityObjects || {};
      if (!V.every(p => p.length > 2 && p.every(Number.isFinite))) throw Error(DANIFICADO);
      const chao = o => {
        const gs = (o.geometry || []).filter(g => /^(Multi|Composite)?(Surface|Solid)$/.test(g.type)); if (!gs.length) return [];
        const lista = gs.map(g => {
          const faces = [], varios = /^(Multi|Composite)Solid$/.test(g.type), desce = (l,s,n,k = 0) => { if (n) l.forEach((x,i) => desce(x,s?.[i],n-1,varios && n === 3 ? i : k)); else faces.push({aneis:l,corpo:k,tipo:g.semantics?.surfaces?.[s]?.type}); };
          desce(g.boundaries || [],g.semantics?.values,{MultiSurface:1,CompositeSurface:1,Solid:2,MultiSolid:3,CompositeSolid:3}[g.type]);
          for (const f of faces) { f.p = f.aneis.map(a => a.map(i => V[i])); if (!pilha(f.p) || f.p.some(a => a.some(p => !p))) throw Error(DANIFICADO); }
          return {lod:parseFloat(g.lod) || 0,faces};
        });
        const comChao = lista.find(g => g.faces.some(f => f.tipo === "GroundSurface")); if (comChao) return comChao.faces.filter(f => f.tipo === "GroundSurface").map(f => f.p);
        const plano = lista.find(g => g.lod < 1); if (plano) return plano.faces.map(f => f.p);
        const fs = lista.sort((a,b) => a.lod-b.lod)[0].faces.map(f => { const z = f.p[0].map(p => p[2]); return {p:f.p,corpo:f.corpo,z:Math.min(...z),d:Math.max(...z)-Math.min(...z)}; }).filter(f => f.d < .3), base = new Map(), fica = [];
        for (const f of fs) base.set(f.corpo,Math.min(base.get(f.corpo) ?? Infinity,f.z));
        // cada volume tem o seu chão (terreno inclinado); só sai o que está mais alto que outro e inteiro em cima dele
        const naBorda = ([x,y],a,e) => a.some((p,i) => { const q = a[(i+1)%a.length], dx = q[0]-p[0], dy = q[1]-p[1], k = Math.max(0,Math.min(1,((x-p[0])*dx+(y-p[1])*dy)/(dx*dx+dy*dy || 1))); return Math.hypot(p[0]+k*dx-x,p[1]+k*dy-y) < e; });
        const dentro = ([x,y],a) => { let d = false; for (let i=0,j=a.length-1;i<a.length;j=i++) if (a[i][1] > y !== a[j][1] > y && x < (a[j][0]-a[i][0])*(y-a[i][1])/(a[j][1]-a[i][1])+a[i][0]) d = !d; return d; };
        const emCima = (f,g) => {
          const a = f.p[0], xs = g.p[0].map(p => p[0]), e = (Math.max(...xs)-Math.min(...xs))*1e-3;
          return a.flatMap((p,i) => { const q = a[(i+1)%a.length]; return [0,.25,.5,.75].map(k => [p[0]+k*(q[0]-p[0]),p[1]+k*(q[1]-p[1])]); })
            .every(p => g.p.some(b => naBorda(p,b,e)) || dentro(p,g.p[0]) && !g.p.slice(1).some(b => dentro(p,b)));
        };
        for (const f of fs.filter(f => f.z < base.get(f.corpo)+.3).sort((a,b) => a.z-b.z)) if (!fica.some(g => g.corpo !== f.corpo && f.z > g.z+.3 && emCima(f,g))) fica.push(f);
        return fica.map(f => f.p);
      };
      for (const [id,o] of Object.entries(obj)) if (/^\+?Building$/.test(o?.type)) {
        const vistos = new Set([id]), fila = [o], ps = [];
        for (const x of fila) {
          for (const p of chao(x)) ps.push(p.map(a => { const r = a.map(q => q.slice(0,2)); if (r.length && !igual(r[0],r.at(-1))) r.push(r[0]); return r; }));
          if (x === o && ps.length) break; // o prédio já trouxe o contorno: as partes repetiriam
          for (const f of x.children || []) if (obj[f] && !vistos.has(f)) { vistos.add(f); fila.push(obj[f]); }
        }
        const properties = {id,...Object.fromEntries(Object.entries(o.attributes || {}).filter(([,x]) => x != null && typeof x !== "object"))};
        saida.push({type:"Feature",properties,geometry:ps.length ? ps.length === 1 ? {type:"Polygon",coordinates:ps[0]} : {type:"MultiPolygon",coordinates:ps} : null});
      }
    }
    if (!saida.length) throw Error("O arquivo CityJSON não tem edificações.");
    const c = +/(\d+)$/.exec(String(j.metadata?.referenceSystem || ""))?.[1]; if (!c) throw Error(SEM_REFERENCIA);
    return {type:"FeatureCollection",features:saida,crs:{type:"name",properties:{name:"EPSG:"+(COM_ALTITUDE[c] || c)}}};
  }
  // Cadastro de endereços do Censo (CNEFE, do IBGE): cada linha é um endereço, e a espécie diz se é domicílio
  // (1 e 2) ou outro uso (escola, saúde, comércio, igreja, obra), que entra sem morador.
  function doCenso(data) {
    const fs = data.features;
    if (!Array.isArray(fs) || !fs.length || !fs.every(f => /^[1-8]$/.test(f?.properties?.cod_especie || "") && f.properties.cod_setor)) return null;
    let domicilios = 0;
    for (const f of fs) {
      const p = f.properties, casa = p.cod_especie < 3, texto = (...c) => c.map(k => p[k]).filter(Boolean).join(" ");
      if (casa) domicilios++;
      f.properties = {cod_unico_endereco:p.cod_unico_endereco,cod_setor:p.cod_setor,cod_especie:p.cod_especie,
        endereco:texto("nom_tipo_seglogr","nom_titulo_seglogr","nom_seglogr","num_endereco","nom_comp_elem1","val_comp_elem1"),
        ...(p.dsc_estabelecimento ? {nome:p.dsc_estabelecimento} : {}),...(casa ? {} : {pessoas:0})};
    }
    return {domicilios,outros:fs.length-domicilios};
  }
  const SO_AREA = new Set(["aoi","flood","eligible"]), PONTOS = new Set(["destinations","buildings","blocks"]);
  const TIPOS = {roads:["LineString","MultiLineString"],destinations:["Point","Polygon","MultiPolygon"],buildings:["Point","Polygon","MultiPolygon"],
    blocks:["Point","LineString","MultiLineString","Polygon","MultiPolygon"]};
  const PEDE = {aoi:"polígonos (áreas fechadas)",flood:"polígonos (áreas fechadas)",eligible:"polígonos (áreas fechadas)",roads:"linhas",
    destinations:"pontos ou polígonos",buildings:"pontos ou polígonos",blocks:"pontos, linhas ou polígonos"};
  const igual = (a,b) => Math.abs(a[0]-b[0]) < 1e-8 && Math.abs(a[1]-b[1]) < 1e-8;
  // Fecha o anel que faltou fechar e tira ponto repetido em seguida: defeitos de exportação que não mudam o desenho.
  function arrumaAnel(r) {
    if (!Array.isArray(r) || !r.every(p => Array.isArray(p) && p.every(Number.isFinite))) return r;
    const s = r.filter((p,i) => !i || !igual(p,r[i-1]));
    if (s.length > 2 && igual(s[0],s.at(-1))) s[s.length-1] = s[0]; else if (s.length > 2) s.push(s[0]);
    return s;
  }
  // Mancha feita a partir de imagem: o contorno encosta em si mesmo, ou no próprio furo, num vértice. Separa ali, sem mudar
  // a área. Devolve os polígonos, ou null quando não há encontro assim ou quando o contorno se cruza de verdade.
  function separaPontas(aneis) {
    if (!Array.isArray(aneis) || !aneis.length || !aneis.every(r => Array.isArray(r) && r.length > 3 && r.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) && igual(r[0],r.at(-1)))) return null;
    const [ox,oy] = aneis[0][0], conta = r => { let s = 0; for (let i=1;i<r.length;i++) s += (r[i-1][0]-ox)*(r[i][1]-oy)-(r[i][0]-ox)*(r[i-1][1]-oy); return s/2; },
      chave = p => p[0]+","+p[1], sai = new Map(), lados = []; let repete = false;
    // área sempre à esquerda: contorno num sentido, furos no outro
    aneis.forEach((r,n) => {
      const l = conta(r) > 0 === !n ? r : [...r].reverse();
      for (let i=1;i<l.length;i++) { const k = chave(l[i-1]), lado = {a:l[i-1],b:l[i],usado:false}; lados.push(lado); if (sai.has(k)) { sai.get(k).push(lado); repete = true; } else sai.set(k,[lado]); }
    });
    if (!repete) return null;
    const fora = [], furos = [];
    for (const inicio of lados) {
      if (inicio.usado) continue;
      const volta = []; let l = inicio;
      while (l && !l.usado) {
        l.usado = true; volta.push(l.a);
        const de = Math.atan2(l.a[1]-l.b[1],l.a[0]-l.b[0]), giro = x => { const g = de-Math.atan2(x.b[1]-x.a[1],x.b[0]-x.a[0]); return g > 1e-12 ? g : g+2*Math.PI; };
        l = (sai.get(chave(l.b)) || []).filter(x => !x.usado).sort((x,y) => giro(x)-giro(y))[0];
      }
      // a volta ainda pode passar duas vezes pelo mesmo ponto: cada laço vira um contorno ou um furo
      const pilha = [], onde = new Map(), fecha = laco => { if (laco.length < 3) return; const r = [...laco,laco[0]], s = conta(r); if (s > 0) fora.push({r,s}); else if (s < 0) furos.push({r,s}); };
      for (const p of volta) {
        const k = chave(p);
        if (onde.has(k)) { const laco = pilha.splice(onde.get(k)); for (const q of laco) onde.delete(chave(q)); fecha(laco); }
        onde.set(k,pilha.length); pilha.push(p);
      }
      fecha(pilha);
    }
    // dono do furo: o menor contorno em volta de um ponto colado na borda, do lado da área. As faixas evitam comparar tudo com tudo
    const saida = fora.map(x => ({...x,furos:[]})), ys = saida.reduce((m,x) => { for (const p of x.r) { if (p[1] < m[0]) m[0] = p[1]; if (p[1] > m[1]) m[1] = p[1]; } return m; },[Infinity,-Infinity]),
      N = furos.length ? Math.min(4000,1+(lados.length>>3)) : 1, faixa = y => Math.min(N-1,Math.floor((y-ys[0])/(ys[1]-ys[0])*N)), faixas = Array.from({length:N},() => []); let soma = 0;
    if (furos.length) for (const x of saida) for (let i=1;i<x.r.length;i++) { const c = x.r[i-1], d = x.r[i]; for (let k=faixa(Math.min(c[1],d[1])),u=faixa(Math.max(c[1],d[1]));k<=u;k++) faixas[k].push([x,c,d]); }
    for (const f of furos) {
      const [a,b] = f.r, px = (a[0]+b[0])/2-(b[1]-a[1])*1e-6, py = (a[1]+b[1])/2+(b[0]-a[0])*1e-6, dentro = new Set();
      for (const [x,c,d] of faixas[faixa(py)] || []) if (c[1] > py !== d[1] > py && px < (d[0]-c[0])*(py-c[1])/(d[1]-c[1])+c[0]) { if (dentro.has(x)) dentro.delete(x); else dentro.add(x); }
      let dono = null; for (const x of dentro) if (!dono || x.s < dono.s) dono = x;
      if (!dono) return null;
      dono.furos.push(f.r);
    }
    for (const x of [...fora,...furos]) soma += x.s;
    const antes = aneis.reduce((s,r,n) => s+(n ? -1 : 1)*Math.abs(conta(r)),0);
    return saida.length && Math.abs(soma-antes) <= 1e-9*Math.abs(antes) ? saida.map(x => [x.r,...x.furos]) : null;
  }
  // Mapa do OpenStreetMap salvo por outro programa (QGIS, Geofabrik, overpass-turbo, osmnx): a mesma etiqueta
  // muda de coluna, e rio, trilho, praça e árvore vêm junto das ruas e das casas.
  const OSM_ID = ["osm_id","osm_way_id","@id","full_id","osmid"], ETIQUETA = {roads:"highway",buildings:"building"},
    RUA_GEOFABRIK = /^(?:(?:motorway|trunk|primary|secondary|tertiary)(?:_link)?|unclassified|residential|living_street|pedestrian|busway|service|track|bridleway|cycleway|footway|path|steps)$/,
    OUTRA_LINHA = ["waterway","railway","power","aeroway","aerialway","barrier","man_made","natural","boundary","landuse","leisure","fclass"];
  const doOSM = f => /^(?:node|way|relation)\/-?\d+$/.test(f.id || "") || OSM_ID.some(c => f.properties?.[c] != null);
  function comEtiquetas(f) {
    let p = f.properties || {};
    if (typeof p.other_tags === "string") {
      let t = {};
      if (p.other_tags[0] === "{") try { t = JSON.parse(p.other_tags); } catch (_) { /* cortado: fica sem */ }
      else for (const [,k,v] of p.other_tags.matchAll(/"((?:[^"\\]|\\.)*)"=>"((?:[^"\\]|\\.)*)"/g)) t[k] = v.replace(/\\(.)/g,"$1");
      p = {...t,...p};
    }
    if (p.tags && typeof p.tags === "object") p = {...p.tags,...p};
    if (typeof p.fclass === "string" && !p.highway && !p.building) {
      const c = p.fclass.replace(/_grade\d$/,"");
      if (RUA_GEOFABRIK.test(c)) p = {...p,highway:c}; else if (c === "building") p = {...p,building:p.type || "yes"};
    }
    const varias = Array.isArray(p.highway) ? p.highway[0] : /^\[\s*["']([^"']+)/.exec(p.highway || "")?.[1];
    if (varias) p = {...p,highway:varias};
    return p === f.properties ? f : {...f,properties:p};
  }
  // Nome da rua nas bases oficiais: cada órgão chama a coluna de um jeito, e o IBGE separa tipo, título e nome.
  const NOME_VIA = new Set(["nome","full_street_name","stname_label","nm_logradouro","nome_logradouro","nome_logra","no_logradouro","logradouro","nome_log","nmidelog","nome_rua","rua","nome_via","nm_via","calle","nombre_calle","nom_calle","nombre_via",
      "nombre","nomvial","nom_via","nom_voie","nomvoie","l_longmin","nom_1_gauche","nom_collaboratif_gauche","fullname","full_name","street_name","streetname","st_name","stname","road_name","roadname","rd_name","linear_name_full",
      "hblock","std_street","street","st_full","fullstname","strassenname","str_name","strname","straatnaam","denominazione","toponimo"]),
    PARTES_NOME = {nm_log:["nm_tip_log","nm_tit_log","nm_log"],nom_seglogr:["nom_tipo_seglogr","nom_titulo_seglogr","nom_seglogr"],street_nam:["pre_dir","street_nam","street_typ","suf_dir"],
      nmidelog:["cdidecat","nmidepre","nmidelog"]};
  function nomeDaVia(p) {
    if (!p || p.name) return "";
    const por = {}; for (const c in p) if (typeof p[c] === "string" && p[c].trim()) por[semAcento(c)] = p[c].trim();
    for (const c in PARTES_NOME) if (por[c]) return PARTES_NOME[c].map(c => por[c]).filter(Boolean).join(" ");
    for (const c of NOME_VIA) if (por[c] && !/^\d+$/.test(por[c])) return por[c]; // só números é código
    return "";
  }
  // Cadastro de edificações: moradores, domicílios e andares, com os nomes de coluna que as bases usam (N_MORADORES, NUM_PAV, stories).
  // Entram também os nomes oficiais da base francesa (NB_LOGTS, NB_ETAGES) e do padrão europeu INSPIRE (numberOfDwellings).
  const QTD = "(?:n|no|nr|nro|num|numero|qt|qtd|qtde|quant|quantidade|total|tot|nb|nombre|number)?_?(?:de_|d_|of_?)?",
    COLUNA_CASA = {pessoas:RegExp("^"+QTD+"(?:pessoas|pop|moradores|habitantes|residentes|populacao|poblacion|personas|residents|occupants|people|persons|einwohner|abitanti|inwoners)$"),
      moradias:RegExp("^"+QTD+"(?:domicilios|moradias|unidades_habitacionais|unidades_residenciais|economias|apartamentos|aptos|viviendas|logements|logts?|dwellings|dwelling_units|housing_units|unitsres|wohnungen)$"),
      "building:levels":RegExp("^"+QTD+"(?:pavimentos|pav|pavtos|andares|pisos|plantas|(?:floors|stories|storeys)(?:_?above_?ground)?|etages|geschosse|vollgeschosse)$|^building_l[evls]*$"),"building:flats":/^building_f[lats]*$/},
    TETO_CASA = {pessoas:20000,moradias:5000,"building:levels":170,"building:flats":5000};
  function daCasa(p) {
    let q = p;
    for (const c in p) {
      if (p[c] == null || p[c] === "" || typeof p[c] === "object") continue;
      const nome = semAcento(c), alvo = Object.keys(COLUNA_CASA).find(a => nome !== a && COLUNA_CASA[a].test(nome)), v = Number(String(p[c]).replace(",","."));
      if (!alvo || !Number.isFinite(v) || v < 0 || v > TETO_CASA[alvo] || alvo === "building:levels" && v < 1) continue;
      const tem = alvo === "pessoas" ? ["pessoas","population","ocupantes"] : [alvo];
      if (!Object.keys(q).some(k => tem.includes(k.trim().toLowerCase()) && q[k] != null && q[k] !== "")) q = {...q,[alvo]:v};
    }
    return q;
  }
  // Coluna com nome de altura que é outra coisa. Texto (camada do CAD, etapa da escola) nunca é altura. Número só deixa de valer nas ruas
  // quando menos de uma em dez fica no chão e quase nenhuma é ponte ou túnel: não existe cidade assim, e ali ele é a hierarquia da via.
  function semAltura(fs, kind) {
    const numero = /^\s*[-+]?\d+([.,]\d+)?(\s*[;-]\s*[-+]?\d+([.,]\d+)?)*\s*$/, sim = v => v && v !== "no";
    for (const {properties:p} of fs) for (const c of ["layer","level"]) if (p[c] != null && !numero.test(p[c])) delete p[c];
    const altas = fs.filter(({properties:p}) => Number(p.layer ?? 0) !== 0 || Number(p.level ?? 0) !== 0);
    if (kind !== "roads" || altas.some(doOSM) || 10*(fs.length-altas.length) >= fs.length || 2*altas.filter(({properties:p}) => sim(p.bridge) || sim(p.tunnel)).length >= altas.length) return;
    for (const f of altas) { delete f.properties.layer; delete f.properties.level; }
  }
  // Pontos de encontro: nome e capacidade, quando a base usa outra coluna (NO_ENTIDADE, libelle, school_name; aforo e vagas não contam como capacidade).
  // Devolve as colunas usadas, para a página dizer de onde leu.
  const NOME_PONTO = [/^(nom|nombre|denominacao|denominacion|denomination|designation|libelle|bezeichnung|titulo|title|label|local|lugar|abrigo|albergue|escola|escuela|shelter|equipamento)$/,/^(denominacao|denominacion|nome|nom|nombre|name|nm|no|ds|dsc)_|_(nome|nom|nombre|name)$/],
    OUTRO_NOME = /(^|_)(rua|via|logradouro|logr|street|road|calle|rue|bairro|barrio|district|distrito|munic|municipio|municipality|city|cidade|ciudad|commune|uf|estado|state|region|regiao|county|user|usuario|owner|arquivo|file|network|rede)(_|$)/,
    CAPACIDADE_PONTO = /^((capacidad|capacite(_d)?(_accueil)?|capacita|capienza|capaciteit|kapazitat|kapasite|kapasitas|kapacita|kapacitet|(capacidade|capacidad)(_(total|maxima))?|((total|max|maximum|evacuation|shelter)_)?capacity|max(imum)?_occupancy|lotacao(_maxima)?|daya_tampung)(_(de_)?(pessoas|personas|persons?|people|persone|personnes|personen|pers|kisi|hab|osob))?)$/,
    // quando não há coluna "nome": a que traz o nome do abrigo, ou o título em outra língua que começa ou acaba com "nome"
    NOME_LOCAL = [/^(abrigo|albergue|alojamiento|refugio|shelter|(evacuation|rest|relief|welfare|civil_defen[cs]e)_(cent(er|re)|shelter)|notunterkunft|notfalltreffpunkt|hebergement|centre?|center|centro|sede|obiekt|objekt|equipement|gymnase|facility|venue|site)(_|$)/,/^(denominazione|designacao|naimenovanie|ten|nazwa|nazev|nazov|nama|naam|naziv|denumire|namn|navn|nimi)(_|$)|_(adi|ad|adlari)$/,/^(название|наименование|назва|назив|اسم|نام|ชื่อ|ονομασία|όνομα|नाम|নাম)|(名|名称|名稱|명|이름|명칭)$/],
    NAO_LOCAL = /(^|_)(tipo|type|tip|typ|capac\w*|kapa\w*|address|endereco|direccion|adres\w*|adress\w*|codigo|code|cod|id|status|estado|situacao|data|date|fecha|tel\w*|fone|phone|obs\w*|n|no|num\w*|email|contact\w*|contato|duong|quan|huyen|tinh|ulic\w*|miast\w*|jalan|kota|kecamatan|kabupaten|kelurahan|desa|provinsi|gmin\w*|obec|okres|straat|gemeente|plaats|il|ilce|mahalle|sokak|stad|kommun\w*|gata)(_|$)|улиц|город|район|област|город|вулиц|міст|شارع|مدينة|محافظ|خیابان|شهر|استان|ถนน|อำเภอ|จังหวัด|ตำบล|οδού|δήμ|जिला|গ্রাম|জেলা|都道府県|市区町村|市町村|自治体|道府県|地区|城市|街道|[区區县縣省市]名|시도|시군구|읍면동|도로|행정/;
  function doPonto(fs) {
    const colunas = [...new Set(fs.flatMap(f => Object.keys(f.properties || {})))].map(c => ({c,n:semAcento(c)})), usadas = {}, valores = c => fs.map(f => String(f.properties?.[c] ?? "").trim());
    const usa = (para,c) => { usadas[para] = c; for (const f of fs) if (f.properties && String(f.properties[c] ?? "").trim()) f.properties[para] = String(f.properties[c]).trim(); };
    if (!colunas.some(x => x.n === "nome" || x.n === "name")) for (const r of NOME_PONTO) {
      // serve de nome a coluna com letras e que muda de um item para o outro
      const x = colunas.find(x => { if (!r.test(x.n) || OUTRO_NOME.test(x.n)) return false; const v = valores(x.c), com = v.filter(t => /\p{L}{2}/u.test(t) && !/^https?:/.test(t)); return com.length > fs.length/2 && new Set(com).size > fs.length/2; });
      if (x) { usa("nome",x.c); break; }
    }
    if (!usadas.nome && !colunas.some(x => x.n === "nome" || x.n === "name")) for (const r of NOME_LOCAL) {
      const x = colunas.find(({c,n}) => { const t = [n,String(c).trim().toLowerCase()]; if (!t.some(s => r.test(s)) || t.some(s => NAO_LOCAL.test(s) || OUTRO_NOME.test(s))) return false; const v = valores(c), com = v.filter(t => /\p{L}{2}|\p{L}\.\s*\p{L}|[\u1100-\uffdc]/u.test(t) && !/^https?:|^www\.|@/.test(t)); return com.length > fs.length/2 && new Set(com).size > fs.length/2; });
      if (x) { usa("nome",x.c); break; }
    }
    if (!colunas.some(x => x.n === "capacidade" || x.n === "capacity")) {
      const x = colunas.filter(x => CAPACIDADE_PONTO.test(x.n));
      if (x.length === 1 && valores(x[0].c).every(t => !gente(t) || /^\d+$/.test(gente(t)))) { usa("capacidade",x[0].c); for (const f of fs) if (f.properties?.capacidade !== undefined && (f.properties.capacidade = gente(f.properties.capacidade)) === "") delete f.properties.capacidade; }
    }
    return usadas.nome || usadas.capacidade ? usadas : null;
  }
  // Separa o que serve para a camada escolhida. O que fica de fora é contado, para a página avisar.
  function normaliza(data, kind) {
    const lista = data?.type === "FeatureCollection" ? data.features : data?.type === "Feature" ? [data] : Array.isArray(data?.coordinates) || Array.isArray(data?.geometries)
      ? [{type:"Feature",properties:{},geometry:data}] : null;
    if (!Array.isArray(lista)) throw Error("O arquivo não tem um mapa em GeoJSON.");
    if (lista.some(f => { let c = f?.geometry?.coordinates; while (Array.isArray(c)) c = c[0]; return typeof c === "string"; })) for (const f of lista) if (f?.geometry?.coordinates) f.geometry = {...f.geometry,coordinates:emNumero(f.geometry.coordinates)};
    const todas = []; let vazias = 0;
    const etiqueta = ETIQUETA[kind], abre = (f,g) => {
      if (!g) { vazias++; return; }
      if (g.type === "GeometryCollection") { if (g.geometries?.length) for (const x of g.geometries) abre(f,x); else vazias++; }
      else if (g.type === "MultiPoint" && Array.isArray(g.coordinates)) for (const c of g.coordinates) todas.push({...f,geometry:{type:"Point",coordinates:c}});
      else todas.push(g === f.geometry ? f : {...f,geometry:g});
    };
    for (const f of lista) { if (!f || typeof f !== "object") throw Error("O arquivo não tem um mapa em GeoJSON."); const x = etiqueta && doOSM(f) ? comEtiquetas(f) : f; abre(x,x.geometry); }
    const aceitos = SO_AREA.has(kind) ? ["Polygon","MultiPolygon"] : TIPOS[kind] || [];
    let boas = todas.filter(f => aceitos.includes(f.geometry.type));
    if (etiqueta) {
      const tem = f => f.properties?.[etiqueta] && f.properties[etiqueta] !== "no";
      if (boas.some(tem)) boas = boas.filter(f => tem(f) || !doOSM(f));
      else if (kind === "roads" && boas.length && boas.every(f => doOSM(f) && OUTRA_LINHA.some(c => f.properties[c])))
        throw Error("Este arquivo do OpenStreetMap não tem ruas: as linhas dele são de outro tipo, como rio, trilho ou muro. Confira a camada escolhida.");
    }
    if (kind === "buildings") for (const f of boas) f.properties = daCasa(f.properties || {});
    if (kind === "roads") for (const f of boas) { const name = nomeDaVia(f.properties); if (name) f.properties = {...f.properties,name}; }
    // contorno desenhado como linha fechada vale como área quando o arquivo não traz polígono
    if (!boas.length && SO_AREA.has(kind)) boas = todas.filter(f => { const c = f.geometry.coordinates; return f.geometry.type === "LineString" && Array.isArray(c) && c.length > 3 && igual(c[0],c.at(-1)); })
      .map(f => ({...f,geometry:{type:"Polygon",coordinates:[f.geometry.coordinates]}}));
    if (!boas.length && todas.length) throw Error(`O arquivo não tem ${PEDE[kind] || "desenhos"}, que é o que esta camada usa. Confira a camada escolhida.`);
    for (const f of boas) {
      const g = f.geometry;
      if (g.type === "Polygon" && Array.isArray(g.coordinates)) f.geometry = {...g,coordinates:g.coordinates.map(arrumaAnel)};
      else if (g.type === "MultiPolygon" && Array.isArray(g.coordinates)) f.geometry = {...g,coordinates:g.coordinates.map(p => Array.isArray(p) ? p.map(arrumaAnel) : p)};
    }
    const base = data.type === "FeatureCollection" ? data : {type:"FeatureCollection"};
    return {data:{...base,features:boas},fora:todas.length-boas.length,vazias};
  }
  // Erro do programa, ou de um leitor de fora (Shapefile, GeoTIFF), vira um recado; o original fica no console.
  const DANIFICADO = "O arquivo está incompleto ou danificado. Baixe ou exporte de novo e envie outra vez.",
    tecnico = e => !(e instanceof Error) || e.name !== "Error";
  function semTecnico(e, deFora = false) {
    if (!deFora && !tecnico(e)) return e;
    if (typeof console !== "undefined") console.warn(e);
    return Error(/^Not(?:Readable|Found)/.test(e?.name) ? "O navegador não conseguiu abrir o arquivo. Se ele mudou ou está só na nuvem, salve uma cópia no aparelho e escolha de novo."
      : /allocation|memory/i.test(e?.message) ? "Faltou memória para abrir este arquivo. No QGIS, recorte a camada pela região que interessa e envie o arquivo menor."
      : /compression/i.test(e?.message) ? "Este GeoTIFF usa uma compactação que a página não lê. No QGIS, exporte de novo com compactação DEFLATE ou LZW e envie o arquivo novo." : DANIFICADO);
  }
  function erroDoItem(e, i) {
    if (tecnico(e)) return Error(`O item ${i+1} do arquivo está com o desenho incompleto. Corrija esse item e envie de novo.`);
    if (/estrutura GeoJSON correta/.test(e.message)) return Error(`O item ${i+1} do arquivo tem coordenada que não é longitude e latitude em graus (WGS84). Corrija esse item e envie de novo.`);
    return Error(`${e.message} Confira o item ${i+1} do arquivo.`);
  }
  // Uma edificação com contorno defeituoso não derruba a base inteira: entra como ponto. Nas demais
  // camadas o defeito é recusado, com o número do item, porque mudaria a área sem ninguém ver.
  function confere(data, kind, E, separado = false) {
    // o primeiro vértice basta para reconhecer metros sem referência e latitude/longitude trocadas
    let c = data.features?.[0]?.geometry?.coordinates;
    while (Array.isArray(c?.[0])) c = c[0];
    if (!data.crs && Array.isArray(c) && c.length > 1 && c.every(Number.isFinite)) {
      if (Math.abs(c[0]) > 1000 || Math.abs(c[1]) > 1000) throw Error("As coordenadas parecem estar em metros (UTM), sem dizer a referência. No QGIS, exporte de novo em EPSG:4326 e envie outra vez.");
      if (Math.abs(c[1]) > 90 && Math.abs(c[1]) <= 180 && Math.abs(c[0]) <= 90) throw Error("Latitude e longitude parecem trocadas neste arquivo. Inverta as duas e importe de novo.");
    }
    try { return {data:E.validate(data,kind),pontos:0}; }
    catch (erro) {
      const fs = data.features || []; let separou = false;
      if (!separado) for (const f of fs) {
        const g = f?.geometry; if (g?.type !== "Polygon" && g?.type !== "MultiPolygon") continue;
        try { E.validate({type:"FeatureCollection",features:[f]},kind); } catch (_) {
          const partes = g.type === "Polygon" ? [g.coordinates] : g.coordinates, novas = Array.isArray(partes) ? partes.map(p => separaPontas(p)) : [];
          if (!novas.some(Boolean)) continue;
          const c = novas.flatMap((n,i) => n || [partes[i]]); f.geometry = c.length === 1 ? {type:"Polygon",coordinates:c[0]} : {type:"MultiPolygon",coordinates:c}; separou = true;
        }
      }
      if (separou) return confere(data,kind,E,true);
      if (fs.length < 2) throw /estrutura GeoJSON correta/.test(erro.message) && fs.length ? erroDoItem(erro,0) : erro;
      let pontos = 0;
      for (const [i,f] of fs.entries()) try { E.validate({type:"FeatureCollection",features:[f]},kind); }
      catch (e) {
        const c = (f.geometry?.type === "Polygon" ? f.geometry.coordinates?.[0] : f.geometry?.type === "MultiPolygon" ? f.geometry.coordinates?.[0]?.[0] : null) || [];
        const ok = kind === "buildings" && c.length && c.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
        if (!ok) throw erroDoItem(e,i);
        f.geometry = {type:"Point",coordinates:[0,1].map(k => c.reduce((s,p) => s+p[k],0)/c.length)}; pontos++;
      }
      if (!pontos) throw erro;
      return {data:E.validate(data,kind),pontos};
    }
  }
  // Arquivo do município inteiro: fica só o que toca a caixa (área marcada, com volta). Item inteiro, sem cortar o desenho.
  // Abaixo destes tamanhos a camada entra completa, como veio.
  const MB = 1024*1024, SEM_RECORTE = 25*MB, COM_RECORTE = 150*MB;
  function soDaArea(data, kind, caixa, forca) {
    let vertices = 0;
    const [w,s,e,n] = caixa, dentro = data.features.filter(f => {
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity, ruim = false;
      (function anda(x) {
        if (!Array.isArray(x)) { ruim = true; return; }
        if (!Array.isArray(x[0])) {
          vertices++;
          if (!Number.isFinite(x[0]) || !Number.isFinite(x[1])) ruim = true;
          a = Math.min(a,x[0]); c = Math.max(c,x[0]); b = Math.min(b,x[1]); d = Math.max(d,x[1]);
        } else x.forEach(anda);
      })(f.geometry?.coordinates);
      return ruim || a <= e && c >= w && b <= n && d >= s; // item com defeito segue para a conferência, que explica
    });
    const grande = forca || vertices > (kind === "buildings" ? 2000000 : 500000) || data.features.length > 60000;
    return grande && dentro.length < data.features.length ? {data:{...data,features:dentro},longe:data.features.length-dentro.length} : {data,longe:0};
  }
  // ---- Descompactadores que o navegador não traz: Zstandard (RFC 8878), Snappy e LZ4 ----
  const RUIM_ZSTD = () => Error(DANIFICADO), log2 = x => 31-Math.clz32(x);
  // Tabela FSE a partir das probabilidades: símbolo, bits a ler e base do próximo estado.
  function tabelaFSE(prob, al) {
    const n = 1<<al, sim = new Uint8Array(n), bits = new Uint8Array(n), base = new Uint16Array(n), prox = []; let alto = n-1, p = 0;
    prob.forEach((q,s) => { if (q === -1) { sim[alto--] = s; prox[s] = 1; } else prox[s] = q; });
    prob.forEach((q,s) => { for (let i=0;i<q;i++) { sim[p] = s; do p = p+(n>>1)+(n>>3)+3 & n-1; while (p > alto); } });
    if (p) throw RUIM_ZSTD();
    for (let i=0;i<n;i++) { const x = prox[sim[i]]++; bits[i] = al-log2(x); base[i] = (x<<bits[i])-n; }
    return {al,sim,bits,base};
  }
  const FSE_PADRAO = [ // literais, distâncias e cópias
    tabelaFSE([4,3,2,2,2,2,2,2,2,2,2,2,2,1,1,1,2,2,2,2,2,2,2,2,2,3,2,1,1,1,1,1,-1,-1,-1,-1],6),
    tabelaFSE([1,1,1,1,1,1,2,2,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,-1,-1,-1,-1,-1],5),
    tabelaFSE([1,4,3,2,2,2,2,2,2,...Array(37).fill(1),-1,-1,-1,-1,-1,-1,-1],6)],
    ZL = [[...Array(16).keys(),16,18,20,22,24,28,32,40,48,64,128,256,512,1024,2048,4096,8192,16384,32768,65536],[...Array(16).fill(0),1,1,1,1,2,2,3,3,4,6,7,8,9,10,11,12,13,14,15,16]],
    ZM = [[...Array(32).keys()].map(x => x+3).concat([35,37,39,41,43,47,51,59,67,83,99,131,259,515,1027,2051,4099,8195,16387,32771,65539]),[...Array(32).fill(0),1,1,1,1,2,2,3,3,4,4,5,7,8,9,10,11,12,13,14,15,16]];
  // Soma de conferência do Zstandard: os 32 bits baixos do XXH64
  function xxh64(b) {
    const M = 2n**64n-1n, [A,B,C,D,E] = [0x9E3779B185EBCA87n,0xC2B2AE3D27D4EB4Fn,0x165667B19E3779F9n,0x85EBCA77C2B2AE63n,0x27D4EB2F165667C5n], v = new DataView(b.buffer,b.byteOffset,b.byteLength), n = b.length,
      gira = (x,k) => (x<<k | x>>64n-k) & M, passo = (a,x) => gira(a+x*B & M,31n)*A & M; let p = 0, h;
    if (n < 32) h = E; else {
      const s = [A+B & M,B,0n,M-A+1n]; for (;p+32<=n;p+=32) for (let i=0;i<4;i++) s[i] = passo(s[i],v.getBigUint64(p+8*i,true));
      h = gira(s[0],1n)+gira(s[1],7n)+gira(s[2],12n)+gira(s[3],18n) & M; for (const x of s) h = (h^passo(0n,x))*A+D & M;
    }
    h = h+BigInt(n) & M;
    for (;p+8<=n;p+=8) h = gira(h^passo(0n,v.getBigUint64(p,true)),27n)*A+D & M;
    if (p+4 <= n) { h = gira(h^BigInt(v.getUint32(p,true))*A & M,23n)*B+C & M; p += 4; }
    for (;p<n;p++) h = gira(h^BigInt(b[p])*E & M,11n)*A & M;
    h = (h^h>>33n)*B & M; h = (h^h>>29n)*C & M; return Number((h^h>>32n) & 0xFFFFFFFFn);
  }
  function deZstd(b, limite = RELEVO_MAX) {
    let out = new Uint8Array(Math.min(limite,Math.max(1024,b.length*4))), o = 0, p = 0;
    const u = (q,n) => { let x = 0; if (q+n > b.length) throw RUIM_ZSTD(); for (let i=n-1;i>=0;i--) x = x*256+b[q+i]; return x; },
      cabe = n => { if (o+n <= out.length) return; if (o+n > limite) throw Error(ZIP_GRANDE); const m = new Uint8Array(Math.min(limite,Math.max(o+n,out.length*2))); m.set(out); out = m; };
    // Leitura de trás para a frente: o último bit 1 marca o fim; passar do começo devolve zeros e deixa pos negativa.
    const deTras = (ini,fim) => {
      if (fim <= ini || fim > b.length || !b[fim-1]) throw RUIM_ZSTD();
      const r = {pos:(fim-ini-1)*8+log2(b[fim-1]),le(n) {
        if (n > 24) { const alto = r.le(n-16); return alto*65536+r.le(16); }
        r.pos -= n; let q = r.pos, m = n, corta = 0; if (q < 0) { corta = -q; m = n+q; q = 0; if (m <= 0) return 0; }
        const k = ini+(q>>3), x = (b[k] | (k+1 < fim ? b[k+1]<<8 : 0) | (k+2 < fim ? b[k+2]<<16 : 0) | (k+3 < fim ? b[k+3]<<24 : 0))>>>(q&7);
        return (x & (1<<m)-1)<<corta;
      }};
      return r;
    };
    // Descrição de uma tabela FSE no começo de um trecho; devolve a tabela e onde ela acaba.
    const leFSE = (ini,fim,maxAl,maxSim) => {
      let bit = ini*8; const olha = n => { const k = bit>>3; return ((k < fim ? b[k] : 0) | (k+1 < fim ? b[k+1]<<8 : 0) | (k+2 < fim ? b[k+2]<<16 : 0))>>>(bit&7) & (1<<n)-1; };
      const al = olha(4)+5; bit += 4; if (al > maxAl) throw RUIM_ZSTD(); let resta = 1<<al; const prob = [];
      while (resta > 0) {
        if (prob.length > maxSim || bit > fim*8) throw RUIM_ZSTD();
        const n = log2(resta+1)+1, meio = (1<<n-1)-1, curto = (1<<n)-2-resta; let x = olha(n); // (2^n − 1) − (resta + 1)
        if ((x & meio) < curto) { bit += n-1; x &= meio; } else { bit += n; if (x > meio) x -= curto; }
        const q = x-1; prob.push(q); resta -= Math.abs(q);
        if (q === 0) for (let z=3;z === 3;) { z = olha(2); bit += 2; for (let i=0;i<z;i++) prob.push(0); }
      }
      if (resta || prob.length > maxSim+1) throw RUIM_ZSTD(); const q = bit+7>>3; if (q > fim) throw RUIM_ZSTD();
      return [tabelaFSE(prob,al),q];
    };
    const leHuffman = (ini,fim) => {
      const h = u(ini,1), w = []; let q = ini+1;
      if (h >= 128) { for (let i=0;i<h-127;i++) w.push(i&1 ? u(q+(i>>1),1)&15 : u(q+(i>>1),1)>>4); q += h-126>>1; }
      else {
        const ate = q+h; if (ate > fim) throw RUIM_ZSTD(); const [t,d] = leFSE(q,ate,6,255), r = deTras(d,ate); let x = r.le(t.al), y = r.le(t.al);
        for (;;) {
          if (w.length > 254) throw RUIM_ZSTD();
          w.push(t.sim[x]); x = t.base[x]+r.le(t.bits[x]); if (r.pos < 0) { w.push(t.sim[y]); break; }
          w.push(t.sim[y]); y = t.base[y]+r.le(t.bits[y]); if (r.pos < 0) { w.push(t.sim[x]); break; }
        }
        q = ate;
      }
      const soma = w.reduce((s,x) => s+(x ? 1<<x-1 : 0),0); if (!soma) throw RUIM_ZSTD();
      const max = log2(soma)+1, falta = (1<<max)-soma; if (max > 11 || falta & falta-1) throw RUIM_ZSTD(); w.push(log2(falta)+1);
      const sim = new Uint8Array(1<<max), bits = new Uint8Array(1<<max); let k = 0;
      for (let g=1;g<=max;g++) w.forEach((x,s) => { if (x === g) { const n = 1<<g-1; sim.fill(s,k,k+n); bits.fill(max+1-g,k,k+n); k += n; } });
      return [{max,sim,bits},q];
    };
    const fluxo = (t,ini,fim,saida,de,ate) => {
      if (fim <= ini || fim > b.length || !b[fim-1]) throw RUIM_ZSTD();
      let pos = (fim-ini-1)*8+log2(b[fim-1]); const {max,sim,bits} = t, m = (1<<max)-1;
      for (let i=de;i<ate;i++) {
        const q = pos-max; let x;
        if (q >= 0) { const k = ini+(q>>3); x = (b[k] | b[k+1]<<8 | b[k+2]<<16)>>>(q&7) & m; } // passar do fim do trecho só traz bits que a máscara tira
        else x = ((b[ini] | (ini+1 < fim ? b[ini+1]<<8 : 0))<<-q) & m;
        saida[i] = sim[x]; pos -= bits[x]; if (pos < 0) throw RUIM_ZSTD();
      }
      if (pos) throw RUIM_ZSTD();
    };
    while (p < b.length) {
      const marca = u(p,4); p += 4;
      if (marca >= 0x184D2A50 && marca <= 0x184D2A5F) { p += 4+u(p,4); continue; }
      if (marca !== 0xFD2FB528) throw RUIM_ZSTD();
      const d = u(p++,1), um = d>>5&1; if (!um) p++; if (d&3) { const n = [0,1,2,4][d&3]; if (u(p,n)) throw RUIM_ZSTD(); p += n; }
      const nt = [um,2,4,8][d>>6]; if (nt) { const t = u(p,nt)+(nt === 2 ? 256 : 0); p += nt; if (t > limite) throw Error(ZIP_GRANDE); cabe(t); }
      let huff = null, tab = [null,null,null]; const rep = [1,4,8], inicio = o;
      for (let fimDoQuadro=false;!fimDoQuadro;) {
        const h = u(p,3), tipo = h>>1&3, tam = h>>3; p += 3; fimDoQuadro = !!(h&1);
        if (tipo === 3) throw RUIM_ZSTD();
        if (tipo === 1) { cabe(tam); out.fill(u(p++,1),o,o+tam); o += tam; continue; }
        const fim = p+tam; if (fim > b.length) throw RUIM_ZSTD();
        if (tipo === 0) { cabe(tam); out.set(b.subarray(p,fim),o); o += tam; p = fim; continue; }
        // literais
        const l0 = u(p,1), lt = l0&3, sf = l0>>2&3; let lit, q = p;
        if (lt < 2) {
          const n = sf === 1 ? 2 : sf === 3 ? 3 : 1, x = u(p,n)>>(n === 1 ? 3 : 4); q += n; if (x > 1<<17) throw RUIM_ZSTD();
          if (lt) lit = new Uint8Array(x).fill(u(q++,1)); else { lit = b.subarray(q,q+x); q += x; }
        } else {
          const n = [3,3,4,5][sf], k = [10,10,14,18][sf], x = u(p,n), grande = 2**k, gera = Math.floor(x/16)%grande, comp = Math.floor(x/16/grande); q += n; const ate = q+comp; if (ate > fim || gera > 1<<17) throw RUIM_ZSTD();
          if (lt === 2) [huff,q] = leHuffman(q,ate); if (!huff) throw RUIM_ZSTD(); lit = new Uint8Array(gera);
          if (!sf) fluxo(huff,q,ate,lit,0,gera);
          else { const parte = gera+3>>2; let a = q+6; for (let i=0;i<4;i++) { const z = i < 3 ? a+u(q+2*i,2) : ate; if (z > ate) throw RUIM_ZSTD(); fluxo(huff,a,z,lit,Math.min(gera,i*parte),i < 3 ? Math.min(gera,(i+1)*parte) : gera); a = z; } }
          q = ate;
        }
        // sequências: quantos literais copiar, de que distância e quanto repetir
        let ns = u(q++,1); if (ns > 127) ns = ns < 255 ? (ns-128<<8)+u(q++,1) : (q += 2,u(q-2,2)+0x7F00);
        let il = 0;
        if (ns) {
          const modos = u(q++,1);
          [[6,9,35],[4,8,31],[2,9,52]].forEach(([des,al,max],i) => {
            const m = modos>>des&3;
            if (m === 0) tab[i] = FSE_PADRAO[i]; else if (m === 1) { const s = u(q++,1); if (s > max) throw RUIM_ZSTD(); tab[i] = {al:0,sim:[s],bits:[0],base:[0]}; }
            else if (m === 2) [tab[i],q] = leFSE(q,fim,al,max); else if (!tab[i]) throw RUIM_ZSTD();
          });
          const r = deTras(q,fim), [L,O,M] = tab; let l = r.le(L.al), f = r.le(O.al), m = r.le(M.al);
          for (let i=0;i<ns;i++) {
            const co = O.sim[f], cm = M.sim[m], cl = L.sim[l]; const val = 2**co+r.le(co), nm = ZM[0][cm]+r.le(ZM[1][cm]), nl = ZL[0][cl]+r.le(ZL[1][cl]);
            let dist; if (val > 3) { dist = val-3; rep[2] = rep[1]; rep[1] = rep[0]; rep[0] = dist; }
            else { const k = val-1+(nl ? 0 : 1); dist = k < 3 ? rep[k] : rep[0]-1; if (k > 1) rep[2] = rep[1]; if (k) { rep[1] = rep[0]; rep[0] = dist; } }
            if (i < ns-1) { l = L.base[l]+r.le(L.bits[l]); m = M.base[m]+r.le(M.bits[m]); f = O.base[f]+r.le(O.bits[f]); }
            if (r.pos < 0 || il+nl > lit.length || !(dist > 0) || dist > o+nl-inicio) throw RUIM_ZSTD();
            cabe(nl+nm); for (let k=0;k<nl;k++) out[o++] = lit[il++];
            if (dist >= nm) { out.copyWithin(o,o-dist,o-dist+nm); o += nm; } else for (let k=0;k<nm;k++,o++) out[o] = out[o-dist];
          }
          if (r.pos) throw RUIM_ZSTD();
        }
        const resto = lit.length-il; cabe(resto); out.set(lit.subarray(il),o); o += resto; p = fim;
      }
      if (d>>2&1) { if (u(p,4) !== xxh64(out.subarray(inicio,o))) throw RUIM_ZSTD(); p += 4; }
    }
    return out.slice(0,o);
  }
  function deSnappy(b) {
    let p = 0, n = 0, m = 1; for (;;) { const x = b[p++]; n += (x&127)*m; m *= 128; if (x < 128) break; if (!(p < 6)) throw RUIM_ZSTD(); }
    if (n > ZIP_MAX) throw Error(ZIP_GRANDE); const out = new Uint8Array(n); let o = 0;
    while (p < b.length) {
      const c = b[p++], t = c&3; let k, d;
      if (!t) { k = c>>2; if (k > 59) { const q = k-59; k = 0; for (let i=q-1;i>=0;i--) k = k*256+b[p+i]; p += q; } k++; if (p+k > b.length || o+k > n) throw RUIM_ZSTD(); out.set(b.subarray(p,p+k),o); p += k; o += k; continue; }
      if (t === 1) { k = (c>>2&7)+4; d = (c>>5)*256+b[p++]; } else { k = (c>>2)+1; d = b[p]+b[p+1]*256+(t === 3 ? b[p+2]*65536+b[p+3]*2**24 : 0); p += t === 3 ? 4 : 2; }
      if (!(d > 0) || d > o || o+k > n) throw RUIM_ZSTD(); for (let i=0;i<k;i++,o++) out[o] = out[o-d];
    }
    if (o !== n) throw RUIM_ZSTD(); return out;
  }
  function deLZ4(b, n) {
    const out = new Uint8Array(n); let p = 0, o = 0; const mais = k => { if (k === 15) for (let x=255;x === 255;) { x = b[p++]; if (x === undefined) throw RUIM_ZSTD(); k += x; } return k; };
    while (p < b.length) {
      const c = b[p++], l = mais(c>>4); if (p+l > b.length || o+l > n) throw RUIM_ZSTD(); out.set(b.subarray(p,p+l),o); p += l; o += l; if (p >= b.length) break;
      const d = b[p]+b[p+1]*256; p += 2; const k = mais(c&15)+4; if (!(d > 0) || d > o || o+k > n) throw RUIM_ZSTD(); for (let i=0;i<k;i++,o++) out[o] = out[o-d];
    }
    if (o !== n) throw RUIM_ZSTD(); return out;
  }
  // ---- Recorte do OpenStreetMap em .pbf (Geofabrik, BBBike, osmium). Devolve os mesmos elementos do .osm, só os da camada e da área. ----
  async function dePBF(b, etiqueta, caixa) {
    const RUIM = () => Error("O recorte .pbf do OpenStreetMap está incompleto ou com erro. Baixe de novo e envie outra vez."), texto = new TextDecoder();
    // percorre os campos de uma mensagem: número do campo e valor (número, ou [começo, fim])
    let P = 0; const varint = d => { const p = d[P]; if (p < 128) { P++; return p; } let x = 0, m = 1; const de = P; for (;;) { const c = d[P++]; if (c === undefined || m > 2**63) throw RUIM(); x += (c&127)*m; if (c < 128) break; m *= 128; }
      if (m < 2**63) return x; let y = 0n; for (let i=P-1;i>=de;i--) y = y<<7n | BigInt(d[i]&127); return Number(BigInt.asIntN(64,y)); }, // dez bytes: inteiro negativo
      zz = x => x%2 ? -(x+1)/2 : x/2,
      campos = (d,ini,fim,f) => { let q = ini; while (q < fim) { P = q; const k = varint(d), t = k&7, n = Math.floor(k/8); let v; if (t === 0) v = varint(d); else if (t === 2) { const z = varint(d); v = [P,P+z]; P += z; } else if (t === 1) P += 8; else if (t === 5) P += 4; else throw RUIM(); if (P > fim) throw RUIM(); q = P; f(n,v); } },
      lista = (d,[a,z],f = x => x) => { const r = []; P = a; while (P < z) r.push(f(varint(d))); return r; }, soma = r => { for (let i=1;i<r.length;i++) r[i] += r[i-1]; return r; };
    const blocos = []; for (let p=0;p<b.length;) {
      if (p+4 > b.length) throw RUIM(); const n = b[p]*2**24+(b[p+1]<<16 | b[p+2]<<8 | b[p+3]); p += 4; let tipo = "", tam = 0; if (n > 65536 || p+n > b.length) throw RUIM();
      campos(b,p,p+n,(k,v) => { if (k === 1) tipo = texto.decode(b.subarray(...v)); else if (k === 3) tam = v; }); p += n; if (p+tam > b.length) throw RUIM(); if (tipo === "OSMData") blocos.push({ini:p,fim:p+tam,tem:null}); p += tam;
    }
    const abre = async x => { let d = null, comp = null, tam = 0; campos(b,x.ini,x.fim,(k,v) => { if (k === 1) d = b.subarray(...v); else if (k === 2) tam = Math.min(v,2**26); else if (k >= 3 && k !== 5 && Array.isArray(v)) comp = [k,v]; });
      if (d) return d; if (!comp) throw RUIM(); const [k,[a,z]] = comp; if (k === 7) return deZstd(b.subarray(a,z),2**26); if (k === 6) return deLZ4(b.subarray(a,z),tam); if (k !== 3) throw Error("Este recorte .pbf usa uma compactação que a página não lê. Baixe a versão comum, ou use Baixar ruas e edificações do OpenStreetMap.");
      return itemZip(b,{sinais:0,metodo:8,ini:a+2,comp:z-a-6},2**26).catch(() => { throw RUIM(); }); }; // zlib: 2 bytes de cabeçalho e 4 de conferência
    // uma volta pelo arquivo, só nos blocos que têm o tipo pedido: 1 pontos, 2 linhas, 3 relações
    const volta = async (tipo,faz) => { for (const x of blocos) {
      if (x.tem && !x.tem.has(tipo)) continue; const d = await abre(x), S = [], G = []; let gr = 100, la0 = 0, lo0 = 0; const tem = x.tem || new Set();
      campos(d,0,d.length,(k,v) => { if (k === 1) campos(d,...v,(_,s) => S.push(s)); else if (k === 2) G.push(v); else if (k === 17) gr = v; else if (k === 19) la0 = v; else if (k === 20) lo0 = v; });
      const s = i => { const v = S[i]; if (v === undefined) throw RUIM(); return typeof v === "string" ? v : S[i] = texto.decode(d.subarray(...v)); }, tags = (k,v) => k?.length ? Object.fromEntries(k.map((x,i) => [s(x),s(v[i])])) : null, g = (x,x0) => Math.round((x0+gr*x)/100)/1e7;
      for (const grupo of G) campos(d,...grupo,(k,v) => {
        const t = k === 1 || k === 2 ? 1 : k-1; if (t > 3) return; tem.add(t); if (t !== tipo) return; const c = {}; campos(d,...v,(n,x) => { c[n] = x; });
        if (k === 2) { const id = soma(lista(d,c[1],zz)), la = soma(lista(d,c[8],zz)), lo = soma(lista(d,c[9],zz)), kv = c[10] ? lista(d,c[10]) : null; if (la.length !== id.length || lo.length !== id.length) throw RUIM(); let j = 0;
          for (let i=0;i<id.length;i++) { let de = j; if (kv) { while (kv[j]) j += 2; j++; } const ate = j-1; faz(id[i],g(la[i],la0),g(lo[i],lo0),() => { if (!kv || de >= ate) return null; const r = {}; for (;de<ate;de+=2) r[s(kv[de])] = s(kv[de+1]); return r; }); } }
        else if (k === 1) faz(zz(c[1]),g(zz(c[8]),la0),g(zz(c[9]),lo0),() => c[2] ? tags(lista(d,c[2]),lista(d,c[3])) : null);
        else { const ch = c[2] ? lista(d,c[2]) : [], va = c[3] ? lista(d,c[3]) : [], et = ch.some(i => s(i) === etiqueta), T = () => tags(ch,va);
          if (k === 3) faz(c[1],et,() => c[8] ? soma(lista(d,c[8],zz)) : [],T);
          else faz(c[1],et,() => { const m = c[9] ? soma(lista(d,c[9],zz)) : [], tp = c[10] ? lista(d,c[10]) : [], r = c[8] ? lista(d,c[8]) : []; return m.map((ref,i) => ({type:["node","way","relation"][tp[i]],ref,role:s(r[i])})); },T); }
      });
      x.tem = tem; } };
    const f = caixa && [caixa[0]-.05,caixa[1]-.05,caixa[2]+.05,caixa[3]+.05], perto = new Set(), tocam = new Set(), linhas = new Map(), nos = new Map(), rels = []; let vistas = 0;
    if (f) await volta(1,(id,la,lo) => { if (lo >= f[0] && lo <= f[2] && la >= f[1] && la <= f[3]) perto.add(id); });
    await volta(2,(id,et,refs,T) => { if (et) vistas++; if (f && !(et || etiqueta === "building")) return; if (!f && !et) return; const r = refs(); if (f && !r.some(x => perto.has(x))) return; if (et) linhas.set(id,{type:"way",id,nodes:r,tags:T()}); else tocam.add(id); });
    // prédio com pátio é uma relação: o contorno e o buraco são linhas sem etiqueta
    if (etiqueta === "building") {
      const faltam = new Set(); await volta(3,(id,et,mem,T) => { if (!et) return; vistas++; const m = mem(); if (f && !m.some(x => x.type === "way" && (tocam.has(x.ref) || linhas.has(x.ref)))) return; rels.push({type:"relation",id,members:m,tags:T()}); for (const x of m) if (x.type === "way" && !linhas.has(x.ref)) faltam.add(x.ref); });
      if (faltam.size) await volta(2,(id,et,refs,T) => { if (faltam.has(id)) linhas.set(id,{type:"way",id,nodes:refs(),tags:T() || {}}); });
    }
    if (!linhas.size) throw Error(vistas ? "Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município." : etiqueta === "building" ? "Este recorte do OpenStreetMap não tem edificações." : "Este recorte do OpenStreetMap não tem ruas.");
    const quer = new Set(); for (const l of linhas.values()) for (const x of l.nodes) quer.add(x);
    await volta(1,(id,lat,lon,T) => { if (quer.has(id)) { const tags = T(); nos.set(id,{type:"node",id,lat,lon,...(tags ? {tags} : {})}); } });
    return {elements:[...nos.values(),...linhas.values(),...rels],longe:Math.max(0,vistas-rels.length-[...linhas.values()].filter(l => l.tags[etiqueta]).length)};
  }
  // ---- GeoParquet (Overture, cadastros e bases abertas): lê as colunas simples e a geometria em WKB ----
  async function deParquet(b, caixa, kind, lerShape) {
    const RUIM = () => Error("O arquivo Parquet está incompleto ou com erro. Baixe ou exporte de novo e envie outra vez."), v = new DataView(b.buffer,b.byteOffset,b.byteLength), texto = new TextDecoder(), fim = b.length-8;
    if (fim < 4 || String.fromCharCode(...b.subarray(-4)) !== "PAR1") throw RUIM();
    // cabeçalhos em Thrift compacto: cada estrutura vira {número do campo: valor}
    const thrift = p => {
      const vi = () => { let x = 0, m = 1; for (;;) { const c = b[p++]; if (c === undefined || m > 2**70) throw RUIM(); x += (c&127)*m; if (c < 128) return x; m *= 128; } }, zz = () => { const x = vi(); return x%2 ? -(x+1)/2 : x/2; };
      const val = t => { if (t === 1 || t === 2) return t === 1; if (t === 3) return b[p++]<<24>>24; if (t < 7) return zz(); if (t === 7) { p += 8; return v.getFloat64(p-8,true); } if (t === 8) { const n = vi(); p += n; if (p > b.length) throw RUIM(); return b.subarray(p-n,p); }
        if (t === 9 || t === 10) { const h = b[p++], n = h>>4 === 15 ? vi() : h>>4, r = []; if (n > b.length) throw RUIM(); for (let i=0;i<n;i++) r.push((h&15) < 3 ? b[p++] === 1 : val(h&15)); return r; }
        if (t === 11) { const n = vi(), r = []; if (n) { const h = b[p++]; for (let i=0;i<n;i++) r.push([val(h>>4),val(h&15)]); } return r; } if (t === 12) return est(); throw RUIM(); };
      const est = () => { const r = {}; let id = 0; for (;;) { const h = b[p++]; if (h === undefined) throw RUIM(); if (!h) return r; id = h>>4 ? id+(h>>4) : zz(); r[id] = val(h&15); } };
      return [est(),() => p];
    };
    const [meta] = thrift(fim-v.getUint32(fim,true)), esq = meta[2], folhas = []; let i = 1;
    (function desce(n,cam,def,rep) { for (;n>0;n--) { const e = esq[i++]; if (!e) throw RUIM(); const c = [...cam,texto.decode(e[4])], d = def+(e[3] ? 1 : 0), r = rep || e[3] === 2; if (e[5]) desce(e[5],c,d,r); else folhas.push({cam:c,def:d,rep:r,e}); } })(esq[0][5],[],0,false);
    const geo = (() => { const k = (meta[5] || []).find(x => texto.decode(x[1]) === "geo"); try { return k && JSON.parse(texto.decode(k[2])); } catch (_) { return null; } })(),
      logico = f => f.e[10] || {}, eGeo = f => f.cam.length === 1 && f.e[1] === 6 && (17 in logico(f) || 18 in logico(f)), simples = folhas.filter(f => !f.rep && f.cam[0] !== "bbox"),
      nomeGeo = geo?.primary_column, cg = simples.find(f => f.cam.length === 1 && f.cam[0] === nomeGeo) || simples.find(eGeo) || simples.find(f => f.cam.length === 1 && f.e[1] === 6 && /^(geometry|geom|wkb|wkb_geometry|the_geom|geometria)$/i.test(f.cam[0]));
    if (nomeGeo && (!cg || !/^WKB$/i.test(geo.columns?.[nomeGeo]?.encoding || "WKB"))) throw Error("Este GeoParquet guarda os desenhos num arranjo que a página não lê. No QGIS, exporte a camada em GeoPackage e envie o arquivo novo.");
    const abre = async (cod,d,n) => { if (!cod) return d; if (n > ZIP_MAX) throw Error(ZIP_GRANDE); const r = cod === 1 ? deSnappy(d) : cod === 2 ? await itemZip(d,{sinais:0,metodo:"gzip",ini:0,comp:d.length},ZIP_MAX).catch(() => { throw RUIM(); }) : cod === 6 ? deZstd(d,ZIP_MAX) : cod === 7 ? deLZ4(d,n) : null;
      if (!r) throw Error("Este arquivo Parquet usa uma compactação que a página não lê. No QGIS, exporte a camada em GeoPackage e envie o arquivo novo."); return r; };
    // números de poucos bits, em repetições ou em sequência
    const hibrido = (d,p,ate,larg,n) => { const r = new Uint32Array(n); let k = 0; const by = larg+7>>3;
      while (k < n) { if (p >= ate) throw RUIM(); let h = 0, m = 1; for (;;) { const c = d[p++]; if (c === undefined) throw RUIM(); h += (c&127)*m; if (c < 128) break; m *= 128; }
        if (h&1) { const q = Math.min(n-k,(h>>>1)*8); for (let i=0;i<q;i++) { let x = 0; const bit = i*larg; for (let j=0;j<larg;j++) x += (d[p+(bit+j>>3)]>>(bit+j&7)&1)*2**j; r[k++] = x; } p += (h>>>1)*larg; }
        else { let x = 0; for (let j=0;j<by;j++) x += d[p++]*256**j; const q = Math.min(n-k,h>>>1); r.fill(x,k,k+q); k += q; } }
      return r; };
    const delta = (d,p,n) => { // diferenças entre vizinhos; inteiros de 64 bits
      const vi = () => { let x = 0n, m = 0n; for (;;) { const c = d[p++]; if (c === undefined) throw RUIM(); x |= BigInt(c&127)<<m; if (c < 128) return x; m += 7n; } }, zz = () => { const x = vi(); return x>>1n ^ -(x&1n); };
      const bl = Number(vi()), mini = Number(vi()), tot = Number(vi()); let x = zz(); const r = tot ? [x] : [], por = bl/mini; if (!(mini > 0) || tot > n+1 && tot > 1e8) throw RUIM();
      while (r.length < tot) { const min = zz(), ls = d.subarray(p,p+mini); p += mini; for (let j=0;j<mini && r.length<tot;j++) { const L = ls[j]; for (let i=0;i<por;i++) { let y = 0n; const bit = i*L; for (let q=0;q<L;q++) if (d[p+(bit+q>>3)]>>(bit+q&7)&1) y |= 1n<<BigInt(q); if (r.length < tot) r.push(x = BigInt.asIntN(64,x+min+y)); } p += por*L>>3; } }
      return [r,p]; };
    const valores = (d,p,n,f,enc) => {
      const t = f.e[1], w = new DataView(d.buffer,d.byteOffset,d.byteLength), r = Array(n), tl = f.e[2]; if (n > d.length*8+8 && enc !== 5) throw RUIM();
      if (enc === 0) for (let i=0;i<n;i++) {
        if (t === 0) r[i] = !!(d[p+(i>>3)]>>(i&7)&1); else if (t === 1) { r[i] = w.getInt32(p,true); p += 4; } else if (t === 2) { r[i] = w.getBigInt64(p,true); p += 8; } else if (t === 3) { r[i] = [w.getBigInt64(p,true),w.getInt32(p+8,true)]; p += 12; }
        else if (t === 4) { r[i] = w.getFloat32(p,true); p += 4; } else if (t === 5) { r[i] = w.getFloat64(p,true); p += 8; } else { const k = t === 7 ? tl : w.getUint32(p,true); if (t === 6) p += 4; if (p+k > d.length) throw RUIM(); r[i] = d.subarray(p,p+k); p += k; } }
      else if (enc === 3 && t === 0) { const k = w.getUint32(p,true); return [...hibrido(d,p+4,p+4+k,1,n)].map(Boolean); }
      else if (enc === 5) return delta(d,p,n)[0].map(x => t === 1 ? Number(x) : x);
      else if (enc === 6 || enc === 7) { let pre = null; if (enc === 7) [pre,p] = delta(d,p,n); const [tam,q] = delta(d,p,n); let at = q, ant = new Uint8Array(0); for (let i=0;i<n;i++) { const k = Number(tam[i]), m = d.subarray(at,at+k); if (at+k > d.length) throw RUIM(); at += k; if (pre) { const z = Number(pre[i]), y = new Uint8Array(z+k); y.set(ant.subarray(0,z)); y.set(m,z); r[i] = ant = y; } else r[i] = m; } }
      else if (enc === 9) { const k = [0,4,8,0,4,8,0,tl][t], y = new Uint8Array(n*k), z = new DataView(y.buffer); for (let i=0;i<n;i++) for (let j=0;j<k;j++) y[i*k+j] = d[p+j*n+i]; for (let i=0;i<n;i++) r[i] = t === 1 ? z.getInt32(4*i,true) : t === 2 ? z.getBigInt64(8*i,true) : t === 4 ? z.getFloat32(4*i,true) : t === 5 ? z.getFloat64(8*i,true) : y.subarray(i*k,i*k+k); }
      else throw RUIM();
      return r;
    };
    const dia = ms => { const d = new Date(ms); return Number.isNaN(+d) ? null : d.toISOString(); };
    const limpa = f => { const e = f.e, l = logico(f), c = e[6], t = e[1];
      if (3 === t) return x => dia((x[1]-2440588)*864e5+Number(x[0]/1000000n));
      if (l[6] || c === 6) return x => dia(x*864e5)?.slice(0,10);
      if (l[8] || c === 9 || c === 10) { const u = l[8]?.[2], q = u ? u[1] ? 1 : u[2] ? 1e3 : 1e6 : c === 9 ? 1 : 1e3; return x => dia(Number(x)/q); }
      if (l[5] || c === 5) { const k = 10**(l[5]?.[1] ?? e[7] ?? 0); return x => { if (typeof x === "object") { let y = 0n; for (const z of x) y = y<<8n | BigInt(z); x = BigInt.asIntN(8*x.length,y); } return Number(x)/k; }; }
      if (t === 2) return Number; if (t === 6) return x => texto.decode(x); if (t === 7) return () => null; return x => x; };
    const coluna = async (g,f,cru) => {
      const m = g[1].map(x => x[3]).find(x => x && x[3].length === f.cam.length && x[3].every((y,i) => texto.decode(y) === f.cam[i])); if (!m) throw RUIM();
      const total = m[5], r = Array(total).fill(null), arruma = cru ? x => x : limpa(f), larg = f.def ? log2(f.def)+1 : 0; let p = m[11] > 0 ? Math.min(m[11],m[9]) : m[9], k = 0, dic = null; if (total > 5e7) throw RUIM();
      while (k < total) {
        const [h,onde] = thrift(p); p = onde(); const z = b.subarray(p,p+h[3]); if (z.length !== h[3]) throw RUIM(); p += h[3];
        if (h[1] === 2) { const d = await abre(m[4],z,h[2]); dic = valores(d,0,h[7][1],f,0).map(arruma); continue; }
        if (h[1] !== 0 && h[1] !== 3) continue;
        let d, q = 0, n, enc, niveis = null;
        if (h[1] === 0) { d = await abre(m[4],z,h[2]); n = h[5][1]; enc = h[5][2]; if (larg) { const y = new DataView(d.buffer,d.byteOffset).getUint32(0,true); niveis = hibrido(d,4,4+y,larg,n); q = 4+y; } }
        else { const c = h[8], cab = c[5]+c[6]; n = c[1]; enc = c[4]; if (larg) niveis = hibrido(z,c[6],cab,larg,n); d = c[7] === false ? z.subarray(cab) : await abre(m[4],z.subarray(cab),h[2]-cab); }
        if (k+n > total || !(n > 0)) throw RUIM(); let cheios = n; if (niveis) { cheios = 0; for (const x of niveis) if (x === f.def) cheios++; }
        let vs; if (!cheios) vs = []; else if (enc === 2 || enc === 8) { if (!dic) throw RUIM(); const L = d[q]; vs = L ? Array.from(hibrido(d,q+1,d.length,L,cheios),x => dic[x]) : Array(cheios).fill(dic[0]); } else vs = valores(d,q,cheios,f,enc).map(arruma);
        for (let i=0,j=0;i<n;i++) r[k+i] = !niveis || niveis[i] === f.def ? vs[j++] : null; k += n;
      }
      return r;
    };
    try {
      // os nomes do Overture vêm em names.primary; as outras colunas compostas ficam com o caminho no nome
      const nomes = new Set(simples.filter(f => f.cam.length === 1).map(f => f.cam[0])), nome = f => f.cam.join(".") === "names.primary" && !nomes.has("name") ? "name" : f.cam.join("."), outras = simples.filter(f => f !== cg && !(geo?.columns && f.cam.length === 1 && f.cam[0] in geo.columns)), features = [], tabela = []; let longe = 0;
      const nat = cg && (logico(cg)[17] || logico(cg)[18]), crs = geo ? geo.columns?.[nomeGeo]?.crs : (() => { const t = nat?.[1] && texto.decode(nat[1]); if (!t) return undefined; if (t[0] === "{") try { return JSON.parse(t); } catch (_) { return undefined; } const m = /^(EPSG|srid):(\d+)$/i.exec(t); return m ? {id:{authority:"EPSG",code:+m[2]}} : /CRS84/i.test(t) ? undefined : {}; })(),
        id = crs?.id, ref = !crs || /^OGC$/i.test(id?.authority || "") || +id?.code === 4326 ? null : /^EPSG$/i.test(id?.authority || "") ? {type:"name",properties:{name:"EPSG:"+id.code}} : false;
      if (ref === false) throw Error(SEM_CONVERSAO);
      for (const g of meta[4] || []) {
        const cols = []; for (const f of outras) cols.push([nome(f),await coluna(g,f)]); const n = g[3];
        if (!cg) { for (let i=0;i<n;i++) tabela.push(cols.map(([,c]) => c[i] == null ? "" : String(c[i]))); continue; }
        const gs = await coluna(g,cg,true); let fs = [];
        for (let i=0;i<n;i++) { const geometry = gs[i]?.length ? deWKB(gs[i]) : null; if (geometry) delete geometry.srid; const properties = {}; for (const [k,c] of cols) if (c[i] != null) properties[k] = c[i]; fs.push({type:"Feature",properties,geometry}); }
        if (ref) fs = (await paraGraus({type:"FeatureCollection",features:fs,crs:ref},lerShape)).features;
        if (caixa && meta[3] > 60000) { const vazias = fs.filter(f => !f.geometry), p = soDaArea({features:fs.filter(f => f.geometry)},kind,caixa,true); longe += p.longe; fs = [...p.data.features,...vazias]; }
        for (const f of fs) features.push(f);
      }
      return cg ? {data:{type:"FeatureCollection",features},longe} : {nomes:outras.map(nome),linhas:tabela};
    } catch (e) { throw e instanceof RangeError || e instanceof TypeError || e instanceof SyntaxError ? RUIM() : e; }
  }
  // ---- GeoPackage (QGIS): banco SQLite lido direto dos bytes, só as tabelas de camadas vetoriais ----
  const RUIM_GPKG = "O GeoPackage está incompleto ou com erro. Feche o projeto no QGIS, exporte a camada de novo e envie outra vez.";
  function abreSQLite(b) {
    const v = new DataView(b.buffer,b.byteOffset,b.byteLength), pagina = v.getUint16(16) === 1 ? 65536 : v.getUint16(16), util = pagina-b[20],
      texto = new TextDecoder(["utf-8","utf-8","utf-16le","utf-16be"][v.getUint32(56)] || "utf-8");
    if (pagina < 512) throw Error(RUIM_GPKG);
    const varint = p => { let x = 0; for (let i=0;i<8;i++) { x = x*128+(b[p+i]&127); if (b[p+i] < 128) return [x,p+i+1]; } return [x*256+b[p+8],p+9]; };
    const valor = (d,w,t,p) => t === 0 ? [null,p] : t === 8 || t === 9 ? [t-8,p] : t === 7 ? [w.getFloat64(p),p+8] : t === 6 ? [Number(w.getBigInt64(p)),p+8]
      : t === 5 ? [w.getInt16(p)*2**32+w.getUint32(p+2),p+6] : t === 4 ? [w.getInt32(p),p+4] : t === 3 ? [w.getInt8(p)*65536+w.getUint16(p+1),p+3]
      : t === 2 ? [w.getInt16(p),p+2] : t === 1 ? [w.getInt8(p),p+1]
      : t % 2 ? [texto.decode(d.subarray(p,p+(t-13)/2)),p+(t-13)/2] : [d.subarray(p,p+(t-12)/2),p+(t-12)/2];
    // Percorre a árvore da tabela e devolve cada linha: (número da linha, valores).
    function* linhas(raiz) {
      const pilha = [raiz], vistas = new Set();
      while (pilha.length) {
        const n = pilha.pop(), ini = (n-1)*pagina, h = n === 1 ? ini+100 : ini, tipo = b[h];
        if (vistas.has(n) || n < 1 || ini+pagina > b.length || tipo !== 5 && tipo !== 13) throw Error(RUIM_GPKG);
        vistas.add(n);
        const total = v.getUint16(h+3), cel = i => ini+v.getUint16(h+(tipo === 5 ? 12 : 8)+2*i);
        if (tipo === 5) { pilha.push(v.getUint32(h+8)); for (let i=total-1;i>=0;i--) pilha.push(v.getUint32(cel(i))); continue; }
        for (let i=0;i<total;i++) {
          let [tam,p] = varint(cel(i)), id; [id,p] = varint(p);
          const max = util-35, min = Math.floor((util-12)*32/255)-23, k = min+(tam-min)%(util-4), aqui = tam <= max ? tam : k <= max ? k : min;
          let d = b.subarray(p,p+aqui);
          if (aqui < tam) {
            if (tam > b.length) throw Error(RUIM_GPKG);
            const tudo = new Uint8Array(tam); tudo.set(d); let feito = aqui, prox = v.getUint32(p+aqui);
            while (feito < tam) {
              if (!prox) throw Error(RUIM_GPKG);
              const q = (prox-1)*pagina, parte = b.subarray(q+4,q+4+Math.min(util-4,tam-feito));
              if (!parte.length) throw Error(RUIM_GPKG);
              tudo.set(parte,feito); feito += parte.length; prox = v.getUint32(q);
            }
            d = tudo;
          }
          const w = new DataView(d.buffer,d.byteOffset,d.byteLength), le = q => { let x = 0; for (let j=0;j<9;j++) { x = x*128+(d[q+j]&127); if (d[q+j] < 128) return [x,q+j+1]; } throw Error(RUIM_GPKG); };
          let [cab,c] = le(0), corpo = cab; const linha = [];
          while (c < cab) { let t; [t,c] = le(c); let x; [x,corpo] = valor(d,w,t,corpo); linha.push(x); }
          yield [id,linha];
        }
      }
    }
    // Nomes das colunas a partir do CREATE TABLE; a chave inteira não fica na linha, é o número dela.
    function colunas(sql) {
      const partes = []; let nivel = 0, aspas = "", atual = "";
      for (const c of sql.slice(sql.indexOf("(")+1,sql.lastIndexOf(")"))) {
        if (aspas) { if (c === aspas) aspas = ""; }
        else if (c === '"' || c === "'" || c === "`") aspas = c; else if (c === "[") aspas = "]";
        else if (c === "(") nivel++; else if (c === ")") nivel--;
        if (c === "," && !nivel && !aspas) { partes.push(atual); atual = ""; } else atual += c;
      }
      return [...partes,atual].map(x => x.trim()).filter(x => x && !/^(constraint|primary\s+key|unique|foreign\s+key|check)\b/i.test(x))
        .map(x => { const m = /^(?:"((?:[^"]|"")*)"|`([^`]*)`|\[([^\]]*)\]|'([^']*)'|([^\s(]+))/.exec(x); return {nome:(m[1]?.replace(/""/g,'"') ?? m[2] ?? m[3] ?? m[4] ?? m[5]),chave:/\binteger\b[^,]*\bprimary\s+key\b/i.test(x)}; });
    }
    const tabelas = new Map();
    for (const [,l] of linhas(1)) if (l[0] === "table" && l[3]) tabelas.set(String(l[1]).toLowerCase(),{raiz:l[3],sql:l[4]});
    return function* (nome) {
      const t = tabelas.get(nome.toLowerCase()); if (!t) return;
      const cols = colunas(t.sql);
      for (const [id,l] of linhas(t.raiz)) yield Object.fromEntries(cols.map((c,i) => [c.nome,c.chave ? l[i] ?? id : l[i] ?? null]));
    };
  }
  // Geometria binária (WKB e EWKB), com ou sem altitude; a altitude é ignorada.
  function deWKB(b) {
    const v = new DataView(b.buffer,b.byteOffset,b.byteLength); let p = 0;
    const NOMES = [,"Point","LineString","Polygon","MultiPoint","MultiLineString","MultiPolygon","GeometryCollection"];
    function geo() {
      const le = v.getUint8(p) === 1; let t = v.getUint32(p+1,le), dim = 2, srid = null; p += 5;
      if (t & 0x80000000) dim++; if (t & 0x40000000) dim++;
      if (t & 0x20000000) { srid = v.getUint32(p,le); p += 4; }
      t &= 0x1fffffff;
      if (t >= 1000) { dim += t >= 3000 ? 2 : 1; t %= 1000; }
      const n = () => { const x = v.getUint32(p,le); p += 4; if (x > b.length) throw RangeError(); return x; },
        ponto = () => { const c = [v.getFloat64(p,le),v.getFloat64(p+8,le)]; p += 8*dim; return c; },
        lista = f => { const r = []; for (let i=n();i>0;i--) r.push(f()); return r; };
      let g;
      if (t === 1) { const c = ponto(); g = c.every(Number.isFinite) ? {type:"Point",coordinates:c} : null; }
      else if (t === 2) g = {type:"LineString",coordinates:lista(ponto)};
      else if (t === 3) g = {type:"Polygon",coordinates:lista(() => lista(ponto))};
      else if (t >= 4 && t <= 6) g = {type:NOMES[t],coordinates:lista(geo).filter(Boolean).map(x => x.coordinates)};
      else if (t === 7) g = {type:NOMES[t],geometries:lista(geo).filter(Boolean)};
      else throw Error("A camada tem curvas (arcos), que a página não lê. No QGIS, exporte de novo em GeoJSON e envie outra vez.");
      if (g?.type !== "Point" && !(g?.coordinates || g?.geometries)?.length) g = null;
      if (srid && g) g.srid = srid;
      return g;
    }
    return geo();
  }
  // ---- Geodatabase de arquivo do ArcGIS (pasta .gdb dentro de um ZIP) ----
  // Cada tabela é um par .gdbtable (linhas) e .gdbtablx (onde começa cada linha). A primeira, a00000001, dá o nome das outras.
  const RUIM_GDB = "O geodatabase está incompleto ou usa um formato que a página não lê. No QGIS, exporte a camada em GeoPackage e envie o arquivo novo.";
  function campoGDB(b) {
    const v = new DataView(b.buffer,b.byteOffset,b.byteLength);
    if (v.getInt32(0,true) !== 3) throw Error(RUIM_GDB); // a versão 4 (identificador de 64 bits) guarda as linhas de outro jeito
    let p = Number(v.getBigInt64(32,true))+8; const sinais = v.getUint32(p,true), n = v.getUint16(p+4,true), campos = [], u16 = new TextDecoder("utf-16le");
    const texto = k => { if (p+k > b.length) throw RangeError(); const s = u16.decode(b.subarray(p,p+k)); p += k; return s; }, f64 = () => { p += 8; return v.getFloat64(p-8,true); };
    p += 6;
    const padrao = () => { let k = 0, m = 1, c; do { c = v.getUint8(p++); k += (c&127)*m; m *= 128; } while (c & 128); return k; };
    for (let i=0;i<n;i++) {
      const nome = texto(2*v.getUint8(p++)); texto(2*v.getUint8(p++));
      const c = {nome,tipo:v.getUint8(p++),nulo:false};
      if (c.tipo === 6) p += 2;
      else if (c.tipo === 7) {
        p++; c.nulo = !!(v.getUint8(p++) & 1); const k = v.getInt16(p,true); p += 2; c.ref = texto(k);
        const m = v.getUint8(p++); c.x0 = f64(); c.y0 = f64(); c.escala = f64(); p += (m & 2 ? 16 : 0)+(m & 4 ? 16 : 0)+8+(m & 2 ? 8 : 0)+(m & 4 ? 8 : 0)+32; // M, Z, tolerâncias e caixa
        while (!(v.getUint8(p) === 0 && v.getUint32(p+1,true) >= 1 && v.getUint32(p+1,true) <= 3)) p += 8;
        p += 5+8*v.getUint32(p+1,true);
      } else if (c.tipo === 9) throw Error(RUIM_GDB); // imagem dentro do banco
      else {
        if (c.tipo === 4) p += 4; else p++;
        const s = v.getUint8(p++); c.nulo = !!(s & 1);
        if (c.tipo === 4) { const k = padrao(); if (s & 4) p += k; } else if (![8,10,11,12].includes(c.tipo)) { const k = v.getUint8(p++); if (s & 4) p += k; }
      }
      campos.push(c);
    }
    return {campos,forma:sinais & 255,dec:new TextDecoder(sinais & 256 ? "utf-8" : "utf-16le")};
  }
  // Percorre as linhas. quer(caixa nas unidades da camada) diz se o desenho interessa; os atributos só são lidos quando sim.
  function* linhasGDB(b, x, quer = () => true) {
    const {campos,dec} = campoGDB(b), v = new DataView(b.buffer,b.byteOffset,b.byteLength), w = new DataView(x.buffer,x.byteOffset,x.byteLength), nulos = campos.filter(c => c.nulo).length;
    const blocos = w.getInt32(4,true), total = w.getInt32(8,true), k = w.getInt32(12,true); let p = 0;
    if (w.getInt32(0,true) !== 3 || k < 4 || k > 6 && blocos) throw Error(RUIM_GDB);
    const uso = 16+k*1024*blocos, mapa = blocos && w.getUint32(uso,true) ? uso+16 : 0, // sem mapa, os blocos de 1.024 linhas estão todos lá
      varia = () => { let r = 0, m = 1, c; do { c = v.getUint8(p++); r += (c&127)*m; m *= 128; } while (c & 128); return r; },
      sinal = () => { let c = v.getUint8(p++), r = c&63, m = 64; const s = c & 64 ? -1 : 1; while (c & 128) { c = v.getUint8(p++); r += (c&127)*m; m *= 128; } return s*r; };
    const desenho = (c, fim) => {
      const X = z => z/c.escala+c.x0, Y = z => z/c.escala+c.y0, bruto = varia(), t = bruto%256, temArco = t >= 50 && t <= 54 && Math.floor(bruto/0x20000000)%2 === 1;
      if ([1,9,11,21,52].includes(t)) { const a = varia(), d = varia(); if (!a || !d) return null; const q = [X(a-1),Y(d-1)]; return quer([...q,...q]) ? {points:[q],um:true} : false; }
      const multi = [8,18,20,28,53].includes(t), area = [5,15,19,25,51].includes(t);
      if (!multi && !area && ![3,10,13,23,50].includes(t)) throw Error("Esta camada guarda volumes em 3D (MultiPatch), que a página não lê. No QGIS, exporte a camada em GeoPackage e envie o arquivo novo.");
      const n = varia(); if (!n) return null; if (n > 2*b.length) throw RangeError();
      const partes = multi ? 1 : varia(), arcos = temArco ? varia() : 0, a = varia(), d = varia(), e = varia(), f = varia();
      if (!quer([X(a),Y(d),X(a+e),Y(d+f)])) return false;
      const tam = []; let resto = n; for (let i=1;i<partes;i++) { const m = varia(); tam.push(m); resto -= m; } tam.push(resto); if (resto < 0) throw RangeError();
      let s = 0, u = 0; const pts = []; for (let i=0;i<n;i++) { s += sinal(); u += sinal(); pts.push([X(s),Y(u)]); }
      if (multi) return {points:pts};
      const curva = new Map();
      if (arcos) {
        // alturas e medidas vêm antes dos arcos; medida vazia é um byte só, 66
        if (Math.floor(bruto/0x80000000)%2) for (let i=0;i<n;i++) sinal();
        if (Math.floor(bruto/0x40000000)%2) { if (v.getUint8(p) === 66) p++; else for (let i=0;i<n;i++) sinal(); }
        for (let i=0;i<arcos && p < fim;i++) {
          const de = varia(), tipo = varia(), num = q => v.getFloat64(p+8*q,true);
          if (tipo === 1) { curva.set(de,{arco:[num(0),num(1)],bits:v.getUint32(p+16,true)}); p += 20; }
          else if (tipo === 4) { curva.set(de,{bezier:[[num(0),num(1)],[num(2),num(3)]]}); p += 32; }
          else if (tipo === 5) p += 44; // arco de elipse: fica a corda
          else throw Error(RUIM_GDB);
        }
      }
      let i0 = 0;
      const linhas = tam.map(m => { const l = []; for (let i=i0;i<i0+m;i++) { l.push(pts[i]); const c = curva.get(i); if (c && i+1 < i0+m) l.push(...entortaGDB(pts[i],pts[i+1],c)); } i0 += m; return l; }).filter(l => l.length > 1);
      return linhas.length ? area ? {rings:linhas} : {paths:linhas} : null;
    };
    let lidas = 0;
    for (let i=0,j=0;i<total;i++) {
      const bloco = i>>10; if (mapa && !(w.getUint8(mapa+(bloco>>3))>>(bloco&7)&1)) { i |= 1023; continue; }
      if (!mapa) j = bloco; else if (!(i&1023)) j = lidas++;
      let q = 16+k*(1024*j+(i&1023)), o = w.getUint32(q,true); for (let g=4,m=2**32;g<k;g++,m*=256) o += w.getUint8(q+g)*m;
      if (!o) continue; // linha apagada
      const fim = o+4+v.getInt32(o,true); if (fim > b.length) throw RangeError();
      p = o+4; const vazio = p; p += Math.ceil(nulos/8);
      const linha = {}; let nn = 0, geo = null, fora = false;
      for (const c of campos) {
        if (c.tipo === 6) { linha[c.nome] = i+1; continue; }
        if (c.nulo) { const y = nn++; if (v.getUint8(vazio+(y>>3))>>(y&7)&1) continue; }
        const z = c.tipo;
        if (z === 0) { linha[c.nome] = v.getInt16(p,true); p += 2; } else if (z === 1) { linha[c.nome] = v.getInt32(p,true); p += 4; }
        else if (z === 2) { linha[c.nome] = +v.getFloat32(p,true).toPrecision(7); p += 4; } else if (z === 3) { linha[c.nome] = v.getFloat64(p,true); p += 8; }
        else if (z === 13) { linha[c.nome] = Number(v.getBigInt64(p,true)); p += 8; } else if (z === 5 || z === 14 || z === 15) p += 8; else if (z === 16) p += 10; else if (z === 10 || z === 11) p += 16;
        else {
          const m = varia(), ate = p+m; if (ate > b.length) throw RangeError();
          if (z === 4) linha[c.nome] = dec.decode(b.subarray(p,ate));
          else if (z === 7) { geo = m ? desenho(c,ate) : null; if (geo === false) { fora = true; break; } }
          else if (z !== 8 && z !== 12) throw Error(RUIM_GDB);
          p = ate;
        }
      }
      yield {id:i+1,linha,geo,fora};
    }
  }
  // Trecho curvo entre dois vértices: arco de círculo (centro, ou ponto do meio) ou Bézier, em pedaços de até 10 graus.
  function entortaGDB(a, b, c) {
    if (c.bezier) { const [q,r] = c.bezier; return [1,2,3,4,5,6,7].map(i => { const t = i/8, u = 1-t; return [0,1].map(k => u*u*u*a[k]+3*u*u*t*q[k]+3*u*t*t*r[k]+t*t*t*b[k]); }); }
    const {arco,bits} = c, volta = 2*Math.PI; if (bits & 1 || bits & 32) return []; // vazio ou linha reta
    let m = arco, sentido;
    if (bits & 128) { // definido por um ponto do arco
      const [x1,y1,x2,y2] = [arco[0]-a[0],arco[1]-a[1],b[0]-a[0],b[1]-a[1]], d = 2*(x1*y2-y1*x2); if (Math.abs(d) < 1e-9*(x2*x2+y2*y2)) return [];
      m = [a[0]+(y2*(x1*x1+y1*y1)-y1*(x2*x2+y2*y2))/d,a[1]+(x1*(x2*x2+y2*y2)-x2*(x1*x1+y1*y1))/d]; sentido = d > 0 ? 1 : -1;
    } else sentido = bits & 8 ? 1 : -1;
    const r = Math.hypot(a[0]-m[0],a[1]-m[1]), i = Math.atan2(a[1]-m[1],a[0]-m[0]); let g = Math.atan2(b[1]-m[1],b[0]-m[0])-i;
    if (!(r > 0) || !Number.isFinite(g)) return [];
    if (sentido > 0) while (g <= 1e-9) g += volta; else while (g >= -1e-9) g -= volta;
    const n = Math.ceil(Math.abs(g)/(Math.PI/18)), l = []; for (let k=1;k<n;k++) l.push([m[0]+r*Math.cos(i+g*k/n),m[1]+r*Math.sin(i+g*k/n)]);
    return l;
  }
  async function deGDB(bytes, kind, caixa, lerShape) {
    try {
      const itens = indiceZip(bytes), por = new Map(itens.map(i => [i.nome.toLowerCase(),i])), pastas = itens.filter(i => /(^|\/)a00000001\.gdbtable$/i.test(i.nome)).map(i => i.nome.slice(0,-18).toLowerCase()), todas = [];
      const abre = async (n,basta) => { const i = por.get(n); if (!i) throw Error(RUIM_GDB); return itemZip(bytes,i,ZIP_MAX,basta); }, FORMA = [,"Point","MultiPoint","LineString","Polygon"];
      if (!pastas.length) throw Error(RUIM_GDB);
      for (const d of pastas) for (const {id,linha} of linhasGDB(await abre(d+"a00000001.gdbtable"),await abre(d+"a00000001.gdbtablx"))) {
        const nome = String(linha.Name || ""), base = d+"a"+id.toString(16).padStart(8,"0"); if (!nome || /^GDB_/i.test(nome) || !por.has(base+".gdbtable")) continue;
        // a descrição da tabela costuma vir logo no começo; quando não, abre a tabela inteira
        let c; try { c = campoGDB(await abre(base+".gdbtable",131072)); } catch (e) { if (!(e instanceof RangeError)) { if (e.message === RUIM_GDB) continue; throw e; } try { c = campoGDB(await abre(base+".gdbtable")); } catch (e) { if (e.message === RUIM_GDB || e instanceof RangeError) continue; throw e; } }
        if (c.campos.some(x => x.tipo === 7)) todas.push({nome,base,forma:FORMA[c.forma],ref:c.campos.find(x => x.tipo === 7).ref});
      }
      if (!todas.length) throw Error("Este arquivo não tem camada de mapa com desenhos. No QGIS, exporte a camada em GeoPackage ou GeoJSON e envie outra vez.");
      const aceitos = SO_AREA.has(kind) ? ["Polygon"] : TIPOS[kind] || [], serve = c => aceitos.includes(c.forma) || c.forma === "MultiPoint" && aceitos.includes("Point"),
        boas = todas.some(serve) ? todas.filter(serve) : todas, escolhidas = escolheCamadas(boas,kind), features = []; let longe = 0;
      for (const c of escolhidas) {
        const ref = /^\s*\{/.test(c.ref) ? "" : c.ref.replace(/,?\s*VERTCS\s*\[[\s\S]*$/i,""), fs = []; let perto = () => true, conta = null;
        if (ref) try { const d = dePRJ(ref); lerShape.avisa?.(d); conta = d ? projeta(d) : {ida:p => p,volta:p => p}; const q = caixa && envolve(caixa,conta.ida); if (q?.every(Number.isFinite)) perto = b => b[0] <= q[2] && b[2] >= q[0] && b[1] <= q[3] && b[3] >= q[1]; } catch (_) { conta = null; } // sem conta própria: vai para o leitor de Shapefile
        for (const {linha,geo,fora} of linhasGDB(await abre(c.base+".gdbtable"),await abre(c.base+".gdbtablx"),perto)) if (fora) longe++; else fs.push({type:"Feature",properties:linha,geometry:geo ? geo.um ? {type:"Point",coordinates:geo.points[0]} : daEsri(geo) : null});
        if (conta) { for (const x of fs) if (x.geometry) x.geometry = mapeiaGeo(x.geometry,conta.volta); } else if (fs.some(x => x.geometry)) await reprojeta(fs,ref,lerShape);
        for (const x of fs) features.push(x);
      }
      return {data:{type:"FeatureCollection",features},camadas:soNomes(escolhidas,boas),longe};
    } catch (e) { throw e instanceof RangeError || e instanceof TypeError ? Error(RUIM_GDB) : e; }
  }
  // ---- MapInfo em texto: .mif (desenho) e .mid (tabela, uma linha por desenho) ----
  // Só as referências atuais e as que o próprio arquivo converte (999 e 9999). O QGIS escreve 104 (WGS 84) também quando não
  // sabe o número: por isso a projeção nacional reconhecida pelos parâmetros vale mais, e o Gauss-Krüger de zona, que é de datum antigo, é recusado.
  const DATUM_LOCAL_MAPINFO = {28:"ED50",1021:"MGI 1901",1002:"NTF",112:"RT90",1016:"KKJ",1001:"Pulkovo 1942",1031:"PRS92",97:"Tokyo",129:"Indian 1975",133:"ID74",55:"Merchich",136:"Leigon",6:"Arc 1960",1:"Adindan",17:"Campo Inchauspe",12:"AGD66",13:"AGD84",42:"TM65/TM75"};
  const DATUM_MAPINFO = {33:"GRS80",74:"GRS80",104:"WGS84",115:"GRS80",116:"GRS80",117:"GRS80",150:"WGS84",157:"WGS84",1028:"GRS80"}, DATUM_ANTIGO_MAPINFO = {92:"SAD 69",24:"Córrego Alegre"}, ELIPSE_MAPINFO = {0:"GRS80",28:"WGS84",10:"bessel",4:"intl",3:"krass",13:"airy"},
    UNIDADE_MAPINFO = {m:1,km:1000,cm:.01,mm:.001,ft:.3048,"survey ft":1200/3937,yd:.9144,in:.0254,mi:1609.344};
  function refMIF(t, avisa) {
    const ruim = () => Error(SEM_CONVERSAO); if (!t) return null;
    if (/\bAffine\b/i.test(t) || !/^\s*Earth\b/i.test(t)) throw ruim();
    const l = /Projection\s+([\s\S]*?)(?:\bBounds\b|$)/i.exec(t)?.[1]; if (!l) return null;
    const q = l.split(",").map(x => x.trim().replace(/^"|"$/g,"")), tipo = +q[0]%1000, datum = +q[1]; let i = 2, elipse = DATUM_MAPINFO[datum], troca = ""; const antiga = ANTIGAS[DATUM_ANTIGO_MAPINFO[datum]]; if (antiga) { elipse = antiga.elipse; troca = antiga.troca; avisa?.("+towgs84="+troca); }
    if (datum === 999 || datum === 9999) { elipse = ELIPSE_MAPINFO[+q[2]]; const h = q.slice(3,datum === 999 ? 6 : 10).map(Number); if (datum === 9999 && +q[10]) throw ruim(); if (h.some(x => x)) troca = h.map((x,k) => k > 2 && k < 6 ? -x : x).join(); i = datum === 999 ? 6 : 11; if (!elipse || h.some(x => !Number.isFinite(x))) throw ruim(); }
    const doPais = locais().filter(x => x.nome === DATUM_LOCAL_MAPINFO[datum]), noPais = (x,resto) => { avisa?.("+towgs84="+x.troca); return projeta(resto+` +a=${x.a} +rf=${x.rf} +towgs84=${x.troca}`).volta; };
    if (tipo === 1 && doPais.length === 1 && datum !== 1002) return noPais(doPais[0],"+proj=longlat");
    if (tipo === 1) { if (!elipse) throw ruim(); return troca ? projeta(`+proj=longlat +ellps=${elipse} +towgs84=${troca}`).volta : null; }
    const u = UNIDADE_MAPINFO[(q[i] || "").toLowerCase()], a = q.slice(i+1).filter(x => x !== "").map(Number); if (!u || a.some(x => !Number.isFinite(x))) throw ruim();
    if (tipo === 10 && datum === 157 && !a[0]) return conversorCRS("EPSG:3857");
    const [proj,nomes] = {3:["lcc","lon_0 lat_0 lat_1 lat_2 x_0 y_0"],8:["tmerc","lon_0 lat_0 k x_0 y_0"],9:["aea","lon_0 lat_0 lat_1 lat_2 x_0 y_0"],20:["sterea","lon_0 lat_0 k x_0 y_0"],31:["sterea","lon_0 lat_0 k x_0 y_0"],25:["somerc","lon_0 lat_0 x_0 y_0"],27:["poly","lon_0 lat_0 x_0 y_0"]}[tipo === 24 && datum === 1016 ? 8 : tipo] || [];
    if (!proj) throw ruim();
    const v = Object.fromEntries(nomes.split(" ").map((k,n) => [k,(a[n] || 0)*(k === "x_0" || k === "y_0" ? u : 1)])); if (datum === 1002) v.lon_0 += 2.33722917; // contada a partir de Paris
    const par = o => [+(o.lat_1 ?? 0),+(o.lat_2 ?? 0)].sort((x,y) => x-y),
      igual = (o,d = 1e-5) => ["lat_0","lon_0"].every(k => Math.abs((+o[k] || 0)-v[k]) < d) && ["x_0","y_0"].every(k => Math.abs((+o[k] || 0)-v[k]) < .01) && Math.abs((+(o.k ?? o.k_0 ?? 1))-(v.k ?? 1)) < 1e-8 && par(o).every((x,n) => Math.abs(x-par(v)[n]) < d),
      nacional = !troca && Object.keys(NACIONAIS).find(c => { const [p,...r] = NACIONAIS[c].split(/\s+/); return p === proj && igual(Object.fromEntries(r.map(x => x.slice(1).split("=")))); });
    // projeção que só um país usa; em UTM não dá para saber, e o arquivo vale pelo que diz
    const texto = `+proj=${proj} `+Object.entries(v).map(([k,x]) => `+${k}=${x}`).join(" ")+" +to_meter="+u, mesma = d => { const f = d !== "G" && !/^U/.test(d) && formaDe(d); return f && f.startsWith(proj+" ") && igual(Object.fromEntries(f.split(" ").slice(1).map(x => x.slice(1).split("=")))); }, usa = x => [...x.codigos.values()].some(y => mesma(y.d));
    if (doPais.length) { const x = doPais.length > 1 ? doPais.find(usa) : doPais[0]; if (!x) throw ruim(); return noPais(x,texto); }
    if (nacional) { if (datum === 104 && locais().some(usa)) avisa?.("duvida"); return projeta(defineNacional("EPSG:"+nacional)+" +to_meter="+u).volta; }
    if (datum === 104 && !(proj === "tmerc" && v.k === .9996 && v.x_0 === 5e5)) {
      const l = locais().filter(x => (x.nome === "TM65/TM75" || !Object.values(DATUM_LOCAL_MAPINFO).includes(x.nome)) && usa(x)); if (l.length > 1) throw ruim();
      if (l.length) { if (![...modernas_().values()].some(m => mesma(m.d))) return noPais(l[0],texto); avisa?.("duvida"); }
    }
    if (!elipse || !troca && proj !== "tmerc" && proj !== "lcc" && proj !== "aea" && proj !== "poly" || datum === 104 && proj === "tmerc" && v.k === 1 && v.x_0 > 1e6 && v.x_0%1e6 === 5e5) throw ruim();
    return projeta(`+proj=${proj} `+Object.entries(v).map(([k,x]) => `+${k}=${x}`).join(" ")+` +ellps=${elipse} +to_meter=${u}`+(troca ? " +towgs84="+troca : "")).volta;
  }
  // nome da codificação no MapInfo; null quando ela é neutra ou desconhecida, e aí vale o que o texto mostrar
  const letrasMapInfo = nome => {
    const pag = /^windows(latin1|latin2|cyrillic|greek|turkish|hebrew|arabic|baltic(?:rim)?)$/.exec(nome)?.[1];
    return /^utf-?8/.test(nome) ? "utf-8" : pag ? "windows-"+{latin1:1252,latin2:1250,cyrillic:1251,greek:1253,turkish:1254,hebrew:1255,arabic:1256,baltic:1257,balticrim:1257}[pag] : {windowsjapanese:"shift_jis",windowskorean:"euc-kr",windowssimpchinese:"gbk",windowstradchinese:"big5"}[nome] || null;
  };
  function deMIF(mif, mid, avisa) {
    const cab = new TextDecoder("latin1").decode(mif.subarray(0,4000)), dec = letrasMapInfo((/^\s*Charset\s+"([^"]*)"/im.exec(cab)?.[1] || "").toLowerCase()), le = b => dec ? new TextDecoder(dec).decode(b) : textoDe(b);
    const l = le(mif).split(/\r\n|\r|\n/), falha = () => Error("O arquivo do MapInfo está incompleto ou com erro. Exporte de novo e envie outra vez."); let i = 0, sep = "\t", ref = null, muda = [1,1,0,0]; const colunas = [];
    for (;i<l.length && !/^\s*Data\s*$/i.test(l[i]);i++) {
      const m = /^\s*(\w+)\s*(.*)$/.exec(l[i]), k = m?.[1].toLowerCase();
      if (k === "delimiter") sep = /"([^"]*)"/.exec(m[2])?.[1] || sep; else if (k === "transform") muda = m[2].split(",").map((x,n) => +x || (n < 2 ? 1 : 0));
      else if (k === "coordsys") { ref = m[2]; while (/,\s*$/.test(ref) && i+1 < l.length) ref += l[++i]; }
      else if (k === "columns") for (let n=+m[2];n>0 && i+1<l.length;n--) { const c = /^\s*(\S+)\s+(\w+)/.exec(l[++i]); if (!c) throw falha(); colunas.push({nome:c[1],num:/^(integer|smallint|largeint|decimal|float)$/i.test(c[2])}); }
    }
    if (i >= l.length) throw falha();
    const volta = refMIF(ref,avisa), ponto = (x,y) => { const p = [+x*muda[0]+muda[2],+y*muda[1]+muda[3]]; if (!p.every(Number.isFinite)) throw falha(); return volta ? volta(p) : p; }, nums = s => s.trim().split(/[\s,]+/), fs = []; i++;
    const lista = n => { if (!(n >= 0) || i+n > l.length) throw falha(); const r = []; for (;n>0;n--) { const q = nums(l[i++]); r.push(ponto(q[0],q[1])); } return r; }, proxima = () => { while (i < l.length && !l[i].trim()) i++; if (i >= l.length) throw falha(); return +l[i++].trim(); };
    const CEDO = /^(none|point|line|pline|region|arc|text|rect|roundrect|ellipse|multipoint|collection)$/;
    const objeto = (k,resto) => {
      const q = nums(resto);
      if (k === "point") return {type:"Point",coordinates:ponto(q[0],q[1])};
      if (k === "line") return {type:"LineString",coordinates:[ponto(q[0],q[1]),ponto(q[2],q[3])]};
      if (k === "multipoint") return {type:"MultiPoint",coordinates:lista(q[0] ? +q[0] : proxima())};
      if (k === "pline") { const n = /^multiple$/i.test(q[0]) ? +q[1] : 0, ls = n ? Array.from({length:n},() => lista(proxima())) : [lista(q[0] ? +q[0] : proxima())]; return ls.length > 1 ? {type:"MultiLineString",coordinates:ls} : {type:"LineString",coordinates:ls[0]}; }
      if (k === "region") { const n = +q[0]; if (!(n >= 0 && n < l.length)) throw falha(); return aneisEmAreas(Array.from({length:n},() => lista(proxima()))); }
      if (k === "rect" || k === "roundrect") { const [a,b,c,d] = q; return {type:"Polygon",coordinates:[[ponto(a,b),ponto(c,b),ponto(c,d),ponto(a,d),ponto(a,b)]]}; }
      if (k === "ellipse") { const [a,b,c,d] = q.map(Number), r = Array.from({length:37},(_,n) => ponto((a+c)/2+(c-a)/2*Math.cos(n%36*Math.PI/18),(b+d)/2+(d-b)/2*Math.sin(n%36*Math.PI/18))); return {type:"Polygon",coordinates:[r]}; }
      if (k === "arc") { const [a,b,c,d] = q.map(Number); let [g,h] = nums(l[i++] || "").map(Number); if (![g,h].every(Number.isFinite)) throw falha(); if (h <= g) h += 360; const n = Math.max(2,Math.ceil((h-g)/10)); return {type:"LineString",coordinates:Array.from({length:n+1},(_,m) => { const w = (g+(h-g)*m/n)*Math.PI/180; return ponto((a+c)/2+(c-a)/2*Math.cos(w),(b+d)/2+(d-b)/2*Math.sin(w)); })}; }
      if (k === "text") { while (i < l.length && !/^\s*[-+.\d]+\s+[-+.\d]+\s+[-+.\d]+\s+[-+.\d]+\s*$/.test(l[i])) i++; i++; }
      return null;
    };
    while (i < l.length) {
      const m = /^\s*([a-z]+)\s*(.*)$/i.exec(l[i++]), k = m?.[1].toLowerCase(); if (!m || !CEDO.test(k)) continue; // cor, traço, preenchimento
      if (k !== "collection") { fs.push(objeto(k,m[2])); continue; }
      const gs = []; for (let n=+m[2];n>0 && i<l.length;) { const c = /^\s*([a-z]+)\s*(.*)$/i.exec(l[i++]), z = c?.[1].toLowerCase(); if (c && CEDO.test(z)) { const g = objeto(z,c[2]); if (g) gs.push(g); n--; } }
      fs.push(gs.length ? {type:"GeometryCollection",geometries:gs} : null);
    }
    const linhas = mid ? linhasCSV(le(mid),sep,true).filter(x => x.length > 1 || x[0]?.trim() || colunas.length === 1) : [];
    if (mid && linhas.length < fs.length) throw falha();
    return {type:"FeatureCollection",features:fs.map((geometry,n) => ({type:"Feature",geometry,properties:Object.fromEntries((linhas[n] ? colunas : []).map((c,j) => { const s = String(linhas[n][j] ?? "").trim(); return [c.nome,c.num ? s === "" || !Number.isFinite(+s) ? null : +s : s]; }))}))};
  }
  // ---- MapInfo nativo: .tab (descrição), .dat (tabela), .map (desenho, em blocos) e .id (onde começa cada desenho) ----
  const RUIM_TAB = "O arquivo do MapInfo está incompleto ou com erro. Exporte de novo e envie outra vez.", SO_TAB = "O mapa do MapInfo em .tab é formado por vários arquivos. Na janela de escolher arquivo, selecione juntos o .tab, o .map, o .dat e o .id, ou envie um ZIP com eles.";
  async function deTAB(bytes, avisa) {
    const itens = indiceZip(bytes), por = new Map(itens.map(i => [i.nome.toLowerCase(),i])), abre = async n => por.has(n) ? itemZip(bytes,por.get(n),ZIP_MAX) : null, lidos = []; let falta = null;
    if (itens.filter(i => /\.(tab|map|dat|dbf|id)$/i.test(i.nome)).reduce((s,i) => s+i.tam,0) > ZIP_MAX) throw Error(ZIP_GRANDE);
    for (const i of itens) if (/\.tab$/i.test(i.nome)) {
      const cab = await itemZip(bytes,i,1<<20), t = new TextDecoder("latin1").decode(cab), base = i.nome.slice(0,-4).toLowerCase(), tipo = /^\s*Type\s+"?(\w+)/im.exec(t)?.[1].toUpperCase();
      if (!/^\s*!table/i.test(t) || !tipo || tipo === "RASTER") continue; // imagem georreferenciada ou tabela comum
      if (tipo !== "NATIVE" && tipo !== "DBF") { falta ||= "Esta tabela do MapInfo aponta para outra fonte de dados ou usa o formato estendido, que a página não lê. No MapInfo ou no QGIS, exporte em GeoPackage, GeoJSON ou MIF e envie o arquivo novo."; continue; }
      const map = await abre(base+".map"), id = await abre(base+".id"), dat = await abre(base+(tipo === "DBF" ? ".dbf" : ".dat"));
      if (!map) { falta ||= id ? SO_TAB : "Esta tabela do MapInfo não tem desenho no mapa. Escolha a camada certa, ou envie o .map e o .id junto com o .tab."; continue; } if (!id || !dat) throw Error(SO_TAB);
      try { lidos.push({nome:i.nome.replace(/^.*\//,"").slice(0,-4),d:umTAB(cab,t,map,id,dat,tipo,avisa)}); } catch (e) { throw e instanceof RangeError || e instanceof TypeError ? Error(RUIM_TAB) : e; }
    }
    if (!lidos.length) throw Error(falta || SO_TAB);
    return lidos;
  }
  function umTAB(cab, t, map, id, dat, tipo, avisa) {
    const v = new DataView(map.buffer,map.byteOffset,map.byteLength), falha = () => Error(RUIM_TAB), i4 = o => v.getInt32(o,true), i2 = o => v.getInt16(o,true), f8 = o => v.getFloat64(o,true);
    if (i4(0x100) !== 42424242) throw falha();
    const versao = i2(0x104), BL = i2(0x106) || 512, quad = map[0x161], casas = map[0x160]; if (BL < 512 || BL%512) throw falha();
    let ex = f8(0x170), ey = f8(0x178), mx = f8(0x180), my = f8(0x188); if (versao <= 100 || !ex || !ey) { ex = ey = 10**casas; mx = my = 0; }
    const nx = quad === 2 || quad === 3 || !quad, ny = quad === 3 || quad === 4 || !quad, P = Array.from({length:6},(_,k) => f8(0x190+8*k)), S = Array.from({length:8},(_,k) => f8(0x1c0+8*k)), proj = map[0x16d], datum = versao >= 500 && i2(0x16a)%9000 !== 999 ? i2(0x16a) : 0, // 999 e 9999: os números vêm no próprio arquivo
     
      un = ["mi","km","in","ft","yd","mm","cm","m","survey ft"][map[0x16f]] || "m", deg = proj === 1, elipse = map[0x16e], QUAIS = {3:6,8:5,9:6,10:1,20:5,25:4,27:4,31:5};
    if (!proj && un) throw Error("Este mapa do MapInfo usa um sistema próprio, sem latitude e longitude. Abra no QGIS, escolha a referência certa, exporte em GeoPackage e envie o arquivo novo.");
    const zerado = S.every(x => !x), sabido = datum || (zerado ? {0:33,28:104}[elipse] : elipse === 13 && Math.abs(S[0]-375) < 1 && Math.abs(S[1]+111) < 1 && Math.abs(S[2]-431) < 1 ? 79 : 0),
      volta = refMIF(`Earth Projection ${proj}, ${sabido || (S.slice(3).some(x => x) ? "9999, "+elipse+", "+S.join(", ") : "999, "+elipse+", "+S.slice(0,3).join(", "))}${deg ? "" : `, "${un}", `+P.slice(0,QUAIS[proj] || 6).join(", ")}`,avisa),
      ponto = (x,y) => { const p = [(nx ? -(x+mx) : x-mx)/ex,(ny ? -(y+my) : y-my)/ey]; if (!p.every(Number.isFinite)) throw falha(); return volta ? volta(p) : p; };
    // as coordenadas ficam em blocos encadeados: cada um diz quantos bytes usa e qual é o seguinte
    const junta = (de,n) => {
      if (n < 0 || n > map.length) throw falha(); const s = new Uint8Array(n); let feito = 0, at = de;
      for (let voltas=0;feito<n;voltas++) { const bloco = Math.floor(at/BL)*BL; if (i2(bloco) !== 3 || voltas > map.length/BL) throw falha(); const fim = bloco+8+(v.getUint16(bloco+2,true)), k = Math.min(n-feito,fim-at); if (k < 0 || at+k > map.length) throw falha(); s.set(map.subarray(at,at+k),feito); feito += k; at = i4(bloco+4)+8; }
      return new DataView(s.buffer);
    };
    const pares = (w,de,n,curto,ox,oy) => { const r = []; for (let k=0;k<n;k++) r.push(curto ? [ox+w.getInt16(de+4*k,true),oy+w.getInt16(de+4*k+2,true)] : [w.getInt32(de+8*k,true),w.getInt32(de+8*k+4,true)]); return r; }, graus = l => l.map(([x,y]) => ponto(x,y));
    const forma = o => {
      const k = map[o]; if (!k) return null; const curto = k%3 === 1, base = curto ? k+1 : k, bloco = Math.floor(o/BL)*BL; if (i2(bloco) !== 2) throw falha(); const cx = i4(bloco+4), cy = i4(bloco+8), q = o+5, passo = curto ? 4 : 8,
        par = (de,n = 0) => curto ? [cx+i2(de+4*n),cy+i2(de+4*n+2)] : [i4(de+8*n),i4(de+8*n+4)];
      const solto = {0x02:0,0x29:12,0x2c:2}[base]; if (solto !== undefined) return {type:"Point",coordinates:ponto(...par(q+solto))};
      if (base === 0x05) return {type:"LineString",coordinates:graus([par(q),par(q,1)])};
      if (base === 0x14 || base === 0x17) { const d = q+(base === 0x17 ? passo : 0), [a,b] = par(d), [c,e] = par(d,1); return {type:"Polygon",coordinates:[graus([[a,b],[c,b],[c,e],[a,e],[a,b]])]}; }
      if (base === 0x1a) { const [a,b] = par(q), [c,e] = par(q,1); return {type:"Polygon",coordinates:[graus(Array.from({length:37},(_,n) => [(a+c)/2+(c-a)/2*Math.cos(n%36*Math.PI/18),(b+e)/2+(e-b)/2*Math.sin(n%36*Math.PI/18)]))]}; }
      if (base === 0x0b) { let g = i2(q)/10, h = i2(q+2)/10; if (h <= g) h += 360; const [a,b] = par(q+4), [c,e] = par(q+4,1), n = Math.max(2,Math.ceil((h-g)/10)), sx = nx ? -1 : 1, sy = ny ? -1 : 1; return {type:"LineString",coordinates:graus(Array.from({length:n+1},(_,j) => { const w = (g+(h-g)*j/n)*Math.PI/180; return [(a+c)/2+sx*Math.abs(c-a)/2*Math.cos(w),(b+e)/2+sy*Math.abs(e-b)/2*Math.sin(w)]; }))}; }
      if (base === 0x35 || base === 0x44) { const n = i4(q+4), d = q+8+15+(base === 0x44 ? 33 : 0)+2+(curto ? 4 : 8), w = junta(i4(q),n*passo); return {type:"MultiPoint",coordinates:graus(pares(w,0,n,curto,curto && i4(d),curto && i4(d+4)))}; }
      const linha = base === 0x08 || base === 0x26 || base === 0x32 || base === 0x41, area = base === 0x0e || base === 0x2f || base === 0x3e; if (!linha && !area) return null; // texto e coleção
      const nova = base >= 0x2e, v8 = base >= 0x3e, tam = i4(q+4) & 0x7fffffff, w = junta(i4(q),tam), n = base === 0x08 ? 1 : v8 ? i4(q+8) : i2(q+8), d = q+8+(base === 0x08 ? 0 : v8 ? 37 : 2)+4, ox = curto && i4(d), oy = curto && i4(d+4);
      if (base === 0x08) return {type:"LineString",coordinates:graus(pares(w,0,Math.floor(tam/passo),curto,ox,oy))};
      if (!(n >= 0) || n > tam/8) throw falha(); const partes = []; let c = 0;
      for (let j=0;j<n;j++) { const vert = nova ? w.getInt32(c,true) : w.getUint16(c,true); c += nova ? 4 : 2; c += (v8 ? 4 : 2)+2*passo; partes.push({vert,de:w.getInt32(c,true)}); c += 4; }
      const ls = partes.map(x => { const de = c+(x.de-partes[0].de)/8*passo; if (x.vert < 0 || de < c || de+x.vert*passo > tam) throw falha(); return graus(pares(w,de,x.vert,curto,ox,oy)); });
      return area ? aneisEmAreas(ls) : ls.length > 1 ? {type:"MultiLineString",coordinates:ls} : ls.length ? {type:"LineString",coordinates:ls[0]} : null;
    };
    const u = new DataView(id.buffer,id.byteOffset,id.byteLength), linha = tabelaTAB(cab,t,dat,tipo), fs = [];
    for (let k=0;k<Math.min(linha.total,id.length>>2);k++) { const properties = linha(k); if (!properties) continue; const o = u.getUint32(4*k,true); if (o >= map.length) throw falha(); fs.push({type:"Feature",properties,geometry:o ? forma(o) : null}); }
    return {type:"FeatureCollection",features:fs};
  }
  // A tabela tem o cabeçalho de um .dbf, mas os números vão em binário; o .tab diz o tipo de cada coluna.
  function tabelaTAB(cab, t, dat, tipo) {
    const nome = (/Charset\s+"([^"]*)"/i.exec(t)?.[1] || /^\s*!charset\s+(\S+)/im.exec(t)?.[1] || "").toLowerCase(), dec = letrasMapInfo(nome);
    if (tipo === "DBF") return deDBF(dat,dec || "");
    const v = new DataView(dat.buffer,dat.byteOffset,dat.byteLength), n = v.getUint32(4,true), ini = v.getUint16(8,true), tam = v.getUint16(10,true), le = b => dec ? new TextDecoder(dec).decode(b) : textoDe(b), quais = [], campos = [];
    if (!tam || dat.length < ini+n*tam) throw Error(RUIM_TAB);
    for (const m of le(cab).split(/^\s*Fields\s+\d+\s*$/im)[1]?.matchAll(/^\s*("[^"]+"|\S+)\s+(Char|Integer|SmallInt|LargeInt|Decimal|Float|Date|Time|DateTime|Logical)\b/gim) || []) quais.push([m[1].replace(/"/g,""),m[2].toLowerCase()]);
    for (let p=32,at=1,k=0;p+32<=ini && dat[p]!==13;p+=32,k++) { const len = dat[p+16]; campos.push({nome:quais[k]?.[0] ?? le(dat.subarray(p,p+11)).replace(/\0[\s\S]*$/,""),tipo:quais[k]?.[1] || {C:"char",N:"decimal"}[String.fromCharCode(dat[p+11])],at,len}); at += len; }
    const dois = x => String(x).padStart(2,"0"), dia = o => v.getUint16(o,true) ? `${v.getUint16(o,true)}-${dois(dat[o+2])}-${dois(dat[o+3])}` : null, hora = o => { const s = Math.floor(v.getInt32(o,true)/1000); return s < 0 ? null : [s/3600,s/60%60,s%60].map(x => dois(Math.floor(x))).join(":"); };
    return Object.assign(k => {
      const o = ini+k*tam; if (dat[o] === 42) return null; const r = {};
      for (const c of campos) {
        const a = o+c.at, s = () => le(dat.subarray(a,a+c.len)).replace(/\0[\s\S]*$/,"").trim();
        r[c.nome] = c.tipo === "integer" ? v.getInt32(a,true) : c.tipo === "smallint" ? v.getInt16(a,true) : c.tipo === "largeint" ? Number(v.getBigInt64(a,true)) : c.tipo === "float" ? v.getFloat64(a,true) : c.tipo === "decimal" ? (x => x === "" || !Number.isFinite(+x) ? null : +x)(s())
          : c.tipo === "date" ? dia(a) : c.tipo === "time" ? hora(a) : c.tipo === "datetime" ? [dia(a),hora(a+4)].filter(Boolean).join("T") || null : c.tipo === "logical" ? s() === "T" : s();
      }
      return r;
    },{total:n});
  }
  // Recorte do Osmosis e do Geofabrik (.poly): cada parte tem um nome, um ponto por linha e END; nome com ! é um buraco.
  function dePOLY(t) {
    const l = t.split(/\r\n|\r|\n/).map(x => x.trim()), nome = l[0], areas = [], RUIM = () => Error("O arquivo .poly está incompleto ou com erro. Baixe de novo e envie outra vez."); let i = 1, acabou = false;
    while (i < l.length) {
      const parte = l[i++]; if (!parte) continue; if (/^END$/i.test(parte)) { acabou = true; break; } const r = [];
      for (;;) { if (i >= l.length) throw RUIM(); const x = l[i++]; if (/^END$/i.test(x)) break; if (!x) continue; const p = x.split(/\s+/).map(Number); if (p.length < 2 || !p.every(Number.isFinite)) throw RUIM(); r.push(p.slice(0,2)); }
      if (r.length < 3) throw RUIM(); if (!igual(r[0],r.at(-1))) r.push(r[0]);
      // o buraco fica no menor contorno já lido que o contém; entre um e outro pode haver contornos separados
      if (parte[0] !== "!") areas.push([r]); else if (areas.length) (areas.filter(a => anelDentro(r,a[0])).sort((a,b) => areaAnel(a[0])-areaAnel(b[0]))[0] || areas.at(-1)).push(r); else throw RUIM();
    }
    if (!acabou || !areas.length) throw RUIM();
    return {type:"FeatureCollection",features:[{type:"Feature",properties:{name:nome},geometry:{type:"MultiPolygon",coordinates:areas}}]};
  }
  const areaAnel = r => Math.abs(r.reduce((s,p,i) => { const q = r[(i+1)%r.length]; return s+(q[0]-r[0][0])*(p[1]-r[0][1])-(p[0]-r[0][0])*(q[1]-r[0][1]); },0)),
    ladoAnel = (r,[x,y]) => { let d = false; for (let i=0,k=r.length-1;i<r.length;k=i++) { const [a,b] = r[i], [c,e] = r[k]; if (Math.abs((c-a)*(y-b)-(e-b)*(x-a)) <= 1e-12*(Math.abs(c-a)+Math.abs(e-b)) && x >= Math.min(a,c) && x <= Math.max(a,c) && y >= Math.min(b,e) && y <= Math.max(b,e)) return null; if (b > y !== e > y && x < (c-a)*(y-b)/(e-b)+a) d = !d; } return d; },
    anelDentro = (r,f) => { for (const p of r) { const x = ladoAnel(f,p); if (x !== null) return x; } return false; }; // vértice em cima da divisa não decide
  // Anéis soltos, sem dizer qual é contorno e qual é buraco: vale quantos outros anéis contêm cada um.
  function aneisEmAreas(aneis) {
    const area = areaAnel, dentro = anelDentro;
    const bons = aneis.filter(r => r.length > 2).map(r => { const u = r.at(-1); return {r:igual(r[0],u) ? r : [...r,r[0]],a:area(r)}; }).map(x => ({...x,c:x.r.reduce((s,p) => [Math.min(s[0],p[0]),Math.min(s[1],p[1]),Math.max(s[2],p[0]),Math.max(s[3],p[1])],[Infinity,Infinity,-Infinity,-Infinity])})).sort((x,y) => y.a-x.a), saida = [];
    // quem contém um anel também passa pelo quadradinho do canto dele: só esses são comparados
    const [w,s,e,n] = bons.reduce((m,{c}) => [Math.min(m[0],c[0]),Math.min(m[1],c[1]),Math.max(m[2],c[2]),Math.max(m[3],c[3])],[Infinity,Infinity,-Infinity,-Infinity]), N = bons.length > 200 ? 64 : 1, casa = (v,a,z) => z > a ? Math.min(N-1,Math.floor((v-a)/(z-a)*N)) : 0, quadros = Array.from({length:N*N},() => []);
    bons.forEach(x => { const pais = [], c0 = casa(x.c[0],w,e), l0 = casa(x.c[1],s,n); for (const y of quadros[l0*N+c0]) { if (y.c[0] <= x.c[0] && y.c[1] <= x.c[1] && y.c[2] >= x.c[2] && y.c[3] >= x.c[3] && dentro(x.r,y.r)) pais.push(y); }
      if (pais.length%2) (pais.at(-1).area ||= []).push(x.r); else { x.area = [x.r]; saida.push(x); }
      for (let l=l0;l<=casa(x.c[3],s,n);l++) for (let c=c0;c<=casa(x.c[2],w,e);c++) quadros[l*N+c].push(x); });
    return !saida.length ? null : saida.length > 1 ? {type:"MultiPolygon",coordinates:saida.map(x => x.area)} : {type:"Polygon",coordinates:saida[0].area};
  }
  // Várias camadas no mesmo arquivo: sai a que pelo nome é outra coisa (rio não vira rua). Se todas saírem, ficam todas.
  const SO_PARTE = "O Shapefile é formado por vários arquivos. Na janela de escolher arquivo, selecione juntos o .shp, o .dbf e o .prj, ou envie um ZIP com eles.";
  const SEM_REFERENCIA = "A camada não diz a referência das coordenadas. No QGIS, exporte de novo em EPSG:4326 e envie outra vez.";
  const SEM_CONVERSAO = "A página não converte com segurança a referência de coordenadas desta camada. No QGIS, exporte de novo em EPSG:4326 e envie outra vez.";
  const NOMES_CAMADA = {roads:"rua|via|viari|rodov|estrad|lograd|eixo|trecho|arruament|road|street|highway|calle|camino|carret|vial",
    buildings:"edif|constru|build|casa|house|lote|imove|predio|domicil|footprint",flood:"inund|mancha|flood|alag|cheia",
    aoi:"limite|perimetr|municipio|municipalit|malha|bound|aoi",destinations:"abrig|encontro|shelter|refug|alberg|destin|meeting",blocks:"bloq|obstru|interdi|block|barreira",
    eligible:"eleg|permitid|candidat|eligib",outras:"rio|river|hidro|hydro|dren|arroio|stream|sanga|curso|waterway|curva|contour|ferrov|rail"};
  const temNome = (nome,lista) => semAcento(nome).split("_").some(t => new RegExp("^(?:"+lista+")").test(t));
  function escolheCamadas(camadas, kind) {
    // o cadastro INSPIRE traz a casa e, à parte, os blocos dela: contar os dois dobraria as moradias
    const inteiras = camadas.filter(c => !/(?:building|edific\w*)_?parts?$/.test(semAcento(c.nome))), todas = inteiras.some(c => temNome(c.nome,NOMES_CAMADA.buildings)) ? inteiras : camadas,
      ficam = todas.filter(c => temNome(c.nome,NOMES_CAMADA[kind] || "$^") || !Object.keys(NOMES_CAMADA).some(k => k !== kind && temNome(c.nome,NOMES_CAMADA[k])));
    return ficam.length ? ficam : todas;
  }
  const soNomes = (escolhidas, todas) => todas.length > 1 ? {lidas:escolhidas.map(c => c.nome),deixadas:todas.filter(c => !escolhidas.includes(c)).map(c => c.nome)} : null;
  // Desenho de CAD em texto (DXF). Linhas, polilinhas, arcos, círculos, elipses, curvas e blocos viram linhas e áreas, por camada.
  // O DXF não diz a referência: entre graus, UTM e as nacionais, vale a que põe o desenho em cima da área marcada.
  const DXF_CAMADA = {roads:[/eixo|centerline|centreline|(^|_)(cntr|cntrline|eje|ejes)(_|$)/,/(^|_)(rue|rues|voie|voirie|strasse|weg)/],buildings:[/edif|constru|build|predio|casa|house|bldg|batiment|gebaeude/]},
    FORA_DO_LUGAR = "O desenho de CAD não cai na área marcada em nenhuma referência conhecida. Confira a área. Se o desenho usa coordenadas próprias, começando em zero, é preciso colocá-lo no lugar certo no programa de CAD ou no QGIS.";
  function deDXF(bytes, kind, caixa) {
    if (/^AutoCAD Binary DXF/.test(String.fromCharCode(...bytes.subarray(0,18)))) throw Error("Este DXF é do tipo binário, que a página não lê. No programa de CAD, salve como DXF de texto (ASCII) e envie o arquivo novo.");
    if (!caixa) throw Error("O desenho de CAD não diz em que referência está. Marque primeiro a área de interesse: com ela, a página descobre.");
    let t; try { t = new TextDecoder("utf-8",{fatal:true}).decode(bytes); }
    catch (_) { const p = /\$DWGCODEPAGE\s+3\s+ANSI_(125\d|874)\b/i.exec(new TextDecoder("latin1").decode(bytes.subarray(0,60000)))?.[1] || 1252; t = new TextDecoder("windows-"+p).decode(bytes); }
    const n = t.length; let p = 0, cod = 0, val = "", fim = false;
    const linha = () => { let q = t.indexOf("\n",p); if (q < 0) q = n; const s = t.slice(p,q > p && t.charCodeAt(q-1) === 13 ? q-1 : q); p = q+1; return s; };
    // um par código/valor; false no fim do arquivo
    const par = () => { if (p >= n) return false; const a = linha(); if (p >= n) return false; cod = /^\s*-?\d+\s*$/.test(a) ? +a : NaN; val = linha(); if (Number.isNaN(cod)) throw Error(DANIFICADO); return true; };
    const nomeDe = s => s.trim().replace(/\\U\+([0-9a-f]{4})/gi,(_,h) => String.fromCharCode(parseInt(h,16)));
    // lê uma entidade até o próximo código 0, que fica em cod/val para quem chama
    const entidade = tipo => {
      const e = {tipo,camada:"0",v:{},curva:[]}; let objeto = false, mais = false;
      while ((mais = par()) && cod !== 0) {
        if (cod === 101) objeto = true; // objeto embutido repete os códigos de coordenada
        if (objeto || cod >= 1000) continue;
        if (cod === 8) e.camada = nomeDe(val); else if (cod === 2) e.nome ??= nomeDe(val); else if (cod === 1) e.texto = nomeDe(val);
        else if (cod === 42 && tipo === "LWPOLYLINE") e.curva[(e.v[10]?.length || 1)-1] = +val;
        else if (cod >= 10 && cod < 80 || cod >= 210 && cod <= 230) (e.v[cod] ??= []).push(+val);
      }
      fim = !mais;
      return e;
    };
    // no máximo uma volta; ângulo que não é número (arquivo danificado) não desenha nada
    const giro = (cx,cy,rx,ry,a,b,eixo = 0) => { let d = b-a; if (!Number.isFinite(d)) return []; if (Math.abs(d) > 2*Math.PI+1e-9) d %= 2*Math.PI; const k = Math.max(2,Math.ceil(Math.abs(d)/(Math.PI/18)-1e-9)), c = Math.cos(eixo), s = Math.sin(eixo), l = []; for (let i=0;i<=k;i++) { const w = a+d*i/k, x = rx*Math.cos(w), y = ry*Math.sin(w); l.push([cx+x*c-y*s,cy+x*s+y*c]); } return l; };
    // vértices com "bulge": 4 vezes o arco-tangente é o ângulo do arco até o vértice seguinte
    const comCurvas = (v,curva,fechada) => {
      const l = [], k = v.length;
      for (let i=0;i<k;i++) {
        l.push(v[i]); const b = curva[i], q = v[i+1] || (fechada ? v[0] : null);
        if (!b || !q) continue;
        const [x1,y1] = v[i], [x2,y2] = q, h = (1-b*b)/(4*b), cx = (x1+x2)/2-(y2-y1)*h, cy = (y1+y2)/2+(x2-x1)*h, a = Math.atan2(y1-cy,x1-cx), r = Math.hypot(x1-cx,y1-cy);
        if (Number.isFinite(r)) l.push(...giro(cx,cy,r,r,a,a+4*Math.atan(b)).slice(1,-1));
      }
      if (fechada && k > 2) l.push(l[0]);
      return l;
    };
    const spline = e => {
      const g = e.v[71]?.[0] || 3, nos = e.v[40] || [], w = e.v[41] || [], c = (e.v[10] || []).map((x,i) => { const k = w[i] ?? 1; return [x*k,e.v[20][i]*k,k]; });
      if (nos.length !== c.length+g+1 || c.length <= g || !(g >= 1 && g <= 25)) return (e.v[11]?.length > 1 ? e.v[11].map((x,i) => [x,e.v[21][i]]) : c.map(q => [q[0]/q[2],q[1]/q[2]]));
      const a = nos[g], b = nos[c.length], k = Math.min(400,8*(c.length-g)), l = [];
      for (let i=0;i<=k;i++) {
        const u = a+(b-a)*i/k; let s = g; while (s < c.length-1 && u >= nos[s+1]) s++;
        const d = Array.from({length:g+1},(_,j) => c[s-g+j]);
        for (let r=1;r<=g;r++) for (let j=g;j>=r;j--) { const y = nos[s-g+j], z = nos[s+1+j-r]-y, f = z ? (u-y)/z : 0; d[j] = d[j].map((q,m) => d[j-1][m]*(1-f)+q*f); }
        l.push([d[g][0]/d[g][2],d[g][1]/d[g][2]]);
      }
      return l;
    };
    // {c: camada, l: linha, f: fechada} | {c, p: ponto, a: atributos} | {c, b: bloco, ...}
    const forma = (e,lista) => {
      const v = e.v, um = (k,d = 0) => v[k]?.[0] ?? d, lado = um(230,1) < 0 ? -1 : 1, junta = (l,f = false) => { if (l.length > 1 && l.every(q => q.every(Number.isFinite))) lista.push({c:e.camada,l:lado < 0 && e.plano ? l.map(q => [-q[0],q[1]]) : l,f}); };
      if (um(67) === 1 || um(60) === 1) return; // folha de impressão ou invisível
      const xy = (v[10] || []).map((x,i) => [x,v[20]?.[i]]);
      if (e.tipo === "LINE") junta([xy[0] || [],[um(11,NaN),um(21,NaN)]]);
      else if (e.tipo === "LWPOLYLINE" || e.tipo === "POLYLINE") {
        const m = um(70); if (e.tipo === "POLYLINE" && m & 80) return; // malha 3D
        const vs = e.vertices || xy; e.plano = !(m & 8 && e.tipo === "POLYLINE");
        junta(comCurvas(vs,e.curva,!!(m & 1)),!!(m & 1) && vs.length > (e.curva.some(Boolean) ? 1 : 2));
      } else if (e.tipo === "CIRCLE" || e.tipo === "ARC") {
        const g = Math.PI/180, a = e.tipo === "ARC" ? um(50)*g : 0; let b = e.tipo === "ARC" ? um(51)*g : 2*Math.PI; if (b <= a) b += 2*Math.PI;
        e.plano = true; junta(giro(um(10),um(20),um(40),um(40),a,b),e.tipo === "CIRCLE");
      } else if (e.tipo === "ELLIPSE") {
        const mx = um(11), my = um(21), r = Math.hypot(mx,my), a = um(41); let b = um(42,2*Math.PI); if (b <= a) b += 2*Math.PI;
        junta(giro(um(10),um(20),r,r*um(40)*lado,a,b,Math.atan2(my,mx)),b-a > 2*Math.PI-1e-6);
      } else if (e.tipo === "SPLINE") junta(spline(e),!!(um(70) & 1));
      else if (e.tipo === "POINT") lista.push({c:e.camada,p:xy[0],a:{}});
      else if (e.tipo === "TEXT" || e.tipo === "MTEXT") { const nome = (e.texto || "").replace(/\\P/g," ").replace(/\\[A-Za-z][^;\\{}]*;|[{}]/g,"").trim(); if (nome) lista.push({c:e.camada,p:xy[0],a:{nome},t:true}); }
      else if (e.tipo === "INSERT") lista.push({c:e.camada,b:e.nome,p:xy[0],a:e.atributos || {},s:[um(41,1),um(42,1)],g:um(50)*Math.PI/180,k:[Math.max(1,um(70,1)),Math.max(1,um(71,1))],d:[um(44),um(45)],lado});
    };
    const blocos = new Map(), desenho = []; let secao = "", bloco = null, fechou = false;
    if (!par()) throw Error(DANIFICADO);
    while (!fim) {
      if (cod !== 0) { if (!par()) break; continue; }
      const tipo = val.trim(), e = entidade(tipo);
      if (tipo === "SECTION") secao = e.nome;
      else if (tipo === "ENDSEC") { if (secao === "ENTITIES") fechou = true; secao = ""; }
      else if (tipo === "EOF") break;
      else if (secao === "BLOCKS" && tipo === "BLOCK") blocos.set(e.nome,bloco = {o:[e.v[10]?.[0] || 0,e.v[20]?.[0] || 0],l:[]});
      else if (secao === "BLOCKS" && tipo === "ENDBLK") bloco = null;
      else if (secao === "ENTITIES" || bloco) {
        if (tipo === "POLYLINE") { e.vertices = []; while (!fim && val.trim() === "VERTEX") { const x = entidade("VERTEX"); if (!((x.v[70]?.[0] || 0) & 16)) { if (x.v[42]?.[0]) e.curva[e.vertices.length] = x.v[42][0]; e.vertices.push([x.v[10]?.[0],x.v[20]?.[0]]); } } }
        if (tipo === "INSERT") while (!fim && val.trim() === "ATTRIB") { const x = entidade("ATTRIB"); if (x.nome && x.texto) (e.atributos ??= {})[coluna(x.nome)] = x.texto; }
        forma(e,secao === "ENTITIES" ? desenho : bloco.l);
      }
    }
    if (!fechou) throw Error(DANIFICADO);
    // abre os blocos no lugar; em ponto de encontro e bloqueio, o símbolo já é o ponto
    const DEMAIS = "O desenho de CAD tem itens demais para o navegador. Salve em outro arquivo só a camada que interessa e envie de novo."; let voltas = 0;
    const itens = [], soPonto = kind === "destinations" || kind === "blocks", simbolo = b => !b.l.some(x => x.b !== undefined || x.p && !x.t);
    (function abre(lista,f,camada,attrs,nivel) {
      for (const x of lista) {
        if (itens.length > 1e6) throw Error(DEMAIS);
        const c = x.c === "0" && camada ? camada : x.c;
        if (x.l) { itens.push({c,l:f ? x.l.map(f) : x.l,f:x.f,a:attrs}); continue; }
        if (!x.p?.every(Number.isFinite)) continue;
        const b = x.b !== undefined && blocos.get(x.b);
        if (x.b === undefined) { itens.push({c,p:f ? f([x.lado < 0 ? -x.p[0] : x.p[0],x.p[1]]) : [x.lado < 0 ? -x.p[0] : x.p[0],x.p[1]],a:{...attrs,...x.a},t:x.t}); continue; }
        const marca = soPonto && (!b || simbolo(b)), o = b ? b.o : [0,0];
        if (!marca && !b?.l.length || nivel > 8) continue;
        const co = Math.cos(x.g), se = Math.sin(x.g);
        for (let i=0;i<x.k[0];i++) for (let j=0;j<x.k[1];j++) {
          if (++voltas > 2e6) throw Error(DEMAIS);
          const m = q => { const u = (q[0]-o[0])*x.s[0]+i*x.d[0], v = (q[1]-o[1])*x.s[1]+j*x.d[1], r = [(x.p[0]+u*co-v*se)*x.lado,x.p[1]+u*se+v*co]; return f ? f(r) : r; };
          if (marca) itens.push({c,p:m(o),a:{...attrs,...x.a}}); else abre(b.l,m,c,{...attrs,...x.a},nivel+1);
        }
      }
    })(desenho,null,"",{},0);
    // área desenhada como linha que volta ao começo também é área
    const abertas = new Map(), emGraus = q => Math.abs(q[0]) <= 360 && Math.abs(q[1]) <= 360, // um milímetro, também quando o desenho está em graus
      fechada = x => x.f || x.l.length > 3 && Math.hypot(x.l[0][0]-x.l.at(-1)[0],x.l[0][1]-x.l.at(-1)[1]) < (emGraus(x.l[0]) ? 1e-8 : 1e-3), comPonto = !SO_AREA.has(kind) && kind !== "roads",
      porCamada = l => [...l.reduce((m,x) => (m.get(x.c)?.push(x) || m.set(x.c,[x]),m),new Map())].map(([nome,itens]) => ({nome,itens})),
      // casa ou limite feito de linhas soltas: junta as que se tocam ponta com ponta e dão a volta; onde três se encontram, não escolhe
      junta = ({nome,itens:lista}) => {
        const soltas = lista.filter(x => x.l && !fechada(x)), nos = new Map(), no = q => { const e = emGraus(q) ? 1e7 : 100; return Math.round(q[0]*e)+" "+Math.round(q[1]*e); }, usada = new Set(), saida = lista.filter(x => !x.l || fechada(x));
        for (const x of soltas) for (const q of [x.l[0],x.l.at(-1)]) { const k = no(q); if (nos.has(k)) nos.get(k).push(x); else nos.set(k,[x]); }
        for (const x of soltas) {
          if (usada.has(x)) continue;
          const l = [...x.l], fim = no(l[0]), volta = [x]; let atual = x; usada.add(x);
          for (;;) {
            const k = no(l.at(-1)), aqui = nos.get(k); if (k === fim && volta.length > 1 || aqui.length !== 2) break;
            const y = aqui[0] === atual ? aqui[1] : aqui[0]; if (usada.has(y)) break;
            l.push(...(no(y.l[0]) === k ? y.l : [...y.l].reverse()).slice(1)); usada.add(atual = y); volta.push(y);
          }
          if (volta.length > 1 && l.length > 3 && no(l.at(-1)) === fim && nos.get(fim).length === 2) saida.push({...x,l,f:true}); else abertas.set(nome,(abertas.get(nome) || 0)+volta.length);
        }
        return saida;
      },
      desenhos = kind === "buildings" || SO_AREA.has(kind) ? porCamada(itens.filter(x => x.l || !x.t)).flatMap(junta) : itens,
      camadas = porCamada(desenhos.filter(x => x.l ? kind === "roads" || kind === "blocks" || fechada(x) : comPonto && !x.t)), textos = comPonto ? porCamada(itens.filter(x => x.t)) : [],
      outra = c => Object.keys(NOMES_CAMADA).some(k => k !== kind && temNome(c.nome,NOMES_CAMADA[k])), daCamada = c => temNome(c.nome,NOMES_CAMADA[kind] || "$^"),
      porNome = [...(DXF_CAMADA[kind] || []).map(r => c => r.test(semAcento(c.nome))),daCamada].map(f => camadas.filter(c => f(c) && !temNome(c.nome,NOMES_CAMADA.outras))).find(l => l.length);
    let ficam = porNome || textos.filter(daCamada); // a palavra escrita no lugar do abrigo, quando não há símbolo
    if (!ficam.length) {
      if (!camadas.length) throw Error(`O arquivo não tem ${PEDE[kind] || "desenhos"}, que é o que esta camada usa. Confira a camada escolhida.`);
      ficam = camadas.length === 1 ? camadas : camadas.filter(c => !outra(c));
      // muitas camadas e nenhuma com nome conhecido: juntar tudo poria margem, cota e poste como rua ou casa
      if (ficam.length !== 1) throw Error(`O desenho tem ${camadas.length} camadas, e pelo nome não dá para saber qual é a certa: “${camadas.slice(0,6).map(c => c.nome).join(", ")}${camadas.length > 6 ? "…" : ""}”. No programa de CAD, salve em outro DXF só a camada certa, ou troque o nome dela.`);
    }
    // na referência contam pontos ao longo de cada linha e o meio das áreas: a rua pode começar fora da área marcada, e a mancha cobrir a área toda
    const amostra = x => x.p ? [x.p] : [...[0,.25,.5,.75,1].map(f => { const k = f*(x.l.length-1), i = Math.floor(k), a = x.l[i], b = x.l[i+1] || a; return [a[0]+(b[0]-a[0])*(k-i),a[1]+(b[1]-a[1])*(k-i)]; }),...(fechada(x) ? [x.l.reduce((s,q) => [s[0]+q[0]/x.l.length,s[1]+q[1]/x.l.length],[0,0])] : [])];
    let usados = ficam.flatMap(c => c.itens); const ref = referenciaDoDesenho(usados.flatMap(amostra),caixa,kind);
    // casa com contorno e marca dentro dele, ou na quina, é uma casa só; a marca longe de todo contorno é outra casa
    if (kind === "buildings" && usados.some(x => x.p) && usados.some(x => x.l)) {
      const passo = 5e-4, grade = new Map(), casa = q => Math.floor(q[0]/passo)+" "+Math.floor(q[1]/passo), grandes = [], aneis = usados.filter(x => x.l).map(x => x.l.map(ref.volta));
      for (const a of aneis) {
        const b = a.reduce((s,q) => [Math.min(s[0],q[0]),Math.min(s[1],q[1]),Math.max(s[2],q[0]),Math.max(s[3],q[1])],[Infinity,Infinity,-Infinity,-Infinity]), [x0,y0,x1,y1] = [b[0]-5e-5,b[1]-5e-5,b[2]+5e-5,b[3]+5e-5].map(v => Math.floor(v/passo));
        if (!((x1-x0+1)*(y1-y0+1) <= 400)) { grandes.push(a); continue; }
        for (let x=x0;x<=x1;x++) for (let y=y0;y<=y1;y++) { const k = x+" "+y; if (grade.has(k)) grade.get(k).push(a); else grade.set(k,[a]); }
      }
      const naCasa = (q,a) => {
        const cx = Math.cos(q[1]*Math.PI/180)*111320; let dentro = false;
        for (let i=1;i<a.length;i++) {
          const x1 = (a[i-1][0]-q[0])*cx, y1 = (a[i-1][1]-q[1])*111320, x2 = (a[i][0]-q[0])*cx, y2 = (a[i][1]-q[1])*111320, dx = x2-x1, dy = y2-y1, f = Math.max(0,Math.min(1,-(x1*dx+y1*dy)/(dx*dx+dy*dy || 1)));
          if (Math.hypot(x1+dx*f,y1+dy*f) < 3) return true;
          if (y1 > 0 !== y2 > 0 && x1-y1*dx/dy > 0) dentro = !dentro;
        }
        return dentro;
      };
      usados = usados.filter(x => { if (x.l) return true; const q = ref.volta(x.p); return ![...(grade.get(casa(q)) || []),...grandes].some(a => naCasa(q,a)); });
    }
    return {data:{type:"FeatureCollection",features:usados.flatMap(x => {
      const l = x.l?.map(ref.volta).filter((q,i,a) => !i || !igual(q,a[i-1])), anel = l && kind !== "roads" && fechada(x);
      if (l && l.length < (anel ? 4 : 2)) return []; // traço de comprimento zero, comum em CAD
      if (anel) l[l.length-1] = [...l[0]];
      return {type:"Feature",properties:{...x.a,camada:x.c},geometry:x.p ? {type:"Point",coordinates:ref.volta(x.p)} : anel ? {type:"Polygon",coordinates:[l]} : {type:"LineString",coordinates:l}};
    })},camadas:soNomes(ficam,camadas),desenho:{fuso:ref.fuso,sul:ref.sul,epsg:ref.epsg,abertas:ficam.reduce((n,c) => n+(abertas.get(c.nome) || 0),0)}};
  }
  // Conta quantos pontos caem na área em cada referência. Duas que dão o mesmo lugar valem como uma; lugares diferentes, não escolhe.
  function referenciaDoDesenho(pontos, caixa, kind) {
    const [w,s,e,n] = caixa, z = Math.floor(((w+e)/2+180)/6)+1, dentro = p => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n,
      todas = [{ida:p => p,volta:p => p},...[0,-1,1,-2,2,-3,3].flatMap(d => [false,true].map(sul => { const fuso = (z+d+59)%60+1; return {fuso,sul,ida:paraUTM(fuso,sul),volta:deUTM(fuso,sul)}; })),
        ...[...Object.keys(NACIONAIS),...[1,2,3,4,5,6,7].map(k => 22180+k)].map(epsg => ({epsg:+epsg,...projeta(defineNacional("EPSG:"+epsg))}))].map(r => ({...r,b:envolve(caixa,r.ida)})).filter(r => r.b.every(Number.isFinite));
    for (const k of [1,.001,.01]) { // metros; depois milímetros e centímetros
      const v = todas.map(r => ({r,volta:p => r.volta([p[0]*k,p[1]*k]),q:pontos.filter(p => p[0]*k >= r.b[0] && p[0]*k <= r.b[2] && p[1]*k >= r.b[1] && p[1]*k <= r.b[3])})).filter(x => x.q.length && (x.q = x.q.slice(0,5000).filter(p => dentro(x.volta(p)))).length).sort((a,b) => b.q.length-a.q.length);
      if (!v.length) continue;
      const a = v[0].volta(v[0].q[0]), longe = x => { const b = x.volta(v[0].q[0]); return !(Math.hypot((a[0]-b[0])*Math.cos(a[1]*Math.PI/180),a[1]-b[1])*111320 < 300); };
      if (v.some((x,i) => i && x.q.length > v[0].q.length/2 && longe(x))) throw Error("O desenho de CAD cabe na área marcada em mais de uma referência de coordenadas. No QGIS, exporte a camada em EPSG:4326 e envie o arquivo novo.");
      return {...v[0].r,volta:v[0].volta};
    }
    throw Error(kind === "aoi" ? "O limite desenhado no CAD não cai perto do meio do mapa. Procure o município no mapa e envie o arquivo de novo." : FORA_DO_LUGAR);
  }
  // SpatiaLite e SQLite do GDAL: o mesmo banco do GeoPackage, com outra lista de camadas e outro jeito de guardar o desenho.
  function deSpatiaLite(b) {
    const v = new DataView(b.buffer,b.byteOffset,b.byteLength), pequeno = b[1] >= 128, le = (b[1]&1) === 1; let p = pequeno ? 7 : 39;
    const u = () => { const x = v.getUint32(p,le); p += 4; if (x > b.length) throw RangeError(); return x; }, xy = () => { const c = [v.getFloat64(p,le),v.getFloat64(p+8,le)]; p += 16; return c; };
    if (pequeno) return {type:"Point",coordinates:xy()};
    if (b[38] !== 0x7c) throw RangeError();
    const NOMES = [,"Point","LineString","Polygon","MultiPoint","MultiLineString","MultiPolygon","GeometryCollection"];
    function geo() {
      let t = v.getUint32(p,le); p += 4; const curto = t >= 1000000; t %= 1000000; const jeito = Math.floor(t/1000), z = jeito === 1 || jeito === 3 ? 1 : 0, m = jeito > 1 ? 1 : 0; t %= 1000;
      const ponto = () => { const c = xy(); p += 8*(z+m); return c; },
        // vértices do meio podem vir como diferença para o anterior, em 32 bits
        lista = () => { const n = u(), r = []; for (let i=0;i<n;i++) if (!curto || !i || i === n-1) r.push(ponto()); else { const a = r[i-1]; r.push([a[0]+v.getFloat32(p,le),a[1]+v.getFloat32(p+4,le)]); p += 8+4*z+8*m; } return r; };
      if (t === 1) return {type:"Point",coordinates:ponto()};
      if (t === 2) return {type:"LineString",coordinates:lista()};
      if (t === 3) { const r = []; for (let i=u();i>0;i--) r.push(lista()); return {type:"Polygon",coordinates:r}; }
      if (!(t > 3 && t < 8)) throw RangeError();
      const partes = []; for (let i=u();i>0;i--) { if (b[p++] !== 0x69) throw RangeError(); partes.push(geo()); }
      return t === 7 ? {type:NOMES[t],geometries:partes} : {type:NOMES[t],coordinates:partes.map(x => x.coordinates)};
    }
    const g = geo(); return g.type === "Point" || (g.coordinates || g.geometries).length ? g : null;
  }
  async function deGeoPackage(bytes, kind, lerShape) {
    try {
      const le = abreSQLite(bytes), geo = new Map([...le("gpkg_geometry_columns")].map(g => [String(g.table_name).toLowerCase(),g])), TIPO = ["GEOMETRY","POINT","LINESTRING","POLYGON","MULTIPOINT","MULTILINESTRING","MULTIPOLYGON","GEOMETRYCOLLECTION"],
        todas = [...le("gpkg_contents")].filter(c => geo.has(String(c.table_name).toLowerCase())).map(c => ({nome:c.table_name,...geo.get(String(c.table_name).toLowerCase())})), outro = !todas.length;
      if (outro) for (const g of le("geometry_columns")) todas.push({nome:g.f_table_name,column_name:g.f_geometry_column,srs_id:g.srid,geometry_type_name:typeof g.geometry_type === "number" ? TIPO[g.geometry_type%1000] || "GEOMETRY" : String(g.type || "GEOMETRY").replace(/\s*[ZM]+$/i,"")});
      if (!todas.length && [...le("metadata")].some(m => m.name === "format" || m.name === "minzoom")) throw Error(ERRO_OUTRO_SIG); // .mbtiles: figuras prontas, sem desenho
      if (!todas.length) throw Error("Este arquivo não tem camada de mapa com desenhos. No QGIS, exporte a camada em GeoPackage ou GeoJSON e envie outra vez.");
      const aceitos = SO_AREA.has(kind) ? ["Polygon","MultiPolygon"] : TIPOS[kind] || [], serve = c => /^(GEOMETRY|GEOMETRYCOLLECTION)$/i.test(c.geometry_type_name) ||
          aceitos.some(t => t.toUpperCase() === String(c.geometry_type_name).toUpperCase().replace("MULTIPOINT","POINT").replace("MULTICURVE","LINESTRING").replace("MULTISURFACE","POLYGON")),
        boas = todas.some(serve) ? todas.filter(serve) : todas, escolhidas = escolheCamadas(boas,kind), refs = new Map(outro ? [...le("spatial_ref_sys")].map(r => [r.srid,{organization:r.auth_name,organization_coordsys_id:Number(r.auth_srid),definition:r.srtext || r.srs_wkt || r.proj4text}]) : [...le("gpkg_spatial_ref_sys")].map(r => [r.srs_id,r])), features = [];
      for (const c of escolhidas) {
        const fs = [];
        for (const linha of le(c.nome)) {
          const dona = c.column_name in linha ? c.column_name : Object.keys(linha).find(k => k.toLowerCase() === String(c.column_name).toLowerCase()), {[dona]:g,...props} = linha; let geometry = null; // o SpatiaLite guarda os nomes em minúsculas
          if (g?.length > 8 && g[0] === 0x47 && g[1] === 0x50 && !(g[3] & 16)) geometry = deWKB(g.subarray(8+[0,32,48,48,64][g[3]>>1&7]));
          else if (outro && typeof g === "string") geometry = deWKT(g);
          else if (outro && g?.length > 8) geometry = g[0] === 0 && g.at(-1) === 0xfe && (g[1] >= 128 || g[38] === 0x7c) ? deSpatiaLite(g) : deWKB(g);
          for (const k in props) if (props[k] === null || props[k] instanceof Uint8Array) delete props[k];
          fs.push({type:"Feature",properties:props,geometry});
        }
        const r = refs.get(c.srs_id), epsg = /^epsg$/i.test(r?.organization || "") ? r.organization_coordsys_id : null, f = epsg ? conversorCRS("EPSG:"+epsg) || (epsg === 4326 ? p => p : null) : null;
        if (f) for (const x of fs) if (x.geometry) x.geometry = mapeiaGeo(x.geometry,f);
        if (!f && fs.some(x => x.geometry)) await reprojeta(fs,r?.definition,lerShape);
        for (const x of fs) features.push(x);
      }
      if (!features.length && bytes[18] === 2) throw Error(RUIM_GPKG); // aberto no QGIS: o que falta está em outro arquivo
      return {data:{type:"FeatureCollection",features},camadas:soNomes(escolhidas,boas)};
    } catch (e) { throw e instanceof RangeError || e instanceof TypeError ? Error(RUIM_GPKG) : e; }
  }
  const mapeiaGeo = (g,f) => g.geometries ? {...g,geometries:g.geometries.map(x => mapeiaGeo(x,f))} : {...g,coordinates:mapeia(g.coordinates,f)};
  // Referência que a página não conhece de cor: os vértices vão para o leitor de Shapefile, com as mesmas conferências do .prj.
  async function reprojeta(fs, definicao, lerShape) {
    if (!definicao || /^undefined$/i.test(definicao)) throw Error(SEM_REFERENCIA);
    definicao = wkt1(definicao); if (WKT2.test(definicao)) throw Error(SEM_CONVERSAO);
    if (!/^\s*\+proj/.test(definicao)) try { shapeDatum(definicao); } catch (_) { try { const d = paraLeitor(definicao); if (d) definicao = d+" +no_defs"; } catch (_) { /* recusado abaixo */ } }
    lerShape.avisa?.(definicao);
    const pontos = []; const junta = p => { pontos.push(p); return p; };
    for (const f of fs) if (f.geometry) mapeiaGeo(f.geometry,junta);
    if (!pontos.length) return; // sem desenho não há o que converter; quem chama avisa que a camada está vazia
    const shp = new Uint8Array(100+8+40+16*pontos.length), v = new DataView(shp.buffer);
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    pontos.forEach(([x,y],i) => { v.setFloat64(148+16*i,x,true); v.setFloat64(156+16*i,y,true); a = Math.min(a,x); b = Math.min(b,y); c = Math.max(c,x); d = Math.max(d,y); });
    v.setInt32(0,9994); v.setInt32(24,shp.length/2); v.setInt32(28,1000,true); v.setInt32(32,8,true); v.setInt32(100,1); v.setInt32(104,20+8*pontos.length); v.setInt32(108,8,true); v.setInt32(144,pontos.length,true);
    [a,b,c,d].forEach((x,i) => { v.setFloat64(36+8*i,x,true); v.setFloat64(112+8*i,x,true); });
    let saida;
    try { saida = (await lerShape(fazZip([["v.shp",shp],["v.prj",new TextEncoder().encode(definicao)]]).buffer)).features[0].geometry.coordinates; } catch (_) { /* recusado abaixo */ }
    if (pontos.length === 1 && Number.isFinite(saida?.[0])) saida = [saida]; // um ponto só volta solto, sem a lista
    if (saida?.length !== pontos.length || !saida.every(p => Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90))
      throw Error(SEM_CONVERSAO);
    let i = 0;
    for (const f of fs) if (f.geometry) f.geometry = mapeiaGeo(f.geometry,() => saida[i++].slice(0,2));
  }
  // ZIP sem compressão, para juntar as partes de um Shapefile escolhidas soltas.
  function fazZip(arquivos) {
    const tab = Int32Array.from({length:256},(_,c) => { for (let k=0;k<8;k++) c = c>>>1^(c&1 ? 0xedb88320 : 0); return c; }), crc = d => { let c = -1; for (let i=0;i<d.length;i++) c = c>>>8^tab[(c^d[i])&255]; return (c^-1)>>>0; };
    const partes = arquivos.map(([nome,d]) => ({n:new TextEncoder().encode(nome),d,crc:crc(d)})), total = partes.reduce((s,p) => s+76+2*p.n.length+p.d.length,22),
      z = new Uint8Array(total), v = new DataView(z.buffer), campos = (p,q) => { v.setUint16(p,20,true); v.setUint16(p+2,2048,true); v.setUint32(p+10,q.crc,true); v.setUint32(p+14,q.d.length,true); v.setUint32(p+18,q.d.length,true); v.setUint16(p+22,q.n.length,true); };
    let at = 0;
    for (const q of partes) { q.em = at; v.setUint32(at,0x04034b50,true); campos(at+4,q); z.set(q.n,at+30); z.set(q.d,at+30+q.n.length); at += 30+q.n.length+q.d.length; }
    const ini = at;
    for (const q of partes) { v.setUint32(at,0x02014b50,true); campos(at+6,q); v.setUint32(at+42,q.em,true); z.set(q.n,at+46); at += 46+q.n.length; }
    v.setUint32(at,0x06054b50,true); v.setUint16(at+8,partes.length,true); v.setUint16(at+10,partes.length,true); v.setUint32(at+12,at-ini,true); v.setUint32(at+16,ini,true);
    return z;
  }
  // Fotos tiradas no local: cada uma vira um ponto, na posição que o celular gravou (Exif), com o nome do arquivo.
  const eHEIC = b => /^ftyp(hei|hev|mif1|msf1)/.test(String.fromCharCode(...b.subarray(4,12)));
  function lugarDaFoto(b) {
    // o bloco Exif: "Exif", dois zeros e o começo de um TIFF. No HEIC, alguns celulares gravam o TIFF direto, sem o "Exif" antes.
    const heic = eHEIC(b), tiff = i => b[i] === 0x49 && b[i+1] === 0x49 && b[i+2] === 0x2a && !b[i+3] || b[i] === 0x4d && b[i+1] === 0x4d && !b[i+2] && b[i+3] === 0x2a;
    for (let i=b.indexOf(0x45);i >= 0 && i+14 < b.length;i=b.indexOf(0x45,i+1)) if (b[i+1] === 0x78 && b[i+2] === 0x69 && b[i+3] === 0x66 && !b[i+4] && !b[i+5] && tiff(i+6)) return lugarDoTIFF(b,i+6);
    if (heic) for (const letra of [0x49,0x4d]) for (let i=b.indexOf(letra);i >= 0 && i+14 < b.length;i=b.indexOf(letra,i+1)) if (tiff(i)) { const p = lugarDoTIFF(b,i); if (p) return p; }
    return null;
  }
  function lugarDoTIFF(b, t) {
    const v = new DataView(b.buffer,b.byteOffset+t,b.length-t), le = b[t] === 0x49;
    const pasta = o => { const m = new Map(), n = v.getUint16(o,le); for (let i=0;i<n;i++) m.set(v.getUint16(o+2+12*i,le),o+10+12*i); return m; };
    try {
      const gps = pasta(v.getUint32(4,le)).get(0x8825); if (!gps) return null;
      const g = pasta(v.getUint32(gps,le)); if (![1,2,3,4].every(k => g.has(k))) return null;
      const graus = k => { const o = v.getUint32(g.get(k),le); return [0,1,2].reduce((s,i) => { const a = v.getUint32(o+8*i,le), d = v.getUint32(o+8*i+4,le); return s+(a || d ? a/d : i ? 0 : NaN)/60**i; },0); }, lado = k => String.fromCharCode(v.getUint8(g.get(k))).toUpperCase();
      const la = graus(2)*(lado(1) === "S" ? -1 : 1), lo = graus(4)*(lado(3) === "W" ? -1 : 1);
      return Math.abs(la) <= 90 && Math.abs(lo) <= 180 && (la || lo) ? [lo,la] : null;
    } catch (_) { return null; } // Exif cortado
  }
  // Devolve uma tabela com as fotos, ou null se nenhuma tiver a localização.
  async function dasFotos(fs) {
    const linhas = []; let com = 0;
    for (const f of fs) {
      const b = new Uint8Array(await (/\.jpe?g$/i.test(f.name) ? f.slice(0,1<<20) : f).arrayBuffer()), p = lugarDaFoto(b); if (p) com++;
      linhas.push([f.name.replace(/\.\w+$/,"").replace(/"/g,"'"),p ? p[1].toFixed(7) : "",p ? p[0].toFixed(7) : ""].map(x => `"${x}"`).join(";"));
    }
    if (!com) return null;
    const z = new TextEncoder().encode("nome;latitude;longitude\n"+linhas.join("\n")+"\n");
    return {name:"fotos.csv",rotulo:fs.length === 1 ? fs[0].name : `${fs[0].name} (+${fs.length-1})`,size:z.length,arrayBuffer:async () => z.buffer};
  }
  // Escolha de vários arquivos de uma vez: só as partes de um Shapefile. Devolve um arquivo único.
  const umArquivo = (...a) => juntaPartes(...a).catch(e => { throw semTecnico(e); });
  async function juntaPartes(lista) {
    const fs = [...lista];
    if (fs.length && fs.every(f => /\.(jpe?g|heic|heif)$/i.test(f.name))) { const r = await dasFotos(fs); if (r) return r; }
    if (fs.length < 2) return fs[0];
    const tab = fs.some(f => /\.tab$/i.test(f.name)) && fs.every(f => /\.(tab|map|id|dat|ind|dbf|cpg)$/i.test(f.name)), shps = fs.filter(f => tab ? /\.tab$/i.test(f.name) : /\.(shp|mif)$/i.test(f.name)), mif = tab || fs.length === 2 && fs.some(f => /\.mid$/i.test(f.name)) && /\.mif$/i.test(shps[0]?.name);
    if (!mif && (!shps.length || !fs.every(f => /\.(shp|shx|dbf|prj|cpg|qpj|qmd|qix|sbn|sbx|shp\.xml)$/i.test(f.name))))
      throw Error("Escolha um arquivo por vez. Só podem ir juntas as partes de um Shapefile (.shp, .dbf e .prj) ou de um mapa do MapInfo (.tab, .map, .dat e .id).");
    if (fs.reduce((s,f) => s+f.size,0) > ZIP_MAX) throw Error("O conteúdo descompactado do ZIP excede 128 MiB. Divida os dados em setores ou importe GeoJSON menor.");
    const partes = [];
    for (const f of fs) if (/\.(shp|dbf|prj|cpg|mif|mid|tab|map|dat|id)$/i.test(f.name)) partes.push([f.name.replace(/\.\w+$/,x => x.toLowerCase()),new Uint8Array(await f.arrayBuffer())]);
    const z = fazZip(partes);
    return {name:shps[0].name.slice(0,-4)+".zip",rotulo:shps[0].name,size:z.length,arrayBuffer:async () => z.buffer};
  }
  // Geometria em texto dentro de planilha: WKT do QGIS e do BigQuery, EWKT e WKB em hexadecimal do PostGIS.
  function porSRID(srid) {
    if (!+srid || +srid === 4326) return null;
    const n = "EPSG:"+(+srid), f = conversorCRS(n) || projeta(defineNacional(n) || "")?.volta;
    if (!f) throw Error(SEM_CONVERSAO);
    return f;
  }
  function deWKT(texto) {
    const t = String(texto ?? "").trim();
    if (t[0] === "{") try { const j = JSON.parse(t), g = j.geometry || j; return typeof g.type === "string" && Array.isArray(g.coordinates || g.geometries) ? g : null; } catch (_) { return null; }
    if (/^(00|01)[0-9a-f]{16,}$/i.test(t) && t.length % 2 === 0) { const g = deWKB(Uint8Array.from(t.match(/../g),x => parseInt(x,16))), f = porSRID(g?.srid); if (g) delete g.srid; return f ? mapeiaGeo(g,f) : g; }
    const m = /^(?:SRID=(\d+);)?\s*(POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON)\s*(?:ZM|Z|M)?\s*\(([\s\S]*)\)$/i.exec(t);
    if (!m) return null;
    const tipo = {POINT:"Point",LINESTRING:"LineString",POLYGON:"Polygon",MULTIPOINT:"MultiPoint",MULTILINESTRING:"MultiLineString",MULTIPOLYGON:"MultiPolygon"}[m[2].toUpperCase()],
      corpo = tipo === "MultiPoint" ? m[3].replace(/[()]/g,"") : m[3];
    let c;
    try { c = JSON.parse("["+corpo.replace(/([^(),]+)/g,(_,x) => x.trim() ? "["+x.trim().split(/\s+/).slice(0,2).map(Number).join(",")+"]" : "").replace(/\(/g,"[").replace(/\)/g,"]")+"]"); }
    catch (_) { return null; }
    const g = {type:tipo,coordinates:tipo === "Point" ? c[0] : c}, f = porSRID(m[1]);
    return f ? mapeiaGeo(g,f) : g;
  }
  // Arquivo só com desenhos em WKT, um depois do outro.
  function deTextoWKT(t) {
    const fs = []; let i = 0;
    while (i < t.length) {
      const m = /[;,\s"]*((?:SRID=\d+;)?\s*[A-Z]+\s*(?:ZM|Z|M)?\s*\()/iy; m.lastIndex = i; const k = m.exec(t);
      if (!k) { if (/[^;,\s"]/.test(t.slice(i))) throw Error(DANIFICADO); break; }
      let n = 1, j = m.lastIndex; while (n && j < t.length) { const c = t.charCodeAt(j++); n += c === 40 ? 1 : c === 41 ? -1 : 0; }
      const geometry = n ? null : deWKT(t.slice(m.lastIndex-k[1].length,j)); if (!geometry) throw Error(DANIFICADO);
      fs.push({type:"Feature",properties:{},geometry}); i = j;
    }
    return {type:"FeatureCollection",features:fs};
  }
  // TopoJSON (malhas do IBGE) e o JSON dos servidores ArcGIS viram GeoJSON.
  function deTopoJSON(t) {
    const {scale:[kx,ky],translate:[tx0,ty0]} = t.transform || {scale:[1,1],translate:[0,0]},
      arcos = t.arcs.map(a => { let x = 0, y = 0; return a.map(p => { if (!t.transform) return p.slice(0,2); x += p[0]; y += p[1]; return [x*kx+tx0,y*ky+ty0]; }); }),
      ponto = p => [p[0]*kx+tx0,p[1]*ky+ty0], linha = ids => ids.reduce((r,i) => { const a = i < 0 ? arcos[~i].slice().reverse() : arcos[i]; return r.concat(r.length ? a.slice(1) : a); },[]),
      geo = g => g.type === "GeometryCollection" ? {type:g.type,geometries:g.geometries.map(geo)} : !g.type ? null
        : {type:g.type,coordinates:g.type === "Point" ? ponto(g.coordinates) : g.type === "MultiPoint" ? g.coordinates.map(ponto) : g.type === "LineString" ? linha(g.arcs)
          : g.type === "MultiPolygon" ? g.arcs.map(p => p.map(linha)) : g.arcs.map(linha)},
      feicao = g => ({type:"Feature",properties:g.properties || {},geometry:geo(g)});
    return {type:"FeatureCollection",features:Object.values(t.objects).flatMap(o => o.type === "GeometryCollection" ? o.geometries.map(feicao) : [feicao(o)])};
  }
  function daEsri(g) {
    const area = r => r.reduce((s,p,i) => { const q = r[(i+1)%r.length]; return s+(q[0]-p[0])*(q[1]+p[1]); },0),
      dentro = ([x,y],r) => { let d = false; for (let i=0,k=r.length-1;i<r.length;k=i++) if (r[i][1] > y !== r[k][1] > y && x < (r[k][0]-r[i][0])*(y-r[i][1])/(r[k][1]-r[i][1])+r[i][0]) d = !d; return d; };
        if (!g) return null;
        if (g.points) return {type:"MultiPoint",coordinates:g.points};
        if (g.paths) return g.paths.length > 1 ? {type:"MultiLineString",coordinates:g.paths} : g.paths.length ? {type:"LineString",coordinates:g.paths[0]} : null;
        if (g.rings) {
          // contorno em sentido horário; buraco no outro sentido, dentro do contorno que o contém
          const fora = g.rings.filter(r => area(r) > 0).map(r => [r]);
          for (const r of g.rings) if (area(r) <= 0) { const p = fora.filter(q => dentro(r[0],q[0])).sort((a,b) => area(a[0])-area(b[0]))[0]; if (p) p.push(r); else fora.push([r]); }
          return fora.length > 1 ? {type:"MultiPolygon",coordinates:fora} : fora.length ? {type:"Polygon",coordinates:fora[0]} : null;
        }
        return Number.isFinite(g.x) ? {type:"Point",coordinates:[g.x,g.y]} : null;
  }
  function deArcGIS(j) {
    const ref = j.spatialReference || {}, c = ref.latestWkid || ref.wkid;
    return {type:"FeatureCollection",features:j.features.map(f => ({type:"Feature",properties:f.attributes || {},geometry:daEsri(f.geometry)})),
      ...(c && c !== 4326 ? {crs:{type:"name",properties:{name:"EPSG:"+(c === 102100 ? 3857 : c)}}} : {})};
  }
  const outrosJSON = j => { try { return j?.type === "Topology" && j.objects && Array.isArray(j.arcs) ? deTopoJSON(j) : Array.isArray(j?.features) && j.type !== "FeatureCollection" && (/^esriGeometry/.test(j.geometryType) || j.features.some(f => f?.attributes || f?.geometry?.rings || f?.geometry?.paths)) ? deArcGIS(j) : j; }
    catch (_) { throw Error("O arquivo começa como GeoJSON, mas está incompleto ou com erro. Exporte de novo e envie outra vez."); } };
  // lerShape(buffer) devolve o GeoJSON do Shapefile. caixa é a área marcada com folga, ou null.
  // Resultado: {data, fora, vazias, semCoordenada, pontos, longe, camadas}; camadas só quando o arquivo traz mais de uma.
  // As ruas do arquivo se ligam? Quando a base desenha o contorno das quadras (faces do IBGE, meio-fio do CAD),
  // cada quarteirão fica solto e o cálculo não acha caminho para sair dele.
  function ruasSoltas(fs, E) {
    let g; try { g = E.graph(fs,{}); } catch (_) { return null; } // grande demais ou com defeito: outra mensagem cuida disso
    const pai = g.nodes.map((_,i) => i), raiz = i => { while (pai[i] !== i) i = pai[i] = pai[pai[i]]; return i; }, km = new Map(); let total = 0;
    for (const [a,b] of g.edges) pai[raiz(a)] = raiz(b);
    for (const [a,b] of g.edges) { const d = E.distance(g.nodes[a],g.nodes[b]), r = raiz(a); total += d; km.set(r,(km.get(r) || 0)+d); }
    const maior = [...km.values()].reduce((x,y) => Math.max(x,y),0)/total;
    return km.size > 10 && maior < .4 ? {pedacos:km.size,maior} : null;
  }
  // Limites do estado inteiro (IBGE: um polígono por município): vale o que tem o nome escrito na etapa 1; senão, o do meio do mapa.
  function areaDoMapa(data, centro, lugar, E) {
    const caixaDe = fs => { const b = [180,90,-180,-90]; for (const f of fs) (function anda(x) { if (Array.isArray(x?.[0])) x.forEach(anda); else if (Array.isArray(x)) { b[0] = Math.min(b[0],x[0]); b[1] = Math.min(b[1],x[1]); b[2] = Math.max(b[2],x[0]); b[3] = Math.max(b[3],x[1]); } })(f.geometry.coordinates); return b; },
      todas = data.features, b = caixaDe(todas), nome = semAcento(String(lugar || "").split(/[,(]/)[0]);
    if (todas.length < 2 || !b.every(Number.isFinite) || Math.max(...b.map(Math.abs)) > 180 || areaKm2(b) <= AREA_MAX_KM2) return null;
    const noMeio = f => centro && E.inside(centro,f.geometry), xara = nome ? todas.filter(f => Object.values(f.properties || {}).some(v => typeof v === "string" && semAcento(v) === nome)) : [];
    let aqui = xara.filter(noMeio); if (!aqui.length) aqui = xara.length ? xara : todas.filter(noMeio);
    if (!aqui.length) throw Error(`O arquivo tem ${todas.length} áreas, que juntas passam do limite de ${AREA_MAX_KM2} km². Procure o município no mapa e envie o arquivo de novo: entra a área que estiver no meio do mapa.`);
    // bairro dentro de município dentro de estado: a maior que cabe no limite; se nenhuma cabe, a menor
    const peso = aqui.map(f => ({f,km2:areaKm2(caixaDe([f]))})).sort((x,y) => y.km2-x.km2), {f} = peso.find(x => x.km2 <= AREA_MAX_KM2) || peso.at(-1), p = f.properties || {},
      c = xara.includes(f) ? Object.keys(p).find(k => typeof p[k] === "string" && semAcento(p[k]) === nome) : Object.keys(p).find(k => /^(nm_|nome|name|nombre|nom|municip|bairro|distrito)/i.test(k) && typeof p[k] === "string" && /\p{L}{2}/u.test(p[k]));
    data.features = [f];
    return {total:todas.length,nome:c ? p[c].trim() : ""};
  }
  const leArquivo = (file, kind, opcoes) => leConteudo(file,kind,opcoes).catch(e => { throw semTecnico(e); });
  async function leConteudo(file, kind, { E, lerShape, caixa = null, centro = null, lugar = "" }) {
    if (/\.tiff?$/i.test(file.name)) throw Error("Para GeoTIFF, use Importar meu MDT na etapa 1. O limite vetorial de 25 MB não se aplica ao MDT.");
    if (kind === "aoi") caixa = null;
    if (file.size > SEM_RECORTE && !caixa) throw Error(kind === "aoi" ? "Arquivo vetorial excede 25 MB. GeoTIFF deve ser importado na etapa 1, sem esse limite."
      : "O arquivo tem mais de 25 MB. Marque primeiro a área de interesse: com ela, a página lê só a parte que interessa, de arquivos de até 150 MB.");
    if (file.size > COM_RECORTE) throw Error("O arquivo tem mais de 150 MB. No QGIS, recorte a camada pela região que interessa e envie o arquivo menor.");
    let bytes = new Uint8Array(await file.arrayBuffer()); const nome = file.name.toLowerCase().replace(/\.(gz|bz2)$/,"");
    if (!bytes.length) throw Error("O arquivo está vazio.");
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await itemZip(bytes,{sinais:0,metodo:"gzip",ini:0,comp:bytes.length},ZIP_MAX); // .json.gz do cadastro francês
    else if (eBzip2(bytes)) bytes = deBzip2(bytes);
    if (eTar(bytes)) bytes = deTar(bytes);
    let data, semCoordenada = 0, camadas = null, longe = 0, camadasLonge = 0, utm = null, nacional = null, desenho = null, antiga = null, duvida = false, abas = null;
    const leitor = lerShape; lerShape = (...a) => leitor(...a); lerShape.avisa = d => { if (d === "duvida") duvida = true; else antiga ||= antigaDe(d); };
    const soPontos = () => { if (!PONTOS.has(kind)) throw Error("Planilha só serve para pontos: edificações, pontos de encontro ou bloqueios. Para esta camada, envie um mapa."); };
    const porNome = (todas) => { const ficam = escolheCamadas(todas,kind); if (ficam.length < todas.length) camadas = soNomes(ficam,todas); return ficam; };
    const doCAD = b => { const [x,y] = centro || [], d = deDXF(b,kind,kind === "aoi" ? centro && [x-.4,y-.3,x+.4,y+.3] : caixa); camadas = d.camadas; desenho = d.desenho; return d.data; };
    const daTabela = t => { if (!t.data.desenhos) soPontos(); semCoordenada += t.semCoordenada; utm ||= t.utm || null; nacional ||= t.nacional || null; abas ||= t.abas || null; return t.data; };
    const doOpenStreetMap = x => {
      if (!ETIQUETA[kind]) throw Error("O arquivo .osm serve para as ruas e as edificações. Para esta camada, abra no QGIS e exporte só o que interessa em GeoJSON.");
      return converte(x.elements.some(e => e?.geometry || e?.members?.some(m => m.geometry)) ? x : deMapa(x))[kind];
    };
    const doPBF = async b => {
      if (!ETIQUETA[kind]) return doOpenStreetMap(null);
      // recorte pequeno entra inteiro, como os outros arquivos; o grande, só a parte da área, e a página avisa
      const x = await dePBF(b,ETIQUETA[kind],b.length > 2e6 ? caixa : null); longe += x.longe; return doOpenStreetMap(x);
    };
    const doParquet = async b => {
      const p = await deParquet(b,caixa,kind,lerShape); if (!p.data) return daTabela(deLinhas(p.nomes,p.linhas,caixa));
      longe += p.longe; if (!p.data.features.length && p.longe) throw Error("Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município.");
      return p.data;
    };
    // planilha antiga do Excel e tabela .dbf; null para as outras
    const doTabela = (b,nome) => {
      if (b[0] === 0xd0 && b[1] === 0xcf || eXLSCrua(b)) return daTabela(dasAbas(abasXLS(b),caixa));
      if (/\.dbf$/i.test(nome)) { const t = deTabelaDBF(b,caixa); if (!t) throw Error(SO_PARTE); return daTabela(t); }
      return /\.xls$/i.test(nome) && /^\uFEFF?\s*</.test(textoDe(b.subarray(0,200))) ? doTexto(b) : null;
    };
    const doTexto = (b) => {
      const bruto = semJS(textoDe(b)), t = /^\uFEFF?\s*\x1e/.test(bruto) ? bruto.split("\x1e").slice(1).filter(x => x.trim()).map(x => JSON.stringify(deJSON(x))).join("\n") : bruto, c = t.replace(/^\uFEFF/,"").trimStart()[0]; // .geojsons: cada item começa pelo separador 0x1E e pode ter várias linhas
      if (c === undefined) throw Error("O arquivo está vazio.");
      if (c === "{" || c === "[" && !eConversa(t)) { // [12/05/24, 10:02:11]: conversa do WhatsApp no iPhone
        const j = deJSON(t);
        if (j?.type === "CityJSON") return deCityJSON(j);
        if (Array.isArray(j) && j[0]?.type === "CityJSON") return deCityJSON(j[0],j); // um prédio por linha
        if (j?.error && !j.features && !j.elements) throw Error("O arquivo é um aviso de erro do servidor de mapas, e não um mapa. Baixe a camada de novo no portal e envie outra vez.");
        if (j?.type !== "FeatureCollection" && Array.isArray(j?.elements)) return doOpenStreetMap(j); // resposta do Overpass
        const lista = listaJSON(j);
        if (lista) return lista.mapa || daTabela(deLinhas(lista.nomes,lista.linhas,caixa));
        if (j?.type === "Topology" && j.objects && typeof j.objects === "object") j.objects = Object.fromEntries(porNome(Object.entries(j.objects).map(([nome,o]) => ({nome,o}))).map(c => [c.nome,c.o]));
        return outrosJSON(j);
      }
      if (c === "<") {
        const abas = abasDeTexto(t);
        if (abas?.some(l => l.length)) try { return daTabela(dasAbas(abas,caixa)); } catch (e) { if (e.message !== SEM_COLUNAS || /\.xls$/.test(nome) || !/^\uFEFF?\s*<(!doctype\s+html|html)/i.test(t)) throw e; }
        if (/^\uFEFF?\s*<(!doctype\s+html|html)/i.test(t)) throw Error("O arquivo é uma página da internet, e não um mapa: o portal pode ter recusado o download. Baixe a camada de novo e envie outra vez.");
        const x = deXML(t);
        if (x.pastas) { if (x.pastas.length > 1) x.features = porNome(x.pastas).flatMap(p => p.features); delete x.pastas; }
        if (!x.elements) return x;
        return doOpenStreetMap(x);
      }
      if (/^\uFEFF?\s*"?(?:SRID=\d+;)?\s*(?:MULTI)?(?:POINT|LINESTRING|POLYGON)\s*(?:ZM|Z|M)?\s*\(/i.test(t)) return deTextoWKT(t.replace(/^\uFEFF/,""));
      return null;
    };
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      // KMZ do QGIS: o doc.kml só aponta para as camadas, que estão em outros KML do mesmo arquivo
      const lidos = [], tabelas = /\.(csv|tsv|xls[xb]?|ods|dbf)$|(^|\/)(_chat|[^\/]*whatsapp[^\/]*)\.txt$/i; let soLink = null;
      const guarda = async a => {
        const nome = a.nome.replace(/^.*\//,"").replace(/\.\w+$/,"");
        try {
          if (/\.fgb$/i.test(a.nome)) lidos.push({nome,d:await deFlatGeobuf(a.bytes,lerShape)});
          else if (/\.mif$/i.test(a.nome)) lidos.push({nome,d:deMIF(a.bytes,a.mid,lerShape.avisa)});
          else if (/\.dxf$/i.test(a.nome)) lidos.push({nome,d:doCAD(a.bytes)});
          else if (/\.pbf$/i.test(a.nome)) lidos.push({nome,d:await doPBF(a.bytes)});
          else if (/parquet$/i.test(a.nome)) lidos.push({nome,d:await doParquet(a.bytes)});
          else if (/\.(gpkg|sqlite|db)$/i.test(a.nome)) { const g = await deGeoPackage(a.bytes,kind,lerShape); camadas = g.camadas; lidos.push({nome,d:g.data}); }
          else if (tabelas.test(a.nome)) lidos.push({nome,d:doTabela(a.bytes,a.nome) || daTabela(a.bytes[0] === 0x50 && a.bytes[1] === 0x4b ? await dePlanilha(a.bytes,caixa) : deCSV(textoDaTabela(a.bytes),caixa))});
          else lidos.push({nome,d:await paraGraus(doTexto(a.bytes),lerShape)});
        } catch (e) { if (!e.soLink) throw e; soLink = e; }
      };
      const zip = await abreZip(bytes,/\.(kml|gpx|osm|gml|fgb|geojson|json|jsonl|csv|tsv|xls[xb]?|ods|dbf|gpkg|sqlite|db|pbf|parquet|geoparquet|geojsonl|geojsons|dxf|mif|mid)$|(^|\/)(_chat|[^\/]*whatsapp[^\/]*)\.txt$|FG-GML-[^/]*-BldA[^/]*\.xml$/i,caixa && !SO_AREA.has(kind) && (async a => {
        const d = await paraGraus(doTexto(a.bytes),lerShape), perto = d?.type === "FeatureCollection" && d.features.every(f => f?.geometry?.coordinates) ? soDaArea(d,kind,caixa,true) : {data:d,longe:0};
        longe += perto.longe; if (perto.data?.features?.length) lidos.push({nome:a.nome.replace(/^.*\//,"").replace(/\.\w+$/,""),d:perto.data});
      }));
      zip.arquivos = zip.arquivos.filter(a => !/\.db$/i.test(a.nome) || /^SQLi/.test(String.fromCharCode(...a.bytes.subarray(0,4)))); // .db que não é SQLite não é mapa
      const FOTO = /\.(jpe?g|heic|heif)$/i, fotos = zip.arquivos.length || longe ? [] : indiceZip(bytes).filter(i => FOTO.test(i.nome) && !/(^|\/)(\.|__MACOSX\/)/.test(i.nome));
      if (fotos.length && zip.nomes.every(n => FOTO.test(n) || /\/$|(^|\/)(\.|__MACOSX\/|thumbs\.db$)/i.test(n))) {
        const r = await dasFotos(fotos.map(i => ({name:i.nome.replace(/^.*\//,""),arrayBuffer:() => itemZip(bytes,i,ZIP_MAX),slice() { return this; }}))); if (!r) throw Error(FOTO_SEM_LUGAR);
        return leConteudo(r,kind,{E,lerShape,caixa,centro,lugar});
      }
      if (zip.nomes.some(n => /^(xl\/workbook\.(xml|bin)|content\.xml|word\/document\.xml)$/i.test(n))) {
        data = daTabela(await dePlanilha(bytes,caixa));
      } else if (zip.nomes.some(n => /(^|\/)a00000001\.gdbtable$/i.test(n))) {
        const g = await deGDB(bytes,kind,SO_AREA.has(kind) ? null : caixa,lerShape); data = g.data; camadas = g.camadas; longe += g.longe;
        if (!data.features.length && longe) throw Error("Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município.");
      } else if (!zip.nomes.some(n => /\.shp$/i.test(n)) && zip.nomes.some(n => /\.tab$/i.test(n)) && zip.nomes.some(n => /\.(map|id|dat)$/i.test(n))) {
        const todas = await deTAB(bytes,lerShape.avisa), partes = (todas.length > 1 ? porNome(todas) : todas).map(x => x.d);
        data = {type:"FeatureCollection",features:partes.flatMap(p => p.features)};
      } else if (zip.nomes.some(n => /\.shp$/i.test(n))) {
        const z = await abreShapes(bytes,caixa); let varias = false;
        const comTabela = (nome,features) => {
          const linha = z.tabela(nome);
          if (!linha || !features) return features;
          // Tabela cortada no meio: o resto entraria sem nome nem moradores. O total do cabeçalho não serve de prova: portal que exporta só uma parte escreve ali o da cidade.
          if (features.length > linha.total) throw Error(DANIFICADO);
          let fs = features.map((f,i) => ({f,geometry:f.geometry,i}));
          if (caixa) { const perto = soDaArea({features:fs},kind,caixa,file.size > SEM_RECORTE); fs = perto.data.features; longe += perto.longe; }
          return fs.flatMap(({f,i}) => { const properties = linha(i); return properties ? [{...f,properties}] : []; });
        };
        camadasLonge = z.longe; antiga = z.antiga;
        data = await lerShape(z.bytes.buffer,partes => {
          varias = true;
          const ficam = escolheCamadas(partes,kind); camadas = soNomes(ficam,partes); return ficam.map(x => ({...x,features:comTabela(x.nome,x.features)}));
        });
        if (!varias) data = {...data,features:comTabela(data.fileName,data.features)};
      } else {
        // a planilha que acompanha um mapa costuma ser só a descrição das colunas
        const tronco = a => a.nome.replace(/\.\w+$/,"").toLowerCase(), dupla = new Map(zip.arquivos.filter(a => /\.mid$/i.test(a.nome)).map(a => [tronco(a),a.bytes])); zip.arquivos = zip.arquivos.filter(a => !/\.mid$/i.test(a.nome));
        for (const a of zip.arquivos) if (/\.mif$/i.test(a.nome)) a.mid = dupla.get(tronco(a));
        const mapas = zip.arquivos.filter(a => !tabelas.test(a.nome));
        if (!zip.arquivos.length && !lidos.length) throw Error(longe ? "Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município."
          : zip.nomes.some(n => /\.iwa$/i.test(n)) ? ERRO_APPLE : zip.nomes.some(n => PROJETO.test(n)) ? ERRO_PROJETO : zip.nomes.some(n => OUTRO_SIG.test(n)) ? ERRO_OUTRO_SIG
          : "O arquivo compactado não tem um mapa que a página leia (Shapefile com .shp, .dbf e .prj, GeoPackage, GML, KML ou GeoJSON).");
        for (const a of mapas.length ? mapas : zip.arquivos) await guarda(a);
        const partes = (lidos.length > 1 ? porNome(lidos) : lidos).map(x => x.d);
        if (soLink && !partes.some(p => p?.type !== "FeatureCollection" || p.features?.length)) throw soLink;
        data = partes.length === 1 ? partes[0] : {type:"FeatureCollection",features:partes.flatMap(p => p?.type === "FeatureCollection" ? p.features : [p])};
      }
    } else if (/\.dbf$/.test(nome) && PONTOS.has(kind) && (data = deTabelaDBF(bytes,caixa))) data = daTabela(data);
    else if (/\.(shp|dbf|shx|prj)$/.test(nome)) throw Error(SO_PARTE);
    else if (bytes[0] === 0x66 && bytes[1] === 0x67 && bytes[2] === 0x62) data = await deFlatGeobuf(bytes,lerShape);
    else if (/^SQLi/.test(String.fromCharCode(...bytes.subarray(0,4)))) ({data,camadas} = await deGeoPackage(bytes,kind,lerShape));
    else if (/^AC10/.test(String.fromCharCode(...bytes.subarray(0,4))) || /\.(dwg|dgn)$/.test(nome)) throw Error("Desenho de CAD em DWG ou DGN: a página não lê este formato. No programa de CAD, salve como DXF e envie o arquivo novo.");
    else if (/\.dxf$/.test(nome)) data = doCAD(bytes);
    else if (/\.mif$/.test(nome)) data = deMIF(bytes,null,lerShape.avisa);
    else if (/\.mid$/.test(nome)) throw Error("Este arquivo é só a tabela do MapInfo. Na janela de escolher arquivo, selecione juntos o .mif e o .mid.");
    else if (/\.(gdbtablx?|gdbtable|gdbindexes|freelist|atx|spx)$/.test(nome)) throw Error("O geodatabase é uma pasta com vários arquivos. Compacte a pasta .gdb inteira em um ZIP e envie o ZIP.");
    else if (/\.xl[st][xmb]?$/.test(nome) && (bytes[0] === 0xd0 && bytes[1] === 0xcf || eXLSCrua(bytes))) data = daTabela(dasAbas(abasXLS(bytes),caixa));
    else if (/\.pbf$/.test(nome) || /OSMHeader/.test(String.fromCharCode(...bytes.subarray(0,20)))) data = await doPBF(bytes);
    else if (/^PAR1/.test(String.fromCharCode(...bytes.subarray(0,4)))) data = await doParquet(bytes);
    else if (PROJETO.test(nome)) throw Error(ERRO_PROJETO);
    else if (/\.tab$/.test(nome) && /^\s*!table/i.test(textoDe(bytes.subarray(0,400)))) throw Error(SO_TAB);
    else if (/\.(map|id|dat|ind)$/.test(nome) && (bytes.length > 512 && bytes[0x100] === 0xb2 && bytes[0x101] === 0x57 || /\.(id|ind)$/.test(nome))) throw Error(SO_TAB);
    else if (/\.poly$/.test(nome)) data = dePOLY(textoDe(bytes));
    else if (OUTRO_SIG.test(nome)) throw Error(ERRO_OUTRO_SIG);
    else if (/^(Rar!|7z\xbc)/.test(String.fromCharCode(...bytes.subarray(0,4)))) throw Error("A página abre ZIP, mas não RAR nem 7z. Descompacte no computador e envie o mapa, ou compacte de novo em ZIP.");
    else if (/\.(gsheet|gdoc)$/.test(nome)) throw Error(ERRO_ATALHO);
    else if (/^%PDF/.test(String.fromCharCode(...bytes.subarray(0,4))) || /\.(doc|rtf)$/.test(nome)) throw Error(ERRO_DOCUMENTO);
    else if (/^\xff\xd8/.test(String.fromCharCode(...bytes.subarray(0,2))) || eHEIC(bytes)) throw Error(FOTO_SEM_LUGAR);
    else if (/^(\x89PNG|\xff\xd8|%PDF|\xd0\xcf)/.test(String.fromCharCode(...bytes.subarray(0,4)))) throw Error(ERRO_FORMATO);
    else {
      data = doTexto(bytes);
      if (data) data = await paraGraus(data,lerShape);
      else if (/\.(csv|txt|tsv|tab|xls|md)$/.test(nome)) {
        data = daTabela(deCSV(textoDaTabela(bytes),caixa));
      } else throw Error(ERRO_FORMATO);
    }
    delete data.desenhos;
    const censo = kind === "buildings" && data.type === "FeatureCollection" ? doCenso(data) : null;
    if (kind === "destinations" && data.type === "FeatureCollection" && Array.isArray(data.features)) {
      // latitude 0 e longitude 0 é "sem localização" (lugares salvos do Google, planilha preenchida com zeros); no Google, o nome vem dentro de location
      const fs = data.features.filter(f => !(f?.geometry?.type === "Point" && f.geometry.coordinates?.[0] === 0 && f.geometry.coordinates[1] === 0)); semCoordenada += data.features.length-fs.length;
      data = {...data,features:fs.map(f => { const o = f?.properties, nome = !o?.nome && !o?.name && (o?.location?.name || o?.Location?.["Business Name"]); return typeof nome === "string" && nome ? {...f,properties:{...o,nome}} : f; })};
    }
    const n = normaliza(data,kind);
    // latitude e longitude trocadas, ou sem o sinal de menos: nenhum item cai na área marcada e, com o conserto, quase todos caem
    let ajuste = null;
    if (caixa && kind !== "aoi" && n.data.features.length && !soDaArea(n.data,kind,caixa,true).data.features.length) {
      for (const [nome,f] of [["trocadas",([x,y,...z]) => [y,x,...z]],["sinal",([x,y,...z]) => [-x,-y,...z]],["sinal",([x,y,...z]) => [-x,y,...z]],["sinal",([x,y,...z]) => [x,-y,...z]]]) {
        const v = {...n.data,features:n.data.features.map(i => ({...i,geometry:{...i.geometry,coordinates:mapeia(i.geometry.coordinates,f)}}))};
        if (soDaArea(v,kind,caixa,true).data.features.length >= v.features.length*.8) { n.data = v; ajuste = nome; break; }
      }
    }
    const escolhida = kind === "aoi" ? areaDoMapa(n.data,centro,lugar,E) : null, corte = caixa && n.data.features.length ? soDaArea(n.data,kind,caixa,file.size > SEM_RECORTE) : {data:n.data,longe:0};
    if (corte.longe && !corte.data.features.length) {
      confere({...n.data,features:n.data.features.slice(0,1)},kind,E); // coordenadas trocadas ou em metros têm explicação própria
      throw Error("Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município.");
    }
    const colunas = kind === "destinations" ? doPonto(corte.data.features) : null, c = confere(corte.data,kind,E); // a capacidade lida de outra coluna também é conferida
    if (kind === "roads" || kind === "destinations") semAltura(c.data.features,kind);
    return {data:c.data,fora:n.fora,vazias:n.vazias,semCoordenada,utm,nacional,desenho,antiga:(antiga ||= nacional && local(+nacional))?.nome || null,folga:antiga?.folga || null,duvida,abas,ajuste,colunas,pontos:c.pontos,longe:longe+corte.longe,camadas,camadasLonge,censo,escolhida,
      soltas:kind === "roads" && E?.graph ? ruasSoltas(caixa ? soDaArea(c.data,kind,caixa,true).data.features : c.data.features,E) : null};
  }

  // área aproximada da caixa [oeste, sul, leste, norte] em km²
  function areaKm2([w, s, e, n]) {
    const lat = ((s + n) / 2) * (Math.PI / 180);
    return Math.abs((e - w) * 111.32 * Math.cos(lat) * (n - s) * 110.57);
  }
  // Extensão admitida pelo mapa Web Mercator e pelos serviços de aquisição.
  // Uma área junto de 180° deve ser dividida em caixas de um lado só da linha.
  function validaCaixa(caixa, { allowDegenerate = false, rasterMargin = false } = {}) {
    if (!Array.isArray(caixa) || caixa.length !== 4 || !caixa.every(Number.isFinite))
      throw Error("Área inválida: use oeste < leste e sul < norte, com coordenadas WGS84 finitas.");
    const [w,s,e,n] = caixa;
    if (w < -180 || e > 180 || w > 180 || e < -180 || s < -90 || n > 90 ||
        (allowDegenerate ? s > n : s >= n))
      throw Error("Área inválida: use oeste < leste e sul < norte, com coordenadas WGS84 finitas.");
    if (e-w > 180 || w-e > 180)
      throw Error("Essa área cruza a linha de data (longitude 180°). Divida o planejamento em áreas de um lado só dessa linha.");
    if (allowDegenerate ? w > e : w >= e)
      throw Error("Área inválida: use oeste < leste e sul < norte, com coordenadas WGS84 finitas.");
    // O pixel que cobre uma área aceita pode se estender um pouco além de 84°.
    // As consultas internas dessa margem continuam dentro do Web Mercator.
    const latitudeLimit = rasterMargin ? 85.0511287798066 : 84;
    if (s < -latitudeLimit || n > latitudeLimit)
      throw Error("Essa área fica além de 84° de latitude, fora do mapa e do relevo automático. Escolha uma área entre -84° e 84°.");
    return caixa.slice();
  }

  const caixaTxt = ([w, s, e, n]) =>
    `(${s.toFixed(6)},${w.toFixed(6)},${n.toFixed(6)},${e.toFixed(6)})`;
  // Water areas may be mapped as multipolygons (including islands). Select
  // those areas and crop their geometry to the same box; do not recurse into
  // a type=waterway relation describing an entire river network.
  // Ways only need tags/geometry. Relations require body output to retain
  // member roles and cropped member geometries; tags output omits members.
  const RIOS = (bb) =>
    `(way["waterway"~"^(river|stream|canal)$"]${bb};way["natural"="water"]["water"~"^(river|canal)$"]${bb};way["waterway"="riverbank"]${bb};);out tags geom${bb};(relation["type"="multipolygon"]["natural"="water"]["water"~"^(river|canal)$"]${bb};relation["type"="multipolygon"]["waterway"="riverbank"]${bb};);out body geom${bb};`;
  // ruas e edificações da caixa; com caixaRios, os rios vêm no mesmo pedido (menos idas ao servidor)
  // caixaRuas: ruas um pouco além da área, para a rota alcançar o terreno alto logo fora dela
  function consulta(caixa, caixaRios, caixaRuas = caixa) {
    const bb = caixaTxt(caixa);
    // Preserve footprints: a centre alone cannot prove whether the building
    // intersects the flood boundary, especially for large buildings/courtyards.
    return `[out:json][timeout:120];way["highway"]${caixaTxt(caixaRuas)}->.roads;.roads out body geom;node(w.roads)[~"^(barrier|access|foot|level|layer|entrance)$"~"."];out body;(way["building"]${bb};relation["building"]${bb};);out body geom;${caixaRios ? RIOS(caixaTxt(caixaRios)) : ""}`;
  }

  const anel = (g) => {
    const c = g.filter(Boolean).map((p) => [p.lon, p.lat]);
    if (c.length && (c[0][0] !== c.at(-1)[0] || c[0][1] !== c.at(-1)[1]))
      c.push(c[0]);
    return c;
  };
  const etiquetas = (el) => ({ ...(el.tags || {}), osm_id: el.id });
  function buildingRings(members, role) {
    const selected=members.filter(m=>(m.role||'outer')===role),
      usable=selected.filter(m=>Array.isArray(m.geometry)&&m.geometry.length>1&&m.geometry.every(p=>p&&Number.isFinite(p.lon)&&Number.isFinite(p.lat))),
      remaining=usable.map(m=>m.geometry.map(p=>[p.lon,p.lat])),out=[],same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
    let complete=usable.length===selected.length;
    while(remaining.length){
      const ring=remaining.shift().slice();
      while(!same(ring[0],ring.at(-1))){
        const i=remaining.findIndex(l=>same(ring.at(-1),l[0])||same(ring.at(-1),l.at(-1)));
        if(i<0)break;
        const line=remaining.splice(i,1)[0];if(!same(ring.at(-1),line[0]))line.reverse();ring.push(...line.slice(1));
      }
      if(ring.length>=4&&same(ring[0],ring.at(-1)))out.push(ring);
      else complete=false;
    }
    return {rings:out,complete};
  }
  function ringContains(p,r) {
    let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i][1]>p[1])!==(r[j][1]>p[1])&&
      p[0]<(r[j][0]-r[i][0])*(p[1]-r[i][1])/(r[j][1]-r[i][1])+r[i][0])yes=!yes;return yes;
  }

  function converte(osm) {
    // building=no diz que aquele contorno não é prédio: não conta morador nele
    osm = { ...osm, elements: (osm.elements || []).map(el => String(el.tags?.building).toLowerCase() === "no"
      ? { ...el, tags: (({ building, ...resto }) => resto)(el.tags) } : el) };
    const roads = [],
      buildings = [];
    const rios = [];
    const nodeTags = new Map((osm.elements || []).filter(el => el.type === "node" && el.tags)
      .map(el => [String(el.id), { ...el.tags }]));
    const validator = raiz.CenarioEngine?.validate ||
      (typeof module !== "undefined" && module.exports ? require("./cenario_engine.js").validate : null),
      relationBuildings = new Map(), representedWays = new Map();
    const buildingWays = new Map((osm.elements||[]).filter(el=>el.type==="way"&&el.tags?.building)
      .map(el=>[String(el.id),el]));
    const validBuilding = f => {
      if (!validator) return false;
      try { validator({type:"FeatureCollection",features:[f]},"buildings"); return true; }
      catch (_) { return false; }
    };
    const relationFallback = el => {
      // Prefer an independently usable exterior building over a second copy
      // at the relation's centre. Never invent a point from an open contour.
      const exteriorAvailable=(el.members||[]).some(member=>{
        if ((member.role||"outer")!=="outer" || member.type!=="way") return false;
        const way=buildingWays.get(String(member.ref));
        if (!way) return false;
        if (!Array.isArray(way.geometry)) return !!way.center &&
          Number.isFinite(way.center.lon)&&Number.isFinite(way.center.lat)&&
          Math.abs(way.center.lon)<=180&&Math.abs(way.center.lat)<=90;
        if (!way.geometry.every(p=>p&&Number.isFinite(p.lon)&&Number.isFinite(p.lat))) return false;
        return validBuilding({type:"Feature",properties:{},geometry:{type:"Polygon",
          coordinates:[way.geometry.map(p=>[p.lon,p.lat])]}});
      });
      if (exteriorAvailable || !el.center) return;
      const {lon,lat}=el.center;
      if (!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lon)>180||Math.abs(lat)>90) return;
      relationBuildings.set(el,{type:"Feature",id:"relation/"+el.id,properties:etiquetas(el),
        geometry:{type:"Point",coordinates:[lon,lat]}});
    };
    // Reconstruct first so input ordering cannot decide whether an exterior way
    // is counted twice. Only a complete, validated multipolygon may replace it.
    for (const el of osm.elements || []) {
      if (el.type !== "relation" || !el.tags?.building) continue;
      const outer=buildingRings(el.members||[],"outer"),inner=buildingRings(el.members||[],"inner"),
        polygons=outer.rings.map(r=>[r]);
      let complete=outer.complete&&inner.complete&&polygons.length>0;
      for (const hole of inner.rings) {
        const parent=polygons.find(poly=>ringContains(hole[0],poly[0]));
        if (parent) parent.push(hole); else complete=false;
      }
      const feature = polygons.length ? {
        type:"Feature",id:"relation/"+el.id,properties:etiquetas(el),
        geometry:polygons.length===1?{type:"Polygon",coordinates:polygons[0]}:{type:"MultiPolygon",coordinates:polygons},
      } : null;
      if (el.tags.type !== "multipolygon") {
        if (feature) relationBuildings.set(el,feature);
        continue;
      }
      if (!complete || !feature) { relationFallback(el); continue; }
      if (!validator) {
        relationBuildings.set(el,feature);
        continue; // Standalone browser: retain data, but do not suppress a way without validation.
      }
      if (!validBuilding(feature)) { relationFallback(el); continue; }
      const exteriorMembers=(el.members||[]).filter(member=>(member.role||"outer")==="outer");
      if (outer.rings.length===1 && exteriorMembers.length===1) {
        const member=exteriorMembers[0],way=member.type==="way" ? buildingWays.get(String(member.ref)) : null;
        if (way && (!Array.isArray(way.geometry) || way.geometry.every(Boolean) &&
          sameRing(way.geometry.map(p=>[p.lon,p.lat]),outer.rings[0]))) {
          const inherited={...way.tags},populationKeys=["pessoas","population","ocupantes"];
          // Relation population takes precedence across aliases as well. A
          // component's population is never copied into a multi-outer total.
          if (populationKeys.some(key=>Object.hasOwn(el.tags,key)))
            for (const key of populationKeys) delete inherited[key];
          feature.properties={...inherited,...etiquetas(el)};
        }
      }
      relationBuildings.set(el,feature);
      for (const member of el.members || [])
        if ((member.role||"outer")==="outer" && member.type==="way" && member.ref!=null) {
          const id=String(member.ref);
          if (!representedWays.has(id)) representedWays.set(id,[]);
          representedWays.get(id).push(member.geometry.map(p=>[p.lon,p.lat]));
        }
    }
    function sameRing(a,b) {
      if (a.length!==b.length || a.length<4) return false;
      const n=a.length-1,same=(p,q)=>p[0]===q[0]&&p[1]===q[1];
      for(let start=0;start<n;start++)if(same(a[0],b[start]))
        for(const direction of [1,-1])if(a.slice(0,n).every((p,i)=>same(p,b[(start+direction*i+n)%n])))return true;
      return false;
    }
    for (const el of osm.elements || []) {
      const t = el.tags || {};
      if (el.type === "way" && t.building && representedWays.has(String(el.id))) {
        const represented=representedWays.get(String(el.id));
        // A centre-only response is identified by its member ID. When a way
        // also supplies a footprint, require that footprint to agree as well.
        if (!Array.isArray(el.geometry) || el.geometry.every(Boolean) &&
          represented.some(r=>sameRing(el.geometry.map(p=>[p.lon,p.lat]),r))) continue;
      }
      // só o que é rio (o mesmo que a consulta pede): valas, açudes e lagoas não são drenagem do rio
      if (t.waterway || t.natural === "water") {
        if (
          /^(river|stream|canal|riverbank)$/.test(t.waterway || "") ||
          (t.natural === "water" && /^(river|canal)$/.test(t.water || ""))
        )
          rios.push(el);
        continue;
      }
      if (el.type==="relation" && t.building && t.type==="multipolygon" && !relationBuildings.has(el)) continue;
      if (t.building && el.center && !Array.isArray(el.geometry) && !(el.members||[]).some(m=>Array.isArray(m.geometry))) {
        buildings.push({
          type: "Feature",
          id: el.type + "/" + el.id,
          properties: etiquetas(el),
          geometry: {
            type: "Point",
            coordinates: [el.center.lon, el.center.lat],
          },
        });
        continue;
      }
      if (el.type === "way" && Array.isArray(el.geometry)) {
        if (t.highway && !t.building) {
          const ok = el.geometry.every(Boolean),
            coords = el.geometry.filter(Boolean).map((p) => [p.lon, p.lat]);
          if (coords.length < 2) continue;
          const props = etiquetas(el);
          // os nós do OSM dizem onde as ruas se ligam de verdade (pontes e túneis não se ligam por cima)
          if (
            ok &&
            Array.isArray(el.nodes) &&
            el.nodes.length === coords.length
          )
            props.osm_node_ids = el.nodes.map(String);
          if (props.osm_node_ids)
            props.osm_node_tags = props.osm_node_ids.map(id => nodeTags.get(id) || {});
          roads.push({
            type: "Feature",
            id: "way/" + el.id,
            properties: props,
            geometry: { type: "LineString", coordinates: coords },
          });
        } else if (t.building) {
          const c = el.geometry.every(Boolean) ? el.geometry.map(p=>[p.lon,p.lat]) : [];
          if (c.length >= 4 && c[0][0]===c.at(-1)[0] && c[0][1]===c.at(-1)[1])
            buildings.push({
              type: "Feature",
              id: "way/" + el.id,
              properties: etiquetas(el),
              geometry: { type: "Polygon", coordinates: [c] },
            });
        }
      } else if (el.type === "relation" && t.building) {
        const feature=relationBuildings.get(el);
        if (feature) buildings.push(feature);
      }
    }
    return {
      roads: { type: "FeatureCollection", features: roads },
      buildings: { type: "FeatureCollection", features: buildings },
      rios,
      data: osm.osm3s?.timestamp_osm_base || null,
    };
  }

  // reserva quando nenhum Overpass responde: o próprio servidor do OpenStreetMap entrega tudo o que
  // há numa caixa pequena (até 50 mil pontos). Vem sem geometria nas linhas; aqui ela é montada.
  const urlMapa = ([w, s, e, n]) =>
    `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w.toFixed(6)},${s.toFixed(6)},${e.toFixed(6)},${n.toFixed(6)}`;
  function deMapa(json) {
    const nos = new Map(),
      linhas = new Map(),
      elements = [];
    for (const el of json.elements || [])
      if (el.type === "node") nos.set(el.id, { lat: el.lat, lon: el.lon });
      else if (el.type === "way") linhas.set(el.id, el);
    const geom = (w) => (w.nodes || []).map((id) => nos.get(id) || null);
    for (const el of json.elements || []) {
      if (el.type === "node" && el.tags)
        elements.push(el);
      else if (el.type === "way" && el.tags)
        elements.push(el.nodes?.some((id) => nos.has(id)) || !el.center ? { ...el, geometry: geom(el) } : el); // com "out center" vem só o meio
      else if (el.type === "relation" && el.tags)
        elements.push({
          ...el,
          members: (el.members || []).map((m) =>
            m.type === "way" && linhas.has(m.ref)
              ? { ...m, geometry: geom(linhas.get(m.ref)) }
              : m,
          ),
        });
    }
    return { osm3s: json.osm3s, elements };
  }
  // The map API may return a relation in several tiles, with different member
  // ways/nodes present in each. Reconstruct geometry only after their union.
  function juntaMapa(partes) {
    return deMapa(junta(partes));
  }

  // O OpenStreetMap tem geometrias com defeito (um prédio cujo contorno se cruza, por exemplo) e uma só
  // não pode derrubar o download inteiro. valida(fc) é a validação da página, que lança erro.
  // Prédio com defeito vira um ponto no meio dele (as pessoas continuam lá); o resto sai da lista.
  function aproveita(fc, valida) {
    const features = [];
    let consertadas = 0,
      fora = 0;
    const passa = (f) => {
      try {
        valida({ type: "FeatureCollection", features: [f] });
        return true;
      } catch (e) {
        return false;
      }
    };
    for (const f of fc.features) {
      if (passa(f)) {
        features.push(f);
        continue;
      }
      const g = f.geometry,
        anel =
          g.type === "Polygon"
            ? g.coordinates[0]
            : g.type === "MultiPolygon"
              ? g.coordinates[0][0]
              : null;
      if (anel && anel.length) {
        const p = {
          ...f,
          geometry: {
            type: "Point",
            coordinates: [
              anel.reduce((t, c) => t + c[0], 0) / anel.length,
              anel.reduce((t, c) => t + c[1], 0) / anel.length,
            ],
          },
        };
        if (passa(p)) {
          features.push(p);
          consertadas++;
          continue;
        }
      }
      fora++;
    }
    return { fc: { type: "FeatureCollection", features }, consertadas, fora };
  }

  // Menos trechos por rua: tira os pontos de curva que mudam o traçado em menos de tolM metros.
  // Ficam as pontas e todo ponto onde duas ruas se encontram (os cruzamentos não mudam).
  function simplifica(roads, tolM = 4) {
    const usos = new Map();
    for (const f of roads.features)
      for (const id of f.properties.osm_node_ids || [])
        usos.set(id, (usos.get(id) || 0) + 1);
    const features = roads.features.map((f) => {
      const c = f.geometry.coordinates,
        ids = f.properties.osm_node_ids;
      if (
        f.geometry.type !== "LineString" ||
        c.length < 3 ||
        !ids ||
        ids.length !== c.length
      )
        return f;
      const kx = 111320 * Math.cos((c[0][1] * Math.PI) / 180),
        ky = 110570,
        fica = new Uint8Array(c.length);
      fica[0] = fica[c.length - 1] = 1;
      for (let i = 1; i < c.length - 1; i++)
        if (usos.get(ids[i]) > 1 || Object.keys(f.properties.osm_node_tags?.[i] || {}).length) fica[i] = 1;
      // Douglas-Peucker em cada pedaço entre dois pontos que ficam
      const pilha = [];
      let a = 0;
      for (let i = 1; i < c.length; i++)
        if (fica[i]) {
          if (i - a > 1) pilha.push([a, i]);
          a = i;
        }
      while (pilha.length) {
        const [i0, i1] = pilha.pop(),
          x0 = c[i0][0] * kx,
          y0 = c[i0][1] * ky,
          dx = c[i1][0] * kx - x0,
          dy = c[i1][1] * ky - y0,
          L2 = dx * dx + dy * dy;
        let pior = -1,
          dmax = tolM;
        for (let i = i0 + 1; i < i1; i++) {
          const px = c[i][0] * kx - x0,
            py = c[i][1] * ky - y0,
            t = L2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0,
            d = Math.hypot(px - t * dx, py - t * dy);
          if (d > dmax) {
            dmax = d;
            pior = i;
          }
        }
        if (pior > 0) {
          fica[pior] = 1;
          if (pior - i0 > 1) pilha.push([i0, pior]);
          if (i1 - pior > 1) pilha.push([pior, i1]);
        }
      }
      return {
        ...f,
        properties: {
          ...f.properties,
          osm_node_ids: ids.filter((_, i) => fica[i]),
          ...(f.properties.osm_node_tags ? { osm_node_tags: f.properties.osm_node_tags.filter((_, i) => fica[i]) } : {}),
        },
        geometry: {
          type: "LineString",
          coordinates: c.filter((_, i) => fica[i]),
        },
      };
    });
    return { type: "FeatureCollection", features };
  }

  // a área dividida em ladrilhos pequenos, para o servidor oficial (que só entrega áreas pequenas)
  function ladrilhos([w, s, e, n], passo = 0.02) {
    validaCaixa([w,s,e,n],{rasterMargin:true});
    if (!Number.isFinite(passo) || passo <= 0) throw Error("O tamanho dos ladrilhos deve ser um número positivo.");
    const nx = Math.max(1, Math.ceil((e - w) / passo)),
      ny = Math.max(1, Math.ceil((n - s) / passo)),
      dx = (e - w) / nx,
      dy = (n - s) / ny,
      out = [];
    if (nx*ny > 100000) throw Error("A área exige ladrilhos demais. Divida o planejamento em setores.");
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        out.push([w + i * dx, s + j * dy, w + (i + 1) * dx, s + (j + 1) * dy]);
    return out;
  }
  const quartos = ([w, s, e, n]) => {
    const mx = (w + e) / 2,
      my = (s + n) / 2;
    return [
      [w, s, mx, my],
      [mx, s, e, my],
      [w, my, mx, n],
      [mx, my, e, n],
    ];
  };
  // respostas de vários ladrilhos numa só, sem repetir o que aparece em dois deles
  function junta(partes) {
    const vistos = new Set(),
      elements = [];
    for (const p of partes)
      for (const el of p.elements || []) {
        const k = el.type + "/" + el.id;
        if (vistos.has(k)) continue;
        vistos.add(k);
        elements.push(el);
      }
    return { osm3s: partes.find((p) => p.osm3s)?.osm3s, elements };
  }

  // ruas e edificações só da área (o servidor oficial entrega a caixa maior, por causa dos rios)
  function recorta(r, caixa, caixaRuas = caixa) {
    // entra o que encosta na área: a caixa da geometria cruza a caixa da área (uma avenida reta pode
    // atravessar a área sem ter nenhum ponto dentro dela)
    const algum = (g, [w, s, e, n] = caixa) => {
      let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
      // GeoJSON positions may have altitude. Walk the coordinate nesting rather than
      // assuming every multipart geometry is a MultiPolygon. Avoid spreading vertices
      // into Math.min/max: large imported footprints can exceed the argument limit.
      function visit(c) {
        if (typeof c[0] === "number" && typeof c[1] === "number") {
          west = Math.min(west, c[0]); east = Math.max(east, c[0]);
          south = Math.min(south, c[1]); north = Math.max(north, c[1]);
        } else for (const part of c) visit(part);
      }
      visit(g.coordinates);
      return east >= w && west <= e && north >= s && south <= n;
    };
    return {
      ...r,
      roads: {
        type: "FeatureCollection",
        features: r.roads.features.filter((f) => algum(f.geometry, caixaRuas)),
      },
      buildings: {
        type: "FeatureCollection",
        features: r.buildings.features.filter((f) => algum(f.geometry)),
      },
    };
  }

  const urlLugar = (texto) =>
    "https://nominatim.openstreetmap.org/search?format=jsonv2&polygon_geojson=1&polygon_threshold=0.0005&limit=5&q=" +
    encodeURIComponent(texto);

  // Coordenadas coladas no lugar do nome: "-29.17, -51.87", "29°10'12\"S 51°52'13\"W", "S 29 10.2 W 51 52.2", UTM com o fuso, ou o
  // endereço do Google Maps, OpenStreetMap, Waze, Bing e Apple. Devolve [longitude, latitude], ou null se não for uma posição.
  const LINK_CURTO = /^\S*(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/)/i;
  // "lat: -29.17 lon: -51.87", "Lat: 29 10 12 S Lon: 51 52 13 W", {"lat":-29.17,"lng":-51.87} e ?lon=-51.87&lat=-29.17: o rótulo diz qual é qual.
  // Devolve [latitude, longitude]. O valor é lido inteiro, com minutos, segundos e lado; se sobrar pedaço de número, não é posição.
  const LADOS = {n:1,north:1,norte:1,nord:1,s:-1,south:-1,sul:-1,sur:-1,sud:-1,e:1,l:1,east:1,leste:1,este:1,est:1,w:-1,o:-1,west:-1,oeste:-1,ouest:-1,ovest:-1};
  function medida(t) {
    let m = /^["']?\s*[:=]?\s*["']?\s*(?:([NSLEOW])\s*)?([-+]?)(\d{1,3})(?!\d)([.,]\d+)?/i.exec(t); if (!m) return null;
    const antes = m[1], menos = m[2] === "-"; let g = Number(m[3]+(m[4] || "").replace(",",".")), fim = !!m[4], partes = 1; t = t.slice(m[0].length);
    for (const d of [60,3600]) {
      if (fim || !(m = /^(?:\s*[:°º'"]\s*|\s+)(\d{1,2})(?!\d)([.,]\d+)?/.exec(t))) break;
      const v = Number(m[1]+(m[2] || "").replace(",",".")); if (v >= 60) return {g:NaN};
      partes++; g += v/d; fim = !!m[2]; t = t.slice(m[0].length);
    }
    t = t.replace(/^\s*[°º'"]+/,""); m = antes ? null : /^\s*([a-zà-ú]+)\.?/i.exec(t); const nome = (antes || m?.[1] || "").toLowerCase(), lado = Object.hasOwn(LADOS,nome) ? LADOS[nome] : 0;
    if (/^e[-+]?\d/i.test(t) && fim || /^(?:[.,:]?|\s*[°º:'"]\s*)\d/.test(t) && !/^,\d/.test(t) || !fim && /^\s+\d/.test(t)) return {g:NaN};
    return {g:menos || lado < 0 ? -g : g,eixo:lado ? /^[ns]/.test(nome) ? "lat" : "lon" : "",exato:fim || partes > 1,partes,resto:m && lado ? t.slice(m[0].length) : t};
  }
  // "29°10'12\"S 51°52'12\"Oeste", "S29 10 12, W51 52 12" e "-29°10', -51°52'": dois valores, e mais nada no texto. Os dois dizem o lado, ou nenhum diz.
  function doisValores(t) {
    if (!/[°º:]|[a-z]/i.test(t)) return null;
    const a = medida(t.replace(/^[(\[]\s*/,"").replace(/\s*[)\]]?[.;]?\s*$/,"")), meio = a?.resto === undefined ? null : /^\s*[,;\/|]?\s*/.exec(a.resto); if (!meio || !Number.isFinite(a.g)) return null;
    const b = medida(a.resto.slice(meio[0].length)); if (!b || !Number.isFinite(b.g) || b.resto.trim() || a.eixo === b.eixo && a.eixo || !a.eixo !== !b.eixo) return null;
    if (a.eixo ? !a.exato || !b.exato : !/[°º]/.test(t) && (a.partes < 3 || b.partes < 3)) return null;
    return a.eixo === "lon" ? [b.g,a.g] : [a.g,b.g];
  }
  function rotulada(t) {
    const acha = r => { for (const m of t.matchAll(r)) { const v = medida(t.slice(m.index+m[0].length,m.index+m[0].length+60)); if (v) return v.g; } return NaN; },
      la = acha(/(?:^|[^a-z])m?lat(?:itude?|itudine)?\.?(?![a-z]{2})/gi), lo = acha(/(?:^|[^a-z])m?(?:longitudine|longitude?|long|lng|lon)\.?(?![a-z]{2})/gi);
    return Number.isFinite(la) && Number.isFinite(lo) ? [la,lo] : null;
  }
  function pontoEscrito(texto) {
    const t = numeroDe(texto).trim().replace(/[\u2212\u2013]/g,"-").replace(/[\u2032\u2019]/g,"'").replace(/[\u2033\u201d]/g,'"'), N = "([+-]?\\d{1,3}(?:\\.\\d+)?)", D = "([+-]?\\d{1,3}\\.\\d+)";
    const certo = (la,lo) => Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [lo,la] : null;
    // Plus Code inteiro (sozinho, com o nome do lugar depois ou no link plus.codes) e coordenada militar com precisão de 100 m ou melhor
    const plus = /^(?:(?:https?:\/\/)?plus\.codes\/)?([2-9CFGHJMPQRVWX]{8}(?:\+|%2B)[2-9CFGHJMPQRVWX]{2,7})(?:[\s,;?#\/].*)?$/i.exec(t); if (plus) return dePlus(plus[1].replace(/%2B/i,"+"));
    const militar = deMGRS(t); if (militar) return militar;
    if (/^(https?:\/\/|geo:|www\.|maps\.)|^[\w.-]+\.\w+\/\S*[@=\/#]/i.test(t)) {
      let u = t; try { u = decodeURIComponent(t.replace(/\+/g," ")); } catch (_) { /* endereço cortado no meio de um código */ }
      const sep = "\\s*[,~]\\s*";
      // Yandex, 2GIS e Mapy escrevem a longitude antes. Baidu e Amap usam a coordenada deslocada da China: não serve
      const host = /^(?:https?:\/\/)?([^\/?#]*)/i.exec(u)[1].toLowerCase(), troca = r => { const m = r.exec(u); return m && certo(+m[2],+m[1]); };
      if (/(^|\.)(amap|autonavi|baidu)\.com$/.test(host)) return null;
      if (/(^|\.)yandex\.[a-z.]+$/.test(host)) return troca(new RegExp("[?&](?:pt|whatshere\\[point\\])="+N+sep+N)) || troca(new RegExp("[?&](?:poi\\[point\\]|ll)="+N+sep+N));
      if (/(^|\.)2gis\.[a-z.]+$/.test(host)) return troca(new RegExp("/geo/(?:\\d+/)?"+D+sep+D)) || troca(new RegExp("[?&]m="+D+sep+D));
      if (/(^|\.)mapy\.(cz|com)$/.test(host)) return troca(new RegExp("[?&]x="+N+"&y="+N));
      if (/(^|\.)windy\.com$/.test(host)) { const m = new RegExp("\\.com/(?:[a-z]\\w*/)?"+D+"/"+D).exec(u) || new RegExp("\\?(?:[^?]*?,)?"+D+sep+D+",\\d").exec(u); return m && certo(+m[1],+m[2]); }
      // no Google, 3d e 4d são o lugar escolhido, e @ é o meio da tela
      const rotulo = !/(^|\.)google\./.test(host) && rotulada(u); if (rotulo) return certo(...rotulo);
      for (const r of [new RegExp("!3d"+N+"!4d"+N),new RegExp("[?&#](?:q|query|ll|sll|cp|center|destination|daddr|mlat|map|view)=(?:loc:|point:)?"+N+"(?:"+sep+"|&mlon=)"+N),new RegExp("^geo:"+N+","+N,"i"),
        new RegExp("/(?:place|search|dir)/(?:[^@]*/)?"+D+sep+D),new RegExp("^[^#]*@"+N+","+N+"(?![\\d.])"),new RegExp("#(?:.*&)?map=\\d+(?:\\.\\d+)?/"+N+"/"+N)]) { const m = r.exec(u), p = m && certo(+m[1],+m[2]); if (p) return p; }
      const gms = /\/(?:place|search)\/([^/@]*[°º][^/@]*)/.exec(u); return gms ? pontoEscrito(gms[1]) : null;
    }
    // WKT: longitude antes, na referência do SRID. A que a página não converte não vira posição
    const ponto = /^\s*(?:SRID=(\d+);)?\s*POINT\s*Z?\s*\(\s*([-+\d.]+)\s+([-+\d.]+)(?:\s+[-+\d.]+)?\s*\)$/i.exec(t);
    if (ponto) { let p = [+ponto[2],+ponto[3]]; try { const f = porSRID(ponto[1]); if (f) p = f(p); } catch (_) { return null; } return certo(p[1],p[0]); }
    const rotulo = rotulada(t) || doisValores(t); if (rotulo) return certo(...rotulo);
    if (/^\d{1,2}\s*[C-HJ-NP-X][\s,;]+\d{3}[.,]?\d{3}(?:[.,]\d+)?\s*(?:m\s*)?E?[\s,;]+\d[\d.,]{4,}\s*(?:m\s*)?[NS]?$/i.test(t)) { const u = parLatLon(t); return u && certo(u[1],u[0]); } // UTM em metros inteiros
    if (!/\d[.,°º:'"]\d|\d\s*[°ºNSLEOW]|[NS]\s*\d/i.test(t) || /[.,]\d{3}[.,]\d{3}\D/.test(t)) return null; // dois números inteiros podem ser um endereço
    const p = parLatLon(t);
    return p && certo(p[1],p[0]);
  }

  // respostas do Nominatim -> [{nome, caixa [o,s,l,n], limite (Polygon/MultiPolygon ou null)}]
  function lugares(lista) {
    return (lista || [])
      .map((r) => {
        const b = (r.boundingbox || []).map(Number);
        if (b.length !== 4 || !b.every(Number.isFinite)) return null;
        const g = r.geojson;
        return {
          nome: r.display_name || r.name || "",
          caixa: [b[2], b[0], b[3], b[1]],
          // ponto central do lugar (para um município, costuma ser o centro da cidade)
          centro:
            Number.isFinite(+r.lat) && Number.isFinite(+r.lon)
              ? [+r.lon, +r.lat]
              : null,
          limite:
            g && (g.type === "Polygon" || g.type === "MultiPolygon") ? g : null,
          // relação do OSM (município): permite achar a sede quando o ponto central cai no interior
          relacao: r.osm_type === "relation" && r.osm_id ? r.osm_id : null,
        };
      })
      .filter(Boolean)
      .filter((l, i, t) => t.findIndex((x) => x.nome === l.nome) === i);
  }

  // Sede do município: o Nominatim às vezes dá o centro geométrico do território (em Pelotas, a
  // 23 km da cidade). A relação no OSM costuma apontar a sede (admin_centre) ou o rótulo (label).
  const urlRelacao = (id) =>
    "https://api.openstreetmap.org/api/0.6/relation/" + id + ".json";
  const urlNo = (id) =>
    "https://api.openstreetmap.org/api/0.6/node/" + id + ".json";
  function sedeDaRelacao(resp) {
    const m = resp?.elements?.[0]?.members || [],
      no = (papel) => m.find((x) => x.type === "node" && x.role === papel);
    return (no("admin_centre") || no("label"))?.ref ?? null;
  }
  function pontoDoNo(resp, caixa) {
    const n = resp?.elements?.[0],
      p = [Number(n?.lon), Number(n?.lat)];
    return p.every(Number.isFinite) &&
      p[0] >= caixa[0] &&
      p[0] <= caixa[2] &&
      p[1] >= caixa[1] &&
      p[1] <= caixa[3]
      ? p
      : null;
  }

  // rios mapeados: a drenagem do HAND sem precisar da bacia inteira
  // o mesmo pedido em duas partes menores, para quando o servidor não dá conta dele inteiro
  function consultaPartes(caixa, caixaRios) {
    const bb = caixaTxt(caixa);
    return [
      `[out:json][timeout:120];way["highway"]${bb};out body geom;${caixaRios ? RIOS(caixaTxt(caixaRios)) : ""}`,
      `[out:json][timeout:120];(way["building"]${bb};relation["building"]${bb};);out tags center;`,
    ];
  }
  function consultaRios(caixa) {
    return `[out:json][timeout:90];${RIOS(caixaTxt(caixa))}`;
  }
  // células da grade (largura x altura sobre a caixa) por onde passa rio; devolve {mascara, celulas}
  // junta pedaços de linha pelas pontas e devolve só os anéis fechados (pedaço que não fecha não é preenchido)
  // Junta pedaços de linha pelas pontas. Pontos vazios (fora da caixa pedida) cortam o pedaço.
  // Devolve os anéis fechados e as cadeias que não fecharam.
  function aneis(pedacos) {
    const igual = (a, b) => a && b && a.lat === b.lat && a.lon === b.lon,
      livres = [],
      fechados = [],
      abertos = [];
    for (const g of pedacos) {
      let atual = [];
      for (const p of g) {
        if (p) atual.push(p);
        else {
          if (atual.length > 1) livres.push(atual);
          atual = [];
        }
      }
      if (atual.length > 1) livres.push(atual);
    }
    while (livres.length) {
      let anel = livres.shift();
      for (let mudou = true; mudou && !igual(anel[0], anel.at(-1)); ) {
        mudou = false;
        for (let i = 0; i < livres.length; i++) {
          const g = livres[i];
          if (igual(anel.at(-1), g[0])) anel = anel.concat(g.slice(1));
          else if (igual(anel.at(-1), g.at(-1)))
            anel = anel.concat(g.slice(0, -1).reverse());
          else if (igual(anel[0], g.at(-1))) anel = g.slice(0, -1).concat(anel);
          else if (igual(anel[0], g[0]))
            anel = g.slice(1).reverse().concat(anel);
          else continue;
          livres.splice(i, 1);
          mudou = true;
          break;
        }
      }
      if (anel.length >= 4 && igual(anel[0], anel.at(-1))) fechados.push(anel);
      else abertos.push(anel);
    }
    return { fechados, abertos };
  }
  function mascaraRios(osm, [w, s, e, n], largura, altura) {
    const m = new Uint8Array(largura * altura),
      cx = (lon) => ((lon - w) / (e - w)) * largura,
      cy = (lat) => ((n - lat) / (n - s)) * altura,
      marca = (x, y, target = m) => {
        x = Math.floor(x);
        y = Math.floor(y);
        if (x >= 0 && y >= 0 && x < largura && y < altura)
          target[y * largura + x] = 1;
      };
    function clipLine(x0,y0,x1,y1) {
      if (![x0,y0,x1,y1].every(Number.isFinite)) return null;
      const dx=x1-x0,dy=y1-y0;let lo=0,hi=1;
      for (const [p,q] of [[-dx,x0],[dx,largura-x0],[-dy,y0],[dy,altura-y0]]) {
        if (p===0) { if(q<0)return null; continue; }
        const t=q/p;
        if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);
        if(lo>hi)return null;
      }
      return [x0+lo*dx,y0+lo*dy,x0+hi*dx,y0+hi*dy];
    }
    function linha(g, target = m) {
      // pontos fora da caixa vêm vazios: o trecho que sai da área não é ligado em linha reta
      const pts = g;
      for (let i = 1; i < pts.length; i++) {
        if (!pts[i - 1] || !pts[i]) continue;
        // Work only on the visible segment. A distant source vertex must not
        // make a river crossing this raster disappear at a sampling cutoff.
        const clipped=clipLine(cx(pts[i-1].lon),cy(pts[i-1].lat),cx(pts[i].lon),cy(pts[i].lat));
        if(!clipped)continue;
        const [x0,y0,x1,y1]=clipped,
          passos = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
        for (let k = 0; k <= passos; k++)
          marca(x0 + ((x1 - x0) * k) / passos, y0 + ((y1 - y0) * k) / passos, target);
      }
    }
    // Only closed water outlines are filled. A missing island outline keeps
    // the relation at its mapped banks instead of assuming the interior is water.
    function miolo(g, target = m, value = 1) {
      // interior do polígono de água, por varredura das linhas da grade
      const pts = g.filter(Boolean).map((p) => [cx(p.lon), cy(p.lat)]);
      if (pts.length < 3) return;
      let low = Infinity, high = -Infinity;
      for (const p of pts) { low = Math.min(low, p[1]); high = Math.max(high, p[1]); }
      const ya = Math.max(0, Math.floor(low)), yb = Math.min(altura - 1, Math.ceil(high));
      for (let y = ya; y <= yb; y++) {
        const yc = y + 0.5,
          xs = [];
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i],
            [xj, yj] = pts[j];
          if (yi > yc !== yj > yc)
            xs.push(xi + ((yc - yi) * (xj - xi)) / (yj - yi));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2)
          for (
            let x = Math.max(0, Math.ceil(xs[k] - 0.5));
            x <= Math.min(largura - 1, Math.floor(xs[k + 1] - 0.5));
            x++
          )
            target[y * largura + x] = value;
      }
    }
    const polygons = new Map(), represented = new Set();
    for (const el of osm.elements || []) if (el.type === "relation") {
      const members = (el.members || []).filter(m => Array.isArray(m.geometry));
      if (el.tags?.type !== "multipolygon" && !members.some(m => ["outer","inner"].includes(m.role))) continue;
      const outer = members.filter(m => m.role === "outer" || !m.role),
        inner = members.filter(m => m.role === "inner"),
        shells = aneis(outer.map(m => m.geometry)), holes = aneis(inner.map(m => m.geometry));
      polygons.set(el, {outer, shells, holes});
      // A separately returned member way is the same water outline, not a
      // second body of water allowed to refill this relation's islands.
      if (shells.fechados.length) for (const member of outer)
        if (member.ref != null) represented.add(String(member.ref));
    }
    for (const el of osm.elements || []) {
      const t = el.tags || {};
      if (el.type === "way" && Array.isArray(el.geometry)) {
        linha(el.geometry);
        if (!represented.has(String(el.id)) && (t.natural === "water" || t.waterway === "riverbank"))
          for (const ring of aneis([el.geometry]).fechados) miolo(ring);
      } else if (el.type === "relation") {
        const polygon = polygons.get(el);
        if (!polygon) {
          for (const member of el.members || []) if (Array.isArray(member.geometry)) linha(member.geometry);
          continue;
        }
        // Clear islands only in this relation's raster. Other mapped streams
        // or water bodies retain their drainage cells, regardless of order.
        const local = new Uint8Array(m.length);
        for (const member of polygon.outer) linha(member.geometry, local);
        if (!polygon.holes.abertos.length) {
          for (const ring of polygon.shells.fechados) miolo(ring, local);
          for (const ring of polygon.holes.fechados) miolo(ring, local, 0);
        }
        for (let i=0;i<m.length;i++) m[i] |= local[i];
      }
    }
    let celulas = 0;
    for (const v of m) celulas += v;
    return { mascara: m, celulas };
  }

  // relevo do mundo todo que o navegador consegue ler direto (Terrain Tiles, formato terrarium)
  const RELEVO_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/",
    RELEVO_FONTE =
      "Terrain Tiles (AWS/Mapzen: SRTM e outras bases abertas, cerca de 30 m)";
  const tx = (lon, z) => ((lon + 180) / 360) * 2 ** z,
    ty = (lat, z) => {
      const r = (lat * Math.PI) / 180;
      return (
        ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z
      );
    };
  // maior zoom (até 13) em que a caixa cabe em poucos quadros
  function quadrosRelevo([w, s, e, n], maximo = 30) {
    validaCaixa([w,s,e,n],{rasterMargin:true});
    if (!Number.isInteger(maximo) || maximo < 1) throw Error("O limite de quadros do relevo deve ser um inteiro positivo.");
    for (let z = 13; z >= 5; z--) {
      const x0 = Math.min(2**z-1,Math.max(0,Math.floor(tx(w, z)))),
        x1 = Math.max(x0,Math.min(2**z-1,Math.ceil(tx(e, z)) - 1)),
        y0 = Math.min(2**z-1,Math.max(0,Math.floor(ty(n, z)))),
        y1 = Math.max(y0,Math.min(2**z-1,Math.ceil(ty(s, z)) - 1));
      if (x1 >= x0 && y1 >= y0 && (x1 - x0 + 1) * (y1 - y0 + 1) <= maximo) return { z, x0, x1, y0, y1 };
    }
    throw Error(
      "Área grande demais para buscar o relevo. Reduza a área de interesse.",
    );
  }
  // Grade do relevo presa aos pixels dos quadros (no zoom z): cada ponto da grade é um pixel do
  // relevo (ou a média de um bloco fixo de f × f pixels, em área grande). Assim a mesma rua cai
  // sempre no mesmo valor, qualquer que seja a área marcada; com uma grade solta, a escolha do
  // pixel mais próximo mudava o relevo em 1 a 2 m e a mancha mudava de casa em casa.
  function gradeRelevo(caixa, maxCelulas = 250000) {
    if (!Number.isInteger(maxCelulas) || maxCelulas < 1) throw Error("O limite de células do relevo deve ser um inteiro positivo.");
    const { z } = quadrosRelevo(caixa),
      P = 256,
      [w, s, e, n] = caixa,
      lon = (X) => (X / (P * 2 ** z)) * 360 - 180,
      lat = (Y) =>
        (Math.atan(Math.sinh(Math.PI * (1 - (2 * Y) / (P * 2 ** z)))) * 180) /
        Math.PI;
    // Divisores de 256 mantêm os blocos alinhados aos quadros, inclusive em
    // 180°. Um bloco de 3 pixels podia pedir um quadro inexistente além da borda.
    for (let f = 1; f <= P; f *= 2) {
      const world = P * 2 ** z,
        X0 = Math.max(0,Math.min(world-f,Math.floor((tx(w, z) * P) / f) * f)),
        X1 = Math.max(X0+f,Math.min(world,Math.ceil((tx(e, z) * P) / f) * f)),
        Y0 = Math.max(0,Math.min(world-f,Math.floor((ty(n, z) * P) / f) * f)),
        Y1 = Math.max(Y0+f,Math.min(world,Math.ceil((ty(s, z) * P) / f) * f)),
        width = (X1 - X0) / f,
        height = (Y1 - Y0) / f;
      if (width > 0 && height > 0 && width * height <= maxCelulas)
        return {
          z,
          f,
          X0,
          Y0,
          width,
          height,
          bbox: [lon(X0), lat(Y1), lon(X1), lat(Y0)],
          x0: Math.floor(X0 / P),
          x1: Math.floor((X1 - 1) / P),
          y0: Math.floor(Y0 / P),
          y1: Math.floor((Y1 - 1) / P),
        };
    }
    throw Error("O limite de células é baixo demais para amostrar esse recorte. Aumente o limite ou reduza a área.");
  }
  // metros a partir das cores de um ponto do quadro
  const alturaTerrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;
  // Transparência e o valor reservado não representam uma cota de terreno.
  const amostraTerrarium = (r,g,b,a=255) => {
    const value=alturaTerrarium(r,g,b);
    return a!==255 || value===-32768 ? NaN : value;
  };
  // caixa aumentada em volta da área (o rio e as margens costumam passar da borda)
  // Relevo e rios precisam de margem em volta da área: o rio muitas vezes passa logo fora dela, e sem
  // ele a mancha sai errada. Pelo menos minKm de cada lado.
  function folga([w, s, e, n], f = 0.25, minKm = 1.5) {
    validaCaixa([w,s,e,n],{allowDegenerate:true});
    if (![f,minKm].every(v=>Number.isFinite(v)&&v>=0)) throw Error("A margem do relevo deve ser finita e não negativa.");
    const kx = 111.32 * Math.cos((((s + n) / 2) * Math.PI) / 180),
      dx = Math.max((e - w) * f, minKm / kx),
      dy = Math.max((n - s) * f, minKm / 110.57);
    // perto da longitude 180° a folga para na linha de data (os servidores recusam longitude fora de ±180)
    return [Math.max(-180, w - dx), Math.max(-84, s - dy), Math.min(180, e + dx), Math.min(84, n + dy)];
  }
  const trechos = (roads) =>
    roads.features.reduce(
      (t, f) => t + (f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates])
        .reduce((sum,line)=>sum+Math.max(0,line.length-1),0),
      0,
    );

  const api = {
    shapeDatum,
    fazZip,
    entortaGDB,
    referenciaRaster,
    defineNacional,
    projeta,
    gradeDeTexto,
    dePRJ,
    wkt1,
    referenciaPelaArea,
    peEmMetros,
    unidadePelaRegiao,
    unidadeDaCota,
    cotaEmMetros,
    arquivosDeRelevo,
    juntaQuadros,
    envolve,
    reprojetaGrade,
    shapeZipMetadata,
    aparaBorda,
    semTecnico,
    leArquivo,
    conversorCRS,
    grau,
    BUILDING_SOURCE,
    BUILDING_BASE,
    buildingCountries,
    globalBuildings,
    mergeBuildings,
    consultaRios,
    consultaPartes,
    mascaraRios,
    RELEVO_URL,
    RELEVO_FONTE,
    tx,
    ty,
    aproveita,
    simplifica,
    urlMapa,
    ladrilhos,
    recorta,
    quartos,
    junta,
    deMapa,
    quadrosRelevo,
    gradeRelevo,
    alturaTerrarium,
    amostraTerrarium,
    folga,
    umArquivo,
    deZstd,
    trechos,
    SERVIDORES,
    AREA_MAX_KM2,
    MAX_DOWNLOAD_BUILDINGS,
    MAX_DOWNLOAD_SEGMENTS,
    AREA_AUTO_CROP_KM2,
    areaKm2,
    validaCaixa,
    consulta,
    converte,
    juntaMapa,
    urlLugar,
    pontoEscrito,
    dePlus,
    plusCurto,
    LINK_CURTO,
    TRES_PALAVRAS,
    SEM_POSICAO,
    lugares,
    urlRelacao,
    urlNo,
    sedeDaRelacao,
    pontoDoNo,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.CenarioOSM = api;
})(typeof self !== "undefined" ? self : this);
