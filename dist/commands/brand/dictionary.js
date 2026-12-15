export function dictionaryUsedLine(usedFor, hardWord) {
    if (!usedFor || usedFor.length === 0) {
        return "Saved, but not used yet. A row is used for a brand or product name or a part of one, or for an uncommon word that your product's text says or that has 9 letters or more.";
    }
    const said = usedFor.map((name) => `"${name}"`).join(" or ");
    if (hardWord === "long")
        return `Used wherever the script says ${said}.`;
    return hardWord === "product-text" ? `Used when the product's text and the script say ${said}.` : `Used where the script says ${said}.`;
}
