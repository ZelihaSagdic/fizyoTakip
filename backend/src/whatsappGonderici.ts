// WhatsApp gönderici: kuyruktaki zamanı gelmiş "Bekliyor" mesajları
// Meta Cloud API'ye onaylı şablonla gönderir ve sonucu tabloya yazar (Gonderildi / Hata).
// index.ts sunucu açılınca whatsappGondericiyiBaslat() fonksiyonunu çağırır.
import { prisma } from "./prisma";
import { turkiyeSimdi, saatMetni } from "./saat";
import { MESAJ_DURUMU, MESAJ_TURU } from "./whatsappKuyruk";

const ARALIK_MS = 60 * 1000; // dakikada bir kontrol
const TEK_SEFERDE = 20; // bir turda en fazla kaç mesaj
const DIL_KODU = "tr"; // şablonların dili (Turkish)

// Ayarlar .env'den okunur (kodda klinik adı / token yazmaz)
function ayarlar() {
  return {
    acik: process.env.WHATSAPP_GONDERIM_ACIK === "true",
    erisimAnahtari: (process.env.WHATSAPP_ERISIM_ANAHTARI ?? "").trim(),
    numaraKimligi: (process.env.WHATSAPP_NUMARA_KIMLIGI ?? "").trim(),
    apiSurumu: (process.env.WHATSAPP_API_SURUMU ?? "v25.0").trim(),
    klinikAdi: (process.env.WHATSAPP_KLINIK_ADI ?? "").trim(),
    klinikTelefonu: (process.env.WHATSAPP_KLINIK_TELEFONU ?? "").trim(),
    testAlicisi: (process.env.WHATSAPP_TEST_ALICISI ?? "").trim(),
    sablonlar: {
      [MESAJ_TURU.YENI]: process.env.WHATSAPP_SABLON_YENI ?? "randevu_yeni",
      [MESAJ_TURU.HATIRLATMA]: process.env.WHATSAPP_SABLON_HATIRLATMA ?? "randevu_hatirlatma",
      [MESAJ_TURU.DEGISIKLIK]: process.env.WHATSAPP_SABLON_DEGISIKLIK ?? "randevu_degisiklik",
      [MESAJ_TURU.IPTAL]: process.env.WHATSAPP_SABLON_IPTAL ?? "randevu_iptal",
    } as Record<string, string>,
  };
}

type Ayarlar = ReturnType<typeof ayarlar>;

// "05321234567" → "905321234567" (Meta ülke koduyla, başında + olmadan ister)
// Geçersizse null
function uluslararasiTelefon(telefon: string): string | null {
  const r = telefon.replace(/\D/g, "");
  if (r.length === 11 && r.startsWith("0")) return "90" + r.slice(1);
  if (r.length === 10 && r.startsWith("5")) return "90" + r;
  if (r.length === 12 && r.startsWith("90")) return r;
  return null;
}

// Randevu tarihi → "25.11.2026 Çarşamba 14:30" (veritabanındaki saat zaten Türkiye saati)
function tarihSaatMetni(tarih: Date) {
  const m = saatMetni(tarih)!; // "YYYY-MM-DDTHH:mm"
  const gun = new Date(m.slice(0, 10) + "T12:00:00Z").toLocaleDateString("tr-TR", {
    weekday: "long",
    timeZone: "UTC",
  });
  return `${m.slice(8, 10)}.${m.slice(5, 7)}.${m.slice(0, 4)} ${gun} ${m.slice(11, 16)}`;
}

// Mesajı gönderilmeden kapatır (silinmez; sebep HataMesaji'na yazılır)
async function iptalEt(id: number, sebep: string) {
  await prisma.whatsAppMesajlari.update({
    where: { Id: id },
    data: { Durum: MESAJ_DURUMU.IPTAL, HataMesaji: sebep },
  });
}

// Mesajı "Hata" olarak işaretler (tekrar denenmez)
async function hataYaz(id: number, sebep: string) {
  await prisma.whatsAppMesajlari.update({
    where: { Id: id },
    data: { Durum: MESAJ_DURUMU.HATA, HataMesaji: sebep.slice(0, 1000) },
  });
}

// Meta'ya tek şablon mesajı gönderir.
// Dönüş: { tamam: true, mesajId } | { tamam: false, durdur, hata }
// durdur=true → token/bağlantı sorunu: mesaj Bekliyor kalır, bu tur durur
async function metayaGonder(a: Ayarlar, alici: string, sablon: string, degerler: string[]) {
  const adres = `https://graph.facebook.com/${a.apiSurumu}/${a.numaraKimligi}/messages`;
  const govde = {
    messaging_product: "whatsapp",
    to: alici,
    type: "template",
    template: {
      name: sablon,
      language: { code: DIL_KODU },
      components: [
        { type: "body", parameters: degerler.map((text) => ({ type: "text", text })) },
      ],
    },
  };

  let cevap: Response;
  try {
    cevap = await fetch(adres, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${a.erisimAnahtari}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(govde),
    });
  } catch (e) {
    // İnternet yok / Meta'ya ulaşılamadı: sonra tekrar denenecek
    return { tamam: false as const, durdur: true, hata: `Meta'ya ulaşılamadı: ${String(e)}` };
  }

  const veri: any = await cevap.json().catch(() => ({}));
  if (cevap.ok && veri?.messages?.[0]?.id) {
    return { tamam: true as const, mesajId: String(veri.messages[0].id) };
  }

  const kod = veri?.error?.code;
  const metin = `Meta hatası (${cevap.status}${kod ? ", kod " + kod : ""}): ${veri?.error?.message ?? "bilinmeyen hata"}`;
  // 401 / kod 190: erişim anahtarı geçersiz veya süresi dolmuş → mesajı bozma, dur
  const durdur = cevap.status === 401 || kod === 190;
  return { tamam: false as const, durdur, hata: metin };
}

