// Raporlar modülü (raporlar.php'nin karşılığı)
// GET /api/raporlar?ay=10&yil=2026
// Bugün, bu hafta, seçilen ay, oranlar, tedavi türü dağılımı,
// fizyoterapist bazında rapor, aylık finans ve genel kalan alacak.

import { Router } from "express";
import { prisma } from "../prisma";
import { turkiyeBugun } from "../saat";

const router = Router();

// Durum metinleri SQL'e parametre olarak gidiyor (Türkçe karakter güvenli)
const GELDI = "Geldi";
const GELMEDI = "Gelmedi";
const IPTAL = "İptal Etti";
const ERTELENDI = "Ertelendi";

const AY_ADLARI = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

// Ham SQL satırı: sayılar number / bigint / Decimal gelebilir
type HamSatir = Record<string, unknown>;

// Gelen değeri güvenle sayıya çevirir (null → 0)
function sayi(deger: unknown): number {
  if (deger === null || deger === undefined) return 0;
  return Number(String(deger));
}

// Yüzde hesabı, 1 ondalık; payda 0 ise 0 (sıfıra bölme olmasın)
function yuzde(pay: number, payda: number): number {
  if (payda <= 0) return 0;
  return Math.round((pay / payda) * 1000) / 10;
}

// "YYYY-MM-DD" tarihine gün ekler, yine "YYYY-MM-DD" döner
function gunEkle(tarih: string, adet: number): string {
  const d = new Date(tarih + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + adet);
  return d.toISOString().slice(0, 10);
}

// Sorgu parametresini okur: yoksa undefined, geçersizse null
function sorguSayisi(deger: unknown): number | null | undefined {
  if (deger === undefined || deger === "") return undefined;
  if (typeof deger !== "string" || !/^\d{1,4}$/.test(deger)) return null;
  return Number(deger);
}

// [bas, bit) tarih aralığındaki randevu sayımları (bit dahil değil)
async function randevuSayimi(bas: string, bit: string) {
  const satirlar = await prisma.$queryRaw<HamSatir[]>`
    SELECT
      COUNT(*) AS ToplamRandevu,
      COALESCE(SUM(CASE WHEN Durum = ${GELDI} THEN 1 ELSE 0 END), 0) AS Geldi,
      COALESCE(SUM(CASE WHEN Durum = ${GELMEDI} THEN 1 ELSE 0 END), 0) AS Gelmedi,
      COALESCE(SUM(CASE WHEN Durum = ${IPTAL} THEN 1 ELSE 0 END), 0) AS Iptal,
      COALESCE(SUM(CASE WHEN Durum = ${ERTELENDI} THEN 1 ELSE 0 END), 0) AS Ertelendi,
      COALESCE(SUM(CASE WHEN SeansDusuldu = 1 THEN 1 ELSE 0 END), 0) AS KullanilanSeans
    FROM Randevular
    WHERE RandevuTarihi >= CAST(${bas} AS date)
      AND RandevuTarihi < CAST(${bit} AS date)
  `;
  const s = satirlar[0] ?? {};
  return {
    ToplamRandevu: sayi(s.ToplamRandevu),
    Geldi: sayi(s.Geldi),
    Gelmedi: sayi(s.Gelmedi),
    Iptal: sayi(s.Iptal),
    Ertelendi: sayi(s.Ertelendi),
    KullanilanSeans: sayi(s.KullanilanSeans),
  };
}

