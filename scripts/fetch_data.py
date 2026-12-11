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
RAR = {"r": "희귀", "e": "영웅", "l": "전설", "m": "신화"}
SKIN_SIZE = 800  # px; skins are shown large on the detail page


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


def save_img(url, path, size, crop_strip=False, quality=78, min_existing=0):
    full = os.path.join(ROOT, path)
    if os.path.exists(full):
        if not min_existing:
            return path
        with Image.open(full) as old:
            if max(old.size) >= min_existing:
                return path
    os.makedirs(os.path.dirname(full), exist_ok=True)
    im = Image.open(io.BytesIO(get(url, raw=True))).convert("RGBA")
    if crop_strip:
        cw = min(im.width, int(im.height * 0.42))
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
    pat = re.compile(r"\{\{\s*" + re.escape(name).replace("_", "[ _]"), re.I)
    while True:
        m = pat.search(text, i)
        if not m:
            return blocks
        i = m.start()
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
    ("damage", "피해량"), ("heal", "치유량"), ("health", "생명력"), ("cooldown", "재사용 대기시간"),
    ("duration", "지속시간"), ("radius", "범위"), ("range", "사거리"), ("fire_rate", "공격 속도"),
    ("ammo", "장탄수"), ("reload_time", "재장전"), ("ult_req", "궁극기 충전"), ("mspeed_buff", "이동 속도"),
    ("pspeed", "투사체 속도"), ("cast_time", "시전 시간"),
]
KEYS = {"primary fire": "좌클릭", "secondary fire": "우클릭", "ability 1": "Shift",
        "ability 2": "E", "ultimate": "Q", "ability 3": "스킬 3", "passive": "패시브"}

# Translate common English units in wiki stat values into Korean.
UNIT_RULES = [
    (r"\(direct hit bonus\)", "(직격 추가)"), (r"\(splash, enemy\)", "(폭발, 적)"), (r"\(splash, self\)", "(폭발, 자신)"),
    (r"\(falloff start - max\)", "(감소 시작 - 최대)"), (r"\(max\)", "(최대)"), (r"\(min\)", "(최소)"),
    (r"([\d.]+) rounds per second", r"초당 \1발"), (r"([\d.]+) shots per second", r"초당 \1발"),
    (r"([\d.]+) per second", r"초당 \1"), (r"([\d.]+) seconds? animation", r"\1초 (애니메이션)"),
    (r"([\d.]+) seconds?", r"\1초"), (r"([\d.]+)s\b", r"\1초"), (r"\bmax\b", "최대"), (r"\bmin\b", "최소"), (r"([\d.]+) meters?", r"\1m"), (r"([\d.]+) points", r"\1점"),
    (r"([\d.]+) degrees", r"\1도"), (r"([\d.]+) rounds", r"\1발"), ("∞", "무제한"), (r"\bper shot\b", "/발"),
    (r"\bper pellet\b", "/펠릿"), (r"\bper tick\b", "/틱"), (r"\bpellets\b", "펠릿"), (r"\bheadshot\b", "헤드샷"),
]
# Common wiki phrases (longest first) -> Korean
PHRASES = [
    ("Until destroyed or replaced", "파괴되거나 교체될 때까지"), ("Until recalled or destroyed", "회수되거나 파괴될 때까지"),
    ("health per second", "초당 생명력"), ("m per second", "m/초"), ("damage over time", "지속 피해"),
    ("max charge", "최대 충전"), ("min charge", "최소 충전"), ("energy regen delay", "에너지 회복 지연"),
    ("explosion delay", "폭발 지연"), ("explosion damage", "폭발 피해"), ("area of effect", "범위 효과"),
    ("hitbox active", "판정 유지"), ("initial arrow", "첫 화살"), ("direct hit", "직격"), ("hitscan shot", "즉발 사격"),
    ("arming time", "작동 준비 시간"), ("activation delay", "발동 지연"), ("charge time", "충전 시간"),
    ("wall impact", "벽 충돌"), ("on ground", "지상"), ("in air", "공중"), ("over time", "지속"),
    ("per projectile", "투사체당"), ("per volley", "일제 사격당"), ("per round", "탄당"), ("per mine", "지뢰당"),
    ("1st swing", "첫 번째 휘두르기"), ("2nd swing", "두 번째 휘두르기"), ("center pellet", "중앙 펠릿"),
    ("volleys/s", "회/초"), ("shots/s", "발/초"), ("swings/s", "회/초"), ("m/s", "m/초"),
    ("Up to", "최대"), ("up to", "최대"), ("max HP", "최대 생명력"), ("recovery", "후딜레이"), ("startup", "선딜레이"),
    ("explosion", "폭발"), ("impact", "충돌"), ("splash", "폭발"), ("enemy", "적"), ("allies", "아군"), ("self", "자신"),
    ("base", "기본"), ("critical", "치명타"), ("knockdown", "넘어뜨림"), ("activation", "발동"), ("release", "해제"),
    ("melee", "근접"), ("transformation", "변신"), ("wound", "상처"), ("throw", "투척"), ("swing", "휘두르기"),
    ("deployment", "설치"), ("charge", "충전"), ("detonation", "기폭"), ("healing", "치유"), ("launch", "발사"),
    ("outer", "바깥쪽"), ("inner", "안쪽"), ("initial", "처음"), ("final", "마지막"), ("direct", "직격"),
    ("stun", "기절"), ("lift", "띄우기"), ("flight", "비행"), ("targeting", "조준"), ("invulnerability", "무적"),
    ("horizontal", "수평"), ("instantly", "즉시"), ("default", "기본"), ("duration", "지속시간"), ("destroyed", "파괴"),
    ("recalled", "회수"), ("total", "합계"), ("radius", "반경"), ("None", "없음"), ("for", ""), ("over", ""),
]
PHRASE_RE = [(re.compile(r"(?<![A-Za-z])" + re.escape(a) + r"(?![A-Za-z])"), b) for a, b in PHRASES]


