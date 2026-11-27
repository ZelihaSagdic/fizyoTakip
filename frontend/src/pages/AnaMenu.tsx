// AnaMenu: girişten sonra açılan kartlı ana sayfa (PHP index.php karşılığı).
// Layout'un DIŞINDA olduğu için yan menü yok, tam ekran gösterilir.

import { Link, useNavigate } from "react-router";
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  CircleCheck,
  Archive,
  ChartColumn,
  Settings,
  LogOut,
  CircleUser,
  KeyRound,
} from "lucide-react";
import Logo from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { useOturum } from "@/lib/oturum";
import { useOnay } from "@/lib/onay";

// Kartlar: adres, başlık, açıklama ve simge (açıklamalar PHP ile aynı).
// Yeni kart eklemek için bu listeye bir satır eklemek yeterli.
const kartlar = [
  {
    yol: "/dashboard",
    baslik: "Dashboard",
    aciklama: "Günlük klinik özeti, randevular ve tahsilat bilgileri.",
    ikon: LayoutDashboard,
  },
  {
    yol: "/danisanlar",
    baslik: "Aktif Danışanlar",
    aciklama: "Aktif danışanları görüntüle, yeni danışan ekle ve danışan detaylarına ulaş.",
    ikon: Users,
  },
  {
    yol: "/randevular",
    baslik: "Randevular",
    aciklama: "Randevuları görüntüle, planla ve durumlarını takip et.",
    ikon: CalendarDays,
  },
  {
    yol: "/tamamlanan",
    baslik: "Tamamlanan Danışanlar",
    aciklama: "Süreci tamamlanan danışanları görüntüle ve gerektiğinde yeni süreç başlat.",
    ikon: CircleCheck,
  },
  {
    yol: "/arsiv",
    baslik: "Danışan Arşivi",
    aciklama: "Arşivlenmiş danışan kayıtlarını görüntüle ve yönet.",
    ikon: Archive,
  },
  {
    yol: "/raporlar",
    baslik: "Raporlar",
    aciklama: "Günlük, haftalık ve aylık klinik ve finans raporlarını incele.",
    ikon: ChartColumn,
  },
  {
    yol: "/ayarlar",
    baslik: "Ayarlar",
    aciklama: "Fizyoterapistleri ve tedavi türlerini yönet.",
    ikon: Settings,
  },
];

export default function AnaMenu() {
  const { kullanici, cikisYap } = useOturum();
  const onayla = useOnay();
  const navigate = useNavigate();
  // Ad soyad yoksa kullanıcı adını gösteriyoruz
  const gorunenAd = kullanici?.AdSoyad || kullanici?.KullaniciAdi || "";

  // Çıkıştan önce onay sorulur (PHP'deki gibi), FizyoTakip'in kendi penceresiyle
  async function cikisOnayli() {
    const onaylandi = await onayla({
      baslik: "Çıkış yap",
      mesaj: "Sistemden çıkış yapmak istediğinize emin misiniz?",
      onayMetni: "Çıkış Yap",
    });
    if (onaylandi) cikisYap();
  }

  return (
    // isolate: arka plan görselinin sayfanın arkasında kalmasını garanti eder
    <div className="isolate flex min-h-screen flex-col bg-teal-50/50">
      {/* ARKA PLAN GÖRSELİ (Layout'takiyle aynı) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[url('/fizyo-arka-plan.jpg')] bg-cover bg-center opacity-40"
      />

      {/* Üst çubuk: logo solda, kullanıcı adı + Şifre + Çıkış Yap sağda */}
      <header className="flex items-center justify-between gap-3 p-4 md:px-8">
        <Logo />
        <div className="flex min-w-0 items-center gap-2">
          <div className="hidden min-w-0 items-center gap-2 pr-1 text-sm sm:flex">
            <CircleUser className="h-5 w-5 shrink-0 text-primary" />
            <span className="truncate font-medium">{gorunenAd}</span>
          </div>
          {/* Telefonda sadece simge, sm ve üstünde "Şifre" yazısı da görünür */}
          <Button
            variant="outline"
            size="sm"
            className="bg-white/80 backdrop-blur"
            onClick={() => navigate("/sifre-degistir")}
            aria-label="Şifre Değiştir"
          >
            <KeyRound className="h-4 w-4" />
            <span className="hidden sm:inline">Şifre</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="bg-white/80 backdrop-blur"
            onClick={cikisOnayli}
          >
            <LogOut className="h-4 w-4" />
            Çıkış Yap
          </Button>
        </div>
      </header>

      {/* Orta kısım: başlık + kartlar (flex-1: alt bilgiyi en alta iter) */}
      <main className="flex-1 px-4 pb-10 pt-4 md:px-8 md:pt-8">
        <div className="mx-auto max-w-5xl">
          {/* Başlık */}
          <div className="mb-10 text-center">
            <h1 className="text-4xl font-extrabold tracking-tight text-teal-800 md:text-5xl">
              FizyoTakip
            </h1>
            <p className="mt-2 text-base text-muted-foreground md:text-lg">
              Klinik Yönetim Sistemi
            </p>
          </div>

          {/* Kartlar.
              flex-wrap + justify-center: son satırda kalan kart (Ayarlar) ortalanır.
              Genişlikler: telefonda tam (1 sütun), sm'de yarım (2 sütun), lg'de üçte bir (3 sütun).
              calc içindeki çıkarma, kartlar arasındaki boşluğu (gap-6 = 1.5rem) hesaba katar. */}
          <nav className="flex flex-wrap justify-center gap-6">
            {kartlar.map((k) => {
              const Ikon = k.ikon;
              return (
                // Link: tıklanınca sayfayı yenilemeden ilgili sayfaya geçer.
                // hover:-translate-y-1: üzerine gelince kart hafifçe yükselir.
                // focus-visible: klavyeyle gezilirken kartın etrafında çerçeve görünür.
                <Link
                  key={k.yol}
                  to={k.yol}
                  className="group flex w-full flex-col gap-4 rounded-2xl border border-teal-200 bg-white/80 p-6 shadow-sm backdrop-blur transition duration-200 hover:-translate-y-1 hover:border-teal-400 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:w-[calc(50%-0.75rem)] lg:w-[calc(33.333%-1rem)]"
                >
                  {/* Turkuaz gradyanlı simge kutusu */}
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-linear-to-br from-teal-500 to-cyan-600 text-white shadow-md">
                    <Ikon className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-foreground group-hover:text-teal-700">
                      {k.baslik}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                      {k.aciklama}
                    </p>
                  </div>
                </Link>
              );
            })}
          </nav>
        </div>
      </main>

      {/* Alt bilgi */}
      <footer className="pb-6 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} FizyoTakip · Klinik Yönetim Sistemi
      </footer>
    </div>
  );
}