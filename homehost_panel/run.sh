#!/bin/sh
set -e
LOG_LEVEL="info"
if [ -f /data/options.json ]; then
  LOG_LEVEL=$(python3 -c "import json;print(json.load(open('/data/options.json')).get('log_level','info'))")
fi
export HH_LOG_LEVEL="$LOG_LEVEL"
cd /opt/homehost
exec python3 -m app.server
