// Randevular sayfası: arama, fizyoterapist ve tarih (yıl / ay / gün) filtresi,
// durum ve hasta onayı değiştirme, düzenleme ve saat takası.
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import {
  Search,
  CalendarCheck,
  RotateCcw,
  Users,
  Pencil,
  ArrowLeftRight,
  Clock,
  UserRound,
  CalendarDays,
  ChevronDown,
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Secim, Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";
import { tarihGoster } from "@/lib/bicim";
import { useOnay } from "@/lib/onay"; // temalı onay penceresi (window.confirm yerine)

type Randevu = {
  Id: number;
  HastaId: number;
  AdSoyad: string;
  TedaviAdi: string | null;
  RandevuTarihi: string; // "YYYY-MM-DDTHH:mm"
  SureDakika: number;
  FizyoterapistId: number | null;
  FizyoterapistAdi: string | null;
  Durum: string;
  HastaOnayi: string | null; // null = Bekleniyor
  SeansDusuldu: boolean;
};

const DURUMLAR = ["Bekliyor", "Geldi", "Gelmedi", "İptal Etti", "Ertelendi"];
const ONAYLAR = ["Bekleniyor", "Geleceğim", "Gelemeyeceğim"];

// Ay filtresi: değer "01".."12" (tarih metnindeki ay kısmıyla aynı), ekranda Türkçe ad
const AYLAR = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
].map((ad, i) => ({ deger: String(i + 1).padStart(2, "0"), ad }));

// Durum ve onay rozet renkleri
const DURUM_RENK: Record<string, string> = {
  Bekliyor: "bg-primary/10 text-primary border-primary/30",
  Geldi: "bg-green-100 text-green-700 border-green-300",
  Gelmedi: "bg-red-100 text-red-700 border-red-300",
  "İptal Etti": "bg-gray-100 text-gray-600 border-gray-300",
  Ertelendi: "bg-amber-100 text-amber-800 border-amber-300",
};
const ONAY_RENK: Record<string, string> = {
  Bekleniyor: "bg-gray-100 text-gray-600 border-gray-300",
  "Geleceğim": "bg-green-100 text-green-700 border-green-300",
  "Gelemeyeceğim": "bg-red-100 text-red-700 border-red-300",
};

// Bilgisayarın bugünkü tarihi "YYYY-MM-DD" (Bugün butonu için)
function bugunMetni() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Seçilen ayın kaç gün çektiği (yıl seçilmemişse Şubat 29 sayılır; ay seçilmemişse 31)
function ayinGunSayisi(yil: string, ay: string) {
  if (!ay) return 31;
  const y = yil ? Number(yil) : 2024; // 2024 artık yıl: yıl seçilmemişse 29 Şubat da seçilebilsin
  return new Date(y, Number(ay), 0).getDate();
}

