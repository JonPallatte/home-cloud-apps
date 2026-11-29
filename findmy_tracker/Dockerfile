FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHON_KEYRING_BACKEND=keyring.backends.null.Keyring \
    DATA_DIR=/data \
    APP_VERSION=1.1.2

WORKDIR /opt/findmy
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY run.py .

LABEL io.hass.version="1.1.2" io.hass.type="addon" io.hass.arch="amd64|aarch64"

CMD ["python", "/opt/findmy/run.py"]
