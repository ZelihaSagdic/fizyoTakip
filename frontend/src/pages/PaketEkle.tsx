// Yeni Seans Paketi sayfası: kayıttan sonra paket onay ekranına geçilir.
// Geri butonları danışanın detay sayfasına döner.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, PackagePlus, Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alan, Secim, Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";
import { tlGoster } from "@/lib/bicim";

type FormVerisi = {
  hasta: { Id: number; AdSoyad: string };
  tedaviler: { SurecTedaviTuruId: number; TedaviAdi: string }[];
};

// Tutar biçimi: rakamlar, isteğe bağlı virgül/nokta ve en fazla 2 ondalık (ör. 1250 veya 1250,50)
const TUTAR_BICIMI = /^\d+([.,]\d{1,2})?$/;

export default function PaketEkle() {
  const { id } = useParams();
  const navigate = useNavigate();

  // Danışanın detay sayfası (geri dönüş adresi)
  const detayAdresi = `/danisanlar/${id}`;

  const [veri, setVeri] = useState<FormVerisi | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");

  // Form alanları
  const [tedaviId, setTedaviId] = useState("");
  const [seans, setSeans] = useState("");
  const [ucret, setUcret] = useState("");

  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  useEffect(() => {
    istek<FormVerisi>(`/paketler/yeni-form?hasta=${id}`)
      .then((v) => {
        setVeri(v);
        // Tek tedavi varsa otomatik seçilsin
        if (v.tedaviler.length === 1) setTedaviId(String(v.tedaviler[0].SurecTedaviTuruId));
      })
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [id]);

  // Ücret kutusu: sadece rakam, virgül ve nokta
  function ucretDegisti(deger: string) {
    setUcret(deger.replace(/[^\d.,]/g, ""));
  }

  // Seans başı ücret önizlemesi (sadece bilgi amaçlı)
  const seansSayi = Number(seans);
  const ucretSayi = Number(ucret.replace(",", "."));
  const seansBasi =
    seansSayi > 0 && ucret !== "" && TUTAR_BICIMI.test(ucret)
      ? Math.round((ucretSayi * 100) / seansSayi) / 100
      : null;

  async function kaydet() {
    // Ön kontroller (backend de aynılarını yapıyor)
    if (!tedaviId) return setHata("Paket için bir tedavi seçmelisiniz.");
    if (!Number.isInteger(seansSayi) || seansSayi < 1) return setHata("Toplam seans sayısı en az 1 olmalıdır.");
    if (seansSayi > 500) return setHata("Toplam seans sayısı en fazla 500 olabilir.");
    if (ucret !== "" && !TUTAR_BICIMI.test(ucret)) {
      return setHata("Paket ücreti geçersiz. Örnek: 2500 veya 2500,50");
    }

    setHata("");
    setKaydediliyor(true);
    try {
      const sonuc = await istek<{ Id: number }>("/paketler", {
        method: "POST",
        body: JSON.stringify({
          HastaId: Number(id),
          SurecTedaviTuruId: Number(tedaviId),
          ToplamSeans: seansSayi,
          // Boş bırakılırsa backend 0 kabul eder; virgül noktaya çevrilir
          PaketUcreti: ucret.replace(",", "."),
        }),
      });
      // Kayıttan sonra danışanın onaylayacağı ekrana geç
      navigate(`/paketler/${sonuc.Id}/onay`);
    } catch (e) {
      setHata((e as Error).message);
    } finally {
      setKaydediliyor(false);
    }
  }

  // ---------- YÜKLEME HATASI / YÜKLENİYOR ----------
  if (yuklemeHatasi) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Mesaj tur="hata">{yuklemeHatasi}</Mesaj>
        <Button variant="outline" asChild>
          <Link to={detayAdresi}>
            <ArrowLeft /> Geri Dön
          </Link>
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
          <h1 className="text-2xl font-bold">Yeni Seans Paketi</h1>
          <p className="text-muted-foreground">{veri.hasta.AdSoyad}</p>
        </div>
        <Button variant="outline" asChild>
          <Link to={detayAdresi}>
            <ArrowLeft /> Geri Dön
          </Link>
        </Button>
      </div>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      <Card>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              kaydet();
            }}
            className="space-y-5"
          >
            <Alan etiket="Tedavi" htmlFor="tedavi">
              <Secim id="tedavi" value={tedaviId} onChange={(e) => setTedaviId(e.target.value)} required>
                <option value="">Tedavi seçin</option>
                {veri.tedaviler.map((t) => (
                  <option key={t.SurecTedaviTuruId} value={String(t.SurecTedaviTuruId)}>
                    {t.TedaviAdi}
                  </option>
                ))}
              </Secim>
            </Alan>

            <div className="grid gap-5 sm:grid-cols-2">
              <Alan etiket="Toplam Seans" htmlFor="seans">
                <Input
                  id="seans"
                  inputMode="numeric"
                  placeholder="Örn. 10"
                  value={seans}
                  // Sadece rakam, en fazla 3 hane
                  onChange={(e) => setSeans(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  required
                />
              </Alan>

              <Alan etiket="Paket Ücreti (TL)" htmlFor="ucret">
                <Input
                  id="ucret"
                  inputMode="decimal"
                  placeholder="Örn. 2500 veya 2500,50"
                  value={ucret}
                  onChange={(e) => ucretDegisti(e.target.value)}
                />
              </Alan>
            </div>

            {/* Seans başı ücret önizlemesi */}
            {seansBasi !== null && (
              <p className="text-sm text-muted-foreground">
                Seans başı ücret: <strong className="text-foreground">{tlGoster(seansBasi)}</strong>
              </p>
            )}

            <p className="flex gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
              <Info className="h-4 w-4 shrink-0 text-primary" />
              <span>
                Ücret boş bırakılırsa 0 TL kaydedilir. Kayıttan sonra paket onay ekranı açılır; paket danışan
                onaylayana kadar seans düşümünde ve ödemede kullanılmaz.
              </span>
            </p>

            <Button type="submit" className="w-full" disabled={kaydediliyor}>
              <PackagePlus /> {kaydediliyor ? "Kaydediliyor..." : "Paketi Kaydet"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}