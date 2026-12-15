import { redactEmails } from "./redact-emails.js";
import { memberText, previewText, workflowField, workflowText } from "./redact-links.js";
export const replyRunning = "A reply is still running in this chat. Wait until it ends, or stop it in the dashboard.";
export function studioText(value) {
    return memberText(value, true);
}
export function stopTitle(value) {
    return redactEmails(workflowText(previewText(value)));
}
export function studioField(key, value) {
    if (/file_?ids?$/i.test(key) || (key === "id" && this.kind === "file"))
        return undefined;
    if (workflowField(key, null) === undefined)
        return undefined;
    return typeof value === "string" ? studioText(value) : value;
}
