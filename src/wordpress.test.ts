import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runPackageScannerAction } from "./index.js";

const PLUGINS = '[{"name":"contact-form-7","status":"active","version":"5.3.1"}]';
const THEMES = '[{"name":"astra","status":"active","version":"4.6.9"}]';
const FORM = { version: "5.3.1", ecosystem: "wordpress-plugins" };
const RECORD =
  "https://www.wordfence.com/threat-intel/vulnerabilities/wordpress-plugins/x/upload?source=api-prod";
const NOTICES = [
  {
    text: "Copyright 2012-2026 Defiant Inc.",
    license: "The license of Defiant.",
    url: "https://www.wordfence.com/terms/",
  },
  { text: "Copyright 1999-2026 The MITRE Corporation" },
];

let root: string;
let workspace: string;
let bodies: Array<Record<string, unknown>>;
let log: string[];
let answer: Record<string, unknown>;
let respond: () => Response;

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
    ecosystems: ["npm", "wordpress-plugins", "wordpress-themes"],
    packages: [
      { name: "contact-form-7", ...FORM },
      { name: "astra", version: "4.6.9", ecosystem: "wordpress-themes" },
    ],
    summary: { total: 2 },
  };
  respond = () => Response.json(answer);
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

function write(name: string, content: string | Buffer): void {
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
      bodies.push(JSON.parse(String(init?.body)));
      return respond();
    }) as typeof fetch,
    writeStdout: (message) => log.push(message),
  });
}

const readSummary = () => readFileSync(path.join(root, "summary"), "utf8");

describe("the lists of WordPress", () => {
  it("are enough on their own", async () => {
    write("site/plugins.json", PLUGINS);
    write("site/themes.json", THEMES);
    await run({
      PACKAGE_SCANNER_WORKING_DIRECTORY: "site",
      PACKAGE_SCANNER_WORDPRESS_PLUGINS: "plugins.json",
      PACKAGE_SCANNER_WORDPRESS_THEMES: "themes.json",
    });

    expect(bodies).toEqual([{ wordpressPluginsContent: PLUGINS, wordpressThemesContent: THEMES }]);
    expect(readSummary()).toContain(
      "| WordPress plugins | 1 | 0 | 0 |\n| WordPress themes | 1 | 0 | 0 |",
    );
  });

  it("go along with a lockfile, and are not looked for", async () => {
    write("package-lock.json", "{ }");
    write("wp-plugins.json", PLUGINS);
    await run();
    await run({ PACKAGE_SCANNER_WORDPRESS_PLUGINS: "wp-plugins.json" });

    const npm = { lockfileContent: "{ }", manager: "npm" };
    expect(bodies).toEqual([npm, { ...npm, wordpressPluginsContent: PLUGINS }]);
  });

  it("can be in UTF-16, as PowerShell writes them", async () => {
    write("wp-plugins.json", Buffer.from(`\uFEFF${PLUGINS}`, "utf16le"));
    await run({ PACKAGE_SCANNER_WORDPRESS_PLUGINS: "wp-plugins.json" });

    expect(bodies).toEqual([{ wordpressPluginsContent: PLUGINS }]);
  });

  it.each([
    [{ PACKAGE_SCANNER_WORDPRESS_PLUGINS: "no.json" }, /wordpress-plugins file not found: /],
    [
      { PACKAGE_SCANNER_WORDPRESS_THEMES: "empty.json" },
      /wordpress-themes file is empty: .*"wp theme list --format=json" works/,
    ],
    [{ PACKAGE_SCANNER_WORDPRESS_THEMES: "../x.json" }, /wordpress-themes path must stay within/],
    [
      {
        PACKAGE_SCANNER_WORDPRESS_PLUGINS: "wp-plugins.json",
        PACKAGE_SCANNER_WORDPRESS_THEMES: "./wp-plugins.json",
      },
      /both name the same file/,
    ],
  ])("send nothing for %j", async (env, message) => {
    write("package-lock.json", "{ }");
    write("wp-plugins.json", PLUGINS);
    write("empty.json", " \n");

    await expect(run(env)).rejects.toThrow(message);
    expect(bodies).toEqual([]);
  });

  it("must be part of the answer, or the scan does not pass", async () => {
    write("wp-plugins.json", PLUGINS);
    answer.ecosystems = ["npm", "wordpress-themes"];

    await expect(run({ PACKAGE_SCANNER_WORDPRESS_PLUGINS: "wp-plugins.json" })).rejects.toThrow(
      /did not check the file of wordpress-plugins/,
    );
  });

  it("are named with their command when the service cannot read them", async () => {
    write("wp-themes.json", "name\tversion\n");
    const refuse = (message: string) => () =>
      Response.json({ code: "INVALID_WORDPRESS_LIST", message }, { status: 400 });
    const env = { PACKAGE_SCANNER_WORDPRESS_THEMES: "wp-themes.json" };

    respond = refuse("The file of wordpress-themes cannot be read.");
    await expect(run(env)).rejects.toThrow(
      'Error code: INVALID_WORDPRESS_LIST. The file of wordpress-themes must be the output of "wp theme list --format=json".',
    );
    respond = refuse("::error::x");
    await expect(run(env)).rejects.toThrow(/Error code: INVALID_WORDPRESS_LIST\.$/);
  });

  it("are saved to the project whose file is next to them or above", async () => {
    write("lists/wp-plugins.json", PLUGINS);
    write(".package-scanner.json", '{"project":"acme/site"}');
    answer.save = { status: "saved", url: "https://www.package-scanner.dev/teams/acme" };
    await run({
      PACKAGE_SCANNER_WORDPRESS_PLUGINS: "lists/wp-plugins.json",
      PACKAGE_SCANNER_SAVE_TO_PROJECT: "true",
      GITHUB_EVENT_NAME: "schedule",
      ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example/?v=1",
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request",
    });

    expect(bodies).toEqual([{ wordpressPluginsContent: PLUGINS, project: "acme/site" }]);
  });
});

