// Yeni Süreç Başlat sayfası: süreci tamamlanmış danışan için yeni tedavi süreci açar.
// Korunmuş hak varsa aktarım ekranına, yoksa danışanın detay sayfasına gidilir.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, UserRound, UserCog, ClipboardList, Info, PlayCircle, Phone, TriangleAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Secim, Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";

type FormVerisi = {
  hasta: { Id: number; AdSoyad: string; Telefon: string };
  fizyoterapistler: { Id: number; AdSoyad: string }[];
  tedaviTurleri: { Id: number; TedaviAdi: string }[];
};

type KayitSonucu = { Id: number; surecId: number; korunmusHakSayisi: number; korunmusSeansSayisi: number };

// Uyarı kutusu (aktif fizyoterapist / tedavi yoksa)
function Uyari({ baslik, aciklama }: { baslik: string; aciklama: string }) {
  return (
    <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <p className="font-semibold">{baslik}</p>
        <p>{aciklama}</p>
      </div>
    </div>
  );
}

export default function YeniSurec() {
  const { id } = useParams();
  const navigate = useNavigate();

  // Danışanın detay sayfası (geri dönüş adresi)
  const detayAdresi = `/danisanlar/${id}`;

  const [veri, setVeri] = useState<FormVerisi | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");

  // Form alanları
  const [fizyoterapistId, setFizyoterapistId] = useState("");
  const [secilenTedaviler, setSecilenTedaviler] = useState<number[]>([]);

  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  // Danışan bilgisi + aktif fizyoterapistler + aktif tedaviler
  useEffect(() => {
    istek<FormVerisi>(`/surecler/${id}/yeni-surec`)
      .then(setVeri)
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [id]);

  // Tedavi kutusu işaretlenince listeye ekle, kaldırılınca çıkar
  function tedaviSec(tedaviId: number) {
    setSecilenTedaviler((onceki) =>
      onceki.includes(tedaviId) ? onceki.filter((x) => x !== tedaviId) : [...onceki, tedaviId]
    );
  }

  async function kaydet() {
    if (!veri) return;
    // Ön kontroller (backend de aynılarını yapıyor)
    if (!fizyoterapistId) return setHata("Lütfen bir fizyoterapist seçin.");
    if (secilenTedaviler.length === 0) return setHata("Lütfen en az bir tedavi türü seçin.");

    setHata("");
    setKaydediliyor(true);
    try {
      const sonuc = await istek<KayitSonucu>(`/surecler/${id}/yeni-surec`, {
        method: "POST",
        body: JSON.stringify({
          FizyoterapistId: Number(fizyoterapistId),
          TedaviTuruIdleri: secilenTedaviler,
        }),
      });

      const mesaj = `${veri.hasta.AdSoyad} için yeni süreç başlatıldı.`;

      // Aktarılabilecek korunmuş seans hakkı varsa doğrudan aktarım ekranına git
      if (sonuc.korunmusHakSayisi > 0) {
        navigate(`/danisanlar/${id}/korunmus-aktar`, { state: { bilgi: mesaj } });
        return;
      }
      // Korunmuş hak yoksa danışanın detay sayfasına git
      navigate(detayAdresi, { state: { bilgi: mesaj } });
    } catch (e) {
      setHata((e as Error).message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setKaydediliyor(false);
    }
  }

  // ---------- YÜKLEME HATASI / YÜKLENİYOR ----------
  if (yuklemeHatasi) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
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
    <div className="mx-auto max-w-3xl space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Yeni Süreç Başlat</h1>
          <p className="text-muted-foreground">Tamamlanmış danışan için yeni bir tedavi dönemi oluşturun.</p>
        </div>
        <Button variant="outline" asChild>
          <Link to={detayAdresi}>
            <ArrowLeft /> Geri Dön
          </Link>
        </Button>
      </div>

      {/* ---------- DANIŞAN BİLGİSİ ---------- */}
      <Card>
        <CardContent className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <UserRound className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Danışan</p>
            <p className="text-lg font-bold">{veri.hasta.AdSoyad}</p>
            {veri.hasta.Telefon && (
              <p className="flex items-center gap-1 text-sm text-muted-foreground">
                <Phone className="h-3.5 w-3.5" /> {veri.hasta.Telefon}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      {veri.fizyoterapistler.length === 0 ? (
        <Uyari
          baslik="Aktif fizyoterapist bulunamadı."
          aciklama="Önce Ayarlar bölümünden aktif bir fizyoterapist ekleyin."
        />
      ) : veri.tedaviTurleri.length === 0 ? (
        <Uyari
          baslik="Aktif tedavi türü bulunamadı."
          aciklama="Önce Ayarlar bölümünden aktif bir tedavi türü ekleyin."
        />
      ) : (
        <Card>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                kaydet();
              }}
              className="space-y-8"
            >
              {/* ========== FİZYOTERAPİST ========== */}
              <section>
                <h2 className="mb-4 flex items-center gap-2 border-b pb-2 font-semibold">
                  <UserCog className="h-4 w-4 text-primary" /> Fizyoterapist
                </h2>
                <div className="space-y-1.5">
                  <label htmlFor="fizyoterapist" className="text-sm font-medium">
                    Yeni süreçten sorumlu fizyoterapist
                  </label>
                  <Secim
                    id="fizyoterapist"
                    value={fizyoterapistId}
                    onChange={(e) => setFizyoterapistId(e.target.value)}
                    required
                  >
                    <option value="">Fizyoterapist seçin</option>
                    {veri.fizyoterapistler.map((f) => (
                      <option key={f.Id} value={String(f.Id)}>
                        {f.AdSoyad}
                      </option>
                    ))}
                  </Secim>
                </div>
              </section>

              {/* ========== TEDAVİLER ========== */}
              <section>
                <h2 className="mb-4 flex items-center gap-2 border-b pb-2 font-semibold">
                  <ClipboardList className="h-4 w-4 text-primary" /> Yeni Süreç Tedavileri
                </h2>
                <div className="grid gap-2 sm:grid-cols-2">
                  {veri.tedaviTurleri.map((t) => (
                    // has-[:checked]: içindeki kutu işaretliyse kartın rengi değişir
                    <label
                      key={t.Id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border bg-background px-3 py-2.5 text-sm font-medium transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={secilenTedaviler.includes(t.Id)}
                        onChange={() => tedaviSec(t.Id)}
                      />
                      {t.TedaviAdi}
                    </label>
                  ))}
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Info className="h-3.5 w-3.5" />
                  Bu süreçte bir veya birden fazla tedavi seçebilirsiniz.
                </p>
              </section>

              {/* ========== BİLGİLENDİRME ========== */}
              <p className="flex gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
                <Info className="h-4 w-4 shrink-0 text-primary" />
                <span>
                  <strong>Geçmiş kayıtlar korunacaktır.</strong> Bu işlem aynı danışan için tamamen yeni
                  bir tedavi süreci başlatır. Varsa geçmiş süreçten korunmuş uygun seans hakları kontrol
                  edilir.
                </span>
              </p>

              {/* ========== BUTON ========== */}
              <Button type="submit" className="w-full" disabled={kaydediliyor}>
                <PlayCircle /> {kaydediliyor ? "Başlatılıyor..." : "Yeni Süreci Başlat"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}