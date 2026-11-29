"""Small packet toolkit: pcap read/write, layer-by-layer decoding, and demo packet building.

Decodes what a home-network inspector needs: Ethernet / Linux cooked capture, ARP,
IPv4/IPv6, TCP/UDP/ICMP, DNS (incl. mDNS), TLS ClientHello server name (SNI) and ALPN,
plain HTTP request lines and Host headers, SSDP, and QUIC detection.
"""

from __future__ import annotations

import ipaddress
import struct
from typing import Any, BinaryIO

LINKTYPE_ETHERNET = 1
LINKTYPE_LINUX_SLL = 113
LINKTYPE_LINUX_SLL2 = 276
LINKTYPE_RAW = 101
PCAP_MAGIC = 0xA1B2C3D4

TCP_FLAGS = [(0x01, "FIN"), (0x02, "SYN"), (0x04, "RST"), (0x08, "PSH"), (0x10, "ACK"), (0x20, "URG")]
IP_PROTOS = {1: "ICMP", 2: "IGMP", 6: "TCP", 17: "UDP", 58: "ICMPv6", 47: "GRE", 50: "ESP"}
DNS_TYPES = {1: "A", 2: "NS", 5: "CNAME", 12: "PTR", 15: "MX", 16: "TXT", 28: "AAAA", 33: "SRV", 65: "HTTPS", 255: "ANY"}


def mac_str(b: bytes) -> str:
    return ":".join(f"{x:02x}" for x in b)


# -- pcap files ---------------------------------------------------------------------------
def pcap_header(linktype: int = LINKTYPE_ETHERNET, snaplen: int = 65535) -> bytes:
    return struct.pack("<IHHiIII", PCAP_MAGIC, 2, 4, 0, 0, snaplen, linktype)


def pcap_record(ts: float, data: bytes, orig_len: int | None = None) -> bytes:
    sec = int(ts)
    return struct.pack("<IIII", sec, int((ts - sec) * 1e6), len(data), orig_len or len(data)) + data


class PcapReader:
    """Incremental reader: feed bytes as they arrive from tcpdump -w -."""

    def __init__(self) -> None:
        self.buf = b""
        self.linktype: int | None = None
        self.endian = "<"
        self.nano = False

    def feed(self, chunk: bytes) -> list[tuple[float, bytes, int]]:
        self.buf += chunk
        out = []
        if self.linktype is None:
            if len(self.buf) < 24:
                return out
            magic = self.buf[:4]
            if magic in (b"\xd4\xc3\xb2\xa1", b"\x4d\x3c\xb2\xa1"):
                self.endian = "<"
            elif magic in (b"\xa1\xb2\xc3\xd4", b"\xa1\xb2\x3c\x4d"):
                self.endian = ">"
            else:
                raise ValueError("Not a pcap stream")
            self.nano = magic in (b"\x4d\x3c\xb2\xa1", b"\xa1\xb2\x3c\x4d")
            self.linktype = struct.unpack(self.endian + "I", self.buf[20:24])[0]
            self.buf = self.buf[24:]
        while len(self.buf) >= 16:
            sec, frac, incl, orig = struct.unpack(self.endian + "IIII", self.buf[:16])
            if len(self.buf) < 16 + incl:
                break
            data = self.buf[16:16 + incl]
            self.buf = self.buf[16 + incl:]
            out.append((sec + frac / (1e9 if self.nano else 1e6), data, orig))
        return out


def read_pcap(fh: BinaryIO) -> tuple[int, list[tuple[float, bytes, int]]]:
    r = PcapReader()
    pkts = r.feed(fh.read())
    return r.linktype or LINKTYPE_ETHERNET, pkts


# -- decoding -------------------------------------------------------------------------------
def _dns_name(data: bytes, off: int, depth: int = 0) -> tuple[str, int]:
    labels = []
    jumped = False
    end = off
    while off < len(data) and depth < 20:
        ln = data[off]
        if ln == 0:
            off += 1
            break
        if ln & 0xC0 == 0xC0:
            if off + 1 >= len(data):
                break
            ptr = ((ln & 0x3F) << 8) | data[off + 1]
            if not jumped:
                end = off + 2
            jumped = True
            off = ptr
            depth += 1
            continue
        labels.append(data[off + 1:off + 1 + ln].decode("ascii", "replace"))
        off += 1 + ln
    return ".".join(labels), (end if jumped else off)


