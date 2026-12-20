import fs from "node:fs";
import path from "node:path";

const RESULTS_PATH = path.resolve("results.json");
const SOURCE_URL = "https://lotteryresults.lk/";
const DRY_RUN = false; // PR review හරහා verify කරන නිසා false තියන්න
const MAX_DRAW_PAGES = 10; // එක run එකකදී check කරන උපරිම අලුත් draw pages ගණන

const existing = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8"));
if (!Array.isArray(existing)) {
  throw new Error("results.json must be a JSON array");
}

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; SL-Lottery-Sync/1.0)",
  "Accept": "text/html,application/xhtml+xml,application/json",
};

const KNOWN_PROVIDERS = {
  "ada-kotipathi": { name: "Ada Kotipathi", provider: "DLB" },
  "jaya-sampatha": { name: "Jaya Sampatha", provider: "DLB" },
  "kapruka": { name: "Kapruka", provider: "DLB" },
  "shanida": { name: "Shanida", provider: "DLB" },
  "super-ball": { name: "Super Ball", provider: "DLB" },
  "lagna-wasana": { name: "Lagna Wasana", provider: "DLB" },
  "sasiri": { name: "Sasiri", provider: "DLB" },
  "jayoda": { name: "Jayoda", provider: "DLB" },
  "suba-dawusak": { name: "Suba-dawusak", provider: "NLB" },
  "mahajana-sampatha": { name: "Mahajana Sampatha", provider: "NLB" },
  "govisetha": { name: "Govisetha", provider: "NLB" },
  "mega-power": { name: "Mega Power", provider: "NLB" },
  "dhana-nidhanaya": { name: "Dhana Nidhanaya", provider: "NLB" },
  "ada-sampatha": { name: "Ada Sampatha", provider: "NLB" },
  "handahana": { name: "Handahana", provider: "NLB" },
  "lucky-7": { name: "Lucky 7", provider: "NLB" },
};

