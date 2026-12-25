/**
 * Asks GitHub for a signed token that tells which repository and branch this run belongs to. It is
 * good for the given audience only. GitHub offers it to jobs with the permission `id-token: write`.
 */
export declare function requestWorkflowToken(env: NodeJS.ProcessEnv, audience: string, fetchImpl: typeof fetch): Promise<string>;
//# sourceMappingURL=workflow-token.d.ts.map