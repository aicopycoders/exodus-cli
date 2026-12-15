import { redactEmails } from "./redact-emails.js";
import { memberText, previewText, workflowField, workflowText } from "./redact-links.js";

export const replyRunning = "A reply is still running in this chat. Wait until it ends, or stop it in the dashboard.";

export function studioText(value: string) {
  return memberText(value, true);
}

// A stop preview can include pasted credentials and addresses in its title.
export function stopTitle(value: string) {
  return redactEmails(workflowText(previewText(value)));
}

export function studioField(this: { kind?: string }, key: string, value: unknown) {
  if (/file_?ids?$/i.test(key) || (key === "id" && this.kind === "file")) return undefined;
  if (workflowField(key, null) === undefined) return undefined;
  return typeof value === "string" ? studioText(value) : value;
}
