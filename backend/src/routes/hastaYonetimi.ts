// Danışan yönetimi: arşiv listesi, düzenleme, arşive alma, arşivden çıkarma, danışan detayı.
// index.ts bu dosyayı da "/api/hastalar" adresine bağlar.
import { Router } from "express";
import { prisma } from "../prisma";
import { tarihMetni, idOku, danisanFormunuOku } from "../yardimcilar";
import { turkiyeSimdi, turkiyeBugun, saatMetni } from "../saat";
import { kurus } from "../para";
import { hastaninBekleyenMesajlariniIptalEt, izinVerilinceHatirlatmalariKur } from "../whatsappKuyruk";

const router = Router();

// ---------------------------------------------------------
// ARŞİV LİSTESİ: GET /api/hastalar/arsiv
// Not: "/arsiv" adresi "/:id" adresinden ÖNCE tanımlanmalı,
// yoksa "arsiv" kelimesi bir id sanılır.
// ---------------------------------------------------------
router.get("/arsiv", async (req, res) => {
  const hastalar = await prisma.hastalar.findMany({
    where: { HastaDurumu: "Arsiv" },
    orderBy: { AdSoyad: "asc" },
    include: {
      Fizyoterapistler: { select: { AdSoyad: true } },
      // Sadece en son süreç (PHP ile aynı: önce başlangıç tarihi, sonra Id)
      HastaSurecleri: {
        orderBy: [{ BaslangicTarihi: "desc" }, { Id: "desc" }],
        take: 1,
        select: {
          SurecTedaviTurleri: {
            select: { TedaviTurleri: { select: { TedaviAdi: true } } },
          },
        },
      },
    },
  });

  const sonuc = hastalar.map((h) => {
    const tedaviler = new Set<string>();
    for (const st of h.HastaSurecleri[0]?.SurecTedaviTurleri ?? []) {
      tedaviler.add(st.TedaviTurleri.TedaviAdi);
    }
    return {
      Id: h.Id,
      AdSoyad: h.AdSoyad,
      Telefon: h.Telefon,
      FizyoterapistAdi: h.Fizyoterapistler?.AdSoyad ?? null,
      Tedaviler: [...tedaviler].sort((a, b) => a.localeCompare(b, "tr")),
    };
  });

  res.json(sonuc);
});

// Danışanın aktif sürecini ve o süreçte seçili (aktif) tedavileri bulur.
// Hem düzenleme formunu doldururken hem kaydederken kullanılıyor.
async function aktifSurecBilgisi(hastaId: number) {
  const aktifSurec = await prisma.hastaSurecleri.findFirst({
    where: { HastaId: hastaId, Durum: "Aktif" },
    orderBy: { Id: "desc" },
    select: { Id: true },
  });

  let seciliTedaviIdleri: number[] = [];
  if (aktifSurec) {
    const satirlar = await prisma.surecTedaviTurleri.findMany({
      where: { SurecId: aktifSurec.Id, Aktif: true },
      select: { TedaviTuruId: true },
    });
    seciliTedaviIdleri = [...new Set(satirlar.map((s) => s.TedaviTuruId))];
  }

  return { aktifSurecId: aktifSurec?.Id ?? null, seciliTedaviIdleri };
}

