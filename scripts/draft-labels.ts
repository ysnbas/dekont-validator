import "dotenv/config";
import { readdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { Output } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { ReceiptSchema } from "@dekont/core";

const RECEIPTS = "data/receipts";
const LABELS = "data/labels";

import { extractReceipt, MEDIA_TYPES } from "@dekont/core";

const exists = (p: string) =>
  access(p).then(
    () => true,
    () => false
  );

async function draft(file: string) {
  const id = path.parse(file).name;
  const out = path.join(LABELS, `${id}.json`);
  if (await exists(out)) return console.log(`atlandı: ${id} (etiket var)`);

  const data = await readFile(path.join(RECEIPTS, file));
  const mediaType = MEDIA_TYPES[path.extname(file).toLowerCase()];
  if (!mediaType)
    return console.log(`atlandı: ${file} (desteklenmeyen format)`);

  const { receipt } = await extractReceipt(
    anthropic("claude-sonnet-5-5"),
    data,
    mediaType
  );
  await writeFile(out, JSON.stringify(receipt, null, 2));
  console.log(`taslak: ${id}`);
}

const files = (await readdir(RECEIPTS)).filter((f) => !f.startsWith("."));
for (const f of files) {
  try {
    await draft(f);
  } catch (e) {
    console.error(`HATA ${f}:`, e);
  }
}
