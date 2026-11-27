// Pilates Ölçümü Ekle: aktif Pilates dönemindeki danışana yeni ölçüm kaydeder.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  CalendarDays,
  CircleCheck,
  Ruler,
  Scale,
  Activity,
  Footprints,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Mesaj } from "@/components/FormParcalari";
import { istek } from "@/lib/api";
import { tarihGoster } from "@/lib/bicim";

// Backend'den gelen form bilgisi
type FormBilgisi = {
  hasta: { Id: number; AdSoyad: string };
  pilates: { SurecTedaviTuruId: number; BaslangicTarihi: string | null };
  bugun: string; // "YYYY-MM-DD" (Türkiye saatine göre)
};

// Ölçüm alanları (backend'deki adlarla aynı)
type Alan = "Kilo" | "Bel" | "Kalca" | "Gogus" | "SagKol" | "SolKol" | "SagBacak" | "SolBacak";

type Grup = {
  baslik: string;
  Simge: LucideIcon;
  sutun: string; // masaüstünde kaç sütun
  alanlar: { alan: Alan; ad: string; birim: string; ornek: string }[];
};

// Formdaki bölümler (PHP sayfasındaki sıra ve örnekler)
const GRUPLAR: Grup[] = [
  {
    baslik: "Genel",
    Simge: Scale,
    sutun: "md:grid-cols-2",
    alanlar: [{ alan: "Kilo", ad: "Kilo", birim: "kg", ornek: "Örn: 68,50" }],
  },
  {
    baslik: "Gövde Ölçümleri",
    Simge: Ruler,
    sutun: "md:grid-cols-3",
    alanlar: [
      { alan: "Bel", ad: "Bel", birim: "cm", ornek: "Örn: 78" },
      { alan: "Kalca", ad: "Kalça", birim: "cm", ornek: "Örn: 98" },
      { alan: "Gogus", ad: "Göğüs", birim: "cm", ornek: "Örn: 90" },
    ],
  },
  {
    baslik: "Kol Ölçümleri",
    Simge: Activity,
    sutun: "md:grid-cols-2",
    alanlar: [
      { alan: "SagKol", ad: "Sağ Kol", birim: "cm", ornek: "Örn: 29" },
      { alan: "SolKol", ad: "Sol Kol", birim: "cm", ornek: "Örn: 29" },
    ],
  },
  {
    baslik: "Bacak Ölçümleri",
    Simge: Footprints,
    sutun: "md:grid-cols-2",
    alanlar: [
      { alan: "SagBacak", ad: "Sağ Bacak", birim: "cm", ornek: "Örn: 54" },
      { alan: "SolBacak", ad: "Sol Bacak", birim: "cm", ornek: "Örn: 54" },
    ],
  },
];

// Boş form değerleri
const BOS_DEGERLER: Record<Alan, string> = {
  Kilo: "",
  Bel: "",
  Kalca: "",
  Gogus: "",
  SagKol: "",
  SolKol: "",
  SagBacak: "",
  SolBacak: "",
};

// Sayı kontrolü: tam sayı ya da en fazla 2 ondalık (virgül veya nokta)
const SAYI_KALIBI = /^\d+([.,]\d{1,2})?$/;

