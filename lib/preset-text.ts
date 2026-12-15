import { memberText } from "./redact-links.js";

/** Inspect the entire link, including apostrophes, without rewriting ordinary typed URLs. */
export function presetText(text: string): string {
  const checked = text.replace(/(?:https?:)?\/\/[^\s"<>]+/gi, link => {
    if (!link.includes("'")) return link;
    const encoded = link.replaceAll("'", "%27");
    return memberText(encoded, true) === encoded ? link : "[link removed]";
  });
  return memberText(checked, true).replace(/\/api\/storage\/[^\s"<>]+/gi, "[link removed]");
}
