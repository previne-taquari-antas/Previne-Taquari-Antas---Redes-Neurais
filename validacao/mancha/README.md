# Validação da mancha gerada pelo terreno (cenario_municipal.html)

A página gera a mancha de inundação pelo relevo (HAND): baixa o relevo aberto (Terrain Tiles, base SRTM,
cerca de 30 m), acha os rios (do OpenStreetMap e da área que escoa) e marca tudo o que fica até "Rio sobe (m)"
acima do rio. Aqui ela é comparada com cheias reais.

## Como foi medido

- A mancha é gerada **pelo código da página**, em partes do tamanho que uma pessoa marca na página (cerca de
  13 km²), com "Rio sobe" de 12 a 24 m (veja "Resultado"). A primeira validação usou a zona inteira de cada lugar
  e "Rio sobe" de 2 a 28 m (`gera.js`; veja "Validação anterior").
- A comparação é **pelas casas** (`casas_partes.py`; antes, `casas.py`): edificações do OpenStreetMap na zona, quais a cheia de verdade
  atingiu e quais a mancha marcou. O leito do rio não tem casas, então não pesa. Uma casa conta como atingida
  se estiver a até ~15 m da área atingida.
- "Pegou" = das casas atingidas, quantas a mancha marcou. "Acertou" = das casas que a mancha marcou, quantas
  foram atingidas. "Nota" = média harmônica das duas (F1).

## Referências

- **Mapa Único do Plano Rio Grande** (FEPAM): área diretamente atingida na cheia de maio de 2024. Santa Tereza
  e Muçum já estão em `assets/data/rota_fuga/`; as outras cidades foram recortadas por
  `.github/workflows/validacao-mancha-mup.yml` (`recorta_mup.py`) e estão aqui (`mup_*.geojson`).
- **Copernicus EMS** (satélite): EMSR720 (RS 2024), EMSR773 (Valência 2024), EMSR664 (Emília-Romanha 2023),
  EMSR696 (Derna 2023). Baixe os produtos em https://rapidmapping.emergency.copernicus.eu/ e descompacte em
  `z/<pasta de sites.json>`.

## Resultado (melhor nível de cada lugar)

Cheia de maio de 2024, vale do Taquari, contra o Mapa Único do RS, **nas condições de uso da página**
(dezembro de 2026):

- cada zona foi dividida em 4 partes de cerca de 13 km², abaixo do limite de 20 km² da página;
- em cada parte, a mancha foi gerada pelo código da página (`assets/js/cenario_osm.js` para a grade do relevo e a
  máscara de rios, `assets/js/cenario_terreno.js` para o HAND), com os rios do OpenStreetMap e drenagem de 10 km²;
- as manchas, recortadas por parte, foram juntadas e comparadas pelas casas (`casas_partes.py`).

| Cidade | Casas atingidas / na zona | Rio sobe · pegou · acertou · nota |
|---|---|---|
| Muçum | 3.593 / 5.507 | +24 m · 88% · 82% · 85 |
| Santa Tereza | 772 / 1.436 | +20 m · 95% · 75% · 84 |
| Colinas | 1.446 / 2.942 | +24 m · 80% · 77% · 78 |
| Cruzeiro do Sul | 5.913 / 13.246 | +16 m · 85% · 73% · 78 |
| Estrela | 5.604 / 15.273 | +16 m · 84% · 73% · 78 |
| Roca Sales | 3.268 / 6.103 | +16 m · 81% · 74% · 78 |
| Arroio do Meio | 5.305 / 10.786 | +20 m · 89% · 64% · 75 |
| Encantado | 3.976 / 9.443 | +16 m · 83% · 66% · 74 |
| Lajeado | 3.926 / 12.459 | +16 m · 80% · 68% · 74 |

Média da nota: 78. Na subida que melhor reproduziu 2024 em cada cidade (16 a 24 m), a mancha pegou de 80% a 95%
das casas atingidas, e das casas que ela marcou, de 64% a 82% foram mesmo atingidas. Detalhe por nível em
`resultado_partes.txt`.

Há dois caminhos para refazer, com o mesmo código de cálculo:

- **Pela página** (`gera_partes.js`): abre a página no navegador, importa cada parte e gera a mancha. Depende do
  pedido separado dos rios, que às vezes não responde (em novembro de 2026, duas partes de Muçum ficaram sem
  rios em todas as tentativas).
