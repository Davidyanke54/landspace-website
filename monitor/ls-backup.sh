set -e
mkdir -p ~/clean-backups
F=~/clean-backups/site-$(date +%F-%H%M).tar.gz
tar czf "$F" --exclude=.git --exclude=.firebase -C ~ landspace-website
sha256sum "$F" > "$F.sha256"
sha256sum -c "$F.sha256" >/dev/null
T=$(mktemp -d)
tar xzf "$F" -C "$T"
diff -r -x .git -x .firebase ~/landspace-website "$T/landspace-website"
rm -rf "$T"
echo "BACKUP AND RESTORE TEST OK: $F"
