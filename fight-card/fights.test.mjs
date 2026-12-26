import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseUfc, parseUfcCalendar, parseBoxing, parseBout, pickEvents, formatCard, buildFightCard, makeWriter,
  weightRu, roundsRu, daysUntil, boxingFromJson, makeBoxingFinder, flagOf, fightPhotos, sendFightCard, makeClaudeCli, makeSubscriptionWriter, countdown, whenTashkent, tashkentHint, extractJson, htmlToLines, UFC_URL, BOXING_URL,
} from "./fights.mjs";

const NOW = Date.parse("2026-12-26T04:00:00Z"); // 09:00 in Tashkent, the morning the card goes out

const comp = (date, weight, rounds, [a, ar], [b, br], extra = {}) => ({
  date, type: { id: "1", abbreviation: weight }, format: { regulation: { periods: rounds } },
  venue: { fullName: "American Airlines Center", address: { city: "Dallas", state: "TX", country: "USA" } },
  competitors: [
    { order: 1, athlete: { id: String(1000 + a.length), displayName: a, flag: { alt: "USA" } }, records: [{ name: "overall", type: "total", summary: ar }] },
    { order: 2, athlete: { id: String(2000 + b.length), displayName: b, headshot: { href: `https://img.test/${b.replace(/ /g, "_")}.png` } }, records: [{ summary: br }] },
  ],
  broadcasts: [{ market: "national", names: ["Paramount+"] }],
  ...extra,
});
export const UFC_JSON = {
  leagues: [{ calendar: [
    { label: "UFC Fight Night: Rodriguez vs. Garcia", startDate: "2027-01-17T01:00Z" },
    { label: "UFC Fight Night: Brady vs. Bonfim", startDate: "2027-01-24T01:00Z" },
    { label: "UFC 336: Van vs. Kape", startDate: "2027-01-31T00:00Z" },
    { label: "UFC 337: Strickland vs. Imavov 2", startDate: "2027-02-21T01:00Z" },
  ] }],
  events: [{
    id: "600062421", name: "UFC Fight Night: Rodriguez vs. Garcia", date: "2027-01-16T22:00Z",
    status: { type: { completed: false } },
    competitions: [
      comp("2027-01-16T22:00Z", "W Strawweight", 3, ["Sam Hughes", "11-7-0"], ["Karolina Kowalkiewicz", "16-10-0"]),
      comp("2027-01-16T22:00Z", "Heavyweight", 3, ["Gokhan Saricam", "12-2-0"], ["Steven Asplund", "8-2-0"]),
      comp("2027-01-17T01:00Z", "Welterweight", 3, ["Chris Curtis", "32-13-0"], ["Geoff Neal", "16-8-0"]),
      comp("2027-01-17T01:00Z", "Welterweight", 3, ["Roberto Soldić", "22-4-0"], ["Daniel Rodriguez", "20-6-0"]),
      comp("2027-01-17T01:00Z", "Featherweight", 5, ["Yair Rodriguez", "21-5-0"], ["Steve Garcia", "19-6-0"]),
    ],
  }],
};

