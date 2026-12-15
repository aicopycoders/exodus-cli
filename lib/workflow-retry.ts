import { redactEmails } from "./redact-emails.js";
import { workflowText } from "./redact-links.js";

// A node id can be pasted text. Keep ordinary step names, but use the
// position for files, opaque storage ids and labels that need redaction.
export function retryStepLabel(label: string, index: number) {
  const clean = redactEmails(workflowText(label));
  return clean === label && /^[\p{L}\p{M}\p{N} _-]+$/u.test(clean) && !/[a-z0-9_]{32}/i.test(clean)
    ? clean : "Step " + (index + 1);
}

export function retryEstimateNote(cents: number) {
  return "Estimate $" + (cents / 100).toFixed(2) + " based on recorded step costs. The bill can differ. There is no cap and no hold.";
}
