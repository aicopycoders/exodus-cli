import fs from "node:fs";
import path from "node:path";
import { ALLOW_SERVER_ENV, noteCopiedFromFile } from "./known-servers.js";
export function loadWorkspaceEnv(startDir = process.cwd()) {
    const found = readNearestEnv(startDir);
    for (const [key, value] of found.pairs) {
        if (key.toUpperCase() === ALLOW_SERVER_ENV)
            continue;
        if (process.env[key] === undefined) {
            process.env[key] = value;
            noteCopiedFromFile(key, value, found.envPath);
        }
    }
}
export function readWorkspaceEnv(startDir = process.cwd()) {
    return readNearestEnv(startDir).pairs;
}
function readNearestEnv(startDir) {
    let contents;
    let envPath;
    try {
        envPath = findEnvFile(startDir, 8);
        if (!envPath)
            return { envPath: "", pairs: [] };
        contents = fs.readFileSync(envPath, "utf8");
    }
    catch {
        return { envPath: "", pairs: [] };
    }
    const pairs = [];
    for (const rawLine of contents.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#"))
            continue;
        const eq = line.indexOf("=");
        if (eq <= 0)
            continue;
        const key = line.slice(0, eq).trim();
        if (!key || /[^A-Za-z0-9_]/.test(key))
            continue;
        let value = line.slice(eq + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }
        pairs.push([key, value]);
    }
    return { envPath, pairs };
}
function findEnvFile(startDir, maxLevels) {
    let dir = startDir;
    for (let i = 0; i <= maxLevels; i++) {
        const candidate = path.join(dir, ".env");
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return candidate;
        }
        const parent = path.dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return null;
}
