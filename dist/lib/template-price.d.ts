import { type Answer, type Brand, type ImageOrderDeps } from "./image-order-wait.js";
export interface TemplateRun {
    copy: string;
    aspect: string;
    model?: string;
    requested?: number;
    quantities?: Record<string, number>;
    brand: Brand;
    yes: boolean;
}
export declare const MOST = 50;
type Deps = Pick<ImageOrderDeps, "post" | "get" | "sleep" | "say">;
export declare function templatePrice(run: TemplateRun, deps: Deps): Promise<Answer>;
export declare function templateStop(run: TemplateRun, deps: Deps): Promise<string | null>;
export {};
