/** What the scan found in the packages of one registry. */
export interface EcosystemCounts {
  name: string;
  packageCount: number;
  malwareCount: number;
  vulnerabilityCount: number;
}

/** What WP-CLI lists of a site. Each list is a file of its own. */
export const WORDPRESS_LISTS = ["wordpress-plugins", "wordpress-themes"] as const;

export type WordPressList = (typeof WORDPRESS_LISTS)[number];

/** The service marks everything that comes from one of these. It leaves npm out. */
const MARKED_ECOSYSTEMS = ["composer", "pypi", ...WORDPRESS_LISTS] as const;

export type Ecosystem = "npm" | (typeof MARKED_ECOSYSTEMS)[number];

export const ECOSYSTEM_NAMES: Record<Ecosystem, string> = {
  npm: "npm",
  composer: "Composer",
  pypi: "PyPI",
  "wordpress-plugins": "WordPress plugins",
  "wordpress-themes": "WordPress themes",
};

/** Behind the name of a single package. */
export const PACKAGE_LABELS: Record<Ecosystem, string> = {
  ...ECOSYSTEM_NAMES,
  "wordpress-plugins": "WordPress plugin",
  "wordpress-themes": "WordPress theme",
};

export function isWordPressList(value: unknown): value is WordPressList {
  return WORDPRESS_LISTS.some((list) => list === value);
}

export function getEcosystem(entry: unknown): Ecosystem {
  const ecosystem = (entry as { ecosystem?: unknown } | null)?.ecosystem;
  return MARKED_ECOSYSTEMS.find((marked) => marked === ecosystem) ?? "npm";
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
  const others = MARKED_ECOSYSTEMS.filter(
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
