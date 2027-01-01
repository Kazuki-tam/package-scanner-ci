# PackageScanner GitHub Action

GitHub Action that checks the npm, Composer (PHP) and PyPI (Python) dependencies of
a repository for known malware and vulnerabilities, and the plugins and themes of a
WordPress site for known vulnerabilities, through the PackageScanner CI API.

Japanese docs:

- [README](README.ja.md)
- [Consumer Guide](docs/CONSUMER-GUIDE.ja.md)
- [API Spec](docs/API-SPEC.ja.md)

The hosted PackageScanner service is available at
`https://www.package-scanner.dev`, with a product overview at
`https://www.package-scanner.dev/ja`.

## What This Action Does

- reads `package.json`, a supported lockfile of npm, pnpm, Yarn or Bun,
  `composer.lock`, and a `uv.lock`, `poetry.lock` or `requirements.txt` from the
  checked-out workspace, and the lists of WordPress plugins and themes that you name
- sends their raw contents to `POST https://www.package-scanner.dev/api/ci/analyze`
- publishes `analysis-id`, `malware-count`, `vulnerability-count`, and
  severity-specific vulnerability counts
- warns when vulnerabilities could not be checked for some packages, and when a
  declared version of Node.js, PHP, Python or WordPress needs an update
- names the packages that fail the step in the log and the job summary, with the
  next step for each
- can accept known vulnerabilities, with a reason and an expiry date, so that
  they do not fail the step
- fails by default when malware or `high` / `critical` vulnerabilities are detected

This action does not perform dependency analysis locally. It acts as a thin CI
client for the PackageScanner service.

## Quick Start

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

      - name: Print scan summary
        env:
          ANALYSIS_ID: ${{ steps.scan.outputs.analysis-id }}
          MALWARE_COUNT: ${{ steps.scan.outputs.malware-count }}
          VULNERABILITY_COUNT: ${{ steps.scan.outputs.vulnerability-count }}
          VULNERABILITY_UNKNOWN_COUNT: ${{ steps.scan.outputs.vulnerability-unknown-count }}
          VULNERABILITY_LOW_COUNT: ${{ steps.scan.outputs.vulnerability-low-count }}
          VULNERABILITY_MODERATE_COUNT: ${{ steps.scan.outputs.vulnerability-moderate-count }}
          VULNERABILITY_HIGH_COUNT: ${{ steps.scan.outputs.vulnerability-high-count }}
          VULNERABILITY_CRITICAL_COUNT: ${{ steps.scan.outputs.vulnerability-critical-count }}
        run: |
          echo "analysis=${ANALYSIS_ID}"
          echo "malware=${MALWARE_COUNT}"
          echo "vulns=${VULNERABILITY_COUNT}"
          echo "unknown=${VULNERABILITY_UNKNOWN_COUNT}"
          echo "low=${VULNERABILITY_LOW_COUNT}"
          echo "moderate=${VULNERABILITY_MODERATE_COUNT}"
          echo "high=${VULNERABILITY_HIGH_COUNT}"
          echo "critical=${VULNERABILITY_CRITICAL_COUNT}"
```

A fuller workflow example is available in `examples/consumer-workflow.yml`.
For a step-by-step setup guide, see `docs/CONSUMER-GUIDE.md`.

### PHP Projects

A `composer.lock` next to the lockfile of npm, or in `working-directory`, is found
without any setting. A project with both, such as one with Laravel, is checked in
one step, with one result:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
```

