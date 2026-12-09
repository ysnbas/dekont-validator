import "dotenv/config";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { createProviderRegistry } from "ai";
import { openai } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";
import {
  extractReceipt,
  MEDIA_TYPES,
  ReceiptSchema,
  type Receipt,
} from "@dekont/core";
import { compareDocs, type Outcome } from "./compare";

const registry = createProviderRegistry({ openai, anthropic });

const MODEL = process.env.EVAL_MODEL;
if (!MODEL) throw new Error("EVAL_MODEL .env içinde tanımlı değil");
// $ / 1M token
const PRICE_IN = Number(process.env.PRICE_IN ?? 0);
const PRICE_OUT = Number(process.env.PRICE_OUT ?? 0);

type Run =
  | {
      id: string;
      ok: true;
      latencyMs: number;
      inputTokens: number;
      outputTokens: number;
      fields: Record<string, Outcome>;
      expected: Receipt;
      actual: Receipt;
    }
  | { id: string; ok: false; error: string };

const model = registry.languageModel(MODEL as `${string}:${string}`);

const files = (await readdir("data/receipts"))
  .filter((f) => MEDIA_TYPES[path.extname(f).toLowerCase()])
  .sort();

const runs: Run[] = [];
for (const file of files) {
  const id = path.parse(file).name;
  try {
    const expected = ReceiptSchema.parse(
      JSON.parse(await readFile(`data/labels/${id}.json`, "utf8"))
    );
    const data = await readFile(path.join("data/receipts", file));
    const mediaType = MEDIA_TYPES[path.extname(file).toLowerCase()];
    const r = await extractReceipt(model, data, mediaType);
    const fields = compareDocs(expected, r.receipt);
    runs.push({ id, ok: true, ...r, fields, expected, actual: r.receipt });
    process.stdout.write(".");
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    runs.push({ id, ok: false, error: message });
    process.stdout.write("x");
    console.error(`\nHATA ${id}: ${message}`);
  }
}
console.log("\n");

const ok = runs.filter((r): r is Extract<Run, { ok: true }> => r.ok);
if (ok.length === 0) {
  console.error("Hiçbir dekont işlenemedi, yukarıdaki hatalara bak.");
  process.exit(1);
}

// Her alan sadece içinde geçtiği belgelerde sayılır (n sütunu)
const fieldNames = [...new Set(ok.flatMap((r) => Object.keys(r.fields)))];
const summary = fieldNames.map((field) => {
  const c = { correct: 0, wrong: 0, missed: 0, hallucinated: 0 };
  let n = 0;
  for (const r of ok) {
    const o = r.fields[field];
    if (!o) continue;
    c[o]++;
    n++;
  }
  return { field, n, accuracy: `${Math.round((c.correct / n) * 100)}%`, ...c };
});

const kinds = ok.reduce<Record<string, number>>((acc, r) => {
  acc[r.expected.kind] = (acc[r.expected.kind] ?? 0) + 1;
  return acc;
}, {});

const inTok = ok.reduce((s, r) => s + r.inputTokens, 0);
const outTok = ok.reduce((s, r) => s + r.outputTokens, 0);
const stats = {
  model: MODEL,
  date: new Date().toISOString(),
  receipts: runs.length,
  failed: runs.length - ok.length,
  kinds,
  avgLatencyMs: Math.round(ok.reduce((s, r) => s + r.latencyMs, 0) / ok.length),
  totalCostUsd: +((inTok * PRICE_IN + outTok * PRICE_OUT) / 1e6).toFixed(4),
};

console.log(stats);
console.table(summary);

// Hatalı alanların detayı: beklenen vs gelen
const mistakes = ok.flatMap((r) =>
  Object.entries(r.fields)
    .filter(([, o]) => o !== "correct")
    .map(([field, outcome]) => ({
      id: r.id,
      field,
      outcome,
      expected: (r.expected as Record<string, unknown>)[field] ?? null,
      actual: (r.actual as Record<string, unknown>)[field] ?? null,
    }))
);

const stamp = stats.date.replace(/[:.]/g, "-");
const safeModel = MODEL.replace(/[:/]/g, "_");
await mkdir("evals/results", { recursive: true });
await mkdir("data/eval-runs", { recursive: true });
// Kişisel veri yok → repoya girebilir
await writeFile(
  `evals/results/${stamp}-${safeModel}.json`,
  JSON.stringify({ stats, summary }, null, 2)
);
// İsim/IBAN içerir → data/ altında, git dışında
await writeFile(
  `data/eval-runs/${stamp}-${safeModel}.json`,
  JSON.stringify({ stats, mistakes, runs }, null, 2)
);

console.log(
  `\n${mistakes.length} hatalı alan → data/eval-runs/ içinde detaylar`
);