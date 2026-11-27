# FizyoTakip – Fizyoterapi Kliniği Yönetim Sistemi

İki şubeli gerçek bir fizyoterapi kliniği (Özkan Fizyoterapi, Isparta / Dinar) için geliştirdiğim web tabanlı klinik yönetim sistemi. Kliniğin eski PHP sistemini, iş kurallarını koruyarak modern bir **TypeScript** yığınıyla yeniden yazdım.

> Bu depo kaynak kodu içerir; **danışan verisi, şifre veya gizli anahtar içermez**. Gizli ayarlar `.env` dosyasında tutulur ve depoya eklenmez (şablon: `backend/.env.ornek`).

## Özellikler

- **Danışan yönetimi:** kayıt, düzenleme, arşiv, tamamlanan danışanlar, danışan detay sayfası
- **Tedavi süreçleri:** süreç başlatma/tamamlama, kalan seans hakkını koruma veya iptal, yeni sürece aktarma
- **Randevular:** süreye göre çakışma kontrolü (fizyoterapist ve tedavi türü), durum takibi (Geldi / Gelmedi / İptal…), aynı gün randevu takası, yıl/ay/gün filtreleri
- **Seans paketleri ve ödemeler:** paket onayı, seans düşme/iade (FIFO), kalan borç takibi, nakit/kart/havale ödemeleri
- **Klinik Pilates ölçümleri:** ölçüm girişi ve grafiklerle ilerleme takibi (Recharts)
- **Raporlar ve Dashboard:** günlük/haftalık/aylık özetler, finans, fizyoterapist ve tedavi türü bazlı istatistikler
- **WhatsApp randevu bildirimleri:** Meta WhatsApp Cloud API ile onaylı şablon mesajlar (yeni randevu, hatırlatma, saat değişikliği, iptal)
- **KVKK / açık rıza:** danışan bazında "WhatsApp bildirimi izni"; izin yoksa hiçbir mesaj planlanmaz
- **PWA:** bilgisayarda ve telefonda uygulama gibi açılabilir

## Teknolojiler

| Katman | Teknoloji |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS v4, shadcn/ui (Radix), React Router, Recharts |
| Backend | Node.js, Express 5, TypeScript (tsx) |
| Veritabanı | Microsoft SQL Server Express, Prisma ORM |
| Güvenlik | bcrypt, JWT (httpOnly çerez), helmet |
| Entegrasyon | Meta WhatsApp Cloud API |
| Çalıştırma | Windows servisi (WinSW), PowerShell yedekleme betikleri |

## Öne çıkan teknik kararlar

- **Para hesapları kuruş (tam sayı) üzerinden** yapılır; ondalık yuvarlama hataları önlenir.
- **Çakışma, ödeme ve seans işlemleri Serializable transaction** içinde çalışır; aynı anda yapılan işlemler veriyi bozmaz.
- **Saat dilimi kuralı:** tüm tarihler Türkiye saatiyle tek bir yardımcı modülden (`saat.ts`) geçer.
- **WhatsApp kuyruk + gönderici mimarisi:** randevu kaydedilirken mesaj kuyruğa yazılır; ayrı bir gönderici dakikada bir zamanı gelen mesajları gönderir. Meta'ya ulaşılamasa bile randevu kaydı etkilenmez. Saat değişince eski hatırlatma iptal edilir, yenisi kurulur; mesajlar silinmez, geçmişi izlenebilir.
- **Test güvenliği:** ayarlardaki "test alıcısı" doluyken tüm mesajlar yalnızca o numaraya gider.
- **Oturum güvenliği:** bcrypt ile şifre özeti, httpOnly + SameSite çerezde JWT, 30 dakikalık kayan oturum, 5 hatalı denemede 15 dakika kilit, her istekte kullanıcı aktiflik kontrolü.
- **Veri gizliliği:** sistem yalnızca klinik bilgisayarında (`127.0.0.1`) çalışacak şekilde tasarlandı; sağlık verisi internete açılmaz.
- **İşletim:** Windows servisi olarak çalışır (SQL Server bağımlılığı + gecikmeli başlatma), her gün otomatik veritabanı yedeği alınır ve geri yükleme test edilmiştir.

## Proje yapısı

```
backend/
  prisma/schema.prisma     Veritabanı modeli
  src/
    index.ts               Express uygulaması
    routes/                Her modül ayrı dosyada (randevular, paketler, raporlar…)
    oturum.ts              Giriş, JWT ve oturum kontrolü
    whatsappKuyruk.ts      Mesaj planlama (kuyruk)
    whatsappGonderici.ts   Meta Cloud API ile gönderim
    saat.ts, para.ts       Saat dilimi ve para yardımcıları
frontend/
  src/pages/               Sayfalar (Danışanlar, Randevular, Raporlar…)
  src/components/          Ortak bileşenler (onay penceresi, form parçaları…)
  src/lib/                 API istemcisi, oturum, biçimlendirme
betikler/                  Yedekleme, geri yükleme testi, Windows servisi ayarı
```

## Geliştirme ortamında çalıştırma

Gereksinimler: Node.js 22, SQL Server (Express yeterli).

```bash
# Backend
cd backend
npm install
# .env.ornek dosyasını .env olarak kopyalayıp değerleri doldurun
npm run generate   # Prisma istemcisi
npm run dev        # http://localhost:3000

# Frontend (ayrı terminalde)
cd frontend
npm install
npm run dev        # http://localhost:5173
```

> Not: Veritabanı şeması, kliniğin mevcut SQL Server veritabanından `prisma db pull` ile alınmıştır. Boş bir veritabanı için kurulum betiği ilerleyen sürümde eklenecektir.

## Durum

Sistem tamamlanmış durumda ve test verileriyle uçtan uca test edildi (WhatsApp bildirimlerinin dört türü dahil). Klinikte canlı kullanıma geçiş hazırlıkları sürüyor.

## Geliştirici

Zeliha Sağdıç