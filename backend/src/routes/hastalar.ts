// Danışan (hasta) endpoint'leri: aktif liste ve yeni danışan.
// index.ts bu dosyayı "/api/hastalar" adresine bağlar.
import { Router } from "express";
import { prisma } from "../prisma";
import { tarihMetni, danisanFormunuOku } from "../yardimcilar";
import { turkiyeSimdi } from "../saat";

const router = Router();

// ---------------------------------------------------------
// AKTİF DANIŞANLARI LİSTELE: GET /api/hastalar
// ---------------------------------------------------------
router.get("/", async (req, res) => {
  const hastalar = await prisma.hastalar.findMany({
    // Sadece Aktif=1 değil, yaşam döngüsündeki gerçek durum da kontrol edilir (PHP ile aynı)
    where: { HastaDurumu: "Aktif", Aktif: true },
    orderBy: { AdSoyad: "asc" },
    include: {
      // Fizyoterapistin adı (LEFT JOIN Fizyoterapistler)
      Fizyoterapistler: { select: { AdSoyad: true } },
      // Aktif süreçteki, bitmemiş aktif tedaviler
      HastaSurecleri: {
        where: { Durum: "Aktif" },
        select: {
          SurecTedaviTurleri: {
            where: { Aktif: true, BitisTarihi: null },
            select: { TedaviTurleri: { select: { TedaviAdi: true } } },
          },
        },
      },
    },
  });

  // Veriyi frontend'in kolay kullanacağı sade bir yapıya çevir
  const sonuc = hastalar.map((h) => {
    // Set: aynı tedavi iki kez gelirse tek sayılır (PHP'deki DISTINCT)
    const tedaviler = new Set<string>();
    for (const surec of h.HastaSurecleri) {
      for (const st of surec.SurecTedaviTurleri) {
        tedaviler.add(st.TedaviTurleri.TedaviAdi);
      }
    }

    return {
      Id: h.Id,
      AdSoyad: h.AdSoyad,
      Telefon: h.Telefon,
      DogumTarihi: tarihMetni(h.DogumTarihi),
      FizyoterapistId: h.FizyoterapistId,
      FizyoterapistAdi: h.Fizyoterapistler?.AdSoyad ?? null,
      WhatsAppIzni: h.WhatsAppIzni, // YENİ
      AktifTedaviler: [...tedaviler].sort((a, b) => a.localeCompare(b, "tr")),
    };
  });

  res.json(sonuc);
});

// ---------------------------------------------------------
// YENİ DANIŞAN EKLE: POST /api/hastalar
// ---------------------------------------------------------
router.post("/", async (req, res) => {
  // Temel kontroller (düzenlemeyle ortak kurallar, yardimcilar.ts)
  const { hata, veri } = danisanFormunuOku(req.body);
  if (hata) {
    res.status(400).json({ hata });
    return;
  }

  // ---------- SEÇİLEN TEDAVİLER GERÇEKTEN VAR VE AKTİF Mİ? ----------
  const aktifTedaviSayisi = await prisma.tedaviTurleri.count({
    where: { Id: { in: veri.tedaviIdleri }, Aktif: true },
  });
  if (aktifTedaviSayisi !== veri.tedaviIdleri.length) {
    res.status(400).json({ hata: "Geçersiz veya pasif bir tedavi türü seçildi." });
    return;
  }

  // ---------- FİZYOTERAPİST VAR VE AKTİF Mİ? ----------
  const fizyoterapistSayisi = await prisma.fizyoterapistler.count({
    where: { Id: veri.fizyoterapistId, Aktif: true },
  });
  if (fizyoterapistSayisi === 0) {
    res.status(400).json({ hata: "Geçersiz veya pasif bir fizyoterapist seçildi." });
    return;
  }

  // ---------- AYNI TELEFONLA DANIŞAN VAR MI? ----------
  // Süreci tamamlanmış eski danışan için yeni kayıt değil, "Yeni Süreç Başlat" kullanılmalı.
  const mevcutHasta = await prisma.hastalar.findFirst({
    where: { Telefon: veri.telefon },
    orderBy: { Id: "desc" },
    select: { Id: true, AdSoyad: true },
  });
  if (mevcutHasta) {
    // 409: "çakışma" anlamına gelen durum kodu
    res.status(409).json({
      hata: `Bu telefon numarasıyla kayıtlı bir danışan zaten bulunuyor: ${mevcutHasta.AdSoyad}. Danışan No: ${mevcutHasta.Id}`,
    });
    return;
  }

  // Eski alanlarla uyumluluk için ilk seçilen tedavi (PHP ile aynı)
  const ilkTedaviId = veri.tedaviIdleri[0];

  // Bütün kayıtlarda aynı Türkiye saati kullanılsın
  const simdi = turkiyeSimdi();

  // ---------- KAYIT: hasta + ilk süreç + tedaviler TEK TRANSACTION ----------
  // Adımlardan biri hata verirse hiçbiri kaydedilmez, yarım kayıt kalmaz.
  const yeniHasta = await prisma.$transaction(async (tx) => {
    // 1. Hastayı oluştur
    const hasta = await tx.hastalar.create({
      data: {
        AdSoyad: veri.adSoyad,
        Telefon: veri.telefon,
        DogumTarihi: veri.dogumTarihi ? new Date(veri.dogumTarihi) : null,
        TaniSikayet: veri.taniSikayet || null, // boşsa null
        TedaviTuruId: ilkTedaviId,
        FizyoterapistId: veri.fizyoterapistId,
        HatirlatmaTelefonu: veri.hatirlatmaTelefonu || null,
        YakinlikBilgisi: veri.yakinlikBilgisi || null,
        HastaDurumu: "Aktif",
        KayitTarihi: simdi, // Türkiye saati
        // YENİ: WhatsApp izni ve izin tarihi (izin yoksa tarih boş)
        WhatsAppIzni: veri.whatsAppIzni,
        WhatsAppIzinTarihi: veri.whatsAppIzni ? simdi : null,
      },
    });

    // 2. Hastanın ilk sürecini oluştur
    const surec = await tx.hastaSurecleri.create({
      data: {
        HastaId: hasta.Id,
        TedaviTuruId: ilkTedaviId,
        FizyoterapistId: veri.fizyoterapistId,
        Durum: "Aktif",
        BaslangicTarihi: simdi, // Türkiye saati
      },
    });

    // 3. Seçilen her tedaviyi bu sürece aktif tedavi olarak ekle
    await tx.surecTedaviTurleri.createMany({
      data: veri.tedaviIdleri.map((tedaviId) => ({
        SurecId: surec.Id,
        TedaviTuruId: tedaviId,
        Aktif: true,
        EklenmeTarihi: simdi, // Türkiye saati
        BaslangicTarihi: simdi,
      })),
    });

    return hasta;
  });

  res.status(201).json({ Id: yeniHasta.Id });
});

export default router;