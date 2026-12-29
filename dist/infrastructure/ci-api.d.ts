export declare const DEFAULT_API_BASE_URL = "https://www.package-scanner.dev";
export declare const ANALYZE_REQUEST_TIMEOUT_MS = 120000;
export interface CreateRequestBodyInput {
    lockfileContent?: string;
    manager?: string;
    packageJsonContent?: string;
    composerLockContent?: string;
    phpVersionContent?: string;
    pythonLockContent?: string;
    pythonVersionContent?: string;
    wordpressPluginsContent?: string;
    wordpressThemesContent?: string;
    dockerfileContent?: string;
    enableMetadataCheck?: boolean;
    acceptedVulnerabilities?: unknown[];
    privateScopes?: string[];
}
export declare function createRequestBody({ lockfileContent, manager, packageJsonContent, composerLockContent, phpVersionContent, pythonLockContent, pythonVersionContent, wordpressPluginsContent, wordpressThemesContent, dockerfileContent, enableMetadataCheck, acceptedVulnerabilities, privateScopes, }: CreateRequestBodyInput): Record<string, unknown>;
export declare function getApiUrl(env: NodeJS.ProcessEnv): string;
/** Scans like the address above, and saves the result. It is also the audience of the token. */
export declare function getSaveUrl(): string;
export interface AnalyzeResponse {
    ok: boolean;
    status: number;
    text: string;
}
/** The timeout covers both the response headers and the full response body. */
export declare function postAnalyzeRequest(fetchImpl: typeof fetch, url: string, body: unknown, timeoutMs?: number, token?: string): Promise<AnalyzeResponse>;
export declare function parseJsonResponseText(text: string): unknown;
/** Whether the service could not read the file of Python, and nothing else was wrong before. */
export declare function isPythonFileRefused({ status, text }: AnalyzeResponse): boolean;
export declare function createRequestFailedMessage(status: number, responseText: string): string;
//# sourceMappingURL=ci-api.d.ts.map