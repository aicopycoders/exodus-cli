/**
 * The characters a spreadsheet reads as "this cell is a FORMULA, run it".
 * A tab or carriage return counts because Excel skips leading whitespace before
 * deciding.
 */
const CSV_FORMULA_LEAD = /^[=+\-@\t\r]/;

/**
 * RFC-4180: double every quote, wrap anything with a comma/quote/newline —
 * plus one thing RFC-4180 does NOT cover.
 *
 * **Formula injection.** Every caption and hook in this export is text a
 * stranger typed on Instagram, and Excel/Sheets EXECUTE a cell that starts with
 * `=`, `+`, `-` or `@`. A hostile reel caption like `=HYPERLINK(...)` would run
 * on the member's machine the moment they open the CSV we handed them. A single
 * leading apostrophe is the standard neutralizer: the spreadsheet shows the
 * text and never runs it.
 *
 * STRINGS ONLY. Numeric cells (viralScore, viewCount, replicationCount) arrive
 * here as numbers, so a negative score stays a bare number the sheet can sort
 * and total — quoting those would turn the whole score column into text.
 */
export function csvEscape(value: unknown): string {
  if (value === undefined || value === null) return "";
  const s =
    typeof value === "string" && CSV_FORMULA_LEAD.test(value) ? `'${value}` : String(value);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
