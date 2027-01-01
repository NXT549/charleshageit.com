import type { APIRoute } from "astro";
import { Resvg } from "@resvg/resvg-js";
import { PIP_HEIGHT, PIP_WIDTH, pipSvgPaths } from "../lib/pip";
import { token } from "../lib/tokens";

// The icon for a phone's home screen: Pip on a square of paper. (The favicon is Pip with nothing behind him, which
// phones would fill in with black.)
const SIDE = 36; // sprite pixels, so Pip gets two either side
export const GET: APIRoute = () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIDE} ${SIDE}" shape-rendering="crispEdges"><rect width="${SIDE}" height="${SIDE}" fill="${token("paper")}"/><g transform="translate(${(SIDE - PIP_WIDTH) / 2} ${Math.round((SIDE - PIP_HEIGHT) / 2)})">${pipSvgPaths()}</g></svg>`;
  const png = new Resvg(svg, { fitTo: { mode: "width", value: 180 } }).render().asPng();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