def ko_units(v):
    for a, b in UNIT_RULES:
        v = re.sub(a, b, v)
    for a, b in PHRASE_RE:
        v = a.sub(b, v)
    return re.sub(r"\s{2,}", " ", v).replace("( ", "(").replace(" )", ")").strip()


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
        stats = [{"label": lab, "value": ko_units(clean(p[k]))} for k, lab in STAT_LABELS if clean(p.get(k, "")) not in ("", "None")]
        out[name.lower()] = {
            "key": KEYS.get(clean(p.get("key", "")).lower(), ""),
            "atype": clean(p.get("ability_type", "")).lower(),
            "stats": stats,
        }
    return out


def clean_name(v):
    """Skin/emote name from wiki markup: drop {{templates}}, invisible spacing and leftover price brackets."""
    for _ in range(3):
        v = re.sub(r"\{\{[^{}]*\}\}", "", v)
    v = re.sub(r"\{\{.*$", "", v)  # template cut off by the line end
    v = re.sub(r"[\u200b-\u200f\u3164\u00a0]", " ", v)
    v = re.sub(r"\(\s*[\d,]*\s*\)", "", v)
    v = v.replace("{", "").replace("}", "")
    return re.sub(r"\s+", " ", v).strip(" -")


def wiki_skins(hero_name):
    try:
        text = wiki(action="parse", page="Template:%s Skins" % hero_name, prop="wikitext", redirects=1)["parse"]["wikitext"]["*"]
    except Exception:
        return []
    cur, out = "일반", []
    for line in text.splitlines():
        if line.startswith("{{CTS"):
            m = re.search(r"\{\{rl\|(\w)", line)
            cur = RAR.get(m.group(1), "일반") if m else "일반"
        elif line.startswith("{{CPB"):
            p = params(line.strip())
            name = clean_name(p.get("n", ""))
            if p.get("h") and name:
                out.append({"name": name, "rarity": cur,
                            "file": "File:%s %s.png" % (clean_name(p["h"]), clean_name(p.get("l") or p["n"]))})
    return out


