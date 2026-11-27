// Danışan Düzenle sayfası.
// Aktif tedaviler kilitli (kaldırılamaz), sadece yeni tedavi eklenebilir.
// Kayıttan sonra ve İptal/Geri'de danışanın detay sayfasına dönülür.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, UserRound, ClipboardList, Phone, Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alan, BolumBasligi, Secim, Mesaj } from "@/components/FormParcalari";
import { sadeceRakam, saatGoster } from "@/lib/bicim";
import { istek } from "@/lib/api";

type TedaviTuru = { Id: number; TedaviAdi: string; Aktif: boolean };
type Fizyoterapist = { Id: number; AdSoyad: string; Aktif: boolean };

// Backend'in düzenleme formu için döndürdüğü bilgiler
type DuzenlemeVerisi = {
  hasta: {
    Id: number;
    AdSoyad: string;
    Telefon: string;
    DogumTarihi: string | null;
    TaniSikayet: string | null;
    FizyoterapistId: number | null;
    HatirlatmaTelefonu: string | null;
    YakinlikBilgisi: string | null;
    WhatsAppIzni: boolean; // YENİ
    WhatsAppIzinTarihi: string | null; // YENİ: "YYYY-MM-DDTHH:mm"
  };
  seciliTedaviIdleri: number[];
  tedaviTurleri: TedaviTuru[];
  fizyoterapistler: Fizyoterapist[];
};

