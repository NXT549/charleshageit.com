// The small things every page does once it has loaded (src/layouts/Page.astro). It all reads fine without them.

// "3 days ago" for every <time data-relative>. The date itself moves to its tooltip.
const relative = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000], ["month", 2_592_000], ["week", 604_800], ["day", 86_400], ["hour", 3600], ["minute", 60],
];
for (const el of document.querySelectorAll<HTMLTimeElement>("time[data-relative]")) {
  const seconds = (Date.parse(el.dateTime) - Date.now()) / 1000;
  if (Number.isNaN(seconds)) continue;
  const unit = UNITS.find(([, size]) => Math.abs(seconds) >= size);
  el.title = el.textContent ?? "";
  el.textContent = unit ? relative.format(Math.trunc(seconds / unit[1]), unit[0]) : "just now";
}

// Links within the page glide, once it has landed wherever its address said to.
window.addEventListener("load", () => setTimeout(() => document.documentElement.classList.add("is-settled")));

// Anything marked data-rise comes up into place as it scrolls into view, and stickers are slapped down. Things
// that arrive together come in one after another. Whatever is on screen when the page loads stays put, so nothing
// above the fold flickers, and nothing moves for anyone who prefers less motion. The look is in theme.css.
if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const seen = new WeakSet<Element>();
  const observer = new IntersectionObserver((entries) => {
    let together = 0;
    for (const { target, isIntersecting } of entries) {
      if (!seen.has(target)) {
        seen.add(target);
        if (isIntersecting) observer.unobserve(target);
        else target.classList.add("is-waiting");
      } else if (isIntersecting) {
        observer.unobserve(target);
        (target as HTMLElement).style.setProperty("--in-i", String(Math.min(together++, 5)));
        target.classList.replace("is-waiting", "is-in");
      }
    }
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  document.querySelectorAll("[data-rise], .badge").forEach((el) => observer.observe(el));
}
