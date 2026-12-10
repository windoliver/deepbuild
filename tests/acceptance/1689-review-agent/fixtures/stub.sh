#!/bin/sh
for a in "$@"; do
  if [ "$a" = "--version" ]; then echo "__SHOWN__"; exit 0; fi
done
if [ "$1" = "auth" ]; then echo '{"loggedIn":true,"authMethod":"claude.ai","apiProvider":"firstParty","subscriptionType":"max"}'; exit 0; fi
if [ "$1" = "app-server" ]; then exit 0; fi
cat > /dev/null
echo "review-agent stub __NAME__ ran: $*"
exit 0