// ---------------------------------------------------------
// DÜZENLEME FORMU İÇİN BİLGİLER: GET /api/hastalar/5
// ---------------------------------------------------------
router.get("/:id", async (req, res) => {
  const id = idOku(req.params.id);
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const hasta = await prisma.hastalar.findUnique({ where: { Id: id } });
  if (!hasta) {
    res.status(404).json({ hata: "Danışan bulunamadı." });
    return;
  }

  const { seciliTedaviIdleri } = await aktifSurecBilgisi(id);

  // Aktif tedaviler + danışanda seçili olup sonradan pasife alınanlar
  const tedaviTurleri = await prisma.tedaviTurleri.findMany({
    where: { OR: [{ Aktif: true }, { Id: { in: seciliTedaviIdleri } }] },
    orderBy: [{ Aktif: "desc" }, { TedaviAdi: "asc" }],
  });

  // Aktif fizyoterapistler + danışanın mevcut fizyoterapisti (pasif olsa bile)
  const fizyoterapistler = await prisma.fizyoterapistler.findMany({
    where: {
      OR: [
        { Aktif: true },
        ...(hasta.FizyoterapistId ? [{ Id: hasta.FizyoterapistId }] : []),
      ],
    },
    orderBy: [{ Aktif: "desc" }, { AdSoyad: "asc" }],
  });

  res.json({
    hasta: {
      Id: hasta.Id,
      AdSoyad: hasta.AdSoyad,
      Telefon: hasta.Telefon,
      DogumTarihi: tarihMetni(hasta.DogumTarihi),
      TaniSikayet: hasta.TaniSikayet,
      FizyoterapistId: hasta.FizyoterapistId,
      HatirlatmaTelefonu: hasta.HatirlatmaTelefonu,
      YakinlikBilgisi: hasta.YakinlikBilgisi,
      WhatsAppIzni: hasta.WhatsAppIzni, // YENİ
      WhatsAppIzinTarihi: saatMetni(hasta.WhatsAppIzinTarihi), // YENİ
    },
    seciliTedaviIdleri,
    tedaviTurleri,
    fizyoterapistler,
  });
});

// =========================================================
// DANIŞAN DETAYI YARDIMCILARI
// =========================================================

// Tarihi sıralama için sayıya çevirir (boş tarih en başa gelir, SQL'deki gibi)
const zaman = (d: Date | null | undefined) => d?.getTime() ?? 0;

// Ölçüm değerini sayıya çevirir (Decimal ya da sayı olabilir; boşsa null)
const sayiYap = (v: unknown) => (v === null || v === undefined ? null : Number(v));

// 2 ondalığa yuvarlar (72.30000001 → 72.3)
const yuvarla = (x: number) => Math.round(x * 100) / 100;

// Pilates ölçüm alanları (PHP ile aynı sıra)
const OLCUM_ALANLARI = [
  "Kilo",
  "Bel",
  "Kalca",
  "Gogus",
  "SagKol",
  "SolKol",
  "SagBacak",
  "SolBacak",
] as const;

// Yaklaşan randevular listesinde en fazla kaç randevu gösterilecek
const YAKLASAN_RANDEVU_SINIRI = 20;

