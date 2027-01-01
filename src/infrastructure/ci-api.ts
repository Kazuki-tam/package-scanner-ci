import { isWordPressList } from "../domain/ecosystem.js";
import {
  normalizePackageManager,
  type PackageManager,
  WORDPRESS_LIST_COMMANDS,
} from "../domain/lockfile.js";
import { getTrimmedEnv } from "./action-inputs.js";
import { removeCredentials } from "./credentials.js";

export const DEFAULT_API_BASE_URL = "https://www.package-scanner.dev";
export const ANALYZE_REQUEST_TIMEOUT_MS = 120_000;

function normalizeApiBaseUrl(baseUrl: string): string {
  let url: URL;

  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("PackageScanner: api-base-url must be a valid HTTPS URL.");
  }

  if (url.protocol !== "https:") {
    throw new Error("PackageScanner: api-base-url must use HTTPS.");
  }

  if (url.username || url.password) {
    throw new Error("PackageScanner: api-base-url must not include credentials.");
  }

  return url.toString().replace(/\/+$/, "");
}

export interface CreateRequestBodyInput {
  lockfileContent?: string;
  manager?: string;
  packageJsonContent?: string;
  composerLockContent?: string;
  phpVersionContent?: string;
  pythonLockContent?: string;
  pythonVersionContent?: string;
  wordpressPluginsContent?: string;
  wordpressThemesContent?: string;
  dockerfileContent?: string;
  enableMetadataCheck?: boolean;
  acceptedVulnerabilities?: unknown[];
  privateScopes?: string[];
}

function toRequestError(error: unknown, timeoutMs: number): Error | undefined {
  if (!(error instanceof Error)) {
    return new Error("PackageScanner: request failed before a response was received.");
  }

  if (error.name === "TimeoutError" || error.name === "AbortError") {
    return new Error(`PackageScanner: request timed out after ${timeoutMs}ms.`);
  }

  if (error instanceof TypeError) {
    return new Error("PackageScanner: request failed before a response was received.");
  }

  return undefined;
}

export function createRequestBody({
  lockfileContent,
  manager,
  packageJsonContent,
  composerLockContent,
  phpVersionContent,
  pythonLockContent,
  pythonVersionContent,
  wordpressPluginsContent,
  wordpressThemesContent,
  dockerfileContent,
  enableMetadataCheck = false,
  acceptedVulnerabilities = [],
  privateScopes = [],
}: CreateRequestBodyInput): Record<string, unknown> {
  const hasPackages = [
    lockfileContent,
    packageJsonContent,
    composerLockContent,
    pythonLockContent,
    wordpressPluginsContent,
    wordpressThemesContent,
  ].some(Boolean);

  if (!hasPackages) {
    throw new Error(
      "PackageScanner: no lockfile or package.json found. Commit a lockfile or package.json, or set inputs.",
    );
  }

  const normalizedManager: PackageManager | undefined = normalizePackageManager(manager);

  if (lockfileContent && !normalizedManager) {
    throw new Error(
      "PackageScanner: could not determine package manager. Set package-manager input (npm, pnpm, yarn, or bun).",
    );
  }

  if (enableMetadataCheck && !packageJsonContent) {
    throw new Error(
      "PackageScanner: enable-metadata-check requires package.json content in the request. Ensure package.json exists or set the package-json input.",
    );
  }

  const body: Record<string, unknown> = {};

  if (lockfileContent) {
    body.lockfileContent = removeCredentials(lockfileContent);
    body.manager = normalizedManager;
  }

  if (packageJsonContent) {
    body.packageJsonContent = removeCredentials(packageJsonContent);
  }

  if (composerLockContent) {
    body.composerLockContent = removeCredentials(composerLockContent);
  }

  if (phpVersionContent) {
    body.phpVersionContent = phpVersionContent;
  }

  if (pythonLockContent) {
    body.pythonLockContent = removeCredentials(pythonLockContent);
  }

  if (pythonVersionContent) {
    body.pythonVersionContent = pythonVersionContent;
  }

  if (wordpressPluginsContent) {
    body.wordpressPluginsContent = wordpressPluginsContent;
  }

  if (wordpressThemesContent) {
    body.wordpressThemesContent = wordpressThemesContent;
  }

  if (dockerfileContent) {
    body.dockerfileContent = dockerfileContent;
  }

  const options: Record<string, unknown> = {
    ...(enableMetadataCheck ? { enableMetadataCheck: true } : {}),
    ...(acceptedVulnerabilities.length > 0 ? { acceptedVulnerabilities } : {}),
    ...(privateScopes.length > 0 ? { privateScopes } : {}),
  };

  if (Object.keys(options).length > 0) {
    body.options = options;
  }

  return body;
}

export function getApiUrl(env: NodeJS.ProcessEnv): string {
  const configuredBaseUrl = getTrimmedEnv(env, "PACKAGE_SCANNER_API_BASE_URL");
  const normalizedBaseUrl = normalizeApiBaseUrl(configuredBaseUrl || DEFAULT_API_BASE_URL);

  if (normalizedBaseUrl !== DEFAULT_API_BASE_URL) {
    throw new Error(`PackageScanner: api-base-url must be ${DEFAULT_API_BASE_URL}.`);
  }

  return `${DEFAULT_API_BASE_URL}/api/ci/analyze`;
}

