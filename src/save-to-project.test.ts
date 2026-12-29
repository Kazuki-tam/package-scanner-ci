import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runPackageScannerAction } from "./index.js";

const ANALYZE_URL = "https://www.package-scanner.dev/api/ci/analyze";
const SAVE_URL = "https://www.package-scanner.dev/api/ci/scans";
const TOKEN_URL = "https://token.example/request?api-version=2.0";
const SCAN_URL = "https://www.package-scanner.dev/teams/acme/projects/web/scans/s1";
const TOKEN = "header.payload.signature";
const RESULT = { analysisId: "an_1", malware: [], vulnerabilities: [], summary: { total: 1 } };
const SAVED = { ...RESULT, save: { status: "saved", scanId: "s1", url: SCAN_URL } };

interface SentRequest {
  url: string;
  authorization: string | null;
  body: Record<string, unknown> | undefined;
}

let root: string;
let workspace: string;
let requests: SentRequest[];
let log: string[];
let answers: { token: () => Response; save: () => Response; analyze: () => Response };

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "package-scanner-"));
  workspace = path.join(root, "workspace");
  requests = [];
  log = [];
  answers = {
    token: () => Response.json({ value: TOKEN }),
    save: () => Response.json(SAVED),
    analyze: () => Response.json(RESULT),
  };
  write("package-lock.json", "{}");
  write(".package-scanner.json", { project: "acme/web" });
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

function write(name: string, content: unknown): void {
  const filePath = path.join(workspace, name);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, typeof content === "string" ? content : JSON.stringify(content));
}

const fetchImpl = (async (input, init) => {
  const url = String(input);
  requests.push({
    url,
    authorization: new Headers(init?.headers).get("authorization"),
    body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
  });
  if (url === SAVE_URL) return answers.save();
  return url === ANALYZE_URL ? answers.analyze() : answers.token();
}) as typeof fetch;

function run(env: NodeJS.ProcessEnv = {}) {
  return runPackageScannerAction({
    env: {
      GITHUB_WORKSPACE: workspace,
      GITHUB_EVENT_NAME: "push",
      GITHUB_OUTPUT: path.join(root, "output"),
      GITHUB_STEP_SUMMARY: path.join(root, "summary"),
      ACTIONS_ID_TOKEN_REQUEST_URL: TOKEN_URL,
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-secret",
      PACKAGE_SCANNER_SAVE_TO_PROJECT: "true",
      ...env,
    },
    cwd: workspace,
    fetchImpl,
    writeStdout: (message) => log.push(message),
  });
}

const read = (name: "output" | "summary") => readFileSync(path.join(root, name), "utf8");
const sentTo = () => requests.map(({ url }) => url);
const warnings = () => log.filter((line) => line.startsWith("::warning"));

/** The check is what a build waits for, so it has to be done whatever becomes of the saving. */
function expectCheckedOnly() {
  expect(requests.at(-1)).toMatchObject({ url: ANALYZE_URL, authorization: null });
  expect(requests.at(-1)?.body).not.toHaveProperty("project");
  expect(read("output")).toContain("analysis-id=an_1\n");
  expect(read("output")).not.toContain("scan-url");
}

describe("save-to-project", () => {
  it("scans and saves in one request, with a token for this service only", async () => {
    await run();

    expect(requests).toEqual([
      {
        url: `${TOKEN_URL}&audience=${encodeURIComponent(SAVE_URL)}`,
        authorization: "Bearer request-secret",
        body: undefined,
      },
      {
        url: SAVE_URL,
        authorization: `Bearer ${TOKEN}`,
        body: { lockfileContent: "{}", manager: "npm", project: "acme/web" },
      },
    ]);
    expect(read("output")).toContain(`scan-url=${SCAN_URL}\n`);
    expect(read("summary")).toContain(`[Open the saved scan](${SCAN_URL})`);
    expect(log).toEqual([
      `::add-mask::${TOKEN}`,
      `PackageScanner: saved to the project: ${SCAN_URL}`,
    ]);
  });

  it.each([undefined, "", "false"])("changes nothing when it is %j", async (value) => {
    write(".package-scanner.json", "{");
    await run({ PACKAGE_SCANNER_SAVE_TO_PROJECT: value });

    expect(sentTo()).toEqual([ANALYZE_URL]);
    expect(log).toEqual([]);
    expectCheckedOnly();
  });

  it.each(["pull_request", "pull_request_target", "workflow_run", undefined])(
    "only checks a run for %s, without a warning",
    async (event) => {
      write(".package-scanner.json", { project: "acme/web", privateScopes: ["@acme"] });
      await run({ GITHUB_EVENT_NAME: event });

      expect(sentTo()).toEqual([ANALYZE_URL]);
      expect(requests[0]?.body?.options).toEqual({ privateScopes: ["@acme"] });
      expect(warnings()).toEqual([]);
      expectCheckedOnly();
    },
  );

  it("still fails for malware, after the scan is saved and its address written", async () => {
    answers.save = () => Response.json({ ...SAVED, malware: [{ name: "bad" }] });

    await expect(run()).rejects.toThrow(/malicious packages detected: 1/);
    expect(read("output")).toContain(`scan-url=${SCAN_URL}\n`);
    expect(read("summary")).toContain(SCAN_URL);
  });

  it("still fails for malware when the scan could not be saved", async () => {
    answers.save = () => new Response("", { status: 502 });
    answers.analyze = () => Response.json({ ...RESULT, malware: [{ name: "bad" }] });

    await expect(run()).rejects.toThrow(/malicious packages detected: 1/);
  });
});

