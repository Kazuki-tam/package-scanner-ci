# PackageScanner GitHub Action Specification

Japanese version: [docs/API-SPEC.ja.md](API-SPEC.ja.md)

## 1. Purpose

This document describes the public behavior of the PackageScanner GitHub Action
contained in this repository.

The Action reads a repository's dependency manifest files, sends their contents
to the PackageScanner analysis endpoint, and exposes a small set of summary
outputs back to the workflow.

This repository is intended to be public, so this document focuses on the
Action's public contract:

- what files the Action reads
- what inputs and outputs it supports
- what data it sends
- when the step fails
- what consumers should rely on

It does not attempt to freeze the entire internal backend response schema.

## 2. Scope

This Action is a Composite Action that:

- resolves `package.json`, supported lockfiles, `composer.lock`, a file of Python, and the
  lists of WordPress plugins and themes from the checked-out workspace
- builds a JSON request for the PackageScanner service
- sends the request with HTTPS `POST`
- writes summary values to GitHub Actions outputs
- writes the packages that fail the step, and the next step for each, to the log and
  the job summary
- optionally fails the step when malware is detected

This Action does not perform package analysis locally.

It reports findings in packages of npm, Composer and PyPI, and in plugins and themes of
WordPress, which count alike in the outputs and for the failure of the step. The service also checks the declared
versions of Node.js, PHP, Python and WordPress (`runtime` in the response). The Action writes a
workflow warning and a job summary entry for those that need an update. They do
not change the outputs, and they do not fail the step. It ignores the check of the
package manager itself (`packageManagers`).

## 3. Supported Files

Supported files:

- `package.json`
- `package-lock.json`
- `pnpm-lock.yaml`
- `pnpm-lock.yml`
- `yarn.lock`
- `bun.lock`
- `composer.lock`, with the `.php-version` next to it
- `uv.lock`, `poetry.lock`, or `requirements.txt`, with the `.python-version` next to it
- the output of `wp plugin list --format=json` and `wp theme list --format=json`, only
  when `wordpress-plugins` and `wordpress-themes` name the files
- a Dockerfile, only when `dockerfile` names it

Not supported:

- `bun.lockb`
- `pyproject.toml`, `Pipfile.lock`, `pdm.lock`, and `pylock.toml`

Auto-detection order for the lockfile of npm, pnpm, Yarn, or Bun:

1. `package-lock.json`
2. `pnpm-lock.yaml`
3. `pnpm-lock.yml`
4. `yarn.lock`
5. `bun.lock`

Notes:

- If `lockfile` is omitted, the Action tries to auto-detect a supported lockfile
  under `working-directory`.
- If `package-json` is omitted, the Action reads `package.json` from
  `working-directory` when the file exists.
- If `composer-lock` is omitted, the Action reads the `composer.lock` in the
  directory of `lockfile`, or in `working-directory` when `lockfile` is omitted too,
  when the file exists. It is sent together with the files of npm, in one request.
- If `lockfile` names a `composer.lock`, the Action scans only that file. It then
  reads `package.json` only when `package-json` is set.
- If `python-lock` is omitted, the Action reads the first of `uv.lock`, `poetry.lock`,
  and `requirements.txt` that exists in the directory of `lockfile`, or in
  `working-directory` when `lockfile` is omitted too. `python-lock` can also name a
  file with another name, such as `requirements/prod.txt`.
- If `lockfile` names a `uv.lock`, a `poetry.lock`, or a file such as
  `requirements.txt` or `requirements-dev.txt`, the Action scans only that file. It
  then reads other files only when an input names them.
- A `requirements.txt` that no input names is left out when it holds no entry. When
  the service cannot read it, the Action leaves it out with a warning and scans the
  other files. Without other files, the step fails.
- The files of `wordpress-plugins` and `wordpress-themes` can have any name. They are
  scanned together with the other files, also when `lockfile` names a `composer.lock` or
  a file of Python. They can be in UTF-8, or in UTF-16 as PowerShell writes it.
- `composer.json` is not read.
- The Action requires at least one of `package.json`, a supported lockfile, a file of
  Python, or a list of WordPress.
- `working-directory`, `lockfile`, `package-json`, `composer-lock`, `python-lock`,
  `wordpress-plugins`, `wordpress-themes`, `dockerfile`, and `accepted-vulnerabilities` must resolve within the GitHub workspace. Absolute paths and traversal outside
  the workspace are rejected.
