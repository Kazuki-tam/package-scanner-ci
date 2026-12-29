export const ECOSYSTEM_NAMES = {
    npm: "npm",
    composer: "Composer",
    pypi: "PyPI",
};
/** The service marks everything that comes from another registry than npm. */
export function getEcosystem(entry) {
    const ecosystem = entry?.ecosystem;
    return ecosystem === "composer" || ecosystem === "pypi" ? ecosystem : "npm";
}
/**
 * Counts for a scan that covers another registry than npm. Undefined for one of npm alone. npm is
 * left out when it has no package.
 */
export function countByEcosystem(ecosystems, packages, malware, vulnerabilities) {
    const others = ["composer", "pypi"].filter((ecosystem) => Array.isArray(ecosystems) && ecosystems.includes(ecosystem));
    if (others.length === 0) {
        return undefined;
    }
    const count = (ecosystem) => {
        const countOwn = (entries) => entries.filter((entry) => getEcosystem(entry) === ecosystem).length;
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
//# sourceMappingURL=ecosystem.js.map