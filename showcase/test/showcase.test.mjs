// The GitHub data: fetching it, tidying it and reading it. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assetUrl,
  commitHeadline,
  detectFrameworks,
  httpUrl,
  isBookkeeping,
  readmeExcerpt,
  releaseDownloads,
  releaseName,
  slugify,
  splitBlurb,
} from "../detect.mjs";
import { fetchRaw, fetchShowcase, fetchViaGraphQL, homepageUrl, missingFeatured, normalize, RateLimitError } from "../fetch.mjs";
import { renderRepoGrid, renderSpotlight } from "../render.mjs";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/graphql.json", import.meta.url), "utf8"));
const config = JSON.parse(readFileSync(new URL("../config.json", import.meta.url), "utf8"));
const nodes = fixture.data.user.repositories.nodes;

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function graphqlFetch(calls = []) {
  return async (url, init) => {
    calls.push(url);
    assert.equal(url, "https://api.github.com/graphql");
    assert.match(init.headers.Authorization, /^Bearer /);
    return json(fixture);
  };
}

// The same repos as the GraphQL fixture, served the way the REST API and raw.githubusercontent.com would.
function restFetch(calls = []) {
  const byName = new Map(nodes.map((n) => [n.name, n]));
  return async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (u.hostname === "raw.githubusercontent.com") {
      const [, , repo, , ...rest] = u.pathname.split("/");
      const n = byName.get(repo);
      const file = rest.join("/");
      const blob = {
        "package.json": n.packageJson,
        "requirements.txt": n.requirements,
        "pyproject.toml": n.pyproject,
        "README.md": n.readme,
        "readme.md": n.readmeLower,
      }[file];
      return blob ? new Response(blob.text) : new Response("404: Not Found", { status: 404 });
    }
    if (u.pathname === "/users/NXT549/repos") {
      return json(
        nodes.map((n) => ({
          name: n.name,
          full_name: n.nameWithOwner,
          html_url: n.url,
          description: n.description,
          homepage: n.homepageUrl,
          stargazers_count: n.stargazerCount,
          forks_count: n.forkCount,
          fork: n.isFork,
          archived: n.isArchived,
          private: n.isPrivate,
          created_at: n.createdAt,
          updated_at: n.updatedAt,
          pushed_at: n.pushedAt,
          language: n.primaryLanguage && n.primaryLanguage.name,
          topics: n.repositoryTopics.nodes.map((t) => t.topic.name),
        }))
      );
    }
    const m = u.pathname.match(/^\/repos\/NXT549\/([^/]+)\/(commits|releases|languages)$/);
    if (m) {
      const n = byName.get(m[1]);
      if (m[2] === "languages") return json(Object.fromEntries(n.languages.edges.map((e) => [e.node.name, e.size])));
      if (m[2] === "commits") {
        const c = n.defaultBranchRef && n.defaultBranchRef.target;
        const history = c ? (c.history ? c.history.nodes : [c]) : [];
        return c
          ? json(history.map((h) => ({ sha: h.oid, html_url: h.url, commit: { message: h.messageHeadline + "\n\n" + (h.messageBody || "body"), committer: { date: h.committedDate } } })))
          : json({ message: "Git Repository is empty." }, 409);
      }
      const all = n.releases ? n.releases.nodes : n.latestRelease ? [n.latestRelease] : [];
      return json(
        all.map((r) => ({
          tag_name: r.tagName,
          name: r.name,
          published_at: r.publishedAt,
          html_url: r.url,
          draft: Boolean(r.isDraft),
          prerelease: Boolean(r.isPrerelease),
          assets: (r.tagName === n.latestRelease.tagName ? n.latestRelease.releaseAssets.nodes : []).map((a) => ({ name: a.name, browser_download_url: a.downloadUrl })),
        }))
      );
    }
    throw new Error("unexpected request " + url);
  };
}

const NOW = "2026-10-09T13:00:00.000Z";

/** The fixture as the pages see it, with the real config unless a test brings its own. */
async function graphqlData(options = config) {
  const raw = await fetchViaGraphQL({ login: "NXT549", token: "t", fetchImpl: graphqlFetch() });
  return normalize({ ...raw, fetchedAt: NOW }, options);
}
const project = (data, name) => data.repos.find((r) => r.name === name);

// ---------------------------------------------------------------- detect

