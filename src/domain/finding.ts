import { type AdvisorySource, readSource } from "./advisory-source.js";
import { type Ecosystem, getEcosystem, isWordPressList, PACKAGE_LABELS } from "./ecosystem.js";
import { getVulnerabilitySeverity, type VulnerabilitySeverity } from "./vulnerability.js";

/**
 * A pull request can put any text into a lockfile, and an agent may read the log. So a name or a
 * version is only shown when it has the form of one, which leaves no room for a sentence.
 */
const TOKEN = /^[\w@.+~!*:^<>=/-]{1,214}$/;
const MAX_LISTED = 20;
const MAX_LISTED_DETAILS = 5;
const MAX_RULES = 10;
const MAX_RULE_LENGTH = 500;

export interface PackageLabel {
  name: string;
  version: string;
  ecosystem: Ecosystem;
}

/** All that is wrong with one release of a package. */
export interface Finding extends PackageLabel {
  type: "malware" | "vulnerability";
  /** Undefined for malware. */
  severity?: VulnerabilitySeverity;
  advisoryIds: string[];
  /** Of the advisories that are shown. Empty for those of OSV. */
  sources: AdvisorySource[];
  /** Where the package comes from. Undefined when nobody knows. */
  origin?: string;
  nextStep: string;
}

/** How to act on a kind of finding, as the service puts it. */
export interface Handling {
  finding: Finding["type"];
  do: string[];
  never: string[];
  tellPerson: string[];
}

type Fields = Record<string, unknown>;

/** The actions that answer a finding. A package can have others too, such as a review. */
const PACKAGE_STEPS: ReadonlySet<unknown> = new Set([
  "replace-version",
  "remove-package",
  "update-package",
  "no-fix-available",
]);

const SEVERITIES: readonly (VulnerabilitySeverity | undefined)[] = [
  "critical",
  "high",
  "moderate",
  "low",
  "unknown",
];

function toFields(value: unknown): Fields {
  return typeof value === "object" && value !== null ? (value as Fields) : {};
}

function toList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function toToken(value: unknown): string | undefined {
  return typeof value === "string" && TOKEN.test(value) ? value : undefined;
}

function toTokens(value: unknown): string[] {
  return toList(value).flatMap((entry) => toToken(entry) ?? []);
}

/** Findings call the name `packageName`, and packages and actions `name`. */
export function toPackageLabel(entry: unknown): PackageLabel {
  const { name, packageName = name, version } = toFields(entry);
  return {
    name: toToken(packageName) ?? "(unreadable name)",
    version: toToken(version) ?? "(unreadable version)",
    ecosystem: getEcosystem(entry),
  };
}

function toKey(entry: unknown): string {
  const { name, packageName = name, version } = toFields(entry);
  return JSON.stringify([getEcosystem(entry), packageName, version]);
}

function groupByPackage(entries: unknown[]): Map<string, unknown[]> {
  const groups = new Map<string, unknown[]>();

  for (const entry of entries) {
    const key = toKey(entry);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return groups;
}

/**
 * Joins the findings with the next steps that the service gives for them. Malware comes first, and
 * then the most severe vulnerabilities. A package that is malware is not listed as vulnerable too.
 */
export function listFindings(
  malware: unknown[],
  vulnerabilities: unknown[],
  assessment: unknown,
): Finding[] {
  const actions = new Map(
    toList(toFields(assessment).actions)
      .map(toFields)
      .filter(({ type }) => PACKAGE_STEPS.has(type))
      .map((action) => [toKey(action), action]),
  );
  const malicious = groupByPackage(malware);
  const vulnerable = [...groupByPackage(vulnerabilities)].filter(([key]) => !malicious.has(key));

  return [
    ...[...malicious].map(([key, [entry]]): Finding => {
      const action = actions.get(key) ?? {};
      return {
        type: "malware",
        ...toPackageLabel(entry),
        advisoryIds: toTokens(action.advisoryIds),
        sources: [],
        origin: describeOrigin(action),
        nextStep: describeMalwareStep(action),
      };
    }),
    ...vulnerable
      .map(([key, entries]): Finding => {
        const action = actions.get(key) ?? {};
        const severities = entries.map((entry) => getVulnerabilitySeverity(entry) ?? "unknown");
        const label = toPackageLabel(entries[0]);
        const advisories = new Map(
          entries.flatMap((entry) => {
            const id = toToken(toFields(entry).vulnId);
            return id ? [[id, readSource(entry)] as const] : [];
          }),
        );
        return {
          type: "vulnerability",
          ...label,
          severity: SEVERITIES.find((severity) => severities.some((it) => it === severity)),
          advisoryIds: [...advisories.keys()],
          sources: [...advisories.values()]
            .slice(0, MAX_LISTED_DETAILS)
            .flatMap((source) => source ?? []),
          // Nothing brings in a plugin or a theme.
          origin: isWordPressList(label.ecosystem) ? undefined : describeOrigin(action),
          nextStep: describeVulnerabilityStep(action),
        };
      })
      .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity)),
  ];
}