def decode_dns(p: bytes) -> dict[str, Any] | None:
    if len(p) < 12:
        return None
    tid, flags, qd, an, _ns, _ar = struct.unpack("!HHHHHH", p[:12])
    off = 12
    qs = []
    try:
        for _ in range(min(qd, 8)):
            name, off = _dns_name(p, off)
            qtype, _qc = struct.unpack("!HH", p[off:off + 4])
            off += 4
            qs.append({"name": name, "type": DNS_TYPES.get(qtype, str(qtype))})
        answers = []
        for _ in range(min(an, 16)):
            name, off = _dns_name(p, off)
            rtype, _rc, ttl, rdlen = struct.unpack("!HHIH", p[off:off + 10])
            off += 10
            rdata = p[off:off + rdlen]
            off += rdlen
            if rtype == 1 and rdlen == 4:
                val = str(ipaddress.IPv4Address(rdata))
            elif rtype == 28 and rdlen == 16:
                val = str(ipaddress.IPv6Address(rdata))
            elif rtype == 5:
                val = _dns_name(p, off - rdlen)[0]
            else:
                val = f"{rdlen} bytes"
            answers.append({"name": name, "type": DNS_TYPES.get(rtype, str(rtype)), "ttl": ttl, "value": val})
    except (struct.error, IndexError):
        answers = []
    return {"id": tid, "response": bool(flags & 0x8000), "rcode": flags & 0xF, "questions": qs, "answers": answers}


def decode_tls_hello(p: bytes) -> dict[str, Any] | None:
    """TLS ClientHello -> server name (SNI) and ALPN. The name is sent before encryption starts."""
    try:
        if len(p) < 6 or p[0] != 0x16 or p[5] != 0x01:
            return None
        ver = struct.unpack("!H", p[1:3])[0]
        off = 5 + 4 + 2 + 32           # record hdr, handshake hdr, version, random
        sid = p[off]
        off += 1 + sid
        cs = struct.unpack("!H", p[off:off + 2])[0]
        off += 2 + cs
        comp = p[off]
        off += 1 + comp
        ext_len = struct.unpack("!H", p[off:off + 2])[0]
        off += 2
        end = min(len(p), off + ext_len)
        sni = None
        alpn = []
        while off + 4 <= end:
            et, el = struct.unpack("!HH", p[off:off + 4])
            ed = p[off + 4:off + 4 + el]
            if et == 0 and len(ed) > 5:
                n = struct.unpack("!H", ed[3:5])[0]
                sni = ed[5:5 + n].decode("ascii", "replace")
            elif et == 16 and len(ed) > 2:
                i = 2
                while i < len(ed):
                    ln = ed[i]
                    alpn.append(ed[i + 1:i + 1 + ln].decode("ascii", "replace"))
                    i += 1 + ln
            off += 4 + el
        return {"sni": sni, "alpn": alpn, "version": {0x0301: "TLS 1.0", 0x0303: "TLS 1.2+"}.get(ver, hex(ver))}
    except (IndexError, struct.error):
        return None


HTTP_METHODS = (b"GET ", b"POST ", b"PUT ", b"HEAD ", b"DELETE ", b"OPTIONS ", b"PATCH ")


def decode_http(p: bytes) -> dict[str, Any] | None:
    if p.startswith(HTTP_METHODS) or p.startswith(b"HTTP/1."):
        head = p.split(b"\r\n\r\n", 1)[0].decode("latin-1", "replace").split("\r\n")
        hdrs = {}
        for line in head[1:20]:
            if ":" in line:
                k, v = line.split(":", 1)
                hdrs[k.strip().lower()] = v.strip()
        return {"line": head[0][:200], "host": hdrs.get("host"), "user_agent": hdrs.get("user-agent"),
                "content_type": hdrs.get("content-type"), "length": hdrs.get("content-length"), "response": head[0].startswith("HTTP/")}
    return None


