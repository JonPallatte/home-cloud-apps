"""Container engine wrapper.

All Docker access goes through `Engine`, so the rest of the app never touches
the Docker SDK directly. `MockEngine` simulates containers for UI/dev testing
(HH_MOCK=1) on machines without a Docker socket.
"""
from __future__ import annotations

import logging
import os
import socket
import threading
import time

log = logging.getLogger("homehost.engine")

LABEL = "homehost.managed"


class EngineError(Exception):
    pass


class Engine:
    def __init__(self):
        import docker  # imported lazily so mock mode needs no socket

        self.docker = docker
        self._self = None
        # Home Assistant's Supervisor mounts the host socket at /run/docker.sock - and only when the
        # add-on was *started* with Protection mode off.
        candidates = []
        if os.environ.get("DOCKER_HOST"):
            candidates.append(os.environ["DOCKER_HOST"])
        for p in ("/run/docker.sock", "/var/run/docker.sock"):
            if os.path.exists(p):
                candidates.append("unix://" + p)
        errors = []
        for url in dict.fromkeys(candidates):
            try:
                client = docker.DockerClient(base_url=url, timeout=300)
                client.ping()
                self.client = client
                log.info("connected to Docker at %s", url)
                return
            except Exception as e:  # pragma: no cover - depends on host
                errors.append(f"{url}: {e}")
        if not candidates:
            raise EngineError(
                "The Docker socket is not mounted into this add-on, so Home Assistant is still treating it as "
                "protected. Open Settings → Add-ons → HomeHost → Info, switch Protection mode OFF, then press "
                "Restart (not just reload the page). If Protection mode already shows OFF, toggle it on and off "
                "again and restart, because the socket is only added when the add-on container starts."
            )
        raise EngineError("The Docker socket is present but not usable: " + " | ".join(errors))

    # ---------- self discovery ----------
    def self_container(self):
        """The add-on's own container (used to find host paths and join networks)."""
        if self._self is not None:
            return self._self
        host = socket.gethostname()
        try:
            c = self.client.containers.get(host)
        except Exception:
            c = None
            for cand in self.client.containers.list():
                if cand.attrs.get("Config", {}).get("Hostname") == host:
                    c = cand
                    break
        self._self = c
        return c

    def host_path_for(self, container_path: str) -> str:
        """Translate a path inside this container (e.g. /data/sites/x) to the host path."""
        override = os.environ.get("HH_HOST_DATA")
        data = os.environ.get("HH_DATA", "/data")
        if override:
            return container_path.replace(data, override, 1)
        me = self.self_container()
        if me is None:
            return container_path
        best = None
        for m in me.attrs.get("Mounts", []):
            dest = m.get("Destination", "")
            if container_path == dest or container_path.startswith(dest.rstrip("/") + "/"):
                if best is None or len(dest) > len(best["Destination"]):
                    best = m
        if not best:
            return container_path
        return best["Source"] + container_path[len(best["Destination"]):]

    def self_name(self) -> str:
        me = self.self_container()
        return me.name if me else socket.gethostname()

    # ---------- images ----------
    def pull(self, image: str):
        repo, _, tag = image.rpartition(":")
        if not repo or "/" in tag:
            repo, tag = image, "latest"
        try:
            self.client.images.get(image)
            return
        except self.docker.errors.ImageNotFound:
            pass
        log.info("pulling %s", image)
        self.client.images.pull(repo, tag=tag)

    # ---------- networks ----------
    def ensure_network(self, name: str):
        try:
            return self.client.networks.get(name)
        except self.docker.errors.NotFound:
            return self.client.networks.create(name, driver="bridge", labels={LABEL: "1"})

    def remove_network(self, name: str):
        try:
            self.client.networks.get(name).remove()
        except Exception:
            pass

    def connect(self, network: str, container: str, aliases=None):
        net = self.ensure_network(network)
        try:
            net.reload()
            names = [c.name for c in net.containers]
            if container in names:
                return
            net.connect(container, aliases=aliases or None)
        except self.docker.errors.APIError as e:
            if "already exists" not in str(e):
                raise

    def disconnect(self, network: str, container: str):
        try:
            self.client.networks.get(network).disconnect(container, force=True)
        except Exception:
            pass

    # ---------- containers ----------
    def _get(self, name):
        try:
            return self.client.containers.get(name)
        except self.docker.errors.NotFound:
            return None

    def exists(self, name) -> bool:
        return self._get(name) is not None

    def run(self, name, image, *, env=None, volumes=None, network=None, aliases=None,
            ports=None, mem_mb=None, cpus=None, command=None, labels=None,
            cap_add=None, user=None, hostname=None, extra_networks=None):
        """(Re)create a long-running container."""
        self.remove(name)
        self.pull(image)
        lab = {LABEL: "1"}
        lab.update(labels or {})
        kwargs = dict(
            name=name, image=image, detach=True, environment=env or {}, labels=lab,
            restart_policy={"Name": "unless-stopped"}, command=command,
            volumes={src: {"bind": dst, "mode": mode} for src, dst, mode in (volumes or [])},
            ports=ports or {}, cap_add=cap_add, user=user, hostname=hostname,
            log_config={"type": "json-file", "config": {"max-size": "10m", "max-file": "3"}},
        )
        if network:
            kwargs["network"] = network
        if mem_mb:
            kwargs["mem_limit"] = f"{int(mem_mb)}m"
        if cpus:
            kwargs["nano_cpus"] = int(float(cpus) * 1e9)
        c = self.client.containers.create(**{k: v for k, v in kwargs.items() if v is not None})
        if network and aliases:
            net = self.client.networks.get(network)
            net.disconnect(c, force=True)
            net.connect(c, aliases=aliases)
        for n, al in (extra_networks or []):
            self.ensure_network(n).connect(c, aliases=al or None)
        c.start()
        return c

    def remove(self, name):
        c = self._get(name)
        if c:
            try:
                c.remove(force=True, v=False)
            except Exception as e:
                log.warning("remove %s: %s", name, e)

    def start(self, name):
        c = self._get(name)
        if c:
            c.start()

    def stop(self, name):
        c = self._get(name)
        if c:
            c.stop(timeout=20)

    def restart(self, name):
        c = self._get(name)
        if c:
            c.restart(timeout=20)

    def status(self, name) -> str:
        c = self._get(name)
        if not c:
            return "missing"
        return c.status  # running, exited, restarting, created, paused

    def label(self, name, key):
        c = self._get(name)
        return (c.labels or {}).get(key) if c else None

    def exec(self, name, cmd, user=None, timeout=600):
        c = self._get(name)
        if not c:
            raise EngineError(f"container {name} not found")
        if isinstance(cmd, str):
            cmd = ["sh", "-c", cmd]
        res = c.exec_run(cmd, user=user or "", demux=False)
        out = (res.output or b"").decode("utf-8", "replace")
        return res.exit_code, out

    def run_once(self, image, command, *, env=None, volumes=None, network=None, user=None):
        """Run a throwaway container and return (exit_code, output)."""
        self.pull(image)
        c = self.client.containers.create(
            image=image, command=command, environment=env or {}, user=user,
            volumes={src: {"bind": dst, "mode": mode} for src, dst, mode in (volumes or [])},
            network=network, labels={LABEL: "1"},
        )
        try:
            c.start()
            r = c.wait(timeout=900)
            out = c.logs(stdout=True, stderr=True).decode("utf-8", "replace")
            return r.get("StatusCode", 1), out
        finally:
            try:
                c.remove(force=True)
            except Exception:
                pass

    def logs(self, name, tail=200) -> str:
        c = self._get(name)
        if not c:
            return "(container not found)"
        return c.logs(tail=tail, timestamps=True).decode("utf-8", "replace")

    def stats(self, name) -> dict:
        c = self._get(name)
        if not c or c.status != "running":
            return {"cpu": 0, "mem_mb": 0, "mem_limit_mb": 0}
        s = c.stats(stream=False)
        try:
            cpu_delta = s["cpu_stats"]["cpu_usage"]["total_usage"] - s["precpu_stats"]["cpu_usage"]["total_usage"]
            sys_delta = s["cpu_stats"].get("system_cpu_usage", 0) - s["precpu_stats"].get("system_cpu_usage", 0)
            ncpu = s["cpu_stats"].get("online_cpus") or 1
            cpu = (cpu_delta / sys_delta) * ncpu * 100 if sys_delta > 0 else 0
        except Exception:
            cpu = 0
        mem = s.get("memory_stats", {})
        usage = mem.get("usage", 0) - mem.get("stats", {}).get("inactive_file", 0)
        return {"cpu": round(cpu, 1), "mem_mb": round(usage / 1048576, 1),
                "mem_limit_mb": round(mem.get("limit", 0) / 1048576, 1)}

    def list_managed(self):
        return [{"name": c.name, "status": c.status, "image": (c.image.tags or ["?"])[0]}
                for c in self.client.containers.list(all=True, filters={"label": LABEL})]


