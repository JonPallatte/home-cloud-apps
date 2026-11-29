"""Build the in-app User guide (static/guide.html + static/guide/*.webp) from README.md and docs/*.png.

Run from the repo root after changing the README or screenshots:
    python3 tools/build_guide.py   (reads cudy_sentinel/README.md and images/cudy-sentinel/*.png)
"""

import os
import re
import sys

import markdown
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIC = os.path.join(ROOT, "cudy_sentinel", "app", "static")
OUT_IMG = os.path.join(STATIC, "guide")
os.makedirs(OUT_IMG, exist_ok=True)

readme = open(os.path.join(ROOT, "cudy_sentinel", "README.md"), encoding="utf-8").read()
RAW = "https://raw.githubusercontent.com/JonPallatte/home-cloud-apps/main/"
readme = readme.replace(RAW + "images/cudy-sentinel/", "docs/").replace(RAW + "cudy_sentinel/logo.png", "cudy_sentinel/logo.png")
version = re.search(r'^version: "([^"]+)"', open(os.path.join(ROOT, "cudy_sentinel", "config.yaml")).read(), re.M).group(1)

# screenshots -> small webp copies served by the add-on
used = set(re.findall(r"docs/([\w-]+)\.png", readme))
for name in sorted(used):
    src = os.path.join(ROOT, "images", "cudy-sentinel", name + ".png")
    if not os.path.exists(src):
        sys.exit(f"missing screenshot {src}")
    im = Image.open(src).convert("RGB")
    im = im.resize((360, int(360 * im.height / im.width)))
    im.save(os.path.join(OUT_IMG, name + ".webp"), "WEBP", quality=78)
for fn in os.listdir(OUT_IMG):
    if fn.endswith(".webp") and fn[:-5] not in used:
        os.remove(os.path.join(OUT_IMG, fn))

md = readme
md = re.sub(r'<p align="center"><img src="cudy_sentinel/logo.png"[^>]*></p>\s*', "", md)
md = md.replace("docs/", "guide/").replace(".png", ".webp")
md = re.sub(r"> Current version: \*\*[^*]+\*\*", f"> Current version: **{version}**", md)
md = re.sub(r"\[([^\]]+)\]\((?:DOCS\.md|CHANGELOG\.md|\.\./CONTRIBUTING\.md|https://github\.com/JonPallatte/home-cloud-apps/issues[^)]*)\)", r"\1", md)
body = markdown.markdown(md, extensions=["tables", "toc", "sane_lists"])


def _gallery(m):
    table = m.group(0)
    if "<img" not in table:
        return table
    heads = re.findall(r"<th[^>]*>(.*?)</th>", table, re.S)
    imgs = re.findall(r"<img[^>]*>", table)
    figs = "".join(f"<figure>{img}<figcaption>{heads[i] if i < len(heads) else ''}</figcaption></figure>" for i, img in enumerate(imgs))
    return f'<div class="gallery">{figs}</div>'


body = re.sub(r"<table>.*?</table>", _gallery, body, flags=re.S)
body = body.replace("<img ", '<img loading="lazy" ')
body = re.sub(r'<h1 align="center">', "<h1>", body)

html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Cudy Sentinel - User guide</title>
<style>
:root {{ color-scheme: light dark; --bg:#f2f2f7; --card:#fff; --label:#000; --label2:rgba(60,60,67,.6); --sep:rgba(60,60,67,.18); --blue:#0a84ff; }}
@media (prefers-color-scheme: dark) {{ :root {{ --bg:#000; --card:#1c1c1e; --label:#fff; --label2:rgba(235,235,245,.6); --sep:rgba(84,84,88,.5); }} }}
* {{ box-sizing: border-box; }}
body {{ margin:0; background:var(--bg); color:var(--label); font:16px/1.5 -apple-system, system-ui, sans-serif; -webkit-text-size-adjust:100%; }}
header {{ position:sticky; top:0; z-index:2; display:flex; align-items:center; gap:12px; padding:calc(env(safe-area-inset-top) + 10px) 16px 10px;
  background:color-mix(in srgb, var(--bg) 82%, transparent); backdrop-filter:blur(20px); -webkit-backdrop-filter:blur(20px); border-bottom:.5px solid var(--sep); }}
header a {{ color:var(--blue); text-decoration:none; font-size:17px; }} header b {{ flex:1; text-align:center; margin-right:56px; }}
main {{ max-width:860px; margin:0 auto; padding:8px 16px 60px; }}
h1 {{ font-size:34px; margin:18px 0 4px; text-align:center; }} h2 {{ font-size:24px; margin:34px 0 10px; }} h3 {{ font-size:19px; margin:26px 0 6px; }}
p, li {{ color:var(--label); }} a {{ color:var(--blue); }}
blockquote {{ margin:12px 0; padding:10px 14px; background:var(--card); border-radius:12px; color:var(--label2); }}
blockquote p {{ margin:0; color:var(--label2); }}
table {{ width:100%; border-collapse:collapse; background:var(--card); border-radius:12px; overflow:hidden; font-size:14px; display:block; overflow-x:auto; }}
th, td {{ padding:9px 10px; border-bottom:.5px solid var(--sep); text-align:left; vertical-align:top; }}
th {{ color:var(--label2); font-weight:600; font-size:12px; text-transform:uppercase; }}
.gallery {{ display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:14px; margin:12px 0 22px; }}
@media (min-width: 640px) {{ .gallery {{ grid-template-columns:repeat(4, minmax(0, 1fr)); }} }}
.gallery figure {{ margin:0; text-align:center; }}
.gallery img {{ width:100%; border-radius:18px; display:block; box-shadow:0 4px 18px rgba(0,0,0,.18); }}
.gallery figcaption {{ font-size:13px; color:var(--label2); margin-top:6px; font-weight:600; }}
td img {{ width:100%; min-width:120px; max-width:200px; border-radius:16px; display:block; }}
p > img {{ width:31%; max-width:200px; border-radius:18px; margin:4px 1%; }}
p:has(> img) {{ text-align:center; }}
code {{ font:13px ui-monospace, Menlo, monospace; background:var(--card); padding:2px 5px; border-radius:5px; }}
hr {{ border:0; border-top:.5px solid var(--sep); margin:20px 0; }}
.toc ul, main > ul:first-of-type {{ padding-left:20px; }}
</style></head><body>
<header><a href="./" onclick="if (history.length > 1) {{ history.back(); return false; }}">‹ Back</a><b>User guide</b></header>
<main>
{body}
<p style="color:var(--label2);font-size:13px;text-align:center;margin-top:40px">Cudy Sentinel {version}</p>
</main></body></html>
"""
open(os.path.join(STATIC, "guide.html"), "w", encoding="utf-8").write(html)
size = sum(os.path.getsize(os.path.join(OUT_IMG, f)) for f in os.listdir(OUT_IMG))
print(f"guide.html written with {len(used)} screenshots ({size // 1024} KB)")