router.get("/", async (req, res) => {
  // Bugünün tarihi Türkiye saatine göre
  const bugun = turkiyeBugun();
  const buYil = Number(bugun.slice(0, 4));
  const buAy = Number(bugun.slice(5, 7));

  // Ay / yıl seçimi: verilmezse bu ay, geçersizse 400
  const ayGelen = sorguSayisi(req.query.ay);
  const yilGelen = sorguSayisi(req.query.yil);

  if (ayGelen === null || (ayGelen !== undefined && (ayGelen < 1 || ayGelen > 12))) {
    res.status(400).json({ hata: "Geçersiz ay seçimi." });
    return;
  }
  if (yilGelen === null || (yilGelen !== undefined && (yilGelen < 2020 || yilGelen > 2100))) {
    res.status(400).json({ hata: "Geçersiz yıl seçimi." });
    return;
  }

  const ay = ayGelen ?? buAy;
  const yil = yilGelen ?? buYil;

  // Seçilen ayın aralığı: ayın 1'i (dahil) – sonraki ayın 1'i (hariç)
  const ayBas = `${yil}-${String(ay).padStart(2, "0")}-01`;
  const sonrakiAy = ay === 12 ? 1 : ay + 1;
  const sonrakiYil = ay === 12 ? yil + 1 : yil;
  const ayBit = `${sonrakiYil}-${String(sonrakiAy).padStart(2, "0")}-01`;

  // Hafta: Pazartesi 00:00 (dahil) – sonraki Pazartesi 00:00 (hariç)
  const haftaGunu = (new Date(bugun + "T00:00:00Z").getUTCDay() + 6) % 7; // Pazartesi = 0
  const haftaBas = gunEkle(bugun, -haftaGunu);
  const haftaBit = gunEkle(haftaBas, 7);

  const [
    bugunSayim,
    haftaSayim,
    aySayim,
    hastaSatir,
    tedaviSatirlari,
    fizyoSatirlari,
    finansSatir,
    alacakSatir,
  ] = await Promise.all([
    randevuSayimi(bugun, gunEkle(bugun, 1)),
    randevuSayimi(haftaBas, haftaBit),
    randevuSayimi(ayBas, ayBit),

    // Seçilen ayda farklı hasta sayısı (iptaller hariç)
    prisma.$queryRaw<HamSatir[]>`
      SELECT COUNT(DISTINCT HastaId) AS FarkliHasta
      FROM Randevular
      WHERE RandevuTarihi >= CAST(${ayBas} AS date)
        AND RandevuTarihi < CAST(${ayBit} AS date)
        AND Durum <> ${IPTAL}
    `,

    // Tedavi türüne göre randevu sayısı (iptaller hariç)
    prisma.$queryRaw<HamSatir[]>`
      SELECT tt.TedaviAdi, COUNT(*) AS RandevuSayisi
      FROM Randevular r
      INNER JOIN TedaviTurleri tt ON tt.Id = r.TedaviTuruId
      WHERE r.RandevuTarihi >= CAST(${ayBas} AS date)
        AND r.RandevuTarihi < CAST(${ayBit} AS date)
        AND r.Durum <> ${IPTAL}
      GROUP BY tt.Id, tt.TedaviAdi
      ORDER BY tt.TedaviAdi
    `,

    // Fizyoterapist bazında seçilen ay
    prisma.$queryRaw<HamSatir[]>`
      SELECT
        f.AdSoyad AS FizyoterapistAdi,
        COUNT(*) AS ToplamRandevu,
        COALESCE(SUM(CASE WHEN r.Durum = ${GELDI} THEN 1 ELSE 0 END), 0) AS Geldi,
        COALESCE(SUM(CASE WHEN r.Durum = ${GELMEDI} THEN 1 ELSE 0 END), 0) AS Gelmedi,
        COALESCE(SUM(CASE WHEN r.Durum = ${IPTAL} THEN 1 ELSE 0 END), 0) AS Iptal,
        COALESCE(SUM(CASE WHEN r.Durum = ${ERTELENDI} THEN 1 ELSE 0 END), 0) AS Ertelendi
      FROM Randevular r
      INNER JOIN Fizyoterapistler f ON f.Id = r.FizyoterapistId
      WHERE r.RandevuTarihi >= CAST(${ayBas} AS date)
        AND r.RandevuTarihi < CAST(${ayBit} AS date)
      GROUP BY f.Id, f.AdSoyad
      ORDER BY f.AdSoyad
    `,

    // Seçilen ayın tahsilatı (ödeme türüne göre)
    prisma.$queryRaw<HamSatir[]>`
      SELECT
        CAST(COALESCE(SUM(Tutar), 0) AS decimal(18,2)) AS ToplamTahsilat,
        CAST(COALESCE(SUM(CASE WHEN OdemeTuru = ${"Nakit"} THEN Tutar ELSE 0 END), 0) AS decimal(18,2)) AS Nakit,
        CAST(COALESCE(SUM(CASE WHEN OdemeTuru = ${"Kart"} THEN Tutar ELSE 0 END), 0) AS decimal(18,2)) AS Kart,
        CAST(COALESCE(SUM(CASE WHEN OdemeTuru = ${"Havale"} THEN Tutar ELSE 0 END), 0) AS decimal(18,2)) AS Havale
      FROM Odemeler
      WHERE OdemeTarihi >= CAST(${ayBas} AS date)
        AND OdemeTarihi < CAST(${ayBit} AS date)
    `,

    // Genel kalan alacak: tüm onaylı paketlerde (ücret - ödenen) pozitif kalanların toplamı
    // Seçilen aya bağlı değildir, güncel durumdur (PHP ile aynı)
    prisma.$queryRaw<HamSatir[]>`
      SELECT CAST(COALESCE(SUM(
        CASE
          WHEN COALESCE(sp.PaketUcreti, 0) - COALESCE(o.ToplamOdenen, 0) > 0
          THEN COALESCE(sp.PaketUcreti, 0) - COALESCE(o.ToplamOdenen, 0)
          ELSE 0
        END
      ), 0) AS decimal(18,2)) AS ToplamAlacak
      FROM SeansPaketleri sp
      OUTER APPLY (
        SELECT SUM(od.Tutar) AS ToplamOdenen
        FROM Odemeler od
        WHERE od.PaketId = sp.Id
      ) o
      WHERE EXISTS (
        SELECT 1 FROM PaketOnaylari po
        WHERE po.PaketId = sp.Id AND po.Onaylandi = 1
      )
    `,
  ]);

  // Oranlar sadece sonuçlanmış randevulara göre ("Bekliyor" hariç)
  const sonuclanmis = aySayim.Geldi + aySayim.Gelmedi + aySayim.Iptal + aySayim.Ertelendi;
  const finans = finansSatir[0] ?? {};

  res.json({
    donem: { ay, yil, ad: `${AY_ADLARI[ay - 1]} ${yil}` },
    bugun: { tarih: bugun, ...bugunSayim },
    buHafta: { baslangic: haftaBas, bitis: gunEkle(haftaBas, 6), ...haftaSayim },
    secilenAy: { ...aySayim, FarkliHasta: sayi(hastaSatir[0]?.FarkliHasta) },
    oranlar: {
      SonuclanmisRandevu: sonuclanmis,
      Katilim: yuzde(aySayim.Geldi, sonuclanmis),
      Gelmedi: yuzde(aySayim.Gelmedi, sonuclanmis),
      Iptal: yuzde(aySayim.Iptal, sonuclanmis),
      Ertelenme: yuzde(aySayim.Ertelendi, sonuclanmis),
    },
    tedaviTurleri: tedaviSatirlari.map((s) => ({
      TedaviAdi: String(s.TedaviAdi),
      RandevuSayisi: sayi(s.RandevuSayisi),
    })),
    fizyoterapistler: fizyoSatirlari.map((s) => ({
      FizyoterapistAdi: String(s.FizyoterapistAdi),
      ToplamRandevu: sayi(s.ToplamRandevu),
      Geldi: sayi(s.Geldi),
      Gelmedi: sayi(s.Gelmedi),
      Iptal: sayi(s.Iptal),
      Ertelendi: sayi(s.Ertelendi),
    })),
    finans: {
      ToplamTahsilat: sayi(finans.ToplamTahsilat),
      Nakit: sayi(finans.Nakit),
      Kart: sayi(finans.Kart),
      Havale: sayi(finans.Havale),
    },
    genelKalanAlacak: sayi(alacakSatir[0]?.ToplamAlacak),
  });
});

export default router;