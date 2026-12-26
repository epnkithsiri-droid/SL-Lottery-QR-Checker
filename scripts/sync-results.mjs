import fs from "node:fs";
import path from "node:path";

const RESULTS_PATH = path.resolve("results.json");
const MANUAL_SECOND_CHANCE_PATH = path.resolve("data/manual-second-chance.json");

function loadManualSecondChance() {
  try {
    if (!fs.existsSync(MANUAL_SECOND_CHANCE_PATH)) return {};
    const raw = JSON.parse(fs.readFileSync(MANUAL_SECOND_CHANCE_PATH, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch (err) {
    console.warn("MANUAL_SECOND_CHANCE_LOAD_ERROR:", err?.message || String(err));
    return {};
  }
}

const manualSecondChance = loadManualSecondChance();
const SOURCE_URLS = [
  "https://lotteryresults.lk/dlb-lottery-results/",
  "https://lotteryresults.lk/nlb-lottery-results/",
  "https://lotteryresults.lk/",
];
const DRY_RUN = false;
const MAX_DRAW_PAGES = 60;

const existing = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8"));
if (!Array.isArray(existing)) {
  throw new Error("results.json must be a JSON array");
}

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,si;q=0.8",
  "Referer": "https://lotteryresults.lk/",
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
  "waasi": { name: "Waasi", provider: "DLB" },
  "supiri-dhana-sampatha": { name: "Supiri Dhana Sampatha", provider: "DLB" },
  "suba-dawusak": { name: "Suba-dawusak", provider: "NLB" },
  "mahajana-sampatha": { name: "Mahajana Sampatha", provider: "NLB" },
  "govisetha": { name: "Govisetha", provider: "NLB" },
  "mega-power": { name: "Mega Power", provider: "NLB" },
  "dhana-nidhanaya": { name: "Dhana Nidhanaya", provider: "NLB" },
  "ada-sampatha": { name: "Ada Sampatha", provider: "NLB" },
  "handahana": { name: "Handahana", provider: "NLB" },
  "nlb-jaya": { name: "NLB Jaya", provider: "NLB" },
  "ayubo": { name: "Ayubo", provider: "NLB" },
  "lucky-7": { name: "Lucky 7", provider: "NLB" },
};

const NAME_ALIASES = {
  "වාසි": "Waasi",
  "කප්රුක": "Kapruka",
  "සුපිරි ධන සම්පත": "Supiri Dhana Sampatha",
  "ලග්න වාසනාව": "Lagna Wasana",
  "lagna wasanawa": "Lagna Wasana",
  "sanida": "Shanida",
  "sanida wasanawa": "Shanida",
  "suba dawasak": "Suba-dawusak",
  "suba dawusak": "Suba-dawusak",
};

const ZODIAC_PAIRS = [
  ["Aries", "මේෂ"],
  ["Taurus", "වෘෂභ"],
  ["Gemini", "මිථුන"],
  ["Cancer", "කටක"],
  ["Leo", "සිංහ"],
  ["Virgo", "කන්‍යා"],
  ["Libra", "තුලා"],
  ["Scorpio", "වෘශ්චික"],
  ["Sagittarius", "ධනු"],
  ["Capricorn", "මකර"],
  ["Aquarius", "කුම්භ"],
  ["Pisces", "මීන"],
];

function canonicalName(name = "") {
  const trimmed = String(name).trim();
  const lower = trimmed.toLowerCase();
  return NAME_ALIASES[trimmed] || NAME_ALIASES[lower] || trimmed;
}

function normalizeDrawKey(draw) {
  const s = String(draw ?? "").trim();
  const stripped = s.replace(/^0+/, "");
  return stripped || (s ? "0" : "");
}

function makeRecordKey(item) {
  const name = canonicalName(item.name || "").toLowerCase();
  const draw = normalizeDrawKey(item.draw);
  return `${name}|${draw}`;
}

function hasZodiacDraw(name = "") {
  const lower = String(name).toLowerCase();
  return lower.includes("lagna") || lower.includes("wasana") || lower.includes("handahana");
}

function isLetterRequiredDraw(name = "") {
  const lower = String(name).toLowerCase();
  return lower === "super ball" || lower === "shanida" || lower === "nlb jaya";
}

function isAdaSampathaDraw(name = "") {
  return String(name).toLowerCase().includes("ada sampatha");
}

function isFiveDigitSpecialPattern(val) {
  const s = String(val || "").trim();
  return /^\d(?:\s*\d){4}$/.test(s);
}

function normalizeFiveDigitArray(val) {
  if (Array.isArray(val)) {
    const cleaned = val.map((v) => String(v).trim()).filter((v) => /^\d$/.test(v));
    return cleaned.length === 5 ? cleaned : [];
  }
  const s = String(val || "").trim();
  if (!isFiveDigitSpecialPattern(s)) return [];
  return s.includes(" ") ? s.split(/\s+/) : s.split("");
}

function applyManualSecondChance(entry) {
  if (!entry || !manualSecondChance) return entry;
  if (isAdaSampathaDraw(entry.name) || canonicalName(entry.name) === "NLB Jaya") {
    return entry;
  }
  const keys = [
    `${entry.name}|${entry.draw}|${entry.date}`,
    `${entry.name}|${entry.draw}`,
  ];
  const matched = keys
    .map((k) => manualSecondChance[k])
    .find((v) => v && Array.isArray(v.digits) && v.digits.length);
  if (!matched) return entry;

  const digits = matched.digits.map((d) => String(d).trim()).filter(Boolean);
  entry.secondChance = {
    label: matched.label || "Lucky Chance / 2nd Chance",
    digits,
  };
  return entry;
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
  const clean = String(rawDate).trim().replace(/\./g, "-");
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return "";
  const y = parsed.getUTCFullYear();
  const m = String(parsed.getUTCMonth() + 1).padStart(2, "0");
  const d = String(parsed.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function extractUniqueDrawLinks(html, defaultProvider = "") {
  const linkRegex =
    /(?:https?:\/\/lotteryresults\.lk)?\/results\/([a-z0-9-]+)\/draw-(\d+)\/?/gi;
  const map = new Map();

  let m;
  while ((m = linkRegex.exec(html)) !== null) {
    const slug = m[1].toLowerCase();
    const draw = m[2];
    const key = `${slug}|${normalizeDrawKey(draw)}`;
    if (!map.has(key)) {
      map.set(key, {
        slug,
        draw,
        providerHint: KNOWN_PROVIDERS[slug]?.provider || defaultProvider,
        url: `https://lotteryresults.lk/results/${slug}/draw-${draw}/`,
      });
    }
  }
  return Array.from(map.values());
}

function titleFromSlug(slug) {
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function extractZodiac(html, text, name = "", draw = "") {
  if (!hasZodiacDraw(name)) return "";

  const scopedMatch =
    text.match(new RegExp(`Draw\\s+${draw}[\\s\\S]{0,450}`, "i"))?.[0] || text;

  for (const [en, si] of ZODIAC_PAIRS) {
    if (new RegExp(`\\b${en}\\s*\\/\\s*${si}`, "i").test(scopedMatch)) {
      return `${en} / ${si}`;
    }
  }
  for (const [en, si] of ZODIAC_PAIRS) {
    if (new RegExp(`\\b${en}\\b`, "i").test(scopedMatch) || scopedMatch.includes(si)) {
      return `${en} / ${si}`;
    }
  }
  for (const [en, si] of ZODIAC_PAIRS) {
    if (new RegExp(`\\b${en}\\b`, "i").test(html) || html.includes(si)) {
      return `${en} / ${si}`;
    }
  }
  return "";
}

function extractSpecialNumbers(html, text) {
  const ctxMatch =
    text.match(/(?:Special\s*Draw|Lucky\s*Chance|2nd\s*Chance|විශේෂ\s*අංකය|25,000|50,000)[\s\S]{0,160}?(\d(?:\s+\d){4}|\b\d{5}\b)/i) ||
    html.match(/(?:special[-_]?draw|lucky[-_]?chance|second[-_]?chance)[\s\S]{0,240}?(\d(?:\s+\d){4}|\b\d{5}\b)/i);

  if (!ctxMatch) {
    return { special_number: "", specialNumbers: [] };
  }

  const digits = normalizeFiveDigitArray(ctxMatch[1]);
  if (digits.length !== 5) {
    return { special_number: "", specialNumbers: [] };
  }

  return {
    special_number: digits.join(" "),
    specialNumbers: digits,
  };
}

function extractPromotionalNumbers(text, name = "") {
  if (!String(name).toLowerCase().includes("suba")) return [];

  const promo1 =
    text.match(/Promotional\s*No\.?\s*1[:\s-]*((?:\d\s*){3,6})/i)?.[1]
      ?.replace(/\s+/g, " ")
      .trim() || "";

  const promo2 =
    text.match(/Promotional\s*No\.?\s*2[:\s-]*((?:\d\s*){2,5})/i)?.[1]
      ?.replace(/\s+/g, " ")
      .trim() || "";

  return [promo1, promo2].filter(Boolean);
}

function extractTrailingSpecialBall(html, winningNumbers, name = "", draw = "") {
  const lowerName = String(name).toLowerCase();
  if (isAdaSampathaDraw(lowerName) || lowerName === "nlb jaya") return "";

  const cleanWin = String(winningNumbers || "").replace(/-/g, " ").trim();
  const parts = cleanWin ? cleanWin.split(/\s+/).filter(Boolean) : [];

  const tagRegex =
    /<(?:span|div|li|button)([^>]*)>(\s*\d{1,2}\s*)<\/(?:span|div|li|button)>/gi;

  let matchedBall = "";
  let m;
  while ((m = tagRegex.exec(html)) !== null) {
    const attrs = m[1] || "";
    const val = String(m[2] || "").trim();
    if (!/^\d{1,2}$/.test(val)) continue;

    const looksSpecial =
      /(?:bonus|special|power|extra|last|pink|rose|red|highlight)/i.test(attrs) ||
      /(?:#fda4af|#fbcfe8|#fb7185|#dc2626|#e11d48|#9f1239|rgb\(225,\s*29,\s*72\)|rgb\(220,\s*38,\s*38\))/i.test(attrs);

    if (looksSpecial) {
      matchedBall = val.padStart(2, "0");
    }
  }

  if (matchedBall) return matchedBall;

  const numericParts = parts.filter((p) => /^\d{1,2}$/.test(p));
  if (lowerName.includes("kapruka") && numericParts.length >= 5) {
    return numericParts[numericParts.length - 1];
  }
  if (
    lowerName.includes("waasi") &&
    numericParts.length >= 3 &&
    !["76", "77"].includes(normalizeDrawKey(draw))
  ) {
    return numericParts[numericParts.length - 1];
  }
  if (lowerName.includes("mega power") && numericParts.length >= 2) {
    return numericParts[0].padStart(2, "0");
  }

  return "";
}

function extractBallsFromHtml(html) {
  const balls = [];
  const tagRegex =
    /<(?:span|div|li|button)([^>]*)>(\s*[A-Za-z0-9]{1,3}\s*)<\/(?:span|div|li|button)>/gi;
  let m;
  while ((m = tagRegex.exec(html)) !== null) {
    const attrs = m[1] || "";
    const val = String(m[2] || "").trim();
    if (!/^(?:[A-Z]|\d{1,2})$/.test(val)) continue;
    if (/ball|num|number|circle|badge|letter|draw/i.test(attrs)) {
      balls.push(val);
    }
  }
  return balls;
}

function extractAdaSampathaRows(html, text) {
  const rowMatches = [];
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = trRegex.exec(html)) !== null) {
    const rowText = stripTags(m[1]);
    const nums = rowText.match(/\b\d{1,2}\b/g);
    if (nums && nums.length >= 2 && nums.length <= 4) {
      rowMatches.push(nums);
    }
  }

  const validRows = rowMatches.filter((r) => r.length <= 4).slice(0, 3);
  const letterMatch =
    html.match(/<(?:span|div|li|button)[^>]*>\s*([A-Z])\s*<\/(?:span|div|li|button)>/i)?.[1] ||
    text.match(/\bDraw\s+\d+[\s\S]{0,220}?\b([A-Z])\b/i)?.[1] ||
    "";

  if (validRows.length >= 2) {
    const flat = validRows.flat().join(" ");
    return {
      letter: letterMatch.toUpperCase(),
      winning_numbers: flat,
      subDraws: validRows,
    };
  }

  return null;
}

function parseDrawPage(html, link) {
  const text = stripTags(html);
  const meta = KNOWN_PROVIDERS[link.slug] || {};
  const name = canonicalName(meta.name || titleFromSlug(link.slug));

  let provider = meta.provider || link.providerHint || "";
  if (!provider) {
    if (/\bNLB\b/i.test(text)) provider = "NLB";
    else if (/\bDLB\b/i.test(text)) provider = "DLB";
  }

  const dateMatch =
    text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+\d{4}\b/i) ||
    text.match(/\b\d{4}-\d{2}-\d{2}\b/);
  const date = toIsoDate(dateMatch ? dateMatch[0] : "");

  let letter = "";
  let winning_numbers = "";
  let subDraws = undefined;

  if (isAdaSampathaDraw(name)) {
    const ada = extractAdaSampathaRows(html, text);
    if (ada) {
      letter = ada.letter;
      winning_numbers = ada.winning_numbers;
      subDraws = ada.subDraws;
    }
  }

  if (!winning_numbers) {
    const htmlBalls = extractBallsFromHtml(html);
    const firstLetter = htmlBalls.find((b) => /^[A-Z]$/.test(b)) || "";
    const ballNums = htmlBalls.filter((b) => /^\d{1,2}$/.test(b));
    if (ballNums.length >= 3 && ballNums.length <= 6) {
      letter = firstLetter;
      winning_numbers = ballNums.join(" ");
    }
  }

  if (!winning_numbers) {
    const letterAndNums = text.match(
      new RegExp(`Draw\\s+${link.draw}[\\s\\S]{0,220}?\\b([A-Z])\\s+((?:\\d{1,2}\\s+){2,5}\\d{1,2})\\b`)
    );
    if (letterAndNums) {
      letter = letterAndNums[1];
      winning_numbers = letterAndNums[2].trim();
    } else {
      const onlyNums = text.match(
        new RegExp(`Draw\\s+${link.draw}[\\s\\S]{0,220}?\\b((?:\\d{1,2}\\s+){2,5}\\d{1,2})\\b`)
      );
      if (onlyNums) {
        winning_numbers = onlyNums[1].trim();
      }
    }
  }

  if (!date || !winning_numbers) {
    return null;
  }

  const zodiac = extractZodiac(html, text, name, link.draw);
  const { special_number, specialNumbers: baseSpecialNumbers } = extractSpecialNumbers(html, text);
  const trailingBall = extractTrailingSpecialBall(html, winning_numbers, name, link.draw);
  const promotionalNumbers = extractPromotionalNumbers(text, name);
  const isAdaSampatha = isAdaSampathaDraw(name);
  const isNlbJaya = name === "NLB Jaya";
  const specialNumbers = isAdaSampatha || isNlbJaya ? [] : [...baseSpecialNumbers];

  if (trailingBall) {
    const normTrailing = trailingBall.replace(/^0+/, "") || "0";
    const exists = specialNumbers.some(
      (n) => (String(n).trim().replace(/^0+/, "") || "0") === normTrailing
    );
    if (!exists) {
      specialNumbers.push(trailingBall);
    }
  }

  const isKapruka = name.toLowerCase().includes("kapruka");
  const isWaasi = name.toLowerCase().includes("waasi");

  return {
    name,
    provider: provider || "DLB",
    draw: String(link.draw).trim(),
    date,
    ...(zodiac ? { zodiac } : {}),
    ...(!zodiac && letter ? { letter } : {}),
    winning_numbers,
    ...(Array.isArray(subDraws) && subDraws.length ? { subDraws } : {}),
    ...(special_number && !isKapruka && !isWaasi && !isAdaSampatha && !isNlbJaya
      ? { special_number }
      : {}),
    letterColor: "#111827",
    specialNumbers,
    ...(promotionalNumbers.length ? { promotionalNumbers } : {}),
    specialColor: isKapruka ? "#fb7185" : null,
  };
}

async function fetchLatestDraws() {
  const startedAt = Date.now();

  const results = await Promise.allSettled(
    SOURCE_URLS.map(async (url) => {
      const res = await fetch(url, {
        headers: HEADERS,
        signal: AbortSignal.timeout(15000),
      });
      const html = await res.text();
      return { url, ok: res.ok, status: res.status, html };
    })
  );

  const dlbLinks = [];
  const nlbLinks = [];
  const otherLinks = [];
  const seen = new Set();

  let totalBytes = 0;
  let anyOk = false;
  let primaryStatus = 0;
  const sourceStatuses = {};

  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    const { url, ok, status, html } = r.value;
    sourceStatuses[url] = status;
    if (!primaryStatus) primaryStatus = status;

    const blocked =
      status === 403 ||
      status === 429 ||
      /cf-browser-verification|captcha|just a moment/i.test(html);

    if (ok && !blocked) {
      anyOk = true;
      totalBytes += Buffer.byteLength(html, "utf8");

      const hint = url.includes("nlb") ? "NLB" : url.includes("dlb") ? "DLB" : "";
      for (const link of extractUniqueDrawLinks(html, hint)) {
        const key = `${link.slug}|${normalizeDrawKey(link.draw)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        if (link.providerHint === "NLB") nlbLinks.push(link);
        else if (link.providerHint === "DLB") dlbLinks.push(link);
        else otherLinks.push(link);
      }
    }
  }

  const balancedLinks = [];
  const maxLen = Math.max(dlbLinks.length, nlbLinks.length, otherLinks.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < dlbLinks.length) balancedLinks.push(dlbLinks[i]);
    if (i < nlbLinks.length) balancedLinks.push(nlbLinks[i]);
    if (i < otherLinks.length) balancedLinks.push(otherLinks[i]);
  }

  const report = {
    source: SOURCE_URLS.join(" | "),
    ok: anyOk && balancedLinks.length > 0,
    status: primaryStatus || 0,
    sourceStatuses,
    elapsedMs: Date.now() - startedAt,
    bytes: totalBytes,
    linksFound: balancedLinks.length,
    dlbLinks: dlbLinks.length,
    nlbLinks: nlbLinks.length,
  };

  console.log("FETCH_STATUS:", JSON.stringify(report));

  if (!report.ok) {
    return { report, draws: [] };
  }

  const existingByKey = new Map(existing.map((item) => [makeRecordKey(item), item]));
  const draws = [];

  for (const link of balancedLinks.slice(0, MAX_DRAW_PAGES)) {
    const meta = KNOWN_PROVIDERS[link.slug] || {};
    const guessName = canonicalName(meta.name || titleFromSlug(link.slug));
    const guessKey = `${guessName.toLowerCase()}|${normalizeDrawKey(link.draw)}`;
    const prev = existingByKey.get(guessKey);

    const needsRefresh =
      !prev ||
      (isLetterRequiredDraw(guessName) && !String(prev.letter || "").trim()) ||
      (isAdaSampathaDraw(guessName) &&
        (!Array.isArray(prev.subDraws) ||
          prev.subDraws.length < 2 ||
          Boolean(prev.special_number) ||
          (Array.isArray(prev.specialNumbers) && prev.specialNumbers.length > 0))) ||
      (guessName === "NLB Jaya" &&
        (Boolean(prev.special_number) ||
          (Array.isArray(prev.specialNumbers) && prev.specialNumbers.length > 0))) ||
      ((guessName === "Super Ball" || guessName === "Shanida") &&
        normalizeFiveDigitArray(prev.specialNumbers).length !== 5 &&
        !isFiveDigitSpecialPattern(prev.special_number)) ||
      (hasZodiacDraw(guessName) && !String(prev.zodiac || prev.letter || "").trim());

    if (!needsRefresh) continue;

    try {
      const dRes = await fetch(link.url, {
        headers: HEADERS,
        signal: AbortSignal.timeout(15000),
      });
      if (!dRes.ok) continue;
      const dHtml = await dRes.text();
      const entry = parseDrawPage(dHtml, link);
      if (entry) {
        applyManualSecondChance(entry);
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

function mergeNormalizedRecord(incomingItem, prevItem) {
  const prev = prevItem || {};
  const name = canonicalName(incomingItem.name || prev.name || "");
  const provider = incomingItem.provider || prev.provider || "DLB";
  const draw = String(incomingItem.draw || prev.draw || "").trim();
  const date = incomingItem.date || prev.date;

  const isZodiacDraw = hasZodiacDraw(name);
  const rawZodiac = String(incomingItem.zodiac || prev.zodiac || "").trim();
  const rawLetter = String(incomingItem.letter || prev.letter || "").trim();
  const zodiac = isZodiacDraw ? rawZodiac || rawLetter : "";
  const letter = isZodiacDraw ? rawLetter || rawZodiac : rawLetter;

  const isKapruka = name.toLowerCase().includes("kapruka");
  const isWaasi = name.toLowerCase().includes("waasi");
  const isAdaSampatha = isAdaSampathaDraw(name);
  const isNlbJaya = name === "NLB Jaya";
  const isSpecialBallOnly = isKapruka || isWaasi;

  const incomingFive = normalizeFiveDigitArray(
    incomingItem.specialNumbers?.length ? incomingItem.specialNumbers : incomingItem.special_number
  );
  const prevFive = normalizeFiveDigitArray(
    prev.specialNumbers?.length ? prev.specialNumbers : prev.special_number
  );

  let specialNumbers = [];
  let special_number = "";

  if (isAdaSampatha || isNlbJaya) {
    specialNumbers = [];
    special_number = "";
  } else if (isSpecialBallOnly) {
    const incomingBall =
      Array.isArray(incomingItem.specialNumbers) && incomingItem.specialNumbers.length
        ? incomingItem.specialNumbers
        : [];
    const prevBall =
      Array.isArray(prev.specialNumbers) && prev.specialNumbers.length
        ? prev.specialNumbers
        : [];
    specialNumbers = incomingBall.length ? incomingBall : prevBall;
  } else {
    const activeFive = incomingFive.length === 5 ? incomingFive : prevFive;
    if (activeFive.length === 5) {
      specialNumbers = activeFive;
      special_number = activeFive.join(" ");
    } else {
      const fallbackArr =
        Array.isArray(incomingItem.specialNumbers) && incomingItem.specialNumbers.length
          ? incomingItem.specialNumbers
          : Array.isArray(prev.specialNumbers)
          ? prev.specialNumbers
          : [];
      specialNumbers = fallbackArr.map((n) => String(n).trim()).filter(Boolean);
      special_number =
        String(incomingItem.special_number || prev.special_number || "").trim() ||
        specialNumbers.join(" ");
    }
  }

  const subDraws =
    Array.isArray(incomingItem.subDraws) && incomingItem.subDraws.length
      ? incomingItem.subDraws
      : isAdaSampatha && Array.isArray(prev.subDraws)
      ? prev.subDraws
      : undefined;

  const promoList =
    Array.isArray(incomingItem.promotionalNumbers) && incomingItem.promotionalNumbers.length
      ? incomingItem.promotionalNumbers
      : Array.isArray(prev.promotionalNumbers) && prev.promotionalNumbers.length
      ? prev.promotionalNumbers
      : [
          incomingItem.promotional_1 || prev.promotional_1 || "",
          incomingItem.promotional_2 || prev.promotional_2 || "",
        ].filter(Boolean);

  const bonusVal =
    incomingItem.bonus ??
    prev.bonus ??
    incomingItem.bonus_number ??
    prev.bonus_number;

  return {
    name,
    provider,
    draw,
    date,
    ...(letter ? { letter } : {}),
    ...(zodiac ? { zodiac } : {}),
    winning_numbers: String(incomingItem.winning_numbers || prev.winning_numbers || "").trim(),
    ...(Array.isArray(subDraws) && subDraws.length ? { subDraws } : {}),
    ...(special_number ? { special_number } : {}),
    letterColor: incomingItem.letterColor || prev
letterColor: incomingItem.letterColor || prev.letterColor || "#111827",
    specialNumbers,
    ...(promoList.length ? { promotionalNumbers: promoList } : {}),
    ...(bonusVal !== undefined ? { bonus: bonusVal } : {}),
    specialColor:
      incomingItem.specialColor !== undefined
        ? incomingItem.specialColor
        : prev.specialColor ?? (isKapruka ? "#fb7185" : null),
    ...(prev.secondChance || incomingItem.secondChance
      ? { secondChance: incomingItem.secondChance || prev.secondChance }
      : {}),
  };
}

function sortDrawsDesc(list) {
  return [...list].sort((a, b) => {
    const da = String(a.date || "");
    const db = String(b.date || "");
    if (da !== db) return db.localeCompare(da);
    const na = Number(normalizeDrawKey(a.draw)) || 0;
    const nb = Number(normalizeDrawKey(b.draw)) || 0;
    return nb - na;
  });
}

function writeResultsSafe(filePath, items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Refusing to write empty results.json");
  }
  for (const item of items) {
    validateEntry(item);
  }
  const serialized = JSON.stringify(items, null, 2) + "\n";
  JSON.parse(serialized);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, serialized, "utf8");
  fs.renameSync(tmpPath, filePath);
}

async function main() {
  const { report, draws } = await fetchLatestDraws();

  const mergedByKey = new Map(
    existing.map((item) => [makeRecordKey(item), { ...item }])
  );

  for (const incoming of draws) {
    const key = makeRecordKey(incoming);
    const prev = mergedByKey.get(key);
    const merged = mergeNormalizedRecord(incoming, prev);
    applyManualSecondChance(merged);
    validateEntry(merged);
    mergedByKey.set(key, merged);
  }

  const finalList = sortDrawsDesc(Array.from(mergedByKey.values()));

  console.log(
    "SYNC_SUMMARY:",
    JSON.stringify({
      ok: report.ok,
      fetchedNewOrRefreshed: draws.length,
      totalRecords: finalList.length,
      dryRun: DRY_RUN,
    })
  );

  if (!DRY_RUN && draws.length > 0) {
    writeResultsSafe(RESULTS_PATH, finalList);
    console.log("WROTE_RESULTS_JSON:", RESULTS_PATH);
  } else {
    console.log("SKIPPED_WRITE:", { dryRun: DRY_RUN, drawsCount: draws.length });
  }
}

main().catch((err) => {
  console.error("SYNC_FAILED:", err?.stack || err?.message || String(err));
  process.exit(1);
});
