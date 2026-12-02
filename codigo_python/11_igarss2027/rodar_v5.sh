#!/bin/bash
# Grade v5 (correção das ressalvas). Pode ser relançado: rodadas prontas são puladas.
# Early: as duas meias-horas de cada hora, só chuva até t-5 h (1 h de folga sobre a latência de ~4 h), zonas BHO6 completas.
# Pluviômetros: rede telemétrica ANA (57 postos), médias por zona como o IMERG. 10 sementes.
cd "$(dirname "$0")"
C="--v5 --sementes 10 --fim 2025-09-30 --horizontes 4 8 12 16 --metodos mlpc cnn lstm --early-csv _p30_v5 --lag-early 6"
L=../../pesquisas/igarss2027
python3 -u experimento.py $C --saida resultados_v5 --configs N0 A B_op AB_op 2>&1 | grep -v -i warn >> $L/log_v5.txt
ls $L/resultados_v5/*.json | wc -l
