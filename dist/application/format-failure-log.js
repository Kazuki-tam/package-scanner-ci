import { toSafeLogText } from "../infrastructure/safe-text.js";
/**
 * The log line for a failed run. Error messages can quote file names, file
 * content, and API text, so every message is made safe here, where it is
 * written, and not where it is thrown.
 */
export function formatFailureLog(error) {
    return toSafeLogText(error instanceof Error ? error.message : "PackageScanner: unknown action error");
}
//# sourceMappingURL=format-failure-log.js.map