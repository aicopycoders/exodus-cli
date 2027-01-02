import { createRequire } from "node:module";
import { getVersion } from "./version.js";
const require = createRequire(import.meta.url);
const pkg = require(import.meta.url.endsWith("/dist/lib/channel.js") ? "../../package.json" : "../package.json");
export const isTeamBuild = pkg.name === "@aicopycoders/exodus-team";
export function channelOf(version) {
    return version.includes("-beta") ? "beta" : "latest";
}
export function getChannel() {
    return channelOf(getVersion());
}
export function pkgRef(channel = getChannel()) {
    if (isTeamBuild)
        return "--no exodus";
    return `@aicopycoders/exodus@${channel}`;
}
export function stampChannel(content, channel = getChannel()) {
    if (!isTeamBuild && channel !== "beta")
        return content;
    return content.replace(/npx @aicopycoders\/exodus(@[A-Za-z0-9.-]+)?/g, `npx ${pkgRef(channel)}`);
}
