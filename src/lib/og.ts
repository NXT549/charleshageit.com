// Renders the 1200×630 social preview cards at build time (satori → SVG → PNG).
// They're printed like the site: vanilla paper, licorice ink, a disc of spot ink, a halftone field of its partner
// and a colophon along the bottom. Pip stands on the disc, or on top of the picture if the card has one.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp from "sharp";
import { PIP_HEIGHT, PIP_WIDTH, pipSvgPaths } from "./pip";
import { printing, token } from "./tokens";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

// The theme's own colours, read out of the stylesheet because satori can't use CSS variables.
const C = {
  paper: token("paper"),
  paper3: token("paper-3"),
  ink: token("ink"),
  soft: token("ink-soft"),
  onInk: token("on-ink"),
  onInkFaint: token("on-ink-faint"),
};
const STROKE = 3; // the page's 1.5px rules, at the card's 2x scale
const BAND = 78; // the colophon's height
const LEADING = 0.94;

export interface OgCard {
  /** Big headline. */
  title: string;
  /** A line or two under the headline. */
  subtitle: string;
  /** Small uppercase label above the headline. */
  eyebrow: string;
  /** The sticker. */
  stamp?: string;
  /** What Pip has to say, handwritten. Only on cards without a picture. */
  note?: string;
  /** A picture in public/, as a site path. */
  picture?: string;
  /** The flavour it's printed in. Cherry if there isn't one. */
  ink?: string | null;
  /** Cells of the colophon along the bottom, as [label, value]. */
  colophon: [string, string][];
}

type Child = Node | string;
interface Node {
  type: string;
  props: Record<string, unknown> & { children?: Child | Child[] };
}

// A tiny element factory so we don't need React for satori's input.
function h(type: string, props: Record<string, unknown> | null, ...children: Child[]): Node {
  return { type, props: { ...props, children: children.length === 1 ? children[0] : children } };
}

const require = createRequire(import.meta.url);
async function font(file: string) {
  return readFile(require.resolve(file));
}

const dataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

// A halftone field: rows of dots in the partner ink.
function dotsSvg(w: number, h: number, ink: string, pitch = 16, r = 3.6): string {
  let dots = "";
  for (let y = pitch / 2; y < h; y += pitch) {
    for (let x = pitch / 2; x < w; x += pitch) dots += `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  }
  return dataUri(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" fill="${ink}">${dots}</svg>`);
}

// Pip, cut out like a sticker: a border of paper all the way round, so he shows up on his own colour.
function pip(scale: number, style: Record<string, unknown>): Node {
  const [width, height] = [(PIP_WIDTH + 2) * scale, (PIP_HEIGHT + 2) * scale];
  const src = dataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${PIP_WIDTH + 2} ${PIP_HEIGHT + 2}" width="${width}" height="${height}" shape-rendering="crispEdges"><g stroke="${C.paper3}" stroke-width="2">${pipSvgPaths()}</g>${pipSvgPaths()}</svg>`,
  );
  return h("img", { src, width, height, style: { position: "absolute", ...style } });
}

// A project's picture, tilted, with Pip on top of it.
const PICTURE = { width: 548, height: 288 };
async function picture(path: string): Promise<Node[]> {
  const png = await sharp(resolve(process.cwd(), `public${path}`)).resize(PICTURE.width * 2, PICTURE.height * 2).png().toBuffer();
  const frame = { position: "absolute", left: 604, top: 196, borderRadius: 16, transform: "rotate(2.5deg)" };
  return [
    h("img", { src: `data:image/png;base64,${png.toString("base64")}`, ...PICTURE, style: { ...frame, border: `${STROKE}px solid ${C.ink}` } }),
    pip(6, { right: 84, top: 82 }),
  ];
}

// The biggest type the headline can be set in without running out of paper. Fraunces is about 0.56em a letter.
function titleSize(title: string, width: number, height: number): number {
  const words = title.split(/\s+/).map((word) => word.length * 0.56);
  for (let size = 132; size > 60; size -= 2) {
    let lines = 1;
    let line = 0;
    for (const word of words) {
      if (line && (line + 0.25 + word) * size > width) { lines++; line = 0; }
      line += (line ? 0.25 : 0) + word;
    }
    if (Math.max(...words) * size <= width && lines * size * LEADING <= height) return size;
  }
  return 60;
}

// The little arrow under the handwritten note, pointing down at Pip.
function arrowSvg(): string {
  return dataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 30" width="69" height="45"><path d="M42 3 C 32 8, 22 20, 6 26 M6 26 l9 -1 M6 26 l4 -8" fill="none" stroke="${C.ink}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  );
}

const mono = (size: number, color: string, extra: Record<string, unknown> = {}) => ({
  fontFamily: "Geist Mono",
  fontWeight: 500,
  fontSize: size,
  letterSpacing: size * 0.1,
  textTransform: "uppercase",
  color,
  ...extra,
});

// A jellybean of ink, like the one in front of every label on the site.
const bean = (color: string, size = 26) =>
  h("div", {
    style: {
      width: size,
      height: size * 0.66,
      borderRadius: size,
      backgroundColor: color,
      border: `${STROKE}px solid ${C.ink}`,
      transform: "rotate(-14deg)",
    },
  });

