import type { APIRoute } from "astro";
import { renderOgPng, type OgCard } from "../../lib/og";
import { getCatalogue, plate, stickerFor } from "../../lib/showcase";
import { SITE } from "../../lib/site";

// A social preview card for every page but the home page (that one is /og.png), built at build time:
// the same printed card, with each page's own title, sticker and note from Pip.
const seeIt = (path: string): [string, string] => ["See it at", `${SITE.domain}${path}`];

export async function getStaticPaths() {
  const cards: { slug: string; card: OgCard }[] = [
    {
      slug: "about",
      card: {
        title: "About Charles",
        subtitle: "How I vibe-code the little things in my workshop, and what's on the bench right now.",
        eyebrow: "Page 05 · About",
        note: "say hi!",
        stamp: "Hello",
        titleblock: [["Made by", "Charles"], ["Page", "05"], seeIt("/about/")],
      },
    },
    {
      slug: "log",
      card: {
        title: "Workshop log",
        subtitle: "Every commit, release and new project across the workbench, newest first.",
        eyebrow: "Page 06 · Workshop log",
        note: "what's new?",
        stamp: "Updated often",
        titleblock: [["Made by", "Charles"], ["Page", "06"], seeIt("/log/")],
      },
    },
    {
      slug: "ascii",
      card: {
        title: "The sketchbook",
        subtitle: "Pictures drawn in plain text: Pip booting up, a slot machine, a robot and a banner maker.",
        eyebrow: "Page 07 · Sketchbook",
        note: "boot sequence ok!",
        stamp: "System online",
        titleblock: [["Made by", "Charles"], ["Page", "07"], seeIt("/ascii/")],
      },
    },
    ...(await getCatalogue()).map((project) => ({
      slug: `projects/${project.name}`,
      card: {
        title: project.title,
        subtitle: project.tagline || "One of the little things in my workshop.",
        eyebrow: `Plate ${plate(project)} · Spec sheet`,
        note: project.name === "pip" ? "this is Pip!" : "Pip approves",
        stamp: stickerFor(project)?.label ?? "Spec sheet",
        titleblock: [["Language", project.language?.name ?? "Various"], ["Plate", plate(project)], ["Source", project.fullName]],
      } satisfies OgCard,
    })),
  ];
  return cards.map(({ slug, card }) => ({ params: { slug }, props: { card } }));
}

export const GET: APIRoute = async ({ props }) => {
  const png = await renderOgPng(props.card as OgCard);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