class MockEngine:
    """In-memory stand-in for Docker so the panel can be developed and demoed anywhere."""

    def __init__(self):
        self.containers = {}
        self.networks = {}
        self.lock = threading.Lock()

    def self_container(self):
        return None

    def host_path_for(self, p):
        return p

    def self_name(self):
        return "homehost-panel"

    def pull(self, image):
        time.sleep(0.05)

    def ensure_network(self, name):
        self.networks.setdefault(name, set())

    def remove_network(self, name):
        self.networks.pop(name, None)

    def connect(self, network, container, aliases=None):
        self.ensure_network(network)
        self.networks[network].add(container)

    def disconnect(self, network, container):
        self.networks.get(network, set()).discard(container)

    def exists(self, name):
        return name in self.containers

    def run(self, name, image, **kw):
        with self.lock:
            self.containers[name] = {"image": image, "status": "running", "kw": kw}
        if kw.get("network"):
            self.connect(kw["network"], name)
        if image.startswith("wordpress"):
            _mock_wp_files(kw.get("volumes") or [])

    def label(self, name, key):
        return (self.containers.get(name, {}).get("kw", {}).get("labels") or {}).get(key)

    def remove(self, name):
        self.containers.pop(name, None)

    def start(self, name):
        if name in self.containers:
            self.containers[name]["status"] = "running"

    def stop(self, name):
        if name in self.containers:
            self.containers[name]["status"] = "exited"

    def restart(self, name):
        self.start(name)

    def status(self, name):
        return self.containers.get(name, {}).get("status", "missing")

    def exec(self, name, cmd, user=None, timeout=600):
        if name not in self.containers:
            raise EngineError(f"container {name} not found")
        text = cmd if isinstance(cmd, str) else " ".join(cmd)
        if "mariadb-dump" in text and "/dump/" in text:
            target = text.split(">")[-1].strip().strip("'\"")
            # write a fake dump into the host-mapped dump folder
            for src, dst, _ in self.containers[name]["kw"].get("volumes", []):
                if target.startswith(dst):
                    path = src + target[len(dst):]
                    os.makedirs(os.path.dirname(path), exist_ok=True)
                    with open(path, "w") as f:
                        f.write("-- mock dump\nCREATE DATABASE IF NOT EXISTS wordpress;\n")
        if "email list" in text:
            return 0, ""
        if "dkim" in text and "cat" in text:
            return 0, 'mail._domainkey IN TXT ( "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAmock" )'
        return 0, "ok"

    def run_once(self, image, command, **kw):
        time.sleep(0.1)
        return 0, "Success: mock wp-cli " + " ".join(command if isinstance(command, list) else [command])

    def logs(self, name, tail=200):
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        return "\n".join(f"{now} [mock] {name} line {i}" for i in range(1, 15))

    def stats(self, name):
        import random
        if self.status(name) != "running":
            return {"cpu": 0, "mem_mb": 0, "mem_limit_mb": 0}
        return {"cpu": round(random.uniform(0.2, 6), 1), "mem_mb": round(random.uniform(60, 240), 1),
                "mem_limit_mb": 512}

    def list_managed(self):
        return [{"name": n, "status": c["status"], "image": c["image"]} for n, c in self.containers.items()]


