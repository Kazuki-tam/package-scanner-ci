import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runPackageScannerAction } from "./index.js";

const COMPOSER_LOCK = '{"packages":[]}';
const NPM_PACKAGE = { name: "react", version: "19.1.1" };
const COMPOSER_PACKAGE = {
  name: "guzzlehttp/guzzle",
  version: "7.4.0",
  ecosystem: "composer",
};

let root: string;
let workspace: string;
let bodies: Array<Record<string, unknown>>;
let log: string[];
let answer: Record<string, unknown>;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "package-scanner-"));
  workspace = path.join(root, "workspace");
  mkdirSync(workspace);
  bodies = [];
  log = [];
  answer = {
    analysisId: "an_1",
    malware: [],
    vulnerabilities: [],
    ecosystems: ["npm", "composer"],
    packages: [NPM_PACKAGE, COMPOSER_PACKAGE],
    summary: { total: 2 },
  };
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
    env: {
      GITHUB_WORKSPACE: workspace,
      GITHUB_STEP_SUMMARY: path.join(root, "summary"),
      ...env,
    },
    cwd: workspace,
    fetchImpl: (async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json(answer);
    }) as typeof fetch,
    writeStdout: (message) => log.push(message),
  });
}

const readSummary = () => readFileSync(path.join(root, "summary"), "utf8");

describe("composer.lock", () => {
  it("is sent with the files of npm in one request", async () => {
    write("package.json", "{}");
    write("package-lock.json", "{ }");
    write("composer.lock", COMPOSER_LOCK);
    write(".php-version", "8.4.29\n");
    await run();

    expect(bodies).toEqual([
      {
        lockfileContent: "{ }",
        manager: "npm",
        packageJsonContent: "{}",
        composerLockContent: COMPOSER_LOCK,
        phpVersionContent: "8.4.29\n",
      },
    ]);
  });

  it("is enough on its own", async () => {
    write("composer.lock", COMPOSER_LOCK);
    await run();

    expect(bodies).toEqual([{ composerLockContent: COMPOSER_LOCK }]);
  });

  it("is looked for next to the lockfile that is set", async () => {
    write("composer.lock", '{"other":"app"}');
    write("apps/web/pnpm-lock.yaml", "lockfileVersion: 9");
    await run({ PACKAGE_SCANNER_LOCKFILE: "apps/web/pnpm-lock.yaml" });
    write("apps/web/composer.lock", COMPOSER_LOCK);
    await run({ PACKAGE_SCANNER_LOCKFILE: "apps/web/pnpm-lock.yaml" });

    expect(bodies[0]).not.toHaveProperty("composerLockContent");
    expect(bodies[1]).toHaveProperty("composerLockContent", COMPOSER_LOCK);
  });

  it("can be in another directory, with its .php-version", async () => {
    write("package-lock.json", "{ }");
    write(".php-version", "7.0");
    write("api/composer.lock", COMPOSER_LOCK);
    write("api/.php-version", "8.4");
    await run({ PACKAGE_SCANNER_COMPOSER_LOCK: "api/composer.lock" });

    expect(bodies).toEqual([
      {
        lockfileContent: "{ }",
        manager: "npm",
        composerLockContent: COMPOSER_LOCK,
        phpVersionContent: "8.4",
      },
    ]);
  });

  it("is scanned without the files of npm when it is set as the lockfile", async () => {
    write("package.json", "{}");
    write("package-lock.json", "{ }");
    write("composer.lock", COMPOSER_LOCK);
    await run({ PACKAGE_SCANNER_LOCKFILE: "composer.lock" });

    expect(bodies).toEqual([{ composerLockContent: COMPOSER_LOCK }]);
  });

  it("goes without a .php-version that is empty, which the service would refuse", async () => {
    write("composer.lock", COMPOSER_LOCK);
    write(".php-version", "\n");
    await run();

    expect(bodies).toEqual([{ composerLockContent: COMPOSER_LOCK }]);
  });

  it.each([
    [{ PACKAGE_SCANNER_COMPOSER_LOCK: "api/composer.lock" }, /composer\.lock not found: /],
    [{ PACKAGE_SCANNER_LOCKFILE: "api/composer.lock" }, /composer\.lock not found: /],
    [{ PACKAGE_SCANNER_COMPOSER_LOCK: "../composer.lock" }, /composer-lock path must stay within/],
    [{ PACKAGE_SCANNER_COMPOSER_LOCK: "empty/composer.lock" }, /composer\.lock is empty: /],
    [
      { PACKAGE_SCANNER_COMPOSER_LOCK: "composer.lock", PACKAGE_SCANNER_LOCKFILE: "composer.lock" },
      /Set only one of them/,
    ],
  ])("sends nothing for %j", async (env, message) => {
    write("package-lock.json", "{ }");
    write("composer.lock", COMPOSER_LOCK);
    write("empty/composer.lock", " \n");

    await expect(run(env)).rejects.toThrow(message);
    expect(bodies).toEqual([]);
  });

  it("must be part of the answer, or the scan does not pass", async () => {
    write("package-lock.json", "{ }");
    write("composer.lock", COMPOSER_LOCK);
    answer.ecosystems = ["npm"];

    await expect(run()).rejects.toThrow(/did not check composer\.lock/);
  });

  it("fails the step for its findings, and the summary tells them apart", async () => {
    write("package-lock.json", "{ }");
    write("composer.lock", COMPOSER_LOCK);
    answer.vulnerabilities = [
      { packageName: "guzzlehttp/guzzle", severity: "HIGH", ecosystem: "composer" },
    ];

    await expect(run()).rejects.toThrow(/at or above high: 1/);
    expect(readSummary()).toContain("| npm | 1 | 0 | 0 |\n| Composer | 1 | 0 | 1 |");
  });

  it("changes nothing in the summary of a project without it", async () => {
    write("package-lock.json", "{ }");
    answer.ecosystems = ["npm"];
    await run();

    expect(readSummary()).not.toContain("Ecosystem");
    expect(log).toEqual([]);
  });
});

