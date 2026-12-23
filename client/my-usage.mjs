import { parseArgs } from "node:util";
import { CliError, json, run, stage } from "./common.mjs";
import { connect } from "./session.mjs";

function readInteger(value, min, max, option) {
  if (!/^(?:0|[1-9][0-9]*)$/.test(value) || Number(value) < min || Number(value) > max) {
    throw new CliError(`${option} の整数が範囲外です。`);
  }
  return Number(value);
}

// SDK 5.49.0 dist/index.d.ts 2340–2438, 2940–2970.
await run(async () => {
  const { values } = parseArgs({
    options: {
      "balance-only": { type: "boolean" },
      charges: { type: "boolean" },
      limit: { type: "string" },
      "after-seq": { type: "string" },
    },
  });
  if (values["balance-only"] && (values.charges || values.limit !== undefined ||
      values["after-seq"] !== undefined)) {
    throw new CliError("--balance-only は単独で指定してください。");
  }
  const options = {};
  if (values.limit !== undefined) options.limit = readInteger(values.limit, 1, 200, "--limit");
  if (values["after-seq"] !== undefined) {
    options.after_seq = readInteger(values["after-seq"], 0, Number.MAX_SAFE_INTEGER, "--after-seq");
  }
  if (values.charges) options.kinds = ["charge"];

  const { t3n, did } = await connect();
  const balance = await stage("本人の残高を取得できません。", () => t3n.getBalance());
  if (values["balance-only"]) {
    json({ captured_at: new Date().toISOString(), did, units: "base", balance });
    return;
  }

  const usage = await stage("本人の使用明細を取得できません。", () => t3n.getUsage(options));
  json({ captured_at: new Date().toISOString(), did, units: "base", balance, usage });
});
