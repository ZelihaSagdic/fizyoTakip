// Ödeme Al sayfası: paket özeti, önceki ödemeler ve yeni ödeme formu.
// Ödemeden sonra ve Geri'de danışanın detay sayfasına dönülür.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, Wallet, History } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alan, BolumBasligi, Secim, Mesaj } from "@/components/FormParcalari";
import { OzetKutusu } from "@/components/OzetKutusu";
import { istek } from "@/lib/api";
import { saatGoster, tlGoster } from "@/lib/bicim";

type OdemeVerisi = {
  PaketId: number;
  HastaId: number;
  AdSoyad: string;
  TedaviAdi: string | null;
  PaketUcreti: number;
  ToplamOdenen: number;
  KalanBorc: number;
  odemeTurleri: string[];
  odemeler: { Id: number; Tutar: number; OdemeTuru: string; OdemeTarihi: string | null }[];
};

// Tutar biçimi: rakamlar, isteğe bağlı virgül/nokta ve en fazla 2 ondalık
const TUTAR_BICIMI = /^\d+([.,]\d{1,2})?$/;

export default function OdemeAl() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [veri, setVeri] = useState<OdemeVerisi | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");

  // Form alanları
  const [tutar, setTutar] = useState("");
  const [odemeTuru, setOdemeTuru] = useState("");

  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  useEffect(() => {
    istek<OdemeVerisi>(`/paketler/${id}/odeme`)
      .then(setVeri)
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [id]);

  async function kaydet() {
    if (!veri) return;
    // Ön kontroller (backend de aynılarını yapıyor; kalan borç orada yeniden hesaplanır)
    if (!TUTAR_BICIMI.test(tutar)) return setHata("Geçerli bir tutar girin. Örnek: 500 veya 500,50");
    const tutarSayi = Number(tutar.replace(",", "."));
    const tutarKurus = Math.round(tutarSayi * 100);
    if (tutarKurus <= 0) return setHata("Ödeme tutarı sıfırdan büyük olmalıdır.");
    if (tutarKurus > Math.round(veri.KalanBorc * 100)) {
      return setHata(`Ödeme tutarı kalan borçtan fazla olamaz. Kalan borç: ${tlGoster(veri.KalanBorc)}`);
    }
    if (!odemeTuru) return setHata("Ödeme türünü seçin.");

    setHata("");
    setKaydediliyor(true);
    try {
      const sonuc = await istek<{ Id: number; KalanBorc: number }>(`/paketler/${id}/odeme`, {
        method: "POST",
        body: JSON.stringify({ Tutar: tutar.replace(",", "."), OdemeTuru: odemeTuru }),
      });
      const mesaj = `${tlGoster(tutarSayi)} ödeme alındı. Kalan borç: ${tlGoster(sonuc.KalanBorc)}`;
      // Ödemeden sonra danışanın detay sayfasına dön
      navigate(`/danisanlar/${veri.HastaId}`, { state: { bilgi: mesaj } });
    } catch (e) {
      setHata((e as Error).message);
    } finally {
      setKaydediliyor(false);
    }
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

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Ödeme Al</h1>
          <p className="text-muted-foreground">
            {veri.AdSoyad} · {veri.TedaviAdi ?? "-"}
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link to={`/danisanlar/${veri.HastaId}`}>
            <ArrowLeft /> Geri Dön
          </Link>
        </Button>
      </div>

      {/* ---------- ÖZET ---------- */}
      <div className="grid grid-cols-3 gap-3">
        <OzetKutusu baslik="Paket Ücreti" deger={tlGoster(veri.PaketUcreti)} />
        <OzetKutusu baslik="Ödenen" deger={tlGoster(veri.ToplamOdenen)} vurgu="tamam" />
        <OzetKutusu baslik="Kalan Borç" deger={tlGoster(veri.KalanBorc)} vurgu={veri.KalanBorc > 0 ? "uyari" : undefined} />
      </div>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      {/* ---------- ÖDEME FORMU ---------- */}
      {veri.KalanBorc <= 0 ? (
        <Mesaj tur="basari">Bu paketin borcu bulunmuyor.</Mesaj>
      ) : (
        <Card>
          <CardContent>
            <BolumBasligi ikon={<Wallet className="h-4 w-4" />}>Yeni Ödeme</BolumBasligi>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                kaydet();
              }}
              className="space-y-5"
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <Alan etiket="Tutar (TL)" htmlFor="tutar">
                  <div className="flex gap-2">
                    <Input
                      id="tutar"
                      inputMode="decimal"
                      placeholder="Örn. 500"
                      value={tutar}
                      onChange={(e) => setTutar(e.target.value.replace(/[^\d.,]/g, ""))}
                      required
                    />
                    {/* Kalan borcun tamamını tek tıkla yaz */}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setTutar(String(veri.KalanBorc).replace(".", ","))}
                    >
                      Tamamı
                    </Button>
                  </div>
                </Alan>

                <Alan etiket="Ödeme Türü" htmlFor="odemeTuru">
                  <Secim id="odemeTuru" value={odemeTuru} onChange={(e) => setOdemeTuru(e.target.value)} required>
                    <option value="">Seçin</option>
                    {veri.odemeTurleri.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </Secim>
                </Alan>
              </div>

              <Button type="submit" className="w-full" disabled={kaydediliyor}>
                <Wallet /> {kaydediliyor ? "Kaydediliyor..." : "Ödemeyi Kaydet"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* ---------- ÖNCEKİ ÖDEMELER ---------- */}
      <Card>
        <CardContent>
          <BolumBasligi ikon={<History className="h-4 w-4" />}>Önceki Ödemeler</BolumBasligi>
          {veri.odemeler.length === 0 ? (
            <p className="text-sm text-muted-foreground">Bu pakete henüz ödeme yapılmamış.</p>
          ) : (
            <ul className="divide-y text-sm">
              {veri.odemeler.map((o) => (
                <li key={o.Id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="font-medium">{o.OdemeTuru}</p>
                    <p className="text-xs text-muted-foreground">{saatGoster(o.OdemeTarihi)}</p>
                  </div>
                  <p className="font-semibold">{tlGoster(o.Tutar)}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}