export const BOXING_HTML = `<html><head><script>var x = "Jan. 1: nope (x)";</script></head><body>
<h1>Boxing schedule</h1><p>Dates, TV information and more for the biggest fights.</p>
<h2>December</h2>
<p><b>Dec. 24: Dubai, United Arab Emirates (Prime Video and DAZN)</b><br>Jake Paul vs. Cedric Doumbe, 8 rounds, cruiserweights<br>Title fight: Chantelle Cameron vs. Mikaela Mayer, 10 rounds, for Cameron&#39;s WBO, WBA and WBC women&rsquo;s junior middleweight titles</p>
<h2>January</h2>
<p><b>Jan. 9: San Juan, Puerto Rico (TNT and DAZN)</b><br>Title fight: Amanda Serrano vs. Skye Falzon, 12 rounds, for Serrano's WBA and WBO women's featherweight titles<br>Title fight: Oscar Collazo vs. Joey Canoy, 12 rounds, for Collazo's WBA strawweight title<br>Jan Paul Rivera vs. TBA, 10 rounds, featherweights</p>
<p><b>Jan. 9: Bournemouth, England (DAZN)</b><br>Ryan Garner vs. James Dickens, 12 rounds, for Garner's WBC interim junior lightweight title</p>
<p><b>Jan. 11: Tokyo</b><br>Mikito Nakano vs. Cristobal Lorente, 10 rounds, featherweights</p>
<p><b>Jan. 30: Manchester, England (DAZN)</b><br>Title fight: Daniel Dubois vs. Joseph Parker, 12 rounds, for Dubois' WBO heavyweight title</p>
<p><b>Feb. 6: Las Vegas (DAZN)</b><br>Title fight: Ryan Garcia vs. Teofimo Lopez, 12 rounds, for Garcia's WBC welterweight title</p>
<p>Schedule is subject to change. Follow ESPN for the latest boxing news, results and analysis all year round.</p>
<p><b>Jan. 5: Footer (Ads)</b><br>Fake vs. Fight, 4 rounds, junk</p>
</body></html>`;

test("weights and countdowns read naturally in Russian", () => {
  assert.equal(weightRu("Featherweight"), "полулёгкий вес");
  assert.equal(weightRu("W Strawweight"), "женщины, минимальный вес");
  assert.equal(weightRu("women's junior middleweights"), "женщины, первый средний вес");
  assert.equal(weightRu("heavyweights"), "тяжёлый вес");
  assert.equal(countdown(0), "🔥 сегодня");
  assert.equal(countdown(1), "⚡️ завтра");
  assert.equal(countdown(2), "через 2 дня");
  assert.equal(countdown(5), "через 5 дней");
  assert.equal(countdown(21), "через 21 день");
  assert.equal(countdown(12), "через 12 дней");
  assert.equal(roundsRu(3), "3 раунда");
  assert.equal(roundsRu(5), "5 раундов");
  assert.equal(roundsRu(12), "12 раундов");
});

test("dates are counted in Tashkent time", () => {
  assert.equal(whenTashkent(Date.parse("2027-01-17T01:00Z")), "вс 17 янв, 06:00");
  assert.equal(daysUntil(Date.parse("2027-01-17T01:00Z"), NOW), 22);
  // 20:30 UTC on the 26th is already the 27th in Tashkent
  assert.equal(daysUntil(Date.parse("2026-12-26T20:30Z"), NOW), 1);
  assert.equal(daysUntil(Date.parse("2026-12-26T18:00Z"), NOW), 0);
});

test("UFC: main event first, records, rounds, Tashkent times, venue and TV", () => {
  const [e] = parseUfc(UFC_JSON);
  assert.equal(e.name, "UFC Fight Night: Rodriguez vs. Garcia");
  assert.equal(e.bouts[0].a.name, "Yair Rodriguez");
  assert.equal(e.bouts[0].a.record, "21-5-0");
  assert.equal(e.bouts[0].rounds, 5);
  assert.equal(e.bouts[1].a.name, "Roberto Soldić");
  assert.equal(e.mainCard, Date.parse("2027-01-17T01:00Z"));
  assert.equal(e.start, Date.parse("2027-01-16T22:00Z"));
  assert.equal(e.venue, "American Airlines Center, Dallas, TX, USA");
  assert.deepEqual(e.tv, ["Paramount+"]);
  assert.equal(parseUfcCalendar(UFC_JSON).length, 4);
});

test("UFC: a title note is picked up, empty or broken JSON gives nothing", () => {
  const j = structuredClone(UFC_JSON);
  j.events[0].competitions[4].notes = [{ headline: "UFC Featherweight Title Bout" }];
  assert.equal(parseUfc(j)[0].bouts[0].title, true);
  assert.deepEqual(parseUfc({}), []);
  assert.deepEqual(parseUfc({ events: [{ name: "x", competitions: [] }] }), []);
});

