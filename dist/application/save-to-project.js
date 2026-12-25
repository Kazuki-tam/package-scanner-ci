import { PROJECT_FILE } from "../domain/project-file.js";
import { parseSaveOutcome } from "../domain/save-outcome.js";
import { DEFAULT_API_BASE_URL, getSaveUrl, postAnalyzeRequest, } from "../infrastructure/ci-api.js";
import { toSafeLogText, toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";
import { requestWorkflowToken } from "../infrastructure/workflow-token.js";
/** Runs for other events can hold changes that are not on the branch. The service refuses them. */
const SAVED_EVENTS = new Set(["push", "schedule", "workflow_dispatch"]);
/** Usual for a workflow that runs on every branch or is run again, so not worth a warning. */
const EXPECTED_REFUSALS = new Set(["BRANCH_NOT_LINKED", "NEWER_RUN_SAVED"]);
function formatNotSavedWarning(reason) {
    return `::warning title=PackageScanner::The scan was not saved to the project. ${toSafeWorkflowCommandText(reason)}`;
}
/**
 * Scans and saves in one request. Returns undefined when there is no result to use, and the scan
 * then has to be made without saving.
 */
export async function scanAndSave({ env, fetchImpl, body, project, timeoutMs, writeStdout, }) {
    const event = env.GITHUB_EVENT_NAME ?? "";
    if (!SAVED_EVENTS.has(event)) {
        writeStdout(`PackageScanner: runs for ${toSafeLogText(event) || "an unknown event"} are checked, but not saved to the project`);
        return undefined;
    }
    if (!project) {
        writeStdout(formatNotSavedWarning(`${PROJECT_FILE} next to the lockfile, or in a directory above, must name it as "project": "team-id/project-id". The page of the project shows the file. A download can lose the dot at the start of its name.`));
        return undefined;
    }
    const url = getSaveUrl();
    let token;
    try {
        token = await requestWorkflowToken(env, url, fetchImpl);
    }
    catch (error) {
        writeStdout(formatNotSavedWarning(error.message));
        return undefined;
    }
    // GitHub then hides it, should it ever get into the log.
    writeStdout(`::add-mask::${token}`);
    let reason;
    try {
        const response = await postAnalyzeRequest(fetchImpl, url, { ...body, project }, timeoutMs, token);
        if (response.ok) {
            return response;
        }
        reason = `The service answered with status ${response.status}.`;
    }
    catch (error) {
        reason = error.message;
    }
    writeStdout(formatNotSavedWarning(reason));
    return undefined;
}
/** Tells what became of the scan, and returns the address of a saved one. */
export function reportSaveOutcome(response, writeStdout) {
    const outcome = parseSaveOutcome(response, DEFAULT_API_BASE_URL);
    if (outcome?.status === "saved") {
        writeStdout(`PackageScanner: saved to the project: ${outcome.url}`);
        return outcome.url;
    }
    if (outcome && EXPECTED_REFUSALS.has(outcome.code)) {
        writeStdout(`::notice title=PackageScanner::The scan was not saved. ${toSafeWorkflowCommandText(outcome.message)}`);
        return undefined;
    }
    writeStdout(formatNotSavedWarning(outcome?.message ?? "The service did not tell whether it was saved."));
    return undefined;
}
//# sourceMappingURL=save-to-project.js.map