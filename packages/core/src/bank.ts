// Türkçe karakterleri ASCII'ye indirip büyük harfe çevirir.
// "Garanti", "GARANTİ" ve "GARANTI" hepsi "GARANTI" olur.
function fold(s: string): string {
    return s
      .toLocaleUpperCase("tr-TR")
      .replace(/İ/g, "I").replace(/Ş/g, "S").replace(/Ğ/g, "G")
      .replace(/Ü/g, "U").replace(/Ö/g, "O").replace(/Ç/g, "C")
      .replace(/[^A-Z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  
  // Sıra önemli: "ZIRAAT KATILIM" kuralı "ZIRAAT" kuralından önce gelmeli.
  const BANKS: [RegExp, string][] = [
    [/ZIRAAT KATILIM/, "Ziraat Katılım"],
    [/ZIRAAT/, "Ziraat Bankası"],
    [/VAKIF KATILIM/, "Vakıf Katılım"],
    [/VAKIF/, "VakıfBank"],
    [/HALK/, "Halkbank"],
    [/GARANTI/, "Garanti BBVA"],
    [/(^| )IS ?BANK/, "İş Bankası"],
    [/AKBANK/, "Akbank"],
    [/YAPI ?KREDI|(^| )YKB( |$)/, "Yapı Kredi"],
    [/QNB|FINANSBANK|ENPARA/, "QNB"],
    [/DENIZ ?BANK/, "DenizBank"],
    [/(^| )TEB( |$)|TURK EKONOMI/, "TEB"],
    [/(^| )ING( |$)/, "ING"],
    [/KUVEYT/, "Kuveyt Türk"],
    [/ALBARAKA/, "Albaraka Türk"],
    [/TURKIYE FINANS/, "Türkiye Finans"],
    [/SEKERBANK/, "Şekerbank"],
    [/FIBABANKA/, "Fibabanka"],
    [/ODEABANK/, "Odeabank"],
    [/HSBC/, "HSBC"],
  ];
  
  // Bilinen bir bankaysa standart adı döndürür.
  // Tanınmayan banka adı olduğu gibi kalır, ve bu da bir sinyal:
  // tabloya eklenmesi gereken yeni bir banka var demektir.
  export function normalizeBank(raw: string | null): string | null {
    if (!raw) return null;
    const s = fold(raw);
    for (const [pattern, name] of BANKS) {
      if (pattern.test(s)) return name;
    }
    return raw.trim();
  }