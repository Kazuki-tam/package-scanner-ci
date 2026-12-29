import fs from "node:fs";
import path from "node:path";

import { isLockfileName, REQUIREMENTS_FILE } from "../domain/lockfile.js";
import { parseProjectFile, PROJECT_FILE, type ProjectFile } from "../domain/project-file.js";
import type { FsReadDeps, PathFsDeps } from "../support/fs-deps.js";
import { readFileIfExists } from "./action-inputs.js";
import {
  defaultRealpathSync,
  isPathInside,
  resolveWorkspaceFilePath,
  tryRealpathSync,
} from "./workspace-paths.js";

export interface ResolvedProject extends ProjectFile {
  /** Why there is no project, when it is not that no file names one. */
  problem?: string;
}

/**
 * Reads the project files that hold for an app, from the directories of its lockfiles up to the
 * workspace. The nearest one names the project, and the private scopes of all of them count.
 */
export function resolveProjectFile(
  appDirectories: string[],
  workspace: string,
  {
    existsSync = fs.existsSync,
    readFileSync = fs.readFileSync,
    readdirSync = fs.readdirSync,
    realpathSync = defaultRealpathSync,
    pathModule = path,
    hasRequirements = false,
  }: PathFsDeps & {
    /** The app has a requirements.txt, so another one can be that of an app like it. */
    hasRequirements?: boolean;
  } = {},
): ResolvedProject {
  // The working directory is a real path, so the workspace has to be one to compare them.
  const root = tryRealpathSync(workspace, realpathSync) || workspace;
  const read = (directory: string): ProjectFile | undefined => {
    const relativePath = pathModule.join(pathModule.relative(root, directory), PROJECT_FILE);
    const filePath = resolveWorkspaceFilePath(root, relativePath, PROJECT_FILE, {
      existsSync,
      realpathSync,
      pathModule,
    });
    const content = readFileIfExists(filePath, { existsSync, readFileSync });
    return content === undefined ? undefined : parseProjectFile(content);
  };

  const fileChains = [...new Set(appDirectories)].map((appDirectory) =>
    listDirectoriesUpTo(root, appDirectory, pathModule).flatMap((directory) => {
      const file = read(directory);
      return file ? [{ directory, ...file }] : [];
    }),
  );
  const scopes = [...new Set(fileChains.flat().flatMap(({ privateScopes }) => privateScopes))];
  const nearest = fileChains.flatMap((files) => files.slice(0, 1));
  const projects = new Set(nearest.map(({ project }) => project));

  if (projects.size > 1) {
    return {
      project: undefined,
      privateScopes: scopes,
      problem: `The ${PROJECT_FILE} files for the lockfiles do not name the same project.`,
    };
  }

  for (const { directory } of nearest) {
    // A file next to a lockfile is about that app. One above can be meant for any app below it.
    const other = appDirectories.includes(directory)
      ? undefined
      : findOtherLockfile(
          directory,
          appDirectories,
          (name) => isLockfileName(name) || (hasRequirements && name === REQUIREMENTS_FILE),
          readdirSync,
          pathModule,
        );

    if (other) {
      return {
        project: undefined,
        privateScopes: scopes,
        problem: `${pathModule.join(pathModule.relative(root, directory), PROJECT_FILE)} does not tell which app it is for, because there is another one with ${pathModule.relative(root, other)}. Put a ${PROJECT_FILE} next to the lockfile of each app.`,
      };
    }
  }

  return { project: [...projects][0], privateScopes: scopes };
}

/** From the directory itself up to the root. Empty when it is not inside of the root. */
function listDirectoriesUpTo(root: string, directory: string, pathModule: typeof path): string[] {
  const directories: string[] = [];

  for (
    let current = directory;
    isPathInside(root, current, pathModule);
    current = pathModule.dirname(current)
  ) {
    directories.push(current);
    if (current === pathModule.dirname(current)) {
      break;
    }
  }
  return directories;
}

/** Hold the lockfiles of packages, which are no apps of the repository. */
const SKIPPED_DIRECTORIES = new Set([
  ".git",
  ".venv",
  "node_modules",
  "site-packages",
  "vendor",
  "venv",
]);

/** Finds a lockfile in the directory or below it that is not one of the app. */
function findOtherLockfile(
  directory: string,
  appDirectories: string[],
  isLockfile: (fileName: string) => boolean,
  readdirSync: NonNullable<FsReadDeps["readdirSync"]>,
  pathModule: typeof path,
): string | undefined {
  const pending = [directory];

  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    let entries: fs.Dirent[];

    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (entry.isDirectory() && !SKIPPED_DIRECTORIES.has(entry.name)) {
        pending.push(pathModule.join(current, entry.name));
      } else if (entry.isFile() && isLockfile(entry.name) && !appDirectories.includes(current)) {
        return pathModule.join(current, entry.name);
      }
    }
  }
  return undefined;
}
