import { PROJECT_FILE } from "../domain/project-file.js";
import { parseSaveOutcome } from "../domain/save-outcome.js";
import { DEFAULT_API_BASE_URL, getSaveUrl, postAnalyzeRequest, } from "../infrastructure/ci-api.js";
import { toSafeLogText, toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";
import { requestWorkflowToken } from "../infrastructure/workflow-token.js";
/** Runs for other events can hold changes that are not on the branch. The service refuses them. */
const SAVED_EVENTS = new Set(["push", "schedule", "workflow_dispatch"]);
function formatNotSavedWarning(reason) {
    return `::warning title=PackageScanner::The scan was not saved to the project. ${toSafeWorkflowCommandText(reason)}`;
}
/**
 * Scans and saves in one request. Returns undefined when there is no result to use, and the scan
 * then has to be made without saving. Only a scan that got no answer in time fails, like any other.
 */
export async function scanAndSave({ env, fetchImpl, body, project, timeoutMs, writeStdout, }) {
    const event = env.GITHUB_EVENT_NAME ?? "";
    if (!SAVED_EVENTS.has(event)) {
        writeStdout(`PackageScanner: runs for ${toSafeLogText(event) || "an unknown event"} are checked, but not saved to the project`);
        return undefined;
    }
    if (!project) {
        writeStdout(formatNotSavedWarning(`${PROJECT_FILE} next to the lockfile, or in a directory above, must name it as "project": "team-id/project-id". The page of the project shows the file.`));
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
    const response = await postAnalyzeRequest(fetchImpl, url, { ...body, project }, timeoutMs, token);
    if (!response.ok) {
        writeStdout(formatNotSavedWarning(`The service answered with status ${response.status}.`));
        return undefined;
    }
    return response;
}
/** Tells what became of the scan, and returns the address of a saved one. */
export function reportSaveOutcome(response, writeStdout) {
    const outcome = parseSaveOutcome(response, DEFAULT_API_BASE_URL);
    if (outcome?.status === "saved") {
        writeStdout(`PackageScanner: saved to the project: ${outcome.url}`);
        return outcome.url;
    }
    if (outcome?.code === "BRANCH_NOT_LINKED") {
        // Usual for a workflow that runs on every branch, so it is not worth a warning.
        writeStdout(`::notice title=PackageScanner::The scan was not saved. ${toSafeWorkflowCommandText(outcome.message)}`);
        return undefined;
    }
    writeStdout(formatNotSavedWarning(outcome?.message ?? "The service did not tell whether it was saved."));
    return undefined;
}
//# sourceMappingURL=save-to-project.js.map