import fs from "node:fs";
import path from "node:path";
import { COMPOSER_LOCKFILE, detectLockfile, getLockfileLanguage, inferManagerFromFilename, normalizePackageManager, } from "../domain/lockfile.js";
import { defaultRealpathSync, resolveWorkspaceFilePath, resolveWorkspaceScopedPath, } from "./workspace-paths.js";
export function getTrimmedEnv(env, name) {
    return (env[name] || "").trim();
}
/** The service takes 4.5 MB for all files together, so a larger one can never be scanned. */
export const MAX_INPUT_FILE_BYTES = 4.5 * 1024 * 1024;
export function readFileIfExists(filePath, { existsSync = fs.existsSync, readFileSync = fs.readFileSync, statSync } = {}) {
    if (!existsSync(filePath)) {
        return undefined;
    }
    // An injected reader without sizes has none to ask for.
    const stat = statSync ?? (readFileSync === fs.readFileSync ? fs.statSync : undefined);
    const size = stat?.(filePath).size ?? 0;
    if (size > MAX_INPUT_FILE_BYTES) {
        throw new Error(`PackageScanner: ${path.basename(filePath)} is larger than the limit of 4.5 MB: ${size} bytes`);
    }
    return readFileSync(filePath, "utf8");
}
/**
 * The language of the file that `lockfile` names. With one of Composer or Python, the scan is only
 * about that file, and about others that an input names.
 */
