// Checks content/*.json: references resolve, files exist, coordinates are near
// the city, scripts fit their length. usage: node scripts/content/validate.mjs [slug...]
import { existsSync, readFileSync, readdirSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const path = (p) => new URL(p, root);
const slugs = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync(path("content/"))
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.slice(0, -5));

const CHAPTERS = ["today", "getting-around", "stay", "eat", "living"];
const LICENSES = /^(CC0|Public domain|PD|CC BY(-SA)? \d\.\d)/i;
const km = ([lon1, lat1], [lon2, lat2]) =>
  Math.hypot(
    (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180)),
    lat2 - lat1,
  ) * 111.32;

let failures = 0;
for (const slug of slugs) {
  const c = JSON.parse(readFileSync(path(`content/${slug}.json`), "utf8"));
  const errors = [];
  const check = (ok, message) => ok || errors.push(message);

  const index = (list, label) => {
    const keys = new Set(list.map((x) => x.key));
    check(keys.size === list.length, `duplicate ${label} key`);
    return keys;
  };
  const media = index(c.media, "media");
  const pins = index(c.pins, "pin");
  const cards = index(c.cards, "card");
  const routes = index(c.routes, "route");
  const clips = index(c.clips, "clip");
  const stories = index(c.stories, "story");
  const ref = (value, set, label) =>
    value === undefined ||
    check(set.has(value), `${label}: unknown "${value}"`);
  const source = (s, label) => {
    check(
      s?.title && s?.publisher && /^https:\/\//.test(s?.url ?? ""),
      `${label}: incomplete source`,
    );
    check(
      !s?.publishedAt || /^\d{4}-\d{2}-\d{2}$/.test(s.publishedAt),
      `${label}: bad publishedAt`,
    );
    check(
      !s?.retrievedAt || !Number.isNaN(Date.parse(s.retrievedAt)),
      `${label}: bad retrievedAt`,
    );
  };
  const near = (point, label, limit = 40) =>
    check(
      km(c.city.center, point) <= limit,
      `${label}: ${km(c.city.center, point).toFixed(1)} km from centre`,
    );

  check(c.city.slug === slug, "city.slug differs from file name");
  ref(c.city.heroMediaKey, media, "city.heroMediaKey");
  check(c.pins.length <= 12, `${c.pins.length} pins (max 12)`);

  for (const m of c.media) {
    for (const file of [m.src, m.srcSmall])
      check(
        existsSync(path(`public${file}`)),
        `media ${m.key}: missing public${file}`,
      );
    check(
      LICENSES.test(m.license) && !/\b(NC|ND)\b/.test(m.license),
      `media ${m.key}: licence ${m.license}`,
    );
    for (const field of ["alt", "author", "sourceUrl", "modifications"])
      check(m[field], `media ${m.key}: empty ${field}`);
    check(m.width > 0 && m.height > 0, `media ${m.key}: size`);
  }
  for (const p of c.pins) {
    near(p.coordinates, `pin ${p.key}`);
    ref(p.mediaKey, media, `pin ${p.key}.mediaKey`);
    source(p.source, `pin ${p.key}`);
    check(
      /^https:\/\//.test(p.coordinateSource),
      `pin ${p.key}: coordinateSource`,
    );
  }
  for (const x of c.cards) {
    check(CHAPTERS.includes(x.chapter), `card ${x.key}: chapter`);
    ref(x.pinKey, pins, `card ${x.key}.pinKey`);
    ref(x.mediaKey, media, `card ${x.key}.mediaKey`);
    source(x.source, `card ${x.key}`);
  }
  for (const r of c.routes) {
    check(
      r.coordinates.length >= 2 && r.coordinates.length <= 200,
      `route ${r.key}: ${r.coordinates.length} points`,
    );
    r.coordinates.forEach((point) => near(point, `route ${r.key}`));
    source(r.source, `route ${r.key}`);
  }
  for (const s of c.stories) {
    ref(s.pinKey, pins, `story ${s.key}.pinKey`);
    ref(s.affectsPinKey, pins, `story ${s.key}.affectsPinKey`);
    source(s.source, `story ${s.key}`);
    check(s.sourceExcerpt, `story ${s.key}: sourceExcerpt`);
    check(
      (s.eventEnd ?? s.eventStart ?? "9999") >= c.editions.localDate,
      `story ${s.key}: event already over`,
    );
  }
  for (const k of c.clips) {
    ref(k.pinKey, pins, `clip ${k.key}.pinKey`);
    if (!existsSync(path(k.file))) {
      errors.push(`clip ${k.key}: missing ${k.file}`);
      continue;
    }
    const wav = readFileSync(path(k.file));
    const fmt = wav.indexOf("fmt ");
    check(
      wav.readUInt16LE(fmt + 8) === 1 &&
        wav.readUInt16LE(fmt + 10) === 1 &&
        wav.readUInt32LE(fmt + 12) === 24000 &&
        wav.readUInt16LE(fmt + 22) === 16,
      `clip ${k.key}: not 24 kHz mono 16-bit PCM`,
    );
  }

  const summary = [];
  for (const [mode, [min, max]] of Object.entries({
    discover: [150, 200],
    today: [70, 110],
  })) {
    let words = 0;
    c.editions[mode].forEach((line, i) => {
      const at = `${mode}[${i}]`;
      check(CHAPTERS.includes(line.chapter), `${at}: chapter`);
      ref(line.cardKey, cards, `${at}.cardKey`);
      ref(line.pinKey, pins, `${at}.pinKey`);
      ref(line.mediaKey, media, `${at}.mediaKey`);
      ref(line.routeKey, routes, `${at}.routeKey`);
      ref(line.storyKey, stories, `${at}.storyKey`);
      ref(line.clipKey, clips, `${at}.clipKey`);
      if (line.cardKey) {
        check(
          line.text === c.cards.find((x) => x.key === line.cardKey)?.narration,
          `${at}: text differs from card narration`,
        );
      }
      if (line.speaker === "local") {
        const clip = c.clips.find((x) => x.key === line.clipKey);
        check(
          clip && line.text === clip.datasetTranscript,
          `${at}: local text must be the clip transcript`,
        );
      }
      words += line.text.split(/\s+/).filter(Boolean).length;
    });
    check(
      words >= min && words <= max,
      `${mode}: ${words} words (want ${min}-${max})`,
    );
    summary.push(`${mode} ${words} words`);
  }

  failures += errors.length;
  console.log(
    `${slug}: ${errors.length ? "FAIL" : "ok"} (${c.pins.length} pins, ${c.media.length} photos, ${summary.join(", ")})`,
  );
  errors.forEach((e) => console.log(`  - ${e}`));
}
process.exit(failures ? 1 : 0);
