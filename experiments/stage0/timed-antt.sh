#!/bin/bash
# Runs antt, and adds a line to the file $TIMES: the seconds it took, its peak memory in KB and
# its arguments.
exec /usr/bin/time -a -o "$TIMES" -f "%e\t%M\t$*" "$ANTT_REAL" "$@"
