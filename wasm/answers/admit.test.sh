#!/bin/bash
# admit.test.sh LAW-FOLDER LAW [NAME...]: LAW is what law.sh made of LAW-FOLDER. Of the submissions in LAW-FOLDER/tests each one in gets-in has to be ADMITTED, and each
# in refused NOT ADMITTED with the reason whose words stand in its file `why`, a pattern. None of them was there when the law's library was cut. With NAMEs: these alone.
# One takes up to two minutes. KEEP: a folder where the modules and proofs of those that got in are left, for law.test.sh.
set -uo pipefail
here=$(cd "$(dirname "$(realpath "$0")")" && pwd) folder=$(realpath "$1") law=$(realpath "$2"); shift 2
failed=0 log=$(mktemp); trap 'rm -f "$log" "$log".in/*; rmdir "$log.in" 2> /dev/null' EXIT; mkdir "$log.in"
for it in "$folder"/tests/*/*/; do
  name=$(basename "$it") wanted=$(basename "$(dirname "$it")") from=$SECONDS
  [ $# = 0 ] || [[ " $* " = *" $name "* ]] || continue
  rm -f "$log.in"/*; find "$it" -type f ! -name why -exec cp {} "$log.in/" \;
  LAW=$law "$here/admit.sh" "$folder" "$log.in" > "$log" 2>&1; status=$?
  case $wanted.$status in
    gets-in.0) tail -1 "$log" | grep -q '^ADMITTED' && said=ok || said=FAIL
      [ -z "${KEEP:-}" ] || { mkdir -p "$KEEP/$name"; cp "$here/../out/$(basename "$folder").kept"/{*.wasm,submission.a,statement} "$KEEP/$name/"; } ;;
    refused.1) tail -1 "$log" | grep -q '^NOT ADMITTED' && grep -Eq -f "$it/why" "$log" && said=ok || said=FAIL ;;
    *) said=FAIL ;;
  esac
  echo "$said $name ($wanted, $((SECONDS - from)) s)"
  [ $said = ok ] || { failed=1; tail -12 "$log" | cut -c1-400; }
done
exit $failed
