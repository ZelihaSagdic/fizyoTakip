// Yeni Danışan Ekle sayfası.
// Kurallar backend'de kontrol edilir; burada da aynı kontrolleri
// yapıyoruz ki kullanıcı hatayı göndermeden önce görsün.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Users, UserRound, ClipboardList, Phone, Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alan, BolumBasligi, Secim, Mesaj } from "@/components/FormParcalari";
import { sadeceRakam } from "@/lib/bicim";
import { istek } from "@/lib/api";

type TedaviTuru = { Id: number; TedaviAdi: string; Aktif: boolean };
type Fizyoterapist = { Id: number; AdSoyad: string; Aktif: boolean };

export default function DanisanEkle() {
  // navigate: kod içinden başka bir sayfaya geçmek için
  const navigate = useNavigate();

  // Seçim listeleri (sadece aktif olanlar)
  const [tedaviTurleri, setTedaviTurleri] = useState<TedaviTuru[]>([]);
  const [fizyoterapistler, setFizyoterapistler] = useState<Fizyoterapist[]>([]);

  // Form alanları
  const [adSoyad, setAdSoyad] = useState("");
  const [telefon, setTelefon] = useState("");
  const [dogumTarihi, setDogumTarihi] = useState("");
  const [fizyoterapistId, setFizyoterapistId] = useState("");
  const [taniSikayet, setTaniSikayet] = useState("");
  const [secilenTedaviler, setSecilenTedaviler] = useState<number[]>([]);
  const [hatirlatmaTelefonu, setHatirlatmaTelefonu] = useState("");
  const [yakinlikBilgisi, setYakinlikBilgisi] = useState("");
  // YENİ: WhatsApp bildirimi izni (KVKK). Varsayılan işaretsiz; izin alınınca işaretlenir.
  const [whatsAppIzni, setWhatsAppIzni] = useState(false);

  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  // Sayfa açılınca tedavi türlerini ve fizyoterapistleri çek
  useEffect(() => {
    Promise.all([
      istek<TedaviTuru[]>("/tedavi-turleri"),
      istek<Fizyoterapist[]>("/fizyoterapistler"),
    ])
      .then(([t, f]) => {
        setTedaviTurleri(t.filter((x) => x.Aktif));
        setFizyoterapistler(f.filter((x) => x.Aktif));
      })
      .catch((e: Error) => setHata(e.message));
  }, []);

  // Tedavi kutusu işaretlenince listeye ekle, kaldırılınca çıkar
  function tedaviSec(id: number) {
    setSecilenTedaviler((onceki) =>
      onceki.includes(id) ? onceki.filter((x) => x !== id) : [...onceki, id]
    );
  }

  async function kaydet() {
    // Ön kontroller (backend de aynılarını yapıyor)
    if (!adSoyad.trim()) return setHata("Ad Soyad alanı boş bırakılamaz.");
    if (telefon.length !== 11) return setHata("Danışan telefon numarası tam 11 rakam olmalıdır.");
    if (!fizyoterapistId) return setHata("Fizyoterapist seçmelisiniz.");
    if (secilenTedaviler.length === 0) return setHata("En az bir tedavi türü seçmelisiniz.");
    if (hatirlatmaTelefonu && hatirlatmaTelefonu.length !== 11)
      return setHata("Hatırlatma telefonu girilecekse tam 11 rakam olmalıdır.");
    if (hatirlatmaTelefonu && hatirlatmaTelefonu === telefon)
      return setHata("Danışan telefonu ile hatırlatma telefonu aynı olamaz.");

    setHata("");
    setKaydediliyor(true);
    try {
      const sonuc = await istek<{ Id?: number }>("/hastalar", {
        method: "POST",
        body: JSON.stringify({
          AdSoyad: adSoyad,
          Telefon: telefon,
          DogumTarihi: dogumTarihi,
          FizyoterapistId: Number(fizyoterapistId),
          TaniSikayet: taniSikayet,
          TedaviTuruIdleri: secilenTedaviler,
          HatirlatmaTelefonu: hatirlatmaTelefonu,
          YakinlikBilgisi: yakinlikBilgisi,
          WhatsAppIzni: whatsAppIzni, // YENİ
        }),
      });
      const mesaj = `${adSoyad.trim()} kaydedildi.`;
      // Backend yeni danışanın Id'sini döndürdüyse doğrudan detayına git,
      // döndürmediyse danışan listesine dön
      if (sonuc && sonuc.Id) {
        navigate(`/danisanlar/${sonuc.Id}`, { state: { bilgi: mesaj } });
      } else {
        navigate("/danisanlar", { state: { bilgi: mesaj } });
      }
    } catch (e) {
      setHata((e as Error).message);
      // Hata mesajı görünsün diye sayfanın başına kaydır
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setKaydediliyor(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Yeni Danışan Ekle</h1>
          <p className="text-muted-foreground">
            Danışan bilgilerini ve başlangıç tedavilerini oluşturun.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/danisanlar">
            <Users /> Danışan Listesi
          </Link>
        </Button>
      </div>

      {/* Hata mesajı: girilen bilgiler kaybolmadan formun üstünde görünür */}
      {hata && <Mesaj tur="hata">{hata}</Mesaj>}

      <Card>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              kaydet();
            }}
            className="space-y-8"
          >
            {/* ========== TEMEL BİLGİLER ========== */}
            <section>
              <BolumBasligi ikon={<UserRound className="h-4 w-4" />}>Temel Bilgiler</BolumBasligi>
              <div className="grid gap-4 md:grid-cols-2">
                <Alan etiket="Ad Soyad" htmlFor="adSoyad">
                  <Input
                    id="adSoyad"
                    placeholder="Danışanın adı ve soyadı"
                    value={adSoyad}
                    onChange={(e) => setAdSoyad(e.target.value)}
                    maxLength={100}
                    required
                  />
                </Alan>

                <Alan etiket="Telefon" htmlFor="telefon">
                  <Input
                    id="telefon"
                    type="tel"
                    inputMode="numeric"
                    placeholder="Örneğin: 05321234567"
                    value={telefon}
                    onChange={(e) => setTelefon(sadeceRakam(e.target.value))}
                    required
                  />
                </Alan>

                <Alan etiket="Doğum Tarihi" htmlFor="dogumTarihi">
                  <Input
                    id="dogumTarihi"
                    type="date"
                    value={dogumTarihi}
                    onChange={(e) => setDogumTarihi(e.target.value)}
                  />
                </Alan>

                <Alan etiket="Fizyoterapist" htmlFor="fizyoterapist">
                  <Secim
                    id="fizyoterapist"
                    value={fizyoterapistId}
                    onChange={(e) => setFizyoterapistId(e.target.value)}
                    required
                  >
                    <option value="">Seçiniz</option>
                    {fizyoterapistler.map((f) => (
                      <option key={f.Id} value={String(f.Id)}>
                        {f.AdSoyad}
                      </option>
                    ))}
                  </Secim>
                </Alan>

                {/* md:col-span-2: masaüstünde iki sütunu birden kaplar */}
                <div className="md:col-span-2">
                  <Alan etiket="Tanı / Şikayet" htmlFor="taniSikayet">
                    <Textarea
                      id="taniSikayet"
                      rows={3}
                      placeholder="Varsa tanı veya şikayet bilgisi"
                      value={taniSikayet}
                      onChange={(e) => setTaniSikayet(e.target.value)}
                      maxLength={255}
                    />
                  </Alan>
                </div>
              </div>
            </section>

            {/* ========== BAŞLANGIÇ TEDAVİLERİ ========== */}
            <section>
              <BolumBasligi ikon={<ClipboardList className="h-4 w-4" />}>
                Başlangıç Tedavileri
              </BolumBasligi>
              <div className="grid gap-2 sm:grid-cols-2">
                {tedaviTurleri.map((t) => (
                  // has-[:checked]: içindeki kutu işaretliyse kartın rengi değişir
                  <label
                    key={t.Id}
                    className="flex cursor-pointer items-center gap-3 rounded-lg border bg-background px-3 py-2.5 text-sm font-medium transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={secilenTedaviler.includes(t.Id)}
                      onChange={() => tedaviSec(t.Id)}
                    />
                    {t.TedaviAdi}
                  </label>
                ))}
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Info className="h-3.5 w-3.5" />
                Danışan birden fazla tedaviyle aynı anda başlayabilir.
              </p>
            </section>

            {/* ========== HATIRLATMA BİLGİLERİ ========== */}
            <section>
              <BolumBasligi ikon={<Phone className="h-4 w-4" />}>Hatırlatma Bilgileri</BolumBasligi>
              <div className="grid gap-4 md:grid-cols-2">
                <Alan etiket="Hatırlatma Telefonu" htmlFor="hatirlatmaTelefonu">
                  <Input
                    id="hatirlatmaTelefonu"
                    type="tel"
                    inputMode="numeric"
                    placeholder="Örneğin: 05329876543"
                    value={hatirlatmaTelefonu}
                    onChange={(e) => setHatirlatmaTelefonu(sadeceRakam(e.target.value))}
                  />
                </Alan>
                <Alan etiket="Yakınlık Bilgisi" htmlFor="yakinlikBilgisi">
                  <Input
                    id="yakinlikBilgisi"
                    placeholder="Örneğin: Kızı, Oğlu, Eşi"
                    value={yakinlikBilgisi}
                    onChange={(e) => setYakinlikBilgisi(e.target.value)}
                    maxLength={100}
                  />
                </Alan>

                {/* YENİ: WhatsApp bildirimi izni (iki sütunu kaplar) */}
                <div className="md:col-span-2">
                  <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-background px-3 py-2.5 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-primary"
                      checked={whatsAppIzni}
                      onChange={(e) => setWhatsAppIzni(e.target.checked)}
                    />
                    <span>
                      <span className="font-medium">WhatsApp bildirimi izni</span>
                      <span className="block text-muted-foreground">
                        Danışan, randevu bilgilendirme ve hatırlatma mesajlarının WhatsApp üzerinden
                        gönderilmesine izin verdi.
                      </span>
                    </span>
                  </label>
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Info className="h-3.5 w-3.5" />
                    İşaretlenmezse bu danışana WhatsApp mesajı gönderilmez.
                  </p>
                </div>
              </div>
            </section>

            {/* ========== BUTONLAR ========== */}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" asChild>
                <Link to="/danisanlar">İptal</Link>
              </Button>
              <Button type="submit" disabled={kaydediliyor}>
                {kaydediliyor ? "Kaydediliyor..." : "Danışanı Kaydet"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}