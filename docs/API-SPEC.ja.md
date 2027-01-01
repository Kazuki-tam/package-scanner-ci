# PackageScanner GitHub Action 仕様書

英語版: [docs/API-SPEC.md](API-SPEC.md)

## 1. 目的

この文書は、このリポジトリに含まれる PackageScanner GitHub Action の公開挙動を説明します。

この Action は、リポジトリの依存関係マニフェストファイルを読み取り、その内容を PackageScanner の解析エンドポイントへ送信し、小さな要約結果を workflow outputs として公開します。

このリポジトリは公開前提であるため、この文書では Action の公開契約に焦点を当てます。

- どのファイルを Action が読むか
- どの inputs / outputs をサポートするか
- どのデータを送信するか
- どのようなときに step が失敗するか
- 利用者が何に依存してよいか

内部バックエンドのレスポンス schema 全体を固定化することは目的としていません。

## 2. スコープ

この Action は Composite Action であり、次を行います。

- チェックアウト済み workspace から `package.json`、対応ロックファイル、`composer.lock`、Python のファイル、WordPress のプラグインとテーマの一覧を解決する
- PackageScanner サービス向けの JSON リクエストを組み立てる
- HTTPS `POST` で送信する
- 要約値を GitHub Actions outputs に書き込む
- step を失敗させたパッケージと、次にすることを、ログと job summary に書き込む
- 必要に応じて、マルウェア検出時に step を失敗させる

この Action 自体はローカルでパッケージ解析を行いません。

この Action は、npm、Composer、PyPI のパッケージと、WordPress のプラグインとテーマの検出結果を扱います。outputs の件数と step の失敗条件では、これらを区別しません。サービスは、指定されている Node.js、PHP、Python、WordPress のバージョンも調べます（レスポンスの `runtime`）。更新が必要なものは、workflow の警告と job summary で知らせます。outputs は変わらず、step の失敗条件にもなりません。パッケージマネージャー自体の結果（`packageManagers`）は使いません。

## 3. 対応ファイル

対応ファイル:

- `package.json`
- `package-lock.json`
- `pnpm-lock.yaml`
- `pnpm-lock.yml`
- `yarn.lock`
- `bun.lock`
- `composer.lock` と、同じ場所にある `.php-version`
- `uv.lock`、`poetry.lock`、`requirements.txt` のどれかと、同じ場所にある `.python-version`
- `wp plugin list --format=json` と `wp theme list --format=json` の出力（`wordpress-plugins` と `wordpress-themes` で指定した場合だけ）
- Dockerfile（`dockerfile` で指定した場合だけ）

非対応:

- `bun.lockb`
- `pyproject.toml`、`Pipfile.lock`、`pdm.lock`、`pylock.toml`

npm、pnpm、Yarn、Bun のロックファイルの自動検出順:

1. `package-lock.json`
2. `pnpm-lock.yaml`
3. `pnpm-lock.yml`
4. `yarn.lock`
5. `bun.lock`

補足:

- `lockfile` を省略した場合、Action は `working-directory` 配下で対応ロックファイルの自動検出を試みます。
- `package-json` を省略した場合、`working-directory` に `package.json` が存在すればそれを読み取ります。
- `composer-lock` を省略した場合、`lockfile` と同じディレクトリに（`lockfile` も省略した場合は `working-directory` に）`composer.lock` が存在すればそれを読み取ります。npm のファイルと一緒に、1 回のリクエストで送信します。
- `lockfile` に `composer.lock` を指定した場合、そのファイルだけをスキャンします。`package.json` は、`package-json` を指定した場合だけ読み取ります。
- `python-lock` を省略した場合、`lockfile` と同じディレクトリ（`lockfile` も省略した場合は `working-directory`）で `uv.lock`、`poetry.lock`、`requirements.txt` をこの順に探し、最初に見つかった 1 つを読み取ります。`python-lock` には、`requirements/prod.txt` のように別の名前のファイルも指定できます。
- `lockfile` に `uv.lock`、`poetry.lock`、または `requirements.txt` や `requirements-dev.txt` のようなファイルを指定した場合、そのファイルだけをスキャンします。ほかのファイルは、input で指定した場合だけ読み取ります。
- input で指定していない `requirements.txt` は、項目が 1 つもなければ使いません。サービスが読めなかった場合は、警告を出し、そのファイルを除いてスキャンします。ほかに調べるファイルがなければ、step は失敗します。
- `wordpress-plugins` と `wordpress-themes` のファイル名は自由です。`lockfile` に `composer.lock` や Python のファイルを指定した場合も含めて、ほかのファイルと一緒にスキャンします。文字コードは UTF-8 か、PowerShell が書き出す UTF-16 です。
- `composer.json` は読み取りません。
- Action の実行には、`package.json`、対応ロックファイル、Python のファイル、WordPress の一覧のうち、少なくとも 1 つが必要です。
- `working-directory`、`lockfile`、`package-json`、`composer-lock`、`python-lock`、`wordpress-plugins`、`wordpress-themes`、`dockerfile`、`accepted-vulnerabilities` は GitHub workspace 内に解決される必要があります。絶対パスや workspace 外へのパストラバーサルは拒否されます。

## 4. 実行要件

- この Action の前に `actions/checkout` を実行していること
- runner 上で Node.js `20.19+` が利用可能であること
- self-hosted runner では `node` が `PATH` にあること
- workflow から `https://www.package-scanner.dev` へ外向き HTTPS 通信ができること

## 5. 公開 Inputs

次の inputs は `action.yml` で定義されており、Action の公開インターフェースの一部です。

| Name                                | Type                                         | Required | Default   | Description                                                                                                                                                        |
| ----------------------------------- | -------------------------------------------- | -------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `working-directory`                 | string                                       | No       | `.`       | `lockfile` と `package.json` を解決する基準ディレクトリです。                                                                                                      |
| `lockfile`                          | string                                       | No       | `""`      | `working-directory` からの相対パスで指定するロックファイルです。未指定時は自動検出されます。                                                                       |
| `package-json`                      | string                                       | No       | `""`      | `working-directory` からの相対パスで指定する `package.json` です。未指定時は `package.json` を使います。                                                           |
| `composer-lock`                     | string                                       | No       | `""`      | `working-directory` からの相対パスで指定する `composer.lock` です。未指定時は、ロックファイルと同じ場所にあるものを使います。                                      |
| `python-lock`                       | string                                       | No       | `""`      | `working-directory` からの相対パスで指定する `uv.lock`、`poetry.lock`、`requirements.txt` です。未指定時は、ロックファイルと同じ場所にあるものをこの順で探します。 |
| `wordpress-plugins`                 | string                                       | No       | `""`      | `wp plugin list --format=json` の出力を保存したファイルの、`working-directory` からの相対パスです。指定したときだけ調べます。                                      |
| `wordpress-themes`                  | string                                       | No       | `""`      | `wp theme list --format=json` の出力を保存したファイルの、`working-directory` からの相対パスです。指定したときだけ調べます。                                       |
| `dockerfile`                        | string                                       | No       | `""`      | `working-directory` からの相対パスで指定する Dockerfile です。Node.js、PHP、Python、WordPress のバージョンを調べます。指定しなければ送信しません。                 |
| `package-manager`                   | `npm \| pnpm \| yarn \| bun`                 | No       | `""`      | ロックファイル名から package manager を推定できない場合の任意の上書き指定です。                                                                                    |
| `fail-on-malware`                   | string                                       | No       | `"true"`  | `"false"` を指定すると、マルウェア検出時も step は成功のままになります。                                                                                           |
| `fail-on-vulnerability-severity`    | `off \| low \| moderate \| high \| critical` | No       | `"high"`  | step を失敗させる最小の脆弱性重大度です。`high` は `high` と `critical` を意味します。                                                                             |
| `fail-on-unchecked-vulnerabilities` | string                                       | No       | `"false"` | `"true"` を指定すると、脆弱性を確認できなかったパッケージがあるときに step が失敗します。それ以外は警告だけを出します。                                            |
| `accepted-vulnerabilities`          | string                                       | No       | `""`      | 受け入れた脆弱性の一覧を書いた JSON ファイルの、`working-directory` からの相対パスです。受け入れた脆弱性では step が失敗しません。                                 |
| `enable-metadata-check`             | string                                       | No       | `"false"` | `"true"` を指定すると追加の npm metadata check を要求します。`package.json` が必要です。                                                                           |
| `save-to-project`                   | string                                       | No       | `"false"` | `"true"` を指定すると、PackageScanner のチームのプロジェクトに結果を保存します。保存できない場合は警告だけを出します。                                             |