See [Scan a PHP Project](docs/CONSUMER-GUIDE.md#scan-a-php-project) for lockfiles
in different directories, and for `composer.lock` alone.

### Python Projects

A `uv.lock`, `poetry.lock` or `requirements.txt` next to the lockfile of npm, or in
`working-directory`, is found without any setting. When there are several, the first
in this order is checked. It can stand alone, or next to the files of npm and
Composer.

A `requirements.txt` that somebody wrote by hand mostly names the direct
dependencies only. The action then warns that the others were not checked. See
[Scan a Python Project](docs/CONSUMER-GUIDE.md#scan-a-python-project).

### WordPress Sites

A site that has its plugins and themes in a `composer.lock` needs no setting. For any
other site, let [WP-CLI](https://wp-cli.org/) write the lists, and name the files:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    wordpress-plugins: "wordpress/wp-plugins.json"
    wordpress-themes: "wordpress/wp-themes.json"
```

They are checked for known vulnerabilities, not for malware. See
[Scan a WordPress Site](docs/CONSUMER-GUIDE.md#scan-a-wordpress-site) for how to make
the files.

## Inputs

| Input                               | Description                                                                                                                                                                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `working-directory`                 | Base directory for resolving lockfile and `package.json`. Default: `.`                                                                                                                                                           |
| `lockfile`                          | Optional lockfile path relative to `working-directory`. Auto-detects `package-lock.json`, `pnpm-lock.yaml`, `pnpm-lock.yml`, `yarn.lock`, or `bun.lock`. Set it to a `composer.lock` or a file of Python to scan only that file. |
| `package-json`                      | Optional `package.json` path relative to `working-directory`. Defaults to `package.json` when that file exists.                                                                                                                  |
| `composer-lock`                     | Optional `composer.lock` path relative to `working-directory`. Defaults to the one next to the lockfile, or in `working-directory`, when it exists.                                                                              |
| `python-lock`                       | Optional path to a `uv.lock`, `poetry.lock` or `requirements.txt`, relative to `working-directory`. Defaults to the first of them next to the lockfile, or in `working-directory`.                                               |
| `wordpress-plugins`                 | Optional path to the output of `wp plugin list --format=json`, relative to `working-directory`. Only scanned when set.                                                                                                           |
| `wordpress-themes`                  | The same for `wp theme list --format=json`.                                                                                                                                                                                      |
| `dockerfile`                        | Optional Dockerfile path relative to `working-directory`, to check the versions of Node.js, PHP, Python and WordPress in its base images. Never sent unless set.                                                                 |
| `package-manager`                   | `npm`, `pnpm`, `yarn`, or `bun` when it cannot be inferred from the lockfile name.                                                                                                                                               |
| `fail-on-malware`                   | Set to `false` to keep the step green even when malware is found. Default: `true`.                                                                                                                                               |
| `fail-on-vulnerability-severity`    | Lowest vulnerability severity that fails the step: `off`, `low`, `moderate`, `high`, or `critical`. Default: `high`.                                                                                                             |
| `fail-on-unchecked-vulnerabilities` | Set to `true` to fail the step when vulnerabilities could not be checked for some packages. By default the step only warns. Default: `false`.                                                                                    |
| `accepted-vulnerabilities`          | Optional path to a JSON file, relative to `working-directory`, that lists accepted vulnerabilities. They are still reported but do not fail the step.                                                                            |
| `enable-metadata-check`             | Set to `true` to include npm metadata checks. Requires `package.json`. Default: `false`.                                                                                                                                         |
| `save-to-project`                   | Set to `true` to [save the scan](#saving-scans-to-a-project) to a project of your PackageScanner team. Default: `false`.                                                                                                         |

## Outputs

- `analysis-id`
- `malware-count`
- `vulnerability-count`
- `vulnerability-unknown-count`
- `vulnerability-low-count`
- `vulnerability-moderate-count`
- `vulnerability-high-count`
- `vulnerability-critical-count`
- `vulnerability-unchecked-count`
- `vulnerability-accepted-count`
- `scan-url` (only when `save-to-project` saved the scan)

The action also writes a Markdown summary to the GitHub Actions job summary when
`GITHUB_STEP_SUMMARY` is available.

Example PR comment usage:

```yaml
- uses: actions/github-script@v7
  if: github.event_name == 'pull_request'
  env:
    MALWARE_COUNT: ${{ steps.scan.outputs.malware-count }}
    VULNERABILITY_UNKNOWN_COUNT: ${{ steps.scan.outputs.vulnerability-unknown-count }}
    VULNERABILITY_LOW_COUNT: ${{ steps.scan.outputs.vulnerability-low-count }}
    VULNERABILITY_MODERATE_COUNT: ${{ steps.scan.outputs.vulnerability-moderate-count }}
    VULNERABILITY_HIGH_COUNT: ${{ steps.scan.outputs.vulnerability-high-count }}
    VULNERABILITY_CRITICAL_COUNT: ${{ steps.scan.outputs.vulnerability-critical-count }}
    VULNERABILITY_UNCHECKED_COUNT: ${{ steps.scan.outputs.vulnerability-unchecked-count }}
    VULNERABILITY_ACCEPTED_COUNT: ${{ steps.scan.outputs.vulnerability-accepted-count }}
  with:
    script: |
      const body = [
        "## PackageScanner",
        `- Malware: ${process.env.MALWARE_COUNT}`,
        `- Unknown: ${process.env.VULNERABILITY_UNKNOWN_COUNT}`,
        `- Low: ${process.env.VULNERABILITY_LOW_COUNT}`,
        `- Moderate: ${process.env.VULNERABILITY_MODERATE_COUNT}`,
        `- High: ${process.env.VULNERABILITY_HIGH_COUNT}`,
        `- Critical: ${process.env.VULNERABILITY_CRITICAL_COUNT}`,
        `- Not checked: ${process.env.VULNERABILITY_UNCHECKED_COUNT}`,
        `- Accepted: ${process.env.VULNERABILITY_ACCEPTED_COUNT}`,
      ].join("\n");
      await github.rest.issues.createComment({
        owner: context.repo.owner,
        repo: context.repo.repo,
        issue_number: context.issue.number,
        body,
      });
```

## Failure Behavior

By default, the action fails the step when either of the following is true:

- malware findings are present
- at least one vulnerability has severity `high` or `critical`

Packages from npm, Composer and PyPI, and the plugins and themes of WordPress, count alike.

The log and the job summary then name the packages, malware first, with the next
step for each:

```text
Error: Malware: num2words 0.5.15 (PyPI). Do not install from this lockfile. The log and the job summary tell the next steps.
- num2words 0.5.15 (PyPI), direct dependency: malware: MAL-2025-6794. Next step: replace it with exactly 0.5.14.
  Do: Deal with malware before any vulnerability.
  Never: Do not install the malicious release, or anything from a lockfile that has it.
  Tell a person: Report it at once, even if you can fix it.
```

The lines with `Do`, `Never` and `Tell a person` come from the service, shortened
here. They are the same that agents get through MCP and the API, so an agent that
reads the failed run knows that malware has to go, and that a vulnerability needs
an update. Up to 20 packages of each kind are listed. Vulnerabilities of WordPress
plugins and themes come from Wordfence, so the page of each record and the notices
of its license follow.

You can tune vulnerability-based failures with `fail-on-vulnerability-severity`:

- `off`: never fail because of vulnerabilities
- `low`: fail on any vulnerability, also one without a known severity
- `moderate`: fail on `moderate`, `high`, or `critical`
- `high`: fail on `high` or `critical`
- `critical`: fail only on `critical`

### Node.js, PHP, Python, WordPress And The Package Manager

The action warns when a declared version of Node.js, PHP, Python or WordPress lacks security fixes or
gets no more of them. This never fails the step. A version that could not be
judged causes no warning. The versions come from:

- PHP: the `.php-version` next to `composer.lock`, and the base images of the
  Dockerfile that `dockerfile` names. The range in `composer.lock`, such as
  `^8.2`, tells what the project accepts, not what runs
- Python: the `.python-version` next to the file of Python, and the same Dockerfile.
  The range in a `uv.lock` or `poetry.lock` tells what the project accepts
- WordPress itself: a `composer.lock` that installs it, and the same Dockerfile.
  Its plugins and themes are [packages of their own](#wordpress-sites)
- Node.js: `package.json`, and the same Dockerfile

Set `dockerfile` only when the file holds no secrets, for example in `ENV` or
`ARG`, because it is sent to PackageScanner. It is never sent otherwise.

The PackageScanner service also checks the package manager itself (npm, pnpm,
Yarn 1, Bun), but this action does not report the result. To see it, add your
files on [the upload page](https://www.package-scanner.dev/upload) or scan them
through [MCP](https://www.package-scanner.dev/guide/mcp).

### Packages That Could Not Be Checked

If the vulnerability database does not respond, PackageScanner cannot tell
whether the affected packages have vulnerabilities. They are not counted in
`vulnerability-count`, so `vulnerability-count: 0` alone does not mean the scan
is clean. The same goes for a package whose version is no published release, such
as `dev-main` of Composer, or a range such as `requests>=2` in a
`requirements.txt`. The action writes a warning to the workflow run and the job summary,
and sets `vulnerability-unchecked-count`. Malware checks are not affected.

The step still passes by default, so that a database outage does not stop your
CI. Set `fail-on-unchecked-vulnerabilities: "true"` to fail it instead.

### Accepting Vulnerabilities

When you decide to accept a vulnerability, for example because no fixed version
exists, list it in a JSON file and set `accepted-vulnerabilities` to its path:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    accepted-vulnerabilities: ".github/accepted-vulnerabilities.json"
```

```json
[
  {
    "id": "GHSA-xxxx-xxxx-xxxx",
    "package": "example",
    "reason": "Only used by the build",
    "expires": "2027-03-31"
  }
]
```

Accepted findings do not fail the step until the end of the `expires` date
(UTC). They still count in `vulnerability-count` and the severity counts, and
`vulnerability-accepted-count` tells how many there are. Malware cannot be
accepted.

On pull requests, the action reads the list from the pull request itself, so
anyone who can open one can also propose accepting a vulnerability. Require a
human review for changes to this file, for example with CODEOWNERS.

See [Accept a Vulnerability](docs/CONSUMER-GUIDE.md#accept-a-vulnerability) for
the file format, the warnings, and a CODEOWNERS example.

### Saving Scans To A Project

A team can keep the scans of a branch in a project on PackageScanner:

1. Link the repository and the branch on the page of the project.
2. Commit the `.package-scanner.json` shown there next to the lockfile. It holds
   no secret. In a directory above, it only counts when no other app of the
   repository has a lockfile there or below.
3. Give the job the permission `id-token: write`, and set `save-to-project`:

```yaml
on:
  pull_request:
  push:
    branches:
      - main

permissions:
  contents: read
  id-token: write

jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false

      - id: scan
        uses: Kazuki-tam/package-scanner-ci@v1
        with:
          save-to-project: "true"
```

There is no secret to store. GitHub signs a token for each run, which tells the
service the repository and the branch. Only `push`, `schedule`, and
`workflow_dispatch` runs on the linked branch are saved. Pull requests are only
checked.

PackageScanner checks the packages of the latest saved scan again every day, so
you need no scheduled workflow to hear of new vulnerabilities and malware.

A scan that cannot be saved only causes a warning. The result of the scan alone
decides whether the step passes, and a scan that fails the step is saved too.
On pull requests, the action reads `privateScopes` from the pull request itself.
Whoever opens one can add a scope, so that a package is only compared with the
malware list. The step warns and names the scopes. Require a human review for
changes to `.package-scanner.json`, for example with CODEOWNERS.

See [Save Scans to a Project](docs/CONSUMER-GUIDE.md#save-scans-to-a-project).

### Using The Outputs

These severity-specific outputs make it easy to drive PR comments, Slack
notifications, or custom deployment gates from workflow logic.

## Data Sent To PackageScanner

When this action runs, it may transmit:

- the contents of a supported lockfile
- the contents of `package.json`
- the contents of `composer.lock`, and of the `.php-version` next to it
- the contents of a `uv.lock`, `poetry.lock` or `requirements.txt`, and of the
  `.python-version` next to it
- the contents of the files that `wordpress-plugins` and `wordpress-themes` name
- the raw contents of the Dockerfile that `dockerfile` names
- the inferred or configured package manager
- the `enable-metadata-check` flag
- the contents of the `accepted-vulnerabilities` file, including the reasons
- with `save-to-project`: `project` and `privateScopes` from
  `.package-scanner.json` and, for runs that can be saved, a short-lived token
  from GitHub that names the repository, the branch, and the run

User names, passwords and queries in addresses, such as the token in
`git+https://user:token@github.com/acme/app.git`, are removed from `package.json`
and the lockfiles before they are sent. Nothing else in them is looked at, so keep
secrets out of files that you commit.

This action always sends data to the hosted PackageScanner service at
`https://www.package-scanner.dev`.

For safety, `working-directory`, `lockfile`, `package-json`, `composer-lock`,
`python-lock`, `wordpress-plugins`, `wordpress-themes`, `dockerfile`, and `accepted-vulnerabilities` must resolve within the checked-out GitHub workspace.
Absolute paths and traversal outside the workspace are rejected. A symbolic link must lead
to a file of the same name, and nothing is read from `.git`.

## Requirements

- run `actions/checkout` before this action so repository files are available
- ensure `node` is available on `PATH` on self-hosted runners
- use Node `20.19+` because the runtime relies on the built-in Fetch API
- allow outbound HTTPS access to `https://www.package-scanner.dev`
- expect analysis requests to fail if the hosted API does not respond within 120 seconds

## Public Contract

The primary public interface of this repository is the GitHub Action declared in
`action.yml`.

Consumer-facing behavior is documented in:

- `action.yml`
- `docs/CONSUMER-GUIDE.md`
- `docs/API-SPEC.md`
- `examples/consumer-workflow.yml`

The TypeScript source under `src/` is organized for maintainability, but it is
not the compatibility contract that workflow consumers should target directly.

## Local Development

```bash
pnpm install
pnpm run check
pnpm run build
```

Tooling used in this repository:

- TypeScript in `strict` mode
- Vitest for unit tests
- Oxc (`oxlint` and `oxfmt`) for linting and formatting

## Repository Layout

- `action.yml`: action metadata and public inputs/outputs
- `src/entrypoints`: runtime entrypoints
- `src/application`: action orchestration logic
- `src/domain`: lockfile detection and package-manager rules
- `src/infrastructure`: file resolution, API request shaping, output handling
- `src/support`: small dependency-injection helpers for tests
- `dist/`: compiled JavaScript committed for GitHub Actions runtime use
- `docs/`: consumer-facing behavior and maintenance docs
- `examples/`: copy-paste workflow examples

## Maintainers

To publish a release:

1. Set `version` in `package.json` to the next semantic version.
2. Move the `[Unreleased]` entries in `CHANGELOG.md` into a dated section for
   that version.
3. Run `pnpm run check`.
4. Run `pnpm run build` and review the generated `dist/` changes.
5. Merge the release pull request.
6. Create an annotated `vX.Y.Z` tag on the merge commit and publish a GitHub
   release from the matching `CHANGELOG.md` section.
7. Move the major tag such as `v1` to the same commit.

Additional maintainer guidance:

- `CONTRIBUTING.md`
- `SECURITY.md`
- `CHANGELOG.md`
