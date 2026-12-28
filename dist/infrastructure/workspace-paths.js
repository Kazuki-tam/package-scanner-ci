import fs from "node:fs";
import path from "node:path";
export function defaultRealpathSync(filePath) {
    return typeof fs.realpathSync.native === "function"
        ? fs.realpathSync.native(filePath)
        : fs.realpathSync(filePath);
}
export function tryRealpathSync(filePath, realpathSync) {
    try {
        return realpathSync(filePath);
    }
    catch {
        return undefined;
    }
}
export function isPathInside(basePath, candidatePath, pathModule) {
    const relativePath = pathModule.relative(basePath, candidatePath);
    return (relativePath === "" || (!relativePath.startsWith("..") && !pathModule.isAbsolute(relativePath)));
}
function assertPathInside(basePath, candidatePath, label, pathModule) {
    if (!isPathInside(basePath, candidatePath, pathModule)) {
        throw new Error(`PackageScanner: ${label} must stay within the GitHub workspace.`);
    }
}
export function resolveWorkspaceScopedPath(basePath, inputPath, label, { existsSync = fs.existsSync, realpathSync = defaultRealpathSync, pathModule = path, } = {}) {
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
//# sourceMappingURL=workspace-paths.js.map