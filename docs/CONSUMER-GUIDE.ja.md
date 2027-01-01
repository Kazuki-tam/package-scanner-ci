# PackageScanner 利用者ガイド

英語版: [docs/CONSUMER-GUIDE.md](CONSUMER-GUIDE.md)

このガイドは、自分たちのリポジトリから公開版 PackageScanner GitHub Action を利用したいチーム向けの文書です。

正式な公開契約が必要な場合は `action.yml` と `docs/API-SPEC.ja.md` を参照してください。この文書は、実践的なセットアップと日常的な使い方に重点を置いています。

## 何が得られるか

この Action をワークフローで実行すると、次のことが行われます。

- リポジトリ内の対応ロックファイルおよび `package.json` を読み取る
- その依存関係メタデータをホスト版 PackageScanner サービスへ送信する
- スキャン結果の要約値を GitHub Actions の outputs として公開する
- マルウェアやブロッキング対象の脆弱性が見つかった場合にワークフローを失敗させ、原因のパッケージと次にすることをログに出す

対応ロックファイル:

- `package-lock.json`
- `pnpm-lock.yaml`
- `pnpm-lock.yml`
- `yarn.lock`
- `bun.lock`
- `composer.lock`（PHP）
- `uv.lock`、`poetry.lock`、`requirements.txt` のどれか（Python）

