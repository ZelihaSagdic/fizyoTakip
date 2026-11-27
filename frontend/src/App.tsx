// App: uygulamanın sayfa haritası.
import { BrowserRouter, Routes, Route } from "react-router";
import OturumSaglayici from "@/components/OturumSaglayici";
import OnaySaglayici from "@/components/OnaySaglayici";
import GirisGerekli from "@/components/GirisGerekli";
import Layout from "@/components/Layout";
import Giris from "@/pages/Giris";
import AnaMenu from "@/pages/AnaMenu";
import Dashboard from "@/pages/Dashboard";
import Ayarlar from "@/pages/Ayarlar";
import SifreDegistir from "@/pages/SifreDegistir";
import Danisanlar from "@/pages/Danisanlar";
import DanisanEkle from "@/pages/DanisanEkle";
import DanisanDuzenle from "@/pages/DanisanDuzenle";
import DanisanDetay from "@/pages/DanisanDetay";
import SurecTamamla from "@/pages/SurecTamamla";
import YeniSurec from "@/pages/YeniSurec";
import Tamamlanan from "@/pages/Tamamlanan";
import Arsiv from "@/pages/Arsiv";
import Randevular from "@/pages/Randevular";
import RandevuEkle from "@/pages/RandevuEkle";
import RandevuDuzenle from "@/pages/RandevuDuzenle";
import RandevuTakas from "@/pages/RandevuTakas";
import SeansPaketleri from "@/pages/SeansPaketleri";
import PaketEkle from "@/pages/PaketEkle";
import PaketOnay from "@/pages/PaketOnay";
import OdemeAl from "@/pages/OdemeAl";
import KorunmusAktar from "@/pages/KorunmusAktar";
import OlcumEkle from "@/pages/OlcumEkle";
import Raporlar from "@/pages/Raporlar";
import Yakinda from "@/pages/Yakinda";

export default function App() {
  return (
    <BrowserRouter>
      {/* Oturum bilgisi tüm sayfalara buradan dağıtılır */}
      <OturumSaglayici>
        {/* Onay penceresi (window.confirm yerine) tüm sayfalara buradan sağlanır */}
        <OnaySaglayici>
          <Routes>
            {/* Giriş sayfası: menüsüz, giriş yapmadan açılabilir */}
            <Route path="/giris" element={<Giris />} />

            {/* Buradaki her sayfa giriş zorunlu */}
            <Route element={<GirisGerekli />}>
              {/* Ana Menü: kartlı açılış sayfası. Layout'un DIŞINDA → yan menü yok, tam ekran */}
              <Route path="/" element={<AnaMenu />} />

              {/* Diğer tüm sayfalar Layout'un (menülü iskelet) içinde gösterilir */}
              <Route element={<Layout />}>
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/danisanlar" element={<Danisanlar />} />
                {/* "/danisanlar/yeni" sabit adres olduğu için "/danisanlar/:id"den önceliklidir */}
                <Route path="/danisanlar/yeni" element={<DanisanEkle />} />
                {/* :id → adresteki numara, sayfada useParams ile okunur */}
                <Route path="/danisanlar/:id" element={<DanisanDetay />} />
                <Route path="/danisanlar/:id/duzenle" element={<DanisanDuzenle />} />
                <Route path="/danisanlar/:id/surec-tamamla" element={<SurecTamamla />} />
                <Route path="/danisanlar/:id/yeni-surec" element={<YeniSurec />} />
                {/* Seans paketleri (:id = danışan) */}
                <Route path="/danisanlar/:id/paket" element={<SeansPaketleri />} />
                <Route path="/danisanlar/:id/paket/yeni" element={<PaketEkle />} />
                <Route path="/danisanlar/:id/korunmus-aktar" element={<KorunmusAktar />} />
                {/* Pilates ölçümü ekleme (:id = danışan) */}
                <Route path="/danisanlar/:id/olcum" element={<OlcumEkle />} />
                {/* Paket onayı ve ödeme (:id = paket) */}
                <Route path="/paketler/:id/onay" element={<PaketOnay />} />
                <Route path="/paketler/:id/odeme" element={<OdemeAl />} />
                <Route path="/randevular" element={<Randevular />} />
                {/* Yeni randevu: /randevular/yeni?hasta=8 */}
                <Route path="/randevular/yeni" element={<RandevuEkle />} />
                <Route path="/randevular/:id/duzenle" element={<RandevuDuzenle />} />
                <Route path="/randevular/:id/takas" element={<RandevuTakas />} />
                <Route path="/tamamlanan" element={<Tamamlanan />} />
                <Route path="/arsiv" element={<Arsiv />} />
                <Route path="/raporlar" element={<Raporlar />} />
                <Route path="/ayarlar" element={<Ayarlar />} />
                {/* Giriş yapan kullanıcının kendi şifresini değiştirmesi */}
                <Route path="/sifre-degistir" element={<SifreDegistir />} />
                {/* Bilinmeyen adresler (yanlış yazılmış link vb.) */}
                <Route path="*" element={<Yakinda baslik="Sayfa bulunamadı" />} />
              </Route>
            </Route>
          </Routes>
        </OnaySaglayici>
      </OturumSaglayici>
    </BrowserRouter>
  );
}