import { readFile } from "node:fs/promises";
import { CliError, CONTRACT_TAIL, DID_PATTERN, stage } from "./common.mjs";

const environment = "testnet";
const quiet = { debug() {}, info() {}, warn() {}, error() {} };
const platformReasons = new Set([
  "contract_disabled", "contract_invalid", "contract_not_registered", "fuel_exhausted",
  "insufficient_credit", "map_access_denied", "map_not_declared", "not_a_tenant_member",
  "rate_limited", "temporarily_unavailable",
]);

// SDK 5.49.0 dist/index.d.ts 229–252, 384, 893–922, 2837–2851,
// 4321–4332, 5987–5992, 6033–6051. Quickstart .md 58–95.
export async function connect() {
  const path = process.env.T3N_KEY_FILE;
  if (!path) throw new CliError("T3N_KEY_FILE に鍵ファイルのパスを指定してください。");
  const raw = await stage("T3N_KEY_FILE の鍵ファイルを読めません。", async () =>
    (await readFile(path, "utf8")).trim());
  if (!/^(?:0x)?[0-9a-fA-F]{64}$/.test(raw)) {
    throw new CliError("鍵ファイルには申請時に受け取った開発者鍵を 1 行で保存してください。");
  }
  const privateKey = raw.startsWith("0x") ? raw : `0x${raw}`;

  const sdk = await stage("T3N SDK を読み込めません。Node 22 で npm ci --ignore-scripts を実行してください。",
    () => import("@terminal3/t3n-sdk"));
  const { T3nClient, setEnvironment, getNodeUrl, loadWasmComponent, resolveTrustAnchor,
    eth_get_address, metamask_sign, createEthAuthInput } = sdk;

  setEnvironment(environment);
  const baseUrl = getNodeUrl();
  const address = await stage("開発者鍵で認証を準備できません。", () =>
    eth_get_address(privateKey));
  const wasmComponent = await stage("SDK の WASM を読み込めません。", () =>
    loadWasmComponent({ logger: quiet }));
  const trustAnchor = await stage("testnet の信頼アンカーを取得・検証できません。", () =>
    resolveTrustAnchor(environment, { baseUrl }));
  if ("unsafe_trust_server" in trustAnchor) {
    throw new CliError("testnet の信頼アンカーが必要です。");
  }

  const t3n = new T3nClient({
    baseUrl,
    trustAnchor,
    wasmComponent,
    logger: quiet,
    handlers: { EthSign: metamask_sign(address, quiet, privateKey) },
  });
  await stage("testnet のハンドシェイクに失敗しました。", () => t3n.handshake());
  const did = await stage("testnet で認証できません。", () =>
    t3n.authenticate(createEthAuthInput(address)));
  if (!DID_PATTERN.test(did?.value)) throw new CliError("認証 DID の形式が不正です。");
  return { t3n, did: did.value, baseUrl, sdk };
}

// SDK 5.49.0 dist/index.d.ts 6112–6137, 6595–6601.
export async function connectOwner() {
  const { sdk, t3n, did, baseUrl } = await connect();
  const tenant = new sdk.TenantClient({ environment, t3n, baseUrl, tenantDid: did });
  return { tenant, contract: `z:${did.slice("did:t3n:".length)}:${CONTRACT_TAIL}` };
}

// SDK 5.49.0 dist/index.d.ts 3115–3130. Invoke guide .md 37–47.
export async function execute(config, functionName, input) {
  const { t3n } = await connect();
  try {
    return await t3n.executeAndDecode({
      contract_id: config.contract,
      contract_version: config.version,
      function_name: functionName,
      input,
    });
  } catch (error) {
    if (error?.reason === "contract:attempt_limit") throw new CliError("ATTEMPT_LIMIT");
    if (platformReasons.has(error?.reason)) throw new CliError(error.reason);
    const message = typeof error?.message === "string" ? error.message : "";
    const raw = typeof error?.raw === "string" ? error.raw : "";
    const codes = ["ATTEMPT_LIMIT", "INVALID_SUBMISSION", "AUTHENTICATED_DID_REQUIRED",
      "ANSWER_KEY_UNAVAILABLE", "STATE_UNAVAILABLE"];
    const code = codes.find((item) => new RegExp(`\\b${item}\\b`).test(`${message}\n${raw}`));
    throw new CliError(code ?? `${functionName} の呼び出しに失敗しました。契約名・版・権限・残高を確認してください。`);
  }
}
