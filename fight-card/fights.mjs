// Daily fight card: upcoming UFC and big boxing events, written for the owner in Russian.
// Facts come from free sources and are formatted by code; Claude only adds a lively line on top.
//   UFC:    ESPN public scoreboard API (JSON: bouts, records, weight classes, exact times, venue, broadcast).
//   Boxing: ESPN boxing schedule page when it answers; it often shows servers a bot check instead,
//           so the fallback is Claude with web search, which returns the same fields as JSON (checked by code).

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export const TZ = "Asia/Tashkent";
export const UFC_URL = "https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard";
export const BOXING_URL = "https://www.espn.com/boxing/story/_/id/12508267/boxing-fight-schedule";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const DAY = 86400_000;

const WEIGHT_RU = {
  "strawweight": "минимальный вес", "flyweight": "наилегчайший вес", "bantamweight": "легчайший вес",
  "featherweight": "полулёгкий вес", "lightweight": "лёгкий вес", "welterweight": "полусредний вес",
  "middleweight": "средний вес", "light heavyweight": "полутяжёлый вес", "heavyweight": "тяжёлый вес",
  "cruiserweight": "первый тяжёлый вес", "super middleweight": "второй средний вес",
  "junior lightweight": "второй полулёгкий вес", "super featherweight": "второй полулёгкий вес",
  "junior welterweight": "первый полусредний вес", "super lightweight": "первый полусредний вес",
  "junior middleweight": "первый средний вес", "super welterweight": "первый средний вес",
  "junior featherweight": "второй легчайший вес", "super bantamweight": "второй легчайший вес",
  "junior bantamweight": "второй наилегчайший вес", "super flyweight": "второй наилегчайший вес",
  "junior flyweight": "первый наилегчайший вес", "light flyweight": "первый наилегчайший вес",
  "minimumweight": "минимальный вес", "catchweight": "промежуточный вес", "bridgerweight": "бриджервейт",
};
const MONTHS = { jan: 0, feb: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };

