import fs from "node:fs";
import path from "node:path";

import { WORDPRESS_LISTS, type WordPressList } from "../domain/ecosystem.js";
import { WORDPRESS_LIST_COMMANDS } from "../domain/lockfile.js";
import type { PathFsDeps } from "../support/fs-deps.js";
import { getTrimmedEnv, readFileIfExists } from "./action-inputs.js";
import { defaultRealpathSync, resolveWorkspaceFilePath } from "./workspace-paths.js";

const INPUT_VARIABLES: Record<WordPressList, string> = {
  "wordpress-plugins": "PACKAGE_SCANNER_WORDPRESS_PLUGINS",
  "wordpress-themes": "PACKAGE_SCANNER_WORDPRESS_THEMES",
};

export interface WordPressListFile {
  list: WordPressList;
  content: string;
  /** The directory of the file. */
  directory: string;
}

/**
 * Reads the lists of plugins and themes that inputs name. They are never looked for, because
 * WP-CLI gives them no name of their own.
 */
export function resolveWordPressInput(
  dir: string,
  env: NodeJS.ProcessEnv,
  {
    existsSync = fs.existsSync,
    readFileSync = fs.readFileSync,
    statSync = fs.statSync,
    realpathSync = defaultRealpathSync,
    pathModule = path,
  }: PathFsDeps = {},
): WordPressListFile[] {
  const files = WORDPRESS_LISTS.flatMap((list) => {
    const input = getTrimmedEnv(env, INPUT_VARIABLES[list]);
    return input ? [{ list, absolutePath: pathModule.resolve(dir, input), input }] : [];
  });

  // The service cannot tell a theme from a plugin that it has no record of, so it would pass.
  if (files.length > 1 && files[0].absolutePath === files[1].absolutePath) {
    throw new Error(
      "PackageScanner: wordpress-plugins and wordpress-themes both name the same file. Each needs the list of its own command.",
    );
  }

  return files.map(({ list, input, absolutePath }) => {
    const filePath = resolveWorkspaceFilePath(dir, input, `${list} path`, {
      existsSync,
      realpathSync,
      pathModule,
    });
    const content = readFileIfExists(filePath, {
      existsSync,
      statSync,
      readFileSync: ((name: string) =>
        decodeText(readFileSync(name))) as unknown as typeof fs.readFileSync,
    });

    if (content === undefined) {
      throw new Error(`PackageScanner: ${list} file not found: ${absolutePath}`);
    }
    // What is left when WP-CLI fails.
    if (!content.trim()) {
      throw new Error(
        `PackageScanner: ${list} file is empty: ${absolutePath}. Check that "${WORDPRESS_LIST_COMMANDS[list]}" works.`,
      );
    }
    return { list, content, directory: pathModule.dirname(absolutePath) };
  });
}

/** PowerShell on Windows can write the output of a command in UTF-16. Its mark tells. */
function decodeText(bytes: Uint8Array): string {
  const isUtf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  return new TextDecoder(isUtf16 ? "utf-16le" : "utf-8").decode(bytes);
}
