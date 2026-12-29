import fs from "node:fs";

import {
  countAcceptedVulnerabilities,
  describeUnusedAcceptance,
  type UnusedAcceptance,
} from "../domain/accepted-vulnerability.js";
import { describeNotices } from "../domain/advisory-source.js";
import { countByEcosystem, type EcosystemCounts } from "../domain/ecosystem.js";
import {
  describePackage,
  describeProblem,
  type Finding,
  limitFindings,
  type PackageLabel,
  toPackageLabel,
} from "../domain/finding.js";
import { describePartialRequirements } from "../domain/lockfile.js";
import {
  describePrivateCheck,
  listPrivatePackages,
  type PrivatePackage,
} from "../domain/private-package.js";
import { describeOutdatedRuntimes } from "../domain/runtime.js";
import {
  countVulnerabilitiesBySeverity,
  VULNERABILITY_SEVERITY_ORDER,
  type VulnerabilitySeverityCounts,
  type VulnerabilitySeverityThreshold,
} from "../domain/vulnerability.js";
import { toSafeMarkdownText } from "./safe-text.js";

export type { UnusedAcceptance } from "../domain/accepted-vulnerability.js";
export {
  countVulnerabilitiesAtOrAboveSeverity,
  countVulnerabilitiesBySeverity,
  getVulnerabilitySeverity,
  listVulnerabilitiesAtOrAboveSeverity,
  normalizeVulnerabilitySeverityThreshold,
  VULNERABILITY_SEVERITY_ORDER,
} from "../domain/vulnerability.js";
export type {
  VulnerabilitySeverity,
  VulnerabilitySeverityCounts,
  VulnerabilitySeverityThreshold,
} from "../domain/vulnerability.js";

const ANALYSIS_ID = /^[\w.-]{1,128}$/;

function toSafeGitHubOutputValue(name: string, value: string | number): string {
  const stringValue = String(value);

  if (/[\r\n]/.test(stringValue)) {
    throw new Error(`PackageScanner: unsafe GitHub output for ${name}.`);
  }

  return stringValue;
}

function toSafeGitHubSummaryValue(value: string | number): string {
  return String(value)
    .replace(/\r?\n|\r/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\|/g, "&#124;");
}

export function writeGitHubOutputs(
  outputPath: string | undefined,
  {
    analysisId,
    malwareCount,
    vulnerabilityCount,
    vulnerabilitySeverityCounts,
    vulnerabilityUncheckedCount,
    vulnerabilityAcceptedCount,
    scanUrl,
  }: {
    analysisId: string;
    malwareCount: number;
    vulnerabilityCount: number;
    vulnerabilitySeverityCounts: VulnerabilitySeverityCounts;
    vulnerabilityUncheckedCount: number;
    vulnerabilityAcceptedCount: number;
    /** Only for a scan that was saved to a project. */
    scanUrl?: string;
  },
  { appendFileSync = fs.appendFileSync }: { appendFileSync?: typeof fs.appendFileSync } = {},
): void {
  if (!outputPath) {
    return;
  }

  const entries: Array<[name: string, value: string | number]> = [
    ["analysis-id", analysisId],
    ["malware-count", malwareCount],
    ["vulnerability-count", vulnerabilityCount],
    ...(["unknown", ...VULNERABILITY_SEVERITY_ORDER] as const).map((severity): [string, number] => [
      `vulnerability-${severity}-count`,
      vulnerabilitySeverityCounts[severity],
    ]),
    ["vulnerability-unchecked-count", vulnerabilityUncheckedCount],
    ["vulnerability-accepted-count", vulnerabilityAcceptedCount],
    ...(scanUrl ? [["scan-url", scanUrl] as [string, string]] : []),
  ];

  for (const [name, value] of entries) {
    appendFileSync(outputPath, `${name}=${toSafeGitHubOutputValue(name, value)}\n`);
  }
}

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

function asResponseRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("PackageScanner: response JSON must be an object.");
  }

  return value as Record<string, unknown>;
}

