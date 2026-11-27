// Paket Onayı sayfası: danışanın paket bilgilerini okuyup onayladığı sade ekran.
// Onaydan sonra ya da "Daha Sonra" denince danışanın detay sayfasına dönülür.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mesaj } from "@/components/FormParcalari";
import { OzetKutusu } from "@/components/OzetKutusu";
import { istek } from "@/lib/api";
import { saatGoster, tlGoster } from "@/lib/bicim";

type OnayVerisi = {
  PaketId: number;
  HastaId: number;
  AdSoyad: string;
  TedaviAdi: string | null;
  ToplamSeans: number;
  PaketUcreti: number;
  SeansBasiUcret: number;
  Onaylandi: boolean;
  OnayTarihi: string | null; // "YYYY-MM-DDTHH:mm"
};

type OnaySonucu = { Id: number; HastaId: number; zatenOnayliydi: boolean };

export default function PaketOnay() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [veri, setVeri] = useState<OnayVerisi | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");
  const [kutu, setKutu] = useState(false); // onay kutusu işaretli mi
  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  useEffect(() => {
    istek<OnayVerisi>(`/paketler/${id}/onay`)
      .then(setVeri)
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [id]);

  async function onayla() {
    if (!veri) return;
    if (!kutu) return setHata("Paketi onaylamak için onay kutusunu işaretlemelisiniz.");

    setHata("");
    setKaydediliyor(true);
    try {
      const sonuc = await istek<OnaySonucu>(`/paketler/${id}/onay`, {
        method: "POST",
        body: JSON.stringify({ OnayKutusu: true }),
      });
      const mesaj = sonuc.zatenOnayliydi ? "Bu paket zaten onaylanmıştı." : "Paket onaylandı.";
      // Onaydan sonra danışanın detay sayfasına dön
      navigate(`/danisanlar/${sonuc.HastaId}`, { state: { bilgi: mesaj } });
    } catch (e) {
      setHata((e as Error).message);
    } finally {
      setKaydediliyor(false);
    }
  }

  // "Daha Sonra": paket onaysız kalır, detayda "Onay Bekleyen" kutusunda görünür
  function dahaSonra() {
    if (!veri) return;
    navigate(`/danisanlar/${veri.HastaId}`, {
      state: { bilgi: "Paket kaydedildi, onay bekliyor. Detay sayfasından daha sonra onaylayabilirsiniz." },
    });
  }

  // ---------- YÜKLEME HATASI / YÜKLENİYOR ----------
  // Paket bulunamadıysa danışanı bilemeyiz; bir önceki sayfaya dönülür
  if (yuklemeHatasi) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Mesaj tur="hata">{yuklemeHatasi}</Mesaj>
        <Button variant="outline" onClick={() => navigate(-1)}>
          <ArrowLeft /> Geri Dön
        </Button>
      </div>
    );
  }
  if (!veri) return <p className="text-muted-foreground">Yükleniyor...</p>;

  const detayAdresi = `/danisanlar/${veri.HastaId}`;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="text-center">
        <h1 className="text-2xl font-bold">Seans Paketi Onayı</h1>
        <p className="text-muted-foreground">{veri.AdSoyad}</p>
      </div>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      <Card>
        <CardContent className="space-y-5">
          {/* ---------- PAKET BİLGİLERİ ---------- */}
          <div className="grid grid-cols-2 gap-3">
            <OzetKutusu baslik="Tedavi" deger={veri.TedaviAdi ?? "-"} />
            <OzetKutusu baslik="Seans Sayısı" deger={veri.ToplamSeans} />
            <OzetKutusu baslik="Paket Ücreti" deger={tlGoster(veri.PaketUcreti)} vurgu="tamam" />
            <OzetKutusu baslik="Seans Başı" deger={tlGoster(veri.SeansBasiUcret)} />
          </div>

          {veri.Onaylandi ? (
            // Daha önce onaylanmış paket: sadece bilgi göster
            <>
              <Mesaj tur="basari">Bu paket {saatGoster(veri.OnayTarihi)} tarihinde onaylanmıştır.</Mesaj>
              <Button variant="outline" className="w-full" asChild>
                <Link to={detayAdresi}>
                  <ArrowLeft /> Danışan Detayı
                </Link>
              </Button>
            </>
          ) : (
            <>
              {/* ---------- ONAY METNİ ---------- */}
              <p className="rounded-md border bg-background p-4 text-sm leading-relaxed">
                Ben <strong>{veri.AdSoyad}</strong>, <strong>{veri.TedaviAdi ?? "tedavi"}</strong> için{" "}
                <strong>{veri.ToplamSeans} seanslık</strong>, toplam ücreti{" "}
                <strong>{tlGoster(veri.PaketUcreti)}</strong> olan seans paketinin bilgilerini okudum ve
                kabul ediyorum.
              </p>

              {/* Kutu işaretlenmeden onay butonu pasif kalır */}
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border bg-background px-3 py-3 text-sm font-medium transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={kutu}
                  onChange={(e) => setKutu(e.target.checked)}
                />
                Paket bilgilerini okudum, onaylıyorum.
              </label>

              <div className="grid gap-2 sm:grid-cols-2">
                <Button variant="outline" onClick={dahaSonra} disabled={kaydediliyor}>
                  Daha Sonra
                </Button>
                <Button onClick={onayla} disabled={!kutu || kaydediliyor}>
                  <ShieldCheck /> {kaydediliyor ? "Onaylanıyor..." : "Paketi Onayla"}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}