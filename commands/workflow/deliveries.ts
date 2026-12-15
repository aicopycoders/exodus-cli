/** Workflow CLI delivery file saving (--out <dir>). Moved from exodus/commands/workflow.ts. */
import { isLocalPath } from "../../lib/read-bytes.js";
import nodePath from "node:path";
import { scenePrefix } from "../workflow-video-read.js";
import type { WorkflowRunOutput, WorkflowRun } from "./runTypes.js";
import { type WorkflowRunDeps, defaultMkdirp, defaultDownloadToFile } from "./deps.js";

// ── delivery file saving — `--out <dir>` (#1002) ──────────────────────────

/**
 * #1002: what a `--out <dir>` save did. `lines` is the human report (one line
 * per file written or slot skipped); `paths` is just the files that landed, so
 * --json callers get the machine list.
 */
export interface DeliverySaveResult {
  lines: string[];
  paths: string[];
}

/** Extension to fall back on when an asset URL carries none. */
const ASSET_FALLBACK_EXT: Record<string, string> = {
  image: "png",
  video: "mp4",
  audio: "mp3",
};

/**
 * Slugify a workflow name for the filename stem. Always yields something
 * filesystem-safe — an all-punctuation name degrades to "workflow".
 */
export function workflowFilenameSlug(name: string): string {
  const slug = (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "workflow";
}

/** The extension an asset URL declares, if it declares one (query string aside). */
function extensionFromUrl(url: string): string | undefined {
  const withoutQuery = url.split(/[?#]/)[0];
  const m = withoutQuery.match(/\.([a-z0-9]{1,5})$/i);
  return m ? m[1].toLowerCase() : undefined;
}

type ArtifactPlan =
  | { kind: "text"; ext: string; body: string }
  | { kind: "download"; ext: string; url: string }
  | { kind: "none"; reason: string };

/**
 * Decide how ONE artifact becomes a file. Driven by the artifact's own media
 * type rather than the slot's declared type, because the artifact is what
 * actually has to be serialized: text → .md, storyboard/frames → .json
 * (the scene plan / frame index verbatim), image|video|audio → download the
 * resolved storage URL, extension taken from the URL when it has one.
 */
function planArtifactFile(artifact: WorkflowRunOutput): ArtifactPlan {
  if (artifact.type === "text") {
    return { kind: "text", ext: "md", body: artifact.text ?? "" };
  }
  if (artifact.type === "storyboard") {
    const json = artifact.storyboardJson;
    if (!json) return { kind: "none", reason: "no storyboard JSON on this artifact" };
    return { kind: "text", ext: "json", body: json.endsWith("\n") ? json : `${json}\n` };
  }
  if (artifact.type === "frames") {
    // A frame set is a list of per-scene image URLs. Saving the INDEX keeps one
    // slot to one file (the -2/-3 suffix scheme stays per-artifact); the URLs in
    // it are the door to the images themselves.
    return {
      kind: "text",
      ext: "json",
      body: `${JSON.stringify(artifact.frames ?? [], null, 2)}\n`,
    };
  }
  const url =
    artifact.type === "image"
      ? (artifact.imageUrl ?? undefined)
      : artifact.type === "video"
        ? artifact.videoUrl
        : artifact.type === "document"
          ? // #1000: an uploaded document delivered through a slot downloads
            // like any other asset; its own filename supplies the extension.
            artifact.documentUrl
          : artifact.audioUrl;
  if (!url) return { kind: "none", reason: "no downloadable URL on this artifact" };
  const filenameExt =
    artifact.type === "document" && artifact.filename
      ? extensionFromUrl(artifact.filename)
      : undefined;
  return {
    kind: "download",
    ext:
      filenameExt ??
      extensionFromUrl(url) ??
      ASSET_FALLBACK_EXT[artifact.type] ??
      "bin",
    url,
  };
}

/**
 * #1953: the per-artifact filename suffix for ONE delivery slot, named after
 * what each artifact IS rather than where it sat in the array — matching the
 * run page's deliveries rail (`-scene-NN`, `-full`, `-final`) word for word.
 * A slot whose artifacts carry no scene information (copy, documents, images,
 * storyboards) keeps today's positional counter byte-for-byte, `-2` included.
 *
 * `renamed` is true when an identity name collided with an earlier artifact's
 * and the old positional counter was appended instead, so the caller can say
 * so rather than silently overwrite. Pure so it is unit-testable on its own.
 */
function artifactFileSuffixes(
  artifacts: readonly WorkflowRunOutput[],
): Array<{ suffix: string; renamed: boolean }> {
  const sceneBearing = artifacts.some(
    (a) => typeof a.sceneIndex === "number" || a.final === true,
  );
  if (!sceneBearing) {
    return artifacts.map((_, i) => ({
      suffix: i === 0 ? "" : `-${i + 1}`,
      renamed: false,
    }));
  }

  const taken = new Set<string>();
  let fullCount = 0;
  return artifacts.map((a, i) => {
    let suffix: string;
    if (typeof a.sceneIndex === "number") {
      suffix = `-${scenePrefix(a.sceneIndex)}`;
    } else if (a.final === true) {
      suffix = "-final";
    } else if (a.type === "audio") {
      // A scene-less audio in a scene-bearing slot is the whole-ad take (or an
      // uploaded track — the rail treats them the same), numbered like the rail.
      fullCount += 1;
      suffix = fullCount === 1 ? "-full" : `-full-${fullCount}`;
    } else {
      suffix = i === 0 ? "" : `-${i + 1}`;
    }

    if (taken.has(suffix)) {
      // Two artifacts resolved to the same name (e.g. two takes of scene 3) —
      // append the old positional counter rather than overwrite.
      let fallback = `${suffix}-${i + 1}`;
      while (taken.has(fallback)) fallback = `${fallback}-${i + 1}`;
      suffix = fallback;
      taken.add(suffix);
      return { suffix, renamed: true };
    }
    taken.add(suffix);
    return { suffix, renamed: false };
  });
}

/**
 * #1002 (`--out <dir>`): write every DELIVERED output of a terminal run to
 * files under `dir`, named `<workflow-slug>-<runId tail>-<key>[-n].<ext>`. The
 * slot `key` is unique within the run, so the name is stable and collision-free
 * across slots; a slot carrying several artifacts suffixes -2, -3, … .
 *
 * Nothing here throws: a run that isn't finished, a backend with no
 * `deliveries`, an unfulfilled slot, and a failed download all come back as a
 * reported line so the operator learns exactly what did and didn't land.
 */
export async function saveDeliveries(
  run: WorkflowRun,
  dir: string,
  deps: WorkflowRunDeps,
): Promise<DeliverySaveResult> {
  const paths: string[] = [];

  if (!run.isTerminal) {
    return {
      paths,
      lines: [
        `Nothing saved — this run isn't finished yet (${run.status}). Try again once it is: exodus workflow status --id ${run._id} --out ${dir}`,
      ],
    };
  }

  const deliveries = run.deliveries ?? [];
  if (deliveries.length === 0) {
    return {
      paths,
      lines: [
        "Nothing saved — this run has no named delivery slots. Either the workflow has no Output nodes, or the backend it ran on predates named outputs.",
      ],
    };
  }

  if (!isLocalPath(dir)) return { paths, lines: ["Nothing saved — choose a folder on this computer."] };
  const mkdirp = deps.mkdirp ?? defaultMkdirp;
  const downloadToFile = deps.downloadToFile ?? defaultDownloadToFile;
  mkdirp(dir);

  const stem = `${workflowFilenameSlug(run.workflowName)}-${run._id.slice(-8)}`;
  const lines: string[] = [`Saved deliveries to ${dir}:`];

  for (const delivery of deliveries) {
    if (delivery.status !== "delivered" || delivery.artifacts.length === 0) {
      const why =
        delivery.error !== undefined
          ? `unfulfilled: ${delivery.error}`
          : delivery.status === "delivered"
            ? "delivered but empty"
            : "unfulfilled";
      lines.push(`  skipped  ${delivery.label} (${delivery.key}) — ${why}`);
      continue;
    }
    const suffixes = artifactFileSuffixes(delivery.artifacts);
    for (let i = 0; i < delivery.artifacts.length; i++) {
      const plan = planArtifactFile(delivery.artifacts[i]);
      const { suffix, renamed } = suffixes[i];
      if (plan.kind === "none") {
        lines.push(`  skipped  ${delivery.label} (${delivery.key})${suffix} — ${plan.reason}`);
        continue;
      }
      // The backend guarantees kebab keys, but a filename must never trust the
      // wire: re-slug locally so a malformed key can't escape the target dir.
      const file = nodePath.join(
        dir,
        `${stem}-${workflowFilenameSlug(delivery.key)}${suffix}.${plan.ext}`,
      );
      try {
        if (plan.kind === "text") deps.writeFile(file, plan.body);
        else await downloadToFile(plan.url, file);
        lines.push(`  wrote    ${file}${renamed ? " — renamed to avoid a collision" : ""}`);
        paths.push(file);
      } catch (e) {
        lines.push(`  failed   ${file} — ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  lines.push(`${paths.length} file${paths.length === 1 ? "" : "s"} written.`);
  return { lines, paths };
}
