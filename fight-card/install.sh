#!/bin/sh
# Install the daily fight card into the Ultimate AI Control bot (~/tg-agent) on the server.
# Run from this folder on the server, after copying fights.mjs, fights.test.mjs, apply-fights.mjs here.
# Uses the bot's own ~/tg-deploy.sh: tests, offline start, then install, git commit and restart. Nothing is installed if a check fails.
set -e
cd "$(dirname "$0")"
rm -rf /tmp/stage && mkdir -p /tmp/stage
cp ~/tg-agent/bot.mjs fights.mjs fights.test.mjs /tmp/stage/
node apply-fights.mjs /tmp/stage/bot.mjs
node --check /tmp/stage/bot.mjs
sh ~/tg-deploy.sh "Daily fight card: upcoming UFC and boxing at 9:00, /fights on demand"