## 6. 公開 Outputs

この Action は次の outputs を公開します。

| Name                            | Type   | Description                                                      |
| ------------------------------- | ------ | ---------------------------------------------------------------- |
| `analysis-id`                   | string | サービスが返した analysis ID                                     |
| `malware-count`                 | string | マルウェア検出件数                                               |
| `vulnerability-count`           | string | 脆弱性検出件数                                                   |
| `vulnerability-unknown-count`   | string | 重大度不明の脆弱性件数                                           |
| `vulnerability-low-count`       | string | `low` 重大度の脆弱性件数                                         |
| `vulnerability-moderate-count`  | string | `moderate` 重大度の脆弱性件数                                    |
| `vulnerability-high-count`      | string | `high` 重大度の脆弱性件数                                        |
| `vulnerability-critical-count`  | string | `critical` 重大度の脆弱性件数                                    |
| `vulnerability-unchecked-count` | string | 脆弱性を確認できなかったパッケージ数                             |
| `vulnerability-accepted-count`  | string | `accepted-vulnerabilities` で受け入れた脆弱性件数                |
| `scan-url`                      | string | 保存したスキャンの URL。`save-to-project` で保存したとき以外は空 |

補足:

- これらの値は `GITHUB_OUTPUT` を通じて書き込まれます。
- `vulnerability-count` は、レスポンスに summary があればそこから導出し、なければ返却された脆弱性配列の長さにフォールバックします。
- `vulnerability-unchecked-count` は、脆弱性データベースから回答を得られなかったパッケージの件数です。`vulnerability-count` には含まれません。1 件以上ある場合、Action は workflow の警告も出します。
- `vulnerability-accepted-count` は、返却された脆弱性のうち、サービスが受け入れ済みと示したものの件数です。`vulnerability-count` と重大度別件数にも含まれます。
- 重大度別件数は正規化済みの脆弱性重大度から算出されます。
- `GITHUB_STEP_SUMMARY` が利用可能な場合は、人が読みやすい CI 出力として Markdown の要約表も書き込みます。`composer.lock`、Python のファイル、WordPress の一覧のどれかを含むスキャンでは、種類ごとに件数を分けた表も加えます。
- ログと job summary には、マルウェアと、step を失敗させた脆弱性を、パッケージごとの次にすることと一緒に、それぞれ 20 パッケージまで出します。Wordfence のデータにある脆弱性には、該当ページのリンクとライセンスの表示も加えます。文面はリリースごとに変わることがあるため、スクリプトでは outputs を使ってください。

## 7. Action が送信する内容

この Action は次のエンドポイントへ JSON リクエストを送信します。

- `POST https://www.package-scanner.dev/api/ci/analyze`

リクエストヘッダ:

```http
Content-Type: application/json
Accept: application/json
```

リクエストボディ形状:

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

`save-to-project: "true"` を指定した場合、`push`、`schedule`、`workflow_dispatch` の実行では、同じ本文に `project` を加えて別の宛先に送ります。検査と保存を1回のリクエストで行います。

- `POST https://www.package-scanner.dev/api/ci/scans`
- `Authorization: Bearer <token>`。Action が GitHub から受け取る OIDC トークンで、audience は上の宛先です

