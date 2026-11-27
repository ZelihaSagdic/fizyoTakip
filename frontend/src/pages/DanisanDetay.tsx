// Danışan Detay sayfası: danışan bilgileri, aktif tedaviler, yaklaşan randevular,
// süreç geçmişi, tedavi bazlı paket / ödeme özeti, Pilates ölçümleri ve gelişim grafikleri.
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  CalendarPlus,
  CalendarDays,
  Package,
  PackagePlus,
  Pencil,
  CircleCheck,
  RotateCcw,
  Wallet,
  Ruler,
  Phone,
  HeartPulse,
  ClipboardList,
  RefreshCw,
  Hourglass,
  PlayCircle,
  Minus,
  Plus,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Mesaj } from "@/components/FormParcalari";
import { OzetKutusu } from "@/components/OzetKutusu";
import { PilatesGrafikleri } from "@/components/PilatesGrafikleri";
import { istek } from "@/lib/api";
import { tarihGoster, saatGoster, tlGoster } from "@/lib/bicim";
import { useOnay } from "@/lib/onay"; // temalı onay penceresi (window.confirm yerine)

// ---------- BACKEND'DEN GELEN YAPILAR ----------
type Odeme = {
  Id: number;
  PaketId: number;
  Tutar: number;
  OdemeTarihi: string | null; // "YYYY-MM-DDTHH:mm"
  OdemeTuru: string | null;
};

type TedaviPaketi = {
  SurecTedaviTuruId: number;
  TedaviAdi: string;
  TedaviBaslangicTarihi: string | null;
  TedaviDevamEdiyor: boolean;
  OnayliToplamSeans: number;
  KullanilanSeans: number;
  KalanSeans: number;
  ElleDusulen: number; // YENİ: elle düşülmüş, iade edilebilir seans sayısı
  OnayliTutar: number;
  Odenen: number;
  KalanBorc: number;
  OdemePaketId: number | null; // borcu olan en eski onaylı paket
  DevirVar: boolean;
  BekleyenPaketler: { Id: number; ToplamSeans: number; PaketUcreti: number }[];
  BekleyenSeans: number;
  BekleyenTutar: number;
  Odemeler: Odeme[];
};

// Elle seans işlemi türü: "dus" = seans düş, "iade" = elle düşüleni geri al
type ElleIslem = "dus" | "iade";

// Yaklaşan randevu (bugün ve sonrası, iptaller hariç)
type YaklasanRandevu = {
  Id: number;
  Saat: string | null; // "YYYY-MM-DDTHH:mm"
  FizyoterapistAdi: string | null;
  TedaviAdi: string | null;
  Durum: string; // Bekliyor / Geldi / Gelmedi / Ertelendi
  HastaOnayi: string | null; // null = Bekleniyor, Geleceğim, Gelemeyeceğim
};

// Backend en fazla bu kadar randevu gönderiyor (hastaYonetimi.ts'teki YAKLASAN_RANDEVU_SINIRI ile aynı)
const YAKLASAN_RANDEVU_SINIRI = 20;

// Pilates ölçüm alanları: ekranda görünen ad ve birim
const OLCUM_ALANLARI = [
  { alan: "Kilo", ad: "Kilo", birim: "kg" },
  { alan: "Bel", ad: "Bel", birim: "cm" },
  { alan: "Kalca", ad: "Kalça", birim: "cm" },
  { alan: "Gogus", ad: "Göğüs", birim: "cm" },
  { alan: "SagKol", ad: "Sağ Kol", birim: "cm" },
  { alan: "SolKol", ad: "Sol Kol", birim: "cm" },
  { alan: "SagBacak", ad: "Sağ Bacak", birim: "cm" },
  { alan: "SolBacak", ad: "Sol Bacak", birim: "cm" },
] as const;

type OlcumAlani = (typeof OLCUM_ALANLARI)[number]["alan"];
type Olcum = { Id: number; OlcumTarihi: string | null } & Record<OlcumAlani, number | null>;

