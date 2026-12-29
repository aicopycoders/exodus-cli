import { type StrictInvocationGuard } from './landers-input.js';
export declare const checkoutBuildOptions: string[];
export declare const checkoutBuildHelp = "  exodus landers build --template sales/pdp-cold-bundle --brand ID --product ID --brief TEXT --offer-url LINK\n      --one-kit-url LINK --two-kit-url LINK --hero-gif HERO.gif --one-kit-gif ONE.gif --two-kit-gif TWO.gif\n      --review-image-plan --request-key UUID --yes [--name TEXT] [--json]\n      Private written Checkout only ($0). Give the one- and two-kit prices in the brief and a distinct checkout link for each.\n      Use three distinct original product GIFs, up to 10 MiB each. Retry with the SAME UUID, brand, setup and originals.";
type Choices = {
    workspaceId: string;
    productId: string | null;
    templateId: string;
    name: string;
    brief: string;
    offerUrl: string;
};
export declare function checkoutBuild(choices: Choices, flags: Record<string, string | boolean>, guard?: StrictInvocationGuard): Promise<{
    jobId: string;
    status: "done";
    pageId: string;
    versionId: string;
    requestKey: string;
    requiredMicros: number;
}>;
export {};
