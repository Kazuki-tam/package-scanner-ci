import { type AdvisorySource } from "./advisory-source.js";
import { type Ecosystem } from "./ecosystem.js";
import { type VulnerabilitySeverity } from "./vulnerability.js";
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
/** Findings call the name `packageName`, and packages and actions `name`. */
export declare function toPackageLabel(entry: unknown): PackageLabel;
/**
 * Joins the findings with the next steps that the service gives for them. Malware comes first, and
 * then the most severe vulnerabilities. A package that is malware is not listed as vulnerable too.
 */
export declare function listFindings(malware: unknown[], vulnerabilities: unknown[], assessment: unknown): Finding[];
export declare function limitFindings(findings: Finding[]): {
    listed: Finding[];
    remaining: number;
};
export declare function describePackage({ name, version, ecosystem }: PackageLabel): string;
/** Such as `high, GHSA-…` or `malware, MAL-…`. */
export declare function describeProblem({ type, severity, advisoryIds }: Finding): string;
/** The rules of the service for the kinds of finding that are listed. */
export declare function listHandling(assessment: unknown, findings: Finding[]): Handling[];
//# sourceMappingURL=finding.d.ts.map