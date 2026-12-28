const SOURCE_NAMES = {
    "package-json": "package.json",
    "composer-lock": "composer.lock",
    dockerfile: "Dockerfile",
    "php-version-file": ".php-version",
};
/**
 * Describes the declared versions of Node.js and PHP that need an update. Ranges that also allow a
 * patched release are left out, because they do not tell what runs.
 */
export function describeOutdatedRuntimes(runtime) {
    const checks = Array.isArray(runtime) ? runtime : [];
    return checks.flatMap((check) => {
        const { name, status, source, value, fixedVersion } = (check ?? {});
        if (status !== "update-required" && status !== "end-of-life") {
            return [];
        }
        const reason = status === "end-of-life" ? "gets no more security fixes" : "lacks security fixes";
        const file = Object.hasOwn(SOURCE_NAMES, String(source))
            ? SOURCE_NAMES[String(source)]
            : undefined;
        const subject = `${name === "php" ? "PHP" : "Node.js"} ${String(value)}${file ? ` in ${file}` : ""}`;
        return [
            `${subject} ${reason}${typeof fixedVersion === "string" ? `, update to ${fixedVersion}` : ""}`,
        ];
    });
}
//# sourceMappingURL=runtime.js.map