// Renkli rozet: tıklayınca seçenek menüsü açılır, seçilince onSec çalışır
function SecimRozeti({
  deger,
  secenekler,
  renkler,
  etiket,
  disabled,
  onSec,
}: {
  deger: string;
  secenekler: string[];
  renkler: Record<string, string>;
  etiket: string;
  disabled: boolean;
  onSec: (yeni: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label={etiket}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap disabled:opacity-50 ${renkler[deger] ?? ""}`}
        >
          {deger}
          <ChevronDown className="h-3 w-3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {secenekler.map((s) => (
          // setTimeout: önce menü kapansın, sonra (gerekirse) onay penceresi açılsın;
          // yoksa sayfa tıklanamaz kalabiliyor
          <DropdownMenuItem key={s} disabled={s === deger} onSelect={() => setTimeout(() => onSec(s), 0)}>
            {s}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Düzenle + Saat Takas butonları (tablo ve kartlarda ortak)
function Islemler({ id }: { id: number }) {
  return (
    <>
      <Button size="sm" variant="outline" asChild>
        <Link to={`/randevular/${id}/duzenle`}>
          <Pencil /> Düzenle
        </Link>
      </Button>
      <Button size="sm" variant="outline" asChild>
        <Link to={`/randevular/${id}/takas`}>
          <ArrowLeftRight /> Takas
        </Link>
      </Button>
    </>
  );
}

export default function Randevular() {
  // Onay penceresi
  const onayla = useOnay();

  // Başka sayfadan gelirken gönderilen bilgi mesajı
  const konum = useLocation();
  const [bilgi, setBilgi] = useState((konum.state as { bilgi?: string } | null)?.bilgi ?? "");

  const [randevular, setRandevular] = useState<Randevu[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");
  const [hata, setHata] = useState("");
  const [isleniyorId, setIsleniyorId] = useState<number | null>(null); // çift tıklamayı önler

  // Filtreler (tarih: yıl "2026", ay "11", gün "07"; boş = Tümü)
  const [arama, setArama] = useState("");
  const [fizyoFiltre, setFizyoFiltre] = useState("");
  const [yilFiltre, setYilFiltre] = useState("");
  const [ayFiltre, setAyFiltre] = useState("");
  const [gunFiltre, setGunFiltre] = useState("");

  useEffect(() => {
    istek<Randevu[]>("/randevular")
      .then(setRandevular)
      .catch((e: Error) => setYuklemeHatasi(e.message))
      .finally(() => setYukleniyor(false));
  }, []);

  // Randevularda geçen fizyoterapist adları (filtre listesi, PHP ile aynı)
  const fizyoterapistAdlari = useMemo(
    () =>
      [...new Set(randevular.map((r) => r.FizyoterapistAdi).filter((x): x is string => !!x))].sort((a, b) =>
        a.localeCompare(b, "tr")
      ),
    [randevular]
  );

  // Yıl listesi: randevularda geçen yıllar + bu yıl, yeniden eskiye
  const yillar = useMemo(() => {
    const kume = new Set(randevular.map((r) => r.RandevuTarihi.slice(0, 4)));
    kume.add(bugunMetni().slice(0, 4));
    return [...kume].sort((a, b) => b.localeCompare(a));
  }, [randevular]);

  // Gün listesi: seçilen ayın gün sayısı kadar ("01", "02", ...)
  const gunSayisi = ayinGunSayisi(yilFiltre, ayFiltre);
  const gunler = Array.from({ length: gunSayisi }, (_, i) => String(i + 1).padStart(2, "0"));

  // Yıl ya da ay değişince seçili gün o ayda yoksa (ör. 31 Şubat) gün temizlenir
  function yilSec(yil: string) {
    setYilFiltre(yil);
    if (Number(gunFiltre) > ayinGunSayisi(yil, ayFiltre)) setGunFiltre("");
  }
  function aySec(ay: string) {
    setAyFiltre(ay);
    // Ay "Tümü" yapılırsa gün de temizlenir (ay olmadan gün seçilemez)
    if (!ay || Number(gunFiltre) > ayinGunSayisi(yilFiltre, ay)) setGunFiltre("");
  }

  // Bugün butonu: yıl, ay ve gün bugüne ayarlanır
  function bugunuSec() {
    const b = bugunMetni();
    setYilFiltre(b.slice(0, 4));
    setAyFiltre(b.slice(5, 7));
    setGunFiltre(b.slice(8, 10));
  }

  // Filtreler birlikte çalışır; sonuç günlere göre yeniden eskiye,
  // aynı günün randevuları ise sabahtan akşama sıralanır
  const filtrelenmis = useMemo(() => {
    const aranan = arama.toLocaleLowerCase("tr-TR").trim();
    return randevular
      .filter((r) => {
        const metin = [r.AdSoyad, r.TedaviAdi ?? "", r.Durum, r.HastaOnayi ?? "Bekleniyor", r.FizyoterapistAdi ?? ""]
          .join(" ")
          .toLocaleLowerCase("tr-TR");
        const t = r.RandevuTarihi; // "YYYY-MM-DDTHH:mm"
        return (
          metin.includes(aranan) &&
          (fizyoFiltre === "" || r.FizyoterapistAdi === fizyoFiltre) &&
          (yilFiltre === "" || t.slice(0, 4) === yilFiltre) &&
          (ayFiltre === "" || t.slice(5, 7) === ayFiltre) &&
          (gunFiltre === "" || t.slice(8, 10) === gunFiltre)
        );
      })
      .sort((a, b) => {
        const gunA = a.RandevuTarihi.slice(0, 10);
        const gunB = b.RandevuTarihi.slice(0, 10);
        if (gunA !== gunB) return gunB.localeCompare(gunA); // günler: yeniden eskiye
        // Aynı gün: saat erkenden geçe, saat de aynıysa Id sırası
        return a.RandevuTarihi.localeCompare(b.RandevuTarihi) || a.Id - b.Id;
      });
  }, [randevular, arama, fizyoFiltre, yilFiltre, ayFiltre, gunFiltre]);

  // Ortak işlem akışı: gönder, listede güncelle, mesaj göster
  async function guncelle(r: Randevu, adres: string, govde: object, degisiklik: Partial<Randevu>, mesaj: string) {
    setHata("");
    setBilgi("");
    setIsleniyorId(r.Id);
    try {
      await istek(adres, { method: "PATCH", body: JSON.stringify(govde) });
      setRandevular((onceki) => onceki.map((x) => (x.Id === r.Id ? { ...x, ...degisiklik } : x)));
      setBilgi(mesaj);
    } catch (e) {
      setHata((e as Error).message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsleniyorId(null);
    }
  }

  async function durumDegistir(r: Randevu, yeni: string) {
    // Geldi / Gelmedi seans düşürebilir: önce onay penceresi (Vazgeç → hiçbir şey yapma)
    if (yeni === "Geldi" || yeni === "Gelmedi") {
      const tamam = await onayla({
        baslik: "Randevu durumu",
        mesaj: `${r.AdSoyad} randevusu "${yeni}" olarak işaretlenecek. Gerekirse paketten seans düşülecek. Onaylıyor musunuz?`,
        onayMetni: `"${yeni}" Olarak İşaretle`,
      });
      if (!tamam) return;
    }
    guncelle(r, `/randevular/${r.Id}/durum`, { Durum: yeni }, { Durum: yeni }, `${r.AdSoyad} randevusunun durumu "${yeni}" yapıldı.`);
  }

  function onayDegistir(r: Randevu, yeni: string) {
    guncelle(
      r,
      `/randevular/${r.Id}/onay`,
      { HastaOnayi: yeni },
      { HastaOnayi: yeni === "Bekleniyor" ? null : yeni },
      `${r.AdSoyad} için danışan onayı "${yeni}" yapıldı.`
    );
  }

  // Durum ve onay rozetleri (tablo ve kartlarda ortak)
  const durumRozeti = (r: Randevu) => (
    <SecimRozeti
      deger={r.Durum}
      secenekler={DURUMLAR}
      renkler={DURUM_RENK}
      etiket="Randevu durumu"
      disabled={isleniyorId === r.Id}
      onSec={(y) => durumDegistir(r, y)}
    />
  );
  const onayRozeti = (r: Randevu) => (
    <SecimRozeti
      deger={r.HastaOnayi ?? "Bekleniyor"}
      secenekler={ONAYLAR}
      renkler={ONAY_RENK}
      etiket="Danışan onayı"
      disabled={isleniyorId === r.Id}
      onSec={(y) => onayDegistir(r, y)}
    />
  );

  return (
    <div className="space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Randevular</h1>
          <p className="text-muted-foreground">Randevuları görüntüleyin ve yönetin.</p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/danisanlar">
            <Users /> Danışan Listesi
          </Link>
        </Button>
      </div>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}
      {bilgi && <Mesaj tur="basari">{bilgi}</Mesaj>}

      {/* ---------- FİLTRELER ---------- */}
      <div className="space-y-2">
        {/* 1. satır: arama + fizyoterapist */}
        <div className="grid gap-2 md:grid-cols-[1.5fr_1fr]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary" />
            <Input
              className="bg-background pl-9"
              placeholder="Danışan, tedavi veya durum ara..."
              value={arama}
              onChange={(e) => setArama(e.target.value)}
            />
          </div>
          <Secim value={fizyoFiltre} onChange={(e) => setFizyoFiltre(e.target.value)} aria-label="Fizyoterapist filtresi">
            <option value="">Tüm Fizyoterapistler</option>
            {fizyoterapistAdlari.map((ad) => (
              <option key={ad} value={ad}>
                {ad}
              </option>
            ))}
          </Secim>
        </div>

        {/* 2. satır: yıl / ay / gün + Bugün / Temizle */}
        <div className="grid gap-2 md:grid-cols-[1fr_auto]">
          <div className="grid grid-cols-3 gap-2">
            <Secim value={yilFiltre} onChange={(e) => yilSec(e.target.value)} aria-label="Yıl filtresi">
              <option value="">Tüm Yıllar</option>
              {yillar.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Secim>
            <Secim value={ayFiltre} onChange={(e) => aySec(e.target.value)} aria-label="Ay filtresi">
              <option value="">Tüm Aylar</option>
              {AYLAR.map((a) => (
                <option key={a.deger} value={a.deger}>
                  {a.ad}
                </option>
              ))}
            </Secim>
            {/* Gün ancak ay seçilince seçilebilir */}
            <Secim
              value={gunFiltre}
              onChange={(e) => setGunFiltre(e.target.value)}
              disabled={!ayFiltre}
              aria-label="Gün filtresi"
            >
              <option value="">{ayFiltre ? "Tüm Günler" : "Önce ay seçin"}</option>
              {gunler.map((g) => (
                <option key={g} value={g}>
                  {Number(g)}
                </option>
              ))}
            </Secim>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={bugunuSec}>
              <CalendarCheck /> Bugün
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setArama("");
                setFizyoFiltre("");
                setYilFiltre("");
                setAyFiltre("");
                setGunFiltre("");
              }}
            >
              <RotateCcw /> Temizle
            </Button>
          </div>
        </div>
      </div>

      {/* ---------- İÇERİK ---------- */}
      {yukleniyor ? (
        <p className="text-muted-foreground">Yükleniyor...</p>
      ) : yuklemeHatasi ? (
        <Mesaj tur="hata">{yuklemeHatasi}</Mesaj>
      ) : filtrelenmis.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground">
            {randevular.length === 0 ? "Henüz randevu yok." : "Filtrelere uygun randevu bulunamadı."}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Kaç randevu gösteriliyor */}
          <p className="text-sm text-muted-foreground">{filtrelenmis.length} randevu gösteriliyor.</p>

          {/* MASAÜSTÜ TABLO */}
          <Card className="hidden py-0 md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Danışan</TableHead>
                  <TableHead>Tarih</TableHead>
                  <TableHead>Saat</TableHead>
                  <TableHead>Süre</TableHead>
                  <TableHead>Fizyoterapist</TableHead>
                  <TableHead>Durum</TableHead>
                  <TableHead>Danışan Onayı</TableHead>
                  <TableHead className="pr-4 text-right">İşlemler</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtrelenmis.map((r) => (
                  <TableRow key={r.Id}>
                    <TableCell className="pl-4">
                      <p className="font-semibold">{r.AdSoyad}</p>
                      <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        {r.TedaviAdi ?? "Tedavi Türü Yok"}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{tarihGoster(r.RandevuTarihi.slice(0, 10))}</TableCell>
                    <TableCell className="font-semibold">{r.RandevuTarihi.slice(11, 16)}</TableCell>
                    <TableCell className="whitespace-nowrap">{r.SureDakika} dk</TableCell>
                    <TableCell>{r.FizyoterapistAdi ?? "-"}</TableCell>
                    <TableCell>{durumRozeti(r)}</TableCell>
                    <TableCell>{onayRozeti(r)}</TableCell>
                    <TableCell className="pr-4">
                      <div className="flex justify-end gap-1">
                        <Islemler id={r.Id} />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          {/* MOBİL KARTLAR */}
          <div className="space-y-3 md:hidden">
            {filtrelenmis.map((r) => (
              <Card key={r.Id} className="py-4">
                <CardContent className="space-y-3 px-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xl font-bold text-primary">{r.RandevuTarihi.slice(11, 16)}</p>
                      <p className="font-semibold">{r.AdSoyad}</p>
                    </div>
                    {durumRozeti(r)}
                  </div>

                  <span className="inline-block rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    {r.TedaviAdi ?? "Tedavi Türü Yok"}
                  </span>

                  <div className="grid grid-cols-2 gap-2 border-t pt-3 text-sm text-muted-foreground">
                    <span className="flex items-center gap-2">
                      <CalendarDays className="h-4 w-4 text-primary" /> {tarihGoster(r.RandevuTarihi.slice(0, 10))}
                    </span>
                    <span className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-primary" /> {r.SureDakika} dk
                    </span>
                    <span className="col-span-2 flex items-center gap-2">
                      <UserRound className="h-4 w-4 text-primary" /> {r.FizyoterapistAdi ?? "-"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t pt-3 text-sm">
                    <span className="text-muted-foreground">Danışan Onayı</span>
                    {onayRozeti(r)}
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t pt-3">
                    <Islemler id={r.Id} />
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