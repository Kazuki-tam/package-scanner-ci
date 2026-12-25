import fs from "node:fs";
import path from "node:path";
import { detectLockfile, inferManagerFromFilename, normalizePackageManager, } from "../domain/lockfile.js";
import { parseProjectFile, PROJECT_FILE } from "../domain/project-file.js";
function defaultRealpathSync(filePath) {
    return typeof fs.realpathSync.native === "function"
        ? fs.realpathSync.native(filePath)
        : fs.realpathSync(filePath);
}
function tryRealpathSync(filePath, realpathSync) {
    try {
        return realpathSync(filePath);
    }
    catch {
        return undefined;
    }
}
function isPathInside(basePath, candidatePath, pathModule) {
    const relativePath = pathModule.relative(basePath, candidatePath);
    return (relativePath === "" || (!relativePath.startsWith("..") && !pathModule.isAbsolute(relativePath)));
}
function assertPathInside(basePath, candidatePath, label, pathModule) {
    if (!isPathInside(basePath, candidatePath, pathModule)) {
        throw new Error(`PackageScanner: ${label} must stay within the GitHub workspace.`);
    }
}
function resolveWorkspaceScopedPath(basePath, inputPath, label, { existsSync = fs.existsSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
    if (pathModule.isAbsolute(inputPath)) {
        throw new Error(`PackageScanner: ${label} must be a relative path within the GitHub workspace.`);
    }
    const candidatePath = pathModule.resolve(basePath, inputPath);
    assertPathInside(basePath, candidatePath, label, pathModule);
    if (!existsSync(candidatePath)) {
        return candidatePath;
    }
    const realBasePath = tryRealpathSync(basePath, realpathSync) || basePath;
    const realCandidatePath = tryRealpathSync(candidatePath, realpathSync) || candidatePath;
    assertPathInside(realBasePath, realCandidatePath, label, pathModule);
    return realCandidatePath;
}
export function getTrimmedEnv(env, name) {
    return (env[name] || "").trim();
}
export function readFileIfExists(filePath, { existsSync = fs.existsSync, readFileSync = fs.readFileSync } = {}) {
    if (!existsSync(filePath)) {
        return undefined;
    }
    return readFileSync(filePath, "utf8");
}
export function resolveLockfileInput(dir, env, { existsSync = fs.existsSync, readFileSync = fs.readFileSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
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
    const absolutePath = resolveWorkspaceScopedPath(dir, relativePath, "lockfile path", {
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
export function resolvePackageJsonInput(dir, env, { existsSync = fs.existsSync, readFileSync = fs.readFileSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
    const packageJsonInput = getTrimmedEnv(env, "PACKAGE_SCANNER_PACKAGE_JSON") || "package.json";
    const absolutePath = resolveWorkspaceScopedPath(dir, packageJsonInput, "package-json path", {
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
    const absolutePath = resolveWorkspaceScopedPath(dir, input, "accepted-vulnerabilities path", {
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
/**
 * Reads the nearest project file, from the directory of the lockfile up to the workspace. Returns
 * undefined when there is none.
 */
export function resolveProjectFile(dir, workspace, env, { existsSync = fs.existsSync, readFileSync = fs.readFileSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
    // The working directory is a real path, so the workspace has to be one to compare them.
    const root = tryRealpathSync(workspace, realpathSync) || workspace;
    const lockfileInput = getTrimmedEnv(env, "PACKAGE_SCANNER_LOCKFILE");
    let current = pathModule.dirname(pathModule.resolve(dir, lockfileInput || PROJECT_FILE));
    while (isPathInside(root, current, pathModule)) {
        const relativePath = pathModule.join(pathModule.relative(root, current), PROJECT_FILE);
        const filePath = resolveWorkspaceScopedPath(root, relativePath, PROJECT_FILE, {
            existsSync,
            realpathSync,
            pathModule,
        });
        const content = readFileIfExists(filePath, { existsSync, readFileSync });
        if (content !== undefined) {
            return parseProjectFile(content);
        }
        if (current === pathModule.dirname(current)) {
            break;
        }
        current = pathModule.dirname(current);
    }
    return undefined;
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