type Detay = {
  hasta: {
    Id: number;
    AdSoyad: string;
    Telefon: string;
    DogumTarihi: string | null;
    TaniSikayet: string | null;
    HatirlatmaTelefonu: string | null;
    YakinlikBilgisi: string | null;
    HastaDurumu: string; // Aktif / Tamamlandi / Arsiv
    FizyoterapistAdi: string | null;
  };
  aktifSurec: { Id: number; BaslangicTarihi: string | null; FizyoterapistAdi: string | null } | null;
  aktifTedaviler: { SurecTedaviId: number; TedaviAdi: string; BaslangicTarihi: string | null }[];
  surecGecmisi: {
    SurecId: number;
    SurecDurumu: string;
    SurecTedaviId: number;
    TedaviAdi: string;
    FizyoterapistAdi: string | null;
    Aktif: boolean;
    YenidenAcilabilir: boolean;
    BaslangicTarihi: string | null;
    BitisTarihi: string | null;
  }[];
  tedaviPaketleri: TedaviPaketi[];
  pilates: {
    SurecTedaviId: number;
    olcumler: Olcum[];
    degisim: { IlkTarih: string | null; SonTarih: string | null; Farklar: Record<OlcumAlani, number | null> } | null;
  } | null;
  yaklasanRandevular: YaklasanRandevu[];
};

// Onay penceresinde gösterilecek bilgiler (başlık, soru, onay butonunun yazısı)
type TedaviOnayi = { baslik: string; mesaj: string; onayMetni: string };

// ---------- KÜÇÜK YARDIMCILAR ----------

// "YYYY-MM-DDTHH:mm" ya da "YYYY-MM-DD" → "GG.AA.YYYY" (boşsa "-")
function gun(s: string | null) {
  return s ? tarihGoster(s.slice(0, 10)) : "-";
}

// "YYYY-MM-DDTHH:mm" → "Pazartesi" (gün adı; saat dilimi kaymasın diye öğlen 12 kullanılır)
function gunAdi(s: string | null) {
  if (!s) return "";
  return new Date(s.slice(0, 10) + "T12:00:00").toLocaleDateString("tr-TR", { weekday: "long" });
}

