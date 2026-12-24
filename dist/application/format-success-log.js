import { toSafeLogText } from "../infrastructure/safe-text.js";
export function formatAnalysisSuccessLog(result) {
    const analysisId = toSafeLogText(result.analysisId);
    const packages = result.totalPackages ?? "?";
    return `PackageScanner: analysis ${analysisId}, packages ${packages}, malware ${result.malwareCount}`;
}
//# sourceMappingURL=format-success-log.js.map