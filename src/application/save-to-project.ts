import { PROJECT_FILE } from "../domain/project-file.js";
import { parseSaveOutcome, type SaveOutcome } from "../domain/save-outcome.js";
import { parseCiAnalyzeSuccessResponse } from "../infrastructure/action-outputs.js";
import {
  type AnalyzeResponse,
  DEFAULT_API_BASE_URL,
  getSaveUrl,
  parseJsonResponseText,
  postAnalyzeRequest,
} from "../infrastructure/ci-api.js";
import { toSafeLogText, toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";
import { requestWorkflowToken } from "../infrastructure/workflow-token.js";

/** Runs for other events can hold changes that are not on the branch. The service refuses them. */
const SAVED_EVENTS = new Set(["push", "schedule", "workflow_dispatch"]);

/** Usual for a workflow that runs on every branch or is run again, so not worth a warning. */
const EXPECTED_REFUSALS = new Set(["BRANCH_NOT_LINKED", "NEWER_RUN_SAVED"]);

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

/** The service can still save a scan after its answer got lost, and then nobody knows. */
function formatNotSavedWarning(reason: string, { isCertain = true } = {}): string {
  return `::warning title=PackageScanner::The scan ${isCertain ? "was not" : "may not have been"} saved to the project. ${toSafeWorkflowCommandText(reason)}`;
}

/**
 * Scans and saves in one request. Returns undefined when there is no result to use, and the scan
 * then has to be made without saving.
 */
export async function scanAndSave({
  env,
  fetchImpl,
  body,
  project,
  projectProblem,
  timeoutMs,
  isFinalRefusal,
  writeStdout,
}: SaveScanOptions): Promise<AnalyzeResponse | undefined> {
  const event = env.GITHUB_EVENT_NAME ?? "";

  if (!SAVED_EVENTS.has(event)) {
    writeStdout(
      `PackageScanner: runs for ${toSafeLogText(event) || "an unknown event"} are checked, but not saved to the project`,
    );
    return undefined;
  }

  if (!project) {
    writeStdout(
      formatNotSavedWarning(
        projectProblem ??
          `${PROJECT_FILE} next to the lockfile, or in a directory above, must name it as "project": "team-id/project-id". The page of the project shows the file. A download can lose the dot at the start of its name.`,
      ),
    );
    return undefined;
  }

  const url = getSaveUrl();
  let token: string;

  try {
    token = await requestWorkflowToken(env, url, fetchImpl);
  } catch (error) {
    writeStdout(formatNotSavedWarning((error as Error).message));
    return undefined;
  }
  // GitHub then hides it, should it ever get into the log.
  writeStdout(`::add-mask::${token}`);

  let reason: string;

  try {
    const response = await postAnalyzeRequest(
      fetchImpl,
      url,
      { ...body, project },
      timeoutMs,
      token,
    );
    if (response.ok) {
      // Throws when it holds no result, so that the scan is made without saving.
      parseCiAnalyzeSuccessResponse(parseJsonResponseText(response.text));
      return response;
    }
    if (isFinalRefusal?.(response)) {
      return response;
    }
    reason = `The service answered with status ${response.status}.`;
  } catch (error) {
    reason = (error as Error).message;
  }

  writeStdout(formatNotSavedWarning(reason, { isCertain: false }));
  return undefined;
}

/** Tells what became of the scan, and returns the address of a saved one. */
export function reportSaveOutcome(
  response: unknown,
  writeStdout: (message: string) => void,
): string | undefined {
  const outcome: SaveOutcome | undefined = parseSaveOutcome(response, DEFAULT_API_BASE_URL);

  if (outcome?.status === "saved") {
    writeStdout(`PackageScanner: saved to the project: ${outcome.url}`);
    return outcome.url;
  }
  if (outcome && EXPECTED_REFUSALS.has(outcome.code)) {
    writeStdout(
      `::notice title=PackageScanner::The scan was not saved. ${toSafeWorkflowCommandText(outcome.message)}`,
    );
    return undefined;
  }

  writeStdout(
    formatNotSavedWarning(outcome?.message ?? "The service did not tell whether it was saved.", {
      isCertain: outcome !== undefined && outcome.code !== "SAVE_UNAVAILABLE",
    }),
  );
  return undefined;
}
