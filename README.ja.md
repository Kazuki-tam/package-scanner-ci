# PackageScanner GitHub Action

英語版: [README.md](README.md)

リポジトリの npm、Composer（PHP）、PyPI（Python）の依存関係に、既知のマルウェアや脆弱性がないかを、
PackageScanner CI API で調べる GitHub Action です。WordPress サイトのプラグインとテーマに、既知の脆弱性がないかも調べられます。

ホスト版 PackageScanner サービスは
`https://www.package-scanner.dev` で提供されており、製品概要は
`https://www.package-scanner.dev/ja` で確認できます。

## この Action が行うこと

- チェックアウト済みワークスペースから `package.json`、npm・pnpm・Yarn・Bun の対応ロックファイル、`composer.lock`、`uv.lock`・`poetry.lock`・`requirements.txt` のどれかを読み取ります。WordPress のプラグインとテーマの一覧も、指定すれば読み取ります
- それらの生データを `POST https://www.package-scanner.dev/api/ci/analyze` に送信します
- `analysis-id`、`malware-count`、`vulnerability-count`、および重大度別の脆弱性件数を出力します
- 脆弱性を確認できなかったパッケージがあるときと、指定されている Node.js、PHP、Python、WordPress のバージョンに更新が必要なときに警告を出します
- step を失敗させたパッケージの名前と、次にすることを、ログと job summary に出します
- 理由と期限を付けて受け入れた脆弱性では、step を失敗させないようにできます
- デフォルトでは、マルウェアまたは `high` / `critical` の脆弱性が見つかったときに step を失敗させます

この Action 自体がローカルで依存関係を解析するわけではありません。PackageScanner サービス向けの薄い CI クライアントとして動作します。

## クイックスタート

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

より完全なワークフロー例は `examples/consumer-workflow.yml` にあります。
セットアップ手順を順番に確認したい場合は `docs/CONSUMER-GUIDE.ja.md` を参照してください。

### PHP のプロジェクト

npm のロックファイルと同じ場所か、`working-directory` にある `composer.lock` は、設定なしで見つかります。Laravel のように両方を使うプロジェクトも、1つの step で調べ、結果は1つにまとまります。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
```

ロックファイルが別々のディレクトリにある場合と、`composer.lock` だけを調べる場合は、[PHP のプロジェクトをスキャンする](docs/CONSUMER-GUIDE.ja.md#php-のプロジェクトをスキャンする)を参照してください。

### Python のプロジェクト

npm のロックファイルと同じ場所か、`working-directory` にある `uv.lock`、`poetry.lock`、`requirements.txt` は、設定なしで見つかります。複数あるときは、この順で最初に見つかった1つを調べます。Python だけのプロジェクトでも、npm や Composer と一緒に使うプロジェクトでも調べられます。

手で書いた `requirements.txt` には、多くの場合、直接依存だけが書かれています。そのときは、間接依存を調べていないことを警告で知らせます。詳しくは [Python のプロジェクトをスキャンする](docs/CONSUMER-GUIDE.ja.md#python-のプロジェクトをスキャンする)を参照してください。

### WordPress サイト

プラグインとテーマを Composer で管理しているサイトは、`composer.lock` があれば設定なしで調べられます。Composer を使わないサイトでは、[WP-CLI](https://wp-cli.org/ja/) で一覧を作り、そのファイルを指定します。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    wordpress-plugins: "wordpress/wp-plugins.json"
    wordpress-themes: "wordpress/wp-themes.json"
```