// Aktif sürecin paketlerini tedavi dönemine göre gruplar ve her grubun
// seans / para özetini hesaplar (PHP'deki "Tedavi Paketleri" kartları).
async function paketGruplari(hastaId: number, surecId: number) {
  // Bu sürecin TÜM paketleri (pasifler de; çünkü ödeme geçmişinde PHP onları da gösteriyor)
  const paketler = await prisma.seansPaketleri.findMany({
    where: { HastaId: hastaId, SurecId: surecId },
    orderBy: { Id: "asc" },
    select: {
      Id: true,
      SurecTedaviTuruId: true,
      ToplamSeans: true,
      KullanilanSeans: true,
      PaketUcreti: true,
      Aktif: true,
      KaynakHakHareketiId: true,
      // Onaylı mı? (bir kayıt gelmesi yeterli)
      PaketOnaylari: {
        where: { HastaId: hastaId, Onaylandi: true },
        select: { Id: true },
        take: 1,
      },
      Odemeler: {
        where: { HastaId: hastaId },
        select: { Id: true, Tutar: true, OdemeTarihi: true, OdemeTuru: true },
      },
      SurecTedaviTurleri: {
        select: {
          BaslangicTarihi: true,
          Aktif: true,
          BitisTarihi: true,
          TedaviTurleri: { select: { TedaviAdi: true } },
        },
      },
    },
  });

  // Paket başına elle düşülmüş NET seans (+1 düşme, -1 iade toplamı)
  const elleNet = new Map<number, number>();
  if (paketler.length > 0) {
    const gruplarElle = await prisma.seansElleHareketleri.groupBy({
      by: ["PaketId"],
      where: { PaketId: { in: paketler.map((p) => p.Id) } },
      _sum: { Miktar: true },
    });
    for (const g of gruplarElle) elleNet.set(g.PaketId, g._sum.Miktar ?? 0);
  }

  // Kartlar: sadece aktif ve bir tedavi dönemine bağlı paketler (PHP ile aynı)
  const gruplar = new Map<number, typeof paketler>();
  for (const p of paketler) {
    if (p.Aktif !== true || p.SurecTedaviTuruId === null) continue;
    const liste = gruplar.get(p.SurecTedaviTuruId) ?? [];
    liste.push(p);
    gruplar.set(p.SurecTedaviTuruId, liste);
  }

  const sonuc = [...gruplar.entries()].map(([donemId, grupPaketleri]) => {
    const donem = grupPaketleri[0].SurecTedaviTurleri;

    // Tüm tutarlar kuruş (tam sayı) olarak toplanır
    let onayliSeans = 0;
    let kullanilanSeans = 0;
    let onayliTutar = 0;
    let odenen = 0;
    let kalanBorc = 0;
    let bekleyenSeans = 0;
    let bekleyenTutar = 0;
    let odemePaketId: number | null = null;
    let devirVar = false;
    const bekleyenPaketler: { Id: number; ToplamSeans: number; PaketUcreti: number }[] = [];

    for (const p of grupPaketleri) {
      const ucret = p.PaketUcreti ? kurus(p.PaketUcreti) : 0;
      const paketOdenen = p.Odemeler.reduce((t, o) => t + kurus(o.Tutar), 0);
      // Fazla ödeme varsa negatif borç sayılmaz
      const paketKalan = Math.max(0, ucret - paketOdenen);

      if (p.PaketOnaylari.length > 0) {
        // Sadece onaylı paketler kullanılabilir seansa ve kesin borca girer
        onayliSeans += p.ToplamSeans;
        kullanilanSeans += p.KullanilanSeans;
        onayliTutar += ucret;
        odenen += paketOdenen;
        kalanBorc += paketKalan;
        // Ödeme, borcu olan en eski onaylı pakete alınır
        if (odemePaketId === null && paketKalan > 0) odemePaketId = p.Id;
        // Geçmiş süreçten devredilen (0 TL) paket mi?
        if (p.KaynakHakHareketiId !== null) devirVar = true;
      } else {
        // Onay bekleyen ek paketler kesin toplamlara karışmaz
        bekleyenSeans += p.ToplamSeans;
        bekleyenTutar += ucret;
        bekleyenPaketler.push({ Id: p.Id, ToplamSeans: p.ToplamSeans, PaketUcreti: ucret / 100 });
      }
    }

    // Bu tedavi dönemindeki (pasif paketler dahil) elle düşülmüş, iade edilebilir seans
    const elleDusulen = paketler
      .filter((p) => p.SurecTedaviTuruId === donemId)
      .reduce((t, p) => t + Math.max(0, elleNet.get(p.Id) ?? 0), 0);

    // Bu tedavi dönemine ait ödemeler (pasif paketlerinkiler dahil), yeniden eskiye
    const odemeler = paketler
      .filter((p) => p.SurecTedaviTuruId === donemId)
      .flatMap((p) => p.Odemeler.map((o) => ({ ...o, PaketId: p.Id })))
      .sort((a, b) => zaman(b.OdemeTarihi) - zaman(a.OdemeTarihi) || b.Id - a.Id)
      .map((o) => ({
        Id: o.Id,
        PaketId: o.PaketId,
        Tutar: kurus(o.Tutar) / 100,
        OdemeTarihi: saatMetni(o.OdemeTarihi),
        OdemeTuru: o.OdemeTuru,
      }));

    return {
      SurecTedaviTuruId: donemId,
      TedaviAdi: donem?.TedaviTurleri.TedaviAdi ?? "Bilinmeyen Tedavi",
      TedaviBaslangicTarihi: saatMetni(donem?.BaslangicTarihi),
      TedaviDevamEdiyor: donem?.Aktif === true && donem.BitisTarihi === null,
      OnayliToplamSeans: onayliSeans,
      KullanilanSeans: kullanilanSeans,
      KalanSeans: Math.max(0, onayliSeans - kullanilanSeans),
      ElleDusulen: elleDusulen, // "−" (iade) butonu için
      OnayliTutar: onayliTutar / 100,
      Odenen: odenen / 100,
      KalanBorc: kalanBorc / 100,
      OdemePaketId: odemePaketId,
      DevirVar: devirVar,
      BekleyenPaketler: bekleyenPaketler,
      BekleyenSeans: bekleyenSeans,
      BekleyenTutar: bekleyenTutar / 100,
      Odemeler: odemeler,
      // Sıralama için (PHP: tedavi başlangıcı, sonra paket Id)
      _sira: { bas: zaman(donem?.BaslangicTarihi), ilkPaket: grupPaketleri[0].Id },
    };
  });

  return sonuc
    .sort((a, b) => a._sira.bas - b._sira.bas || a._sira.ilkPaket - b._sira.ilkPaket)
    .map(({ _sira, ...grup }) => grup);
}

