// Türkiye saati yardımcıları.
// KURAL: Veritabanındaki tüm tarih-saatler Türkiye yerel saatidir ("duvar saati").
// Prisma, DateTime değerlerini UTC sanarak okur/yazar. Bu yüzden Türkiye saatini,
// UTC alanlarında Türkiye saati yazan bir Date olarak veriyoruz.
// Türkiye sabit UTC+3 (2016'dan beri yaz saati uygulaması yok).
// ÖNEMLİ: Tarih-saat alanlarını asla Prisma'nın @default(now()) değerine bırakma,
// her kayıtta turkiyeSimdi() ile kendin ver.

// 3 saat, milisaniye cinsinden
const TURKIYE_FARKI_MS = 3 * 60 * 60 * 1000;

// Şu anki Türkiye saati (veritabanına yazmak için)
export function turkiyeSimdi(): Date {
  return new Date(Date.now() + TURKIYE_FARKI_MS);
}

// Bugünün Türkiye tarihine göre "YYYY-MM-DD" metni
export function turkiyeBugun(): string {
  return turkiyeSimdi().toISOString().slice(0, 10);
}

// Veritabanından okunan tarih-saati "YYYY-MM-DDTHH:mm" metnine çevirir (frontend'e göndermek için)
export function saatMetni(tarih: Date | null | undefined): string | null {
  if (!tarih) return null;
  return tarih.toISOString().slice(0, 16);
}

// Frontend'den gelen "YYYY-MM-DDTHH:mm" metnini veritabanına yazılacak Date'e çevirir.
// Biçim yanlışsa veya tarih gerçekte yoksa (ör. 30 Şubat) null döner.
export function saatOku(metin: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(metin)) return null;
  const tarih = new Date(metin + ":00Z");
  if (isNaN(tarih.getTime())) return null;
  // Geri çevirince aynı metin çıkmıyorsa tarih geçersizdir
  return tarih.toISOString().slice(0, 16) === metin ? tarih : null;
}

// Veritabanındaki duvar saatini gerçek zamana çevirir.
// WhatsApp zamanlayıcısı gibi "şu an"la karşılaştırma gereken yerlerde kullanılacak.
export function gercekZaman(duvarSaati: Date): Date {
  return new Date(duvarSaati.getTime() - TURKIYE_FARKI_MS);
}