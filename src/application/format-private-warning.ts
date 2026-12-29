import { describePrivateCheck, isInScope, type PrivatePackage } from "../domain/private-package.js";
import { PROJECT_FILE } from "../domain/project-file.js";
import { toSafeWorkflowCommandText } from "../infrastructure/safe-text.js";

/**
 * GitHub Actions warning command for packages that were taken for private, so nobody was asked
 * about them. On a pull request, its author can name a scope to keep a package from the check, so
 * every scope that did so is listed, and none that only draws the eye away from it.
 */
export function formatPrivateWarning(packages: PrivatePackage[], privateScopes: string[]): string {
  const scopes = privateScopes.filter((scope) => packages.some((pkg) => isInScope(pkg, scope)));
  const source =
    scopes.length > 0
      ? ` ${PROJECT_FILE} names these scopes as private: ${scopes.map(toSafeWorkflowCommandText).join(", ")}.`
      : "";

  return `::warning title=PackageScanner::Vulnerabilities were not checked for ${packages.length} packages that count as private. ${describePrivateCheck(packages)}${source}`;
}