調べるのは既知の脆弱性だけで、マルウェアは対象外です。ファイルの作り方は、[WordPress サイトをスキャンする](docs/CONSUMER-GUIDE.ja.md#wordpress-サイトをスキャンする)を参照してください。

## Inputs

| Input                               | 説明                                                                                                                                                                                                                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `working-directory`                 | ロックファイルと `package.json` を解決する基準ディレクトリです。デフォルトは `.` です。                                                                                                                                                                           |
| `lockfile`                          | `working-directory` からの相対パスで指定する任意のロックファイルです。未指定時は `package-lock.json`、`pnpm-lock.yaml`、`pnpm-lock.yml`、`yarn.lock`、`bun.lock` を自動検出します。`composer.lock` か Python のファイルを指定すると、そのファイルだけを調べます。 |
| `package-json`                      | `working-directory` からの相対パスで指定する任意の `package.json` です。ファイルが存在する場合はデフォルトで `package.json` を読みます。                                                                                                                          |
| `composer-lock`                     | `working-directory` からの相対パスで指定する任意の `composer.lock` です。未指定時は、ロックファイルと同じ場所か `working-directory` にあれば読みます。                                                                                                            |
| `python-lock`                       | `working-directory` からの相対パスで指定する任意の `uv.lock`、`poetry.lock`、`requirements.txt` です。未指定時は、ロックファイルと同じ場所か `working-directory` にあるものを、この順で探します。                                                                 |
| `wordpress-plugins`                 | `wp plugin list --format=json` の出力を保存したファイルを、`working-directory` からの相対パスで指定します（任意）。指定したときだけ調べます。                                                                                                                     |
| `wordpress-themes`                  | `wp theme list --format=json` の出力を保存したファイルです。指定のしかたは `wordpress-plugins` と同じです。                                                                                                                                                       |
| `dockerfile`                        | `working-directory` からの相対パスで指定する任意の Dockerfile です。ベースイメージの Node.js、PHP、Python、WordPress のバージョンを調べます。指定しなければ送信しません。                                                                                         |
| `package-manager`                   | ロックファイル名から判定できない場合に `npm`、`pnpm`、`yarn`、`bun` を明示指定します。                                                                                                                                                                            |
| `fail-on-malware`                   | マルウェアが見つかっても step を成功扱いにしたい場合は `false` を指定します。デフォルトは `true` です。                                                                                                                                                           |
| `fail-on-vulnerability-severity`    | step を失敗させる最小の脆弱性重大度です。`off`、`low`、`moderate`、`high`、`critical` を指定でき、デフォルトは `high` です。                                                                                                                                      |
| `fail-on-unchecked-vulnerabilities` | 脆弱性を確認できなかったパッケージがあるときに step を失敗させたい場合は `true` を指定します。デフォルトは `false` で、警告だけを出します。                                                                                                                       |
| `accepted-vulnerabilities`          | 受け入れた脆弱性の一覧を書いた JSON ファイルを、`working-directory` からの相対パスで指定します（任意）。受け入れた脆弱性は報告されますが、step は失敗しません。                                                                                                   |
| `enable-metadata-check`             | npm メタデータの追加チェックを含める場合は `true` を指定します。`package.json` が必要です。デフォルトは `false` です。                                                                                                                                            |
| `save-to-project`                   | `true` を指定すると、PackageScanner のチームのプロジェクトに[結果を保存](#プロジェクトへの保存)します。デフォルトは `false` です。                                                                                                                                |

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
- `scan-url` (`save-to-project` で保存したときだけ)

`GITHUB_STEP_SUMMARY` が利用可能な場合、この Action は GitHub Actions の job summary に Markdown の要約も書き込みます。

PR コメントに使う例:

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

## 失敗条件

デフォルトでは、次のいずれかに当てはまると Action の step は失敗します。

- マルウェア検出結果が存在する
- `high` または `critical` の脆弱性が 1 件以上存在する

npm、Composer、PyPI のパッケージと、WordPress のプラグインとテーマを、区別せずに数えます。

step が失敗すると、ログと job summary に、原因のパッケージと次にすることを、マルウェアから順に出します。

```text
Error: Malware: num2words 0.5.15 (PyPI). Do not install from this lockfile. The log and the job summary tell the next steps.
- num2words 0.5.15 (PyPI), direct dependency: malware: MAL-2025-6794. Next step: replace it with exactly 0.5.14.
  Do: Deal with malware before any vulnerability.
  Never: Do not install the malicious release, or anything from a lockfile that has it.
  Tell a person: Report it at once, even if you can fix it.
```

`Do`、`Never`、`Tell a person` の行はサービスから届く決まりで、ここでは一部を省いています。MCP や API でエージェントに渡すものと同じ内容です。失敗した実行のログを読むエージェントにも、マルウェアは取り除き、脆弱性は修正版へ更新することが伝わります。それぞれ20パッケージまで表示します。WordPress のプラグインとテーマの脆弱性は Wordfence のデータなので、該当ページのリンクとライセンスの表示も加えます。

脆弱性による失敗条件は `fail-on-vulnerability-severity` で調整できます。

- `off`: 脆弱性では失敗させない
- `low`: どの脆弱性でも失敗させる(重大度が不明なものも含む)
- `moderate`: `moderate`、`high`、`critical` で失敗させる
- `high`: `high` または `critical` で失敗させる
- `critical`: `critical` のみで失敗させる

### Node.js、PHP、Python、WordPress、パッケージマネージャー

指定されている Node.js、PHP、Python、WordPress のバージョンにセキュリティ修正が入っていないときと、サポートが終了しているときは、警告を出します。step は失敗しません。判定できなかったバージョンには、警告を出しません。バージョンは次のファイルから読み取ります。

- PHP: `composer.lock` と同じ場所にある `.php-version` と、`dockerfile` で指定した Dockerfile のベースイメージ。`composer.lock` にある `^8.2` のような範囲は、プロジェクトが対応するバージョンで、実際に動くバージョンではありません
- Python: Python のファイルと同じ場所にある `.python-version` と、同じ Dockerfile。`uv.lock` や `poetry.lock` にある範囲は、プロジェクトが対応するバージョンです
- WordPress 本体: WordPress をインストールする `composer.lock` と、同じ Dockerfile。プラグインとテーマは、[別に調べます](#wordpress-サイト)
- Node.js: `package.json` と、同じ Dockerfile

Dockerfile は PackageScanner に送信されます。`ENV` や `ARG` などに秘密の情報がないことを確かめてから、`dockerfile` を指定してください。指定しなければ送信しません。

PackageScanner のサービスは、パッケージマネージャー（npm、pnpm、Yarn 1、Bun）自体のバージョンも調べますが、この Action は結果を表示しません。確認するには、[アップロード画面](https://www.package-scanner.dev/ja/upload)か [MCP](https://www.package-scanner.dev/ja/guide/mcp) でスキャンしてください。

### 脆弱性を確認できなかったパッケージ

脆弱性データベースが応答しない場合、対象パッケージに脆弱性があるかどうかは判定できません。Composer の `dev-main` や、`requirements.txt` の `requests>=2` のように、どのリリースか決まらないバージョンも同じです。これらは `vulnerability-count` に含まれないため、`vulnerability-count` が `0` でも問題なしとは限りません。Action は workflow の実行結果と job summary に警告を出し、件数を `vulnerability-unchecked-count` に出力します。マルウェアの確認には影響しません。

データベースの障害で CI が止まらないように、デフォルトでは step は成功します。失敗させたい場合は `fail-on-unchecked-vulnerabilities: "true"` を指定してください。

### 脆弱性の受け入れ

修正版がないなどの理由で脆弱性を受け入れると決めた場合は、JSON ファイルに一覧を書き、そのパスを `accepted-vulnerabilities` に指定します。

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

受け入れた脆弱性は、`expires` の日の終わり（UTC）まで step を失敗させません。`vulnerability-count` と重大度別の件数には引き続き含まれ、受け入れた件数は `vulnerability-accepted-count` に出力されます。マルウェアは受け入れられません。

pull request では、その pull request に含まれる一覧が使われます。つまり、pull request を作成できる人は誰でも、脆弱性の受け入れを提案できます。CODEOWNERS などを使い、このファイルの変更には人のレビューを必須にしてください。

ファイルの形式、警告、CODEOWNERS の例は、[脆弱性を受け入れる](docs/CONSUMER-GUIDE.ja.md#脆弱性を受け入れる) を参照してください。

### プロジェクトへの保存

ブランチのスキャン結果を、PackageScanner のチームのプロジェクトにためられます。

1. プロジェクトの画面で、リポジトリとブランチを連携します。
2. 画面に表示される `.package-scanner.json` を、ロックファイルと同じ場所にコミットします。秘密の情報は含みません。上のディレクトリに置いた場合は、そのディレクトリ以下にほかのアプリのロックファイルがないときだけ使います。
3. ジョブに `id-token: write` の権限を与え、`save-to-project` を指定します。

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

Secrets の登録は要りません。GitHub が実行ごとに発行する署名付きのトークンで、リポジトリとブランチを確かめます。保存するのは、連携したブランチでの `push`、`schedule`、`workflow_dispatch` の実行だけです。プルリクエストは検査だけを行います。

保存した最新の結果にあるパッケージは、PackageScanner が毎日調べ直します。新しい脆弱性やマルウェアに気づくために、定期実行の workflow を用意する必要はありません。

保存できなかった場合は警告だけを出します。step の成否は検査の結果だけで決まり、step が失敗したスキャンも保存されます。

プルリクエストでは、`privateScopes` もプルリクエストのファイルから読み取ります。プルリクエストを開いた人がスコープを足すと、そのパッケージはマルウェアのリストと照合するだけになります。step は警告を出し、スコープの名前を示します。`.package-scanner.json` の変更には、CODEOWNERS などで人のレビューを必須にしてください。

詳しくは[スキャン結果をプロジェクトに保存する](docs/CONSUMER-GUIDE.ja.md#スキャン結果をプロジェクトに保存する)を参照してください。

### Outputs の活用

重大度別の出力があるため、PR コメント、Slack 通知、独自のデプロイゲートなどに流用しやすくなっています。

## PackageScanner に送信されるデータ

この Action が実行されると、次のデータが送信される可能性があります。

- 対応ロックファイルの生内容
- `package.json` の生内容
- `composer.lock` と、同じ場所にある `.php-version` の生内容
- `uv.lock`、`poetry.lock`、`requirements.txt` のどれかと、同じ場所にある `.python-version` の内容。ファイル内の URL にあるユーザー名、パスワード、クエリは、送る前に取り除きます
- `wordpress-plugins` と `wordpress-themes` で指定したファイルの内容
- `dockerfile` で指定した Dockerfile の生内容
- 推定または設定されたパッケージマネージャ
- `enable-metadata-check` フラグ
- `accepted-vulnerabilities` で指定したファイルの内容（理由を含む）
- `save-to-project` を使う場合は、`.package-scanner.json` の `project` と `privateScopes`。保存の対象になる実行では、リポジトリ、ブランチ、実行を示す、GitHub が発行した短時間有効なトークンも送ります

この Action は常に `https://www.package-scanner.dev` 上のホスト版 PackageScanner サービスへデータを送信します。

安全のため、`working-directory`、`lockfile`、`package-json`、`composer-lock`、`python-lock`、`wordpress-plugins`、`wordpress-themes`、`dockerfile`、`accepted-vulnerabilities` はチェックアウト済み GitHub workspace 内に解決されなければなりません。絶対パスや workspace 外へのパストラバーサルは拒否されます。

## 要件

- リポジトリのファイルを参照できるように、この Action より先に `actions/checkout` を実行してください
- self-hosted runner では `node` が `PATH` 上に存在する必要があります
- ランタイムは組み込みの Fetch API に依存するため、Node `20.19+` を使用してください
- `https://www.package-scanner.dev` への外向き HTTPS 通信を許可してください
- ホスト版 API が 120 秒以内に応答しない場合、解析リクエストは失敗します

## 公開契約

このリポジトリの主要な公開インターフェースは `action.yml` で定義された GitHub Action です。

利用者向けの挙動は、次の文書で説明しています。

- `action.yml`
- `docs/CONSUMER-GUIDE.ja.md`
- `docs/API-SPEC.ja.md`
- `examples/consumer-workflow.yml`

`src/` 配下の TypeScript ソースは保守しやすいように整理されていますが、ワークフロー利用者が直接依存すべき互換性契約ではありません。

## ローカル開発

```bash
pnpm install
pnpm run check
pnpm run build
```

このリポジトリで使っている主なツール:

- `strict` モードの TypeScript
- ユニットテスト用の Vitest
- Lint と format 用の Oxc (`oxlint` と `oxfmt`)

## リポジトリ構成

- `action.yml`: Action のメタデータと公開 inputs / outputs
- `src/entrypoints`: ランタイムの entrypoint
- `src/application`: Action のオーケストレーション
- `src/domain`: ロックファイル検出と package manager ルール
- `src/infrastructure`: ファイル解決、API リクエスト整形、出力処理
- `src/support`: テスト用の小さな依存性注入ヘルパー
- `dist/`: GitHub Actions ランタイム用にコミットされるコンパイル済み JavaScript
- `docs/`: 利用者向けの挙動と保守用ドキュメント
- `examples/`: そのまま使えるワークフロー例

## メンテナ向け

リリースを公開する手順:

1. `package.json` の `version` を次のセマンティックバージョンに更新する
2. `CHANGELOG.md` の `[Unreleased]` の内容を、そのバージョンの日付付きセクションへ移す
3. `pnpm run check` を実行する
4. `pnpm run build` を実行し、生成された `dist/` の差分を確認する
5. リリース用の pull request をマージする
6. マージコミットに注釈付きタグ `vX.Y.Z` を作成し、対応する `CHANGELOG.md` のセクションから GitHub リリースを公開する
7. `v1` のようなメジャータグを同じコミットへ移動する

追加のメンテナ向け文書:

- `CONTRIBUTING.md`
- `SECURITY.md`
- `CHANGELOG.md`
