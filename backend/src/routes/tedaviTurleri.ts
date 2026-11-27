// Tedavi türü endpoint'leri. Yapı fizyoterapistler.ts ile aynı,
// sadece tablo (TedaviTurleri) ve alan adı (TedaviAdi) farklı.
import { Router } from "express";
import { prisma } from "../prisma";

const router = Router();

// LİSTELE: GET /api/tedavi-turleri (önce aktifler, sonra alfabetik)
router.get("/", async (req, res) => {
  const liste = await prisma.tedaviTurleri.findMany({
    orderBy: [{ Aktif: "desc" }, { TedaviAdi: "asc" }],
  });
  res.json(liste);
});

// EKLE: POST /api/tedavi-turleri  →  { "TedaviAdi": "Manuel Terapi" }
router.post("/", async (req, res) => {
  const tedaviAdi = String(req.body?.TedaviAdi ?? "").trim();

  if (tedaviAdi === "") {
    res.status(400).json({ hata: "Tedavi adı boş olamaz." });
    return;
  }
  if (tedaviAdi.length > 100) {
    res.status(400).json({ hata: "Tedavi adı en fazla 100 karakter olabilir." });
    return;
  }

  // Yeni tedavi türü her zaman aktif olarak eklenir
  const yeni = await prisma.tedaviTurleri.create({
    data: { TedaviAdi: tedaviAdi, Aktif: true },
  });
  res.status(201).json(yeni);
});

// İSİM DÜZENLE: PATCH /api/tedavi-turleri/3  →  { "TedaviAdi": "Yeni Ad" }
router.patch("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const tedaviAdi = String(req.body?.TedaviAdi ?? "").trim();
  if (tedaviAdi === "") {
    res.status(400).json({ hata: "Tedavi adı boş olamaz." });
    return;
  }
  if (tedaviAdi.length > 100) {
    res.status(400).json({ hata: "Tedavi adı en fazla 100 karakter olabilir." });
    return;
  }

  const mevcut = await prisma.tedaviTurleri.findUnique({ where: { Id: id } });
  if (!mevcut) {
    res.status(404).json({ hata: "Tedavi türü bulunamadı." });
    return;
  }

  // Sadece ismi güncelle, aktif/pasif durumuna dokunma
  const guncel = await prisma.tedaviTurleri.update({
    where: { Id: id },
    data: { TedaviAdi: tedaviAdi },
  });
  res.json(guncel);
});

// DURUM DEĞİŞTİR: PATCH /api/tedavi-turleri/3/durum
router.patch("/:id/durum", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const mevcut = await prisma.tedaviTurleri.findUnique({ where: { Id: id } });
  if (!mevcut) {
    res.status(404).json({ hata: "Tedavi türü bulunamadı." });
    return;
  }

  const guncel = await prisma.tedaviTurleri.update({
    where: { Id: id },
    data: { Aktif: !mevcut.Aktif },
  });
  res.json(guncel);
});

export default router;