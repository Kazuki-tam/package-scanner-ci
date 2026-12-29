import type { PathFsDeps } from "../support/fs-deps.js";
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
export declare function resolvePythonInput(dir: string, env: NodeJS.ProcessEnv, { existsSync, readFileSync, realpathSync, pathModule, }?: PathFsDeps): PythonFiles | undefined;
/**
 * Takes user names, passwords and queries out of addresses, such as that of a private index in a
 * requirements.txt. The service needs neither of them.
 */
export declare function removeCredentials(content: string): string;
//# sourceMappingURL=python-input.d.ts.map