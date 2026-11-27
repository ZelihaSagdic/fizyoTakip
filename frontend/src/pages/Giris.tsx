// Giriş sayfası (PHP'deki login.php'nin karşılığı). Menüsüz.
// Masaüstü: solda giriş formu, sağda klinik fotoğrafı + bugünün tarihi.
// Telefon: sadece form (fotoğraf paneli gizli).
import { useState } from "react";
import { Navigate, useLocation } from "react-router";
import { Eye, EyeOff, LogIn, CircleAlert, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Logo from "@/components/Logo";
import { useOturum } from "@/lib/oturum";

// Sağ panelde gösterilecek tarih (Türkiye saatine göre): "14 Ekim" ve "Çarşamba"
function bugununTarihi() {
  const simdi = new Date();
  const gunAy = new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Istanbul",
  }).format(simdi);
  const gunAdi = new Intl.DateTimeFormat("tr-TR", {
    weekday: "long",
    timeZone: "Europe/Istanbul",
  }).format(simdi);
  return { gunAy, gunAdi };
}

export default function Giris() {
  const { kullanici, yukleniyor, sureDoldu, girisYap } = useOturum();
  const konum = useLocation();

  const [kullaniciAdi, setKullaniciAdi] = useState("");
  const [sifre, setSifre] = useState("");
  const [sifreGoster, setSifreGoster] = useState(false);
  const [hata, setHata] = useState("");
  const [gonderiliyor, setGonderiliyor] = useState(false);

  // Girişten sonra gidilecek adres: korumalı sayfadan geldiyse oraya, yoksa Dashboard'a.
  // Sadece uygulama içi adresleri kabul ediyoruz ("/" ile başlayan, "//" ile başlamayan).
  const nereden = (konum.state as { nereden?: string } | null)?.nereden;
  const hedef =
    nereden && nereden.startsWith("/") && !nereden.startsWith("//") && !nereden.startsWith("/giris")
      ? nereden
      : "/";

  if (yukleniyor) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Yükleniyor...
      </div>
    );
  }

  // Zaten giriş yapılmışsa (ya da giriş az önce başarılı olduysa) hedefe geç.
  if (kullanici) {
    return <Navigate to={hedef} replace />;
  }

  const { gunAy, gunAdi } = bugununTarihi();

  async function gonder(e: { preventDefault: () => void }) {
    e.preventDefault();
    setHata("");

    if (kullaniciAdi.trim() === "" || sifre === "") {
      setHata("Kullanıcı adı ve şifre zorunludur.");
      return;
    }

    setGonderiliyor(true);
    try {
      await girisYap(kullaniciAdi.trim(), sifre);
      // Başarılı: kullanici dolar, yukarıdaki Navigate hedefe götürür.
    } catch (err) {
      setHata(err instanceof Error ? err.message : "Giriş yapılamadı.");
      setSifre(""); // hatalı denemede şifre alanı temizlenir
    } finally {
      setGonderiliyor(false);
    }
  }

  return (
    // Masaüstünde iki sütun: sol (form) dar, sağ (fotoğraf) geniş
    <div className="min-h-screen bg-white md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* ===== SOL: GİRİŞ FORMU ===== */}
      <div className="flex min-h-screen flex-col px-6 py-8 sm:px-10 lg:px-16">
        {/* Üstte logo */}
        <div>
          <Logo />
        </div>

        {/* Form dikeyde ortada durur (flex-1 + items-center) */}
        <div className="flex flex-1 items-center">
          <div className="w-full max-w-sm">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Giriş yap</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Kullanıcı adınız ve şifrenizle devam edin.
            </p>

            {/* Oturum kendiliğinden düştüyse bilgi mesajı */}
            {sureDoldu && hata === "" && (
              <div className="mt-6 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                Oturumunuz sona erdi. Lütfen tekrar giriş yapın.
              </div>
            )}

            {/* Hata mesajı */}
            {hata !== "" && (
              <div className="mt-6 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                {hata}
              </div>
            )}

            <form onSubmit={gonder} className="mt-8 space-y-5">
              <div className="space-y-1.5">
                <label htmlFor="kullaniciAdi" className="text-sm font-semibold">
                  Kullanıcı adı
                </label>
                <Input
                  id="kullaniciAdi"
                  value={kullaniciAdi}
                  onChange={(e) => setKullaniciAdi(e.target.value)}
                  autoComplete="username"
                  autoFocus
                  disabled={gonderiliyor}
                  className="h-11"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sifre" className="text-sm font-semibold">
                  Şifre
                </label>
                {/* Şifre alanı + göster/gizle düğmesi */}
                <div className="relative">
                  <Input
                    id="sifre"
                    type={sifreGoster ? "text" : "password"}
                    value={sifre}
                    onChange={(e) => setSifre(e.target.value)}
                    autoComplete="current-password"
                    disabled={gonderiliyor}
                    className="h-11 pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setSifreGoster((g) => !g)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                    aria-label={sifreGoster ? "Şifreyi gizle" : "Şifreyi göster"}
                  >
                    {sifreGoster ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" className="h-11 w-full text-base" disabled={gonderiliyor}>
                <LogIn className="h-4 w-4" />
                {gonderiliyor ? "Giriş yapılıyor..." : "Giriş yap"}
              </Button>
            </form>
          </div>
        </div>

        {/* Altta küçük alt bilgi */}
        <p className="text-xs text-muted-foreground">FizyoTakip · Klinik Yönetim Sistemi</p>
      </div>

      {/* ===== SAĞ: FOTOĞRAF + TARİH (sadece masaüstü) ===== */}
      <div className="relative hidden overflow-hidden md:block">
        {/* Klinik fotoğrafı: paneli tamamen kaplar */}
        <img
          src="/fizyo-arka-plan.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
        />

        {/* Alttan yukarı koyulaşan turkuaz katman: yazı okunaklı olsun diye */}
        <div className="absolute inset-0 bg-linear-to-t from-teal-950/90 via-teal-900/45 to-teal-900/10" />

        {/* Tarih ve kısa açıklama: sol alt köşede */}
        <div className="relative flex h-full flex-col justify-end p-12 text-white lg:p-16">
          <p className="text-xl font-medium capitalize text-teal-100">{gunAdi}</p>
          <p className="mt-1 text-6xl font-bold leading-none tracking-tight lg:text-7xl">{gunAy}</p>
          <p className="mt-8 max-w-md text-base leading-relaxed text-teal-50/90">
            Danışanlar, randevular, seans paketleri ve ölçümler tek yerde.
          </p>
        </div>
      </div>
    </div>
  );
}