test("slugify handles languages with symbols", () => {
  assert.equal(slugify("C++"), "cpp");
  assert.equal(slugify("C#"), "csharp");
  assert.equal(slugify("Jupyter Notebook"), "jupyter-notebook");
});

test("detects frameworks from manifests, topics and overrides", () => {
  assert.deepEqual(detectFrameworks({ packageJson: '{"devDependencies":{"vite":"6","typescript":"5"}}' }), ["vite"]);
  assert.deepEqual(detectFrameworks({ packageJson: '{"devDependencies":{"electron":"33"}}', topics: ["electron-app"] }), ["electron"]);
  assert.deepEqual(detectFrameworks({ requirements: "# comment flask\nrequests==2\nFlask>=3.0\n" }), ["flask"]);
  assert.deepEqual(detectFrameworks({ pyproject: '[project]\ndependencies = [\n  "pygame-ce>=2",\n]' }), ["pygame"]);
  assert.deepEqual(detectFrameworks({ packageJson: '{"main":"index.js","dependencies":{"chalk":"5"}}' }), ["nodejs"]);
  assert.deepEqual(detectFrameworks({ packageJson: '{"dependencies":{"@sveltejs/kit":"2","svelte":"5"}}' }), ["sveltekit"]);
  assert.deepEqual(detectFrameworks({ topics: ["nextjs", "game"], extra: ["Phaser"] }), ["nextjs", "phaser"]);
  assert.deepEqual(detectFrameworks({ packageJson: "not json" }), []);
});

test("README excerpt skips badges, images and headings and keeps inline code", () => {
  const md = nodes.find((n) => n.name === "hamster-slots").readme.text;
  const out = readmeExcerpt(md);
  assert.match(out, /^A cute pixel-art idle slot machine, powered by a hamster on a wheel\./);
  assert.doesNotMatch(out, /badge|\*\*|<|#|!\[/);
  assert.match(readmeExcerpt("Run it with `npm run dev` and then open the browser at localhost."), /`npm run dev`/);
  const long = readmeExcerpt("word ".repeat(200), 100);
  assert.ok(long.length <= 100 && long.endsWith("…"));
  assert.equal(readmeExcerpt("# Title only\n\n![img](x.png)"), null);
  assert.equal(readmeExcerpt(null), null);
});

test("release downloads pick one asset per platform and skip blockmaps", () => {
  const assets = nodes.find((n) => n.name === "pip").latestRelease.releaseAssets.nodes.map((a) => ({ name: a.name, url: a.downloadUrl }));
  assert.deepEqual(
    releaseDownloads(assets).map((d) => [d.platform, d.name]),
    [["windows", "Pip-Setup-1.2.0.exe"], ["macos", "Pip-1.2.0-arm64.dmg"]]
  );
  assert.deepEqual(releaseDownloads([{ name: "app-linux-x64.tar.gz", url: "u" }, { name: "checksums.txt", url: "u" }]).map((d) => d.platform), ["linux"]);
  assert.deepEqual(releaseDownloads([{ name: "Pip-1.2.0-arm64-mac.zip", url: "u" }, { name: "Pip-win.zip", url: "u" }]).map((d) => d.platform), ["windows", "macos"]);
  // an expected platform with no asset falls back to the release page
  assert.deepEqual(releaseDownloads([{ name: "Pip-Setup.exe", url: "exe" }], { expected: ["windows", "macos"], releaseUrl: "rel" }), [
    { platform: "windows", label: "Windows", name: "Pip-Setup.exe", url: "exe" },
    { platform: "macos", label: "Mac", name: null, url: "rel" },
  ]);
});

test("merge commits show the pull request title", () => {
  assert.equal(commitHeadline("Merge pull request #13 from NXT549/claude/x", "\nAdd the Welcome Mat\n\nmore"), "Add the Welcome Mat (#13)");
  assert.equal(commitHeadline("Merge pull request #13 from NXT549/claude/x", ""), "Merge pull request #13 from NXT549/claude/x");
  assert.equal(commitHeadline("Fix the reels", "body"), "Fix the reels");
});

test("headlines GitHub cut short are put back together", () => {
  assert.equal(commitHeadline("Make Pip run properly on macOS, with a build and a CI job…", "… to test it\n\nmore"), "Make Pip run properly on macOS, with a build and a CI job to test it");
  assert.equal(commitHeadline("Wait for it…", "the punchline"), "Wait for it…"); // someone's own ellipsis
});

test("git's own bookkeeping isn't news", () => {
  for (const line of ["Merge main into claude/mac-support", "Merge branch 'main' of github.com/x/y", "Merge remote-tracking branch 'origin/main'"]) assert.ok(isBookkeeping(line), line);
  for (const line of ["Add the Welcome Mat (#13)", "Merge the two shops into one", "Main menu: bigger buttons"]) assert.ok(!isBookkeeping(line), line);
});

test("a release's name is kept only when it says more than the tag", () => {
  const name = (tag, name, title) => releaseName({ tag, name }, title);
  assert.equal(name("v3.0", "Server Farm Tycoon v3.0 (Automation)", "Server Farm Tycoon"), "Automation");
  assert.equal(name("v1.9.1", 'v1.9.1 "Welcome Mat"', "Hamster Slots"), "Welcome Mat");
  assert.equal(name("v1.0.0", "First steps", "Pip"), "First steps");
  assert.equal(name("v2", "Pip 2: the (small) sequel", "Pip"), "the (small) sequel");
  for (const [tag, said, title] of [["v2.3", "Stock Review 2.3", "Stock Review"], ["v1.6-1.7.1", "1.6.0-1.7.1", "Hamster Slots"], ["v1.2.0", "v1.2.0", "Pip"], ["v1.2.0", null, "Pip"]]) {
    assert.equal(name(tag, said, title), null, String(said));
  }
});

test("only http(s) links and files in public/ get through", () => {
  assert.equal(httpUrl(" https://example.com/x "), "https://example.com/x");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "//evil.example", "/img/a.webp", "", null]) assert.equal(httpUrl(bad), null, String(bad));
  for (const path of ["./img/a.webp", "img/a.webp", "/img/a.webp"]) assert.equal(assetUrl(path), "/img/a.webp");
  for (const bad of ["../secret", "img/../../secret", "//evil.example/x.png", "javascript:alert(1)", "", null]) assert.equal(assetUrl(bad), null, String(bad));
});

