/** What the scan found in the packages of one registry. */
export interface EcosystemCounts {
  name: string;
  packageCount: number;
  malwareCount: number;
  vulnerabilityCount: number;
}

/** The service marks everything that comes from Composer, and leaves npm out. */
function isComposer(entry: unknown): boolean {
  return (entry as { ecosystem?: unknown } | null)?.ecosystem === "composer";
}

/** Counts for a scan that covers Composer. npm is left out when it has no package. */
export function countByEcosystem(
  packages: unknown[],
  malware: unknown[],
  vulnerabilities: unknown[],
): EcosystemCounts[] {
  const count = (name: string, belongs: (entry: unknown) => boolean): EcosystemCounts => ({
    name,
    packageCount: packages.filter(belongs).length,
    malwareCount: malware.filter(belongs).length,
    vulnerabilityCount: vulnerabilities.filter(belongs).length,
  });

  const npm = count("npm", (entry) => !isComposer(entry));

  return [...(npm.packageCount > 0 ? [npm] : []), count("Composer", isComposer)];
}
