#!/bin/bash
TRUST=~/ls-trusted; EVID=~/ls-evidence; SITE=~/landspace-website
URL=https://workers-id-658f7-default-rtdb.firebaseio.com/.settings/rules.json
mkdir -p "$TRUST" "$EVID"
NOW=$(date +%Y%m%d-%H%M%S); TMP=$(mktemp)
if ! curl -sf -H "Authorization: Bearer $(gcloud auth print-access-token)" "$URL" -o "$TMP" || ! grep -q '"rules"' "$TMP"; then
  echo "ERROR: could not read rules. Nothing compared."; rm -f "$TMP"; exit 1
fi
if [ "$1" = "trust" ]; then
  cp "$TMP" "$TRUST/rules.json"; cp "$SITE/firebase.json" "$TRUST/firebase.json"
  echo "$NOW trusted" >> "$EVID/changes.log"; echo "TRUSTED copies saved"
  rm -f "$TMP"; exit 0
fi
check() {
  if [ ! -f "$TRUST/$1" ]; then echo "No trusted $1 yet. Run with: trust"
  elif cmp -s "$TRUST/$1" "$2"; then echo "OK: $1 unchanged"
  else
    cp "$2" "$EVID/$NOW-$1"; echo "$NOW CHANGED $1" >> "$EVID/changes.log"
    echo "ALERT: $1 CHANGED. Evidence: $EVID/$NOW-$1"
    diff "$TRUST/$1" "$2" | head -20
    echo "Recover from: $TRUST/$1 (nothing was overwritten)"
  fi
}
check rules.json "$TMP"
check firebase.json "$SITE/firebase.json"
rm -f "$TMP"