test("a blurb's first sentence is the tagline", () => {
  assert.deepEqual(splitBlurb("A tiny pet. He naps. A lot."), ["A tiny pet.", "He naps. A lot."]);
  assert.deepEqual(splitBlurb("No full stop here"), ["No full stop here", ""]);
  assert.deepEqual(splitBlurb("Version 2.6 is out. Go on."), ["Version 2.6 is out.", "Go on."]);
  assert.deepEqual(splitBlurb(null), ["", ""]);
});

test("homepages without a scheme get https, anything else is dropped", () => {
  assert.equal(homepageUrl("charleshageit.com"), "https://charleshageit.com");
  assert.equal(homepageUrl("https://nxt549.github.io/x/"), "https://nxt549.github.io/x/");
  assert.equal(homepageUrl("javascript:alert(1)"), null);
  assert.equal(homepageUrl(""), null);
});

// ---------------------------------------------------------------- normalise

test("hides configured repos, forks and the profile repo; orders by last push", async () => {
  const data = await graphqlData();
  assert.deepEqual(data.repos.map((r) => r.name), ["hamster-slots", "pip", "weather-bot"]);
});

test("the catalogue is numbered: the config's order, then the featured topic, then the rest by last push", async () => {
  const data = await graphqlData({ ...config, featured: ["pip"] });
  assert.deepEqual(data.featured, ["pip", "hamster-slots"]); // hamster-slots has the "featured" topic
  assert.deepEqual(data.repos.map((r) => [r.name, r.number]), [["hamster-slots", 2], ["pip", 1], ["weather-bot", 3]]);
  assert.deepEqual((await graphqlData({ ...config, featured: [] })).featured, ["hamster-slots"]);
});

