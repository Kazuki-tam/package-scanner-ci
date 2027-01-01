# PackageScanner Consumer Guide

Japanese version: [docs/CONSUMER-GUIDE.ja.md](CONSUMER-GUIDE.ja.md)

This guide is for teams who want to use the public PackageScanner GitHub Action
from their own repositories.

If you need the formal public contract, see `action.yml` and `docs/API-SPEC.md`.
This document focuses on practical setup and day-to-day usage.

## What You Get

When this Action runs in your workflow, it:

- reads a supported lockfile and/or `package.json` from your repository
- sends that dependency metadata to the hosted PackageScanner service
- exposes scan summary values as GitHub Actions outputs
- can fail the workflow when malware or blocking vulnerabilities are found, and then
  names the packages and the next steps in the log

Supported lockfiles:

- `package-lock.json`
- `pnpm-lock.yaml`
- `pnpm-lock.yml`
- `yarn.lock`
- `bun.lock`
- `composer.lock` (PHP)
- `uv.lock`, `poetry.lock` or `requirements.txt` (Python)

For a WordPress site without Composer, it reads [the lists of WP-CLI](#scan-a-wordpress-site).

## Before You Add It

Make sure your workflow environment can satisfy the following:

- `actions/checkout` runs before this Action
- the runner has Node.js `20.19+`
- the runner can reach `https://www.package-scanner.dev` over HTTPS

For most GitHub-hosted runners, no extra setup is required beyond checkout.

## Minimal Setup

Use the Action in a workflow that scans your dependency files whenever they
change:

```yaml
name: PackageScanner

on:
  pull_request:
    paths:
      - "package.json"
      - "package-lock.json"
      - "pnpm-lock.yaml"
      - "pnpm-lock.yml"
      - "yarn.lock"
      - "bun.lock"
      - "composer.lock"
      - ".php-version"
      - "uv.lock"
      - "poetry.lock"
      - "requirements.txt"
      - ".python-version"

permissions:
  contents: read

jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false

      - id: scan
        uses: Kazuki-tam/package-scanner-ci@v1
```

By default, the Action:

- auto-detects a supported lockfile under the repository root
- reads the `composer.lock` next to it, or alone, when it exists
- reads the `uv.lock`, `poetry.lock` or `requirements.txt` next to it, or alone, when
  one exists
- reads `package.json` when it exists
- fails when malware is found
- fails when a vulnerability with severity `high` or `critical` is found
- warns, but does not fail, when vulnerabilities could not be checked for some
  packages

## Common Configuration

Use `with:` inputs when your repository layout or policy needs something more
specific.

### Scan a Subdirectory

This is the most common setup for monorepos or app-in-subfolder repositories:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    working-directory: "apps/web"
```

### Provide an Explicit Lockfile

Use this when auto-detection is not enough or when you want to be explicit:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    working-directory: "."
    lockfile: "pnpm-lock.yaml"
```

### Scan a PHP Project

A `composer.lock` needs no setting when it is in the repository root or in
`working-directory`. When the project has a lockfile of npm too, such as one with
Laravel, both are checked in one step and make one result: the counts, the failure
of the step, and a scan saved to a project cover both. The job summary also counts
them apart.

Name the files when they are in different directories:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "frontend/package-lock.json"
    package-json: "frontend/package.json"
    composer-lock: "backend/composer.lock"
```

To scan only the PHP packages, set `lockfile` to the `composer.lock`. The action
then leaves out the files of npm:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "composer.lock"
```

The packages of Composer are checked for known malware and vulnerabilities. The
metadata check is for npm only.

### Scan a Python Project

A `uv.lock`, `poetry.lock` or `requirements.txt` needs no setting when it is in the
repository root or in `working-directory`. When there are several, the first in this
order is checked. A project with files of npm or Composer too is checked in one step,
and makes one result.

Name the file when it is in another directory, or has another name:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "frontend/package-lock.json"
    package-json: "frontend/package.json"
    python-lock: "backend/uv.lock"
```

To scan only the Python packages, set `lockfile` to the file. The action then leaves
out the files of npm and Composer:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "uv.lock"
```

Good to know:

- A `requirements.txt` that somebody wrote by hand mostly names the direct
  dependencies only. The action then warns that the others were not checked. Commit
  a `uv.lock` or a `poetry.lock`, or the output of `uv export` or pip-compile, to have
  all of them checked.
- An entry without an exact version, such as `requests>=2`, counts as not checked.
- A `requirements.txt` that the action found by itself and that the service cannot
  read, for example because it only refers to other files with `-r`, does not fail the
  scan of npm and Composer. The action leaves it out with a warning. Set `python-lock`
  to the file that names the packages.
- User names, passwords and queries in the addresses of the file, as in
  `--extra-index-url https://user:password@host/simple`, are removed before it is
  sent. Still, keep secrets out of files that you commit.
- `pyproject.toml`, `Pipfile.lock`, `pdm.lock` and `pylock.toml` are not supported yet.

The packages of PyPI are checked for known malware and vulnerabilities. The metadata
check is for npm only.

### Scan a WordPress Site

Most known vulnerabilities of WordPress sites are in plugins. When the site is managed
with Composer, its plugins and themes are packages of the `composer.lock`, such as
`wpackagist-plugin/contact-form-7`, and need no setting.

For any other site, [WP-CLI](https://wp-cli.org/) writes the lists. Run it in the folder
of the site, and keep the files out of that folder, where any visitor could open them:

```bash
wp plugin list --format=json > ~/wp-plugins.json
wp theme list --format=json > ~/wp-themes.json
```

Commit the files, for example in a directory `wordpress`, and name them. One of the two
is enough:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    wordpress-plugins: "wordpress/wp-plugins.json"
    wordpress-themes: "wordpress/wp-themes.json"
```

Committed lists only tell what was installed when you made them, so make them again
after every change to the site. When the job can reach the site over SSH, it can make
them itself:

```yaml
- name: List the plugins and themes
  run: |
    mkdir -p wordpress
    ssh "$SITE" 'cd /var/www/site && wp plugin list --format=json' > wordpress/wp-plugins.json
    ssh "$SITE" 'cd /var/www/site && wp theme list --format=json' > wordpress/wp-themes.json
  env:
    SITE: "deploy@example.com"
```

Good to know:

- Plugins and themes are checked for known vulnerabilities only. No list has the malware
  among them.
- Inactive ones are checked too, because their files can still be reached.
- One that has no record counts as fine. Nothing may be known of a plugin that is not
  on WordPress.org, such as your own.
- The lists are checked together with the lockfiles that the action finds. To check
  only the lists, set `working-directory` to a directory that holds nothing else.
- The lists tell which versions a site runs, so do not commit them to a public
  repository.
- The vulnerabilities come from [Wordfence Intelligence](https://www.wordfence.com/threat-intel/).
  Keep the notices of its license when you copy a finding from the log or the summary.

### Check the Version of Node.js, PHP, Python or WordPress

The action warns when the declared version of Node.js, PHP, Python or WordPress needs an update. It
does not fail the step. The version of PHP comes from the `.php-version` next to
`composer.lock`, the one of Python from the `.python-version` next to its lockfile, and
the one of Node.js from `package.json`. The version of WordPress itself comes from a
`composer.lock` that installs it, not from the lists of plugins and themes. To check the base
images of a Dockerfile as well, name it:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    dockerfile: "Dockerfile"
```

The Dockerfile is sent to PackageScanner. Check first that it holds no secrets, for
example in `ENV` or `ARG`.

### Override the Package Manager

Normally the Action infers this from the lockfile name. Set it manually only
when inference is not possible for your setup:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "custom/path/to/lockfile"
    package-manager: "pnpm"
```

### Change the Failure Threshold

The `fail-on-vulnerability-severity` input controls which vulnerabilities should
fail the step:

- `off`: never fail because of vulnerabilities
- `low`: fail on any vulnerability
- `moderate`: fail on `moderate`, `high`, or `critical`
- `high`: fail on `high` or `critical`
- `critical`: fail only on `critical`

Example:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    fail-on-vulnerability-severity: "critical"
```

If you want the scan to report malware without blocking the workflow, set:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    fail-on-malware: "false"
```

### Fail When Packages Could Not Be Checked

If the vulnerability database does not respond, PackageScanner cannot tell
whether the affected packages have vulnerabilities. They are not counted in
`vulnerability-count`, so `vulnerability-count: 0` alone does not mean the scan
is clean. The same goes for a package whose version is no published release, such
as `dev-main` of Composer, or a range such as `requests>=2` in a
`requirements.txt`. The action writes a warning to the workflow run and the job summary,
and sets `vulnerability-unchecked-count`. Malware checks are not affected.

The step still passes by default, so that a database outage does not stop your
CI.

If your policy requires a complete scan, set:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    fail-on-unchecked-vulnerabilities: "true"
```

### Accept a Vulnerability

Some vulnerabilities have no fixed version, or do not affect how you use the
package. Once your team decides to accept one, list it in a JSON file, so that
it does not fail every run:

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

| Field     | Required | Description                                                                                                     |
| --------- | -------- | --------------------------------------------------------------------------------------------------------------- |
| `id`      | Yes      | Advisory ID, or an alias such as a CVE ID. Case-insensitive. IDs that start with `MAL-` (malware) are rejected. |
| `package` | No       | Package name, for Composer as `vendor/name`. If omitted, the entry applies to every package.                    |
| `reason`  | Yes      | Why the vulnerability is accepted, in 1 to 300 characters.                                                      |
| `expires` | Yes      | Last day the entry is valid, as `YYYY-MM-DD`. It applies until the end of that day in UTC.                      |

The list can have up to 200 entries, and other field names are rejected.

Then point the Action at the file. The path is relative to `working-directory`
and must stay inside it:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    accepted-vulnerabilities: ".github/accepted-vulnerabilities.json"
```

What changes:

- accepted findings do not fail the step
- they stay in `vulnerability-count` and the severity counts, and
  `vulnerability-accepted-count` tells how many there are
- malware and issues in Node.js or the package manager itself cannot be accepted

The Action warns in the workflow run and the job summary about entries that had
no effect:

- expired entries: the findings count again, and can fail the step
- entries that matched no finding: you can remove them. They are reported only
  when every package they could apply to was checked

**Require a review for this file.** On pull requests, the Action reads the list
from the pull request itself. A pull request can therefore add a vulnerable
package and accept its vulnerability at the same time, and still pass. Make sure
that a person reviews every change to the file, and to the workflow that points
at it. For example, add both to `.github/CODEOWNERS`, and turn on "Require review
from Code Owners" for the branch:

```text
/.github/accepted-vulnerabilities.json @your-org/security-team
/.github/workflows/ @your-org/security-team
/.github/CODEOWNERS @your-org/security-team
```

If your workflow uses `paths` filters, add this file to them, so that a change
to the list runs the scan.

The file is sent to PackageScanner together with your dependency files, so do
not put confidential information in `reason`.

### Enable Metadata Checks

Set `enable-metadata-check: "true"` to request additional npm metadata checks.
This requires `package.json` to be included in the scan request.

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    enable-metadata-check: "true"
```

### Save Scans to a Project

With a team on PackageScanner, the scans of a branch can be kept in a project,
where the team sees what changed since the scan before.

1. On the page of the project, link the repository and the branch. You need to be
   an owner or a member of the team.
2. Commit the `.package-scanner.json` shown on that page:

   ```json
   {
     "$schema": "https://www.package-scanner.dev/schemas/project.json",
     "project": "team-id/project-id"
   }
   ```

   Put it next to the lockfile. An app in several languages has one project, and
   one file. In a monorepo, each app needs its own. A file in a directory above is
   used only when no other app has a lockfile in that directory or below it, because
   the action could not tell which app it is for. It then warns, and does not save
   the scan. Lockfiles in `node_modules`, `vendor`, `.venv`, `venv` and
   `site-packages` do not count. A `requirements.txt` counts only when the scanned app
   has one too.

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

Good to know:

- PackageScanner checks the packages of the latest saved scan again every day, so
  you need no scheduled workflow to hear of new vulnerabilities and malware. The
  check knows the dependencies as of that scan, which a run on every `push` keeps
  up to date. It stops when no scan has been saved for 90 days.
- Only `push`, `schedule`, and `workflow_dispatch` runs on the linked branch are
  saved. Runs for other events, such as `pull_request`, are only checked, because
  they can hold changes that are not on the branch.
- `id-token: write` lets the job ask GitHub for a signed token that tells which
  repository and branch it runs for. It gives no write access to the repository.
- The first saved scan ties the project to the ID of the repository. It can then
  be renamed, but a new repository with the same name is refused. Remove the link
  and add it again if you made the repository anew or gave it to another owner.
- `scan-url` is the address of the saved scan. The job summary links to it.
- A scan that cannot be saved only causes a warning, and the result of the scan
  decides whether the step passes.
- `privateScopes` in the file lists scopes such as `@acme`, whose package names
  the service sends to no one else. For Composer, `@acme` stands for the packages
  whose names start with `acme/`, and for Python those that start with `acme-`, which
  are not checked for malware either. The scopes of every file from the directory of the
  lockfile up to the root of the repository count. These packages count as not checked, so do
  not combine them with `fail-on-unchecked-vulnerabilities`. The step fails when
  the file is not valid JSON or a scope is not valid, because these names would
  otherwise be sent.
- On pull requests, the file comes from the pull request itself. Whoever opens one
  can add a scope, so that a package is only compared with the malware list. The
  step warns and names the scopes. Require a human review for changes to the file,
  for example by adding `.package-scanner.json` to CODEOWNERS.
- An older run cannot replace the scan of a newer one. If you run it again, it is
  only checked, with a notice.
- Browsers can take away the dot at the start of the name when you download
  `.package-scanner.json`. Put it back before you commit the file.

## Using the Outputs

The Action exposes the following outputs:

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

You can use them in later steps for reporting or workflow decisions.

Example:

```yaml
- name: Print scan summary
  env:
    ANALYSIS_ID: ${{ steps.scan.outputs.analysis-id }}
    MALWARE_COUNT: ${{ steps.scan.outputs.malware-count }}
    VULNERABILITY_COUNT: ${{ steps.scan.outputs.vulnerability-count }}
    VULNERABILITY_UNKNOWN_COUNT: ${{ steps.scan.outputs.vulnerability-unknown-count }}
    VULNERABILITY_HIGH_COUNT: ${{ steps.scan.outputs.vulnerability-high-count }}
    VULNERABILITY_CRITICAL_COUNT: ${{ steps.scan.outputs.vulnerability-critical-count }}
    VULNERABILITY_UNCHECKED_COUNT: ${{ steps.scan.outputs.vulnerability-unchecked-count }}
    VULNERABILITY_ACCEPTED_COUNT: ${{ steps.scan.outputs.vulnerability-accepted-count }}
  run: |
    echo "analysis=${ANALYSIS_ID}"
    echo "malware=${MALWARE_COUNT}"
    echo "vulns=${VULNERABILITY_COUNT}"
    echo "unknown=${VULNERABILITY_UNKNOWN_COUNT}"
    echo "high=${VULNERABILITY_HIGH_COUNT}"
    echo "critical=${VULNERABILITY_CRITICAL_COUNT}"
    echo "unchecked=${VULNERABILITY_UNCHECKED_COUNT}"
    echo "accepted=${VULNERABILITY_ACCEPTED_COUNT}"
```

The Action also writes a Markdown summary to the GitHub Actions job summary when
`GITHUB_STEP_SUMMARY` is available.

## Example: Monorepo Package Scan

```yaml
name: PackageScanner

on:
  pull_request:
    paths:
      - "apps/web/package.json"
      - "apps/web/pnpm-lock.yaml"

permissions:
  contents: read

jobs:
  scan-web:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false

      - id: scan
        uses: Kazuki-tam/package-scanner-ci@v1
        with:
          working-directory: "apps/web"
          fail-on-vulnerability-severity: "high"
          enable-metadata-check: "true"
```

## Example: Daily Scheduled Scan

This is useful when you want to catch newly disclosed malware or
vulnerabilities even if your lockfile has not changed recently.

You do not need it for that if you [save the scans to a project](#save-scans-to-a-project),
because PackageScanner then checks the latest one again every day. Keep it if a
workflow should fail when something is found, or to have the versions of
languages and package managers checked again, which the daily check leaves out:

```yaml
name: PackageScanner Daily Check

on:
  schedule:
    - cron: "0 3 * * *"
  workflow_dispatch:

permissions:
  contents: read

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
          fail-on-vulnerability-severity: "high"
          enable-metadata-check: "true"
```

GitHub Actions `schedule` uses UTC. Adjust the cron expression to match the
time window that makes sense for your team.

## What Data Leaves Your Repository

This Action is a thin client for the hosted PackageScanner service. It does not
analyze dependencies locally.

When it runs, it may send:

- the contents of a supported lockfile
- the contents of `package.json`
- the contents of `composer.lock`, and of the `.php-version` next to it
- the contents of a `uv.lock`, `poetry.lock` or `requirements.txt`, and of the
  `.python-version` next to it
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

Paths must stay within the checked-out GitHub workspace. Absolute paths and
path traversal outside the workspace are rejected.

## Troubleshooting

### No files were found

If the Action reports that no lockfile or `package.json` was found:

- confirm `actions/checkout` ran before the scan step
- confirm your files exist in the checked-out workspace
- set `working-directory`, `lockfile`, `composer-lock`, `python-lock`, or
  `package-json` explicitly if your files are not at the repository root

### The package manager could not be determined

If you use a non-standard lockfile path or file name, set `package-manager`
explicitly to one of:

- `npm`
- `pnpm`
- `yarn`
- `bun`

### The workflow fails unexpectedly

Check whether the failure came from:

- a blocking vulnerability threshold
- malware detection
- packages that could not be checked, when
  `fail-on-unchecked-vulnerabilities` is `"true"`; re-run the job later
- an `accepted-vulnerabilities` file that is missing, is not a valid JSON array,
  or has an entry that the API rejected; the error message names the cause
- an accepted vulnerability whose `expires` date has passed
- a network or API error
- an invalid file path outside the GitHub workspace

If you want a non-blocking rollout first, start with:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    fail-on-malware: "false"
    fail-on-vulnerability-severity: "off"
```

Then tighten the thresholds once your team is comfortable with the scan results.
