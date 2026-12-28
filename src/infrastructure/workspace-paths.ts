import fs from "node:fs";
import path from "node:path";

import type { PathFsDeps } from "../support/fs-deps.js";

export function defaultRealpathSync(filePath: fs.PathLike): string {
  return typeof fs.realpathSync.native === "function"
    ? fs.realpathSync.native(filePath)
    : fs.realpathSync(filePath);
}

export function tryRealpathSync(
  filePath: fs.PathLike,
  realpathSync: (filePath: fs.PathLike) => string,
): string | undefined {
  try {
    return realpathSync(filePath);
  } catch {
    return undefined;
  }
}

export function isPathInside(
  basePath: string,
  candidatePath: string,
  pathModule: typeof path,
): boolean {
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

export function resolveWorkspaceScopedPath(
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
