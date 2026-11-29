ARG BUILD_FROM
FROM ${BUILD_FROM}

WORKDIR /app
COPY requirements.txt /tmp/requirements.txt
RUN apk add --no-cache libffi openssl iproute2 nftables iptables wireguard-tools-wg openvpn iputils tcpdump ffmpeg jpeg zlib \
    && pip install --no-cache-dir -r /tmp/requirements.txt

COPY app/ /app/

CMD ["python3", "-u", "/app/main.py"]
