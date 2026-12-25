import path from "node:path";
import { type ProjectFile } from "../domain/project-file.js";
import type { PathFsDeps } from "../support/fs-deps.js";
export declare function getTrimmedEnv(env: NodeJS.ProcessEnv, name: string): string;
export declare function readFileIfExists(filePath: string, { existsSync, readFileSync }?: PathFsDeps): string | undefined;
export interface ResolveLockfileInputResult {
    content: string | undefined;
    /** Resolved manager (env override, auto-detect, or inferred from filename). */
    manager: string | undefined;
}
export declare function resolveLockfileInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): ResolveLockfileInputResult;
export declare function resolvePackageJsonInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): string | undefined;
/**
 * Reads the accepted list. Only the outer shape is checked here; the API
 * validates the entries. Returns undefined when the input is not set.
 */
export declare function resolveAcceptedVulnerabilitiesInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): unknown[] | undefined;
/**
 * Reads the nearest project file, from the directory of the lockfile up to the workspace. Returns
 * undefined when there is none.
 */
export declare function resolveProjectFile(dir: string, workspace: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): ProjectFile | undefined;
export declare function resolveWorkingDirectory(env: NodeJS.ProcessEnv, cwd: string, pathModule?: typeof path): string;
//# sourceMappingURL=action-inputs.d.ts.map