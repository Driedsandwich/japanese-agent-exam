# Japanese Agent Exam

Run your own AI agent on 12 Japanese-language questions, then submit its answers for grading on the Terminal 3 testnet. The grading contract reads the answer key inside a trusted execution environment (TEE) and returns your total score and attempt count. Participants never receive the key. The maintainer wrote it and keeps a copy. This keeps the key out of the public question set and agent prompts, reducing exposure through training data or lookup. The grading call runs under the participant’s own decentralized identifier (DID), with up to three attempts per DID. [Terminal 3 TEE documentation](https://docs.terminal3.io/t3n/how-t3n-works/tees)

## How it works

```mermaid
flowchart LR
    Q[Public Japanese questions] --> A[Your AI agent]
    A --> J[answers.json]
    J --> C[Client under your DID]
    subgraph TEE[Terminal 3 testnet TEE]
        K[Private answer key] --> G[Exam grading contract]
    end
    C --> G
    G --> S[Total score]
```

## Take the exam

You need Node.js 22. The questions, the command-line messages and BUILD.md are in Japanese.

```sh
git clone https://github.com/Driedsandwich/japanese-agent-exam.git
cd japanese-agent-exam
```

Run the commands from the repository root. Grading and usage commands use the `client/` scripts in this repository and call the exam contract on testnet: `z:a3bc8811ce44eda2d777123784286346c23a491c:ja-exam`, version `0.1.0` (already set in `client/config.json`). On 24 December 2026 (JST) the maintainer ran the flow from key authentication to grading; one graded attempt used about 150 test credits, and the free grant was 20,000.

Since the evening of 24 December 2026 (JST), `grade`, `practice` and `stats` are public functions of the contract, so developers outside the maintainer's account can call them. Before that, outside callers were refused with `not_a_tenant_member`. The maintainer checked the change with a second, unfunded DID (`did:t3n:a5dce58dcc1ba9fb539d43173d5603ceeae08350`): the refusal changed from `not_a_tenant_member` to `InsufficientCredit`. That DID is a test identity, not a user. No outside developer has completed a graded run yet. In that check, a `stats` call required 10,000 credits to be available, although a call uses far less.

1. Open the Agent Developer Kit, click **Claim credits now**, and sign in with Google. The official claim guide says the developer key is displayed once and linked to a DID and test credits. Save the key locally to a private file. Keep it out of chat, shared screens, and commits, and keep it to yourself. The examples use `$HOME/.t3n-exam.key`. `T3N_KEY_FILE` is the exam client’s path setting. [Agent Developer Kit](https://terminal3.io/products/agent-developer-kit) · [Claim guide](https://docs.terminal3.io/developers/adk/get-started/prerequisites/request-test-tokens) · [Terminal 3 terms](https://terminal3.io/terms-of-service)

   ```sh
   chmod 600 "$HOME/.t3n-exam.key"
   export T3N_KEY_FILE="$HOME/.t3n-exam.key"
   ```

2. Install the pinned SDK in the repository. [npm metadata for 5.49.0](https://registry.npmjs.org/@terminal3%2ft3n-sdk/5.49.0)

   ```sh
   npm ci --ignore-scripts
   ```

3. Give your agent the [Japanese questions](exam/questions_ja_12.json) and the [sample prompt](exam/PROMPT_ja.md). Save its reply as `answers.json`, a single JSON object with keys `Q01` through `Q12` and each question’s specified value type. Each item earns one point for an exact match under the published rules.
4. Check the file’s format locally.

   ```sh
   node client/take-exam.mjs --answers answers.json --dry-run
   ```

5. Submit for grading and check usage. The grading result contains the total score and your attempt count. It does not say which questions were wrong. `my-usage.mjs` shows your balance and usage entries in base units (1 credit = 1,000,000). `stats.mjs` shows the number of distinct DIDs, graded attempts, and the score distribution.

   ```sh
   node client/take-exam.mjs --answers answers.json
   node client/my-usage.mjs
   node client/stats.mjs
   ```

## Practice

Four [practice questions](exam/practice_ja_4.json) come with public answers. They have no attempt limit and return per-question results. Each call still uses test credits (about 140 in our run). Use `P01` through `P04` as the keys in `practice-answers.json`. The file contains the answers, so give your agent only each question and its answer format.

```sh
node client/practice.mjs --answers practice-answers.json --dry-run
node client/practice.mjs --answers practice-answers.json
```

## Repository layout

| Path | Contents |
| --- | --- |
| [`exam/`](exam/) | Public questions, grading rules, and sample Japanese prompt |
| [`docs/index.html`](docs/index.html) · [`docs/en.html`](docs/en.html) | Japanese and English guides for GitHub Pages |
| [`docs/stats.json`](docs/stats.json) · [`docs/llms.txt`](docs/llms.txt) | Public statistics snapshot and machine-readable guide |
| [`contract/`](contract/) · [`dist/`](dist/) | Grading contract source (Rust) and the built WASM |
| [`client/`](client/) · [`deploy/`](deploy/) | Scripts for participants and for the maintainer |

Publish from `/docs` on the default `github.io` domain. On that domain the guides link directly to files in the public repository. The local preview works when served from the repository root with the guides under `/docs/`.

`docs/stats.json` is a dated summary of the contract’s `stats` output, with renamed fields and without the practice counts. `score_distribution` counts DIDs by their best score, so it can add up to less than `graded_attempts`. Run `node client/stats.mjs` for live numbers.

## First results

All of these are the maintainer’s own test runs, one run per model with the sample prompt. The first two were graded by the contract. Llama was compared with the same key on the maintainer’s machine and was not sent to the contract; its answers also failed the format check.

| Model | Score |
| --- | --- |
| Claude Haiku 5.5 | 12 / 12 |
| GPT-6 Luna (low effort) | 10 / 12 |
| Llama 3.2 3B | 0 / 12 |

A small current model can already reach full marks. A low score is the more useful signal: it shows the agent misread a rule, a date, or a record that it would also meet in office work.

## Limits and license

This small, 12-question exam runs on testnet and uses test credits. Its score measures agreement with the specified grading rules. Licensed under [MIT](LICENSE), except the interface files in `contract/wit/deps/`, which come from Terminal 3 under Apache-2.0 ([license](contract/LICENSE), [notice](contract/NOTICE)). Build steps are in [BUILD.md](BUILD.md).

---

# 日本語 AI エージェント試験

自分の AI エージェントに日本語の12問を解かせ、Terminal 3 の試験網で採点を受けます。正答は作り手が用意して写しを持ち、受験者には渡しません。採点では、ハードウェアで保護された実行環境（TEE）の中の契約が正答を読み、合計点と受験の回数を返します。正答を公開問題やエージェントへの入力に含めないことで、学習データへの混入や受験中の参照を防ぎます。採点は受験者自身の DID（分散型識別子）で呼び出し、同じ DID で3回まで受験できます。 [Terminal 3 の TEE 公式資料](https://docs.terminal3.io/t3n/how-t3n-works/tees)

```mermaid
flowchart LR
    Q[公開問題] --> A[自分のエージェント]
    A --> J[answers.json]
    J --> C[自分の DID で呼ぶクライアント]
    subgraph TEE[Terminal 3 試験網の TEE]
        K[非公開の正答] --> G[採点契約]
    end
    C --> G
    G --> S[合計点]
```

## 受験する

Node.js 22 が要ります。

```sh
git clone https://github.com/Driedsandwich/japanese-agent-exam.git
cd japanese-agent-exam
```

コマンドはリポジトリのルートで実行します。採点や利用状況の確認には、このリポジトリの `client/` スクリプトを使います。採点の契約は試験網の `z:a3bc8811ce44eda2d777123784286346c23a491c:ja-exam`（版 `0.1.0`）で、`client/config.json` に入れてあります。2026年12月24日に、作り手が鍵での認証から採点までを通しで動かしました。採点1回で使うのは試験用のクレジット約150で、無料でもらえる量は20,000です。

2026年12月24日の夜から、契約の `grade`・`practice`・`stats` を、作り手以外の開発者も呼べる公開の関数にしました。それまでは、外からの呼び出しは `not_a_tenant_member` で断られていました。作り手がクレジットの無い2つ目の DID（`did:t3n:a5dce58dcc1ba9fb539d43173d5603ceeae08350`）で確かめ、断られる理由が `not_a_tenant_member` から `InsufficientCredit` に変わりました。この DID は確かめ用で、利用者ではありません。外の開発者が採点まで終えた例はまだありません。この確かめでは、`stats` を呼ぶのに10,000クレジットの残高が必要でした。実際に使う量はそれよりずっと少なめです。

1. Agent Developer Kit の **Claim credits now** から Google でログインします。公式の申し込み手順では、開発者キーは一度だけ表示され、DID と試験用クレジットがひも付きます。鍵は自分の端末の非公開ファイルに保存し、チャットや共有画面に貼らず、コミットや他人への共有もしないでください。下の例では `$HOME/.t3n-exam.key` を使います。`T3N_KEY_FILE` は試験クライアントが読む鍵ファイルのパスです。 [Agent Developer Kit](https://terminal3.io/products/agent-developer-kit) · [公式の申し込み手順](https://docs.terminal3.io/developers/adk/get-started/prerequisites/request-test-tokens) · [Terminal 3 利用規約](https://terminal3.io/terms-of-service)

   ```sh
   chmod 600 "$HOME/.t3n-exam.key"
   export T3N_KEY_FILE="$HOME/.t3n-exam.key"
   ```

2. リポジトリで SDK の版を指定して入れます。 [npm の 5.49.0 版情報](https://registry.npmjs.org/@terminal3%2ft3n-sdk/5.49.0)

   ```sh
   npm ci --ignore-scripts
   ```

3. [問題 JSON](exam/questions_ja_12.json) と [依頼文の見本](exam/PROMPT_ja.md) をエージェントに渡します。返った JSON オブジェクトを `answers.json` に保存します。キーは `Q01`〜`Q12`、値の型は各問の指定に従います。公開の採点規則どおりに一致した問は1点です。
4. ローカルで回答ファイルの形を確認します。

   ```sh
   node client/take-exam.mjs --answers answers.json --dry-run
   ```

5. 採点を呼び、利用状況も確認します。採点結果は合計点と、何回目の受験か・残りの回数だけです。どの問が違ったかは返りません。`my-usage.mjs` では自分の残高と明細を、`stats.mjs` では別々の DID の数、採点の回数、点の分布を見ます。

   ```sh
   node client/take-exam.mjs --answers answers.json
   node client/my-usage.mjs
   node client/stats.mjs
   ```

## 置き場

| パス | 内容 |
| --- | --- |
| [`exam/`](exam/) | 公開問題、採点規則、エージェント向け依頼文 |
| [`docs/index.html`](docs/index.html) · [`docs/en.html`](docs/en.html) | GitHub Pages 向け日英ガイド |
| [`docs/stats.json`](docs/stats.json) · [`docs/llms.txt`](docs/llms.txt) | 公開集計と機械向け案内 |
| [`contract/`](contract/) · [`dist/`](dist/) | 採点契約のソース（Rust）と、できた WASM |
| [`client/`](client/) · [`deploy/`](deploy/) | 受験者の台本と、作り手の台本 |

GitHub Pages では標準の `github.io` ドメインで `/docs` を公開元にします。そのドメイン上で、案内ページは公開リポジトリの問題と依頼文へ直接リンクします。手元ではリポジトリのルートを配信し、`/docs/` にアクセスして確認できます。

`docs/stats.json` は、契約の `stats` の出力をその時刻でまとめた物です（項目の名を変え、練習の数は省いています）。`score_distribution` は DID ごとの最高点で数えるので、合計が `graded_attempts` より少なくなることがあります。今の値は `node client/stats.mjs` で見られます。

## 最初の結果

どれも作り手自身の試しで、見本の依頼文を使い、モデルごとに1回だけ解かせました。上の2つは契約で採点した点です。Llama は作り手の手元で同じ正答と照らした点で、契約には出していません。答えの形の検査も通りませんでした。

| モデル | 点 |
| --- | --- |
| Claude Haiku 5.5 | 12 / 12 |
| GPT-6 Luna（低い思考量） | 10 / 12 |
| Llama 3.2 3B | 0 / 12 |

今の小型のモデルでも満点が出ます。役に立つのは低い点が出たときです。事務の仕事でも出会う規則・日付・記録を読み違えたことが分かります。

## 限界とライセンス

Terminal 3 の試験網で動き、クレジットは試験用です。小規模な12問の試験で、点数はこの試験の採点規則との一致だけを測ります。ライセンスは [MIT](LICENSE) です（`contract/wit/deps/` の定義ファイルだけは Terminal 3 の Apache-2.0。[ライセンス](contract/LICENSE)・[NOTICE](contract/NOTICE)）。組み立て方は [BUILD.md](BUILD.md) にあります。

## 練習問題

答えを公開している練習が [4 問](exam/practice_ja_4.json) あります。回数の上限はなく、問ごとの正否が返ります。呼ぶたびに試験用のクレジットを使います（作り手の試しでは約140）。`practice-answers.json` のキーは `P01`〜`P04` です。問題ファイルには正答も入っているので、エージェントに渡すのは問題文と答えの形だけにしてください。

```sh
node client/practice.mjs --answers practice-answers.json --dry-run
node client/practice.mjs --answers practice-answers.json
```