test("projects carry what the pages print", async () => {
  const data = await graphqlData({ ...config, repos: {} });
  const slots = project(data, "hamster-slots");
  assert.equal(slots.title, "Hamster Slots");
  assert.deepEqual(slots.language, { name: "TypeScript", slug: "typescript", color: "#3178c6" });
  assert.deepEqual(slots.frameworks, [{ slug: "vite", label: "Vite" }]);
  assert.deepEqual(slots.topics, ["game", "pixel-art", "idle-game"]); // "featured" is ours, not a topic
  assert.equal(slots.languages[0].share, 90);
  assert.deepEqual([slots.release.tag, slots.release.name], ["v1.9.1", "Welcome Mat"]);
  assert.equal(slots.homepage, "https://nxt549.github.io/hamster-slots/");
  assert.equal(slots.playable, true); // it has the "game" topic and a website

  const pip = project(data, "pip");
  assert.equal(pip.homepage, null);
  assert.equal(pip.playable, false);
  assert.deepEqual(pip.release.downloads.map((d) => d.label), ["Windows", "Mac"]);

  assert.deepEqual(data.facets.languages.map((f) => [f.slug, f.label, f.count]), [
    ["javascript", "JavaScript", 1],
    ["python", "Python", 1],
    ["typescript", "TypeScript", 1],
  ]);
  assert.deepEqual(data.facets.frameworks.map((f) => f.label), ["Electron", "Flask", "Vite"]);
  assert.equal(data.user.lastPushRepo, "hamster-slots"); // not the hidden site repo, which this site's own pushes would keep first
  assert.equal(data.generatedAt, NOW);
});

test("the config fills in a project's page", async () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ title: ` T${i} `, text: "t" }));
  const pip = project(
    await graphqlData({
      ...config,
      repos: {
        pip: {
          title: "Pip!",
          kind: "Desktop pet",
          blurb: "Small friend. Likes water.",
          live: "https://example.com/pip/",
          embed: true,
          image: "./img/pip-icon.png",
          imageAlt: "Pip",
          imageWidth: 256,
          imageHeight: 256,
          shots: [{ image: "./img/a.webp", alt: "A", caption: "First" }, { image: "../nope.png", alt: "B" }],
          does: [...many, "nope", { title: 1 }],
          how: [{ title: "a", text: "b", note: "n" }, { text: "no title" }],
        },
      },
    }),
    "pip"
  );
  assert.deepEqual([pip.title, pip.kind, pip.tagline, pip.blurb], ["Pip!", "Desktop pet", "Small friend.", "Likes water."]);
  assert.deepEqual([pip.homepage, pip.embed, pip.playable], ["https://example.com/pip/", "https://example.com/pip/", true]);
  assert.deepEqual(pip.image, { src: "/img/pip-icon.png", alt: "Pip", width: 256, height: 256, pixelArt: false });
  assert.deepEqual(pip.shots, [{ src: "/img/a.webp", alt: "A", width: 1200, height: 630, pixelArt: false, caption: "First" }]);
  assert.equal(pip.does.length, 8);
  assert.equal(pip.does[0].title, "T0");
  assert.deepEqual(pip.how, [{ title: "a", text: "b", note: "n" }]);
});

test("nothing unsafe reaches a link or a style", async () => {
  const data = await graphqlData({
    ...config,
    repos: {
      "weather-bot": { live: "javascript:alert(1)", embed: "javascript:alert(1)", image: "javascript:alert(1)", pop: "red); background: url(x", scene: "a b", status: '"><script>', ascii: "../x" },
    },
  });
  const bot = project(data, "weather-bot");
  for (const key of ["homepage", "embed", "image", "pop", "scene", "status", "ascii"]) assert.equal(bot[key], null, key);
  assert.doesNotMatch(JSON.stringify(data.repos.map((r) => [r.url, r.homepage, r.release, r.releases, r.commits])), /javascript:/);
});

test("projects keep their recent commits and published releases", async () => {
  const data = await graphqlData();
  const pip = project(data, "pip");
  assert.deepEqual(
    pip.commits.map((c) => [c.shortSha, c.message]),
    [["0f1e2d3", "Add the candy cane flavour"], ["9a8b7c6", "Teach Pip to nap when you wander off (#4)"]]
  );
  assert.deepEqual(pip.releases.map((r) => [r.tag, r.name]), [["v1.2.0", null], ["v1.0.0", "First steps"]]); // no drafts
  assert.match(pip.readme, /desktop/);
  // Without a history (old saved copies), the latest commit and release stand in.
  const slots = project(data, "hamster-slots");
  assert.deepEqual(slots.commits.map((c) => c.shortSha), ["a1b2c3d"]);
  assert.equal(slots.releases[0].tag, slots.release.tag);
});

