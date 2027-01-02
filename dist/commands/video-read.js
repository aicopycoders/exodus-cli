var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import { parseArgs } from "node:util";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { apiPost } from "../lib/client.js";
import { defaultTopLibraryDeps } from "../lib/top-library.js";
import { skillsDir } from "../lib/assets.js";
import { mediaBytes } from "../lib/ad-media.js";
import { MemberFileError, readMemberBytes } from "../lib/member-file.js";
import { MOST_FILM_BYTES } from "../lib/mp4-facts.js";
import { checkFolders, requireLocalPath } from "../lib/read-bytes.js";
import { outsideLine } from "../lib/outside-text.js";
import { memberText } from "../lib/redact-links.js";
import { ready, readyUsage } from "./video-ready.js";
const listening = "Skip paid listening if captions show every word or nobody speaks. Otherwise show the price separately before the two yeses and ask first. Wait for a yes, then get the words before opening the sheet.";
export const readUsage = `  exodus video read (<file> | <link> | --top-ad <id>) [--out <folder>] [--listen] [--json]
    Make timed pictures and measure cuts and sound locally. Use an MP4, MOV or ad link up to 3 minutes long.
    Words and optional voice, music and effects use your own keys.
    ${listening}
    Repeat the same command with --quote <id>. Keep the output folder to reuse saved words.
    Use --json with the original brand and key to read encrypted sound results.`;
