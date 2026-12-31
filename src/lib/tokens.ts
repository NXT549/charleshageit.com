// Reads colours out of src/styles/tokens.css for the few places that can't use a CSS variable: the social
// cards (satori) and the theme-color meta tag. The stylesheet stays the only place a colour is written down.
import css from "../styles/tokens.css?raw";

/** token("paper") is the hex after --paper. A name that isn't a colour in tokens.css stops the build. */
export function token(name: string): string {
  const hex = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\s*;`, "i").exec(css)?.[1];
  if (!hex) throw new Error(`tokens.css has no colour called --${name}`);
  return hex;
}

/** The two bright inks a flavour's printing uses: its own, and its partner. Unknown flavours print in cherry. */
export function printing(flavour: string | null | undefined): { spot: string; partner: string } {
  const rule = (name: string) => new RegExp(`data-flavour="${name}"\\][^}]*--spot-2:\\s*var\\(--(\\w+)\\)`).exec(css)?.[1];
  const partner = flavour ? rule(flavour) : undefined;
  return partner ? { spot: token(flavour!), partner: token(partner) } : { spot: token("cherry"), partner: token(rule("cherry")!) };
}
