#!/usr/bin/env node
// Keeps data/github-raw.json, the saved copy of the GitHub data, up to date. Every deploy fetches its own
// data (src/lib/showcase.ts); the saved copy is what offline builds use, and what a deploy falls back to.
//
//   npm run sync                  fetch from GitHub and save it. If GitHub can't be reached the file is left
//                                 alone and this exits 1.
//   npm run sync -- --check       is the saved copy complete, and how old is it? Exits 1 if a featured project
//                                 is missing from it. No network.
//   npm run sync -- --summary     a Markdown table of what the saved copy holds. No network.
//
// Token (optional): SHOWCASE_TOKEN, GITHUB_TOKEN or GH_TOKEN. Without one it uses the anonymous REST API
// (60 requests an hour), which is plenty for a personal account.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { fetchRaw, missingFeatured, normalize } from "./fetch.mjs";

const CONFIG = new URL("./config.json", import.meta.url);
const SAVED = new URL("../data/github-raw.json", import.meta.url);

const readJson = async (url) => JSON.parse(await readFile(url, "utf8"));
const withoutDate = (raw) => JSON.stringify({ ...raw, fetchedAt: null });

function summary(data) {
  const cell = (value) => String(value ?? "").replace(/\|/g, "\\|");
  const row = (cells) => `| ${cells.map(cell).join(" | ")} |`;
  return [
    `### ${data.repos.length} projects from ${data.user.login}`,
    "",
    `Saved ${data.generatedAt ?? "before dates were kept"}. Featured: ${data.featured.join(", ") || "none"}.`,
    "",
    row(["Repo", "Language", "Frameworks", "Release", "Last change"]),
    row(["---", "---", "---", "---", "---"]),
    ...data.repos.map((r) => {
      const last = r.commits[0];
      return row([
        r.featured ? `**${r.name}**` : r.name,
        r.language?.name,
        r.frameworks.map((f) => f.label).join(", "),
        r.release?.tag,
        last && `${last.date.slice(0, 10)} ${last.message.slice(0, 60)}`,
      ]);
    }),
  ].join("\n");
}

function check(data, config) {
  const days = data.generatedAt ? Math.floor((Date.now() - new Date(data.generatedAt)) / 86_400_000) : null;
  console.log(`Saved copy: ${data.repos.length} projects, ${days === null ? "from before dates were kept" : `${days} days old`}`);
  const missing = missingFeatured(data, config);
  if (missing.length) throw new Error(`Missing from the saved copy: ${missing.join(", ")}. Run: npm run sync`);
  console.log("Every featured project is in it");
}

async function sync(config) {
  const token = process.env.SHOWCASE_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
  const raw = await fetchRaw(config, { token, log: (line) => console.log(line) });
  const missing = missingFeatured(raw, config);
  if (missing.length) throw new Error(`GitHub has no public repo called ${missing.join(" or ")} (see "featured" in showcase/config.json)`);
  const old = await readJson(SAVED).catch(() => null);
  if (old && withoutDate(old) === withoutDate(raw)) return console.log("Nothing new on GitHub, data/github-raw.json is up to date");
  await writeFile(SAVED, JSON.stringify(raw, null, 2) + "\n");
  console.log(`Saved ${raw.repos.length} projects to data/github-raw.json`);
}

async function main(args) {
  const config = await readJson(CONFIG);
  if (!args.length) return sync(config);
  if (args.length > 1 || !["--check", "--summary"].includes(args[0])) {
    throw new Error(`Unknown option: ${args.join(" ")}. Use --check, --summary or nothing at all`);
  }
  const data = normalize(await readJson(SAVED), config);
  if (args[0] === "--check") check(data, config);
  else console.log(summary(data));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  });
}
