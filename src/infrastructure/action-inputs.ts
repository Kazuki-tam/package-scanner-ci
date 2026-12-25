import fs from "node:fs";
import path from "node:path";

import {
  detectLockfile,
  inferManagerFromFilename,
  normalizePackageManager,
} from "../domain/lockfile.js";
import { parseProjectFile, PROJECT_FILE, type ProjectFile } from "../domain/project-file.js";
import type { PathFsDeps } from "../support/fs-deps.js";

function defaultRealpathSync(filePath: fs.PathLike): string {
  return typeof fs.realpathSync.native === "function"
    ? fs.realpathSync.native(filePath)
    : fs.realpathSync(filePath);
}

function tryRealpathSync(
  filePath: fs.PathLike,
  realpathSync: (filePath: fs.PathLike) => string,
): string | undefined {
  try {
    return realpathSync(filePath);
  } catch {
    return undefined;
  }
}

function isPathInside(basePath: string, candidatePath: string, pathModule: typeof path): boolean {
  const relativePath = pathModule.relative(basePath, candidatePath);
  return (
    relativePath === "" || (!relativePath.startsWith("..") && !pathModule.isAbsolute(relativePath))
  );
}

function assertPathInside(
  basePath: string,
  candidatePath: string,
  label: string,
  pathModule: typeof path,
): void {
  if (!isPathInside(basePath, candidatePath, pathModule)) {
    throw new Error(`PackageScanner: ${label} must stay within the GitHub workspace.`);
  }
}

function resolveWorkspaceScopedPath(
  basePath: string,
  inputPath: string,
  label: string,
  {
    existsSync = fs.existsSync,
    realpathSync = defaultRealpathSync,
    pathModule = path,
  }: Pick<PathFsDeps, "existsSync" | "realpathSync" | "pathModule"> = {},
): string {
  if (pathModule.isAbsolute(inputPath)) {
    throw new Error(
      `PackageScanner: ${label} must be a relative path within the GitHub workspace.`,
    );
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

export function getTrimmedEnv(env: NodeJS.ProcessEnv, name: string): string {
  return (env[name] || "").trim();
}

export function readFileIfExists(
  filePath: string,
  { existsSync = fs.existsSync, readFileSync = fs.readFileSync }: PathFsDeps = {},
): string | undefined {
  if (!existsSync(filePath)) {
    return undefined;
  }
  return readFileSync(filePath, "utf8");
}

export interface ResolveLockfileInputResult {
  content: string | undefined;
  /** Resolved manager (env override, auto-detect, or inferred from filename). */
  manager: string | undefined;
}

export function resolveLockfileInput(
  dir: string,
  env: NodeJS.ProcessEnv,
  {
    existsSync = fs.existsSync,
    readFileSync = fs.readFileSync,
    realpathSync = defaultRealpathSync,
    pathModule = path,
  }: PathFsDeps = {},
): ResolveLockfileInputResult {
  const lockfileInput = getTrimmedEnv(env, "PACKAGE_SCANNER_LOCKFILE");
  const managerInput = normalizePackageManager(
    getTrimmedEnv(env, "PACKAGE_SCANNER_PACKAGE_MANAGER"),
  );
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

export function resolvePackageJsonInput(
  dir: string,
  env: NodeJS.ProcessEnv,
  {
    existsSync = fs.existsSync,
    readFileSync = fs.readFileSync,
    realpathSync = defaultRealpathSync,
    pathModule = path,
  }: PathFsDeps = {},
): string | undefined {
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
export function resolveAcceptedVulnerabilitiesInput(
  dir: string,
  env: NodeJS.ProcessEnv,
  {
    existsSync = fs.existsSync,
    readFileSync = fs.readFileSync,
    realpathSync = defaultRealpathSync,
    pathModule = path,
  }: PathFsDeps = {},
): unknown[] | undefined {
  const input = getTrimmedEnv(env, "PACKAGE_SCANNER_ACCEPTED_VULNERABILITIES");

  if (!input) {
    return undefined;
  }

  const absolutePath = resolveWorkspaceScopedPath(dir, input, "accepted-vulnerabilities path", {
    existsSync,
    realpathSync,
    pathModule,
  });
  let content: string | undefined;

  try {
    content = readFileIfExists(absolutePath, { existsSync, readFileSync });
  } catch (error) {
    throw new Error(
      `PackageScanner: accepted-vulnerabilities file could not be read: ${absolutePath} (${toErrorDetail(error)})`,
      { cause: error },
    );
  }

  if (content === undefined) {
    throw new Error(`PackageScanner: accepted-vulnerabilities file not found: ${absolutePath}`);
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw new Error(
      `PackageScanner: accepted-vulnerabilities file is not valid JSON: ${absolutePath} (${toErrorDetail(error)})`,
      { cause: error },
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error(
      `PackageScanner: accepted-vulnerabilities file must contain a JSON array: ${absolutePath}`,
    );
  }

  return parsed;
}

/**
 * Reads the nearest project file, from the directory of the lockfile up to the workspace. Returns
 * undefined when there is none.
 */
export function resolveProjectFile(
  dir: string,
  workspace: string,
  env: NodeJS.ProcessEnv,
  {
    existsSync = fs.existsSync,
    readFileSync = fs.readFileSync,
    realpathSync = defaultRealpathSync,
    pathModule = path,
  }: PathFsDeps = {},
): ProjectFile | undefined {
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

function toErrorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function resolveWorkingDirectory(
  env: NodeJS.ProcessEnv,
  cwd: string,
  pathModule: typeof path = path,
): string {
  const workspace = env.GITHUB_WORKSPACE || cwd;
  const resolvedWorkspace = pathModule.resolve(workspace);
  return resolveWorkspaceScopedPath(
    resolvedWorkspace,
    env.PACKAGE_SCANNER_WORKING_DIRECTORY || ".",
    "working-directory",
    { pathModule },
  );
}
