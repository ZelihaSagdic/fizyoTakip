// Randevu Düzenle sayfası: tarih/saat ve fizyoterapist değiştirilir (tedavi türü değişmez).
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, UserRound, Activity, CalendarClock, UserCog, PencilLine } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Secim, Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";

type FormVerisi = {
  randevu: {
    Id: number;
    HastaId: number;
    AdSoyad: string;
    TedaviAdi: string | null;
    RandevuTarihi: string; // "YYYY-MM-DDTHH:mm"
    SureDakika: number;
    FizyoterapistId: number | null;
    Durum: string;
  };
  fizyoterapistler: { Id: number; AdSoyad: string; Aktif: boolean }[];
};

export default function RandevuDuzenle() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [veri, setVeri] = useState<FormVerisi | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");

  const [tarih, setTarih] = useState("");
  const [fizyoterapistId, setFizyoterapistId] = useState("");

  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  // Mevcut bilgilerle formu doldur
  useEffect(() => {
    istek<FormVerisi>(`/randevular/${id}`)
      .then((v) => {
        setVeri(v);
        setTarih(v.randevu.RandevuTarihi);
        setFizyoterapistId(v.randevu.FizyoterapistId ? String(v.randevu.FizyoterapistId) : "");
      })
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [id]);

  async function kaydet() {
    if (!veri) return;
    if (!tarih) return setHata("Lütfen randevu tarihi ve saatini seçin.");
    if (!fizyoterapistId) return setHata("Lütfen bir fizyoterapist seçin.");

    setHata("");
    setKaydediliyor(true);
    try {
      await istek(`/randevular/${id}`, {
        method: "PUT",
        body: JSON.stringify({ RandevuTarihi: tarih, FizyoterapistId: Number(fizyoterapistId) }),
      });
      navigate("/randevular", { state: { bilgi: `${veri.randevu.AdSoyad} randevusu güncellendi.` } });
    } catch (e) {
      setHata((e as Error).message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setKaydediliyor(false);
    }
  }

  if (yuklemeHatasi) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Mesaj tur="hata">{yuklemeHatasi}</Mesaj>
        <Button variant="outline" asChild>
          <Link to="/randevular">
            <ArrowLeft /> Randevular
          </Link>
        </Button>
      </div>
    );
  }
  if (!veri) return <p className="text-muted-foreground">Yükleniyor...</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Randevu Düzenle</h1>
          <p className="text-muted-foreground">Randevunun tarih, saat ve fizyoterapist bilgisini güncelleyin.</p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/randevular">
            <ArrowLeft /> Randevular
          </Link>
        </Button>
      </div>

      {/* ---------- ÖZET ---------- */}
      <Card>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <UserRound className="h-3.5 w-3.5 text-primary" /> Danışan
            </p>
            <p className="font-bold">{veri.randevu.AdSoyad}</p>
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Activity className="h-3.5 w-3.5 text-primary" /> Tedavi Türü
            </p>
            <span className="inline-block rounded-full bg-primary/10 px-2.5 py-0.5 text-sm font-medium text-primary">
              {veri.randevu.TedaviAdi ?? "Tedavi Türü Yok"}
            </span>
          </div>
        </CardContent>
      </Card>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      {/* ---------- FORM ---------- */}
      <Card>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              kaydet();
            }}
            className="space-y-5"
          >
            <h2 className="flex items-center gap-2 border-b pb-2 font-semibold">
              <PencilLine className="h-4 w-4 text-primary" /> Randevu Bilgileri
            </h2>

            <div className="space-y-1.5">
              <label htmlFor="tarih" className="flex items-center gap-2 text-sm font-medium">
                <CalendarClock className="h-4 w-4 text-primary" /> Randevu Tarihi ve Saati
              </label>
              <Input
                id="tarih"
                type="datetime-local"
                className="bg-background"
                value={tarih}
                onChange={(e) => setTarih(e.target.value)}
                required
              />
              <p className="text-xs text-muted-foreground">Randevu süresi: {veri.randevu.SureDakika} dakika.</p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="fizyoterapist" className="flex items-center gap-2 text-sm font-medium">
                <UserCog className="h-4 w-4 text-primary" /> Fizyoterapist
              </label>
              <Secim
                id="fizyoterapist"
                value={fizyoterapistId}
                onChange={(e) => setFizyoterapistId(e.target.value)}
                required
              >
                <option value="">Fizyoterapist seçiniz</option>
                {veri.fizyoterapistler.map((f) => (
                  <option key={f.Id} value={String(f.Id)}>
                    {f.AdSoyad}
                    {!f.Aktif && " (Pasif)"}
                  </option>
                ))}
              </Secim>
              <p className="text-xs text-muted-foreground">
                Mevcut fizyoterapist pasif durumdaysa mevcut atama korunabilir.
              </p>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
              <Button variant="outline" asChild>
                <Link to="/randevular">Vazgeç</Link>
              </Button>
              <Button type="submit" disabled={kaydediliyor}>
                {kaydediliyor ? "Kaydediliyor..." : "Değişiklikleri Kaydet"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}