// Randevu endpoint'leri: liste, ekleme, düzenleme, durum, hasta onayı, saat takası.
// index.ts bu dosyayı "/api/randevular" adresine bağlar.
import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { idOku } from "../yardimcilar";
import { turkiyeSimdi, saatMetni, saatOku } from "../saat";
import { IslemHatasi, hataGonder } from "../islem";
import {
  MESAJ_TURU,
  mesajlariPlanla,
  bekleyenMesajlariIptalEt,
  iptalBildirimiPlanla,
  kuyruguYenile,
} from "../whatsappKuyruk";

const router = Router();

type Tx = Prisma.TransactionClient;

// İzin verilen değerler (PHP ile birebir aynı yazım)
const DURUMLAR = ["Bekliyor", "Geldi", "Gelmedi", "İptal Etti", "Ertelendi"];
const ONAYLAR = ["Bekleniyor", "Geleceğim", "Gelemeyeceğim"];
const IPTAL = "İptal Etti";

const VARSAYILAN_SURE = 60; // yeni randevuların süresi (dakika)
const DAKIKA_MS = 60 * 1000;
const BIR_GUN_MS = 24 * 60 * DAKIKA_MS;

// Serializable: çakışma kontrolü ile kayıt arasına başka bir işlem giremez
const GUVENLI = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

// Kontrol dışında tutulacak randevular (düzenlenen / takas edilen randevunun kendisi)
function haric(idler: number[]) {
  return idler.length > 0 ? { Id: { notIn: idler } } : {};
}

// "10:00–11:00" biçiminde saat aralığı (hata mesajları için)
function aralikMetni(baslangic: Date, sureDakika: number) {
  const bitis = new Date(baslangic.getTime() + sureDakika * DAKIKA_MS);
  return `${saatMetni(baslangic)!.slice(11, 16)}–${saatMetni(bitis)!.slice(11, 16)}`;
}

// İki zaman aralığı çakışıyor mu? Bitiş anı dahil değil: 10:00–11:00 ile 11:00–12:00 çakışmaz
function araliklarCakisir(bas1: Date, sure1: number, bas2: Date, sure2: number) {
  const bit1 = bas1.getTime() + sure1 * DAKIKA_MS;
  const bit2 = bas2.getTime() + sure2 * DAKIKA_MS;
  return bas1.getTime() < bit2 && bas2.getTime() < bit1;
}

// ---------------------------------------------------------
// SÜREYE GÖRE ÇAKIŞMA KONTROLÜ
// Çakışan (iptal edilmemiş) ilk randevuyu döndürür, yoksa null.
// alan: { FizyoterapistId } veya { TedaviTuruId }
// ---------------------------------------------------------
async function cakisanRandevu(
  tx: Tx,
  baslangic: Date,
  sureDakika: number,
  alan: { FizyoterapistId: number } | { TedaviTuruId: number },
  haricIdler: number[]
) {
  const bitis = new Date(baslangic.getTime() + sureDakika * DAKIKA_MS);

  // Adaylar: yeni randevu bitmeden başlayan ve en fazla 1 gün önce başlamış olanlar
  const adaylar = await tx.randevular.findMany({
    where: {
      ...alan,
      Durum: { not: IPTAL },
      ...haric(haricIdler),
      RandevuTarihi: { gt: new Date(baslangic.getTime() - BIR_GUN_MS), lt: bitis },
    },
    orderBy: { RandevuTarihi: "asc" },
    select: { RandevuTarihi: true, SureDakika: true },
  });

  return (
    adaylar.find((r) => araliklarCakisir(r.RandevuTarihi, r.SureDakika, baslangic, sureDakika)) ?? null
  );
}

// Fizyoterapist bu aralıkta dolu mu? Doluysa hata fırlatır.
async function fizyoterapistKontrol(
  tx: Tx,
  baslangic: Date,
  sureDakika: number,
  fizyoterapistId: number | null,
  haricIdler: number[],
  mesajBasi: string
) {
  // PHP'de NULL ile karşılaştırma hiç eşleşmez; aynı davranış
  if (!fizyoterapistId) return;
  const c = await cakisanRandevu(tx, baslangic, sureDakika, { FizyoterapistId: fizyoterapistId }, haricIdler);
  if (c) {
    throw new IslemHatasi(
      409,
      `${mesajBasi} (mevcut randevu: ${aralikMetni(c.RandevuTarihi, c.SureDakika)})`
    );
  }
}