describe("a scan that cannot be saved", () => {
  it("is checked with a warning when the job may not ask for a token", async () => {
    await run({ ACTIONS_ID_TOKEN_REQUEST_URL: "", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "" });

    expect(sentTo()).toEqual([ANALYZE_URL]);
    expect(warnings()).toEqual([expect.stringContaining('permission "id-token: write"')]);
    expectCheckedOnly();
  });

  it.each([
    ["an error", () => new Response("secret detail", { status: 500 })],
    ["no JSON", () => new Response("secret detail")],
    ["null", () => Response.json(null)],
    ["no token", () => Response.json({})],
    ["a token that would add a command", () => Response.json({ value: "a.b.c\n::error::secret" })],
    [
      "nothing",
      () => {
        throw new TypeError("secret detail");
      },
    ],
  ])("is checked with a warning when GitHub answers with %s", async (_name, answer) => {
    answers.token = answer;
    await run();

    expect(warnings()).toEqual([expect.stringContaining("GitHub gave no token")]);
    expect(log.join()).not.toContain("secret");
    expectCheckedOnly();
  });

  it.each([400, 404, 500])("is checked on its own when saving answers %i", async (status) => {
    answers.save = () => Response.json({}, { status });
    await run();

    expect(warnings()).toEqual([expect.stringContaining(`status ${status}`)]);
    expectCheckedOnly();
  });

  it("keeps the result when the service refuses, and makes its reason safe", async () => {
    const save = { status: "refused", code: "PROJECT_NOT_LINKED", message: "Link it.\n::error::x" };
    answers.save = () => Response.json({ ...RESULT, save });
    await run();

    expect(sentTo()).not.toContain(ANALYZE_URL);
    expect(warnings()).toEqual([
      "::warning title=PackageScanner::The scan was not saved to the project. Link it. ::error::x",
    ]);
    expect(read("output")).toContain("analysis-id=an_1\n");
    expect(read("output")).not.toContain("scan-url");
  });

  it.each([
    ["a lost connection", new TypeError("fetch failed")],
    ["no answer in time", new DOMException("late", "TimeoutError")],
  ])("is checked on its own after %s", async (_name, error) => {
    answers.save = () => {
      throw error;
    };
    await run();

    expect(warnings()).toHaveLength(1);
    expectCheckedOnly();
  });

  it.each([
    ["a page", () => new Response("<html></html>")],
    ["no list of malware", () => Response.json({ analysisId: "x" })],
  ])("is checked on its own after an answer with %s", async (_name, answer) => {
    answers.save = answer;
    await run();

    expect(warnings()).toEqual([expect.stringContaining("may not have been saved")]);
    expectCheckedOnly();
  });

  it.each(["BRANCH_NOT_LINKED", "NEWER_RUN_SAVED"])("is only a notice for %s", async (code) => {
    const save = { status: "refused", code, message: "As usual." };
    answers.save = () => Response.json({ ...RESULT, save });
    await run();

    expect(warnings()).toEqual([]);
    expect(log.at(-1)).toBe("::notice title=PackageScanner::The scan was not saved. As usual.");
  });

  it.each([
    undefined,
    null,
    { status: "saved" },
    { status: "saved", url: "https://evil.example/" },
    { status: "saved", url: "https://www.package-scanner.dev.evil.example/" },
    { status: "saved", url: `${SCAN_URL}) [x](y\nanalysis-id=z` },
    { status: "refused" },
  ])("warns about an answer that does not tell: %j", async (save) => {
    answers.save = () => Response.json({ ...RESULT, save });
    await run();

    expect(warnings()).toHaveLength(1);
    expect(read("output")).not.toContain("scan-url");
  });
});

