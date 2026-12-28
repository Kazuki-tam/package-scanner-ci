import fs from "node:fs";
import { countAcceptedVulnerabilities, describeUnusedAcceptance, } from "../domain/accepted-vulnerability.js";
import { countByEcosystem } from "../domain/ecosystem.js";
import { describeOutdatedRuntimes } from "../domain/runtime.js";
import { countVulnerabilitiesBySeverity, VULNERABILITY_SEVERITY_ORDER, } from "../domain/vulnerability.js";
import { toSafeMarkdownText } from "./safe-text.js";
export { countVulnerabilitiesAtOrAboveSeverity, countVulnerabilitiesBySeverity, getVulnerabilitySeverity, normalizeVulnerabilitySeverityThreshold, VULNERABILITY_SEVERITY_ORDER, } from "../domain/vulnerability.js";
const ANALYSIS_ID = /^[\w.-]{1,128}$/;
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
export function writeGitHubStepSummary(summaryPath, { analysisId, malwareCount, vulnerabilityCount, vulnerabilitySeverityCounts, vulnerabilityUncheckedCount, vulnerabilityUnansweredCount, privatePackageCount, vulnerabilityAcceptedCount, unusedAcceptances, totalPackages, ecosystemCounts = [], outdatedRuntimes = [], failOnMalware, failOnUnchecked, vulnerabilityThreshold, scanUrl, }, { appendFileSync = fs.appendFileSync } = {}) {
    if (!summaryPath) {
        return;
    }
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
        ...(ecosystemCounts.length > 0
            ? [
                "| Ecosystem | Packages | Malware | Vulnerabilities |",
                "| --- | ---: | ---: | ---: |",
                ...ecosystemCounts.map((counts) => `| ${counts.name} | ${counts.packageCount} | ${counts.malwareCount} | ${counts.vulnerabilityCount} |`),
                "",
            ]
            : []),
        ...(scanUrl ? [`[Open the saved scan](${scanUrl})`, ""] : []),
        ...(privatePackageCount > 0
            ? [
                "> [!WARNING]",
                `> ${privatePackageCount} packages count as private. They were only compared with the malware list.`,
                "",
            ]
            : []),
        ...(vulnerabilityUnansweredCount > 0
            ? [
                "> [!WARNING]",
                `> Vulnerabilities could not be checked for ${vulnerabilityUnansweredCount} packages, because the vulnerability database did not respond or their exact release is not known, as for a branch. Re-run the scan, and do not treat them as clean when they are still listed.`,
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
        ...(outdatedRuntimes.length > 0
            ? [
                "> [!WARNING]",
                "> Outdated language versions, which do not fail the step:",
                ">",
                ...outdatedRuntimes.map((description) => `> - ${toSafeMarkdownText(description)}`),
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
    // The step fails for the findings in the list alone, so a count without them would pass.
    if (vulnerabilityCount > vulnerabilities.length) {
        throw new Error("PackageScanner: response counts more vulnerabilities than it lists, so they cannot be judged.");
    }
    const vulnerabilityUncheckedCount = readNonNegativeInteger(summary?.vulnerabilityUncheckedCount) ?? 0;
    const privatePackageNames = readPrivatePackageNames(record.packages);
    // Goes into the outputs, which a workflow may pass on to a shell, and into the summary.
    const analysisId = typeof record.analysisId === "string" && ANALYSIS_ID.test(record.analysisId)
        ? record.analysisId
        : "";
    return {
        analysisId,
        malware,
        malwareCount: malware.length,
        vulnerabilities,
        vulnerabilityCount,
        vulnerabilitySeverityCounts,
        vulnerabilityUncheckedCount,
        vulnerabilityUnansweredCount: Math.max(vulnerabilityUncheckedCount - privatePackageNames.length, 0),
        privatePackageNames,
        vulnerabilityAcceptedCount: countAcceptedVulnerabilities(vulnerabilities),
        unusedAcceptances: readArray(record.unusedAcceptances, "unusedAcceptances").map(toUnusedAcceptance),
        totalPackages: readNonNegativeInteger(summary?.total) ?? null,
        ecosystemCounts: Array.isArray(record.ecosystems) && record.ecosystems.includes("composer")
            ? countByEcosystem(Array.isArray(record.packages) ? record.packages : [], malware, vulnerabilities)
            : undefined,
        outdatedRuntimes: describeOutdatedRuntimes(record.runtime),
    };
}
/** Only for an explanation, so a list of another shape is no reason to fail. */
function readPrivatePackageNames(packages) {
    const entries = Array.isArray(packages)
        ? packages
        : [];
    return entries
        .filter((entry) => entry?.isPrivate === true)
        .map((entry) => String(entry?.name ?? ""));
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