import { consoleDot } from "../lib/console-dot.js";
const FROM_WORDS = {
    member: "your call",
    "their-ad": "matched to their ad",
    format: "set by the format",
    default: "the default",
    ai: "picked by the prep",
};
const money = (cents) => `$${(cents / 100).toFixed(2)}`;
function nextLine(job, press) {
    const id = job.jobId;
    const v = job.version;
    const lines = {
        edit: `Edit the sheet: exodus video job edit ${id} --version ${v} ...`,
        shoot: `Shoot it (a quote first): exodus video job shoot ${id} --version ${job.state === "done" ? (job.lockedVersion ?? v) : v}`,
        "first-take": `First take only (a quote first): exodus video job shoot ${id} --version ${v} --first-take`,
        "update-plan": `Update the plan (a quote first): exodus video job redo ${id} --plan`,
        "redo-shots": `Make shots again (a quote first): exodus video job redo ${id} --shots <shotId,...>`,
        "redo-step": `Make the step again (a quote first): exodus video job redo ${id} --step ${job.wait?.item ?? "<step>"}`,
        recut: `Recut it (a quote first): exodus video job recut ${id}`,
        "cut-without": `Cut without the missing shot (a quote first): exodus video job redo ${id} --cut-without`,
        "check-again": `Check the bill again, free: exodus video job redo ${id} --check-again`,
        cancel: `Cancel, which deletes its work for good: exodus video job cancel ${id}`,
    };
    return lines[press] ?? null;
}
export function jobLines(job, sheetUrl) {
    const lines = [`Job ${job.jobId}: ${job.name} (${job.mode}). It is ${job.state}.`];
    if (sheetUrl && job.state !== "cancelled")
        lines.push(`Open the sheet: ${sheetUrl}`);
    if (job.wait)
        lines.push(`It waits: ${job.wait.reason} (${job.wait.item}).`);
    if (job.blocker)
        lines.push(`It is blocked: ${job.blocker.why}`);
    lines.push(`Version ${job.version}${job.lockedVersion ? `; version ${job.lockedVersion} was shot` : ""}.`);
    if (job.outOfDate)
        lines.push("The plan is out of date: update it before Shoot it.");
    if (job.sheet) {
        lines.push("The sheet:");
        for (const row of job.sheet.rows)
            lines.push(`  ${row.row}: ${row.value} (${FROM_WORDS[row.from] ?? row.from}${row.locked ? ", locked" : ""})`);
        for (const line of job.sheet.script)
            lines.push(`  line ${line.lineId}, ${line.speaker}: ${line.text}`);
        for (const shot of job.sheet.shots) {
            const who = shot.people.length > 0 ? `, ${shot.people.join(" and ")}` : "";
            lines.push(`  shot ${shot.itemId}: ${shot.kind}, ${shot.seconds} s${who}${shot.place ? `, at ${shot.place}` : ""}`);
        }
        for (const broll of job.sheet.broll)
            lines.push(`  b-roll ${broll.itemId}: ${broll.seconds} s, on ${broll.on}`);
        for (const need of job.sheet.needs)
            lines.push(`  still needs: a ${need.kind} for ${need.id}`);
    }
    for (const press of job.presses)
        lines.push(`Press ${press.pressId}: ${consoleDot(press.line)}. Used ${press.usedIsMost ? "up to " : ""}${money(press.usedCents)}.`);
    const written = job.steps.filter((step) => step.costCents !== null || step.costUnknown).length;
    if (job.steps.length > 0)
        lines.push(`Steps: ${job.steps.length}, ${written} with their bill written.`);
    for (const note of job.notes)
        lines.push(`Note: ${note.code} (${note.item}).`);
    if (job.film) {
        const secs = job.film.seconds ? ` (${job.film.seconds} s)` : "";
        lines.push(job.film.url
            ? job.film.seconds
                ? `Film: ${job.film.url} (${job.film.seconds} s).`
                : `Film: ${job.film.url}`
            : `Film: made${secs}. This server sends no link for it yet.`);
    }
    for (const press of job.can) {
        const line = nextLine(job, press);
        if (line)
            lines.push(`Next: ${line}`);
    }
    if (job.pricesFake)
        lines.push("These prices are fake: no real call is paid.");
    return lines;
}
export function jobListLines(jobs, dashboardUrl) {
    if (jobs.length === 0)
        return ["No video jobs on this brand yet."];
    const lines = jobs.map((job) => `${job.jobId}  ${job.state.padEnd(9)} ${job.mode.padEnd(8)} ${job.name}`);
    if (dashboardUrl)
        lines.push(`Open one on the web: ${dashboardUrl.replace(/\/+$/, "")}/make/<jobId>`);
    return lines;
}
