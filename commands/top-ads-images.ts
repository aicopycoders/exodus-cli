// Image ads in `exodus top-ads`: list --images, show's words for one, and the saved ads of both kinds. No run(): top-ads.ts is the command.
import { apiGet, apiPost, type ApiResponse } from "../lib/client.js";
import { outsideField, outsideLine } from "../lib/outside-text.js";
import { missingRouteLine } from "../lib/route-support.js";
import { failureOf, findTopAdsUrl, plural, safeText, table, truncate, type FlowResult, type TopLibraryDeps } from "../lib/top-library.js";
import { memberError, memberFailure, memberJson, noAnswer, validId } from "./video-member.js";

export const IMAGES_USAGE = 'exodus top-ads list --images [--list top500|new|trending] [--sort top|newest|longest] [--brand "<name>"] [--limit n] [--json]';
const NO_TAGS = "Image ads have no tags yet, so there is nothing to filter them by. Use --list, --sort or --brand.";
const NO_SEARCH = "Image ads can't be searched yet. List them with: exodus top-ads list --images";
const NO_SAVES = "This server can't save image ads yet, only videos.";

/** The image ad as the server sends it (convex/lib/topLibrary/cliImages.ts). */
interface TopImageAd {
  id?: string;
  metaAdId?: string | null;
  adLibraryUrl?: string | null;
  rank?: number | null;
  brand?: string;
  page?: string | null;
  oneLine?: string;
  why?: string | null;
  daysRunning?: number | null;
  imageUrl?: string | null;
  width?: number | null;
  height?: number | null;
  title?: string | null;
  body?: string | null;
  cta?: string | null;
  landingPage?: string | null;
}
type ImageList = { state?: string; format?: string; message?: string; weekLabel?: string; list?: string; sort?: string; brand?: string; total?: number; ads?: TopImageAd[] };
type ImageShow = { format?: string; weekLabel?: string; ad?: TopImageAd };

export const isImageAnswer = (data: unknown): data is { format: "image" } => (data as { format?: unknown } | null)?.format === "image";

/** What image ads don't have yet, for a command typed with --images; null when the command takes it. */
export function imagesRefusal(sub: string, filtered: boolean): string | null {
  if (sub === "search") return NO_SEARCH;
  if (sub === "filters" || (sub === "list" && filtered)) return NO_TAGS;
  return null;
}

/** The row's id, which no video has: a Meta number could be on both. */
const idOf = (ad: TopImageAd): string => outsideLine(ad.id) || outsideLine(ad.metaAdId);

function imagesTable(ads: readonly TopImageAd[]): string {
  return table(
    ["#", "brand", "running", "ad", "id"],
    ads.map((ad) => [
      typeof ad.rank === "number" ? String(ad.rank) : "—",
      truncate(ad.brand, 22) || "—",
      typeof ad.daysRunning === "number" ? `${ad.daysRunning}d` : "—",
      truncate(ad.oneLine, 50) || "—",
      idOf(ad) || "—",
    ]),
  );
}

function imagesPage(deps: TopLibraryDeps): string[] {
  try {
    const url = findTopAdsUrl(deps.dashboardUrl?.());
    return url ? [`Open Top ads on the web: ${url}&format=images`] : [];
  } catch {
    return [];
  }
}

function listLines(data: ImageList, deps: TopLibraryDeps): string[] {
  if (data.state === "empty") return [outsideLine(data.message) || "No image ads have been pulled yet."];
  const ads = Array.isArray(data.ads) ? data.ads : [];
  const scope = [outsideLine(data.list), outsideLine(data.brand), outsideLine(data.weekLabel)].filter(Boolean).join(" — ");
  if (ads.length === 0) return [`No image ads match on ${scope || "this list"}.`, ...imagesPage(deps)];
  const total = typeof data.total === "number" ? data.total : ads.length;
  return [
    `Top image ads: ${scope} · ${outsideLine(data.sort) || "Top today"} · showing ${ads.length} of ${total}`,
    "",
    imagesTable(ads),
    ...(total > ads.length ? ["", "More with --limit (up to 500)."] : []),
    "",
    "One ad in full, with its picture:  exodus top-ads show <id>",
    'Remake one for your brand:  exodus swipe image --top-ad <id> --levels "L1=1"   (--price says what it costs first)',
    ...imagesPage(deps),
  ];
}

/** `query` is the video list's own ("?list=new&limit=5", or ""). A server from before image ads answers it with its
 *  videos, which must never print as images. */
export async function listImagesFlow(query: string, json: boolean, deps: TopLibraryDeps): Promise<FlowResult> {
  const verb = "top-ads list --images";
  const res = await deps.get(`/api/v2/top-ads${query ? `${query}&` : "?"}format=image`);
  const failed = failureOf(res, verb, json, deps);
  if (failed) return failed;
  if (!isImageAnswer(res.data)) {
    const error = missingRouteLine({ ok: false, status: 404, data: null }, verb, deps.channel) ?? "";
    return { code: 1, lines: [json ? JSON.stringify({ ok: false, error }) : error] };
  }
  return { code: 0, lines: json ? [JSON.stringify(res.data)] : listLines(res.data, deps) };
}