- A file that is a symbolic link must lead to a file of the same name, and no file
  is read from the `.git` directory. This also holds for the files the Action finds
  by itself, such as `composer.lock`, `.php-version` and `uv.lock`.
- A file larger than 4.5 MB is rejected before it is read.
- Requests do not follow redirects.

## 4. Runtime Requirements

- `actions/checkout` must run before this Action
- Node.js `20.19+` must be available on the runner
- On self-hosted runners, `node` must be on `PATH`
- The workflow must allow outbound HTTPS access to
  `https://www.package-scanner.dev`

## 5. Public Inputs

The following inputs are defined by `action.yml` and are part of the Action's
public interface.

| Name                                | Type                                         | Required | Default   | Description                                                                                                                                           |
| ----------------------------------- | -------------------------------------------- | -------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `working-directory`                 | string                                       | No       | `.`       | Base directory used to resolve `lockfile` and `package.json`.                                                                                         |
| `lockfile`                          | string                                       | No       | `""`      | Lockfile path relative to `working-directory`. Auto-detected when omitted.                                                                            |
| `package-json`                      | string                                       | No       | `""`      | `package.json` path relative to `working-directory`. Uses `package.json` when omitted.                                                                |
| `composer-lock`                     | string                                       | No       | `""`      | `composer.lock` path relative to `working-directory`. Uses the one next to the lockfile when omitted.                                                 |
| `python-lock`                       | string                                       | No       | `""`      | Path to a `uv.lock`, `poetry.lock`, or `requirements.txt`, relative to `working-directory`. Uses the first of them next to the lockfile when omitted. |
| `wordpress-plugins`                 | string                                       | No       | `""`      | Path to the output of `wp plugin list --format=json`, relative to `working-directory`. Only scanned when set.                                         |
| `wordpress-themes`                  | string                                       | No       | `""`      | Path to the output of `wp theme list --format=json`, relative to `working-directory`. Only scanned when set.                                          |
| `dockerfile`                        | string                                       | No       | `""`      | Dockerfile path relative to `working-directory`, to check the versions of Node.js, PHP, Python and WordPress. Never sent unless set.                  |
| `package-manager`                   | `npm \| pnpm \| yarn \| bun`                 | No       | `""`      | Optional override when the package manager cannot be inferred from the lockfile name.                                                                 |
| `fail-on-malware`                   | string                                       | No       | `"true"`  | If set to `"false"`, the step stays successful even when malware is detected.                                                                         |
| `fail-on-vulnerability-severity`    | `off \| low \| moderate \| high \| critical` | No       | `"high"`  | Lowest vulnerability severity that fails the step. `high` means `high` and `critical`.                                                                |
| `fail-on-unchecked-vulnerabilities` | string                                       | No       | `"false"` | If set to `"true"`, the step fails when vulnerabilities could not be checked for some packages. Otherwise it only warns.                              |
| `accepted-vulnerabilities`          | string                                       | No       | `""`      | Path to a JSON file, relative to `working-directory`, that lists accepted vulnerabilities. Accepted findings do not fail the step.                    |
| `enable-metadata-check`             | string                                       | No       | `"false"` | If set to `"true"`, requests additional npm metadata checks. Requires `package.json`.                                                                 |
| `save-to-project`                   | string                                       | No       | `"false"` | If set to `"true"`, saves the scan to a project of a PackageScanner team. A scan that cannot be saved only causes a warning.                          |

## 6. Public Outputs

The Action publishes the following outputs:

| Name                            | Type   | Description                                                                  |
| ------------------------------- | ------ | ---------------------------------------------------------------------------- |
| `analysis-id`                   | string | Analysis ID returned by the service                                          |
| `malware-count`                 | string | Number of malware findings                                                   |
| `vulnerability-count`           | string | Number of vulnerability findings                                             |
| `vulnerability-unknown-count`   | string | Number of unknown severity vulnerability findings                            |
| `vulnerability-low-count`       | string | Number of low severity vulnerability findings                                |
| `vulnerability-moderate-count`  | string | Number of moderate severity vulnerability findings                           |
| `vulnerability-high-count`      | string | Number of high severity vulnerability findings                               |
| `vulnerability-critical-count`  | string | Number of critical severity vulnerability findings                           |
| `vulnerability-unchecked-count` | string | Number of packages whose vulnerabilities could not be checked                |
| `vulnerability-accepted-count`  | string | Number of vulnerability findings accepted through `accepted-vulnerabilities` |
| `scan-url`                      | string | Address of the saved scan. Empty unless `save-to-project` saved it           |

