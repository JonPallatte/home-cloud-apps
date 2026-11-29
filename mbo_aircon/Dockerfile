FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DATA_DIR=/data \
    ADDON_VERSION=1.0.1

WORKDIR /app
RUN pip install --no-cache-dir "aiohttp>=3.9,<4"
COPY app /app

LABEL io.hass.version="1.0.1" io.hass.type="addon" io.hass.arch="amd64|aarch64"

CMD ["python", "/app/server.py"]