export function limitFindings(findings: Finding[]): { listed: Finding[]; remaining: number } {
  const listed = findings.slice(0, MAX_LISTED);
  return { listed, remaining: findings.length - listed.length };
}

export function describePackage({ name, version, ecosystem }: PackageLabel): string {
  return `${name} ${version} (${PACKAGE_LABELS[ecosystem]})`;
}

/** Such as `high, GHSA-…` or `malware, MAL-…`. */
export function describeProblem({ type, severity, advisoryIds }: Finding): string {
  const what = type === "malware" ? "malware" : `${severity} vulnerability`;
  return advisoryIds.length > 0 ? `${what}: ${joinLimited(advisoryIds)}` : what;
}

function describeOrigin({ isDirect, via, origins }: Fields): string | undefined {
  if (isDirect === true) {
    return "direct dependency";
  }
  const parents = toList(origins).length > 0 ? toList(origins) : via ? [via] : [];
  const names = parents.flatMap((parent) => toToken(toFields(parent).name) ?? []);
  return names.length > 0 ? `brought in by ${joinLimited(names)}` : undefined;
}

/** Without a known target, malware has to go, whatever else the service says. */
function describeMalwareStep({
  type,
  targetVersion,
  plan,
  isReplacementUnchecked,
}: Fields): string {
  const target = toToken(targetVersion);

  if (type === "replace-version" && target) {
    return `replace it with exactly ${target}${describePlan(plan)}`;
  }
  return isReplacementUnchecked === true
    ? "do not install it, and scan again, because a safe release could not be looked up"
    : "remove it, because no release is known to be safe";
}

function describeVulnerabilityStep(action: Fields): string {
  const target = toToken(action.targetVersion);
  const maliciousFixes = toTokens(action.maliciousFixes);
  const unfixed = toTokens(action.unfixedAdvisoryIds);
  const warning =
    maliciousFixes.length > 0
      ? `. Never install ${joinLimited(maliciousFixes)}, which is malware`
      : "";

  if (action.type === "update-package" && target) {
    return [
      `update to ${target}`,
      action.isTargetUnchecked === true ? ", after checking that release for malware" : "",
      describePlan(action.plan),
      unfixed.length > 0 ? `. No fix is known for ${joinLimited(unfixed)}` : "",
      warning,
    ].join("");
  }
  if (action.type === "no-fix-available") {
    return action.isFixUnchecked === true
      ? `scan again later, because the fix could not be checked for malware${warning}`
      : `no fix is known, so a person has to decide${warning}`;
  }
  return "see the advisory for a fixed release";
}

/** What has to change first when other packages need the vulnerable release. */
function describePlan(plan: unknown): string {
  const { method, steps, blockedBy } = toFields(plan);
  const describeSteps = () =>
    toList(steps).flatMap((step) => {
      const { name, targetVersion } = toFields(step);
      const target = toToken(targetVersion);
      return toToken(name) && target ? [`${String(name)} to ${target}`] : [];
    });

  if (method === "override") {
    const blockers = toList(blockedBy).flatMap((it) => toToken(toFields(it).name) ?? []);
    return blockers.length > 0
      ? `, with an override, because ${joinLimited(blockers)} does not accept it`
      : ", with an override";
  }
  const listed = describeSteps();
  return listed.length > 0 ? `, together with ${joinLimited(listed)}` : "";
}

function joinLimited(values: string[]): string {
  const listed = values.slice(0, MAX_LISTED_DETAILS);
  const remaining = values.length - listed.length;
  return `${listed.join(", ")}${remaining > 0 ? ` and ${remaining} more` : ""}`;
}

/** The rules of the service for the kinds of finding that are listed. */
export function listHandling(assessment: unknown, findings: Finding[]): Handling[] {
  const readRules = (value: unknown) =>
    toList(value)
      .filter((rule) => typeof rule === "string")
      .slice(0, MAX_RULES)
      .map((rule) => rule.slice(0, MAX_RULE_LENGTH));

  return (["malware", "vulnerability"] as const).flatMap((type) => {
    const handling = toList(toFields(assessment).handling)
      .map(toFields)
      .find(({ finding }) => finding === type);

    return handling && findings.some((finding) => finding.type === type)
      ? [
          {
            finding: type,
            do: readRules(handling.do),
            never: readRules(handling.never),
            tellPerson: readRules(handling.tellPerson),
          },
        ]
      : [];
  });
}
