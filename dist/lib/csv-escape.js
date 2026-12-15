const CSV_FORMULA_LEAD = /^[=+\-@\t\r]/;
export function csvEscape(value) {
    if (value === undefined || value === null)
        return "";
    const s = typeof value === "string" && CSV_FORMULA_LEAD.test(value) ? `'${value}` : String(value);
    if (/[",\r\n]/.test(s))
        return `"${s.replace(/"/g, '""')}"`;
    return s;
}
