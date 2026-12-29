import { type Finding, type Handling, type PackageLabel } from "../domain/finding.js";
import type { VulnerabilitySeverityThreshold } from "../domain/vulnerability.js";
export interface FormatFindingsOptions {
    findings: Finding[];
    handling: Handling[];
    threshold: VulnerabilitySeverityThreshold;
    failOnMalware: boolean;
}
/**
 * The lines about what fails the step, so that whoever reads the log, a person or an agent, knows
 * which packages it is about and what to do. Each kind of finding starts with an annotation.
 */
export declare function formatFindings({ findings, handling, threshold, failOnMalware, }: FormatFindingsOptions): string[];
/** The packages that fail the step because nobody could tell whether they are vulnerable. */
export declare function formatUncheckedPackages(packages: PackageLabel[]): string[];
//# sourceMappingURL=format-findings.d.ts.map