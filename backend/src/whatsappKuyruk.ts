// WhatsApp mesaj kuyruğu yardımcıları.
// Bu dosya mesaj GÖNDERMEZ; sadece WhatsAppMesajlari tablosundaki kuyruğu günceller.
// Gönderici (whatsappGonderici.ts) "Bekliyor" durumundaki mesajları gönderir.
import { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

// Mesaj durumları (veritabanındaki CHECK kuralıyla aynı değerler)
export const MESAJ_DURUMU = {
  BEKLIYOR: "Bekliyor", // gönderilmeyi bekliyor
  GONDERILDI: "Gonderildi", // Meta'ya başarıyla iletildi
  HATA: "Hata", // gönderilemedi (sebep HataMesaji'nda)
  IPTAL: "Iptal", // gönderilmeden iptal edildi (sebep HataMesaji'nda)
} as const;

// Mesaj türleri (her biri Meta'da ayrı onaylı şablon)
export const MESAJ_TURU = {
  YENI: "YeniRandevu", // randevu oluşturuldu bilgisi
  DEGISIKLIK: "Degisiklik", // randevu saati değişti bilgisi
  HATIRLATMA: "Hatirlatma", // randevudan 3 saat önce hatırlatma
  IPTAL: "Iptal", // randevu iptal edildi bilgisi
} as const;

const UC_SAAT_MS = 3 * 60 * 60 * 1000;

// Mesaj planlamak için danışandan okunan alanlar
const HASTA_ALANLARI = {
  Telefon: true,
  HatirlatmaTelefonu: true,
  Aktif: true,
  HastaDurumu: true,
  WhatsAppIzni: true, // YENİ: izin yoksa mesaj planlanmaz
} as const;

// Danışan bilgisinden mesajın gideceği telefonu seçer.
// Hatırlatma telefonu varsa o, yoksa danışanın kendi telefonu. İkisi de boşsa "".
function hedefTelefon(h: { Telefon: string | null; HatirlatmaTelefonu: string | null }) {
  return (h.HatirlatmaTelefonu ?? "").trim() || (h.Telefon ?? "").trim();
}

// Danışana mesaj gönderilebilir mi? (aktif + WhatsApp izni var)
function mesajGonderilebilir(h: { Aktif: boolean; HastaDurumu: string; WhatsAppIzni: boolean }) {
  return h.Aktif && h.HastaDurumu === "Aktif" && h.WhatsAppIzni;
}

// ---------------------------------------------------------
// Randevunun henüz gönderilmemiş mesajlarını iptal eder.
// Silinmez; durumu "Iptal" olur ve sebebi HataMesaji sütununa yazılır.
// Gönderilmiş mesajlara dokunulmaz.
// ---------------------------------------------------------
export async function bekleyenMesajlariIptalEt(tx: Tx, randevuId: number, sebep: string) {
  await tx.whatsAppMesajlari.updateMany({
    where: { RandevuId: randevuId, Durum: MESAJ_DURUMU.BEKLIYOR },
    data: { Durum: MESAJ_DURUMU.IPTAL, HataMesaji: sebep },
  });
}

// ---------------------------------------------------------
// YENİ: Danışanın TÜM randevularındaki bekleyen mesajları iptal eder.
// WhatsApp izni kaldırılınca kullanılır.
// ---------------------------------------------------------
export async function hastaninBekleyenMesajlariniIptalEt(tx: Tx, hastaId: number, sebep: string) {
  await tx.whatsAppMesajlari.updateMany({
    where: { Durum: MESAJ_DURUMU.BEKLIYOR, Randevular: { HastaId: hastaId } },
    data: { Durum: MESAJ_DURUMU.IPTAL, HataMesaji: sebep },
  });
}

// ---------------------------------------------------------
// Randevunun mesajlarını veritabanındaki GÜNCEL bilgilere göre planlar.
// ilkMesajTuru: hemen gidecek bilgi mesajı (YeniRandevu / Degisiklik)
//               ya da null (sadece hatırlatma kurulur; ör. durum geri "Bekliyor" yapıldıysa)
// Kurallar (randevu eklemedeki PHP kurallarıyla aynı):
//   - Randevuya 3 saatten fazla varsa: ilk mesaj hemen + hatırlatma randevudan 3 saat önce
//   - 3 saat veya daha az kaldıysa: tek hatırlatma hemen
//   - Geçmiş randevuya, "Bekliyor" olmayan randevuya, aktif olmayan danışana
//     ve WhatsApp izni olmayan danışana mesaj yok
// ---------------------------------------------------------
export async function mesajlariPlanla(
  tx: Tx,
  randevuId: number,
  simdi: Date,
  ilkMesajTuru: string | null
) {
  const r = await tx.randevular.findUnique({
    where: { Id: randevuId },
    select: { RandevuTarihi: true, Durum: true, Hastalar: { select: HASTA_ALANLARI } },
  });
  if (!r) return;

  // Sadece bekleyen randevulara ve aktif + izinli danışanlara mesaj
  if (r.Durum !== "Bekliyor") return;
  if (!mesajGonderilebilir(r.Hastalar)) return;

  const telefon = hedefTelefon(r.Hastalar);
  const kalanMs = r.RandevuTarihi.getTime() - simdi.getTime();
  if (!telefon || kalanMs <= 0) return;

  // Tek mesaj satırı; Durum açıkça yazılıyor (schema.prisma'daki varsayılan hatalı)
  const mesaj = (mesajTuru: string, plan: Date) => ({
    RandevuId: randevuId,
    Telefon: telefon,
    MesajTuru: mesajTuru,
    PlanlananGonderimTarihi: plan,
    Durum: MESAJ_DURUMU.BEKLIYOR,
    OlusturmaTarihi: simdi,
  });

  if (kalanMs > UC_SAAT_MS) {
    // 3 saatten fazla var: (varsa) bilgi mesajı hemen, hatırlatma 3 saat önce
    const satirlar = [];
    if (ilkMesajTuru) satirlar.push(mesaj(ilkMesajTuru, simdi));
    satirlar.push(mesaj(MESAJ_TURU.HATIRLATMA, new Date(r.RandevuTarihi.getTime() - UC_SAAT_MS)));
    await tx.whatsAppMesajlari.createMany({ data: satirlar });
    return;
  }

  // 3 saat veya daha az kaldı: tek hatırlatma hemen.
  // Saat değişmediyse (ilkMesajTuru null) ve hatırlatma zaten gönderildiyse tekrar gönderme.
  if (!ilkMesajTuru) {
    const gonderilmis = await tx.whatsAppMesajlari.count({
      where: {
        RandevuId: randevuId,
        MesajTuru: MESAJ_TURU.HATIRLATMA,
        Durum: { notIn: [MESAJ_DURUMU.BEKLIYOR, MESAJ_DURUMU.IPTAL] },
      },
    });
    if (gonderilmis > 0) return;
  }
  await tx.whatsAppMesajlari.create({ data: mesaj(MESAJ_TURU.HATIRLATMA, simdi) });
}

// ---------------------------------------------------------
// Randevu "İptal Etti" yapılınca danışana hemen iptal bildirimi planlar.
// ÖNCE bekleyenMesajlariIptalEt çağrılmalı (yoksa bu bildirim de iptal edilir).
// Geçmiş randevuya, aktif olmayan ve izni olmayan danışana bildirim gitmez.
// ---------------------------------------------------------
export async function iptalBildirimiPlanla(tx: Tx, randevuId: number, simdi: Date) {
  const r = await tx.randevular.findUnique({
    where: { Id: randevuId },
    select: { RandevuTarihi: true, Hastalar: { select: HASTA_ALANLARI } },
  });
  if (!r) return;
  if (!mesajGonderilebilir(r.Hastalar)) return;

  const telefon = hedefTelefon(r.Hastalar);
  if (!telefon || r.RandevuTarihi.getTime() <= simdi.getTime()) return;

  await tx.whatsAppMesajlari.create({
    data: {
      RandevuId: randevuId,
      Telefon: telefon,
      MesajTuru: MESAJ_TURU.IPTAL,
      PlanlananGonderimTarihi: simdi,
      Durum: MESAJ_DURUMU.BEKLIYOR,
      OlusturmaTarihi: simdi,
    },
  });
}

// ---------------------------------------------------------
// Kuyruğu baştan kurar: bekleyenleri iptal et + güncel bilgilere göre yeniden planla.
// Saat değişikliği (düzenleme, takas) ve durumun geri "Bekliyor" yapılması için.
// ---------------------------------------------------------
export async function kuyruguYenile(
  tx: Tx,
  randevuId: number,
  simdi: Date,
  ilkMesajTuru: string | null,
  sebep: string
) {
  await bekleyenMesajlariIptalEt(tx, randevuId, sebep);
  await mesajlariPlanla(tx, randevuId, simdi, ilkMesajTuru);
}

// ---------------------------------------------------------
// YENİ: Danışana WhatsApp izni sonradan verilince ileri tarihli "Bekliyor"
// randevuları için SADECE hatırlatma kurar ("randevunuz oluşturuldu" gönderilmez).
// Telefon değiştiyse de güncel telefonla yeniden kurulmuş olur.
// ---------------------------------------------------------
export async function izinVerilinceHatirlatmalariKur(tx: Tx, hastaId: number, simdi: Date) {
  const randevular = await tx.randevular.findMany({
    where: { HastaId: hastaId, Durum: "Bekliyor", RandevuTarihi: { gt: simdi } },
    select: { Id: true },
  });
  for (const r of randevular) {
    await kuyruguYenile(tx, r.Id, simdi, null, "WhatsApp izni yeniden verildi, yeniden planlandı");
  }
}