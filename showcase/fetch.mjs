// Fetches a GitHub user's public repos (fetchRaw) and turns them into the data every page is built from (normalize).
//
// With a token (GITHUB_TOKEN in Actions) it makes one GraphQL request per 100 repos.
// Without one it falls back to the REST API, which costs 3 requests per shown repo plus 1,
// so it stays inside the 60 requests an hour GitHub allows anonymous callers.
// Manifests and READMEs come from raw.githubusercontent.com in REST mode, which isn't rate-limited the same way.

import {
  assetUrl,
  commitHeadline,
  detectFrameworks,
  frameworkLabel,
  httpUrl,
  isBookkeeping,
  language,
  readmeExcerpt,
  releaseDownloads,
  releaseName,
  slugify,
  splitBlurb,
} from "./detect.mjs";

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";

export class RateLimitError extends Error {}

function headers(token) {
  const h = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "charleshageit.com-showcase",
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

/** One request, tried twice more if GitHub hiccups: a dropped connection or a 5xx shouldn't cost a deploy its fresh data. */
async function request(fetchImpl, url, init = {}) {
  for (let attempt = 0; ; attempt++) {
    const last = attempt === 2;
    try {
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(20000) });
      if (res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")) {
        const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
        throw new RateLimitError(
          `GitHub rate limit hit${reset ? `, resets at ${new Date(reset).toISOString()}` : ""}. Set GITHUB_TOKEN to raise it.`
        );
      }
      if (res.status < 500 || last) return res;
    } catch (err) {
      if (err instanceof RateLimitError || last) throw err;
    }
    await new Promise((done) => setTimeout(done, 400 * 3 ** attempt));
  }
}

async function getJson(fetchImpl, url, token, { allow404 = false } = {}) {
  const res = await request(fetchImpl, url, { headers: headers(token) });
  if (allow404 && res.status === 404) return null;
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.json();
}

