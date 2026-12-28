#!/bin/sh
state='__STATE__'
now() { /usr/bin/perl -MTime::HiRes=time -e 'printf "%d", time*1000'; }
case "$1" in
  --version|-v) echo '__VERSION__ (Claude Code)'; exit 0 ;;
esac
if [ "$1" = auth ] && [ "$2" = status ]; then
  if [ -e "$state/signed-in" ]; then
    echo "auth status $(now) in" >> "$state/calls.log"
    echo '{"loggedIn": true, "authMethod": "claude.ai", "apiProvider": "firstParty"}'
    exit 0
  fi
  echo "auth status $(now) out" >> "$state/calls.log"
  echo '{"loggedIn": false, "authMethod": "none", "apiProvider": "firstParty"}'
  exit 1
fi
if [ "$1" = auth ] && [ "$2" = login ]; then
  echo "auth login $(now)" >> "$state/calls.log"
  echo 'Opening your browser to sign in to Claude Code.'
  exit 0
fi
echo "other $*" >> "$state/calls.log"
exit 0