トークンを受け取れなかったときと、この宛先が成功以外のステータスを返したとき、時間内に応答しなかったとき、応答に結果がなかったときは、保存せずにスキャンし直します。保存先のプロジェクトがわからない場合と、そのほかのイベントでは、最初から保存せずにスキャンします。

挙動:

- `lockfileContent` は、対応ロックファイルが見つかった場合または明示指定された場合に含まれます
- `manager` は `lockfileContent` と一緒に含まれます
- `packageJsonContent` は、`package.json` が見つかった場合または明示指定された場合に含まれます
- `composerLockContent` は、`composer.lock` が見つかった場合または明示指定された場合に含まれます
- `phpVersionContent` は、その `composer.lock` と同じ場所にある `.php-version` の内容です。ファイルが存在し、空でないときに含まれます
- `pythonLockContent` は、Python のファイルが見つかった場合または明示指定された場合に含まれます
- `lockfileContent`、`packageJsonContent`、`composerLockContent`、`pythonLockContent` では、URL にあるユーザー名、パスワード、クエリを取り除きます
- `pythonVersionContent` は、そのファイルと同じ場所にある `.python-version` の内容です。ファイルが存在し、空でないときに含まれます
- `wordpressPluginsContent` と `wordpressThemesContent` は、`wordpress-plugins` と `wordpress-themes` で指定したファイルの内容です
- `dockerfileContent` は `dockerfile` を指定したときだけ含まれます
- `options.enableMetadataCheck` は `enable-metadata-check: "true"` のときだけ含まれます
- `options.acceptedVulnerabilities` は `accepted-vulnerabilities` のファイルの内容です。input が指定され、一覧が空でないときだけ含まれます
- `options.privateScopes` は `.package-scanner.json` の値です。`save-to-project` を指定したときだけ、保存しない場合にも含まれます。ロックファイルのディレクトリから workspace までにあるすべてのファイルのスコープを合わせて使います
- `project` は、そのうち最も近いファイルの値です。ロックファイルより上のディレクトリにあるファイルは、そのディレクトリ以下に（`node_modules`、`vendor`、`.venv`、`venv`、`site-packages` を除いて）ほかのロックファイルがないときだけ使います。`requirements.txt` は、同じようなファイルを調べるスキャンのときだけ数えます。どのプロジェクトか決められない場合は保存しません

送信前に Action が強制する検証ルール:

- `lockfileContent`、`packageJsonContent`、`composerLockContent`、`pythonLockContent`、`wordpressPluginsContent`、`wordpressThemesContent` のうち少なくとも 1 つが必要です
- ロックファイルを送る場合、package manager が判明している必要があります。
  `package-manager` は大文字小文字を区別せず、`npm`、`pnpm`、`yarn`、`bun` のいずれかである必要があります。
- `accepted-vulnerabilities` を指定した場合、ファイルが存在し、内容が JSON 配列である必要があります。各項目はサービス側で検証されます。
- Action は解析リクエストを 120 秒で中断します。この時間にはレスポンス本文の読み取りも含まれます。
- これとは別にサーバ側の検証が行われる可能性があります

脆弱性の失敗しきい値:

- Action は、利用可能な場合に返却された脆弱性重大度を検査します
- 利用可能なしきい値は `off`、`low`、`moderate`、`high`、`critical` です
- デフォルトしきい値は `high` です
- 重大度の別名は正規化され、`medium` は `moderate` として扱われます

脆弱性の受け入れ:

- 各項目は `id`（アドバイザリーの ID または別名。大文字小文字は区別しない）、`reason`（1〜300 文字）、`expires`（`YYYY-MM-DD`。UTC でその日の終わりまで有効）と、任意の `package` を持ちます。`package` を省略すると、すべてのパッケージが対象になります
- 未知の項目名、不正な値、`MAL-` で始まる ID、200 件を超える一覧は、サービスに拒否されます
- 受け入れた脆弱性は、脆弱性による失敗の判定からだけ除外されます。マルウェアと、Node.js、PHP、Python、WordPress、パッケージマネージャー自体の問題は受け入れられません
- 期限切れの項目と、一致する脆弱性がなかった項目については、workflow の警告と job summary で知らせます
- レスポンスに受け入れ済みの脆弱性も、効果がなかった項目もない場合でも、Action はそれだけでは失敗しません。一部のパッケージを確認できなかったときなど、正常な場合もあります
- pull request では、その pull request に含まれる一覧が使われます。このファイルの変更には、CODEOWNERS などによる人のレビューが必要です

## 8. 公開利用者向けのデータ取り扱い

このリポジトリは公開されているため、利用者はこの Action 実行時に CI 環境からどのデータが外へ出るのかを正確に理解しておく必要があります。

送信される可能性があるデータ:

- 対応ロックファイルの生内容
- `package.json` の生内容
- `composer.lock` と、同じ場所にある `.php-version` の生内容
- `uv.lock`、`poetry.lock`、`requirements.txt` のどれかと、同じ場所にある `.python-version` の内容
- `wordpress-plugins` と `wordpress-themes` で指定したファイルの内容
- `dockerfile` で指定した Dockerfile の生内容
- 推定または設定された package manager
- metadata-check フラグ
- `accepted-vulnerabilities` で指定したファイルの内容（理由を含む）
- `save-to-project` を使う場合は、`.package-scanner.json` の `project` と `privateScopes`。保存の対象になる実行では、リポジトリ、ブランチ、実行を示す、GitHub が発行した短時間有効なトークンも送ります

`package.json` とロックファイルでは、`git+https://user:token@github.com/acme/app.git` のトークンのように、URL にあるユーザー名、パスワード、クエリを、送る前に取り除きます。ほかの部分は調べないので、コミットするファイルに秘密の情報を書くのは避けてください。

この Action は GitHub workspace 外の任意ファイルを読み取りません。

依存関係メタデータは常に `https://www.package-scanner.dev` 上のホスト版 PackageScanner サービスへ送信されます。

## 9. 失敗条件

この Action は次の状況で失敗します。

- 設定したロックファイルパスが存在しない
- `composer-lock` や `dockerfile` に指定したファイルが存在しない、または `composer.lock` かその Dockerfile が空
- `lockfile` と `composer-lock` の両方に `composer.lock` を指定している
- `wordpress-plugins` か `wordpress-themes` に指定したファイルが存在しない、空である、両方に同じファイルを指定している、またはサービスが読めない
- WordPress の一覧を送ったのに、検査したことがレスポンスから分からない
- `composer.lock` を送ったのに、検査したことがレスポンスから分からない
- `python-lock` に指定したファイルが存在しない、または Python のファイルが空（input で指定していない `requirements.txt` を除く）
- `lockfile` と `python-lock` の両方に Python のファイルを指定している
- Python のファイルを送ったのに、検査したことがレスポンスから分からない
- ロックファイルはあるが package manager を判定できない
- 対応ロックファイル、Python のファイル、`package.json` のどれも存在しない
- API が JSON または非 JSON の body を伴う非成功ステータスを返した
- HTTP レスポンスが成功扱いでも JSON として不正だった
- 成功レスポンスが JSON オブジェクトではない、または `malware` / `vulnerabilities` / `unusedAcceptances` が存在するのに配列ではない
- `package-manager` が `npm`、`pnpm`、`yarn`、`bun` 以外に設定されている
- 解析リクエストが 120 秒のタイムアウトを超えた、またはレスポンスを受け取る前に失敗した
- `fail-on-vulnerability-severity` 以上で、受け入れていない脆弱性が返された
- `accepted-vulnerabilities` のファイルがない、読み取れない、正しい JSON 配列ではない、またはサービスに項目を拒否された
- `save-to-project` を使う場合に、`.package-scanner.json` が JSON オブジェクトでない、`privateScopes` が正しくない、または workspace の外を指している。保存を妨げるそのほかの問題では警告だけを出します（別のブランチと古い実行では notice）
- マルウェアが検出され、かつ `fail-on-malware` が `"false"` ではない
- 脆弱性を確認できなかったパッケージがあり、かつ `fail-on-unchecked-vulnerabilities` が `"true"` である

