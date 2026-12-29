import { type Ecosystem, getEcosystem } from "./ecosystem.js";

/** A package that counts as private, so that the service asked nobody about it. */
export interface PrivatePackage {
  name: string;
  ecosystem: Ecosystem;
}

/** Only for an explanation, so an entry of another shape is no reason to fail. */
export function listPrivatePackages(packages: unknown[]): PrivatePackage[] {
  return (packages as Array<{ name?: unknown; isPrivate?: unknown } | null>)
    .filter((entry) => entry?.isPrivate === true)
    .map((entry) => ({ name: String(entry?.name ?? ""), ecosystem: getEcosystem(entry) }));
}

/** "@acme" stands for "@acme/..." of npm, "acme/..." of Composer, and "acme-..." of PyPI. */
export function isInScope({ name, ecosystem }: PrivatePackage, scope: string): boolean {
  const key = scope.replace(/^@/, "").toLowerCase();

  if (ecosystem === "pypi") {
    const prefix = key.replace(/[-_.]+/g, "-");
    return name === prefix || name.startsWith(`${prefix}-`);
  }
  const [vendor, ...rest] = name.split("/");
  return rest.length > 0 && vendor.replace(/^@/, "").toLowerCase() === key;
}

/** The malware of PyPI is only known to a service that would have to be asked. */
export function describePrivateCheck(packages: PrivatePackage[]): string {
  const pythonCount = packages.filter(({ ecosystem }) => ecosystem === "pypi").length;

  if (pythonCount === 0) {
    return "They were only compared with the malware list.";
  }
  return pythonCount === packages.length
    ? "They were not checked for malware either."
    : "Those of npm and Composer were only compared with the malware list, and those of PyPI were not checked for malware either.";
}
