// Tamamlanan Danışanlar sayfası: süreci tamamlanmış danışanlar, arama, yeni süreç başlatma.
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { Search, Eye, RefreshCw, Phone, UserRound, CalendarCheck } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";
import { saatGoster } from "@/lib/bicim";

type TamamlananHasta = {
  Id: number;
  AdSoyad: string;
  Telefon: string;
  FizyoterapistAdi: string | null;
  TamamlanmaTarihi: string | null; // "YYYY-MM-DDTHH:mm"
  Tedaviler: string[]; // son tamamlanan süreçteki tedaviler
};

// Tedavi rozetleri
function TedaviRozetleri({ tedaviler }: { tedaviler: string[] }) {
  if (tedaviler.length === 0) return <span className="text-muted-foreground">-</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {tedaviler.map((t) => (
        <span key={t} className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
          {t}
        </span>
      ))}
    </div>
  );
}

// Detay + Yeni Süreç Başlat butonları (tablo ve kartlarda ortak)
function Islemler({ id }: { id: number }) {
  return (
    <>
      <Button size="sm" variant="outline" asChild>
        <Link to={`/danisanlar/${id}`}>
          <Eye /> Detay
        </Link>
      </Button>
      {/* Hasta tekrar gelince yeni kayıt değil, aynı danışana yeni süreç açılır */}
      <Button size="sm" asChild>
        <Link to={`/danisanlar/${id}/yeni-surec`}>
          <RefreshCw /> Yeni Süreç Başlat
        </Link>
      </Button>
    </>
  );
}

export default function Tamamlanan() {
  // Süreç tamamlama sayfasından gelirken gönderilen mesaj
  const konum = useLocation();
  const bilgi = (konum.state as { bilgi?: string } | null)?.bilgi ?? "";

  const [hastalar, setHastalar] = useState<TamamlananHasta[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [arama, setArama] = useState("");

  useEffect(() => {
    istek<TamamlananHasta[]>("/surecler/tamamlanan")
      .then(setHastalar)
      .catch((e: Error) => setHata(e.message))
      .finally(() => setYukleniyor(false));
  }, []);

  // Satırdaki tüm bilgilerde arama (PHP ile aynı)
  const filtrelenmis = useMemo(() => {
    const aranan = arama.toLocaleLowerCase("tr-TR").trim();
    return hastalar.filter((h) =>
      [h.AdSoyad, h.Telefon, h.FizyoterapistAdi ?? "", saatGoster(h.TamamlanmaTarihi), ...h.Tedaviler]
        .join(" ")
        .toLocaleLowerCase("tr-TR")
        .includes(aranan)
    );
  }, [hastalar, arama]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Tamamlanan Danışanlar</h1>
        <p className="text-muted-foreground">
          Tedavi süreci tamamlanan danışanları görüntüleyin ve gerekirse yeni süreç başlatın.
        </p>
      </div>

      {bilgi && <Mesaj tur="basari">{bilgi}</Mesaj>}
      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      {yukleniyor ? (
        <p className="text-muted-foreground">Yükleniyor...</p>
      ) : hastalar.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground">Henüz tamamlanan danışan bulunmuyor.</CardContent>
        </Card>
      ) : (
        <>
          {/* Arama */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary" />
            <Input
              className="bg-background pl-9"
              placeholder="Tamamlanan danışan ara..."
              value={arama}
              onChange={(e) => setArama(e.target.value)}
            />
          </div>

          {filtrelenmis.length === 0 ? (
            <Card>
              <CardContent className="text-muted-foreground">Aramaya uygun danışan bulunamadı.</CardContent>
            </Card>
          ) : (
            <>
              {/* MASAÜSTÜ TABLO */}
              <Card className="hidden py-0 md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Ad Soyad</TableHead>
                      <TableHead>Telefon</TableHead>
                      <TableHead>Son Süreç Tedavileri</TableHead>
                      <TableHead>Fizyoterapist</TableHead>
                      <TableHead>Tamamlanma</TableHead>
                      <TableHead className="pr-4 text-right">İşlemler</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtrelenmis.map((h) => (
                      <TableRow key={h.Id}>
                        <TableCell className="pl-4 font-semibold">{h.AdSoyad}</TableCell>
                        <TableCell>{h.Telefon}</TableCell>
                        <TableCell>
                          <TedaviRozetleri tedaviler={h.Tedaviler} />
                        </TableCell>
                        <TableCell>{h.FizyoterapistAdi ?? "-"}</TableCell>
                        <TableCell className="whitespace-nowrap">{saatGoster(h.TamamlanmaTarihi)}</TableCell>
                        <TableCell className="pr-4">
                          <div className="flex justify-end gap-1">
                            <Islemler id={h.Id} />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>

              {/* MOBİL KARTLAR */}
              <div className="space-y-3 md:hidden">
                {filtrelenmis.map((h) => (
                  <Card key={h.Id} className="py-4">
                    <CardContent className="space-y-3 px-4">
                      <p className="font-semibold">{h.AdSoyad}</p>
                      <div className="space-y-1 border-t pt-3 text-sm">
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <Phone className="h-4 w-4 text-primary" /> Telefon
                          </span>
                          <span className="font-medium">{h.Telefon}</span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <UserRound className="h-4 w-4 text-primary" /> Fizyoterapist
                          </span>
                          <span className="font-medium">{h.FizyoterapistAdi ?? "-"}</span>
                        </p>
                        <p className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <CalendarCheck className="h-4 w-4 text-primary" /> Tamamlanma
                          </span>
                          <span className="font-medium">{saatGoster(h.TamamlanmaTarihi)}</span>
                        </p>
                      </div>
                      <div className="border-t pt-3">
                        <TedaviRozetleri tedaviler={h.Tedaviler} />
                      </div>
                      <div className="grid grid-cols-2 gap-2 border-t pt-3">
                        <Islemler id={h.Id} />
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