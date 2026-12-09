import { ibansEqual, matchesMaskedIban,timestampFromReferenceNo,normalizeBank } from "@dekont/core";

const full = "TR120006200209000000000001";

console.log(matchesMaskedIban("****00209***********000001", full)); // true
console.log(matchesMaskedIban("TR****************00001", full));    // true, parça atlanmış
console.log(matchesMaskedIban("TR****************00002", full));    // false, son rakam farklı
console.log(matchesMaskedIban("TR**********01", full));             // false, çok az rakam
console.log(ibansEqual("****00209***********000001", "TR***************000001")); // true, son 4

console.log(timestampFromReferenceNo("2026-11-26-10.58.26.734613")); // 2026-11-26T10:58:26
console.log(timestampFromReferenceNo("7764103216"));                 // null
console.log(timestampFromReferenceNo(null));                         // null

console.log(normalizeBank("T. Garanti Bankası A.Ş."));    // Garanti BBVA
console.log(normalizeBank("GARANTI BBVA"));               // Garanti BBVA
console.log(normalizeBank("Türkiye İş Bankası"));         // İş Bankası
console.log(normalizeBank("Ziraat Katılım Bankası A.Ş.")); // Ziraat Katılım
console.log(normalizeBank("T.C. Ziraat Bankası"));        // Ziraat Bankası
console.log(normalizeBank("Bilinmeyen Bank"));            // Bilinmeyen Bank