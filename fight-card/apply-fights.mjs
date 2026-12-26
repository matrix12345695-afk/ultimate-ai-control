// Adds the daily fight card to bot.mjs: import, FIGHTS_HOUR, sendFights(), the daily slot and the /fights command.
// Usage: node apply-fights.mjs path/to/bot.mjs   (safe to run twice: an already patched file is left as it is)
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
if (!file) { console.error("usage: node apply-fights.mjs bot.mjs"); process.exit(2); }
let src = readFileSync(file, "utf8");
if (src.includes('from "./fights.mjs"')) { console.log("fights: already in bot.mjs, nothing to do"); process.exit(0); }

function insert(anchor, text, where = "after") {
  const re = anchor instanceof RegExp ? anchor : new RegExp(anchor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const m = src.match(re);
  if (!m) { console.error(`fights: anchor not found: ${anchor}`); process.exit(1); }
  const at = where === "after" ? m.index + m[0].length : m.index;
  src = src.slice(0, at) + text + src.slice(at);
}

// 1. import, right after the logic.mjs import line
insert(/^import .* from "\.\/logic\.mjs";\n/m, 'import { buildFightCard, makeWriter } from "./fights.mjs";\n');
// 2. the hour, next to the morning brief hour
insert(/^const MORNING_HOUR = .*\n/m, "const FIGHTS_HOUR = Number(process.env.FIGHTS_HOUR ?? 9); // daily UFC and boxing card\n");
// 3. the sender, before the daily scheduler helper
insert(/^async function onceADay\(/m, `// Daily fight card: upcoming UFC and big boxing (ESPN schedules), with a lively line from Claude. Facts are printed by code.
async function sendFights() {
  const { text, errors } = await buildFightCard({
    writer: makeWriter(claude, FAST_MODEL),
    nowText: typeof nowText === "function" ? nowText() : \`Сейчас \${new Date().toLocaleString("ru-RU")}\`,
  });
  if (errors.length) console.error("fights:", errors.join("; "));
  await bot.api.sendMessage(OWNER_ID, text, { link_preview_options: { is_disabled: true } });
}

`, "before");
// 4. the daily slot, right after the morning brief slot
insert(/^(\s*)await onceADay\("morning_day", MORNING_HOUR, morningBrief\);\n/m, '  await onceADay("fights_day", FIGHTS_HOUR, sendFights);\n');
// 5. /fights on demand, registered with the other commands
insert(/^bot\.command\("start", /m, `bot.command("fights", async (ctx) => {
  if (!isOwner(ctx)) return;
  await ctx.reply("🥊 Собираю расписание боёв…");
  await sendFights().catch((e) => ctx.reply(\`Не получилось: \${e?.message ?? e}\`));
});
`, "before");

writeFileSync(file, src);
console.log("fights: bot.mjs patched (import, FIGHTS_HOUR, sendFights, daily slot, /fights)");
