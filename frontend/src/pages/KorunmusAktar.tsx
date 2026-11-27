// Korunmuş Seans Aktarımı: önceki süreçten korunan seans haklarını yeni sürece aktarır.
// İşlemden sonra ve Geri'de danışanın detay sayfasına dönülür.
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ArrowLeft, ArrowRightLeft, Clock, Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";

type KorunmusVerisi = {
  hasta: { Id: number; AdSoyad: string };
  gruplar: { TedaviAdi: string; SeansSayisi: number }[];
};

export default function KorunmusAktar() {
  const { id } = useParams();
  const navigate = useNavigate();

  // Yeni Süreç sayfasından gelirken gönderilen mesaj
  const konum = useLocation();
  const bilgi = (konum.state as { bilgi?: string } | null)?.bilgi ?? "";

  const [veri, setVeri] = useState<KorunmusVerisi | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");
  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  // Danışanın detay sayfası (geri dönüş adresi)
  const detayAdresi = `/danisanlar/${id}`;

  useEffect(() => {
    istek<KorunmusVerisi>(`/paketler/korunmus?hasta=${id}`)
      .then(setVeri)
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [id]);

  async function aktar() {
    setHata("");
    setKaydediliyor(true);
    try {
      const sonuc = await istek<{ Id: number; aktarilanSeans: number }>("/paketler/korunmus-aktar", {
        method: "POST",
        body: JSON.stringify({ HastaId: Number(id) }),
      });
      navigate(detayAdresi, {
        state: { bilgi: `${sonuc.aktarilanSeans} seanslık korunmuş hak yeni sürece aktarıldı.` },
      });
    } catch (e) {
      setHata((e as Error).message);
    } finally {
      setKaydediliyor(false);
    }
  }

  // Haklar silinmez, bekler; daha sonra Seans Paketleri sayfasından aktarılabilir
  function simdilikAktarma() {
    navigate(detayAdresi, {
      state: {
        bilgi:
          "Korunmuş seans hakları bekletiliyor. İstediğiniz zaman Seans Paketleri sayfasından aktarabilirsiniz.",
      },
    });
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

  const toplam = veri.gruplar.reduce((t, g) => t + g.SeansSayisi, 0);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div>
        <h1 className="text-2xl font-bold">Korunmuş Seans Aktarımı</h1>
        <p className="text-muted-foreground">{veri.hasta.AdSoyad}</p>
      </div>

      {bilgi && <Mesaj tur="basari">{bilgi}</Mesaj>}
      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      {veri.gruplar.length === 0 ? (
        <>
          <Card>
            <CardContent className="text-muted-foreground">
              Aktarılabilecek korunmuş seans hakkı bulunamadı.
            </CardContent>
          </Card>
          <Button variant="outline" asChild>
            <Link to={detayAdresi}>
              <ArrowLeft /> Danışan Detayı
            </Link>
          </Button>
        </>
      ) : (
        <Card>
          <CardContent className="space-y-5">
            <p className="text-sm">
              Danışanın önceki süreçten korunan <strong>{toplam} seanslık</strong> hakkı var. Yeni süreçte
              aynı tedaviler devam ettiği için aşağıdaki haklar aktarılabilir:
            </p>

            {/* Tedaviye göre korunmuş seanslar */}
            <ul className="divide-y rounded-lg border bg-background text-sm">
              {veri.gruplar.map((g) => (
                <li key={g.TedaviAdi} className="flex items-center justify-between px-3 py-2.5">
                  <span className="font-medium">{g.TedaviAdi}</span>
                  <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                    {g.SeansSayisi} seans
                  </span>
                </li>
              ))}
            </ul>

            <p className="flex gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
              <Info className="h-4 w-4 shrink-0 text-primary" />
              <span>
                Her hak için yeni süreçte 0 TL'lik onaylı bir devir paketi oluşturulur. Eski paketler ve
                ödemeleri olduğu gibi kalır.
              </span>
            </p>

            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="outline" onClick={simdilikAktarma} disabled={kaydediliyor}>
                <Clock /> Şimdilik Aktarma
              </Button>
              <Button onClick={aktar} disabled={kaydediliyor}>
                <ArrowRightLeft /> {kaydediliyor ? "Aktarılıyor..." : "Seansları Aktar"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}