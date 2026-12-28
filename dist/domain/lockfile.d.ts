import type { PathFsDeps } from "../support/fs-deps.js";
export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";
export declare function normalizePackageManager(value: string | undefined): PackageManager | undefined;
/**
 * Single source of truth: lockfile basename → manager, and auto-detect order
 * (first existing file in this order wins).
 */
export declare const LOCKFILE_CANDIDATES: ReadonlyArray<readonly [string, PackageManager]>;
/** Has a field of its own in the request, so that it can go along with a lockfile of npm. */
export declare const COMPOSER_LOCKFILE = "composer.lock";
/** Whether the file is the lockfile of an app, on its own or next to others. */
export declare function isLockfileName(fileName: string): boolean;
/** Alias for {@link LOCKFILE_CANDIDATES} (same array). */
export declare const LOCKFILE_DETECTION_ORDER: readonly (readonly [string, PackageManager])[];
export declare function inferManagerFromFilename(fileName: string): PackageManager | "";
export declare function detectLockfile(dir: string, { existsSync, pathModule }?: PathFsDeps): {
    relativePath: string;
    manager: PackageManager;
} | null;
//# sourceMappingURL=lockfile.d.ts.map