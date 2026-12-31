# CLAUDE.md

charleshageit.com: Charles's (GitHub `NXT549`) fun, minimalist developer showcase. Astro 7 static site,
deployed to GitHub Pages by `.github/workflows/deploy.yml`. Project cards, `/projects/<repo>/`, `/about/`
and `/log/` are built from NXT549's public repos at build time; visitors never hit the GitHub API.
`README.md` has commands, config options and the pages; `docs/` has the deeper notes.

## Hard rules

1. **Never reveal where Charles lives.** No city, suburb, region, country, timezone, coordinates or GitHub
   profile location in page copy, meta/OG tags, structured data, the social card, `data/*.json`, docs or
   commit messages. Art and sample data count too (exchange names, ticker suffixes, real symbols), so the
   sketchbook's charts use made-up tickers. A repo's README is published whole, so check a new one before it
   goes up (`hideReadme` leaves it off). Grep `dist/` before pushing if unsure.
2. **Print-shop look only**: vanilla paper, licorice ink and one spot ink that is Pip's flavour (nine of
   them, `data-flavour` on `<html>`), halftone dots, big Fraunces headlines, stickers, Caveat notes, Pip
   the mascot. Fun, with personality. No generic "AI" styling (dark glass, neon gradients, glow orbs).
   Show screenshots before committing to a new visual direction.
3. **Use tokens.** Colours, fonts and spacing come from `src/styles/tokens.css`, shared pieces from
   `theme.css`. No hard-coded values; code that can't use a CSS variable reads the token (`src/lib/tokens.ts`).
   `showcase/test/theme.test.mjs` checks that, and that every ink reads at 4.5:1 in all nine flavours
   (Lighthouse only sees cherry).
4. **Lighthouse**: performance >= 95, 100 for accessibility, best practices and SEO on every page
   (`lighthouserc.json`, blocking on PRs). Minimal JS, lazy images, no render-blocking requests.
5. **Deploy setup stays put**: Pages source is "GitHub Actions", `main` holds source (never a built site),
   keep `public/CNAME`.
6. **Never hand-edit generated output** (`dist/`, `data/github-raw.json`). Change `showcase/config.json`,
   `showcase/*.mjs` or the Astro components instead; `npm run sync` refreshes the data.
7. **Only true things.** Every claim, number and screenshot about a project comes from its repo. No invented
   stats, no placeholder projects, no buttons that go nowhere.

## Before every push

```sh
npm ci
npm run check                     # astro check
npm test                          # node --test
SHOWCASE_OFFLINE=1 npm run build  # offline: uses the saved copy in data/
```

`npm run dev` serves on :4321. `npx lhci autorun` runs Lighthouse locally (needs Chrome).
A cloud sandbox usually can't ask GitHub about the other repos, so build offline there. The saved copy can be
behind, so a page may only exist in CI's build; `npm run sync -- --check` says what's missing.

## Map

- `src/pages/`: `index`, `about`, `log`, `ascii/` (the sketchbook), `projects/[name]`, `404`, `og/` (social cards).
- `src/layouts/`: `Base.astro` (head, SEO, structured data), `Page.astro` (header, footer, page numbers).
- `src/components/`, by where they show up:
  - every page: Header (dateline, masthead), Footer (colophon, ink picker), SectionHead, Icon, Time, Rich.
  - home: Hero, Projects, Sketchbook, Workbench, About.
  - projects: Plate (a card), Mount and Picture (its picture on its ink), Status (sticker), Actions (buttons),
    Player ("Try it right here"), Steps, Readme.
  - terminals and Pip: Screen, Prompt, AsciiFigure, Pip (the live one), PipIcon (SVG, follows the flavour).
- `src/lib/`: `site.ts` (name, links, page numbers), `showcase.ts` (build-time fetch, types), `ascii.ts` (the
  sketchbook's pieces), `readme.ts`, `seo.ts`, `og.ts`, `pip.ts`, `tokens.ts`, `format.ts`.
- `src/scripts/`: `flavour.ts` (the spot ink: set, save, ink flood), `page.ts` (relative dates, scroll-ins),
  `filter.ts` (workbench and log), `shell.ts` (hero terminal), `ascii.ts` (frames, banner maker), `copy.ts`.
- `src/styles/`: `tokens.css`, `theme.css`. Everything else is styled in its component.
- `src/ascii/`: `art/*.txt` (hand-drawn, frames split by `~~~`) and `fonts/*.flf` (FIGlet fonts).
- `showcase/`: dependency-free `fetch.mjs`, `detect.mjs` (pure helpers), `build.mjs` (`npm run sync`), `ascii.mjs`
  (sprites to characters, FIGlet), `cyber.mjs` (the sketchbook's generators and catalogue), `config.json`, `test/`.
- `data/github-raw.json`: the saved copy of GitHub's data, for offline builds and when the API is unreachable.

## Content

- Rebuilds on push to `main`, every 6 hours, manual runs, and `repository_dispatch` type `repo-updated`.
- New public repos appear automatically; forks, archived repos and `hide` entries are skipped.
- Per-project words and pictures go in `repos.<name>` in `showcase/config.json` (options in `README.md`). Feature a
  repo via `featured` there or the `featured` GitHub topic. More in `docs/keeping-it-fresh.md`.
- One set of page numbers everywhere (`CONTENTS` in `src/lib/site.ts`): 01 projects, 02 sketchbook, 03 log,
  04 about; projects are P-01 onward.
- Addresses people may have saved keep working: `/#project-<repo>`, `/?language=…#workbench`,
  `/ascii/?banner=…&font=…`, README heading anchors on project pages.

## Working style

- Branch from `main`, one PR per batch of work. Reset a merged PR's branch onto `main` before reusing it.
- Adding a page, config option, workflow or rule? Update `README.md`, this file and `docs/` in the same PR.
  Keep this file short; delete stale lines.
