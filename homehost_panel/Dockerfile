FROM python:3.12-alpine

RUN apk add --no-cache openssl tzdata

WORKDIR /opt/homehost
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY run.sh /run.sh
RUN chmod +x /run.sh

ENV HH_DATA=/data PYTHONUNBUFFERED=1
LABEL io.hass.version="0.1.2" io.hass.type="addon" io.hass.arch="amd64|aarch64"

CMD ["/run.sh"]
