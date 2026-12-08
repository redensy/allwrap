#!/bin/sh
# (ORNEK=1: önbellekteki başka şarkılar sonucu etkilemesin — kişisel geçmişten iz kalmasın)
# Web sitesindeki "Örnek veriyle gez" verisi: anonim örnek Takeout'u tarayıcı motoruyla (önbellekten) işler → web/sample.json
cd "$(dirname "$0")/../.." || exit 1
T=$(mktemp -d)
.venv/bin/python -c "
import json, zipfile
z = zipfile.ZipFile('dev/sample/ornek-takeout.zip')
json.dump([{'path': n, 'text': z.read(n).decode()} for n in z.namelist() if n.endswith(('.json', '.csv'))], open('$T/f.json', 'w'))"
ORNEK=1 node dev/web/motor.mjs "$T/f.json" cache "" > web/sample.json && echo "web/sample.json: $(du -h web/sample.json | cut -f1)"
rm -rf "$T"
