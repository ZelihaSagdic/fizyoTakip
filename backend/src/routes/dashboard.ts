// Dashboard (dashboard.php'nin karşılığı)
// GET /api/dashboard → bugünün özet sayıları, sıradaki randevu, bugünün randevuları

import { Router } from "express";
import { prisma } from "../prisma";
import { turkiyeBugun, turkiyeSimdi, saatMetni } from "../saat";

const router = Router();

// Durum metinleri SQL'e parametre olarak gidiyor (Türkçe karakter güvenli)
const IPTAL = "İptal Etti";
const ERTELENDI = "Ertelendi";

// Gelen değeri güvenle sayıya çevirir (null → 0)
function sayi(deger: unknown): number {
  if (deger === null || deger === undefined) return 0;
  return Number(String(deger));
}

// "YYYY-MM-DD" tarihine gün ekler
function gunEkle(tarih: string, adet: number): string {
  const d = new Date(tarih + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + adet);
  return d.toISOString().slice(0, 10);
}

type HamSatir = Record<string, unknown>;

router.get("/", async (_req, res) => {
  const bugun = turkiyeBugun();
  const yarin = gunEkle(bugun, 1);
    // Şu anki saat "YYYY-MM-DDTHH:mm" metni; null gelirse boş metin (TypeScript uyarısı için)
  const simdi = saatMetni(turkiyeSimdi()) ?? "";

  const [listeSatirlari, seansSatir] = await Promise.all([
    // Bugünün randevuları (sadece aktif danışanlar), saate göre sıralı.
    // CONVERT(..., 126) saati "YYYY-MM-DDTHH:mm" metni olarak verir (saat dilimi kayması olmaz).
    prisma.$queryRaw<HamSatir[]>`
      SELECT
        r.Id,
        r.HastaId,
        CONVERT(varchar(16), r.RandevuTarihi, 126) AS Saat,
        h.AdSoyad,
        f.AdSoyad AS FizyoterapistAdi,
        tt.TedaviAdi,
        r.Durum,
        r.HastaOnayi
      FROM Randevular r
      INNER JOIN Hastalar h ON h.Id = r.HastaId
      LEFT JOIN Fizyoterapistler f ON f.Id = r.FizyoterapistId
      LEFT JOIN TedaviTurleri tt ON tt.Id = r.TedaviTuruId
      WHERE r.RandevuTarihi >= CAST(${bugun} AS date)
        AND r.RandevuTarihi < CAST(${yarin} AS date)
        AND h.Aktif = 1
        AND h.HastaDurumu = ${"Aktif"}
      ORDER BY r.RandevuTarihi ASC, r.Id ASC
    `,

    // Bugün seansı düşülen randevular (tüm danışanlar, PHP ile aynı)
    prisma.$queryRaw<HamSatir[]>`
      SELECT COUNT(*) AS Sayi
      FROM Randevular
      WHERE RandevuTarihi >= CAST(${bugun} AS date)
        AND RandevuTarihi < CAST(${yarin} AS date)
        AND SeansDusuldu = 1
    `,
  ]);

  // Ham satırları düzgün tiplere çeviriyoruz
  const randevular = listeSatirlari.map((s) => ({
    Id: sayi(s.Id),
    HastaId: sayi(s.HastaId),
    Saat: String(s.Saat),
    AdSoyad: String(s.AdSoyad),
    FizyoterapistAdi: s.FizyoterapistAdi ? String(s.FizyoterapistAdi) : null,
    TedaviAdi: s.TedaviAdi ? String(s.TedaviAdi) : null,
    Durum: s.Durum ? String(s.Durum) : null,
    HastaOnayi: s.HastaOnayi ? String(s.HastaOnayi) : null,
  }));

  // Sıradaki randevu: şu andan sonraki ilk randevu (iptal/ertelenen hariç)
  const siradaki =
    randevular.find(
      (r) => r.Saat >= simdi && r.Durum !== null && r.Durum !== IPTAL && r.Durum !== ERTELENDI
    ) ?? null;

  res.json({
    tarih: bugun,
    ozet: {
      BugunkuRandevu: randevular.length,
      BugunBekleyen: randevular.filter((r) => r.Durum === "Bekliyor").length,
      BugunGelen: randevular.filter((r) => r.Durum === "Geldi").length,
      BugunGelmeyen: randevular.filter((r) => r.Durum === "Gelmedi").length,
      BugunKullanilanSeans: sayi(seansSatir[0]?.Sayi),
    },
    siradaki,
    randevular,
  });
});

export default router;