/** What the scan found in the packages of one registry. */
export interface EcosystemCounts {
    name: string;
    packageCount: number;
    malwareCount: number;
    vulnerabilityCount: number;
}
/** Counts for a scan that covers Composer. npm is left out when it has no package. */
export declare function countByEcosystem(packages: unknown[], malware: unknown[], vulnerabilities: unknown[]): EcosystemCounts[];
//# sourceMappingURL=ecosystem.d.ts.map