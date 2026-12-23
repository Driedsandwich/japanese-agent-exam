import { readFile } from "node:fs/promises";
import { CliError } from "./common.mjs";

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value) &&
  !JSON.isRawJSON(value);
const text = (value) => typeof value === "string" && value.isWellFormed();
const integer = (value) => Number.isSafeInteger(value) || JSON.isRawJSON(value);
const list = (check, length) => (value) =>
  Array.isArray(value) && (length === undefined || value.length === length) &&
  value.every(check);

const checks = {
  Q01: text,
  Q02: text,
  Q03: text,
  Q04: text,
  Q05: text,
  Q06: list(text, 5),
  Q07: list(text),
  Q08: list(integer, 3),
  Q09: (value) => Array.isArray(value) && value.length === 2 &&
    integer(value[0]) && list(text)(value[1]),
  Q10: list(text, 2),
  Q11: list(text, 4),
  Q12: integer,
};

// JSON.parse normally rounds large integers and loses the decimal/exponent spelling.
function parseNumber(_key, value, context) {
  if (typeof value !== "number") return value;
  if (!/^-?(?:0|[1-9][0-9]*)$/.test(context.source)) return null;
  return Number.isSafeInteger(value) ? value : JSON.rawJSON(context.source);
}

async function readSubmission(path, { forKey = false, ids }) {
  let document;
  try {
    const bytes = await readFile(path);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    document = JSON.parse(source, parseNumber);
  } catch {
    throw new CliError("指定のファイルから UTF-8 JSON を読めません。");
  }

  if (!isObject(document)) {
    throw new CliError("JSON の最上位はオブジェクトにしてください。");
  }
  // Accept the documented form ({"Q01": …, "Q12": …}) and the wrapped form ({"answers": {…}}).
  const wrapped = Object.hasOwn(document, "answers") &&
    (forKey || Object.keys(document).length === 1);
  const answers = wrapped ? document.answers : document;
  if (!isObject(answers) || Object.keys(answers).length !== ids.length ||
      !ids.every((id) => Object.hasOwn(answers, id))) {
    throw new CliError(`answers に ${ids[0]}〜${ids.at(-1)} をすべて指定してください。`);
  }
  return answers;
}

export async function readAnswers(path, { forKey = false } = {}) {
  const answers = await readSubmission(path, { forKey, ids: Object.keys(checks) });
  for (const [id, check] of Object.entries(checks)) {
    if (!check(answers[id])) {
      throw new CliError(forKey ? "正答ファイルの値の型か配列の長さが不正です。" :
        `${id} の値の型か配列の長さが不正です。`);
    }
  }
  return { answers };
}

export async function readPracticeAnswers(path) {
  return { answers: await readSubmission(path, { ids: ["P01", "P02", "P03", "P04"] }) };
}
