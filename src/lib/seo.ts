// What search engines and link previews are told about the projects: only what the pages say themselves.
import { projectPath, type Project } from "./showcase";
import { SITE, absolute } from "./site";

/** The tagline, and as much of the blurb as fits a search result: whole sentences, unless they're long ones. */
export function describe(p: Project) {
  const text = [p.tagline, p.blurb].filter(Boolean).join(" ").replaceAll("`", "");
  if (!text) return `${p.title}, one of the little things in ${SITE.name}.`;
  if (text.length <= 160) return text;
  const start = text.slice(0, 159);
  const sentences = start.slice(0, start.lastIndexOf(". ") + 1);
  return sentences.length >= 70 ? sentences : `${start.replace(/[\s,;:]+\S*$/, "")}…`;
}

/** The catalogue, as a schema.org list. */
export const listSchema = (projects: Project[]) => ({
  "@type": "ItemList",
  name: "Projects",
  itemListElement: projects.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.title, url: absolute(projectPath(p)) })),
});

/** One project: what it is, where its code lives, and the way back to the rest. */
export const projectSchema = (p: Project) => [
  {
    "@type": "SoftwareSourceCode",
    name: p.title,
    description: describe(p),
    url: absolute(projectPath(p)),
    image: absolute(`/og/projects/${p.name}.png`),
    author: { "@id": absolute("/#me") },
    codeRepository: p.url,
    programmingLanguage: p.languages.map((l) => l.name),
    dateCreated: p.createdAt,
    dateModified: p.changedAt,
  },
  {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Projects", item: absolute("/#projects") },
      { "@type": "ListItem", position: 2, name: p.title, item: absolute(projectPath(p)) },
    ],
  },
];
