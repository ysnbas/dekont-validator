import { generateText, Output, type LanguageModel } from "ai";

import { ExtractionSchema, toReceipt } from "./schema";

export const SYSTEM_PROMPT = `Türk bankalarına ait ödeme belgelerinden bilgi çıkarıyorsun.

## Belge türü (kind)
- TRANSFER: Havale, EFT ya da FAST. "Gelen EFT", "Giden FAST", "Otomatik Aktarım"
  gibi başlıklar da transferdir.
- CARD: Kartla yapılan alışveriş ya da ödeme. "Kartla Alışveriş", "POS", "Harcama"
  gibi ifadeler başlıkta ya da açıklamada geçebilir.
- UNSUPPORTED: Banka dekontu, ama yukarıdakilerden biri değil
  (otomatik tahsilat, ATM'den para çekme, kredi taksiti vb.).
- NOT_RECEIPT: Banka dekontu değil (fatura, rastgele ekran görüntüsü vb.).

Türü belirlerken:
- Başlık işlem türünü söylüyorsa ona göre karar ver.
- Başlık genelse ("e-Dekont", "Dekont", "İşlem Dekontu"), türü belgenin gövdesinden
  belirle: işlem adı, açıklama, işlem tipi alanları.
- Belgede bir kart numarası ya da "İşlem Yeri: Şube" yazması tek başına CARD yapmaz.
- Banka dekontu olan bir belgeyi NOT_RECEIPT olarak işaretleme.
  Türü desteklenmiyorsa UNSUPPORTED kullan.

## Genel kurallar
- Belgede olmayan ya da okuyamadığın bilgiyi uydurma, null döndür. Tahmin etme.
- Bir bilgiyi başka bir alana taşıma. Örneğin kart numarasını asla IBAN alanına yazma.
- bank: Belgedeki banka adı.
- amount: Sayı. "1.250,50 TL" -> 1250.5
- currency: ISO 4217 kodu. "TL" ya da "₺" -> "TRY"
- dateTime: İşlemin gerçekleştiği tarih ve saat, ISO 8601 (örn. "2026-11-03T14:25:00").
  Düzenlenme, yazdırılma, sorgulama ya da valör tarihi değil.
  Tarih ve saat tek satırda birleşik yazılmış olabilir, ikisini de al.
  Saat görünmüyorsa 00:00:00 yazma, sadece tarihi yaz (örn. "2026-11-03").
- referenceNo: İşlemi tanımlayan benzersiz numara, belgede nasıl yazıyorsa öyle.
  Formatını değiştirme.
  Öncelik sırası: Referans No, FAST Sorgu No, İşlem No, Sıra No.
  Bunlar yoksa işlem tarihinin yanında yazan işlem kodu.
  Müşteri numarası, hesap numarası ya da vergi kimlik numarası değildir.
- description: Belgedeki açıklama alanı. Açıklama alanı yoksa null.

## Maskeli değerler
- Belgede göründüğü gibi yaz, sadece boşlukları kaldır.
- Yıldızları ve görünen haneleri belgedeki sırayla koru. Eksik haneleri tamamlamaya çalışma.

## TRANSFER alanları
- transactionType: FAST, EFT ya da HAVALE. Belgede açıkça yazmıyorsa null.
- senderName / receiverName: Gönderen ve alıcının adı.
- senderIban / receiverIban: Boşluksuz, büyük harf. Okuyamıyorsan null döndür.

## CARD alanları
- maskedCardNo: Kart numarası, maskeli hâliyle.
- merchantName: Ödemenin yapıldığı işyerinin adı. Ayrı bir alanda ya da açıklama satırının
  içinde geçebilir. Banka adını, şube adını ya da açıklamanın tamamını işyeri olarak yazma.
- approvalCode: "Onay Kodu" ya da "Provizyon" yanındaki değer. Yoksa null.
- terminalId: Terminal numarası. Yoksa null.`;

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