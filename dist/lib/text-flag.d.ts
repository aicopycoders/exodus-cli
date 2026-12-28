export declare const isError: (v: unknown) => v is {
    error: string;
};
export declare const whyNot: (error: unknown) => string;
export declare function textOf(value: string | boolean | undefined, flag: string, deps: {
    readText: (file: string) => string;
}): string | undefined | {
    error: string;
};