function appendStepSummary(report, parsedDraws = [], addedCount = 0) {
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
    `| Dry Run | ${DRY_RUN} |`,
    `| Unique Draw Links Found | ${report.linksFound ?? 0} |`,
    `| Parsed Draws | ${parsedDraws.length} |`,
    `| Added Entries | ${addedCount} |`,
    "",
  ];

  if (parsedDraws.length > 0) {
    lines.push("#### Parsed Draws Preview", "");
    lines.push("| Provider | Name | Draw | Date | Letter | Winning Numbers |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    for (const d of parsedDraws) {
      lines.push(
        `| ${d.provider || "-"} | ${d.name} | ${d.draw} | ${d.date} | ${d.letter || "-"} | ${d.winning_numbers} |`
      );
    }
    lines.push("");
  }

  fs.appendFileSync(summaryPath, lines.join("\n"), "utf8");
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toIsoDate(rawDate) {
  if (!rawDate) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) return rawDate.trim();
  const parsed = new Date(rawDate.trim());
  if (Number.isNaN(parsed.getTime())) return "";
  const y = parsed.getUTCFullYear();
  const m = String(parsed.getUTCMonth() + 1).padStart(2, "0");
  const d = String(parsed.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function extractUniqueDrawLinks(html) {
  const linkRegex =
    /https?:\/\/lotteryresults\.lk\/results\/([a-z0-9-]+)\/draw-(\d+)\//gi;
  const map = new Map();

  let m;
  while ((m = linkRegex.exec(html)) !== null) {
    const slug = m[1].toLowerCase();
    const draw = m[2];
    const key = `${slug}|${draw}`;
    if (!map.has(key)) {
      map.set(key, {
        slug,
        draw,
        url: `https://lotteryresults.lk/results/${slug}/draw-${draw}/`,
      });
    }
  }
  return Array.from(map.values());
}

function titleFromSlug(slug) {
  return slug
    .split("-")
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function parseDrawPage(html, link) {
  const text = stripTags(html);
  const meta = KNOWN_PROVIDERS[link.slug] || {};
  const name = meta.name || titleFromSlug(link.slug);

  let provider = meta.provider || "";
  if (!provider) {
    if (/\bDLB\b/i.test(text)) provider = "DLB";
    else if (/\bNLB\b/i.test(text)) provider = "NLB";
  }

  // Date: "Dec 19, 2026" හෝ "2026-12-19"
  const dateMatch =
    text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+\d{4}\b/i) ||
    text.match(/\b\d{4}-\d{2}-\d{2}\b/);
  const date = toIsoDate(dateMatch ? dateMatch[0] : "");

  // Winning numbers + optional letter: Draw page එකේ 2-digit හෝ 1-digit balls group එක
  let letter = "";
  let winning_numbers = "";

  // Pattern 1: "H 04 30 38 43" හෝ "H 8 7 3 2"
  const letterAndNums = text.match(
    new RegExp(`Draw\\s+${link.draw}[\\s\\S]{0,160}?\\b([A-Z])\\s+((?:\\d{1,2}\\s+){2,5}\\d{1,2})\\b`)
  );
  if (letterAndNums) {
    letter = letterAndNums[1];
    winning_numbers = letterAndNums[2].trim();
  } else {
    // Pattern 2: Letter නැති draws (උදා: "17 19 39")
    const onlyNums = text.match(
      new RegExp(`Draw\\s+${link.draw}[\\s\\S]{0,160}?\\b((?:\\d{1,2}\\s+){2,5}\\d{1,2})\\b`)
    );
    if (onlyNums) {
      winning_numbers = onlyNums[1].trim();
    }
  }

  if (!date || !winning_numbers) {
    return null;
  }

  return {
    name,
    provider: provider || "DLB",
    draw: String(link.draw).trim(),
    date,
    ...(letter ? { letter } : {}),
    winning_numbers,
    letterColor: "#111827",
    specialNumbers: [],
    specialColor: "#dc2626",
  };
}

async function fetchLatestDraws() {
  const startedAt = Date.now();

  try {
    const res = await fetch(SOURCE_URL, {
      headers: HEADERS,
      signal: AbortSignal.timeout(15000),
    });

    const elapsedMs = Date.now() - startedAt;
    const html = await res.text();
    const looksBlocked =
      res.status === 403 ||
      res.status === 429 ||
      /cf-browser-verification|captcha|just a moment/i.test(html);

    const links = res.ok && !looksBlocked ? extractUniqueDrawLinks(html) : [];
    const report = {
      source: SOURCE_URL,
      ok: res.ok && !looksBlocked && links.length > 0,
      status: res.status,
      elapsedMs,
      bytes: Buffer.byteLength(html, "utf8"),
      linksFound: links.length,
    };

    console.log("FETCH_STATUS:", JSON.stringify(report));

    if (!report.ok) {
      return { report, draws: [] };
    }

    const existingKeys = new Set(
      existing.map(item => `${item.provider || ""}|${item.name}|${String(item.draw).trim()}`)
    );

    const draws = [];
    for (const link of links.slice(0, MAX_DRAW_PAGES)) {
      const meta = KNOWN_PROVIDERS[link.slug] || {};
      const guessName = meta.name || titleFromSlug(link.slug);
      const guessProvider = meta.provider || "DLB";
      const guessKey = `${guessProvider}|${guessName}|${link.draw}`;
      if (existingKeys.has(guessKey)) continue;

      try {
        const dRes = await fetch(link.url, {
          headers: HEADERS,
          signal: AbortSignal.timeout(15000),
        });
        if (!dRes.ok) continue;
        const dHtml = await dRes.text();
        const entry = parseDrawPage(dHtml, link);
        if (entry) {
          draws.push(entry);
          console.log("PARSED_DRAW:", JSON.stringify(entry));
        } else {
          console.log("SKIPPED_DRAW:", JSON.stringify({ url: link.url, reason: "incomplete_parse" }));
        }
      } catch (err) {
        console.warn("DRAW_FETCH_ERROR:", link.url, err?.message || String(err));
      }
    }

    return { report, draws };
  } catch (err) {
    const report = {
      source: SOURCE_URL,
      ok: false,
      status: 0,
      elapsedMs: Date.now() - startedAt,
      error: err?.message || String(err),
    };
    console.error("FETCH_STATUS:", JSON.stringify(report));
    return { report, draws: [] };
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

const { report, draws: incoming } = await fetchLatestDraws();
const seenDraws = new Set(
  existing.map(item => `${item.provider || ""}|${item.name}|${String(item.draw).trim()}`)
);
let addedCount = 0;

if (!DRY_RUN) {
  for (const item of incoming) {
    validateEntry(item);
    const drawKey = String(item.draw).trim();
    const uniqueKey = `${item.provider || ""}|${item.name}|${drawKey}`;
    if (seenDraws.has(uniqueKey)) continue;

    existing.push({
      ...item,
      draw: drawKey,
      letterColor: item.letterColor || "#111827",
      specialNumbers: Array.isArray(item.specialNumbers) ? item.specialNumbers : [],
      specialColor: item.specialColor || "#dc2626",
    });
    seenDraws.add(uniqueKey);
    addedCount += 1;
  }
}

appendStepSummary(report, incoming, addedCount);

if (addedCount > 0) {
  fs.writeFileSync(RESULTS_PATH, JSON.stringify(existing, null, 2) + "\n", "utf8");
  console.log(`Added ${addedCount} new draw entries.`);
} else {
  console.log("No new draw entries to add.");
}
