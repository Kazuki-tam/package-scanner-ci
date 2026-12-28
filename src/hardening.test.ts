import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runPackageScannerAction } from "./index.js";
import { MAX_INPUT_FILE_BYTES, readFileIfExists } from "./infrastructure/action-inputs.js";
import { resolveWorkspaceFilePath } from "./infrastructure/workspace-paths.js";
import { requestWorkflowToken } from "./infrastructure/workflow-token.js";

const RESULT = { analysisId: "an_1", malware: [], vulnerabilities: [], summary: { total: 1 } };

let root: string;
let workspace: string;
let requests: { url: string; init: RequestInit }[];

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "package-scanner-hardening-"));
  workspace = path.join(root, "workspace");
  mkdirSync(workspace);
  requests = [];
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

function write(name: string, content: string): void {
  const filePath = path.join(workspace, name);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
}

function run(env: NodeJS.ProcessEnv = {}) {
  return runPackageScannerAction({
    env: { GITHUB_WORKSPACE: workspace, ...env },
    cwd: workspace,
    fetchImpl: (async (url, init) => {
      requests.push({ url: String(url), init: init ?? {} });
      return Response.json(RESULT);
    }) as typeof fetch,
    writeStdout: () => {},
  });
}

describe("a link in the workspace", () => {
  it("cannot pass another file of the runner off as a file of the project", async () => {
    write(".git/config", "[http] extraheader = AUTHORIZATION: basic SECRET");
    write(".env", "TOKEN=abc");

    const links: [string, string, NodeJS.ProcessEnv][] = [
      [".git/config", "package.json", {}],
      [".env", "package-lock.json", {}],
      [".env", "composer.lock", {}],
      [".env", ".php-version", {}],
      [".env", "Dockerfile", { PACKAGE_SCANNER_DOCKERFILE: "Dockerfile" }],
    ];

    for (const [target, link, env] of links) {
      const linkPath = path.join(workspace, link);
      write("composer.lock", "{}");
      rmSync(linkPath, { force: true });
      symlinkSync(path.join(workspace, target), linkPath);

      await expect(run(env)).rejects.toThrow(/must not (be a link|lead into)/);
      rmSync(linkPath);
    }
    expect(requests).toEqual([]);
  });

  it("cannot lead into .git under the name of a file there", async () => {
    write(".git/config", "secret");
    symlinkSync(path.join(workspace, ".git"), path.join(workspace, "sub"));

    expect(() => resolveWorkspaceFilePath(workspace, "sub/config", "lockfile path")).toThrow(
      "PackageScanner: lockfile path must not lead into the .git directory.",
    );
    expect(() => resolveWorkspaceFilePath(workspace, ".git/config", "lockfile path")).toThrow(
      /\.git directory/,
    );
  });

  it("may lead to a file of the same name, as in a monorepo", async () => {
    write("shared/package.json", '{"name":"shared"}');
    mkdirSync(path.join(workspace, "app"));
    symlinkSync(
      path.join(workspace, "shared/package.json"),
      path.join(workspace, "app/package.json"),
    );

    expect(resolveWorkspaceFilePath(workspace, "app/package.json", "package-json path")).toMatch(
      /shared[\\/]package\.json$/,
    );
  });
});

describe("the size of a file", () => {
  it("is checked before the file is read", async () => {
    write("package.json", "{}");
    write("package-lock.json", "{}");
    truncateSync(path.join(workspace, "package-lock.json"), MAX_INPUT_FILE_BYTES + 1);

    await expect(run()).rejects.toThrow(
      /^PackageScanner: package-lock\.json is larger than the limit of 4\.5 MB: \d+ bytes$/,
    );
    expect(requests).toEqual([]);
  });

  it("is asked of an injected file system when it can tell", () => {
    const deps = {
      existsSync: () => true,
      readFileSync: (() => "content") as never,
      statSync: () => ({ size: MAX_INPUT_FILE_BYTES + 1 }),
    };

    expect(() => readFileIfExists("/workspace/yarn.lock", deps)).toThrow(/yarn\.lock is larger/);
    expect(readFileIfExists("/workspace/yarn.lock", { ...deps, statSync: undefined })).toBe(
      "content",
    );
  });
});

describe("the requests", () => {
  it("follow no redirect, with the files or with a token", async () => {
    write("package.json", "{}");
    await run();
    await requestWorkflowToken(
      {
        ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example/request",
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
      },
      "https://www.package-scanner.dev/api/ci/scans",
      (async (url, init) => {
        requests.push({ url: String(url), init: init ?? {} });
        return Response.json({ value: "header.payload.signature" });
      }) as typeof fetch,
    );

    expect(requests.map(({ init }) => init.redirect)).toEqual(["error", "error"]);
  });

  it("are not sent when the threshold is not one the action knows", async () => {
    write("package.json", "{}");

    await expect(run({ PACKAGE_SCANNER_FAIL_ON_VULNERABILITY_SEVERITY: "urgent" })).rejects.toThrow(
      /invalid fail-on-vulnerability-severity/,
    );
    expect(requests).toEqual([]);
  });
});
