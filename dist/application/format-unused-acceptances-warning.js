import { describeUnusedAcceptance, } from "../domain/accepted-vulnerability.js";
import { toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";
const MAX_LISTED = 20;
/**
 * One GitHub Actions warning command for all unused entries, because GitHub
 * shows only a limited number of annotations per step.
 */
export function formatUnusedAcceptancesWarning(unusedAcceptances) {
    // Expired entries come first: they are the ones that can fail the step.
    const sorted = [
        ...unusedAcceptances.filter(({ status }) => status === "expired"),
        ...unusedAcceptances.filter(({ status }) => status !== "expired"),
    ];
    const listed = sorted
        .slice(0, MAX_LISTED)
        .map((entry) => toSafeWorkflowCommandText(describeUnusedAcceptance(entry)));
    const remaining = sorted.length - listed.length;
    if (remaining > 0) {
        listed.push(`and ${remaining} more`);
    }
    return `::warning title=PackageScanner::Some accepted-vulnerabilities entries had no effect: ${listed.join("; ")}.`;
}
//# sourceMappingURL=format-unused-acceptances-warning.js.map