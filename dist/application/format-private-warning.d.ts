import { type PrivatePackage } from "../domain/private-package.js";
/**
 * GitHub Actions warning command for packages that were taken for private, so nobody was asked
 * about them. On a pull request, its author can name a scope to keep a package from the check, so
 * every scope that did so is listed, and none that only draws the eye away from it.
 */
export declare function formatPrivateWarning(packages: PrivatePackage[], privateScopes: string[]): string;
//# sourceMappingURL=format-private-warning.d.ts.map