import { parseArgs } from "node:util";
import { readAnswers } from "./answers.mjs";
import { CliError, contractConfig, json, run } from "./common.mjs";
import { execute } from "./execute.mjs";

await run(async () => {
  const { values } = parseArgs({
    options: { answers: { type: "string" }, "dry-run": { type: "boolean" }, self: { type: "boolean" } },
  });
  if (!values.answers) {
    throw new CliError("使い方  node client/take-exam.mjs --answers answers.json [--dry-run] [--self]");
  }
  const submission = await readAnswers(values.answers);
  if (values["dry-run"]) {
    json({ valid: true, questions: 12 });
    return;
  }

  const config = await contractConfig();
  const result = await execute(config, "grade", submission, { self: values.self });
  const { score, total, attempt, attempts_left: remaining } = result ?? {};
  if (![score, attempt, remaining].every(Number.isSafeInteger) ||
      total !== 12 || score < 0 || score > total ||
      attempt < 1 || attempt > 3 || remaining !== 3 - attempt) {
    throw new CliError("grade の応答形式を確認できません。再送する前に採点の確定状況を確認してください。");
  }
  json({ score, total, attempt, attempts_left: remaining });
});
