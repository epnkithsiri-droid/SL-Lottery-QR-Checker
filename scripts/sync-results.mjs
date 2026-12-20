import fs from "node:fs";
import path from "node:path";

const RESULTS_PATH = path.resolve("results.json");
const existing = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8"));

if (!Array.isArray(existing)) {
  throw new Error("results.json must be a JSON array");
}

// පසුව නිල/තහවුරු කළ මූලාශ්‍රයෙන් දත්ත ගන්නා function එක මෙතනට දාන්න
async function fetchLatestDraws() {
  return [];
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
    specialColor: item.specialColor || "#dc2626"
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