test("boxing bout lines: titles, organisations, interim and vacant", () => {
  const b = parseBout("Title fight: Chantelle Cameron vs. Mikaela Mayer, 10 rounds, for Cameron's WBO, WBA and WBC women's junior middleweight titles");
  assert.equal(b.a.name, "Chantelle Cameron");
  assert.equal(b.b.name, "Mikaela Mayer");
  assert.equal(b.rounds, 10);
  assert.equal(b.title, true);
  assert.deepEqual(b.orgs, ["WBO", "WBA", "WBC"]);
  assert.equal(weightRu(b.weight), "женщины, первый средний вес");
  const g = parseBout("Ryan Garner vs. James Dickens, 12 rounds, for Garner's WBC interim junior lightweight title");
  assert.equal(g.title, true);
  assert.equal(g.interim, true);
  assert.equal(weightRu(g.weight), "второй полулёгкий вес");
  const v = parseBout("Title fight: Jacob Bank vs. Zhanibek Alimkhanuly, 12 rounds, for the vacant WBO super middleweight title");
  assert.equal(v.vacant, true);
  const plain = parseBout("Mikito Nakano vs. Cristobal Lorente, 10 rounds, featherweights");
  assert.equal(plain.title, false);
  assert.equal(weightRu(plain.weight), "полулёгкий вес");
  assert.equal(parseBout("Some prose about a fight"), null);
});

test("boxing page: dates get the right year, the list stops at prose, scripts are ignored", () => {
  const ev = parseBoxing(BOXING_HTML, NOW);
  assert.deepEqual(ev.map((e) => e.place), ["Dubai, United Arab Emirates", "San Juan, Puerto Rico", "Bournemouth, England", "Tokyo", "Manchester, England", "Las Vegas"]);
  assert.equal(new Date(ev[0].date).getUTCFullYear(), 2026);
  assert.equal(new Date(ev[1].date).toISOString().slice(0, 10), "2027-01-09");
  assert.deepEqual(ev[1].tv, ["TNT", "DAZN"]);
  assert.deepEqual(ev[0].tv, ["Prime Video", "DAZN"]);
  assert.equal(ev[1].bouts.length, 3);
  assert.equal(ev[3].tv.length, 0);
  assert.ok(htmlToLines("a&nbsp;b &amp; c&#39;s").includes("a b & c's"));
});

test("Tashkent hint for boxing start depends on where the fight is", () => {
  assert.equal(tashkentHint("San Juan, Puerto Rico"), "по Ташкенту утро следующего дня");
  assert.equal(tashkentHint("Las Vegas"), "по Ташкенту утро следующего дня");
  assert.equal(tashkentHint("Manchester, England"), "по Ташкенту ночь");
  assert.equal(tashkentHint("Tokyo"), "по Ташкенту вечер");
});

test("picking: past cards drop out, nearest UFC and boxing are detailed, the rest is a short list", () => {
  const data = { ufc: parseUfc(UFC_JSON), calendar: parseUfcCalendar(UFC_JSON), boxing: parseBoxing(BOXING_HTML, NOW) };
  const p = pickEvents(data, NOW);
  assert.deepEqual(p.detailed.map((e) => e.sport), ["boxing", "ufc"]);
  assert.equal(p.detailed[0].place, "San Juan, Puerto Rico");
  assert.ok(!p.later.some((l) => /Dubai/.test(l.text)), "a past card is not listed");
  assert.ok(p.later.some((l) => l.text === "UFC 336: Van vs. Kape"), "calendar events fill the later list");
  assert.ok(!p.later.some((l) => l.text === "UFC Fight Night: Rodriguez vs. Garcia"), "a detailed event is not listed twice");
  assert.ok(p.later.length <= 8);
  // A week before: everything in the next 7 days is detailed
  const p2 = pickEvents(data, Date.parse("2027-01-08T04:00:00Z"));
  assert.deepEqual(p2.detailed.map((e) => e.place ?? e.name), ["San Juan, Puerto Rico", "Bournemouth, England", "Tokyo", "UFC Fight Night: Rodriguez vs. Garcia"]);
});

