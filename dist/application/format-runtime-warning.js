import { toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";
/** GitHub Actions warning command for outdated versions of Node.js, PHP and Python. */
export function formatRuntimeWarning(outdatedRuntimes) {
    return `::warning title=PackageScanner::${outdatedRuntimes.map(toSafeWorkflowCommandText).join("; ")}. This does not fail the step.`;
}
//# sourceMappingURL=format-runtime-warning.js.map