describe("private packages", () => {
  const packages = [
    { name: "@Evil/pkg", isPrivate: true },
    { name: "inner", isPrivate: true },
    { name: "react" },
    null,
  ];

  it("are named as the reason, so that a pull request cannot hide a package quietly", async () => {
    const decoys = Array.from({ length: 49 }, (_, index) => `@decoy${index}`);
    write(".package-scanner.json", { project: "acme/web", privateScopes: [...decoys, "@evil"] });
    answers.analyze = () =>
      Response.json({ ...RESULT, packages, summary: { vulnerabilityUncheckedCount: 2 } });
    await run({ GITHUB_EVENT_NAME: "pull_request" });

    expect(warnings()).toEqual([expect.stringMatching(/for 2 packages .*private: @evil\.$/)]);
    expect(read("summary")).toContain("2 packages count as private");
    expect(read("summary")).not.toContain("did not respond");
    expect(read("output")).toContain("vulnerability-unchecked-count=2\n");
  });

  it("are named for a vendor of Composer, which has no @", async () => {
    write("composer.lock", "{}");
    write(".package-scanner.json", { project: "acme/web", privateScopes: ["@acme", "@inner"] });
    const composerPackages = [
      { name: "acme/tools", ecosystem: "composer", isPrivate: true },
      { name: "inner", isPrivate: true },
    ];
    answers.save = () =>
      Response.json({
        ...SAVED,
        ecosystems: ["npm", "composer"],
        packages: composerPackages,
        summary: { vulnerabilityUncheckedCount: 2 },
      });
    await run();

    expect(warnings()).toEqual([expect.stringMatching(/for 2 packages .*private: @acme\.$/)]);
  });

  it("are told apart from packages that the database gave no answer for", async () => {
    answers.save = () =>
      Response.json({ ...SAVED, packages, summary: { vulnerabilityUncheckedCount: 5 } });
    await run();

    expect(warnings()).toEqual([
      expect.stringContaining("did not respond"),
      expect.stringMatching(/for 2 packages that count as private\. [^:]*list\.$/),
    ]);
    expect(warnings()[0]).toContain("for 3 packages");
  });
});

