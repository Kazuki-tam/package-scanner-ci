const SOURCE_NAMES: Record<string, string> = {
  "package-json": "package.json",
  "composer-lock": "composer.lock",
  dockerfile: "Dockerfile",
  "php-version-file": ".php-version",
  "python-lock": "the lockfile of Python",
  "python-version-file": ".python-version",
  "wordpress-version-file": "version.php",
};

const RUNTIME_NAMES: Record<string, string> = {
  php: "PHP",
  python: "Python",
  wordpress: "WordPress",
};

/**
 * Describes the declared versions of Node.js, PHP, Python and WordPress that need an update. Ranges that
 * also allow a patched release are left out, because they do not tell what runs.
 */
export function describeOutdatedRuntimes(runtime: unknown): string[] {
  const checks: unknown[] = Array.isArray(runtime) ? runtime : [];

  return checks.flatMap((check) => {
    const { name, status, source, value, fixedVersion } = (check ?? {}) as Record<string, unknown>;

    if (status !== "update-required" && status !== "end-of-life") {
      return [];
    }

    const reason =
      status === "end-of-life" ? "gets no more security fixes" : "lacks security fixes";
    const file = Object.hasOwn(SOURCE_NAMES, String(source))
      ? SOURCE_NAMES[String(source)]
      : undefined;
    const subject = `${Object.hasOwn(RUNTIME_NAMES, String(name)) ? RUNTIME_NAMES[String(name)] : "Node.js"} ${String(value)}${file ? ` in ${file}` : ""}`;

    return [
      `${subject} ${reason}${typeof fixedVersion === "string" ? `, update to ${fixedVersion}` : ""}`,
    ];
  });
}
