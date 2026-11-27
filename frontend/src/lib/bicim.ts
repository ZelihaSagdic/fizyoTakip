// Görüntüleme ve giriş biçimlendirme yardımcıları.

// "2000-05-01" → "01.05.2000"
export function tarihGoster(tarih: string | null) {
  if (!tarih) return "-";
  const [yil, ay, gun] = tarih.split("-");
  return `${gun}.${ay}.${yil}`;
}

// "2026-10-12T22:53" → "12.10.2026 22:53"
// Backend saatleri zaten Türkiye saati olarak gönderiyor, çeviri yapılmaz.
export function saatGoster(tarihSaat: string | null) {
  if (!tarihSaat) return "-";
  const [tarih, saat] = tarihSaat.split("T");
  return `${tarihGoster(tarih)} ${saat ?? ""}`.trim();
}

// 1250.5 → "1.250,50 TL"
export function tlGoster(tutar: number) {
  return (
    tutar.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " TL"
  );
}

// Telefon kutuları: sadece rakam kabul et, en fazla 11 hane
export function sadeceRakam(deger: string) {
  return deger.replace(/\D/g, "").slice(0, 11);
}