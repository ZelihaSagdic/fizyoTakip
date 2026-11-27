// Danışan Arşivi sayfası: arşivlenmiş danışanlar, arama ve arşivden çıkarma.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { Search, Eye, ArchiveRestore, Phone, UserRound } from "lucide-react";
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
import { useOnay } from "@/lib/onay";

type ArsivHasta = {
  Id: number;
  AdSoyad: string;
  Telefon: string;
  FizyoterapistAdi: string | null;
  Tedaviler: string[]; // son süreçteki tedaviler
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

export default function Arsiv() {
  const onayla = useOnay();
  const [hastalar, setHastalar] = useState<ArsivHasta[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [bilgi, setBilgi] = useState("");
  const [arama, setArama] = useState("");

  useEffect(() => {
    istek<ArsivHasta[]>("/hastalar/arsiv")
      .then(setHastalar)
      .catch((e: Error) => setHata(e.message))
      .finally(() => setYukleniyor(false));
  }, []);

  // Satırdaki tüm bilgilerde arama (PHP ile aynı)
  const filtrelenmis = useMemo(() => {
    const aranan = arama.toLocaleLowerCase("tr-TR").trim();
    return hastalar.filter((h) =>
      [h.AdSoyad, h.Telefon, h.FizyoterapistAdi ?? "", ...h.Tedaviler]
        .join(" ")
        .toLocaleLowerCase("tr-TR")
        .includes(aranan)
    );
  }, [hastalar, arama]);

  // Arşivden çıkar: onay al (FizyoTakip penceresi), backend'e gönder, listeden kaldır
  async function arsivdenCikar(h: ArsivHasta) {
    const onaylandi = await onayla({
      baslik: "Arşivden çıkar",
      mesaj: `${h.AdSoyad} adlı danışanı arşivden çıkarmak istediğinize emin misiniz?`,
      onayMetni: "Arşivden Çıkar",
    });
    if (!onaylandi) return;
    setHata("");
    setBilgi("");
    try {
      await istek(`/hastalar/${h.Id}/arsivden-cikar`, { method: "PATCH" });
      setHastalar((onceki) => onceki.filter((x) => x.Id !== h.Id));
      setBilgi(`${h.AdSoyad} arşivden çıkarıldı ve aktif danışanlara taşındı.`);
    } catch (e) {
      setHata((e as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Danışan Arşivi</h1>
        <p className="text-muted-foreground">Arşivlenmiş danışan kayıtlarını görüntüleyin ve yönetin.</p>
      </div>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}
      {bilgi && <Mesaj tur="basari">{bilgi}</Mesaj>}

      {yukleniyor ? (
        <p className="text-muted-foreground">Yükleniyor...</p>
      ) : hastalar.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground">Arşivlenmiş danışan bulunmuyor.</CardContent>
        </Card>
      ) : (
        <>
          {/* Arama */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary" />
            <Input
              className="bg-background pl-9"
              placeholder="Arşivde danışan ara..."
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
                        <TableCell className="pr-4">
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="outline" asChild>
                              <Link to={`/danisanlar/${h.Id}`}>
                                <Eye /> Detay
                              </Link>
                            </Button>
                            <Button size="sm" onClick={() => arsivdenCikar(h)}>
                              <ArchiveRestore /> Arşivden Çıkar
                            </Button>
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
                      </div>
                      <div className="border-t pt-3">
                        <TedaviRozetleri tedaviler={h.Tedaviler} />
                      </div>
                      <div className="grid grid-cols-2 gap-2 border-t pt-3">
                        <Button size="sm" variant="outline" asChild>
                          <Link to={`/danisanlar/${h.Id}`}>
                            <Eye /> Detay
                          </Link>
                        </Button>
                        <Button size="sm" onClick={() => arsivdenCikar(h)}>
                          <ArchiveRestore /> Arşivden Çıkar
                        </Button>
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