// Danışanın bugün ve sonrasındaki randevuları (en yakın önce).
// İptal edilenler gösterilmez; Ertelendi olanlar rozetle görünsün diye listede kalır.
async function yaklasanRandevular(hastaId: number) {
  // Bugünün başlangıcı, Türkiye saatine göre ("2026-10-26T00:00:00").
  // Metin olarak gönderilir, SQL'de tarihe çevrilir (saat dilimi kayması olmaz).
  const bugunBaslangic = `${turkiyeBugun()}T00:00:00`;
  // Türkçe durum metni parametre olarak gönderilir
  const iptalDurumu = "İptal Etti";

  const satirlar = await prisma.$queryRaw<
    {
      Id: number;
      Saat: string | null;
      FizyoterapistAdi: string | null;
      TedaviAdi: string | null;
      Durum: string | null;
      HastaOnayi: string | null;
    }[]
  >`
    SELECT TOP (${YAKLASAN_RANDEVU_SINIRI})
      r.Id,
      CONVERT(varchar(16), r.RandevuTarihi, 126) AS Saat,
      -- Önce Id'den gelen ad; eski kayıtlarda sadece metin sütunu dolu olabilir
      COALESCE(f.AdSoyad, r.Fizyoterapist) AS FizyoterapistAdi,
      t.TedaviAdi,
      r.Durum,
      r.HastaOnayi
    FROM dbo.Randevular r
    LEFT JOIN dbo.Fizyoterapistler f ON f.Id = r.FizyoterapistId
    LEFT JOIN dbo.TedaviTurleri t ON t.Id = r.TedaviTuruId
    WHERE r.HastaId = ${hastaId}
      AND r.RandevuTarihi >= CAST(${bugunBaslangic} AS datetime2)
      AND (r.Durum IS NULL OR r.Durum <> ${iptalDurumu})
    ORDER BY r.RandevuTarihi ASC, r.Id ASC
  `;

  return satirlar.map((r) => ({
    Id: Number(r.Id),
    Saat: r.Saat, // "YYYY-MM-DDTHH:mm"
    FizyoterapistAdi: r.FizyoterapistAdi,
    TedaviAdi: r.TedaviAdi,
    Durum: r.Durum ?? "Bekliyor",
    HastaOnayi: r.HastaOnayi, // null = Bekleniyor
  }));
}

