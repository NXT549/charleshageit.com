// Small ways of writing things down. Dates are always UTC, so a page reads the same wherever it was built.
const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
  return (iso: string) => format.format(new Date(iso));
};

/** "3 Dec 2026" */
export const date = formatter({ day: "numeric", month: "short", year: "numeric" });
/** "3 Dec" */
export const day = formatter({ day: "numeric", month: "short" });
/** "December 2026" */
export const month = formatter({ month: "long", year: "numeric" });

/** plural(1, "change") -> "1 change", plural(3, "change") -> "3 changes" */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** "five", up to twelve. After that, digits. */
export const inWords = (n: number) => WORDS[n] ?? String(n);
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** JSON for a <script> tag, which mustn't be able to close the tag it sits in. */
export const jsonForScript = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
