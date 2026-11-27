import { createContext, useContext } from "react";

// Onay penceresinde gösterilecek bilgiler
export type OnaySecenekleri = {
  baslik: string; // kalın başlık (ör. "Çıkış yap")
  mesaj: string; // açıklama cümlesi (ör. "Sistemden çıkış yapmak istediğinize emin misiniz?")
  onayMetni?: string; // onay butonunun yazısı (varsayılan "Evet")
  vazgecMetni?: string; // vazgeç butonunun yazısı (varsayılan "Vazgeç")
  tehlikeli?: boolean; // true ise onay butonu kırmızı olur (geri alınamayan işler için)
};

// onayla(...) → kullanıcı onaylarsa true, vazgeçerse false döner
export type OnayFonksiyonu = (secenekler: OnaySecenekleri) => Promise<boolean>;

export const OnayContext = createContext<OnayFonksiyonu | null>(null);

// Sayfalarda kullanım: const onayla = useOnay(); if (!(await onayla({...}))) return;
export function useOnay(): OnayFonksiyonu {
  const onayla = useContext(OnayContext);
  if (!onayla) throw new Error("useOnay, OnaySaglayici içinde kullanılmalı.");
  return onayla;
}