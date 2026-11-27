// Dashboard (ana sayfa, dashboard.php'nin karşılığı)
// Bugünün özet sayıları, sıradaki randevu ve bugünün randevu listesi.
// Sayfa açıkken her dakika kendini yeniler.

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  Activity, CalendarDays, CheckCircle2, Clock, Hourglass, UserCheck, UserX,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { istek } from "@/lib/api";
import { tarihGoster } from "@/lib/bicim";

type BugunRandevu = {
  Id: number;
  HastaId: number;
  Saat: string; // "YYYY-MM-DDTHH:mm"
  AdSoyad: string;
  FizyoterapistAdi: string | null;
  TedaviAdi: string | null;
  Durum: string | null;
  HastaOnayi: string | null;
};

type DashboardVerisi = {
  tarih: string;
  ozet: {
    BugunkuRandevu: number;
    BugunBekleyen: number;
    BugunGelen: number;
    BugunGelmeyen: number;
    BugunKullanilanSeans: number;
  };
  siradaki: BugunRandevu | null;
  randevular: BugunRandevu[];
};

// "YYYY-MM-DDTHH:mm" → "HH:mm"
const saatKismi = (s: string) => s.slice(11, 16);

// Durum rozet renkleri
const DURUM_RENK: Record<string, string> = {
  Bekliyor: "bg-amber-100 text-amber-800 border-amber-200",
  Geldi: "bg-emerald-100 text-emerald-800 border-emerald-200",
  Gelmedi: "bg-red-100 text-red-700 border-red-200",
  "İptal Etti": "bg-red-100 text-red-700 border-red-200",
  Ertelendi: "bg-sky-100 text-sky-800 border-sky-200",
};

// Danışan onayı rozet renkleri (boş = Bekleniyor)
const ONAY_RENK: Record<string, string> = {
  Bekleniyor: "bg-slate-100 text-slate-700 border-slate-200",
  "Geleceğim": "bg-emerald-100 text-emerald-800 border-emerald-200",
  "Gelemeyeceğim": "bg-red-100 text-red-700 border-red-200",
};

function Rozet({ metin, renkler }: { metin: string; renkler: Record<string, string> }) {
  const renk = renkler[metin] ?? "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${renk}`}>
      {metin}
    </span>
  );
}

