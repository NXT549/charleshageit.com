// The projects, fetched from GitHub once per build and shared by every page that needs them. Fetching and
// tidying live in showcase/ (plain Node, with its own tests); this decides where the data comes from (GitHub
// when it answers, the copy saved in data/ when it doesn't) and gives it types.
import { fetchRaw, missingFeatured, normalize } from "../../showcase/fetch.mjs";
import config from "../../showcase/config.json";
import saved from "../../data/github-raw.json";

interface Facet { slug: string; label: string; count: number }
export interface Language { name: string; slug: string }
interface Step { title: string; text: string; note: string | null }
export interface Picture { src: string; alt: string; width: number; height: number; pixelArt: boolean }
export interface Commit { sha: string; shortSha: string; message: string; date: string; url: string | null }
/** `name` is what the release is called, when that says more than its tag. */
export interface Release { tag: string; name: string | null; date: string; url: string | null }
/** `name` is the file's; a platform that's only on the release page has none. */
export interface Download { platform: string; label: string; name: string | null; url: string }

export interface Project {
  /** The repo's name, which is also its address: /projects/<name>/. */
  name: string;
  title: string;
  /** Its place in the catalogue, from 1. */
  number: number;
  /** What sort of thing it is, in a word or two. */
  kind: string | null;
  fullName: string;
  url: string;
  tagline: string;
  blurb: string;
  does: Step[];
  how: Step[];
  homepage: string | null;
  /** The address to play it at inside a page here, if it can be. */
  embed: string | null;
  playable: boolean;
  image: Picture | null;
  shots: (Picture & { caption: string | null })[];
  status: string | null;
  pop: string | null;
  scene: string | null;
  note: string | null;
  ascii: string | null;
  featured: boolean;
  stars: number;
  forks: number;
  language: Language | null;
  languages: (Language & { share: number })[];
  topics: string[];
  frameworks: { slug: string; label: string }[];
  createdAt: string;
  /** The date of its newest commit. */
  changedAt: string;
  /** Newest first. */
  commits: Commit[];
  releases: (Release & { prerelease: boolean })[];
  release: (Release & { downloads: Download[] }) | null;
  readme: string | null;
}

export interface Showcase {
  /** When GitHub was asked, or null for a saved copy from before that was kept. */
  generatedAt: string | null;
  user: { login: string; url: string; lastChangeAt: string | null };
  featured: string[];
  facets: { languages: Facet[]; frameworks: Facet[]; topics: Facet[] };
  /** Most recently changed first. */
  repos: Project[];
}

// The saved copy still gets today's showcase/config.json, so card edits show up without a fetch.
function fromSaved(why?: string): Showcase {
  const missing = missingFeatured(saved, config);
  if (why) {
    const prefix = process.env.GITHUB_ACTIONS ? "::warning::" : "";
    console.warn(`${prefix}[showcase] couldn't reach GitHub (${why}), using the saved copy in data/`);
    // Publishing this would take projects off the site and break their links. Failing leaves the last good deploy up.
    if (missing.length && process.env.GITHUB_ACTIONS) {
      throw new Error(`The saved copy has no ${missing.join(", ")}, so it isn't fit to publish. Re-run this once GitHub is back, and refresh the copy with: npm run sync`);
    }
  }
  if (missing.length) console.warn(`[showcase] the saved copy has no ${missing.join(", ")} (npm run sync refreshes it)`);
  return normalize(saved, config) as Showcase;
}

async function load(): Promise<Showcase> {
  // SHOWCASE_OFFLINE=1 builds from the saved copy without touching the network.
  if (process.env.SHOWCASE_OFFLINE) return fromSaved();
  const token = process.env.SHOWCASE_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
  try {
    const raw = await fetchRaw(config, { token });
    console.log(`[showcase] fetched ${raw.repos.length} projects from GitHub`);
    return normalize(raw, config) as Showcase;
  } catch (err) {
    return fromSaved((err as Error).message);
  }
}

let cached: Promise<Showcase> | undefined;

/** The showcase data for this build. Every caller shares the same fetch. */
export function getShowcase(): Promise<Showcase> {
  return (cached ??= load());
}

/** Every project in the order the catalogue prints them: the featured ones first. */
export async function getCatalogue(): Promise<Project[]> {
  return [...(await getShowcase()).repos].sort((a, b) => a.number - b.number);
}

/**
 * "2026.12": which issue of the site this is, by the year and month it was printed. A saved copy of the data
 * doesn't say when that was, so the last change to a project has to do.
 */
export async function getIssue(): Promise<string> {
  const { generatedAt, user } = await getShowcase();
  return (generatedAt ?? user.lastChangeAt)?.slice(0, 7).replace("-", ".") ?? "zero";
}

/** A project's own page. */
export const projectPath = (project: Pick<Project, "name">) => `/projects/${encodeURIComponent(project.name)}/`;

/** "P-01": a project's page number. */
export const plate = (project: Pick<Project, "number">) => `P-${String(project.number).padStart(2, "0")}`;

/** A project's sticker: the words, and which badge it's printed on (theme.css). Undefined when it has no status. */
export const stickerFor = (project: Pick<Project, "status">): { label: string; badge: "live" | "wip" | "info" } | undefined =>
  ({
    done: { label: "Shipped", badge: "live" as const },
    live: { label: "Live", badge: "live" as const },
    wip: { label: "In progress", badge: "wip" as const },
    archived: { label: "Archived", badge: "info" as const },
  })[project.status ?? ""];
