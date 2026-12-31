// The seam between GitHub's words and the pages: everything is printed as text unless it's on this short list.
// Run with: node --test "showcase/test/*.test.mjs"
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { renderReadme } from "../../src/lib/readme.ts";

const src = new URL("../../src/", import.meta.url);
const repo = { fullName: "NXT549/pip", title: "Pip", name: "pip" };

test("raw HTML only ever comes from JSON, the README renderer or Pip's own colours", async () => {
  const pages = (await readdir(src, { recursive: true })).filter((file) => file.endsWith(".astro"));
  assert.ok(pages.length > 20);
  for (const page of pages) {
    for (const [, value] of (await readFile(new URL(page, src), "utf8")).matchAll(/set:html=\{(.+?)\}(?=[\s/>])/g)) {
      assert.match(value, /^(jsonForScript\(.+\)|renderReadme\(.+\)|pipPalettes)$/, `${page} prints ${value} as HTML`);
    }
  }
});

test("a README can't run anything", () => {
  const html = renderReadme("<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[a](javascript:alert(1)) [b](//evil.example) ![c](data:text/html,x) `<b>`", repo);
  assert.doesNotMatch(html, /<script|onerror|javascript:|evil\.example|data:/);
  assert.match(html, /<code>&lt;b&gt;<\/code>/);
});

test("a README's links and pictures point back at GitHub, and its headings keep their addresses", () => {
  const html = renderReadme("# Pip\n\n## Download me\n\n#### Way down\n\n[code](src/main.js) [there](#download-me) ![a pic](./docs/pip.png)\n\n## Download me", repo);
  assert.doesNotMatch(html, /<h[12]/); // the page has its own title
  assert.match(html, /<h3 id="download-me">Download me<\/h3>/);
  assert.match(html, /<h4 id="way-down">/); // no skipped level
  assert.match(html, /<h3 id="download-me-1">/);
  assert.match(html, /href="https:\/\/github\.com\/NXT549\/pip\/blob\/HEAD\/src\/main\.js"/);
  assert.match(html, /href="#download-me"/);
  assert.match(html, /src="https:\/\/raw\.githubusercontent\.com\/NXT549\/pip\/HEAD\/docs\/pip\.png" alt="a pic"/);
});
