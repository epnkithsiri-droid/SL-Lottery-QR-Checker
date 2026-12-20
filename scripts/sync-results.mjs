import fs from "node:fs";
import path from "node:path";

const RESULTS_PATH = path.resolve("results.json");
const SOURCE_URL = "https://lotteryresults.lk/";
const existing = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8"));

if (!Array.isArray(existing)) {
  throw new Error("results.json must be a JSON array");
}

function appendStepSummary(report) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;

  const lines = [
    "### Lottery Source Fetch Status",
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Source | ${report.source} |`,
    `| OK | ${report.ok} |`,
    `| Status | ${report.status} |`,
    `| Elapsed (ms) | ${report.elapsedMs} |`,
    `| Bytes | ${report.bytes ?? 0} |`,
    `| Content-Type | ${report.contentType ?? "n/a"} |`,
    `| Looks Blocked | ${report.looksBlocked ?? "n/a"} |`,
    `| Has Result Markers | ${report.hasResultMarkers ?? "n/a"} |`,
    "",
  ];

  fs.appendFileSync(summaryPath, lines.join("\n"), "utf8");
}

async function fetchLatestDraws() {
  const startedAt = Date.now();

  try {
    const res = await fetch(SOURCE_URL, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SL-Lottery-Sync/1.0)",
        "Accept": "text/html,application/xhtml+xml,application/json",
      },
      signal: AbortSignal.timeout(15000),
    });

    const elapsedMs = Date.now() - startedAt;
    const contentType = res.headers.get("content-type") || "unknown";
    const html = await res.text();

    const looksBlocked =
      res.status === 403 ||
      res.status === 429 ||
      /cf-browser-verification|captcha|just a moment/i.test(html);

    const hasResultMarkers =
      /Ada Kotipathi|Jaya Sampatha|Kapruka|Ada Sampatha|Ayubo|Draw\s+\d+/i.test(html);

    const report = {
      source: SOURCE_URL,
      ok: res.ok && !looksBlocked && hasResultMarkers,
      status: res.status,
      elapsedMs,
      contentType,
      bytes: Buffer.byteLength(html, "utf8"),
      looksBlocked,
      hasResultMarkers,
    };

    console.log("FETCH_STATUS:", JSON.stringify(report));
    appendStepSummary(report);

    if (!report.ok) {
      return [];
    }

    // HTML/JSON parser එක තහවුරු කරන තුරු PR/overwrite වැළැක්වීමට [] return කරයි
    return [];
  } catch (err) {
    const report = {
      source: SOURCE_URL,
      ok: false,
      status: 0,
      elapsedMs: Date.now() - startedAt,
      error: err?.message || String(err),
    };

    console.error("FETCH_STATUS:", JSON.stringify(report));
    appendStepSummary(report);
    return [];
  }
}

function validateEntry(entry) {
  for (const key of ["name", "draw", "date", "winning_numbers"]) {
    if (!entry[key] || !String(entry[key]).trim()) {
      throw new Error(`Missing ${key} in draw ${entry.draw || "unknown"}`);
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
    throw new Error(`Invalid date for draw ${entry.draw}: ${entry.date}`);
  }
}

const incoming = await fetchLatestDraws();
const seenDraws = new Set(existing.map(item => String(item.draw).trim()));
let addedCount = 0;

for (const item of incoming) {
  validateEntry(item);
  const drawKey = String(item.draw).trim();
  if (seenDraws.has(drawKey)) continue;

  existing.push({
    ...item,
    draw: drawKey,
    letterColor: item.letterColor || "#111827",
    specialNumbers: Array.isArray(item.specialNumbers) ? item.specialNumbers : [],
    specialColor: item.specialColor || "#dc2626",
  });
  seenDraws.add(drawKey);
  addedCount += 1;
}

if (addedCount > 0) {
  fs.writeFileSync(RESULTS_PATH, JSON.stringify(existing, null, 2) + "\n", "utf8");
  console.log(`Added ${addedCount} new draw entries.`);
} else {
  console.log("No new draw entries to add.");
}
