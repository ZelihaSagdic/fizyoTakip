// Oturum bilgisinin uygulama genelinde paylaşılması (context) ve useOturum kancası.
import { createContext, useContext } from "react";

// Giriş yapan kullanıcı (backend'in /oturum/ben cevabı)
export type Kullanici = {
  Id: number;
  AdSoyad: string | null;
  KullaniciAdi: string;
  Rol: string | null;
};

// Context'in içinde neler var
export type OturumBilgisi = {
  kullanici: Kullanici | null; // null = giriş yapılmamış
  yukleniyor: boolean; // ilk açılışta "giriş var mı?" kontrolü sürüyor
  sureDoldu: boolean; // oturum kendiliğinden düştüyse true (giriş ekranında mesaj için)
  girisYap: (kullaniciAdi: string, sifre: string) => Promise<void>;
  cikisYap: () => Promise<void>;
};

export const OturumContext = createContext<OturumBilgisi | null>(null);

// Sayfalarda/bileşenlerde oturum bilgisine ulaşmak için: const { kullanici } = useOturum();
export function useOturum(): OturumBilgisi {
  const deger = useContext(OturumContext);
  if (!deger) {
    throw new Error("useOturum, OturumSaglayici içinde kullanılmalı.");
  }
  return deger;
}