export default function DanisanDuzenle() {
  // useParams: adresteki :id değerini okur (örn: /danisanlar/5/duzenle → "5")
  const { id } = useParams();
  const navigate = useNavigate();

  // Danışanın detay sayfası (geri dönüş adresi)
  const detayAdresi = `/danisanlar/${id}`;

  const [yukleniyor, setYukleniyor] = useState(true);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");
  const [hata, setHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  // Seçim listeleri
  const [tedaviTurleri, setTedaviTurleri] = useState<TedaviTuru[]>([]);
  const [fizyoterapistler, setFizyoterapistler] = useState<Fizyoterapist[]>([]);

  // Form alanları
  const [baslikAdi, setBaslikAdi] = useState(""); // başlıkta görünen ad (kaydedilene kadar değişmez)
  const [adSoyad, setAdSoyad] = useState("");
  const [telefon, setTelefon] = useState("");
  const [dogumTarihi, setDogumTarihi] = useState("");
  const [fizyoterapistId, setFizyoterapistId] = useState("");
  const [taniSikayet, setTaniSikayet] = useState("");
  const [hatirlatmaTelefonu, setHatirlatmaTelefonu] = useState("");
  const [yakinlikBilgisi, setYakinlikBilgisi] = useState("");

  // YENİ: WhatsApp izni (ekrandaki) + kayıtlı hali (izin kaldırma uyarısı için) + izin tarihi
  const [whatsAppIzni, setWhatsAppIzni] = useState(false);
  const [kayitliIzin, setKayitliIzin] = useState(false);
  const [izinTarihi, setIzinTarihi] = useState<string | null>(null);

  // Kilitli tedaviler: şu an aktif olanlar (kaldırılamaz)
  const [kilitliTedaviler, setKilitliTedaviler] = useState<number[]>([]);
  // Tüm seçili tedaviler (kilitliler + yeni eklenenler)
  const [secilenTedaviler, setSecilenTedaviler] = useState<number[]>([]);

  // Sayfa açılınca danışanın bilgilerini çekip formu doldur
  useEffect(() => {
    istek<DuzenlemeVerisi>(`/hastalar/${id}`)
      .then((v) => {
        setTedaviTurleri(v.tedaviTurleri);
        setFizyoterapistler(v.fizyoterapistler);
        setBaslikAdi(v.hasta.AdSoyad);
        setAdSoyad(v.hasta.AdSoyad);
        setTelefon(v.hasta.Telefon);
        setDogumTarihi(v.hasta.DogumTarihi ?? "");
        setFizyoterapistId(v.hasta.FizyoterapistId ? String(v.hasta.FizyoterapistId) : "");
        setTaniSikayet(v.hasta.TaniSikayet ?? "");
        setHatirlatmaTelefonu(v.hasta.HatirlatmaTelefonu ?? "");
        setYakinlikBilgisi(v.hasta.YakinlikBilgisi ?? "");
        setWhatsAppIzni(v.hasta.WhatsAppIzni);
        setKayitliIzin(v.hasta.WhatsAppIzni);
        setIzinTarihi(v.hasta.WhatsAppIzinTarihi);
        setKilitliTedaviler(v.seciliTedaviIdleri);
        setSecilenTedaviler(v.seciliTedaviIdleri);
      })
      .catch((e: Error) => setYuklemeHatasi(e.message))
      .finally(() => setYukleniyor(false));
  }, [id]);

  // Tedavi kutusu: kilitliyse değiştirilemez, değilse ekle/çıkar
  function tedaviSec(tedaviId: number) {
    if (kilitliTedaviler.includes(tedaviId)) return;
    setSecilenTedaviler((onceki) =>
      onceki.includes(tedaviId) ? onceki.filter((x) => x !== tedaviId) : [...onceki, tedaviId]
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
      await istek(`/hastalar/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          AdSoyad: adSoyad,
          Telefon: telefon,
          DogumTarihi: dogumTarihi,
          FizyoterapistId: Number(fizyoterapistId),
          TaniSikayet: taniSikayet,
          // Ekrandaki sırayla gönder (ilk tedavi uyumluluk alanına yazılıyor)
          TedaviTuruIdleri: tedaviTurleri
            .filter((t) => secilenTedaviler.includes(t.Id))
            .map((t) => t.Id),
          HatirlatmaTelefonu: hatirlatmaTelefonu,
          YakinlikBilgisi: yakinlikBilgisi,
          WhatsAppIzni: whatsAppIzni, // YENİ
        }),
      });
      // Başarılı: danışanın detay sayfasına dön, üstte mesaj göster
      navigate(detayAdresi, { state: { bilgi: "Danışan bilgileri güncellendi." } });
    } catch (e) {
      setHata((e as Error).message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setKaydediliyor(false);
    }
  }

  if (yukleniyor) return <p className="text-muted-foreground">Yükleniyor...</p>;

  // Danışan bulunamadıysa detay da açılmaz; listeye dönülür
  if (yuklemeHatasi) {
    return (
      <div className="space-y-4">
        <Mesaj tur="hata">{yuklemeHatasi}</Mesaj>
        <Button variant="outline" asChild>
          <Link to="/danisanlar">Danışan Listesine Dön</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* ---------- BAŞLIK ---------- */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Danışan Düzenle</h1>
          <p className="text-muted-foreground">{baslikAdi}</p>
        </div>
        <Button variant="outline" asChild>
          <Link to={detayAdresi}>
            <ArrowLeft /> Geri Dön
          </Link>
        </Button>
      </div>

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
                        {!f.Aktif && " (Pasif)"}
                      </option>
                    ))}
                  </Secim>
                </Alan>
                <div className="md:col-span-2">
                  <Alan etiket="Tanı / Şikayet" htmlFor="taniSikayet">
                    <Textarea
                      id="taniSikayet"
                      rows={3}
                      value={taniSikayet}
                      onChange={(e) => setTaniSikayet(e.target.value)}
                      maxLength={255}
                    />
                  </Alan>
                </div>
              </div>
            </section>

            {/* ========== TEDAVİLER ========== */}
            <section>
              <BolumBasligi ikon={<ClipboardList className="h-4 w-4" />}>Tedaviler</BolumBasligi>
              <div className="grid gap-2 sm:grid-cols-2">
                {tedaviTurleri.map((t) => {
                  const kilitli = kilitliTedaviler.includes(t.Id);
                  return (
                    <label
                      key={t.Id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border bg-background px-3 py-2.5 text-sm font-medium transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:disabled]:cursor-not-allowed"
                    >
                      {/* disabled: aktif tedavi kilitli, kaldırılamaz */}
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={secilenTedaviler.includes(t.Id)}
                        disabled={kilitli}
                        onChange={() => tedaviSec(t.Id)}
                      />
                      {t.TedaviAdi}
                      {!t.Aktif && <span className="text-muted-foreground">(Pasif)</span>}
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 flex gap-1.5 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Aktif tedaviler bu ekrandan kaldırılamaz. Bir tedaviyi bitirmek için{" "}
                  <strong>Danışan Detay → Tedaviyi Tamamla</strong> kullanılmalıdır. Tamamlanan
                  bir tedavi daha sonra tekrar seçilirse yeni bir tedavi dönemi başlatılır.
                </span>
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
                      {/* Kayıtlı izin varsa ve hâlâ işaretliyse izin tarihi */}
                      {kayitliIzin && whatsAppIzni && izinTarihi && (
                        <span className="mt-1 block text-xs text-muted-foreground">
                          İzin tarihi: {saatGoster(izinTarihi)}
                        </span>
                      )}
                    </span>
                  </label>

                  {/* İzin kaldırılmak üzereyse uyarı */}
                  {kayitliIzin && !whatsAppIzni ? (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-red-700">
                      <Info className="h-3.5 w-3.5" />
                      Kaydedince bu danışanın bekleyen WhatsApp mesajları iptal edilecek.
                    </p>
                  ) : (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Info className="h-3.5 w-3.5" />
                      İşaretlenmezse bu danışana WhatsApp mesajı gönderilmez.
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* ========== BUTONLAR ========== */}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" asChild>
                <Link to={detayAdresi}>İptal</Link>
              </Button>
              <Button type="submit" disabled={kaydediliyor}>
                {kaydediliyor ? "Kaydediliyor..." : "Değişiklikleri Kaydet"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}