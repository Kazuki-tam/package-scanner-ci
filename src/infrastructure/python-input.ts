import fs from "node:fs";
import path from "node:path";

import { PYTHON_LOCKFILES, REQUIREMENTS_FILE } from "../domain/lockfile.js";
import type { PathFsDeps } from "../support/fs-deps.js";
import { getLockfileInputLanguage, getTrimmedEnv, readFileIfExists } from "./action-inputs.js";
import { defaultRealpathSync, resolveWorkspaceFilePath } from "./workspace-paths.js";

export interface PythonFiles {
  pythonLockContent: string;
  /** From the .python-version next to the lockfile. */
  pythonVersionContent: string | undefined;
  /** The directory of the lockfile. */
  directory: string;
  fileName: string;
  /**
   * A requirements.txt that no input names. It can be about something else than the app, so it must
   * not fail the scan of other files when the service cannot read it.
   */
  isGuessed: boolean;
}

/**
 * Reads the file of Python that an input names, or else the one next to the lockfile of npm. Returns
 * undefined when there is none.
 */
export function resolvePythonInput(
  dir: string,
  env: NodeJS.ProcessEnv,
  {
    existsSync = fs.existsSync,
    readFileSync = fs.readFileSync,
    realpathSync = defaultRealpathSync,
    pathModule = path,
  }: PathFsDeps = {},
): PythonFiles | undefined {
  const pythonInput = getTrimmedEnv(env, "PACKAGE_SCANNER_PYTHON_LOCK");
  const lockfileInput = getTrimmedEnv(env, "PACKAGE_SCANNER_LOCKFILE");
  const lockfileLanguage = getLockfileInputLanguage(env, pathModule);
  const isLockfilePython = lockfileLanguage === "python";

  if (pythonInput && isLockfilePython) {
    throw new Error(
      "PackageScanner: lockfile and python-lock both name a file of Python. Set only one of them.",
    );
  }
  if (!pythonInput && lockfileLanguage === "composer") {
    return undefined;
  }

  const namedPath = pythonInput || (isLockfilePython ? lockfileInput : "");
  const label = isLockfilePython ? "lockfile path" : "python-lock path";
  const read = (filePath: string) =>
    readFileIfExists(
      resolveWorkspaceFilePath(dir, filePath, label, { existsSync, realpathSync, pathModule }),
      { existsSync, readFileSync },
    );
  const candidates = namedPath
    ? [namedPath]
    : PYTHON_LOCKFILES.map((name) => pathModule.join(pathModule.dirname(lockfileInput), name));

  for (const relativePath of candidates) {
    const content = read(relativePath);

    if (content === undefined) {
      continue;
    }

    const absolutePath = pathModule.resolve(dir, relativePath);
    const fileName = pathModule.basename(relativePath);
    const isGuessed = !namedPath && fileName === REQUIREMENTS_FILE;

    // Without a line that says something, one that nobody named is no reason to fail.
    if (isGuessed && !hasRequirementLine(content)) {
      return undefined;
    }
    if (!content.trim()) {
      throw new Error(`PackageScanner: ${fileName} is empty: ${absolutePath}`);
    }

    const pythonVersion = read(
      pathModule.join(pathModule.dirname(relativePath), ".python-version"),
    );

    return {
      pythonLockContent: removeCredentials(content),
      // The service refuses a request with an empty file.
      pythonVersionContent: pythonVersion?.trim() ? pythonVersion : undefined,
      directory: pathModule.dirname(absolutePath),
      fileName,
      isGuessed,
    };
  }

  if (namedPath) {
    throw new Error(
      `PackageScanner: file of Python not found: ${pathModule.resolve(dir, namedPath)}`,
    );
  }
  return undefined;
}

/**
 * Whether a line holds more than white space and a comment. Each line is looked at once: a pattern
 * that looks for such a line in the whole text takes hours for a file of carriage returns alone,
 * and a pull request can hold one.
 */
function hasRequirementLine(content: string): boolean {
  return content.split(/[\n\r\u2028\u2029]/).some((line) => {
    const text = line.trimStart();
    return text !== "" && !text.startsWith("#");
  });
}

/**
 * Takes user names, passwords and queries out of addresses, such as that of a private index in a
 * requirements.txt. The service needs none of them.
 */
export function removeCredentials(content: string): string {
  // First on their own, because a password can hold the characters that end an address below.
  const withoutUsers = content.replace(/:\/\/[^\s/"]*@/g, "://");

  return withoutUsers.replace(/[^\s"']+/g, (word) => {
    if (!word.includes("://")) {
      return word;
    }
    const [address, ...fragment] = word.split("#");
    const [location] = address.split("?");
    return [location, ...fragment].join("#");
  });
}
