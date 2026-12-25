import { PROJECT_FILE } from "../domain/project-file.js";
import { toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";
const MAX_LISTED = 20;
/**
 * GitHub Actions warning command for packages that were taken for private, so nobody was asked
 * about them. On a pull request, its author can name a scope to keep a package from the check.
 */
export function formatPrivateWarning(privateCount, privateScopes) {
    const listed = privateScopes.slice(0, MAX_LISTED).map(toSafeWorkflowCommandText);
    const remaining = privateScopes.length - listed.length;
    const scopes = `${listed.join(", ")}${remaining > 0 ? `, and ${remaining} more` : ""}`;
    const source = listed.length > 0 ? ` ${PROJECT_FILE} names these scopes as private: ${scopes}.` : "";
    return `::warning title=PackageScanner::Vulnerabilities were not checked for ${privateCount} packages that count as private. They were only compared with the malware list.${source}`;
}
//# sourceMappingURL=format-private-warning.js.map