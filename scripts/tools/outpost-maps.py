"""Outposts page (a sub-tab of Demolition): the tactical maps of the enemy outposts (user request 2026-12-10: Outposts under Demolition;
only the Terminid top-tier nests and the Automaton fortresses, to save space) from the HD2 project's outpost maps: a plan seen
from above and quarter views of each outpost, drawn from the game's level files without a legend, and the legend as data
(전초기지_목록.json: each map's legend rows with their marker, count and the game object they stand for).

Writes dist/assets/outposts/<level>.webp (plan, 1400 px), <level>_<view>.webp (quarter views, 1400 px),
<picture>-zoom.webp (up to 4096 px, only from larger originals),
<level>-thumb.webp (south-east view, else the plan, 480 px), marker-<key>.png (the legend markers drawn on the maps), and
dist/data/outposts.js. Do not edit the outputs. The tier icons (tier-*.png) were copied once from the HD2 project's level
viewer and are kept as they are.

Usage: python -Xutf8 scripts/tools/outpost-maps.py "<HD2>/자원/배포/전초기지"
(requires Pillow with WebP and numpy)
"""

import hashlib
import io
import json
import pathlib
import sys

import numpy as np
from PIL import Image

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")

FULL, THUMB, QUALITY = (
    1400,
    480,
    82,
)  # sharper than the first cut (user request 2026-12-10)
ZOOM, ZOOM_QUALITY = 4096, 92
BACKGROUND = (239, 230, 210)  # the maps' paper colour
# The map's category -> site tier id, side (faction) and the tier icon.
TIERS = {
    "최상급 둥지": ("bug-stronghold", "terminid", "bug_4"),
    "요새": ("bot-fortress", "automaton", "bot_4"),
}
SIDES = {"테르미니드": "terminid", "오토마톤": "automaton", "일루미닛": "illuminate"}
# A legend row's marker -> the site page it links to: a demolition structure, an enemy ('enemy:<id>'), or none (no page on
# the site). Every row of the legend is listed under the map (user request 2026-12-10: the bunker and cannon turrets, the
# mortar and the other legend structures too).
TARGETS = {
    "hole_s": "bug-hole",
    "hole_m": "bug-hole",
    "hole_l": "bug-hole",
    "titan": "titan-hole",
    "stalker_lair": "stalker-lair",
    "spewer": "spore-spewer",
    "fab": "fabricator",
    "fab_l": "bulk-fabricator",
    "detector": "detector",
    "aa": "aa-emplacement",
    "bunker_turret": "enemy:bunker-turret",
    "mortar": "mortar-emplacement",
    "cannon": "enemy:cannon-turret",
    # The fortresses' cannon turrets, some of their places used in a game (HD2 2026-12-13: cannon_rand, 등장_범위).
    "cannon_rand": "enemy:cannon-turret",
    "bunker": None,
    "mine": None,
    "mutated_egg": None,
    "confidential": None,
}
# Variants shown on the site: only those with a name the site already uses (hive world: the game's; predator: the faction page's).
VARIANTS = {"하이브 월드": "hive-world", "프레데터": "predator"}
# Left out to save space (user decision 2026-12-10): near copies of another top-tier nest, with the main bug holes in
# the same places.
SKIP = {"bug_city_outpost_stronghold_01", "bug_nature_outpost_stronghold_hiveworld_01"}
THUMB_TO_3_2 = {"bug_nature_outpost_stronghold_02", "bug_cave_outpost_stronghold_01"}

src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else sys.exit(__doc__)
root = pathlib.Path(__file__).resolve().parents[2]
out = root / "dist" / "assets" / "outposts"
out.mkdir(parents=True, exist_ok=True)
maps = json.loads((src / "전초기지_목록.json").read_text(encoding="utf-8"))["지도"]


def ink_mask(img):
    # The largest possible RGB difference is 765. Keep the crop mask small
    # even when the original has several thousand pixels on each side.
    delta = np.asarray(img, dtype=np.int16)
    delta -= BACKGROUND
    np.abs(delta, out=delta)
    return delta.sum(axis=2, dtype=np.int16) > 40


def trim(img):
    """Cut the empty paper around the drawing (about a tenth on each side of a plan, a fifth under a quarter view), keeping
    a thin margin, so the map fills its frame (user request 2026-12-10: tighter spacing)."""
    ink = ink_mask(img)
    xs = np.where(ink.sum(axis=0) > 3)[0]
    ys = np.where(ink.sum(axis=1) > 3)[0]
    pad = round(max(img.size) * 0.015)
    return img.crop(
        (
            max(0, xs[0] - pad),
            max(0, ys[0] - pad),
            min(img.width, xs[-1] + 1 + pad),
            min(img.height, ys[-1] + 1 + pad),
        )
    )


