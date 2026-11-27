// Layout: tüm sayfaların ortak iskeleti (Ana Menü ve Giriş hariç).
// Bilgisayarda solda sabit menü, telefonda üstte kaydırılabilir menü.
// Seçilen sayfanın içeriği <Outlet /> yazan yere yerleşir.

import { NavLink, Outlet, useNavigate } from "react-router";
import {
  House,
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
// cn: birden fazla Tailwind sınıfını koşula göre birleştiren yardımcı (shadcn ile geldi)
import { cn } from "@/lib/utils";

// Menü öğeleri: adres, görünen ad ve simge.
// Yeni bir bölüm eklemek için bu listeye bir satır eklemek yeterli.
const menu = [
  { yol: "/", ad: "Ana Menü", ikon: House },
  { yol: "/dashboard", ad: "Dashboard", ikon: LayoutDashboard },
  { yol: "/danisanlar", ad: "Aktif Danışanlar", ikon: Users },
  { yol: "/randevular", ad: "Randevular", ikon: CalendarDays },
  { yol: "/tamamlanan", ad: "Tamamlanan Danışanlar", ikon: CircleCheck },
  { yol: "/arsiv", ad: "Danışan Arşivi", ikon: Archive },
  { yol: "/raporlar", ad: "Raporlar", ikon: ChartColumn },
  { yol: "/ayarlar", ad: "Ayarlar", ikon: Settings },
];

// Menü bağlantıları (hem masaüstü hem mobil menüde kullanılıyor)
function MenuLinkleri() {
  return (
    <>
      {menu.map((m) => {
        const Ikon = m.ikon;
        return (
          // NavLink: tıklanınca sayfayı yenilemeden ilgili sayfaya geçer.
          // isActive: şu an bu sayfadaysak true olur, rengi ona göre değişir.
          // end: "/" adresi sadece tam eşleşmede aktif sayılsın diye
          // (yoksa her sayfada "Ana Menü" de seçili görünürdü)
          <NavLink
            key={m.yol}
            to={m.yol}
            end={m.yol === "/"}
            className={({ isActive }) =>
              cn(
                "flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )
            }
          >
            <Ikon className="h-4 w-4" />
            {m.ad}
          </NavLink>
        );
      })}
    </>
  );
}

export default function Layout() {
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
    // md: ile başlayan sınıflar sadece orta ve büyük ekranlarda (tablet/bilgisayar) geçerli
    <div className="isolate min-h-screen md:flex">
      {/* ARKA PLAN GÖRSELİ (eski projedeki gibi)
          fixed inset-0: tüm ekranı kaplar, sayfa kaydırılsa da yerinde durur
          -z-10: her şeyin arkasında kalır
          bg-cover bg-center: görseli ekranı dolduracak şekilde ortalar
          pointer-events-none: tıklamaları engellemez */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[url('/fizyo-arka-plan.jpg')] bg-cover bg-center opacity-45"
      />

      {/* Masaüstü menüsü: telefonda gizli (hidden), md ve üstünde görünür.
          sticky top-0 h-screen: sayfa kaydırılsa da menü ekranda sabit kalır (Çıkış butonu hep görünür)
          bg-background/85 + backdrop-blur: yarı saydam beyaz, arkası hafif bulanık */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-r md:bg-background/85 md:p-4 md:backdrop-blur">
        <div className="mb-8 px-2">
          <Logo />
        </div>
        <nav className="flex flex-col gap-1 overflow-y-auto">
          <MenuLinkleri />
        </nav>

        {/* Alt kısım: giriş yapan kullanıcı + şifre değiştir + çıkış (mt-auto: en alta iter) */}
        <div className="mt-auto space-y-2 border-t pt-4">
          <div className="flex items-center gap-2 px-2 pb-1 text-sm">
            <CircleUser className="h-5 w-5 shrink-0 text-primary" />
            <span className="truncate font-medium">{gorunenAd}</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start"
            onClick={() => navigate("/sifre-degistir")}
          >
            <KeyRound className="h-4 w-4" />
            Şifre Değiştir
          </Button>
          <Button variant="outline" size="sm" className="w-full" onClick={cikisOnayli}>
            <LogOut className="h-4 w-4" />
            Çıkış Yap
          </Button>
        </div>
      </aside>

      {/* Mobil üst çubuk: sadece telefonda görünür (md:hidden) */}
      <header className="border-b bg-background/85 backdrop-blur md:hidden">
        {/* Logo solda, kullanıcı + şifre + çıkış sağda */}
        <div className="flex items-center justify-between gap-3 p-4">
          <Logo />
          <div className="flex min-w-0 items-center gap-1">
            <span className="truncate text-xs text-muted-foreground">{gorunenAd}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/sifre-degistir")}
              aria-label="Şifre Değiştir"
            >
              <KeyRound className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={cikisOnayli} aria-label="Çıkış Yap">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
        {/* overflow-x-auto: menü sığmazsa yana kaydırılabilir */}
        <nav className="flex gap-1 overflow-x-auto px-4 pb-3">
          <MenuLinkleri />
        </nav>
      </header>

      {/* Sayfa içeriği: seçili sayfa buraya yerleşir.
          bg-teal-50/50: görselin üzerine hafif turkuaz bir katman
          max-w-5xl mx-auto: içerik en fazla belli bir genişlikte, ortada durur */}
      <main className="flex-1 bg-teal-50/50 p-4 md:p-8">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}