Notes:

- These values are written through `GITHUB_OUTPUT`.
- `vulnerability-count` is derived from the response summary when available, and
  otherwise falls back to the length of the returned vulnerability list.
- `vulnerability-unchecked-count` covers packages the vulnerability database gave
  no answer for, and packages that count as private. They are not part of `vulnerability-count`. When it is above
  `0`, the Action also writes a workflow warning.
- `vulnerability-accepted-count` covers returned findings that the service marked
  as accepted. They are also part of `vulnerability-count` and the
  severity-specific counts.
- Severity-specific counts are derived from normalized vulnerability severities.
- When `GITHUB_STEP_SUMMARY` is available, the Action also writes a Markdown
  summary table for human-readable CI output. For a scan with a `composer.lock`, a
  file of Python or a list of WordPress, a second table counts the findings of each apart.
- The log and the summary list the malware, and the vulnerabilities that fail the step,
  with the next step for each package, up to 20 of each kind. For a vulnerability that
  Wordfence describes, the page of the record and the notices of its license follow. Their wording can change in
  any release, so use the outputs in scripts.

## 7. What the Action Sends

The Action sends a JSON request to:

- `POST https://www.package-scanner.dev/api/ci/analyze`

Request headers:

```http
Content-Type: application/json
Accept: application/json
```

Request body shape:

```json
{
  "lockfileContent": "string, optional",
  "manager": "npm | pnpm | yarn | bun, optional",
  "packageJsonContent": "string, optional",
  "composerLockContent": "string, optional",
  "phpVersionContent": "string, optional",
  "pythonLockContent": "string, optional",
  "pythonVersionContent": "string, optional",
  "wordpressPluginsContent": "string, optional",
  "wordpressThemesContent": "string, optional",
  "dockerfileContent": "string, optional",
  "options": {
    "enableMetadataCheck": true,
    "acceptedVulnerabilities": [
      {
        "id": "string",
        "package": "string, optional",
        "reason": "string",
        "expires": "YYYY-MM-DD"
      }
    ]
  }
}
```

With `save-to-project: "true"`, runs for `push`, `schedule`, and
`workflow_dispatch` send the same body with `project` to another address, which
scans and saves in one request:

- `POST https://www.package-scanner.dev/api/ci/scans`
- `Authorization: Bearer <token>`, with an OIDC token that the Action requests
  from GitHub. Its audience is the address above

The Action scans again without saving when it gets no token, or when that
address answers with a non-success status, not in time, not at all, or without a result. Without a project to save to, or for another
event, it scans without saving from the start.

Behavior:

- `lockfileContent` is included when a supported lockfile is found or explicitly
  provided
- `manager` is included together with `lockfileContent`
- `packageJsonContent` is included when `package.json` is found or explicitly
  provided
- `composerLockContent` is included when a `composer.lock` is found or explicitly
  provided
- `phpVersionContent` is the `.php-version` next to that `composer.lock`. It is
  included when the file exists and is not empty
- `pythonLockContent` is included when a file of Python is found or explicitly provided
- User names, passwords and queries are removed from the addresses in
  `lockfileContent`, `packageJsonContent`, `composerLockContent` and
  `pythonLockContent`
- `pythonVersionContent` is the `.python-version` next to that file. It is included when
  the file exists and is not empty
- `wordpressPluginsContent` and `wordpressThemesContent` are the files that
  `wordpress-plugins` and `wordpress-themes` name
- `dockerfileContent` is included only when `dockerfile` is set
- `options.enableMetadataCheck` is included only when
  `enable-metadata-check: "true"`
- `options.acceptedVulnerabilities` is the content of the
  `accepted-vulnerabilities` file. It is included only when the input is set and
  the list is not empty
- `options.privateScopes` comes from `.package-scanner.json`. It is included only
  with `save-to-project`, also when the scan is not saved. The scopes of all files
  from the directory of a lockfile up to the workspace count together
