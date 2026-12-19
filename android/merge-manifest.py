#!/usr/bin/env python3
"""Adds the libraries' manifest entries (permissions, <queries>, activities, meta-data) to the app's manifest, as
Gradle's manifest merger would, for the Play build.   python3 android/merge-manifest.py APP.xml OUT.xml APP_ID LIB.xml...
"""
import sys, xml.etree.ElementTree as ET
A = "{http://schemas.android.com/apk/res/android}"
ET.register_namespace("android", A[1:-1])
app_xml, out, app_id, libs = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
tree = ET.parse(app_xml); root = tree.getroot(); appl = root.find("application")
def key(e): return (e.tag, e.get(A + "name"))
have = {key(e) for e in root} | {key(e) for e in appl}
for lib in libs:
    lr = ET.fromstring(open(lib).read().replace("${applicationId}", app_id))
    for e in lr:
        if e.tag in ("uses-permission", "queries", "uses-feature") and (e.tag == "queries" or key(e) not in have):
            if e.tag == "queries" and root.find("queries") is not None:
                root.find("queries").extend(list(e))
            else:
                root.insert(list(root).index(appl), e)
            have.add(key(e))
    la = lr.find("application")
    if la is not None:
        for e in la:
            if key(e) not in have: appl.append(e); have.add(key(e))
tree.write(out, encoding="utf-8", xml_declaration=True)
