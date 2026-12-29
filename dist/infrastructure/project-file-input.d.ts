import { type ProjectFile } from "../domain/project-file.js";
import type { PathFsDeps } from "../support/fs-deps.js";
export interface ResolvedProject extends ProjectFile {
    /** Why there is no project, when it is not that no file names one. */
    problem?: string;
}
/**
 * Reads the project files that hold for an app, from the directories of its lockfiles up to the
 * workspace. The nearest one names the project, and the private scopes of all of them count.
 */
export declare function resolveProjectFile(appDirectories: string[], workspace: string, { existsSync, readFileSync, readdirSync, realpathSync, pathModule, hasRequirements, }?: PathFsDeps & {
    /** The app has a requirements.txt, so another one can be that of an app like it. */
    hasRequirements?: boolean;
}): ResolvedProject;
//# sourceMappingURL=project-file-input.d.ts.map