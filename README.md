# charleshageit.com

Charles's workshop: the little things I've vibe-coded, finished and in progress.
Live at **https://charleshageit.com/**.

It's built with [Astro](https://astro.build) into plain static HTML. GitHub Actions (`.github/workflows/deploy.yml`) puts
it on GitHub Pages on every push to `main` and every 6 hours.

## Working on it

```sh
npm install
npm run dev       # preview at http://localhost:4321, reloads as you save
npm run check     # types
npm test          # the GitHub data, the sketchbook, the inks' contrast
npm run build     # the finished site, in dist/ (SHOWCASE_OFFLINE=1 uses the saved GitHub data)
npm run sync      # fetch the GitHub data and save it (add -- --check to see how old the saved copy is)
npx lhci autorun  # Lighthouse on dist/ (needs Chrome; set CHROME_PATH if it can't find it)
```

Pull requests run the checks, the tests, the build and Lighthouse, where every page has to score at least 95 for
performance and 100 for accessibility, best practices and SEO (`lighthouserc.json`). The reports are attached to each run.

## The projects

Every build asks GitHub about every public repo: releases, languages, topics, recent commits, README. Visitors never do.
The words and pictures come from `showcase/config.json`.

A new public repo gets a line on the workbench, a page and a place in the log at the next build. Its description, website
and topics on GitHub all show up, and until you give it words of its own its page shows the whole README. Forks, archived
repos and anything under `hide` are left out.

- `featured` gives repos a card on the home page, in that order. A repo with the `featured` topic on GitHub joins them.
- `hide` leaves repos out.
- `repos.<name>` dresses one up. Everything is optional:

| Option | What it does |
| --- | --- |
| `title`, `kind` | What to call it, if not the repo's name, and what it is in a word or two ("Idle game") |
| `blurb` | What it's about. The first sentence is the bold line, the rest goes under it |
| `status` | Its sticker: `done` is "Shipped", `wip` is "In progress", and there's `live` and `archived` |
| `live` | Where to play or see it, if not the repo's website on GitHub |
| `embed` | `true` adds "Try it right here", which opens `live` in a window over the page |
| `platforms` | Download buttons to show (`windows`, `macos`, `linux`) even if the latest release has no installer for one |
| `image`, `imageAlt` | Its picture, in `public/img/`. 1200×630, or give `imageWidth` and `imageHeight` |
| `shots` | More pictures for its page: `{image, alt, caption}` |
| `pop` | Its own ink: one of the flavours, like `lemon` |
| `pixelArt`, `scene`, `note` | For a sprite: keep its pixels sharp, stand it on a `"desk"`, write a note beside it |
| `does`, `how` | Up to 8 `{title, text, note?}` each, for "What it does" and "How it works" |
| `ascii` | Its picture from the sketchbook, by id |
| `frameworks` | Tags to add if they aren't found in `package.json`, `requirements.txt`, `pyproject.toml` or the topics |
| `hideReadme` | Leaves the README off its page |

Download buttons come from the files on the latest release (`.exe`, `.dmg`, `.AppImage` and friends). If a picture has a
smaller copy beside it (`name-720.webp`), phones get that one.

To refresh the site straight away, or whenever another repo changes, see
[docs/keeping-it-fresh.md](docs/keeping-it-fresh.md).

## The pages

The site is one catalogue with one set of page numbers, and the menu, the home page, the footers and the social cards all
use them (`CONTENTS` in `src/lib/site.ts`).

| Page | Where | What's there |
| --- | --- | --- |
| Front | `/` | The cover, then a taste of 01 to 04 |
| 01 | `/#projects` | A card for every featured project. Their own pages, `/projects/<repo>/`, are P-01 onward |
| 02 | `/ascii/` | The sketchbook: pictures in plain text, and a banner maker |
| 03 | `/log/` | Every recent change and release, across every project. `/#workbench` is the short version |
| 04 | `/about/` | Who, how and what's on the bench right now |

A picked filter stays in the address (`/?language=typescript#workbench`, `/log/?project=pip`), and so does a banner
(`/ascii/?banner=hello&font=slant#banner`), so they can all be shared. The terminal on the cover takes commands: try
`help`.

## The look

A catalogue printed on a risograph: vanilla paper, licorice ink and one bright spot ink. **The spot ink is Pip's
flavour.** Click Pip, type `pip grape` in the terminal or pick a bean in the footer, and the whole site is reprinted in it.

- **Colours, fonts and spacing** are variables in `src/styles/tokens.css`. The shared pieces (cards, buttons, stickers,
  labels) are listed at the top of `src/styles/theme.css`, and each component keeps its own styles.
- **The nine inks** are one per flavour in `src/components/pip-sprites.js`. `npm test` checks that every one reads at
  4.5:1 and that no colour is written anywhere but the tokens. To add an ink, give the tokens its two colours and its
  `:root[data-flavour]` rule.
- **Type** is Fraunces, Geist, Geist Mono and Caveat, all in `src/fonts/` under the SIL OFL. Fraunces is a cut made for
  this site with fontTools' instancer (`opsz=144, SOFT=100, WONK=1`).
- **Motion** is short, or has a pause button, and is off for anyone who prefers less of it.
- **Social cards** are drawn while building (`src/lib/og.ts`), each project's in its own ink with its picture on it.

## The sketchbook

Nine pictures made of letters, numbers, punctuation and spaces, listed in `PIECES` in `showcase/cyber.mjs`. Pip's are
drawn from his own sprites, the boot log and the process table from the live project list, and the robot by hand
(`src/ascii/art/robot.txt`). The rest are generated, the same way every time.

To add one, put it in `PIECES` and give it its frames in `src/lib/ascii.ts`. Keep it to 45 characters wide, which is what
a phone has room for. A project's `ascii` option can then use its id. The banner maker's FIGlet fonts are in
`src/ascii/fonts/`, each with its author's permission notice.

## Finding your way around

`showcase/` gets the GitHub data into shape in plain Node, with no dependencies. `src/lib/showcase.ts` hands it to the
pages, which are in `src/pages/` and made of `src/components/`. Every file says what it's for at the top, and
[CLAUDE.md](CLAUDE.md) has the map and the house rules. Don't delete `public/CNAME`: it's the custom domain.