def wiki_default_video(hero_name, kind):
    """First (free/default) entry of the hero's Emotes or Intros table on the wiki."""
    try:
        text = wiki(action="parse", page="Template:%s %s" % (hero_name, kind), prop="wikitext", redirects=1)["parse"]["wikitext"]["*"]
    except Exception:
        return None
    m = re.search(r"\{\{CVB\|[^\n]*", text)
    if not m:
        return None
    p = params(m.group(0).strip())
    name = clean_name(p.get("l") or p.get("n", ""))
    if not p.get("h") or not name:
        return None
    base = "File:%s %s" % (clean_name(p["h"]), name)
    for ext in (".webm", ".mp4"):
        try:
            d = wiki(action="query", titles=base + ext, prop="imageinfo", iiprop="url")
            for pg in d["query"]["pages"].values():
                if "imageinfo" in pg:
                    return {"name": name, "url": pg["imageinfo"][0]["url"]}
        except Exception:
            pass
    return None


def save_clip(url, path, poster):
    """Download a wiki video and re-encode it small: 480p VP9 webm, no audio, plus a poster frame."""
    import shutil, subprocess, tempfile
    full, pfull = os.path.join(ROOT, path), os.path.join(ROOT, poster)
    if os.path.exists(full) and os.path.exists(pfull):
        return True
    if not shutil.which("ffmpeg"):
        print("   ffmpeg not found, skipping clip", path)
        return False
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=os.path.splitext(url.split("?")[0])[1] or ".webm") as tmp:
        tmp.write(get(url, raw=True)); tmp.flush()
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp.name, "-an", "-t", "20", "-vf", "scale=-2:480",
                        "-c:v", "libvpx-vp9", "-crf", "40", "-b:v", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "4", full], check=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "0.8", "-i", full, "-frames:v", "1", "-c:v", "libwebp", "-quality", "75", pfull], check=True)
    time.sleep(0.2)
    return True


def match_ability(wa, name):
    """Wiki entry for an ability; tolerates suffixes like ' (Omnic Form)'."""
    if name.lower() in wa:
        return wa[name.lower()]
    base = re.sub(r"\s*\(.*\)\s*$", "", name).lower()
    return wa.get(base) or next((v for k, v in wa.items() if slug(k) == slug(base)), {})


def key_from_type(at):
    if "ultimate" in at:
        return "Q"
    if "secondary fire" in at:
        return "우클릭"
    if "primary fire" in at or at.startswith("weapon"):
        return "좌클릭"
    if "passive" in at:
        return "패시브"
    return ""


def ability_type(i, n, wiki_type, key):
    if (wiki_type.startswith("weapon") and "secondary" not in wiki_type) or (i == 0 and not wiki_type):
        return "weapon"
    if "ultimate" in wiki_type or (i == n - 1 and not wiki_type):
        return "ultimate"
    if "passive" in wiki_type or key == "패시브":
        return "passive"
    if key == "우클릭":
        return "secondary"
    return "ability"


