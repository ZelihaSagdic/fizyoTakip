// Süreci Tamamla sayfası.
// Üstte bu süreçteki tedaviler (tamamla / yeniden aç), altta duruma göre:
// devam eden tedavi uyarısı, borç uyarısı, kalan seans kararı veya tamamlama onayı.
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  CircleCheck,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Info,
  Hourglass,
  Wallet,
  ClipboardList,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";
import { saatGoster, tlGoster } from "@/lib/bicim";
import { useOnay } from "@/lib/onay"; // temalı onay penceresi (window.confirm yerine)

type KalanPaket = { PaketId: number; SurecTedaviTuruId: number; TedaviAdi: string; KalanSeans: number };

type TamamlamaBilgisi = {
  hasta: { Id: number; AdSoyad: string };
  surecId: number;
  devamEdenTedaviler: string[];
  kalanBorc: number;
  kalanPaketler: KalanPaket[];
  toplamKalanSeans: number;
};

type TedaviDonemi = {
  Id: number;
  TedaviAdi: string;
  Aktif: boolean;
  DevamEdiyor: boolean;
  YenidenAcilabilir: boolean;
  BaslangicTarihi: string | null;
  BitisTarihi: string | null;
};

export default function SurecTamamla() {
  const { id } = useParams(); // adresteki danışan numarası
  const navigate = useNavigate();
  // Onay penceresi (hook'lar erken return'lerden önce çağrılmalı)
  const onayla = useOnay();

  const [bilgi, setBilgi] = useState<TamamlamaBilgisi | null>(null);
  const [donemler, setDonemler] = useState<TedaviDonemi[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");

  const [hata, setHata] = useState("");
  const [basari, setBasari] = useState("");
  const [isleniyor, setIsleniyor] = useState(false); // butonlar çift tıklanmasın

  // Süreç bilgisini ve tedavi dönemlerini (yeniden) yükler
  const yukle = useCallback(async () => {
    try {
      const [b, d] = await Promise.all([
        istek<TamamlamaBilgisi>(`/surecler/${id}/tamamlama-bilgisi`),
        istek<TedaviDonemi[]>(`/surecler/${id}/tedaviler`),
      ]);
      setBilgi(b);
      setDonemler(d);
      setYuklemeHatasi("");
    } catch (e) {
      setYuklemeHatasi((e as Error).message);
    } finally {
      setYukleniyor(false);
    }
  }, [id]);

  useEffect(() => {
    yukle();
  }, [yukle]);

  // Tedavi tamamla / yeniden aç ortak akışı: işlemi yap, mesaj göster, listeyi yenile
  async function tedaviIslemi(adres: string, basariMesaji: string) {
    setHata("");
    setBasari("");
    setIsleniyor(true);
    try {
      await istek(adres, { method: "POST" });
      setBasari(basariMesaji);
      await yukle();
    } catch (e) {
      setHata((e as Error).message);
    } finally {
      setIsleniyor(false);
    }
  }

  async function tedaviTamamla(d: TedaviDonemi) {
    const tamam = await onayla({
      baslik: "Tedaviyi tamamla",
      mesaj: `${d.TedaviAdi} tedavisini tamamlamak istediğinize emin misiniz?`,
      onayMetni: "Tamamla",
    });
    if (!tamam) return; // Vazgeç → hiçbir şey yapma
    tedaviIslemi(`/surecler/tedavi/${d.Id}/tamamla`, `${d.TedaviAdi} tedavisi tamamlandı.`);
  }

  async function tedaviYenidenAc(d: TedaviDonemi) {
    const tamam = await onayla({
      baslik: "Tedaviyi yeniden aç",
      mesaj: `${d.TedaviAdi} tedavisini yeniden açmak istediğinize emin misiniz?`,
      onayMetni: "Yeniden Aç",
    });
    if (!tamam) return;
    tedaviIslemi(`/surecler/tedavi/${d.Id}/yeniden-ac`, `${d.TedaviAdi} tedavisi yeniden açıldı.`);
  }

  // Süreci tamamla. karar: kalan seans yoksa "", varsa "koru" veya "iptal"
  async function surecTamamla(karar: "" | "koru" | "iptal") {
    if (!bilgi) return;

    // Karara göre onay penceresi; seans iptali geri alınamaz → kırmızı buton
    const onay =
      karar === "iptal"
        ? {
            baslik: "Kalan seansları iptal et",
            mesaj: "Kalan seans hakları İPTAL edilecek ve süreç tamamlanacak. Emin misiniz?",
            onayMetni: "İptal Et ve Tamamla",
            tehlikeli: true,
          }
        : karar === "koru"
          ? {
              baslik: "Kalan seansları koru",
              mesaj: "Kalan seans hakları korunacak ve süreç tamamlanacak. Onaylıyor musunuz?",
              onayMetni: "Koru ve Tamamla",
            }
          : {
              baslik: "Süreci tamamla",
              mesaj: `${bilgi.hasta.AdSoyad} adlı danışanın sürecini tamamlamak istediğinize emin misiniz?`,
              onayMetni: "Süreci Tamamla",
            };
    if (!(await onayla(onay))) return;

    setHata("");
    setBasari("");
    setIsleniyor(true);
    try {
      await istek(`/surecler/${id}/tamamla`, {
        method: "POST",
        body: JSON.stringify({ seansKarari: karar }),
      });
      // Başarılı: Tamamlanan Danışanlar sayfasına mesajla git
      navigate("/tamamlanan", {
        state: { bilgi: `${bilgi.hasta.AdSoyad} adlı danışanın süreci tamamlandı.` },
      });
    } catch (e) {
      setHata((e as Error).message);
      setIsleniyor(false);
      await yukle(); // arada durum değiştiyse ekran güncellensin
    }
  }

  // ---------- YÜKLENİYOR / YÜKLEME HATASI ----------
  if (yukleniyor) return <p className="text-muted-foreground">Yükleniyor...</p>;

  if (yuklemeHatasi || !bilgi) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Mesaj tur="hata">{yuklemeHatasi || "Bilgiler alınamadı."}</Mesaj>
        <Button variant="outline" asChild>
          <Link to="/danisanlar">
            <ArrowLeft /> Danışan Listesine Dön
          </Link>
        </Button>
      </div>
    );
  }

  const devamEdenVar = bilgi.devamEdenTedaviler.length > 0;
  const borcVar = bilgi.kalanBorc > 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Süreci Tamamla</h1>
          <p className="text-muted-foreground">{bilgi.hasta.AdSoyad}</p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/danisanlar">
            <ArrowLeft /> Danışan Listesi
          </Link>
        </Button>
      </div>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}
      {basari && <Mesaj tur="basari">{basari}</Mesaj>}

      {/* ---------- BU SÜREÇTEKİ TEDAVİLER ---------- */}
      <Card>
        <CardContent className="space-y-3">
          <h2 className="flex items-center gap-2 border-b pb-2 font-semibold">
            <ClipboardList className="h-4 w-4 text-primary" /> Bu Süreçteki Tedaviler
          </h2>

          {donemler.length === 0 ? (
            <p className="text-sm text-muted-foreground">Bu süreçte tedavi kaydı yok.</p>
          ) : (
            donemler.map((d) => (
              <div
                key={d.Id}
                className="flex flex-col gap-2 rounded-lg border bg-background px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium">
                    {d.TedaviAdi}
                    {d.DevamEdiyor ? (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                        Devam ediyor
                      </span>
                    ) : (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        Tamamlandı
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Başlangıç: {saatGoster(d.BaslangicTarihi)}
                    {d.BitisTarihi && ` · Bitiş: ${saatGoster(d.BitisTarihi)}`}
                  </p>
                </div>

                {d.DevamEdiyor ? (
                  <Button size="sm" disabled={isleniyor} onClick={() => tedaviTamamla(d)}>
                    <CircleCheck /> Tedaviyi Tamamla
                  </Button>
                ) : d.YenidenAcilabilir ? (
                  <Button size="sm" variant="outline" disabled={isleniyor} onClick={() => tedaviYenidenAc(d)}>
                    <RotateCcw /> Yeniden Aç
                  </Button>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* ---------- DURUMA GÖRE ALT BÖLÜM ---------- */}
      {devamEdenVar ? (
        // 1. Devam eden tedavi varsa süreç kapanamaz
        <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Süreç henüz tamamlanamaz</p>
            <p>
              Devam eden tedaviler: <strong>{bilgi.devamEdenTedaviler.join(", ")}</strong>. Önce
              yukarıdan bu tedavileri <strong>Tedaviyi Tamamla</strong> ile kapatın.
            </p>
          </div>
        </div>
      ) : borcVar ? (
        // 2. Ödenmemiş borç varsa süreç kapanamaz
        <div className="flex gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <Wallet className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Ödenmemiş borç var</p>
            <p className="my-1 text-xl font-bold">{tlGoster(bilgi.kalanBorc)}</p>
            <p>Süreci tamamlamadan önce danışanın kalan ödemelerini tamamlayın.</p>
          </div>
        </div>
      ) : bilgi.toplamKalanSeans > 0 ? (
        // 3. Kullanılmamış seans varsa Koru / İptal kararı
        <Card>
          <CardContent className="space-y-4">
            <h2 className="flex items-center gap-2 border-b pb-2 font-semibold">
              <Hourglass className="h-4 w-4 text-primary" /> Kullanılmamış Seanslar Var
            </h2>

            <div className="flex items-center justify-between rounded-lg border border-primary/20 bg-primary/5 px-4 py-3">
              <span className="text-sm font-medium text-muted-foreground">Toplam Kullanılmamış Seans</span>
              <span className="text-lg font-bold text-primary">{bilgi.toplamKalanSeans} seans</span>
            </div>

            <div className="space-y-2">
              {bilgi.kalanPaketler.map((p) => (
                <div
                  key={p.PaketId}
                  className="flex items-center justify-between rounded-lg border bg-background px-3 py-2.5"
                >
                  <div>
                    <p className="font-medium">{p.TedaviAdi}</p>
                    <p className="text-xs text-muted-foreground">Paket #{p.PaketId}</p>
                  </div>
                  <span className="rounded-md bg-primary/10 px-2 py-1 text-sm font-semibold text-primary">
                    {p.KalanSeans} seans
                  </span>
                </div>
              ))}
            </div>

            <p className="flex gap-2 rounded-md bg-primary/5 p-3 text-xs text-muted-foreground">
              <Info className="h-4 w-4 shrink-0 text-primary" />
              <span>
                <strong>Koru</strong> seçeneği kalan hakları gelecekteki uygun bir tedavi sürecinde
                kullanılmak üzere saklar. <strong>İptal Et</strong> seçeneği bu kalan hakları sonlandırır.
              </span>
            </p>

            <div className="grid gap-2 sm:grid-cols-2">
              <Button disabled={isleniyor} onClick={() => surecTamamla("koru")}>
                <ShieldCheck /> Kalan Seansları Koru
              </Button>
              <Button variant="destructive" disabled={isleniyor} onClick={() => surecTamamla("iptal")}>
                <Trash2 /> Kalan Seansları İptal Et
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        // 4. Her şey uygun: tamamlama onayı
        <Card>
          <CardContent className="space-y-4">
            <p className="flex gap-2 text-sm text-muted-foreground">
              <CircleCheck className="h-5 w-5 shrink-0 text-primary" />
              Devam eden tedavi, borç veya kullanılmamış seans yok. Süreç tamamlanabilir. Danışan
              "Tamamlanan Danışanlar" bölümüne taşınacak.
            </p>
            <Button className="w-full" disabled={isleniyor} onClick={() => surecTamamla("")}>
              <CircleCheck /> Süreci Tamamla
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}