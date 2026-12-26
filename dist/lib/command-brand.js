let commandActiveBrand;
let commandResolvedBrand;
let commandExplicitBrand;
let landersBrandPinActive = false;
export function getCommandActiveBrand() {
    return commandActiveBrand;
}
export function setCommandActiveBrand(brand) {
    commandActiveBrand = brand?.trim() || undefined;
}
export function getCommandResolvedBrand() {
    return commandResolvedBrand;
}
export function setCommandResolvedBrand(brand) {
    commandResolvedBrand = brand;
}
export function getCommandExplicitBrand() {
    return commandExplicitBrand;
}
export function setCommandExplicitBrand(brand) {
    commandExplicitBrand = brand?.trim() || undefined;
}
export function isLandersBrandPinActive() {
    return landersBrandPinActive;
}
export function setLandersBrandPinActive(active) {
    landersBrandPinActive = active;
}
export function resetCommandBrandState() {
    commandActiveBrand = undefined;
    commandResolvedBrand = undefined;
    commandExplicitBrand = undefined;
    landersBrandPinActive = false;
}
export function formatBrandFlagHint(explicitOverride) {
    const explicit = explicitOverride?.trim() || commandExplicitBrand;
    if (!explicit)
        return "";
    const label = commandResolvedBrand?.slug?.trim() || explicit;
    return ` --brand ${label}`;
}
export function normalizeBrandSlug(value) {
    return value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}