// ---------------------------------------------------------
// DANIŞAN DETAYI: GET /api/hastalar/5/detay
// hasta_detay.php'nin ihtiyaç duyduğu her şey tek seferde gelir.
// ---------------------------------------------------------
router.get("/:id/detay", async (req, res) => {
  const id = idOku(req.params.id);
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  // 1. Danışanın kendi bilgileri
  const hasta = await prisma.hastalar.findUnique({
    where: { Id: id },
    include: { Fizyoterapistler: { select: { AdSoyad: true } } },
  });
  if (!hasta) {
    res.status(404).json({ hata: "Danışan bulunamadı." });
    return;
  }

  // 2. Tüm süreçler (en yeni önce) ve tedavi dönemleri
  const surecler = await prisma.hastaSurecleri.findMany({
    where: { HastaId: id },
    orderBy: { Id: "desc" },
    select: {
      Id: true,
      Durum: true,
      BaslangicTarihi: true,
      Fizyoterapistler: { select: { AdSoyad: true } },
      SurecTedaviTurleri: {
        select: {
          Id: true,
          TedaviTuruId: true,
          Aktif: true,
          BaslangicTarihi: true,
          BitisTarihi: true,
          TedaviTurleri: { select: { TedaviAdi: true } },
        },
      },
    },
  });

  // Aktif süreç: Durum "Aktif" olan en yeni süreç (PHP: TOP 1 ... ORDER BY Id DESC)
  const aktifSurec = surecler.find((s) => s.Durum === "Aktif") ?? null;

  // 3. Aktif süreçte devam eden tedaviler (başlangıca göre eskiden yeniye)
  const aktifTedaviler = (aktifSurec?.SurecTedaviTurleri ?? [])
    .filter((d) => d.Aktif === true && d.BitisTarihi === null)
    .sort((a, b) => zaman(a.BaslangicTarihi) - zaman(b.BaslangicTarihi) || a.Id - b.Id)
    .map((d) => ({
      SurecTedaviId: d.Id,
      TedaviAdi: d.TedaviTurleri.TedaviAdi,
      BaslangicTarihi: saatMetni(d.BaslangicTarihi),
    }));

  // 4. Süreç geçmişi: her tedavi dönemi ayrı satır
  // Sıra (PHP ile aynı): süreç yeniden eskiye, aktifler önce, başlangıç yeniden eskiye
  const surecGecmisi = surecler.flatMap((s) =>
    [...s.SurecTedaviTurleri]
      .sort(
        (a, b) =>
          Number(b.Aktif === true) - Number(a.Aktif === true) ||
          zaman(b.BaslangicTarihi) - zaman(a.BaslangicTarihi) ||
          b.Id - a.Id
      )
      .map((d) => ({
        SurecId: s.Id,
        SurecDurumu: s.Durum,
        SurecTedaviId: d.Id,
        TedaviAdi: d.TedaviTurleri.TedaviAdi,
        FizyoterapistAdi: s.Fizyoterapistler?.AdSoyad ?? null,
        Aktif: d.Aktif === true,
        // Tamamlanmışsa, süreç aktifse ve aynı türden aktif dönem yoksa yeniden açılabilir
        YenidenAcilabilir:
          d.Aktif !== true &&
          s.Durum === "Aktif" &&
          !s.SurecTedaviTurleri.some(
            (x) => x.Id !== d.Id && x.Aktif === true && x.TedaviTuruId === d.TedaviTuruId
          ),
        BaslangicTarihi: saatMetni(d.BaslangicTarihi),
        BitisTarihi: saatMetni(d.BitisTarihi),
      }))
  );

  // 5. Tedavi paketleri (sadece aktif süreç)
  const tedaviPaketleri = aktifSurec ? await paketGruplari(id, aktifSurec.Id) : [];

  // 6. Pilates ölçümleri: sadece aktif süreçteki devam eden Pilates döneminin ölçümleri
  // (eski Pilates dönemlerinin ölçümleri karışmaz, PHP ile aynı)
  const pilatesDonemi = aktifTedaviler.find((t) => t.TedaviAdi === "Pilates") ?? null;
  let pilates = null;

  if (aktifSurec && pilatesDonemi) {
    const kayitlar = await prisma.pilatesOlcumleri.findMany({
      where: { HastaId: id, SurecId: aktifSurec.Id, SurecTedaviTuruId: pilatesDonemi.SurecTedaviId },
      orderBy: [{ OlcumTarihi: "desc" }, { Id: "desc" }],
    });

    // Yeniden eskiye sıralı ölçümler
    const olcumler = kayitlar.map((o) => ({
      Id: o.Id,
      OlcumTarihi: tarihMetni(o.OlcumTarihi),
      ...Object.fromEntries(OLCUM_ALANLARI.map((alan) => [alan, sayiYap(o[alan])])),
    })) as ({ Id: number; OlcumTarihi: string | null } & Record<string, number | null>)[];

    // En az 2 ölçüm varsa ilk ve son ölçüm karşılaştırılır
    let degisim = null;
    if (olcumler.length >= 2) {
      const son = olcumler[0];
      const ilk = olcumler[olcumler.length - 1];
      const farklar: Record<string, number | null> = {};
      for (const alan of OLCUM_ALANLARI) {
        const a = ilk[alan];
        const b = son[alan];
        farklar[alan] = a !== null && b !== null ? yuvarla(b - a) : null;
      }
      degisim = { IlkTarih: ilk.OlcumTarihi, SonTarih: son.OlcumTarihi, Farklar: farklar };
    }

    pilates = { SurecTedaviId: pilatesDonemi.SurecTedaviId, olcumler, degisim };
  }

  // 7. Yaklaşan randevular (bugün ve sonrası, iptaller hariç)
  const randevular = await yaklasanRandevular(id);

  res.json({
    hasta: {
      Id: hasta.Id,
      AdSoyad: hasta.AdSoyad,
      Telefon: hasta.Telefon,
      DogumTarihi: tarihMetni(hasta.DogumTarihi),
      TaniSikayet: hasta.TaniSikayet,
      HatirlatmaTelefonu: hasta.HatirlatmaTelefonu,
      YakinlikBilgisi: hasta.YakinlikBilgisi,
      HastaDurumu: hasta.HastaDurumu,
      FizyoterapistAdi: hasta.Fizyoterapistler?.AdSoyad ?? null,
      WhatsAppIzni: hasta.WhatsAppIzni, // YENİ
      WhatsAppIzinTarihi: saatMetni(hasta.WhatsAppIzinTarihi), // YENİ
    },
    aktifSurec: aktifSurec
      ? {
          Id: aktifSurec.Id,
          BaslangicTarihi: saatMetni(aktifSurec.BaslangicTarihi),
          FizyoterapistAdi: aktifSurec.Fizyoterapistler?.AdSoyad ?? null,
        }
      : null,
    aktifTedaviler,
    surecGecmisi,
    tedaviPaketleri,
    pilates,
    yaklasanRandevular: randevular,
  });
});