export function getLockfileInputLanguage(env, pathModule) {
    return getLockfileLanguage(pathModule.basename(getTrimmedEnv(env, "PACKAGE_SCANNER_LOCKFILE")));
}
/** Reads the lockfile of npm, pnpm, Yarn, or Bun. */
export function resolveLockfileInput(dir, env, { existsSync = fs.existsSync, readFileSync = fs.readFileSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
    if (getLockfileInputLanguage(env, pathModule) !== "npm") {
        return { content: undefined, manager: undefined };
    }
    const lockfileInput = getTrimmedEnv(env, "PACKAGE_SCANNER_LOCKFILE");
    const managerInput = normalizePackageManager(getTrimmedEnv(env, "PACKAGE_SCANNER_PACKAGE_MANAGER"));
    const detectedLockfile = lockfileInput ? null : detectLockfile(dir, { existsSync, pathModule });
    const relativePath = lockfileInput || detectedLockfile?.relativePath || "";
    if (!relativePath) {
        return {
            content: undefined,
            manager: managerInput || undefined,
        };
    }
    const absolutePath = resolveWorkspaceFilePath(dir, relativePath, "lockfile path", {
        existsSync,
        realpathSync,
        pathModule,
    });
    const content = readFileIfExists(absolutePath, { existsSync, readFileSync });
    if (!content) {
        throw new Error(`PackageScanner: lockfile not found: ${absolutePath}`);
    }
    const inferred = inferManagerFromFilename(pathModule.basename(relativePath));
    const manager = managerInput || detectedLockfile?.manager || inferred || undefined;
    return {
        content,
        manager,
    };
}
/**
 * Reads the composer.lock that an input names, or else the one next to the lockfile of npm, so that
 * a project with both is checked as a whole. Returns undefined when there is none.
 */
export function resolveComposerInput(dir, env, { existsSync = fs.existsSync, readFileSync = fs.readFileSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
    const composerInput = getTrimmedEnv(env, "PACKAGE_SCANNER_COMPOSER_LOCK");
    const lockfileInput = getTrimmedEnv(env, "PACKAGE_SCANNER_LOCKFILE");
    const lockfileLanguage = getLockfileInputLanguage(env, pathModule);
    const isLockfileComposer = lockfileLanguage === "composer";
    if (composerInput && isLockfileComposer) {
        throw new Error("PackageScanner: lockfile and composer-lock both name a composer.lock. Set only one of them.");
    }
    if (!composerInput && lockfileLanguage === "python") {
        return undefined;
    }
    const namedPath = composerInput || (isLockfileComposer ? lockfileInput : "");
    const relativePath = namedPath || pathModule.join(pathModule.dirname(lockfileInput), COMPOSER_LOCKFILE);
    const label = isLockfileComposer ? "lockfile path" : "composer-lock path";
    const read = (filePath) => readFileIfExists(resolveWorkspaceFilePath(dir, filePath, label, { existsSync, realpathSync, pathModule }), { existsSync, readFileSync });
    const composerLockContent = read(relativePath);
    const absolutePath = pathModule.resolve(dir, relativePath);
    if (composerLockContent === undefined) {
        if (namedPath) {
            throw new Error(`PackageScanner: composer.lock not found: ${absolutePath}`);
        }
        return undefined;
    }
    if (!composerLockContent.trim()) {
        throw new Error(`PackageScanner: composer.lock is empty: ${absolutePath}`);
    }
    const phpVersion = read(pathModule.join(pathModule.dirname(relativePath), ".php-version"));
    return {
        composerLockContent,
        // The service refuses a request with an empty file.
        phpVersionContent: phpVersion?.trim() ? phpVersion : undefined,
        directory: pathModule.dirname(absolutePath),
    };
}
/** Never looked for, because a Dockerfile can hold secrets. */
export function resolveDockerfileInput(dir, env, { existsSync = fs.existsSync, readFileSync = fs.readFileSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
    const input = getTrimmedEnv(env, "PACKAGE_SCANNER_DOCKERFILE");
    if (!input) {
        return undefined;
    }
    const absolutePath = resolveWorkspaceFilePath(dir, input, "dockerfile path", {
        existsSync,
        realpathSync,
        pathModule,
    });
    const content = readFileIfExists(absolutePath, { existsSync, readFileSync });
    if (!content?.trim()) {
        throw new Error(`PackageScanner: dockerfile not found or empty: ${absolutePath}`);
    }
    return content;
}
export function resolvePackageJsonInput(dir, env, { existsSync = fs.existsSync, readFileSync = fs.readFileSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
    const namedPath = getTrimmedEnv(env, "PACKAGE_SCANNER_PACKAGE_JSON");
    if (!namedPath && getLockfileInputLanguage(env, pathModule) !== "npm") {
        return undefined;
    }
    const packageJsonInput = namedPath || "package.json";
    const absolutePath = resolveWorkspaceFilePath(dir, packageJsonInput, "package-json path", {
        existsSync,
        realpathSync,
        pathModule,
    });
    return readFileIfExists(absolutePath, { existsSync, readFileSync });
}
/**
 * Reads the accepted list. Only the outer shape is checked here; the API
 * validates the entries. Returns undefined when the input is not set.
 */
export function resolveAcceptedVulnerabilitiesInput(dir, env, { existsSync = fs.existsSync, readFileSync = fs.readFileSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
    const input = getTrimmedEnv(env, "PACKAGE_SCANNER_ACCEPTED_VULNERABILITIES");
    if (!input) {
        return undefined;
    }
    const absolutePath = resolveWorkspaceFilePath(dir, input, "accepted-vulnerabilities path", {
        existsSync,
        realpathSync,
        pathModule,
    });
    let content;
    try {
        content = readFileIfExists(absolutePath, { existsSync, readFileSync });
    }
    catch (error) {
        throw new Error(`PackageScanner: accepted-vulnerabilities file could not be read: ${absolutePath} (${toErrorDetail(error)})`, { cause: error });
    }
    if (content === undefined) {
        throw new Error(`PackageScanner: accepted-vulnerabilities file not found: ${absolutePath}`);
    }
    let parsed;
    try {
        parsed = JSON.parse(content);
    }
    catch (error) {
        throw new Error(`PackageScanner: accepted-vulnerabilities file is not valid JSON: ${absolutePath} (${toErrorDetail(error)})`, { cause: error });
    }
    if (!Array.isArray(parsed)) {
        throw new Error(`PackageScanner: accepted-vulnerabilities file must contain a JSON array: ${absolutePath}`);
    }
    return parsed;
}
/** The directory of the lockfile of npm, or the one where it would be. */
export function resolveLockfileDirectory(dir, env, pathModule = path) {
    const lockfileInput = getTrimmedEnv(env, "PACKAGE_SCANNER_LOCKFILE");
    return pathModule.dirname(pathModule.resolve(dir, lockfileInput || "package.json"));
}
function toErrorDetail(error) {
    return error instanceof Error ? error.message : String(error);
}
export function resolveWorkingDirectory(env, cwd, pathModule = path) {
    const workspace = env.GITHUB_WORKSPACE || cwd;
    const resolvedWorkspace = pathModule.resolve(workspace);
    return resolveWorkspaceScopedPath(resolvedWorkspace, env.PACKAGE_SCANNER_WORKING_DIRECTORY || ".", "working-directory", { pathModule });
}
//# sourceMappingURL=action-inputs.js.map