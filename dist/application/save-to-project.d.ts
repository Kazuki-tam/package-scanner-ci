import { type AnalyzeResponse } from "../infrastructure/ci-api.js";
export interface SaveScanOptions {
    env: NodeJS.ProcessEnv;
    fetchImpl: typeof fetch;
    body: Record<string, unknown>;
    project: string | undefined;
    timeoutMs?: number;
    writeStdout: (message: string) => void;
}
/**
 * Scans and saves in one request. Returns undefined when there is no result to use, and the scan
 * then has to be made without saving. Only a scan that got no answer in time fails, like any other.
 */
export declare function scanAndSave({ env, fetchImpl, body, project, timeoutMs, writeStdout, }: SaveScanOptions): Promise<AnalyzeResponse | undefined>;
/** Tells what became of the scan, and returns the address of a saved one. */
export declare function reportSaveOutcome(response: unknown, writeStdout: (message: string) => void): string | undefined;
//# sourceMappingURL=save-to-project.d.ts.map