// Aynı tedavi türü bu aralıkta dolu mu? (ör. ikinci Pilates) Doluysa hata fırlatır.
async function tedaviAlaniKontrol(
  tx: Tx,
  baslangic: Date,
  sureDakika: number,
  tedaviTuruId: number | null,
  haricIdler: number[],
  mesajBasi: string
) {
  if (!tedaviTuruId) return;
  const c = await cakisanRandevu(tx, baslangic, sureDakika, { TedaviTuruId: tedaviTuruId }, haricIdler);
  if (c) {
    throw new IslemHatasi(
      409,
      `${mesajBasi} (mevcut randevu: ${aralikMetni(c.RandevuTarihi, c.SureDakika)})`
    );
  }
}

// Tarihin gün aralığı: o günün 00:00'ı ile ertesi günün 00:00'ı
function gunAraligi(tarih: Date) {
  const baslangic = new Date(saatMetni(tarih)!.slice(0, 10) + "T00:00:00Z");
  return { gte: baslangic, lt: new Date(baslangic.getTime() + BIR_GUN_MS) };
}

// ---------------------------------------------------------
// KULLANILABİLİR PAKET: danışanın bu tedavi dönemi için aktif, onaylı ve
// kalan seansı olan paketi var mı? (Seans düşmedeki paket arama kuralıyla aynı)
// Randevu oluşturmak paketten seans DÜŞMEZ; seans sadece "Geldi" yapılınca düşer.
// ---------------------------------------------------------
async function kullanilabilirPaketVar(
  tx: Tx,
  hastaId: number,
  surecId: number,
  surecTedaviTuruId: number
) {
  const paketler = await tx.seansPaketleri.findMany({
    where: {
      HastaId: hastaId,
      SurecId: surecId,
      SurecTedaviTuruId: surecTedaviTuruId,
      Aktif: true,
      PaketOnaylari: { some: { Onaylandi: true } },
    },
    select: { ToplamSeans: true, KullanilanSeans: true },
  });
  return paketler.some((p) => p.KullanilanSeans < p.ToplamSeans);
}

// ---------------------------------------------------------
// SEANS DÜŞME / İADE (randevu_durum.php ile aynı kurallar)
// Seans kullanılır: Durum "Geldi" ya da (Durum "Gelmedi" ve hasta "Geleceğim" demiş)
// ---------------------------------------------------------
async function seansAyarla(
  tx: Tx,
  r: {
    Id: number;
    HastaId: number;
    SurecId: number | null;
    SurecTedaviTuruId: number | null;
    SeansDusuldu: boolean;
    KullanilanPaketId: number | null;
  },
  durum: string,
  onay: string | null
) {
  const seansKullanilacak = durum === "Geldi" || (durum === "Gelmedi" && onay === "Geleceğim");

  // 1. Seans kullanılacak ama henüz düşülmemiş: doğru tedavinin paketinden düş
  if (seansKullanilacak && !r.SeansDusuldu) {
    // Eski randevularda tedavi dönemi boş olabilir; yanlış paketten düşmek yerine durduruyoruz
    if (!r.SurecTedaviTuruId || !r.SurecId) {
      throw new IslemHatasi(409, "Bu randevu bir tedavi dönemine bağlı değil. Seans düşürülemedi.");
    }

    // Aynı süreç + aynı tedavi dönemi, aktif, onaylı, bitmemiş paketler; en eskisi önce (FIFO)
    const paketler = await tx.seansPaketleri.findMany({
      where: {
        HastaId: r.HastaId,
        SurecId: r.SurecId,
        SurecTedaviTuruId: r.SurecTedaviTuruId,
        Aktif: true,
        PaketOnaylari: { some: { Onaylandi: true } },
      },
      orderBy: { Id: "asc" },
      select: { Id: true, ToplamSeans: true, KullanilanSeans: true },
    });
    const paket = paketler.find((p) => p.KullanilanSeans < p.ToplamSeans);
    if (!paket) {
      throw new IslemHatasi(409, "Bu tedavi için kullanılabilir ve onaylanmış seans paketi bulunamadı.");
    }

    // Aynı anda başka işlem paketi bitirdiyse güncelleme olmaz
    const sonuc = await tx.seansPaketleri.updateMany({
      where: { Id: paket.Id, KullanilanSeans: { lt: paket.ToplamSeans } },
      data: { KullanilanSeans: { increment: 1 } },
    });
    if (sonuc.count !== 1) {
      throw new IslemHatasi(409, "Seans paketi güncellenemedi. Lütfen tekrar deneyin.");
    }

    // Hangi paketten düştüğünü kaydet (iade için)
    await tx.randevular.update({
      where: { Id: r.Id },
      data: { SeansDusuldu: true, KullanilanPaketId: paket.Id },
    });
  }

  // 2. Seans artık kullanılmayacak ama daha önce düşülmüş: aynı pakete iade et
  if (!seansKullanilacak && r.SeansDusuldu && r.KullanilanPaketId) {
    const sonuc = await tx.seansPaketleri.updateMany({
      where: { Id: r.KullanilanPaketId, KullanilanSeans: { gt: 0 } },
      data: { KullanilanSeans: { decrement: 1 } },
    });
    if (sonuc.count !== 1) {
      throw new IslemHatasi(409, "Daha önce kullanılan seans pakete geri verilemedi.");
    }

    await tx.randevular.update({
      where: { Id: r.Id },
      data: { SeansDusuldu: false, KullanilanPaketId: null },
    });
  }
}

