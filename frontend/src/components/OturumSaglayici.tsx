// OturumSaglayici: oturum durumunu tutar ve tüm uygulamaya dağıtır.
import { useEffect, useState, type ReactNode } from "react";
import { istek, OTURUM_KAPANDI_OLAYI } from "@/lib/api";
import { OturumContext, type Kullanici } from "@/lib/oturum";

export default function OturumSaglayici({ children }: { children: ReactNode }) {
  const [kullanici, setKullanici] = useState<Kullanici | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [sureDoldu, setSureDoldu] = useState(false);

  // Uygulama açılınca: çerez hâlâ geçerli mi? (sayfa yenilense de giriş korunur)
  useEffect(() => {
    let vazgecildi = false;
    istek<{ kullanici: Kullanici }>("/oturum/ben")
      .then((c) => {
        if (!vazgecildi) setKullanici(c.kullanici);
      })
      .catch(() => {
        if (!vazgecildi) setKullanici(null);
      })
      .finally(() => {
        if (!vazgecildi) setYukleniyor(false);
      });
    return () => {
      vazgecildi = true;
    };
  }, []);

  // Herhangi bir istek 401 alırsa (api.ts haber verir) oturumu kapalı sayıyoruz.
  useEffect(() => {
    function oturumKapandi() {
      setKullanici(null);
      setSureDoldu(true);
    }
    window.addEventListener(OTURUM_KAPANDI_OLAYI, oturumKapandi);
    return () => window.removeEventListener(OTURUM_KAPANDI_OLAYI, oturumKapandi);
  }, []);

  // Giriş: başarılıysa kullanıcıyı kaydeder; hatalıysa hata yukarı (Giris sayfasına) fırlar.
  async function girisYap(kullaniciAdi: string, sifre: string) {
    const c = await istek<{ kullanici: Kullanici }>("/oturum/giris", {
      method: "POST",
      body: JSON.stringify({ KullaniciAdi: kullaniciAdi, Sifre: sifre }),
    });
    setKullanici(c.kullanici);
    setSureDoldu(false);
  }

  // Çıkış: backend çerezi siler; hata olsa bile ekranda çıkış yapılmış sayılır.
  async function cikisYap() {
    try {
      await istek("/oturum/cikis", { method: "POST" });
    } catch {
      // önemli değil
    }
    setKullanici(null);
    setSureDoldu(false);
  }

  return (
    <OturumContext.Provider value={{ kullanici, yukleniyor, sureDoldu, girisYap, cikisYap }}>
      {children}
    </OturumContext.Provider>
  );
}