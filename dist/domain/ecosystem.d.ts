/** What the scan found in the packages of one registry. */
export interface EcosystemCounts {
    name: string;
    packageCount: number;
    malwareCount: number;
    vulnerabilityCount: number;
}
export type Ecosystem = "npm" | "composer" | "pypi";
export declare const ECOSYSTEM_NAMES: Record<Ecosystem, string>;
/** The service marks everything that comes from another registry than npm. */
export declare function getEcosystem(entry: unknown): Ecosystem;
/**
 * Counts for a scan that covers another registry than npm. Undefined for one of npm alone. npm is
 * left out when it has no package.
 */
export declare function countByEcosystem(ecosystems: unknown, packages: unknown[], malware: unknown[], vulnerabilities: unknown[]): EcosystemCounts[] | undefined;
//# sourceMappingURL=ecosystem.d.ts.map