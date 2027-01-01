# Changelog

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog, and this project follows semantic
versioning for its public GitHub Action behavior.

## [Unreleased]

## [1.6.1] - 2027-01-01

### Security

- user names, passwords and queries are removed from the addresses in `package.json`, the
  lockfiles of npm, pnpm, Yarn and Bun, and `composer.lock` before they are sent, as they
  already were in the files of Python. A dependency such as
  `git+https://user:token@github.com/acme/app.git` sent its token to the service before.
  If one of your files holds such a token, replace the token

### Fixed

- a `requirements.txt` that nobody named and that holds nothing but line ends, such as
  carriage returns, no longer keeps the step busy for hours. It is left out at once,
  like any other one without a package

## [1.6.0] - 2026-12-29

### Added

- `wordpress-plugins` and `wordpress-themes` inputs, for WordPress sites without
  Composer. They name files with the output of `wp plugin list --format=json` and
  `wp theme list --format=json`, whose plugins and themes are then checked for known
  vulnerabilities, together with the lockfiles or alone. The files are not looked for,
  so nothing changes without the inputs
- the log and the job summary link to the record of a vulnerability that comes from
  Wordfence, and show the notices of its license. This also holds for the plugins and
  themes in a `composer.lock`

### Documentation

- the Japanese documents name the check of the version of WordPress itself

## [1.5.1] - 2026-12-29

### Fixed

- the warning about an outdated version names WordPress. The service is about to check
  the version of WordPress itself in a `composer.lock` and a Dockerfile, and the Action
  would have called it Node.js. As before, such a warning does not fail the step

## [1.5.0] - 2026-12-29

### Added

- Python: a `uv.lock`, `poetry.lock` or `requirements.txt` next to the lockfile of npm,
  or in `working-directory`, is now checked for known malware and vulnerabilities
  without any setting. A repository that has one can therefore fail for findings that
  were not reported before. All languages are checked in one request and make one
  result
- `python-lock` input for a file of Python in another directory or with another name.
  Set `lockfile` to it to scan only the Python packages
- a workflow warning and a job summary entry when a `requirements.txt` seems to name
  only the direct dependencies, and when the declared version of Python needs an
  update. It comes from the `.python-version` next to the file, and from a Dockerfile
- the log and the job summary name the packages that fail the step, malware first,
  with the next step for each: which release to use, what brings the package in, and
  which release never to install. The rules for malware and vulnerabilities that the
  service gives to agents follow, so that an agent can act on a failed run. The error
  annotations name the packages too

### Changed

- `save-to-project` counts a `uv.lock` and a `poetry.lock` as the lockfile of an app.
  When one is in or below the directory of a `.package-scanner.json` above the scanned
  app, the scan is checked but not saved, with a warning. Put a file next to the
  lockfile of each app
- the message for a request that the service refuses has the error code, and names
  the lockfile that could not be read

### Security

- user names, passwords and queries are removed from the addresses in a file of
  Python before it is sent

### Documentation

- explain that PackageScanner checks saved scans again every day, so a scheduled
  workflow is not needed for that

## [1.4.1] - 2026-12-28

### Security

- a file that is a symbolic link is read only when the link leads to a file of the
  same name, and never from the `.git` directory. A pull request could otherwise
  have another file of the runner sent to the service as its lockfile
- requests no longer follow redirects, so the files and the workflow token go to
  the service alone
- the step fails when a response counts more vulnerabilities than it lists,
  instead of passing without judging them
- a finding whose severity is a text the Action does not know now falls back to
  the other severity fields, and is counted as `unknown` when none of them helps
- `analysis-id` is empty unless the ID consists of letters, digits, `.`, `_` and `-`
- a file larger than 4.5 MB is rejected before it is read

### Changed

- an invalid `fail-on-vulnerability-severity` fails before the request is sent
- `pnpm run check` fails when the tests cover less than 90% of the source

## [1.4.0] - 2026-12-28

### Added

- PHP: a `composer.lock` next to the lockfile of npm, or in `working-directory`, is
  now checked for known malware and vulnerabilities without any setting. A
  repository that has one can therefore fail for findings that were not reported
  before. npm and Composer are checked in one request and make one result
- `composer-lock` input for a `composer.lock` in another directory. Set `lockfile`
  to a `composer.lock` to scan only the PHP packages
- a workflow warning and a job summary entry when a declared version of PHP or
  Node.js needs an update. They come from the `.php-version` next to
  `composer.lock`, from `package.json`, and from a Dockerfile. The step does not fail
- `dockerfile` input to check the versions in the base images. A Dockerfile is never
  sent unless it is set
- the job summary counts npm and Composer apart when a `composer.lock` was checked

### Changed

- `save-to-project` uses a `.package-scanner.json` from a directory above the
  lockfile only when no other lockfile is in that directory or below it. Before, the
  apps of a monorepo could save to the same project by mistake. The scan is then
  checked but not saved, with a warning that names the other lockfile. Put a file next
  to the lockfile of each app
- `privateScopes` of every `.package-scanner.json` from the directory of the lockfile
  up to the workspace count, not only those of the nearest one
- the warning about packages that could not be checked also names the other cause:
  a version that is no published release, such as `dev-main` of Composer

### Fixed

- `fail-on-vulnerability-severity: low` now fails the step on any vulnerability
  that is not accepted, as documented. Findings without a known severity did
  not count before.

