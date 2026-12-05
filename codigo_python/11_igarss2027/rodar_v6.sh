#!/bin/bash
# Grade v6 (3ª revisão): as 4 configurações + as 4 com chuva prevista do ECMWF. Relançável: rodadas prontas são puladas.
cd "$(dirname "$0")"
L=../../pesquisas/igarss2027
C="--v6 --sementes 10 --fim 2025-09-30 --horizontes 4 8 12 16 --metodos mlpc cnn lstm --early-csv _p30_v5 --lag-early 6"
python3 -u experimento.py $C --saida resultados_v6 --configs N0 A B_op AB_op N0_EC A_EC B_op_EC AB_op_EC 2>&1 | grep -v -i warn >> $L/log_v6.txt
