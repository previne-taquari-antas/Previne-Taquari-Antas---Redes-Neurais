# Recortes OSM para testes municipais

Seis snapshots de vias (`way[highway]`) e edificações (`way[building]`) do OpenStreetMap,
obtidos via Overpass em 2026-11-07. Os arquivos JSON gzip incluem município, bbox,
consulta exata, endpoint, data de coleta e timestamp da base OSM.

© OpenStreetMap contributors. Dados sob ODbL 1.0:
https://www.openstreetmap.org/copyright
https://opendatacommons.org/licenses/odbl/1-0/

São amostras de feições do tipo way, incluindo segmentos que intersectam o bbox;
não representam um cadastro completo de cada cidade e não incluem todas as
relações multipoligonais. Capacidade, população, destinos, bloqueios e inundação
usados nos testes são sintéticos. Nenhum destino é apresentado como abrigo oficial.

`node tests/test_cenario_osm_brasil.cjs` executa os casos offline sobre os snapshots.
O relatório é gravado em `$BRASIL_OSM_REPORT` ou no diretório temporário do sistema.
Para inspecionar um arquivo: `gzip -dc tests/fixtures/brasil_osm/manaus.json.gz`.

`porto_alegre_planejamento.json.gz` reproduz o cenário informado pelo usuário em
02/12/2026 (Pontal–Cristal–Morro Santa Teresa). Contém vias e edificações OSM,
o recorte do modelo Terrain Tiles e a configuração HAND experimental de 2 m,
com prazo de 20 minutos e população estimada de 3 pessoas por edificação.
A proveniência e as fontes estão no próprio arquivo. A referência anterior
permite comparar cobertura, quantidade de pontos e média ponderada de caminhada.
Não é um levantamento de abrigos ou uma validação de risco de inundação.

Na revisão de 03/12/2026, a mancha deste recorte foi regenerada com os rios
capturados originalmente, preservando as 941 células de drenagem, 778 polígonos
e 70.997 células desconhecidas. A fixture passa a incluir a máscara espacial
molhado/seco/indeterminado. A cobertura antiga não é meta de atendimento: ela
incluía áreas sem avaliação. As regressões comparam soluções sob as mesmas
restrições de cobertura conhecida e verificam cada trajeto completo.
