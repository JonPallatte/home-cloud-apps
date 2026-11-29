"""Local HTTPS for the direct link.

Face ID sign-in uses passkeys (WebAuthn), which browsers only allow on a
secure https:// address with a real host name. Sentinel therefore runs its own
tiny certificate authority, limited by name constraints so it can only ever
vouch for local addresses, and issues a certificate for e.g.
sentinel.home.arpa. The iPhone trusts it once via a configuration profile, and
the DNS shield answers that name with Home Assistant's IP.

If you already have a real certificate (Let's Encrypt / DuckDNS add-on in
/ssl), point tls_certfile/tls_keyfile at it and use its host name instead.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import ipaddress
import logging
import os
import plistlib
import ssl
import uuid

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

_LOGGER = logging.getLogger(__name__)

PRIVATE_NETS = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10"]


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _write(path: str, data: bytes, private: bool = False) -> None:
    tmp = path + ".tmp"
    with open(tmp, "wb") as fh:
        fh.write(data)
    if private:
        os.chmod(tmp, 0o600)
    os.replace(tmp, path)


class LocalTLS:
    def __init__(self, data_dir: str, hostname: str, ip: str | None,
                 certfile: str | None = None, keyfile: str | None = None) -> None:
        self.dir = os.path.join(data_dir, "tls")
        os.makedirs(self.dir, exist_ok=True)
        self.hostname = hostname.strip().lower().rstrip(".")
        self.ip = ip
        self.external = bool(certfile and keyfile and os.path.exists(certfile) and os.path.exists(keyfile))
        self.certfile = certfile if self.external else os.path.join(self.dir, "server.crt")
        self.keyfile = keyfile if self.external else os.path.join(self.dir, "server.key")
        self.ca_crt = os.path.join(self.dir, "ca.crt")
        self.ca_key = os.path.join(self.dir, "ca.key")

    # -- CA -----------------------------------------------------------------
    def _ca_matches(self) -> bool:
        if not (os.path.exists(self.ca_crt) and os.path.exists(self.ca_key)):
            return False
        cert = x509.load_pem_x509_certificate(open(self.ca_crt, "rb").read())
        if cert.not_valid_after_utc < _now() + dt.timedelta(days=60):
            return False
        try:
            nc = cert.extensions.get_extension_for_class(x509.NameConstraints).value
            names = {n.value for n in nc.permitted_subtrees or [] if isinstance(n, x509.DNSName)}
            nets = [n.value for n in nc.permitted_subtrees or [] if isinstance(n, x509.IPAddress)]
            ip_ok = not self.ip or any(ipaddress.ip_address(self.ip) in net for net in nets)
            return self.hostname in names and ip_ok
        except x509.ExtensionNotFound:
            return False

    def _make_ca(self) -> None:
        key = ec.generate_private_key(ec.SECP256R1())
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, f"Cudy Sentinel local CA ({uuid.uuid4().hex[:6]})"),
                          x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Cudy Sentinel")])
        nets = [ipaddress.ip_network(n) for n in PRIVATE_NETS]
        if self.ip and not any(ipaddress.ip_address(self.ip) in n for n in nets):
            nets.append(ipaddress.ip_network(f"{self.ip}/32"))
        permitted = [x509.DNSName(self.hostname)] + [x509.IPAddress(n) for n in nets]
        cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
                .serial_number(x509.random_serial_number())
                .not_valid_before(_now() - dt.timedelta(minutes=5))
                .not_valid_after(_now() + dt.timedelta(days=3650))
                .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
                .add_extension(x509.KeyUsage(digital_signature=True, key_cert_sign=True, crl_sign=True,
                                             content_commitment=False, key_encipherment=False, data_encipherment=False,
                                             key_agreement=False, encipher_only=False, decipher_only=False), critical=True)
                # The CA can only ever sign for this host name and private IPs - it can't be abused for real sites.
                .add_extension(x509.NameConstraints(permitted_subtrees=permitted, excluded_subtrees=None), critical=True)
                .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
                .sign(key, hashes.SHA256()))
        _write(self.ca_key, key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                              serialization.NoEncryption()), private=True)
        _write(self.ca_crt, cert.public_bytes(serialization.Encoding.PEM))
        for f in ("server.crt", "server.key"):
            p = os.path.join(self.dir, f)
            if os.path.exists(p):
                os.remove(p)
        _LOGGER.info("Created local certificate authority for %s", self.hostname)

    # -- server certificate -----------------------------------------------------
    def _server_ok(self) -> bool:
        if not (os.path.exists(self.certfile) and os.path.exists(self.keyfile)):
            return False
        cert = x509.load_pem_x509_certificate(open(self.certfile, "rb").read())
        if cert.not_valid_after_utc < _now() + dt.timedelta(days=30):
            return False
        san = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
        dns = san.get_values_for_type(x509.DNSName)
        ips = [str(i) for i in san.get_values_for_type(x509.IPAddress)]
        return self.hostname in dns and (not self.ip or self.ip in ips)

    def _make_server(self) -> None:
        ca_key = serialization.load_pem_private_key(open(self.ca_key, "rb").read(), password=None)
        ca = x509.load_pem_x509_certificate(open(self.ca_crt, "rb").read())
        key = ec.generate_private_key(ec.SECP256R1())
        alt: list[x509.GeneralName] = [x509.DNSName(self.hostname)]
        if self.ip:
            alt.append(x509.IPAddress(ipaddress.ip_address(self.ip)))
        cert = (x509.CertificateBuilder()
                .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, self.hostname)]))
                .issuer_name(ca.subject).public_key(key.public_key()).serial_number(x509.random_serial_number())
                .not_valid_before(_now() - dt.timedelta(minutes=5))
                .not_valid_after(_now() + dt.timedelta(days=397))  # Apple's maximum for TLS certificates
                .add_extension(x509.SubjectAlternativeName(alt), critical=False)
                .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
                .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
                .add_extension(x509.KeyUsage(digital_signature=True, key_encipherment=False, content_commitment=False,
                                             data_encipherment=False, key_agreement=False, key_cert_sign=False,
                                             crl_sign=False, encipher_only=False, decipher_only=False), critical=True)
                .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
                .sign(ca_key, hashes.SHA256()))
        _write(self.keyfile, key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                               serialization.NoEncryption()), private=True)
        _write(self.certfile, cert.public_bytes(serialization.Encoding.PEM) + open(self.ca_crt, "rb").read())
        _LOGGER.info("Issued HTTPS certificate for %s (%s)", self.hostname, self.ip)

    def ensure(self) -> None:
        if self.external:
            return
        if not self._ca_matches():
            self._make_ca()
        if not self._server_ok():
            self._make_server()

    def ssl_context(self) -> ssl.SSLContext:
        self.ensure()
        ctx = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(self.certfile, self.keyfile)
        return ctx

    # -- for the iPhone ----------------------------------------------------------
    def ca_der(self) -> bytes:
        cert = x509.load_pem_x509_certificate(open(self.ca_crt, "rb").read())
        return cert.public_bytes(serialization.Encoding.DER)

    def ca_fingerprint(self) -> str | None:
        if self.external or not os.path.exists(self.ca_crt):
            return None
        return hashlib.sha256(self.ca_der()).hexdigest().upper()

    def cert_expires(self) -> float | None:
        try:
            cert = x509.load_pem_x509_certificate(open(self.certfile, "rb").read())
            return cert.not_valid_after_utc.timestamp()
        except (OSError, ValueError):
            return None

    def mobileconfig(self) -> bytes:
        der = self.ca_der()
        ident = "local.cudysentinel.ca." + hashlib.sha256(der).hexdigest()[:12]
        profile = {
            "PayloadType": "Configuration", "PayloadVersion": 1,
            "PayloadIdentifier": ident, "PayloadUUID": str(uuid.uuid5(uuid.NAMESPACE_URL, ident)).upper(),
            "PayloadDisplayName": "Cudy Sentinel (secure local link)",
            "PayloadDescription": f"Lets this device open https://{self.hostname} securely so Face ID sign-in works. "
                                  "The certificate can only be used for that address and private network IPs.",
            "PayloadOrganization": "Cudy Sentinel",
            "PayloadContent": [{
                "PayloadType": "com.apple.security.root", "PayloadVersion": 1,
                "PayloadIdentifier": ident + ".cert",
                "PayloadUUID": str(uuid.uuid5(uuid.NAMESPACE_URL, ident + ".cert")).upper(),
                "PayloadDisplayName": "Cudy Sentinel local CA",
                "PayloadCertificateFileName": "cudy-sentinel-ca.cer",
                "PayloadContent": der,
            }],
        }
        return plistlib.dumps(profile)
