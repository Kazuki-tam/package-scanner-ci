import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runPackageScannerAction } from "./index.js";
import { removeCredentials } from "./infrastructure/python-input.js";

const UV_LOCK = 'version = 1\n[[package]]\nname = "flask"\nversion = "3.1.2"\n';
const REQUIREMENTS = "flask==3.1.2\n";
const REFUSED = {
  code: "INVALID_PYTHON_FILE",
  message: "Invalid Python file: it names no packages, only other files or a project",
};

let root: string;
let workspace: string;
let requests: Array<{ url: string; body: Record<string, unknown> }>;
let log: string[];
let answer: Record<string, unknown>;
let respond: (body: Record<string, unknown>) => Response;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "package-scanner-"));
  workspace = path.join(root, "workspace");
  mkdirSync(workspace);
  requests = [];
  log = [];
  answer = {
    analysisId: "an_1",
    malware: [],
    vulnerabilities: [],
    ecosystems: ["npm", "composer", "pypi"],
    packages: [
      { name: "react", version: "19.1.1" },
      { name: "flask", version: "3.1.2", ecosystem: "pypi" },
    ],
    summary: { total: 2 },
  };
  respond = () => Response.json(answer);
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
    fetchImpl: (async (url, init) => {
      if (String(url).startsWith("https://token.example")) {
        return Response.json({ value: "header.payload.signature" });
      }
      const body = JSON.parse(String(init?.body));
      requests.push({ url: String(url), body });
      return respond(body);
    }) as typeof fetch,
    writeStdout: (message) => log.push(message),
  });
}

const bodies = () => requests.map(({ body }) => body);
const readSummary = () => readFileSync(path.join(root, "summary"), "utf8");

describe("a file of Python", () => {
  it("is sent with those of npm and Composer in one request", async () => {
    write("package-lock.json", "{ }");
    write("composer.lock", "{}");
    write("uv.lock", UV_LOCK);
    write(".python-version", "3.14.2\n");
    await run();

    expect(bodies()).toEqual([
      {
        lockfileContent: "{ }",
        manager: "npm",
        composerLockContent: "{}",
        pythonLockContent: UV_LOCK,
        pythonVersionContent: "3.14.2\n",
      },
    ]);
  });

  it.each(["uv.lock", "poetry.lock", "requirements.txt"])(
    "is enough on its own: %s",
    async (name) => {
      write(name, REQUIREMENTS);
      write(".python-version", " \n");
      await run();

      expect(bodies()).toEqual([{ pythonLockContent: REQUIREMENTS }]);
    },
  );

  it("is the uv.lock when there are several", async () => {
    write("uv.lock", UV_LOCK);
    write("poetry.lock", "poetry");
    write("requirements.txt", REQUIREMENTS);
    await run();

    expect(bodies()).toEqual([{ pythonLockContent: UV_LOCK }]);
  });

  it("is looked for next to the lockfile that is set", async () => {
    write("uv.lock", "another app");
    write("apps/web/pnpm-lock.yaml", "lockfileVersion: 9");
    await run({ PACKAGE_SCANNER_LOCKFILE: "apps/web/pnpm-lock.yaml" });
    write("apps/web/uv.lock", UV_LOCK);
    await run({ PACKAGE_SCANNER_LOCKFILE: "apps/web/pnpm-lock.yaml" });

    expect(bodies()[0]).not.toHaveProperty("pythonLockContent");
    expect(bodies()[1]).toHaveProperty("pythonLockContent", UV_LOCK);
  });

  it("can be in another directory, under a name of its own", async () => {
    write("package-lock.json", "{ }");
    write("api/requirements/prod.txt", REQUIREMENTS);
    await run({ PACKAGE_SCANNER_PYTHON_LOCK: "api/requirements/prod.txt" });

    expect(bodies()).toEqual([
      { lockfileContent: "{ }", manager: "npm", pythonLockContent: REQUIREMENTS },
    ]);
  });

  it.each(["uv.lock", "requirements-dev.txt"])(
    "is scanned without other files when %s is set as the lockfile",
    async (name) => {
      write("package.json", "{}");
      write("package-lock.json", "{ }");
      write("composer.lock", "{}");
      write(name, REQUIREMENTS);
      await run({ PACKAGE_SCANNER_LOCKFILE: name });

      expect(bodies()).toEqual([{ pythonLockContent: REQUIREMENTS }]);
    },
  );

  it("stays out of a scan of composer.lock alone, unless it is set", async () => {
    write("composer.lock", "{}");
    write("uv.lock", UV_LOCK);
    await run({ PACKAGE_SCANNER_LOCKFILE: "composer.lock" });
    await run({
      PACKAGE_SCANNER_LOCKFILE: "composer.lock",
      PACKAGE_SCANNER_PYTHON_LOCK: "uv.lock",
    });
    await run({
      PACKAGE_SCANNER_LOCKFILE: "uv.lock",
      PACKAGE_SCANNER_COMPOSER_LOCK: "composer.lock",
    });

    const both = { composerLockContent: "{}", pythonLockContent: UV_LOCK };
    expect(bodies()).toEqual([{ composerLockContent: "{}" }, both, both]);
  });

  it.each([
    [{ PACKAGE_SCANNER_PYTHON_LOCK: "api/uv.lock" }, /file of Python not found: /],
    [{ PACKAGE_SCANNER_LOCKFILE: "api/uv.lock" }, /file of Python not found: /],
    [{ PACKAGE_SCANNER_PYTHON_LOCK: "../uv.lock" }, /python-lock path must stay within/],
    [{ PACKAGE_SCANNER_PYTHON_LOCK: "empty/requirements.txt" }, /requirements\.txt is empty: /],
    [{ PACKAGE_SCANNER_LOCKFILE: "empty/package-lock.json" }, /uv\.lock is empty: /],
    [
      { PACKAGE_SCANNER_PYTHON_LOCK: "uv.lock", PACKAGE_SCANNER_LOCKFILE: "uv.lock" },
      /Set only one of them/,
    ],
  ])("sends nothing for %j", async (env, message) => {
    write("package-lock.json", "{ }");
    write("uv.lock", UV_LOCK);
    write("empty/package-lock.json", "{ }");
    write("empty/requirements.txt", " \n");
    write("empty/uv.lock", " \n");

    await expect(run(env)).rejects.toThrow(message);
    expect(requests).toEqual([]);
  });

  it("must be part of the answer, or the scan does not pass", async () => {
    write("uv.lock", UV_LOCK);
    answer.ecosystems = ["npm"];

    await expect(run()).rejects.toThrow(/did not check the file of Python/);
  });

  it("is counted apart in the summary, and warns about an old version of Python", async () => {
    write("uv.lock", UV_LOCK);
    answer.ecosystems = ["npm", "pypi"];
    answer.runtime = [
      {
        name: "python",
        source: "python-version-file",
        value: "3.14.0",
        status: "update-required",
        fixedVersion: "3.14.3",
      },
    ];
    await run();

    expect(readSummary()).toContain("| npm | 1 | 0 | 0 |\n| PyPI | 1 | 0 | 0 |");
    expect(log).toEqual([
      "::warning title=PackageScanner::Python 3.14.0 in .python-version lacks security fixes, update to 3.14.3. This does not fail the step.",
    ]);
  });
});

