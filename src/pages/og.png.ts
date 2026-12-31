import type { APIRoute } from "astro";
import { renderOgPng } from "../lib/og";
import { SITE } from "../lib/site";

// The home page's social preview card. The other pages' are in og/[...slug].png.ts.
export const GET: APIRoute = async () => {
  const png = await renderOgPng({
    title: SITE.name,
    subtitle: SITE.shortDescription,
    eyebrow: "The front page",
    stamp: "Vibe-coded",
    colophon: [["Made by", SITE.author], ["Printed in", "Licorice + cherry"], ["See it at", SITE.domain]],
  });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
