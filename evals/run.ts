import "dotenv/config";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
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

// Kullanım: pnpm eval --runs 3
const { values: args } = parseArgs({
  options: { runs: { type: "string", default: "1" } },
});
const RUNS = Math.max(1, Number(args.runs) || 1);

const MODEL = process.env.EVAL_MODEL;
if (!MODEL) throw new Error("EVAL_MODEL .env içinde tanımlı değil");
// $ / 1M token
const PRICE_IN = Number(process.env.PRICE_IN ?? 0);
const PRICE_OUT = Number(process.env.PRICE_OUT ?? 0);

type Ok = {
  id: string;
  attempt: number;
  ok: true;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  fields: Record<string, Outcome>;
  expected: Receipt;
  actual: Receipt;
};
type Fail = { id: string; attempt: number; ok: false; error: string };
type Run = Ok | Fail;

const model = registry.languageModel(MODEL as `${string}:${string}`);

const files = (await readdir("data/receipts"))
  .filter((f) => MEDIA_TYPES[path.extname(f).toLowerCase()])
  .sort();

console.log(`${files.length} dekont × ${RUNS} çalıştırma, model: ${MODEL}\n`);

const runs: Run[] = [];
for (const file of files) {
  const id = path.parse(file).name;
  const mediaType = MEDIA_TYPES[path.extname(file).toLowerCase()];

  const attempts = await Promise.all(
    Array.from({ length: RUNS }, async (_, attempt): Promise<Run> => {
      try {
        const expected = ReceiptSchema.parse(
          JSON.parse(await readFile(`data/labels/${id}.json`, "utf8"))
        );
        const data = await readFile(path.join("data/receipts", file));
        const r = await extractReceipt(model, data, mediaType);
        const fields = compareDocs(expected, r.receipt);
        return { id, attempt, ok: true, ...r, fields, expected, actual: r.receipt };
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        console.error(`\nHATA ${id} (deneme ${attempt + 1}): ${message}`);
        return { id, attempt, ok: false, error: message };
      }
    })
  );

  runs.push(...attempts);
  process.stdout.write(attempts.map((a) => (a.ok ? "." : "x")).join("") + " ");
}
console.log("\n");

const ok = runs.filter((r): r is Ok => r.ok);
if (ok.length === 0) {
  console.error("Hiçbir dekont işlenemedi, yukarıdaki hatalara bak.");
  process.exit(1);
}

const pct = (x: number) => (Number.isNaN(x) ? "-" : `${Math.round(x * 100)}%`);
const byAttempt = Array.from({ length: RUNS }, (_, i) => ok.filter((r) => r.attempt === i));
const fieldNames = [...new Set(ok.flatMap((r) => Object.keys(r.fields)))];

function accuracy(subset: Ok[], field: string): number {
  let n = 0;
  let correct = 0;
  for (const r of subset) {
    const o = r.fields[field];
    if (!o) continue;
    n++;
    if (o === "correct") correct++;
  }
  return n ? correct / n : NaN;
}

// Kararsızlık: aynı belgenin farklı okumaları farklı değer döndürdüyse
const byId = new Map<string, Ok[]>();
for (const r of ok) byId.set(r.id, [...(byId.get(r.id) ?? []), r]);

const unstable: Record<string, string[]> = {};
for (const [id, rs] of byId) {
  if (rs.length < 2) continue;
  for (const field of fieldNames) {
    const values = new Set(
      rs.map((r) => JSON.stringify((r.actual as Record<string, unknown>)[field] ?? null))
    );
    if (values.size > 1) (unstable[field] ??= []).push(id);
  }
}

const summary = fieldNames.map((field) => {
  const accs = byAttempt.map((s) => accuracy(s, field)).filter((x) => !Number.isNaN(x));
  const mean = accs.reduce((s, x) => s + x, 0) / accs.length;
  const n = byAttempt[0].filter((r) => r.fields[field]).length;
  const c = { wrong: 0, missed: 0, hallucinated: 0 };
  for (const r of ok) {
    const o = r.fields[field];
    if (o && o !== "correct") c[o]++;
  }
  return {
    field,
    n,
    mean: pct(mean),
    min: pct(Math.min(...accs)),
    max: pct(Math.max(...accs)),
    unstable: unstable[field]?.length ?? 0,
    ...c, // tüm çalıştırmaların toplamı
  };
});

const kinds = byAttempt[0].reduce<Record<string, number>>((acc, r) => {
  acc[r.expected.kind] = (acc[r.expected.kind] ?? 0) + 1;
  return acc;
}, {});

const inTok = ok.reduce((s, r) => s + r.inputTokens, 0);
const outTok = ok.reduce((s, r) => s + r.outputTokens, 0);
const totalCostUsd = (inTok * PRICE_IN + outTok * PRICE_OUT) / 1e6;
const stats = {
  model: MODEL,
  date: new Date().toISOString(),
  receipts: files.length,
  runs: RUNS,
  failed: runs.length - ok.length,
  kinds,
  avgLatencyMs: Math.round(ok.reduce((s, r) => s + r.latencyMs, 0) / ok.length),
  costPerReceiptUsd: +(totalCostUsd / ok.length).toFixed(5),
  totalCostUsd: +totalCostUsd.toFixed(4),
};

console.log(stats);
console.table(summary);

// Kararsız belgeler: production'da "insan kontrol etsin" adayları
const unstableDocs = new Map<string, string[]>();
for (const [field, ids] of Object.entries(unstable)) {
  for (const id of ids) unstableDocs.set(id, [...(unstableDocs.get(id) ?? []), field]);
}
if (unstableDocs.size) {
  console.log("\nKararsız belgeler (okumalar arasında farklı değer):");
  for (const [id, fields] of [...unstableDocs].sort()) {
    console.log(`  ${id}: ${fields.join(", ")}`);
  }
}

const mistakes = ok.flatMap((r) =>
  Object.entries(r.fields)
    .filter(([, o]) => o !== "correct")
    .map(([field, outcome]) => ({
      id: r.id,
      attempt: r.attempt,
      field,
      outcome,
      expected: (r.expected as Record<string, unknown>)[field] ?? null,
      actual: (r.actual as Record<string, unknown>)[field] ?? null,
    }))
);

const stamp = stats.date.replace(/[:.]/g, "-");
const safeModel = MODEL.replace(/[:/]/g, "_");
const name = `${stamp}-${safeModel}-x${RUNS}`;
await mkdir("evals/results", { recursive: true });
await mkdir("data/eval-runs", { recursive: true });
// Kişisel veri yok → repoya girebilir
await writeFile(
  `evals/results/${name}.json`,
  JSON.stringify({ stats, summary, unstableDocs: Object.fromEntries(unstableDocs) }, null, 2)
);
// İsim/IBAN içerir → data/ altında, git dışında
await writeFile(
  `data/eval-runs/${name}.json`,
  JSON.stringify({ stats, mistakes, runs }, null, 2)
);

console.log(`\n${mistakes.length} hatalı alan (${RUNS} çalıştırma toplamı) → data/eval-runs/`);