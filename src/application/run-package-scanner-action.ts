import fs from "node:fs";
import path from "node:path";

import {
  resolveAcceptedVulnerabilitiesInput,
  resolveComposerInput,
  resolveDockerfileInput,
  resolveLockfileDirectory,
  resolveLockfileInput,
  resolvePackageJsonInput,
  resolveProjectFile,
  resolvePythonInput,
  resolveWordPressInput,
  resolveWorkingDirectory,
  isPythonFileRefused,
  listVulnerabilitiesAtOrAboveSeverity,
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
import type { WordPressList } from "../domain/ecosystem.js";
import { isLockfileName } from "../domain/lockfile.js";
import { listFindings, listHandling } from "../domain/finding.js";
import { formatFindings, formatUncheckedPackages } from "./format-findings.js";
import { formatPrivateWarning } from "./format-private-warning.js";
import {
  formatPartialRequirementsWarning,
  formatSkippedRequirementsWarning,
} from "./format-python-warnings.js";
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
  let pythonFiles = resolvePythonInput(workingDirectory, env, readDeps);
  const wordpressFiles = resolveWordPressInput(workingDirectory, env, readDeps);
  const findList = (list: WordPressList) =>
    wordpressFiles.find((file) => file.list === list)?.content;
  // Without a file of npm, only the other files tell where the app is.
  const appDirectories = [
    ...(lockfileContent ||
    packageJsonContent ||
    !(composerFiles || pythonFiles || wordpressFiles.length > 0)
      ? [resolveLockfileDirectory(workingDirectory, env, pathModule)]
      : []),
    ...(composerFiles ? [composerFiles.directory] : []),
    ...(pythonFiles ? [pythonFiles.directory] : []),
    ...wordpressFiles.map(({ directory }) => directory),
  ];
  const isSaveRequested = env.PACKAGE_SCANNER_SAVE_TO_PROJECT === "true";
  const projectFile = isSaveRequested
    ? resolveProjectFile(appDirectories, pathModule.resolve(env.GITHUB_WORKSPACE || cwd), {
        ...readDeps,
        hasRequirements: pythonFiles !== undefined && !isLockfileName(pythonFiles.fileName),
      })
    : undefined;
  const files = {
    lockfileContent,
    manager,
    packageJsonContent,
    composerLockContent: composerFiles?.composerLockContent,
    phpVersionContent: composerFiles?.phpVersionContent,
    wordpressPluginsContent: findList("wordpress-plugins"),
    wordpressThemesContent: findList("wordpress-themes"),
    dockerfileContent: resolveDockerfileInput(workingDirectory, env, readDeps),
    enableMetadataCheck: env.PACKAGE_SCANNER_ENABLE_METADATA_CHECK === "true",
    acceptedVulnerabilities: resolveAcceptedVulnerabilitiesInput(workingDirectory, env, readDeps),
    privateScopes: projectFile?.privateScopes,
  };
  const scan = async () => {
    const body = createRequestBody({
      ...files,
      pythonLockContent: pythonFiles?.pythonLockContent,
      pythonVersionContent: pythonFiles?.pythonVersionContent,
    });
    const savedResponse = isSaveRequested
      ? await scanAndSave({
          env,
          fetchImpl,
          body,
          project: projectFile?.project,
          projectProblem: projectFile?.problem,
          timeoutMs: requestTimeoutMs,
          isFinalRefusal: isPythonFileRefused,
          writeStdout,
        })
      : undefined;
    const response =
      savedResponse ??
      (await postAnalyzeRequest(fetchImpl, getApiUrl(env), body, requestTimeoutMs));
    return { savedResponse, response };
  };

  let { savedResponse, response } = await scan();
  const hasOtherFiles = Boolean(
    lockfileContent || packageJsonContent || composerFiles || wordpressFiles.length > 0,
  );

  if (pythonFiles?.isGuessed && hasOtherFiles && isPythonFileRefused(response)) {
    writeStdout(formatSkippedRequirementsWarning(pythonFiles.fileName));
    pythonFiles = undefined;
    ({ savedResponse, response } = await scan());
  }

  if (!response.ok) {
    throw new Error(createRequestFailedMessage(response.status, response.text));
  }

  const result = parseJsonResponseText(response.text);
  const parsed = parseCiAnalyzeSuccessResponse(result);

  if (composerFiles && !parsed.ecosystems.includes("composer")) {
    throw new Error("PackageScanner: the service did not check composer.lock.");
  }
  if (pythonFiles && !parsed.ecosystems.includes("pypi")) {
    throw new Error("PackageScanner: the service did not check the file of Python.");
  }
  for (const { list } of wordpressFiles) {
    if (!parsed.ecosystems.includes(list)) {
      throw new Error(`PackageScanner: the service did not check the file of ${list}.`);
    }
  }

  const scanUrl = savedResponse ? reportSaveOutcome(result, writeStdout) : undefined;
  const failOnMalware = env.PACKAGE_SCANNER_FAIL_ON_MALWARE !== "false";
  const failOnUnchecked = env.PACKAGE_SCANNER_FAIL_ON_UNCHECKED_VULNERABILITIES === "true";

  const blockingVulnerabilities = listVulnerabilitiesAtOrAboveSeverity(
    parsed.vulnerabilities,
    vulnerabilityThreshold,
  );
  const findings = listFindings(parsed.malware, blockingVulnerabilities, parsed.assessment);
  const partialFileName = parsed.isPartialRequirements ? pythonFiles?.fileName : undefined;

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
      privatePackages: parsed.privatePackages,
      unusedAcceptances: parsed.unusedAcceptances,
      totalPackages: parsed.totalPackages,
      ecosystemCounts: parsed.ecosystemCounts,
      outdatedRuntimes: parsed.outdatedRuntimes,
      partialFileName,
      findings,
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
  if (partialFileName) {
    writeStdout(formatPartialRequirementsWarning(partialFileName));
  }
  if (parsed.privatePackages.length > 0) {
    writeStdout(formatPrivateWarning(parsed.privatePackages, projectFile?.privateScopes ?? []));
  }
  if (parsed.unusedAcceptances.length > 0) {
    writeStdout(formatUnusedAcceptancesWarning(parsed.unusedAcceptances));
  }
  if (parsed.outdatedRuntimes.length > 0) {
    writeStdout(formatRuntimeWarning(parsed.outdatedRuntimes));
  }
  const handling = listHandling(parsed.assessment, findings);
  formatFindings({
    findings,
    handling,
    threshold: vulnerabilityThreshold,
    failOnMalware,
  }).forEach((line) => writeStdout(line));

  if (failOnMalware && parsed.malwareCount > 0) {
    throw new Error(`PackageScanner: malicious packages detected: ${parsed.malwareCount}`);
  }
  if (blockingVulnerabilities.length > 0) {
    throw new Error(
      `PackageScanner: blocking vulnerabilities detected at or above ${vulnerabilityThreshold}: ${blockingVulnerabilities.length}`,
    );
  }

  if (failOnUnchecked && parsed.vulnerabilityUncheckedCount > 0) {
    formatUncheckedPackages(parsed.uncheckedPackages).forEach((line) => writeStdout(line));
    throw new Error(
      `PackageScanner: vulnerabilities could not be checked for packages: ${parsed.vulnerabilityUncheckedCount}`,
    );
  }

  return parsed;
}
