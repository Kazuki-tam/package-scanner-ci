/** What the scan found in the packages of one registry. */
export interface EcosystemCounts {
    name: string;
    packageCount: number;
    malwareCount: number;
    vulnerabilityCount: number;
}
/** What WP-CLI lists of a site. Each list is a file of its own. */
export declare const WORDPRESS_LISTS: readonly ["wordpress-plugins", "wordpress-themes"];
export type WordPressList = (typeof WORDPRESS_LISTS)[number];
/** The service marks everything that comes from one of these. It leaves npm out. */
declare const MARKED_ECOSYSTEMS: readonly ["composer", "pypi", "wordpress-plugins", "wordpress-themes"];
export type Ecosystem = "npm" | (typeof MARKED_ECOSYSTEMS)[number];
export declare const ECOSYSTEM_NAMES: Record<Ecosystem, string>;
/** Behind the name of a single package. */
export declare const PACKAGE_LABELS: Record<Ecosystem, string>;
export declare function isWordPressList(value: unknown): value is WordPressList;
export declare function getEcosystem(entry: unknown): Ecosystem;
/**
 * Counts for a scan that covers another registry than npm. Undefined for one of npm alone. npm is
 * left out when it has no package.
 */
export declare function countByEcosystem(ecosystems: unknown, packages: unknown[], malware: unknown[], vulnerabilities: unknown[]): EcosystemCounts[] | undefined;
export {};
//# sourceMappingURL=ecosystem.d.ts.map