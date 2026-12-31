// Copy buttons, for a picture or a banner. The label says how it went, and so does one live region for the
// whole page, for screen readers.
let live: HTMLElement | undefined;

/** Make a button copy whatever `text` returns when it's pressed. `said` is what screen readers hear afterwards. */
export function copyButton(button: HTMLButtonElement, text: () => string, said: string) {
  // No clipboard (an old browser, or a page that isn't on https): no button.
  if (!navigator.clipboard) {
    button.hidden = true;
    return;
  }
  if (!live) {
    live = document.createElement("p");
    live.className = "visually-hidden";
    live.setAttribute("aria-live", "polite");
    document.body.append(live);
  }
  const label = button.querySelector("span")!;
  const original = label.textContent;
  let timer: number | undefined;
  button.addEventListener("click", async () => {
    const value = text();
    if (!value.trim()) return;
    let ok = true;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      ok = false; // the browser said no
    }
    button.classList.toggle("is-copied", ok);
    label.textContent = ok ? "copied!" : "couldn't copy";
    live!.textContent = ok ? said : "That couldn't be copied";
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      button.classList.remove("is-copied");
      label.textContent = original;
    }, 1600);
  });
}
