// Seans paketi, paket onayı, ödeme, korunmuş seans aktarımı ve elle seans düşme/iade endpoint'leri.
// index.ts bu dosyayı "/api/paketler" adresine bağlar.
import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { idOku, tarihMetni } from "../yardimcilar";
import { turkiyeSimdi, turkiyeBugun, saatMetni } from "../saat";
import { IslemHatasi, hataGonder } from "../islem";
import { kurus, kurusOku, kurustanDecimal, tlMetni } from "../para";

const router = Router();

type Tx = Prisma.TransactionClient;

// Serializable: kontrol ile kayıt arasına başka bir işlem giremez
const GUVENLI = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

const ODEME_TURLERI = ["Nakit", "Kart", "Havale"];
const MAKS_SEANS = 500;
const MAKS_KURUS = 9_999_999_999; // Decimal(10,2) sınırı: 99.999.999,99 TL
const MAKS_ACIKLAMA = 255; // SeansElleHareketleri.Aciklama sütun uzunluğu

// Paket hasta tarafından onaylanmış mı? (aynı pakete birden fazla onay olsa da tek sayılır)
const ONAYLI = { PaketOnaylari: { some: { Onaylandi: true } } };

// Bugünün Türkiye tarihi, Date (sadece tarih) sütunları için
function bugunTarih() {
  return new Date(turkiyeBugun() + "T00:00:00Z");
}

// Danışanın aktif süreci (yoksa null)
async function aktifSurec(db: Tx, hastaId: number) {
  return db.hastaSurecleri.findFirst({
    where: { HastaId: hastaId, Durum: "Aktif" },
    orderBy: { Id: "desc" },
    select: { Id: true },
  });
}

// Süreçteki devam eden tedavi dönemleri (paket ve aktarım için)
async function devamEdenTedaviler(db: Tx, surecId: number) {
  const donemler = await db.surecTedaviTurleri.findMany({
    where: { SurecId: surecId, Aktif: true, BitisTarihi: null },
    select: { Id: true, TedaviTuruId: true, TedaviTurleri: { select: { TedaviAdi: true } } },
  });
  return donemler
    .map((d) => ({ SurecTedaviTuruId: d.Id, TedaviTuruId: d.TedaviTuruId, TedaviAdi: d.TedaviTurleri.TedaviAdi }))
    .sort((a, b) => a.TedaviAdi.localeCompare(b.TedaviAdi, "tr"));
}

// Paket başına elle düşülmüş NET seans sayısı (düşülen +1'ler ile iade edilen -1'lerin toplamı)
async function elleNetler(db: Tx, paketIdleri: number[]) {
  const harita = new Map<number, number>();
  if (paketIdleri.length === 0) return harita;
  const gruplar = await db.seansElleHareketleri.groupBy({
    by: ["PaketId"],
    where: { PaketId: { in: paketIdleri } },
    _sum: { Miktar: true },
  });
  for (const g of gruplar) harita.set(g.PaketId, g._sum.Miktar ?? 0);
  return harita;
}