def decode(linktype: int, data: bytes) -> dict[str, Any]:
    """Return a flat summary plus a 'layers' tree for the detail view."""
    pk: dict[str, Any] = {"len": len(data), "layers": [], "proto": "Other", "info": ""}
    off = 0
    etype = None
    if linktype == LINKTYPE_ETHERNET and len(data) >= 14:
        pk["eth_dst"], pk["eth_src"] = mac_str(data[0:6]), mac_str(data[6:12])
        etype = struct.unpack("!H", data[12:14])[0]
        off = 14
        if etype == 0x8100 and len(data) >= 18:      # VLAN
            etype = struct.unpack("!H", data[16:18])[0]
            off = 18
        pk["layers"].append({"name": "Ethernet II", "fields": [["Destination", pk["eth_dst"]], ["Source", pk["eth_src"]],
                                                               ["Type", f"0x{etype:04x}"]]})
    elif linktype == LINKTYPE_LINUX_SLL and len(data) >= 16:
        alen = struct.unpack("!H", data[4:6])[0]
        pk["eth_src"] = mac_str(data[6:6 + min(alen, 6)])
        etype = struct.unpack("!H", data[14:16])[0]
        off = 16
        pk["layers"].append({"name": "Linux cooked capture", "fields": [["Source", pk["eth_src"]], ["Type", f"0x{etype:04x}"]]})
    elif linktype == LINKTYPE_LINUX_SLL2 and len(data) >= 20:
        etype = struct.unpack("!H", data[0:2])[0]
        pk["eth_src"] = mac_str(data[12:18])
        off = 20
        pk["layers"].append({"name": "Linux cooked capture v2", "fields": [["Source", pk["eth_src"]], ["Type", f"0x{etype:04x}"]]})
    elif linktype == LINKTYPE_RAW:
        etype = 0x0800 if data and data[0] >> 4 == 4 else 0x86DD
    p = data[off:]
    if etype == 0x0806 and len(p) >= 28:
        op = struct.unpack("!H", p[6:8])[0]
        spa, tpa = str(ipaddress.IPv4Address(p[14:18])), str(ipaddress.IPv4Address(p[24:28]))
        pk.update(proto="ARP", src=spa, dst=tpa, info=f"Who has {tpa}? Tell {spa}" if op == 1 else f"{spa} is at {mac_str(p[8:14])}")
        pk["layers"].append({"name": "Address Resolution Protocol", "fields": [["Operation", "request" if op == 1 else "reply"],
                                                                              ["Sender IP", spa], ["Target IP", tpa]]})
        return pk
    l4 = None
    if etype == 0x0800 and len(p) >= 20:
        ihl = (p[0] & 0x0F) * 4
        total, ident, ttl, proto = struct.unpack("!H", p[2:4])[0], struct.unpack("!H", p[4:6])[0], p[8], p[9]
        src, dst = str(ipaddress.IPv4Address(p[12:16])), str(ipaddress.IPv4Address(p[16:20]))
        pk.update(src=src, dst=dst, ip_proto=proto, ttl=ttl)
        pk["layers"].append({"name": "Internet Protocol Version 4", "fields": [["Source address", src], ["Destination address", dst],
                             ["Protocol", f"{IP_PROTOS.get(proto, proto)} ({proto})"], ["Time to live", ttl],
                             ["Total length", total], ["Identification", f"0x{ident:04x}"]]})
        l4 = p[ihl:]
    elif etype == 0x86DD and len(p) >= 40:
        proto, hop = p[6], p[7]
        src, dst = str(ipaddress.IPv6Address(p[8:24])), str(ipaddress.IPv6Address(p[24:40]))
        pk.update(src=src, dst=dst, ip_proto=proto, ttl=hop)
        pk["layers"].append({"name": "Internet Protocol Version 6", "fields": [["Source address", src], ["Destination address", dst],
                             ["Next header", f"{IP_PROTOS.get(proto, proto)} ({proto})"], ["Hop limit", hop]]})
        l4 = p[40:]
    if l4 is None:
        pk["info"] = f"Ethernet type 0x{etype or 0:04x}"
        return pk
    proto = pk["ip_proto"]
    payload = b""
    if proto == 6 and len(l4) >= 20:
        sport, dport, seq, ack, offf, flags, win = struct.unpack("!HHIIBBH", l4[:16])
        hl = (offf >> 4) * 4
        payload = l4[hl:]
        fl = [n for b, n in TCP_FLAGS if flags & b]
        pk.update(proto="TCP", sport=sport, dport=dport, flags=fl, payload_len=len(payload))
        pk["info"] = f"{sport} → {dport} [{', '.join(fl)}] Seq={seq} Len={len(payload)}"
        pk["layers"].append({"name": "Transmission Control Protocol", "fields": [["Source port", sport], ["Destination port", dport],
                             ["Flags", ", ".join(fl)], ["Sequence number", seq], ["Acknowledgment", ack], ["Window", win],
                             ["Payload", f"{len(payload)} bytes"]]})
    elif proto == 17 and len(l4) >= 8:
        sport, dport, ulen = struct.unpack("!HHH", l4[:6])
        payload = l4[8:]
        pk.update(proto="UDP", sport=sport, dport=dport, payload_len=len(payload))
        pk["info"] = f"{sport} → {dport} Len={len(payload)}"
        pk["layers"].append({"name": "User Datagram Protocol", "fields": [["Source port", sport], ["Destination port", dport],
                                                                         ["Length", ulen]]})
    elif proto in (1, 58) and len(l4) >= 4:
        t, c = l4[0], l4[1]
        names = {0: "Echo reply", 8: "Echo request", 3: "Destination unreachable", 11: "Time exceeded",
                 128: "Echo request", 129: "Echo reply", 135: "Neighbour solicitation", 136: "Neighbour advertisement"}
        pk.update(proto="ICMP" if proto == 1 else "ICMPv6", info=names.get(t, f"Type {t} code {c}"))
        pk["layers"].append({"name": "Internet Control Message Protocol", "fields": [["Type", f"{t} ({names.get(t, '?')})"], ["Code", c]]})
        return pk
    else:
        pk.update(proto=IP_PROTOS.get(proto, f"IP {proto}"))
        return pk
    sport, dport = pk.get("sport"), pk.get("dport")
    ports = {sport, dport}
    if payload and ports & {53, 5353, 5355}:
        d = decode_dns(payload)
        if d:
            q = d["questions"][0] if d["questions"] else {"name": "?", "type": "?"}
            pk["proto"] = "mDNS" if 5353 in ports else "DNS"
            pk["domain"] = q["name"]
            if d["response"]:
                vals = ", ".join(a["value"] for a in d["answers"][:4])
                pk["info"] = f"Answer {q['type']} {q['name']}{' → ' + vals if vals else ''}"
            else:
                pk["info"] = f"Query {q['type']} {q['name']}"
            pk["layers"].append({"name": "Domain Name System", "fields": [["Transaction ID", f"0x{d['id']:04x}"],
                                 ["Kind", "Response" if d["response"] else "Query"]]
                                 + [["Question", f"{x['name']} ({x['type']})"] for x in d["questions"]]
                                 + [["Answer", f"{a['name']} {a['type']} {a['value']} (TTL {a['ttl']})"] for a in d["answers"][:10]]})
            pk["dns"] = d
            return pk
    if payload and pk["proto"] == "TCP":
        t = decode_tls_hello(payload)
        if t:
            pk.update(proto="TLS", domain=t["sni"], info=f"Client Hello (SNI={t['sni'] or '-'})")
            pk["layers"].append({"name": "Transport Layer Security", "fields": [["Handshake", "Client Hello"],
                                 ["Server name (SNI)", t["sni"] or "-"], ["ALPN", ", ".join(t["alpn"]) or "-"],
                                 ["Record version", t["version"]]]})
            return pk
        if payload[:1] in (b"\x16", b"\x17", b"\x15", b"\x14") and payload[1:2] == b"\x03":
            pk["proto"] = "TLS"
            kind = {0x17: "Application Data (encrypted)", 0x16: "Handshake", 0x15: "Alert", 0x14: "Change Cipher Spec"}[payload[0]]
            pk["info"] = kind
            pk["layers"].append({"name": "Transport Layer Security", "fields": [["Content", kind], ["Length", len(payload)]]})
            return pk
        h = decode_http(payload)
        if h:
            pk.update(proto="HTTP", domain=h["host"], info=h["line"], plain=True)
            pk["layers"].append({"name": "Hypertext Transfer Protocol (unencrypted)", "fields":
                                 [["Request" if not h["response"] else "Status", h["line"]], ["Host", h["host"] or "-"],
                                  ["User-Agent", h["user_agent"] or "-"], ["Content-Type", h["content_type"] or "-"],
                                  ["Content-Length", h["length"] or "-"]]})
            return pk
    if pk["proto"] == "UDP":
        if 1900 in ports and payload:
            first = payload.split(b"\r\n", 1)[0].decode("latin-1", "replace")
            pk.update(proto="SSDP", info=first[:120])
            pk["layers"].append({"name": "Simple Service Discovery Protocol", "fields": [["Line", first[:120]]]})
        elif 443 in ports and payload:
            pk.update(proto="QUIC", info=f"{sport} → {dport} encrypted (HTTP/3)")
            pk["layers"].append({"name": "QUIC (HTTP/3)", "fields": [["Payload", f"{len(payload)} bytes, encrypted"]]})
        elif 123 in ports:
            pk.update(proto="NTP", info="Time sync")
        elif ports & {67, 68}:
            pk.update(proto="DHCP", info="Address request / offer")
    if payload and pk["proto"] in ("TCP", "UDP"):
        pk["payload_preview"] = payload[:64]
    return pk


