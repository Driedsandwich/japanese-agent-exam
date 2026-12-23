import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { readAnswers } from "../client/answers.mjs";
import { CliError, CONTRACT_TAIL as tail, CONTRACT_VERSION as version, json, run, stage } from "../client/common.mjs";
import { connectOwner } from "../client/session.mjs";

const wasmPath = new URL("../dist/ja_exam.wasm", import.meta.url);

async function readDescriptor(path) {
  const descriptor = await stage("公開用 descriptor JSON を読めません。", async () =>
    JSON.parse(await readFile(path, "utf8")));
  const names = Array.isArray(descriptor?.functions) ? descriptor.functions.map((entry) => entry?.name) : [];
  if (!names.length || new Set(names).size !== names.length ||
      !names.every((name) => ["grade", "stats", "practice"].includes(name))) {
    throw new CliError("descriptor の functions に grade、stats、practice のいずれかを指定してください。");
  }
  return descriptor;
}

async function configureMap(tenant, mapTail, contractId, resuming) {
  // SDK 5.49.0 dist/index.d.ts 6156–6198, 6432–6436. Register guide .md 79–89.
  const policy = { visibility: "private", readers: { only: [contractId] }, writers: { only: [contractId] } };
  try {
    await tenant.maps.create({ tail: mapTail, ...policy });
  } catch (error) {
    if (!resuming || !/already.?exists/i.test(error?.message ?? "")) throw error;
    await tenant.maps.update(mapTail, policy);
  }
}

await run(async () => {
  const { values } = parseArgs({
    options: {
      answers: { type: "string" },
      descriptor: { type: "string" },
      "resume-contract-id": { type: "string" },
    },
  });
  if ((!values.answers && !values.descriptor) || (values["resume-contract-id"] && !values.answers)) {
    throw new CliError("使い方  node deploy/deploy.mjs --answers /private/key.json [--descriptor FILE] [--resume-contract-id ID] または --descriptor FILE");
  }

  const resume = values["resume-contract-id"];
  let contractId = resume === undefined ? undefined : Number(resume);
  if (resume !== undefined && (!/^[1-9][0-9]*$/.test(resume) ||
      !Number.isSafeInteger(contractId) || contractId > 0xffff_ffff)) {
    throw new CliError("--resume-contract-id に登録応答の contract_id を指定してください。");
  }

  const answers = values.answers ? await readAnswers(values.answers, { forKey: true }) : undefined;
  const wasm = answers ? await stage("ja_exam.wasm を読めません。", () => readFile(wasmPath)) : undefined;
  const descriptor = values.descriptor ? await readDescriptor(values.descriptor) : undefined;
  const { tenant, contract } = await connectOwner();

  if (wasm) {
    const wasm_sha256 = createHash("sha256").update(wasm).digest("hex");
    if (resume !== undefined) {
      const versions = await stage("登録済みの契約版を照会できません。", () => tenant.contracts.versions(tail));
      const current = versions[0];
      if (current?.name !== contract || current.version !== version ||
          current.wasm_sha256?.toLowerCase().replace(/^0x/, "") !== wasm_sha256) {
        throw new CliError("登録済みの最新の契約名・版・WASM SHA-256 がこの配布物と一致しません。");
      }
    } else {
      // SDK 5.49.0 dist/index.d.ts 6207–6218, 6262–6267, 6481–6482.
      const result = await stage("契約登録に失敗しました。登録済みなら控えた ID で再開してください。",
        () => tenant.contracts.register({ tail, version, wasm }));
      contractId = result?.contract_id;
      if (result?.name !== contract || !Number.isSafeInteger(contractId) ||
          contractId < 1 || contractId > 0xffff_ffff) {
        throw new CliError("登録応答で契約名か contract_id を確認できません。");
      }
    }
    json({ contract, version, contract_id: contractId, wasm_sha256 });

    for (const mapTail of ["exam-keys", "exam-counts"]) {
      await stage(`private map ${mapTail} を設定できません。`,
        () => configureMap(tenant, mapTail, contractId, resume !== undefined));
    }
    // SDK 5.49.0 dist/index.d.ts 6439–6452. Seed guide .md 17–32.
    await stage("正答を exam-keys の v1 に保存できません。", () =>
      tenant.maps.entrySet("exam-keys", "v1", JSON.stringify(answers)));
    json({ contract, version, seeded: true });
  }

  if (descriptor) {
    // SDK 5.49.0 dist/index.d.ts 6220–6234, 6484–6491.
    await stage("descriptor を公開できません。登録版と公開用の記述を確認してください。", () =>
      tenant.contracts.setDescriptor({ tail, version, descriptor }));
    json({ contract, version, descriptor_published: true });
  }
});