// Seans hesabı için gereken randevu alanları
const SEANS_ALANLARI = {
  Id: true,
  HastaId: true,
  SurecId: true,
  SurecTedaviTuruId: true,
  SeansDusuldu: true,
  KullanilanPaketId: true,
  Durum: true,
  HastaOnayi: true,
} as const;

// ---------------------------------------------------------
// RANDEVU LİSTESİ: GET /api/randevular
// Aktif danışanların tüm randevuları, tarihe göre (PHP ile aynı)
// ---------------------------------------------------------
router.get("/", async (req, res) => {
  const randevular = await prisma.randevular.findMany({
    where: { Hastalar: { Aktif: true } },
    orderBy: { RandevuTarihi: "asc" },
    select: {
      Id: true,
      HastaId: true,
      RandevuTarihi: true,
      SureDakika: true,
      FizyoterapistId: true,
      Durum: true,
      HastaOnayi: true,
      SeansDusuldu: true,
      Hastalar: { select: { AdSoyad: true } },
      TedaviTurleri: { select: { TedaviAdi: true } },
      Fizyoterapistler: { select: { AdSoyad: true } },
    },
  });

  res.json(
    randevular.map((r) => ({
      Id: r.Id,
      HastaId: r.HastaId,
      AdSoyad: r.Hastalar.AdSoyad,
      TedaviAdi: r.TedaviTurleri?.TedaviAdi ?? null,
      RandevuTarihi: saatMetni(r.RandevuTarihi), // "YYYY-MM-DDTHH:mm"
      SureDakika: r.SureDakika,
      FizyoterapistId: r.FizyoterapistId,
      FizyoterapistAdi: r.Fizyoterapistler?.AdSoyad ?? null,
      Durum: r.Durum,
      HastaOnayi: r.HastaOnayi, // null = henüz cevap vermedi (Bekleniyor)
      SeansDusuldu: r.SeansDusuldu,
    }))
  );
});

// ---------------------------------------------------------
// RANDEVU FORMU BİLGİLERİ: GET /api/randevular/yeni-form?hasta=8
// Not: "/:id" adresinden ÖNCE tanımlanmalı
// ---------------------------------------------------------
router.get("/yeni-form", async (req, res) => {
  const hastaId = idOku(String(req.query.hasta ?? ""));
  if (!hastaId) {
    res.status(400).json({ hata: "Geçersiz danışan." });
    return;
  }

  const hasta = await prisma.hastalar.findUnique({
    where: { Id: hastaId },
    select: { Id: true, AdSoyad: true, FizyoterapistId: true },
  });
  if (!hasta) {
    res.status(404).json({ hata: "Danışan bulunamadı." });
    return;
  }

  const surec = await prisma.hastaSurecleri.findFirst({
    where: { HastaId: hastaId, Durum: "Aktif" },
    orderBy: { Id: "desc" },
    select: { Id: true },
  });
  if (!surec) {
    res.status(409).json({ hata: "Bu danışanın aktif bir süreci bulunamadı." });
    return;
  }

  // Aktif süreçteki devam eden tedavi dönemleri (ör. Manuel Terapi + Pilates)
  const donemler = await prisma.surecTedaviTurleri.findMany({
    where: { SurecId: surec.Id, Aktif: true, BitisTarihi: null },
    select: { Id: true, TedaviTurleri: { select: { TedaviAdi: true } } },
  });
  if (donemler.length === 0) {
    res.status(409).json({
      hata: "Bu danışanın aktif sürecinde randevu oluşturulabilecek bir tedavi bulunamadı.",
    });
    return;
  }

  const fizyoterapistler = await prisma.fizyoterapistler.findMany({
    where: { Aktif: true },
    orderBy: { AdSoyad: "asc" },
    select: { Id: true, AdSoyad: true },
  });

  res.json({
    hasta,
    sureDakika: VARSAYILAN_SURE,
    tedaviler: donemler
      .map((d) => ({ SurecTedaviTuruId: d.Id, TedaviAdi: d.TedaviTurleri.TedaviAdi }))
      .sort((a, b) => a.TedaviAdi.localeCompare(b.TedaviAdi, "tr")),
    fizyoterapistler,
  });
});

