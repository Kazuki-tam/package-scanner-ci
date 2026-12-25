import { PROJECT_FILE } from "../domain/project-file.js";
import { toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";
/**
 * GitHub Actions warning command for packages that were taken for private, so nobody was asked
 * about them. On a pull request, its author can name a scope to keep a package from the check, so
 * every scope that did so is listed, and none that only draws the eye away from it.
 */
export function formatPrivateWarning(packageNames, privateScopes) {
    const skipped = new Set(packageNames.map((name) => name.split("/")[0].toLowerCase()));
    const scopes = privateScopes.filter((scope) => skipped.has(scope.toLowerCase()));
    const source = scopes.length > 0
        ? ` ${PROJECT_FILE} names these scopes as private: ${scopes.map(toSafeWorkflowCommandText).join(", ")}.`
        : "";
    return `::warning title=PackageScanner::Vulnerabilities were not checked for ${packageNames.length} packages that count as private. They were only compared with the malware list.${source}`;
}
//# sourceMappingURL=format-private-warning.js.map