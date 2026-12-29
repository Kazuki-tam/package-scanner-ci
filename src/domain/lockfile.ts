import fs from "node:fs";
import path from "node:path";

import type { PathFsDeps } from "../support/fs-deps.js";
import type { WordPressList } from "./ecosystem.js";

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

const PACKAGE_MANAGERS = [
  "npm",
  "pnpm",
  "yarn",
  "bun",
] as const satisfies readonly PackageManager[];

export function normalizePackageManager(value: string | undefined): PackageManager | undefined {
  const normalized = (value ?? "").trim().toLowerCase();

  if (!normalized) {
    return undefined;
  }

  if ((PACKAGE_MANAGERS as readonly string[]).includes(normalized)) {
    return normalized as PackageManager;
  }

  throw new Error(
    "PackageScanner: package-manager must be npm, pnpm, yarn, or bun. composer.lock, the files of Python and the lists of WordPress need none.",
  );
}

/**
 * Single source of truth: lockfile basename → manager, and auto-detect order
 * (first existing file in this order wins).
 */
export const LOCKFILE_CANDIDATES: ReadonlyArray<readonly [string, PackageManager]> = [
  ["package-lock.json", "npm"],
  ["pnpm-lock.yaml", "pnpm"],
  ["pnpm-lock.yml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
];

/** Has a field of its own in the request, so that it can go along with a lockfile of npm. */
export const COMPOSER_LOCKFILE = "composer.lock";

/** People also write it by hand, and keep one for their docs or tools. */
export const REQUIREMENTS_FILE = "requirements.txt";

/**
 * The files of Python that are looked for, in this order. Like the one of Composer, they have a
 * field of their own in the request.
 */
export const PYTHON_LOCKFILES = ["uv.lock", "poetry.lock", REQUIREMENTS_FILE] as const;

/** Also matches names such as `requirements-dev.txt` or `requirements.lock`. */
const PYTHON_LOCKFILE_NAME =
  /^(?:uv\.lock|poetry\.lock|(?:[^/\\]*[._-])?requirements[^/\\]*\.(?:txt|lock))$/i;

export function describePartialRequirements(fileName: string): string {
  return `${fileName} seems to name only the direct dependencies, so what they bring in was not checked. Commit a uv.lock or a poetry.lock, or a file made by "uv export" or pip-compile.`;
}

/** Makes each list, in the folder of the site. */
export const WORDPRESS_LIST_COMMANDS: Record<WordPressList, string> = {
  "wordpress-plugins": "wp plugin list --format=json",
  "wordpress-themes": "wp theme list --format=json",
};

export type LockfileLanguage = "npm" | "composer" | "python";

/** Which language a lockfile is for. A name that nobody knows is left to the package manager. */
export function getLockfileLanguage(fileName: string): LockfileLanguage {
  if (fileName.toLowerCase() === COMPOSER_LOCKFILE) {
    return "composer";
  }
  return PYTHON_LOCKFILE_NAME.test(fileName) ? "python" : "npm";
}

/**
 * Whether the file is the lockfile of an app, on its own or next to others. A requirements.txt can
 * be about anything, so it is none here.
 */
export function isLockfileName(fileName: string): boolean {
  return (
    fileName === COMPOSER_LOCKFILE ||
    fileName === "uv.lock" ||
    fileName === "poetry.lock" ||
    inferManagerFromFilename(fileName) !== ""
  );
}

/** Alias for {@link LOCKFILE_CANDIDATES} (same array). */
export const LOCKFILE_DETECTION_ORDER = LOCKFILE_CANDIDATES;

export function inferManagerFromFilename(fileName: string): PackageManager | "" {
  const lower = fileName.toLowerCase();
  for (const [name, manager] of LOCKFILE_CANDIDATES) {
    if (lower === name) {
      return manager;
    }
  }
  return "";
}

export function detectLockfile(
  dir: string,
  { existsSync = fs.existsSync, pathModule = path }: PathFsDeps = {},
): { relativePath: string; manager: PackageManager } | null {
  for (const [fileName, manager] of LOCKFILE_CANDIDATES) {
    if (existsSync(pathModule.join(dir, fileName))) {
      return { relativePath: fileName, manager };
    }
  }
  return null;
}
