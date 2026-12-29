/**
 * GitHub Actions warning command for packages the vulnerability database gave
 * no answer for, so that zero findings are not read as a clean result.
 */
export function formatUncheckedWarning(uncheckedCount, totalPackages) {
    const packages = totalPackages === null ? `${uncheckedCount}` : `${uncheckedCount} of ${totalPackages}`;
    return `::warning title=PackageScanner::Vulnerabilities could not be checked for ${packages} packages, because the vulnerability database did not respond or their exact release is not known, as for a branch or a range. Re-run the scan, and do not treat them as clean when they are still listed.`;
}
//# sourceMappingURL=format-unchecked-warning.js.map