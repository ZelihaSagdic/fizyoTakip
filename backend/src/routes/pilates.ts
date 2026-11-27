// Pilates ölçümleri: ölçüm formu bilgisi ve yeni ölçüm kaydı.
import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { IslemHatasi, hataGonder } from "../islem";
import { turkiyeBugun } from "../saat";
import { tarihMetni } from "../yardimcilar";

const router = Router();

// Ölçüm alanları: [veritabanı sütunu, hata mesajındaki ad]
const ALANLAR = [
  ["Kilo", "Kilo"],
  ["Bel", "Bel"],
  ["Kalca", "Kalça"],
  ["Gogus", "Göğüs"],
  ["SagKol", "Sağ Kol"],
  ["SolKol", "Sol Kol"],
  ["SagBacak", "Sağ Bacak"],
  ["SolBacak", "Sol Bacak"],
] as const;

type Alan = (typeof ALANLAR)[number][0];

// Adres satırındaki hasta Id'sini okur; geçersizse 400
function hastaIdOku(deger: unknown): number {
  const id = Number(deger);
  if (!Number.isInteger(id) || id <= 0) throw new IslemHatasi(400, "Geçersiz danışan bilgisi.");
  return id;
}

// Danışanı ve aktif süreçteki devam eden Pilates dönemini bulur (PHP ile aynı kurallar)
async function pilatesDonemiBul(db: Prisma.TransactionClient, hastaId: number) {
  const hastalar = await db.$queryRaw<
    { Id: number; AdSoyad: string; Aktif: boolean | null; HastaDurumu: string | null }[]
  >`SELECT Id, AdSoyad, Aktif, HastaDurumu FROM Hastalar WHERE Id = ${hastaId}`;

  const hasta = hastalar[0];
  if (!hasta) throw new IslemHatasi(404, "Danışan bulunamadı.");

  // Arşivdeki ya da süreci tamamlanmış danışana ölçüm eklenmez
  if (!hasta.Aktif || hasta.HastaDurumu !== "Aktif") {
    throw new IslemHatasi(409, "Aktif olmayan danışana yeni Pilates ölçümü eklenemez.");
  }

  const donemler = await db.$queryRaw<
    { SurecId: number; SurecTedaviTuruId: number; BaslangicTarihi: Date | null }[]
  >`
    SELECT TOP 1
      hs.Id AS SurecId,
      stt.Id AS SurecTedaviTuruId,
      stt.BaslangicTarihi
    FROM HastaSurecleri hs
    INNER JOIN SurecTedaviTurleri stt ON stt.SurecId = hs.Id
    INNER JOIN TedaviTurleri tt ON tt.Id = stt.TedaviTuruId
    WHERE hs.HastaId = ${hastaId}
      AND hs.Durum = 'Aktif'
      AND stt.Aktif = 1
      AND stt.BitisTarihi IS NULL
      AND tt.TedaviAdi = N'Pilates'
    ORDER BY hs.Id DESC, stt.Id DESC
  `;

  const donem = donemler[0];
  if (!donem) throw new IslemHatasi(409, "Bu danışanın devam eden bir Pilates tedavi dönemi bulunmuyor.");

  return { hasta, donem };
}

// Ölçüm değerini okur: boşsa null; virgül kabul edilir; 0 < değer < 1000, en fazla 2 ondalık
function olcumOku(deger: unknown, ad: string): number | null {
  if (deger === undefined || deger === null) return null;
  const metin = String(deger).trim().replace(",", ".");
  if (metin === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(metin)) {
    throw new IslemHatasi(400, `${ad} için geçerli bir sayı giriniz (en fazla 2 ondalık).`);
  }
  const sayi = Number(metin);
  if (sayi <= 0 || sayi >= 1000) {
    throw new IslemHatasi(400, `${ad} 0'dan büyük ve 1000'den küçük olmalıdır.`);
  }
  return sayi;
}

// Ölçüm tarihini okur: zorunlu, gerçek bir tarih, bugünden ileri olamaz
function tarihOku(deger: unknown): string {
  const metin = typeof deger === "string" ? deger.trim() : "";
  if (metin === "") throw new IslemHatasi(400, "Ölçüm tarihi seçilmelidir.");

  const tarih = new Date(metin + "T00:00:00Z");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(metin) ||
    isNaN(tarih.getTime()) ||
    tarih.toISOString().slice(0, 10) !== metin // 31.02 gibi tarihleri yakalar
  ) {
    throw new IslemHatasi(400, "Geçersiz ölçüm tarihi.");
  }
  if (metin > turkiyeBugun()) throw new IslemHatasi(400, "Ölçüm tarihi bugünden ileri olamaz.");
  return metin;
}

// GET /api/pilates/:hastaId/olcum-formu → form başlığı için danışan ve Pilates dönemi bilgisi
router.get("/:hastaId/olcum-formu", async (req, res) => {
  try {
    const hastaId = hastaIdOku(req.params.hastaId);
    const { hasta, donem } = await pilatesDonemiBul(prisma, hastaId);

    res.json({
      hasta: { Id: hasta.Id, AdSoyad: hasta.AdSoyad },
      pilates: {
        SurecTedaviTuruId: donem.SurecTedaviTuruId,
        BaslangicTarihi: donem.BaslangicTarihi ? tarihMetni(donem.BaslangicTarihi) : null,
      },
      bugun: turkiyeBugun(), // formdaki varsayılan tarih (Türkiye saatine göre)
    });
  } catch (e) {
    hataGonder(res, e);
  }
});

// POST /api/pilates/:hastaId/olcum → yeni ölçüm kaydı
// Gövde: { OlcumTarihi: "YYYY-MM-DD", Kilo, Bel, Kalca, Gogus, SagKol, SolKol, SagBacak, SolBacak } (boş = null)
router.post("/:hastaId/olcum", async (req, res) => {
  try {
    const hastaId = hastaIdOku(req.params.hastaId);
    const govde = req.body ?? {};

    // Önce tarih, sonra değerler (PHP'deki sıra)
    const olcumTarihi = tarihOku(govde.OlcumTarihi);

    const degerler = {} as Record<Alan, number | null>;
    for (const [alan, ad] of ALANLAR) {
      degerler[alan] = olcumOku(govde[alan], ad);
    }

    // En az bir ölçüm girilmiş olmalı
    if (Object.values(degerler).every((d) => d === null)) {
      throw new IslemHatasi(400, "En az bir ölçüm değeri giriniz.");
    }

    // Kontrol ve kayıt aynı transaction içinde
    await prisma.$transaction(async (tx) => {
      const { donem } = await pilatesDonemiBul(tx, hastaId);

      await tx.pilatesOlcumleri.create({
        data: {
          HastaId: hastaId,
          SurecId: donem.SurecId,
          SurecTedaviTuruId: donem.SurecTedaviTuruId,
          OlcumTarihi: new Date(olcumTarihi + "T00:00:00Z"), // tarih sütunu kuralı
          ...degerler,
        },
      });
    });

    res.status(201).json({ mesaj: "Pilates ölçümü kaydedildi." });
  } catch (e) {
    hataGonder(res, e);
  }
});

export default router;