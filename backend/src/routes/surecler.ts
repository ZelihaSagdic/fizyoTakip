// Süreç işlemleri: süreç tamamlama, tamamlanan danışanlar, yeni süreç başlatma,
// tedavi dönemini tamamlama / yeniden açma.
// index.ts bu dosyayı "/api/surecler" adresine bağlar.
import { Router, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { idOku } from "../yardimcilar";
import { turkiyeSimdi, saatMetni } from "../saat";

const router = Router();

// İş kuralı hatası: transaction içinden fırlatılır, durum koduyla kullanıcıya döner.
// Transaction içinde hata fırlatılınca yapılan her şey otomatik geri alınır.
class IslemHatasi extends Error {
  durum: number;
  constructor(durum: number, mesaj: string) {
    super(mesaj);
    this.durum = durum;
  }
}

// IslemHatasi ise { hata } olarak gönder, değilse genel 500 yakalayıcıya bırak
function hataGonder(res: Response, e: unknown) {
  if (e instanceof IslemHatasi) {
    res.status(e.durum).json({ hata: e.message });
    return;
  }
  throw e;
}

// Türkçe alfabetik sıralama
const trSirala = (a: string, b: string) => a.localeCompare(b, "tr");

// Para hesabında küsurat hatası olmasın diye kuruşa çeviriyoruz (12,50 TL → 1250)
function kurus(deger: Prisma.Decimal | null) {
  return deger ? Math.round(deger.toNumber() * 100) : 0;
}

// Tutarı Türkçe biçimde yazar (1250,5 → "1.250,50")
function tlMetni(tutar: number) {
  return tutar.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Paketlerin kalan borcu (kuruş): her paket için (ücret - ödenen), sadece pozitifler toplanır (PHP ile aynı)
function borcKurusHesapla(
  paketler: { PaketUcreti: Prisma.Decimal | null; Odemeler: { Tutar: Prisma.Decimal }[] }[]
) {
  let toplam = 0;
  for (const p of paketler) {
    const odenen = p.Odemeler.reduce((t, o) => t + kurus(o.Tutar), 0);
    const kalan = kurus(p.PaketUcreti) - odenen;
    if (kalan > 0) toplam += kalan;
  }
  return toplam;
}

// ---------------------------------------------------------
// SÜREÇ TAMAMLAMA DURUMU
// Hem bilgi ekranı (GET) hem kayıt (POST, transaction içinde) bunu kullanır.
// db: normal prisma veya transaction (tx)
// ---------------------------------------------------------
async function tamamlamaDurumu(db: Prisma.TransactionClient, hastaId: number) {
  const hasta = await db.hastalar.findUnique({
    where: { Id: hastaId },
    select: { Id: true, AdSoyad: true, HastaDurumu: true },
  });
  if (!hasta) throw new IslemHatasi(404, "Danışan bulunamadı.");
  if (hasta.HastaDurumu !== "Aktif") {
    throw new IslemHatasi(409, "Sadece aktif danışanların süreci tamamlanabilir.");
  }

  // Açık genel süreç var mı?
  const surec = await db.hastaSurecleri.findFirst({
    where: { HastaId: hastaId, Durum: "Aktif" },
    orderBy: { Id: "desc" },
    select: { Id: true },
  });
  if (!surec) {
    throw new IslemHatasi(409, "Bu danışanın tamamlanabilecek aktif bir süreci bulunamadı.");
  }

  // 1. Devam eden (bitmemiş) tedaviler. Varsa süreç kapanamaz.
  const devamEdenler = await db.surecTedaviTurleri.findMany({
    where: { SurecId: surec.Id, Aktif: true, BitisTarihi: null },
    select: { TedaviTurleri: { select: { TedaviAdi: true } } },
  });
  const devamEdenTedaviler = [
    ...new Set(devamEdenler.map((d) => d.TedaviTurleri.TedaviAdi)),
  ].sort(trSirala);

  // 2. Bu süreçteki ONAYLANMIŞ paketler (aynı pakete birden fazla onay olsa da paket bir kez gelir)
  const paketler = await db.seansPaketleri.findMany({
    where: {
      HastaId: hastaId,
      SurecId: surec.Id,
      PaketOnaylari: { some: { Onaylandi: true } },
    },
    orderBy: { Id: "asc" },
    select: {
      Id: true,
      SurecTedaviTuruId: true,
      ToplamSeans: true,
      KullanilanSeans: true,
      PaketUcreti: true,
      Odemeler: { select: { Tutar: true } },
      SurecTedaviTurleri: { select: { TedaviTurleri: { select: { TedaviAdi: true } } } },
    },
  });

  const borcKurus = borcKurusHesapla(paketler);

  // 3. Kullanılmamış seansı olan paketler (tedavi dönemine bağlı olanlar, PHP'deki INNER JOIN)
  const kalanPaketler = paketler
    .filter((p) => p.SurecTedaviTuruId !== null && p.SurecTedaviTurleri && p.ToplamSeans > p.KullanilanSeans)
    .map((p) => ({
      PaketId: p.Id,
      SurecTedaviTuruId: p.SurecTedaviTuruId as number,
      TedaviAdi: p.SurecTedaviTurleri!.TedaviTurleri.TedaviAdi,
      KalanSeans: p.ToplamSeans - p.KullanilanSeans,
    }))
    .sort((a, b) => trSirala(a.TedaviAdi, b.TedaviAdi) || a.PaketId - b.PaketId);

  const toplamKalanSeans = kalanPaketler.reduce((t, p) => t + p.KalanSeans, 0);

  return {
    hasta: { Id: hasta.Id, AdSoyad: hasta.AdSoyad },
    surecId: surec.Id,
    devamEdenTedaviler,
    kalanBorc: borcKurus / 100,
    kalanPaketler,
    toplamKalanSeans,
  };
}

// ---------------------------------------------------------
// TAMAMLANAN DANIŞANLAR: GET /api/surecler/tamamlanan
// ---------------------------------------------------------
router.get("/tamamlanan", async (req, res) => {
  const hastalar = await prisma.hastalar.findMany({
    where: { HastaDurumu: "Tamamlandi" },
    orderBy: { AdSoyad: "asc" },
    select: {
      Id: true,
      AdSoyad: true,
      Telefon: true,
      // En son tamamlanan süreç (PHP: önce tamamlanma tarihi, sonra Id)
      HastaSurecleri: {
        where: { Durum: "Tamamlandi" },
        orderBy: [{ TamamlanmaTarihi: "desc" }, { Id: "desc" }],
        take: 1,
        select: {
          TamamlanmaTarihi: true,
          Fizyoterapistler: { select: { AdSoyad: true } },
          SurecTedaviTurleri: { select: { TedaviTurleri: { select: { TedaviAdi: true } } } },
        },
      },
    },
  });

  const sonuc = hastalar.map((h) => {
    const sonSurec = h.HastaSurecleri[0];
    const tedaviler = new Set<string>();
    for (const st of sonSurec?.SurecTedaviTurleri ?? []) {
      tedaviler.add(st.TedaviTurleri.TedaviAdi);
    }
    return {
      Id: h.Id,
      AdSoyad: h.AdSoyad,
      Telefon: h.Telefon,
      FizyoterapistAdi: sonSurec?.Fizyoterapistler?.AdSoyad ?? null,
      TamamlanmaTarihi: saatMetni(sonSurec?.TamamlanmaTarihi), // "YYYY-MM-DDTHH:mm"
      Tedaviler: [...tedaviler].sort(trSirala),
    };
  });

  res.json(sonuc);
});

// ---------------------------------------------------------
// TEDAVİ DÖNEMİNİ TAMAMLA: POST /api/surecler/tedavi/12/tamamla
// 12 = SurecTedaviTurleri.Id (tedavi dönemi). Kayıt silinmez, Aktif=0 ve BitisTarihi yazılır.
// ---------------------------------------------------------
router.post("/tedavi/:id/tamamla", async (req, res) => {
  const donemId = idOku(req.params.id);
  if (!donemId) {
    res.status(400).json({ hata: "Geçersiz tedavi kaydı." });
    return;
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Sadece aktif, bitmemiş ve aktif bir sürece ait tedavi tamamlanabilir
      const donem = await tx.surecTedaviTurleri.findFirst({
        where: { Id: donemId, Aktif: true, BitisTarihi: null, HastaSurecleri: { Durum: "Aktif" } },
        select: { Id: true, SurecId: true, HastaSurecleri: { select: { HastaId: true } } },
      });
      if (!donem) {
        throw new IslemHatasi(409, "Tamamlanabilecek aktif bir tedavi bulunamadı.");
      }

      // Sadece BU tedavi dönemine ait onaylı paketlerin borcu (başka tedavinin borcu engellemez)
      const paketler = await tx.seansPaketleri.findMany({
        where: {
          HastaId: donem.HastaSurecleri.HastaId,
          SurecId: donem.SurecId,
          SurecTedaviTuruId: donem.Id,
          PaketOnaylari: { some: { Onaylandi: true } },
        },
        select: { PaketUcreti: true, Odemeler: { select: { Tutar: true } } },
      });
      const borcKurus = borcKurusHesapla(paketler);
      if (borcKurus > 0) {
        throw new IslemHatasi(
          409,
          `Bu tedaviye ait ödenmemiş borç var: ${tlMetni(borcKurus / 100)} TL. ` +
            `Tedaviyi tamamlamak için önce bu tedaviye ait paket borcunun kapatılması gerekiyor.`
        );
      }

      const sonuc = await tx.surecTedaviTurleri.updateMany({
        where: { Id: donemId, Aktif: true, BitisTarihi: null },
        data: { Aktif: false, BitisTarihi: turkiyeSimdi() },
      });
      if (sonuc.count !== 1) {
        throw new IslemHatasi(409, "Tedavi kaydı güncellenemedi.");
      }
    });

    res.json({ Id: donemId });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// TEDAVİ DÖNEMİNİ YENİDEN AÇ: POST /api/surecler/tedavi/12/yeniden-ac
// Başlangıç tarihi değişmez, bitiş tarihi temizlenir (PHP ile aynı).
// ---------------------------------------------------------
router.post("/tedavi/:id/yeniden-ac", async (req, res) => {
  const donemId = idOku(req.params.id);
  if (!donemId) {
    res.status(400).json({ hata: "Geçersiz tedavi kaydı." });
    return;
  }

  try {
    await prisma.$transaction(async (tx) => {
      const donem = await tx.surecTedaviTurleri.findUnique({
        where: { Id: donemId },
        select: { Id: true, SurecId: true, TedaviTuruId: true, Aktif: true, HastaSurecleri: { select: { Durum: true } } },
      });
      if (!donem) throw new IslemHatasi(404, "Tedavi kaydı bulunamadı.");

      // Tamamen kapatılmış eski sürecin tedavisi yeniden açılmaz
      if (donem.HastaSurecleri.Durum !== "Aktif") {
        throw new IslemHatasi(409, "Tamamlanmış bir sürecin tedavisi yeniden açılamaz.");
      }
      if (donem.Aktif) throw new IslemHatasi(409, "Bu tedavi zaten devam ediyor.");

      // Aynı süreçte aynı tedavi türünden iki aktif kayıt olmasın
      const ayniTurAktif = await tx.surecTedaviTurleri.count({
        where: { SurecId: donem.SurecId, TedaviTuruId: donem.TedaviTuruId, Aktif: true, Id: { not: donemId } },
      });
      if (ayniTurAktif > 0) {
        throw new IslemHatasi(409, "Bu tedavi türü bu süreçte zaten devam ediyor.");
      }

      const sonuc = await tx.surecTedaviTurleri.updateMany({
        where: { Id: donemId, Aktif: false },
        data: { Aktif: true, BitisTarihi: null },
      });
      if (sonuc.count !== 1) throw new IslemHatasi(409, "Tedavi yeniden açılamadı.");
    });

    res.json({ Id: donemId });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// AKTİF SÜREÇTEKİ TEDAVİ DÖNEMLERİ: GET /api/surecler/5/tedaviler
// Tamamlananlar da gelir ki gerekirse yeniden açılabilsin.
// ---------------------------------------------------------
router.get("/:hastaId/tedaviler", async (req, res) => {
  const hastaId = idOku(req.params.hastaId);
  if (!hastaId) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const surec = await prisma.hastaSurecleri.findFirst({
    where: { HastaId: hastaId, Durum: "Aktif" },
    orderBy: { Id: "desc" },
    select: { Id: true },
  });
  if (!surec) {
    res.json([]);
    return;
  }

  const donemler = await prisma.surecTedaviTurleri.findMany({
    where: { SurecId: surec.Id },
    orderBy: { Id: "asc" },
    select: {
      Id: true,
      TedaviTuruId: true,
      Aktif: true,
      BaslangicTarihi: true,
      BitisTarihi: true,
      TedaviTurleri: { select: { TedaviAdi: true } },
    },
  });

  const sonuc = donemler.map((d) => ({
    Id: d.Id,
    TedaviAdi: d.TedaviTurleri.TedaviAdi,
    Aktif: d.Aktif,
    DevamEdiyor: d.Aktif && d.BitisTarihi === null,
    // Pasifse ve aynı türden başka aktif kayıt yoksa yeniden açılabilir
    YenidenAcilabilir:
      !d.Aktif &&
      !donemler.some((x) => x.Id !== d.Id && x.Aktif && x.TedaviTuruId === d.TedaviTuruId),
    BaslangicTarihi: saatMetni(d.BaslangicTarihi),
    BitisTarihi: saatMetni(d.BitisTarihi),
  }));

  res.json(sonuc);
});

// ---------------------------------------------------------
// TAMAMLAMA ÖNCESİ BİLGİ: GET /api/surecler/5/tamamlama-bilgisi
// Ekran bu bilgiye göre uyarı, kalan seans kararı ya da onay gösterir.
// ---------------------------------------------------------
router.get("/:hastaId/tamamlama-bilgisi", async (req, res) => {
  const hastaId = idOku(req.params.hastaId);
  if (!hastaId) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  try {
    res.json(await tamamlamaDurumu(prisma, hastaId));
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// SÜRECİ TAMAMLA: POST /api/surecler/5/tamamla
// Gövde: { seansKarari: "koru" | "iptal" } (sadece kalan seans varsa)
// ---------------------------------------------------------
router.post("/:hastaId/tamamla", async (req, res) => {
  const hastaId = idOku(req.params.hastaId);
  if (!hastaId) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const seansKarari = String(req.body?.seansKarari ?? "").trim();

  try {
    // İyileştirme: PHP'de kontroller transaction dışındaydı.
    // Burada kontroller de kayıtlar da aynı transaction içinde.
    await prisma.$transaction(async (tx) => {
      const d = await tamamlamaDurumu(tx, hastaId);

      if (d.devamEdenTedaviler.length > 0) {
        throw new IslemHatasi(
          409,
          `Danışanın devam eden tedavileri var: ${d.devamEdenTedaviler.join(", ")}. ` +
            `Önce bu tedavileri "Tedaviyi Tamamla" işlemiyle kapatın.`
        );
      }

      if (d.kalanBorc > 0) {
        throw new IslemHatasi(
          409,
          `Danışanın bu sürece ait ödenmemiş borcu var: ${tlMetni(d.kalanBorc)} TL. ` +
            `Süreci tamamlamadan önce kalan ödemeleri tamamlayın.`
        );
      }

      if (d.toplamKalanSeans > 0 && seansKarari !== "koru" && seansKarari !== "iptal") {
        throw new IslemHatasi(400, "Kalan seanslar için geçerli bir karar seçilmedi.");
      }
      if (d.toplamKalanSeans <= 0 && seansKarari !== "") {
        throw new IslemHatasi(400, "Bu süreçte karar verilecek kullanılmamış seans bulunmuyor.");
      }

      const simdi = turkiyeSimdi();

      // Kalan seans kararı: paketler silinmez, her paketin kalan hakkı kayıt altına alınır
      if (d.toplamKalanSeans > 0) {
        const hareketTuru = seansKarari === "koru" ? "Korundu" : "IptalEdildi";

        for (const paket of d.kalanPaketler) {
          // Aynı paket için daha önce karar kaydedilmiş mi?
          const mevcut = await tx.seansHakHareketleri.count({
            where: {
              HastaId: hastaId,
              KaynakSurecId: d.surecId,
              KaynakPaketId: paket.PaketId,
              HareketTuru: { in: ["Korundu", "IptalEdildi"] },
            },
          });
          if (mevcut > 0) {
            throw new IslemHatasi(409, "Bu paketin kalan seans kararı daha önce kaydedilmiş.");
          }

          await tx.seansHakHareketleri.create({
            data: {
              HastaId: hastaId,
              KaynakSurecId: d.surecId,
              KaynakSurecTedaviTuruId: paket.SurecTedaviTuruId,
              KaynakPaketId: paket.PaketId,
              SeansSayisi: paket.KalanSeans,
              HareketTuru: hareketTuru,
              HareketTarihi: simdi, // Türkiye saati
            },
          });
        }
      }

      // Genel süreci tamamla
      const surecSonuc = await tx.hastaSurecleri.updateMany({
        where: { Id: d.surecId, HastaId: hastaId, Durum: "Aktif" },
        data: { Durum: "Tamamlandi", TamamlanmaTarihi: simdi },
      });
      if (surecSonuc.count !== 1) {
        throw new IslemHatasi(409, "Aktif süreç tamamlanamadı. İşlem iptal edildi.");
      }

      // Danışanı Tamamlanan Danışanlar bölümüne taşı
      const hastaSonuc = await tx.hastalar.updateMany({
        where: { Id: hastaId, Aktif: true },
        data: { Aktif: false, HastaDurumu: "Tamamlandi" },
      });
      if (hastaSonuc.count !== 1) {
        throw new IslemHatasi(409, "Danışan tamamlandı durumuna geçirilemedi. İşlem iptal edildi.");
      }
    });

    res.json({ Id: hastaId });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// YENİ SÜREÇ FORMU İÇİN BİLGİLER: GET /api/surecler/5/yeni-surec
// ---------------------------------------------------------
router.get("/:hastaId/yeni-surec", async (req, res) => {
  const hastaId = idOku(req.params.hastaId);
  if (!hastaId) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  // Sadece süreci tamamlanmış danışan için yeni süreç açılabilir
  const hasta = await prisma.hastalar.findFirst({
    where: { Id: hastaId, HastaDurumu: "Tamamlandi" },
    select: { Id: true, AdSoyad: true, Telefon: true },
  });
  if (!hasta) {
    res.status(404).json({ hata: "Danışan bulunamadı veya süreci tamamlanmış durumda değil." });
    return;
  }

  const fizyoterapistler = await prisma.fizyoterapistler.findMany({
    where: { Aktif: true },
    orderBy: { AdSoyad: "asc" },
    select: { Id: true, AdSoyad: true },
  });

  const tedaviTurleri = await prisma.tedaviTurleri.findMany({
    where: { Aktif: true },
    orderBy: { TedaviAdi: "asc" },
    select: { Id: true, TedaviAdi: true },
  });

  res.json({ hasta, fizyoterapistler, tedaviTurleri });
});

// ---------------------------------------------------------
// YENİ SÜRECİ BAŞLAT: POST /api/surecler/5/yeni-surec
// Gövde: { FizyoterapistId, TedaviTuruIdleri: [..] }
// ---------------------------------------------------------
router.post("/:hastaId/yeni-surec", async (req, res) => {
  const hastaId = idOku(req.params.hastaId);
  if (!hastaId) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const b = req.body ?? {};
  const fizyoterapistId = Number(b.FizyoterapistId);

  // Seçilen tedaviler: sayıya çevir, geçersizleri at, tekrarları kaldır
  const tedaviIdleri: number[] = Array.isArray(b.TedaviTuruIdleri)
    ? [...new Set<number>(b.TedaviTuruIdleri.map(Number))].filter(
        (id) => Number.isInteger(id) && id > 0
      )
    : [];

  if (!Number.isInteger(fizyoterapistId) || fizyoterapistId <= 0) {
    res.status(400).json({ hata: "Lütfen bir fizyoterapist seçin." });
    return;
  }
  if (tedaviIdleri.length === 0) {
    res.status(400).json({ hata: "Lütfen en az bir tedavi türü seçin." });
    return;
  }

  try {
    const sonuc = await prisma.$transaction(async (tx) => {
      // Fizyoterapist aktif mi?
      const fizyo = await tx.fizyoterapistler.count({ where: { Id: fizyoterapistId, Aktif: true } });
      if (fizyo !== 1) {
        throw new IslemHatasi(400, "Seçilen fizyoterapist aktif değil veya bulunamadı.");
      }

      // Tedavilerin hepsi aktif mi?
      const tedaviSayisi = await tx.tedaviTurleri.count({
        where: { Id: { in: tedaviIdleri }, Aktif: true },
      });
      if (tedaviSayisi !== tedaviIdleri.length) {
        throw new IslemHatasi(400, "Seçilen tedavilerden biri aktif değil veya bulunamadı.");
      }

      const ilkTedaviId = tedaviIdleri[0]; // uyumluluk için (PHP ile aynı)
      const simdi = turkiyeSimdi();

      // 1. Danışanı tekrar aktif yap (sadece Tamamlandi durumundaysa)
      const hastaSonuc = await tx.hastalar.updateMany({
        where: { Id: hastaId, HastaDurumu: "Tamamlandi" },
        data: {
          Aktif: true,
          HastaDurumu: "Aktif",
          FizyoterapistId: fizyoterapistId,
          TedaviTuruId: ilkTedaviId,
        },
      });
      if (hastaSonuc.count !== 1) {
        throw new IslemHatasi(409, "Danışan aktif hale getirilemedi. Danışan zaten aktif olabilir.");
      }

      // 2. Yeni genel süreç
      const surec = await tx.hastaSurecleri.create({
        data: {
          HastaId: hastaId,
          TedaviTuruId: ilkTedaviId,
          FizyoterapistId: fizyoterapistId,
          BaslangicTarihi: simdi,
          Durum: "Aktif",
        },
      });

      // 3. Her seçilen tedavi için yeni tedavi dönemi
      await tx.surecTedaviTurleri.createMany({
        data: tedaviIdleri.map((tedaviId) => ({
          SurecId: surec.Id,
          TedaviTuruId: tedaviId,
          Aktif: true,
          EklenmeTarihi: simdi,
          BaslangicTarihi: simdi,
        })),
      });

      // 4. Seçilen tedavilerle eşleşen, korunmuş ve henüz aktarılmamış seans hakları
      const aktarilanlar = await tx.seansHakHareketleri.findMany({
        where: { HastaId: hastaId, HareketTuru: "Aktarildi" },
        select: { KaynakPaketId: true },
      });
      const aktarilanPaketIdleri = aktarilanlar.map((a) => a.KaynakPaketId);

      const korunmuslar = await tx.seansHakHareketleri.findMany({
        where: {
          HastaId: hastaId,
          HareketTuru: "Korundu",
          ...(aktarilanPaketIdleri.length > 0
            ? { KaynakPaketId: { notIn: aktarilanPaketIdleri } }
            : {}),
          SurecTedaviTurleri_SeansHakHareketleri_KaynakSurecTedaviTuruIdToSurecTedaviTurleri: {
            TedaviTuruId: { in: tedaviIdleri },
          },
        },
        select: { SeansSayisi: true },
      });

      return {
        surecId: surec.Id,
        korunmusHakSayisi: korunmuslar.length,
        korunmusSeansSayisi: korunmuslar.reduce((t, k) => t + k.SeansSayisi, 0),
      };
    });

    res.status(201).json({ Id: hastaId, ...sonuc });
  } catch (e) {
    hataGonder(res, e);
  }
});

export default router;