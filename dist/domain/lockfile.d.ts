import type { PathFsDeps } from "../support/fs-deps.js";
import type { WordPressList } from "./ecosystem.js";
export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";
export declare function normalizePackageManager(value: string | undefined): PackageManager | undefined;
/**
 * Single source of truth: lockfile basename → manager, and auto-detect order
 * (first existing file in this order wins).
 */
export declare const LOCKFILE_CANDIDATES: ReadonlyArray<readonly [string, PackageManager]>;
/** Has a field of its own in the request, so that it can go along with a lockfile of npm. */
export declare const COMPOSER_LOCKFILE = "composer.lock";
/** People also write it by hand, and keep one for their docs or tools. */
export declare const REQUIREMENTS_FILE = "requirements.txt";
/**
 * The files of Python that are looked for, in this order. Like the one of Composer, they have a
 * field of their own in the request.
 */
export declare const PYTHON_LOCKFILES: readonly ["uv.lock", "poetry.lock", "requirements.txt"];
export declare function describePartialRequirements(fileName: string): string;
/** Makes each list, in the folder of the site. */
export declare const WORDPRESS_LIST_COMMANDS: Record<WordPressList, string>;
export type LockfileLanguage = "npm" | "composer" | "python";
/** Which language a lockfile is for. A name that nobody knows is left to the package manager. */
export declare function getLockfileLanguage(fileName: string): LockfileLanguage;
/**
 * Whether the file is the lockfile of an app, on its own or next to others. A requirements.txt can
 * be about anything, so it is none here.
 */
export declare function isLockfileName(fileName: string): boolean;
/** Alias for {@link LOCKFILE_CANDIDATES} (same array). */
export declare const LOCKFILE_DETECTION_ORDER: readonly (readonly [string, PackageManager])[];
export declare function inferManagerFromFilename(fileName: string): PackageManager | "";
export declare function detectLockfile(dir: string, { existsSync, pathModule }?: PathFsDeps): {
    relativePath: string;
    manager: PackageManager;
} | null;
//# sourceMappingURL=lockfile.d.ts.map