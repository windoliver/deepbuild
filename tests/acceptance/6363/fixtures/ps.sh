#!/bin/sh
if [ -e '__UNREADABLE__' ]; then
  echo 'ps: Operation not permitted' >&2
  exit 1
fi
exec /bin/ps "$@"
