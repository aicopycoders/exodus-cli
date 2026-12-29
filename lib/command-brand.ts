import type { Brand } from './landers-api.js';

export interface ResolvedCommandBrand {
  workspaceId: string;
  slug?: string;
  brand?: Brand;
}

let commandActiveBrand: string | undefined;
let commandResolvedBrand: ResolvedCommandBrand | undefined;
let commandExplicitBrand: string | undefined;
let landersBrandPinActive = false;

export function getCommandActiveBrand(): string | undefined {
  return commandActiveBrand;
}

export function setCommandActiveBrand(brand: string | undefined): void {
  commandActiveBrand = brand?.trim() || undefined;
}

export function getCommandResolvedBrand(): ResolvedCommandBrand | undefined {
  return commandResolvedBrand;
}

export function setCommandResolvedBrand(brand: ResolvedCommandBrand | undefined): void {
  commandResolvedBrand = brand;
}

export function getCommandExplicitBrand(): string | undefined {
  return commandExplicitBrand;
}

export function setCommandExplicitBrand(brand: string | undefined): void {
  commandExplicitBrand = brand?.trim() || undefined;
}

export function isLandersBrandPinActive(): boolean {
  return landersBrandPinActive;
}

export function setLandersBrandPinActive(active: boolean): void {
  landersBrandPinActive = active;
}

export function resetCommandBrandState(): void {
  commandActiveBrand = undefined;
  commandResolvedBrand = undefined;
  commandExplicitBrand = undefined;
  landersBrandPinActive = false;
}

/** Returns ` --brand <slug>` when the user explicitly passed `--brand`, else empty string. */
export function formatBrandFlagHint(explicitOverride?: string): string {
  const explicit = explicitOverride?.trim() || commandExplicitBrand;
  if (!explicit) return "";
  const label = commandResolvedBrand?.slug?.trim() || explicit;
  return ` --brand ${label}`;
}

export function normalizeBrandSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
