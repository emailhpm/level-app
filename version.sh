#!/bin/sh
# Vor jedem Hochladen ausführen: neue Version im Service Worker, sonst zeigt das Handy den alten Stand.
# Veröffentlicht wird über GitHub Pages vom Zweig main. Fotos und Körperdaten gehören nie in dieses Repo, es ist öffentlich.
set -eu
cd "$(dirname "$0")"
v=$(cat index.html css/app.css js/*.js icons/* img/* | shasum | cut -c1-10)
sed -i '' "s/^const VERSION = .*/const VERSION = '$v';/" sw.js
echo "$v"