// ---------------------------------------------------------
// AKTARILABİLECEK KORUNMUŞ HAKLAR (korunmus_seans_aktar.php ile aynı kural)
// 1) Bu danışana ait, 2) "Korundu" hareketi, 3) yeni süreçte aynı tedavi türü devam ediyor,
// 4) aynı paketten daha önce "Aktarildi" hareketi yok
// ---------------------------------------------------------
async function korunmusHaklar(db: Tx, hastaId: number, surecId: number) {
  const aktarilanlar = await db.seansHakHareketleri.findMany({
    where: { HastaId: hastaId, HareketTuru: "Aktarildi" },
    select: { KaynakPaketId: true },
  });
  const aktarilanPaketIdleri = aktarilanlar.map((a) => a.KaynakPaketId);

  const korunanlar = await db.seansHakHareketleri.findMany({
    where: {
      HastaId: hastaId,
      HareketTuru: "Korundu",
      ...(aktarilanPaketIdleri.length > 0 ? { KaynakPaketId: { notIn: aktarilanPaketIdleri } } : {}),
    },
    orderBy: { Id: "asc" },
    select: {
      Id: true,
      KaynakSurecId: true,
      KaynakSurecTedaviTuruId: true,
      KaynakPaketId: true,
      SeansSayisi: true,
      SurecTedaviTurleri_SeansHakHareketleri_KaynakSurecTedaviTuruIdToSurecTedaviTurleri: {
        select: { TedaviTuruId: true, TedaviTurleri: { select: { TedaviAdi: true } } },
      },
    },
  });

  // Yeni süreçte aynı tedavi türünden devam eden dönem (hedef)
  const hedefler = await devamEdenTedaviler(db, surecId);

  return korunanlar
    .map((k) => {
      const kaynak = k.SurecTedaviTurleri_SeansHakHareketleri_KaynakSurecTedaviTuruIdToSurecTedaviTurleri;
      const hedef = hedefler.find((h) => h.TedaviTuruId === kaynak.TedaviTuruId);
      return {
        KorunduHareketId: k.Id,
        KaynakSurecId: k.KaynakSurecId,
        KaynakSurecTedaviTuruId: k.KaynakSurecTedaviTuruId,
        KaynakPaketId: k.KaynakPaketId,
        SeansSayisi: k.SeansSayisi,
        TedaviTuruId: kaynak.TedaviTuruId,
        TedaviAdi: kaynak.TedaviTurleri.TedaviAdi,
        HedefSurecTedaviTuruId: hedef?.SurecTedaviTuruId ?? null,
      };
    })
    .filter((k) => k.HedefSurecTedaviTuruId !== null)
    .sort((a, b) => a.TedaviAdi.localeCompare(b.TedaviAdi, "tr") || a.KorunduHareketId - b.KorunduHareketId);
}

// ---------------------------------------------------------
// DANIŞANIN PAKETLERİ: GET /api/paketler?hasta=8
// Aktif süreçteki paketler + yeni paket için tedaviler + aktarılabilir korunmuş seans
// ---------------------------------------------------------
router.get("/", async (req, res) => {
  const hastaId = idOku(String(req.query.hasta ?? ""));
  if (!hastaId) {
    res.status(400).json({ hata: "Geçersiz danışan." });
    return;
  }

  const hasta = await prisma.hastalar.findUnique({
    where: { Id: hastaId },
    select: { Id: true, AdSoyad: true, HastaDurumu: true },
  });
  if (!hasta) {
    res.status(404).json({ hata: "Danışan bulunamadı." });
    return;
  }

  const surec = await aktifSurec(prisma, hastaId);
  if (!surec) {
    res.json({ hasta, surecId: null, paketler: [], tedaviler: [], korunmusSeans: 0 });
    return;
  }

  const paketler = await prisma.seansPaketleri.findMany({
    where: { HastaId: hastaId, SurecId: surec.Id },
    orderBy: { Id: "asc" },
    select: {
      Id: true,
      SurecTedaviTuruId: true,
      ToplamSeans: true,
      KullanilanSeans: true,
      PaketUcreti: true,
      BaslangicTarihi: true,
      Aktif: true,
      KaynakHakHareketiId: true,
      PaketOnaylari: { where: { Onaylandi: true }, select: { Id: true }, take: 1 },
      Odemeler: { select: { Tutar: true } },
      SurecTedaviTurleri: {
        select: { Aktif: true, BitisTarihi: true, TedaviTurleri: { select: { TedaviAdi: true } } },
      },
    },
  });

  // YENİ: her paketteki elle düşülmüş net seans (frontend "−" butonu için)
  const netler = await elleNetler(
    prisma,
    paketler.map((p) => p.Id)
  );

  const sonuc = paketler.map((p) => {
    const ucret = kurus(p.PaketUcreti);
    const odenen = p.Odemeler.reduce((t, o) => t + kurus(o.Tutar), 0);
    return {
      Id: p.Id,
      SurecTedaviTuruId: p.SurecTedaviTuruId, // YENİ: elle seans işlemi için
      TedaviAdi: p.SurecTedaviTurleri?.TedaviTurleri.TedaviAdi ?? null,
      TedaviDevamEdiyor: !!p.SurecTedaviTurleri?.Aktif && !p.SurecTedaviTurleri?.BitisTarihi,
      ToplamSeans: p.ToplamSeans,
      KullanilanSeans: p.KullanilanSeans,
      KalanSeans: Math.max(p.ToplamSeans - p.KullanilanSeans, 0),
      ElleDusulen: Math.max(netler.get(p.Id) ?? 0, 0), // YENİ
      PaketUcreti: ucret / 100,
      Odenen: odenen / 100,
      KalanBorc: Math.max(ucret - odenen, 0) / 100,
      Onaylandi: p.PaketOnaylari.length > 0,
      Devir: p.KaynakHakHareketiId !== null, // korunmuş haktan aktarılan paket
      Aktif: p.Aktif,
      BaslangicTarihi: tarihMetni(p.BaslangicTarihi),
    };
  });

  const haklar = await korunmusHaklar(prisma, hastaId, surec.Id);

  res.json({
    hasta,
    surecId: surec.Id,
    paketler: sonuc,
    tedaviler: await devamEdenTedaviler(prisma, surec.Id),
    korunmusSeans: haklar.reduce((t, h) => t + h.SeansSayisi, 0),
  });
});