// ---------------------------------------------------------
// DÜZENLEMEYİ KAYDET: PUT /api/hastalar/5
// ---------------------------------------------------------
router.put("/:id", async (req, res) => {
  const id = idOku(req.params.id);
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const hasta = await prisma.hastalar.findUnique({ where: { Id: id } });
  if (!hasta) {
    res.status(404).json({ hata: "Danışan bulunamadı." });
    return;
  }

  // Temel kontroller (eklemeyle aynı kurallar)
  const { hata, veri } = danisanFormunuOku(req.body);
  if (hata) {
    res.status(400).json({ hata });
    return;
  }

  // Telefon başka bir danışanda kullanılıyor mu? (kendisi hariç)
  const telefonuKullanan = await prisma.hastalar.findFirst({
    where: { Telefon: veri.telefon, Id: { not: id } },
    select: { AdSoyad: true },
  });
  if (telefonuKullanan) {
    res.status(409).json({
      hata: `Bu telefon numarası başka bir danışanda kayıtlı: ${telefonuKullanan.AdSoyad}`,
    });
    return;
  }

  const { aktifSurecId, seciliTedaviIdleri } = await aktifSurecBilgisi(id);

  // Tedaviler: aktif olmalı, ya da zaten danışanda seçili olmalı (pasife alınmış olsa bile)
  const gecerliTedaviSayisi = await prisma.tedaviTurleri.count({
    where: {
      Id: { in: veri.tedaviIdleri },
      OR: [{ Aktif: true }, { Id: { in: seciliTedaviIdleri } }],
    },
  });
  if (gecerliTedaviSayisi !== veri.tedaviIdleri.length) {
    res.status(400).json({ hata: "Geçersiz veya pasif bir tedavi türü seçildi." });
    return;
  }

  // Fizyoterapist: aktif olmalı, ya da danışanın mevcut fizyoterapisti olmalı
  const gecerliFizyoterapist = await prisma.fizyoterapistler.count({
    where: {
      Id: veri.fizyoterapistId,
      OR: [{ Aktif: true }, { Id: hasta.FizyoterapistId ?? -1 }],
    },
  });
  if (gecerliFizyoterapist === 0) {
    res.status(400).json({ hata: "Geçersiz veya pasif bir fizyoterapist seçildi." });
    return;
  }

  // Eski alanlarla uyumluluk için ilk seçilen tedavi (PHP ile aynı)
  const ilkTedaviId = veri.tedaviIdleri[0];

  // Bütün kayıtlarda aynı Türkiye saati
  const simdi = turkiyeSimdi();

  // ---------- YENİ: WHATSAPP İZNİ DEĞİŞİKLİĞİ ----------
  const izinVerildi = !hasta.WhatsAppIzni && veri.whatsAppIzni; // yeni izin
  const izinKaldirildi = hasta.WhatsAppIzni && !veri.whatsAppIzni; // izin geri alındı
  // İzin tarihi: yeni izinde şimdi, izin sürüyorsa eski tarih, izin yoksa boş
  const izinTarihi = veri.whatsAppIzni ? (izinVerildi ? simdi : hasta.WhatsAppIzinTarihi ?? simdi) : null;
  // Mesajın gideceği telefon değişti mi? (hatırlatma telefonu varsa o, yoksa danışan telefonu)
  const eskiHedef = (hasta.HatirlatmaTelefonu ?? "").trim() || hasta.Telefon.trim();
  const yeniHedef = veri.hatirlatmaTelefonu || veri.telefon;
  const hedefDegisti = eskiHedef !== yeniHedef;

  // ---------- HEPSİ TEK TRANSACTION İÇİNDE ----------
  await prisma.$transaction(async (tx) => {
    // 1. Danışanın temel bilgileri
    await tx.hastalar.update({
      where: { Id: id },
      data: {
        AdSoyad: veri.adSoyad,
        Telefon: veri.telefon,
        DogumTarihi: veri.dogumTarihi ? new Date(veri.dogumTarihi) : null,
        TaniSikayet: veri.taniSikayet || null,
        TedaviTuruId: ilkTedaviId,
        FizyoterapistId: veri.fizyoterapistId,
        HatirlatmaTelefonu: veri.hatirlatmaTelefonu || null,
        YakinlikBilgisi: veri.yakinlikBilgisi || null,
        WhatsAppIzni: veri.whatsAppIzni, // YENİ
        WhatsAppIzinTarihi: izinTarihi, // YENİ
      },
    });

    // 2. YENİ: WhatsApp kuyruğu (güncel bilgiler kaydedildikten SONRA)
    if (izinKaldirildi) {
      // İzin geri alındı: gönderilmemiş tüm mesajlar iptal
      await hastaninBekleyenMesajlariniIptalEt(tx, id, "WhatsApp izni kaldırıldı");
    } else if (veri.whatsAppIzni && (izinVerildi || hedefDegisti)) {
      // Yeni izin ya da telefon değişti: ileri tarihli randevuların hatırlatmaları güncel telefonla
      await izinVerilinceHatirlatmalariKur(tx, id, simdi);
    }

    // Aktif süreç yoksa tedaviler değişmez (PHP ile aynı)
    if (!aktifSurecId) return;

    // 3. Aktif sürecin fizyoterapisti ve uyumluluk için ilk tedavisi
    await tx.hastaSurecleri.updateMany({
      where: { Id: aktifSurecId, HastaId: id, Durum: "Aktif" },
      data: { TedaviTuruId: ilkTedaviId, FizyoterapistId: veri.fizyoterapistId },
    });

    // 4. Şu an aktif olan (bitmemiş) tedaviler
    const aktifTedaviler = await tx.surecTedaviTurleri.findMany({
      where: { SurecId: aktifSurecId, Aktif: true, BitisTarihi: null },
      select: { TedaviTuruId: true },
    });
    const aktifSet = new Set(aktifTedaviler.map((t) => t.TedaviTuruId));

    // Zaten aktif olanlara dokunma; yeni seçilenler için YENİ tedavi dönemi aç.
    // Geçmişte tamamlanmış kayıtlar olduğu gibi kalır.
    const eklenecekler = veri.tedaviIdleri.filter((t) => !aktifSet.has(t));
    if (eklenecekler.length > 0) {
      await tx.surecTedaviTurleri.createMany({
        data: eklenecekler.map((tedaviId) => ({
          SurecId: aktifSurecId,
          TedaviTuruId: tedaviId,
          Aktif: true,
          EklenmeTarihi: simdi,
          BaslangicTarihi: simdi,
        })),
      });
    }
    // Not: Aktif tedaviler buradan kaldırılmaz. Bitirmek için
    // Danışan Detay → Tedaviyi Tamamla kullanılacak (PHP ile aynı).
  });

  res.json({ Id: id });
});

