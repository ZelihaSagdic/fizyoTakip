// GirisGerekli: içindeki sayfalar sadece giriş yapılmışsa gösterilir.
// Giriş yoksa /giris'e gönderir ve gidilmek istenen adresi hatırlar.
import { Navigate, Outlet, useLocation } from "react-router";
import { useOturum } from "@/lib/oturum";

export default function GirisGerekli() {
  const { kullanici, yukleniyor } = useOturum();
  const konum = useLocation();

  // İlk açılıştaki kontrol bitene kadar bekle (yoksa bir anlığına giriş ekranı görünür)
  if (yukleniyor) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Yükleniyor...
      </div>
    );
  }

  if (!kullanici) {
    // replace: geri tuşuyla korumalı sayfaya dönülmesin
    return <Navigate to="/giris" replace state={{ nereden: konum.pathname + konum.search }} />;
  }

  return <Outlet />;
}