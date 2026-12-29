import type { DefaultTreeAdapterTypes } from 'parse5';
type Element = DefaultTreeAdapterTypes.Element;
export declare function fragmentTargetExists(matches: (id: string) => boolean, href: string): boolean;
export declare function registerTarget(targets: Set<string>, el: Element): void;
export declare function isDisclosureControl(el: Element): boolean;
export declare function isOfferAction(el: Element): boolean;
export {};
