/**
 * GitHub Actions warning command for packages the vulnerability database gave
 * no answer for, so that zero findings are not read as a clean result.
 */
export function formatUncheckedWarning(uncheckedCount, totalPackages) {
    const packages = totalPackages === null ? `${uncheckedCount}` : `${uncheckedCount} of ${totalPackages}`;
    return `::warning title=PackageScanner::Vulnerabilities could not be checked for ${packages} packages because the vulnerability database did not respond. Re-run the scan before treating them as clean.`;
}
//# sourceMappingURL=format-unchecked-warning.js.map