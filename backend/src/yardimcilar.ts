// Birden fazla route dosyasında kullanılan ortak yardımcı fonksiyonlar.

// Tarihi "YYYY-MM-DD" metnine çevirir.
// Boşsa veya SQL Server'ın boş tarih yerine koyduğu 1900-01-01 ise null döner.
export function tarihMetni(tarih: Date | null) {
  if (!tarih) return null;
  const metin = tarih.toISOString().slice(0, 10);
  return metin === "1900-01-01" ? null : metin;
}

// Telefon tam 11 rakam mı?
export function telefonGecerli(telefon: string) {
  return /^\d{11}$/.test(telefon);
}

// Adresteki :id değerini sayıya çevirir. Geçersizse null döner.
export function idOku(deger: string) {
  const id = Number(deger);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// ---------------------------------------------------------
// DANIŞAN FORMU: bilgileri okur ve temel kontrolleri yapar.
// Ekleme ve düzenlemede aynı kurallar geçerli (PHP ile aynı).
// Hata varsa "hata" dolu döner, yoksa boş metin.
// ---------------------------------------------------------
export function danisanFormunuOku(govde: unknown) {
  const b = (govde ?? {}) as Record<string, unknown>;

  const adSoyad = String(b.AdSoyad ?? "").trim();
  const telefon = String(b.Telefon ?? "").trim();
  const dogumTarihi = String(b.DogumTarihi ?? "").trim();
  const taniSikayet = String(b.TaniSikayet ?? "").trim();
  const hatirlatmaTelefonu = String(b.HatirlatmaTelefonu ?? "").trim();
  const yakinlikBilgisi = String(b.YakinlikBilgisi ?? "").trim();
  const fizyoterapistId = Number(b.FizyoterapistId);
  // YENİ: WhatsApp bildirimi izni (KVKK/Meta). Sadece açıkça true gelirse izin var.
  const whatsAppIzni = b.WhatsAppIzni === true;

  // Seçilen tedaviler: sayıya çevir, geçersizleri at, tekrarları kaldır (sıra korunur)
  const tedaviIdleri: number[] = Array.isArray(b.TedaviTuruIdleri)
    ? [...new Set<number>(b.TedaviTuruIdleri.map(Number))].filter(
        (id) => Number.isInteger(id) && id > 0
      )
    : [];

  let hata = "";
  if (adSoyad === "") hata = "Ad Soyad alanı boş bırakılamaz.";
  else if (adSoyad.length > 100) hata = "Ad Soyad en fazla 100 karakter olabilir.";
  else if (tedaviIdleri.length === 0) hata = "En az bir tedavi türü seçmelisiniz.";
  else if (!telefonGecerli(telefon)) hata = "Danışan telefon numarası tam 11 rakam olmalıdır.";
  else if (hatirlatmaTelefonu && !telefonGecerli(hatirlatmaTelefonu))
    hata = "Hatırlatma telefonu girilecekse tam 11 rakam olmalıdır.";
  else if (hatirlatmaTelefonu && hatirlatmaTelefonu === telefon)
    hata = "Danışan telefonu ile hatırlatma telefonu aynı olamaz.";
  else if (dogumTarihi && !/^\d{4}-\d{2}-\d{2}$/.test(dogumTarihi)) hata = "Doğum tarihi geçersiz.";
  else if (taniSikayet.length > 255) hata = "Tanı / şikayet en fazla 255 karakter olabilir.";
  else if (yakinlikBilgisi.length > 100) hata = "Yakınlık bilgisi en fazla 100 karakter olabilir.";
  else if (!Number.isInteger(fizyoterapistId) || fizyoterapistId <= 0)
    hata = "Fizyoterapist seçmelisiniz.";

  return {
    hata,
    veri: {
      adSoyad,
      telefon,
      dogumTarihi,
      taniSikayet,
      hatirlatmaTelefonu,
      yakinlikBilgisi,
      fizyoterapistId,
      tedaviIdleri,
      whatsAppIzni, // YENİ
    },
  };
}