async function getRaw(fetchImpl, fullName, path) {
  try {
    const res = await request(fetchImpl, `${RAW}/${fullName}/HEAD/${path}`, {
      headers: { "User-Agent": "charleshageit.com-showcase" },
    });
    return res.ok ? await res.text() : null;
  } catch (err) {
    if (err instanceof RateLimitError) throw err;
    return null;
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ---------------------------------------------------------------- GraphQL

/** How much to keep per repo, for the project pages and the workshop log. */
export const HISTORY = 15; // commits
const RELEASES = 10;
const LANGUAGES = 6;

function fromGraphQLCommit(c) {
  return {
    sha: c.oid,
    shortSha: c.abbreviatedOid,
    message: commitHeadline(c.messageHeadline, c.messageBody),
    date: c.committedDate,
    url: c.url,
  };
}

const QUERY = `
query Showcase($login: String!, $cursor: String) {
  user(login: $login) {
    login url
    repositories(first: 100, after: $cursor, privacy: PUBLIC, ownerAffiliations: OWNER,
                 orderBy: { field: PUSHED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name nameWithOwner url description homepageUrl
        stargazerCount forkCount isFork isArchived isPrivate
        createdAt updatedAt pushedAt
        primaryLanguage { name color }
        languages(first: ${LANGUAGES}, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
        repositoryTopics(first: 20) { nodes { topic { name } } }
        latestRelease {
          tagName name publishedAt url
          releaseAssets(first: 20) { nodes { name downloadUrl } }
        }
        releases(first: ${RELEASES}, orderBy: { field: CREATED_AT, direction: DESC }) {
          nodes { tagName name publishedAt url isDraft isPrerelease }
        }
        defaultBranchRef {
          target {
            ... on Commit {
              oid abbreviatedOid messageHeadline messageBody committedDate url
              history(first: ${HISTORY}) { nodes { oid abbreviatedOid messageHeadline messageBody committedDate url } }
            }
          }
        }
        packageJson: object(expression: "HEAD:package.json") { ... on Blob { text } }
        requirements: object(expression: "HEAD:requirements.txt") { ... on Blob { text } }
        pyproject: object(expression: "HEAD:pyproject.toml") { ... on Blob { text } }
        readme: object(expression: "HEAD:README.md") { ... on Blob { text } }
        readmeLower: object(expression: "HEAD:readme.md") { ... on Blob { text } }
      }
    }
  }
}`;

export function fromGraphQLRepo(node) {
  const commit = node.defaultBranchRef && node.defaultBranchRef.target;
  const rel = node.latestRelease;
  return {
    name: node.name,
    fullName: node.nameWithOwner,
    url: node.url,
    description: node.description,
    homepage: node.homepageUrl,
    stars: node.stargazerCount,
    forks: node.forkCount,
    isFork: node.isFork,
    isArchived: node.isArchived,
    isPrivate: node.isPrivate,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    pushedAt: node.pushedAt,
    primaryLanguage: node.primaryLanguage,
    languages: ((node.languages && node.languages.edges) || []).map((e) => ({
      name: e.node.name,
      color: e.node.color,
      size: e.size,
    })),
    topics: ((node.repositoryTopics && node.repositoryTopics.nodes) || []).map((t) => t.topic.name),
    release: rel
      ? {
          tag: rel.tagName,
          name: rel.name,
          date: rel.publishedAt,
          url: rel.url,
          assets: ((rel.releaseAssets && rel.releaseAssets.nodes) || []).map((a) => ({ name: a.name, url: a.downloadUrl })),
        }
      : null,
    latestCommit: commit && commit.oid ? fromGraphQLCommit(commit) : null,
    commits: ((commit && commit.history && commit.history.nodes) || []).map(fromGraphQLCommit),
    releases: ((node.releases && node.releases.nodes) || [])
      .filter((r) => !r.isDraft)
      .map((r) => ({ tag: r.tagName, name: r.name, date: r.publishedAt, url: r.url, prerelease: Boolean(r.isPrerelease) })),
    packageJson: node.packageJson && node.packageJson.text,
    requirements: node.requirements && node.requirements.text,
    pyproject: node.pyproject && node.pyproject.text,
    readme: (node.readme && node.readme.text) || (node.readmeLower && node.readmeLower.text) || null,
  };
}

export async function fetchViaGraphQL({ login, token, fetchImpl = fetch }) {
  const repos = [];
  let user = null;
  let cursor = null;
  do {
    const res = await request(fetchImpl, `${API}/graphql`, {
      method: "POST",
      headers: { ...headers(token), "Content-Type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { login, cursor } }),
    });
    if (!res.ok) throw new Error(`GraphQL -> ${res.status}`);
    const body = await res.json();
    const u = body.data && body.data.user;
    if (!u) throw new Error(`GraphQL: ${(body.errors || []).map((e) => e.message).join("; ") || "user not found"}`);
    user = user || { login: u.login, url: u.url };
    repos.push(...u.repositories.nodes.map(fromGraphQLRepo));
    cursor = u.repositories.pageInfo.hasNextPage ? u.repositories.pageInfo.endCursor : null;
  } while (cursor);
  return { user, repos };
}

// ---------------------------------------------------------------- REST

export function fromRestRepo(r) {
  return {
    name: r.name,
    fullName: r.full_name,
    url: r.html_url,
    description: r.description,
    homepage: r.homepage,
    stars: r.stargazers_count,
    forks: r.forks_count,
    isFork: r.fork,
    isArchived: r.archived,
    isPrivate: r.private,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    pushedAt: r.pushed_at,
    primaryLanguage: r.language ? { name: r.language, color: null } : null,
    languages: [],
    topics: r.topics || [],
    release: null,
    latestCommit: null,
    commits: [],
    releases: [],
    packageJson: null,
    requirements: null,
    pyproject: null,
    readme: null,
  };
}

function fromRestCommit(c) {
  const [headline, ...body] = String(c.commit.message).split("\n");
  return {
    sha: c.sha,
    shortSha: c.sha.slice(0, 7),
    message: commitHeadline(headline, body.join("\n")),
    date: c.commit.committer ? c.commit.committer.date : c.commit.author.date,
    url: c.html_url,
  };
}

const JS_LANGUAGES = new Set(["JavaScript", "TypeScript", "HTML", "CSS", "Vue", "Svelte", "Astro", "SCSS"]);

export async function fetchViaRest({ login, token, config, fetchImpl = fetch }) {
  const repos = [];
  for (let page = 1; page <= 10; page++) {
    const batch = await getJson(fetchImpl, `${API}/users/${login}/repos?type=owner&sort=pushed&per_page=100&page=${page}`, token);
    repos.push(...batch.map(fromRestRepo));
    if (batch.length < 100) break;
  }

  // Only spend requests on repos that will actually be shown.
  const shown = repos.filter((r) => isShown(r, config, login));
  await mapLimit(shown, 4, async (repo) => {
    const api = `${API}/repos/${repo.fullName}`;
    const [commits, releases, languages] = await Promise.all([
      getJson(fetchImpl, `${api}/commits?per_page=${HISTORY}`, token, { allow404: true }).catch((err) => {
        if (err instanceof RateLimitError) throw err;
        return null; // empty repos answer 409
      }),
      getJson(fetchImpl, `${api}/releases?per_page=${RELEASES}`, token, { allow404: true }),
      getJson(fetchImpl, `${api}/languages`, token, { allow404: true }),
    ]);
    repo.commits = (Array.isArray(commits) ? commits : []).map(fromRestCommit);
    repo.latestCommit = repo.commits[0] || null;

    const published = (releases || []).filter((r) => !r.draft);
    repo.releases = published.map((r) => ({
      tag: r.tag_name,
      name: r.name,
      date: r.published_at,
      url: r.html_url,
      prerelease: Boolean(r.prerelease),
    }));
    const latest = published.find((r) => !r.prerelease);
    if (latest) {
      repo.release = {
        tag: latest.tag_name,
        name: latest.name,
        date: latest.published_at,
        url: latest.html_url,
        assets: (latest.assets || []).map((a) => ({ name: a.name, url: a.browser_download_url })),
      };
    }

    repo.languages = Object.entries(languages || {})
      .map(([name, size]) => ({ name, color: null, size }))
      .sort((a, b) => b.size - a.size)
      .slice(0, LANGUAGES);

    const lang = repo.primaryLanguage && repo.primaryLanguage.name;
    const wantsJs = !lang || JS_LANGUAGES.has(lang);
    const wantsPy = lang === "Python" || lang === "Jupyter Notebook";
    [repo.packageJson, repo.requirements, repo.pyproject, repo.readme] = await Promise.all([
      wantsJs ? getRaw(fetchImpl, repo.fullName, "package.json") : null,
      wantsPy ? getRaw(fetchImpl, repo.fullName, "requirements.txt") : null,
      wantsPy ? getRaw(fetchImpl, repo.fullName, "pyproject.toml") : null,
      getRaw(fetchImpl, repo.fullName, "README.md").then((t) => t || getRaw(fetchImpl, repo.fullName, "readme.md")),
    ]);
  });

  return { user: { login, url: `https://github.com/${login}` }, repos };
}

// ---------------------------------------------------------------- normalise

export function isShown(repo, config, login) {
  const hide = new Set((config.hide || []).map((n) => n.toLowerCase()));
  if (hide.has(repo.name.toLowerCase())) return false;
  if (repo.isPrivate) return false;
  if (repo.isFork && !config.includeForks) return false;
  if (repo.isArchived && !config.includeArchived) return false;
  // The profile README repo (github.com/<login>/<login>) isn't a project.
  if (repo.name.toLowerCase() === String(login).toLowerCase()) return false;
  return true;
}

/** GitHub lets people save "example.com" as a homepage; give it a scheme. */
export function homepageUrl(value) {
  const s = String(value || "").trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(s)) return "https://" + s;
  return null;
}

export function titleFromName(name) {
  return name
    .replace(/[-_]+/g, " ")
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

function facet(repos, pick, label) {
  const counts = new Map();
  for (const r of repos) for (const slug of pick(r)) counts.set(slug, (counts.get(slug) || 0) + 1);
  return [...counts]
    .map(([slug, count]) => ({ slug, label: label(slug), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);
/** A plain name ("lemon", "pip-boot"). These end up in class names and style attributes, so nothing else gets through. */
const word = (value) => (/^[a-z0-9-]+$/.test(value || "") ? value : null);

/** "does" and "how" in the config: short {title, text, note?} entries for the project's page. Anything else is dropped. */
function steps(list) {
  return (Array.isArray(list) ? list : [])
    .filter((x) => x && text(x.title) && text(x.text))
    .map((x) => ({ title: text(x.title), text: text(x.text), note: text(x.note) }))
    .slice(0, 8);
}

/** A picture's address, words and size. Pictures are 1200×630 unless the config says otherwise. */
function picture(src, { alt, width, height, pixelArt } = {}) {
  const url = assetUrl(src);
  return url ? { src: url, alt: text(alt) || "", width: width || 1200, height: height || 630, pixelArt: Boolean(pixelArt) } : null;
}

/**
 * Raw repos (from either API, or the saved copy) plus showcase/config.json, as the data every page is built from.
 * Every URL is checked here, so the pages can print them as they are.
 * @param {{ user: any, repos: any[], fetchedAt?: string | null }} raw
 * @param {any} config
 */
export function normalize({ user, repos, fetchedAt = null }, config) {
  const login = config.user;
  const overrides = config.repos || {};
  const featuredTopic = config.featuredTopic === undefined ? "featured" : config.featuredTopic;
  const featuredOrder = (config.featured || []).map((n) => n.toLowerCase());
  const languageNames = new Map();

  const shown = repos
    .filter((r) => isShown(r, config, login))
    .map((r) => {
      const o = overrides[r.name] || {};
      const topics = [...new Set((r.topics || []).map(slugify))];
      const lang = language(r.primaryLanguage && r.primaryLanguage.name, r.primaryLanguage && r.primaryLanguage.color);
      if (lang) languageNames.set(lang.slug, lang.name);
      const totalSize = (r.languages || []).reduce((s, l) => s + (l.size || 0), 0) || 1;
      const homepage = homepageUrl(o.live || r.homepage);
      const embed = o.embed ? httpUrl(o.embed) || homepage : null;
      const readme = o.hideReadme ? null : r.readme || null;
      // The first sentence is the bold line on the project's plate, the rest is the paragraph under it.
      const [tagline, blurb] = splitBlurb(o.blurb || r.description || readmeExcerpt(readme, 140));
      const title = o.title || titleFromName(r.name);
      const published = (rel) => ({ tag: rel.tag, name: releaseName(rel, title), date: rel.date, url: httpUrl(rel.url) });
      const release = r.release || null;
      const releases = r.releases && r.releases.length ? r.releases : release ? [release] : [];
      const commits = r.commits && r.commits.length ? r.commits : r.latestCommit ? [r.latestCommit] : [];
      return {
        name: r.name,
        title,
        kind: text(o.kind),
        fullName: r.fullName,
        url: httpUrl(r.url),
        tagline,
        blurb,
        highlights: (o.highlights || []).filter(text),
        does: steps(o.does),
        how: steps(o.how),
        homepage,
        embed,
        // Something to play, rather than a website to read.
        playable: Boolean(homepage && (embed || topics.some((t) => /(^|-)(games?|playable)(-|$)/.test(t)))),
        image: picture(o.image, { alt: o.imageAlt, width: o.imageWidth, height: o.imageHeight, pixelArt: o.pixelArt }),
        shots: (o.shots || [])
          .map((s) => ({ ...picture(s.image, s), caption: text(s.caption) }))
          .filter((s) => s.src),
        status: word(o.status),
        pop: word(o.pop),
        scene: word(o.scene),
        note: text(o.note),
        ascii: word(o.ascii), // a sketchbook piece (src/lib/ascii.ts), by its id
        featured:
          featuredOrder.includes(r.name.toLowerCase()) || Boolean(featuredTopic && topics.includes(slugify(featuredTopic))),
        stars: r.stars || 0,
        forks: r.forks || 0,
        language: lang,
        languages: (r.languages || []).map((l) => ({
          ...language(l.name, l.color),
          share: Math.round(((l.size || 0) / totalSize) * 1000) / 10,
        })),
        topics: topics.filter((t) => !featuredTopic || t !== slugify(featuredTopic)),
        frameworks: detectFrameworks({
          packageJson: r.packageJson,
          requirements: r.requirements,
          pyproject: r.pyproject,
          topics,
          extra: o.frameworks || [],
        }).map((slug) => ({ slug, label: frameworkLabel(slug) })),
        createdAt: r.createdAt,
        pushedAt: r.pushedAt,
        commits: commits
          .filter((c) => !isBookkeeping(c.message))
          .map(({ sha, shortSha, message, date, url }) => ({ sha, shortSha, message, date, url: httpUrl(url) })),
        releases: releases.map((rel) => ({ ...published(rel), prerelease: Boolean(rel.prerelease) })),
        release: release && {
          ...published(release),
          downloads: releaseDownloads(release.assets, { expected: o.platforms || [], releaseUrl: httpUrl(release.url) }).filter((d) => httpUrl(d.url)),
        },
        readme,
      };
    })
    .sort((a, b) => String(b.pushedAt).localeCompare(String(a.pushedAt)));

  // The catalogue's order: the config's list, then anything with the featured topic, then the rest by last push.
  const rank = (r) => {
    const i = featuredOrder.indexOf(r.name.toLowerCase());
    return i === -1 ? featuredOrder.length : i;
  };
  const featured = shown
    .filter((r) => r.featured)
    .sort((a, b) => rank(a) - rank(b) || b.stars - a.stars || String(b.pushedAt).localeCompare(String(a.pushedAt)));
  [...featured, ...shown.filter((r) => !r.featured)].forEach((r, i) => { r.number = i + 1; });

  return {
    generatedAt: fetchedAt,
    user: {
      login: user.login,
      url: httpUrl(user.url),
      // The latest push to a shown repo. Hidden ones (like this site) would make every change here look like news.
      lastPushAt: shown[0] ? shown[0].pushedAt : null,
      lastPushRepo: shown[0] ? shown[0].name : null,
    },
    featured: featured.map((r) => r.name),
    facets: {
      languages: facet(shown, (r) => (r.language ? [r.language.slug] : []), (s) => languageNames.get(s) || s),
      frameworks: facet(shown, (r) => r.frameworks.map((f) => f.slug), frameworkLabel),
      topics: facet(shown, (r) => r.topics, (s) => s.replace(/-/g, " ")),
    },
    repos: shown,
  };
}

/**
 * Fetch the raw repo data for config.user: GraphQL when there's a token, REST otherwise (or if GraphQL
 * fails). Only what the site shows is kept: no hidden repos, and no README the config says to hide.
 * @param {any} config
 * @param {{ token?: string | null, fetchImpl?: any, log?: (line: string) => void }} [options]
 */
export async function fetchRaw(config, { token = null, fetchImpl = fetch, log = () => {} } = {}) {
  const login = config.user;
  let raw;
  if (token) {
    try {
      raw = await fetchViaGraphQL({ login, token, fetchImpl });
      log(`GraphQL: ${raw.repos.length} repos`);
    } catch (err) {
      if (err instanceof RateLimitError) throw err;
      log(`GraphQL failed (${err.message}), falling back to REST`);
    }
  }
  if (!raw) {
    raw = await fetchViaRest({ login, token, config, fetchImpl });
    log(`REST${token ? "" : " (no token)"}: ${raw.repos.length} repos`);
  }
  const options = config.repos || {};
  return {
    fetchedAt: new Date().toISOString(),
    user: raw.user,
    repos: raw.repos
      .filter((r) => isShown(r, config, login))
      .map((r) => (options[r.name] && options[r.name].hideReadme ? { ...r, readme: null } : r)),
  };
}

/** The config's featured projects that aren't in this data: a sign that a saved copy is out of date. */
export function missingFeatured({ repos }, config) {
  const names = new Set(repos.map((r) => r.name.toLowerCase()));
  return (config.featured || []).filter((name) => !names.has(name.toLowerCase()));
}

/** Fetch and normalise in one go. */
export async function fetchShowcase(config, opts = {}) {
  return normalize(await fetchRaw(config, opts), config);
}
