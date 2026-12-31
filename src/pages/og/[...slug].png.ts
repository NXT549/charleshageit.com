import type { APIRoute } from "astro";
import { renderOgPng, type OgCard } from "../../lib/og";
import { getCatalogue, plate, projectPath, stickerFor } from "../../lib/showcase";
import { CONTENTS, SITE, type Section } from "../../lib/site";

// A social preview card for every page but the home page (that one is /og.png), built at build time. A project's
// is printed in its own ink with its picture on it. Pip is his own picture.
const colophon = (page: string, path: string): OgCard["colophon"] => [["Made by", SITE.author], ["Page", page], ["See it at", SITE.domain + path]];

const section = (key: Section, card: Pick<OgCard, "title" | "subtitle" | "stamp" | "note">) => {
  const { number, label, href } = CONTENTS[key];
  return { slug: key, card: { ...card, eyebrow: `${number} · ${label}`, colophon: colophon(number, href) } };
};

export async function getStaticPaths() {
  const cards: { slug: string; card: OgCard }[] = [
    section("ascii", {
      title: "Drawn in plain text",
      subtitle: "Pip booting up, a slot machine, a robot and a banner maker. No pixels anywhere.",
      stamp: "System online",
      note: "boot sequence ok!",
    }),
    section("log", {
      title: "Workshop log",
      subtitle: "What's changed lately, across every project, newest first.",
      stamp: "Writes itself",
      note: "what's new?",
    }),
    section("about", {
      title: "Hi, I'm Charles",
      subtitle: "I make little things for fun: games, a desktop pet, and whatever I can describe well enough to build next.",
      stamp: "Hello",
      note: "say hi!",
    }),
    ...(await getCatalogue()).map((project) => ({
      slug: `projects/${project.name}`,
      card: {
        title: project.title,
        subtitle: project.tagline || "One of the little things in the workshop.",
        eyebrow: [plate(project), project.kind].filter(Boolean).join(" · "),
        stamp: stickerFor(project)?.label,
        picture: project.image && !project.image.pixelArt ? project.image.src : undefined,
        ink: project.pop,
        colophon: colophon(plate(project), projectPath(project)),
      },
    })),
  ];
  return cards.map(({ slug, card }) => ({ params: { slug }, props: { card } }));
}

export const GET: APIRoute<{ card: OgCard }> = async ({ props }) => {
  const png = await renderOgPng(props.card);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
