// Raporlar sayfası (raporlar.php'nin karşılığı)
// Ay/yıl seçimi adres çubuğunda tutulur (?ay=10&yil=2026), sayfa yenilense de seçim kalır.

import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import {
  BarChart3, CalendarDays, CalendarRange, Calendar, ClipboardList,
  Percent, UserRound, Wallet,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Secim } from "@/components/FormParcalari";
import { istek } from "@/lib/api";
import { tarihGoster, tlGoster } from "@/lib/bicim";

const AY_ADLARI = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

// Backend'den gelen veri tipleri
type Sayim = {
  ToplamRandevu: number;
  Geldi: number;
  Gelmedi: number;
  Iptal: number;
  Ertelendi: number;
  KullanilanSeans: number;
};

type RaporVerisi = {
  donem: { ay: number; yil: number; ad: string };
  bugun: Sayim & { tarih: string };
  buHafta: Sayim & { baslangic: string; bitis: string };
  secilenAy: Sayim & { FarkliHasta: number };
  oranlar: {
    SonuclanmisRandevu: number;
    Katilim: number;
    Gelmedi: number;
    Iptal: number;
    Ertelenme: number;
  };
  tedaviTurleri: { TedaviAdi: string; RandevuSayisi: number }[];
  fizyoterapistler: {
    FizyoterapistAdi: string;
    ToplamRandevu: number;
    Geldi: number;
    Gelmedi: number;
    Iptal: number;
    Ertelendi: number;
  }[];
  finans: { ToplamTahsilat: number; Nakit: number; Kart: number; Havale: number };
  genelKalanAlacak: number;
};

// Değer renkleri (PHP'deki renklerin karşılığı)
const RENKLER = {
  duz: "text-slate-800",
  geldi: "text-emerald-700",
  gelmedi: "text-amber-600",
  iptal: "text-red-600",
  ertelendi: "text-violet-600",
  seans: "text-teal-700",
};