def hexdump(data: bytes, limit: int = 512) -> list[str]:
    out = []
    for i in range(0, min(len(data), limit), 16):
        chunk = data[i:i + 16]
        hx = " ".join(f"{b:02x}" for b in chunk)
        asc = "".join(chr(b) if 32 <= b < 127 else "." for b in chunk)
        out.append(f"{i:04x}  {hx:<47}  {asc}")
    return out


# -- building packets (demo mode and tests) ----------------------------------------------------
def _csum(b: bytes) -> int:
    if len(b) % 2:
        b += b"\0"
    s = sum(struct.unpack(f"!{len(b) // 2}H", b))
    s = (s >> 16) + (s & 0xFFFF)
    s += s >> 16
    return ~s & 0xFFFF


def build(src_mac: str, dst_mac: str, src: str, dst: str, proto: str, sport: int, dport: int,
          payload: bytes = b"", flags: int = 0x18, seq: int = 1) -> bytes:
    eth = bytes.fromhex(dst_mac.replace(":", "")) + bytes.fromhex(src_mac.replace(":", "")) + b"\x08\x00"
    if proto == "tcp":
        l4 = struct.pack("!HHIIBBHHH", sport, dport, seq, 1, 0x50, flags, 64240, 0, 0) + payload
        pnum = 6
    else:
        l4 = struct.pack("!HHHH", sport, dport, 8 + len(payload), 0) + payload
        pnum = 17
    ip = struct.pack("!BBHHHBBH4s4s", 0x45, 0, 20 + len(l4), seq & 0xFFFF, 0x4000, 64, pnum, 0,
                     ipaddress.IPv4Address(src).packed, ipaddress.IPv4Address(dst).packed)
    ip = ip[:10] + struct.pack("!H", _csum(ip)) + ip[12:]
    return eth + ip + l4


def tls_client_hello(sni: str) -> bytes:
    name = sni.encode()
    sni_ext = struct.pack("!HHHBH", 0, len(name) + 5, len(name) + 3, 0, len(name)) + name
    alpn = b"\x02h2\x08http/1.1"
    alpn_ext = struct.pack("!HHH", 16, len(alpn) + 2, len(alpn)) + alpn
    exts = sni_ext + alpn_ext
    body = b"\x03\x03" + bytes(32) + b"\x00" + b"\x00\x02\x13\x01" + b"\x01\x00" + struct.pack("!H", len(exts)) + exts
    hs = b"\x01" + struct.pack("!I", len(body))[1:] + body
    return b"\x16\x03\x01" + struct.pack("!H", len(hs)) + hs


def dns_query(name: str, tid: int = 0x1234) -> bytes:
    q = b"".join(bytes([len(x)]) + x.encode() for x in name.split(".")) + b"\0"
    return struct.pack("!HHHHHH", tid, 0x0100, 1, 0, 0, 0) + q + b"\x00\x01\x00\x01"