- `project` comes from the nearest of these files. One in a directory above the
  lockfiles is used only when no other lockfile is in that directory or below it,
  apart from `node_modules`, `vendor`, `.venv`, `venv` and
  `site-packages`. A `requirements.txt` counts as one only when the scan has a file like
  it. The scan is not saved when it is unclear
  which project is meant

Validation rules enforced by the Action before sending:

- At least one of `lockfileContent`, `packageJsonContent`,
  `composerLockContent`, `pythonLockContent`, `wordpressPluginsContent`, or
  `wordpressThemesContent` must exist
- If a lockfile is sent, the package manager must be known.
  `package-manager` is matched case-insensitively and must be `npm`, `pnpm`,
  `yarn`, or `bun`.
- If `accepted-vulnerabilities` is set, the file must exist and contain a JSON
  array. The service validates the entries.
- The Action aborts the analysis request after 120 seconds, including time
  spent reading the response body.
  Additional server-side validation may still apply.

Vulnerability failure threshold:

- The Action inspects returned vulnerability severities when available.
- Supported threshold values are `off`, `low`, `moderate`, `high`, and `critical`.
- The default threshold is `high`.
- Severity aliases are normalized so `medium` is treated as `moderate`.

Accepted vulnerabilities:

- Each entry has `id` (advisory ID or alias, case-insensitive), `reason` (1 to
  300 characters), `expires` (`YYYY-MM-DD`, valid until the end of that day in
  UTC), and optionally `package`. Without `package`, the entry applies to every
  package.
- The service rejects unknown fields, invalid values, IDs that start with `MAL-`,
  and lists with more than 200 entries.
- Accepted findings are left out of the vulnerability failure decision only.
  Malware and issues in Node.js, PHP, Python, WordPress, or the package manager itself cannot be accepted.
- The Action writes a workflow warning and a job summary entry for entries that
  expired or matched no finding.
- The Action does not fail when the response mentions neither accepted findings
  nor unused entries. This can be normal, for example when some packages could
  not be checked.
- On pull requests, the list comes from the pull request itself. Changes to the
  file need a human review, for example through CODEOWNERS.

## 8. Data Handling for Public Consumers

Because this repository is public, consumers should understand exactly what data
leaves their CI environment when this Action runs.

The Action may transmit:

- the contents of a supported lockfile
- the contents of `package.json`
- the contents of `composer.lock`, and of the `.php-version` next to it
- the contents of a `uv.lock`, `poetry.lock` or `requirements.txt`, and of the
  `.python-version` next to it
- the contents of the files that `wordpress-plugins` and `wordpress-themes` name
- the raw contents of the Dockerfile that `dockerfile` names
- the inferred or configured package manager
- the metadata-check flag
- the contents of the `accepted-vulnerabilities` file, including the reasons
- with `save-to-project`: `project` and `privateScopes` from
  `.package-scanner.json` and, for runs that can be saved, a short-lived token
  from GitHub that names the repository, the branch, and the run

User names, passwords and queries in addresses, such as the token in
`git+https://user:token@github.com/acme/app.git`, are removed from `package.json`
and the lockfiles before they are sent. Nothing else in them is looked at, so keep
secrets out of files that you commit.

The Action does not read arbitrary files outside the GitHub workspace.

This Action always sends dependency metadata to the hosted PackageScanner
service at `https://www.package-scanner.dev`.

## 9. Failure Conditions

The Action fails in the following situations:

- the configured lockfile path does not exist
- the configured `composer-lock` or `dockerfile` does not exist, or a
  `composer.lock` or that Dockerfile is empty
- `lockfile` and `composer-lock` both name a `composer.lock`
- the configured `python-lock` does not exist, or a file of Python is empty, apart from a
  `requirements.txt` that no input names
- `lockfile` and `python-lock` both name a file of Python
- the file that `wordpress-plugins` or `wordpress-themes` names does not exist or is
  empty, both name the same file, or the service cannot read one
- a list of WordPress was sent, and the response does not tell that it was checked
- a file of Python was sent, and the response does not tell that it was checked
- a `composer.lock` was sent, and the response does not tell that it was checked
- a lockfile is available but the package manager cannot be determined
- neither a supported lockfile, a file of Python, a list of WordPress, nor `package.json` is available
- the API returns a non-success status with either a JSON or non-JSON body
- the HTTP response is not valid JSON on an otherwise successful response
- a successful response is not a JSON object, or `malware`, `vulnerabilities`, or
  `unusedAcceptances` are present but are not arrays