Composer を使わない WordPress サイトでは、[WP-CLI で作った一覧](#wordpress-サイトをスキャンする)を読み取ります。

## 追加前の確認事項

ワークフロー環境が次の条件を満たしていることを確認してください。

- この Action より先に `actions/checkout` が実行される
- runner に Node.js `20.19+` が入っている
- runner が `https://www.package-scanner.dev` へ HTTPS で接続できる

通常の GitHub-hosted runner であれば、checkout 以外に特別な準備はほぼ不要です。

## 最小構成

依存関係ファイルが変更されたときにスキャンする最小構成の例です。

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

デフォルトでは、この Action は次のように動作します。

- リポジトリルート配下から対応ロックファイルを自動検出する
- 同じ場所に `composer.lock` があれば読み取る（`composer.lock` だけでもよい）
- 同じ場所に `uv.lock`、`poetry.lock`、`requirements.txt` のどれかがあれば読み取る（それだけでもよい）
- `package.json` が存在すれば読み取る
- マルウェアが見つかると失敗する
- 重大度 `high` または `critical` の脆弱性が見つかると失敗する
- 脆弱性を確認できなかったパッケージがあると警告を出す（失敗はしない）

## よくある設定

リポジトリ構成や運用ポリシーに応じて細かく制御したい場合は、`with:` inputs を使います。

### サブディレクトリをスキャンする

monorepo やサブフォルダ配置のアプリで最もよくある設定です。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    working-directory: "apps/web"
```

### ロックファイルを明示する

自動検出では不十分な場合や、明示指定したい場合に使います。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    working-directory: "."
    lockfile: "pnpm-lock.yaml"
```

### PHP のプロジェクトをスキャンする

リポジトリのルートか `working-directory` にある `composer.lock` は、設定なしで見つかります。Laravel のように npm のロックファイルもあるプロジェクトは、1つの step で両方を調べ、結果を1つにまとめます。件数、step の成否、プロジェクトに保存するスキャンは、どちらのパッケージも含みます。job summary では、npm と Composer の件数を分けて確認できます。

ファイルが別々のディレクトリにある場合は、それぞれを指定します。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "frontend/package-lock.json"
    package-json: "frontend/package.json"
    composer-lock: "backend/composer.lock"
```

PHP のパッケージだけを調べる場合は、`lockfile` に `composer.lock` を指定します。npm のファイルは読み取りません。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "composer.lock"
```

Composer のパッケージについては、既知のマルウェアと脆弱性を調べます。メタデータチェックは npm だけが対象です。

### Python のプロジェクトをスキャンする

リポジトリのルートか `working-directory` にある `uv.lock`、`poetry.lock`、`requirements.txt` は、設定なしで見つかります。複数あるときは、この順で最初に見つかった1つを調べます。npm や Composer のファイルもあるプロジェクトは、1つの step でまとめて調べ、結果も1つになります。

別のディレクトリにある場合や、ファイル名が違う場合は、パスを指定します。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "frontend/package-lock.json"
    package-json: "frontend/package.json"
    python-lock: "backend/uv.lock"
```

Python のパッケージだけを調べる場合は、`lockfile` にそのファイルを指定します。npm と Composer のファイルは読み取りません。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "uv.lock"
```

知っておくとよいこと:

- 手で書いた `requirements.txt` には、多くの場合、直接依存だけが書かれています。そのときは、間接依存を調べていないことを警告で知らせます。すべて調べるには、`uv.lock` か `poetry.lock`、または `uv export` や pip-compile の出力をコミットしてください
- `requests>=2` のように、バージョンが1つに決まらないものは「確認できなかった」と数えます
- 自動で見つけた `requirements.txt` をサービスが読めなくても、npm と Composer のスキャンは失敗しません。`-r` でほかのファイルを読み込むだけの場合などです。警告を出して、そのファイルを除いて調べます。パッケージが書かれているファイルを `python-lock` に指定してください
- `--extra-index-url https://user:password@host/simple` のように、ファイル内の URL にあるユーザー名、パスワード、クエリは、送る前に取り除きます。それでも、コミットするファイルに秘密の情報を書くのは避けてください
- `pyproject.toml`、`Pipfile.lock`、`pdm.lock`、`pylock.toml` には、まだ対応していません

PyPI のパッケージについては、既知のマルウェアと脆弱性を調べます。メタデータチェックは npm だけが対象です。

### WordPress サイトをスキャンする

WordPress サイトの既知の脆弱性は、多くがプラグインのものです。Composer で管理しているサイトでは、プラグインとテーマも `wpackagist-plugin/contact-form-7` のように `composer.lock` に載っているため、設定なしで調べられます。

Composer を使わないサイトでは、[WP-CLI](https://wp-cli.org/ja/) で一覧を作ります。サイトのフォルダで実行し、ファイルはそのフォルダの外に保存してください。フォルダの中に置くと、サイトを訪れた人が開けてしまいます。

```bash
wp plugin list --format=json > ~/wp-plugins.json
wp theme list --format=json > ~/wp-themes.json
```

できたファイルを、たとえば `wordpress` ディレクトリに入れてコミットし、パスを指定します。どちらか片方だけでも調べられます。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    wordpress-plugins: "wordpress/wp-plugins.json"
    wordpress-themes: "wordpress/wp-themes.json"
```

コミットした一覧でわかるのは、作った時点の状態だけです。サイトを変更するたびに作り直してください。ジョブからサイトに SSH で接続できる場合は、ジョブの中で作れます。

```yaml
- name: List the plugins and themes
  run: |
    mkdir -p wordpress
    ssh "$SITE" 'cd /var/www/site && wp plugin list --format=json' > wordpress/wp-plugins.json
    ssh "$SITE" 'cd /var/www/site && wp theme list --format=json' > wordpress/wp-themes.json
  env:
    SITE: "deploy@example.com"
```

知っておくとよいこと:

- プラグインとテーマで調べるのは、既知の脆弱性だけです。マルウェアは調べません
- 停止中のものも調べます。停止していても、ファイルには外からアクセスできるためです
- 脆弱性の記録がないものは、問題なしと数えます。自作のものなど、WordPress.org にないプラグインは、脆弱性があっても記録されていないことがあります
- 一覧は、自動で見つかったロックファイルと一緒に調べます。一覧だけを調べる場合は、ほかのファイルがないディレクトリを `working-directory` に指定してください
- 一覧からは、サイトで動いているバージョンがわかります。公開リポジトリにはコミットしないでください
- 脆弱性のデータは [Wordfence Intelligence](https://www.wordfence.com/threat-intel/) のものです。ログや job summary から検出結果を転載するときは、ライセンスの表示も残してください

### Node.js、PHP、Python、WordPress のバージョンを確認する

指定されている Node.js、PHP、Python、WordPress のバージョンに更新が必要なときは、警告を出します。step は失敗しません。PHP のバージョンは `composer.lock` と同じ場所にある `.php-version` から、Python のバージョンは Python のファイルと同じ場所にある `.python-version` から、Node.js のバージョンは `package.json` から読み取ります。WordPress 本体のバージョンは、WordPress をインストールする `composer.lock` から読み取ります。プラグインとテーマの一覧からはわかりません。Dockerfile のベースイメージも調べる場合は、ファイルを指定します。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    dockerfile: "Dockerfile"
```

Dockerfile は PackageScanner に送信されます。`ENV` や `ARG` などに秘密の情報がないことを、先に確かめてください。

### パッケージマネージャを上書きする

通常はロックファイル名から自動判定されます。自分たちの構成では推定できない場合だけ手動指定してください。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    lockfile: "custom/path/to/lockfile"
    package-manager: "pnpm"
```

### 失敗しきい値を変える

`fail-on-vulnerability-severity` input で、どの重大度以上の脆弱性を step 失敗扱いにするかを制御できます。

- `off`: 脆弱性では失敗させない
- `low`: どの脆弱性でも失敗させる
- `moderate`: `moderate`、`high`、`critical` で失敗させる
- `high`: `high` または `critical` で失敗させる
- `critical`: `critical` のみで失敗させる

例:

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    fail-on-vulnerability-severity: "critical"
```

マルウェアは検出したいがワークフローをブロックしたくない場合は、次のように設定します。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    fail-on-malware: "false"
```

### 確認できなかったパッケージがあるときに失敗させる

脆弱性データベースが応答しない場合、対象パッケージに脆弱性があるかどうかは判定できません。Composer の `dev-main` や、`requirements.txt` の `requests>=2` のように、どのリリースか決まらないバージョンも同じです。これらは `vulnerability-count` に含まれないため、`vulnerability-count` が `0` でも問題なしとは限りません。Action は workflow の実行結果と job summary に警告を出し、件数を `vulnerability-unchecked-count` に出力します。マルウェアの確認には影響しません。

データベースの障害で CI が止まらないように、デフォルトでは step は成功します。

すべてのパッケージの確認を必須にしたい場合は、次のように設定します。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    fail-on-unchecked-vulnerabilities: "true"
```

### 脆弱性を受け入れる

修正版がない脆弱性や、自分たちの使い方では影響しない脆弱性があります。チームで受け入れると決めたら、毎回失敗しないように、JSON ファイルに一覧を書きます。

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

| 項目      | 必須   | 説明                                                                                                                           |
| --------- | ------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `id`      | はい   | アドバイザリーの ID、または CVE などの別名です。大文字と小文字は区別しません。`MAL-` で始まる ID（マルウェア）は拒否されます。 |
| `package` | いいえ | パッケージ名です。Composer は `vendor/name` の形で書きます。省略すると、すべてのパッケージが対象になります。                   |
| `reason`  | はい   | 受け入れる理由です（1〜300 文字）。                                                                                            |
| `expires` | はい   | 有効な最後の日です（`YYYY-MM-DD`）。UTC でその日の終わりまで有効です。                                                         |

一覧に書けるのは 200 件までです。上記以外の項目名は拒否されます。

次に、ファイルのパスを Action に指定します。パスは `working-directory` からの相対パスで、その中に収まっている必要があります。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    accepted-vulnerabilities: ".github/accepted-vulnerabilities.json"
```

動作は次のように変わります。

- 受け入れた脆弱性では step が失敗しません
- 受け入れた脆弱性も `vulnerability-count` と重大度別の件数に含まれ、受け入れた件数は `vulnerability-accepted-count` に出力されます
- マルウェアと、Node.js やパッケージマネージャー自体の問題は受け入れられません

効果がなかった項目があると、Action は workflow の実行結果と job summary に警告を出します。

- 期限切れの項目: 対象の脆弱性は再び判定の対象になり、step が失敗することがあります
- 一致する脆弱性がなかった項目: 削除できます。該当しうるパッケージをすべて確認できたときだけ報告されます

**このファイルの変更には、レビューを必須にしてください。** pull request では、その pull request に含まれる一覧が使われます。そのため、1 つの pull request で脆弱なパッケージを追加し、同時にその脆弱性を受け入れて、スキャンを成功させることができます。このファイルと、それを指定する workflow の変更は、必ず人がレビューするようにしてください。たとえば、次のように `.github/CODEOWNERS` に追加し、対象ブランチで「Require review from Code Owners」を有効にします。

```text
/.github/accepted-vulnerabilities.json @your-org/security-team
/.github/workflows/ @your-org/security-team
/.github/CODEOWNERS @your-org/security-team
```

workflow で `paths` フィルタを使っている場合は、一覧を変更したときにもスキャンが実行されるように、このファイルを追加してください。

このファイルは、依存関係のファイルと一緒に PackageScanner へ送信されます。`reason` に機密情報を書かないでください。

### メタデータチェックを有効にする

追加の npm メタデータチェックを要求する場合は `enable-metadata-check: "true"` を指定します。これには `package.json` が必要です。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    enable-metadata-check: "true"
```

### スキャン結果をプロジェクトに保存する

PackageScanner のチームがあれば、ブランチのスキャン結果をプロジェクトにためて、前回から何が変わったかをチームで見られます。

1. プロジェクトの画面で、リポジトリとブランチを連携します。チームのオーナーかメンバーの権限が必要です。
2. 画面に表示される `.package-scanner.json` をコミットします。

   ```json
   {
     "$schema": "https://www.package-scanner.dev/schemas/project.json",
     "project": "team-id/project-id"
   }
   ```

   ロックファイルと同じ場所に置いてください。複数の言語を使うアプリも、プロジェクトとファイルは1つです。monorepo では、アプリごとに置きます。上のディレクトリにあるファイルは、そのディレクトリ以下にほかのアプリのロックファイルがないときだけ使います。ほかにもある場合は、どのアプリのものか決められないため、警告を出して保存しません。`node_modules`、`vendor`、`.venv`、`venv`、`site-packages` の中のロックファイルは数えません。`requirements.txt` は、調べるアプリにもあるときだけ数えます。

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

知っておくとよいこと:

- 保存した最新の結果にあるパッケージは、PackageScanner が毎日調べ直します。新しい脆弱性やマルウェアに気づくために、定期実行の workflow を用意する必要はありません。調べるのは保存した時点の依存関係なので、`push` のたびに保存して新しくしておきます。90日間スキャンが保存されていないと、自動チェックは止まります
- 保存するのは、連携したブランチでの `push`、`schedule`、`workflow_dispatch` の実行だけです。`pull_request` などの実行は、ブランチにない変更を含むことがあるため、検査だけを行います
- `id-token: write` は、どのリポジトリのどのブランチの実行かを示す署名付きのトークンを、GitHub から受け取るための権限です。リポジトリに書き込む権限は与えません
- 最初に保存したときに、プロジェクトとリポジトリの ID が結び付きます。その後はリポジトリの名前を変えても保存できますが、同じ名前で作り直したリポジトリからは保存できません。リポジトリを作り直したときや、所有者を変えたときは、連携を解除してからもう一度連携してください
- 保存したスキャンの URL は `scan-url` に出力され、job summary にもリンクが付きます
- 保存できなかった場合は警告だけを出し、step の成否は検査の結果で決まります
- `privateScopes` には、名前を外部に送らない非公開パッケージのスコープを `@acme` のように書けます。Composer では、`@acme` が `acme/` で始まるパッケージを指します。Python では `acme-` で始まるパッケージを指し、マルウェアも確認しません。ロックファイルのディレクトリからリポジトリのルートまでにある、すべてのファイルのスコープを使います。これらのパッケージは「確認できなかった」と数えるため、`fail-on-unchecked-vulnerabilities` とは併用しないでください。ファイルが JSON として正しくない場合と、スコープの書き方が正しくない場合は、名前が送られるのを防ぐために step を失敗させます。
- プルリクエストでは、プルリクエストのファイルを使います。開いた人がスコープを足すと、そのパッケージはマルウェアのリストと照合するだけになります。step は警告を出し、スコープの名前を示します。`.package-scanner.json` を CODEOWNERS に加えるなどして、変更には人のレビューを必須にしてください
- 古い実行の結果で、新しい実行の結果を置き換えることはできません。古い実行をやり直した場合は、検査だけを行い、notice を出します
- `.package-scanner.json` をダウンロードすると、ブラウザが名前の先頭の `.` を外すことがあります。コミットする前に戻してください

## Outputs の使い方

この Action は次の outputs を公開します。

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

後続 step でレポートやワークフロー制御に利用できます。

例:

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

`GITHUB_STEP_SUMMARY` が利用可能な場合、この Action は GitHub Actions の job summary に Markdown の要約も書き込みます。

## 例: monorepo のパッケージスキャン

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

## 例: 1日1回の定期スキャン

ロックファイルに最近変更がなくても、新しく公開されたマルウェアや脆弱性を拾いたい場合に有効です。

[スキャン結果をプロジェクトに保存](#スキャン結果をプロジェクトに保存する)していれば、最新の結果を PackageScanner が毎日調べ直すので、この目的の定期スキャンは要りません。見つかったときに workflow を失敗させたい場合や、毎日の自動チェックで調べない、言語とパッケージマネージャーのバージョンも定期的に調べたい場合に使ってください。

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

GitHub Actions の `schedule` は UTC 基準です。チームの運用に合わせて cron を調整してください。

## リポジトリ外へ出るデータ

この Action はホスト版 PackageScanner サービス向けの薄いクライアントであり、依存関係解析をローカルでは行いません。

実行時に送信される可能性があるデータ:

- 対応ロックファイルの生内容
- `package.json` の生内容
- `composer.lock` と、同じ場所にある `.php-version` の生内容
- `uv.lock`、`poetry.lock`、`requirements.txt` のどれかと、同じ場所にある `.python-version` の内容
- `dockerfile` で指定した Dockerfile の生内容
- 推定または設定されたパッケージマネージャ
- metadata-check フラグ
- `accepted-vulnerabilities` で指定したファイルの内容（理由を含む）
- `save-to-project` を使う場合は、`.package-scanner.json` の `project` と `privateScopes`。保存の対象になる実行では、リポジトリ、ブランチ、実行を示す、GitHub が発行した短時間有効なトークンも送ります

`package.json` とロックファイルでは、`git+https://user:token@github.com/acme/app.git` のトークンのように、URL にあるユーザー名、パスワード、クエリを、送る前に取り除きます。ほかの部分は調べないので、コミットするファイルに秘密の情報を書くのは避けてください。

パスはチェックアウト済み GitHub workspace 内に収まっていなければなりません。絶対パスや workspace 外へのパストラバーサルは拒否されます。

## トラブルシューティング

### ファイルが見つからない

Action がロックファイルや `package.json` を見つけられないと報告した場合:

- `actions/checkout` が scan step より前に実行されているか確認する
- 対象ファイルがチェックアウト済み workspace に存在するか確認する
- リポジトリルート以外に置いている場合は `working-directory`、`lockfile`、`composer-lock`、`python-lock`、`package-json` を明示する

### パッケージマネージャを判定できない

標準的でないロックファイルのパスや名前を使っている場合は、`package-manager` を次のいずれかで明示してください。

- `npm`
- `pnpm`
- `yarn`
- `bun`

### ワークフローが想定外に失敗する

次のどれが原因かを確認してください。

- ブロッキング対象の脆弱性しきい値
- マルウェア検出
- 確認できなかったパッケージ（`fail-on-unchecked-vulnerabilities` が `"true"` の場合）。時間をおいて job を再実行してください
- `accepted-vulnerabilities` のファイルがない、正しい JSON 配列ではない、または API に拒否された項目がある。原因はエラーメッセージに表示されます
- 受け入れた脆弱性の `expires` の日付が過ぎた
- ネットワークまたは API エラー
- GitHub workspace 外を指す不正なファイルパス

まずは非ブロッキングで導入したい場合、次の設定から始められます。

```yaml
- id: scan
  uses: Kazuki-tam/package-scanner-ci@v1
  with:
    fail-on-malware: "false"
    fail-on-vulnerability-severity: "off"
```

スキャン結果にチームが慣れてきたら、しきい値を徐々に厳しくしてください。
