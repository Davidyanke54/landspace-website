#!/bin/bash
cd ~/landspace-website || exit 1
SITE="https://landspace-app.web.app"
LIST=~/ls-trusted.txt
RULES=~/ls-rules.trusted
NOW=/tmp/ls-rules.now
EVID=~/ls-evidence/$(date +%F-%H%M%S)
files() { find . -type f -not -path '*/.*' -not -path '*/node_modules/*' | sort; }
get_rules() { firebase database:get /.settings/rules --project workers-id-658f7 > "$NOW" 2>/dev/null && grep -q '"rules"' "$NOW"; }

if [ "$1" = "trust" ]; then
  files | xargs -d '\n' sha256sum > "$LIST"
  echo "Saved $(wc -l < "$LIST") trusted files"
  get_rules && cp "$NOW" "$RULES" && echo "Saved database rules" || echo "Could not read database rules"
  exit
fi
[ -f "$LIST" ] || { echo "Run first: bash ~/ls-check.sh trust"; exit 1; }

check() {
  echo "=== Check: $(date) ==="
  echo "-- Changed or deleted files --"
  sha256sum -c --quiet "$LIST" 2>/dev/null
  echo "-- New files --"
  comm -13 <(cut -c67- "$LIST" | sort) <(files | sort)
  echo "-- Database rules --"
  if [ -f "$RULES" ] && get_rules; then
    cmp -s "$RULES" "$NOW" && echo "Same" || { echo "CHANGED"; mkdir -p "$EVID"; cp "$NOW" "$EVID/rules.json"; }
  else
    echo "NOT CHECKED"
  fi
  echo "-- Live site --"
  files | grep -E '\.(html|js|css)$' | while read -r f; do
    p=${f#./}
    code=$(curl -sL -o /tmp/ls-live -w '%{http_code}' "$SITE/$p?x=$RANDOM")
    if [ "$code" != 200 ]; then
      echo "$p: live gave $code"
    elif ! cmp -s /tmp/ls-live "$f"; then
      echo "DIFFERENT: $p"
      mkdir -p "$EVID/$(dirname "$p")"
      cp /tmp/ls-live "$EVID/$p"
    fi
  done
  echo "FINISHED"
}
check | tee -a ~/ls-log.txt
