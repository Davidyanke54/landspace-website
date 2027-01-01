D=~/incidents/$(date +%F-%H%M)
mkdir -p "$D/live"
cd ~/landspace-website
find . \( -name '*.html' -o -name '*.js' -o -name '*.css' \) -not -path './node_modules/*' -not -path './.*' | while read -r f; do
  mkdir -p "$D/live/$(dirname "$f")"
  curl -sfL "https://landspace-app.web.app/${f#./}" -o "$D/live/$f"
done
echo "--- Live files that differ ---"
(cd "$D/live" && find . -type f) | while read -r f; do cmp -s "$D/live/$f" "$f" || echo "$f"; done | tee "$D/differences.txt"
echo "--- Who deployed (UTC) ---"
curl -s "https://firebasehosting.googleapis.com/v1beta1/sites/landspace-app/releases?pageSize=5" \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "x-goog-user-project: workers-id-658f7" > "$D/releases.json"
python3 -c 'import json,sys
for r in json.load(open(sys.argv[1])).get("releases",[]): print(r.get("releaseTime","")[:19], r.get("type"), r.get("releaseUser",{}).get("email"))' "$D/releases.json"
echo "Evidence saved in $D"