test("the message: facts by code, the writer's lines on top, nothing invented", () => {
  const data = { ufc: parseUfc(UFC_JSON), calendar: parseUfcCalendar(UFC_JSON), boxing: parseBoxing(BOXING_HTML, NOW) };
  const p = pickEvents(data, NOW);
  const text = formatCard(p, NOW, { intro: "Январь стартует жарко.", notes: { "ufc:UFC Fight Night: Rodriguez vs. Garcia": "Яир возвращается." } });
  assert.match(text, /^🥊 Бои на горизонте · сб 26 дек/);
  assert.match(text, /Январь стартует жарко\./);
  assert.match(text, /⭐️ Главный бой: 🇺🇸 Yair Rodriguez \(21-5-0\) 🆚 Steve Garcia \(19-6-0\) — полулёгкий вес, 5 раундов/);
  assert.match(text, /Основной кард: вс 17 янв, 06:00 по Ташкенту \(прелимы с 03:00\)/);
  assert.match(text, /💬 Яир возвращается\./);
  assert.match(text, /Amanda Serrano 🆚 Skye Falzon — женщины, полулёгкий вес, 12 раундов 🏆 титул WBA, WBO/);
  assert.match(text, /по Ташкенту утро следующего дня/);
  assert.match(text, /📅 Дальше в календаре:/);
  assert.ok(text.length < 4000, "fits one Telegram message");
  assert.match(formatCard({ detailed: [], later: [] }, NOW), /крупных боёв UFC и бокса в расписании нет/);
});

const fakeFetch = (routes) => async (url) => {
  for (const [prefix, body] of routes) {
    if (String(url).startsWith(prefix)) {
      if (body instanceof Error) throw body;
      return { ok: true, status: 200, text: async () => typeof body === "string" ? body : JSON.stringify(body) };
    }
  }
  return { ok: false, status: 404, text: async () => "" };
};

test("buildFightCard: both sources, writer failures never block the card", async () => {
  const fetchFn = fakeFetch([[UFC_URL, UFC_JSON], [BOXING_URL, BOXING_HTML]]);
  const { text, errors } = await buildFightCard({ fetchFn, now: NOW, writer: async () => { throw new Error("no credit"); } });
  assert.deepEqual(errors, []);
  const changed = await buildFightCard({ fetchFn: fakeFetch([[UFC_URL, UFC_JSON], [BOXING_URL, "<p>new layout</p>"]]), now: NOW });
  assert.match(changed.errors[0], /не отдала расписание/);
  assert.match(changed.text, /Yair Rodriguez/);
  assert.match(text, /Yair Rodriguez/);
  assert.match(text, /Amanda Serrano/);
});

test("buildFightCard: one source down still sends the other, both down sends a short notice", async () => {
  const half = await buildFightCard({ fetchFn: fakeFetch([[UFC_URL, UFC_JSON], [BOXING_URL, new Error("timeout")]]), now: NOW });
  assert.match(half.text, /Yair Rodriguez/);
  assert.equal(half.errors.length, 1);
  const none = await buildFightCard({ fetchFn: fakeFetch([]), now: NOW });
  assert.match(none.text, /не смог загрузить расписание боёв/);
});

test("buildFightCard: an empty date range falls back to the plain scoreboard call", async () => {
  let calls = 0;
  const fetchFn = async (url) => {
    if (String(url).startsWith(BOXING_URL)) return { ok: true, status: 200, text: async () => "" };
    calls++;
    const body = String(url).includes("?dates=") ? { events: [], leagues: [{ calendar: [] }] } : UFC_JSON;
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  const { text } = await buildFightCard({ fetchFn, now: NOW });
  assert.equal(calls, 2);
  assert.match(text, /Yair Rodriguez/);
});

test("writer: keeps only notes for known events, survives a pause and junk", async () => {
  assert.deepEqual(extractJson('Вот: {"intro":"x"} конец'), { intro: "x" });
  assert.equal(extractJson("no json"), null);
  const replies = [
    { stop_reason: "pause_turn", content: [{ type: "server_tool_use" }] },
    { stop_reason: "end_turn", content: [{ type: "text", text: '{"intro":"Огонь!","notes":{"ufc:A":"Смотреть!","ufc:B":"чужое","ufc:C":""}}' }] },
  ];
  const seen = [];
  const claude = { messages: { create: async (req) => { seen.push(req); return replies.shift(); } } };
  const out = await makeWriter(claude, "m")([{ id: "ufc:A" }, { id: "ufc:C" }], "now");
  assert.deepEqual(out, { intro: "Огонь!", notes: { "ufc:A": "Смотреть!" } });
  assert.equal(seen.length, 2);
  assert.equal(seen[0].tools[0].name, "web_search");
  const junk = { messages: { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "не знаю" }] }) } };
  assert.deepEqual(await makeWriter(junk, "m")([{ id: "x" }], ""), {});
  assert.deepEqual(await makeWriter(junk, "m")([], ""), {});
});

