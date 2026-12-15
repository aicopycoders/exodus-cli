import { isLocalPath } from "../../lib/read-bytes.js";
import nodePath from "node:path";
import { scenePrefix } from "../workflow-video-read.js";
import { defaultMkdirp, defaultDownloadToFile } from "./deps.js";
const ASSET_FALLBACK_EXT = {
    image: "png",
    video: "mp4",
    audio: "mp3",
};
export function workflowFilenameSlug(name) {
    const slug = (name ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return slug || "workflow";
}
function extensionFromUrl(url) {
    const withoutQuery = url.split(/[?#]/)[0];
    const m = withoutQuery.match(/\.([a-z0-9]{1,5})$/i);
    return m ? m[1].toLowerCase() : undefined;
}
function planArtifactFile(artifact) {
    if (artifact.type === "text") {
        return { kind: "text", ext: "md", body: artifact.text ?? "" };
    }
    if (artifact.type === "storyboard") {
        const json = artifact.storyboardJson;
        if (!json)
            return { kind: "none", reason: "no storyboard JSON on this artifact" };
        return { kind: "text", ext: "json", body: json.endsWith("\n") ? json : `${json}\n` };
    }
    if (artifact.type === "frames") {
        return {
            kind: "text",
            ext: "json",
            body: `${JSON.stringify(artifact.frames ?? [], null, 2)}\n`,
        };
    }
    const url = artifact.type === "image"
        ? (artifact.imageUrl ?? undefined)
        : artifact.type === "video"
            ? artifact.videoUrl
            : artifact.type === "document"
                ?
                    artifact.documentUrl
                : artifact.audioUrl;
    if (!url)
        return { kind: "none", reason: "no downloadable URL on this artifact" };
    const filenameExt = artifact.type === "document" && artifact.filename
        ? extensionFromUrl(artifact.filename)
        : undefined;
    return {
        kind: "download",
        ext: filenameExt ??
            extensionFromUrl(url) ??
            ASSET_FALLBACK_EXT[artifact.type] ??
            "bin",
        url,
    };
}
function artifactFileSuffixes(artifacts) {
    const sceneBearing = artifacts.some((a) => typeof a.sceneIndex === "number" || a.final === true);
    if (!sceneBearing) {
        return artifacts.map((_, i) => ({
            suffix: i === 0 ? "" : `-${i + 1}`,
            renamed: false,
        }));
    }
    const taken = new Set();
    let fullCount = 0;
    return artifacts.map((a, i) => {
        let suffix;
        if (typeof a.sceneIndex === "number") {
            suffix = `-${scenePrefix(a.sceneIndex)}`;
        }
        else if (a.final === true) {
            suffix = "-final";
        }
        else if (a.type === "audio") {
            fullCount += 1;
            suffix = fullCount === 1 ? "-full" : `-full-${fullCount}`;
        }
        else {
            suffix = i === 0 ? "" : `-${i + 1}`;
        }
        if (taken.has(suffix)) {
            let fallback = `${suffix}-${i + 1}`;
            while (taken.has(fallback))
                fallback = `${fallback}-${i + 1}`;
            suffix = fallback;
            taken.add(suffix);
            return { suffix, renamed: true };
        }
        taken.add(suffix);
        return { suffix, renamed: false };
    });
}
export async function saveDeliveries(run, dir, deps) {
    const paths = [];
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
    if (!isLocalPath(dir))
        return { paths, lines: ["Nothing saved — choose a folder on this computer."] };
    const mkdirp = deps.mkdirp ?? defaultMkdirp;
    const downloadToFile = deps.downloadToFile ?? defaultDownloadToFile;
    mkdirp(dir);
    const stem = `${workflowFilenameSlug(run.workflowName)}-${run._id.slice(-8)}`;
    const lines = [`Saved deliveries to ${dir}:`];
    for (const delivery of deliveries) {
        if (delivery.status !== "delivered" || delivery.artifacts.length === 0) {
            const why = delivery.error !== undefined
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
            const file = nodePath.join(dir, `${stem}-${workflowFilenameSlug(delivery.key)}${suffix}.${plan.ext}`);
            try {
                if (plan.kind === "text")
                    deps.writeFile(file, plan.body);
                else
                    await downloadToFile(plan.url, file);
                lines.push(`  wrote    ${file}${renamed ? " — renamed to avoid a collision" : ""}`);
                paths.push(file);
            }
            catch (e) {
                lines.push(`  failed   ${file} — ${e instanceof Error ? e.message : String(e)}`);
            }
        }
    }
    lines.push(`${paths.length} file${paths.length === 1 ? "" : "s"} written.`);
    return { lines, paths };
}