- a successful response counts more vulnerabilities in its summary than it lists
- an input file is a symbolic link to a file of another name, leads into `.git`,
  or is larger than 4.5 MB
- `package-manager` is set to a value other than `npm`, `pnpm`, `yarn`, or `bun`
- the analysis request exceeds the 120 second timeout or fails before a
  response is received
- a vulnerability that is not accepted is returned at or above
  `fail-on-vulnerability-severity`
- the `accepted-vulnerabilities` file is missing, cannot be read, or is not a
  valid JSON array, or the service rejects one of its entries
- with `save-to-project`, `.package-scanner.json` is not a JSON object, has an
  invalid `privateScopes`, or leads out of the workspace. Everything else that
  prevents saving only causes a warning, or a notice for another branch or an older run
- malware is detected and `fail-on-malware` is not set to `"false"`
- vulnerabilities could not be checked for some packages and
  `fail-on-unchecked-vulnerabilities` is `"true"`

Representative error messages:

- `PackageScanner: lockfile not found: ...`
- `PackageScanner: composer.lock not found: ...`
- `PackageScanner: composer.lock is empty: ...`
- `PackageScanner: lockfile and composer-lock both name a composer.lock. Set only one of them.`
- `PackageScanner: file of Python not found: ...`
- `PackageScanner: uv.lock is empty: ...`
- `PackageScanner: lockfile and python-lock both name a file of Python. Set only one of them.`
- `PackageScanner: the service did not check the file of Python.`
- `PackageScanner: wordpress-plugins file not found: ...`
- `PackageScanner: wordpress-themes file is empty: ... Check that "wp theme list --format=json" works.`
- `PackageScanner: the service did not check the file of wordpress-plugins.`
- `PackageScanner: dockerfile not found or empty: ...`
- `PackageScanner: the service did not check composer.lock.`
- `PackageScanner: could not determine package manager. Set package-manager input (npm, pnpm, yarn, or bun).`
- `PackageScanner: no lockfile or package.json found. Commit a lockfile or package.json, or set inputs.`
- `PackageScanner: working-directory must stay within the GitHub workspace.`
- `PackageScanner: lockfile path must stay within the GitHub workspace.`
- `PackageScanner: request failed (500) with JSON response.`
- `PackageScanner: request failed (400) with JSON response. Error code: INVALID_LOCKFILE. The uv.lock could not be read.`
- `PackageScanner: request failed (502) with non-JSON response.`
- `PackageScanner: response was not valid JSON.`
- `PackageScanner: response JSON must be an object.`
- `PackageScanner: package-manager must be npm, pnpm, yarn, or bun. composer.lock, the files of Python and the lists of WordPress need none.`
- `PackageScanner: request timed out after 120000ms.`
- `PackageScanner: request failed before a response was received.`
- `PackageScanner: blocking vulnerabilities detected at or above high: 1`
- `PackageScanner: malicious packages detected: 1`
- `PackageScanner: vulnerabilities could not be checked for packages: 1`
- `PackageScanner: accepted-vulnerabilities file not found: ...`
- `PackageScanner: accepted-vulnerabilities file could not be read: ...`
- `PackageScanner: accepted-vulnerabilities file is not valid JSON: ...`
- `PackageScanner: accepted-vulnerabilities file must contain a JSON array: ...`
- `PackageScanner: accepted-vulnerabilities path must stay within the GitHub workspace.`
- `PackageScanner: the accepted-vulnerabilities list was rejected (400): ...`

## 10. Response Contract Used by the Action

The backend service may return more fields than the Action needs. For public
documentation, the stable contract is the subset the Action actually consumes.

The Action expects a JSON response that can provide:

```json
{
  "analysisId": "string",
  "malware": [],
  "vulnerabilities": [],
  "summary": {
    "total": 0,
    "vulnerabilityCount": 0,
    "vulnerabilityUncheckedCount": 0
  },
  "unusedAcceptances": [],
  "ecosystems": ["npm", "composer", "pypi", "wordpress-plugins", "wordpress-themes"],
  "isPartialRequirements": true,
  "assessment": { "actions": [], "handling": [] },
  "runtime": [],
  "save": { "status": "saved", "url": "string" }
}
```