export async function renderOgPng(card: OgCard): Promise<Uint8Array> {
  const { title, subtitle, eyebrow, stamp, note, colophon } = card;
  const { spot, partner } = printing(card.ink);
  const main = OG_HEIGHT - BAND;
  const wide = card.picture ? 490 : 580; // how much room there is for words
  const subtitleLines = Math.ceil((subtitle.length * 15) / wide);
  const size = titleSize(title, wide, main - 104 - 30 - subtitleLines * 41 - 36);

  const tree = h(
    "div",
    {
      style: {
        width: OG_WIDTH,
        height: OG_HEIGHT,
        display: "flex",
        flexDirection: "column",
        backgroundColor: C.paper,
        fontFamily: "Geist",
        color: C.ink,
      },
    },
    // The printed area
    h(
      "div",
      { style: { height: main, display: "flex", position: "relative", overflow: "hidden" } },
      // The disc of spot ink, sliding off the right edge, and the halftone field overprinting it
      h("div", { style: { position: "absolute", right: -70, top: 36, width: 540, height: 540, borderRadius: 270, backgroundColor: spot } }),
      h("img", { src: dotsSvg(304, 208, partner), width: 304, height: 208, style: { position: "absolute", left: card.picture ? 580 : 664, top: card.picture ? 322 : 330 } }),
      ...(card.picture
        ? await picture(card.picture)
        : [
            pip(11, { right: 101, top: 221 }),
            // the note pointing at him
            h(
              "div",
              { style: { position: "absolute", right: 70, top: 112, display: "flex", flexDirection: "column", alignItems: "flex-end", transform: "rotate(4deg)" } },
              h("div", { style: { fontFamily: "Caveat", fontWeight: 600, fontSize: 50, lineHeight: 1, color: C.ink } }, note ?? "this is Pip!"),
              h("img", { src: arrowSvg(), width: 69, height: 45, style: { marginTop: 4, marginRight: 30 } }),
            ),
          ]),
      // The sticker
      ...(stamp
        ? [
            h(
              "div",
              {
                style: {
                  position: "absolute",
                  left: card.picture ? 640 : 700,
                  top: card.picture ? 148 : 60,
                  display: "flex",
                  alignItems: "center",
                  padding: "12px 20px 10px",
                  ...mono(22, C.onInk, { fontWeight: 800, letterSpacing: 22 * 0.12 }),
                  backgroundColor: C.ink,
                  borderRadius: 14,
                  transform: "rotate(-6deg)",
                },
              },
              h("div", { style: { width: 14, height: 14, borderRadius: 7, backgroundColor: spot, marginRight: 12 } }),
              stamp,
            ),
          ]
        : []),
      // Words
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", width: wide, padding: "58px 0 0 64px" } },
        h("div", { style: { display: "flex", alignItems: "center" } }, bean(spot), h("div", { style: { ...mono(20, C.soft), marginLeft: 14 } }, eyebrow)),
        h(
          "div",
          {
            style: {
              display: "flex",
              marginTop: 26,
              fontFamily: "Fraunces",
              fontWeight: 900,
              fontSize: size,
              lineHeight: LEADING,
              letterSpacing: -size * 0.035,
              textShadow: `${Math.round(size * 0.04)}px ${Math.round(size * 0.04)}px 0 ${spot}`,
            },
          },
          title,
        ),
        h("div", { style: { marginTop: 30, fontSize: 30, lineHeight: 1.35, color: C.soft } }, subtitle),
      ),
    ),
    // The colophon: a band of ink along the bottom
    h(
      "div",
      { style: { height: BAND, display: "flex", alignItems: "center", backgroundColor: C.ink, padding: "0 64px" } },
      ...colophon.map(([label, value], i) =>
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", marginRight: 56, flexShrink: i === colophon.length - 1 ? 1 : 0 } },
          h("div", { style: mono(12, C.onInkFaint) }, label),
          h("div", { style: { ...mono(19, C.onInk), marginTop: 5 } }, value),
        ),
      ),
      // the printer's colour bar
      h(
        "div",
        { style: { display: "flex", marginLeft: "auto" } },
        ...[spot, partner, C.paper3].map((c, i) =>
          h("div", { style: { width: 34, height: 34, borderRadius: 34, backgroundColor: c, marginLeft: i ? -10 : 0, border: `${STROKE}px solid ${C.ink}` } }),
        ),
      ),
    ),
  );

  const [display900, sans400, mono500, mono800, hand600] = await Promise.all([
    // Fraunces, cut for headlines like the site's (144pt, soft, wonky); see README.md for how it was made.
    readFile(resolve(process.cwd(), "src/fonts/Fraunces-Display-900.woff")),
    font("@fontsource/geist-sans/files/geist-sans-latin-400-normal.woff"),
    font("@fontsource/geist-mono/files/geist-mono-latin-500-normal.woff"),
    font("@fontsource/geist-mono/files/geist-mono-latin-800-normal.woff"),
    font("@fontsource/caveat/files/caveat-latin-600-normal.woff"),
  ]);

  const svg = await satori(tree as Parameters<typeof satori>[0], {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: [
      { name: "Fraunces", data: display900, weight: 900, style: "normal" },
      { name: "Geist", data: sans400, weight: 400, style: "normal" },
      { name: "Geist Mono", data: mono500, weight: 500, style: "normal" },
      { name: "Geist Mono", data: mono800, weight: 800, style: "normal" },
      { name: "Caveat", data: hand600, weight: 600, style: "normal" },
    ],
  });

  const png = new Resvg(svg, { fitTo: { mode: "width", value: OG_WIDTH } }).render().asPng();
  return sharp(png).png({ palette: true, quality: 95, effort: 8 }).toBuffer(); // a third of the size, and it looks the same
}
