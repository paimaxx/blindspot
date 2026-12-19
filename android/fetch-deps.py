#!/usr/bin/env python3
"""Fetches the Google Play Billing Library and what it depends on, for the Play build (no Gradle here).

    python3 android/fetch-deps.py OUT_DIR com.android.billingclient:billing:8.3.0

Reads each library's Maven POM, follows its compile/runtime dependencies (the newest version asked for wins), downloads
the .aar/.jar from Google's Maven or Maven Central, and unpacks each AAR into OUT_DIR/<name>/ (classes.jar, libs/*.jar,
AndroidManifest.xml, res/). Writes OUT_DIR/deps.txt: one line per library, "kind<TAB>dir-or-jar<TAB>package".
Downloads are cached in OUT_DIR/cache.
"""
import os, re, sys, shutil, zipfile, urllib.request, xml.etree.ElementTree as ET

REPOS = ["https://maven.google.com", "https://repo1.maven.org/maven2"]
NS = {"m": "http://maven.apache.org/POM/4.0.0"}
out = sys.argv[1]; roots = sys.argv[2:]
cache = os.path.join(out, "cache"); os.makedirs(cache, exist_ok=True)

def get(path):
    dst = os.path.join(cache, path.replace("/", "_"))
    if os.path.exists(dst): return dst
    for repo in REPOS:
        try:
            with urllib.request.urlopen(f"{repo}/{path}", timeout=60) as r, open(dst + ".part", "wb") as f: shutil.copyfileobj(r, f)
            os.replace(dst + ".part", dst); return dst
        except Exception: continue
    return None

def vkey(v): return [int(x) if x.isdigit() else x for x in re.split(r"[.\-]", v)]
def clean(v):
    v = (v or "").strip()
    m = re.match(r"^\[([^,\]]+)\]$", v) or re.match(r"^\[([^,]+),", v)   # [1.2.3] or [1.2,2.0)
    return m.group(1).strip() if m else v

def pom(g, a, v):
    p = get(f"{g.replace('.', '/')}/{a}/{v}/{a}-{v}.pom")
    if not p: sys.exit(f"no POM for {g}:{a}:{v}")
    root = ET.parse(p).getroot()
    pack = root.findtext("m:packaging", "jar", NS)
    props = {e.tag.split('}')[1]: (e.text or "") for e in root.findall("m:properties/*", NS)}
    deps = []
    for d in root.findall("m:dependencies/m:dependency", NS):
        scope = d.findtext("m:scope", "compile", NS)
        if scope not in ("compile", "runtime") or d.findtext("m:optional", "false", NS) == "true": continue
        ver = d.findtext("m:version", "", NS)
        ver = re.sub(r"\$\{([^}]+)\}", lambda m: props.get(m.group(1), m.group(0)), ver)
        deps.append((d.findtext("m:groupId", "", NS), d.findtext("m:artifactId", "", NS), clean(ver)))
    return pack, deps

want = {}                                   # g:a -> newest version asked for
queue = [tuple(r.split(":")) for r in roots]
while queue:
    g, a, v = queue.pop(0)
    k = f"{g}:{a}"
    if not v or (k in want and vkey(want[k]) >= vkey(v)): continue
    want[k] = v
    queue += pom(g, a, v)[1]

lines = []
for k, v in sorted(want.items()):
    g, a = k.split(":")
    pack, _ = pom(g, a, v)
    ext = "aar" if pack == "aar" else "jar"
    f = get(f"{g.replace('.', '/')}/{a}/{v}/{a}-{v}.{ext}")
    if not f and ext == "jar": f = get(f"{g.replace('.', '/')}/{a}/{v}/{a}-{v}.aar"); ext = "aar" if f else ext
    if not f: sys.exit(f"no file for {k}:{v}")
    name = f"{g}.{a}-{v}"
    if ext == "jar":
        jar = os.path.join(out, name + ".jar"); shutil.copy(f, jar); lines.append(f"jar\t{jar}\t-"); continue
    d = os.path.join(out, name); shutil.rmtree(d, ignore_errors=True)
    with zipfile.ZipFile(f) as z:
        for n in z.namelist():                # unpack only the parts a build needs, never outside d
            if n.startswith(("/", "..")) or ".." in n.split("/"): continue
            if n in ("classes.jar", "AndroidManifest.xml") or n.startswith(("libs/", "res/")): z.extract(n, d)
    pkg = "-"
    mf = os.path.join(d, "AndroidManifest.xml")
    if os.path.exists(mf): pkg = ET.parse(mf).getroot().get("package") or "-"
    lines.append(f"aar\t{d}\t{pkg}")
    print(f"  {k}:{v} ({ext})")
open(os.path.join(out, "deps.txt"), "w").write("\n".join(lines) + "\n")
