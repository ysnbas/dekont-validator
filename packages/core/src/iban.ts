// IBAN yardımcıları.
// Bankalar dekontlarda IBAN'ı çoğu zaman maskeli gösteriyor ve modeller
// maskeyi tutarsız yazıyor (yıldız sayısı değişiyor, bazı parçaları atlıyor).
// Bu yüzden maskeli değerleri karakter karakter karşılaştırmıyoruz.

const clean = (v: string) => v.replace(/\s/g, "").toUpperCase();

export function isMasked(value: string): boolean {
  return value.includes("*");
}

// Yıldızlarla ayrılmış görünen parçalar: "TR12****0020 9***0001" → ["TR12", "00209", "0001"]
function visibleGroups(masked: string): string[] {
  return clean(masked)
    .split("*")
    .map((g) => g.replace(/[^0-9A-Z]/g, "")) // tire, nokta vb. regex'i bozmasın
    .filter(Boolean);
}

// Karşılaştırma anahtarı:
// - Maskesiz: tam IBAN
// - Maskeli: son 4 görünen rakam, "*" önekiyle
export function ibanKey(value: string): string {
  const v = clean(value);
  if (!isMasked(v)) return v;
  const digits = v.replace(/[^0-9]/g, "");
  return `*${digits.slice(-4)}`;
}

// Maskeli IBAN'ı bilinen tam bir IBAN'la eşleştirir.
// Görünen parçaların tam IBAN'da aynı sırayla geçmesi gerekir.
// Yıldız sayısına ve pozisyona bakılmaz.
export function matchesMaskedIban(masked: string, fullIban: string): boolean {
  const m = clean(masked);
  const full = clean(fullIban);

  const groups = visibleGroups(m);
  const visibleDigits = groups.join("").replace(/[^0-9]/g, "").length;
  if (visibleDigits < 4) return false; // çok az bilgi, her şey eşleşir

  const start = m.startsWith("*") ? "" : "^";
  const end = m.endsWith("*") ? "" : "$";
  return new RegExp(start + groups.join(".*") + end).test(full);
}

// İki IBAN değeri aynı hesabı mı gösteriyor?
// Eval ve tekrar kontrolü bunu kullanır.
export function ibansEqual(a: string, b: string): boolean {
  const aMasked = isMasked(a);
  const bMasked = isMasked(b);

  if (!aMasked && !bMasked) return clean(a) === clean(b);
  if (aMasked && !bMasked) return matchesMaskedIban(a, b);
  if (!aMasked && bMasked) return matchesMaskedIban(b, a);
  // İkisi de maskeli: parçalar güvenilmez, son 4 haneye bak
  return ibanKey(a) === ibanKey(b);
}