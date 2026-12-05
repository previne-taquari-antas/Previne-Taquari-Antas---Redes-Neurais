#!/bin/bash
# IGARSS 2027 - as 4 configurações da v5 + chuva prevista do ECMWF (modelo europeu). Mesmos parâmetros da v5.
cd "$(dirname "$0")"
L=../../pesquisas/igarss2027
C="--v5 --sementes 10 --fim 2025-09-30 --horizontes 4 8 12 16 --metodos mlpc cnn lstm --early-csv _p30_v5 --lag-early 6"
python3 -u experimento.py $C --saida resultados_v5 --configs N0_EC A_EC B_op_EC AB_op_EC 2>&1 | grep -v -i warn >> $L/log_ec.txt
