import { readdir, readFile } from "node:fs/promises";
import { ReceiptSchema } from "@dekont/core";

let errors = 0;
for (const file of (await readdir("data/labels")).sort()) {
  if (!file.endsWith(".json")) continue;

  const raw = await readFile(`data/labels/${file}`, "utf8");
  if (/[\u200B-\u200D\uFEFF]/.test(raw)) {
    errors++;
    console.log(`❌ ${file} → görünmez karakter var (PDF'ten kopyalama?)`);
  }

  const result = ReceiptSchema.safeParse(
    JSON.parse(raw)
  );
  if (!result.success) {
    errors++;
    const problems = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join(", ");
    console.log(`❌ ${file} → ${problems}`);
  }
}
console.log(
  errors ? `\n${errors} etiket hatalı` : "✅ Bütün etiketler şemaya uygun"
);
process.exit(errors ? 1 : 0);
