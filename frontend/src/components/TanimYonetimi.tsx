// TanimYonetimi: "ekle + listele + düzenle + aktif/pasif yap" ekranı.
// Fizyoterapistler ve tedavi türleri aynı yapıda olduğu için
// tek bileşen yazıp farklı bilgilerle (props) iki kez kullanıyoruz.
import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { istek } from "@/lib/api";
// Kalem simgesi (düzenle butonu için)
import { Pencil } from "lucide-react";

// Bir kayıt: her zaman Id ve Aktif var, isim alanının adı değişiyor
// (AdSoyad veya TedaviAdi), o yüzden diğer alanlar esnek bırakıldı.
type Kayit = { Id: number; Aktif: boolean } & Record<string, unknown>;

// Bileşenin dışarıdan aldığı bilgiler
type Props = {
  baslik: string;     // liste kartının başlığı
  aciklama: string;   // ekleme kartındaki açıklama
  yol: string;        // backend adresi, örn: "/fizyoterapistler"
  alan: string;       // isim alanının adı, örn: "AdSoyad"
  etiket: string;     // tablo başlığı, örn: "Ad Soyad"
  ornek: string;      // kutunun içindeki örnek yazı
  bosMesaj: string;   // liste boşsa gösterilecek mesaj
};

// PHP ile aynı sıralama: önce aktifler, sonra alfabetik (Türkçe kurallarıyla)
function sirala(liste: Kayit[], alan: string) {
  return [...liste].sort((a, b) => {
    if (a.Aktif !== b.Aktif) return a.Aktif ? -1 : 1;
    return String(a[alan]).localeCompare(String(b[alan]), "tr");
  });
}

