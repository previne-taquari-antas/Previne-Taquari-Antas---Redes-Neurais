# Histórico de forçantes da bacia Taquari-Antas

Robô de pesquisa para o estudo **"o que as grandes cheias têm em comum / vai inundar ou não"**.
Ele traz os dados que hoje faltam no repositório (auditoria de 26/11/2026):

| Lacuna encontrada | O que o robô baixa | Fonte |
|---|---|---|
| Chuva só de 3 pluviômetros do vale, desde dez/2022 | Chuva **diária** dos ~149 postos ANA da bacia, desde 1980 | ANA HidroSerieHistorica |
| Nível só em janelas de evento (antes de set/2026) | **Cota e vazão diárias** contínuas de 15 estações-chave | ANA HidroSerieHistorica |
| Sem chuva horária das cabeceiras fora de set/2023 | Chuva/nível/vazão **horários** de 20 estações telemétricas, desde 2014 | ANA telemetria |
| Sem umidade do solo nem reanálise | **Umidade do solo** (0–7, 7–28, 28–100 cm; ERA5-Land) e chuva (ERA5 0,25°) por sub-bacia, desde 1990 | Open-Meteo Archive |

Saída em `assets/data/historico_bacia/` (CSV gzip) e `manifesto_latest.json` (cobertura e erros por série).

## Como rodar

GitHub → **Actions** → *Historico de forcantes da bacia* → **Run workflow**.
A primeira carga completa leva algumas rodadas: cada rodada para depois do orçamento de tempo,
publica o que já baixou e a próxima continua de onde parou. Depois disso, roda sozinho aos domingos.

## Regras

- Ausência é ausência: nada é interpolado e lacuna nunca vira zero.
- Nada é sobrescrito com vazio; ANA consistido (2) prevalece sobre bruto (1).
- Chuva telemétrica: soma das leituras distintas na hora (rótulo = hora de início, horário local),
  mesma convenção de `chuvas_horarias.csv`.
- ERA5-Land no centroide da sub-bacia é **contexto de grande escala**: subestima chuva convectiva extrema;
  conferir com MERGE/IMERG (próxima etapa, exige download via FTP/credencial).
- Pesquisa apenas — não é dado oficial e não gera alerta.

## Próximos passos (depois da carga)

1. Catálogo objetivo de cheias 1980–2026 a partir da cota diária (Santa Tereza, Muçum, Encantado, Estrela).
2. Casos negativos: todo episódio com chuva de 72 h ≥ 80 mm na bacia que não virou cheia.
3. `catalogo_cheias.py` gera `catalogo_cheias.csv`, `episodios_chuva.csv` e `catalogo_resumo.json` (roda no fim do workflow).
4. Testes: curva chuva do evento × umidade antecedente, logística com 3–5 variáveis, validação
   deixando um evento de fora e divisão temporal (até 2022 × 2023–2026).

## Previsões antigas de chuva (GEFS)

`baixar_previsoes_antigas.py` (workflow *Previsoes antigas de chuva GEFS*, só manual) baixa a chuva **prevista** pelo GEFS
para a bacia, nas rodadas de 3 dias antes de cada episódio de chuva forte até o dia de chuva máxima:
GEFSv12 reprocessado (2000–2019) e GEFS v12 operacional (desde set/2020, só as mensagens APCP pelo `.idx`),
5 membros (c00, p01–p04), rodada 00 UTC, dias locais 1–7 de antecedência.
Saída: `previsoes/gefs_chuva_bacia.csv.gz` (média nos pontos de grade dentro da máscara G040).
Cada rodada começa listando o S3 (`previsoes/descoberta_s3.json`) para conferir o layout dos buckets.
Fica de fora o intervalo jan–set/2020 (GEFS v11, outro modelo).
Desde 2023 também baixa o **ECMWF IFS determinístico** dos dados abertos (`ecmwf-forecasts`, sem credencial, só as mensagens `tp` pelo `.index`), membro `ecmwf_hres`, para comparar com o GEFS nas mesmas rodadas.
