import { readFile } from "node:fs/promises";

export const CONTRACT_TAIL = "ja-exam";
export const CONTRACT_VERSION = "0.1.0";
export const DID_PATTERN = /^did:t3n:[0-9a-f]{40}$/;
export const CONTRACT_PATTERN = /^z:[0-9a-f]{40}:ja-exam$/;
export const AGENT_KEY_PATTERN = /^t3n_key_[0-9a-f]{16}\.[0-9a-f]+$/;
export class CliError extends Error {}

export async function run(main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof CliError ? error.message : "引数または処理を確認してください。");
    process.exitCode = 1;
  }
}

export async function stage(message, action) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof CliError) throw error;
    throw new CliError(message);
  }
}

export async function contractConfig() {
  const config = await stage("client/config.json を読み込めません。", async () =>
    JSON.parse(await readFile(new URL("./config.json", import.meta.url), "utf8")));
  if (!CONTRACT_PATTERN.test(config?.contract) || config.version !== CONTRACT_VERSION) {
    throw new CliError("client/config.json に作り手から受け取った契約名と版 0.1.0 を指定してください。");
  }
  return config;
}

export function json(value) {
  console.log(JSON.stringify(value));
}