describe("the project file", () => {
  it("is found above the lockfile, and the nearest one counts", async () => {
    rmSync(path.join(workspace, "package-lock.json"));
    write("apps/web/package-lock.json", "{}");
    await run({ PACKAGE_SCANNER_WORKING_DIRECTORY: "apps/web" });
    write("apps/.package-scanner.json", { project: "acme/apps", privateScopes: ["@acme"] });
    await run({ PACKAGE_SCANNER_LOCKFILE: "apps/web/package-lock.json" });

    expect(requests.filter(({ url }) => url === SAVE_URL).map(({ body }) => body)).toMatchObject([
      { project: "acme/web" },
      { project: "acme/apps", options: { privateScopes: ["@acme"] } },
    ]);
  });

  it.each(["package-lock.json", "api/composer.lock", "api/uv.lock", "apps/admin/yarn.lock"])(
    "does not name the project from above when %s is another app",
    async (other) => {
      rmSync(path.join(workspace, "package-lock.json"));
      write("apps/web/package-lock.json", "{}");
      write("apps/web/vendor/tool/composer.lock", "{}");
      write("apps/web/node_modules/tool/yarn.lock", "");
      write("docs/requirements.txt", "sphinx==9.0.0");
      write(".venv/lib/tool/uv.lock", "");
      await run({ PACKAGE_SCANNER_WORKING_DIRECTORY: "apps/web" });
      expect(warnings()).toEqual([]);

      rmSync(path.join(root, "output"));
      write(other, "{}");
      await run({ PACKAGE_SCANNER_WORKING_DIRECTORY: "apps/web" });
      expect(warnings()).toEqual([expect.stringContaining(`another one with ${other}. Put a`)]);
      expectCheckedOnly();
    },
  );

  it("does not name the project from above when two apps have a requirements.txt", async () => {
    rmSync(path.join(workspace, "package-lock.json"));
    write("jobs/requirements.txt", "flask==3.1.2");
    answers.save = () => Response.json({ ...SAVED, ecosystems: ["pypi"] });
    await run({ PACKAGE_SCANNER_WORKING_DIRECTORY: "jobs" });
    expect(warnings()).toEqual([]);

    write("api/requirements.txt", "flask==3.1.2");
    answers.analyze = () => Response.json({ ...RESULT, ecosystems: ["pypi"] });
    await run({ PACKAGE_SCANNER_WORKING_DIRECTORY: "jobs" });
    expect(warnings()).toEqual([expect.stringContaining("one with api/requirements.txt. Put a")]);
  });

  it("adds the private scopes of every file above", async () => {
    write("apps/web/package-lock.json", "{}");
    write("apps/web/.package-scanner.json", { project: "acme/web", privateScopes: ["@web"] });
    write(".package-scanner.json", { project: "acme/all", privateScopes: ["@acme", "@web"] });
    await run({ PACKAGE_SCANNER_WORKING_DIRECTORY: "apps/web" });

    expect(requests.at(-1)?.body).toMatchObject({
      project: "acme/web",
      options: { privateScopes: ["@web", "@acme"] },
    });
  });

  it("is that of the composer.lock when the workspace has no file of npm", async () => {
    rmSync(path.join(workspace, "package-lock.json"));
    write("back/composer.lock", "{}");
    write("back/.package-scanner.json", { project: "acme/back" });
    answers.save = () => Response.json({ ...SAVED, ecosystems: ["composer"] });
    await run({ PACKAGE_SCANNER_COMPOSER_LOCK: "back/composer.lock" });

    expect(warnings()).toEqual([]);
    expect(requests.at(-1)?.body).toMatchObject({ project: "acme/back" });
  });

  it("names one project for an app with its lockfiles in two directories", async () => {
    rmSync(path.join(workspace, "package-lock.json"));
    write("front/package-lock.json", "{}");
    write("back/composer.lock", "{}");
    const composerResult = { ...SAVED, ecosystems: ["npm", "composer"] };
    answers.save = () => Response.json(composerResult);
    answers.analyze = () => Response.json(composerResult);
    const env = {
      PACKAGE_SCANNER_LOCKFILE: "front/package-lock.json",
      PACKAGE_SCANNER_COMPOSER_LOCK: "back/composer.lock",
    };
    await run(env);
    expect(requests.at(-1)?.body).toMatchObject({ project: "acme/web" });
    expect(warnings()).toEqual([]);

    rmSync(path.join(root, "output"));
    write("back/.package-scanner.json", { project: "acme/back" });
    await run(env);
    expect(warnings()).toEqual([expect.stringContaining("do not name the same project")]);
    expectCheckedOnly();
  });

  it("is not looked for above the workspace", async () => {
    rmSync(path.join(workspace, ".package-scanner.json"));
    writeFileSync(path.join(root, ".package-scanner.json"), '{"project":"acme/web"}');
    await run();

    expect(warnings()).toEqual([expect.stringContaining(".package-scanner.json next to")]);
    expectCheckedOnly();
  });

  it("is refused when it leads out of the workspace", async () => {
    rmSync(path.join(workspace, ".package-scanner.json"));
    writeFileSync(path.join(root, "outside.json"), '{"project":"acme/web"}');
    symlinkSync(path.join(root, "outside.json"), path.join(workspace, ".package-scanner.json"));

    await expect(run()).rejects.toThrow(/must stay within the GitHub workspace/);
    expect(requests).toEqual([]);
  });

  it.each([{}, { project: "acme" }, { project: "Acme/Web" }, { project: 1 }])(
    "has to name a project, or the scan is not saved: %j",
    async (content) => {
      write(".package-scanner.json", { ...content, privateScopes: ["@acme"] });
      await run();

      expect(warnings()).toHaveLength(1);
      expect(requests[0]?.body?.options).toEqual({ privateScopes: ["@acme"] });
      expectCheckedOnly();
    },
  );

  it.each([
    "{",
    "[]",
    "null",
    { project: "acme/web", privateScopes: "@acme" },
    { project: "acme/web", privateScopes: ["acme"] },
    { project: "acme/web", privateScopes: [1] },
  ])("sends nothing when it does not tell the private scopes: %j", async (content) => {
    write(".package-scanner.json", content);

    await expect(run()).rejects.toThrow(/\.package-scanner\.json/);
    expect(requests).toEqual([]);
  });
});
