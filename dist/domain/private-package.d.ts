import { type Ecosystem } from "./ecosystem.js";
/** A package that counts as private, so that the service asked nobody about it. */
export interface PrivatePackage {
    name: string;
    ecosystem: Ecosystem;
}
/** Only for an explanation, so an entry of another shape is no reason to fail. */
export declare function listPrivatePackages(packages: unknown[]): PrivatePackage[];
/** "@acme" stands for "@acme/..." of npm, "acme/..." of Composer, and "acme-..." of PyPI. */
export declare function isInScope({ name, ecosystem }: PrivatePackage, scope: string): boolean;
/** The malware of PyPI is only known to a service that would have to be asked. */
export declare function describePrivateCheck(packages: PrivatePackage[]): string;
//# sourceMappingURL=private-package.d.ts.map