describe("a requirements.txt", () => {
  it("that has only the direct dependencies causes a warning", async () => {
    write("requirements.txt", REQUIREMENTS);
    answer.isPartialRequirements = true;
    await run();

    expect(log).toEqual([
      expect.stringMatching(/^::warning .*requirements\.txt seems to name only the direct/),
    ]);
    expect(readSummary()).toContain("seems to name only the direct dependencies");
  });

  it.each(["", "\n", "# nothing yet\n  # here\n"])(
    "without a package is left out: %j",
    async (text) => {
      write("package-lock.json", "{ }");
      write("requirements.txt", text);
      await run();

      expect(bodies()).toEqual([{ lockfileContent: "{ }", manager: "npm" }]);
    },
  );

  it("of line ends alone is left out at once", async () => {
    write("package-lock.json", "{ }");
    // As large as a file may be. A pattern that tries every line end again took hours for it.
    write("requirements.txt", "\r".repeat(4 * 1024 * 1024));
    const start = performance.now();
    await run();

    expect(bodies()).toEqual([{ lockfileContent: "{ }", manager: "npm" }]);
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it.each(["# old\rflask==3.1.2\r", "\u2028 flask==3.1.2"])(
    "with a package after another kind of line end is sent: %j",
    async (text) => {
      write("package-lock.json", "{ }");
      write("requirements.txt", text);
      await run();

      expect(bodies()).toEqual([
        { lockfileContent: "{ }", manager: "npm", pythonLockContent: text },
      ]);
    },
  );

  it.each([REFUSED, { code: "INVALID_LOCKFILE", details: { manager: "pip" } }])(
    "that nobody named and the service cannot read does not fail the scan of npm: %j",
    async (refusal) => {
      write("package-lock.json", "{ }");
      write("requirements.txt", "-r base.txt\n");
      answer.ecosystems = ["npm"];
      respond = (body) =>
        "pythonLockContent" in body
          ? Response.json(refusal, { status: 400 })
          : Response.json(answer);
      await run();

      expect(bodies()).toHaveLength(2);
      expect(bodies()[1]).toEqual({ lockfileContent: "{ }", manager: "npm" });
      expect(log).toEqual([
        expect.stringMatching(/^::warning .*requirements\.txt was not checked/),
      ]);
    },
  );

  it("that the service cannot read is not reported as a problem of saving", async () => {
    write("package-lock.json", "{ }");
    write("requirements.txt", "-r base.txt\n");
    write(".package-scanner.json", '{"project":"acme/web"}');
    answer.ecosystems = ["npm"];
    answer.save = { status: "saved", url: "https://www.package-scanner.dev/teams/acme" };
    respond = (body) =>
      "pythonLockContent" in body ? Response.json(REFUSED, { status: 400 }) : Response.json(answer);
    await run({
      PACKAGE_SCANNER_SAVE_TO_PROJECT: "true",
      GITHUB_EVENT_NAME: "push",
      ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example/?v=1",
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request",
    });

    expect(requests.map(({ url }) => new URL(url).pathname)).toEqual([
      "/api/ci/scans",
      "/api/ci/scans",
    ]);
    expect(log.filter((line) => line.startsWith("::warning"))).toHaveLength(1);
  });

  it.each([
    ["it is named", { PACKAGE_SCANNER_PYTHON_LOCK: "requirements.txt" }, true],
    ["there is nothing else", {}, false],
  ])("that the service cannot read fails the step when %s", async (_name, env, hasNpm) => {
    if (hasNpm) write("package-lock.json", "{ }");
    write("requirements.txt", "-r base.txt\n");
    respond = () => Response.json(REFUSED, { status: 400 });

    await expect(run(env)).rejects.toThrow(/Error code: INVALID_PYTHON_FILE\. The file of Python/);
    expect(requests).toHaveLength(1);
  });

  it("does not hide another reason to refuse the files", async () => {
    write("package-lock.json", "{");
    write("requirements.txt", REQUIREMENTS);
    respond = () =>
      Response.json({ code: "INVALID_LOCKFILE", details: { manager: "npm" } }, { status: 400 });
    await expect(run()).rejects.toThrow(
      /Error code: INVALID_LOCKFILE\. The package-lock\.json could not be read\.$/,
    );

    respond = () => new Response("<html>", { status: 400 });
    await expect(run()).rejects.toThrow(/non-JSON/);
    expect(requests).toHaveLength(2);
  });
});

describe("the addresses in a file of Python", () => {
  it("lose their credentials before they are sent", async () => {
    write(
      "requirements.txt",
      "--extra-index-url https://ci:s3cret@pypi.acme.example/simple\nflask==3.1.2\n",
    );
    await run();

    expect(bodies()[0].pythonLockContent).toBe(
      "--extra-index-url https://pypi.acme.example/simple\nflask==3.1.2\n",
    );
  });

  it.each([
    ["-i https://__token__:a@b:c@host.example/simple", "-i https://host.example/simple"],
    ["-i https://ci:it's?a#b@host.example/simple", "-i https://host.example/simple"],
    ["-f 'https://x.example/f?sig=secret' # note", "-f 'https://x.example/f' # note"],
    ["a @ git+ssh://git@github.com/o/a@v1#egg=a", "a @ git+ssh://github.com/o/a@v1#egg=a"],
    ["a @ https://x.example/a.whl?token=t#sha256=1", "a @ https://x.example/a.whl#sha256=1"],
    ["flask==3.1.2 --hash=sha256:00", "flask==3.1.2 --hash=sha256:00"],
    ["https://x.example/a@1.0/a-1.0.zip", "https://x.example/a@1.0/a-1.0.zip"],
  ])("%s", (line, expected) => {
    expect(removeCredentials(line)).toBe(expected);
  });
});

describe("private packages of Python", () => {
  it("are matched to their scope, and are said not to be checked for malware", async () => {
    write("uv.lock", UV_LOCK);
    write(".package-scanner.json", '{"privateScopes":["@Acme.Corp","@other"]}');
    answer.packages = [
      { name: "acme-corp-tools", version: "1.0.0", ecosystem: "pypi", isPrivate: true },
      { name: "acme-corp", version: "1.0.0", ecosystem: "pypi", isPrivate: true },
    ];
    answer.summary = { total: 2, vulnerabilityUncheckedCount: 2 };
    await run({ PACKAGE_SCANNER_SAVE_TO_PROJECT: "true", GITHUB_EVENT_NAME: "pull_request" });

    expect(log.at(-1)).toMatch(/not checked for malware either\. .*private: @Acme\.Corp\.$/);
  });

  it("are told apart from those of npm", async () => {
    write("uv.lock", UV_LOCK);
    answer.packages = [
      { name: "@acme/ui", version: "1.0.0", isPrivate: true },
      { name: "acme-tools", version: "1.0.0", ecosystem: "pypi", isPrivate: true },
    ];
    answer.summary = { total: 2, vulnerabilityUncheckedCount: 2 };
    await run();

    expect(log).toEqual([expect.stringContaining("those of PyPI were not checked for malware")]);
  });
});
