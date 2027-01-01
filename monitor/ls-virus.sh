#!/bin/bash
cd ~/landspace-website || exit 1
if ! command -v clamscan >/dev/null; then
  echo "Installing scanner..."
  sudo apt-get update -qq && sudo apt-get install -y -qq clamav || exit 1
fi
sudo service clamav-freshclam stop >/dev/null 2>&1
sudo freshclam --quiet || echo "WARNING: virus list not updated"

echo "== Scanner test =="
printf '%s' 'X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*' > /tmp/eicar.txt
clamscan --no-summary /tmp/eicar.txt
rm -f /tmp/eicar.txt

echo "== Virus scan =="
clamscan -r -i .

echo "== Program files =="
find . -type f \( -iname '*.exe' -o -iname '*.apk' -o -iname '*.bat' -o -iname '*.sh' -o -iname '*.php' -o -iname '*.zip' -o -iname '*.jar' \) -not -path './.git/*'

echo "== Code to check =="
grep -rnE "eval\(|new Function\(|atob\(|document\.write\(|http-equiv=[\"']refresh|location(\.href)?[[:space:]]*=[[:space:]]*[\"']https?:|location\.(replace|assign)\([\"']https?:" --include='*.html' --include='*.js' --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=.firebase . | cut -c1-150
