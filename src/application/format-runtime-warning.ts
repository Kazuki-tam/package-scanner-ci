import { toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";

/** GitHub Actions warning command for outdated versions of Node.js and PHP. */
export function formatRuntimeWarning(outdatedRuntimes: string[]): string {
  return `::warning title=PackageScanner::${outdatedRuntimes.map(toSafeWorkflowCommandText).join("; ")}. This does not fail the step.`;
}
