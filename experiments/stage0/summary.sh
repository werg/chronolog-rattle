#!/bin/bash
# summary.sh TIMES: what the runs of antt that timed-antt.sh recorded cost, by kind of step.
set -euo pipefail
awk -F'\t' '
  NF == 3 && match($3, /[^ \/]*\.antt/) {
    kind = substr($3, RSTART, RLENGTH)
    sub(/^Step/, "", kind); sub(/[0-9_.].*/, "", kind)
    runs[kind]++; seconds[kind] += $1; if ($2 > peak[kind]) peak[kind] = $2
    all++; total += $1; if ($2 > most) most = $2
  }
  END {
    printf "%-12s %6s %10s %10s\n", "step", "runs", "seconds", "peak GiB"
    for (kind in runs) printf "%-12s %6d %10.0f %10.2f\n", kind, runs[kind], seconds[kind], peak[kind] / 1048576
    printf "%-12s %6d %10.0f %10.2f\n", "all", all, total, most / 1048576
  }' "$1"