// Ölçüm sayısını Türkçe yazar (72.5 → "72,50")
function olcumMetni(x: number) {
  return x.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Küçük renkli rozet
function Rozet({ renk, children }: { renk: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${renk}`}>
      {children}
    </span>
  );
}

// Randevu durumuna göre renkli rozet
function DurumRozeti({ durum }: { durum: string }) {
  const renkler: Record<string, string> = {
    Bekliyor: "bg-amber-100 text-amber-800",
    Geldi: "bg-emerald-100 text-emerald-800",
    Gelmedi: "bg-red-100 text-red-800",
    Ertelendi: "bg-sky-100 text-sky-800",
  };
  return <Rozet renk={renkler[durum] ?? "bg-muted text-muted-foreground"}>{durum}</Rozet>;
}

// Danışan onayına göre renkli rozet (boş = henüz cevap yok)
function OnayRozeti({ onay }: { onay: string | null }) {
  if (onay === "Geleceğim") return <Rozet renk="bg-emerald-100 text-emerald-800">Geleceğim</Rozet>;
  if (onay === "Gelemeyeceğim") return <Rozet renk="bg-red-100 text-red-800">Gelemeyeceğim</Rozet>;
  return <Rozet renk="bg-muted text-muted-foreground">Bekleniyor</Rozet>;
}

// Solunda turkuaz çizgi olan bölüm başlığı
function Baslik({ children }: { children: React.ReactNode }) {
  return <h2 className="border-l-4 border-primary pl-3 text-lg font-bold">{children}</h2>;
}

// Bilgi kartında "etiket: değer" satırı
function BilgiSatiri({ etiket, deger }: { etiket: string; deger: string }) {
  return (
    <div className="rounded-md bg-teal-50/60 px-3 py-2 sm:flex sm:gap-3">
      <span className="block font-semibold sm:w-40 sm:shrink-0">{etiket}</span>
      <span className="text-muted-foreground">{deger}</span>
    </div>
  );
}

// Para bilgisi (küçük etiket + kalın tutar)
function Tutar({ etiket, deger, renk = "" }: { etiket: string; deger: string; renk?: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{etiket}</p>
      <p className={`font-bold ${renk}`}>{deger}</p>
    </div>
  );
}

// Paket kartının sağ altındaki durum: ödeme butonu ya da bilgi rozeti (PHP ile aynı mantık)
function OdemeDurumu({ g }: { g: TedaviPaketi }) {
  if (g.OdemePaketId !== null) {
    return (
      <Button size="sm" asChild>
        <Link to={`/paketler/${g.OdemePaketId}/odeme`}>
          <Wallet /> Ödeme Al
        </Link>
      </Button>
    );
  }
  if (g.OnayliToplamSeans > 0) {
    return g.DevirVar ? (
      <Rozet renk="bg-sky-100 text-sky-800">
        <RefreshCw className="h-3 w-3" /> Geçmiş süreçten devredilen seanslar
      </Rozet>
    ) : (
      <Rozet renk="bg-primary/10 text-primary">
        <CircleCheck className="h-3 w-3" /> Borç bulunmuyor
      </Rozet>
    );
  }
  return <span className="text-xs text-muted-foreground">Henüz onaylı paket yok.</span>;
}

// Bir tedavi döneminin paket kartı
function PaketKarti({
  g,
  hastaId,
  aktif,
  isleniyor,
  onElleSeans,
}: {
  g: TedaviPaketi;
  hastaId: number;
  aktif: boolean; // danışan aktif değilse elle seans butonları görünmez
  isleniyor: boolean; // bir işlem sürerken butonlar pasif
  onElleSeans: (g: TedaviPaketi, islem: ElleIslem) => void;
}) {
  // Elle seans satırı: aktif danışanda, tedavi devam ediyorsa ya da iade edilecek seans varsa
  const elleSatiriGoster = aktif && (g.TedaviDevamEdiyor || g.ElleDusulen > 0);
  // Düşme: tedavi devam etmeli ve kalan seans olmalı
  const dusulebilir = g.TedaviDevamEdiyor && g.KalanSeans > 0;
  // İade: daha önce elle düşülmüş seans olmalı
  const iadeEdilebilir = g.ElleDusulen > 0;

  return (
    <Card className="gap-0 py-4">
      <CardContent className="space-y-4 px-4">
        {/* Başlık + Ek Paket */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="flex items-center gap-2 font-semibold">
              <ClipboardList className="h-4 w-4 text-primary" /> {g.TedaviAdi} Paketi
            </p>
            <p className="text-sm text-muted-foreground">
              Tedavi başlangıcı: {gun(g.TedaviBaslangicTarihi)}
              {!g.TedaviDevamEdiyor && " · Tedavi bitti"}
            </p>
          </div>
          {/* Bitmiş tedaviye paket eklenemez */}
          {g.TedaviDevamEdiyor && (
            <Button size="sm" variant="outline" asChild>
              <Link to={`/danisanlar/${hastaId}/paket/yeni`}>
                <PackagePlus /> Ek Paket Ekle
              </Link>
            </Button>
          )}
        </div>

        {/* Onaylı seans özeti */}
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <OzetKutusu baslik="Onaylı Seans" deger={g.OnayliToplamSeans} />
            <OzetKutusu baslik="Kullanılan" deger={g.KullanilanSeans} />
            <OzetKutusu baslik="Kalan" deger={g.KalanSeans} vurgu="tamam" />
          </div>

          {/* YENİ: randevusuz gelen danışan için elle seans düş / iade et */}
          {elleSatiriGoster && (
            <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
              <span className="text-muted-foreground">
                Randevusuz gelen seans
                {g.ElleDusulen > 0 && ` (elle düşülen: ${g.ElleDusulen})`}:
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={isleniyor || !iadeEdilebilir}
                onClick={() => onElleSeans(g, "iade")}
                title="Elle düşülen 1 seansı geri al"
              >
                <Minus /> İade Et
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isleniyor || !dusulebilir}
                onClick={() => onElleSeans(g, "dus")}
                title="Paketten 1 seans düş"
              >
                <Plus /> Seans Düş
              </Button>
            </div>
          )}
        </div>

        {/* Onaylı paketlerin finans özeti */}
        <div className="grid grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-center">
          <Tutar etiket="Onaylı Paket Tutarı" deger={tlGoster(g.OnayliTutar)} />
          <Tutar etiket="Toplam Ödenen" deger={tlGoster(g.Odenen)} renk="text-primary" />
          <Tutar
            etiket="Kalan Borç"
            deger={tlGoster(g.KalanBorc)}
            renk={g.KalanBorc > 0 ? "text-amber-700" : "text-primary"}
          />
          <div className="col-span-2 sm:col-span-1 sm:text-right">
            <OdemeDurumu g={g} />
          </div>
        </div>

        {/* Ödeme geçmişi (yeniden eskiye) */}
        {g.Odemeler.length > 0 && (
          <div className="border-t pt-4">
            <p className="mb-2 text-sm font-semibold">Ödeme Geçmişi</p>
            <div className="divide-y rounded-lg border text-sm">
              {g.Odemeler.map((o) => (
                <div key={o.Id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="text-muted-foreground">
                    {o.OdemeTarihi ? saatGoster(o.OdemeTarihi) : "-"}
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-muted-foreground">{o.OdemeTuru ?? "-"}</span>
                    <span className="font-semibold text-primary">{tlGoster(o.Tutar)}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Onay bekleyen ek paketler */}
        {g.BekleyenPaketler.length > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
            <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:justify-between">
              <p className="flex items-center gap-2 font-semibold text-amber-900">
                <Hourglass className="h-4 w-4" /> Onay Bekleyen Paketler
              </p>
              <p className="text-amber-800">
                Toplam: +{g.BekleyenSeans} seans · {tlGoster(g.BekleyenTutar)}
              </p>
            </div>
            <div className="divide-y divide-amber-200">
              {g.BekleyenPaketler.map((b) => (
                <div key={b.Id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-semibold">+{b.ToplamSeans} seans</span>
                    <span className="ml-2 text-muted-foreground">{tlGoster(b.PaketUcreti)}</span>
                  </span>
                  <Button size="sm" asChild>
                    <Link to={`/paketler/${b.Id}/onay`}>
                      <CircleCheck /> Onayla
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Yaklaşan randevular bölümü (masaüstünde tablo, mobilde kart)
function YaklasanRandevular({
  randevular,
  hastaId,
  aktif,
}: {
  randevular: YaklasanRandevu[];
  hastaId: number;
  aktif: boolean; // aktif değilse Randevu Ekle / Düzenle gösterilmez
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Baslik>Yaklaşan Randevular</Baslik>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link to="/randevular">
              <CalendarDays /> Tüm Randevular
            </Link>
          </Button>
          {aktif && (
            <Button size="sm" asChild>
              <Link to={`/randevular/yeni?hasta=${hastaId}`}>
                <CalendarPlus /> Randevu Ekle
              </Link>
            </Button>
          )}
        </div>
      </div>

      {randevular.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground">Bu danışanın yaklaşan randevusu bulunmuyor.</CardContent>
        </Card>
      ) : (
        <>
          {/* MASAÜSTÜ TABLO */}
          <Card className="hidden py-0 md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Tarih / Saat</TableHead>
                  <TableHead>Tedavi</TableHead>
                  <TableHead>Fizyoterapist</TableHead>
                  <TableHead>Danışan Onayı</TableHead>
                  <TableHead>Durum</TableHead>
                  {aktif && <TableHead className="pr-4 text-right">İşlem</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {randevular.map((r) => (
                  <TableRow key={r.Id}>
                    <TableCell className="pl-4">
                      <p className="font-semibold">{r.Saat ? saatGoster(r.Saat) : "-"}</p>
                      <p className="text-xs text-muted-foreground">{gunAdi(r.Saat)}</p>
                    </TableCell>
                    <TableCell>{r.TedaviAdi ?? "-"}</TableCell>
                    <TableCell>{r.FizyoterapistAdi ?? "-"}</TableCell>
                    <TableCell>
                      <OnayRozeti onay={r.HastaOnayi} />
                    </TableCell>
                    <TableCell>
                      <DurumRozeti durum={r.Durum} />
                    </TableCell>
                    {aktif && (
                      <TableCell className="pr-4 text-right">
                        <Button size="sm" variant="outline" asChild>
                          <Link to={`/randevular/${r.Id}/duzenle`}>
                            <Pencil /> Düzenle
                          </Link>
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          {/* MOBİL KARTLAR */}
          <div className="space-y-3 md:hidden">
            {randevular.map((r) => (
              <Card key={r.Id} className="py-4">
                <CardContent className="space-y-2 px-4 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{r.Saat ? saatGoster(r.Saat) : "-"}</p>
                      <p className="text-xs text-muted-foreground">{gunAdi(r.Saat)}</p>
                    </div>
                    <DurumRozeti durum={r.Durum} />
                  </div>
                  <p>{r.TedaviAdi ?? "-"}</p>
                  <p className="text-muted-foreground">{r.FizyoterapistAdi ?? "-"}</p>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Onay:</span>
                    <OnayRozeti onay={r.HastaOnayi} />
                  </div>
                  {aktif && (
                    <Button size="sm" variant="outline" className="w-full" asChild>
                      <Link to={`/randevular/${r.Id}/duzenle`}>
                        <Pencil /> Düzenle
                      </Link>
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Sınıra ulaşıldıysa bilgi ver */}
          {randevular.length >= YAKLASAN_RANDEVU_SINIRI && (
            <p className="text-xs text-muted-foreground">
              En yakın {YAKLASAN_RANDEVU_SINIRI} randevu gösteriliyor. Tamamı için "Tüm Randevular" sayfasına bakın.
            </p>
          )}
        </>
      )}
    </div>
  );
}

// =========================================================
// SAYFA
// =========================================================
export default function DanisanDetay() {
  const { id } = useParams();
  const navigate = useNavigate();
  // Onay penceresi (hook'lar her zaman en üstte, erken return'lerden önce çağrılmalı)
  const onayla = useOnay();

  // Başka sayfadan dönerken gönderilen bilgi mesajı
  const konum = useLocation();
  const gelenBilgi = (konum.state as { bilgi?: string } | null)?.bilgi ?? "";

  const [veri, setVeri] = useState<Detay | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");
  // Bu sayı artınca veriler yeniden çekilir (işlemden sonra)
  const [yenile, setYenile] = useState(0);

  const [islemHatasi, setIslemHatasi] = useState("");
  const [bilgi, setBilgi] = useState(gelenBilgi);
  const [isleniyor, setIsleniyor] = useState(false);

  useEffect(() => {
    istek<Detay>(`/hastalar/${id}/detay`)
      .then(setVeri)
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [id, yenile]);

  // Onaylı POST işlemi: onay penceresi aç, gönder, sonucu üstte göster, verileri yenile
  // (tedaviyi tamamla / yeniden aç / elle seans düş-iade). govde verilirse JSON olarak gönderilir.
  async function tedaviIslemi(yol: string, onay: TedaviOnayi, basariMetni: string, govde?: object) {
    // Vazgeç / Esc / dışarı tıklama → hiçbir şey yapma
    if (!(await onayla(onay))) return;
    setIslemHatasi("");
    setBilgi("");
    setIsleniyor(true);
    try {
      await istek(yol, { method: "POST", ...(govde ? { body: JSON.stringify(govde) } : {}) });
      setBilgi(basariMetni);
      setYenile((x) => x + 1);
    } catch (e) {
      setIslemHatasi((e as Error).message);
    } finally {
      setIsleniyor(false);
      window.scrollTo({ top: 0, behavior: "smooth" }); // mesaj görünsün
    }
  }

  // "Yeniden Aç" butonu masaüstü ve mobilde aynı işi yapar (tek yerde tanımlı)
  function yenidenAc(surecTedaviId: number, tedaviAdi: string) {
    tedaviIslemi(
      `/surecler/tedavi/${surecTedaviId}/yeniden-ac`,
      {
        baslik: "Tedaviyi yeniden aç",
        mesaj: `${tedaviAdi} tedavisini yeniden açmak istediğinize emin misiniz?`,
        onayMetni: "Yeniden Aç",
      },
      `${tedaviAdi} tedavisi yeniden açıldı.`
    );
  }

  // YENİ: randevusuz gelen danışan için elle 1 seans düş / elle düşüleni iade et
  function elleSeans(g: TedaviPaketi, islem: ElleIslem) {
    const dus = islem === "dus";
    const yeniKalan = dus ? g.KalanSeans - 1 : g.KalanSeans + 1;
    tedaviIslemi(
      "/paketler/elle-seans",
      dus
        ? {
            baslik: "Elle seans düş",
            mesaj: `${g.TedaviAdi} paketinden randevusuz gelen danışan için 1 seans düşülecek. Kalan seans: ${g.KalanSeans} → ${yeniKalan}. Onaylıyor musunuz?`,
            onayMetni: "Seans Düş",
          }
        : {
            baslik: "Elle düşülen seansı iade et",
            mesaj: `${g.TedaviAdi} paketinde elle düşülen 1 seans iade edilecek. Kalan seans: ${g.KalanSeans} → ${yeniKalan}. Onaylıyor musunuz?`,
            onayMetni: "İade Et",
          },
      dus
        ? `${g.TedaviAdi} paketinden 1 seans düşüldü. Kalan seans: ${yeniKalan}.`
        : `${g.TedaviAdi} paketine 1 seans iade edildi. Kalan seans: ${yeniKalan}.`,
      { HastaId: Number(id), SurecTedaviTuruId: g.SurecTedaviTuruId, Islem: islem }
    );
  }

  // ---------- YÜKLEME HATASI / YÜKLENİYOR ----------
  if (yuklemeHatasi) {
    return (
      <div className="space-y-4">
        <Mesaj tur="hata">{yuklemeHatasi}</Mesaj>
        <Button variant="outline" onClick={() => navigate(-1)}>
          <ArrowLeft /> Geri Dön
        </Button>
      </div>
    );
  }
  if (!veri) return <p className="text-muted-foreground">Yükleniyor...</p>;

  const { hasta, aktifSurec, aktifTedaviler, surecGecmisi, tedaviPaketleri, pilates, yaklasanRandevular } = veri;
  const aktif = hasta.HastaDurumu === "Aktif";

  // Geri butonu danışanın bulunduğu listeye gider
  const geriAdresi =
    hasta.HastaDurumu === "Tamamlandi" ? "/tamamlanan" : hasta.HastaDurumu === "Arsiv" ? "/arsiv" : "/danisanlar";

  // Aktif tedavi olup hiç paketi olmayanlar ("henüz paket yok" kartı)
  const paketsizTedaviler = aktifTedaviler.filter(
    (t) => !tedaviPaketleri.some((g) => g.SurecTedaviTuruId === t.SurecTedaviId)
  );

  const tedaviMetni = aktifTedaviler.length > 0 ? aktifTedaviler.map((t) => t.TedaviAdi).join(" • ") : "-";

  return (
    <div className="space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <Card className="py-4">
        <CardContent className="space-y-4 px-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-primary">
                <HeartPulse className="h-4 w-4" /> Danışan Detayı
              </p>
              <h1 className="text-2xl font-bold">{hasta.AdSoyad}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Phone className="h-4 w-4 text-primary" /> {hasta.Telefon}
                </span>
                {aktifSurec && <Rozet renk="bg-emerald-100 text-emerald-800">Aktif Süreç</Rozet>}
                {hasta.HastaDurumu === "Tamamlandi" && (
                  <Rozet renk="bg-muted text-muted-foreground">Süreç Tamamlandı</Rozet>
                )}
                {hasta.HastaDurumu === "Arsiv" && <Rozet renk="bg-muted text-muted-foreground">Arşivde</Rozet>}
              </div>
            </div>
            <Button variant="outline" asChild>
              <Link to={geriAdresi}>
                <ArrowLeft /> Geri
              </Link>
            </Button>
          </div>

          {/* Danışanın durumuna göre hızlı işlemler */}
          {aktif && (
            <div className="flex flex-wrap gap-2 border-t pt-4">
              <Button size="sm" asChild>
                <Link to={`/randevular/yeni?hasta=${hasta.Id}`}>
                  <CalendarPlus /> Randevu Ekle
                </Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to={`/danisanlar/${hasta.Id}/paket`}>
                  <Package /> Seans Paketleri
                </Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to={`/danisanlar/${hasta.Id}/duzenle`}>
                  <Pencil /> Düzenle
                </Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to={`/danisanlar/${hasta.Id}/surec-tamamla`}>
                  <CircleCheck /> Süreci Tamamla
                </Link>
              </Button>
            </div>
          )}
          {hasta.HastaDurumu === "Tamamlandi" && (
            <div className="border-t pt-4">
              <Button size="sm" asChild>
                <Link to={`/danisanlar/${hasta.Id}/yeni-surec`}>
                  <PlayCircle /> Yeni Süreç Başlat
                </Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {islemHatasi && <Mesaj tur="hata">{islemHatasi}</Mesaj>}
      {bilgi && <Mesaj tur="basari">{bilgi}</Mesaj>}

      {/* ---------- DANIŞAN BİLGİLERİ ---------- */}
      <Card className="py-4">
        <CardContent className="space-y-2 px-4 text-sm">
          <p className="mb-3 text-base font-bold">Danışan Bilgileri</p>
          <BilgiSatiri etiket="Tedaviler" deger={tedaviMetni} />
          <BilgiSatiri etiket="Fizyoterapist" deger={hasta.FizyoterapistAdi ?? "-"} />
          {aktifSurec && <BilgiSatiri etiket="Süreç Başlangıcı" deger={gun(aktifSurec.BaslangicTarihi)} />}
          <BilgiSatiri etiket="Doğum Tarihi" deger={gun(hasta.DogumTarihi)} />
          {hasta.HatirlatmaTelefonu && (
            <BilgiSatiri
              etiket="Hatırlatma Telefonu"
              deger={hasta.HatirlatmaTelefonu + (hasta.YakinlikBilgisi ? ` (${hasta.YakinlikBilgisi})` : "")}
            />
          )}
          {hasta.TaniSikayet && <BilgiSatiri etiket="Tanı / Şikayet" deger={hasta.TaniSikayet} />}
        </CardContent>
      </Card>

      {/* ---------- AKTİF TEDAVİLER ---------- */}
      {aktifSurec && (
        <Card className="py-4">
          <CardContent className="space-y-2 px-4">
            <p className="mb-3 font-bold">Aktif Tedaviler</p>
            {aktifTedaviler.length === 0 ? (
              <p className="text-sm text-muted-foreground">Bu aktif süreçte devam eden bir tedavi bulunmuyor.</p>
            ) : (
              aktifTedaviler.map((t) => (
                <div
                  key={t.SurecTedaviId}
                  className="flex flex-col gap-2 rounded-lg border border-l-4 border-l-primary bg-teal-50/60 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-semibold">{t.TedaviAdi}</p>
                    <p className="text-sm text-muted-foreground">Başlangıç: {gun(t.BaslangicTarihi)}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isleniyor}
                    onClick={() =>
                      tedaviIslemi(
                        `/surecler/tedavi/${t.SurecTedaviId}/tamamla`,
                        {
                          baslik: "Tedaviyi tamamla",
                          mesaj: `${t.TedaviAdi} tedavisini tamamlamak istediğinize emin misiniz?`,
                          onayMetni: "Tamamla",
                        },
                        `${t.TedaviAdi} tedavisi tamamlandı.`
                      )
                    }
                  >
                    <CircleCheck /> Tedaviyi Tamamla
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* ---------- YAKLAŞAN RANDEVULAR ---------- */}
      {/* Aktif danışanda her zaman; diğerlerinde sadece randevu varsa görünür */}
      {(aktif || yaklasanRandevular.length > 0) && (
        <YaklasanRandevular randevular={yaklasanRandevular} hastaId={hasta.Id} aktif={aktif} />
      )}

      {/* ---------- SÜREÇ GEÇMİŞİ ---------- */}
      <div className="space-y-3">
        <Baslik>Süreç Geçmişi</Baslik>
        {surecGecmisi.length === 0 ? (
          <Card>
            <CardContent className="text-muted-foreground">Bu danışan için henüz tedavi geçmişi bulunmuyor.</CardContent>
          </Card>
        ) : (
          <>
            {/* MASAÜSTÜ TABLO */}
            <Card className="hidden py-0 md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Durum</TableHead>
                    <TableHead>Tedavi</TableHead>
                    <TableHead>Fizyoterapist</TableHead>
                    <TableHead>Başlangıç</TableHead>
                    <TableHead>Bitiş</TableHead>
                    <TableHead className="pr-4 text-right">İşlem</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {surecGecmisi.map((s) => (
                    <TableRow key={s.SurecTedaviId}>
                      <TableCell className="pl-4">
                        {s.Aktif ? (
                          <Rozet renk="bg-emerald-100 text-emerald-800">Aktif</Rozet>
                        ) : (
                          <Rozet renk="bg-muted text-muted-foreground">Tamamlandı</Rozet>
                        )}
                      </TableCell>
                      <TableCell className="font-semibold">{s.TedaviAdi}</TableCell>
                      <TableCell>{s.FizyoterapistAdi ?? "-"}</TableCell>
                      <TableCell>{gun(s.BaslangicTarihi)}</TableCell>
                      <TableCell>
                        {s.BitisTarihi ? gun(s.BitisTarihi) : <span className="font-medium text-primary">Devam ediyor</span>}
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        {s.YenidenAcilabilir ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isleniyor}
                            onClick={() => yenidenAc(s.SurecTedaviId, s.TedaviAdi)}
                          >
                            <RotateCcw /> Yeniden Aç
                          </Button>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>

            {/* MOBİL KARTLAR */}
            <div className="space-y-3 md:hidden">
              {surecGecmisi.map((s) => (
                <Card key={s.SurecTedaviId} className="py-4">
                  <CardContent className="space-y-2 px-4 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">{s.TedaviAdi}</p>
                      {s.Aktif ? (
                        <Rozet renk="bg-emerald-100 text-emerald-800">Aktif</Rozet>
                      ) : (
                        <Rozet renk="bg-muted text-muted-foreground">Tamamlandı</Rozet>
                      )}
                    </div>
                    <p className="text-muted-foreground">{s.FizyoterapistAdi ?? "-"}</p>
                    <p>
                      {gun(s.BaslangicTarihi)} → {s.BitisTarihi ? gun(s.BitisTarihi) : "Devam ediyor"}
                    </p>
                    {s.YenidenAcilabilir && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full"
                        disabled={isleniyor}
                        onClick={() => yenidenAc(s.SurecTedaviId, s.TedaviAdi)}
                      >
                        <RotateCcw /> Yeniden Aç
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        )}
      </div>

      {/* ---------- TEDAVİ PAKETLERİ (sadece aktif süreç) ---------- */}
      {aktifSurec && (
        <div className="space-y-3">
          <Baslik>Tedavi Paketleri</Baslik>

          {/* Aktif tedavi var ama paketi yok */}
          {paketsizTedaviler.map((t) => (
            <Card key={t.SurecTedaviId} className="py-4">
              <CardContent className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="flex items-center gap-2 font-semibold">
                    <ClipboardList className="h-4 w-4 text-primary" /> {t.TedaviAdi} Paketi
                  </p>
                  <p className="text-sm text-muted-foreground">Bu tedavi için henüz seans paketi tanımlanmamış.</p>
                </div>
                <Button size="sm" asChild>
                  <Link to={`/danisanlar/${hasta.Id}/paket/yeni`}>
                    <PackagePlus /> Paket Ekle
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}

          {tedaviPaketleri.map((g) => (
            <PaketKarti
              key={g.SurecTedaviTuruId}
              g={g}
              hastaId={hasta.Id}
              aktif={aktif}
              isleniyor={isleniyor}
              onElleSeans={elleSeans}
            />
          ))}

          {paketsizTedaviler.length === 0 && tedaviPaketleri.length === 0 && (
            <Card>
              <CardContent className="text-muted-foreground">Bu süreçte henüz seans paketi yok.</CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ---------- PILATES ÖLÇÜMLERİ (sadece aktif Pilates tedavisi varsa) ---------- */}
      {pilates && (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Baslik>Pilates Ölçümleri</Baslik>
            <Button size="sm" asChild>
              <Link to={`/danisanlar/${hasta.Id}/olcum`}>
                <Ruler /> Yeni Ölçüm Ekle
              </Link>
            </Button>
          </div>

          {/* Değişim özeti: en az 2 ölçüm varsa ilk ve son karşılaştırılır */}
          {pilates.degisim && (
            <Card className="py-4">
              <CardContent className="space-y-3 px-4">
                <div>
                  <p className="font-bold">Değişim Özeti</p>
                  <p className="text-sm text-muted-foreground">
                    {gun(pilates.degisim.IlkTarih)} → {gun(pilates.degisim.SonTarih)}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  {OLCUM_ALANLARI.map(({ alan, ad, birim }) => {
                    const fark = pilates.degisim!.Farklar[alan];
                    return (
                      <div key={alan} className="rounded-lg border bg-teal-50/60 px-3 py-2">
                        <p className="text-xs text-muted-foreground">{ad}</p>
                        <p className="font-bold">
                          {fark === null ? "-" : `${fark > 0 ? "+" : ""}${olcumMetni(fark)} ${birim}`}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Ölçüm tablosu (telefonda yana kaydırılır) */}
          {pilates.olcumler.length === 0 ? (
            <Card>
              <CardContent className="text-muted-foreground">Bu danışan için henüz Pilates ölçümü bulunmuyor.</CardContent>
            </Card>
          ) : (
            <Card className="py-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Tarih</TableHead>
                    {OLCUM_ALANLARI.map(({ alan, ad }) => (
                      <TableHead key={alan} className="whitespace-nowrap">
                        {ad}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pilates.olcumler.map((o) => (
                    <TableRow key={o.Id}>
                      <TableCell className="pl-4 whitespace-nowrap">{gun(o.OlcumTarihi)}</TableCell>
                      {OLCUM_ALANLARI.map(({ alan, birim }) => (
                        <TableCell key={alan} className="whitespace-nowrap">
                          {o[alan] === null ? "-" : `${olcumMetni(o[alan]!)} ${birim}`}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}

          {/* Gelişim grafikleri (sayfanın en altı; en az 2 ölçümle görünür) */}
          <PilatesGrafikleri olcumler={pilates.olcumler} />
        </div>
      )}
    </div>
  );
}