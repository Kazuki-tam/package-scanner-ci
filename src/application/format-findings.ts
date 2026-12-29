import { describeNotices } from "../domain/advisory-source.js";
import {
  describePackage,
  describeProblem,
  type Finding,
  type Handling,
  limitFindings,
  type PackageLabel,
} from "../domain/finding.js";
import type { VulnerabilitySeverityThreshold } from "../domain/vulnerability.js";
import { toSafeLogText, toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";

const MAX_ANNOTATED = 5;
const MAX_UNCHECKED = 20;

const HANDLING_LABELS = [
  ["do", "Do"],
  ["never", "Never"],
  ["tellPerson", "Tell a person"],
] as const;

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
export function formatFindings({
  findings,
  handling,
  threshold,
  failOnMalware,
}: FormatFindingsOptions): string[] {
  return (["malware", "vulnerability"] as const).flatMap((type) => {
    const own = findings.filter((finding) => finding.type === type);

    if (own.length === 0) {
      return [];
    }
    const { listed, remaining } = limitFindings(own);
    const names = own.slice(0, MAX_ANNOTATED).map(describePackage).join(", ");
    const more = own.length > MAX_ANNOTATED ? ` and ${own.length - MAX_ANNOTATED} more` : "";
    const isBlocking = type === "vulnerability" || failOnMalware;
    const headline =
      type === "malware"
        ? `Malware: ${names}${more}. Do not install from this lockfile.`
        : `Vulnerabilities at or above ${threshold}: ${names}${more}.`;
    const rules = handling.find(({ finding }) => finding === type);

    return [
      `::${isBlocking ? "error" : "warning"} title=PackageScanner::${toSafeWorkflowCommandText(headline)} The log and the job summary tell the next steps.`,
      ...listed.flatMap((finding) => [
        `- ${toSafeLogText(formatFinding(finding))}`,
        ...finding.sources.flatMap(({ name, url }) =>
          url ? [`  ${toSafeLogText(`${name}: ${url}`)}`] : [],
        ),
      ]),
      ...(remaining > 0 ? [`- and ${remaining} more packages`] : []),
      ...HANDLING_LABELS.flatMap(([field, label]) =>
        (rules?.[field] ?? []).map((rule) => `  ${label}: ${toSafeLogText(rule)}`),
      ),
      ...describeNotices(listed.flatMap(({ sources }) => sources)).map(
        (notice) => `  Notice of ${toSafeLogText(notice)}`,
      ),
    ];
  });
}

function formatFinding(finding: Finding): string {
  const origin = finding.origin ? `, ${finding.origin}` : "";
  return `${describePackage(finding)}${origin}: ${describeProblem(finding)}. Next step: ${finding.nextStep}.`;
}

/** The packages that fail the step because nobody could tell whether they are vulnerable. */
export function formatUncheckedPackages(packages: PackageLabel[]): string[] {
  if (packages.length === 0) {
    return [];
  }
  const listed = packages.slice(0, MAX_UNCHECKED).map(describePackage);
  const remaining = packages.length - listed.length;
  return [
    `PackageScanner: not checked for vulnerabilities: ${toSafeLogText(listed.join(", "))}${remaining > 0 ? ` and ${remaining} more` : ""}`,
  ];
}
