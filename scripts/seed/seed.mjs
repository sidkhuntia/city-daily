/**
 * Loads content/<slug>.json into Convex and builds the curated first edition.
 *
 *   node scripts/seed/seed.mjs [--prod] [--force] [--no-publish] [slug ...]
 *
 * With no slug, every file in content/ is seeded. Safe to re-run: rows are
 * upserted, unchanged recordings are not re-uploaded and narration is cached.
 * --force lets the curated edition replace a generated one of the same date.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const unknown = [...flags].filter(
  (f) => !["--prod", "--force", "--no-publish"].includes(f),
);
if (unknown.length > 0) throw new Error(`Unknown flag: ${unknown.join(" ")}`);

const slugs = args.filter((a) => !a.startsWith("--"));
if (slugs.length === 0) {
  slugs.push(
    ...readdirSync(join(root, "content"))
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.slice(0, -".json".length)),
  );
}

function run(fn, fnArgs = {}) {
  const out = execFileSync(
    "npx",
    [
      "convex",
      "run",
      ...(flags.has("--prod") ? ["--prod"] : []),
      fn,
      JSON.stringify(fnArgs),
    ],
    { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  ).trim();
  return out ? JSON.parse(out) : null;
}

async function uploadClips(citySlug, clips) {
  const stored = run("seed:clipHashes", { citySlug });
  for (const { file, ...clip } of clips) {
    const bytes = readFileSync(join(root, file));
    const fileHash = createHash("sha256").update(bytes).digest("hex");
    let storageId;
    if (stored[clip.key] !== fileHash) {
      const response = await fetch(run("seed:uploadUrl"), {
        method: "POST",
        headers: { "Content-Type": "audio/wav" },
        body: bytes,
      });
      if (!response.ok) {
        throw new Error(`Upload of ${file} failed: ${response.status}`);
      }
      ({ storageId } = await response.json());
      console.log(`  uploaded ${file}`);
    }
    run("seed:importClip", {
      citySlug,
      clip: { ...clip, fileHash },
      ...(storageId ? { storageId } : {}),
    });
  }
  run("seed:removeClips", { citySlug, keep: clips.map((c) => c.key) });
}

async function waitForJob(jobId) {
  const deadline = Date.now() + 15 * 60 * 1000;
  let step = "";
  while (Date.now() < deadline) {
    const job = run("jobs:status", { jobId });
    if (job.status === "succeeded" || job.status === "failed") return job;
    if (job.step !== step) console.log(`  ${(step = job.step)}`);
    await new Promise((done) => setTimeout(done, 5000));
  }
  throw new Error(`Job ${jobId} did not finish in time`);
}

async function seed(slug) {
  const content = JSON.parse(
    readFileSync(join(root, "content", `${slug}.json`), "utf8"),
  );
  const { city, clips, editions, stories } = content;
  if (city.slug !== slug) {
    throw new Error(`content/${slug}.json describes "${city.slug}"`);
  }
  console.log(`${city.name}: importing`);
  run("seed:importCity", {
    city,
    voiceId: content.voiceId,
    newsQueries: content.newsQueries,
    trustedSources: content.trustedSources,
    guidePages: content.guidePages,
    ...(content.holdUntil ? { holdUntil: content.holdUntil } : {}),
    media: content.media,
    pins: content.pins,
    cards: content.cards,
    routes: content.routes,
    storiesDate: editions.localDate,
    stories,
  });
  await uploadClips(slug, clips);

  try {
    run("weather:refreshCity", { citySlug: slug });
  } catch {
    console.warn("  weather not refreshed; the cron will try again");
  }
  if (flags.has("--no-publish")) return;

  console.log(`  building the curated edition for ${editions.localDate}`);
  const started = run("seed:publishCurated", {
    citySlug: slug,
    localDate: editions.localDate,
    script: {
      teaser: editions.teaser,
      discover: editions.discover,
      today: editions.today,
    },
    ...(flags.has("--force") ? { force: true } : {}),
  });
  if (!started.started) throw new Error(`Not started: ${started.reason}`);

  const job = await waitForJob(started.jobId);
  if (job.status === "failed") throw new Error(job.error);
  console.log(
    job.editionId
      ? "  published"
      : "  not published: a newer edition is live (use --force for same day)",
  );
}

let failed = false;
for (const slug of slugs) {
  try {
    await seed(slug);
  } catch (error) {
    failed = true;
    console.error(`${slug}: ${error.message}`);
  }
}
process.exit(failed ? 1 : 0);