def disc_band(img):
    """The 3:2 band of a quarter view centred on its ground disc: the rows whose drawing spans most of the width."""
    ink = ink_mask(img)
    wide = [
        y
        for y in range(img.height)
        if ink[y].any() and np.ptp(ink[y].nonzero()[0]) > 0.6 * img.width
    ]
    h = round(img.width / 1.5)
    top = min(max(0, (wide[0] + wide[-1]) // 2 - h // 2), img.height - h)
    return img.crop((0, top, img.width, top + h))


def save(img, name, side, quality=QUALITY):
    img = img.copy()
    img.thumbnail((side, side), Image.LANCZOS)
    path = out / f"{name}.webp"
    img.save(path, "WEBP", quality=quality, method=6)
    return [f"./assets/outposts/{path.name}", img.width, img.height]


outposts, markers = [], set()
for m in sorted(maps, key=lambda m: m["이름"]):
    stem = m["이름"]
    if m["분류"] not in TIERS or stem in SKIP:
        continue
    tier = TIERS[m["분류"]][0]
    items = []
    for row in m["범례"]:
        key = row["키"]
        if key not in TARGETS:
            raise SystemExit(f"{stem}: unknown legend marker {key} ({row['이름']})")
        markers.add(key)
        item = {"key": key, "to": TARGETS[key], "count": row["개수"]}
        # A high-value pickup (mutated egg, confidential data): one of its candidate places in the game (count = places).
        if row.get("고가치_아이템"):
            item["pickup"] = True
        if row.get("후보"):
            item["candidates"] = True
        items.append(item)
    shots = [("plan", m["평면도"])] + [(q["방향"], q["그림"]) for q in m["쿼터뷰"]]
    views = []
    for view, file in shots:
        img = trim(Image.open(src / file).convert("RGB"))
        name = stem if view == "plan" else f"{stem}_{view}"
        picture = [view, *save(img, name, FULL)]
        # Both sizes use the same crop. Never enlarge the ordinary WebP.
        if max(img.size) > FULL:
            picture.append(save(img, f"{name}-zoom", ZOOM, ZOOM_QUALITY)[0])
        views.append(picture)
        # The card shows the south-east view (user request 2026-12-10), the plan when there is none.
        if view == "se" or (view == "plan" and not any(v == "se" for v, _ in shots)):
            card = img
            # A tall spire, wall or a pillar under the ground makes these pictures nearly square, so the ground disc shows
            # small on the 3:2 card: their card picture is the 3:2 band with the disc in its middle, as wide as the other
            # nests' (user requests 2026-12-10).
            if stem in THUMB_TO_3_2 and img.width / img.height < 1.5:
                card = disc_band(img)
            thumb = save(card, f"{stem}-thumb", THUMB)
    outposts.append(
        {
            "id": stem,
            "tier": tier,
            "side": SIDES[m["진영"]],
            "variant": VARIANTS.get(m["변형"]),
            "items": items,
            "views": views,
            "thumb": thumb,
        }
    )
    print(stem, m["분류"], len(views), len(items))

for key in sorted(markers):
    Image.open(src / "범례표지" / f"{key}.png").convert("RGBA").save(
        out / f"marker-{key}.png", optimize=True
    )

tiers = [
    {"id": tier, "side": side, "icon": f"./assets/outposts/tier-{icon}.png"}
    for tier, side, icon in TIERS.values()
]
# The cave nest last among the top-tier nests (user request 2026-12-10), then numbered within the tier for the card titles.
LAST = {"bug_cave_outpost_stronghold_01"}
outposts.sort(key=lambda o: (o["tier"] != "bug-stronghold", o["id"] in LAST))
for t in tiers:
    for n, o in enumerate([o for o in outposts if o["tier"] == t["id"]], 1):
        o["n"] = n

body = (
    "// Generated by scripts/tools/outpost-maps.py from the HD2 project's tactical maps of the outposts. Do not edit.\n"
    "// tier: the outpost's tier; items: the map's legend rows {key: marker (assets/outposts/marker-<key>.png), to: the site\n"
    "// page (structure id, 'enemy:<id>' or null), count, pickup: a high-value item, candidates: one of count places,\n"
    "// range: [least, most] of the count places used in a game};\n"
    "// views: [view, src, width, height, optional zoom src] (plan from above, quarter views by direction); thumb: [src, width, height].\n"
    f"export const outpostTiers = {json.dumps(tiers, ensure_ascii=False)};\n"
    "export const outposts = [\n"
    + ",\n".join("  " + json.dumps(o, ensure_ascii=False) for o in outposts)
    + "\n];\n"
)
catalog = root / "dist" / "data" / "outposts.js"
catalog.parent.mkdir(parents=True, exist_ok=True)
catalog.write_text(body, encoding="utf-8", newline="\n")
size = sum(p.stat().st_size for p in out.iterdir())
zoom_count = sum(len(view) > 4 for item in outposts for view in item["views"])
print(
    f"{len(outposts)} outposts, {sum(len(o['views']) for o in outposts)} pictures, "
    f"{zoom_count} zoom pictures, {size / 1e6:.1f} MB, sha {hashlib.sha256(body.encode()).hexdigest()[:8]}"
)