// ---------------------------------------------------------
// YENİ RANDEVU: POST /api/randevular
// Gövde: { HastaId, SurecTedaviTuruId, RandevuTarihi: "YYYY-MM-DDTHH:mm", FizyoterapistId }
// ---------------------------------------------------------
router.post("/", async (req, res) => {
  const b = req.body ?? {};
  const hastaId = Number(b.HastaId);
  const surecTedaviTuruId = Number(b.SurecTedaviTuruId);
  const fizyoterapistId = Number(b.FizyoterapistId);
  const tarih = saatOku(String(b.RandevuTarihi ?? ""));

  if (!Number.isInteger(hastaId) || hastaId <= 0) {
    res.status(400).json({ hata: "Geçersiz danışan." });
    return;
  }
  if (!tarih) {
    res.status(400).json({ hata: "Randevu tarihi veya saati geçerli değil. Lütfen tarih ve saati yeniden seçin." });
    return;
  }
  if (!Number.isInteger(surecTedaviTuruId) || surecTedaviTuruId <= 0) {
    res.status(400).json({ hata: "Lütfen bir tedavi seçin." });
    return;
  }
  if (!Number.isInteger(fizyoterapistId) || fizyoterapistId <= 0) {
    res.status(400).json({ hata: "Lütfen bir fizyoterapist seçin." });
    return;
  }

  try {
    const randevuId = await prisma.$transaction(async (tx) => {
      const hasta = await tx.hastalar.findUnique({
        where: { Id: hastaId },
        select: { Id: true },
      });
      if (!hasta) throw new IslemHatasi(404, "Danışan bulunamadı.");

      const surec = await tx.hastaSurecleri.findFirst({
        where: { HastaId: hastaId, Durum: "Aktif" },
        orderBy: { Id: "desc" },
        select: { Id: true },
      });
      if (!surec) throw new IslemHatasi(409, "Bu danışanın aktif bir süreci bulunamadı.");

      // Fizyoterapist aktif mi?
      const fizyo = await tx.fizyoterapistler.count({ where: { Id: fizyoterapistId, Aktif: true } });
      if (fizyo !== 1) {
        throw new IslemHatasi(
          400,
          "Seçilen fizyoterapist artık aktif değil veya geçerli bir fizyoterapist seçilmedi."
        );
      }

      // Tedavi dönemi bu danışanın aktif sürecine ait ve devam ediyor mu?
      const donem = await tx.surecTedaviTurleri.findFirst({
        where: { Id: surecTedaviTuruId, SurecId: surec.Id, Aktif: true, BitisTarihi: null },
        select: { TedaviTuruId: true, TedaviTurleri: { select: { TedaviAdi: true } } },
      });
      if (!donem) {
        throw new IslemHatasi(
          400,
          "Seçilen tedavi artık aktif değil veya bu danışanın mevcut sürecine ait değil."
        );
      }

      // Bu tedavi için onaylı ve kalan seansı olan paket şart (yoksa geldiğinde seans düşülemez)
      if (!(await kullanilabilirPaketVar(tx, hastaId, surec.Id, surecTedaviTuruId))) {
        throw new IslemHatasi(
          409,
          "Bu tedavi için onaylanmış ve kalan seansı olan bir paket bulunmadığından randevu oluşturulamaz. Önce seans paketi tanımlayıp onaylatın."
        );
      }

      // Süreye göre çakışma kontrolleri
      await fizyoterapistKontrol(
        tx, tarih, VARSAYILAN_SURE, fizyoterapistId, [],
        "Seçtiğiniz fizyoterapistin bu saat aralığında başka bir randevusu bulunmaktadır."
      );
      await tedaviAlaniKontrol(
        tx, tarih, VARSAYILAN_SURE, donem.TedaviTuruId, [],
        `Seçilen saat aralığında '${donem.TedaviTurleri.TedaviAdi}' için başka bir randevu bulunmaktadır.`
      );

      const simdi = turkiyeSimdi();

      // TedaviTuruId formdan değil, doğrulanmış tedavi döneminden alınır (PHP ile aynı)
      const randevu = await tx.randevular.create({
        data: {
          HastaId: hastaId,
          SurecId: surec.Id,
          SurecTedaviTuruId: surecTedaviTuruId,
          RandevuTarihi: tarih,
          SureDakika: VARSAYILAN_SURE,
          FizyoterapistId: fizyoterapistId,
          TedaviTuruId: donem.TedaviTuruId,
          Durum: "Bekliyor",
          OlusturmaTarihi: simdi, // Türkiye saati
        },
      });

      // WhatsApp kuyruğu: "yeni randevu" bilgisi + hatırlatma (kurallar whatsappKuyruk.ts'te)
      await mesajlariPlanla(tx, randevu.Id, simdi, MESAJ_TURU.YENI);

      return randevu.Id;
    }, GUVENLI);

    res.status(201).json({ Id: randevuId });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// DÜZENLEME FORMU: GET /api/randevular/5
// ---------------------------------------------------------
router.get("/:id", async (req, res) => {
  const id = idOku(req.params.id);
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const r = await prisma.randevular.findUnique({
    where: { Id: id },
    select: {
      Id: true,
      HastaId: true,
      RandevuTarihi: true,
      SureDakika: true,
      FizyoterapistId: true,
      Durum: true,
      Hastalar: { select: { AdSoyad: true } },
      TedaviTurleri: { select: { TedaviAdi: true } },
    },
  });
  if (!r) {
    res.status(404).json({ hata: "Randevu bulunamadı." });
    return;
  }

  // Aktif fizyoterapistler + randevunun mevcut fizyoterapisti (pasif olsa bile)
  const fizyoterapistler = await prisma.fizyoterapistler.findMany({
    where: { OR: [{ Aktif: true }, ...(r.FizyoterapistId ? [{ Id: r.FizyoterapistId }] : [])] },
    orderBy: [{ Aktif: "desc" }, { AdSoyad: "asc" }],
    select: { Id: true, AdSoyad: true, Aktif: true },
  });

  res.json({
    randevu: {
      Id: r.Id,
      HastaId: r.HastaId,
      AdSoyad: r.Hastalar.AdSoyad,
      TedaviAdi: r.TedaviTurleri?.TedaviAdi ?? null,
      RandevuTarihi: saatMetni(r.RandevuTarihi),
      SureDakika: r.SureDakika,
      FizyoterapistId: r.FizyoterapistId,
      Durum: r.Durum,
    },
    fizyoterapistler,
  });
});

// ---------------------------------------------------------
// DÜZENLEMEYİ KAYDET: PUT /api/randevular/5
// Gövde: { RandevuTarihi, FizyoterapistId }  (tedavi türü ve süre burada değişmez)
// ---------------------------------------------------------
router.put("/:id", async (req, res) => {
  const id = idOku(req.params.id);
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const b = req.body ?? {};
  const tarih = saatOku(String(b.RandevuTarihi ?? ""));
  const fizyoterapistId = Number(b.FizyoterapistId);

  if (!tarih) {
    res.status(400).json({ hata: "Geçersiz randevu tarihi veya saati." });
    return;
  }
  if (!Number.isInteger(fizyoterapistId) || fizyoterapistId <= 0) {
    res.status(400).json({ hata: "Lütfen bir fizyoterapist seçin." });
    return;
  }

  try {
    await prisma.$transaction(async (tx) => {
      const r = await tx.randevular.findUnique({
        where: { Id: id },
        select: {
          RandevuTarihi: true,
          SureDakika: true,
          FizyoterapistId: true,
          TedaviTuruId: true,
          TedaviTurleri: { select: { TedaviAdi: true } },
        },
      });
      if (!r) throw new IslemHatasi(404, "Randevu bulunamadı.");

      // Yeni fizyoterapist aktif olmalı; mevcut fizyoterapist pasifse randevu onda kalabilir
      const fizyo = await tx.fizyoterapistler.count({
        where: { Id: fizyoterapistId, OR: [{ Aktif: true }, { Id: r.FizyoterapistId ?? -1 }] },
      });
      if (fizyo === 0) throw new IslemHatasi(400, "Geçersiz veya pasif bir fizyoterapist seçildi.");

      if (!r.TedaviTuruId) throw new IslemHatasi(409, "Bu randevuya ait tedavi türü bulunamadı.");

      // Süreye göre çakışma kontrolleri (randevu kendi kendisiyle çakışmaz)
      await fizyoterapistKontrol(
        tx, tarih, r.SureDakika, fizyoterapistId, [id],
        "Bu fizyoterapistin seçilen saat aralığında başka bir randevusu bulunmaktadır."
      );
      await tedaviAlaniKontrol(
        tx, tarih, r.SureDakika, r.TedaviTuruId, [id],
        `Seçilen saat aralığında ${r.TedaviTurleri?.TedaviAdi ?? ""} türünde başka bir randevu bulunmaktadır.`
      );

      // Tarih değiştiyse eski tarih OncekiRandevuTarihi'nde saklanır
      const tarihDegisti = r.RandevuTarihi.getTime() !== tarih.getTime();
      await tx.randevular.update({
        where: { Id: id },
        data: {
          ...(tarihDegisti ? { OncekiRandevuTarihi: r.RandevuTarihi } : {}),
          RandevuTarihi: tarih,
          FizyoterapistId: fizyoterapistId,
        },
      });

      // Saat değiştiyse WhatsApp kuyruğu yeni saate göre kurulur
      // (sadece fizyoterapist değiştiyse mesajlar aynen kalır)
      if (tarihDegisti) {
        await kuyruguYenile(tx, id, turkiyeSimdi(), MESAJ_TURU.DEGISIKLIK, "Randevu saati değişti");
      }
    }, GUVENLI);

    res.json({ Id: id });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// DURUM DEĞİŞTİR: PATCH /api/randevular/5/durum
// Gövde: { Durum }  → seans düşme / iade ve WhatsApp kuyruğu aynı transaction içinde
// ---------------------------------------------------------
router.patch("/:id/durum", async (req, res) => {
  const id = idOku(req.params.id);
  const yeniDurum = String(req.body?.Durum ?? "");
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }
  if (!DURUMLAR.includes(yeniDurum)) {
    res.status(400).json({ hata: "Geçersiz randevu durumu." });
    return;
  }

  try {
    await prisma.$transaction(async (tx) => {
      const r = await tx.randevular.findUnique({ where: { Id: id }, select: SEANS_ALANLARI });
      if (!r) throw new IslemHatasi(404, "Randevu bulunamadı.");

      await seansAyarla(tx, r, yeniDurum, r.HastaOnayi);
      await tx.randevular.update({ where: { Id: id }, data: { Durum: yeniDurum } });

      // WhatsApp kuyruğu (durum gerçekten değiştiyse)
      if (yeniDurum !== r.Durum) {
        const simdi = turkiyeSimdi();
        if (yeniDurum === "Bekliyor") {
          // İptal geri alındıysa danışan "iptal edildi" mesajı almış olabilir:
          // önce "randevunuz oluşturuldu" bilgisi, sonra hatırlatma.
          // Diğer durumlardan geri alındıysa sadece hatırlatma yeniden kurulur.
          const ilkMesaj = r.Durum === IPTAL ? MESAJ_TURU.YENI : null;
          await kuyruguYenile(tx, id, simdi, ilkMesaj, "Randevu durumu yeniden Bekliyor yapıldı");
        } else {
          // İptal, ertelendi, geldi, gelmedi: bekleyen mesajlar artık gereksiz
          await bekleyenMesajlariIptalEt(tx, id, `Randevu durumu değişti: ${yeniDurum}`);

          // İptal edildiyse danışana iptal bildirimi (bekleyenler iptal edildikten SONRA)
          if (yeniDurum === IPTAL) {
            await iptalBildirimiPlanla(tx, id, simdi);
          }
        }
      }
    });

    res.json({ Id: id, Durum: yeniDurum });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// HASTA ONAYI: PATCH /api/randevular/5/onay
// Gövde: { HastaOnayi: "Bekleniyor" | "Geleceğim" | "Gelemeyeceğim" }
// "Bekleniyor" veritabanında NULL tutulur (PHP ile aynı).
// WhatsApp entegrasyonu gelince bu alan otomatik güncellenecek.
// ---------------------------------------------------------
router.patch("/:id/onay", async (req, res) => {
  const id = idOku(req.params.id);
  const gelen = String(req.body?.HastaOnayi ?? "");
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }
  if (!ONAYLAR.includes(gelen)) {
    res.status(400).json({ hata: "Geçersiz hasta onayı." });
    return;
  }
  const yeniOnay = gelen === "Bekleniyor" ? null : gelen;

  try {
    await prisma.$transaction(async (tx) => {
      const r = await tx.randevular.findUnique({ where: { Id: id }, select: SEANS_ALANLARI });
      if (!r) throw new IslemHatasi(404, "Randevu bulunamadı.");

      // İyileştirme: Durum "Gelmedi" iken onay değişirse seans durumu yeniden hesaplanır
      if (r.Durum === "Gelmedi") {
        await seansAyarla(tx, r, r.Durum, yeniOnay);
      }
      await tx.randevular.update({ where: { Id: id }, data: { HastaOnayi: yeniOnay } });
    });

    res.json({ Id: id, HastaOnayi: yeniOnay });
  } catch (e) {
    hataGonder(res, e);
  }
});

// ---------------------------------------------------------
// TAKAS FORMU: GET /api/randevular/5/takas
// Aynı gün içindeki, iptal edilmemiş diğer randevular
// ---------------------------------------------------------
router.get("/:id/takas", async (req, res) => {
  const id = idOku(req.params.id);
  if (!id) {
    res.status(400).json({ hata: "Geçersiz kayıt." });
    return;
  }

  const r = await prisma.randevular.findUnique({
    where: { Id: id },
    select: {
      Id: true,
      RandevuTarihi: true,
      Durum: true,
      Hastalar: { select: { AdSoyad: true } },
      TedaviTurleri: { select: { TedaviAdi: true } },
      Fizyoterapistler: { select: { AdSoyad: true } },
    },
  });
  if (!r) {
    res.status(404).json({ hata: "Randevu bulunamadı." });
    return;
  }

  const digerleri = await prisma.randevular.findMany({
    where: { RandevuTarihi: gunAraligi(r.RandevuTarihi), Id: { not: id }, Durum: { not: IPTAL } },
    orderBy: { RandevuTarihi: "asc" },
    select: {
      Id: true,
      RandevuTarihi: true,
      Hastalar: { select: { AdSoyad: true } },
      TedaviTurleri: { select: { TedaviAdi: true } },
      Fizyoterapistler: { select: { AdSoyad: true } },
    },
  });

  res.json({
    randevu: {
      Id: r.Id,
      AdSoyad: r.Hastalar.AdSoyad,
      RandevuTarihi: saatMetni(r.RandevuTarihi),
      Durum: r.Durum,
      TedaviAdi: r.TedaviTurleri?.TedaviAdi ?? null,
      FizyoterapistAdi: r.Fizyoterapistler?.AdSoyad ?? null,
    },
    digerRandevular: digerleri.map((d) => ({
      Id: d.Id,
      AdSoyad: d.Hastalar.AdSoyad,
      RandevuTarihi: saatMetni(d.RandevuTarihi),
      TedaviAdi: d.TedaviTurleri?.TedaviAdi ?? null,
      FizyoterapistAdi: d.Fizyoterapistler?.AdSoyad ?? null,
    })),
  });
});

// ---------------------------------------------------------
// SAAT TAKASI: POST /api/randevular/5/takas
// Gövde: { IkinciRandevuId }  → iki randevunun sadece saatleri yer değiştirir
// ---------------------------------------------------------
router.post("/:id/takas", async (req, res) => {
  const id = idOku(req.params.id);
  const ikinciId = Number(req.body?.IkinciRandevuId);
  if (!id || !Number.isInteger(ikinciId) || ikinciId <= 0) {
    res.status(400).json({ hata: "Takas edilecek randevu seçilmedi." });
    return;
  }
  if (id === ikinciId) {
    res.status(400).json({ hata: "Bir randevu kendi kendisiyle takas edilemez." });
    return;
  }

  const alanlar = {
    Id: true,
    RandevuTarihi: true,
    SureDakika: true,
    FizyoterapistId: true,
    TedaviTuruId: true,
    Durum: true,
    TedaviTurleri: { select: { TedaviAdi: true } },
  } as const;

  try {
    await prisma.$transaction(async (tx) => {
      const a = await tx.randevular.findUnique({ where: { Id: id }, select: alanlar });
      const b = await tx.randevular.findUnique({ where: { Id: ikinciId }, select: alanlar });
      if (!a || !b) throw new IslemHatasi(404, "Randevulardan biri bulunamadı.");

      if (a.Durum === IPTAL || b.Durum === IPTAL) {
        throw new IslemHatasi(409, "İptal edilmiş randevular takas edilemez.");
      }

      // İyileştirme: sadece aynı gündeki randevular takas edilebilir
      if (saatMetni(a.RandevuTarihi)!.slice(0, 10) !== saatMetni(b.RandevuTarihi)!.slice(0, 10)) {
        throw new IslemHatasi(409, "Sadece aynı gün içindeki randevular takas edilebilir.");
      }

      const ikisi = [a.Id, b.Id];

      // Takastan sonra: a → b'nin saatine (kendi süresiyle), b → a'nın saatine
      // Fizyoterapistler değişmez; her biri gideceği yeni aralıkta boş mu?
      await fizyoterapistKontrol(
        tx, b.RandevuTarihi, a.SureDakika, a.FizyoterapistId, ikisi,
        "Takas yapılamaz. Birinci randevunun fizyoterapistinin gideceği saatte başka bir randevusu bulunmaktadır."
      );
      await fizyoterapistKontrol(
        tx, a.RandevuTarihi, b.SureDakika, b.FizyoterapistId, ikisi,
        "Takas yapılamaz. İkinci randevunun fizyoterapistinin gideceği saatte başka bir randevusu bulunmaktadır."
      );

      // Aynı aralıkta aynı tedavi türü olmasın
      await tedaviAlaniKontrol(
        tx, b.RandevuTarihi, a.SureDakika, a.TedaviTuruId, ikisi,
        `Takas yapılamaz. Birinci hastanın gideceği saatte ${a.TedaviTurleri?.TedaviAdi ?? ""} türünde başka bir randevu bulunmaktadır.`
      );
      await tedaviAlaniKontrol(
        tx, a.RandevuTarihi, b.SureDakika, b.TedaviTuruId, ikisi,
        `Takas yapılamaz. İkinci hastanın gideceği saatte ${b.TedaviTurleri?.TedaviAdi ?? ""} türünde başka bir randevu bulunmaktadır.`
      );

      // Süreleri farklıysa iki randevu takastan sonra birbiriyle çakışabilir
      const ortakAlan =
        (a.FizyoterapistId && a.FizyoterapistId === b.FizyoterapistId) ||
        (a.TedaviTuruId && a.TedaviTuruId === b.TedaviTuruId);
      if (ortakAlan && araliklarCakisir(b.RandevuTarihi, a.SureDakika, a.RandevuTarihi, b.SureDakika)) {
        throw new IslemHatasi(409, "Takas yapılamaz. Süreleri farklı olduğu için iki randevu takastan sonra çakışıyor.");
      }

      // Saatleri değiştir; eski saatler OncekiRandevuTarihi'ne (WhatsApp değişiklik mesajı için)
      await tx.randevular.update({
        where: { Id: a.Id },
        data: { OncekiRandevuTarihi: a.RandevuTarihi, RandevuTarihi: b.RandevuTarihi },
      });
      await tx.randevular.update({
        where: { Id: b.Id },
        data: { OncekiRandevuTarihi: b.RandevuTarihi, RandevuTarihi: a.RandevuTarihi },
      });

      // İki randevunun saati de değişti: ikisinin WhatsApp kuyruğu yeni saate göre kurulur
      // (saatler zaten aynıysa takas bir şey değiştirmez, mesajlara dokunulmaz)
      if (a.RandevuTarihi.getTime() !== b.RandevuTarihi.getTime()) {
        const simdi = turkiyeSimdi();
        await kuyruguYenile(tx, a.Id, simdi, MESAJ_TURU.DEGISIKLIK, "Randevu saati takas edildi");
        await kuyruguYenile(tx, b.Id, simdi, MESAJ_TURU.DEGISIKLIK, "Randevu saati takas edildi");
      }
    }, GUVENLI);

    res.json({ Id: id });
  } catch (e) {
    hataGonder(res, e);
  }
});

export default router;