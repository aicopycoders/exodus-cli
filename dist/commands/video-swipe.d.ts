import type { FlagOccurrence } from "../lib/args.js";
import type { ApiResponse } from "../lib/client.js";
import { onOwnDashboard } from "./video-customer.js";
import { type FlowResult, type VideoDeps } from "./video.js";
import { type SheetSamplesPlan } from "./video-swipe-samples.js";
import { type SheetCastPlan } from "./video-swipe-cast.js";
export declare const SWIPE_BREAKDOWNS_PATH = "/api/v2/video/breakdowns";
export declare const SWIPE_UPLOAD_URL_PATH = "/api/v2/video/breakdowns/upload-url";
export declare const SWIPE_TEMPLATE_PATH = "/api/v2/video/swipe-template";
export declare const SWIPE_PRODUCTS_PATH = "/api/v2/video/swipe-products";
export declare const SWIPES_PATH = "/api/v2/video/swipes";
export declare const SWIPE_PICKS_PATH = "/api/v2/video/swipe-picks";
export declare const SWIPE_RUNS_PATH = "/api/v2/video/swipe-runs";
export declare const SWIPE_SHEET_PATH = "/api/v2/video/swipe-sheet";
export declare const SWIPE_SHEET_PRICE_PATH = "/api/v2/video/swipe-sheet-price";
export declare const SWIPE_SHEET_OPTIONS_PATH = "/api/v2/video/swipe-sheet/options";
export declare const SHEET_SOURCES_QUERY = "sources=recommended";
export declare const SWIPE_WRITE_PEOPLE_PATH = "/api/v2/video/swipe-write-people";
export declare const SWIPE_SHEET_LYRIC_PATH = "/api/v2/video/swipe-sheet/lyric";
export declare const SWIPES_OWN_PATH = "/api/v2/video/swipes/own";
export declare const SWIPE_LIBRARY_PATH = "/api/v2/swipe-library";
export interface SwipeBreakdown {
    _id: string;
    sourceKind: "url" | "file" | "ad" | "none";
    sourceUrl: string | null;
    fileName: string | null;
    status: "queued" | "running" | "done" | "failed";
    error: string | null;
    steps: Array<{
        id: string;
        label: string;
        status: "waiting" | "running" | "done" | "failed";
    }>;
    spentUsd: number | null;
    costIsEstimate: boolean;
    reused: boolean;
}
export interface SwipeFull {
    source: {
        advertiser?: string;
        durationSec: number;
        aspectRatio: string;
    };
    footage: {
        shots: Array<{
            id: string;
            start: number;
            end: number;
            kind: "aroll" | "cutaway";
            shotSize: string;
            camera: string;
            description: string;
        }>;
    };
    buildSheet: {
        cast: Array<{
            characterId: string;
            name: string;
            embodiment: "on-screen" | "voice-only" | "behind-camera";
            look: string;
            voice: string;
        }>;
        script: Array<{
            lineId: string;
            speakerId: string | null;
            start: number;
            end: number;
            text: string;
        }>;
    };
    version?: string;
    filming?: SwipeFilming;
    warnings: string[];
}
export interface SwipeFilming {
    filmedBy?: string;
    movement?: string;
    cuts?: string;
    cutsPerMinute?: number;
    framing?: string;
    places?: string;
    placeList?: Array<{
        setting?: string;
        line: string;
    }>;
    placeLine?: string;
    props?: string[];
    light?: string;
    lightSource?: string;
    body?: string;
    captions?: {
        amount?: string;
        style?: string;
        position?: string;
        caps?: boolean;
    };
    inserts?: Array<{
        part: string;
        at: number;
        secondsOn?: number;
        where?: string;
        widthPct?: number;
        words?: string;
    }>;
    brollShare?: string;
    wordsPerSecond?: number;
    firstSeconds?: string;
    hookBuilt?: string;
    endCard?: string;
    endCardLook?: string;
    measuredStillPct?: number;
    cameraHeight?: string;
    cameraTilt?: string;
    pose?: string;
    moves?: Array<{
        move: string;
        at: number;
        to?: number;
    }>;
    held?: Array<{
        thing: string;
        hands?: string;
        product?: boolean;
        wholeAd: boolean;
        from?: number;
        to?: number;
    }>;
    handActions?: Array<{
        does: string;
        things?: string;
        product?: boolean;
        from: number;
        to: number;
    }>;
    personLook?: {
        hair?: string;
        hairColour?: string;
        skinTone?: string;
        build?: string;
        glasses?: string;
        facialHair?: string;
    };
}
export interface SwipeTemplateView {
    kind: {
        key: string;
        label: string;
        why: string;
    };
    look: {
        slug: string;
        label: string;
        why: string;
    };
    lines: number;
    seconds: number;
    offered?: Array<{
        key: string;
        label: string;
        about?: string;
        reason: string;
    }>;
    kindMatch?: KindMatchSpend;
    layers?: {
        sentence: string;
        who: {
            read: string;
            reason: string;
        };
        look: {
            read: string;
            reason: string;
        };
    };
}
export interface KindMatchSpend {
    costUsd: number;
    atMost: boolean;
    calls: number;
}
export interface SwipeDraft {
    script: string;
    conceit: string;
    style: string;
    direction: string;
    note: {
        kept: string;
        changed: string;
    };
    lengthGap?: {
        ours: number;
        theirs: number;
    };
    song?: {
        sentence: string;
    };
    howClose?: {
        sentence: string;
    };
}
export interface SwipeView {
    _id: string;
    breakdownId: string;
    productId: string;
    request: {
        mode: ServerMode;
        closeness?: number;
        look?: string;
        memberScript?: string;
    };
    kind?: string;
    picks?: SwipePicksAsk;
    outcome: {
        kind: "written";
        draft: SwipeDraft;
    } | {
        kind: "refused";
        why: string;
    };
    checksFound?: string[];
    workflowRunId: string | null;
    costUsd: number | null;
    kindMatch?: KindMatchSpend;
    runHoldsStart?: boolean;
    scriptNote?: string;
    ownWords?: boolean;
    takenNote?: string;
}
export interface SwipeListRow {
    _id: string;
    breakdownId: string;
    createdAt?: number;
    request: {
        mode: ServerMode;
        closeness?: number;
    };
    workflowRunId: string | null;
    source: {
        sourceKind: string;
        sourceUrl?: string;
        fileName?: string;
        sourceAdId?: string;
    } | null;
    outcome?: {
        kind: "written" | "refused";
    };
    costUsd?: number | null;
    product?: {
        id: string;
        name: string;
    } | null;
}
export type SheetFrom = "you" | "their-ad" | "kind" | "recommended";
export interface SavedSheetRow {
    id: string;
    label: string;
    value: string | number | boolean | null;
    from: SheetFrom | null;
    why: string | null;
    options: Array<{
        id: string;
        label: string;
        pictureUrl?: string;
        sampleUrl?: string;
        line?: string;
        price?: {
            aboutUsd: number;
            mostUsd: number;
            title: string;
            line: string;
        };
    }> | null;
    optionsCostUsd: number | null;
    usedBy: string | null;
    readOnly: boolean;
    optionsStatus?: {
        making: boolean;
        sentence: string;
        spentUsd?: number;
        asksLeft?: number;
        failed?: boolean;
        noneYet?: boolean;
        count?: number;
        makingForMs?: number;
    };
    none?: {
        value: string;
        label: string;
    };
    valueWords?: string;
    recommended?: string;
}
export interface SavedSheet {
    swipeId: string;
    kind: {
        key: string;
        label: string;
    } | null;
    run: {
        id: string;
    } | null;
    sections: Array<{
        id: string;
        label: string;
        rows: SavedSheetRow[];
    }>;
    startRefusal?: string;
    notice?: string;
}
export type SwipePriceRow = {
    size: string;
    takes: "all" | "first";
    filmedTakes: number;
    costUsd: number;
    maxUsd: number;
    lines: Array<{
        what: string;
        usd: number;
        maxUsd?: number;
        paidBy?: Array<{
            payer: string;
            usd: number;
            maxUsd: number;
        }>;
        beforeStop?: boolean;
    }>;
    startRefusal?: string;
} | {
    size: string;
    takes: "all" | "first";
    why: string;
};
export type SwipePrice = {
    swipeId: string;
    kind: {
        key: string;
        label: string;
    } | null;
    priced: true;
    sizeChoices: boolean;
    scriptTakes: number;
    picked: Extract<SwipePriceRow, {
        costUsd: number;
    }>;
    options: SwipePriceRow[];
    notes: string[];
    leavesOut: string;
    startRefusals: string[];
    heldBy: string | null;
    approximate: true;
    song?: {
        pairs: number;
        size: string;
        clips: number;
        takesPerClip: number;
        checks?: {
            what: string;
            aboutUsd: number;
            paidBy: "platform";
        };
        sizeLine?: string;
        drawsScenePictures?: boolean;
        sceneRedo?: boolean;
        calls?: {
            about: number;
            most: number;
            aboutPassSec?: number;
            mostPassSec?: number;
            blackVideo?: boolean;
        };
    };
    swipeFilmPath?: string;
    part?: {
        part: "first";
        firstSec: number;
        picturesBeforeStop: "all" | "first";
        aboutScenes: number;
        mostScenes: number;
        whole: {
            costUsd: number;
            maxUsd: number;
        };
        wholeWhen?: string;
    };
    firstPart?: {
        canStart: "yes";
        firstSec: number;
        first: {
            costUsd: number;
            maxUsd: number;
        };
        firstChecks?: {
            aboutUsd: number;
            paidBy: "platform";
        };
        rest: {
            maxUsd: number;
        };
        wholeWhen: string;
    } | {
        canStart: "team-only";
        firstSec: number;
        sentence: string;
    };
} | {
    swipeId: string;
    kind: {
        key: string;
        label: string;
    } | null;
    priced: false;
    why: string;
};
export type WritePeople = {
    makesPeople: false;
    reason: string;
} | {
    makesPeople: true;
    count: number;
    aboutUsd: number;
    mostUsd: number;
    paidBy: string;
    lines: string[];
};
type ServerMode = "whole" | "hook" | "their-format" | "new-look";
export declare const SWIPE_MODES: ReadonlyArray<{
    flag: string;
    mode: ServerMode;
    label: string;
    helper: string;
}>;
export declare const SWIPE_CLOSENESS: ReadonlyArray<{
    step: number;
    flag: string;
    name: string;
    line: string;
}>;
export declare const DEFAULT_CLOSENESS = 2;
export declare const NO_PRICE = "The CLI prints no price for this step.";
export type PaidStep = "breakdown" | "template" | "write" | "start" | "start-one-shot";
export declare const PAID: Record<PaidStep, {
    buys: string;
    paidBy: string;
}>;
export declare function needsYesResult(step: PaidStep, json: boolean, choice?: string[]): FlowResult;
export type SwipeSource = {
    kind: "file";
    file: string;
} | {
    kind: "url";
    url: string;
} | {
    kind: "ad";
    swipeAdId: string;
};
export interface WriteAsk {
    productId: string;
    mode: ServerMode;
    closeness: number;
    look?: string;
    scriptFile?: string;
    scriptText?: string;
    kind?: string;
    peopleMaxUsd?: number;
    noPeople?: boolean;
    picks?: SwipePicksAsk;
}
export interface SwipePicksAsk {
    actor?: {
        typeId: string;
        lookId: string;
    };
    style?: {
        substyleId: string;
    };
    authority?: {
        id: string;
    } | {
        typed: string;
        level: TypedAuthorityLevel;
    };
}
export interface StartAsk {
    style?: string;
    title?: string;
    music: boolean;
    oneShot: boolean;
    maxUsd?: number;
    filmFirstSec?: number;
    filmWindows?: {
        startSec: number;
        endSec: number;
    }[];
}
export interface SwipeOpts {
    json: boolean;
    yes: boolean;
    wait: boolean;
}
export type SwipePlan = {
    kind: "usage";
    line: string;
} | {
    kind: "breakdown";
    source: SwipeSource;
    opts: SwipeOpts;
} | {
    kind: "status";
    breakdownId: string;
    full: boolean;
    opts: SwipeOpts;
} | {
    kind: "template";
    breakdownId: string;
    opts: SwipeOpts;
} | {
    kind: "products";
    opts: SwipeOpts;
} | {
    kind: "write";
    breakdownId: string;
    ask: WriteAsk;
    opts: SwipeOpts;
} | {
    kind: "show";
    swipeId: string;
    opts: SwipeOpts;
} | {
    kind: "list";
    opts: SwipeOpts;
} | {
    kind: "picks";
    section: PicksSection | null;
    opts: SwipeOpts;
} | {
    kind: "find";
    ask: FindAsk;
    opts: SwipeOpts;
} | {
    kind: "start";
    swipeId: string;
    ask: StartAsk;
    again: boolean;
    opts: SwipeOpts;
} | {
    kind: "sheet";
    swipeId: string;
    opts: SwipeOpts;
} | {
    kind: "sheet-set";
    swipeId: string;
    picks: Record<string, string | null>;
    peopleMaxUsd?: number;
    opts: SwipeOpts;
} | {
    kind: "sheet-price";
    swipeId: string;
    opts: SwipeOpts;
} | {
    kind: "sheet-people";
    swipeId: string;
    count: number | null;
    maxUsd: number | null;
    opts: SwipeOpts;
} | SheetSamplesPlan | SheetCastPlan | {
    kind: "sheet-voices";
    swipeId: string;
    opts: SwipeOpts;
} | {
    kind: "sheet-lyric";
    swipeId: string;
    maxUsd: number | null;
    opts: SwipeOpts;
} | {
    kind: "new";
    ask: OwnAsk;
    opts: SwipeOpts;
} | {
    kind: "run";
    sheetFile: string;
    retryRefused: boolean;
    status: boolean;
    persona: string | null;
    opts: SwipeOpts;
};
export declare function parseSwipeMode(value: string): ServerMode | null;
export declare function parseCloseness(value: string): number | null;
export declare function planSwipeCommand(rest: string[], occurrences: FlagOccurrence[]): SwipePlan;
type TypedAuthorityLevel = "says" | "wears" | "isIn";
export declare const AUTHORITY_LEVEL_WORDS: {
    readonly says: "says";
    readonly uniform: "wears";
    readonly place: "isIn";
};
export declare const AUTHORITY_LEVEL_SAID: Readonly<Record<TypedAuthorityLevel, {
    name: string;
    makes: string;
}>>;
export declare const TYPED_MIN = 2;
export declare const TYPED_MAX = 40;
export declare const TYPED_REFUSED = "Who they should be takes 2 to 40 characters on one line, like \u201Ca nurse\u201D or \u201Ca firefighter\u201D.";
export declare function typedWordsOf(raw: string): string | null;
declare const PICKS_SECTIONS: readonly ["actors", "looks", "styles", "authority"];
export type PicksSection = (typeof PICKS_SECTIONS)[number];
export declare const SHEET_ROW_ID: RegExp;
export declare const SHEET_PEOPLE_MOST = 8;
export interface ChoiceWords {
    who: string;
    flag: (name: string) => string;
    set: (name: string, value: string) => string;
}
type Given = string | undefined | null;
export declare function writeChoicesOf(given: {
    mode: Given;
    closeness: Given;
    look: Given;
    script: Given;
}, words: ChoiceWords): {
    ask: Omit<WriteAsk, "productId">;
} | {
    problem: string;
};
export declare function startChoicesOf(given: {
    style: Given;
    title: Given;
    music: boolean;
    oneShot: boolean;
}, words: ChoiceWords): {
    ask: StartAsk;
} | {
    problem: string;
};
export interface SwipeRunOptions extends SwipeOpts {
    onProgressLine?: (line: string) => void;
    onJob?: (job: string) => void;
    resendWhileRead?: boolean;
    beforePaidAsk?: () => void;
}
export declare function breakdownPage(dashboardUrl: string, breakdownId: string): string;
export declare function swipeBreakdownFlow(source: SwipeSource, opts: SwipeRunOptions, deps: VideoDeps): Promise<FlowResult>;
export declare function kindMatchLines(spend: unknown, { before }?: {
    before?: boolean;
}): string[];
export declare function swipeStatusFlow(breakdownId: string, opts: SwipeRunOptions, deps: VideoDeps, full?: boolean): Promise<FlowResult>;
export declare function fullLines(data: Record<string, unknown>): string[];
export declare function filmingLines(filming: SwipeFilming | undefined, version?: string): string[];
export declare function swipeTemplateFlow(breakdownId: string, opts: SwipeRunOptions, deps: VideoDeps): Promise<FlowResult>;
export declare function swipeProductsFlow(opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export declare function swipePicksFlow(section: PicksSection | null, opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export declare const FIND_READ = 200;
export declare const FIND_PAID_FLAGS: readonly ["yes", "wait", "file", "url", "ad", "again"];
export declare const FIND_OTHER_FLAGS: readonly ["one-shot", "music", "mode", "closeness", "product", "look", "script", "style", "pick-style", "title", "sheet", "full", "status", "persona", "retry-refused", "kind", "max-usd"];
export declare const FIND_KIND_LINE = "The kind of an ad is known only after it is read.";
export declare const FIND_EMPTY_LIBRARY = "The swipe library has no ads yet for this brand.";
export interface FindAsk {
    brand: string | null;
    limit: number;
}
export interface SwipeLibraryRow {
    _id: string;
    brandName?: string;
    format?: string;
    transcript?: string;
    bodyText?: string;
    headline?: string;
    ctaText?: string;
    imageUrl?: string;
    videoUrl?: string;
}
export interface SwipeCandidate {
    n: number;
    id: string;
    advertiser: string | null;
    firstLine: string | null;
    firstLineFrom: "transcript" | "post text" | null;
    words: number | null;
    text: string | null;
}
export interface SwipeCandidates {
    read: number;
    wholeLibrary: boolean;
    videos: number;
    competitors: number;
    candidates: SwipeCandidate[];
    allVideos: number;
    advertisers: string[];
}
export declare function swipeCandidatesOf(rows: unknown[], ask: FindAsk): SwipeCandidates;
export declare function swipeFindFlow(ask: FindAsk, opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export declare function swipeWriteFlow(breakdownId: string, ask: WriteAsk, opts: SwipeRunOptions, deps: VideoDeps): Promise<FlowResult>;
export declare function swipeShowFlow(swipeId: string, opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export declare function swipeListFlow(opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export { onOwnDashboard };
type SheetOption = NonNullable<SavedSheetRow["options"]>[number];
export type SheetOptionJson = Pick<SheetOption, "id" | "label" | "line" | "price"> & {
    hasPicture?: true;
    hasSample?: true;
};
export declare function optionForJson(option: SheetOption): SheetOptionJson;
export declare function sheetForJson(sheet: SavedSheet): Omit<SavedSheet, "sections"> & {
    sections: Array<Record<string, unknown>>;
};
export declare function personSectionPage(dashboardUrl: string, section?: string): string;
export declare function sheetLines(sheet: SavedSheet, dashboardUrl: string): string[];
export declare function swipeSheetReadFlow(swipeId: string, opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export declare function swipeSheetSetFlow(swipeId: string, picks: Record<string, string | null>, opts: SwipeOpts, deps: VideoDeps, peopleMaxUsd?: number): Promise<FlowResult>;
export declare const CAST_AT_MOST = "At most: this video's cap, which the run never spends past. It counts every picture at the most it is drawn, a look at each picture, scene call and the finished film, the writing of the film's plan, the voice samples, the music bed, the product's label cut, and retakes of what the reviewer fails, worst first: up to 40% of the scene calls, rounded up (at least 1), and at most 2 for any one scene.";
export declare function songStopCommand(why: string, swipeId: string): string | null;
export declare function priceLines(price: SwipePrice, dashboardUrl: string): string[];
export declare function swipeSheetPriceFlow(swipeId: string, opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export declare const SONG_WHO_PAYS = "Who pays: the song, the pictures and the clips on your own Kie key, and the song's takes are heard on your ElevenLabs key. The text calls that plan the storyboard and write each picture and clip are on your model key: they are not in the price, and no number is shown for them.";
export declare function sectionPageLines(lead: string, dashboardUrl: string, section?: string): string[];
export declare function swipeSheetPeopleFlow(swipeId: string, count: number | null, maxUsd: number | null, opts: SwipeRunOptions, deps: VideoDeps): Promise<FlowResult>;
export declare const CUTAWAYS_NO_QUOTE_CODE = "CUTAWAYS_NO_QUOTE";
export declare const CUTAWAYS_NO_QUOTE_MARK = "so its start needs the price you saw";
export declare const batchOwnLookNoQuote: (swipeId: string) => string;
export declare function swipeSheetVoicesFlow(swipeId: string, opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export declare const LYRIC_LEFT_OUT_WHY_UNKNOWN = "Why it was left out was not kept for this lyric, made before reasons were kept. Your own lines say it.";
export declare function swipeSheetLyricFlow(swipeId: string, maxUsd: number | null, opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export interface OwnAsk {
    kind: string;
    productId: string;
    scriptFile: string;
}
export declare function swipeOwnFlow(ask: OwnAsk, opts: SwipeOpts, deps: VideoDeps): Promise<FlowResult>;
export declare const ANIMAL_WAIT_LINE = "The animal the script puts in the picture is being found and drawn for this swipe. The start waits for it, until 5 minutes after the write asked for it, so the video films the one on the sheet and does not pay to find and draw it again.";
export declare const ANIMAL_GOES_ON_LINE = "The animal is still being found or drawn 5 minutes after the write asked for it, so the start goes on: the video looks for an animal in the script itself and draws one when it finds one.";
export declare const SWIPE_ALREADY_STARTED_CODE = "SWIPE_ALREADY_STARTED";
export declare function alreadyStartedOf(res: ApiResponse<unknown>): {
    runId: string;
} | null;
export declare function swipeStartFlow(swipeId: string, ask: StartAsk, opts: SwipeRunOptions, deps: VideoDeps, again?: boolean, waitPeople?: boolean): Promise<FlowResult>;
export declare const SHEET_FIELDS: readonly ["sources", "product", "personas", "mechanism", "guidance", "mode", "closeness", "look", "script", "kind", "characters", "finish", "oneShot", "style", "title", "music"];
export declare const SHEET_VIDEO_WARNING = 6;
export interface SheetSource {
    key: string;
    given: {
        url: string;
    } | {
        ad: string;
    } | {
        file: string;
    };
    source: SwipeSource;
}
interface SheetWrite {
    ask: Omit<WriteAsk, "productId">;
    scriptSha256: string | null;
}
export interface SheetPersona {
    name: string;
    script: string | null;
    write: SheetWrite | null;
}
export interface SheetCharacter {
    index: number;
    pick: {
        elements: unknown[];
        voices: unknown[];
    } | null;
}
export interface SwipeSheet {
    sources: SheetSource[];
    productId: string | null;
    personas: SheetPersona[];
    write: SheetWrite | null;
    unusedChoices: string[];
    characters: SheetCharacter[];
    start: StartAsk;
    notUsed: string[];
    moved: string[];
    kind: string | null;
}
export interface SheetVideo {
    n: number;
    source: SheetSource;
    persona: SheetPersona | null;
    character: SheetCharacter;
}
export interface WrittenWith {
    productId: string;
    mode: ServerMode;
    closeness: number | null;
    look: string | null;
    scriptSha256: string | null;
    kind?: string;
}
export type SheetStep = "breakdown" | "template" | "write" | "start";
export interface SourcePending {
    step: "breakdown" | "template";
    at: string;
    job?: string;
}
export interface WritePending {
    at: string;
    job?: string;
    asked?: WrittenWith;
}
export interface StartPending {
    at: string;
    swipeId: string;
    serverAt?: number;
}
export interface SheetRunState {
    runId: string | null;
    watch: string | null;
    pending: StartPending | null;
    lastError: string | null;
    updatedAt: string | null;
}
export interface SheetWriteState {
    swipeId: string | null;
    writtenWith: WrittenWith | null;
    refused: string | null;
    pending: WritePending | null;
    lastError: string | null;
    updatedAt: string | null;
    runs: Record<string, SheetRunState>;
}
export interface SheetSourceState {
    kind: SwipeSource["kind"];
    breakdownId: string | null;
    templateDone: boolean;
    pending: SourcePending | null;
    lastError: string | null;
    updatedAt: string | null;
    writes: Record<string, SheetWriteState>;
}
export interface SheetState {
    version: 3;
    sheet: string;
    sources: Record<string, SheetSourceState>;
}
export declare const sheetStatePath: (sheetFile: string) => string;
export declare function readSwipeSheet(sheetFile: string, deps: VideoDeps): {
    sheet: SwipeSheet;
} | {
    problem: string;
};
export declare function sheetVideos(sheet: SwipeSheet, only: string | null): {
    videos: SheetVideo[];
    personas: Array<SheetPersona | null>;
} | {
    problem: string;
};
export interface SheetFiles {
    createNew(file: string, text: string): boolean;
    remove(file: string): void;
    writeAtomic(file: string, text: string): void;
    pid: number;
    host: string;
    isAlive(pid: number): boolean;
    realPath(file: string): string;
    listDir(dir: string): string[];
    onStop(cleanup: () => void): () => void;
}
export type SheetDeps = VideoDeps & {
    sheetFiles?: SheetFiles;
};
export declare const nodeSheetFiles: SheetFiles;
export declare const sheetLockPath: (sheetFile: string) => string;
export declare const sheetTakeoverPath: (sheetFile: string) => string;
export type SheetVideoState = "not started" | "breakdown" | "template" | "written" | "refused" | "running" | "storyboard" | "waiting" | "done" | "failed" | "unread";
export interface SheetFlowOptions extends SwipeRunOptions {
    retryRefused: boolean;
    status: boolean;
    persona: string | null;
}
export declare function swipeSheetFlow(given: string, opts: SheetFlowOptions, deps: VideoDeps): Promise<FlowResult>;
export declare function runSwipePlan(plan: Exclude<SwipePlan, {
    kind: "usage";
}>, deps: VideoDeps, onProgressLine?: (line: string) => void): Promise<FlowResult>;
