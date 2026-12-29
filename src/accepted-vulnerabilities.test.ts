import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createRequestFailedMessage,
  formatAnalysisSuccessLog,
  formatFailureLog,
  formatUnusedAcceptancesWarning,
  parseCiAnalyzeSuccessResponse,
  runPackageScannerAction,
} from "./index.js";

const LIST_FILE = "accepted-vulnerabilities.json";
const ENTRY = {
  id: "GHSA-aaaa-bbbb-cccc",
  package: "example",
  reason: "Only used by the build",
  expires: "2027-03-31",
};
const ACCEPTED = { reason: ENTRY.reason, expires: ENTRY.expires };

describe("accepted vulnerabilities", () => {
  let workspace: string;

  beforeEach(() => {
    workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "package-scanner-")));
    fs.writeFileSync(path.join(workspace, "package.json"), '{"name":"demo"}');
  });

  afterEach(() => {
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  function writeList(content: unknown, file = LIST_FILE): void {
    fs.writeFileSync(
      path.join(workspace, file),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  }

  async function run({
    env = { PACKAGE_SCANNER_ACCEPTED_VULNERABILITIES: LIST_FILE },
    response = {},
    status = 200,
  }: { env?: NodeJS.ProcessEnv; response?: Record<string, unknown>; status?: number } = {}) {
    const outputPath = path.join(workspace, "output.txt");
    const summaryPath = path.join(workspace, "summary.md");
    const stdout: string[] = [];
    const requests: Array<Record<string, unknown>> = [];
    const error = await runPackageScannerAction({
      env: {
        GITHUB_WORKSPACE: workspace,
        GITHUB_OUTPUT: outputPath,
        GITHUB_STEP_SUMMARY: summaryPath,
        ...env,
      },
      cwd: workspace,
      fetchImpl: async (_url, init) => {
        requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(
          JSON.stringify({ analysisId: "an_accepted", malware: [], ...response }),
          {
            status,
          },
        );
      },
      writeStdout: (message) => stdout.push(message),
    }).then(
      () => undefined,
      (reason: Error) => reason.message,
    );
    const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "");

    return { error, stdout, requests, output: read(outputPath), summary: read(summaryPath) };
  }

  describe("the request", () => {
    it.each([
      ["not set", {}],
      ["blank", { PACKAGE_SCANNER_ACCEPTED_VULNERABILITIES: "  " }],
    ])("is unchanged when the input is %s", async (_name, env) => {
      const { error, requests } = await run({ env });

      expect(error).toBeUndefined();
      expect(requests).toEqual([{ packageJsonContent: '{"name":"demo"}' }]);
    });

    it("carries the list next to the other options", async () => {
      writeList([ENTRY]);
      const { requests } = await run({
        env: {
          PACKAGE_SCANNER_ACCEPTED_VULNERABILITIES: LIST_FILE,
          PACKAGE_SCANNER_ENABLE_METADATA_CHECK: "true",
        },
      });

      expect(requests[0]?.options).toEqual({
        enableMetadataCheck: true,
        acceptedVulnerabilities: [ENTRY],
      });
    });

    it("has no options when the list is empty", async () => {
      writeList([]);
      const { error, requests } = await run();

      expect(error).toBeUndefined();
      expect(requests[0]).not.toHaveProperty("options");
    });

    it("resolves the file against working-directory", async () => {
      fs.mkdirSync(path.join(workspace, "apps/web"), { recursive: true });
      fs.writeFileSync(path.join(workspace, "apps/web/package.json"), "{}");
      writeList([ENTRY], path.join("apps/web", LIST_FILE));
      const { requests } = await run({
        env: {
          PACKAGE_SCANNER_WORKING_DIRECTORY: "apps/web",
          PACKAGE_SCANNER_ACCEPTED_VULNERABILITIES: LIST_FILE,
        },
      });

      expect(requests[0]?.options).toEqual({ acceptedVulnerabilities: [ENTRY] });
    });
  });

  describe("an unusable file fails before the request", () => {
    it("when it is missing", async () => {
      const { error, requests } = await run();

      expect(error).toBe(
        `PackageScanner: accepted-vulnerabilities file not found: ${path.join(workspace, LIST_FILE)}`,
      );
      expect(requests).toEqual([]);
    });

    it("when it cannot be read", async () => {
      fs.mkdirSync(path.join(workspace, LIST_FILE));
      const { error, requests } = await run();

      expect(error).toMatch(/accepted-vulnerabilities file could not be read: .*EISDIR/);
      expect(requests).toEqual([]);
    });

    it.each([
      ["empty", ""],
      ["malformed", "[{"],
    ])("when it is %s", async (_name, content) => {
      writeList(content);
      const { error, requests } = await run();

      expect(error).toContain("accepted-vulnerabilities file is not valid JSON: ");
      expect(requests).toEqual([]);
    });

    it("without letting its content or name form a workflow command", async () => {
      const name = "x\n::error::name";
      writeList("x\n::error::a ##[add-mask]b", name);
      const { error } = await run({ env: { PACKAGE_SCANNER_ACCEPTED_VULNERABILITIES: name } });
      const line = formatFailureLog(new Error(error));

      expect(error).toContain(name);
      expect(line).toMatch(/^PackageScanner: accepted-vulnerabilities file is not valid JSON: /);
      expect(line).not.toMatch(/[\r\n]|##\[/);
    });

    it("when it is a link to a file of another name", async () => {
      const realName = "x\n::error::name";
      writeList([ENTRY], realName);
      fs.symlinkSync(realName, path.join(workspace, LIST_FILE));
      const { error, requests } = await run();
      const line = formatFailureLog(new Error(error));

      expect(requests).toEqual([]);

      expect(line).toBe(
        "PackageScanner: accepted-vulnerabilities path must not be a link to a file of another name.",
      );
      expect(line).not.toMatch(/[\r\n]|##\[/);
    });

    it("when it is not an array", async () => {
      writeList({ acceptedVulnerabilities: [ENTRY] });
      const { error, requests } = await run();

      expect(error).toContain("accepted-vulnerabilities file must contain a JSON array");
      expect(requests).toEqual([]);
    });

    it("when it is outside the workspace", async () => {
      const { error } = await run({
        env: { PACKAGE_SCANNER_ACCEPTED_VULNERABILITIES: "../list.json" },
      });

      expect(error).toBe(
        "PackageScanner: accepted-vulnerabilities path must stay within the GitHub workspace.",
      );
    });
  });

  describe("the result", () => {
    beforeEach(() => writeList([ENTRY]));

    it("passes when every blocking finding is accepted, and still counts them", async () => {
      const { error, stdout, output, summary } = await run({
        response: {
          vulnerabilities: [
            { vulnId: ENTRY.id, severity: "HIGH", accepted: ACCEPTED },
            { vulnId: "GHSA-low", severity: "LOW" },
          ],
          summary: { total: 5, vulnerabilityCount: 2 },
          assessment: { acceptedCount: 1 },
        },
      });

      expect(error).toBeUndefined();
      expect(stdout).toEqual([]);
      expect(output).toContain("vulnerability-count=2\n");
      expect(output).toContain("vulnerability-high-count=1\n");
      expect(output).toContain("vulnerability-accepted-count=1\n");
      expect(summary).toContain("| High | 1 |");
      expect(summary).toContain("| Vulnerabilities accepted | 1 |");
    });

    it("fails on the findings that are not accepted", async () => {
      const { error } = await run({
        response: {
          vulnerabilities: [
            { severity: "CRITICAL", accepted: ACCEPTED },
            { severity: "HIGH" },
            { severity: "HIGH", accepted: null },
            { severity: "HIGH", accepted: true },
          ],
        },
      });

      expect(error).toBe("PackageScanner: blocking vulnerabilities detected at or above high: 3");
    });

    it("never accepts malware", async () => {
      const { error } = await run({
        response: { malware: [{ packageName: "bad-pkg", accepted: ACCEPTED }] },
      });

      expect(error).toBe("PackageScanner: malicious packages detected: 1");
    });

    it("does not fail when the API shows no sign of the list", async () => {
      const { error, stdout } = await run({ response: { vulnerabilities: [] } });

      expect(error).toBeUndefined();
      expect(stdout).toEqual([]);
    });

    it("warns about unused entries even when the step fails", async () => {
      const { error, stdout, summary } = await run({
        response: {
          vulnerabilities: [{ vulnId: ENTRY.id, severity: "HIGH" }],
          unusedAcceptances: [
            { id: "CVE-2026-0001", reason: "r", expires: "2027-01-01", status: "unmatched" },
            { ...ENTRY, expires: "2026-01-31", status: "expired" },
          ],
        },
      });

      expect(error).toContain("blocking vulnerabilities");
      expect(stdout.filter((line) => line.startsWith("::warning"))).toEqual([
        "::warning title=PackageScanner::Some accepted-vulnerabilities entries had no effect: GHSA-aaaa-bbbb-cccc (example) expired on 2026-01-31, so its findings count again; CVE-2026-0001 matched no finding and can be removed.",
      ]);
      expect(summary).toContain("> Some accepted-vulnerabilities entries had no effect:\n>\n> - ");
      expect(summary).toContain("expired on 2026&#45;01&#45;31&#44; so its findings count again");
    });

    it("keeps untrusted text from forming commands, Markdown, or HTML", async () => {
      const { stdout, summary } = await run({
        response: {
          unusedAcceptances: [
            {
              id: "X\n::error::a%0Ab",
              package: "[a](https://evil.example)<img>`|@team",
              status: "unmatched",
            },
          ],
        },
      });

      expect(stdout).toHaveLength(1);
      expect(stdout[0]).toContain("X ::error::a%250Ab (");
      expect(stdout[0]).not.toContain("\n");
      const item = summary.split("\n").find((line) => line.startsWith("> - "));
      expect(item?.slice(4)).toMatch(/^[\w &#;]+$/);
    });

    it("reports why the API rejected the list", async () => {
      const { error } = await run({
        status: 400,
        response: {
          code: "VALIDATION_ERROR",
          details: {
            issues: [
              { path: "options.acceptedVulnerabilities.0.expires", message: "Invalid date" },
              { path: "lockfileContent", message: "secret" },
              null,
            ],
          },
        },
      });

      expect(error).toBe(
        "PackageScanner: the accepted-vulnerabilities list was rejected (400): options.acceptedVulnerabilities.0.expires: Invalid date",
      );
    });
  });

  it("limits how many issues and entries are listed", () => {
    const issues = Array.from({ length: 12 }, (_, index) => ({
      path: `options.acceptedVulnerabilities.${index}`,
      message: "bad",
    }));
    const entries = Array.from({ length: 25 }, (_, index) => ({
      id: `CVE-${index}`,
      status: "unmatched",
    }));

    expect(createRequestFailedMessage(400, JSON.stringify({ details: { issues } }))).toMatch(
      /acceptedVulnerabilities\.9: bad; and 2 more$/,
    );
    expect(formatUnusedAcceptancesWarning(entries)).toMatch(/CVE-19 [^;]+; and 5 more\.$/);
  });

  it("neutralizes legacy commands in the log lines", () => {
    expect(
      formatAnalysisSuccessLog({
        analysisId: "an_x\u2028##[add-mask]1",
        totalPackages: 1,
        malwareCount: 0,
      }),
    ).toBe("PackageScanner: analysis an_x ## [add-mask]1, packages 1, malware 0");
    expect(formatFailureLog("not an error")).toBe("PackageScanner: unknown action error");
  });

  it("tolerates incomplete entries and unknown statuses in unusedAcceptances", () => {
    const { unusedAcceptances } = parseCiAnalyzeSuccessResponse({
      malware: [],
      unusedAcceptances: [null, { id: "CVE-1", status: "expired" }, { id: "CVE-2", status: "new" }],
    });

    expect(formatUnusedAcceptancesWarning(unusedAcceptances)).toContain(
      "CVE-1 expired, so its findings count again; unknown entry was not applied (unknown status); CVE-2 was not applied (new).",
    );
    expect(() => parseCiAnalyzeSuccessResponse({ malware: [], unusedAcceptances: {} })).toThrow(
      /unusedAcceptances must be an array/,
    );
  });
});