// Bir tur: zamanı gelmiş bekleyen mesajları sırayla işler
async function birTur(a: Ayarlar) {
  const simdi = turkiyeSimdi();

  const mesajlar = await prisma.whatsAppMesajlari.findMany({
    where: { Durum: MESAJ_DURUMU.BEKLIYOR, PlanlananGonderimTarihi: { lte: simdi } },
    orderBy: { PlanlananGonderimTarihi: "asc" },
    take: TEK_SEFERDE,
    select: {
      Id: true,
      Telefon: true,
      MesajTuru: true,
      Randevular: {
        select: {
          RandevuTarihi: true,
          Durum: true,
          Hastalar: { select: { AdSoyad: true, Aktif: true, HastaDurumu: true } },
        },
      },
    },
  });

  for (const m of mesajlar) {
    const r = m.Randevular;

    // Geç kalmış: randevu saati geçtiyse göndermenin anlamı yok
    if (r.RandevuTarihi.getTime() <= simdi.getTime()) {
      await iptalEt(m.Id, "Gönderilmedi: randevu saati geçmişti");
      continue;
    }

    // Güvenlik kontrolleri (kuyruk zaten yönetiyor; ikinci kez bakıyoruz)
    if (!r.Hastalar.Aktif || r.Hastalar.HastaDurumu !== "Aktif") {
      await iptalEt(m.Id, "Gönderilmedi: danışan aktif değil");
      continue;
    }
    if (m.MesajTuru === MESAJ_TURU.IPTAL ? r.Durum !== "İptal Etti" : r.Durum !== "Bekliyor") {
      await iptalEt(m.Id, `Gönderilmedi: randevu durumu uygun değil (${r.Durum})`);
      continue;
    }

    const sablon = a.sablonlar[m.MesajTuru];
    if (!sablon) {
      await hataYaz(m.Id, `Bu mesaj türü için şablon tanımlı değil: ${m.MesajTuru}`);
      continue;
    }

    // Test alıcısı yazılıysa HER mesaj sadece ona gider
    const alici = uluslararasiTelefon(a.testAlicisi || m.Telefon);
    if (!alici) {
      await hataYaz(m.Id, `Telefon numarası geçersiz: ${a.testAlicisi ? "test alıcısı" : m.Telefon}`);
      continue;
    }

    // Şablon değişkenleri: {{1}} ad, {{2}} klinik, {{3}} tarih-saat, {{4}} klinik telefonu
    const degerler = [
      r.Hastalar.AdSoyad.trim(),
      a.klinikAdi,
      tarihSaatMetni(r.RandevuTarihi),
      a.klinikTelefonu,
    ];

    const sonuc = await metayaGonder(a, alici, sablon, degerler);
    if (sonuc.tamam) {
      await prisma.whatsAppMesajlari.update({
        where: { Id: m.Id },
        data: {
          Durum: MESAJ_DURUMU.GONDERILDI,
          GonderimTarihi: turkiyeSimdi(),
          ProviderMesajId: sonuc.mesajId,
          HataMesaji: a.testAlicisi ? "Test alıcısına gönderildi" : null,
        },
      });
      console.log(`WhatsApp gönderildi: mesaj ${m.Id} (${m.MesajTuru})`);
    } else if (sonuc.durdur) {
      // Mesaj Bekliyor kalır; bir dakika sonra tekrar denenir
      console.error(`WhatsApp gönderimi durdu, sonra tekrar denenecek: ${sonuc.hata}`);
      return;
    } else {
      await hataYaz(m.Id, sonuc.hata);
      console.error(`WhatsApp hatası: mesaj ${m.Id}: ${sonuc.hata}`);
    }
  }
}

// ---------------------------------------------------------
// Göndericiyi başlatır (index.ts sunucu açılınca çağırır).
// WHATSAPP_GONDERIM_ACIK=true değilse hiçbir şey yapmaz.
// ---------------------------------------------------------
let calisiyor = false; // önceki tur bitmeden yenisi başlamasın

export function whatsappGondericiyiBaslat() {
  const a = ayarlar();
  if (!a.acik) {
    console.log("WhatsApp gönderici kapalı (WHATSAPP_GONDERIM_ACIK=true değil).");
    return;
  }

  // Zorunlu ayarlar eksikse başlatma
  const eksik = [
    ["WHATSAPP_ERISIM_ANAHTARI", a.erisimAnahtari],
    ["WHATSAPP_NUMARA_KIMLIGI", a.numaraKimligi],
    ["WHATSAPP_KLINIK_ADI", a.klinikAdi],
    ["WHATSAPP_KLINIK_TELEFONU", a.klinikTelefonu],
  ]
    .filter(([, deger]) => !deger)
    .map(([ad]) => ad);
  if (eksik.length > 0) {
    console.error("WhatsApp gönderici başlatılamadı. Eksik ayar:", eksik.join(", "));
    return;
  }

  console.log(
    a.testAlicisi
      ? "WhatsApp gönderici açık (TEST: mesajlar sadece test alıcısına gider)."
      : "WhatsApp gönderici açık (mesajlar danışanlara gider)."
  );

  const tur = async () => {
    if (calisiyor) return;
    calisiyor = true;
    try {
      await birTur(a);
    } catch (e) {
      console.error("WhatsApp gönderici hatası:", e);
    } finally {
      calisiyor = false;
    }
  };

  setTimeout(tur, 5000); // açılıştan 5 sn sonra ilk tur
  setInterval(tur, ARALIK_MS);
}