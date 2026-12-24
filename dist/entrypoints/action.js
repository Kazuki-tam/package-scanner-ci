/**
 * CI helper entrypoint for the GitHub Action.
 */
import { formatFailureLog } from "../application/format-failure-log.js";
import { formatAnalysisSuccessLog } from "../application/format-success-log.js";
import { runPackageScannerAction } from "../application/run-package-scanner-action.js";
function writeStdout(message) {
    process.stdout.write(`${message}\n`);
}
function writeStderr(message) {
    process.stderr.write(`${message}\n`);
}
try {
    const result = await runPackageScannerAction();
    writeStdout(formatAnalysisSuccessLog(result));
}
catch (error) {
    writeStderr(formatFailureLog(error));
    process.exit(1);
}
//# sourceMappingURL=action.js.map