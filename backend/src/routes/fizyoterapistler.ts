// Fizyoterapist endpoint'leri.
// index.ts bu dosyayı "/api/fizyoterapistler" adresine bağlar,
// yani buradaki "/" aslında "/api/fizyoterapistler" demektir.
import { Router } from "express";
import { prisma } from "../prisma";

const router = Router();

// ---------------------------------------------------------
// LİSTELE: GET /api/fizyoterapistler
// Önce aktifler, sonra pasifler; her grup alfabetik (PHP ile aynı)
// ---------------------------------------------------------
router.get("/", async (req, res) => {
  const liste = await prisma.fizyoterapistler.findMany({
    orderBy: [{ Aktif: "desc" }, { AdSoyad: "asc" }],
  });
  res.json(liste);
});

// ---------------------------------------------------------
// EKLE: POST /api/fizyoterapistler
// Gönderilen veri: { "AdSoyad": "Ayşe Yılmaz" }
// ---------------------------------------------------------
router.post("/", async (req, res) => {
  // Gelen adı al, baştaki/sondaki boşlukları temizle (PHP'deki trim)
  const adSoyad = String(req.body?.AdSoyad ?? "").trim();

  // Boş isim kabul edilmez
  if (adSoyad === "") {
    res.status(400).json({ hata: "Ad soyad boş olamaz." });
    return;
  }
  // Veritabanındaki sütun en fazla 100 karakter alıyor
  if (adSoyad.length > 100) {
    res.status(400).json({ hata: "Ad soyad en fazla 100 karakter olabilir." });
    return;
  }

  // Yeni fizyoterapist her zaman aktif olarak eklenir
  const yeni = await prisma.fizyoterapistler.create({
    data: { AdSoyad: adSoyad, Aktif: true },
  });

  // 201: "yeni kayıt oluşturuldu" anlamına gelen durum kodu
  res.status(201).json(yeni);
});

// ---------------------------------------------------------
// İSİM DÜZENLE: PATCH /api/fizyoterapistler/5
// Gönderilen veri: { "AdSoyad": "Yeni Ad Soyad" }
// ---------------------------------------------------------
router.patch("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  // Eklemedeki kuralların aynısı: boşluk temizle, boş olmasın, 100 karakteri geçmesin
  const adSoyad = String(req.body?.AdSoyad ?? "").trim();
  if (adSoyad === "") {
    res.status(400).json({ hata: "Ad soyad boş olamaz." });
    return;
  }
  if (adSoyad.length > 100) {
    res.status(400).json({ hata: "Ad soyad en fazla 100 karakter olabilir." });
    return;
  }

  // Kayıt var mı kontrol et
  const mevcut = await prisma.fizyoterapistler.findUnique({ where: { Id: id } });
  if (!mevcut) {
    res.status(404).json({ hata: "Fizyoterapist bulunamadı." });
    return;
  }

  // Sadece ismi güncelle, aktif/pasif durumuna dokunma
  const guncel = await prisma.fizyoterapistler.update({
    where: { Id: id },
    data: { AdSoyad: adSoyad },
  });
  res.json(guncel);
});

// ---------------------------------------------------------
// DURUM DEĞİŞTİR: PATCH /api/fizyoterapistler/5/durum
// Aktifse pasif, pasifse aktif yapar
// ---------------------------------------------------------
router.patch("/:id/durum", async (req, res) => {
  // Adresteki :id kısmını sayıya çevir
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  // Mevcut kaydı bul
  const mevcut = await prisma.fizyoterapistler.findUnique({ where: { Id: id } });
  if (!mevcut) {
    res.status(404).json({ hata: "Fizyoterapist bulunamadı." });
    return;
  }

  // Durumu tersine çevir ve güncellenmiş kaydı geri gönder
  const guncel = await prisma.fizyoterapistler.update({
    where: { Id: id },
    data: { Aktif: !mevcut.Aktif },
  });
  res.json(guncel);
});

export default router;