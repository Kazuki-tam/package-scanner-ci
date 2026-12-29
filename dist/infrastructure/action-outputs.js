import fs from "node:fs";
import { countAcceptedVulnerabilities, describeUnusedAcceptance, } from "../domain/accepted-vulnerability.js";
import { describeNotices } from "../domain/advisory-source.js";
import { countByEcosystem } from "../domain/ecosystem.js";
import { describePackage, describeProblem, limitFindings, toPackageLabel, } from "../domain/finding.js";
import { describePartialRequirements } from "../domain/lockfile.js";
import { describePrivateCheck, listPrivatePackages, } from "../domain/private-package.js";
import { describeOutdatedRuntimes } from "../domain/runtime.js";
import { countVulnerabilitiesBySeverity, VULNERABILITY_SEVERITY_ORDER, } from "../domain/vulnerability.js";
import { toSafeMarkdownText } from "./safe-text.js";
export { countVulnerabilitiesAtOrAboveSeverity, countVulnerabilitiesBySeverity, getVulnerabilitySeverity, listVulnerabilitiesAtOrAboveSeverity, normalizeVulnerabilitySeverityThreshold, VULNERABILITY_SEVERITY_ORDER, } from "../domain/vulnerability.js";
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
export function writeGitHubStepSummary(summaryPath, { analysisId, malwareCount, vulnerabilityCount, vulnerabilitySeverityCounts, vulnerabilityUncheckedCount, vulnerabilityUnansweredCount, privatePackages, vulnerabilityAcceptedCount, unusedAcceptances, totalPackages, ecosystemCounts = [], outdatedRuntimes = [], partialFileName, findings = [], failOnMalware, failOnUnchecked, vulnerabilityThreshold, scanUrl, }, { appendFileSync = fs.appendFileSync } = {}) {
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
        ...formatFindingsTable(findings),
        ...(scanUrl ? [`[Open the saved scan](${scanUrl})`, ""] : []),
        ...(privatePackages.length > 0
            ? [
                "> [!WARNING]",
                `> ${privatePackages.length} packages count as private. ${describePrivateCheck(privatePackages)}`,
                "",
            ]
            : []),
        ...(vulnerabilityUnansweredCount > 0
            ? [
                "> [!WARNING]",
                `> Vulnerabilities could not be checked for ${vulnerabilityUnansweredCount} packages, because the vulnerability database did not respond or their exact release is not known, as for a branch or a range. Re-run the scan, and do not treat them as clean when they are still listed.`,
                "",
            ]
            : []),
        ...(partialFileName
            ? [
                "> [!WARNING]",
                `> ${toSafeMarkdownText(describePartialRequirements(partialFileName))}`,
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
                "> Outdated versions, which do not fail the step:",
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
    const packages = Array.isArray(record.packages) ? record.packages : [];
    const privatePackages = listPrivatePackages(packages);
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
        vulnerabilityUnansweredCount: Math.max(vulnerabilityUncheckedCount - privatePackages.length, 0),
        privatePackages,
        uncheckedPackages: packages
            .filter((entry) => entry?.vulnerabilityUnchecked === true)
            .map(toPackageLabel),
        vulnerabilityAcceptedCount: countAcceptedVulnerabilities(vulnerabilities),
        unusedAcceptances: readArray(record.unusedAcceptances, "unusedAcceptances").map(toUnusedAcceptance),
        totalPackages: readNonNegativeInteger(summary?.total) ?? null,
        ecosystemCounts: countByEcosystem(record.ecosystems, packages, malware, vulnerabilities),
        ecosystems: Array.isArray(record.ecosystems) ? record.ecosystems : [],
        isPartialRequirements: record.isPartialRequirements === true,
        assessment: record.assessment,
        outdatedRuntimes: describeOutdatedRuntimes(record.runtime),
    };
}
/** What fails the step or is malware, with the next step for each. */
function formatFindingsTable(findings) {
    if (findings.length === 0) {
        return [];
    }
    const { listed, remaining } = limitFindings(findings);
    return [
        "| Package | Finding | Next step |",
        "| --- | --- | --- |",
        ...listed.map((finding) => {
            const cells = [describePackage(finding), describeProblem(finding), finding.nextStep];
            const [name, problem, nextStep] = cells.map(toSafeMarkdownText);
            const links = finding.sources.flatMap(({ name: sourceName, url }) => url ? [` [${toSafeMarkdownText(sourceName)}](${url})`] : []);
            return `| ${name} | ${problem}${links.join("")} | ${nextStep} |`;
        }),
        "",
        ...(remaining > 0 ? [`And ${remaining} more packages.`, ""] : []),
        ...describeNotices(listed.flatMap(({ sources }) => sources)).flatMap((notice) => [
            `<sub>${toSafeMarkdownText(notice)}</sub>`,
            "",
        ]),
    ];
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