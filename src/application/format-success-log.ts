import { toSafeLogText } from "../infrastructure/safe-text.js";

export function formatAnalysisSuccessLog(result: {
  analysisId: string;
  totalPackages: number | null;
  malwareCount: number;
}): string {
  const analysisId = toSafeLogText(result.analysisId);
  const packages = result.totalPackages ?? "?";

  return `PackageScanner: analysis ${analysisId}, packages ${packages}, malware ${result.malwareCount}`;
}
