import { readLocalBytes } from './landers-local-file.js';
import { basename, extname } from 'node:path';
import { promptChoice, promptText } from './prompts.js';
export async function pick(label, items, display) {
    if (!items.length)
        throw new Error(`No choices available: ${label}`);
    const key = await promptChoice(label, items.map((item, i) => ({ key: String(i + 1), label: display(item) })));
    return items[Number(key) - 1];
}
export async function text(label) {
    for (;;) {
        const value = await promptText(label);
        if (value)
            return value;
        console.error('Please enter a value.');
    }
}
export async function promptAnswer(ask) {
    if (!ask)
        return undefined;
    switch (ask.kind) {
        case 'choice': return (await pick(ask.label, [{ label: 'Template choice', value: undefined }, ...ask.choices], o => o.label)).value;
        case 'quiz-count':
        case 'quiz-outcomes':
        case 'count': return await promptText(`${ask.label} (${ask.range.min}–${ask.range.max}; Enter for template choice: ${ask.range.default})`) || undefined;
        case 'calc-metric': return await promptText(`${ask.label}${ask.hint ? ` — ${ask.hint}` : ''} (Enter to skip):`) || undefined;
        case 'picture': return await promptText(`${ask.label}: ${ask.upload.ask} Image file path (Enter to skip):`) || undefined;
        case 'five-picks': {
            console.log(`${ask.label} — enter ${ask.lines} real names, top pick first.`);
            const lines = [];
            for (let i = 1; i <= ask.lines; i++)
                lines.push(await text(`Pick ${i}:`));
            return lines.join('\n');
        }
        case 'real-input': return await promptText(`${ask.label}${ask.hint ? ` — ${ask.hint}` : ''} (Enter to skip):`) || undefined;
        case 'video': return await promptText(`${ask.label} (HTTPS video link, Enter to skip):`) || undefined;
        default: throw new Error('Unrecognized template question. Update the CLI.');
    }
}
const imageTypes = { '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif' };
export async function readPictureFile(value) {
    const contentType = imageTypes[extname(value).toLowerCase()];
    if (!contentType)
        throw new Error('Choose a JPEG, PNG, WebP, AVIF or GIF picture.');
    return { filename: basename(value), contentType, base64: (await readLocalBytes(value, 10 * 1024 * 1024)).toString('base64') };
}
export async function answerFor(ask, value) {
    if (!ask) {
        if (value !== undefined)
            throw new Error('This template does not ask for --answer.');
        return undefined;
    }
    if (ask.kind === 'five-picks' && value?.split(/\r?\n/).filter(s => s.trim()).length !== ask.lines)
        throw new Error(`${ask.label}: supply ${ask.lines} real names, one per line.`);
    if (!value)
        return undefined;
    if ('maxLength' in ask && value.length > ask.maxLength)
        throw new Error(`${ask.label}: limit is ${ask.maxLength} characters.`);
    if (ask.kind === 'picture')
        return readPictureFile(value);
    if (ask.kind === 'choice' && !ask.choices.some(c => c.value === value))
        throw new Error(`${ask.label}: choose ${ask.choices.map(c => c.value).join(', ')}.`);
    if ((ask.kind === 'count' || ask.kind === 'quiz-count' || ask.kind === 'quiz-outcomes') && (!/^\d+$/.test(value) || +value < ask.range.min || +value > ask.range.max)) {
        throw new Error(`${ask.label}: choose a count from ${ask.range.min} to ${ask.range.max}.`);
    }
    return value;
}