export function imageShowLines({ weekLabel, ad = {} }: ImageShow): string[] {
  const brand = outsideLine(ad.brand) || "—";
  const page = outsideLine(ad.page);
  const facts = [
    typeof ad.rank === "number" ? `#${ad.rank} on Top ads` : null,
    outsideLine(ad.why) || null,
    typeof ad.daysRunning === "number" ? `running ${plural(ad.daysRunning, "day")}` : null,
    typeof ad.width === "number" && typeof ad.height === "number" ? `${ad.width} x ${ad.height}` : null,
  ].filter(Boolean);
  const lines = [
    `Top image ad: ${page && page.toLowerCase() !== brand.toLowerCase() ? `${brand} — ${page}` : brand}`,
    ...(outsideLine(ad.oneLine) ? [`  ${outsideLine(ad.oneLine)}`] : []),
    ...(facts.length > 0 ? [`  ${facts.join(" · ")}`] : []),
    safeText(weekLabel) ? `Image ads: ${outsideLine(weekLabel)}` : "Not in today's Top 500.",
    "",
    `Meta Ad Library: ${outsideLine(ad.adLibraryUrl) || "(no link for this ad)"}`,
    `Picture: ${outsideLine(ad.imageUrl) || "(no link for this picture)"}`,
  ];
  for (const [label, text] of [["Headline", ad.title], ["Text", ad.body], ["Button", ad.cta], ["Landing page", ad.landingPage]] as const) {
    if (safeText(text)) lines.push("", ...outsideField(`${label}:`, text));
  }
  // The id goes into a command, so only a plain one does.
  const id = idOf(ad);
  if (/^[a-z0-9]+$/.test(id)) lines.push("", `To remake it for your brand:  exodus swipe image --top-ad ${id} --levels "L1=1" --price   (then without --price)`);
  return lines;
}

const imageAds = (count: number): string => `${count} saved image ${count === 1 ? "ad" : "ads"}`;

/** What saved, save and unsave answer. The videos are `Video`s; the image ads come beside them. */
interface SavedAnswer<Video> { brand: string; count: number; ads: Video[]; saved: boolean; images?: { count?: number; ads?: TopImageAd[] } }
/** The fields of it that --json passes on. */
const SAVED_FIELDS = ["ok", "brand", "count", "id", "saved", "ads", "metaAdId", "page", "oneLine", "format", "lengthSec", "images"];

/** The saved videos in their own table, then the image ads under a line of theirs. No such line when there are none. */
function savedLines<Video>({ brand, count, ads, images }: SavedAnswer<Video>, videosTable: (ads: Video[]) => string): string[] {
  const pictures = Array.isArray(images?.ads) ? images.ads : [], whose = outsideLine(brand);
  return [
    `${whose} · showing ${ads.length} of ${count} saved ${images?.count ? "video ads" : "ads"}`,
    ...(ads.length ? [videosTable(ads)] : []),
    ...(images?.count ? ["", `${whose} · showing ${pictures.length} of ${imageAds(images.count)}`, ...(pictures.length ? [imagesTable(pictures)] : [])] : []),
  ];
}

/** What a save or unsave leaves: "2 saved", or for an image ad "2 saved image ads". */
const changedLine = (answer: SavedAnswer<unknown>, id: string): string =>
  `${answer.saved ? "Saved" : "Removed"} ${id} · ${outsideLine(answer.brand)} · ${isImageAnswer(answer) ? imageAds(answer.count) : `${answer.count} saved`}`;

/** Why a server from before image saves refused one. To it the ad is gone, though it still shows it; null when it is. */
async function imageSaveRefusal(refused: ApiResponse<unknown>, id: string, get: TopLibraryDeps["get"]): Promise<string | null> {
  if (refused.status !== 404) return null;
  const shown = await get(`/api/v2/top-ads/${encodeURIComponent(id)}`).catch(() => null);
  return shown?.ok && isImageAnswer(shown.data) ? NO_SAVES : null;
}

/** The member's saved ads, or one saved or taken off, videos and image ads alike. `args` are the typed words after the command's name. */
export async function savedFlow<Video>(
  sub: "saved" | "save" | "unsave", args: readonly string[], videosTable: (ads: Video[]) => string, deps: Pick<TopLibraryDeps, "get">,
): Promise<FlowResult> {
  const words = args.filter((arg) => arg !== "--json"), id = words[1];
  if (words[0] !== sub || (sub === "saved" ? words.length !== 1 : words.length !== 2 || !validId(id))) {
    return memberFailure(args, "Use top-ads saved, save <id> or unsave <id>.");
  }
  const path = `/api/v2/member/top-ads/${sub}`;
  const res = await (sub === "saved" ? apiGet(path) : apiPost(path, { id })).catch(noAnswer);
  if (!res.ok) {
    const refusal = id && (await imageSaveRefusal(res, id, deps.get));
    return memberFailure(args, refusal || memberError(res, `top-ads ${sub}`));
  }
  const answer = memberJson(res.data ?? null, SAVED_FIELDS);
  const data = JSON.parse(answer) as SavedAnswer<Video>;
  if (!data?.brand || (sub === "saved" ? !Array.isArray(data.ads) : data.saved !== (sub === "save"))) {
    return memberFailure(args, "Could not confirm your saved ads. Check Find in the dashboard.");
  }
  if (args.includes("--json")) return { code: 0, lines: [answer] };
  return { code: 0, lines: sub === "saved" ? savedLines(data, videosTable) : [changedLine(data, id)] };
}
