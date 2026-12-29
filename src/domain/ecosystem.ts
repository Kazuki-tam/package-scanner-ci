/** What the scan found in the packages of one registry. */
export interface EcosystemCounts {
  name: string;
  packageCount: number;
  malwareCount: number;
  vulnerabilityCount: number;
}

export type Ecosystem = "npm" | "composer" | "pypi";

export const ECOSYSTEM_NAMES: Record<Ecosystem, string> = {
  npm: "npm",
  composer: "Composer",
  pypi: "PyPI",
};

/** The service marks everything that comes from another registry than npm. */
export function getEcosystem(entry: unknown): Ecosystem {
  const ecosystem = (entry as { ecosystem?: unknown } | null)?.ecosystem;
  return ecosystem === "composer" || ecosystem === "pypi" ? ecosystem : "npm";
}

/**
 * Counts for a scan that covers another registry than npm. Undefined for one of npm alone. npm is
 * left out when it has no package.
 */
export function countByEcosystem(
  ecosystems: unknown,
  packages: unknown[],
  malware: unknown[],
  vulnerabilities: unknown[],
): EcosystemCounts[] | undefined {
  const others = (["composer", "pypi"] as const).filter(
    (ecosystem) => Array.isArray(ecosystems) && ecosystems.includes(ecosystem),
  );
  if (others.length === 0) {
    return undefined;
  }

  const count = (ecosystem: Ecosystem): EcosystemCounts => {
    const countOwn = (entries: unknown[]) =>
      entries.filter((entry) => getEcosystem(entry) === ecosystem).length;
    return {
      name: ECOSYSTEM_NAMES[ecosystem],
      packageCount: countOwn(packages),
      malwareCount: countOwn(malware),
      vulnerabilityCount: countOwn(vulnerabilities),
    };
  };
  const npm = count("npm");

  return [...(npm.packageCount > 0 ? [npm] : []), ...others.map(count)];
}
