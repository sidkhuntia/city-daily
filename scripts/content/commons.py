"""Find openly licensed Wikimedia Commons photos and build a contact sheet to judge them.

usage: uv run --with pillow python scripts/content/commons.py WORKDIR slot "search terms" [slot "terms" ...]
Writes WORKDIR/<slot>.jpg (sheet) and WORKDIR/<slot>.json (metadata).
"""
import io, json, re, sys, time, urllib.parse, urllib.request
from PIL import Image, ImageDraw

UA = {"User-Agent": "content-research-script"}
OK = re.compile(r"^(cc0|public domain|pd|cc by(-sa)? \d\.\d)", re.I)


def get(url):
    for attempt in range(4):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(15 * (attempt + 1))
    raise RuntimeError("rate limited: " + url)


def api(params):
    params = {"action": "query", "format": "json", "prop": "imageinfo",
              "iiprop": "url|extmetadata|size", "iiurlwidth": "500", **params}
    for attempt in range(6):
        data = json.loads(get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)))
        if "error" not in data:
            return data
        time.sleep(10 * (attempt + 1))
    raise RuntimeError(data["error"]["info"])


def pages_for(terms):
    """"Category:..." lists that category (featured/quality files first); anything else is a text search."""
    if not terms.startswith("Category:"):
        data = api({"generator": "search", "gsrsearch": f"{terms} filetype:bitmap", "gsrnamespace": "6", "gsrlimit": "40"})
        return sorted(data.get("query", {}).get("pages", {}).values(), key=lambda p: p["index"])
    pages, more = [], {}
    for _ in range(6):
        data = api({"generator": "categorymembers", "gcmtitle": terms, "gcmtype": "file", "gcmlimit": "50", **more})
        pages += [p for p in data.get("query", {}).get("pages", {}).values() if "imageinfo" in p]
        more = data.get("continue", {})
        if not more:
            break
        time.sleep(1)
    rank = lambda p: str(p["imageinfo"][0]["extmetadata"].get("Assessments", {}).get("value", ""))
    return sorted(pages, key=lambda p: ("featured" not in rank(p), "quality" not in rank(p), -p["imageinfo"][0]["width"]))


def search(terms):
    out = []
    for page in pages_for(terms):
        info = page["imageinfo"][0]
        meta = {k: re.sub(r"<[^>]+>", "", str(v["value"])).strip() for k, v in info["extmetadata"].items()}
        lic = meta.get("LicenseShortName", "")
        if not OK.match(lic) or re.search(r"\b(NC|ND)\b", lic) or info["width"] < 1600:
            continue
        out.append({"title": page["title"], "width": info["width"], "height": info["height"],
                    "thumb": info["thumburl"], "page": info["descriptionurl"], "original": info["url"],
                    "license": lic, "licenseUrl": meta.get("LicenseUrl", ""),
                    "author": meta.get("Artist", ""), "date": meta.get("DateTimeOriginal", ""),
                    "assessment": meta.get("Assessments", ""),
                    "description": meta.get("ImageDescription", "")[:300]})
    return out[:16]


def sheet(items, path):
    W, H, cols = 420, 300, 4
    canvas = Image.new("RGB", (W * cols, H * ((len(items) + cols - 1) // cols) or H), "white")
    draw = ImageDraw.Draw(canvas)
    for i, item in enumerate(items):
        x, y = (i % cols) * W, (i // cols) * H
        try:
            im = Image.open(io.BytesIO(get(item["thumb"]))).convert("RGB")
        except Exception as error:
            draw.text((x + 8, y + 8), f"#{i} failed {error}"[:60], fill="black")
            continue
        im.thumbnail((W - 6, H - 28))
        canvas.paste(im, (x + 3, y + 3))
        draw.text((x + 6, y + H - 22), f"#{i} {item['title'][5:52]}", fill="black", font_size=14)
        time.sleep(0.4)
    canvas.save(path, quality=85)


work = sys.argv[1]
for slot, terms in zip(sys.argv[2::2], sys.argv[3::2]):
    try:
        items = search(terms)
    except RuntimeError as error:
        print(slot, "failed:", error)
        continue
    json.dump(items, open(f"{work}/{slot}.json", "w"), indent=1)
    sheet(items, f"{work}/{slot}.jpg")
    print(slot, len(items))
    time.sleep(1)