代表的なエラーメッセージ:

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

## 10. Action が利用するレスポンス契約

バックエンドサービスは、Action が必要とする以上のフィールドを返す可能性があります。公開ドキュメントとして安定契約とみなすべきなのは、Action が実際に利用している部分集合だけです。

Action は、次の値を提供しうる JSON レスポンスを想定しています。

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

Action における利用方法:

- `analysisId` -> `analysis-id`
- `malware.length` -> `malware-count`。このフィールドがない応答では、マルウェアについて
  何も分からないため、ステップは失敗します
- `summary.vulnerabilityCount` が 0 以上の整数である場合はその値、それ以外は `vulnerabilities.length` -> `vulnerability-count`
- 正規化済みの重大度バケット -> `vulnerability-unknown-count`、`vulnerability-low-count`、`vulnerability-moderate-count`、`vulnerability-high-count`、`vulnerability-critical-count`
- `summary.vulnerabilityUncheckedCount` が 0 以上の整数である場合はその値、それ以外は `0` -> `vulnerability-unchecked-count`。すべて確認できた場合、サービスはこのフィールドを省略します
- `accepted` オブジェクトを持つ `vulnerabilities` の件数 -> `vulnerability-accepted-count`
- `unusedAcceptances` -> workflow の警告と job summary。報告するものがない場合、サービスはこのフィールドを省略します
- 拒否されたリクエストの `details.issues` -> エラーメッセージ。`options.acceptedVulnerabilities` に関するものだけを使います
- `save` -> `status` が `saved` のとき `scan-url`。`refused` のときは `code` と `message` をもとにワークフローの警告か notice を出します。`/api/ci/scans` だけが返すフィールドです
- 拒否されたリクエストの `code` -> エラーメッセージ
- `ecosystems` -> `composer.lock`、Python のファイル、WordPress の一覧が検査されたことの確認。`packages` や検出結果（`ecosystem` に同じ名前を持つ。npm にはない）と合わせて、job summary の種類ごとの表に使います
- 脆弱性の `source` -> 該当ページのリンクと、ライセンスの表示
- `isPartialRequirements` -> `requirements.txt` に直接依存だけが書かれているようだと、workflow の警告と job summary で知らせます
- `assessment.actions` -> マルウェアと、step を失敗させたパッケージの、次にすること。`assessment.handling` -> パッケージの下に出す決まり。どちらもない場合も、パッケージは表示します。通常使われない文字を含む名前やバージョンは表示しません
- `runtime` -> `status` が `update-required` か `end-of-life` の項目を、workflow の警告と job summary で知らせます
- `summary.total` -> コンソール要約のみに利用し、正式な Action output には含めない

この Action の利用者は、バックエンドレスポンス全体ではなく、文書化された outputs に依存してください。

## 11. ワークフロー例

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

## 12. 互換性とバージョニング

- 利用者は `Kazuki-tam/package-scanner-ci@v1` のようなメジャータグを参照してください
- 互換性を壊す変更は `v2` のような新しいメジャータグでリリースすべきです
- 後方互換のある変更は既存メジャー系列内でリリースできます
- 公開ドキュメントは `action.yml` と、`src/entrypoints/action.ts` および `src/application/run-package-scanner-action.ts` の実行時挙動に合わせておく必要があります

## 13. メンテナ向けメモ

このリポジトリを更新するときは:

- `action.yml` の inputs / outputs を最優先の公開 API として扱う
- この文書は利用者から見える挙動に集中させる
- Action が本当に依存しているのでない限り、内部専用のバックエンドフィールドを文書化しない
- 公開 inputs を追加または変更したら examples も更新する
