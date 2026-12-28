/** The service marks everything that comes from Composer, and leaves npm out. */
function isComposer(entry) {
    return entry?.ecosystem === "composer";
}
/** Counts for a scan that covers Composer. npm is left out when it has no package. */
export function countByEcosystem(packages, malware, vulnerabilities) {
    const count = (name, belongs) => ({
        name,
        packageCount: packages.filter(belongs).length,
        malwareCount: malware.filter(belongs).length,
        vulnerabilityCount: vulnerabilities.filter(belongs).length,
    });
    const npm = count("npm", (entry) => !isComposer(entry));
    return [...(npm.packageCount > 0 ? [npm] : []), count("Composer", isComposer)];
}
//# sourceMappingURL=ecosystem.js.map