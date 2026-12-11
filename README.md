# Hero Archive

오버워치 영웅 도감 팬 사이트 (한국어). 영웅·스킬 설명은 블리자드 공식 한국어 정보(OverFast API), 수치·스킨은 Overwatch Wiki에서 가져왔어요.

An Overwatch fan site: every hero with their story, abilities, stats, perks and skins,
in a hero-select style UI. Works on desktop, tablet and phone (swipe for skins, tap for
ability details).

> This is a fan site. Overwatch and all related rights, names and images belong to
> Blizzard Entertainment.

## Pages
| Page | What it does |
|---|---|
| `index.html` | Hero select (`#/`) and hero detail (`#/hero/<id>`, e.g. `#/hero/soldier-76`) |
| `admin.html` | Admin: edit heroes, abilities, stats, skins, matchups, roles, ability types, rarities |

## Project layout
```
index.html, admin.html
css/style.css          all styles
js/common.js           shared helpers (data loading, role icons)
js/app.js              public site
js/admin.js            admin page
js/config.js           admin password hash
data/heroes.json       all site data
images/heroes/         hero art          images/portraits/   small portraits
images/skins/<hero>/   skin images       images/abilities/<hero>/  ability & perk icons
images/roles/          official role icons
scripts/fetch_data.py  collects data and images
```

## Run locally
```
python3 -m http.server 8000
```
Then open http://localhost:8000 (opening the file directly will not load the JSON).

## Updating the data
`scripts/fetch_data.py` (Python 3 + Pillow) re-collects hero data, stats and images:
```
pip install pillow
python3 scripts/fetch_data.py            # add --skip-skins to skip skin images
```
It keeps what the admin added (tips, keys, matchups, stat history) and only downloads
images that are missing.

Sources:
- [OverFast API](https://github.com/TeKrop/overfast-api) — hero list, profiles, abilities, perks, icons, official ability clips (played from Blizzard's CDN, muted and looping like a GIF)
- [Overwatch Wiki (Fandom)](https://overwatch.fandom.com) — ability stats, skin lists and renders (text under CC BY-SA)

## Admin
- The admin password is set by the site owner (only its hash is stored). Change it in `js/config.js` (instructions inside).
  On a static site the password only hides the screen; the real protection is that changes
  go live only when someone with GitHub access commits `data/heroes.json`.
- Edits are saved as a draft in your browser and shown in a live preview.
- To publish: **Export JSON**, then replace `data/heroes.json` on GitHub.

## Planned
- Comments per hero (guides, reviews) via Google Apps Script
- Hero compare mode, patch notes page
