import fs from "node:fs";
import path from "node:path";

import {
  countVulnerabilitiesAtOrAboveSeverity,
  resolveLockfileInput,
  resolvePackageJsonInput,
  resolveWorkingDirectory,
  type ParsedCiAnalyzeResult,
  normalizeVulnerabilitySeverityThreshold,
  parseCiAnalyzeSuccessResponse,
  writeGitHubOutputs,
  writeGitHubStepSummary,
  createRequestFailedMessage,
  createRequestBody,
  getApiUrl,
  parseJsonResponseText,
  postAnalyzeRequest,
} from "../infrastructure/index.js";
import { formatUncheckedWarning } from "./format-unchecked-warning.js";

export type RunPackageScannerActionResult = ParsedCiAnalyzeResult;

export interface RunPackageScannerActionOptions {
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  fetchImpl?: typeof fetch;
  fsModule?: typeof fs;
  pathModule?: typeof path;
  requestTimeoutMs?: number;
  writeStdout?: (message: string) => void;
}

export async function runPackageScannerAction({
  env = process.env,
  cwd = process.cwd(),
  fetchImpl = fetch,
  fsModule = fs,
  pathModule = path,
  requestTimeoutMs,
  writeStdout = (message) => {
    process.stdout.write(`${message}\n`);
  },
}: RunPackageScannerActionOptions = {}): Promise<RunPackageScannerActionResult> {
  const workingDirectory = resolveWorkingDirectory(env, cwd, pathModule);

  const readDeps = {
    existsSync: fsModule.existsSync,
    readFileSync: fsModule.readFileSync,
    realpathSync: (filePath: fs.PathLike) =>
      typeof fsModule.realpathSync.native === "function"
        ? fsModule.realpathSync.native(filePath)
        : fsModule.realpathSync(filePath),
    pathModule,
  };

  const { content: lockfileContent, manager } = resolveLockfileInput(
    workingDirectory,
    env,
    readDeps,
  );
  const packageJsonContent = resolvePackageJsonInput(workingDirectory, env, readDeps);
  const requestBody = createRequestBody({
    lockfileContent,
    manager,
    packageJsonContent,
    enableMetadataCheck: env.PACKAGE_SCANNER_ENABLE_METADATA_CHECK === "true",
  });

  const response = await postAnalyzeRequest(
    fetchImpl,
    getApiUrl(env),
    requestBody,
    requestTimeoutMs,
  );

  if (!response.ok) {
    throw new Error(createRequestFailedMessage(response.status, response.text));
  }

  const parsed = parseCiAnalyzeSuccessResponse(parseJsonResponseText(response.text));
  const failOnMalware = env.PACKAGE_SCANNER_FAIL_ON_MALWARE !== "false";
  const failOnUnchecked = env.PACKAGE_SCANNER_FAIL_ON_UNCHECKED_VULNERABILITIES === "true";
  const vulnerabilityThreshold = normalizeVulnerabilitySeverityThreshold(
    env.PACKAGE_SCANNER_FAIL_ON_VULNERABILITY_SEVERITY,
  );

  const report = {
    analysisId: parsed.analysisId,
    malwareCount: parsed.malwareCount,
    vulnerabilityCount: parsed.vulnerabilityCount,
    vulnerabilitySeverityCounts: parsed.vulnerabilitySeverityCounts,
    vulnerabilityUncheckedCount: parsed.vulnerabilityUncheckedCount,
  };
  const writeDeps = { appendFileSync: fsModule.appendFileSync };

  writeGitHubOutputs(env.GITHUB_OUTPUT, report, writeDeps);
  writeGitHubStepSummary(
    env.GITHUB_STEP_SUMMARY,
    {
      ...report,
      totalPackages: parsed.totalPackages,
      failOnMalware,
      failOnUnchecked,
      vulnerabilityThreshold,
    },
    writeDeps,
  );

  // Written before any failure below, so it is not lost when the step fails for another reason.
  if (parsed.vulnerabilityUncheckedCount > 0) {
    writeStdout(formatUncheckedWarning(parsed.vulnerabilityUncheckedCount, parsed.totalPackages));
  }

  if (failOnMalware && parsed.malwareCount > 0) {
    throw new Error(`PackageScanner: malicious packages detected: ${parsed.malwareCount}`);
  }
  const blockingVulnerabilityCount = countVulnerabilitiesAtOrAboveSeverity(
    parsed.vulnerabilities,
    vulnerabilityThreshold,
  );

  if (blockingVulnerabilityCount > 0) {
    throw new Error(
      `PackageScanner: blocking vulnerabilities detected at or above ${vulnerabilityThreshold}: ${blockingVulnerabilityCount}`,
    );
  }

  if (failOnUnchecked && parsed.vulnerabilityUncheckedCount > 0) {
    throw new Error(
      `PackageScanner: vulnerabilities could not be checked for packages: ${parsed.vulnerabilityUncheckedCount}`,
    );
  }

  return parsed;
}
