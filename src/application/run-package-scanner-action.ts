import fs from "node:fs";
import path from "node:path";

import {
  countVulnerabilitiesAtOrAboveSeverity,
  resolveAcceptedVulnerabilitiesInput,
  resolveComposerInput,
  resolveDockerfileInput,
  resolveLockfileDirectory,
  resolveLockfileInput,
  resolvePackageJsonInput,
  resolveProjectFile,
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
import { formatPrivateWarning } from "./format-private-warning.js";
import { formatRuntimeWarning } from "./format-runtime-warning.js";
import { formatUncheckedWarning } from "./format-unchecked-warning.js";
import { formatUnusedAcceptancesWarning } from "./format-unused-acceptances-warning.js";
import { reportSaveOutcome, scanAndSave } from "./save-to-project.js";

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
  // A wrong setting fails before any file leaves the runner.
  const vulnerabilityThreshold = normalizeVulnerabilitySeverityThreshold(
    env.PACKAGE_SCANNER_FAIL_ON_VULNERABILITY_SEVERITY,
  );
  const workingDirectory = resolveWorkingDirectory(env, cwd, pathModule);

  const readDeps = {
    existsSync: fsModule.existsSync,
    readFileSync: fsModule.readFileSync,
    statSync:
      typeof fsModule.statSync === "function"
        ? (filePath: string) => fsModule.statSync(filePath)
        : undefined,
    readdirSync: fsModule.readdirSync,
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
  const composerFiles = resolveComposerInput(workingDirectory, env, readDeps);
  // Without a file of npm, only the composer.lock tells where the app is.
  const appDirectories = [
    ...(lockfileContent || packageJsonContent || !composerFiles
      ? [resolveLockfileDirectory(workingDirectory, env, pathModule)]
      : []),
    ...(composerFiles ? [composerFiles.directory] : []),
  ];
  const isSaveRequested = env.PACKAGE_SCANNER_SAVE_TO_PROJECT === "true";
  const projectFile = isSaveRequested
    ? resolveProjectFile(appDirectories, pathModule.resolve(env.GITHUB_WORKSPACE || cwd), readDeps)
    : undefined;
  const requestBody = createRequestBody({
    lockfileContent,
    manager,
    packageJsonContent,
    composerLockContent: composerFiles?.composerLockContent,
    phpVersionContent: composerFiles?.phpVersionContent,
    dockerfileContent: resolveDockerfileInput(workingDirectory, env, readDeps),
    enableMetadataCheck: env.PACKAGE_SCANNER_ENABLE_METADATA_CHECK === "true",
    acceptedVulnerabilities: resolveAcceptedVulnerabilitiesInput(workingDirectory, env, readDeps),
    privateScopes: projectFile?.privateScopes,
  });

  const savedResponse = isSaveRequested
    ? await scanAndSave({
        env,
        fetchImpl,
        body: requestBody,
        project: projectFile?.project,
        projectProblem: projectFile?.problem,
        timeoutMs: requestTimeoutMs,
        writeStdout,
      })
    : undefined;
  const response =
    savedResponse ??
    (await postAnalyzeRequest(fetchImpl, getApiUrl(env), requestBody, requestTimeoutMs));

  if (!response.ok) {
    throw new Error(createRequestFailedMessage(response.status, response.text));
  }

  const result = parseJsonResponseText(response.text);
  const parsed = parseCiAnalyzeSuccessResponse(result);

  if (composerFiles && !parsed.ecosystemCounts) {
    throw new Error("PackageScanner: the service did not check composer.lock.");
  }

  const scanUrl = savedResponse ? reportSaveOutcome(result, writeStdout) : undefined;
  const failOnMalware = env.PACKAGE_SCANNER_FAIL_ON_MALWARE !== "false";
  const failOnUnchecked = env.PACKAGE_SCANNER_FAIL_ON_UNCHECKED_VULNERABILITIES === "true";

  const report = {
    analysisId: parsed.analysisId,
    malwareCount: parsed.malwareCount,
    vulnerabilityCount: parsed.vulnerabilityCount,
    vulnerabilitySeverityCounts: parsed.vulnerabilitySeverityCounts,
    vulnerabilityUncheckedCount: parsed.vulnerabilityUncheckedCount,
    vulnerabilityAcceptedCount: parsed.vulnerabilityAcceptedCount,
    scanUrl,
  };
  const writeDeps = { appendFileSync: fsModule.appendFileSync };

  writeGitHubOutputs(env.GITHUB_OUTPUT, report, writeDeps);
  writeGitHubStepSummary(
    env.GITHUB_STEP_SUMMARY,
    {
      ...report,
      vulnerabilityUnansweredCount: parsed.vulnerabilityUnansweredCount,
      privatePackageCount: parsed.privatePackageNames.length,
      unusedAcceptances: parsed.unusedAcceptances,
      totalPackages: parsed.totalPackages,
      ecosystemCounts: parsed.ecosystemCounts,
      outdatedRuntimes: parsed.outdatedRuntimes,
      failOnMalware,
      failOnUnchecked,
      vulnerabilityThreshold,
    },
    writeDeps,
  );

  // Written before any failure below, so they are not lost when the step fails for another reason.
  if (parsed.vulnerabilityUnansweredCount > 0) {
    writeStdout(formatUncheckedWarning(parsed.vulnerabilityUnansweredCount, parsed.totalPackages));
  }
  if (parsed.privatePackageNames.length > 0) {
    writeStdout(formatPrivateWarning(parsed.privatePackageNames, projectFile?.privateScopes ?? []));
  }
  if (parsed.unusedAcceptances.length > 0) {
    writeStdout(formatUnusedAcceptancesWarning(parsed.unusedAcceptances));
  }
  if (parsed.outdatedRuntimes.length > 0) {
    writeStdout(formatRuntimeWarning(parsed.outdatedRuntimes));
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
