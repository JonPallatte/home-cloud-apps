FROM python:3.12-slim-trixie
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 DATA_DIR=/data
WORKDIR /opt/radicale
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY run.py .
LABEL io.hass.version="1.0.1" io.hass.type="addon" io.hass.arch="amd64|aarch64"
CMD ["python", "/opt/radicale/run.py"]