- **Sem navegador** (`partes_grades.js`, `partes_baixa.py`, `partes_hand.js`): baixa uma vez o relevo e os rios de
  cada parte, guarda em `entradas/` e roda o HAND da página sobre eles. Serve também para comparar duas versões do
  HAND com as mesmas entradas (`TERRENO=` outra versão, `SAIDA=` outra pasta). Pela página e sem navegador, o
  mesmo HAND deu a mesma nota nas cidades em que as duas rodadas tiveram as 4 partes (por exemplo, Encantado 74,5,
  Lajeado 73,9 e Santa Tereza 84,1).

### Terreno plano

Até novembro de 2026, a direção da água saía da ordem do condicionamento do relevo (Priority-Flood): em terreno
plano, ela seguia a ordem interna da fila de prioridade, que depende da grade inteira e das bordas. Em Muçum, entre
a área base e a mesma área deslocada 300 m para leste, 490 células (1,47% da área) mudavam de molhada para seca.

Desde dezembro de 2026, o relevo condicionado só enche as depressões; a direção da água é a de maior declive (D8)
nesse relevo, e as planícies são resolvidas por busca em largura até uma saída mais baixa ou um rio mapeado na
mesma cota. No mesmo teste de Muçum, nenhuma célula muda (0 de cerca de 33 mil). Com as mesmas entradas, a nota
média ficou praticamente igual: 78,4 antes, 78,2 depois (tabela acima). Uma variante intermediária (fila simples
dentro do condicionamento) deixava 9 células mudando, com a mesma nota, e foi substituída por esta.

### Grade do relevo

Antes, a página lia o relevo numa grade de 320 pontos solta sobre a área, pegando o pixel mais
próximo. A mesma rua caía em pixels diferentes conforme a área marcada: em Muçum, deslocar a área 300 m mudava
o relevo em 1,5 m na média (até 18 m em encosta) e trocava de 3% a 13% das casas de dentro para fora da mancha.
Agora cada ponto da grade é um pixel do relevo (ou a média de um bloco fixo de pixels, em área grande); o mesmo
deslocamento passou a trocar de 2% a 8% das casas, e o resto foi resolvido no terreno plano (acima). Pela página,
as duas grades acertaram o mesmo (nota média 79,0 a antiga, 79,1 a nova, nas partes que as duas calcularam).

### Validação anterior

A primeira validação (`gera.js`, `casas.py`, `resultado_casas_10km2.txt` e `resultado_casas_1km2.txt`) usou a
zona inteira de cada cidade e, em 8 das 9 cidades, ficou sem os rios do OpenStreetMap (o pedido separado dos
rios não respondeu). Foi com ela que se escolheu a drenagem de 10 km² em vez de 1 km² (nota média 81 contra
77).

Outros lugares, contra o satélite (Copernicus), medidos com o limite anterior de 1 km²:

- **Derna (Líbia, 2023, rompimento de barragem):** +12 m pegou 87% e acertou 87%.
- **Alfafar (Espanha, 2024):** +6 m pegou 76% e acertou 14%. Boa parte da água veio da chuva na planície.
- **Alzira (Espanha) e Forlì (Itália):** a inundação observada está espalhada na planície, longe do rio, e a
  mancha pelo relevo não a prevê (nota abaixo de 5).
- **Encantado, Roca Sales e Santa Tereza no satélite:** as imagens são de 4 e 5 de maio de 2024, depois do pico,
  e marcam pouquíssimas casas (5 de 737 em Santa Tereza). Não servem para julgar a mancha; por isso o Mapa
  Único é a referência no RS.

## Limites

- Uma referência boa existe só para o vale do Taquari; fora dele, só pelo satélite, que mostra uma cheia já
  baixando ou água de chuva.
- O "Rio sobe" que dá o melhor resultado varia de 16 a 24 m entre as cidades. Não foi conferido contra a régua de
  cada cidade em 2024.
- Relevo de 30 m de superfície (inclui parte de prédios e árvores).

## Como refazer

```
python3 prepara.py                 # zonas e referências em prep/
python3 agua.py                    # edificações do OpenStreetMap (osm/)
# sem navegador: grades e consultas, relevo e rios (com cache em entradas/), HAND da página
node partes_grades.js && python3 partes_baixa.py && node partes_hand.js
# ou pela página: NODE_PATH=$(npm root -g) node gera_partes.js (BASE=, SO=, NIVEIS=, DRAIN=, SAIDA=partes)
python3 casas_partes.py partes     # comparação pelas casas (com duas pastas, compara as duas rodadas)
```