describe("the versions of PHP and Node.js", () => {
  it("cause a warning when they need an update, but do not fail the step", async () => {
    write("composer.lock", COMPOSER_LOCK);
    answer.runtime = [
      {
        name: "php",
        source: "php-version-file",
        value: "8.4.1",
        status: "update-required",
        fixedVersion: "8.4.29",
      },
      { source: "dockerfile", value: "node:16", status: "end-of-life" },
      { source: "package-json", value: ">=20", status: "allows-vulnerable" },
      { name: "php", source: "composer-lock", value: "^8.2", status: "unknown" },
      null,
    ];
    await run();

    expect(log).toEqual([
      "::warning title=PackageScanner::PHP 8.4.1 in .php-version lacks security fixes, update to 8.4.29; Node.js node:16 in Dockerfile gets no more security fixes. This does not fail the step.",
    ]);
    expect(readSummary()).toContain("Outdated versions");
  });

  it("name WordPress, which comes with a composer.lock", async () => {
    write("composer.lock", COMPOSER_LOCK);
    answer.runtime = [
      {
        name: "wordpress",
        source: "composer-lock",
        value: "6.9.1",
        status: "update-required",
        fixedVersion: "6.9.12",
        latestVersion: "7.2",
      },
    ];
    await run();

    expect(log).toEqual([
      "::warning title=PackageScanner::WordPress 6.9.1 in composer.lock lacks security fixes, update to 6.9.12. This does not fail the step.",
    ]);
  });

  it("cannot form a command from a value in a file", async () => {
    write("composer.lock", COMPOSER_LOCK);
    answer.runtime = [{ value: "1\n::error::x", status: "end-of-life" }];
    await run();

    expect(log).toHaveLength(1);
    expect(log[0]).not.toContain("\n");
  });

  it("are read from a Dockerfile only when it is set", async () => {
    write("composer.lock", COMPOSER_LOCK);
    write("Dockerfile", "FROM php:8.4-fpm");
    await run();
    await run({ PACKAGE_SCANNER_DOCKERFILE: "Dockerfile" });

    expect(bodies[0]).not.toHaveProperty("dockerfileContent");
    expect(bodies[1]).toHaveProperty("dockerfileContent", "FROM php:8.4-fpm");
    await expect(run({ PACKAGE_SCANNER_DOCKERFILE: "Dockerfile.prod" })).rejects.toThrow(
      /dockerfile not found or empty/,
    );
  });
});