function readArray(value: unknown, field: string): unknown[] {
  if (value == null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new Error(`PackageScanner: response field ${field} must be an array.`);
  }

  return value;
}

function toUnusedAcceptance(value: unknown): UnusedAcceptance {
  const entry = (value ?? {}) as Record<string, unknown>;
  const readText = (field: string): string | undefined => {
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

function readNonNegativeInteger(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    return undefined;
  }

  return value;
}

export function writeGitHubStepSummary(
  summaryPath: string | undefined,
  {
    analysisId,
    malwareCount,
    vulnerabilityCount,
    vulnerabilitySeverityCounts,
    vulnerabilityUncheckedCount,
    vulnerabilityUnansweredCount,
    privatePackages,
    vulnerabilityAcceptedCount,
    unusedAcceptances,
    totalPackages,
    ecosystemCounts = [],
    outdatedRuntimes = [],
    partialFileName,
    findings = [],
    failOnMalware,
    failOnUnchecked,
    vulnerabilityThreshold,
    scanUrl,
  }: {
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
  },
  { appendFileSync = fs.appendFileSync }: { appendFileSync?: typeof fs.appendFileSync } = {},
): void {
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
          ...ecosystemCounts.map(
            (counts) =>
              `| ${counts.name} | ${counts.packageCount} | ${counts.malwareCount} | ${counts.vulnerabilityCount} |`,
          ),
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
          ...unusedAcceptances.map(
            (entry) => `> - ${toSafeMarkdownText(describeUnusedAcceptance(entry))}`,
          ),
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

export function parseCiAnalyzeSuccessResponse(result: unknown): ParsedCiAnalyzeResult {
  const record = asResponseRecord(result);
  const summary = asOptionalRecord(record.summary);
  // An answer without the list says nothing about malware, and must not read as a clean scan.
  if (record.malware == null) {
    throw new Error("PackageScanner: response is missing the malware field.");
  }
  const malware = readArray(record.malware, "malware");
  const vulnerabilities = readArray(record.vulnerabilities, "vulnerabilities");
  const vulnerabilitySeverityCounts = countVulnerabilitiesBySeverity(vulnerabilities);
  const vulnerabilityCount =
    readNonNegativeInteger(summary?.vulnerabilityCount) ?? vulnerabilities.length;
  // The step fails for the findings in the list alone, so a count without them would pass.
  if (vulnerabilityCount > vulnerabilities.length) {
    throw new Error(
      "PackageScanner: response counts more vulnerabilities than it lists, so they cannot be judged.",
    );
  }
  const vulnerabilityUncheckedCount =
    readNonNegativeInteger(summary?.vulnerabilityUncheckedCount) ?? 0;
  const packages = Array.isArray(record.packages) ? record.packages : [];
  const privatePackages = listPrivatePackages(packages);
  // Goes into the outputs, which a workflow may pass on to a shell, and into the summary.
  const analysisId =
    typeof record.analysisId === "string" && ANALYSIS_ID.test(record.analysisId)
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
    unusedAcceptances: readArray(record.unusedAcceptances, "unusedAcceptances").map(
      toUnusedAcceptance,
    ),
    totalPackages: readNonNegativeInteger(summary?.total) ?? null,
    ecosystemCounts: countByEcosystem(record.ecosystems, packages, malware, vulnerabilities),
    ecosystems: Array.isArray(record.ecosystems) ? record.ecosystems : [],
    isPartialRequirements: record.isPartialRequirements === true,
    assessment: record.assessment,
    outdatedRuntimes: describeOutdatedRuntimes(record.runtime),
  };
}

/** What fails the step or is malware, with the next step for each. */
function formatFindingsTable(findings: Finding[]): string[] {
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
      const links = finding.sources.flatMap(({ name: sourceName, url }) =>
        url ? [` [${toSafeMarkdownText(sourceName)}](${url})`] : [],
      );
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

function asOptionalRecord(value: unknown): Record<string, unknown> | undefined {
  if (value == null) {
    return undefined;
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error("PackageScanner: response field summary must be an object.");
  }

  return value as Record<string, unknown>;
}
