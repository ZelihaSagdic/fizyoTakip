// Şifre değiştirme: giriş yapan kullanıcı kendi şifresini değiştirir.
// PUT /api/sifre  { MevcutSifre, YeniSifre, YeniSifreTekrar }
import { Router } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../prisma";

const router = Router();

// Hatalı deneme sınırı: aynı kullanıcı 5 kez yanlış mevcut şifre girerse 15 dakika kilit.
// (Açık bırakılmış bir bilgisayarda biri şifreyi deneme yoluyla bulamasın diye.)
const MAKS_DENEME = 5;
const KILIT_MS = 15 * 60 * 1000;
const denemeler = new Map<number, { sayi: number; kilitBitis: number }>();

// Şifre uzunluk sınırları
const EN_AZ = 8;
// bcrypt sadece ilk 72 baytı dikkate alır; Türkçe harfler 2 bayt tuttuğu için bayt olarak kontrol ediyoruz.
const EN_FAZLA_BAYT = 72;

// PHP "$2y$" önekiyle hash üretir; algoritma "$2b$" ile aynıdır (oturum.ts'teki ile aynı mantık).
function hashUyumla(hash: string): string {
  return hash.startsWith("$2y$") ? "$2b$" + hash.slice(4) : hash;
}

router.put("/", async (req, res) => {
  // Giriş yapan kullanıcı girisZorunlu tarafından buraya konuldu.
  const kullaniciId: number = res.locals.kullanici.Id;

  // Şifreler olduğu gibi alınır (trim yapılmaz; boşluk da şifrenin parçası olabilir).
  const mevcut = typeof req.body?.MevcutSifre === "string" ? req.body.MevcutSifre : "";
  const yeni = typeof req.body?.YeniSifre === "string" ? req.body.YeniSifre : "";
  const tekrar = typeof req.body?.YeniSifreTekrar === "string" ? req.body.YeniSifreTekrar : "";

  // 1) Boş alan kontrolü
  if (mevcut === "" || yeni === "" || tekrar === "") {
    res.status(400).json({ hata: "Tüm alanlar zorunludur." });
    return;
  }

  // 2) Kilit kontrolü
  const kayit = denemeler.get(kullaniciId);
  if (kayit && kayit.kilitBitis > Date.now()) {
    res.status(429).json({ hata: "Çok fazla hatalı deneme yapıldı. Lütfen 15 dakika sonra tekrar deneyin." });
    return;
  }

  // 3) Yeni şifre kuralları (mevcut şifreyi kontrol etmeden önce, ucuz kontroller)
  if (yeni.length < EN_AZ) {
    res.status(400).json({ hata: `Yeni şifre en az ${EN_AZ} karakter olmalıdır.` });
    return;
  }
  if (Buffer.byteLength(yeni, "utf8") > EN_FAZLA_BAYT) {
    res.status(400).json({ hata: "Yeni şifre çok uzun." });
    return;
  }
  if (yeni !== tekrar) {
    res.status(400).json({ hata: "Yeni şifre ile tekrarı aynı değil." });
    return;
  }

  // 4) Kullanıcının güncel hash'i veritabanından okunur
  const kullanici = await prisma.kullanicilar.findFirst({
    where: { Id: kullaniciId, Aktif: true },
    select: { SifreHash: true },
  });
  if (!kullanici) {
    // girisZorunlu zaten kontrol ediyor; yine de güvenlik için
    res.status(404).json({ hata: "Kullanıcı bulunamadı." });
    return;
  }

  // 5) Mevcut şifre doğru mu?
  const mevcutDogru = await bcrypt.compare(mevcut, hashUyumla(kullanici.SifreHash ?? ""));
  if (!mevcutDogru) {
    // Kilit süresi dolmuşsa sayaç sıfırdan başlar.
    let sayi = kayit?.sayi ?? 0;
    if (kayit && kayit.kilitBitis !== 0 && kayit.kilitBitis <= Date.now()) sayi = 0;
    sayi++;
    denemeler.set(kullaniciId, { sayi, kilitBitis: sayi >= MAKS_DENEME ? Date.now() + KILIT_MS : 0 });

    // 401 DEĞİL 400: 401 frontend'de "oturum kapandı" sayılır ve kullanıcıyı dışarı atar.
    res.status(400).json({ hata: "Mevcut şifre hatalı." });
    return;
  }

  // Doğru girildi: sayaç temizlenir.
  denemeler.delete(kullaniciId);

  // 6) Yeni şifre eskisiyle aynı olamaz
  if (yeni === mevcut) {
    res.status(400).json({ hata: "Yeni şifre mevcut şifreyle aynı olamaz." });
    return;
  }

  // 7) Kaydet. Maliyet 10 = PHP'nin varsayılanı. PHP'nin password_verify'ı da bu hash'i okuyabilir.
  const yeniHash = await bcrypt.hash(yeni, 10);
  await prisma.kullanicilar.update({
    where: { Id: kullaniciId },
    data: { SifreHash: yeniHash },
  });

  res.json({ mesaj: "Şifreniz değiştirildi." });
});

export default router;