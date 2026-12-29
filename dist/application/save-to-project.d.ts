import { type AnalyzeResponse } from "../infrastructure/ci-api.js";
export interface SaveScanOptions {
    env: NodeJS.ProcessEnv;
    fetchImpl: typeof fetch;
    body: Record<string, unknown>;
    project: string | undefined;
    /** Why there is no project, when it is not that no file names one. */
    projectProblem?: string;
    timeoutMs?: number;
    /** An answer that a scan without saving would get as well. */
    isFinalRefusal?: (response: AnalyzeResponse) => boolean;
    writeStdout: (message: string) => void;
}
/**
 * Scans and saves in one request. Returns undefined when there is no result to use, and the scan
 * then has to be made without saving.
 */
export declare function scanAndSave({ env, fetchImpl, body, project, projectProblem, timeoutMs, isFinalRefusal, writeStdout, }: SaveScanOptions): Promise<AnalyzeResponse | undefined>;
/** Tells what became of the scan, and returns the address of a saved one. */
export declare function reportSaveOutcome(response: unknown, writeStdout: (message: string) => void): string | undefined;
//# sourceMappingURL=save-to-project.d.ts.map