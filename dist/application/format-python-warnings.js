import { describePartialRequirements } from "../domain/lockfile.js";
import { toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";
/** For a requirements.txt that does not tell all that gets installed. */
export function formatPartialRequirementsWarning(fileName) {
    return `::warning title=PackageScanner::${toSafeWorkflowCommandText(describePartialRequirements(fileName))}`;
}
/** For a requirements.txt that nobody named and that the service cannot read. */
export function formatSkippedRequirementsWarning(fileName) {
    return `::warning title=PackageScanner::${toSafeWorkflowCommandText(fileName)} was not checked, because the service could not read it. It has to name packages itself, and not only other files. Set python-lock to the file that does.`;
}
//# sourceMappingURL=format-python-warnings.js.map