// 45.5 → "%45,5"
function yuzdeGoster(sayi: number) {
  return "%" + sayi.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

// Küçük sayı kutusu
function Kutu({ etiket, deger, renk = "duz" }: {
  etiket: string;
  deger: string | number;
  renk?: keyof typeof RENKLER;
}) {
  return (
    <div className="rounded-lg border bg-white/80 p-3 text-center">
      <div className="min-h-8 text-xs font-semibold text-muted-foreground">{etiket}</div>
      <div className={`text-2xl font-bold ${RENKLER[renk]}`}>{deger}</div>
    </div>
  );
}

// Bugün / Bu Hafta / Seçilen Ay için ortak kutu dizisi
function SayimKutulari({ s, farkliHasta }: { s: Sayim; farkliHasta?: number }) {
  const yedi = farkliHasta !== undefined;
  return (
    <div className={`grid grid-cols-2 gap-2 md:grid-cols-3 ${yedi ? "lg:grid-cols-7" : "lg:grid-cols-6"}`}>
      <Kutu etiket="Toplam Randevu" deger={s.ToplamRandevu} />
      <Kutu etiket="Geldi" deger={s.Geldi} renk="geldi" />
      <Kutu etiket="Gelmedi" deger={s.Gelmedi} renk="gelmedi" />
      <Kutu etiket="İptal" deger={s.Iptal} renk="iptal" />
      <Kutu etiket="Ertelendi" deger={s.Ertelendi} renk="ertelendi" />
      <Kutu etiket="Kullanılan Seans" deger={s.KullanilanSeans} renk="seans" />
      {yedi && <Kutu etiket="Farklı Danışan" deger={farkliHasta} />}
    </div>
  );
}

// Bölüm kartı (başlık + içerik)
function Bolum({ simge: Simge, baslik, altBaslik, children }: {
  simge: typeof Calendar;
  baslik: string;
  altBaslik?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="bg-white/90 backdrop-blur">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Simge className="size-5 text-primary" />
          {baslik}
          {altBaslik && (
            <span className="text-sm font-normal text-muted-foreground">{altBaslik}</span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

// Boş veri notu
function BosVeri({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed bg-white/70 p-3 text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export default function Raporlar() {
  const [aramaParametreleri, setAramaParametreleri] = useSearchParams();
  const sorgu = aramaParametreleri.toString();

  const [veri, setVeri] = useState<RaporVerisi | null>(null);
  const [hata, setHata] = useState("");
  const [yukleniyor, setYukleniyor] = useState(true);

  // Adres çubuğundaki ay/yıl değişince rapor yeniden yüklenir
  useEffect(() => {
    let vazgecildi = false; // hızlı seçim değişiminde eski cevap yenisinin üstüne yazmasın
    setYukleniyor(true);
    setHata("");
    istek<RaporVerisi>("/raporlar" + (sorgu ? "?" + sorgu : ""))
      .then((v) => { if (!vazgecildi) setVeri(v); })
      .catch((e: Error) => { if (!vazgecildi) setHata(e.message); })
      .finally(() => { if (!vazgecildi) setYukleniyor(false); });
    return () => { vazgecildi = true; };
  }, [sorgu]);

  // Ay veya yıl seçilince adres güncellenir (useEffect yeniden yükler)
  function donemDegistir(ay: number, yil: number) {
    setAramaParametreleri({ ay: String(ay), yil: String(yil) });
  }

  // Yıl listesi: bu yıl ve önceki 5 yıl (en erken 2020); seçili yıl listede yoksa eklenir
  const yillar: number[] = [];
  if (veri) {
    const buYil = Number(veri.bugun.tarih.slice(0, 4));
    for (let y = buYil; y >= Math.max(2020, buYil - 5); y--) yillar.push(y);
    if (!yillar.includes(veri.donem.yil)) {
      yillar.push(veri.donem.yil);
      yillar.sort((a, b) => b - a);
    }
  }

  // Hiç veri yokken hata (ör. adreste geçersiz ay)
  if (!veri && hata) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{hata}</div>
        <Button onClick={() => setAramaParametreleri({})}>Bu Ayın Raporuna Dön</Button>
      </div>
    );
  }

  if (!veri) {
    return <p className="text-sm text-muted-foreground">Rapor yükleniyor...</p>;
  }

  const { donem, oranlar } = veri;

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <Card className="bg-white/90 backdrop-blur">
        <CardContent className="flex items-center gap-3">
          <BarChart3 className="size-7 text-primary" />
          <div>
            <h1 className="text-xl font-bold">Raporlar</h1>
            <p className="text-sm text-muted-foreground">
              Klinik randevu, katılım ve finansal durum özeti
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Dönem seçimi: seçim değişince rapor hemen yenilenir */}
      <Card className="bg-white/90 backdrop-blur">
        <CardContent className="grid grid-cols-2 gap-3 md:max-w-md">
          <label className="space-y-1">
            <span className="text-sm font-semibold">Ay</span>
            <Secim
              value={donem.ay}
              disabled={yukleniyor}
              onChange={(e) => donemDegistir(Number(e.target.value), donem.yil)}
            >
              {AY_ADLARI.map((ad, i) => (
                <option key={ad} value={i + 1}>{ad}</option>
              ))}
            </Secim>
          </label>
          <label className="space-y-1">
            <span className="text-sm font-semibold">Yıl</span>
            <Secim
              value={donem.yil}
              disabled={yukleniyor}
              onChange={(e) => donemDegistir(donem.ay, Number(e.target.value))}
            >
              {yillar.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </Secim>
          </label>
        </CardContent>
      </Card>

      {/* Veri varken oluşan hata (ör. bağlantı) üstte gösterilir */}
      {hata && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{hata}</div>
      )}

      {/* Yenilenirken eski rapor soluk görünür */}
      <div className={`space-y-4 transition-opacity ${yukleniyor ? "opacity-60" : ""}`}>
        <Bolum simge={CalendarDays} baslik="Bugün" altBaslik={tarihGoster(veri.bugun.tarih) ?? ""}>
          <SayimKutulari s={veri.bugun} />
        </Bolum>

        <Bolum
          simge={CalendarRange}
          baslik="Bu Hafta"
          altBaslik={`${tarihGoster(veri.buHafta.baslangic)} – ${tarihGoster(veri.buHafta.bitis)}`}
        >
          <SayimKutulari s={veri.buHafta} />
        </Bolum>

        <Bolum simge={Calendar} baslik={donem.ad}>
          <SayimKutulari s={veri.secilenAy} farkliHasta={veri.secilenAy.FarkliHasta} />
        </Bolum>

        {/* Tedavi türü dağılımı (iptaller hariç) */}
        <Bolum simge={ClipboardList} baslik="Tedavi Türü Dağılımı" altBaslik={donem.ad}>
          {veri.tedaviTurleri.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
              {veri.tedaviTurleri.map((t) => (
                <div key={t.TedaviAdi} className="flex items-center justify-between rounded-lg border bg-white/80 px-4 py-3">
                  <span className="text-sm font-semibold text-slate-600">{t.TedaviAdi}</span>
                  <span className="text-xl font-bold text-teal-700">{t.RandevuSayisi}</span>
                </div>
              ))}
            </div>
          ) : (
            <BosVeri>Bu dönemde tedavi türüne ait randevu bulunmuyor.</BosVeri>
          )}
        </Bolum>

        {/* Oranlar: sadece sonuçlanmış randevulara göre */}
        <Bolum simge={Percent} baslik={`${donem.ad} Oranları`}>
          {oranlar.SonuclanmisRandevu > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                <Kutu etiket="Katılım Oranı" deger={yuzdeGoster(oranlar.Katilim)} renk="geldi" />
                <Kutu etiket="Gelmedi Oranı" deger={yuzdeGoster(oranlar.Gelmedi)} renk="gelmedi" />
                <Kutu etiket="İptal Oranı" deger={yuzdeGoster(oranlar.Iptal)} renk="iptal" />
                <Kutu etiket="Erteleme Oranı" deger={yuzdeGoster(oranlar.Ertelenme)} renk="ertelendi" />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Sonuçlanmış {oranlar.SonuclanmisRandevu} randevuya göre hesaplandı (bekleyen randevular dahil değil).
              </p>
            </>
          ) : (
            <BosVeri>Bu dönemde henüz sonuçlanmış randevu yok.</BosVeri>
          )}
        </Bolum>

        {/* Fizyoterapist bazında */}
        <Bolum simge={UserRound} baslik="Fizyoterapist Bazında" altBaslik={donem.ad}>
          {veri.fizyoterapistler.length > 0 ? (
            <>
              {/* Masaüstü: tablo */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fizyoterapist</TableHead>
                      <TableHead className="text-right">Toplam</TableHead>
                      <TableHead className="text-right">Geldi</TableHead>
                      <TableHead className="text-right">Gelmedi</TableHead>
                      <TableHead className="text-right">İptal</TableHead>
                      <TableHead className="text-right">Ertelendi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {veri.fizyoterapistler.map((f) => (
                      <TableRow key={f.FizyoterapistAdi}>
                        <TableCell className="font-semibold">{f.FizyoterapistAdi}</TableCell>
                        <TableCell className="text-right">{f.ToplamRandevu}</TableCell>
                        <TableCell className="text-right text-emerald-700">{f.Geldi}</TableCell>
                        <TableCell className="text-right text-amber-600">{f.Gelmedi}</TableCell>
                        <TableCell className="text-right text-red-600">{f.Iptal}</TableCell>
                        <TableCell className="text-right text-violet-600">{f.Ertelendi}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {/* Mobil: kartlar */}
              <div className="space-y-2 md:hidden">
                {veri.fizyoterapistler.map((f) => (
                  <div key={f.FizyoterapistAdi} className="rounded-lg border bg-white/80 p-3">
                    <div className="mb-2 font-semibold">{f.FizyoterapistAdi}</div>
                    <div className="grid grid-cols-3 gap-1 text-sm">
                      <span>Toplam: <b>{f.ToplamRandevu}</b></span>
                      <span className="text-emerald-700">Geldi: <b>{f.Geldi}</b></span>
                      <span className="text-amber-600">Gelmedi: <b>{f.Gelmedi}</b></span>
                      <span className="text-red-600">İptal: <b>{f.Iptal}</b></span>
                      <span className="text-violet-600">Ertelendi: <b>{f.Ertelendi}</b></span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <BosVeri>Bu dönemde fizyoterapist raporu bulunmuyor.</BosVeri>
          )}
        </Bolum>

        {/* Finans */}
        <Bolum simge={Wallet} baslik={`${donem.ad} Finansal Özet`}>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Kutu etiket="Toplam Tahsilat" deger={tlGoster(veri.finans.ToplamTahsilat)} renk="seans" />
            <Kutu etiket="Nakit" deger={tlGoster(veri.finans.Nakit)} />
            <Kutu etiket="Kart" deger={tlGoster(veri.finans.Kart)} />
            <Kutu etiket="Havale" deger={tlGoster(veri.finans.Havale)} />
          </div>
          {/* Genel kalan alacak seçilen aya bağlı değil, güncel toplamdır */}
          <div className="mt-2 rounded-lg border border-red-200 bg-red-50/70 p-3">
            <div className="text-xs font-semibold text-muted-foreground">Genel Kalan Alacak</div>
            <div className="text-2xl font-bold text-red-600">{tlGoster(veri.genelKalanAlacak)}</div>
            <div className="text-xs text-muted-foreground">
              Tüm onaylı paketlerden kalan güncel toplam alacak (seçilen aya bağlı değil)
            </div>
          </div>
        </Bolum>
      </div>
    </div>
  );
}