#!/bin/bash
# Espera os downloads IMERG terminarem, repete-os uma vez (preenche falhas; cache reaproveitado),
# roda as configs com satélite e o Trabalho 2 sobre resultados_2025.
cd "$(dirname "$0")"
D=../../pesquisas/igarss2027
while pgrep -f baixar_imerg.py >/dev/null; do sleep 300; done
for p in final early; do
  python3 -u baixar_imerg.py --produto $p --inicio 2023-01-01 --fim 2025-09-30 --threads 8 --passo 60 >> $D/log_imerg_${p}_2a.txt 2>&1
done
python3 -u experimento.py --fim 2025-09-30 --saida resultados_2025 --configs B B_op AB AB_op 2>&1 | grep -v -i warn
for c in N0 A B B_op AB AB_op; do for m in mlp lstm; do IGARSS_RES=resultados_2025 python3 trabalho2_mucum.py $c $m > /dev/null 2>&1; done; done
echo FIM