// ---------------------------------------------------------
// YENİ PAKET FORMU: GET /api/paketler/yeni-form?hasta=8
// ---------------------------------------------------------
router.get("/yeni-form", async (req, res) => {
  const hastaId = idOku(String(req.query.hasta ?? ""));
  if (!hastaId) {
    res.status(400).json({ hata: "Geçersiz danışan." });
    return;
  }

  const hasta = await prisma.hastalar.findUnique({ where: { Id: hastaId }, select: { Id: true, AdSoyad: true } });
  if (!hasta) {
    res.status(404).json({ hata: "Danışan bulunamadı." });
    return;
  }

  const surec = await aktifSurec(prisma, hastaId);
  if (!surec) {
    res.status(409).json({ hata: "Bu danışanın aktif bir süreci bulunamadı." });
    return;
  }

  const tedaviler = await devamEdenTedaviler(prisma, surec.Id);
  if (tedaviler.length === 0) {
    res.status(409).json({ hata: "Bu danışanın aktif bir tedavisi bulunamadı." });
    return;
  }

  res.json({ hasta, tedaviler: tedaviler.map(({ SurecTedaviTuruId, TedaviAdi }) => ({ SurecTedaviTuruId, TedaviAdi })) });
});

// ---------------------------------------------------------
// YENİ PAKET: POST /api/paketler
// Gövde: { HastaId, SurecTedaviTuruId, ToplamSeans, PaketUcreti }
// Kayıttan sonra frontend paket onay ekranına geçer (PHP ile aynı)
// ---------------------------------------------------------
router.post("/", async (req, res) => {
  const b = req.body ?? {};
  const hastaId = Number(b.HastaId);
  const surecTedaviTuruId = Number(b.SurecTedaviTuruId);
  const toplamSeans = Number(b.ToplamSeans);
  // Ücret boş bırakılırsa 0 (PHP ile aynı)
  const ucretMetni = String(b.PaketUcreti ?? "").trim();
  const ucretKurus = ucretMetni === "" ? 0 : kurusOku(ucretMetni);

  if (!Number.isInteger(hastaId) || hastaId <= 0) {
    res.status(400).json({ hata: "Geçersiz danışan." });
    return;
  }
  if (!Number.isInteger(surecTedaviTuruId) || surecTedaviTuruId <= 0) {
    res.status(400).json({ hata: "Paket için bir tedavi seçmelisiniz." });
    return;
  }
  if (!Number.isInteger(toplamSeans) || toplamSeans <= 0) {
    res.status(400).json({ hata: "Toplam seans sayısı en az 1 olmalıdır." });
    return;
  }
  if (toplamSeans > MAKS_SEANS) {
    res.status(400).json({ hata: `Toplam seans sayısı en fazla ${MAKS_SEANS} olabilir.` });
    return;
  }
  if (ucretKurus === null) {
    res.status(400).json({ hata: "Paket ücreti geçersiz. Negatif olamaz ve en fazla 2 ondalık basamak içerebilir." });
    return;
  }
  if (ucretKurus > MAKS_KURUS) {
    res.status(400).json({ hata: "Paket ücreti çok yüksek." });
    return;
  }

  try {
    const paketId = await prisma.$transaction(async (tx) => {
      const surec = await aktifSurec(tx, hastaId);
      if (!surec) throw new IslemHatasi(409, "Bu danışanın aktif bir süreci bulunamadı.");

      // Seçilen tedavi dönemi gerçekten bu danışanın aktif sürecinde devam ediyor mu?
      const donem = await tx.surecTedaviTurleri.count({
        where: { Id: surecTedaviTuruId, SurecId: surec.Id, Aktif: true, BitisTarihi: null },
      });
      if (donem === 0) {
        throw new IslemHatasi(400, "Seçilen tedavi bu danışanın aktif tedavileri arasında bulunamadı.");
      }

      const paket = await tx.seansPaketleri.create({
        data: {
          HastaId: hastaId,
          SurecId: surec.Id,
          SurecTedaviTuruId: surecTedaviTuruId,
          ToplamSeans: toplamSeans,
          KullanilanSeans: 0,
          PaketUcreti: kurustanDecimal(ucretKurus),
          BaslangicTarihi: bugunTarih(), // Türkiye tarihi
          Aktif: true,
        },
      });
      return paket.Id;
    });

    res.status(201).json({ Id: paketId });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// YENİ: ELLE SEANS DÜŞ / İADE ET: POST /api/paketler/elle-seans
// Gövde: { HastaId, SurecTedaviTuruId, Islem: "dus" | "iade", Aciklama? }
// dus  → aynı tedavi dönemindeki aktif + onaylı + kalan seansı olan EN ESKİ paketten 1 seans düşer
// iade → elle düşülmüş seansı olan EN YENİ pakete 1 seans iade eder
//        (randevuyla düşen seans burada iade edilmez; randevu durumu değiştirilerek geri alınır)
// Her işlem SeansElleHareketleri tablosuna kim/ne zaman/açıklama ile yazılır
// ---------------------------------------------------------
router.post("/elle-seans", async (req, res) => {
  const b = req.body ?? {};
  const hastaId = Number(b.HastaId);
  const surecTedaviTuruId = Number(b.SurecTedaviTuruId);
  const islem = String(b.Islem ?? "");
  const aciklama = String(b.Aciklama ?? "").trim();
  // Giriş yapmış kullanıcı (girisZorunlu tarafından yazılır)
  const kullanici = res.locals.kullanici as { Id: number };

  if (!Number.isInteger(hastaId) || hastaId <= 0) {
    res.status(400).json({ hata: "Geçersiz danışan." });
    return;
  }
  if (!Number.isInteger(surecTedaviTuruId) || surecTedaviTuruId <= 0) {
    res.status(400).json({ hata: "Geçersiz tedavi." });
    return;
  }
  if (islem !== "dus" && islem !== "iade") {
    res.status(400).json({ hata: "Geçersiz işlem." });
    return;
  }
  if (aciklama.length > MAKS_ACIKLAMA) {
    res.status(400).json({ hata: `Açıklama en fazla ${MAKS_ACIKLAMA} karakter olabilir.` });
    return;
  }

  try {
    const paketId = await prisma.$transaction(async (tx) => {
      // Danışan aktif olmalı
      const hasta = await tx.hastalar.count({ where: { Id: hastaId, HastaDurumu: "Aktif" } });
      if (hasta === 0) throw new IslemHatasi(409, "Danışan aktif değil.");

      const surec = await aktifSurec(tx, hastaId);
      if (!surec) throw new IslemHatasi(409, "Bu danışanın aktif bir süreci bulunamadı.");

      // Tedavi dönemi bu danışanın aktif sürecinde mi?
      const donem = await tx.surecTedaviTurleri.findFirst({
        where: { Id: surecTedaviTuruId, SurecId: surec.Id, Aktif: true },
        select: { BitisTarihi: true },
      });
      if (!donem) throw new IslemHatasi(400, "Seçilen tedavi bu danışanın aktif sürecinde bulunamadı.");

      let secilenId: number;

      if (islem === "dus") {
        // Tamamlanmış tedaviden seans düşülmez
        if (donem.BitisTarihi) throw new IslemHatasi(409, "Tamamlanmış bir tedavi için seans düşülemez.");

        // FIFO: en eski aktif + onaylı paket, kalan seansı olan
        const adaylar = await tx.seansPaketleri.findMany({
          where: {
            HastaId: hastaId,
            SurecId: surec.Id,
            SurecTedaviTuruId: surecTedaviTuruId,
            Aktif: true,
            ...ONAYLI,
          },
          orderBy: [{ BaslangicTarihi: "asc" }, { Id: "asc" }],
          select: { Id: true, ToplamSeans: true, KullanilanSeans: true },
        });
        const paket = adaylar.find((p) => p.KullanilanSeans < p.ToplamSeans);
        if (!paket) {
          throw new IslemHatasi(409, "Bu tedavi için kalan seansı olan onaylı bir paket bulunmuyor.");
        }

        await tx.seansPaketleri.update({
          where: { Id: paket.Id },
          data: { KullanilanSeans: { increment: 1 } },
        });
        secilenId = paket.Id;
      } else {
        // İade: bu tedavi dönemindeki paketler, en yeniden eskiye
        const paketler = await tx.seansPaketleri.findMany({
          where: { HastaId: hastaId, SurecId: surec.Id, SurecTedaviTuruId: surecTedaviTuruId },
          orderBy: { Id: "desc" },
          select: { Id: true, KullanilanSeans: true },
        });
        const netler = await elleNetler(
          tx,
          paketler.map((p) => p.Id)
        );
        const paket = paketler.find((p) => (netler.get(p.Id) ?? 0) > 0 && p.KullanilanSeans > 0);
        if (!paket) {
          throw new IslemHatasi(
            409,
            "Bu tedavide elle düşülmüş ve iade edilebilecek bir seans bulunmuyor. Randevuyla düşen seans, randevunun durumu değiştirilerek geri alınır."
          );
        }

        await tx.seansPaketleri.update({
          where: { Id: paket.Id },
          data: { KullanilanSeans: { decrement: 1 } },
        });
        secilenId = paket.Id;
      }

      // Kayıt: +1 düşme, -1 iade
      await tx.seansElleHareketleri.create({
        data: {
          HastaId: hastaId,
          PaketId: secilenId,
          Miktar: islem === "dus" ? 1 : -1,
          Aciklama: aciklama === "" ? null : aciklama,
          KullaniciId: kullanici.Id,
          HareketTarihi: turkiyeSimdi(), // Türkiye saati
        },
      });

      return secilenId;
    }, GUVENLI);

    res.json({
      PaketId: paketId,
      mesaj: islem === "dus" ? "1 seans elle düşüldü." : "Elle düşülen 1 seans iade edildi.",
    });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// KORUNMUŞ HAKLAR: GET /api/paketler/korunmus?hasta=8
// Tedavi türüne göre gruplanmış toplamlar
// ---------------------------------------------------------
router.get("/korunmus", async (req, res) => {
  const hastaId = idOku(String(req.query.hasta ?? ""));
  if (!hastaId) {
    res.status(400).json({ hata: "Geçersiz danışan." });
    return;
  }

  const hasta = await prisma.hastalar.findFirst({
    where: { Id: hastaId, HastaDurumu: "Aktif" },
    select: { Id: true, AdSoyad: true },
  });
  const surec = hasta ? await aktifSurec(prisma, hastaId) : null;
  if (!hasta || !surec) {
    res.status(404).json({ hata: "Danışan bulunamadı veya aktif bir süreci yok." });
    return;
  }

  const haklar = await korunmusHaklar(prisma, hastaId, surec.Id);

  // Aynı tedavi türündeki hakları topla
  const gruplar = new Map<number, { TedaviAdi: string; SeansSayisi: number }>();
  for (const h of haklar) {
    const g = gruplar.get(h.TedaviTuruId) ?? { TedaviAdi: h.TedaviAdi, SeansSayisi: 0 };
    g.SeansSayisi += h.SeansSayisi;
    gruplar.set(h.TedaviTuruId, g);
  }

  res.json({ hasta, gruplar: [...gruplar.values()] });
});

// ---------------------------------------------------------
// KORUNMUŞ HAKLARI AKTAR: POST /api/paketler/korunmus-aktar
// Gövde: { HastaId }  → her hak için 0 TL devir paketi + sistem onayı + "Aktarildi" hareketi
// ---------------------------------------------------------
router.post("/korunmus-aktar", async (req, res) => {
  const hastaId = Number(req.body?.HastaId);
  if (!Number.isInteger(hastaId) || hastaId <= 0) {
    res.status(400).json({ hata: "Geçersiz danışan." });
    return;
  }

  try {
    const aktarilanSeans = await prisma.$transaction(async (tx) => {
      const hasta = await tx.hastalar.count({ where: { Id: hastaId, HastaDurumu: "Aktif" } });
      const surec = await aktifSurec(tx, hastaId);
      if (hasta === 0 || !surec) throw new IslemHatasi(409, "Danışanın aktif bir süreci bulunamadı.");

      // Aynı hak iki kez aktarılmasın diye işlem anında yeniden sorgula
      const haklar = await korunmusHaklar(tx, hastaId, surec.Id);
      if (haklar.length === 0) throw new IslemHatasi(409, "Aktarılabilecek korunmuş seans hakkı bulunamadı.");

      const simdi = turkiyeSimdi();
      let toplam = 0;

      for (const hak of haklar) {
        if (hak.SeansSayisi <= 0 || !hak.HedefSurecTedaviTuruId) {
          throw new IslemHatasi(409, "Korunmuş seans kaydında geçersiz bilgi bulundu.");
        }

        // 1. Yeni süreçte 0 TL devir paketi (eski paket taşınmaz, kaynağı izlenebilir)
        const paket = await tx.seansPaketleri.create({
          data: {
            HastaId: hastaId,
            ToplamSeans: hak.SeansSayisi,
            KullanilanSeans: 0,
            PaketUcreti: kurustanDecimal(0),
            BaslangicTarihi: bugunTarih(),
            Aktif: true,
            SurecId: surec.Id,
            SurecTedaviTuruId: hak.HedefSurecTedaviTuruId,
            KaynakHakHareketiId: hak.KorunduHareketId,
          },
        });

        // 2. Sistem onayı: yeni satış değil, eski paket zaten onaylanmıştı
        await tx.paketOnaylari.create({
          data: {
            HastaId: hastaId,
            PaketId: paket.Id,
            OnaylananSeansSayisi: hak.SeansSayisi,
            OnaylananUcret: kurustanDecimal(0),
            Onaylandi: true,
            OnayTarihi: simdi,
          },
        });

        // 3. Eski haktan yeni sürece aktarım hareketi
        await tx.seansHakHareketleri.create({
          data: {
            HastaId: hastaId,
            KaynakSurecId: hak.KaynakSurecId,
            KaynakSurecTedaviTuruId: hak.KaynakSurecTedaviTuruId,
            KaynakPaketId: hak.KaynakPaketId,
            SeansSayisi: hak.SeansSayisi,
            HareketTuru: "Aktarildi",
            HareketTarihi: simdi,
            HedefSurecId: surec.Id,
            HedefSurecTedaviTuruId: hak.HedefSurecTedaviTuruId,
          },
        });

        toplam += hak.SeansSayisi;
      }

      return toplam;
    }, GUVENLI);

    res.json({ Id: hastaId, aktarilanSeans });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// PAKET ONAY EKRANI: GET /api/paketler/12/onay
// ---------------------------------------------------------
router.get("/:id/onay", async (req, res) => {
  const paketId = idOku(req.params.id);
  if (!paketId) {
    res.status(400).json({ hata: "Geçersiz paket." });
    return;
  }

  const p = await prisma.seansPaketleri.findUnique({
    where: { Id: paketId },
    select: {
      Id: true,
      HastaId: true,
      ToplamSeans: true,
      PaketUcreti: true,
      Hastalar: { select: { AdSoyad: true } },
      SurecTedaviTurleri: { select: { TedaviTurleri: { select: { TedaviAdi: true } } } },
      PaketOnaylari: { where: { Onaylandi: true }, select: { OnayTarihi: true }, take: 1 },
    },
  });
  if (!p) {
    res.status(404).json({ hata: "Paket bulunamadı." });
    return;
  }

  const ucret = kurus(p.PaketUcreti);
  res.json({
    PaketId: p.Id,
    HastaId: p.HastaId,
    AdSoyad: p.Hastalar.AdSoyad,
    TedaviAdi: p.SurecTedaviTurleri?.TedaviTurleri.TedaviAdi ?? null,
    ToplamSeans: p.ToplamSeans,
    PaketUcreti: ucret / 100,
    // Seans başına ücret (kuruşa yuvarlanmış)
    SeansBasiUcret: p.ToplamSeans > 0 ? Math.round(ucret / p.ToplamSeans) / 100 : 0,
    Onaylandi: p.PaketOnaylari.length > 0,
    OnayTarihi: saatMetni(p.PaketOnaylari[0]?.OnayTarihi),
  });
});

// ---------------------------------------------------------
// PAKETİ ONAYLA: POST /api/paketler/12/onay
// Gövde: { OnayKutusu: true }
// Onaylanan seans ve ücret formdan değil, paketin kendisinden alınır (PHP ile aynı)
// ---------------------------------------------------------
router.post("/:id/onay", async (req, res) => {
  const paketId = idOku(req.params.id);
  if (!paketId) {
    res.status(400).json({ hata: "Geçersiz paket." });
    return;
  }
  // Onay kutusu sunucu tarafında da kontrol edilir
  if (req.body?.OnayKutusu !== true) {
    res.status(400).json({ hata: "Paketi onaylamak için onay kutusunu işaretlemelisiniz." });
    return;
  }

  try {
    const sonuc = await prisma.$transaction(async (tx) => {
      const p = await tx.seansPaketleri.findUnique({
        where: { Id: paketId },
        select: {
          HastaId: true,
          ToplamSeans: true,
          PaketUcreti: true,
          HastaSurecleri: { select: { Durum: true } },
        },
      });
      if (!p) throw new IslemHatasi(404, "Paket bulunamadı.");

      // İyileştirme: tamamlanmış sürecin paketi onaylanamaz
      if (p.HastaSurecleri && p.HastaSurecleri.Durum !== "Aktif") {
        throw new IslemHatasi(409, "Tamamlanmış bir sürece ait paket onaylanamaz.");
      }

      // Daha önce onaylandıysa ikinci onay kaydı oluşturulmaz
      const onayVar = await tx.paketOnaylari.count({ where: { PaketId: paketId, Onaylandi: true } });
      if (onayVar > 0) return { HastaId: p.HastaId, zatenOnayliydi: true };

      await tx.paketOnaylari.create({
        data: {
          HastaId: p.HastaId,
          PaketId: paketId,
          OnaylananSeansSayisi: p.ToplamSeans,
          OnaylananUcret: p.PaketUcreti ?? kurustanDecimal(0),
          Onaylandi: true,
          OnayTarihi: turkiyeSimdi(),
        },
      });
      return { HastaId: p.HastaId, zatenOnayliydi: false };
    }, GUVENLI);

    res.json({ Id: paketId, ...sonuc });
  } catch (e) {
    hataGonder(res, e);
  }
});

// Ödeme alınabilecek paket: onaylı ve aktif sürece ait (tedavi dönemi bitmiş olabilir)
async function odemePaketi(db: Tx, paketId: number) {
  return db.seansPaketleri.findFirst({
    where: { Id: paketId, ...ONAYLI, HastaSurecleri: { Durum: "Aktif" } },
    select: {
      Id: true,
      HastaId: true,
      PaketUcreti: true,
      Hastalar: { select: { AdSoyad: true } },
      SurecTedaviTurleri: { select: { TedaviTurleri: { select: { TedaviAdi: true } } } },
    },
  });
}

const ODEME_UYGUN_DEGIL =
  "Paket bulunamadı, onaylanmamış olabilir veya danışanın aktif sürecine ait değildir.";

// ---------------------------------------------------------
// ÖDEME EKRANI: GET /api/paketler/12/odeme
// Paket ücreti, toplam ödenen, kalan borç ve önceki ödemeler
// ---------------------------------------------------------
router.get("/:id/odeme", async (req, res) => {
  const paketId = idOku(req.params.id);
  if (!paketId) {
    res.status(400).json({ hata: "Geçersiz paket." });
    return;
  }

  const p = await odemePaketi(prisma, paketId);
  if (!p) {
    res.status(409).json({ hata: ODEME_UYGUN_DEGIL });
    return;
  }

  const odemeler = await prisma.odemeler.findMany({
    where: { PaketId: paketId, HastaId: p.HastaId },
    orderBy: { OdemeTarihi: "desc" },
    select: { Id: true, Tutar: true, OdemeTuru: true, OdemeTarihi: true },
  });

  const ucret = kurus(p.PaketUcreti);
  const odenen = odemeler.reduce((t, o) => t + kurus(o.Tutar), 0);

  res.json({
    PaketId: p.Id,
    HastaId: p.HastaId,
    AdSoyad: p.Hastalar.AdSoyad,
    TedaviAdi: p.SurecTedaviTurleri?.TedaviTurleri.TedaviAdi ?? null,
    PaketUcreti: ucret / 100,
    ToplamOdenen: odenen / 100,
    KalanBorc: Math.max(ucret - odenen, 0) / 100,
    odemeTurleri: ODEME_TURLERI,
    odemeler: odemeler.map((o) => ({
      Id: o.Id,
      Tutar: kurus(o.Tutar) / 100,
      OdemeTuru: o.OdemeTuru,
      OdemeTarihi: saatMetni(o.OdemeTarihi),
    })),
  });
});

// ---------------------------------------------------------
// ÖDEME AL: POST /api/paketler/12/odeme
// Gövde: { Tutar, OdemeTuru }  → kalan borç kayıt anında yeniden hesaplanır
// ---------------------------------------------------------
router.post("/:id/odeme", async (req, res) => {
  const paketId = idOku(req.params.id);
  if (!paketId) {
    res.status(400).json({ hata: "Geçersiz paket." });
    return;
  }

  const tutarKurus = kurusOku(req.body?.Tutar);
  const odemeTuru = String(req.body?.OdemeTuru ?? "").trim();

  if (tutarKurus === null || tutarKurus <= 0) {
    res.status(400).json({ hata: "Ödeme tutarı sıfırdan büyük olmalıdır (en fazla 2 ondalık basamak)." });
    return;
  }
  if (!ODEME_TURLERI.includes(odemeTuru)) {
    res.status(400).json({ hata: "Geçerli bir ödeme türü seçiniz." });
    return;
  }

  try {
    const kalanKurus = await prisma.$transaction(async (tx) => {
      // Paket hâlâ ödeme almaya uygun mu?
      const p = await odemePaketi(tx, paketId);
      if (!p) throw new IslemHatasi(409, "Paket artık ödeme almaya uygun değil.");

      // Güncel kalan borç (Serializable: aynı anda iki ödeme borcu aşamaz)
      const odemeler = await tx.odemeler.findMany({
        where: { PaketId: paketId, HastaId: p.HastaId },
        select: { Tutar: true },
      });
      const odenen = odemeler.reduce((t, o) => t + kurus(o.Tutar), 0);
      const kalan = Math.max(kurus(p.PaketUcreti) - odenen, 0);

      if (kalan <= 0) throw new IslemHatasi(409, "Bu paketin borcu bulunmuyor.");
      if (tutarKurus > kalan) {
        throw new IslemHatasi(
          400,
          `Ödeme tutarı güncel kalan borçtan fazla olamaz. Güncel kalan borç: ${tlMetni(kalan / 100)} TL`
        );
      }

      await tx.odemeler.create({
        data: {
          HastaId: p.HastaId,
          PaketId: paketId,
          Tutar: kurustanDecimal(tutarKurus),
          OdemeTuru: odemeTuru,
          OdemeTarihi: turkiyeSimdi(), // Türkiye saati
        },
      });

      return kalan - tutarKurus;
    }, GUVENLI);

    res.status(201).json({ Id: paketId, KalanBorc: kalanKurus / 100 });
  } catch (e) {
    hataGonder(res, e);
  }
});

export default router;