export default function TanimYonetimi({
  baslik,
  aciklama,
  yol,
  alan,
  etiket,
  ornek,
  bosMesaj,
}: Props) {
  const [kayitlar, setKayitlar] = useState<Kayit[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  // Ekleme formu
  const [yeniDeger, setYeniDeger] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  // Düzenleme: hangi satır düzenleniyor (yoksa null) ve kutudaki yeni isim
  const [duzenlenenId, setDuzenlenenId] = useState<number | null>(null);
  const [duzenlenenDeger, setDuzenlenenDeger] = useState("");

  // Bileşen açıldığında listeyi backend'den çek
  useEffect(() => {
    istek<Kayit[]>(yol)
      .then(setKayitlar)
      .catch((e: Error) => setHata(e.message))
      .finally(() => setYukleniyor(false));
  }, [yol]);

  // ---------- EKLE ----------
  async function ekle() {
    const deger = yeniDeger.trim();
    if (!deger) return;

    setKaydediliyor(true);
    setHata("");
    try {
      // { [alan]: deger } → örn: { AdSoyad: "Ayşe Yılmaz" }
      const yeni = await istek<Kayit>(yol, {
        method: "POST",
        body: JSON.stringify({ [alan]: deger }),
      });
      setKayitlar((onceki) => sirala([...onceki, yeni], alan));
      setYeniDeger("");
    } catch (e) {
      setHata((e as Error).message);
    } finally {
      setKaydediliyor(false);
    }
  }

  // ---------- DÜZENLE ----------
  // Düzenle'ye basılınca: satırı düzenleme moduna al, mevcut ismi kutuya koy
  function duzenlemeyiBaslat(k: Kayit) {
    setHata("");
    setDuzenlenenId(k.Id);
    setDuzenlenenDeger(String(k[alan]));
  }

  // İptal veya Esc: düzenleme modundan çık, hiçbir şey kaydetme
  function duzenlemeyiIptalEt() {
    setDuzenlenenId(null);
    setDuzenlenenDeger("");
  }

  // Kaydet veya Enter: yeni ismi backend'e gönder
  async function duzenlemeyiKaydet(id: number) {
    const deger = duzenlenenDeger.trim();
    if (!deger) return;

    setHata("");
    try {
      const guncel = await istek<Kayit>(`${yol}/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ [alan]: deger }),
      });
      // Değişen kaydı listede güncelle, isim değiştiği için yeniden sırala
      setKayitlar((onceki) =>
        sirala(onceki.map((k) => (k.Id === id ? guncel : k)), alan)
      );
      duzenlemeyiIptalEt(); // düzenleme modundan çık
    } catch (e) {
      setHata((e as Error).message);
    }
  }

  // ---------- AKTİF / PASİF ----------
  async function durumDegistir(id: number) {
    setHata("");
    try {
      const guncel = await istek<Kayit>(`${yol}/${id}/durum`, { method: "PATCH" });
      setKayitlar((onceki) =>
        sirala(onceki.map((k) => (k.Id === id ? guncel : k)), alan)
      );
    } catch (e) {
      setHata((e as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      {/* Hata mesajı: hangi işlemde olursa olsun en üstte görünür */}
      {hata && (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {hata}
        </p>
      )}

      {/* ---------- EKLEME FORMU ---------- */}
      <Card>
        <CardHeader>
          <CardTitle>Yeni Ekle</CardTitle>
          <CardDescription>{aciklama}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* preventDefault: tarayıcının sayfayı yenilemesini engeller */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ekle();
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <Input
              placeholder={ornek}
              value={yeniDeger}
              onChange={(e) => setYeniDeger(e.target.value)}
              maxLength={100}
              aria-label={etiket}
            />
            <Button type="submit" disabled={kaydediliyor || !yeniDeger.trim()}>
              {kaydediliyor ? "Ekleniyor..." : "Ekle"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* ---------- LİSTE ---------- */}
      <Card>
        <CardHeader>
          <CardTitle>{baslik}</CardTitle>
        </CardHeader>
        <CardContent>
          {yukleniyor ? (
            <p className="text-muted-foreground">Yükleniyor...</p>
          ) : kayitlar.length === 0 ? (
            <p className="text-muted-foreground">{bosMesaj}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{etiket}</TableHead>
                  <TableHead>Durum</TableHead>
                  <TableHead className="text-right">İşlem</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {kayitlar.map((k) => {
                  // Bu satır şu an düzenleniyor mu?
                  const duzenleniyor = duzenlenenId === k.Id;

                  return (
                    <TableRow key={k.Id}>
                      {/* İsim: düzenleniyorsa yazı kutusu, değilse düz yazı */}
                      <TableCell className="font-medium">
                        {duzenleniyor ? (
                          <Input
                            value={duzenlenenDeger}
                            onChange={(e) => setDuzenlenenDeger(e.target.value)}
                            maxLength={100}
                            autoFocus
                            aria-label={etiket}
                            // Enter: kaydet, Esc: vazgeç
                            onKeyDown={(e) => {
                              if (e.key === "Enter") duzenlemeyiKaydet(k.Id);
                              if (e.key === "Escape") duzenlemeyiIptalEt();
                            }}
                          />
                        ) : (
                          String(k[alan])
                        )}
                      </TableCell>

                      {/* Durum etiketi: aktifse tema renginde, pasifse gri */}
                      <TableCell>
                        <span
                          className={
                            k.Aktif
                              ? "rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary"
                              : "rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
                          }
                        >
                          {k.Aktif ? "Aktif" : "Pasif"}
                        </span>
                      </TableCell>

                      {/* İşlem butonları: düzenleme modunda Kaydet/İptal, değilse Düzenle/Durum */}
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          {duzenleniyor ? (
                            <>
                              <Button
                                size="sm"
                                onClick={() => duzenlemeyiKaydet(k.Id)}
                                disabled={!duzenlenenDeger.trim()}
                              >
                                Kaydet
                              </Button>
                              <Button size="sm" variant="outline" onClick={duzenlemeyiIptalEt}>
                                İptal
                              </Button>
                            </>
                          ) : (
                                                       <>
                              {/* Aktifse kırmızımsı "Pasife Al", pasifse "Aktif Et" */}
                              <Button
                                size="sm"
                                variant="outline"
                                className={k.Aktif ? "text-destructive hover:text-destructive" : ""}
                                onClick={() => durumDegistir(k.Id)}
                              >
                                {k.Aktif ? "Pasife Al" : "Aktif Et"}
                              </Button>
                              {/* Düzenle: sadece kalem simgesi.
                                  ghost: kenarlıksız, sade buton
                                  title: fareyle üzerine gelince "Düzenle" yazısı çıkar
                                  aria-label: ekran okuyucular için buton adı */}
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-8 text-muted-foreground"
                                onClick={() => duzenlemeyiBaslat(k)}
                                title="Düzenle"
                                aria-label="Düzenle"
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}