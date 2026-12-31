// Site-wide facts used by the page head, the social cards and the structured data.
export const SITE = {
  name: "Charles's Workshop",
  title: "Charles's Workshop · little things I make for fun",
  description:
    "Charles's workshop: a slot machine run by a hamster, a jellybean desktop pet, a medieval colony game and other little things, vibe-coded for fun.",
  shortDescription: "A slot machine run by a hamster, a jellybean desktop pet, a medieval colony game and other little things.",
  author: "Charles",
  lang: "en",
  domain: "charleshageit.com",
  githubUrl: "https://github.com/NXT549",
  repoUrl: "https://github.com/NXT549/charleshageit.com",
} as const;

/** A path on this site, as a whole address. */
export const absolute = (path: string) => new URL(path, `https://${SITE.domain}`).href;

/**
 * The contents page: what's here, in order. The menu, the home page's sections, the footer and the social
 * cards all print these numbers, so a number means the same thing everywhere. Projects are P-01 onward
 * (plate() in src/lib/showcase.ts).
 */
export const CONTENTS = {
  projects: { number: "01", label: "Projects", href: "/#projects" },
  ascii: { number: "02", label: "Sketchbook", href: "/ascii/" },
  log: { number: "03", label: "Log", href: "/log/" },
  about: { number: "04", label: "About", href: "/about/" },
} as const;

export type Section = keyof typeof CONTENTS;
