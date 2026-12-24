# 採点契約の組み立て方

## 契約の決まり

- `grade` は `{"answers":{"Q01":…,"Q12":…}}` に Q01〜Q12 をすべて含めて渡す。成功応答は `score`、`total`、`attempt`、`attempts_left` の 4 項目。公開の採点規則と各問の「答えの形」に従い、JSON の型、文字列のデコード後の文字、整数値、配列の長さと順を比較する。小数点や指数を使った整数欄は不一致。文字列の正規化は行わない。入力の外枠や問題 ID の欠落は `INVALID_SUBMISSION`。12 個の ID がそろっている場合は型や値の不一致をその問の 0 点とする。CLI の送信前検査と dry-run では型と指定長も検査する。
- `exam-keys` の `v1` に正答の `{"answers":{…}}` 全体を 1 値で保存する。登録台本は、実行時に指定されたファイルの `answers` または Q01〜Q12 のオブジェクトを読み、検査してこの形式に整える。このリポジトリに正答は入っていない。
- `exam-counts` には認証 DID の生バイトを小文字 hex にしたキーで `{"attempts":k,"best_score":n}` を保存する。 `stats` キーには `{"unique_callers":…,"total_attempts":…,"best_score_distribution":[…],"practice_calls":…,"practice_callers":…}` を保存する。練習した DID は `practice:<DID の hex>` のキーで覚える。分布は添字 0〜12 が得点に対応する。 `stats` の応答はこの 3 項目と、練習の回数 `practice_calls`・練習した DID の数 `practice_callers`。2 つの状態書き込みは同じ取引内で確定する。
- 採点が確定した呼び出しだけが 1 回として数えられる。4 回目以降は WIT エラー `T3N_ERROR[attempt_limit]: ATTEMPT_LIMIT`。対応するノードのエラー理由は `contract:attempt_limit`。共有の集計キーがあるため同時呼び出しで競合し得る。応答の受信に失敗したときは、再送する前に確定状況を確認する。 [エラー仕様 93–112 行](https://docs.terminal3.io/developers/adk/tips/common-errors.md) · [取引競合と課金 41–57 行](https://docs.terminal3.io/t3n/how-t3n-works/tokens.md)
- `practice` は公開の練習 4 問を採点し、問ごとの正否を返す。回数の上限はなく、本試験の回数には数えない。

## 組み立て

できあがる `dist/ja_exam.wasm` は **199,655 バイト**、SHA-256 は `8c106436ad8afd23fc25829776c72eff24aa76fd23acbf468111c6df2939f53a`。

確かめた環境は Linux x86_64、Rust 1.92.0、`wasm32-wasip2`、wasm-tools 1.245.1。リポジトリの直下で実行する。C のリンカがある環境では `cc` の包みと `ZIG` で始まる変数は要らない。

```bash
set -euo pipefail
out="$PWD"   # repository root
export RUSTUP_HOME="$PWD/.tools/rustup" CARGO_HOME="$PWD/.tools/cargo"
export CARGO_TARGET_DIR="$PWD/.tools/target"
export ZIG_GLOBAL_CACHE_DIR="$PWD/.tools/zig-global-cache"
export ZIG_LOCAL_CACHE_DIR="$PWD/.tools/zig-cache"
mkdir -p .tools/bin
curl -fsSL https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init -o .tools/rustup-init
chmod +x .tools/rustup-init
.tools/rustup-init -y --no-modify-path --profile minimal --default-toolchain 1.92.0 --target wasm32-wasip2
export PATH="$PWD/.tools/bin:$CARGO_HOME/bin:$PATH"
cat > .tools/bin/cc <<'SH'
#!/bin/sh
exec "${ZIG:-zig}" cc "$@"
SH
chmod +x .tools/bin/cc

rustup component add rustfmt --toolchain 1.92.0
cargo +1.92.0 fmt --manifest-path "$out/contract/Cargo.toml" --check
cargo +1.92.0 test --locked --color never --manifest-path "$out/contract/Cargo.toml"
RUSTFLAGS="--remap-path-prefix=$PWD=/build --remap-path-prefix=$CARGO_HOME=/cargo --remap-path-prefix=$RUSTUP_HOME=/rustup" cargo +1.92.0 build --locked --release --target wasm32-wasip2 --manifest-path "$out/contract/Cargo.toml"
cp "$CARGO_TARGET_DIR/wasm32-wasip2/release/ja_exam.wasm" "$out/dist/ja_exam.wasm"

curl -fsSL https://github.com/bytecodealliance/wasm-tools/releases/download/v1.245.1/wasm-tools-1.245.1-x86_64-linux.tar.gz -o .tools/wasm-tools.tar.gz
printf '%s  %s\n' b171e20fd107e63e89ef6c936b5581597666a086af677d7818de92b7cdd5a86d .tools/wasm-tools.tar.gz | sha256sum -c -
tar -xzf .tools/wasm-tools.tar.gz -C .tools/bin --strip-components=1 wasm-tools-1.245.1-x86_64-linux/wasm-tools
wasm-tools validate "$out/dist/ja_exam.wasm"
wasm-tools component wit "$out/dist/ja_exam.wasm"
wc -c < "$out/dist/ja_exam.wasm"
sha256sum "$out/dist/ja_exam.wasm"
```

`contract/wit/deps/` の 2 つのファイルは、Terminal 3 の公式の見本 [agent-vault-starter](https://github.com/Terminal-3/agent-vault-starter)（コミット `1c133f9`）から、そのまま写した。この 2 つだけは Apache-2.0 で、条文と NOTICE を同じフォルダに置いた。

## 外の人に開く設定

`deploy/deploy.mjs` は公開の関数を指定せずに登録する。登録した後に、SDK 5.50.0 以上の `tenant.contracts.setPublicFunctions({ tail: "ja-exam", public_functions: ["grade", "practice", "stats"] })` を持ち主の鍵で呼ばないと、外の人は `not_a_tenant_member` で断られる。版を上げるたびに呼び直す。 [Who can call your contract](https://docs.terminal3.io/developers/adk/get-started/walkthrough/register-contract.md#who-can-call-your-contract)