test("a hidden README is dropped before it's saved, not just before it's shown", async () => {
  const options = { ...config, repos: { pip: { hideReadme: true } } };
  const raw = await fetchRaw(options, { token: "t", fetchImpl: graphqlFetch() });
  assert.equal(raw.repos.find((r) => r.name === "pip").readme, null);
  assert.ok(raw.repos.find((r) => r.name === "hamster-slots").readme);
  assert.deepEqual(raw.repos.map((r) => r.name), ["hamster-slots", "pip", "weather-bot"]); // and hidden repos aren't saved at all
  assert.equal(project(normalize(raw, options), "pip").readme, null);
});

test("a saved copy without a featured project is noticed", async () => {
  const data = await graphqlData();
  assert.deepEqual(missingFeatured(data, { featured: ["Pip", "gone"] }), ["gone"]);
  assert.deepEqual(missingFeatured(data, {}), []);
});

// ---------------------------------------------------------------- fetching

test("without a token it uses REST and stays well inside the anonymous rate limit", async () => {
  const calls = [];
  const data = await fetchShowcase(config, { token: null, fetchImpl: restFetch(calls) });
  const api = calls.filter((u) => u.startsWith("https://api.github.com"));
  assert.equal(api.length, 1 + 3 * data.repos.length); // the repo list, then commits, releases and languages per shown repo
  assert.ok(!api.some((u) => /python-scripts|some-fork|charleshageit/.test(u)), "no requests for hidden repos");
  assert.deepEqual({ ...data, generatedAt: NOW }, await graphqlData()); // and it's the same site either way
});

test("falls back to REST when GraphQL fails", async () => {
  const rest = restFetch();
  const logs = [];
  const fetchImpl = async (url, init) => (url.endsWith("/graphql") ? json({ message: "Bad credentials" }, 401) : rest(url, init));
  const data = await fetchShowcase(config, { token: "t", fetchImpl, log: (m) => logs.push(m) });
  assert.equal(data.repos.length, 3);
  assert.match(logs.join("\n"), /falling back to REST/);
});

test("a rate limit is reported, not swallowed", async () => {
  const fetchImpl = async () => json({ message: "API rate limit exceeded" }, 403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1791554952" });
  await assert.rejects(fetchShowcase(config, { fetchImpl }), RateLimitError);
});

test("a hiccup is retried, and an outage is reported", async () => {
  const rest = restFetch();
  let failures = 2;
  const flaky = async (url, init) => {
    if (failures-- > 0) {
      if (failures) throw new TypeError("fetch failed");
      return json({ message: "Bad gateway" }, 502);
    }
    return rest(url, init);
  };
  assert.equal((await fetchShowcase(config, { fetchImpl: flaky })).repos.length, 3);
  await assert.rejects(fetchShowcase(config, { fetchImpl: async () => json({}, 503) }), /-> 503/);
});

// ---------------------------------------------------------------- rendering

test("rendering escapes GitHub text", async () => {
  const html = renderRepoGrid(await graphqlData());
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!/href="javascript:/i.test(html));
  assert.ok(html.includes("Handle &quot;rain&quot; &amp; &lt;hail&gt;"));
});

test("project cards expose data attributes for filtering", async () => {
  const html = renderRepoGrid(await graphqlData());
  assert.equal((html.match(/<article class="repo-card /g) || []).length, 3);
  assert.match(html, /data-repo="hamster-slots" data-language="typescript" data-frameworks="vite" data-topics="game pixel-art idle-game"/);
  assert.match(html, /<a class="repo-card__link" href="\/projects\/hamster-slots\/">hamster-slots<\/a>/);
});

test("the plates are numbered in catalogue order, with downloads and a demo", async () => {
  const html = renderSpotlight(await graphqlData());
  assert.ok(html.indexOf('id="project-hamster-slots"') < html.indexOf('id="project-pip"'));
  assert.match(html, /data-embed="https:\/\/nxt549\.github\.io\/hamster-slots\/"/);
  assert.match(html, /href="https:\/\/github\.com\/NXT549\/pip\/releases\/download\/v1\.2\.0\/Pip-Setup-1\.2\.0\.exe"[^>]*>.*Windows/);
  assert.match(html, /id="project-pip"[\s\S]*?<span class="spotlight__no" aria-hidden="true">02<\/span>/);
});
