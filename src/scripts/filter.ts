// Filters a list by the links inside it: pick "TypeScript" and only the TypeScript rows stay. They're real links
// (/?language=typescript#workbench), so a filtered list can be shared, and the back button undoes a pick.
//
//   <div data-filter>
//     <span data-filter-status>…</span> <button data-filter-reset hidden>…</button>       says what's showing
//     <section data-group>                                      hidden while none of its rows is showing
//       <li data-row data-language="typescript" data-framework="vite preact">
//         <a href="/?language=typescript#workbench" data-key="language" data-value="typescript">TypeScript</a>
//
// Several values of one key widen the list (any of them); different keys narrow it (all of them).

function filterList(root: HTMLElement) {
  const links = [...root.querySelectorAll<HTMLAnchorElement>("a[data-key]")];
  const rows = [...root.querySelectorAll<HTMLElement>("[data-row]")];
  const groups = [...root.querySelectorAll<HTMLElement>("[data-group]")];
  const status = root.querySelector<HTMLElement>("[data-filter-status]");
  const reset = root.querySelector<HTMLButtonElement>("[data-filter-reset]");
  if (!links.length || !status || !reset) return;
  const everythingText = status.textContent;
  const keys = [...new Set(links.map((a) => a.dataset.key!))];

  /** The links the address bar asks for. Values this list doesn't have are ignored. */
  const picked = () => {
    const params = new URLSearchParams(location.search);
    return links.filter((a) => params.getAll(a.dataset.key!).includes(a.dataset.value!));
  };

  const show = () => {
    const on = picked();
    const wanted = keys
      .map((key) => ({ key, values: new Set(on.filter((a) => a.dataset.key === key).map((a) => a.dataset.value!)) }))
      .filter(({ values }) => values.size);
    for (const row of rows) {
      row.hidden = !wanted.every(({ key, values }) => (row.dataset[key] ?? "").split(" ").some((v) => values.has(v)));
    }
    for (const group of groups) group.hidden = !group.querySelector("[data-row]:not([hidden])");
    for (const a of links) {
      if (on.includes(a)) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
    const names = [...new Set(on.map((a) => a.textContent!.trim()))];
    reset.hidden = !names.length;
    status.textContent = names.length
      ? `Showing ${rows.filter((row) => !row.hidden).length} of ${rows.length}: ${names.join(" + ")}`
      : everythingText;
  };

  // Fade between the two lists where the browser can.
  const change = (update: () => void) => {
    const doc = document as Document & { startViewTransition?: (update: () => void) => unknown };
    if (doc.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(update);
    else update();
  };
  const go = (href: string) => {
    history.pushState(null, "", href);
    change(show);
  };
  const everything = () => {
    const url = new URL(location.href);
    keys.forEach((key) => url.searchParams.delete(key));
    return url.href;
  };

  root.addEventListener("click", (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>("a[data-key]");
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(link.hasAttribute("aria-current") ? everything() : link.href); // pick it again to undo it
  });
  reset.addEventListener("click", () => {
    go(everything());
    links[0].focus({ preventScroll: true }); // the button is about to go
  });
  window.addEventListener("popstate", () => change(show));
  show();
}

document.querySelectorAll<HTMLElement>("[data-filter]").forEach(filterList);
