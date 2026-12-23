import { parseArgs } from "node:util";
import { CliError, contractConfig, json, run } from "./common.mjs";
import { execute } from "./execute.mjs";

const count = (value) => Number.isSafeInteger(value) && value >= 0;

await run(async () => {
  const { values } = parseArgs({ options: { self: { type: "boolean" }, "dry-run": { type: "boolean" } } });
  if (values["dry-run"]) {
    json({ valid: true });
    return;
  }
  const result = await execute(await contractConfig(), "stats", {}, { self: values.self });
  const { unique_callers, total_attempts, best_score_distribution, practice_calls, practice_callers } = result ?? {};
  const hasPractice = practice_calls !== undefined || practice_callers !== undefined;
  if (!count(unique_callers) || !count(total_attempts) ||
      !Array.isArray(best_score_distribution) || best_score_distribution.length !== 13 ||
      !best_score_distribution.every(count) ||
      (hasPractice && (!count(practice_calls) || !count(practice_callers) || practice_callers > practice_calls))) {
    throw new CliError("stats の応答形式を確認できません。");
  }
  json({ unique_callers, total_attempts, best_score_distribution,
    ...(hasPractice ? { practice_calls, practice_callers } : {}),
  });
});
