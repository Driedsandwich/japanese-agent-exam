import { parseArgs } from "node:util";
import { readPracticeAnswers } from "./answers.mjs";
import { CliError, contractConfig, json, run } from "./common.mjs";
import { execute } from "./execute.mjs";

await run(async () => {
  const { values } = parseArgs({
    options: { answers: { type: "string" }, "dry-run": { type: "boolean" }, self: { type: "boolean" } },
  });
  if (!values.answers) {
    throw new CliError("使い方  node client/practice.mjs --answers practice-answers.json [--dry-run] [--self]");
  }
  const submission = await readPracticeAnswers(values.answers);
  if (values["dry-run"]) {
    json({ valid: true, questions: 4 });
    return;
  }
  const result = await execute(await contractConfig(), "practice", submission, { self: values.self });
  const { results, score, total } = result ?? {};
  if (total !== 4 || !Array.isArray(results) || results.length !== total ||
      !results.every((item) => typeof item === "boolean") || score !== results.filter(Boolean).length) {
    throw new CliError("practice の応答形式を確認できません。");
  }
  json({ results, score, total });
});
