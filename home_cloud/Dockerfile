FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DATA_DIR=/data \
    APP_VERSION=1.3.1

RUN apt-get update \
    && apt-get install -y --no-install-recommends rsync \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/homecloud
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY run.py .

LABEL io.hass.version="1.3.1" io.hass.type="addon" io.hass.arch="amd64|aarch64"

CMD ["python", "/opt/homecloud/run.py"]
