import { z } from "zod";
import { normalizeBank } from "./bank";
import { maskCardNo } from "./card";

// Her iki belge türünde de olan alanlar
const common = {
  bank: z.string().nullable(),
  dateTime: z.string().nullable(), // ISO 8601
  amount: z.number().nullable(),
  currency: z.string().nullable(), // ISO 4217
  description: z.string().nullable(),
  referenceNo: z.string().nullable(), // işlemi tanımlayan benzersiz numara
};

export const TransferReceipt = z.object({
  kind: z.literal("TRANSFER"),
  ...common,
  transactionType: z.enum(["FAST", "EFT", "HAVALE"]).nullable(),
  senderName: z.string().nullable(),
  senderIban: z.string().nullable(),
  receiverName: z.string().nullable(),
  receiverIban: z.string().nullable(),
});

export const CardPayment = z.object({
  kind: z.literal("CARD"),
  ...common,
  maskedCardNo: z.string().nullable(), // "5401********1234"
  merchantName: z.string().nullable(),
  approvalCode: z.string().nullable(), // onay / provizyon kodu
  terminalId: z.string().nullable(),
});

export const NotReceipt = z.object({
  kind: z.literal("NOT_RECEIPT"),   // dekont değil
});

export const UnsupportedReceipt = z.object({
  kind: z.literal("UNSUPPORTED"),   // banka dekontu ama desteklenmeyen işlem türü
});

export const ReceiptSchema = z.discriminatedUnion("kind", [
  TransferReceipt,
  CardPayment,
  NotReceipt,
  UnsupportedReceipt,
]);

export type Receipt = z.infer<typeof ReceiptSchema>;

// Modele giden düz şema.
// Anthropic structured output en fazla 16 nullable/union alan kabul ediyor.
// Şu an 15 tane var. Yeni alan eklerken bu limite dikkat et.
export const ExtractionSchema = z.object({
  kind: z.enum(["TRANSFER", "CARD", "NOT_RECEIPT", "UNSUPPORTED"]),
  ...common,
  transactionType: z.enum(["FAST", "EFT", "HAVALE"]).nullable(),
  senderName: z.string().nullable(),
  senderIban: z.string().nullable(),
  receiverName: z.string().nullable(),
  receiverIban: z.string().nullable(),
  maskedCardNo: z.string().nullable(),
  merchantName: z.string().nullable(),
  approvalCode: z.string().nullable(),
  terminalId: z.string().nullable(),
});

export type Extraction = z.infer<typeof ExtractionSchema>;

// Bazı bankalar sıra numarasını zaman damgası formatında üretiyor:
// "2026-11-26-10.58.26.734613" → 26 Kasım 2026, 10:58:26
const SEQ_TIMESTAMP = /^(\d{4}-\d{2}-\d{2})-(\d{2})\.(\d{2})\.(\d{2})/;

export function timestampFromReferenceNo(ref: string | null): string | null {
  const m = ref?.replace(/\s/g, "").match(SEQ_TIMESTAMP);
  return m ? `${m[1]}T${m[2]}:${m[3]}:${m[4]}` : null;
}

// Model sadece tarihi okuduysa ve sıra numarasında aynı güne ait bir saat varsa, saati ekler.
// Günler çelişiyorsa dokunmaz. Çelişkiyi doğrulama katmanı işaretleyecek.
function enrichDateTime(
  dateTime: string | null,
  ref: string | null
): string | null {
  const ts = timestampFromReferenceNo(ref);
  if (!ts) return dateTime;
  if (!dateTime) return ts;
  const dateOnly = dateTime.length === 10;
  if (dateOnly && ts.startsWith(dateTime)) return ts;
  return dateTime;
}

// Düz model çıktısını domain şemasına çevirir.
// Zod tanımadığı alanları atar: TransferReceipt.parse kart alanlarını, CardPayment.parse transfer alanlarını düşürür.
export function toReceipt(x: Extraction): Receipt {
  const enriched = {
    ...x,
    bank: normalizeBank(x.bank),
    dateTime: enrichDateTime(x.dateTime, x.referenceNo),
    amount: x.amount === null ? null : Math.abs(x.amount),
    maskedCardNo: maskCardNo(x.maskedCardNo),
  };
  if (enriched.kind === "TRANSFER") return TransferReceipt.parse(enriched);
  if (enriched.kind === "CARD") return CardPayment.parse(enriched);
  return { kind: enriched.kind };
}