const WAF_PAGE = `<!DOCTYPE html><html><head><script>window.awsWafCookieDomainList = [];</script><script src="https://x.token.awswaf.com/challenge.js"></script></head><body><div id="challenge-container"></div></body></html>`;
const FOUND = { events: [
  { date: "2027-01-09", place: "San Juan, Puerto Rico", tv: ["DAZN"], source: "boxingscene.com", bouts: [
    { a: "Amanda Serrano", a_record: "50-4-1", a_country: "Puerto Rico", b: "Skye Falzon", b_record: "12-2", b_country: "Australia", weight: "featherweight", rounds: 12, title: "WBA, WBO" },
    { a: "Oscar Collazo", a_record: "", b: "Joey Canoy", b_record: "", weight: "strawweight", rounds: 12, title: "WBA" },
  ] },
  { date: "2026-12-01", place: "Old", bouts: [{ a: "X", b: "Y" }] },
  { date: "not a date", place: "Bad", bouts: [{ a: "X", b: "Y" }] },
  { date: "2027-06-01", place: "Too far", bouts: [{ a: "X", b: "Y" }] },
  { date: "2027-01-30", place: "Manchester, England", bouts: [{ a: "Daniel Dubois", b: "" }] },
  { date: "2027-01-30", place: "Manchester, England", bouts: [{ a: "Daniel Dubois", a_record: "22-3", b: "Joseph Parker", b_record: "36-3", rounds: 99, title: "WBO interim" }] },
] };

test("boxing from search: bad dates, past, far and empty bouts are dropped; records and titles kept", () => {
  const ev = boxingFromJson(FOUND, NOW);
  assert.deepEqual(ev.map((e) => e.place), ["San Juan, Puerto Rico", "Manchester, England"]);
  assert.equal(ev[0].bouts[0].a.record, "50-4-1");
  assert.deepEqual(ev[0].bouts[0].orgs, ["WBA", "WBO"]);
  assert.equal(ev[0].source, "boxingscene.com");
  assert.equal(ev[1].bouts[0].rounds, null, "an impossible round count is dropped");
  assert.equal(ev[1].bouts[0].interim, true);
  assert.deepEqual(boxingFromJson(null, NOW), []);
  assert.deepEqual(boxingFromJson({ events: "x" }, NOW), []);
});

test("buildFightCard: ESPN's bot check on the boxing page falls back to the search finder", async () => {
  const fetchFn = fakeFetch([[UFC_URL, UFC_JSON], [BOXING_URL, WAF_PAGE]]);
  const { text, errors } = await buildFightCard({ fetchFn, now: NOW, boxingFinder: async () => boxingFromJson(FOUND, NOW) });
  assert.deepEqual(errors, []);
  assert.match(text, /🇵🇷 Amanda Serrano \(50-4-1\) 🆚 🇦🇺 Skye Falzon \(12-2\) — полулёгкий вес, 12 раундов 🏆 титул WBA, WBO/);
  assert.match(text, /🔎 по данным boxingscene\.com/);
  assert.match(text, /Бокс найден поиском/);
  assert.match(text, /Yair Rodriguez/);
});

