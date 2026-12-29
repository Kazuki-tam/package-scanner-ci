import fs from "node:fs";
import { type UnusedAcceptance } from "../domain/accepted-vulnerability.js";
import { type EcosystemCounts } from "../domain/ecosystem.js";
import { type Finding, type PackageLabel } from "../domain/finding.js";
import { type PrivatePackage } from "../domain/private-package.js";
import { type VulnerabilitySeverityCounts, type VulnerabilitySeverityThreshold } from "../domain/vulnerability.js";
export type { UnusedAcceptance } from "../domain/accepted-vulnerability.js";
export { countVulnerabilitiesAtOrAboveSeverity, countVulnerabilitiesBySeverity, getVulnerabilitySeverity, listVulnerabilitiesAtOrAboveSeverity, normalizeVulnerabilitySeverityThreshold, VULNERABILITY_SEVERITY_ORDER, } from "../domain/vulnerability.js";
export type { VulnerabilitySeverity, VulnerabilitySeverityCounts, VulnerabilitySeverityThreshold, } from "../domain/vulnerability.js";
export declare function writeGitHubOutputs(outputPath: string | undefined, { analysisId, malwareCount, vulnerabilityCount, vulnerabilitySeverityCounts, vulnerabilityUncheckedCount, vulnerabilityAcceptedCount, scanUrl, }: {
    analysisId: string;
    malwareCount: number;
    vulnerabilityCount: number;
    vulnerabilitySeverityCounts: VulnerabilitySeverityCounts;
    vulnerabilityUncheckedCount: number;
    vulnerabilityAcceptedCount: number;
    /** Only for a scan that was saved to a project. */
    scanUrl?: string;
}, { appendFileSync }?: {
    appendFileSync?: typeof fs.appendFileSync;
}): void;
export interface CiAnalyzeSuccessResponse {
    analysisId?: string;
    malware?: unknown[];
    /** Accepted findings stay in the list and carry `accepted: { reason, expires }`. */
    vulnerabilities?: unknown[];
    /** Private packages carry `isPrivate: true`. */
    packages?: unknown[];
    /** Accepted entries that had no effect. Omitted when there is nothing to report. */
    unusedAcceptances?: unknown[];
    /** What the scan covers: `npm`, `composer`, `pypi`, `wordpress-plugins` and `wordpress-themes`. */
    ecosystems?: unknown[];
    /** Set when a requirements.txt seems to name only the direct dependencies. */
    isPartialRequirements?: boolean;
    /** `actions` tell the next step for each package, and `handling` how to act on a kind of finding. */
    assessment?: unknown;
    /** The declared versions of Node.js, PHP and Python. Omitted when no file declares one. */
    runtime?: unknown[];
    summary?: {
        total?: number;
        vulnerabilityCount?: number;
        /** Packages the vulnerability database gave no answer for. Omitted when all were checked. */
        vulnerabilityUncheckedCount?: number;
    };
}
export interface ParsedCiAnalyzeResult {
    analysisId: string;
    malware: unknown[];
    malwareCount: number;
    vulnerabilities: unknown[];
    vulnerabilityCount: number;
    vulnerabilitySeverityCounts: VulnerabilitySeverityCounts;
    vulnerabilityUncheckedCount: number;
    /** The part of the unchecked packages that the vulnerability database gave no answer for. */
    vulnerabilityUnansweredCount: number;
    /** The others, which count as private, so that nobody was asked. */
    privatePackages: PrivatePackage[];
    /** Packages without an answer about vulnerabilities, private ones included. */
    uncheckedPackages: PackageLabel[];
    /** Accepted findings. They are also part of `vulnerabilityCount` and the severity counts. */
    vulnerabilityAcceptedCount: number;
    unusedAcceptances: UnusedAcceptance[];
    totalPackages: number | null;
    /** Only for a scan that covers another registry than npm. */
    ecosystemCounts: EcosystemCounts[] | undefined;
    /** What the service read, such as `composer`. */
    ecosystems: unknown[];
    /** The file of Python seems to name only the direct dependencies. */
    isPartialRequirements: boolean;
    /** The verdict of the service, with the next steps. */
    assessment: unknown;
    /** Versions of Node.js, PHP and Python that need an update, described for people. */
    outdatedRuntimes: string[];
}
export declare function writeGitHubStepSummary(summaryPath: string | undefined, { analysisId, malwareCount, vulnerabilityCount, vulnerabilitySeverityCounts, vulnerabilityUncheckedCount, vulnerabilityUnansweredCount, privatePackages, vulnerabilityAcceptedCount, unusedAcceptances, totalPackages, ecosystemCounts, outdatedRuntimes, partialFileName, findings, failOnMalware, failOnUnchecked, vulnerabilityThreshold, scanUrl, }: {
    analysisId: string;
    malwareCount: number;
    vulnerabilityCount: number;
    vulnerabilitySeverityCounts: VulnerabilitySeverityCounts;
    vulnerabilityUncheckedCount: number;
    vulnerabilityUnansweredCount: number;
    privatePackages: PrivatePackage[];
    vulnerabilityAcceptedCount: number;
    unusedAcceptances: UnusedAcceptance[];
    totalPackages: number | null;
    ecosystemCounts?: EcosystemCounts[];
    outdatedRuntimes?: string[];
    /** A file of Python that seems to name only the direct dependencies. */
    partialFileName?: string;
    /** The malware, and the vulnerabilities that fail the step. */
    findings?: Finding[];
    failOnMalware: boolean;
    failOnUnchecked: boolean;
    vulnerabilityThreshold: VulnerabilitySeverityThreshold;
    scanUrl?: string;
}, { appendFileSync }?: {
    appendFileSync?: typeof fs.appendFileSync;
}): void;
export declare function parseCiAnalyzeSuccessResponse(result: unknown): ParsedCiAnalyzeResult;
//# sourceMappingURL=action-outputs.d.ts.map