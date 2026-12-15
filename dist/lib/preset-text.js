import { memberText } from "./redact-links.js";
export function presetText(text) {
    const checked = text.replace(/(?:https?:)?\/\/[^\s"<>]+/gi, link => {
        if (!link.includes("'"))
            return link;
        const encoded = link.replaceAll("'", "%27");
        return memberText(encoded, true) === encoded ? link : "[link removed]";
    });
    return memberText(checked, true).replace(/\/api\/storage\/[^\s"<>]+/gi, "[link removed]");
}
