#!/usr/bin/env python3
"""CC0 3D modelleri (Kenney, KayKit) jam-ready-assets aynasından indirir ve web/public/varlik altına koyar.
Kullanım: python3 dev/varlik_indir.py   (liste: dev/varliklar.txt, her satır: <hedef-ad> <depo-yolu>)
Her paketin License.txt dosyası da indirilir."""
import json, os, struct, sys, urllib.error, urllib.parse, urllib.request
KOK = "https://media.githubusercontent.com/media/series-ai/jam-ready-assets/main/"
BURADA = os.path.dirname(os.path.abspath(__file__))
HEDEF = os.path.join(BURADA, "..", "web", "public", "varlik")

def indir(yol, hedef):
    if os.path.exists(hedef): return open(hedef, "rb").read()
    os.makedirs(os.path.dirname(hedef), exist_ok=True)
    try:
        with urllib.request.urlopen(KOK + urllib.parse.quote(yol)) as r: veri = r.read()
    except urllib.error.HTTPError:  # LFS dışındaki küçük metin dosyaları
        with urllib.request.urlopen(KOK.replace("media.githubusercontent.com/media", "raw.githubusercontent.com") + urllib.parse.quote(yol)) as r: veri = r.read()
    open(hedef, "wb").write(veri)
    return veri

def gltf_json(veri):
    if veri[:4] == b"glTF":
        l = struct.unpack("<I", veri[12:16])[0]
        return json.loads(veri[20:20 + l])
    return json.loads(veri)

lisanslar = set()
for satir in open(os.path.join(BURADA, "varliklar.txt"), encoding="utf-8"):
    satir = satir.strip()
    if not satir or satir.startswith("#"): continue
    ad, yol = satir.split(None, 1)
    paket = yol.split("/")[0]
    klasor = os.path.join(HEDEF, paket)
    veri = indir(yol, os.path.join(klasor, os.path.basename(yol)))
    # gltf'in dış dosyaları (bin, doku) aynı göreli yerde
    for oge in gltf_json(veri).get("buffers", []) + gltf_json(veri).get("images", []):
        uri = oge.get("uri")
        if uri and not uri.startswith("data:"):
            uri = urllib.parse.unquote(uri)
            indir(os.path.dirname(yol) + "/" + uri, os.path.join(klasor, uri))
    lisanslar.add(paket)
for paket in lisanslar:
    for aday in [p for p in open("/tmp/jra.txt").read().split("\n") if p.startswith(paket + "/") and p.endswith("License.txt")][:1]:
        indir(aday, os.path.join(HEDEF, paket, "License.txt"))
print("tamam:", sum(len(f) for _, _, f in os.walk(HEDEF)), "dosya")