/** Scans like the address above, and saves the result. It is also the audience of the token. */
export function getSaveUrl(): string {
  return `${DEFAULT_API_BASE_URL}/api/ci/scans`;
}

export interface AnalyzeResponse {
  ok: boolean;
  status: number;
  text: string;
}

/** The timeout covers both the response headers and the full response body. */
export async function postAnalyzeRequest(
  fetchImpl: typeof fetch,
  url: string,
  body: unknown,
  timeoutMs = ANALYZE_REQUEST_TIMEOUT_MS,
  token?: string,
): Promise<AnalyzeResponse> {
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      // The files and the token go to the service alone, wherever an answer points.
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });

    return { ok: response.ok, status: response.status, text: await response.text() };
  } catch (error) {
    const requestError = toRequestError(error, timeoutMs);

    if (requestError) {
      throw requestError;
    }

    throw error;
  }
}

export function parseJsonResponseText(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("PackageScanner: response was not valid JSON.");
  }
}

/** The file that each manager of an INVALID_LOCKFILE error stands for. */
const LOCKFILE_OF_MANAGER = new Map<unknown, string>([
  ["npm", "package-lock.json"],
  ["pnpm", "pnpm-lock.yaml"],
  ["yarn", "yarn.lock"],
  ["bun", "bun.lock"],
  ["composer", "composer.lock"],
  ["uv", "uv.lock"],
  ["poetry", "poetry.lock"],
  ["pip", "requirements.txt"],
]);

const ACCEPTED_VULNERABILITIES_PATH = "options.acceptedVulnerabilities";
const MAX_LISTED_ISSUES = 10;

/**
 * Validation issues about the accepted list. Other parts of an error response
 * stay out of the log.
 */
function readAcceptedVulnerabilityIssues(response: unknown): string[] {
  const issues = (response as { details?: { issues?: unknown } } | null)?.details?.issues;

  if (!Array.isArray(issues)) {
    return [];
  }

  return (issues as Array<{ path?: unknown; message?: unknown } | null>).flatMap((issue) =>
    typeof issue?.path === "string" &&
    typeof issue.message === "string" &&
    issue.path.startsWith(ACCEPTED_VULNERABILITIES_PATH)
      ? [`${issue.path}: ${issue.message}`]
      : [],
  );
}

/** The code of an error response. Only one of the usual form, because it goes into the log. */
function readErrorCode(response: unknown): string | undefined {
  const code = (response as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z][A-Z_]{0,63}$/.test(code) ? code : undefined;
}

function readErrorManager(response: unknown): unknown {
  return (response as { details?: { manager?: unknown } } | null)?.details?.manager;
}

/** Only the message of this error names the list, so it is looked for there. */
function describeRefusedLists(response: unknown): string {
  const message = (response as { message?: unknown } | null)?.message;
  const [list] = /wordpress-(?:plugins|themes)/.exec(String(message)) ?? [];
  return isWordPressList(list)
    ? ` The file of ${list} must be the output of "${WORDPRESS_LIST_COMMANDS[list]}".`
    : "";
}

/** What to look at, when the service refuses a file. With several, the code alone does not tell. */
function describeRefusedFile(response: unknown): string {
  const code = readErrorCode(response);

  if (code === "INVALID_PYTHON_FILE") {
    return " The file of Python must be a uv.lock, a poetry.lock, or a requirements.txt that names packages itself.";
  }
  if (code === "INVALID_WORDPRESS_LIST") {
    return describeRefusedLists(response);
  }
  const file = LOCKFILE_OF_MANAGER.get(readErrorManager(response));
  return code === "INVALID_LOCKFILE" && file ? ` The ${file} could not be read.` : "";
}

/** Whether the service could not read the file of Python, and nothing else was wrong before. */
export function isPythonFileRefused({ status, text }: AnalyzeResponse): boolean {
  if (status !== 400) {
    return false;
  }

  try {
    const response = JSON.parse(text) as unknown;
    const code = readErrorCode(response);
    return (
      code === "INVALID_PYTHON_FILE" ||
      (code === "INVALID_LOCKFILE" && readErrorManager(response) === "pip")
    );
  } catch {
    return false;
  }
}

export function createRequestFailedMessage(status: number, responseText: string): string {
  try {
    const response = parseJsonResponseText(responseText);
    const issues = readAcceptedVulnerabilityIssues(response);

    if (issues.length > 0) {
      const listed = issues.slice(0, MAX_LISTED_ISSUES);
      const remaining = issues.length - listed.length;

      return `PackageScanner: the accepted-vulnerabilities list was rejected (${status}): ${listed.join("; ")}${remaining > 0 ? `; and ${remaining} more` : ""}`;
    }

    const code = readErrorCode(response);

    return `PackageScanner: request failed (${status}) with JSON response.${code ? ` Error code: ${code}.` : ""}${describeRefusedFile(response)}`;
  } catch {
    return `PackageScanner: request failed (${status}) with non-JSON response.`;
  }
}
