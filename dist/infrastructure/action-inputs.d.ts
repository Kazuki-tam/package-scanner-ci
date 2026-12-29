import path from "node:path";
import { type LockfileLanguage } from "../domain/lockfile.js";
import type { PathFsDeps } from "../support/fs-deps.js";
export declare function getTrimmedEnv(env: NodeJS.ProcessEnv, name: string): string;
/** The service takes 4.5 MB for all files together, so a larger one can never be scanned. */
export declare const MAX_INPUT_FILE_BYTES: number;
export declare function readFileIfExists(filePath: string, { existsSync, readFileSync, statSync }?: PathFsDeps): string | undefined;
/**
 * The language of the file that `lockfile` names. With one of Composer or Python, the scan is only
 * about that file, and about others that an input names.
 */
export declare function getLockfileInputLanguage(env: NodeJS.ProcessEnv, pathModule: typeof path): LockfileLanguage;
export interface ResolveLockfileInputResult {
    content: string | undefined;
    /** Resolved manager (env override, auto-detect, or inferred from filename). */
    manager: string | undefined;
}
/** Reads the lockfile of npm, pnpm, Yarn, or Bun. */
export declare function resolveLockfileInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): ResolveLockfileInputResult;
export interface ComposerFiles {
    composerLockContent: string;
    /** From the .php-version next to the composer.lock. */
    phpVersionContent: string | undefined;
    /** The directory of the composer.lock. */
    directory: string;
}
/**
 * Reads the composer.lock that an input names, or else the one next to the lockfile of npm, so that
 * a project with both is checked as a whole. Returns undefined when there is none.
 */
export declare function resolveComposerInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): ComposerFiles | undefined;
/** Never looked for, because a Dockerfile can hold secrets. */
export declare function resolveDockerfileInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): string | undefined;
export declare function resolvePackageJsonInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): string | undefined;
/**
 * Reads the accepted list. Only the outer shape is checked here; the API
 * validates the entries. Returns undefined when the input is not set.
 */
export declare function resolveAcceptedVulnerabilitiesInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): unknown[] | undefined;
/** The directory of the lockfile of npm, or the one where it would be. */
export declare function resolveLockfileDirectory(dir: string, env: NodeJS.ProcessEnv, pathModule?: typeof path): string;
export declare function resolveWorkingDirectory(env: NodeJS.ProcessEnv, cwd: string, pathModule?: typeof path): string;
//# sourceMappingURL=action-inputs.d.ts.map