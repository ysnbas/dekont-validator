import { cardKey, ibansEqual, type Receipt } from "@dekont/core";

export type Outcome = "correct" | "wrong" | "missed" | "hallucinated";

// Boşluk ve büyük/küçük harf farkı önemsiz olan kimlik alanları
const ID_FIELDS = new Set(["referenceNo", "approvalCode", "terminalId"]);
const IBAN_FIELDS = new Set(["senderIban", "receiverIban"]);
const EXACT_FIELDS = new Set(["kind", "transactionType", "currency"]);

const text = (v: unknown) =>
  String(v).toLocaleUpperCase("tr-TR").replace(/\s+/g, " ").trim();
const compact = (v: unknown) => String(v).replace(/\s/g, "").toUpperCase();

const loose = (v: unknown) =>
  String(v)
    .toLocaleUpperCase("tr-TR")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function isEqual(field: string, a: unknown, b: unknown): boolean {
  if (field === "maskedCardNo")
    return cardKey(String(a)) === cardKey(String(b));
  if (field === "description") {
    const x = loose(a);
    const y = loose(b);
    if (!x || !y) return x === y;
    return x === y || x.includes(y) || y.includes(x);
  }
  if (IBAN_FIELDS.has(field)) return ibansEqual(String(a), String(b));
  if (field === "amount") return Math.abs(Number(a) - Number(b)) < 0.01;
  if (field === "dateTime")
    return String(a).slice(0, 16) === String(b).slice(0, 16);
  if (ID_FIELDS.has(field)) return compact(a) === compact(b);
  if (EXACT_FIELDS.has(field)) return a === b;
  return text(a) === text(b);
}

export function compareField(
  field: string,
  expected: unknown,
  actual: unknown
): Outcome {
  const e = expected ?? null;
  const a = actual ?? null;
  if (e === null && a === null) return "correct";
  if (e === null) return "hallucinated";
  if (a === null) return "missed";
  return isEqual(field, e, a) ? "correct" : "wrong";
}

export function compareDocs(
  expected: Receipt,
  actual: Receipt
): Record<string, Outcome> {
  const e = expected as Record<string, unknown>;
  const a = actual as Record<string, unknown>;
  const keys = new Set([...Object.keys(e), ...Object.keys(a)]);
  return Object.fromEntries(
    [...keys].map((k) => [k, compareField(k, e[k], a[k])])
  );
}