export default function OlcumEkle() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [bilgi, setBilgi] = useState<FormBilgisi | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");

  const [tarih, setTarih] = useState("");
  const [degerler, setDegerler] = useState<Record<Alan, string>>(BOS_DEGERLER);
  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  // Form bilgisini çek; tarih alanına bugünü yaz
  useEffect(() => {
    istek<FormBilgisi>(`/pilates/${id}/olcum-formu`)
      .then((v) => {
        setBilgi(v);
        setTarih(v.bugun);
      })
      .catch((e: Error) => setYuklemeHatasi(e.message));
  }, [id]);

  // Ölçüm kutusuna sadece rakam, virgül ve nokta yazılabilir
  function degerDegisti(alan: Alan, metin: string) {
    const temiz = metin.replace(/[^\d.,]/g, "");
    setDegerler((d) => ({ ...d, [alan]: temiz }));
  }

  async function kaydet(e: React.FormEvent) {
    e.preventDefault();
    setHata("");

    // Önce tarayıcıda kontrol (sunucu da aynı kontrolleri yapıyor)
    if (!tarih) {
      setHata("Ölçüm tarihi seçilmelidir.");
      return;
    }
    for (const grup of GRUPLAR) {
      for (const { alan, ad } of grup.alanlar) {
        const deger = degerler[alan].trim();
        if (deger !== "" && !SAYI_KALIBI.test(deger)) {
          setHata(`${ad} için geçerli bir sayı giriniz (en fazla 2 ondalık).`);
          return;
        }
      }
    }
    if (Object.values(degerler).every((d) => d.trim() === "")) {
      setHata("En az bir ölçüm değeri giriniz.");
      return;
    }

    // Virgülleri noktaya çevirip metin olarak gönder (boş = ölçülmedi)
    const govde: Record<string, string> = { OlcumTarihi: tarih };
    for (const [alan, deger] of Object.entries(degerler)) {
      govde[alan] = deger.trim().replace(",", ".");
    }

    setKaydediliyor(true);
    try {
      await istek(`/pilates/${id}/olcum`, {
        method: "POST",
        body: JSON.stringify(govde),
      });
      // Kayıttan sonra danışan detayına dön, mesajı orada göster
      navigate(`/danisanlar/${id}`, { state: { bilgi: "Pilates ölçümü kaydedildi." } });
    } catch (e) {
      setHata((e as Error).message);
      window.scrollTo({ top: 0, behavior: "smooth" }); // hata görünsün
    } finally {
      setKaydediliyor(false);
    }
  }

  // ---------- YÜKLEME HATASI / YÜKLENİYOR ----------
  if (yuklemeHatasi) {
    return (
      <div className="space-y-4">
        <Mesaj tur="hata">{yuklemeHatasi}</Mesaj>
        <Button variant="outline" asChild>
          <Link to={`/danisanlar/${id}`}>
            <ArrowLeft /> Danışan Detayı
          </Link>
        </Button>
      </div>
    );
  }
  if (!bilgi) return <p className="text-muted-foreground">Yükleniyor...</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* ---------- BAŞLIK ---------- */}
      <Card className="py-4">
        <CardContent className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <Ruler className="h-6 w-6 text-primary" /> Pilates Ölçümü Ekle
            </h1>
            <p className="text-sm text-muted-foreground">
              {bilgi.hasta.AdSoyad} · Pilates
              {bilgi.pilates.BaslangicTarihi && ` · Başlangıç: ${tarihGoster(bilgi.pilates.BaslangicTarihi)}`}
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link to={`/danisanlar/${id}`}>
              <ArrowLeft /> Danışan Detayı
            </Link>
          </Button>
        </CardContent>
      </Card>

      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      {/* ---------- FORM ---------- */}
      <Card className="py-4">
        <CardContent className="px-4">
          <form onSubmit={kaydet} className="space-y-6">
            {/* Ölçüm tarihi (ileri tarih seçilemez) */}
            <div className="space-y-1.5 border-b pb-5">
              <label htmlFor="olcum-tarihi" className="flex items-center gap-1.5 text-sm font-semibold">
                <CalendarDays className="h-4 w-4 text-primary" /> Ölçüm Tarihi
              </label>
              <Input
                id="olcum-tarihi"
                type="date"
                value={tarih}
                max={bilgi.bugun}
                onChange={(e) => setTarih(e.target.value)}
                className="sm:max-w-60"
              />
            </div>

            {/* Ölçüm bölümleri */}
            {GRUPLAR.map(({ baslik, Simge, sutun, alanlar }) => (
              <div key={baslik} className="space-y-3">
                <p className="flex items-center gap-2 font-bold">
                  <Simge className="h-4 w-4 text-primary" /> {baslik}
                </p>
                <div className={`grid grid-cols-1 gap-3 ${sutun}`}>
                  {alanlar.map(({ alan, ad, birim, ornek }) => (
                    <div key={alan} className="space-y-1.5">
                      <label htmlFor={alan} className="text-sm font-semibold">
                        {ad}
                      </label>
                      {/* Birim kutunun sağında yazar */}
                      <div className="relative">
                        <Input
                          id={alan}
                          inputMode="decimal"
                          placeholder={ornek}
                          value={degerler[alan]}
                          onChange={(e) => degerDegisti(alan, e.target.value)}
                          className="pr-12"
                        />
                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-semibold text-primary">
                          {birim}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            <p className="text-xs text-muted-foreground">
              Ölçülmeyen alanları boş bırakabilirsiniz; en az bir değer girilmelidir.
            </p>

            <Button type="submit" disabled={kaydediliyor} className="w-full sm:w-auto">
              <CircleCheck /> {kaydediliyor ? "Kaydediliyor..." : "Ölçümü Kaydet"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}