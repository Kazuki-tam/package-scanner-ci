import fs from "node:fs";
import { countAcceptedVulnerabilities, describeUnusedAcceptance, } from "../domain/accepted-vulnerability.js";
import { countVulnerabilitiesBySeverity, VULNERABILITY_SEVERITY_ORDER, } from "../domain/vulnerability.js";
import { toSafeMarkdownText } from "./safe-text.js";
export { countVulnerabilitiesAtOrAboveSeverity, countVulnerabilitiesBySeverity, getVulnerabilitySeverity, normalizeVulnerabilitySeverityThreshold, VULNERABILITY_SEVERITY_ORDER, } from "../domain/vulnerability.js";
function toSafeGitHubOutputValue(name, value) {
    const stringValue = String(value);
    if (/[\r\n]/.test(stringValue)) {
        throw new Error(`PackageScanner: unsafe GitHub output for ${name}.`);
    }
    return stringValue;
}
function toSafeGitHubSummaryValue(value) {
    return String(value)
        .replace(/\r?\n|\r/g, " ")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
        .replace(/\|/g, "&#124;");
}
export function writeGitHubOutputs(outputPath, { analysisId, malwareCount, vulnerabilityCount, vulnerabilitySeverityCounts, vulnerabilityUncheckedCount, vulnerabilityAcceptedCount, scanUrl, }, { appendFileSync = fs.appendFileSync } = {}) {
    if (!outputPath) {
        return;
    }
    const entries = [
        ["analysis-id", analysisId],
        ["malware-count", malwareCount],
        ["vulnerability-count", vulnerabilityCount],
        ...["unknown", ...VULNERABILITY_SEVERITY_ORDER].map((severity) => [
            `vulnerability-${severity}-count`,
            vulnerabilitySeverityCounts[severity],
        ]),
        ["vulnerability-unchecked-count", vulnerabilityUncheckedCount],
        ["vulnerability-accepted-count", vulnerabilityAcceptedCount],
        ...(scanUrl ? [["scan-url", scanUrl]] : []),
    ];
    for (const [name, value] of entries) {
        appendFileSync(outputPath, `${name}=${toSafeGitHubOutputValue(name, value)}\n`);
    }
}
function asResponseRecord(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new Error("PackageScanner: response JSON must be an object.");
    }
    return value;
}
function readArray(value, field) {
    if (value == null) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error(`PackageScanner: response field ${field} must be an array.`);
    }
    return value;
}
function toUnusedAcceptance(value) {
    const entry = (value ?? {});
    const readText = (field) => {
        const text = entry[field];
        return typeof text === "string" && text ? text : undefined;
    };
    return {
        id: readText("id") ?? "unknown entry",
        package: readText("package"),
        expires: readText("expires"),
        status: readText("status") ?? "unknown status",
    };
}
function readNonNegativeInteger(value) {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
        return undefined;
    }
    return value;
}
export function writeGitHubStepSummary(summaryPath, { analysisId, malwareCount, vulnerabilityCount, vulnerabilitySeverityCounts, vulnerabilityUncheckedCount, vulnerabilityPrivateCount, vulnerabilityAcceptedCount, unusedAcceptances, totalPackages, failOnMalware, failOnUnchecked, vulnerabilityThreshold, scanUrl, }, { appendFileSync = fs.appendFileSync } = {}) {
    if (!summaryPath) {
        return;
    }
    const unansweredCount = vulnerabilityUncheckedCount - vulnerabilityPrivateCount;
    const lines = [
        "## PackageScanner summary",
        "",
        "| Metric | Value |",
        "| --- | ---: |",
        `| Analysis ID | <code>${toSafeGitHubSummaryValue(analysisId || "n/a")}</code> |`,
        `| Packages scanned | ${totalPackages ?? "unknown"} |`,
        `| Malware findings | ${malwareCount} |`,
        `| Vulnerabilities | ${vulnerabilityCount} |`,
        `| Unknown | ${vulnerabilitySeverityCounts.unknown} |`,
        `| Low | ${vulnerabilitySeverityCounts.low} |`,
        `| Moderate | ${vulnerabilitySeverityCounts.moderate} |`,
        `| High | ${vulnerabilitySeverityCounts.high} |`,
        `| Critical | ${vulnerabilitySeverityCounts.critical} |`,
        `| Vulnerabilities not checked | ${vulnerabilityUncheckedCount} |`,
        `| Vulnerabilities accepted | ${vulnerabilityAcceptedCount} |`,
        "",
        ...(scanUrl ? [`[Open the saved scan](${scanUrl})`, ""] : []),
        ...(vulnerabilityPrivateCount > 0
            ? [
                "> [!WARNING]",
                `> ${vulnerabilityPrivateCount} packages count as private. They were only compared with the malware list.`,
                "",
            ]
            : []),
        ...(unansweredCount > 0
            ? [
                "> [!WARNING]",
                `> The vulnerability database did not respond for ${unansweredCount} packages. Re-run the scan before treating them as clean.`,
                "",
            ]
            : []),
        ...(unusedAcceptances.length > 0
            ? [
                "> [!WARNING]",
                "> Some accepted-vulnerabilities entries had no effect:",
                ">",
                ...unusedAcceptances.map((entry) => `> - ${toSafeMarkdownText(describeUnusedAcceptance(entry))}`),
                "",
            ]
            : []),
        `Blocking policy: malware ${failOnMalware ? "enabled" : "disabled"}, vulnerabilities at or above \`${vulnerabilityThreshold}\`, unchecked packages ${failOnUnchecked ? "enabled" : "disabled"}.`,
        "",
    ];
    appendFileSync(summaryPath, `${lines.join("\n")}\n`);
}
export function parseCiAnalyzeSuccessResponse(result) {
    const record = asResponseRecord(result);
    const summary = asOptionalRecord(record.summary);
    // An answer without the list says nothing about malware, and must not read as a clean scan.
    if (record.malware == null) {
        throw new Error("PackageScanner: response is missing the malware field.");
    }
    const malware = readArray(record.malware, "malware");
    const vulnerabilities = readArray(record.vulnerabilities, "vulnerabilities");
    const vulnerabilitySeverityCounts = countVulnerabilitiesBySeverity(vulnerabilities);
    const vulnerabilityCount = readNonNegativeInteger(summary?.vulnerabilityCount) ?? vulnerabilities.length;
    const vulnerabilityUncheckedCount = readNonNegativeInteger(summary?.vulnerabilityUncheckedCount) ?? 0;
    const analysisId = typeof record.analysisId === "string" ? record.analysisId : "";
    return {
        analysisId,
        malware,
        malwareCount: malware.length,
        vulnerabilities,
        vulnerabilityCount,
        vulnerabilitySeverityCounts,
        vulnerabilityUncheckedCount,
        vulnerabilityPrivateCount: Math.min(countPrivatePackages(record.packages), vulnerabilityUncheckedCount),
        vulnerabilityAcceptedCount: countAcceptedVulnerabilities(vulnerabilities),
        unusedAcceptances: readArray(record.unusedAcceptances, "unusedAcceptances").map(toUnusedAcceptance),
        totalPackages: readNonNegativeInteger(summary?.total) ?? null,
    };
}
/** Only for an explanation, so a list of another shape is no reason to fail. */
function countPrivatePackages(packages) {
    return Array.isArray(packages)
        ? packages.filter((entry) => entry?.isPrivate === true)
            .length
        : 0;
}
function asOptionalRecord(value) {
    if (value == null) {
        return undefined;
    }
    if (typeof value !== "object" || Array.isArray(value)) {
        throw new Error("PackageScanner: response field summary must be an object.");
    }
    return value;
}
//# sourceMappingURL=action-outputs.js.map