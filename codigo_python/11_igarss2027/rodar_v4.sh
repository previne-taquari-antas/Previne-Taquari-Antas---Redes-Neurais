#!/bin/bash
# Grade v4 completa (2ª revisão). Pode ser relançado: rodadas prontas são puladas.
cd "$(dirname "$0")"
C="--v4 --sementes 5 --fim 2025-09-30 --min-cobertura 0.5 --horizontes 4 8 12 16 --metodos mlpc cnn lstm"
L=../../pesquisas/igarss2027
python3 -u experimento.py $C --saida resultados_v4 --configs N0 A B_op AB_op 2>&1 | grep -v -i warn >> $L/log_v4.txt
python3 -u experimento.py $C --saida resultados_v4_p30 --early-csv _p30 --configs B_op AB_op 2>&1 | grep -v -i warn >> $L/log_v4.txt
python3 -u experimento.py $C --saida resultados_v4_p30_lag6 --early-csv _p30 --lag-early 6 --configs B_op AB_op 2>&1 | grep -v -i warn >> $L/log_v4.txt
ls $L/resultados_v4*/*.json | wc -l
