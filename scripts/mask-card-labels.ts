import { readdir, readFile, writeFile } from "node:fs/promises";
import { maskCardNo } from "@dekont/core";

for (const file of (await readdir("data/labels")).sort()) {
  if (!file.endsWith(".json")) continue;
  const path = `data/labels/${file}`;
  const label = JSON.parse(await readFile(path, "utf8"));
  if (typeof label.maskedCardNo !== "string") continue;

  const masked = maskCardNo(label.maskedCardNo);
  if (masked !== label.maskedCardNo) {
    label.maskedCardNo = masked;
    await writeFile(path, JSON.stringify(label, null, 2));
    console.log(`${file}: maskelendi → ${masked}`);
  }
}