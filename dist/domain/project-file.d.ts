/** The file that names the PackageScanner project, next to the lockfile or in a directory above. */
export declare const PROJECT_FILE = ".package-scanner.json";
export interface ProjectFile {
    /** `team-id/project-id`. Undefined when the file names none that could exist. */
    project: string | undefined;
    /** Scopes of private packages, whose names the service sends to no one else. */
    privateScopes: string[];
}
/**
 * Throws when the file does not tell which packages are private: a scan without them would send
 * the very names that they are meant to hold back.
 */
export declare function parseProjectFile(content: string): ProjectFile;
//# sourceMappingURL=project-file.d.ts.map