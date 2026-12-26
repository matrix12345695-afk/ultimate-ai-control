// Adds the daily fight card to bot.mjs: import, FIGHTS_HOUR, sendFights(), the daily slot, the /fights command
// and the "🥊 Бои" button in the bottom keyboard. Each step checks its own marker, so running it again,
// or on a bot.mjs that has the first version, adds only what is missing.
// Usage: node apply-fights.mjs path/to/bot.mjs
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
if (!file) { console.error("usage: node apply-fights.mjs bot.mjs"); process.exit(2); }
let src = readFileSync(file, "utf8");
const done = [];

function step(name, marker, anchor, text, where = "after") {
  if (src.includes(marker)) return;
  const m = src.match(anchor);
  if (!m) { console.error(`fights: anchor not found for "${name}": ${anchor}`); process.exit(1); }
  const at = where === "after" ? m.index + m[0].length : m.index;
  src = src.slice(0, at) + text + src.slice(at);
  done.push(name);
}

const SEND_FIGHTS = `// Daily fight card: upcoming UFC and big boxing, fighters' photos, and a lively line from Claude. Facts are printed by code.
// Claude works through Claude Code on the owner's subscription, never through the API key.
async function sendFights() {
  const card = await buildFightCard({
    writer: makeSubscriptionWriter(),
    nowText: typeof nowText === "function" ? nowText() : \`Сейчас \${new Date().toLocaleString("ru-RU")}\`,
  });
  if (card.errors.length) console.error("fights:", card.errors.join("; "));
  await sendFightCard(bot.api, OWNER_ID, card, { reply_markup: menu }); // the keyboard rides along, so the new button shows up
}

`;

// 1. import: whatever an earlier version imported, it becomes the current list
const IMPORT = 'import { buildFightCard, makeSubscriptionWriter, sendFightCard } from "./fights.mjs";';
src = src.replace(/^import \{[^}]*\} from "\.\/fights\.mjs";$/m, IMPORT);
step("import", 'from "./fights.mjs"', /^import .* from "\.\/logic\.mjs";\n/m, IMPORT + "\n");
// 2. the hour, next to the morning brief hour
step("hour", "const FIGHTS_HOUR", /^const MORNING_HOUR = .*\n/m, "const FIGHTS_HOUR = Number(process.env.FIGHTS_HOUR ?? 9); // daily UFC and boxing card\n");
// 3. the sender: earlier versions sent text only, or paid Claude from the API key; both are replaced
if (!src.includes("writer: makeSubscriptionWriter()")) {
  const old = src.match(/^\/\/ Daily fight card:.*\n(?:\/\/.*\n)*async function sendFights\(\) \{[\s\S]*?\n\}\n\n/m);
  if (old) { src = src.replace(old[0], SEND_FIGHTS); done.push("sender on the subscription"); }
  else step("sender on the subscription", "async function sendFights()", /^async function onceADay\(/m, SEND_FIGHTS, "before");
}
// 4. the daily slot, right after the morning brief slot
step("daily slot", '"fights_day"', /^\s*await onceADay\("morning_day", MORNING_HOUR, morningBrief\);\n/m, '  await onceADay("fights_day", FIGHTS_HOUR, sendFights);\n');
// 5. /fights on demand, registered with the other commands
step("/fights", 'bot.command("fights"', /^bot\.command\("start", /m, `bot.command("fights", (ctx) => isOwner(ctx) && actions.fights(ctx));
`, "before");
// 6. the button: a row of its own at the end of the bottom keyboard
step("button", '["🥊 Бои", "fights"]', /^const MENU = \[\n[\s\S]*?\n(?=\];\n)/m, '  [["🥊 Бои", "fights"]],\n');
// 7. what the button and /fights do
step("action", "actions.fights =", /^for \(const \[label, name\] of MENU\.flat\(\)\) \{/m, `actions.fights = async (ctx) => {
  await ctx.reply("🥊 Собираю расписание боёв…");
  await sendFights().catch((e) => ctx.reply(\`Не получилось: \${e?.message ?? e}\`));
};
`, "before");
// Version 1 registered /fights with its own body; it now goes through actions.fights like the button.
src = src.replace(/^bot\.command\("fights", async \(ctx\) => \{\n  if \(!isOwner\(ctx\)\) return;\n  await ctx\.reply\("🥊 Собираю расписание боёв…"\);\n  await sendFights\(\)\.catch\(\(e\) => ctx\.reply\(`Не получилось: \$\{e\?\.message \?\? e\}`\)\);\n\}\);\n/m,
  () => { done.push("/fights via the button's action"); return 'bot.command("fights", (ctx) => isOwner(ctx) && actions.fights(ctx));\n'; });

writeFileSync(file, src);
console.log(done.length ? `fights: bot.mjs patched (${done.join(", ")})` : "fights: already in bot.mjs, nothing to do");
