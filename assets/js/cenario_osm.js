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
  const ERRO_FORMATO = "Não reconheci este arquivo. Envie GeoJSON, GeoPackage, Shapefile, FlatGeobuf, GML, KML ou KMZ (Google Earth), GPX, DXF (CAD), geodatabase (ZIP), MIF (MapInfo) ou planilha (Excel ou CSV) com latitude e longitude.";
  // enganos comuns: o projeto do QGIS ou do ArcGIS no lugar do mapa, e formatos que o navegador não abre
  const PROJETO = /\.(qgs|qgz|qml|qlr|mxd|aprx|lyrx?)$/i, OUTRO_SIG = /\.(tab|gdb|geoparquet|parquet|mbtiles|pmtiles|e00|mdb)$/i,
    ERRO_PROJETO = "O arquivo é o projeto ou o estilo do programa de mapas, que só aponta para a camada. No QGIS, clique na camada com o botão direito, escolha Exportar e envie em GeoPackage ou GeoJSON.",
    ERRO_OUTRO_SIG = "A página não lê este formato (MapInfo em .tab, geodatabase antigo em .mdb, GeoParquet, CityJSON ou mosaico de mapa). Abra no QGIS, exporte a camada em GeoPackage ou GeoJSON e envie o arquivo novo.";
  const XML_LOCAL = (no, nome) => [...no.children].filter(x => x.localName === nome);
  // UTF-8 (com ou sem marca), UTF-16 com marca e, se não for UTF-8 válido, a codificação antiga do Windows.
  function textoDe(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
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
    const p = chaves.ProjectedCSTypeGeoKey, c = COM_ALTITUDE[p] || p, g = chaves.GeographicTypeGeoKey;
    if (!c && defineAntiga(g)) return {codigo:g,...projeta("+proj="+defineAntiga(g))};
    if (!c) return g === 4326 || GRAUS_ATUAIS.has(g) ? {graus:true} : null;
    if (c === 3857) return {codigo:c,volta:conversorCRS("EPSG:3857"),ida:([lon,lat]) => [lon*Math.PI/180*6378137,Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))*6378137]};
    const utm = utmDe(c);
    if (utm) return {codigo:c,ida:paraUTM(...utm),volta:deUTM(...utm)};
    const nacional = defineNacional("EPSG:"+c);
    if (nacional) return {codigo:c,...projeta(nacional)};
    // sem código: vale o texto da referência (o ArcGIS escreve ali o .prj inteiro)
    const texto = String(chaves.PCSCitationGeoKey || "")+" "+String(chaves.GTCitationGeoKey || ""), wkt = c === 32767 && /PROJCS\s*\[[\s\S]*/i.exec(texto)?.[0], solta = c === 32767 && /\+proj=[^|\0]*/.exec(texto)?.[0];
    try { const d = solta || wkt && dePRJ(wkt); return d ? {codigo:null,...projeta(d)} : null; } catch (_) { return null; }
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
  // comPes: quem chama converte as cotas em pés; os outros continuam recusando
  function dePRJ(prj, comPes = false) {
    const RUIM = "A página não reconhece a referência do arquivo .prj deste relevo. No QGIS, use Raster, Projeções, Reprojetar, escolha EPSG:4326 e envie o arquivo novo.";
    const datum = () => { try { return shapeDatum(prj); } catch (_) { throw Error(RUIM); } }, nome = /\bPROJECTION\s*\[\s*"([^"]+)"/i.exec(prj)?.[1]?.toLowerCase(),
      perto = (a,b,d) => Math.abs((a || 0)-(b || 0)) < d, unidade = t => /\bUNIT\s*\[\s*"[^"]*"\s*,\s*([-+.\deE]+)/i.exec(t)?.[1], declarada = /TOWGS84\s*\[([^\]]*)\]/i.exec(prj)?.[1].replace(/\s/g,""), nomeDatum = (/\bDATUM\s*\[\s*"([^"]*)"/i.exec(prj)?.[1] || "").toLowerCase().replace(/^d_/,"").replace(/[^a-z0-9]/g,""),
      antiga = !declarada && Object.values(ANTIGAS).find(a => a.datum.test(nomeDatum)), troca = antiga ? antiga.troca : declarada, elipse = /\bSPHEROID\s*\[\s*"[^"]*"\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(prj),
      greenwich = !+(/\bPRIMEM\s*\[\s*"[^"]*"\s*,\s*([-+.\deE]+)/i.exec(prj)?.[1] || 0), altura = /\bVERT(?:_CS|CS|CRS)\s*\[[\s\S]*/i.exec(prj)?.[0];
    if (altura && /AXIS\s*\[[^\]]*\bDOWN\b|"Direction"\s*,\s*-1/i.test(altura)) throw Error(FUNDO);
    if (altura && !perto(unidade(altura) ?? 1,1,1e-9) && !(comPes && PES.includes(unidadeVertical(prj)))) throw Error("O .prj deste relevo diz que as cotas não estão em metros. Converta as cotas para metros antes de importar.");
    if (!nome) { 
      // em graus, só o que já é WGS84 na prática: a página não desloca datum antigo nem conta de outro meridiano
      if (!/^\s*(?:COMPD_CS\s*\[\s*"[^"]*"\s*,\s*)?GEOG(CS|CRS)\b/i.test(prj) || !greenwich || !perto(unidade(prj),Math.PI/180,1e-6)) throw Error(RUIM);
      if (!antiga) datum(); if (!troca?.split(",").some(x => +x)) return "";
      if (!elipse) throw Error(RUIM); return `+proj=longlat +a=${elipse[1]} +rf=${elipse[2]} +towgs84=${troca}`; }
    const v = {}, chave = {latitude_of_origin:"lat_0",latitude_of_center:"lat_0",central_meridian:"lon_0",longitude_of_center:"lon_0",longitude_of_origin:"lon_0",standard_parallel_1:"lat_1",standard_parallel_2:"lat_2",scale_factor:"k",false_easting:"x_0",false_northing:"y_0"};
    for (const m of prj.matchAll(/\bPARAMETER\s*\[\s*"([^"]+)"\s*,\s*([-+.\deE]+)/gi)) { const k = chave[m[1].toLowerCase()]; if (k) v[k] = +m[2]; }
    const proj = /^(transverse_mercator|gauss_kruger)$/.test(nome) ? "tmerc" : /^lambert_conformal_conic/.test(nome) ? "lcc" : /^albers/.test(nome) ? "aea" : nome === "lambert_azimuthal_equal_area" ? "laea" : /^(oblique|double)_stereographic$/.test(nome) ? "sterea" : /^hotine_oblique_mercator/.test(nome) ? "somerc" : nome === "polyconic" ? "poly" : nome;
    if (!elipse || !greenwich) throw Error(RUIM);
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
    if (!["tmerc","lcc","aea","laea","sterea","poly"].includes(proj)) throw Error(RUIM);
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
    return null;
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
    antigaDe = d => Object.keys(ANTIGAS).find(k => String(d).includes("+towgs84="+ANTIGAS[k].troca)) || null;
  function defineAntiga(c) {
    const sad = {5527:0,4618:0,5530:1,29101:1,5531:21,5533:23,5534:24,5535:25,5858:22,5875:18,5876:19,5877:20}[c] ?? (c >= 29187 && c <= 29195 ? c-29170 : c >= 29168 && c <= 29172 ? 29150-c : null),
      z = sad ?? (c === 4225 ? 0 : c >= 22521 && c <= 22525 ? c-22500 : null); if (z === null) return null;
    const a = ANTIGAS[sad === null ? "Córrego Alegre" : "SAD 69"], n = Math.abs(z);
    return (z === 0 ? "longlat" : z === 1 ? "poly +lat_0=0 +lon_0=-54 +x_0=5000000 +y_0=10000000" : `tmerc +lat_0=0 +lon_0=${6*n-183} +k=0.9996 +x_0=500000 +y_0=${z < 0 ? 0 : 1e7}`)+` +ellps=${a.elipse} +towgs84=${a.troca}`;
  }
  function defineNacional(nome) {
    const c = Number(/EPSG(?::[\d.]*)?[:/](?:0\/)?(\d+)$/i.exec(String(nome || "").trim())?.[1]),
      faixa = [5342,22170,22180].map(b => c-b).find(n => n >= 1 && n <= 7), // Argentina: 7 faixas de 3 graus
      d = faixa ? `tmerc +lat_0=-90 +lon_0=${3*faixa-75} +x_0=${faixa*1e6+5e5} +y_0=0 +ellps=WGS84` : NACIONAIS[c] || defineAntiga(c);
    return d ? "+proj="+d+(/towgs84/.test(d) ? "" : " +towgs84=0,0,0")+" +units=m +no_defs" : null;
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
    return {ida:([lon,lat]) => { let v = [lon*R,lat*R]; if (muda) v = deW(v); let l = v[0]-l0; if (l > PI) l -= 2*PI; else if (l < -PI) l += 2*PI; const r = ida([l,v[1]]); return [(r[0]+x0)/um,(r[1]+y0)/um]; },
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
  async function paraGraus(data, lerShape) {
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
        if (fs.every(f => f && typeof f === "object" && !Array.isArray(f))) return fs; // uma linha da tabela por linha do arquivo
      } catch (_) { /* cai no erro abaixo */ }
      throw Error("O arquivo começa como GeoJSON, mas está incompleto ou com erro. Exporte de novo e envie outra vez.");
    }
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
        props = no => { const n = texto1(no,"name"); return n ? {nome:n,name:n} : {}; }, saida = [];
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
    if (tipo !== "kml") return deGML(doc);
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
      const pasta = pastaDe(marca);
      for (const g of geometrias(marca)) {
        const f = {type:"Feature",properties:{...props},geometry:g};
        saida.push(f); if (!pastas.has(pasta)) pastas.set(pasta,[]); pastas.get(pasta).push(f);
      }
    }
    if (!saida.length && todos("NetworkLink").length)
      throw Object.assign(Error("Este KML só tem um link para o mapa, sem os desenhos. No Google Maps ou Earth, exporte com a opção de incluir os dados no arquivo."),{soLink:true});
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
    return codigo ? {codigo,tres:!!(m[2] || COM_ALTITUDE[c]),troca:estrita && (GRAUS_ATUAIS.has(codigo) || [4618,5527,4225].includes(codigo) || NORTE_LESTE.has(codigo) || codigo > 5342 && codigo < 5350 || codigo > 22170 && codigo < 22178)} : null;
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
  const OUTRAS_LINGUAS = [["latitude",/^(breitengrad|geogr_breite|breedtegraad|szerokosc(_geograficzna|_geogr)?|enlem|lintang|(garis_)?lintang)$/,/^(緯度|纬度|北緯|위도|широта|географическая широта|خط العرض|دائرة العرض|अक्षांश|ละติจูด|πλάτος|γεωγραφικό πλάτος|vĩ độ|קו רוחב)$/],
    ["longitude",/^(langengrad|geogr_lange|lengtegraad|d_ugosc(_geograficzna|_geogr)?|boylam|(garis_)?bujur)$/,/^(経度|经度|經度|東経|경도|долгота|географическая долгота|довгота|خط الطول|देशांतर|देशान्तर|ลองจิจูด|μήκος|γεωγραφικό μήκος|kinh độ|קו אורך)$/],
    ["nome",/^(naam|nama|nazwa|naziv|nazev|nev|bezeichnung)$/,/^(名称|名稱|名前|施設名|施設名称|施設・場所名|避難所名|避難場所名|避難施設名|이름|명칭|시설명|название|наименование|назва|الاسم|اسم|नाम|ชื่อ|όνομα|ονομασία|adı|tên|שם)$/],
    ["capacidade",/^(kapazitat|capaciteit|capienza|pojemnosc|liczba_miejsc|kapasite|kapasitas|kapacitet|kapacita|kapacitas)$/,/^(収容人数|収容可能人数|想定収容人数|容量|容纳人数|容納人數|수용인원|수용가능인원|вместимость|місткість|السعة|क्षमता|ความจุ|χωρητικότητα|sức chứa|קיבולת)$/]];
  function coluna(c) {
    const n = semAcento(c), bruto = String(c).normalize("NFC").trim().toLowerCase();
    return OUTRAS_LINGUAS.find(([,latino,outro]) => latino.test(n) || outro.test(bruto))?.[0] || n || bruto;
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
    const saida = comVazias ? linhas : linhas.filter(l => l.some(x => x.trim()));
    saida.aberta = aspas; // acabou no meio de um campo entre aspas
    return saida;
  }
  // Aceita -29.46, -29,46, 29.46 S, 29°27'36" S, 29 27 36 S e 29:27:36 S. O = oeste, em português e espanhol.
  function grau(v) {
    const t = String(v ?? "").trim();
    if (/[°º]/.test(t) || /^-?\d{1,3}(?:[.,]\d+\s*[NSLEOW]|\s*:\s*\d{1,2}(?:\s*:\s*\d{1,2}(?:[.,]\d+)?)?\s*[NSLEOW]?|\s+\d{1,2}(?:\s+\d{1,2}(?:[.,]\d+)?)?\s*[NSLEOW]?)$/i.test(t)) {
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
    const separa = l => [";","\t",",","|"].map(s => [l.split(s).length,s]).sort((a,b) => b[0]-a[0])[0], cabeDe = l => l.split(separa(l)[1]).map(c => coluna(c.replace(/"/g,"")));
    // relatório com título antes do cabeçalho: começa na primeira linha que tem as colunas de coordenada
    for (let i=0,de=0;i<30 && de<t.length;i++) {
      const fim = de+(t.slice(de,de+20000)+"\n").search(/[\r\n]/), l = t.slice(de,fim);
      if ((!i || separa(l)[0] > 1) && temCoordenada(cabeDe(l)) && !(i && deDados(l.split(separa(l)[1])))) { t = t.slice(de); break; }
      de = fim+1;
    }
    const linhas = linhasCSV(t,separa(t.slice(0,t.search(/[\r\n]/) < 0 ? t.length : t.search(/[\r\n]/)))[1]), cabeca = linhas.shift() || [], ultima = linhas.at(-1);
    // cortado no meio: aspas que não fecham ou última linha sem fim e com menos colunas que todas as outras
    if (linhas.aberta || linhas.length > 1 && !/[\r\n]$/.test(t.slice(-2)) && ultima.length < cabeca.length && linhas.slice(0,-1).every(l => l.length >= cabeca.length)) throw Error(DANIFICADO);
    if (!temCoordenada(cabeca.map(coluna)) && !temGMS(cabeca)) { const x = semTitulos(t,caixa); if (x) return deLinhas(x.cab,x.linhas,caixa); }
    return deLinhas(cabeca,linhas,caixa);
  }
  // latitude, lat, NU_LATITUDE, "Latitude (graus)", lat_dec... O nome exato vale mais; nome parecido, só quando não deixa dúvida.
  const LAT = ["latitude","lat","latitud","latitudine","y"], LON = ["longitude","lon","long","lng","longitud","longitudine","x"];
  const colunasLatLon = cab => [[LAT,LON],[LON,LAT]].map(([nomes,outros]) => {
    const exata = nomes.map(n => cab.indexOf(n)).find(i => i >= 0); if (exata !== undefined) return exata;
    const tem = (c,l) => c.split("_").some(p => p !== "x" && p !== "y" && l.includes(p)), i = cab.flatMap((c,i) => tem(c,nomes) && !tem(c,outros) ? [i] : []), dec = i.filter(k => /(^|_)(dec|decimal|decimais|dd|gd)(_|$)/.test(cab[k]));
    return i.length === 1 ? i[0] : dec.length === 1 ? dec[0] : -1;
  });
  // Colunas de coordenada em metros (UTM): E e N, X e Y, Este e Norte, UTM_X, COORD_X... Os números é que dizem se são metros.
  const eixo = nomes => new RegExp("^(?:(?:utm|coord|coordenada|coordenadas|point|ponto)_?)*(?:"+nomes+")(?:_?(?:utm|coord|m|metros|sirgas|sirgas_?2000|wgs_?84))*$"),
    EIXOS = [eixo("x|e|este|leste|east|easting"),eixo("y|n|norte|north|northing")];
  const colunasXY = cab => EIXOS.map(r => cab.flatMap((c,i) => r.test(c) ? [i] : []));
  const temCoordenada = cab => colunasLatLon(cab).every(i => i >= 0) || colunaWKT(cab) >= 0 || colunaPar(cab) >= 0 || colunasXY(cab).every(l => l.length);
  // 6739123.45, 6.739.123,45 e 6,739,123.45
  function metros(v) {
    const t = String(v ?? "").replace(/\s/g,"").replace(/m$/i,"");
    return /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? Number(t.replace(/\./g,"").replace(",",".")) : /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? Number(t.replace(/,/g,"")) : /^-?\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",",".")) : NaN;
  }
  // Leitor de coordenada para as colunas X e Y: graus, ou UTM no fuso em que os pontos caem na área marcada.
  function leitorXY(cab, linhas, caixa) {
    const boa = (i,ok) => { const cheias = linhas.map(l => String(l[i] ?? "").trim()).filter(Boolean), semZero = cheias.filter(x => !/^0+([.,]0+)?$/.test(x)), v = semZero.length ? semZero : cheias; return v.filter(ok).length > v.length/2; }, acha = (l,ok) => l.find(i => boa(i,ok)), [xs,ys] = colunasXY(cab), [la,lo] = colunasLatLon(cab),
      gx = acha(xs,v => Math.abs(grau(v)) <= 180), gy = acha(ys,v => Math.abs(grau(v)) <= 90);
    if (gx !== undefined && gy !== undefined) return {colunas:[gx,gy],le:l => [grau(l[gx]),grau(l[gy])]};
    const ex = acha([...xs,lo],v => Math.abs(metros(v)) > 1000 && Math.abs(metros(v)) < 13e5), ny = acha([...ys,la],v => metros(v) > 1000 && metros(v) <= 1e7);
    if (ex === undefined || ny === undefined) return null;
    if (!caixa) throw Error("As coordenadas da planilha estão em metros (UTM). Marque primeiro a área de interesse: com ela, a página descobre o fuso.");
    const [w,s,e,n] = caixa, z = Math.floor(((w+e)/2+180)/6)+1, sul = s+n < 0,
      // Noruega, Suécia e Finlândia usam um fuso só no país inteiro; por isso valem também os vizinhos
      jeitos = [z,z-1,z+1,z-2,z+2,z-3,z+3].flatMap(f => [sul,...(s < 0 && n > 0 ? [!sul] : [])].map(a => ({fuso:(f+119)%60+1,sul:a}))).map(j => ({...j,f:deUTM(j.fuso,j.sul),vezes:0})),
      dentro = p => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n;
    for (const l of linhas) { const p = [metros(l[ex]),metros(l[ny])], j = p.every(Number.isFinite) && jeitos.find(j => dentro(j.f(p))); if (j) j.vezes++; }
    const melhor = jeitos.reduce((a,b) => b.vezes > a.vezes ? b : a);
    if (!melhor.vezes) throw Error("As coordenadas da planilha estão em metros (UTM), e nenhuma cai na área marcada. Confira se o arquivo é deste município ou exporte a planilha com latitude e longitude em graus.");
    return {colunas:[ex,ny],utm:{fuso:melhor.fuso,sul:melhor.sul},le:l => {
      const p = [metros(l[ex]),metros(l[ny])]; if (!p.every(Number.isFinite) || Math.abs(p[0]) <= 1000) return null;
      return (jeitos.find(j => j.vezes && dentro(j.f(p))) || melhor).f(p);
    }};
  }
  const colunaWKT = cab => cab.findIndex(c => /^(wkt|wkt_geom|geom_wkt|geometry|geometria|geom|the_geom|wkb_geometry|geo_shape|geojson|st_asgeojson)$/.test(c));
  // Uma coluna só com "latitude, longitude", como no Google Maps e nos portais de dados abertos.
  const colunaPar = cab => cab.findIndex(c => /^(geo_point(_2d)?|geopoint|coordenadas?|coordinates?|coord|coords|lat_?(lon|long|lng)|latitude_(e_|y_|and_)?longitude|location|localizacao|ubicacion|gps|(coordenadas?|coord)_utm|utm)$/.test(c));
  function parLatLon(v) {
    // UTM com o fuso escrito, como o Google Earth copia: 22 J 406910.79 m E 6740665.00 m S
    const u = /^(\d{1,2})\s*([C-HJ-NP-X])[\s,;]+(\d[\d.,]*)\s*(?:m\s*)?E?[\s,;]+(\d[\d.,]*)\s*(?:m\s*)?[NS]?$/i.exec(String(v ?? "").trim());
    if (u && +u[1] >= 1 && +u[1] <= 60) { const p = [metros(u[3].replace(/[.,]$/,"")),metros(u[4].replace(/[.,]$/,""))]; return p[0] > 1e4 && p[0] < 1e6 && p[1] <= 1e7 ? deUTM(+u[1],u[2].toUpperCase() < "N")(p) : null; }
    const t = String(v ?? "").trim().replace(/^[^()]*\(([^()]*)\)$/,"$1").trim(), m = /^([+-]?\d+(?:\.\d+)?)\s*[,;\s]\s*([+-]?\d+(?:\.\d+)?)$/.exec(t) || /^([^NS]*[NS])[\s,;]+(.*[LEOW])$/i.exec(t);
    if (!m) return null;
    const a = grau(m[1]), b = grau(m[2]);
    return !Number.isFinite(a) || !Number.isFinite(b) ? null : Math.abs(a) > 90 ? [a,b] : [b,a];
  }
  // Vaga é número inteiro (moradores por casa não: 2.345 pode ser uma estimativa): "1.200" e "1,200" são mil e duzentos, "150,0" é 150, "200 pessoas" é 200 e traço é sem informação.
  function gente(v) {
    const t = v.replace(/\s*(pessoas|personas|people|persons|pax|lugares|vagas|hab\.?|名|人)$/i,"");
    return /^\d{1,3}([.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g,"") : /^\d+[.,]0+$/.test(t) ? t.replace(/[.,].*/,"") : /^\d+$/.test(t) ? t : /^(-+|–|—|n\/?a|n\/?d|s\/?i)$/i.test(t) ? "" : v;
  }
  function deLinhas(cabeca, linhas, caixa) {
    let cab = cabeca.map(coluna); if (!temCoordenada(cab)) [cab,linhas] = juntaGMS(cab,linhas,caixa);
    const [la,lo] = colunasLatLon(cab), wk = colunaWKT(cab), par = la < 0 || lo < 0 ? colunaPar(cab) : -1;
    if (wk >= 0 && linhas.some(l => deWKT(l[wk]))) {
      const saida = []; let semCoordenada = 0;
      for (const l of linhas) {
        const lugar = par >= 0 ? parLatLon(l[par]) : [grau(l[lo]),grau(l[la])], // item sem desenho, mas com latitude e longitude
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
      emGraus = graus > 0 && graus-zeros >= emMetros, xy = emGraus || linhas.some(l => parLatLon(l[par])) ? null : leitorXY(cab,linhas,caixa);
    // -29,4669 vira -294669 ou -29.466.900 quando o Excel toma o ponto por separador de milhar
    if (!emGraus && !xy && la >= 0 && lo >= 0 && linhas.some(l => [l[la],l[lo]].every(v => /^-?(\d{4,}|\d{1,3}(\.\d{3}){2,})$/.test(String(v ?? "").trim())))) throw Error("As coordenadas da planilha perderam a vírgula: -29,4669 virou -294669. Formate as colunas latitude e longitude como texto, cole os valores de novo e envie outra vez.");
    if ((la < 0 || lo < 0) && !xy && !linhas.some(l => parLatLon(l[par]))) throw Error("A planilha precisa ter uma coluna latitude e uma coluna longitude, com esses nomes na primeira linha.");
    const saida = []; let semCoordenada = 0;
    for (const l of linhas) {
      const p = xy ? xy.le(l) : par >= 0 ? parLatLon(l[par]) : [grau(l[lo]),grau(l[la])];
      if (!p?.every(Number.isFinite)) { semCoordenada++; continue; }
      const props = {};
      cab.forEach((c,i) => { if ((xy ? xy.colunas.includes(i) : i === la || i === lo || i === par) || !c) return; const campo = Object.hasOwn(CSV_CAMPOS,c) ? CSV_CAMPOS[c] : c, bruto = (l[i] ?? "").trim(), v = campo === "capacidade" || campo === "ocupacao" ? gente(bruto) : bruto; if (v !== "") props[campo] = v; });
      saida.push({type:"Feature",properties:props,geometry:{type:"Point",coordinates:p}});
    }
    return {data:{type:"FeatureCollection",features:saida},semCoordenada,...(xy?.utm ? {utm:xy.utm} : {})};
  }
  // Lista dos portais de dados abertos (CKAN, Socrata, Opendatasoft): JSON que é tabela, e não mapa. Vira cabeçalho e linhas.
  const GEOJSON = /^(Feature|FeatureCollection|Topology|GeometryCollection|(Multi)?(Point|LineString|Polygon))$/;
  function listaJSON(j) {
    // o mapa inteiro dentro da resposta de um serviço, ou uma lista de mapas
    const mapas = Array.isArray(j) ? j : [j?.data,j?.result,j?.geojson,j?.response].filter(v => v?.type === "FeatureCollection");
    if (!GEOJSON.test(j?.type) && mapas.length && mapas.every(v => v?.type === "FeatureCollection" && Array.isArray(v.features))) return {mapa:mapas.length === 1 ? mapas[0] : {type:"FeatureCollection",features:mapas.flatMap(v => v.features)}};
    if (!j || typeof j !== "object" || !Array.isArray(j) && (GEOJSON.test(j.type) || j.features || j.elements)) return null;
    const lista = [j,j.records,j.results,j.data,j.items,j.rows,j.value,j.result?.records,j.result?.results,j.result].find(v => Array.isArray(v) && v.length && v.every(x => x && typeof x === "object" && !Array.isArray(x)));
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
    GRADE_TEXTO = /\.(asc|xyz|grd|txt|csv)$/i, QUADROS_MAX = 64;
  const arquivosDeRelevo = (files, opcoes) => leRelevo(files,opcoes).catch(e => { throw semTecnico(e); });
  async function leRelevo(files, {escreve, quadro = null, caixa = null, area = null}) {
    const abre = (b,item) => itemZip(b,item,RELEVO_MAX).catch(e => { throw e.message === ZIP_GRANDE ? Error("O relevo descompactado passa de 512 MB. No QGIS, recorte a sua região e envie o arquivo menor.") : e; }),
      base = n => n.replace(/^.*\//,""), tronco = n => base(n).replace(/\.[^.]+$/,"").toLowerCase(), prjs = new Map(), itens = [];
    // cada item: {nome, bytes()}; os bytes só saem do ZIP quando o quadro é lido
    const entra = async (nome, bytes, fundo = 0) => {
      const [a,b] = bytes, tiff = a === 0x49 && b === 0x49 || a === 0x4d && b === 0x4d;
      if (tiff) itens.push({nome,tipo:"tif",le:async () => bytes});
      else if (a === 0x1f && b === 0x8b) await entra(nome.replace(/\.gz$/i,""),await abre(bytes,{sinais:0,metodo:"gzip",ini:0,comp:bytes.length}),fundo);
      else if (a === 0x50 && b === 0x4b) {
        if (fundo > 1) return;
        for (const i of indiceZip(bytes)) {
          if (/\.zip$/i.test(i.nome)) await entra(i.nome,await abre(bytes,i),fundo+1);
          else if (/\.prj$/i.test(i.nome)) prjs.set(tronco(i.nome),textoDe(await itemZip(bytes,i,65536)));
          else if (/\.(tiff?|hgt)$/i.test(i.nome) || GRADE_TEXTO.test(i.nome) && !/meta|readme|leia|licen/i.test(i.nome)) itens.push({nome:i.nome,tipo:/\.hgt$/i.test(i.nome) ? "hgt" : GRADE_TEXTO.test(i.nome) ? "txt" : "tif",le:() => abre(bytes,i),
            comeco:() => itemZip(bytes,i,RELEVO_MAX,600).catch(() => new Uint8Array(0))});
        }
      } else if (/\.prj$/i.test(nome)) prjs.set(tronco(nome),textoDe(bytes));
      else if (/\.hgt$/i.test(nome)) itens.push({nome,tipo:"hgt",le:async () => bytes});
      else if (GRADE_TEXTO.test(nome)) itens.push({nome,tipo:"txt",le:async () => bytes});
    };
    const zipado = [];
    for (const f of files) {
      if (/^\d\d[NS]\d{3}(?!ZN)[A-Z]{2}[^a-z]/i.test(base(f.name))) throw Error("Este arquivo do TOPODATA não é de altitude. O de altitude tem ZN no nome, como 29S525ZN.");
      const [a,b] = new Uint8Array(await f.slice(0,2).arrayBuffer());
      if (a === 0x50 && b === 0x4b) zipado.push(f);
      // GeoTIFF solto fica no disco: a página lê só o recorte
      if (a === 0x49 && b === 0x49 || a === 0x4d && b === 0x4d) itens.push({nome:f.name,tipo:"tif",arquivo:f});
      else if (a === 0x50 && b === 0x4b || a === 0x1f && b === 0x8b || /\.(hgt|prj)$/i.test(f.name) || GRADE_TEXTO.test(f.name)) await entra(f.name,new Uint8Array(await f.arrayBuffer()));
    }
    let usa = itens; if (usa.some(i => !FORA_DA_COTA.test(base(i.nome)))) usa = usa.filter(i => !FORA_DA_COTA.test(base(i.nome)));
    // .txt e .csv ao lado do relevo costumam ser a descrição; e o mesmo quadro em dois formatos entra uma vez só
    const certo = i => i.tipo !== "txt" || /\.(asc|xyz|grd)$/i.test(i.nome), binarios = new Set(usa.filter(i => i.tipo !== "txt").map(i => tronco(i.nome)));
    if (usa.some(certo)) usa = usa.filter(i => certo(i) && !(i.tipo === "txt" && binarios.has(tronco(i.nome))));
    if (!usa.length) { if (zipado.length) throw Error("O ZIP não tem um relevo que a página leia. Ele precisa trazer um GeoTIFF (.tif), um SRTM (.hgt) ou uma grade de texto (.asc ou .xyz)."); return []; }
    if (usa.length > 1 && !caixa) throw Error(`${zipado.length === 1 && files.length === 1 ? "O ZIP tem" : "São"} ${usa.length} quadros de relevo. Marque primeiro a área de interesse: com ela, a página escolhe os quadros certos.`);
    const toca = (q,c) => q[0] < c[2] && q[2] > c[0] && q[1] < c[3] && q[3] > c[1], achadas = new Map(); let saida = [], semPrj = false, cobre = false;
    for (const i of usa) {
      const nome = base(i.nome); let f = i.arquivo, q = null, adivinhada = null;
      if (i.tipo === "hgt") { const c = cantoHGT(nome); if (c) q = [c[0],c[1],c[0]+1,c[1]+1]; if (usa.length > 1 && q && !toca(q,caixa)) continue; f = new File([deHGT(await i.le(),nome,caixa,escreve)],nome); }
      else if (i.tipo === "txt") {
        const prj = prjs.get(tronco(nome)) ?? (prjs.size === 1 ? [...prjs.values()][0] : null), ref = prj == null ? null : dePRJ(prj,true), pes = prj == null ? 1 : unidadeVertical(prj);
        // num ZIP com o país inteiro, o cabeçalho já diz se o quadro interessa
        if (usa.length > 1 && i.comeco && ref != null) { const c = cabecaESRI(new TextDecoder().decode(await i.comeco())); if (c && !toca(ref ? envolve(c,projeta(ref).volta) : c,caixa)) continue; }
        const g = gradeDeTexto(await i.le());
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
        if (corte.width*corte.height > 1.6e7) throw Error("O relevo tem células demais para o navegador. No QGIS, recorte a sua região e envie o arquivo menor.");
        if (pes !== 1) corte.values = corte.values.map(v => v*pes);
        f = new File([escreve({...corte,...(d ? {definicao:d} : {})})],nome); f.emPes = pes !== 1;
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
    const values = new Float32Array(W*H); for (let r=0;r<H;r++) values.set(g.values.subarray((r+r0)*g.width+c0,(r+r0)*g.width+c1),r*W);
    return {width:W,height:H,values,bbox:[w+c0*dx,n-r1*dy,w+c1*dx,n-r0*dy]};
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
      const itens = indiceZip(bytes), saida = [], usa = itens.filter(i => quer.test(i.nome)), aosPoucos = cada && usa.length > 1 && usa.every(i => /json$/i.test(i.nome)) && usa.reduce((n,i) => n+i.tam,0) > ZIP_MAX;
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
      let zipPRJ = null; const texto = prj.has(k) ? textoDe(await itemZip(bytes,prj.get(k),65536)) : "";
      if (texto) try { shapeDatum(texto); } catch (_) { try { const d = dePRJ(texto); if (/towgs84/.test(d)) { antiga ||= antigaDe(d); zipPRJ = fazZip([[prj.get(k).nome,new TextEncoder().encode(d+" +no_defs")]]); } } catch (_) { /* a conferência do leitor explica */ } }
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
  async function dePlanilha(bytes, caixa) {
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
    for (const serve of [l => temCoordenada(l.map(coluna)),temGMS]) for (const linhas of abas) {
      const i = linhas.slice(0,30).findIndex((l,k) => serve(l) && !(k && deDados(l)));
      if (i >= 0) return deLinhas(linhas[i],linhas.slice(i+1).filter(l => l.some(x => x.trim() !== "")),caixa);
    }
    // sem título nenhum: a mesma procura das listas de texto
    for (const linhas of abas) { const x = semTitulos(linhas.map(l => l.map(v => v.replace(/[\t\r\n]+/g," ")).join("\t")).join("\n"),caixa); if (x) return deLinhas(x.cab,x.linhas,caixa); }
    throw Error("A planilha precisa ter uma coluna latitude e uma coluna longitude, com esses nomes no cabeçalho.");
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
    CAPACIDADE_PONTO = /^(capacidad|capacite|capacita|capienza|capaciteit|kapazitat|(capacidade|capacidad)_(total|maxima|(de_)?(pessoas|personas))|(total|max|maximum)_capacity)$/;
  function doPonto(fs) {
    const colunas = [...new Set(fs.flatMap(f => Object.keys(f.properties || {})))].map(c => ({c,n:semAcento(c)})), usadas = {}, valores = c => fs.map(f => String(f.properties?.[c] ?? "").trim());
    const usa = (para,c) => { usadas[para] = c; for (const f of fs) if (f.properties && String(f.properties[c] ?? "").trim()) f.properties[para] = String(f.properties[c]).trim(); };
    if (!colunas.some(x => x.n === "nome" || x.n === "name")) for (const r of NOME_PONTO) {
      // serve de nome a coluna com letras e que muda de um item para o outro
      const x = colunas.find(x => { if (!r.test(x.n) || OUTRO_NOME.test(x.n)) return false; const v = valores(x.c), com = v.filter(t => /\p{L}{2}/u.test(t) && !/^https?:/.test(t)); return com.length > fs.length/2 && new Set(com).size > fs.length/2; });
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
  const DATUM_MAPINFO = {33:"GRS80",74:"GRS80",104:"WGS84",115:"GRS80",116:"GRS80",117:"GRS80",150:"WGS84",157:"WGS84",1028:"GRS80"}, DATUM_ANTIGO_MAPINFO = {92:"SAD 69",24:"Córrego Alegre"}, ELIPSE_MAPINFO = {0:"GRS80",28:"WGS84",10:"bessel",4:"intl",3:"krass",13:"airy"},
    UNIDADE_MAPINFO = {m:1,km:1000,cm:.01,mm:.001,ft:.3048,"survey ft":1200/3937,yd:.9144,in:.0254,mi:1609.344};
  function refMIF(t, avisa) {
    const ruim = () => Error(SEM_CONVERSAO); if (!t) return null;
    if (/\bAffine\b/i.test(t) || !/^\s*Earth\b/i.test(t)) throw ruim();
    const l = /Projection\s+([\s\S]*?)(?:\bBounds\b|$)/i.exec(t)?.[1]; if (!l) return null;
    const q = l.split(",").map(x => x.trim().replace(/^"|"$/g,"")), tipo = +q[0]%1000, datum = +q[1]; let i = 2, elipse = DATUM_MAPINFO[datum], troca = ""; const antiga = ANTIGAS[DATUM_ANTIGO_MAPINFO[datum]]; if (antiga) { elipse = antiga.elipse; troca = antiga.troca; avisa?.("+towgs84="+troca); }
    if (datum === 999 || datum === 9999) { elipse = ELIPSE_MAPINFO[+q[2]]; const h = q.slice(3,datum === 999 ? 6 : 10).map(Number); if (datum === 9999 && +q[10]) throw ruim(); if (h.some(x => x)) troca = h.map((x,k) => k > 2 && k < 6 ? -x : x).join(); i = datum === 999 ? 6 : 11; if (!elipse || h.some(x => !Number.isFinite(x))) throw ruim(); }
    if (tipo === 1) { if (!elipse) throw ruim(); return troca ? projeta(`+proj=longlat +ellps=${elipse} +towgs84=${troca}`).volta : null; }
    const u = UNIDADE_MAPINFO[(q[i] || "").toLowerCase()], a = q.slice(i+1).filter(x => x !== "").map(Number); if (!u || a.some(x => !Number.isFinite(x))) throw ruim();
    if (tipo === 10 && datum === 157 && !a[0]) return conversorCRS("EPSG:3857");
    const [proj,nomes] = {3:["lcc","lon_0 lat_0 lat_1 lat_2 x_0 y_0"],8:["tmerc","lon_0 lat_0 k x_0 y_0"],9:["aea","lon_0 lat_0 lat_1 lat_2 x_0 y_0"],20:["sterea","lon_0 lat_0 k x_0 y_0"],31:["sterea","lon_0 lat_0 k x_0 y_0"],25:["somerc","lon_0 lat_0 x_0 y_0"],27:["poly","lon_0 lat_0 x_0 y_0"]}[tipo] || [];
    if (!proj) throw ruim();
    const v = Object.fromEntries(nomes.split(" ").map((k,n) => [k,(a[n] || 0)*(k === "x_0" || k === "y_0" ? u : 1)])), par = o => [+(o.lat_1 ?? 0),+(o.lat_2 ?? 0)].sort((x,y) => x-y),
      igual = (o,d = 1e-5) => ["lat_0","lon_0"].every(k => Math.abs((+o[k] || 0)-v[k]) < d) && ["x_0","y_0"].every(k => Math.abs((+o[k] || 0)-v[k]) < .01) && Math.abs((+(o.k ?? o.k_0 ?? 1))-(v.k ?? 1)) < 1e-8 && par(o).every((x,n) => Math.abs(x-par(v)[n]) < d),
      nacional = !troca && Object.keys(NACIONAIS).find(c => { const [p,...r] = NACIONAIS[c].split(/\s+/); return p === proj && igual(Object.fromEntries(r.map(x => x.slice(1).split("=")))); });
    if (nacional) return projeta(defineNacional("EPSG:"+nacional)+" +to_meter="+u).volta;
    if (!elipse || !troca && proj !== "tmerc" && proj !== "lcc" && proj !== "aea" && proj !== "poly" || datum === 104 && proj === "tmerc" && v.k === 1 && v.x_0 > 1e6 && v.x_0%1e6 === 5e5) throw ruim();
    return projeta(`+proj=${proj} `+Object.entries(v).map(([k,x]) => `+${k}=${x}`).join(" ")+` +ellps=${elipse} +to_meter=${u}`+(troca ? " +towgs84="+troca : "")).volta;
  }
  function deMIF(mif, mid, avisa) {
    const cab = new TextDecoder("latin1").decode(mif.subarray(0,4000)), nome = (/^\s*Charset\s+"([^"]*)"/im.exec(cab)?.[1] || "").toLowerCase(), pag = /^windows(latin1|latin2|cyrillic|greek|turkish|hebrew|arabic|baltic)/.exec(nome)?.[1];
    const dec = /^utf-?8/.test(nome) ? "utf-8" : pag ? "windows-"+{latin1:1252,latin2:1250,cyrillic:1251,greek:1253,turkish:1254,hebrew:1255,arabic:1256,baltic:1257}[pag] : {windowsjapanese:"shift_jis",windowskorean:"euc-kr",windowssimpchinese:"gbk",windowstradchinese:"big5"}[nome], le = b => { try { return dec && !/undefined/.test(dec) ? new TextDecoder(dec).decode(b) : textoDe(b); } catch (_) { return textoDe(b); } };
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
  // Anéis soltos, sem dizer qual é contorno e qual é buraco: vale quantos outros anéis contêm cada um.
  function aneisEmAreas(aneis) {
    const area = r => Math.abs(r.reduce((s,p,i) => { const q = r[(i+1)%r.length]; return s+(q[0]-r[0][0])*(p[1]-r[0][1])-(p[0]-r[0][0])*(q[1]-r[0][1]); },0)),
      lado = (r,[x,y]) => { let d = false; for (let i=0,k=r.length-1;i<r.length;k=i++) { const [a,b] = r[i], [c,e] = r[k]; if (Math.abs((c-a)*(y-b)-(e-b)*(x-a)) <= 1e-12*(Math.abs(c-a)+Math.abs(e-b)) && x >= Math.min(a,c) && x <= Math.max(a,c) && y >= Math.min(b,e) && y <= Math.max(b,e)) return null; if (b > y !== e > y && x < (c-a)*(y-b)/(e-b)+a) d = !d; } return d; },
      dentro = (r,f) => { for (const p of r) { const x = lado(f,p); if (x !== null) return x; } return false; }; // vértice em cima da divisa não decide
    const bons = aneis.filter(r => r.length > 2).map(r => { const u = r.at(-1); return {r:igual(r[0],u) ? r : [...r,r[0]],a:area(r)}; }).map(x => ({...x,c:x.r.reduce((s,p) => [Math.min(s[0],p[0]),Math.min(s[1],p[1]),Math.max(s[2],p[0]),Math.max(s[3],p[1])],[Infinity,Infinity,-Infinity,-Infinity])})).sort((x,y) => y.a-x.a), saida = [];
    bons.forEach((x,i) => { const pais = []; for (let k=0;k<i;k++) { const y = bons[k]; if (y.c[0] <= x.c[0] && y.c[1] <= x.c[1] && y.c[2] >= x.c[2] && y.c[3] >= x.c[3] && dentro(x.r,y.r)) pais.push(y); }
      if (pais.length%2) (pais.at(-1).area ||= []).push(x.r); else { x.area = [x.r]; saida.push(x); } });
    return !saida.length ? null : saida.length > 1 ? {type:"MultiPolygon",coordinates:saida.map(x => x.area)} : {type:"Polygon",coordinates:saida[0].area};
  }
  // Várias camadas no mesmo arquivo: sai a que pelo nome é outra coisa (rio não vira rua). Se todas saírem, ficam todas.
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
    if (!/^\s*\+proj/.test(definicao)) try { shapeDatum(definicao); } catch (_) { try { const d = dePRJ(definicao); if (/towgs84/.test(d)) definicao = d+" +no_defs"; } catch (_) { /* recusado abaixo */ } }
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
  const umArquivo = (...a) => juntaPartes(...a).catch(e => { throw semTecnico(e); });
  async function juntaPartes(lista) {
    const fs = [...lista];
    if (fs.length < 2) return fs[0];
    const shps = fs.filter(f => /\.(shp|mif)$/i.test(f.name)), mif = fs.length === 2 && fs.some(f => /\.mid$/i.test(f.name)) && /\.mif$/i.test(shps[0]?.name);
    if (!mif && (!shps.length || !fs.every(f => /\.(shp|shx|dbf|prj|cpg|qpj|qmd|qix|sbn|sbx|shp\.xml)$/i.test(f.name))))
      throw Error("Escolha um arquivo por vez. Só as partes de um Shapefile (.shp, .dbf e .prj) podem ir juntas.");
    if (fs.reduce((s,f) => s+f.size,0) > ZIP_MAX) throw Error("O conteúdo descompactado do ZIP excede 128 MiB. Divida os dados em setores ou importe GeoJSON menor.");
    const partes = [];
    for (const f of fs) if (/\.(shp|dbf|prj|cpg|mif|mid)$/i.test(f.name)) partes.push([f.name.slice(0,-4)+f.name.slice(-4).toLowerCase(),new Uint8Array(await f.arrayBuffer())]);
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
    let bytes = new Uint8Array(await file.arrayBuffer()); const nome = file.name.toLowerCase().replace(/\.gz$/,"");
    if (!bytes.length) throw Error("O arquivo está vazio.");
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await itemZip(bytes,{sinais:0,metodo:"gzip",ini:0,comp:bytes.length},ZIP_MAX); // .json.gz do cadastro francês
    let data, semCoordenada = 0, camadas = null, longe = 0, camadasLonge = 0, utm = null, desenho = null, antiga = null;
    const leitor = lerShape; lerShape = (...a) => leitor(...a); lerShape.avisa = d => { antiga ||= antigaDe(d); };
    const soPontos = () => { if (kind !== "destinations" && kind !== "buildings" && kind !== "blocks") throw Error("Planilha só serve para pontos: edificações, pontos de encontro ou bloqueios. Para esta camada, envie um mapa."); };
    const porNome = (todas) => { const ficam = escolheCamadas(todas,kind); if (ficam.length < todas.length) camadas = soNomes(ficam,todas); return ficam; };
    const doCAD = b => { const [x,y] = centro || [], d = deDXF(b,kind,kind === "aoi" ? centro && [x-.4,y-.3,x+.4,y+.3] : caixa); camadas = d.camadas; desenho = d.desenho; return d.data; };
    const daTabela = t => { if (!t.data.desenhos) soPontos(); semCoordenada += t.semCoordenada; utm ||= t.utm || null; return t.data; };
    const doOpenStreetMap = x => {
      if (!ETIQUETA[kind]) throw Error("O arquivo .osm serve para as ruas e as edificações. Para esta camada, abra no QGIS e exporte só o que interessa em GeoJSON.");
      return converte(x.elements.some(e => e?.geometry || e?.members?.some(m => m.geometry)) ? x : deMapa(x))[kind];
    };
    const doTexto = (b) => {
      const t = textoDe(b), c = t.replace(/^\uFEFF/,"").trimStart()[0];
      if (c === undefined) throw Error("O arquivo está vazio.");
      if (c === "{" || c === "[") {
        const j = deJSON(t);
        if (/^CityJSON/.test(j?.type)) throw Error(ERRO_OUTRO_SIG);
        if (j?.error && !j.features && !j.elements) throw Error("O arquivo é um aviso de erro do servidor de mapas, e não um mapa. Baixe a camada de novo no portal e envie outra vez.");
        if (j?.type !== "FeatureCollection" && Array.isArray(j?.elements)) return doOpenStreetMap(j); // resposta do Overpass
        const lista = listaJSON(j);
        if (lista) return lista.mapa || daTabela(deLinhas(lista.nomes,lista.linhas,caixa));
        if (j?.type === "Topology" && j.objects && typeof j.objects === "object") j.objects = Object.fromEntries(porNome(Object.entries(j.objects).map(([nome,o]) => ({nome,o}))).map(c => [c.nome,c.o]));
        return outrosJSON(j);
      }
      if (c === "<") {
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
      const lidos = [], tabelas = /\.(csv|tsv|xlsx|ods)$/i; let soLink = null;
      const guarda = async a => {
        const nome = a.nome.replace(/^.*\//,"").replace(/\.\w+$/,"");
        try {
          if (/\.fgb$/i.test(a.nome)) lidos.push({nome,d:await deFlatGeobuf(a.bytes,lerShape)});
          else if (/\.mif$/i.test(a.nome)) lidos.push({nome,d:deMIF(a.bytes,a.mid,lerShape.avisa)});
          else if (/\.dxf$/i.test(a.nome)) lidos.push({nome,d:doCAD(a.bytes)});
          else if (/\.gpkg$/i.test(a.nome)) { const g = await deGeoPackage(a.bytes,kind,lerShape); camadas = g.camadas; lidos.push({nome,d:g.data}); }
          else if (tabelas.test(a.nome)) lidos.push({nome,d:daTabela(a.bytes[0] === 0x50 && a.bytes[1] === 0x4b ? await dePlanilha(a.bytes,caixa) : deCSV(textoDaTabela(a.bytes),caixa))});
          else lidos.push({nome,d:await paraGraus(doTexto(a.bytes),lerShape)});
        } catch (e) { if (!e.soLink) throw e; soLink = e; }
      };
      const zip = await abreZip(bytes,/\.(kml|gpx|osm|gml|fgb|geojson|json|csv|tsv|xlsx|ods|gpkg|dxf|mif|mid)$|FG-GML-[^/]*-BldA[^/]*\.xml$/i,caixa && !SO_AREA.has(kind) && (async a => {
        const d = await paraGraus(doTexto(a.bytes),lerShape), perto = d?.type === "FeatureCollection" && d.features.every(f => f?.geometry?.coordinates) ? soDaArea(d,kind,caixa,true) : {data:d,longe:0};
        longe += perto.longe; if (perto.data?.features?.length) lidos.push({nome:a.nome.replace(/^.*\//,"").replace(/\.\w+$/,""),d:perto.data});
      }));
      if (zip.nomes.some(n => /^(xl\/workbook|content)\.xml$/i.test(n))) {
        data = daTabela(await dePlanilha(bytes,caixa));
      } else if (zip.nomes.some(n => /(^|\/)a00000001\.gdbtable$/i.test(n))) {
        const g = await deGDB(bytes,kind,SO_AREA.has(kind) ? null : caixa,lerShape); data = g.data; camadas = g.camadas; longe += g.longe;
        if (!data.features.length && longe) throw Error("Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município.");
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
          : zip.nomes.some(n => PROJETO.test(n)) ? ERRO_PROJETO : zip.nomes.some(n => OUTRO_SIG.test(n)) ? ERRO_OUTRO_SIG
          : "O arquivo compactado não tem um mapa que a página leia (Shapefile com .shp, .dbf e .prj, GeoPackage, GML, KML ou GeoJSON).");
        for (const a of mapas.length ? mapas : zip.arquivos) await guarda(a);
        const partes = (lidos.length > 1 ? porNome(lidos) : lidos).map(x => x.d);
        if (soLink && !partes.some(p => p?.type !== "FeatureCollection" || p.features?.length)) throw soLink;
        data = partes.length === 1 ? partes[0] : {type:"FeatureCollection",features:partes.flatMap(p => p?.type === "FeatureCollection" ? p.features : [p])};
      }
    } else if (/\.(shp|dbf|shx|prj)$/.test(nome)) throw Error("O Shapefile é formado por vários arquivos. Na janela de escolher arquivo, selecione juntos o .shp, o .dbf e o .prj, ou envie um ZIP com eles.");
    else if (bytes[0] === 0x66 && bytes[1] === 0x67 && bytes[2] === 0x62) data = await deFlatGeobuf(bytes,lerShape);
    else if (/^SQLi/.test(String.fromCharCode(...bytes.subarray(0,4)))) ({data,camadas} = await deGeoPackage(bytes,kind,lerShape));
    else if (/^AC10/.test(String.fromCharCode(...bytes.subarray(0,4))) || /\.(dwg|dgn)$/.test(nome)) throw Error("Desenho de CAD em DWG ou DGN: a página não lê este formato. No programa de CAD, salve como DXF e envie o arquivo novo.");
    else if (/\.dxf$/.test(nome)) data = doCAD(bytes);
    else if (/\.mif$/.test(nome)) data = deMIF(bytes,null,lerShape.avisa);
    else if (/\.mid$/.test(nome)) throw Error("Este arquivo é só a tabela do MapInfo. Na janela de escolher arquivo, selecione juntos o .mif e o .mid.");
    else if (/\.(gdbtablx?|gdbtable|gdbindexes|freelist|atx|spx)$/.test(nome)) throw Error("O geodatabase é uma pasta com vários arquivos. Compacte a pasta .gdb inteira em um ZIP e envie o ZIP.");
    else if (/\.xls[xm]?$/.test(nome)) throw Error("Planilha do Excel antiga ou com senha: use Salvar como, escolha Pasta de Trabalho do Excel (.xlsx) sem senha, ou CSV, e envie o arquivo novo.");
    else if (/\.pbf$/.test(nome)) throw Error("Recorte do OpenStreetMap em .pbf: a página não lê este formato. Use Baixar ruas e edificações do OpenStreetMap ou, no QGIS, exporte a camada em GeoPackage.");
    else if (PROJETO.test(nome)) throw Error(ERRO_PROJETO);
    else if (OUTRO_SIG.test(nome) || /^PAR1/.test(String.fromCharCode(...bytes.subarray(0,4)))) throw Error(ERRO_OUTRO_SIG);
    else if (/^(Rar!|7z\xbc)/.test(String.fromCharCode(...bytes.subarray(0,4)))) throw Error("A página abre ZIP, mas não RAR nem 7z. Descompacte no computador e envie o mapa, ou compacte de novo em ZIP.");
    else if (/^(\x89PNG|\xff\xd8|%PDF|\xd0\xcf)/.test(String.fromCharCode(...bytes.subarray(0,4)))) throw Error(ERRO_FORMATO);
    else {
      data = doTexto(bytes);
      if (data) data = await paraGraus(data,lerShape);
      else if (/\.(csv|txt|tsv)$/.test(nome)) {
        data = daTabela(deCSV(textoDaTabela(bytes),caixa));
      } else throw Error(ERRO_FORMATO);
    }
    delete data.desenhos;
    const censo = kind === "buildings" && data.type === "FeatureCollection" ? doCenso(data) : null;
    const n = normaliza(data,kind), escolhida = kind === "aoi" ? areaDoMapa(n.data,centro,lugar,E) : null, corte = caixa && n.data.features.length ? soDaArea(n.data,kind,caixa,file.size > SEM_RECORTE) : {data:n.data,longe:0};
    if (corte.longe && !corte.data.features.length) {
      confere({...n.data,features:n.data.features.slice(0,1)},kind,E); // coordenadas trocadas ou em metros têm explicação própria
      throw Error("Nenhum item do arquivo fica na área marcada. Confira se o arquivo é deste município.");
    }
    const colunas = kind === "destinations" ? doPonto(corte.data.features) : null, c = confere(corte.data,kind,E); // a capacidade lida de outra coluna também é conferida
    if (kind === "roads" || kind === "destinations") semAltura(c.data.features,kind);
    return {data:c.data,fora:n.fora,vazias:n.vazias,semCoordenada,utm,desenho,antiga,colunas,pontos:c.pontos,longe:longe+corte.longe,camadas,camadasLonge,censo,escolhida,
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
    referenciaPelaArea,
    peEmMetros,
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