// Özet kartı
function SayiKarti({ simge: Simge, baslik, deger, alt }: {
  simge: typeof Clock;
  baslik: string;
  deger: string | number;
  alt?: string;
}) {
  return (
    <Card className="bg-white/90 backdrop-blur transition hover:-translate-y-0.5 hover:shadow-md">
      <CardContent>
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <Simge className="size-5 text-primary" />
          {baslik}
        </div>
        <div className="text-3xl font-bold text-slate-800">{deger}</div>
        {alt && <div className="mt-2 text-sm text-muted-foreground">{alt}</div>}
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [veri, setVeri] = useState<DashboardVerisi | null>(null);
  const [hata, setHata] = useState("");
  const [yenile, setYenile] = useState(0);

  // Her dakika yenileme sayacını artır (sıradaki randevu güncel kalsın)
  useEffect(() => {
    const zamanlayici = setInterval(() => setYenile((s) => s + 1), 60_000);
    return () => clearInterval(zamanlayici);
  }, []);

  // Veriyi yükle (ilk açılışta ve her yenilemede)
  useEffect(() => {
    let vazgecildi = false;
    istek<DashboardVerisi>("/dashboard")
      .then((v) => { if (!vazgecildi) { setVeri(v); setHata(""); } })
      .catch((e: Error) => { if (!vazgecildi) setHata(e.message); });
    return () => { vazgecildi = true; };
  }, [yenile]);

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-extrabold italic text-teal-700">
          <Activity className="size-8" />
          FizyoTakip
        </h1>
        <p className="text-muted-foreground">
          Klinik Yönetim Paneli{veri && ` · ${tarihGoster(veri.tarih)}`}
        </p>
      </div>

      {hata && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{hata}</div>
      )}

      {!veri && !hata && <p className="text-sm text-muted-foreground">Yükleniyor...</p>}

      {veri && (
        <>
          {/* Özet kartları */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <SayiKarti
              simge={Clock}
              baslik="Sıradaki Randevu"
              deger={veri.siradaki ? saatKismi(veri.siradaki.Saat) : "—"}
              alt={veri.siradaki ? veri.siradaki.AdSoyad : "Bugün yaklaşan randevu yok."}
            />
            <SayiKarti simge={CalendarDays} baslik="Bugünkü Randevu" deger={veri.ozet.BugunkuRandevu} />
            <SayiKarti simge={Hourglass} baslik="Bugün Bekleyen Randevu" deger={veri.ozet.BugunBekleyen} />
            <SayiKarti simge={UserCheck} baslik="Bugün Gelen" deger={veri.ozet.BugunGelen} />
            <SayiKarti simge={UserX} baslik="Bugün Gelmeyen" deger={veri.ozet.BugunGelmeyen} />
            <SayiKarti simge={CheckCircle2} baslik="Bugün Kullanılan Seans" deger={veri.ozet.BugunKullanilanSeans} />
          </div>

          {/* Bugünün randevuları */}
          <Card className="bg-white/90 backdrop-blur">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarDays className="size-5 text-primary" />
                Bugünün Randevuları
              </CardTitle>
              <Button variant="outline" onClick={() => navigate("/randevular")}>
                Tüm Randevular
              </Button>
            </CardHeader>
            <CardContent>
              {veri.randevular.length === 0 ? (
                <div className="rounded-lg border border-dashed bg-white/70 p-3 text-sm text-muted-foreground">
                  Bugün için kayıtlı randevu bulunmuyor.
                </div>
              ) : (
                <>
                  {/* Masaüstü: tablo */}
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Saat</TableHead>
                          <TableHead>Danışan</TableHead>
                          <TableHead>Tedavi</TableHead>
                          <TableHead>Fizyoterapist</TableHead>
                          <TableHead>Danışan Onayı</TableHead>
                          <TableHead>Durum</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {veri.randevular.map((r) => (
                          <TableRow key={r.Id}>
                            <TableCell className="font-bold">{saatKismi(r.Saat)}</TableCell>
                            <TableCell>
                              <Link to={`/danisanlar/${r.HastaId}`} className="font-medium hover:text-primary hover:underline">
                                {r.AdSoyad}
                              </Link>
                            </TableCell>
                            <TableCell>{r.TedaviAdi ?? "—"}</TableCell>
                            <TableCell>{r.FizyoterapistAdi ?? "—"}</TableCell>
                            <TableCell><Rozet metin={r.HastaOnayi ?? "Bekleniyor"} renkler={ONAY_RENK} /></TableCell>
                            <TableCell><Rozet metin={r.Durum ?? "—"} renkler={DURUM_RENK} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Mobil: kartlar */}
                  <div className="space-y-2 md:hidden">
                    {veri.randevular.map((r) => (
                      <div key={r.Id} className="rounded-lg border bg-white/80 p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-lg font-bold">
                            <Clock className="size-4 text-primary" />
                            {saatKismi(r.Saat)}
                          </span>
                          <Rozet metin={r.Durum ?? "—"} renkler={DURUM_RENK} />
                        </div>
                        <Link to={`/danisanlar/${r.HastaId}`} className="font-semibold hover:text-primary">
                          {r.AdSoyad}
                        </Link>
                        <div className="mt-2 space-y-1 border-t pt-2 text-sm text-muted-foreground">
                          <div className="flex justify-between gap-2">
                            <span>Tedavi</span>
                            <span className="text-right text-slate-700">{r.TedaviAdi ?? "—"}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>Fizyoterapist</span>
                            <span className="text-right text-slate-700">{r.FizyoterapistAdi ?? "—"}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span>Danışan Onayı</span>
                            <Rozet metin={r.HastaOnayi ?? "Bekleniyor"} renkler={ONAY_RENK} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}