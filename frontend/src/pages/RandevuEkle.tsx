// Randevu Ekle sayfası: /randevular/yeni?hasta=8
// Danışanın aktif sürecindeki devam eden tedaviler arasından seçim yapılır.
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowLeft, UserRound, CalendarPlus, HeartPulse, CalendarClock, UserCog, Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Secim, Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";

type FormVerisi = {
  hasta: { Id: number; AdSoyad: string; FizyoterapistId: number | null };
  sureDakika: number;
  tedaviler: { SurecTedaviTuruId: number; TedaviAdi: string }[];
  fizyoterapistler: { Id: number; AdSoyad: string }[];
};

export default function RandevuEkle() {
  const navigate = useNavigate();
  const [parametreler] = useSearchParams();
  const hastaId = parametreler.get("hasta") ?? ""; // adresteki ?hasta=8

  const [veri, setVeri] = useState<FormVerisi | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");

  // Form alanları
  const [tedaviId, setTedaviId] = useState("");
  const [tarih, setTarih] = useState(""); // "YYYY-MM-DDTHH:mm"
  const [fizyoterapistId, setFizyoterapistId] = useState("");

  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  useEffect(() => {
    if (!hastaId) return;
    istek<FormVerisi>(`/randevular/yeni-form?hasta=${hastaId}`)
      .then((v) => {
        setVeri(v);
        // Tek tedavi varsa otomatik seç
        if (v.tedaviler.length === 1) setTedaviId(String(v.tedaviler[0].SurecTedaviTuruId));
        // Danışanın kendi fizyoterapisti aktifse önceden seçili gelsin (PHP ile aynı)
        if (v.hasta.FizyoterapistId && v.fizyoterapistler.some((f) => f.Id === v.hasta.FizyoterapistId)) {
          setFizyoterapistId(String(v.hasta.FizyoterapistId));
        }
      })
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [hastaId]);

  async function kaydet() {
    if (!veri) return;
    if (!tedaviId) return setHata("Lütfen bir tedavi seçin.");
    if (!tarih) return setHata("Lütfen randevu tarihi ve saatini seçin.");
    if (!fizyoterapistId) return setHata("Lütfen bir fizyoterapist seçin.");

    setHata("");
    setKaydediliyor(true);
    try {
      await istek("/randevular", {
        method: "POST",
        body: JSON.stringify({
          HastaId: veri.hasta.Id,
          SurecTedaviTuruId: Number(tedaviId),
          RandevuTarihi: tarih,
          FizyoterapistId: Number(fizyoterapistId),
        }),
      });
      navigate("/randevular", { state: { bilgi: `${veri.hasta.AdSoyad} için randevu oluşturuldu.` } });
    } catch (e) {
      setHata((e as Error).message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setKaydediliyor(false);
    }
  }

  // ---------- DANIŞAN SEÇİLMEMİŞ ----------
  if (!hastaId) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Mesaj tur="hata">
          Randevu eklemek için Danışan Listesi'nde danışanın ⋯ menüsünden "Randevu Ekle"yi seçin.
        </Mesaj>
        <Button variant="outline" asChild>
          <Link to="/danisanlar">
            <ArrowLeft /> Danışan Listesi
          </Link>
        </Button>
      </div>
    );
  }

  // ---------- YÜKLEME HATASI / YÜKLENİYOR ----------
  if (yuklemeHatasi) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Mesaj tur="hata">{yuklemeHatasi}</Mesaj>
        <Button variant="outline" asChild>
          <Link to="/danisanlar">
            <ArrowLeft /> Danışan Listesi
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
          <h1 className="text-2xl font-bold">Randevu Ekle</h1>
          <p className="text-muted-foreground">Danışan için yeni randevu oluşturun.</p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/danisanlar">
            <ArrowLeft /> Danışan Listesi
          </Link>
        </Button>
      </div>

      {/* ---------- DANIŞAN ---------- */}
      <Card>
        <CardContent className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <UserRound className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Randevu oluşturulan danışan</p>
            <p className="text-lg font-bold">{veri.hasta.AdSoyad}</p>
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
              <CalendarPlus className="h-4 w-4 text-primary" /> Randevu Bilgileri
            </h2>

            <div className="space-y-1.5">
              <label htmlFor="tedavi" className="flex items-center gap-2 text-sm font-medium">
                <HeartPulse className="h-4 w-4 text-primary" /> Tedavi Türü
              </label>
              <Secim id="tedavi" value={tedaviId} onChange={(e) => setTedaviId(e.target.value)} required>
                <option value="">Tedavi seçiniz</option>
                {veri.tedaviler.map((t) => (
                  <option key={t.SurecTedaviTuruId} value={String(t.SurecTedaviTuruId)}>
                    {t.TedaviAdi}
                  </option>
                ))}
              </Secim>
              <p className="text-xs text-muted-foreground">
                Yalnızca danışanın bu süreçte devam eden tedavileri gösterilir.
              </p>
            </div>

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
                  </option>
                ))}
              </Secim>
            </div>

            <p className="flex gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
              <Info className="h-4 w-4 shrink-0 text-primary" />
              <span>
                Randevu süresi {veri.sureDakika} dakikadır. Fizyoterapistin veya aynı tedavi alanının bu
                süre içinde başka bir randevusu varsa kayıt yapılmaz.
              </span>
            </p>

            <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
              <Button variant="outline" asChild>
                <Link to="/danisanlar">İptal</Link>
              </Button>
              <Button type="submit" disabled={kaydediliyor}>
                {kaydediliyor ? "Kaydediliyor..." : "Randevuyu Kaydet"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}