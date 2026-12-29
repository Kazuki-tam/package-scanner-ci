import { type WordPressList } from "../domain/ecosystem.js";
import type { PathFsDeps } from "../support/fs-deps.js";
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
export declare function resolveWordPressInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, statSync, realpathSync, pathModule, }?: PathFsDeps): WordPressListFile[];
//# sourceMappingURL=wordpress-input.d.ts.map