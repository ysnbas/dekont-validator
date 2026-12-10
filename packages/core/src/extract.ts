import { generateText, Output, type LanguageModel } from "ai";

import { ExtractionSchema, toReceipt } from "./schema";

export const SYSTEM_PROMPT = `Türk bankalarına ait ödeme belgelerinden bilgi çıkarıyorsun.

Önce belge türünü belirle (kind):
- TRANSFER: Havale, EFT ya da FAST. "Gelen EFT", "Giden FAST", "Otomatik Aktarım"
  gibi başlıklar da transferdir.
- CARD: Kartla yapılan alışveriş ya da ödeme. "Kartla Alışveriş", "POS", "Harcama"
  gibi ifadeler başlıkta ya da açıklamada geçebilir.
- UNSUPPORTED: Banka dekontu, ama yukarıdakilerden biri değil
  (otomatik tahsilat, ATM'den para çekme, kredi taksiti vb.).
- NOT_RECEIPT: Banka dekontu değil (fatura, rastgele ekran görüntüsü vb.).

Türü belirlerken:
- Başlık işlem türünü söylüyorsa ("Gelen EFT", "Kartla Alışveriş") ona göre karar ver.
- Başlık genelse ("e-Dekont", "Dekont", "İşlem Dekontu"), türü belgenin GÖVDESİNDEN
  belirle: işlem adı, açıklama, işlem tipi alanları.
- Belgede bir kart numarası ya da "İşlem Yeri: Şube" yazması tek başına CARD yapmaz.
- Banka dekontu olan bir belgeyi NOT_RECEIPT olarak işaretleme.
  Türü desteklenmiyorsa UNSUPPORTED kullan.

Genel kurallar:
- Belgede olmayan bilgiyi uydurma, null döndür.
- Bir bilgiyi başka bir alana taşıma. Örneğin kart numarasını asla IBAN alanına yazma.
- amount: sayı. "1.250,50 TL" -> 1250.5
- currency: ISO 4217 kodu. "TL" ya da "₺" -> "TRY"
- dateTime: İşlemin gerçekleştiği tarih ve saat, ISO 8601.
  Düzenlenme, yazdırılma, sorgulama ya da VALÖR tarihi değil.
  Tarih ve saat "06/12/2026-15:00:43" gibi birleşik yazılmış olabilir.
  Saat görünmüyorsa 00:00:00 yazma, sadece tarihi yaz.
- referenceNo: İşlemi tanımlayan benzersiz numara, belgede nasıl yazıyorsa öyle.
  Öncelik sırası: Referans No, FAST Sorgu No, İşlem No, Sıra No.
  Bunlar yoksa işlem tarihinin yanındaki işlem kodu (örn. "F08086").
  Müşteri numarası, hesap numarası ya da vergi kimlik numarası değildir.
- Maskeli değerleri belgede göründüğü gibi yaz, boşlukları kaldır: "TR12 **** 5678" -> "TR12****5678"
- IBAN: boşluksuz, büyük harf.

TRANSFER için:
- transactionType: FAST, EFT ya da HAVALE
- referenceNo: İşlemi tanımlayan benzersiz numara (Referans No, İşlem No, Sıra No, Dekont No).
  Belgede nasıl yazıyorsa öyle kopyala, formatını değiştirme.
  Müşteri numarası ya da hesap numarası değildir.

CARD için:
- maskedCardNo: kart numarası, maskeli hâliyle
- merchantName: ödemenin yapıldığı işyeri
- approvalCode: onay / provizyon kodu
- terminalId: terminal numarası`;

export const MEDIA_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

export async function extractReceipt(
  model: LanguageModel,
  data: Uint8Array,
  mediaType: string,
) {
  const start = performance.now();
  const result = await generateText({
    model,
    system: SYSTEM_PROMPT,
    output: Output.object({ schema: ExtractionSchema }),
    messages: [{
      role: "user",
      content: [
        { type: "file", data, mediaType },
        { type: "text", text: "Bu belgedeki bilgileri çıkar." },
      ],
    }],
  });
  return {
    receipt: toReceipt(result.output),
    latencyMs: Math.round(performance.now() - start),
    inputTokens: result.usage.inputTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
  };
}