describe("a vulnerable plugin", () => {
  const find = (vulnId: string, source: unknown) => ({
    packageName: "contact-form-7",
    ...FORM,
    severity: "CRITICAL",
    vulnId,
    source,
  });

  it("fails the step, with the fix and the notices of the source", async () => {
    write("wp-plugins.json", PLUGINS);
    answer.vulnerabilities = [
      find("CVE-2020-35489", { name: "Wordfence", url: RECORD, notices: NOTICES }),
      find("CVE-2023-6449", { name: "Wordfence", url: `${RECORD}-2`, notices: NOTICES }),
    ];
    answer.assessment = {
      actions: [
        {
          type: "update-package",
          name: "contact-form-7",
          ...FORM,
          targetVersion: "5.8.4",
          isDirect: true,
        },
      ],
    };

    await expect(run({ PACKAGE_SCANNER_WORDPRESS_PLUGINS: "wp-plugins.json" })).rejects.toThrow(
      "blocking vulnerabilities detected at or above high: 2",
    );
    expect(log).toEqual([
      "::error title=PackageScanner::Vulnerabilities at or above high: contact-form-7 5.3.1 (WordPress plugin). The log and the job summary tell the next steps.",
      "- contact-form-7 5.3.1 (WordPress plugin): critical vulnerability: CVE-2020-35489, CVE-2023-6449. Next step: update to 5.8.4.",
      `  Wordfence: ${RECORD}`,
      `  Wordfence: ${RECORD}-2`,
      "  Notice of Wordfence: Copyright 2012-2026 Defiant Inc. The license of Defiant. https://www.wordfence.com/terms/",
      "  Notice of Wordfence: Copyright 1999-2026 The MITRE Corporation",
    ]);
    expect(readSummary()).toContain(` [Wordfence](${RECORD}) [Wordfence](${RECORD}-2) |`);
    expect(readSummary().match(/Defiant Inc/g)).toHaveLength(1);
  });

  it("does not put an unusual address into a link", async () => {
    write("wp-plugins.json", PLUGINS);
    answer.vulnerabilities = [
      find("CVE-1", {
        name: "x",
        url: "https://x.example/a) [b](https://evil.example/",
        notices: [{ text: "Still shown" }],
      }),
      find("CVE-2", { url: RECORD, notices: [null, { text: 3 }, { text: "a\n::error::b" }] }),
    ];

    await expect(run({ PACKAGE_SCANNER_WORDPRESS_PLUGINS: "wp-plugins.json" })).rejects.toThrow(
      "blocking vulnerabilities",
    );
    expect(readSummary()).not.toContain("evil");
    expect(log.slice(-3)).toEqual([
      `  Source: ${RECORD}`,
      "  Notice of x: Still shown",
      "  Notice of Source: a ::error::b",
    ]);
  });
});
