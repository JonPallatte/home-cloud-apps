"""Sandboxed file manager for a site's web root."""
from __future__ import annotations

import os
import shutil
import stat
import zipfile

from .hosting import HostingError, chown_tree, site_dir

TEXT_EXT = {".php", ".css", ".js", ".json", ".txt", ".html", ".htm", ".xml", ".md", ".ini", ".htaccess",
            ".svg", ".scss", ".less", ".yml", ".yaml", ".sql", ".csv", ".log", ".twig", ".map", ".env"}
MAX_EDIT = 2 * 1024 * 1024


def root(site):
    return os.path.realpath(site_dir(site["slug"], "html"))


def resolve(site, rel, must_exist=True):
    base = root(site)
    rel = (rel or "/").replace("\\", "/")
    p = os.path.realpath(os.path.join(base, rel.lstrip("/")))
    if p != base and not p.startswith(base + os.sep):
        raise HostingError("Path is outside the site folder")
    if must_exist and not os.path.lexists(p):
        raise HostingError("File or folder not found")
    return p


def relpath(site, p):
    r = os.path.relpath(p, root(site))
    return "/" if r == "." else "/" + r.replace(os.sep, "/")


def listdir(site, rel):
    p = resolve(site, rel)
    if not os.path.isdir(p):
        raise HostingError("Not a folder")
    out = []
    with os.scandir(p) as it:
        for e in it:
            try:
                s = e.stat(follow_symlinks=False)
            except OSError:
                continue
            isdir = stat.S_ISDIR(s.st_mode)
            ext = os.path.splitext(e.name)[1].lower() or (e.name if e.name.startswith(".") else "")
            out.append({"name": e.name, "dir": isdir, "size": 0 if isdir else s.st_size, "mtime": s.st_mtime,
                        "editable": (not isdir) and (ext in TEXT_EXT) and s.st_size <= MAX_EDIT,
                        "perm": oct(s.st_mode & 0o777)[2:]})
    out.sort(key=lambda x: (not x["dir"], x["name"].lower()))
    return {"path": relpath(site, p), "entries": out}


def read(site, rel):
    p = resolve(site, rel)
    if os.path.isdir(p) or os.path.getsize(p) > MAX_EDIT:
        raise HostingError("File is too large to edit in the browser (2 MB limit)")
    with open(p, "rb") as f:
        data = f.read()
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        raise HostingError("Binary file - download it instead")


def write(site, rel, content):
    p = resolve(site, rel, must_exist=False)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + ".hh-tmp"
    with open(tmp, "w", encoding="utf-8", newline="") as f:
        f.write(content)
    if os.path.exists(p):
        shutil.copymode(p, tmp)
    os.replace(tmp, p)
    chown_tree(p) if os.path.isdir(p) else _chown(p)


def _chown(p):
    try:
        if os.geteuid() == 0 and os.environ.get("HH_MOCK") != "1":
            os.lchown(p, 33, 33)
    except OSError:
        pass


def safe_name(name):
    name = os.path.basename((name or "").replace("\\", "/")).strip()
    if name in ("", ".", "..") or "\x00" in name:
        raise HostingError("Invalid name")
    return name


def mkdir(site, rel, name):
    p = os.path.join(resolve(site, rel), safe_name(name))
    resolve(site, relpath(site, p), must_exist=False)
    os.makedirs(p, exist_ok=False)
    _chown(p)


def rename(site, rel, new_name):
    p = resolve(site, rel)
    if p == root(site):
        raise HostingError("Cannot rename the site root")
    dst = os.path.join(os.path.dirname(p), safe_name(new_name))
    if os.path.exists(dst):
        raise HostingError("A file with that name already exists")
    os.rename(p, dst)


def delete(site, rel):
    p = resolve(site, rel)
    if p == root(site):
        raise HostingError("Cannot delete the site root")
    if os.path.isdir(p) and not os.path.islink(p):
        shutil.rmtree(p)
    else:
        os.remove(p)


def save_upload(site, rel_dir, filename, fileobj):
    d = resolve(site, rel_dir)
    if not os.path.isdir(d):
        raise HostingError("Upload target is not a folder")
    dst = os.path.join(d, safe_name(filename))
    with open(dst, "wb") as f:
        shutil.copyfileobj(fileobj, f, 1024 * 1024)
    _chown(dst)
    return relpath(site, dst)


def extract(site, rel):
    p = resolve(site, rel)
    if not zipfile.is_zipfile(p):
        raise HostingError("Only .zip archives can be extracted")
    dest = os.path.dirname(p)
    base = root(site)
    with zipfile.ZipFile(p) as z:
        for m in z.infolist():
            target = os.path.realpath(os.path.join(dest, m.filename))
            if not target.startswith(base + os.sep):
                raise HostingError("Archive contains unsafe paths")
        z.extractall(dest)
    chown_tree(dest)
