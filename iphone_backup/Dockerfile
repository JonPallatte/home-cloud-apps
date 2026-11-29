# Debian-based on purpose: libimobiledevice comes from Debian's packages.
# (Home Assistant's default BUILD_FROM is Alpine, which has no apt-get, so it is not used here.)
FROM python:3.12-slim-trixie
ARG NETMUXD_VERSION=v0.4.3

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 DATA_DIR=/data APP_VERSION=1.0.3 PORT=8111

# libimobiledevice tools (idevicebackup2, idevicepair, ideviceinfo), usbmuxd, rsync for dated copies.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      libimobiledevice-utils usbmuxd rsync ca-certificates curl \
      gcc libc6-dev pkg-config libimobiledevice-dev libplist-dev \
 && rm -rf /var/lib/apt/lists/*

# Small helper that switches on "Show this iPhone when on Wi-Fi".
COPY helpers/wifisync.c /tmp/wifisync.c
RUN gcc -O2 -o /usr/local/bin/wifisync /tmp/wifisync.c \
      $(pkg-config --cflags --libs libimobiledevice-1.0 libplist-2.0) \
 && rm /tmp/wifisync.c \
 && apt-get purge -y gcc libc6-dev pkg-config libimobiledevice-dev libplist-dev \
 && apt-get autoremove -y

# netmuxd: device multiplexer that handles USB and Wi-Fi (pinned release).
RUN case "$(uname -m)" in \
      x86_64) T=x86_64-unknown-linux-gnu ;; \
      aarch64) T=aarch64-unknown-linux-gnu ;; \
      *) echo "unsupported CPU $(uname -m)"; exit 1 ;; \
    esac \
 && curl -fsSL -o /tmp/netmuxd.tgz "https://github.com/jkcoxson/netmuxd/releases/download/${NETMUXD_VERSION}/netmuxd-${T}.tar.gz" \
 && mkdir -p /tmp/netmuxd && tar -xzf /tmp/netmuxd.tgz -C /tmp/netmuxd \
 && install -m 0755 "$(find /tmp/netmuxd -type f -name netmuxd | head -1)" /usr/local/bin/netmuxd \
 && rm -rf /tmp/netmuxd /tmp/netmuxd.tgz

WORKDIR /opt/iphonebackup
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY run.py .

LABEL io.hass.version="1.0.3" io.hass.type="addon" io.hass.arch="amd64|aarch64"
CMD ["python", "/opt/iphonebackup/run.py"]
