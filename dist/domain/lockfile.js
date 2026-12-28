import fs from "node:fs";
import path from "node:path";
const PACKAGE_MANAGERS = [
    "npm",
    "pnpm",
    "yarn",
    "bun",
];
export function normalizePackageManager(value) {
    const normalized = (value ?? "").trim().toLowerCase();
    if (!normalized) {
        return undefined;
    }
    if (PACKAGE_MANAGERS.includes(normalized)) {
        return normalized;
    }
    throw new Error("PackageScanner: package-manager must be npm, pnpm, yarn, or bun.");
}
/**
 * Single source of truth: lockfile basename → manager, and auto-detect order
 * (first existing file in this order wins).
 */
export const LOCKFILE_CANDIDATES = [
    ["package-lock.json", "npm"],
    ["pnpm-lock.yaml", "pnpm"],
    ["pnpm-lock.yml", "pnpm"],
    ["yarn.lock", "yarn"],
    ["bun.lock", "bun"],
];
/** Has a field of its own in the request, so that it can go along with a lockfile of npm. */
export const COMPOSER_LOCKFILE = "composer.lock";
/** Whether the file is the lockfile of an app, on its own or next to others. */
export function isLockfileName(fileName) {
    return fileName === COMPOSER_LOCKFILE || inferManagerFromFilename(fileName) !== "";
}
/** Alias for {@link LOCKFILE_CANDIDATES} (same array). */
export const LOCKFILE_DETECTION_ORDER = LOCKFILE_CANDIDATES;
export function inferManagerFromFilename(fileName) {
    const lower = fileName.toLowerCase();
    for (const [name, manager] of LOCKFILE_CANDIDATES) {
        if (lower === name) {
            return manager;
        }
    }
    return "";
}
export function detectLockfile(dir, { existsSync = fs.existsSync, pathModule = path } = {}) {
    for (const [fileName, manager] of LOCKFILE_CANDIDATES) {
        if (existsSync(pathModule.join(dir, fileName))) {
            return { relativePath: fileName, manager };
        }
    }
    return null;
}
//# sourceMappingURL=lockfile.js.map