#!/bin/bash
# Grade completa no período comum (fim do IMERG Final V07 = 2025-09-30)
cd "$(dirname "$0")"
D=../../pesquisas/igarss2027
python3 -u experimento.py --fim 2025-09-30 --saida resultados_2025 --configs N0 A 2>&1 | grep -v -i warn
while [ ! -f $D/dados/imerg_final_zonas.csv ] || [ ! -f $D/dados/imerg_early_zonas.csv ]; do sleep 120; done
python3 -u experimento.py --fim 2025-09-30 --saida resultados_2025 --configs B B_op AB AB_op 2>&1 | grep -v -i warn
echo FIM