### Security

- CI fails when the committed `dist/` differs from what the source builds.

## [1.3.0] - 2026-12-25

### Added

- `save-to-project` input: saves the scan to a project of your PackageScanner
  team. It needs the permission `id-token: write`, a `.package-scanner.json`, and
  a repository that is linked with the project. No secret is needed. Only `push`,
  `schedule`, and `workflow_dispatch` runs on the linked branch are saved, and a
  scan that cannot be saved only causes a warning. Without the input, the action
  works as before
- `scan-url` output and a link in the job summary for the saved scan

### Changed

- packages that count as private get a warning of their own, which names the
  scopes that apply to them. Before, the warning blamed the vulnerability
  database. The outputs and the result of the step stay the same
- document that the action does not report or fail on an outdated Node.js version
  or package manager, which the service checks as well

### Security

- develop with pnpm `10.34.5`. The former version, `9.15.9`, has known
  vulnerabilities. The published action does not use pnpm

## [1.2.1] - 2026-12-24

### Changed

- the step fails when a successful response has no `malware` field. Before, such a
  response counted as a scan without malware

## [1.2.0] - 2026-12-24

### Added

- `accepted-vulnerabilities` input: a JSON file with vulnerabilities your team
  accepted, each with a reason and an expiry date. Accepted findings are still
  reported and counted, but do not fail the step. Malware cannot be accepted.
  Without the input, the action passes and fails as before
- `vulnerability-accepted-count` output and a job summary row for the number of
  accepted findings
- a workflow warning and a job summary entry for accepted entries that expired or
  matched no finding

### Security

- sanitize every failure message before writing it to the log, so that file
  names, file content, and API text cannot form workflow commands
- upgrade the transitive development dependency `semver` to `7.8.6`, resolving
  GHSA-rfgr-cjwv-66j6

## [1.1.0] - 2026-12-23

### Added

- `vulnerability-unchecked-count` output, a workflow warning, and a job summary
  entry for packages whose vulnerabilities could not be checked because the
  vulnerability database did not respond; such scans used to pass with no notice
- `fail-on-unchecked-vulnerabilities` input to fail the step in that case. The
  default is `false`, so existing workflows keep passing

### Security

- upgrade the Vite development dependency to `8.3.7`, resolving
  GHSA-p4f5-76q4-ffq7

## [1.0.4] - 2026-10-31

Version `1.0.3` was prepared in `package.json` but never tagged; its changes
ship in this release.

### Changed

- raised the minimum supported Node.js version to `20.19`; self-hosted runners
  must provide Node `20.19+` on `PATH`
- validate `package-manager` case-insensitively and fail closed on values other
  than `npm`, `pnpm`, `yarn`, or `bun`
- time out analysis requests after 120 seconds, including time spent reading
  the response body
- reject successful responses that are not JSON objects or do not use arrays
  for `malware` and `vulnerabilities`, and ignore summary counts that are not
  non-negative integers
- replace control characters in the analysis ID before writing the success log
  line
- update workflow examples to `actions/checkout@v7`

### Security

- upgrade development dependencies to patched Vite `8.3.5`, Vitest `4.1.12`,
  Oxlint `1.90.0`, and Oxfmt `0.75.0`, and pin `source-map-js` to `1.2.2`,
  resolving Vite, Vitest, nanoid, source-map-js, and tinypool advisories
- read Action outputs from environment variables in this repository's
  workflows, examples, and consumer docs, and disable credential persistence on
  those checkout steps

## [1.0.2] - 2026-06-05

Maintenance and developer-tooling release. The published GitHub Action behavior
is unchanged.

### Changed

- adopt `shk` secret/PII scanning hooks for Claude Code, Codex, and Cursor, with
  shared configuration in `shk.toml`
- harden npm installs by setting `minimumReleaseAge` in `pnpm-workspace.yaml`
- bump `vitest` and `@vitest/coverage-v8` to `4.1.8`

## [1.0.1] - 2026-04-19

### Added

- `vulnerability-unknown-count` output and an `Unknown` row in the job summary
  for vulnerabilities whose severity cannot be determined

## [1.0.0] - 2026-04-14

### Added

- initial PackageScanner GitHub Action implementation
- OSS maintenance files: `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`, and CI
  workflow validation
- configurable vulnerability severity threshold for failing the GitHub Action,
  with a default policy of blocking `high` / `critical` vulnerabilities and any
  malware findings
- severity-specific vulnerability count outputs and a GitHub job summary table
  for easier CI and PR reporting

### Changed

- organized `src/` by responsibility into `entrypoints`, `application`,
  `domain`, `infrastructure`, and `support`
- clearer HTTP error messages for non-JSON API failures
- always send analysis requests to the hosted PackageScanner endpoint at
  `https://www.package-scanner.dev`; there is no `api-base-url` input

### Security

- reject any attempt to override the hosted API origin away from
  `https://www.package-scanner.dev`
- sanitize API-derived values before writing them to `GITHUB_STEP_SUMMARY`

[Unreleased]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.6.1...HEAD
[1.6.1]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.5.1...v1.6.0
[1.5.1]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.4.1...v1.5.0
[1.4.1]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.0.4...v1.1.0
[1.0.4]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.0.2...v1.0.4
[1.0.2]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/Kazuki-tam/package-scanner-ci/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Kazuki-tam/package-scanner-ci/releases/tag/v1.0.0
