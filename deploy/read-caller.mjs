import { parseArgs } from "node:util";
import { CliError, DID_PATTERN, json, run, stage } from "../client/common.mjs";
import { connectOwner } from "../client/session.mjs";

// SDK 5.49.0 dist/index.d.ts 6453–6464. Run with the map owner's key.
await run(async () => {
  const { values } = parseArgs({ options: { did: { type: "string" } } });
  if (!DID_PATTERN.test(values.did)) {
    throw new CliError("使い方  node deploy/read-caller.mjs --did did:t3n:<40桁の小文字16進>");
  }
  const { tenant, contract } = await connectOwner();
  const key = values.did.slice("did:t3n:".length);
  const raw = await stage("exam-counts の所有者読み出しに失敗しました。試験網の入口と map の設定を確認してください。",
    () => tenant.maps.entryGet("exam-counts", key));
  if (raw === null) {
    json({ contract, did: values.did, caller: null });
    return;
  }
  const value = await stage("呼び出し元の記録を読めません。", () => JSON.parse(raw));
  const { attempts, best_score } = value ?? {};
  if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 3 ||
      !Number.isSafeInteger(best_score) || best_score < 0 || best_score > 12) {
    throw new CliError("呼び出し元の記録の形式が不正です。");
  }
  json({ contract, did: values.did, caller: { attempts, best_score } });
});