test("buildFightCard: a failing or empty finder leaves UFC and says why", async () => {
  const fetchFn = fakeFetch([[UFC_URL, UFC_JSON], [BOXING_URL, WAF_PAGE]]);
  const broke = await buildFightCard({ fetchFn, now: NOW, boxingFinder: async () => { throw new Error("no credit"); } });
  assert.match(broke.text, /Yair Rodriguez/);
  assert.ok(broke.errors.some((e) => /поиск: no credit/.test(e)));
  const empty = await buildFightCard({ fetchFn, now: NOW, boxingFinder: async () => [] });
  assert.ok(empty.errors.some((e) => /поиск не нашёл/.test(e)));
  assert.doesNotMatch(empty.text, /Бокс найден поиском/);
});

test("the writer from the bot carries the boxing finder, which reads Claude's JSON", async () => {
  const replies = [
    { stop_reason: "pause_turn", content: [{ type: "server_tool_use" }] },
    { stop_reason: "end_turn", content: [{ type: "text", text: "Нашёл: " + JSON.stringify(FOUND) }] },
  ];
  const seen = [];
  const claude = { messages: { create: async (req) => { seen.push(req); return replies.shift(); } } };
  const w = makeWriter(claude, "m");
  assert.equal(typeof w.findBoxing, "function");
  const ev = await w.findBoxing(NOW, "");
  assert.equal(ev.length, 2);
  assert.equal(seen[0].tools[0].max_uses, 5);
  const junk = { messages: { create: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "нет данных" }] }) } };
  assert.deepEqual(await makeBoxingFinder(junk, "m")(NOW, ""), []);
});

test("flags: known countries, the UK nations, nothing for unknown ones", () => {
  assert.equal(flagOf("Mexico"), "🇲🇽");
  assert.equal(flagOf("USA"), "🇺🇸");
  assert.equal(flagOf("Uzbekistan"), "🇺🇿");
  assert.equal([...flagOf("England")][0], "🏴");
  assert.equal(flagOf("Atlantis"), "");
  assert.equal(flagOf(), "");
});

test("photos: ESPN headshot from the id or the feed, main and co-main pairs, caption says who fights whom", () => {
  const [e] = parseUfc(UFC_JSON);
  assert.match(e.bouts[0].a.photo, /^https:\/\/a\.espncdn\.com\/i\/headshots\/mma\/players\/full\/\d+\.png$/);
  assert.equal(e.bouts[0].b.photo, "https://img.test/Steve_Garcia.png");
  const p = fightPhotos({ detailed: [e] });
  assert.equal(p.pairs.length, 2);
  assert.match(p.caption, /⭐️ Yair Rodriguez 🆚 Steve Garcia/);
  assert.match(p.caption, /• Roberto Soldić 🆚 Daniel Rodriguez/);
  assert.match(p.caption, /вс 17 янв, 06:00 по Ташкенту/);
  assert.equal(fightPhotos({ detailed: [] }), null);
});

const fakeApi = () => {
  const calls = [];
  return { calls, sendMediaGroup: async (chat, media) => { calls.push(["album", chat, media]); }, sendMessage: async (chat, text, extra) => { calls.push(["text", chat, text, extra]); } };
};
const imgFetch = (bad = []) => async (url) => ({ ok: !bad.some((b) => url.includes(b)), headers: { get: () => "image/png" } });

test("sendFightCard: album of both fighters first, then the card with the keyboard", async () => {
  const card = await buildFightCard({ fetchFn: fakeFetch([[UFC_URL, UFC_JSON], [BOXING_URL, BOXING_HTML]]), now: NOW });
  const api = fakeApi();
  await sendFightCard(api, 42, card, { reply_markup: "MENU" }, imgFetch());
  assert.equal(api.calls[0][0], "album");
  assert.equal(api.calls[0][2].length, 4);
  assert.match(api.calls[0][2][0].caption, /Yair Rodriguez 🆚 Steve Garcia/);
  assert.equal(api.calls[0][2][1].caption, undefined);
  assert.equal(api.calls[1][0], "text");
  assert.equal(api.calls[1][3].reply_markup, "MENU");
});

