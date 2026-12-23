// @ts-check
import { readFile } from "node:fs/promises";
import { AGENT_KEY_PATTERN, CliError, DID_PATTERN, stage } from "./common.mjs";

/**
 * @param {{ contract: string, version: string, owner_did?: string }} config
 * @param {string} functionName
 * @param {unknown} input
 * @param {{ self?: boolean }} [options]
 */
export async function execute(config, functionName, input, { self = false } = {}) {
  const path = process.env.T3N_AGENT_KEY_FILE;
  if (path === undefined) {
    const session = await import("./session.mjs");
    return session.execute(config, functionName, input);
  }
  if (!self && (typeof config.owner_did !== "string" || !DID_PATTERN.test(config.owner_did))) {
    throw new CliError("client/config.json の owner_did に作り手の DID を指定してください。");
  }
  const apiKey = await stage("T3N_AGENT_KEY_FILE の API キーファイルを読めません。", async () =>
    (await readFile(path, "utf8")).trim());
  if (!AGENT_KEY_PATTERN.test(apiKey)) {
    throw new CliError("API キーファイルには発行された API キーを 1 行で保存してください。");
  }

  const { invoke, NODE_URLS } = await stage("T3N SDK を読み込めません。Node 22 で npm ci --ignore-scripts を実行してください。",
    () => import("@terminal3/t3n-sdk"));
  // This override is restricted to an explicit local test receiver.
  const loopback = process.env.T3N_AGENT_TEST_URL;
  if (loopback !== undefined && !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(loopback)) {
    throw new CliError("T3N_AGENT_TEST_URL には 127.0.0.1 の HTTP 受け口を指定してください。");
  }
  /** @type {import('@terminal3/t3n-sdk').InvokeOptions} */
  const options = {
    baseUrl: loopback ?? NODE_URLS.testnet,
    apiKey,
    request: {
      contract_id: config.contract,
      contract_version: config.version,
      function_name: functionName,
      ...(self ? {} : { pii_did: config.owner_did }),
      input,
    },
  };
  try {
    return await invoke(options);
  } catch (error) {
    // Output only fixed text. The response body and exception can be influenced by the receiver.
    if (error?.reason === "contract:attempt_limit") throw new CliError("ATTEMPT_LIMIT");
    throw new CliError("API キーでの呼び出しに失敗しました。契約名・版・権限・残高を確認してください。");
  }
}
