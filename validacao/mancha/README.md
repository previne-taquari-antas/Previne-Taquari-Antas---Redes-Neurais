# Validação da mancha gerada pelo terreno (cenario_municipal.html)

A página gera a mancha de inundação pelo relevo (HAND): baixa o relevo aberto (Terrain Tiles, base SRTM,
cerca de 30 m), acha os rios (do OpenStreetMap e da área que escoa) e marca tudo o que fica até "Rio sobe (m)"
acima do rio. Aqui ela é comparada com cheias reais.

## Como foi medido

- A mancha foi gerada **pela própria página publicada**, com a área de cada lugar importada e "Rio sobe" de
  2 a 28 m (`gera.js`).
- A comparação é **pelas casas** (`casas.py`): edificações do OpenStreetMap na zona, quais a cheia de verdade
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
(`gera_partes.js` e `casas_partes.py`, novembro de 2026):

- cada zona foi dividida em 4 partes de cerca de 13 km², abaixo do limite de 20 km² da página;
- a página gerou a mancha em cada parte, com os rios do OpenStreetMap (a parte que não recebeu os rios foi
  tentada de novo, até 4 vezes) e drenagem de 10 km²;
- as manchas, recortadas por parte, foram juntadas;
- o relevo é lido na grade dos próprios pixels (veja "Grade do relevo" abaixo).

| Cidade | Partes | Casas atingidas / na zona | Rio sobe · pegou · acertou · nota |
|---|---|---|---|
| Muçum | 2 de 4 | 1.014 / 1.774 | +24 m · 88% · 89% · 89 |
| Santa Tereza | 4 de 4 | 772 / 1.436 | +20 m · 95% · 75% · 84 |
| Roca Sales | 4 de 4 | 3.268 / 6.103 | +16 m · 84% · 75% · 79 |
| Cruzeiro do Sul | 4 de 4 | 5.913 / 13.246 | +16 m · 87% · 72% · 79 |
| Estrela | 4 de 4 | 5.604 / 15.273 | +16 m · 86% · 73% · 79 |
| Colinas | 4 de 4 | 1.446 / 2.942 | +24 m · 80% · 76% · 78 |
| Arroio do Meio | 4 de 4 | 5.305 / 10.786 | +20 m · 89% · 66% · 76 |
| Encantado | 4 de 4 | 3.976 / 9.443 | +16 m · 82% · 68% · 75 |
| Lajeado | 4 de 4 | 3.926 / 12.459 | +16 m · 79% · 69% · 74 |

Média da nota: 79. Na subida que melhor reproduziu 2024 em cada cidade (16 a 24 m), a mancha pegou de 79% a 95%
das casas atingidas, e das casas que ela marcou, de 66% a 89% foram mesmo atingidas. Detalhe por nível em
`resultado_partes.txt`.

Em Muçum, duas das quatro partes não receberam os rios do OpenStreetMap em nenhuma das tentativas (o pedido
separado dos rios não respondeu no prazo de 20 s); a medida vale só para as duas partes calculadas. No uso normal
da página, os rios vêm junto com as ruas e não dependem desse pedido.

### Grade do relevo

Antes, a página lia o relevo numa grade de 320 pontos solta sobre a área, pegando o pixel mais
próximo. A mesma rua caía em pixels diferentes conforme a área marcada: em Muçum, deslocar a área 300 m mudava
o relevo em 1,5 m na média (até 18 m em encosta) e trocava de 3% a 13% das casas de dentro para fora da mancha.
Agora cada ponto da grade é um pixel do relevo (ou a média de um bloco fixo de pixels, em área grande); o mesmo
deslocamento troca de 2% a 8% das casas, por causa do caminho da água em terreno plano. Na validação acima, as
duas grades acertaram o mesmo (nota média 79,0 a antiga, 79,1 a nova, nas partes que as duas calcularam).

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
NODE_PATH=$(npm root -g) node gera_partes.js   # manchas pela página, em 4 partes por zona (BASE=, SO=, NIVEIS=, DRAIN=, SAIDA=)
python3 casas_partes.py partes     # comparação pelas casas (com duas pastas, compara as duas rodadas)
```