def _mock_wp_files(volumes):
    """Emulate the WordPress image copying its core files into /var/www/html."""
    for src, dst, _ in volumes:
        if dst == "/var/www/html":
            for d in ("wp-content/themes/twentytwentyfive", "wp-content/plugins", "wp-content/uploads",
                      "wp-admin", "wp-includes"):
                os.makedirs(os.path.join(src, d), exist_ok=True)
            for fn, body in (("wp-config.php", "<?php\n// mock wp-config\ndefine('DB_NAME', getenv('WORDPRESS_DB_NAME'));\n"),
                             ("index.php", "<?php\n// Silence is golden.\n"),
                             (".htaccess", "# BEGIN WordPress\n# END WordPress\n"),
                             ("wp-content/themes/twentytwentyfive/style.css", "/* Theme Name: Twenty Twenty-Five */\n")):
                p = os.path.join(src, fn)
                if not os.path.exists(p):
                    with open(p, "w") as f:
                        f.write(body)


_engine = None


def get_engine():
    """Return the engine, retrying the Docker connection if an earlier attempt failed."""
    global _engine
    if _engine is None:
        _engine = MockEngine() if os.environ.get("HH_MOCK") == "1" else Engine()
    return _engine


def socket_diagnostics():
    out = {}
    for p in ("/run/docker.sock", "/var/run/docker.sock"):
        out[p] = "present" if os.path.exists(p) else "missing"
    out["DOCKER_HOST"] = os.environ.get("DOCKER_HOST", "")
    return out