def main():
    skip_skins = "--skip-skins" in sys.argv
    old = {}
    path = os.path.join(ROOT, "data", "heroes.json")
    if os.path.exists(path):
        old = {h["id"]: h for h in json.load(open(path, encoding="utf-8"))["heroes"]}

    roles = get(API + "/roles?locale=ko-kr")
    for r in roles:
        f = os.path.join(ROOT, "images", "roles", r["key"] + ".svg")
        if not os.path.exists(f):
            os.makedirs(os.path.dirname(f), exist_ok=True)
            open(f, "w").write(get(r["icon"], raw=True).decode())

    order = {"tank": 0, "damage": 1, "support": 2}
    ko_names = {h["key"]: h["name"] for h in get(API + "/heroes?locale=ko-kr")}
    heroes = sorted(get(API + "/heroes?locale=en-us"), key=lambda h: (order[h["role"]], ko_names.get(h["key"], h["name"])))
    out, changes = [], []
    for idx, h in enumerate(heroes):
        k = h["key"]
        print("[%d/%d] %s" % (idx + 1, len(heroes), k), flush=True)
        en = get(API + "/heroes/%s?locale=en-us" % k)   # English: ids and wiki lookups
        d = get(API + "/heroes/%s?locale=ko-kr" % k)    # Korean: everything shown on the site
        prev = old.get(k, {})
        wa = wiki_abilities(en["name"])
        skins_meta = wiki_skins(en["name"])

        # hero art: wiki Classic render, fallback to official portrait
        art = "images/heroes/%s.webp" % k
        art_src_file = os.path.join(ROOT, "images", "heroes", ".%s.src" % k)
        art_src = open(art_src_file).read().strip() if os.path.exists(art_src_file) else ("wiki" if os.path.exists(os.path.join(ROOT, art)) else "")
        if art_src != "wiki":  # upgrade placeholder art once a better source exists
            src, kind = None, ""
            if skins_meta:
                src = resolve_files([skins_meta[0]["file"]], 600).get(skins_meta[0]["file"].replace("_", " "))
                kind = "wiki" if src else ""
            if not src and d.get("backgrounds"):
                src, kind = d["backgrounds"][0]["url"], "background"
            if not src:
                src, kind = d["portrait"], "portrait"
            if kind != art_src:
                if os.path.exists(os.path.join(ROOT, art)):
                    os.remove(os.path.join(ROOT, art))
                save_img(src, art, 900 if kind == "background" else 600, crop_strip=True)
                open(art_src_file, "w").write(kind)
                changes.append("영웅 이미지 갱신: %s (%s)" % (d["name"], kind))
        portrait = save_img(d["portrait"], "images/portraits/%s.webp" % k, 128, quality=82)

        items_en, items = en.get("abilities", []), d.get("abilities", [])
        abilities = []
        prev_ab = {a["id"]: a for a in prev.get("abilities", [])}
        for i, a in enumerate(items):
            a_en = items_en[i] if i < len(items_en) else a
            w = match_ability(wa, a_en["name"])
            at = w.get("atype", "")
            key = w.get("key", "") or key_from_type(at) or ("좌클릭" if i == 0 and not at else
                                                            ("Q" if i == len(items) - 1 and not at else ""))
            aid = slug(a_en["name"])
            ab = {
                "id": aid, "name": a["name"], "type": ability_type(i, len(items), at, key),
                "key": key, "description": a["description"],
                "icon": save_img(a["icon"], "images/abilities/%s/%s.webp" % (k, aid), 96, quality=85),
                "stats": w.get("stats", []), "tip": "", "changedAt": None,
                # official ability clip (played muted & looping like a GIF)
                "video": ((a.get("video") or {}).get("link") or {}).get("mp4", ""),
                "videoWebm": ((a.get("video") or {}).get("link") or {}).get("webm", ""),
                "poster": (a.get("video") or {}).get("thumbnail", ""),
            }
            p = prev_ab.get(aid)
            if p:  # keep admin edits
                for f in ("tip", "video", "changedAt", "key"):
                    if p.get(f):
                        ab[f] = p[f]
                if p.get("changedAt") and p.get("stats"):
                    ab["stats"] = p["stats"]
            abilities.append(ab)
        perks_en = en.get("perks") or {}
        for tier, tname in (("minor", "minor-perk"), ("major", "major-perk")):
            for j, pk in enumerate((d.get("perks") or {}).get(tier, [])):
                pk_en = (perks_en.get(tier) or [pk])[j] if j < len(perks_en.get(tier) or []) else pk
                pid = slug(pk_en["name"])
                abilities.append({
                    "id": pid, "name": pk["name"], "type": tname, "key": "특전", "description": pk["description"],
                    "icon": save_img(pk["icon"], "images/abilities/%s/%s.webp" % (k, pid), 96, quality=85),
                    "stats": [], "tip": prev_ab.get(pid, {}).get("tip", ""), "video": "", "changedAt": None,
                })

        skins = []
        prev_skins = {x.get("nameEn") or x.get("name"): x for x in prev.get("skins", [])}
        if not prev:
            changes.append("새 영웅: %s" % d["name"])
        if skins_meta and not skip_skins:
            def needs(s):
                f = os.path.join(ROOT, "images/skins/%s/%s.webp" % (k, slug(s["name"])))
                if not os.path.exists(f):
                    return True
                with Image.open(f) as im:
                    return max(im.size) < SKIN_SIZE - 100
            todo = [s for s in skins_meta if s["name"].strip("? ") and needs(s)]
            urls = resolve_files([s["file"] for s in todo], SKIN_SIZE) if todo else {}
            for s in skins_meta:
                if s["name"].strip("? ") == "":  # unrevealed skin
                    continue
                img = "images/skins/%s/%s.webp" % (k, slug(s["name"]))
                if s in todo:
                    u = urls.get(s["file"].replace("_", " "))
                    try:
                        if not u:
                            if os.path.exists(os.path.join(ROOT, img)):
                                raise LookupError("keeping current image")
                            raise ValueError("no image on the wiki yet")
                        save_img(u, img, SKIN_SIZE, quality=75, min_existing=SKIN_SIZE - 100)
                    except LookupError:
                        pass
                    except Exception as e:
                        print("   skin without image:", s["name"], "-", e)
                        if not os.path.exists(os.path.join(ROOT, img)):
                            img = ""  # listed now, image filled in on a later run
                old_s = prev_skins.get(s["name"])
                if not old_s:
                    changes.append("새 스킨: %s — %s" % (d["name"], s["name"]))
                skins.append({"name": old_s["name"] if old_s else s["name"], "nameEn": s["name"], "rarity": s["rarity"], "image": img})
        elif prev.get("skins"):
            skins = prev["skins"]

        animations = []
        for kind, label in (("Emotes", "emote"), ("Intros", "intro")):
            old_a = next((x for x in prev.get("animations", []) if x.get("type") == label), None)
            v = wiki_default_video(en["name"], kind)
            if not v:
                if old_a:
                    animations.append(old_a)
                continue
            vid, pos = "images/animations/%s/%s.webm" % (k, label), "images/animations/%s/%s.webp" % (k, label)
            try:
                if not os.path.exists(os.path.join(ROOT, vid)):
                    changes.append("새 애니메이션: %s — %s" % (d["name"], v["name"]))
                if save_clip(v["url"], vid, pos):
                    animations.append({"type": label, "name": v["name"], "video": vid, "poster": pos})
            except Exception as e:
                print("   clip failed", k, label, e)

        out.append({
            "animations": animations,
            "cosmeticsUrl": "https://overwatch.fandom.com/wiki/%s/Cosmetics" % urllib.parse.quote(en["name"].replace(" ", "_")),
            "id": k, "name": d["name"], "nameEn": en["name"], "role": d["role"], "subrole": d.get("subrole") or "",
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
                 "sources": ["OverFast API (overfast-api.tekrop.fr, 블리자드 공식 한국어 정보)", "Overwatch Wiki (overwatch.fandom.com, CC BY-SA)"]},
        "roles": [{"id": r["key"], "name": r["name"], "color": {"tank": "#5BC8FF", "damage": "#FF5F6D", "support": "#6EE08C"}.get(r["key"], "#FFFFFF"),
                   "icon": "images/roles/%s.svg" % r["key"], "parent": None} for r in roles],
        "abilityTypes": [
            {"id": "weapon", "name": "기본 무기"}, {"id": "secondary", "name": "보조 공격"},
            {"id": "ability", "name": "기술"}, {"id": "passive", "name": "패시브"},
            {"id": "ultimate", "name": "궁극기"}, {"id": "minor-perk", "name": "하급 특전"},
            {"id": "major-perk", "name": "상급 특전"}],
        "rarities": [
            {"id": "일반", "color": "#C9D3DE"}, {"id": "희귀", "color": "#4FA3FF"}, {"id": "영웅", "color": "#C07BFF"},
            {"id": "전설", "color": "#FFC14D"}, {"id": "신화", "color": "#FF6FA3"}],
        "heroes": out,
    }
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("wrote", path, len(out), "heroes")
    summary = "\n".join(changes) or "변경 없음"
    print(summary)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write("## 데이터 업데이트 결과\n\n" + "\n".join("- " + c for c in changes or ["변경 없음"]) + "\n")


if __name__ == "__main__":
    main()
