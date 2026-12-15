#!/usr/bin/env python3
"""Aide du skill « studio-video-vertical » : vérifie une version téléchargée et prépare les envois à publier.

Bibliothèque standard seulement (Python 3.8 ou plus). Les sorties sont du JSON, lisible par Claude.

  python3 plan.py verify  DOSSIER                      vérifie MANIFEST.json et chaque fichier de files/
  python3 plan.py install DOSSIER                      envois d'une première installation
  python3 plan.py diff    DOSSIER LIVE.json [--live-packs FICHIER]
                                                       envois d'une mise à jour (seulement ce qui a changé)

DOSSIER contient MANIFEST.json et files/ (le contenu de l'archive téléchargée).
LIVE.json est la liste des fichiers de l'artefact en ligne : [{"path": "app.js", "sha256": "…"}, …]
(ou {"files": [...]}) telle que la rend list_files.
--live-packs : copie locale du fichier effects/packs.json de l'artefact en ligne, pour garder les packs
d'effets que l'utilisateur a ajoutés lui-même.

Un « envoi » est une liste de {"as": chemin dans l'artefact, "path": chemin absolu sur cet ordinateur},
à passer tel quel à publish_files.
"""
import hashlib
import json
import os
import sys

MiB = 1024 * 1024
MAX_FILE = 32 * MiB  # limite d'un fichier dans un artefact
MAX_BATCH = 60 * MiB  # limite d'un envoi : 64 Mio, avec une marge


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_manifest(folder):
    with open(os.path.join(folder, "MANIFEST.json"), encoding="utf-8") as f:
        return json.load(f)


def on_disk(folder):
    out = set()
    base = os.path.join(folder, "files")
    for d, _, names in os.walk(base):
        for n in names:
            if n != ".DS_Store":
                out.add(os.path.relpath(os.path.join(d, n), base).replace(os.sep, "/"))
    return out


def verify(folder):
    m = load_manifest(folder)
    problems = []
    seen = on_disk(folder)
    for e in m["files"]:
        p = os.path.join(folder, "files", e["path"])
        if e["path"] not in seen:
            problems.append(f"manquant : {e['path']}")
        elif os.path.getsize(p) != e["size"]:
            problems.append(f"taille différente : {e['path']}")
        elif sha256(p) != e["sha256"]:
            problems.append(f"empreinte différente : {e['path']}")
    for extra in sorted(seen - {e["path"] for e in m["files"]}):
        problems.append(f"fichier inattendu : {extra}")
    return {"ok": not problems, "version": m["version"], "variant": m["variant"], "files": len(m["files"]), "problems": problems}


def batches_of(entries, first=None):
    """Répartit {path, size} en envois de 60 Mio au plus ; `first` (si donné) part dans le premier envoi."""
    items = sorted(entries, key=lambda e: (-e["size"], e["path"]))
    out = []
    if first:
        head = next(e for e in items if e["path"] == first)
        items = [e for e in items if e["path"] != first]
        out.append({"size": head["size"], "items": [head]})
    for e in items:
        if e["size"] > MAX_FILE:
            raise SystemExit(f"{e['path']} dépasse 32 Mio : impossible à publier tel quel")
        home = next((b for b in out if b["size"] + e["size"] <= MAX_BATCH), None)
        if home:
            home["size"] += e["size"]
            home["items"].append(e)
        else:
            out.append({"size": e["size"], "items": [e]})
    return out


def as_uploads(folder, batch_items, sources=None):
    sources = sources or {}
    return [
        {"as": e["path"], "path": sources.get(e["path"]) or os.path.abspath(os.path.join(folder, "files", e["path"]))}
        for e in batch_items
    ]


def install(folder):
    m = load_manifest(folder)
    by_path = {e["path"]: e for e in m["files"]}
    return {
        "version": m["version"],
        "variant": m["variant"],
        "bytes": m["totalBytes"],
        "batches": [as_uploads(folder, [by_path[p] for p in batch]) for batch in m["batches"]],
    }


def merge_packs(release_json, live_json):
    """Packs de la version, puis ceux que l'utilisateur a ajoutés (présents en ligne mais pas dans la version)."""
    release = release_json.get("packs", [])
    extra = [p for p in live_json.get("packs", []) if p not in release]
    return {"api": release_json.get("api", 1), "packs": release + extra}, extra


def diff(folder, live_path, live_packs=None):
    m = load_manifest(folder)
    with open(live_path, encoding="utf-8") as f:
        live = json.load(f)
    live = live["files"] if isinstance(live, dict) else live
    live = {e["path"]: e.get("sha256") for e in live if e.get("sha256")}
    release = {e["path"]: e for e in m["files"]}
    sources, kept = {}, []

    # Les packs d'effets ajoutés par l'utilisateur (effects/*.js absents de la version) sont conservés.
    user_packs = sorted(p for p in live if p.startswith("effects/") and p.endswith(".js") and p not in release)
    if user_packs and "effects/packs.json" in release:
        with open(os.path.join(folder, "files", "effects", "packs.json"), encoding="utf-8") as f:
            release_json = json.load(f)
        live_json = {}
        if live_packs:
            with open(live_packs, encoding="utf-8") as f:
                live_json = json.load(f)
        merged, extra = merge_packs(release_json, live_json)
        merged_path = os.path.abspath(os.path.join(folder, "merged-packs.json"))
        with open(merged_path, "w", encoding="utf-8") as f:
            json.dump(merged, f, ensure_ascii=False, indent=2)
        sources["effects/packs.json"] = merged_path
        release["effects/packs.json"] = {
            "path": "effects/packs.json",
            "size": os.path.getsize(merged_path),
            "sha256": sha256(merged_path),
        }
        kept = user_packs

    todo = [e for p, e in release.items() if live.get(p) != e["sha256"]]
    stale = sorted(p for p in live if p not in release and p not in kept)
    sent = batches_of(todo)
    return {
        "version": m["version"],
        "variant": m["variant"],
        "upToDate": not todo and not stale,
        "changed": sorted(e["path"] for e in todo),
        "remove": stale,
        "keptUserPacks": kept,
        "bytes": sum(e["size"] for e in todo),
        "batches": [as_uploads(folder, b["items"], sources) for b in sent],
    }


def main(argv):
    if len(argv) >= 3 and argv[1] == "verify":
        out = verify(argv[2])
    elif len(argv) >= 3 and argv[1] == "install":
        out = install(argv[2])
    elif len(argv) >= 4 and argv[1] == "diff":
        packs = argv[argv.index("--live-packs") + 1] if "--live-packs" in argv else None
        out = diff(argv[2], argv[3], packs)
    else:
        print(__doc__)
        return 2
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0 if out.get("ok", True) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
