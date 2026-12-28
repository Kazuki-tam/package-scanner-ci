import fs from "node:fs";
import path from "node:path";
import type { PathFsDeps } from "../support/fs-deps.js";
export declare function defaultRealpathSync(filePath: fs.PathLike): string;
export declare function tryRealpathSync(filePath: fs.PathLike, realpathSync: (filePath: fs.PathLike) => string): string | undefined;
export declare function isPathInside(basePath: string, candidatePath: string, pathModule: typeof path): boolean;
export declare function resolveWorkspaceScopedPath(basePath: string, inputPath: string, label: string, { existsSync, realpathSync, pathModule, }?: Pick<PathFsDeps, "existsSync" | "realpathSync" | "pathModule">): string;
/**
 * Resolves a file that is read and sent to the service. A link has to lead to a file of the same
 * name, and never into `.git`, so that a pull request cannot pass a secret of the runner off as a
 * lockfile.
 */
export declare function resolveWorkspaceFilePath(basePath: string, inputPath: string, label: string, deps?: Pick<PathFsDeps, "existsSync" | "realpathSync" | "pathModule">): string;
//# sourceMappingURL=workspace-paths.d.ts.map