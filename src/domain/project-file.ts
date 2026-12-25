/** The file that names the PackageScanner project, next to the lockfile or in a directory above. */
export const PROJECT_FILE = ".package-scanner.json";

export interface ProjectFile {
  /** `team-id/project-id`. Undefined when the file names none that could exist. */
  project: string | undefined;
  /** Scopes of private packages, whose names the service sends to no one else. */
  privateScopes: string[];
}

const PROJECT_REF = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** The same as in the service. */
const PRIVATE_SCOPE = /^@[\w.~-]+$/;

/**
 * Throws when the file does not tell which packages are private: a scan without them would send
 * the very names that they are meant to hold back.
 */
export function parseProjectFile(content: string): ProjectFile {
  let value: unknown;

  try {
    value = JSON.parse(content);
  } catch {
    throw new Error(`PackageScanner: ${PROJECT_FILE} is not valid JSON.`);
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`PackageScanner: ${PROJECT_FILE} must contain a JSON object.`);
  }

  const { project, privateScopes = [] } = value as Record<string, unknown>;

  if (!Array.isArray(privateScopes) || !privateScopes.every(isPrivateScope)) {
    throw new Error(
      `PackageScanner: privateScopes in ${PROJECT_FILE} must be a list of scopes like "@acme".`,
    );
  }

  return {
    project: typeof project === "string" && PROJECT_REF.test(project) ? project : undefined,
    privateScopes,
  };
}

function isPrivateScope(value: unknown): value is string {
  return typeof value === "string" && PRIVATE_SCOPE.test(value);
}