// ---------------------------------------------------------
// ARŞİVE AL: PATCH /api/hastalar/5/arsivle
// Danışan silinmez, durumu "Arsiv" yapılır. Sadece aktif danışan arşivlenebilir.
// ---------------------------------------------------------
router.patch("/:id/arsivle", async (req, res) => {
  const id = idOku(req.params.id);
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const sonuc = await prisma.hastalar.updateMany({
    where: { Id: id, HastaDurumu: "Aktif" },
    data: { Aktif: false, HastaDurumu: "Arsiv" },
  });

  // count: kaç satırın güncellendiği (PHP'deki rowCount)
  if (sonuc.count !== 1) {
    res.status(409).json({
      hata: "Danışan bulunamadı, zaten arşivlenmiş olabilir veya aktif durumda değildir.",
    });
    return;
  }
  res.json({ Id: id });
});

// ---------------------------------------------------------
// ARŞİVDEN ÇIKAR: PATCH /api/hastalar/5/arsivden-cikar
// Yeni süreç oluşturmaz, sadece danışanı tekrar aktif listeye alır.
// ---------------------------------------------------------
router.patch("/:id/arsivden-cikar", async (req, res) => {
  const id = idOku(req.params.id);
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const sonuc = await prisma.hastalar.updateMany({
    where: { Id: id, HastaDurumu: "Arsiv" },
    data: { Aktif: true, HastaDurumu: "Aktif" },
  });

  if (sonuc.count !== 1) {
    res.status(409).json({ hata: "Danışan bulunamadı veya artık arşivde değil." });
    return;
  }
  res.json({ Id: id });
});

export default router;