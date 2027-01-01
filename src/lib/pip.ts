// Pip standing still, as vector shapes: for everywhere that isn't his canvas (the little Pips in the masthead and
// the footer, the social cards, the touch icon). Drawn from the same sprite he walks about in.
import SPRITES from "../components/pip-sprites.js";

const FRAME: string = SPRITES.frames.idle_0;
export const PIP_WIDTH = 32;
export const PIP_HEIGHT = FRAME.length / PIP_WIDTH;

/** His cherry colours, by their letters in the sprite. */
export const PIP_COLOURS: Record<string, string> = { ...SPRITES.base, ...SPRITES.flavors.cherry };

/** One path per colour, in sprite pixels. Each run of a colour along a row is a rectangle. */
export const PIP_PATHS: Record<string, string> = {};
for (let y = 0; y < PIP_HEIGHT; y++) {
  for (let x = 0; x < PIP_WIDTH; ) {
    const key = FRAME[y * PIP_WIDTH + x];
    let run = 1;
    while (x + run < PIP_WIDTH && FRAME[y * PIP_WIDTH + x + run] === key) run++;
    if (key !== ".") PIP_PATHS[key] = `${PIP_PATHS[key] ?? ""}M${x} ${y}h${run}v1h-${run}z`;
    x += run;
  }
}

/** Those paths as markup, in cherry. */
export const pipSvgPaths = () => Object.entries(PIP_PATHS).map(([key, d]) => `<path d="${d}" fill="${PIP_COLOURS[key]}"/>`).join("");
