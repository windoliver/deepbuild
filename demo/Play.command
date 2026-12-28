#!/bin/zsh -l
set -eu
cd "$(dirname "$0")/.."
exec node demo/play.mjs
