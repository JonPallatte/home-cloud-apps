"""Add-on entry point: reads HA options and starts the web server."""
import json
import logging
import os

import uvicorn

opts = {}
try:
    with open(os.path.join(os.environ.get("DATA_DIR", "/data"), "options.json"), encoding="utf-8") as f:
        opts = json.load(f)
except (OSError, ValueError):
    pass

level = str(opts.get("log_level", "info")).upper()
logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
for noisy in ("pyicloud", "urllib3"):
    logging.getLogger(noisy).setLevel(logging.WARNING if level != "DEBUG" else logging.DEBUG)

uvicorn.run("app.main:app", host="0.0.0.0", port=int(os.environ.get("PORT", "8099")),
            log_level=level.lower(),
            # Never trust X-Forwarded-For: the ingress check relies on the real TCP peer address.
            proxy_headers=False,
            access_log=level == "DEBUG")