test("sendFightCard: a pair with a dead photo is left out; no photos at all sends just the text", async () => {
  const card = await buildFightCard({ fetchFn: fakeFetch([[UFC_URL, UFC_JSON], [BOXING_URL, BOXING_HTML]]), now: NOW });
  const api = fakeApi();
  await sendFightCard(api, 42, card, {}, imgFetch(["Daniel_Rodriguez"]));
  assert.equal(api.calls[0][2].length, 2);
  assert.doesNotMatch(api.calls[0][2][0].caption, /Soldić/);
  const api2 = fakeApi();
  await sendFightCard(api2, 42, card, {}, imgFetch(["espncdn", "img.test"]));
  assert.deepEqual(api2.calls.map((c) => c[0]), ["text"]);
  const api3 = { ...fakeApi(), sendMediaGroup: async () => { throw new Error("Bad Request"); } };
  api3.calls = [];
  api3.sendMessage = async (chat, text) => { api3.calls.push(text); };
  await sendFightCard(api3, 42, card, {}, imgFetch());
  assert.equal(api3.calls.length, 1, "a rejected album never stops the text");
});

test("extractJson: fenced block, prose with stray braces around the object", () => {
  assert.deepEqual(extractJson('Вот:\n```json\n{"events": []}\n```'), { events: [] });
  assert.deepEqual(extractJson('Нашёл {мало} данных: {"intro":"x","notes":{}} — готово {ок}'), { intro: "x", notes: {} });
});

test("Claude Code CLI: no API key in its environment, web search only, JSON result read; errors and limits throw", async () => {
  process.env.ANTHROPIC_API_KEY = "sk-test-should-not-pass";
  let seen;
  const ok = makeClaudeCli({ bin: "/x/claude", model: "sonnet", run: async (bin, args, opts) => { seen = { bin, args, opts }; return { stdout: JSON.stringify({ type: "result", subtype: "success", is_error: false, result: '{"intro":"Огонь"}' }) }; } });
  assert.equal(await ok("SYS", "Q"), '{"intro":"Огонь"}');
  assert.equal(seen.bin, "/x/claude");
  assert.equal(seen.opts.env.ANTHROPIC_API_KEY, undefined);
  assert.deepEqual(seen.args.slice(0, 2), ["-p", "Q"]);
  assert.equal(seen.args[seen.args.indexOf("--allowedTools") + 1], "WebSearch");
  assert.equal(seen.args[seen.args.indexOf("--append-system-prompt") + 1], "SYS");
  delete process.env.ANTHROPIC_API_KEY;
  const limit = makeClaudeCli({ run: async () => ({ stdout: JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "Claude usage limit reached" }) }) });
  await assert.rejects(limit("s", "q"), /usage limit/);
  const broken = makeClaudeCli({ run: async () => { throw new Error("ENOENT"); } });
  await assert.rejects(broken("s", "q"), /ENOENT/);
});

test("subscription writer: comments and boxing come from the CLI; a limit leaves UFC and says boxing is missing", async () => {
  const run = async (bin, args) => {
    const prompt = args[1];
    const result = prompt.startsWith("Сегодня") ? "```json\n" + JSON.stringify(FOUND) + "\n```" : '{"intro":"Январь горячий","notes":{}}';
    return { stdout: JSON.stringify({ subtype: "success", is_error: false, result }) };
  };
  const writer = makeWriter(makeClaudeCli({ run }), null);
  const fetchFn = fakeFetch([[UFC_URL, UFC_JSON], [BOXING_URL, WAF_PAGE]]);
  const { text, errors } = await buildFightCard({ fetchFn, now: NOW, writer });
  assert.deepEqual(errors, []);
  assert.match(text, /Январь горячий/);
  assert.match(text, /Amanda Serrano/);
  const limited = makeWriter(makeClaudeCli({ run: async () => ({ stdout: JSON.stringify({ is_error: true, result: "usage limit" }) }) }), null);
  const card = await buildFightCard({ fetchFn, now: NOW, writer: limited });
  assert.match(card.text, /Yair Rodriguez/);
  assert.match(card.text, /Бокс сегодня не нашёлся/);
  assert.equal(typeof makeSubscriptionWriter().findBoxing, "function");
});
