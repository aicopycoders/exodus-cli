export async function helpRows(names, load) {
    const rows = [];
    for (const name of names) {
        let mod;
        try {
            mod = await load(name);
        }
        catch {
            rows.push([name, ""]);
            continue;
        }
        if (typeof mod.run !== "function")
            continue;
        const firstLine = (typeof mod.helpText === "string" ? mod.helpText : "").split("\n").map((s) => s.trim()).find(Boolean) ?? "";
        const m = firstLine.match(/—\s*(.+)$/);
        rows.push([name, m ? m[1].trim() : ""]);
    }
    return rows;
}
