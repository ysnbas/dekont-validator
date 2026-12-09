import { readdir, readFile, writeFile } from "node:fs/promises";
import { normalizeBank } from "@dekont/core";

for (const file of (await readdir("data/labels")).sort()) {
  if (!file.endsWith(".json")) continue;
  const path = `data/labels/${file}`;
  const label = JSON.parse(await readFile(path, "utf8"));
  if (!("bank" in label)) continue;

  const before = label.bank;
  const after = normalizeBank(before);
  if (before !== after) {
    label.bank = after;
    await writeFile(path, JSON.stringify(label, null, 2));
    console.log(`${file}: "${before}" → "${after}"`);
  }
}