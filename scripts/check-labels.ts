import { readdir, readFile } from "node:fs/promises";
import { ReceiptSchema } from "@dekont/core";

let errors = 0;
for (const file of (await readdir("data/labels")).sort()) {
  if (!file.endsWith(".json")) continue;
  const result = ReceiptSchema.safeParse(
    JSON.parse(await readFile(`data/labels/${file}`, "utf8")),
  );
  if (!result.success) {
    errors++;
    const problems = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join(", ");
    console.log(`❌ ${file} → ${problems}`);
  }
}
console.log(errors ? `\n${errors} etiket hatalı` : "✅ Bütün etiketler şemaya uygun");
process.exit(errors ? 1 : 0);