// Para yardımcıları.
// Küsurat hatası olmasın diye bütün hesaplar kuruş (tam sayı) üzerinden yapılır:
// 12,50 TL → 1250 kuruş
import { Prisma } from "@prisma/client";

// Veritabanındaki Decimal değeri kuruşa çevirir (boşsa 0)
export function kurus(deger: Prisma.Decimal | null | undefined) {
  return deger ? Math.round(deger.toNumber() * 100) : 0;
}

// Formdan gelen tutarı kuruşa çevirir. "1500", "1500.5", "1500,50" kabul edilir.
// Geçersizse (harf, negatif, 2'den fazla ondalık) null döner.
export function kurusOku(deger: unknown): number | null {
  const metin = String(deger ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(metin)) return null;
  return Math.round(Number(metin) * 100);
}

// Kuruşu veritabanına yazılacak Decimal'e çevirir (1250 → 12.50)
export function kurustanDecimal(k: number) {
  return new Prisma.Decimal((k / 100).toFixed(2));
}

// Tutarı Türkçe biçimde yazar (1250,5 → "1.250,50")
export function tlMetni(tutar: number) {
  return tutar.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}