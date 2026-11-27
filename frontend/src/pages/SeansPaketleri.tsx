// Seans Paketleri sayfası: danışanın aktif süreçteki paketleri, onay, ödeme ve korunmuş seans aktarımı.
import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import {
  ArrowLeft,
  PackagePlus,
  CircleCheck,
  Wallet,
  TriangleAlert,
  ArrowRightLeft,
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
import { istek } from "@/lib/api";
import { tarihGoster, tlGoster } from "@/lib/bicim";

type Paket = {
  Id: number;
  TedaviAdi: string | null;
  TedaviDevamEdiyor: boolean;
  ToplamSeans: number;
  KullanilanSeans: number;
  KalanSeans: number;
  PaketUcreti: number;
  Odenen: number;
  KalanBorc: number;
  Onaylandi: boolean;
  Devir: boolean; // korunmuş haktan aktarılan 0 TL paket
  Aktif: boolean;
  BaslangicTarihi: string | null; // "YYYY-MM-DD"
};

type SayfaVerisi = {
  hasta: { Id: number; AdSoyad: string; HastaDurumu: string };
  surecId: number | null;
  paketler: Paket[];
  tedaviler: { SurecTedaviTuruId: number; TedaviAdi: string }[];
  korunmusSeans: number;
};

// Küçük renkli rozet
function Rozet({ renk, children }: { renk: string; children: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${renk}`}>{children}</span>;
}

// Paketin durum rozetleri (onay, devir, tedavi/seans bitti)
function Rozetler({ p }: { p: Paket }) {
  return (
    <div className="flex flex-wrap gap-1">
      {p.Onaylandi ? (
        <Rozet renk="bg-primary/10 text-primary">Onaylı</Rozet>
      ) : (
        <Rozet renk="bg-amber-100 text-amber-800">Onay Bekliyor</Rozet>
      )}
      {p.Devir && <Rozet renk="bg-sky-100 text-sky-800">Devir</Rozet>}
      {!p.TedaviDevamEdiyor && <Rozet renk="bg-muted text-muted-foreground">Tedavi Bitti</Rozet>}
      {p.KalanSeans === 0 && <Rozet renk="bg-muted text-muted-foreground">Seanslar Bitti</Rozet>}
    </div>
  );
}

// Pakete göre işlem: önce onay, onaylıysa ve borç varsa ödeme
function Islem({ p }: { p: Paket }) {
  if (!p.Onaylandi) {
    return (
      <Button size="sm" asChild>
        <Link to={`/paketler/${p.Id}/onay`}>
          <CircleCheck /> Onayla
        </Link>
      </Button>
    );
  }
  if (p.KalanBorc > 0) {
    return (
      <Button size="sm" variant="outline" asChild>
        <Link to={`/paketler/${p.Id}/odeme`}>
          <Wallet /> Ödeme Al
        </Link>
      </Button>
    );
  }
  return (
    <span className="text-xs text-muted-foreground">{p.PaketUcreti === 0 ? "Ücretsiz" : "Ödendi"}</span>
  );
}

// Mobil kartta "etiket ..... değer" satırı
function Satir({ etiket, deger }: { etiket: string; deger: string }) {
  return (
    <p className="flex items-center justify-between">
      <span className="text-muted-foreground">{etiket}</span>
      <span className="font-medium">{deger}</span>
    </p>
  );
}

export default function SeansPaketleri() {
  const { id } = useParams();

  // Onay / ödeme / aktarım sonrası gelen başarı mesajı
  const konum = useLocation();
  const bilgi = (konum.state as { bilgi?: string } | null)?.bilgi ?? "";

  const [veri, setVeri] = useState<SayfaVerisi | null>(null);
  const [hata, setHata] = useState("");

  useEffect(() => {
    istek<SayfaVerisi>(`/paketler?hasta=${id}`)
      .then(setVeri)
      .catch((e: Error) => setHata(e.message));
  }, [id]);

  // ---------- YÜKLEME HATASI / YÜKLENİYOR ----------
  // Danışan bulunamadıysa detay sayfası da açılmaz, bu yüzden listeye dönülür
  if (hata) {
    return (
      <div className="space-y-4">
        <Mesaj tur="hata">{hata}</Mesaj>
        <Button variant="outline" asChild>
          <Link to="/danisanlar">
            <ArrowLeft /> Danışanlar
          </Link>
        </Button>
      </div>
    );
  }
  if (!veri) return <p className="text-muted-foreground">Yükleniyor...</p>;

  // Özet hesapları (sadece onaylı paketler sayılır)
  const onaylilar = veri.paketler.filter((p) => p.Onaylandi);
  const kalanSeans = onaylilar.reduce((t, p) => t + p.KalanSeans, 0);
  // Borçlar kuruş üzerinden toplanır (ondalık hatası olmasın)
  const toplamBorc = onaylilar.reduce((t, p) => t + Math.round(p.KalanBorc * 100), 0) / 100;
  const onayBekleyen = veri.paketler.length - onaylilar.length;
  // Yeni paket için aktif süreç ve devam eden tedavi gerekli
  const yeniPaketOlur = veri.surecId !== null && veri.tedaviler.length > 0;

  return (
    <div className="space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Seans Paketleri</h1>
          <p className="text-muted-foreground">{veri.hasta.AdSoyad}</p>
        </div>
        <div className="flex gap-2">
          {/* Geri: danışanın detay sayfasına döner */}
          <Button variant="outline" asChild>
            <Link to={`/danisanlar/${veri.hasta.Id}`}>
              <ArrowLeft /> Geri
            </Link>
          </Button>
          {yeniPaketOlur ? (
            <Button asChild>
              <Link to={`/danisanlar/${id}/paket/yeni`}>
                <PackagePlus /> Yeni Paket
              </Link>
            </Button>
          ) : (
            <Button disabled>
              <PackagePlus /> Yeni Paket
            </Button>
          )}
        </div>
      </div>

      {bilgi && <Mesaj tur="basari">{bilgi}</Mesaj>}

      {/* Aktif süreç yoksa paket işlemi yapılamaz */}
      {veri.surecId === null ? (
        <Mesaj tur="hata">
          Bu danışanın aktif bir süreci yok. Paket eklemek için önce yeni süreç başlatılmalıdır.
        </Mesaj>
      ) : (
        <>
          {veri.tedaviler.length === 0 && (
            <Mesaj tur="hata">Bu danışanın devam eden bir tedavisi yok, yeni paket eklenemez.</Mesaj>
          )}

          {/* ---------- KORUNMUŞ SEANS UYARISI ---------- */}
          {veri.korunmusSeans > 0 && (
            <div className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-3">
                <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
                <p>
                  Danışanın önceki süreçten <strong>{veri.korunmusSeans} seanslık</strong> korunmuş hakkı var.
                  Bu haklar yeni sürece aktarılabilir.
                </p>
              </div>
              <Button size="sm" asChild className="shrink-0">
                <Link to={`/danisanlar/${id}/korunmus-aktar`}>
                  <ArrowRightLeft /> Aktar
                </Link>
              </Button>
            </div>
          )}

          {/* ---------- ÖZET ---------- */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <OzetKutusu baslik="Onaylı Paket" deger={onaylilar.length} />
            <OzetKutusu baslik="Kalan Seans" deger={kalanSeans} vurgu="tamam" />
            <OzetKutusu baslik="Kalan Borç" deger={tlGoster(toplamBorc)} vurgu={toplamBorc > 0 ? "uyari" : undefined} />
            <OzetKutusu baslik="Onay Bekleyen" deger={onayBekleyen} vurgu={onayBekleyen > 0 ? "uyari" : undefined} />
          </div>

          {/* ---------- PAKETLER ---------- */}
          {veri.paketler.length === 0 ? (
            <Card>
              <CardContent className="text-muted-foreground">
                Bu süreçte henüz seans paketi yok.
              </CardContent>
            </Card>
          ) : (
            <>
              {/* MASAÜSTÜ TABLO */}
              <Card className="hidden py-0 md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Tedavi</TableHead>
                      <TableHead>Başlangıç</TableHead>
                      <TableHead>Seans</TableHead>
                      <TableHead className="text-right">Ücret</TableHead>
                      <TableHead className="text-right">Ödenen</TableHead>
                      <TableHead className="text-right">Kalan Borç</TableHead>
                      <TableHead>Durum</TableHead>
                      <TableHead className="pr-4 text-right">İşlem</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {veri.paketler.map((p) => (
                      <TableRow key={p.Id}>
                        <TableCell className="pl-4 font-semibold">{p.TedaviAdi ?? "-"}</TableCell>
                        <TableCell className="whitespace-nowrap">{tarihGoster(p.BaslangicTarihi)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {/* kullanılan / toplam, altında kalan */}
                          <span className="font-medium">
                            {p.KullanilanSeans} / {p.ToplamSeans}
                          </span>
                          <span className="block text-xs text-muted-foreground">Kalan: {p.KalanSeans}</span>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">{tlGoster(p.PaketUcreti)}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{tlGoster(p.Odenen)}</TableCell>
                        <TableCell
                          className={`text-right whitespace-nowrap ${p.KalanBorc > 0 ? "font-semibold text-amber-700" : ""}`}
                        >
                          {tlGoster(p.KalanBorc)}
                        </TableCell>
                        <TableCell>
                          <Rozetler p={p} />
                        </TableCell>
                        <TableCell className="pr-4 text-right">
                          <Islem p={p} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>

              {/* MOBİL KARTLAR */}
              <div className="space-y-3 md:hidden">
                {veri.paketler.map((p) => (
                  <Card key={p.Id} className="py-4">
                    <CardContent className="space-y-3 px-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold">{p.TedaviAdi ?? "-"}</p>
                        <Rozetler p={p} />
                      </div>
                      <div className="space-y-1 border-t pt-3 text-sm">
                        <Satir etiket="Başlangıç" deger={tarihGoster(p.BaslangicTarihi)} />
                        <Satir etiket="Seans" deger={`${p.KullanilanSeans} / ${p.ToplamSeans} (kalan ${p.KalanSeans})`} />
                        <Satir etiket="Ücret" deger={tlGoster(p.PaketUcreti)} />
                        <Satir etiket="Ödenen" deger={tlGoster(p.Odenen)} />
                        <Satir etiket="Kalan Borç" deger={tlGoster(p.KalanBorc)} />
                      </div>
                      <div className="flex justify-end border-t pt-3">
                        <Islem p={p} />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}