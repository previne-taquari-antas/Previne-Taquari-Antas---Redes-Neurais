#!/bin/bash
# Baixa IMERG Final e Early (repete até >=99% das horas no cache; cache reaproveitado),
# roda as configs com satélite e o Trabalho 2 sobre resultados_2025.
cd "$(dirname "$0")"
D=../../pesquisas/igarss2027
ALVO=23855   # 99% de 24096 horas
for pass in 1 2 3 4 5 6; do
  for p in final early; do
    [ $(ls $D/dados/imerg_cache/$p | wc -l) -ge 24096 ] && [ -f $D/dados/imerg_${p}_zonas.csv ] && continue
    python3 -u baixar_imerg.py --produto $p --inicio 2023-01-01 --fim 2025-09-30 --threads 8 --passo 60 >> $D/log_imerg_$p.txt 2>&1 &
  done
  wait
  nf=$(ls $D/dados/imerg_cache/final | wc -l); ne=$(ls $D/dados/imerg_cache/early | wc -l)
  echo "passada $pass: final=$nf early=$ne $(date -u)"
  [ $nf -ge $ALVO ] && [ $ne -ge $ALVO ] && break
done
[ $nf -lt $ALVO ] || [ $ne -lt $ALVO ] && { echo "IMERG incompleto, parando"; exit 1; }
python3 -u experimento.py --fim 2025-09-30 --saida resultados_2025 --configs B B_op AB AB_op 2>&1 | grep -v -i warn
for c in N0 A B B_op AB AB_op; do for m in mlp lstm; do IGARSS_RES=resultados_2025 python3 trabalho2_mucum.py $c $m > /dev/null 2>&1; done; done
echo FIM
