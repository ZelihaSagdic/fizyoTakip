// SifreDegistir: giriş yapan kullanıcı kendi şifresini değiştirir.
// Backend: PUT /api/sifre { MevcutSifre, YeniSifre, YeniSifreTekrar }

import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { istek } from "@/lib/api";

// Backend'deki kurallarla aynı
const EN_AZ = 8;
const EN_FAZLA_BAYT = 72; // bcrypt sınırı (Türkçe harfler 2 bayt tutar)

// Tekrarı önlemek için tek bir şifre alanı bileşeni
function SifreAlani({
  id,
  etiket,
  deger,
  degistir,
  goster,
  autoComplete,
  ipucu,
}: {
  id: string;
  etiket: string;
  deger: string;
  degistir: (v: string) => void;
  goster: boolean;
  autoComplete: string;
  ipucu?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {etiket}
      </label>
      <Input
        id={id}
        // goster true ise şifre düz yazı olarak görünür
        type={goster ? "text" : "password"}
        value={deger}
        onChange={(e) => degistir(e.target.value)}
        // Tarayıcının şifre yöneticisi doğru alanı doldursun diye
        autoComplete={autoComplete}
      />
      {ipucu && <p className="text-xs text-muted-foreground">{ipucu}</p>}
    </div>
  );
}

export default function SifreDegistir() {
  const navigate = useNavigate();

  const [mevcut, setMevcut] = useState("");
  const [yeni, setYeni] = useState("");
  const [tekrar, setTekrar] = useState("");
  const [goster, setGoster] = useState(false);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState("");
  const [basari, setBasari] = useState("");

  async function gonder(e: FormEvent<HTMLFormElement>) {
    // Formun sayfayı yenilemesini engelle
    e.preventDefault();
    setHata("");
    setBasari("");

    // Hızlı kontroller (backend de aynılarını yapıyor)
    if (mevcut === "" || yeni === "" || tekrar === "") {
      setHata("Tüm alanlar zorunludur.");
      return;
    }
    if (yeni.length < EN_AZ) {
      setHata(`Yeni şifre en az ${EN_AZ} karakter olmalıdır.`);
      return;
    }
    if (new TextEncoder().encode(yeni).length > EN_FAZLA_BAYT) {
      setHata("Yeni şifre çok uzun.");
      return;
    }
    if (yeni !== tekrar) {
      setHata("Yeni şifre ile tekrarı aynı değil.");
      return;
    }
    if (yeni === mevcut) {
      setHata("Yeni şifre mevcut şifreyle aynı olamaz.");
      return;
    }

    setKaydediliyor(true);
    try {
      const cevap = await istek<{ mesaj: string }>("/sifre", {
        method: "PUT",
        body: JSON.stringify({ MevcutSifre: mevcut, YeniSifre: yeni, YeniSifreTekrar: tekrar }),
      });
      setBasari(cevap.mesaj);
      // Başarılıysa alanlar temizlenir, şifreler gizlenir
      setMevcut("");
      setYeni("");
      setTekrar("");
      setGoster(false);
    } catch (err) {
      setHata(err instanceof Error ? err.message : "Bir hata oluştu.");
    } finally {
      setKaydediliyor(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <Card className="bg-white/90 backdrop-blur">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" />
            Şifre Değiştir
          </CardTitle>
          <CardDescription>Yeni şifreniz bir sonraki girişinizde geçerli olur.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={gonder} className="space-y-4">
            {/* Hata / başarı mesajı */}
            {hata && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {hata}
              </div>
            )}
            {basari && (
              <div role="status" className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-800">
                {basari}
              </div>
            )}

            <SifreAlani
              id="mevcut"
              etiket="Mevcut şifre"
              deger={mevcut}
              degistir={setMevcut}
              goster={goster}
              autoComplete="current-password"
            />
            <SifreAlani
              id="yeni"
              etiket="Yeni şifre"
              deger={yeni}
              degistir={setYeni}
              goster={goster}
              autoComplete="new-password"
              ipucu={`En az ${EN_AZ} karakter.`}
            />
            <SifreAlani
              id="tekrar"
              etiket="Yeni şifre (tekrar)"
              deger={tekrar}
              degistir={setTekrar}
              goster={goster}
              autoComplete="new-password"
            />

            {/* Üç alanı birden göster/gizle */}
            <Button type="button" variant="ghost" size="sm" onClick={() => setGoster(!goster)}>
              {goster ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {goster ? "Şifreleri gizle" : "Şifreleri göster"}
            </Button>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {/* navigate(-1): bir önceki sayfaya döner */}
              <Button type="button" variant="outline" onClick={() => navigate(-1)}>
                Geri Dön
              </Button>
              <Button type="submit" disabled={kaydediliyor}>
                {kaydediliyor ? "Kaydediliyor..." : "Şifreyi Değiştir"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}