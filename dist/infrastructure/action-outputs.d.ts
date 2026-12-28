import fs from "node:fs";
import { type UnusedAcceptance } from "../domain/accepted-vulnerability.js";
import { type EcosystemCounts } from "../domain/ecosystem.js";
import { type VulnerabilitySeverityCounts, type VulnerabilitySeverityThreshold } from "../domain/vulnerability.js";
export type { UnusedAcceptance } from "../domain/accepted-vulnerability.js";
export { countVulnerabilitiesAtOrAboveSeverity, countVulnerabilitiesBySeverity, getVulnerabilitySeverity, normalizeVulnerabilitySeverityThreshold, VULNERABILITY_SEVERITY_ORDER, } from "../domain/vulnerability.js";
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
    /** What the scan covers: `npm`, `composer`, or both. */
    ecosystems?: unknown[];
    /** The declared versions of Node.js and PHP. Omitted when no file declares one. */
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
    /** The names of the others, which count as private, so that nobody was asked. */
    privatePackageNames: string[];
    /** Accepted findings. They are also part of `vulnerabilityCount` and the severity counts. */
    vulnerabilityAcceptedCount: number;
    unusedAcceptances: UnusedAcceptance[];
    totalPackages: number | null;
    /** Only for a scan that covers Composer. */
    ecosystemCounts: EcosystemCounts[] | undefined;
    /** Versions of Node.js and PHP that need an update, described for people. */
    outdatedRuntimes: string[];
}
export declare function writeGitHubStepSummary(summaryPath: string | undefined, { analysisId, malwareCount, vulnerabilityCount, vulnerabilitySeverityCounts, vulnerabilityUncheckedCount, vulnerabilityUnansweredCount, privatePackageCount, vulnerabilityAcceptedCount, unusedAcceptances, totalPackages, ecosystemCounts, outdatedRuntimes, failOnMalware, failOnUnchecked, vulnerabilityThreshold, scanUrl, }: {
    analysisId: string;
    malwareCount: number;
    vulnerabilityCount: number;
    vulnerabilitySeverityCounts: VulnerabilitySeverityCounts;
    vulnerabilityUncheckedCount: number;
    vulnerabilityUnansweredCount: number;
    privatePackageCount: number;
    vulnerabilityAcceptedCount: number;
    unusedAcceptances: UnusedAcceptance[];
    totalPackages: number | null;
    ecosystemCounts?: EcosystemCounts[];
    outdatedRuntimes?: string[];
    failOnMalware: boolean;
    failOnUnchecked: boolean;
    vulnerabilityThreshold: VulnerabilitySeverityThreshold;
    scanUrl?: string;
}, { appendFileSync }?: {
    appendFileSync?: typeof fs.appendFileSync;
}): void;
export declare function parseCiAnalyzeSuccessResponse(result: unknown): ParsedCiAnalyzeResult;
//# sourceMappingURL=action-outputs.d.ts.map