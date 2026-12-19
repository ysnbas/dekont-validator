const clean = (v: string) => v.replace(/[\s\u200B-\u200D\uFEFF-]/g, "");
const digitsOnly = (v: string) => v.replace(/[^0-9]/g, "");

// Tam kart numarasını (PAN) hiçbir zaman saklamıyoruz.
// Belgede maskesiz yazsa bile ilk 6 ve son 4 hane dışındaki her şey yıldızlanır.
export function maskCardNo(raw: string | null): string | null {
  if (!raw) return null;
  const v = clean(raw);
  if (v.includes("*")) return v;              // zaten maskeli
  const d = digitsOnly(v);
  if (d.length < 13) return v;                // kart numarası uzunluğunda değil
  return d.slice(0, 6) + "*".repeat(d.length - 10) + d.slice(-4);
}

// Karşılaştırma için: farklı maskeleme biçimlerinde ortak olan son 4 hane
export function cardKey(v: string): string {
  return digitsOnly(v).slice(-4);
}