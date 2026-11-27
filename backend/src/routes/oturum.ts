// Giriş, çıkış ve "ben kimim" adresleri (PHP'deki login.php ve logout.php'nin karşılığı).
import { Router } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../prisma";
import { oturumAc, oturumKapat, oturumKullanicisi } from "../oturum";

const router = Router();

// Hatalı deneme sınırı: aynı kullanıcı adı + aynı bilgisayardan 5 hatalı denemede 15 dakika kilit.
const MAKS_DENEME = 5;
const KILIT_MS = 15 * 60 * 1000;
const denemeler = new Map<string, { sayi: number; kilitBitis: number }>();

// Kullanıcı bulunamazsa da şifre kontrolü yapılsın diye sahte hash
// (cevap süresinden kullanıcı adının var olup olmadığı anlaşılmasın).
const SAHTE_HASH = bcrypt.hashSync("fizyotakip-sahte-sifre", 10);

// PHP "$2y$" önekiyle hash üretir; algoritma "$2b$" ile aynıdır, güvenli olsun diye çeviriyoruz.
function hashUyumla(hash: string): string {
  return hash.startsWith("$2y$") ? "$2b$" + hash.slice(4) : hash;
}

// POST /api/oturum/giris  { KullaniciAdi, Sifre }
router.post("/giris", async (req, res) => {
  const kullaniciAdi = typeof req.body?.KullaniciAdi === "string" ? req.body.KullaniciAdi.trim() : "";
  const sifre = typeof req.body?.Sifre === "string" ? req.body.Sifre : "";

  // Boş alan bırakılamaz.
  if (kullaniciAdi === "" || sifre === "") {
    res.status(400).json({ hata: "Kullanıcı adı ve şifre zorunludur." });
    return;
  }

  // Kilit kontrolü.
  const anahtar = `${req.ip}|${kullaniciAdi.toLocaleLowerCase("tr-TR")}`;
  const kayit = denemeler.get(anahtar);
  if (kayit && kayit.kilitBitis > Date.now()) {
    res.status(429).json({ hata: "Çok fazla hatalı deneme yapıldı. Lütfen 15 dakika sonra tekrar deneyin." });
    return;
  }

  // Sadece aktif kullanıcıyı kullanıcı adına göre buluyoruz.
  const kullanici = await prisma.kullanicilar.findFirst({
    where: { KullaniciAdi: kullaniciAdi, Aktif: true },
    select: { Id: true, AdSoyad: true, KullaniciAdi: true, Rol: true, SifreHash: true },
  });

  // Kullanıcı yoksa da sahte hash ile karşılaştırma yapılır (süre eşit olsun).
  const hash = hashUyumla(kullanici?.SifreHash ?? SAHTE_HASH);
  const sifreDogru = await bcrypt.compare(sifre, hash);

  if (!kullanici || !sifreDogru) {
    // Kilit süresi dolmuşsa sayaç sıfırdan başlar.
    let sayi = kayit?.sayi ?? 0;
    if (kayit && kayit.kilitBitis !== 0 && kayit.kilitBitis <= Date.now()) sayi = 0;
    sayi++;
    denemeler.set(anahtar, { sayi, kilitBitis: sayi >= MAKS_DENEME ? Date.now() + KILIT_MS : 0 });

    // Hangisinin yanlış olduğunu özellikle söylemiyoruz.
    res.status(401).json({ hata: "Kullanıcı adı veya şifre hatalı." });
    return;
  }

  // Başarılı giriş: sayaç temizlenir, yeni token verilir.
  denemeler.delete(anahtar);
  oturumAc(res, kullanici.Id);

  res.json({
    kullanici: {
      Id: kullanici.Id,
      AdSoyad: kullanici.AdSoyad,
      KullaniciAdi: kullanici.KullaniciAdi,
      Rol: kullanici.Rol,
    },
  });
});

// POST /api/oturum/cikis  → çerezi siler.
router.post("/cikis", (_req, res) => {
  oturumKapat(res);
  res.json({ mesaj: "Çıkış yapıldı." });
});

// GET /api/oturum/ben  → giriş yapılmışsa kullanıcı bilgisi, değilse 401.
router.get("/ben", async (req, res) => {
  const kullanici = await oturumKullanicisi(req, res);
  if (!kullanici) {
    res.status(401).json({ hata: "Oturum açılmamış." });
    return;
  }
  res.json({ kullanici });
});

export default router;