The Action uses these values as follows:

- `analysisId` -> `analysis-id`
- `malware.length` -> `malware-count`. The step fails when the field is missing,
  because nothing is then known about malware
- `summary.vulnerabilityCount` when it is a non-negative integer, otherwise
  `vulnerabilities.length` -> `vulnerability-count`
- normalized severity buckets -> `vulnerability-unknown-count`,
  `vulnerability-low-count`, `vulnerability-moderate-count`,
  `vulnerability-high-count`, `vulnerability-critical-count`
- `summary.vulnerabilityUncheckedCount` when it is a non-negative integer,
  otherwise `0` -> `vulnerability-unchecked-count`. The service omits the field
  when every package was checked.
- number of `vulnerabilities` with an `accepted` object -> `vulnerability-accepted-count`
- `unusedAcceptances` -> workflow warning and job summary. The service omits the
  field when there is nothing to report.
- `details.issues` of a rejected request -> error message, only for issues about
  `options.acceptedVulnerabilities`
- `save` -> `scan-url` when `status` is `saved`. When it is `refused`, its `code`
  and `message` become a workflow warning or notice. Only `/api/ci/scans` sends the field
- `code` of a rejected request -> error message
- `ecosystems` -> tells that `composer.lock`, the file of Python and the lists of
  WordPress were checked. With `packages` and the findings, whose entries have the same
  names in `ecosystem` (none for npm), it makes the second table in the job summary
- `source` of a vulnerability -> the page of its record, and the notices of the license
  below the packages
- `isPartialRequirements` -> a workflow warning and a job summary entry, because a
  `requirements.txt` seems to name only the direct dependencies
- `assessment.actions` -> the next step for each package that is malware or fails the step.
  `assessment.handling` -> the rules below the packages. Without them, the packages are
  still listed. A name or version with unusual characters is not shown
- `runtime` -> a workflow warning and a job summary entry for entries with the
  `status` `update-required` or `end-of-life`
- `summary.total` -> console summary only, not a formal Action output

Consumers of this Action should rely on the documented outputs, not on the full
backend response schema.

## 11. Example Workflow

```yaml
permissions:
  contents: read

jobs:
  package-scanner:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false

      - id: scan
        uses: Kazuki-tam/package-scanner-ci@v1
        with:
          working-directory: "."
          fail-on-malware: "true"
          fail-on-vulnerability-severity: "high"
          enable-metadata-check: "false"

      - name: Print scan summary
        env:
          ANALYSIS_ID: ${{ steps.scan.outputs.analysis-id }}
          VULNERABILITY_UNKNOWN_COUNT: ${{ steps.scan.outputs.vulnerability-unknown-count }}
          VULNERABILITY_LOW_COUNT: ${{ steps.scan.outputs.vulnerability-low-count }}
          VULNERABILITY_MODERATE_COUNT: ${{ steps.scan.outputs.vulnerability-moderate-count }}
          VULNERABILITY_HIGH_COUNT: ${{ steps.scan.outputs.vulnerability-high-count }}
          VULNERABILITY_CRITICAL_COUNT: ${{ steps.scan.outputs.vulnerability-critical-count }}
        run: |
          echo "analysis=${ANALYSIS_ID}"
          echo "unknown=${VULNERABILITY_UNKNOWN_COUNT}"
          echo "low=${VULNERABILITY_LOW_COUNT}"
          echo "moderate=${VULNERABILITY_MODERATE_COUNT}"
          echo "high=${VULNERABILITY_HIGH_COUNT}"
          echo "critical=${VULNERABILITY_CRITICAL_COUNT}"
```

## 12. Compatibility and Versioning

- Consumers should reference a major tag such as
  `Kazuki-tam/package-scanner-ci@v1`
- Breaking changes should be released under a new major tag such as `v2`
- Backward-compatible changes may be released under the existing major series
- Public documentation should stay aligned with `action.yml` and the runtime
  behavior in `src/entrypoints/action.ts` and `src/application/run-package-scanner-action.ts`

## 13. Maintainer Notes

When updating this repository:

- treat `action.yml` inputs and outputs as the primary public API
- keep this document focused on consumer-visible behavior
- avoid documenting internal-only backend fields unless the Action truly depends
  on them
- update examples when adding or changing public inputs
