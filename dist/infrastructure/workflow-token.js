import { getTrimmedEnv } from "./action-inputs.js";
const TOKEN_REQUEST_TIMEOUT_MS = 10_000;
/** Three parts of base64url, so a token can neither break a header nor a workflow command. */
const TOKEN = /^[\w-]+\.[\w-]+\.[\w-]+$/;
/**
 * Asks GitHub for a signed token that tells which repository and branch this run belongs to. It is
 * good for the given audience only. GitHub offers it to jobs with the permission `id-token: write`.
 */
export async function requestWorkflowToken(env, audience, fetchImpl) {
    const requestUrl = getTrimmedEnv(env, "ACTIONS_ID_TOKEN_REQUEST_URL");
    const requestToken = getTrimmedEnv(env, "ACTIONS_ID_TOKEN_REQUEST_TOKEN");
    if (!requestUrl || !requestToken) {
        throw new Error('The job needs the permission "id-token: write".');
    }
    let token;
    try {
        const url = new URL(requestUrl);
        url.searchParams.set("audience", audience);
        const response = await fetchImpl(url.href, {
            headers: { Accept: "application/json", Authorization: `Bearer ${requestToken}` },
            redirect: "error",
            signal: AbortSignal.timeout(TOKEN_REQUEST_TIMEOUT_MS),
        });
        token = response.ok ? (await response.json())?.value : null;
    }
    catch {
        // The cause is left out, because it can quote the address or the headers.
        token = null;
    }
    if (typeof token !== "string" || !TOKEN.test(token)) {
        throw new Error("GitHub gave no token for this run. Run the job again.");
    }
    return token;
}
//# sourceMappingURL=workflow-token.js.map