// Saat Takas sayfası: aynı gün içindeki iki randevunun saatleri yer değiştirir.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  ArrowLeftRight,
  CalendarCheck,
  UserRound,
  Clock,
  UserCog,
  Activity,
  CalendarX,
  TriangleAlert,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Secim, Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";
import { saatGoster } from "@/lib/bicim";
import { useOnay } from "@/lib/onay"; // temalı onay penceresi (window.confirm yerine)

type TakasRandevu = {
  Id: number;
  AdSoyad: string;
  RandevuTarihi: string;
  TedaviAdi: string | null;
  FizyoterapistAdi: string | null;
};

type FormVerisi = {
  randevu: TakasRandevu & { Durum: string };
  digerRandevular: TakasRandevu[];
};

export default function RandevuTakas() {
  const { id } = useParams();
  const navigate = useNavigate();
  // Onay penceresi (hook'lar erken return'lerden önce çağrılmalı)
  const onayla = useOnay();

  const [veri, setVeri] = useState<FormVerisi | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");
  const [ikinciId, setIkinciId] = useState("");
  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  useEffect(() => {
    istek<FormVerisi>(`/randevular/${id}/takas`)
      .then(setVeri)
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [id]);

  async function takasEt() {
    if (!veri) return;
    if (!ikinciId) return setHata("Lütfen takas edilecek randevuyu seçin.");
    const ikinci = veri.digerRandevular.find((d) => String(d.Id) === ikinciId);

    // Onay penceresi: Vazgeç / Esc / dışarı tıklama → hiçbir şey yapma
    const tamam = await onayla({
      baslik: "Saatleri takas et",
      mesaj:
        `${veri.randevu.AdSoyad} (${veri.randevu.RandevuTarihi.slice(11, 16)}) ile ` +
        `${ikinci?.AdSoyad ?? ""} (${ikinci?.RandevuTarihi.slice(11, 16) ?? ""}) randevularının saatleri değiştirilecek. Onaylıyor musunuz?`,
      onayMetni: "Takas Et",
    });
    if (!tamam) return;

    setHata("");
    setKaydediliyor(true);
    try {
      await istek(`/randevular/${id}/takas`, {
        method: "POST",
        body: JSON.stringify({ IkinciRandevuId: Number(ikinciId) }),
      });
      navigate("/randevular", {
        state: { bilgi: `${veri.randevu.AdSoyad} ve ${ikinci?.AdSoyad ?? ""} randevularının saatleri takas edildi.` },
      });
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

  const iptalMi = veri.randevu.Durum === "İptal Etti";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Saat Takas</h1>
          <p className="text-muted-foreground">Aynı gün içindeki iki randevunun saatini güvenli şekilde değiştirin.</p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/randevular">
            <ArrowLeft /> Randevular
          </Link>
        </Button>
      </div>

      {/* ---------- SEÇİLEN RANDEVU ---------- */}
      <Card>
        <CardContent className="space-y-4">
          <h2 className="flex items-center gap-2 border-b pb-2 font-semibold">
            <CalendarCheck className="h-4 w-4 text-primary" /> Seçilen Randevu
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <UserRound className="h-3.5 w-3.5 text-primary" /> Danışan
              </p>
              <p className="font-bold">{veri.randevu.AdSoyad}</p>
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Clock className="h-3.5 w-3.5 text-primary" /> Mevcut Randevu
              </p>
              <p className="font-bold">{saatGoster(veri.randevu.RandevuTarihi)}</p>
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <UserCog className="h-3.5 w-3.5 text-primary" /> Fizyoterapist
              </p>
              <p className="font-bold">{veri.randevu.FizyoterapistAdi ?? "-"}</p>
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Activity className="h-3.5 w-3.5 text-primary" /> Tedavi Türü
              </p>
              <span className="inline-block rounded-full bg-primary/10 px-2.5 py-0.5 text-sm font-medium text-primary">
                {veri.randevu.TedaviAdi ?? "-"}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      {iptalMi ? (
        // İptal edilmiş randevu takas edilemez
        <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <p>Bu randevu iptal edilmiş. İptal edilmiş randevular takas edilemez.</p>
        </div>
      ) : veri.digerRandevular.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 text-center">
            <CalendarX className="mx-auto h-8 w-8 text-amber-600" />
            <p className="font-semibold">Takas edilebilecek randevu bulunamadı</p>
            <p className="text-sm text-muted-foreground">Aynı gün içinde takas edilebilecek başka bir randevu bulunmuyor.</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                takasEt();
              }}
              className="space-y-5"
            >
              <h2 className="flex items-center gap-2 border-b pb-2 font-semibold">
                <ArrowLeftRight className="h-4 w-4 text-primary" /> Takas Edilecek Randevu
              </h2>

              <div className="space-y-1.5">
                <label htmlFor="ikinci" className="text-sm font-medium">
                  Saatini takas edeceğiniz randevu
                </label>
                <Secim id="ikinci" value={ikinciId} onChange={(e) => setIkinciId(e.target.value)} required>
                  <option value="">Randevu seçiniz</option>
                  {veri.digerRandevular.map((d) => (
                    <option key={d.Id} value={String(d.Id)}>
                      {d.RandevuTarihi.slice(11, 16)} · {d.AdSoyad} · {d.FizyoterapistAdi ?? "Fizyoterapist belirtilmemiş"}
                      {d.TedaviAdi && ` · ${d.TedaviAdi}`}
                    </option>
                  ))}
                </Secim>
                <p className="text-xs text-muted-foreground">
                  Seçtiğiniz iki randevunun yalnızca saatleri birbiriyle değiştirilecektir.
                </p>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
                <Button variant="outline" asChild>
                  <Link to="/randevular">Vazgeç</Link>
                </Button>
                <Button type="submit" disabled={kaydediliyor}>
                  <ArrowLeftRight /> {kaydediliyor ? "Takas ediliyor..." : "Saatleri Takas Et"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}