// Aktif Danışanlar sayfası: arama, fizyoterapist filtresi,
// masaüstünde tablo, telefonda kart görünümü.
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import {
  Search,
  UserPlus,
  Eye,
  MoreHorizontal,
  CalendarPlus,
  Package,
  Ruler,
  Pencil,
  CircleCheck,
  Archive,
  Phone,
  UserRound,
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
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Secim, Mesaj } from "@/components/FormParcalari";
import { tarihGoster } from "@/lib/bicim";
import { istek } from "@/lib/api";
import { useOnay } from "@/lib/onay";

// Backend'den gelen danışan yapısı
type Hasta = {
  Id: number;
  AdSoyad: string;
  Telefon: string;
  DogumTarihi: string | null;
  FizyoterapistId: number | null;
  FizyoterapistAdi: string | null;
  AktifTedaviler: string[];
};

type Fizyoterapist = { Id: number; AdSoyad: string; Aktif: boolean };

// Tedavi rozetleri (tablo ve kartlarda ortak)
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

// ⋯ İşlem menüsü (tablo ve kartlarda ortak).
// onArsivle: "Arşive Al" seçilince çalışacak fonksiyon (sayfadan gelir)
function IslemMenusu({ hasta, onArsivle }: { hasta: Hasta; onArsivle: (h: Hasta) => void }) {
  // Pilates tedavisi varsa Ölçüm işlemi gösterilir (PHP ile aynı kural)
  const pilatesVar = hasta.AktifTedaviler.includes("Pilates");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="size-8" aria-label="Diğer işlemler">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to={`/randevular/yeni?hasta=${hasta.Id}`}>
            <CalendarPlus /> Randevu Ekle
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={`/danisanlar/${hasta.Id}/paket`}>
            <Package /> Seans Paketi
          </Link>
        </DropdownMenuItem>
        {pilatesVar && (
          <DropdownMenuItem asChild>
            <Link to={`/danisanlar/${hasta.Id}/olcum`}>
              <Ruler /> Ölçüm
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to={`/danisanlar/${hasta.Id}/duzenle`}>
            <Pencil /> Düzenle
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {/* Süreci Tamamla: kontrollerin yapıldığı ayrı sayfaya gider */}
        <DropdownMenuItem asChild>
          <Link to={`/danisanlar/${hasta.Id}/surec-tamamla`}>
            <CircleCheck /> Süreci Tamamla
          </Link>
        </DropdownMenuItem>
        {/* onSelect: menüden seçilince çalışır.
            setTimeout: onay penceresi, menü tamamen kapandıktan sonra açılsın
            (ikisi aynı anda olursa sayfa tıklanamaz kalabiliyor) */}
        <DropdownMenuItem variant="destructive" onSelect={() => setTimeout(() => onArsivle(hasta), 0)}>
          <Archive /> Arşive Al
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function Danisanlar() {
  const onayla = useOnay();
  // Başka sayfadan gelirken gönderilen bilgi mesajı (örn: yeni süreç başlatıldı)
  const konum = useLocation();
  const gelenBilgi = (konum.state as { bilgi?: string } | null)?.bilgi ?? "";

  const [hastalar, setHastalar] = useState<Hasta[]>([]);
  const [fizyoterapistler, setFizyoterapistler] = useState<Fizyoterapist[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");

  // İşlem sonrası mesajlar (örn: arşivleme)
  const [islemHatasi, setIslemHatasi] = useState("");
  const [bilgi, setBilgi] = useState(gelenBilgi);

  // Arama kutusu ve fizyoterapist filtresi ("" = tümü)
  const [arama, setArama] = useState("");
  const [fizyoFiltre, setFizyoFiltre] = useState("");

  // Sayfa açılınca danışanları ve fizyoterapistleri aynı anda çek
  useEffect(() => {
    Promise.all([istek<Hasta[]>("/hastalar"), istek<Fizyoterapist[]>("/fizyoterapistler")])
      .then(([h, f]) => {
        setHastalar(h);
        setFizyoterapistler(f.filter((x) => x.Aktif));
      })
      .catch((e: Error) => setYuklemeHatasi(e.message))
      .finally(() => setYukleniyor(false));
  }, []);

  // Filtrelenmiş liste (arama/filtre/liste değişince yeniden hesaplanır)
  const filtrelenmis = useMemo(() => {
    const aranan = arama.toLocaleLowerCase("tr-TR").trim();
    return hastalar.filter((h) => {
      const metin = [h.AdSoyad, h.Telefon, h.FizyoterapistAdi ?? "", ...h.AktifTedaviler]
        .join(" ")
        .toLocaleLowerCase("tr-TR");
      const aramaUyuyor = metin.includes(aranan);
      const fizyoUyuyor = fizyoFiltre === "" || String(h.FizyoterapistId) === fizyoFiltre;
      return aramaUyuyor && fizyoUyuyor;
    });
  }, [hastalar, arama, fizyoFiltre]);

  // Arşive al: onay al (FizyoTakip penceresi, kırmızı buton), backend'e gönder, listeden kaldır
  async function arsivle(h: Hasta) {
    const onaylandi = await onayla({
      baslik: "Arşive al",
      mesaj: `${h.AdSoyad} adlı danışanı arşive göndermek istediğinize emin misiniz?`,
      onayMetni: "Arşive Al",
      tehlikeli: true,
    });
    if (!onaylandi) return;
    setIslemHatasi("");
    setBilgi("");
    try {
      await istek(`/hastalar/${h.Id}/arsivle`, { method: "PATCH" });
      setHastalar((onceki) => onceki.filter((x) => x.Id !== h.Id));
      setBilgi(`${h.AdSoyad} arşive taşındı.`);
    } catch (e) {
      setIslemHatasi((e as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Danışan Listesi</h1>
          <p className="text-muted-foreground">Aktif danışanları görüntüleyin ve yönetin.</p>
        </div>
        <Button asChild>
          <Link to="/danisanlar/yeni">
            <UserPlus /> Yeni Danışan
          </Link>
        </Button>
      </div>

      {islemHatasi && <Mesaj tur="hata">{islemHatasi}</Mesaj>}
      {bilgi && <Mesaj tur="basari">{bilgi}</Mesaj>}

      {/* ---------- ARAMA VE FİLTRE ---------- */}
      <div className="grid gap-2 sm:grid-cols-[1.4fr_1fr]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary" />
          <Input
            className="bg-background pl-9"
            placeholder="Danışan ara..."
            value={arama}
            onChange={(e) => setArama(e.target.value)}
          />
        </div>
        <Secim
          value={fizyoFiltre}
          onChange={(e) => setFizyoFiltre(e.target.value)}
          aria-label="Fizyoterapist filtresi"
        >
          <option value="">Tüm Fizyoterapistler</option>
          {fizyoterapistler.map((f) => (
            <option key={f.Id} value={String(f.Id)}>
              {f.AdSoyad}
            </option>
          ))}
        </Secim>
      </div>

      {/* ---------- İÇERİK ---------- */}
      {yukleniyor ? (
        <p className="text-muted-foreground">Yükleniyor...</p>
      ) : yuklemeHatasi ? (
        <Mesaj tur="hata">{yuklemeHatasi}</Mesaj>
      ) : filtrelenmis.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground">
            {hastalar.length === 0 ? "Henüz aktif danışan yok." : "Aramaya uygun danışan bulunamadı."}
          </CardContent>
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
                  <TableHead>Doğum Tarihi</TableHead>
                  <TableHead>Aktif Tedaviler</TableHead>
                  <TableHead>Fizyoterapist</TableHead>
                  <TableHead className="pr-4 text-right">İşlemler</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtrelenmis.map((h) => (
                  <TableRow key={h.Id}>
                    <TableCell className="pl-4 font-semibold">{h.AdSoyad}</TableCell>
                    <TableCell>{h.Telefon}</TableCell>
                    <TableCell>{tarihGoster(h.DogumTarihi)}</TableCell>
                    <TableCell>
                      <TedaviRozetleri tedaviler={h.AktifTedaviler} />
                    </TableCell>
                    <TableCell>{h.FizyoterapistAdi ?? "-"}</TableCell>
                    <TableCell className="pr-4">
                      <div className="flex items-center justify-end gap-1">
                        <Button size="sm" asChild>
                          <Link to={`/danisanlar/${h.Id}`}>
                            <Eye /> Detay
                          </Link>
                        </Button>
                        <IslemMenusu hasta={h} onArsivle={arsivle} />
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
              <Card key={h.Id} className="gap-3 py-4">
                <CardContent className="space-y-3 px-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{h.AdSoyad}</p>
                    <div className="flex items-center gap-1">
                      <Button size="sm" asChild>
                        <Link to={`/danisanlar/${h.Id}`}>
                          <Eye /> Detay
                        </Link>
                      </Button>
                      <IslemMenusu hasta={h} onArsivle={arsivle} />
                    </div>
                  </div>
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
                    <TedaviRozetleri tedaviler={h.AktifTedaviler} />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}