#!/usr/bin/env python3
"""Collect hero data and images for Hero Archive.

Sources
- OverFast API (https://overfast-api.tekrop.fr): hero list, profile, story,
  abilities, perks, ability icons, role icons.
- Overwatch Wiki on Fandom (https://overwatch.fandom.com): skin lists,
  skin renders and ability stats (CC BY-SA text).

Usage:  python3 scripts/fetch_data.py [--skip-skins]
Writes data/heroes.json and images/**. Existing image files are kept, so
re-running only downloads what is missing. Fields edited in the admin page
(tips, keys, matchups, etc.) are preserved when data/heroes.json exists.
"""
import io, json, os, re, sys, time, urllib.parse, urllib.request
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "hero-archive-fan-site (static site builder)"}
API = "https://overfast-api.tekrop.fr"
WIKI = "https://overwatch.fandom.com/api.php"
RAR = {"r": "Rare", "e": "Epic", "l": "Legendary", "m": "Mythic"}


def get(url, raw=False, tries=3):
    for n in range(tries):
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
            return data if raw else json.loads(data)
        except Exception:
            if n == tries - 1:
                raise
            time.sleep(2 * (n + 1))


def wiki(**params):
    params["format"] = "json"
    return get(WIKI + "?" + urllib.parse.urlencode(params))


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def save_img(url, path, size, crop_strip=False, quality=78):
    full = os.path.join(ROOT, path)
    if os.path.exists(full):
        return path
    os.makedirs(os.path.dirname(full), exist_ok=True)
    im = Image.open(io.BytesIO(get(url, raw=True))).convert("RGBA")
    if crop_strip and abs(im.width - im.height) < 5:
        cw = int(im.width * 0.42)
        im = im.crop(((im.width - cw) // 2, 0, (im.width + cw) // 2, im.height))
    im.thumbnail((size, size))
    im.save(full, "WEBP", quality=quality, method=6)
    time.sleep(0.1)
    return path


def resolve_files(titles, width):
    out = {}
    for i in range(0, len(titles), 40):
        d = wiki(action="query", titles="|".join(titles[i:i + 40]), prop="imageinfo", iiprop="url", iiurlwidth=width)
        for p in d["query"]["pages"].values():
            if "imageinfo" in p:
                out[p["title"]] = p["imageinfo"][0]["thumburl"]
        time.sleep(0.3)
    return out


# ---------- wiki text helpers ----------
def template_blocks(text, name):
    blocks, i = [], 0
    while True:
        i = text.find("{{" + name, i)
        if i < 0:
            return blocks
        depth, j = 0, i
        while j < len(text):
            if text.startswith("{{", j):
                depth += 1; j += 2; continue
            if text.startswith("}}", j):
                depth -= 1; j += 2
                if depth == 0:
                    break
                continue
            j += 1
        blocks.append(text[i:j]); i = j


def params(block):
    out, key, buf, depth = {}, None, [], 0
    body = block[2:-2]
    tokens = re.split(r"(\{\{|\}\}|\[\[|\]\]|\|)", body)
    for t in tokens:
        if t in ("{{", "[["):
            depth += 1
        elif t in ("}}", "]]"):
            depth -= 1
        if t == "|" and depth == 0:
            if key is not None:
                out[key] = "".join(buf).strip()
            key, buf = "", []
            continue
        if key == "" and "=" in t and depth == 0:
            k, v = t.split("=", 1)
            key = k.strip(); buf = [v]
            continue
        buf.append(t)
    if key:
        out[key] = "".join(buf).strip()
    return out


def clean(v):
    v = re.sub(r"<!--.*?-->", "", v, flags=re.S)
    v = re.sub(r"\{\{tt\|([^|{}]*)\|[^{}]*\}\}", r"\1", v)
    for _ in range(3):
        v = re.sub(r"\{\{(?:proj|al|rl|Icon)[^{}]*\}\}", "", v)
        v = re.sub(r"\{\{[^{}|]*\|([^{}|]*)\}\}", r"\1", v)
        v = re.sub(r"\{\{[^{}]*\}\}", "", v)
    v = re.sub(r"\[\[[^\]|]*\|([^\]]*)\]\]", r"\1", v)
    v = re.sub(r"\[\[([^\]]*)\]\]", r"\1", v)
    v = re.sub(r"<br\s*/?>", "; ", v)
    v = re.sub(r"<[^>]+>", "", v)
    v = re.sub(r"\s+", " ", v).strip(" ;")
    return v


STAT_LABELS = [
    ("damage", "Damage"), ("heal", "Healing"), ("health", "Health"), ("cooldown", "Cooldown"),
    ("duration", "Duration"), ("radius", "Radius"), ("range", "Range"), ("fire_rate", "Fire rate"),
    ("ammo", "Ammo"), ("reload_time", "Reload"), ("ult_req", "Ult cost"), ("mspeed_buff", "Move speed"),
    ("pspeed", "Projectile speed"), ("cast_time", "Cast time"),
]
KEYS = {"primary fire": "Left click", "secondary fire": "Right click", "ability 1": "Shift",
        "ability 2": "E", "ultimate": "Q", "ability 3": "Ability 3", "passive": "Passive"}


def wiki_abilities(hero_name):
    try:
        text = wiki(action="parse", page=hero_name, prop="wikitext", redirects=1)["parse"]["wikitext"]["*"]
    except Exception:
        return {}
    out = {}
    for b in template_blocks(text, "Ability_details"):
        p = params(b)
        name = clean(p.get("ability_name", ""))
        if not name:
            continue
        stats = [{"label": lab, "value": clean(p[k])} for k, lab in STAT_LABELS if clean(p.get(k, "")) not in ("", "None")]
        out[name.lower()] = {
            "key": KEYS.get(clean(p.get("key", "")).lower(), ""),
            "atype": clean(p.get("ability_type", "")).lower(),
            "stats": stats,
        }
    return out


def wiki_skins(hero_name):
    try:
        text = wiki(action="parse", page="Template:%s Skins" % hero_name, prop="wikitext", redirects=1)["parse"]["wikitext"]["*"]
    except Exception:
        return []
    cur, out = "Common", []
    for line in text.splitlines():
        if line.startswith("{{CTS"):
            m = re.search(r"\{\{rl\|(\w)", line)
            cur = RAR.get(m.group(1), "Common") if m else "Common"
        elif line.startswith("{{CPB"):
            h = re.search(r"\|h=([^|}]+)", line); n = re.search(r"\|n=([^|}]+)", line); l = re.search(r"\|l=([^|}]+)", line)
            if h and n:
                out.append({"name": n.group(1).strip(), "rarity": cur,
                            "file": "File:%s %s.png" % (h.group(1).strip(), (l or n).group(1).strip())})
    return out


def ability_type(i, n, wiki_type, key):
    if wiki_type == "weapon" or (i == 0 and not wiki_type):
        return "weapon"
    if "ultimate" in wiki_type or (i == n - 1 and not wiki_type):
        return "ultimate"
    if "passive" in wiki_type or key == "Passive":
        return "passive"
    if key == "Right click":
        return "secondary"
    return "ability"


def main():
    skip_skins = "--skip-skins" in sys.argv
    old = {}
    path = os.path.join(ROOT, "data", "heroes.json")
    if os.path.exists(path):
        old = {h["id"]: h for h in json.load(open(path, encoding="utf-8"))["heroes"]}

    roles = get(API + "/roles?locale=en-us")
    for r in roles:
        svg = get(r["icon"], raw=True).decode()
        os.makedirs(os.path.join(ROOT, "images", "roles"), exist_ok=True)
        open(os.path.join(ROOT, "images", "roles", r["key"] + ".svg"), "w").write(svg)

    order = {"tank": 0, "damage": 1, "support": 2}
    heroes = sorted(get(API + "/heroes?locale=en-us"), key=lambda h: (order[h["role"]], h["name"].lower()))
    out = []
    for idx, h in enumerate(heroes):
        k = h["key"]
        print("[%d/%d] %s" % (idx + 1, len(heroes), k), flush=True)
        d = get(API + "/heroes/%s?locale=en-us" % k)
        prev = old.get(k, {})
        wa = wiki_abilities(d["name"])
        skins_meta = wiki_skins(d["name"])

        # hero art: wiki Classic render, fallback to official portrait
        art = "images/heroes/%s.webp" % k
        if not os.path.exists(os.path.join(ROOT, art)):
            src = None
            if skins_meta:
                src = resolve_files([skins_meta[0]["file"]], 600).get(skins_meta[0]["file"].replace("_", " "))
            save_img(src or d["portrait"], art, 600, crop_strip=True)
        portrait = save_img(d["portrait"], "images/portraits/%s.webp" % k, 128, quality=82)

        items = d.get("abilities", [])
        abilities = []
        prev_ab = {a["name"]: a for a in prev.get("abilities", [])}
        for i, a in enumerate(items):
            w = wa.get(a["name"].lower(), {})
            at = w.get("atype", "")
            key = w.get("key", "") or ("Left click" if at == "weapon" or (i == 0 and not at) else
                                       ("Q" if "ultimate" in at or (i == len(items) - 1 and not at) else ""))
            ab = {
                "id": slug(a["name"]), "name": a["name"], "type": ability_type(i, len(items), w.get("atype", ""), key),
                "key": key, "description": a["description"],
                "icon": save_img(a["icon"], "images/abilities/%s/%s.webp" % (k, slug(a["name"])), 96, quality=85),
                "stats": w.get("stats", []), "tip": "", "video": "", "changedAt": None,
            }
            p = prev_ab.get(a["name"])
            if p:  # keep admin edits
                for f in ("key", "tip", "video", "changedAt", "type"):
                    if p.get(f):
                        ab[f] = p[f]
                if p.get("stats"):
                    ab["stats"] = p["stats"]
            abilities.append(ab)
        for tier, tname in (("minor", "minor-perk"), ("major", "major-perk")):
            for pk in (d.get("perks") or {}).get(tier, []):
                abilities.append({
                    "id": slug(pk["name"]), "name": pk["name"], "type": tname, "key": "Perk", "description": pk["description"],
                    "icon": save_img(pk["icon"], "images/abilities/%s/%s.webp" % (k, slug(pk["name"])), 96, quality=85),
                    "stats": [], "tip": prev_ab.get(pk["name"], {}).get("tip", ""), "video": "", "changedAt": None,
                })

        skins = []
        if skins_meta and not skip_skins:
            urls = resolve_files([s["file"] for s in skins_meta], 480)
            for s in skins_meta:
                u = urls.get(s["file"].replace("_", " "))
                if not u:
                    continue
                img = "images/skins/%s/%s.webp" % (k, slug(s["name"]))
                try:
                    save_img(u, img, 480, quality=72)
                except Exception as e:
                    print("   skin failed", s["name"], e); continue
                skins.append({"name": s["name"], "rarity": s["rarity"], "image": img})
        elif prev.get("skins"):
            skins = prev["skins"]

        out.append({
            "id": k, "name": d["name"], "role": d["role"], "subrole": d.get("subrole") or "",
            "realName": prev.get("realName", ""), "affiliation": prev.get("affiliation", ""),
            "nationality": prev.get("nationality", ""),
            "age": d.get("age"), "birthday": d.get("birthday") or "", "location": d.get("location") or "",
            "health": (d.get("hitpoints") or {}),
            "description": d.get("description", ""), "story": (d.get("story") or {}).get("summary", ""),
            "image": art, "portrait": portrait,
            "recent": prev.get("recent", False), "patchDate": prev.get("patchDate"),
            "abilities": abilities, "skins": skins,
            "matchups": prev.get("matchups", {"strong": [], "weak": [], "synergy": []}),
        })

    data = {
        "meta": {"version": 1, "updatedAt": time.strftime("%Y-%m-%d"),
                 "sources": ["OverFast API (overfast-api.tekrop.fr)", "Overwatch Wiki (overwatch.fandom.com, CC BY-SA)"]},
        "roles": [{"id": r["key"], "name": r["name"], "color": {"tank": "#5BC8FF", "damage": "#FF5F6D", "support": "#6EE08C"}.get(r["key"], "#FFFFFF"),
                   "icon": "images/roles/%s.svg" % r["key"], "parent": None} for r in roles],
        "abilityTypes": [
            {"id": "weapon", "name": "Weapon"}, {"id": "secondary", "name": "Secondary fire"},
            {"id": "ability", "name": "Ability"}, {"id": "passive", "name": "Passive"},
            {"id": "ultimate", "name": "Ultimate"}, {"id": "minor-perk", "name": "Minor perk"},
            {"id": "major-perk", "name": "Major perk"}],
        "rarities": [
            {"id": "Common", "color": "#C9D3DE"}, {"id": "Rare", "color": "#4FA3FF"}, {"id": "Epic", "color": "#C07BFF"},
            {"id": "Legendary", "color": "#FFC14D"}, {"id": "Mythic", "color": "#FF6FA3"}],
        "heroes": out,
    }
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("wrote", path, len(out), "heroes")


if __name__ == "__main__":
    main()