/** "W Strawweight" / "women's junior middleweights" -> "женщины, минимальный вес". */
export function weightRu(text = "") {
  let t = String(text).toLowerCase().replace(/[’']/g, "'").trim();
  const women = /^w\s|women/.test(t);
  t = t.replace(/^w\s+/, "").replace(/women's\s*/, "").replace(/s$/, "").trim();
  const ru = WEIGHT_RU[t] ?? text;
  return women ? `женщины, ${ru}` : ru;
}

const dtf = (opts) => new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, ...opts });
/** "сб 17 янв, 06:00" in Tashkent time. */
export function whenTashkent(ms) {
  const d = dayLabel(ms);
  const t = dtf({ hour: "2-digit", minute: "2-digit", hour12: false }).format(ms);
  return `${d}, ${t}`;
}
const dayTashkent = (ms) => dtf({ year: "numeric", month: "2-digit", day: "2-digit" }).format(ms); // "17.01.2027"
const dayLabel = (ms) => dtf({ weekday: "short", day: "numeric", month: "short" }).format(ms).replace(/\./g, "").replace(/,/g, "");

/** Whole days from today to the event's day, both in Tashkent: 0 today, 1 tomorrow. */
export function daysUntil(ms, now) {
  const toUtcDay = (x) => { const [d, m, y] = dayTashkent(x).split("."); return Date.UTC(+y, +m - 1, +d); };
  return Math.round((toUtcDay(ms) - toUtcDay(now)) / DAY);
}
/** "3 раунда", "5 раундов", "1 раунд". */
export function roundsRu(n) {
  const w = n % 10 === 1 && n % 100 !== 11 ? "раунд" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "раунда" : "раундов";
  return `${n} ${w}`;
}
export function countdown(n) {
  if (n <= 0) return "🔥 сегодня";
  if (n === 1) return "⚡️ завтра";
  const w = n % 10 === 1 && n % 100 !== 11 ? "день" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "дня" : "дней";
  return `через ${n} ${w}`;
}

// ---------------------------------------------------------------- Flags

const ISO2 = {
  "usa": "US", "united states": "US", "mexico": "MX", "brazil": "BR", "canada": "CA", "russia": "RU", "ukraine": "UA",
  "kazakhstan": "KZ", "uzbekistan": "UZ", "kyrgyzstan": "KG", "tajikistan": "TJ", "georgia": "GE", "armenia": "AM",
  "azerbaijan": "AZ", "dagestan": "RU", "chechnya": "RU", "poland": "PL", "germany": "DE", "france": "FR", "spain": "ES",
  "italy": "IT", "netherlands": "NL", "belgium": "BE", "sweden": "SE", "norway": "NO", "denmark": "DK", "ireland": "IE",
  "australia": "AU", "new zealand": "NZ", "japan": "JP", "china": "CN", "south korea": "KR", "korea": "KR",
  "philippines": "PH", "thailand": "TH", "mongolia": "MN", "nigeria": "NG", "cameroon": "CM", "ghana": "GH",
  "south africa": "ZA", "argentina": "AR", "chile": "CL", "peru": "PE", "colombia": "CO", "venezuela": "VE", "cuba": "CU",
  "puerto rico": "PR", "dominican republic": "DO", "panama": "PA", "nicaragua": "NI", "ecuador": "EC", "turkey": "TR",
  "iran": "IR", "israel": "IL", "serbia": "RS", "croatia": "HR", "bosnia and herzegovina": "BA", "czech republic": "CZ",
  "czechia": "CZ", "austria": "AT", "switzerland": "CH", "portugal": "PT", "lithuania": "LT", "latvia": "LV",
  "moldova": "MD", "belarus": "BY", "united kingdom": "GB", "great britain": "GB", "uk": "GB",
};
const UK_PARTS = { "england": "🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}", "scotland": "🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}", "wales": "🏴\u{E0067}\u{E0062}\u{E0077}\u{E006C}\u{E0073}\u{E007F}" };
/** "Mexico" -> 🇲🇽; unknown countries get no flag rather than a wrong one. */
export function flagOf(country = "") {
  const c = String(country).toLowerCase().trim();
  if (UK_PARTS[c]) return UK_PARTS[c];
  const iso = ISO2[c];
  return iso ? String.fromCodePoint(...[...iso].map((ch) => 0x1F1E6 + ch.charCodeAt(0) - 65)) : "";
}

// ---------------------------------------------------------------- UFC (ESPN JSON)

const record = (c) => c?.records?.find((r) => r.type === "total")?.summary ?? c?.records?.[0]?.summary ?? "";
const ESPN_HEADSHOT = (id) => `https://a.espncdn.com/i/headshots/mma/players/full/${id}.png`;
const fighter = (c) => {
  const id = /^\d+$/.test(String(c?.athlete?.id ?? c?.id ?? "")) ? String(c?.athlete?.id ?? c?.id) : "";
  return {
    name: c?.athlete?.displayName ?? c?.athlete?.fullName ?? "?",
    record: record(c),
    country: c?.athlete?.flag?.alt ?? "",
    photo: c?.athlete?.headshot?.href ?? (id ? ESPN_HEADSHOT(id) : ""),
  };
};

/** ESPN scoreboard JSON -> events, each with bouts ordered from the main event down. */
export function parseUfc(json) {
  const events = [];
  for (const e of json?.events ?? []) {
    const comps = e.competitions ?? [];
    if (!comps.length) continue;
    const bouts = comps.map((c) => {
      const [a, b] = [...(c.competitors ?? [])].sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
      const notes = (c.notes ?? []).map((n) => n.headline ?? n.text ?? "").join(" ");
      return {
        at: Date.parse(c.date ?? e.date),
        weight: c.type?.text ?? c.type?.abbreviation ?? "",
        rounds: c.format?.regulation?.periods ?? null,
        title: /title|титул/i.test(notes),
        a: fighter(a), b: fighter(b),
      };
    }).reverse(); // ESPN lists early prelims first, the main event last
    const venue = comps.find((c) => c.venue)?.venue ?? e.venues?.[0] ?? {};
    const addr = venue.address ?? {};
    const tv = [...new Set(comps.flatMap((c) => [
      ...(c.broadcasts ?? []).flatMap((b) => b.names ?? []),
      ...(c.geoBroadcasts ?? []).map((g) => g.media?.shortName).filter(Boolean),
    ]))];
    events.push({
      sport: "ufc",
      name: e.name ?? "UFC",
      start: Math.min(...bouts.map((b) => b.at).filter(Number.isFinite)),
      mainCard: bouts[0].at,
      venue: [venue.fullName, addr.city, addr.state, addr.country].filter(Boolean).join(", "),
      tv,
      bouts,
      done: e.status?.type?.completed === true,
    });
  }
  return events;
}

/** The league calendar: upcoming UFC events by name and date, for the "later" list. */
export function parseUfcCalendar(json) {
  const cal = json?.leagues?.[0]?.calendar ?? [];
  return cal.map((c) => ({ name: c.label ?? c.value ?? "", at: Date.parse(c.startDate ?? c.endDate) }))
    .filter((c) => c.name && Number.isFinite(c.at));
}

// ---------------------------------------------------------------- Boxing (ESPN schedule page)

const ENTITIES = { amp: "&", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…" };
export function htmlToLines(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\s*(br|\/p|\/li|\/h\d|\/div)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e) => e[0] === "#"
      ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
      : ENTITIES[e.toLowerCase()] ?? m)
    .split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const HEADER = /^(Jan|Feb|March|Mar|April|Apr|May|June|Jun|July|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\.? (\d{1,2})(?:-\d{1,2})?: (.+?)(?: \(([^)]+)\))?$/;

/** Parse one boxing bout line: "Title fight: A vs. B, 12 rounds, for A's WBO heavyweight title". */
export function parseBout(line) {
  const title = /^title fight:\s*/i.test(line);
  const s = line.replace(/^title fight:\s*/i, "");
  const m = s.match(/^(.+?) vs\.? (.+?), (\d+) rounds?(?:, (.+))?$/i);
  if (!m) return null;
  const rest = m[4] ?? "";
  const isTitle = title || /\btitles?\b/i.test(rest);
  const orgs = [...new Set((rest.match(/\b(WBA|WBC|WBO|IBF|IBO|Ring)\b/g) ?? []).map((o) => o === "Ring" ? "The Ring" : o))];
  const interim = /interim/i.test(rest);
  const vacant = /vacant/i.test(rest);
  const wm = rest.replace(/\btitles?\b.*$/i, "").match(/((?:women's )?(?:(?:junior|super|light) )?(?:straw|fly|bantam|feather|light|welter|middle|cruiser|heavy|minimum|bridger|catch)weights?)/i);
  return {
    a: { name: m[1].trim() }, b: { name: m[2].trim() },
    rounds: Number(m[3]),
    weight: wm ? wm[1] : "",
    title: isTitle, orgs, interim, vacant,
  };
}

/** Schedule page -> events. The page gives US-style dates without a year; the year follows the current date. */
export function parseBoxing(html, now) {
  const lines = htmlToLines(html);
  const today = new Date(now);
  const events = [];
  let cur = null;
  for (const line of lines) {
    const h = line.match(HEADER);
    if (h) {
      const month = MONTHS[h[1].toLowerCase()];
      let year = today.getUTCFullYear();
      if (month < today.getUTCMonth() - 2) year += 1; // "Jan." read in December is next year
      if (month > today.getUTCMonth() + 9) year -= 1; // "Dec." read in January is last year
      const date = Date.UTC(year, month, Number(h[2]), 12);
      if (events.length && date < events[events.length - 1].date) { cur = null; continue; } // the list is in date order: an earlier date is not part of it
      cur = { sport: "boxing", date, place: h[3].trim(), tv: h[4] ? h[4].split(/,| and /).map((x) => x.trim()).filter(Boolean) : [], bouts: [] };
      events.push(cur);
      continue;
    }
    if (!cur) continue;
    if (/ vs\.? /i.test(line) && /\d+ rounds?/i.test(line)) {
      const b = parseBout(line);
      if (b) cur.bouts.push(b);
    } else if (cur.bouts.length && line.length > 60) {
      cur = null; // the list ended: prose, footer or the next section
    }
  }
  return events.filter((e) => e.bouts.length);
}

const AMERICAS = /\b(USA|U\.S\.|Nevada|Las Vegas|New York|California|Texas|Florida|Georgia|Arizona|New Jersey|Atlantic City|Puerto Rico|Mexico|Canada|Argentina|Brazil|Colombia|Panama|Dominican|Chicago|Illinois|Ohio|Pennsylvania|Philadelphia|Massachusetts|Boston|Washington|Michigan|Detroit|Louisiana|Tennessee|Nashville|Oklahoma|Colorado|Utah|Missouri|Minnesota|Wisconsin|Indiana|Kentucky|Carolina|Virginia|Maryland|Connecticut|Oregon|Seattle|Alabama|Anaheim|Los Angeles|Miami|Houston|Dallas|El Paso|San Antonio|Atlanta|Phoenix|Denver|Glendale|Tijuana|Toronto|Montreal|Quebec)\b/i;
const EUROPE = /\b(England|London|Manchester|Liverpool|Birmingham|Leeds|Sheffield|Newcastle|Bournemouth|Cardiff|Wales|Scotland|Glasgow|Edinburgh|Ireland|Belfast|Dublin|France|Paris|Germany|Spain|Madrid|Italy|Denmark|Horsens|Copenhagen|Poland|Netherlands|Belgium|Sweden|Norway|Czech|Ukraine|Austria|Switzerland|Portugal|Hungary|Serbia|Croatia|Greece|Finland|Ghana|Accra|Nigeria|South Africa)\b/i;
/** Boxing gives no start time: the main event's local evening lands at a different time of day in Tashkent. */
export function tashkentHint(place) {
  if (AMERICAS.test(place)) return "по Ташкенту утро следующего дня";
  if (EUROPE.test(place)) return "по Ташкенту ночь";
  return "по Ташкенту вечер";
}

// ---------------------------------------------------------------- Message

const side = (f) => `${f.country && flagOf(f.country) ? `${flagOf(f.country)} ` : ""}${f.name}${f.record ? ` (${f.record})` : ""}`;
const vs = (b) => `${side(b.a)} 🆚 ${side(b.b)}`;

function boxingTitleRu(b) {
  if (!b.title) return "";
  const what = b.orgs.length ? `титул ${b.orgs.join(", ")}` : "титул";
  return `🏆 ${b.vacant ? "вакантный " : ""}${b.interim ? "временный " : ""}${what}`;
}

/** One UFC event in detail: main card time, place, top bouts with records. */
export function formatUfc(e, now, top = 5) {
  const n = daysUntil(e.mainCard, now);
  const lines = [
    `🥋 ${e.name} · ${countdown(n)}`,
    `🕐 Основной кард: ${whenTashkent(e.mainCard)} по Ташкенту${e.start < e.mainCard ? ` (прелимы с ${dtf({ hour: "2-digit", minute: "2-digit", hour12: false }).format(e.start)})` : ""}`,
  ];
  if (e.venue) lines.push(`📍 ${e.venue}`);
  e.bouts.slice(0, top).forEach((b, i) => {
    const tag = i === 0 ? "Главный бой" : i === 1 ? "Со-главный" : "";
    const meta = [weightRu(b.weight), b.rounds ? roundsRu(b.rounds) : ""].filter(Boolean).join(", ");
    lines.push(`${i === 0 ? "⭐️" : "•"} ${tag ? `${tag}: ` : ""}${vs(b)}${meta ? ` — ${meta}` : ""}${b.title ? " 🏆 титул" : ""}`);
  });
  if (e.bouts.length > top) lines.push(`…и ещё ${e.bouts.length - top} боёв в карде`);
  if (e.tv.length) lines.push(`📺 ${e.tv.join(", ")}`);
  return lines.join("\n");
}

/** One boxing card: date, place, main and co-main with titles. */
export function formatBoxing(e, now, top = 3) {
  const n = daysUntil(e.date, now);
  const lines = [`🥊 Бокс · ${e.place} · ${countdown(n)}`, `🕐 ${dayLabel(e.date)} (местное время), ${tashkentHint(e.place)}`];
  e.bouts.slice(0, top).forEach((b, i) => {
    const tag = i === 0 ? "Главный бой" : i === 1 ? "Со-главный" : "";
    const meta = [weightRu(b.weight), roundsRu(b.rounds)].filter(Boolean).join(", ");
    lines.push(`${i === 0 ? "⭐️" : "•"} ${tag ? `${tag}: ` : ""}${vs(b)} — ${meta}${b.title ? ` ${boxingTitleRu(b)}` : ""}`);
  });
  if (e.tv.length) lines.push(`📺 ${e.tv.join(", ")}`);
  if (e.source) lines.push(`🔎 по данным ${e.source}`);
  return lines.join("\n");
}

const eventAt = (e) => e.sport === "ufc" ? e.mainCard : e.date;
const keyOf = (e) => e.sport === "ufc" ? `ufc:${e.name}` : `box:${e.place}:${e.date}`;

/**
 * Pick what to show: every event in the next `soonDays` days in detail (at least the nearest UFC and the nearest
 * boxing card), the rest of the next `laterDays` days one line each.
 */
export function pickEvents({ ufc = [], calendar = [], boxing = [] }, now, { soonDays = 7, laterDays = 45, maxDetailed = 4 } = {}) {
  const future = [...ufc.filter((e) => !e.done), ...boxing].filter((e) => daysUntil(eventAt(e), now) >= 0 && daysUntil(eventAt(e), now) <= laterDays)
    .sort((x, y) => eventAt(x) - eventAt(y));
  const detailed = future.filter((e) => daysUntil(eventAt(e), now) <= soonDays);
  for (const sport of ["ufc", "boxing"]) {
    const first = future.find((e) => e.sport === sport);
    if (first && !detailed.includes(first)) detailed.push(first);
  }
  detailed.sort((x, y) => eventAt(x) - eventAt(y));
  const shown = detailed.slice(0, maxDetailed);
  const keys = new Set(shown.map(keyOf));
  const later = future.filter((e) => !keys.has(keyOf(e))).map((e) => ({
    at: eventAt(e),
    text: e.sport === "ufc" ? e.name : `Бокс, ${e.place}: ${e.bouts[0].a.name} 🆚 ${e.bouts[0].b.name}${e.bouts[0].title ? " 🏆" : ""}`,
  }));
  for (const c of calendar) { // UFC events the scoreboard does not carry yet
    if (keys.has(`ufc:${c.name}`) || later.some((l) => l.text === c.name)) continue;
    const n = daysUntil(c.at, now);
    if (n >= 0 && n <= laterDays) later.push({ at: c.at, text: c.name });
  }
  later.sort((x, y) => x.at - y.at);
  return { detailed: shown, later: later.slice(0, 8) };
}

/** The facts Claude gets to write its lively lines about (no free-form text from the web pages). */
export function factsForWriter(picked, now) {
  return picked.detailed.map((e) => e.sport === "ufc"
    ? { id: keyOf(e), sport: "UFC", event: e.name, when: whenTashkent(e.mainCard), days: daysUntil(e.mainCard, now), venue: e.venue, bouts: e.bouts.slice(0, 3).map((b) => ({ a: b.a.name, a_record: b.a.record, b: b.b.name, b_record: b.b.record, weight: b.weight, rounds: b.rounds, title: b.title })) }
    : { id: keyOf(e), sport: "Бокс", place: e.place, date: dayLabel(e.date), days: daysUntil(e.date, now), bouts: e.bouts.slice(0, 2).map((b) => ({ a: b.a.name, b: b.b.name, weight: b.weight, rounds: b.rounds, title: b.title, orgs: b.orgs })) });
}

/** The whole message. `extra` comes from the writer: { intro, notes: { [eventId]: "почему интересно" } }. */
export function formatCard(picked, now, extra = {}, { boxingFromSearch = false, boxingMissing = false } = {}) {
  const parts = [`🥊 Бои на горизонте · ${dayLabel(now)}`];
  if (extra.intro) parts.push(extra.intro.trim());
  if (!picked.detailed.length) parts.push("В ближайшие недели крупных боёв UFC и бокса в расписании нет.");
  for (const e of picked.detailed) {
    let block = e.sport === "ufc" ? formatUfc(e, now) : formatBoxing(e, now);
    const note = extra.notes?.[keyOf(e)];
    if (note) block += `\n💬 ${note.trim()}`;
    parts.push(block);
  }
  if (picked.later.length) {
    parts.push(`📅 Дальше в календаре:\n${picked.later.map((l) => `• ${dayLabel(l.at)} — ${l.text}`).join("\n")}`);
  }
  if (boxingMissing) parts.push("⚠️ Бокс сегодня не нашёлся, попробую завтра или по кнопке «🥊 Бои».");
  parts.push(boxingFromSearch
    ? "Время UFC по Ташкенту из расписания ESPN. Бокс найден поиском по спортивным сайтам, у него местная дата."
    : "Время UFC по Ташкенту из расписания ESPN; у бокса указана местная дата.");
  return parts.join("\n\n");
}

// ---------------------------------------------------------------- Fetching and the writer

async function getText(fetchFn, url) {
  const res = await fetchFn(url, { headers: { "user-agent": UA, accept: "text/html,application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname}: HTTP ${res.status}`);
  return res.text();
}
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");

/** Load both sources; one failing does not stop the other. */
export async function loadFights(fetchFn, now, boxingFinder = null, nowText = "") {
  const out = { ufc: [], calendar: [], boxing: [], errors: [] };
  try {
    const json = JSON.parse(await getText(fetchFn, `${UFC_URL}?dates=${ymd(now - DAY)}-${ymd(now + 45 * DAY)}&limit=50`));
    out.ufc = parseUfc(json);
    out.calendar = parseUfcCalendar(json);
    if (!out.ufc.length) { // some ranges come back empty: the plain call returns the next event
      const next = JSON.parse(await getText(fetchFn, UFC_URL));
      out.ufc = parseUfc(next);
      if (!out.calendar.length) out.calendar = parseUfcCalendar(next);
    }
  } catch (e) { out.errors.push(`UFC: ${e.message}`); }
  try {
    out.boxing = parseBoxing(await getText(fetchFn, BOXING_URL), now);
    if (!out.boxing.length) out.errors.push("бокс: страница ESPN не отдала расписание");
  } catch (e) { out.errors.push(`бокс: ${e.message}`); }
  if (!out.boxing.length && boxingFinder) {
    try {
      out.boxing = await boxingFinder(now, nowText);
      if (out.boxing.length) {
        out.boxingFromSearch = true;
        out.errors = out.errors.filter((e) => !e.startsWith("бокс:"));
      } else out.errors.push("бокс: поиск не нашёл ближайших боёв");
    } catch (e) { out.errors.push(`бокс, поиск: ${e?.message ?? e}`); }
  }
  return out;
}

/**
 * Turn the finder's JSON into boxing events, the same shape parseBoxing gives. Anything malformed, in the past
 * or too far ahead is dropped, so a confused answer cannot put junk into the card.
 */
export function boxingFromJson(json, now, { maxDays = 60, maxEvents = 8 } = {}) {
  const str = (v, n = 80) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const out = [];
  for (const ev of Array.isArray(json?.events) ? json.events : []) {
    const m = str(ev?.date, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) continue;
    const date = Date.UTC(+m[1], +m[2] - 1, +m[3], 12);
    const n = daysUntil(date, now);
    if (!Number.isFinite(date) || n < 0 || n > maxDays) continue;
    const bouts = (Array.isArray(ev.bouts) ? ev.bouts : []).map((b) => {
      const title = str(b?.title, 80);
      const rounds = Number(b?.rounds);
      return {
        a: { name: str(b?.a), record: str(b?.a_record, 12), country: str(b?.a_country, 40) },
        b: { name: str(b?.b), record: str(b?.b_record, 12), country: str(b?.b_country, 40) },
        rounds: Number.isInteger(rounds) && rounds > 0 && rounds <= 15 ? rounds : null,
        weight: str(b?.weight, 40),
        title: Boolean(title), orgs: [...new Set((title.match(/\b(WBA|WBC|WBO|IBF|IBO|Ring)\b/g) ?? []).map((o) => o === "Ring" ? "The Ring" : o))],
        interim: /interim|временн/i.test(title), vacant: /vacant|вакант/i.test(title),
      };
    }).filter((b) => b.a.name && b.b.name).slice(0, 3);
    if (!bouts.length) continue;
    out.push({ sport: "boxing", date, place: str(ev.place) || "место уточняется", tv: (Array.isArray(ev.tv) ? ev.tv : []).map((t) => str(t, 30)).filter(Boolean).slice(0, 3), bouts, source: str(ev.source, 60) });
  }
  out.sort((x, y) => x.date - y.date);
  return out.slice(0, maxEvents);
}

/** Claude with web search finds the upcoming big boxing cards and returns them as JSON. */
export function makeBoxingFinder(claude, model, { maxSearches = 5 } = {}) {
  return async (now, nowText = "") => {
    const system = `Ты собираешь расписание профессионального бокса. Найди в интернете ближайшие крупные вечера бокса: титульные бои и бои известных боксёров, мужчины и женщины, на ближайшие 45 дней. Бери только то, что прямо написано в найденных источниках (ESPN, The Ring, BoxingScene, DAZN, официальные сайты промоутеров), ничего не придумывай. Если рекорда или числа раундов нет в источнике, оставь пустую строку или 0.
Верни ТОЛЬКО JSON без пояснений: {"events": [{"date": "YYYY-MM-DD (местная дата вечера)", "place": "город, страна по-английски", "tv": ["DAZN"], "source": "домен источника", "bouts": [{"a": "Имя Фамилия латиницей", "a_record": "50-4-1", "a_country": "страна по-английски", "b": "...", "b_record": "...", "b_country": "...", "weight": "featherweight", "rounds": 12, "title": "WBA, WBO или пусто"}]}]}. Главный бой вечера первым, не больше 3 боёв на вечер и 8 вечеров.`;
    const text = await askClaude(claude, model, system, `Сегодня ${new Date(now).toISOString().slice(0, 10)}. ${nowText}\nНайди ближайшие крупные боксёрские вечера на 45 дней вперёд.`, maxSearches, 2500);
    return boxingFromJson(extractJson(text), now);
  };
}

// ---------------------------------------------------------------- Photos and sending

/** Who is on the album: the main and co-main bout of the nearest UFC card, two photos each, left against right. */
export function fightPhotos(picked, { bouts = 2 } = {}) {
  const e = picked.detailed.find((x) => x.sport === "ufc" && x.bouts.some((b) => b.a.photo && b.b.photo));
  if (!e) return null;
  const pairs = e.bouts.slice(0, bouts).filter((b) => b.a.photo && b.b.photo);
  return {
    event: e,
    pairs,
    caption: [`🥋 ${e.name}`, ...pairs.map((b, i) => `${i === 0 ? "⭐️" : "•"} ${b.a.name} 🆚 ${b.b.name}`), `🕐 ${whenTashkent(e.mainCard)} по Ташкенту`].join("\n"),
  };
}

async function isImage(fetchFn, url) {
  try {
    const res = await fetchFn(url, { method: "HEAD", headers: { "user-agent": UA }, signal: AbortSignal.timeout(10_000) });
    return res.ok && /^image\//.test(res.headers?.get?.("content-type") ?? "");
  } catch { return false; }
}

/**
 * Album with the fighters (only pairs whose both photos answer as images, so Telegram never rejects the album),
 * then the card text. A failed album never stops the text.
 */
export async function sendFightCard(api, chatId, card, extra = {}, fetchFn = fetch) {
  const photos = fightPhotos(card.picked ?? { detailed: [] });
  if (photos) {
    const ok = [];
    for (const b of photos.pairs) if ((await Promise.all([isImage(fetchFn, b.a.photo), isImage(fetchFn, b.b.photo)])).every(Boolean)) ok.push(b);
    if (ok.length) {
      const media = ok.flatMap((b) => [b.a.photo, b.b.photo]).map((url, i) => ({ type: "photo", media: url, ...(i === 0 ? { caption: fightPhotos({ detailed: [{ ...photos.event, bouts: ok }] }).caption } : {}) }));
      await api.sendMediaGroup(chatId, media).catch((e) => console.error("fights photos:", e?.message ?? e));
    }
  }
  return api.sendMessage(chatId, card.text, { link_preview_options: { is_disabled: true }, ...extra });
}

/** JSON object out of a model's text answer, or null: a ```json block first, then the widest {...} that parses. */
export function extractJson(text) {
  const s = String(text ?? "");
  const tryParse = (t) => { try { const v = JSON.parse(t); return v && typeof v === "object" ? v : null; } catch { return null; } };
  for (const m of s.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)) { const v = tryParse(m[1].trim()); if (v) return v; }
  const starts = [], ends = [];
  for (let i = 0; i < s.length && starts.length < 40; i++) if (s[i] === "{") starts.push(i);
  for (let i = s.length - 1; i >= 0 && ends.length < 40; i--) if (s[i] === "}") ends.push(i);
  for (const a of starts) for (const b of ends) { if (b <= a) break; const v = tryParse(s.slice(a, b + 1)); if (v) return v; }
  return null;
}

/**
 * One question to Claude with web search, whichever way it is reached: `claude` is either an Anthropic API client
 * (messages.create, paid from the API key) or an ask(system, prompt) function such as makeClaudeCli (the subscription).
 */
async function askClaude(claude, model, system, prompt, maxSearches, maxTokens) {
  if (typeof claude === "function") return claude(`${system}\nДля поиска используй инструмент WebSearch, не больше ${maxSearches} поисков.`, prompt);
  const messages = [{ role: "user", content: prompt }];
  for (let i = 0; i < 4; i++) {
    const res = await claude.messages.create({ model, max_tokens: maxTokens, system, tools: [{ type: "web_search_20260209", name: "web_search", max_uses: maxSearches }], messages });
    if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue; }
    return res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  }
  return "";
}

const execFileP = (bin, args, opts) => new Promise((resolve, reject) =>
  execFile(bin, args, opts, (err, stdout, stderr) => (err && !stdout ? reject(Object.assign(err, { stderr })) : resolve({ stdout, stderr }))));
const defaultBin = () => { const local = join(homedir(), ".local", "bin", "claude"); return existsSync(local) ? local : "claude"; };

/**
 * Claude Code CLI signed in with the owner's Claude subscription: `claude -p`, web search only, JSON out.
 * The API key is taken out of the child's environment, so this never spends it. A usage limit or a missing
 * login comes back as an error, and the card then goes out without boxing and comments.
 */
export function makeClaudeCli({ bin = process.env.CLAUDE_BIN || defaultBin(), model = process.env.FIGHTS_CLAUDE_MODEL || "sonnet", timeoutMs = 300_000, run = execFileP } = {}) {
  return async (system, prompt) => {
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;
    const args = ["-p", prompt, "--output-format", "json", "--model", model, "--allowedTools", "WebSearch", "--append-system-prompt", system, "--max-turns", "15"];
    const { stdout } = await run(bin, args, { env, cwd: tmpdir(), timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 });
    const out = extractJson(stdout);
    if (!out) throw new Error("Claude Code: непонятный ответ");
    if (out.is_error || (out.subtype && out.subtype !== "success")) throw new Error(`Claude Code: ${String(out.result || out.subtype || "ошибка").slice(0, 200)}`);
    return String(out.result ?? "");
  };
}

/** The writer the bot uses: everything Claude does for the card goes through the subscription. */
export const makeSubscriptionWriter = (opts = {}) => makeWriter(makeClaudeCli(opts), null);

/**
 * Claude with web search adds the colour: one opening line and, per event, why it is worth watching
 * (stakes, streaks, the boxers' records). Facts printed by code are never rewritten.
 */
export function makeWriter(claude, model, { maxSearches = 4 } = {}) {
  const writer = async (facts, nowText) => {
    if (!facts.length) return {};
    const system = `Ты пишешь утреннюю сводку боёв для фаната UFC и бокса из Ташкента. По-русски, живо, как друг-фанат, без канцелярита и без выдуманных фактов.
Если нужно, коротко поищи в интернете про главные бои: рекорды боксёров, серии побед, что на кону, громкие истории.
Верни ТОЛЬКО JSON без пояснений: {"intro": "одна фраза-затравка про главное событие ближайших дней", "notes": {"<id события из фактов>": "2-3 предложения: интрига главного боя (серии побед, нокауты, реванш, что на кону, кто фаворит по мнению экспертов), чем цепляет со-главный; для бокса впиши рекорды главных боксёров, если нашёл"}}.
Не повторяй дату, время, место и список боёв: их бот уже выводит сам. Если про событие нечего сказать по делу, не включай его в notes.`;
    const text = await askClaude(claude, model, system, `Факты о ближайших боях (JSON):\n${JSON.stringify(facts)}\n\n${nowText}`, maxSearches, 1500);
    const json = extractJson(text);
    if (!json) return {};
    const ids = new Set(facts.map((f) => f.id));
    const notes = Object.fromEntries(Object.entries(json.notes ?? {}).filter(([k, v]) => ids.has(k) && typeof v === "string" && v.trim()).map(([k, v]) => [k, v.slice(0, 500)]));
    return { intro: typeof json.intro === "string" ? json.intro.slice(0, 300) : "", notes };
  };
  writer.findBoxing = makeBoxingFinder(claude, model); // the bot passes only the writer, so the boxing fallback rides along
  return writer;
}

/** Everything together: load, pick, ask the writer (optional, never blocks), format. */
export async function buildFightCard({ fetchFn = fetch, now = Date.now(), writer = null, nowText = "", boxingFinder = writer?.findBoxing ?? null } = {}) {
  const data = await loadFights(fetchFn, now, boxingFinder, nowText);
  const picked = pickEvents(data, now);
  let extra = {};
  if (writer && picked.detailed.length) {
    extra = await writer(factsForWriter(picked, now), nowText).catch((e) => { console.error("fights writer:", e?.message ?? e); return {}; });
  }
  let text = formatCard(picked, now, extra, { boxingFromSearch: data.boxingFromSearch, boxingMissing: !data.boxing.length });
  if (data.errors.length && !data.ufc.length && !data.boxing.length) {
    text = `🥊 Сегодня не смог загрузить расписание боёв (${data.errors.join("; ")}). Попробую завтра, а сейчас можно нажать /fights ещё раз.`;
  }
  return { text, picked, errors: data.errors };
}