const route = "/api/v2/video/read";
const noVideo = "Save the ad as a video file and drop it in the chat.";
class AdProblem extends Error {
}
class Paused extends Error {
}
function refusePaused(res) {
    const error = res.data?.error;
    if (!res.ok && error?.code === "PILOT_OFF" && error.message)
        throw new Paused(memberText(error.message));
}
const sha = (data) => createHash("sha256").update(data).digest("hex");
async function tools() {
    const script = path.join(skillsDir(), "exodus-video-edit", "scripts", "ff.mjs");
    return import(__rewriteRelativeImportExtension(pathToFileURL(script).href));
}
async function film(input, top, get, post) {
    const url = input ? new URL(input) : undefined;
    const meta = url && /(^|\.)facebook\.com$/.test(url.hostname) && url.pathname.startsWith("/ads/library");
    const id = top ?? (meta && url ? url.searchParams.get("id") : undefined);
    let link = input;
    let direct = !meta && url?.href;
    if (id && /^[\w-]+$/.test(id)) {
        const res = await get("/api/v2/top-ads/" + encodeURIComponent(id));
        const data = res.data;
        if (res.ok && data?.format === "image")
            throw new AdProblem("This ad is a picture");
        if (res.ok) {
            direct = data?.ad?.videoUrl;
            link ??= data?.ad?.adLibraryUrl;
        }
    }
    if (direct) {
        const bytes = await mediaBytes(direct, MOST_FILM_BYTES).catch(() => null);
        if (bytes && ["ftyp", "moov", "mdat", "wide", "free"].includes(bytes.toString("ascii", 4, 8)))
            return bytes;
    }
    if (!link)
        throw Error();
    const res = await post(route, { link }, { signal: AbortSignal.timeout(150_000) });
    refusePaused(res);
    const data = res.data;
    if (res.ok && data?.videoUrl)
        return mediaBytes(data.videoUrl, MOST_FILM_BYTES);
    if (res.ok && data?.reason)
        throw new AdProblem(memberText(data.reason));
    throw Error();
}
function measure(ff, file, folder, p) {
    if (!(p.width && p.height && p.seconds > 0 && Number.isFinite(p.seconds) && p.fps > 0 && Number.isFinite(p.fps)))
        throw Error();
    const sheets = ff.sheet(file, path.join(folder, "pictures.jpg"), { every: 1 / 3 });
    const levels = p.sound ? ff.levels(file).map((n) => Number(n.toFixed(2))) : [];
    const silence = [];
    let start = 0;
    for (let i = 0; i <= levels.length; i++) {
        if (levels[i] <= -45)
            continue;
        if (i - start >= 15)
            silence.push([start / 100, i / 100]);
        start = i + 1;
    }
    if (!p.sound)
        silence.push([0, p.seconds]);
    const pictures = Math.min(Math.round(p.seconds * p.fps), Math.ceil(p.seconds * 3 - 0.01));
    const facts = {
        ...p,
        pictures,
        ...ff.picture(file),
        ...(p.sound && ff.loudness(file)),
        levels,
        levelStepSeconds: 0.01,
        levelUnit: "dB",
        silence,
    };
    return { facts, sheets };
}
const voiceFields = "id clarity language sex accent strength pitch tone pace energy habits evidence".split(" ");
function results(data) {
    const words = data.words?.map(({ word, start, end }) => {
        if (typeof word !== "string" || !Number.isFinite(start) || !Number.isFinite(end))
            throw Error();
        return { word: memberText(word), start, end };
    });
    const heard = data.heard && {
        music: memberText(data.heard.music),
        effects: memberText(data.heard.effects),
        voices: data.heard.voices.map((v) => Object.fromEntries(voiceFields.filter((k) => typeof v[k] === "string").map((k) => [k, memberText(v[k])]))),
    };
    return { ...(words && { words }), ...(heard && { heard }) };
}
function soundCache(base, scope) {
    const key = Buffer.from(scope, "hex");
    const cacheId = sha(Buffer.from(scope));
    const file = base + "." + cacheId + ".json";
    function read() {
        const stat = fs.lstatSync(file, { throwIfNoEntry: false });
        if (!stat)
            return {};
        if (!stat.isFile() || stat.nlink !== 1 || stat.size > 4_000_000)
            throw Error();
        const { iv, tag, data } = JSON.parse(fs.readFileSync(file, "utf8"));
        const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"), { authTagLength: 16 });
        cipher.setAAD(Buffer.from(path.basename(file)));
        cipher.setAuthTag(Buffer.from(tag, "base64"));
        const clear = Buffer.concat([cipher.update(Buffer.from(data, "base64")), cipher.final()]);
        return results(JSON.parse(clear.toString("utf8")));
    }
    function encode(saved) {
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        cipher.setAAD(Buffer.from(path.basename(file)));
        const data = Buffer.concat([cipher.update(JSON.stringify(saved)), cipher.final()]);
        return JSON.stringify({ iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") });
    }
    return { file, cacheId, read, encode };
}
async function sound(ff, input, base, files, cuts, listen, quote, post) {
    const saved = {};
    const notes = [];
    const report = {};
    const unknown = "The sound result is still unknown. You may have been charged on the first try. Check your provider first. " +
        "Retry with the same --quote to recover it, or omit --quote for a new price.";
    function write(file, value) {
        const temp = file + "." + randomUUID();
        fs.writeFileSync(temp, value, { flag: "wx", mode: 0o600 });
        fs.renameSync(temp, file);
    }
    try {
        const identity = await post(route, { cache: true });
        if (!quote)
            refusePaused(identity);
        const scope = identity.data?.scope;
        if (!identity.ok || typeof scope !== "string" || !/^[a-f0-9]{64}$/.test(scope)) {
            return { notes: [quote ? unknown : "Words are missing. Check your Exodus key, active brand and connection."] };
        }
        const cache = soundCache(base, scope);
        const offer = cache.file + ".offer";
        Object.assign(saved, cache.read());
        if (fs.existsSync(cache.file))
            files.push(cache.file);
        let want = { words: !saved.words, listen: listen && !saved.heard };
        const receipt = cache.file + "." + quote + ".sent";
        const sent = quote && fs.lstatSync(receipt, { throwIfNoEntry: false });
        if (sent) {
            if (!sent.isFile() || sent.nlink !== 1 || sent.size > 100)
                throw Error();
            const prior = JSON.parse(fs.readFileSync(receipt, "utf8"));
            if (typeof prior.words !== "boolean" || typeof prior.listen !== "boolean")
                throw Error();
            want = { words: prior.words, listen: prior.listen };
        }
        if (!want.words && !want.listen)
            return { ...saved, notes: ["Using saved sound results. No charge."] };
        const raw = ff.run([
            "-v",
            "error",
            ...ff.ff({ installedOnly: true }).input,
            "-i",
            input,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-t",
            "180",
            "-f",
            "s16le",
            "pipe:1",
        ], { raw: true });
        if (!raw.length)
            return { ...saved, notes: ["There is no sound to read."] };
        const request = { ...want, cuts, hash: sha(raw), bytes: raw.length, cacheId: cache.cacheId };
        if (quote && !sent) {
            const offered = fs.lstatSync(offer, { throwIfNoEntry: false });
            if (!offered?.isFile() || offered.size !== 64 || fs.readFileSync(offer, "utf8") !== quote) {
                return { ...saved, notes: ["Get a new price first by running the same command without --quote."] };
            }
            fs.writeFileSync(receipt, JSON.stringify(want), { flag: "wx", mode: 0o600 });
        }
        const res = await post(route, quote ? { ...request, quote, audio: raw.toString("base64"), ...(sent && { recover: true }) } : request);
        const reply = res.data;
        if (!quote)
            refusePaused(res);
        if (!res.ok) {
            if (res.status === 0 && !quote)
                notes.push("Words are missing. Check your Exodus key and connection.");
            else if (sent)
                notes.push(unknown);
            else if (quote && [400, 401, 403, 404].includes(res.status)) {
                notes.push("The sound price was refused. Check your keys and repeat without --quote for a new price.");
            }
            else
                throw Error();
        }
        else if (quote) {
            if (reply.unknown)
                return { ...saved, notes: [unknown] };
            Object.assign(saved, results(reply));
            if ((want.words && !saved.words) || (want.listen && !saved.heard)) {
                notes.push("Some sound results are missing. Check provider charges before trying again.");
            }
            write(cache.file, cache.encode(saved));
            if (!files.includes(cache.file))
                files.push(cache.file);
        }
        else {
            const w = reply.wordsCents ?? 0, l = reply.listenCents ?? 0;
            if (want.words && !w)
                notes.push("Words are missing. Add your ElevenLabs key in Settings.");
            if (want.listen && !l)
                notes.push("Listening is unavailable. Add your OpenRouter key in Settings.");
            if (![w, l].every((n) => Number.isSafeInteger(n) && n >= 0))
                throw Error();
            if (w + l > 0) {
                if (!reply.quote || !/^[a-f0-9]{64}$/.test(reply.quote))
                    throw Error();
                write(offer, reply.quote);
                files.push(offer);
                const usd = (n) => "$" + (n / 100).toFixed(2);
                report.quote = reply.quote;
                report.wordsCents = w;
                report.listenCents = l;
                report.price =
                    [w && "Words " + usd(w), l && "Listening " + usd(l)].filter(Boolean).join(", ") + ". Total at most " + usd(w + l) + ".";
                notes.push(listening + " Repeat this command with --quote " + reply.quote + " --json.");
            }
        }
    }
    catch (cause) {
        if (cause instanceof Paused)
            notes.push(cause.message);
        else
            notes.push(quote ? unknown : "Could not read the words or listening price. Check your keys and saved files.");
    }
    return { ...saved, ...report, notes };
}
export async function videoRead(args, deps = {}) {
    const json = args.includes("--json");
    let error = "Choose one video file, link or --top-ad <id>. See exodus video read --help.";
    try {
        const str = { type: "string" };
        const { values, positionals } = parseArgs({
            args,
            allowPositionals: true,
            options: {
                out: str,
                "top-ad": str,
                quote: str,
                listen: { type: "boolean" },
                json: { type: "boolean" },
            },
        });
        const top = values["top-ad"], source = positionals[0];
        if (positionals.length + Number(!!top) !== 1 || (values.quote !== undefined && !/^[a-f0-9]{64}$/.test(values.quote)))
            throw Error();
        const remote = !!top || /^https?:\/\//i.test(source);
        const post = deps.post ?? ((p, b, opts) => apiPost(p, b, { ...opts, redirect: "error" }));
        error = remote ? noVideo : "Choose a regular MP4 or MOV file up to 100 MB in your Exodus folder.";
        const bytes = remote
            ? await film(source, top, deps.get ?? defaultTopLibraryDeps.get, post)
            : readMemberBytes(source, { limit: MOST_FILM_BYTES });
        error = "The video editing files are missing. Reinstall the Exodus CLI.";
        const ff = await tools();
        const installed = { installedOnly: true };
        const seen = ff.findFfmpeg(installed);
        if (!seen.some((t) => !t.missing.length)) {
            error = seen.length ? "This FFmpeg is missing " + seen[0].missing.join(", ") + "." : "FFmpeg is not on this computer.";
            throw Error();
        }
        ff.ff(installed);
        error = "Choose a writable local folder with --out.";
        const root = path.resolve(requireLocalPath(values.out ?? "video-reads"));
        checkFolders(root);
        fs.mkdirSync(root, { recursive: true });
        const hash = sha(bytes);
        const dir = fs.mkdtempSync(path.join(root, "read-"));
        const input = path.join(dir, "ad.mp4");
        fs.writeFileSync(input, bytes, { flag: "wx", mode: 0o600 });
        error = remote ? noVideo : "FFmpeg could not read this film. Choose a playable MP4 or MOV.";
        const info = ff.probe(input);
        if (info.seconds > 180) {
            error = "Choose an ad up to 3 minutes long.";
            throw Error();
        }
        const { facts, sheets } = measure(ff, input, dir, info);
        const factFile = path.join(dir, "facts.json");
        fs.writeFileSync(factFile, JSON.stringify(facts));
        const files = [input, ...sheets, factFile];
        const result = facts.sound
            ? await sound(ff, input, path.join(root, hash), files, facts.cuts, !!values.listen, values.quote, post)
            : { notes: ["No audio track, so there are no words to read."] };
        const printed = { ok: true, files, ...facts, ...result };
        if (json)
            return { code: 0, lines: [JSON.stringify(printed)] };
        const short = (values) => values.slice(0, 12).join(", ") + (values.length > 12 ? " …" : "") || "none";
        return {
            code: 0,
            lines: [
                `${facts.seconds}s · ${facts.width}×${facts.height} · ${facts.fps} fps · ${facts.pictures} pictures · ${facts.lufs ?? "—"} LUFS`,
                "Cuts (s) " + short(facts.cuts),
                "Silence (s) " + short(facts.silence.map((s) => s.join("–"))),
                "Saved in " +
                    outsideLine(path.relative(process.cwd(), dir)) +
                    " — " +
                    short(files.slice(0, 2 + sheets.length).map((f) => path.basename(f))),
                ...("words" in result || "heard" in result ? ["Sound results saved. Use --json to read them."] : []),
                ...("price" in result && result.price ? [result.price] : []),
                ...result.notes,
            ],
        };
    }
    catch (cause) {
        if (cause instanceof AdProblem)
            error = cause.message + ", so save the ad as a video file and drop it in the chat.";
        if (cause instanceof MemberFileError || cause instanceof Paused)
            error = cause.message;
        return { code: 1, lines: [json ? JSON.stringify({ ok: false, error }) : error] };
    }
}
export const freeUsage = [readUsage, readyUsage].join("\n");
export const freeVideo = { read: videoRead, ready };
