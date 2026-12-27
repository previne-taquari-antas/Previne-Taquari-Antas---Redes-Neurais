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
    if(!codes.length)throw Error("A base global não tem cobertura catalogada nesta área. Importe a base do município.");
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
  ].join("|")+")");
  // Projeções conferidas em 7.800 sistemas da base EPSG/ESRI (diferença até 2 m). Nas demais o leitor de
  // Shapefile pode deslocar o mapa em quilômetros sem avisar.
  const PROJECAO_LIDA = /^(?:transverse_mercator|gauss_kruger|lambert_conformal_conic(?:_[12]sp(?:_belgium)?)?|albers(?:_conic_equal_area)?|lambert_azimuthal_equal_area|(?:oblique|double|polar)_stereographic|stereographic_south_pole|hotine_oblique_mercator(?:_azimuth_(?:center|natural_origin))?|polyconic|cassini(?:_soldner)?|mercator(?:_1sp|_auxiliary_sphere)?|krovak)$/i;
  // Inspect only projection sidecars before the Shapefile reader chooses a
  // built-in datum shift. Historical local datums can have several regional
  // operations; a CRS name alone does not identify the operation used by a SIG.
  function shapeDatum(prj) {
    if(typeof prj!=="string"||!prj.trim())throw Error("Shapefile sem referência de coordenadas. Inclua o arquivo .prj ou importe GeoJSON convertido para WGS84 no SIG do município.");
    const projecao=/\bPROJECTION\s*\[\s*["']([^"']+)["']/i.exec(prj)?.[1];
    if(projecao&&!PROJECAO_LIDA.test(projecao))
      throw Error("A página não lê a projeção deste Shapefile. No QGIS, exporte de novo em EPSG:4326 e envie outra vez. A base carregada foi mantida.");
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
  const ERRO_FORMATO = "Não reconheci este arquivo. Envie GeoJSON, GeoPackage, Shapefile, KML ou KMZ (Google Earth), GPX ou planilha (Excel ou CSV) com latitude e longitude.";
  const XML_LOCAL = (no, nome) => [...no.children].filter(x => x.localName === nome);
  // UTF-8 (com ou sem marca), UTF-16 com marca e, se não for UTF-8 válido, a codificação antiga do Windows.
  function textoDe(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
    try { return new TextDecoder("utf-8", {fatal:true}).decode(bytes); }
    catch (_) { return new TextDecoder("windows-1252").decode(bytes); }
  }
  // UTM (Krüger, erro abaixo de 1 mm dentro do fuso) e Web Mercator para longitude/latitude.
  function deUTM(fuso, sul) {
    const a = 6378137, f = 1/298.257222101, n = f/(2-f), k0 = .9996, A = a/(1+n)*(1+n*n/4+n**4/64),
      b = [n/2-2*n*n/3+37*n**3/96, n*n/48+n**3/15, 17*n**3/480],
      d = [2*n-2*n*n/3-2*n**3, 7*n*n/3-8*n**3/5, 56*n**3/15], lon0 = fuso*6-183;
    return ([x,y]) => {
      const xi = (y-(sul?1e7:0))/(k0*A), eta = (x-5e5)/(k0*A);
      let u = xi, v = eta;
      b.forEach((c,i) => { const j=2*(i+1); u -= c*Math.sin(j*xi)*Math.cosh(j*eta); v -= c*Math.cos(j*xi)*Math.sinh(j*eta); });
      const chi = Math.asin(Math.sin(u)/Math.cosh(v));
      return [lon0+Math.atan2(Math.sinh(v),Math.cos(u))*180/Math.PI,
        (chi+d.reduce((s,c,i) => s+c*Math.sin(2*(i+1)*chi),0))*180/Math.PI];
    };
  }
  // O caminho de volta: longitude/latitude para metros, para ler relevo em UTM.
  function paraUTM(fuso, sul) {
    const a = 6378137, f = 1/298.257222101, n = f/(2-f), k0 = .9996, A = a/(1+n)*(1+n*n/4+n**4/64), g = 2*Math.sqrt(n)/(1+n),
      c = [n/2-2*n*n/3+5*n**3/16, 13*n*n/48-3*n**3/5, 61*n**3/240], lon0 = fuso*6-183;
    return ([lon,lat]) => {
      const s = Math.sin(lat*Math.PI/180), dl = (lon-lon0)*Math.PI/180, t = Math.sinh(Math.atanh(s)-g*Math.atanh(g*s)),
        xi = Math.atan2(t,Math.cos(dl)), eta = Math.asinh(Math.sin(dl)/Math.hypot(t,Math.cos(dl)));
      let x = eta, y = xi;
      c.forEach((v,i) => { const j = 2*(i+1); x += v*Math.cos(j*xi)*Math.sinh(j*eta); y += v*Math.sin(j*xi)*Math.cosh(j*eta); });
      return [5e5+k0*A*x, (sul ? 1e7 : 0)+k0*A*y];
    };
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
  // Referência de um GeoTIFF: {graus:true}, {codigo, ida, volta} para UTM e Web Mercator, ou null se a página não converte.
  function referenciaRaster(chaves) {
    const c = chaves.ProjectedCSTypeGeoKey, g = chaves.GeographicTypeGeoKey;
    if (!c) return g === 4326 || GRAUS_ATUAIS.has(g) ? {graus:true} : null;
    if (c === 3857) return {codigo:c,volta:conversorCRS("EPSG:3857"),ida:([lon,lat]) => [lon*Math.PI/180*6378137,Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))*6378137]};
    const utm = utmDe(c);
    return utm ? {codigo:c,ida:paraUTM(...utm),volta:deUTM(...utm)} : null;
  }
  // Caixa que contém a caixa dada depois da conversão (as bordas viram curvas leves).
  function envolve([w,s,e,n], f) {
    const p = [];
    for (let i=0;i<=16;i++) { const x = w+(e-w)*i/16, y = s+(n-s)*i/16; p.push(f([x,s]),f([x,n]),f([w,y]),f([e,y])); }
    return [Math.min(...p.map(q => q[0])),Math.min(...p.map(q => q[1])),Math.max(...p.map(q => q[0])),Math.max(...p.map(q => q[1]))];
  }
  // Relevo em metros para uma grade regular em graus, do mesmo espaçamento, por interpolação entre os 4 pontos vizinhos.
  function reprojetaGrade({values,width,height,bbox}, {ida,volta}, alvo) {
    const caixa = envolve(bbox,volta), b = alvo ? [Math.max(caixa[0],alvo[0]),Math.max(caixa[1],alvo[1]),Math.min(caixa[2],alvo[2]),Math.min(caixa[3],alvo[3])] : caixa,
      dx = (bbox[2]-bbox[0])/width, dy = (bbox[3]-bbox[1])/height, m = envolve(b,ida),
      W = Math.max(1,Math.round((m[2]-m[0])/dx)), H = Math.max(1,Math.round((m[3]-m[1])/dy)), saida = new Array(W*H), PASSO = 16;
    const nos = (y) => { const l = []; for (let x=0;x<W+PASSO;x+=PASSO) { const q = ida([b[0]+(x+.5)/W*(b[2]-b[0]),y]); l.push((q[0]-bbox[0])/dx-.5,(bbox[3]-q[1])/dy-.5); } return l; };
    for (let y=0;y<H;y++) {
      const l = nos(b[3]-(y+.5)/H*(b[3]-b[1]));
      for (let x=0;x<W;x++) {
        const k = Math.floor(x/PASSO)*2, t = (x%PASSO)/PASSO, c = l[k]+(l[k+2]-l[k])*t, r = l[k+1]+(l[k+3]-l[k+1])*t;
        // fora do arquivo não há cota; a meia célula da borda usa a célula da borda
        if (c < -.5 || r < -.5 || c > width-.5 || r > height-.5) { saida[y*W+x] = NaN; continue; }
        const c0 = Math.min(width-1,Math.max(0,Math.floor(c))), r0 = Math.min(height-1,Math.max(0,Math.floor(r))), c1 = Math.min(width-1,c0+1), r1 = Math.min(height-1,r0+1),
          u = Math.min(1,Math.max(0,c-c0)), v = Math.min(1,Math.max(0,r-r0)), q = [[r0,c0,(1-u)*(1-v)],[r0,c1,u*(1-v)],[r1,c0,(1-u)*v],[r1,c1,u*v]];
        let soma = 0;
        for (const [i,j,peso] of q) if (peso > 1e-9) soma += peso*values[i*width+j]; // vizinho sem cota deixa a célula sem cota
        saida[y*W+x] = soma;
      }
    }
    return {values:saida,width:W,height:H,bbox:b};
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
    return null;
  }
  const mapeia = (c, f) => Array.isArray(c?.[0]) ? c.map(x => mapeia(x,f)) : Array.isArray(c) && c.length > 1 && c.every(Number.isFinite) ? f(c) : c;
  function paraGraus(data) {
    const nome = data?.crs?.type === "name" ? data.crs.properties?.name : null, converte = nome && conversorCRS(nome);
    if (!converte) return data; // o motor confere e recusa referência desconhecida
    const {crs,...resto} = data, geo = g => !g ? g : g.geometries ? {...g,geometries:g.geometries.map(geo)} : {...g,coordinates:mapeia(g.coordinates,converte)};
    if (resto.type === "FeatureCollection" && Array.isArray(resto.features)) resto.features = resto.features.map(f => f?.geometry ? {...f,geometry:geo(f.geometry)} : f);
    else if (resto.type === "Feature") resto.geometry = geo(resto.geometry);
    else return geo(resto);
    return resto;
  }
  function deJSON(texto) {
    const t = texto.replace(/^\uFEFF/,"").trim();
    if (!t) throw Error("O arquivo está vazio.");
    try { return JSON.parse(t); }
    catch (_) {
      // GeoJSON com uma feição por linha
      const linhas = t.split(/\r?\n/).map(x => x.replace(/^\x1e/,"").trim()).filter(Boolean);
      if (linhas.length > 1) try {
        const fs = linhas.map(x => JSON.parse(x));
        if (fs.every(f => f?.type === "Feature")) return {type:"FeatureCollection",features:fs};
      } catch (_) { /* cai no erro abaixo */ }
      throw Error("O arquivo começa como GeoJSON, mas está incompleto ou com erro. Exporte de novo e envie outra vez.");
    }
  }
  function deXML(texto) {
    const le = t => new DOMParser().parseFromString(t,"application/xml");
    let doc = le(texto.replace(/^\uFEFF/,"").trim());
    // KML antigo usa prefixos sem declarar (gx:, atom:); sem eles o conteúdo é legível
    if (doc.getElementsByTagName("parsererror").length)
      doc = le(texto.replace(/^\uFEFF/,"").trim().replace(/<(\/?)[\w.-]+:/g,"<$1").replace(/\s[\w.-]+:[\w.-]+\s*=\s*("[^"]*"|'[^']*')/g,""));
    if (doc.getElementsByTagName("parsererror").length) throw Error("O arquivo KML ou GPX está incompleto ou com erro. Exporte de novo e envie outra vez.");
    const todos = nome => [...doc.getElementsByTagNameNS("*",nome)], tipo = doc.documentElement.localName.toLowerCase(),
      feicao = (type,coordinates,properties) => ({type:"Feature",properties,geometry:{type,coordinates}}),
      texto1 = (no,nome) => XML_LOCAL(no,nome)[0]?.textContent.trim() || "";
    if (tipo === "gpx") {
      const p = no => [Number(no.getAttribute("lon")),Number(no.getAttribute("lat"))],
        props = no => { const n = texto1(no,"name"); return n ? {nome:n,name:n} : {}; }, saida = [];
      for (const w of todos("wpt")) saida.push(feicao("Point",p(w),props(w)));
      for (const r of todos("rte")) saida.push(feicao("LineString",XML_LOCAL(r,"rtept").map(p),props(r)));
      for (const t of todos("trk")) for (const s of XML_LOCAL(t,"trkseg")) saida.push(feicao("LineString",XML_LOCAL(s,"trkpt").map(p),props(t)));
      return {type:"FeatureCollection",features:saida.filter(f => f.geometry.type === "Point" || f.geometry.coordinates.length > 1)};
    }
    if (tipo !== "kml") throw Error(ERRO_FORMATO);
    const coords = no => { const c = XML_LOCAL(no,"coordinates")[0]; return (c?.textContent || "").trim().split(/\s+/).filter(Boolean).map(x => x.split(",").slice(0,2).map(Number)); };
    function geometrias(no) {
      const saida = [];
      for (const g of no.children) {
        const n = g.localName;
        if (n === "Point") { const c = coords(g)[0]; if (c) saida.push({type:"Point",coordinates:c}); }
        else if (n === "LineString" || n === "LinearRing") saida.push({type:"LineString",coordinates:coords(g)});
        else if (n === "Polygon") saida.push({type:"Polygon",coordinates:["outerBoundaryIs","innerBoundaryIs"]
          .flatMap(b => XML_LOCAL(g,b).flatMap(x => XML_LOCAL(x,"LinearRing"))).map(coords)});
        else if (n === "MultiGeometry") {
          // várias áreas juntas são um item só: uma casa em duas partes não vira duas casas
          const partes = geometrias(g);
          if (partes.length > 1 && partes.every(x => x.type === "Polygon")) saida.push({type:"MultiPolygon",coordinates:partes.map(x => x.coordinates)});
          else saida.push(...partes);
        }
      }
      return saida;
    }
    const saida = [];
    for (const marca of todos("Placemark")) {
      const props = {}, nome = texto1(marca,"name"), ext = XML_LOCAL(marca,"ExtendedData")[0];
      if (ext) {
        for (const d of XML_LOCAL(ext,"Data")) props[d.getAttribute("name")] = texto1(d,"value");
        for (const s of XML_LOCAL(ext,"SchemaData")) for (const d of XML_LOCAL(s,"SimpleData")) props[d.getAttribute("name")] = d.textContent.trim();
      }
      if (nome) { props.nome ??= nome; props.name ??= nome; }
      for (const g of geometrias(marca)) saida.push({type:"Feature",properties:{...props},geometry:g});
    }
    if (!saida.length && todos("NetworkLink").length)
      throw Object.assign(Error("Este KML só tem um link para o mapa, sem os desenhos. No Google Maps ou Earth, exporte com a opção de incluir os dados no arquivo."),{soLink:true});
    return {type:"FeatureCollection",features:saida};
  }
  const semAcento = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");
  function linhasCSV(texto, sep) {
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
    return linhas.filter(l => l.some(x => x.trim()));
  }
  // Aceita -29.46, -29,46 e 29°27'36" S. O = oeste, em português e espanhol.
  function grau(v) {
    const t = String(v ?? "").trim();
    if (/[°º]/.test(t)) {
      const n = (t.match(/\d+(?:[.,]\d+)?/g) || []).map(x => Number(x.replace(",","."))), lado = /([NSLEOW])\s*$/i.exec(t)?.[1].toUpperCase();
      if (!n.length || n.length > 3) return NaN;
      const g = n[0]+(n[1]||0)/60+(n[2]||0)/3600;
      return /^\s*-/.test(t) || ["S","O","W"].includes(lado) ? -g : g;
    }
    return /^[+-]?\d+(?:[.,]\d+)?$/.test(t) ? Number(t.replace(",",".")) : NaN;
  }
  const CSV_CAMPOS = {nome:"nome",name:"nome",nombre:"nome",capacidade:"capacidade",capacity:"capacidade",capacidad:"capacidade",
    ocupacao:"ocupacao",occupancy:"ocupacao",ocupacion:"ocupacao",pessoas:"pessoas",people:"pessoas",personas:"pessoas"};
  function deCSV(texto) {
    const t = texto.replace(/^\uFEFF/,"").replace(/^sep=.\r?\n/i,""), cabeca = t.slice(0,t.search(/[\r\n]/) < 0 ? t.length : t.search(/[\r\n]/)),
      sep = [";","\t",","].map(s => [cabeca.split(s).length,s]).sort((a,b) => b[0]-a[0])[0][1],
      linhas = linhasCSV(t,sep);
    return deLinhas(linhas.shift() || [],linhas);
  }
  const colunasLatLon = cab => [["latitude","lat","latitud","y"],["longitude","lon","long","lng","longitud","x"]].map(nomes => cab.findIndex(c => nomes.includes(c)));
  const colunaWKT = cab => cab.findIndex(c => /^(wkt|wkt_geom|geom_wkt|geometry|geometria|geom|the_geom|wkb_geometry)$/.test(c));
  function deLinhas(cabeca, linhas) {
    const cab = cabeca.map(semAcento), [la,lo] = colunasLatLon(cab), wk = colunaWKT(cab);
    if (wk >= 0 && linhas.some(l => deWKT(l[wk]))) {
      const saida = []; let semCoordenada = 0;
      for (const l of linhas) {
        const geometry = deWKT(l[wk]), props = {};
        if (!geometry) { semCoordenada++; continue; }
        cab.forEach((c,i) => { const v = i === wk || !c ? "" : (l[i] ?? "").trim(); if (v !== "") props[c] = v; });
        for (const c in CSV_CAMPOS) if (c in props) props[CSV_CAMPOS[c]] ??= props[c];
        saida.push({type:"Feature",properties:props,geometry});
      }
      return {data:{type:"FeatureCollection",features:saida,desenhos:true},semCoordenada};
    }
    if (la < 0 || lo < 0) throw Error("A planilha precisa ter uma coluna latitude e uma coluna longitude, com esses nomes na primeira linha.");
    const saida = []; let semCoordenada = 0;
    for (const l of linhas) {
      const p = [grau(l[lo]),grau(l[la])];
      if (!p.every(Number.isFinite)) { semCoordenada++; continue; }
      const props = {};
      cab.forEach((c,i) => { if (i === la || i === lo || !c) return; const v = (l[i] ?? "").trim(); if (v !== "") props[Object.hasOwn(CSV_CAMPOS,c) ? CSV_CAMPOS[c] : c] = v; });
      saida.push({type:"Feature",properties:props,geometry:{type:"Point",coordinates:p}});
    }
    return {data:{type:"FeatureCollection",features:saida},semCoordenada};
  }
  // Conteúdo de um ZIP comum (KMZ ou GeoJSON compactado), com limite do tamanho descompactado.
  async function abreZip(bytes, quer) {
    const v = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), ruim = () => Error("O arquivo compactado está incompleto ou usa um formato que a página não lê. Gere um ZIP ou KMZ comum.");
    try {
      let fim = -1;
      for (let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--) if (v.getUint32(p,true) === 0x06054b50) { fim = p; break; }
      if (fim < 0) throw ruim();
      const saida = [], nomes = []; let at = v.getUint32(fim+16,true), total = 0;
      for (let i=0,n=v.getUint16(fim+10,true);i<n;i++) {
        if (v.getUint32(at,true) !== 0x02014b50) throw ruim();
        const sinais = v.getUint16(at+8,true), metodo = v.getUint16(at+10,true), comp = v.getUint32(at+20,true), nl = v.getUint16(at+28,true),
          local = v.getUint32(at+42,true), nome = new TextDecoder().decode(bytes.subarray(at+46,at+46+nl));
        at += 46+nl+v.getUint16(at+30,true)+v.getUint16(at+32,true);
        if (nome.includes("__MACOSX") || nome.endsWith("/")) continue;
        nomes.push(nome);
        if (!quer.test(nome)) continue;
        if (sinais & 1) throw Error("O arquivo compactado tem senha. Gere outro sem senha.");
        if (metodo !== 0 && metodo !== 8) throw ruim();
        const ini = local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true), bruto = bytes.subarray(ini,ini+comp);
        if (bruto.length !== comp) throw ruim();
        const leitor = (metodo ? new Blob([bruto]).stream().pipeThrough(new DecompressionStream("deflate-raw")) : new Blob([bruto]).stream()).getReader(), partes = [];
        for (;;) {
          const {done,value} = await leitor.read(); if (done) break;
          if ((total += value.length) > ZIP_MAX) { await leitor.cancel(); throw Error("O conteúdo descompactado do ZIP excede 128 MiB. Divida os dados em setores ou importe GeoJSON menor."); }
          partes.push(value);
        }
        saida.push({nome,bytes:new Uint8Array(await new Blob(partes).arrayBuffer())});
      }
      return {arquivos:saida,nomes};
    } catch (e) { throw e instanceof RangeError || e instanceof TypeError ? ruim() : e; }
  }
  // Planilha do Excel (.xlsx) ou do LibreOffice (.ods): a primeira aba com colunas latitude e longitude, mesmo
  // que haja título ou linhas vazias antes do cabeçalho (até a 30ª linha).
  async function dePlanilha(bytes) {
    const {arquivos} = await abreZip(bytes,/^(xl\/(workbook|sharedStrings|_rels\/workbook)\.xml(\.rels)?|xl\/worksheets\/[^/]+\.xml|content\.xml)$/i),
      xml = nome => { const a = arquivos.find(x => x.nome.toLowerCase() === nome.toLowerCase()); return a ? new DOMParser().parseFromString(textoDe(a.bytes),"application/xml") : null; },
      nos = (no,nome) => no ? [...no.getElementsByTagNameNS("*",nome)] : [], filhos = (no,nome) => [...no.children].filter(x => x.localName === nome),
      valor = v => v !== "" && Number.isFinite(Number(v)) ? String(Number(v)) : v, // 29.460000000000001 no arquivo é 29.46 na tela
      abas = [];
    if (xml("xl/workbook.xml")) {
      const textos = nos(xml("xl/sharedStrings.xml"),"si").map(si => nos(si,"t").filter(t => t.parentNode.localName !== "rPh").map(t => t.textContent).join("")),
        caminhos = new Map(nos(xml("xl/_rels/workbook.xml.rels"),"Relationship").map(x => [x.getAttribute("Id"),x.getAttribute("Target").replace(/^\/?(xl\/)?/,"xl/")]));
      for (const aba of nos(xml("xl/workbook.xml"),"sheet")) {
        const id = [...aba.attributes].find(a => a.localName === "id" && a.name !== "id")?.value, doc = caminhos.has(id) ? xml(caminhos.get(id)) : null;
        abas.push(nos(doc,"row").map(l => {
          const linha = [];
          for (const c of filhos(l,"c")) {
            const letras = /^[A-Z]+/.exec(c.getAttribute("r") || ""), t = c.getAttribute("t"), v = filhos(c,"v")[0]?.textContent ?? "";
            linha[letras ? [...letras[0]].reduce((n,x) => n*26+x.charCodeAt(0)-64,0)-1 : linha.length] = t === "s" ? textos[+v] ?? "" : t === "inlineStr" ? nos(c,"t").map(x => x.textContent).join("") : t === "e" ? "" : t === "str" ? v : valor(v);
          }
          return Array.from(linha,x => x ?? "");
        }));
      }
    } else for (const aba of nos(xml("content.xml"),"table")) {
      const atributo = (no,nome) => [...no.attributes].find(a => a.localName === nome)?.value;
      abas.push(nos(aba,"table-row").map(l => {
        const linha = [];
        for (const c of filhos(l,"table-cell")) {
          const v = atributo(c,"value"), t = v != null && atributo(c,"value-type") !== "string" ? valor(v) : filhos(c,"p").map(x => x.textContent).join(" "),
            n = Math.min(Number(atributo(c,"number-columns-repeated") || 1),Math.max(0,500-linha.length));
          for (let i=0;i<n;i++) linha.push(t);
        }
        return linha;
      }));
    }
    for (const linhas of abas) {
      const i = linhas.slice(0,30).findIndex(l => { const c = l.map(semAcento); return colunasLatLon(c).every(x => x >= 0) || colunaWKT(c) >= 0; });
      if (i >= 0) return deLinhas(linhas[i],linhas.slice(i+1).filter(l => l.some(x => x.trim() !== "")));
    }
    throw Error("A planilha precisa ter uma coluna latitude e uma coluna longitude, com esses nomes no cabeçalho.");
  }
  const SO_AREA = new Set(["aoi","flood","eligible"]);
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
  // Separa o que serve para a camada escolhida. O que fica de fora é contado, para a página avisar.
  function normaliza(data, kind) {
    const lista = data?.type === "FeatureCollection" ? data.features : data?.type === "Feature" ? [data] : Array.isArray(data?.coordinates) || Array.isArray(data?.geometries)
      ? [{type:"Feature",properties:{},geometry:data}] : null;
    if (!Array.isArray(lista)) throw Error("O arquivo não tem um mapa em GeoJSON.");
    const todas = []; let vazias = 0;
    const abre = (f,g) => {
      if (!g) { vazias++; return; }
      if (g.type === "GeometryCollection") { if (g.geometries?.length) for (const x of g.geometries) abre(f,x); else vazias++; }
      else if (g.type === "MultiPoint" && Array.isArray(g.coordinates)) for (const c of g.coordinates) todas.push({...f,geometry:{type:"Point",coordinates:c}});
      else todas.push(g === f.geometry ? f : {...f,geometry:g});
    };
    for (const f of lista) { if (!f || typeof f !== "object") throw Error("O arquivo não tem um mapa em GeoJSON."); abre(f,f.geometry); }
    const aceitos = SO_AREA.has(kind) ? ["Polygon","MultiPolygon"] : TIPOS[kind] || [];
    let boas = todas.filter(f => aceitos.includes(f.geometry.type));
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
  // Uma edificação com contorno defeituoso não derruba a base inteira: entra como ponto. Nas demais
  // camadas o defeito é recusado, com o número do item, porque mudaria a área sem ninguém ver.
  function confere(data, kind, E) {
    // o primeiro vértice basta para reconhecer metros sem referência e latitude/longitude trocadas
    let c = data.features?.[0]?.geometry?.coordinates;
    while (Array.isArray(c?.[0])) c = c[0];
    if (!data.crs && Array.isArray(c) && c.length > 1 && c.every(Number.isFinite)) {
      if (Math.abs(c[0]) > 1000 || Math.abs(c[1]) > 1000) throw Error("As coordenadas parecem estar em metros (UTM), sem dizer a referência. No QGIS, exporte de novo em EPSG:4326 e envie outra vez.");
      if (Math.abs(c[1]) > 90 && Math.abs(c[1]) <= 180 && Math.abs(c[0]) <= 90) throw Error("Latitude e longitude parecem trocadas neste arquivo. Inverta as duas e importe de novo.");
    }
    try { return {data:E.validate(data,kind),pontos:0}; }
    catch (erro) {
      const fs = data.features || [];
      if (fs.length < 2) throw erro;
      let pontos = 0;
      for (const [i,f] of fs.entries()) try { E.validate({type:"FeatureCollection",features:[f]},kind); }
      catch (e) {
        const c = (f.geometry?.type === "Polygon" ? f.geometry.coordinates?.[0] : f.geometry?.type === "MultiPolygon" ? f.geometry.coordinates?.[0]?.[0] : null) || [];
        const ok = kind === "buildings" && c.length && c.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
        if (!ok) throw Error(`${e.message} Confira o item ${i+1} do arquivo.`);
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
      })(f.geometry.coordinates);
      return ruim || a <= e && c >= w && b <= n && d >= s; // item com defeito segue para a conferência, que explica
    });
    const grande = forca || vertices > (kind === "buildings" ? 2000000 : 500000) || data.features.length > 60000;
    return grande && dentro.length < data.features.length ? {data:{...data,features:dentro},longe:data.features.length-dentro.length} : {data,longe:0};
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
  // Várias camadas no mesmo arquivo: sai a que pelo nome é outra coisa (rio não vira rua). Se todas saírem, ficam todas.
  const SEM_CONVERSAO = "A página não converte com segurança a referência de coordenadas desta camada. No QGIS, exporte de novo em EPSG:4326 e envie outra vez.";
  const NOMES_CAMADA = {roads:"rua|via|viari|rodov|estrad|lograd|eixo|trecho|arruament|road|street|highway|calle|camino|carret|vial",
    buildings:"edif|constru|build|casa|house|lote|imove|predio|domicil|footprint",flood:"inund|mancha|flood|alag|cheia",
    aoi:"limite|perimetr|municip|bound|aoi",destinations:"abrig|encontro|shelter|refug|alberg|destin|meeting",blocks:"bloq|obstru|interdi|block|barreira",
    eligible:"eleg|permitid|candidat|eligib",outras:"rio|river|hidro|hydro|dren|arroio|stream|sanga|curso|waterway|curva|contour|ferrov|rail"};
  function escolheCamadas(camadas, kind) {
    const tem = (nome,lista) => semAcento(nome).split("_").some(t => new RegExp("^(?:"+lista+")").test(t)),
      ficam = camadas.filter(c => tem(c.nome,NOMES_CAMADA[kind] || "$^") || !Object.keys(NOMES_CAMADA).some(k => k !== kind && tem(c.nome,NOMES_CAMADA[k])));
    return ficam.length ? ficam : camadas;
  }
  const soNomes = (escolhidas, todas) => todas.length > 1 ? {lidas:escolhidas.map(c => c.nome),deixadas:todas.filter(c => !escolhidas.includes(c)).map(c => c.nome)} : null;
  async function deGeoPackage(bytes, kind, lerShape) {
    try {
      const le = abreSQLite(bytes), geo = new Map([...le("gpkg_geometry_columns")].map(g => [String(g.table_name).toLowerCase(),g])),
        todas = [...le("gpkg_contents")].filter(c => geo.has(String(c.table_name).toLowerCase())).map(c => ({nome:c.table_name,...geo.get(String(c.table_name).toLowerCase())}));
      if (!todas.length) throw Error("Este arquivo não tem camada de mapa com desenhos. No QGIS, exporte a camada em GeoPackage ou GeoJSON e envie outra vez.");
      const aceitos = SO_AREA.has(kind) ? ["Polygon","MultiPolygon"] : TIPOS[kind] || [], serve = c => /^(GEOMETRY|GEOMETRYCOLLECTION)$/i.test(c.geometry_type_name) ||
          aceitos.some(t => t.toUpperCase() === String(c.geometry_type_name).toUpperCase().replace("MULTIPOINT","POINT").replace("MULTICURVE","LINESTRING").replace("MULTISURFACE","POLYGON")),
        boas = todas.some(serve) ? todas.filter(serve) : todas, escolhidas = escolheCamadas(boas,kind), refs = new Map([...le("gpkg_spatial_ref_sys")].map(r => [r.srs_id,r])), features = [];
      for (const c of escolhidas) {
        const fs = [];
        for (const linha of le(c.nome)) {
          const {[c.column_name]:g,...props} = linha; let geometry = null;
          if (g?.length > 8 && g[0] === 0x47 && g[1] === 0x50 && !(g[3] & 16)) geometry = deWKB(g.subarray(8+[0,32,48,48,64][g[3]>>1&7]));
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
    if (!definicao || /^undefined$/i.test(definicao)) throw Error("A camada não diz a referência das coordenadas. No QGIS, exporte de novo em EPSG:4326 e envie outra vez.");
    const pontos = []; const junta = p => { pontos.push(p); return p; };
    for (const f of fs) if (f.geometry) mapeiaGeo(f.geometry,junta);
    const shp = new Uint8Array(100+8+40+16*pontos.length), v = new DataView(shp.buffer);
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    pontos.forEach(([x,y],i) => { v.setFloat64(148+16*i,x,true); v.setFloat64(156+16*i,y,true); a = Math.min(a,x); b = Math.min(b,y); c = Math.max(c,x); d = Math.max(d,y); });
    v.setInt32(0,9994); v.setInt32(24,shp.length/2); v.setInt32(28,1000,true); v.setInt32(32,8,true); v.setInt32(100,1); v.setInt32(104,20+8*pontos.length); v.setInt32(108,8,true); v.setInt32(144,pontos.length,true);
    [a,b,c,d].forEach((x,i) => { v.setFloat64(36+8*i,x,true); v.setFloat64(112+8*i,x,true); });
    let saida;
    try { saida = (await lerShape(fazZip([["v.shp",shp],["v.prj",new TextEncoder().encode(definicao)]]).buffer)).features[0].geometry.coordinates; } catch (_) { /* recusado abaixo */ }
    if (saida?.length !== pontos.length || !saida.every(p => Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90))
      throw Error(SEM_CONVERSAO);
    let i = 0;
    for (const f of fs) if (f.geometry) f.geometry = mapeiaGeo(f.geometry,() => saida[i++].slice(0,2));
  }
  // ZIP sem compressão, para juntar as partes de um Shapefile escolhidas soltas.
  function fazZip(arquivos) {
    const crc = d => { let c = -1; for (const x of d) { c ^= x; for (let k=0;k<8;k++) c = c>>>1^(c&1 ? 0xedb88320 : 0); } return (c^-1)>>>0; };
    const partes = arquivos.map(([nome,d]) => ({n:new TextEncoder().encode(nome),d,crc:crc(d)})), total = partes.reduce((s,p) => s+76+2*p.n.length+p.d.length,22),
      z = new Uint8Array(total), v = new DataView(z.buffer), campos = (p,q) => { v.setUint16(p,20,true); v.setUint16(p+2,2048,true); v.setUint32(p+10,q.crc,true); v.setUint32(p+14,q.d.length,true); v.setUint32(p+18,q.d.length,true); v.setUint16(p+22,q.n.length,true); };
    let at = 0;
    for (const q of partes) { q.em = at; v.setUint32(at,0x04034b50,true); campos(at+4,q); z.set(q.n,at+30); z.set(q.d,at+30+q.n.length); at += 30+q.n.length+q.d.length; }
    const ini = at;
    for (const q of partes) { v.setUint32(at,0x02014b50,true); campos(at+6,q); v.setUint32(at+42,q.em,true); z.set(q.n,at+46); at += 46+q.n.length; }
    v.setUint32(at,0x06054b50,true); v.setUint16(at+8,partes.length,true); v.setUint16(at+10,partes.length,true); v.setUint32(at+12,at-ini,true); v.setUint32(at+16,ini,true);
    return z;
  }
  // Escolha de vários arquivos de uma vez: só as partes de um Shapefile. Devolve um arquivo único.
  async function umArquivo(lista) {
    const fs = [...lista];
    if (fs.length < 2) return fs[0];
    const shps = fs.filter(f => /\.shp$/i.test(f.name));
    if (!shps.length || !fs.every(f => /\.(shp|shx|dbf|prj|cpg|qpj|qmd|qix|sbn|sbx|shp\.xml)$/i.test(f.name)))
      throw Error("Escolha um arquivo por vez. Só as partes de um Shapefile (.shp, .dbf e .prj) podem ir juntas.");
    if (fs.reduce((s,f) => s+f.size,0) > ZIP_MAX) throw Error("O conteúdo descompactado do ZIP excede 128 MiB. Divida os dados em setores ou importe GeoJSON menor.");
    const partes = [];
    for (const f of fs) if (/\.(shp|dbf|prj|cpg)$/i.test(f.name)) partes.push([f.name.slice(0,-4)+f.name.slice(-4).toLowerCase(),new Uint8Array(await f.arrayBuffer())]);
    const z = fazZip(partes);
    return {name:shps[0].name.slice(0,-4)+".zip",rotulo:shps[0].name,size:z.length,arrayBuffer:async () => z.buffer};
  }
  // Geometria em texto dentro de planilha: WKT do QGIS e do BigQuery, EWKT e WKB em hexadecimal do PostGIS.
  function porSRID(srid) {
    if (!+srid || +srid === 4326) return null;
    const f = conversorCRS("EPSG:"+(+srid));
    if (!f) throw Error(SEM_CONVERSAO);
    return f;
  }
  function deWKT(texto) {
    const t = String(texto ?? "").trim();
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
  function deArcGIS(j) {
    const area = r => r.reduce((s,p,i) => { const q = r[(i+1)%r.length]; return s+(q[0]-p[0])*(q[1]+p[1]); },0),
      dentro = ([x,y],r) => { let d = false; for (let i=0,k=r.length-1;i<r.length;k=i++) if (r[i][1] > y !== r[k][1] > y && x < (r[k][0]-r[i][0])*(y-r[i][1])/(r[k][1]-r[i][1])+r[i][0]) d = !d; return d; },
      geo = g => {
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
      }, ref = j.spatialReference || {}, c = ref.latestWkid || ref.wkid;
    return {type:"FeatureCollection",features:j.features.map(f => ({type:"Feature",properties:f.attributes || {},geometry:geo(f.geometry)})),
      ...(c && c !== 4326 ? {crs:{type:"name",properties:{name:"EPSG:"+(c === 102100 ? 3857 : c)}}} : {})};
  }
  const outrosJSON = j => { try { return j?.type === "Topology" && j.objects && Array.isArray(j.arcs) ? deTopoJSON(j) : Array.isArray(j?.features) && j.type !== "FeatureCollection" && j.features.some(f => f?.attributes || f?.geometry?.rings || f?.geometry?.paths) ? deArcGIS(j) : j; }
    catch (_) { throw Error("O arquivo começa como GeoJSON, mas está incompleto ou com erro. Exporte de novo e envie outra vez."); } };
  // lerShape(buffer) devolve o GeoJSON do Shapefile. caixa é a área marcada com folga, ou null.
  // Resultado: {data, fora, vazias, semCoordenada, pontos, longe, camadas}; camadas só quando o arquivo traz mais de uma.
  async function leArquivo(file, kind, { E, lerShape, caixa = null }) {
    if (/\.tiff?$/i.test(file.name)) throw Error("Para GeoTIFF, use Importar meu MDT na etapa 1. O limite vetorial de 25 MB não se aplica ao MDT.");
    if (kind === "aoi") caixa = null;
    if (file.size > SEM_RECORTE && !caixa) throw Error(kind === "aoi" ? "Arquivo vetorial excede 25 MB. GeoTIFF deve ser importado na etapa 1, sem esse limite."
      : "O arquivo tem mais de 25 MB. Marque primeiro a área de interesse: com ela, a página lê só a parte que interessa, de arquivos de até 150 MB.");
    if (file.size > COM_RECORTE) throw Error("O arquivo tem mais de 150 MB. No QGIS, recorte a camada pela região que interessa e envie o arquivo menor.");
    const bytes = new Uint8Array(await file.arrayBuffer()), nome = file.name.toLowerCase();
    if (!bytes.length) throw Error("O arquivo está vazio.");
    let data, semCoordenada = 0, camadas = null;
    const soPontos = () => { if (kind !== "destinations" && kind !== "buildings" && kind !== "blocks") throw Error("Planilha só serve para pontos: edificações, pontos de encontro ou bloqueios. Para esta camada, envie um mapa."); };
    const porNome = (todas) => { const ficam = escolheCamadas(todas,kind); if (ficam.length < todas.length) camadas = soNomes(ficam,todas); return ficam; };
    const doTexto = (b) => {
      const t = textoDe(b), c = t.replace(/^\uFEFF/,"").trimStart()[0];
      if (c === undefined) throw Error("O arquivo está vazio.");
      if (c === "{" || c === "[") {
        const j = deJSON(t);
        if (j?.type === "Topology" && j.objects && typeof j.objects === "object") j.objects = Object.fromEntries(porNome(Object.entries(j.objects).map(([nome,o]) => ({nome,o}))).map(c => [c.nome,c.o]));
        return outrosJSON(j);
      }
      if (c === "<") return deXML(t);
      return null;
    };
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      const zip = await abreZip(bytes,/\.(kml|geojson|json)$/i);
      if (zip.nomes.some(n => /^(xl\/workbook|content)\.xml$/i.test(n))) {
        ({data,semCoordenada} = await dePlanilha(bytes));
        if (!data.desenhos) soPontos();
      } else if (zip.nomes.some(n => /\.shp$/i.test(n))) data = await lerShape(bytes.slice().buffer,partes => {
        const ficam = escolheCamadas(partes,kind); camadas = soNomes(ficam,partes); return ficam;
      });
      else {
        if (!zip.arquivos.length) throw Error("O arquivo compactado não tem um mapa que a página leia (Shapefile com .shp, .dbf e .prj, KML ou GeoJSON).");
        // KMZ do QGIS: o doc.kml só aponta para as camadas, que estão em outros KML do mesmo arquivo
        const lidos = []; let soLink = null;
        for (const a of zip.arquivos) try { lidos.push({nome:a.nome.replace(/^.*\//,"").replace(/\.\w+$/,""),d:paraGraus(doTexto(a.bytes))}); }
        catch (e) { if (!e.soLink) throw e; soLink = e; }
        const partes = (lidos.length > 1 ? porNome(lidos) : lidos).map(x => x.d);
        if (soLink && !partes.some(p => p?.type !== "FeatureCollection" || p.features?.length)) throw soLink;
        data = partes.length === 1 ? partes[0] : {type:"FeatureCollection",features:partes.flatMap(p => p?.type === "FeatureCollection" ? p.features : [p])};
      }
    } else if (/\.(shp|dbf|shx|prj)$/.test(nome)) throw Error("O Shapefile é formado por vários arquivos. Na janela de escolher arquivo, selecione juntos o .shp, o .dbf e o .prj, ou envie um ZIP com eles.");
    else if (/^SQLi/.test(String.fromCharCode(...bytes.subarray(0,4)))) ({data,camadas} = await deGeoPackage(bytes,kind,lerShape));
    else if (/^AC10/.test(String.fromCharCode(...bytes.subarray(0,4))) || /\.(dxf|dgn)$/.test(nome)) throw Error("Desenho de CAD (DWG, DXF ou DGN): a página não lê este formato. Abra no QGIS, exporte a camada em GeoJSON e envie o arquivo novo.");
    else if (/\.xls[xm]?$/.test(nome)) throw Error("Planilha do Excel antiga ou com senha: use Salvar como, escolha Pasta de Trabalho do Excel (.xlsx) sem senha, ou CSV, e envie o arquivo novo.");
    else if (/^(\x89PNG|\xff\xd8|%PDF|Rar!|7z\xbc|\xd0\xcf)/.test(String.fromCharCode(...bytes.subarray(0,4)))) throw Error(ERRO_FORMATO);
    else {
      data = doTexto(bytes);
      if (data) data = paraGraus(data);
      else if (/\.(csv|txt|tsv)$/.test(nome)) {
        ({data,semCoordenada} = deCSV(textoDe(bytes)));
        if (!data.desenhos) soPontos();
      } else throw Error(ERRO_FORMATO);
    }
    delete data.desenhos;
    const n = normaliza(data,kind), corte = caixa && n.data.features.length ? soDaArea(n.data,kind,caixa,file.size > SEM_RECORTE) : {data:n.data,longe:0};
    if (corte.longe && !corte.data.features.length) {
      confere({...n.data,features:n.data.features.slice(0,1)},kind,E); // coordenadas trocadas ou em metros têm explicação própria
      throw Error("Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município.");
    }
    const c = confere(corte.data,kind,E);
    return {data:c.data,fora:n.fora,vazias:n.vazias,semCoordenada,pontos:c.pontos,longe:corte.longe,camadas};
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
        elements.push({ ...el, geometry: geom(el) });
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
    referenciaRaster,
    envolve,
    reprojetaGrade,
    shapeZipMetadata,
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
    lugares,
    urlRelacao,
    urlNo,
    sedeDaRelacao,
    pontoDoNo,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.CenarioOSM = api;
})(typeof self !== "undefined" ? self : this);
