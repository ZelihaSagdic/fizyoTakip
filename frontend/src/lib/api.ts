// Backend ile konuşmak için ortak yardımcı.
// Backend adresi tek yerde durur; ileride değişirse sadece burayı düzeltiriz.
const API_URL = "http://localhost:3000/api";

// Oturum düştüğünde (401) uygulamaya haber vermek için kullanılan olay adı.
// OturumSaglayici bu olayı dinler ve kullanıcıyı giriş ekranına gönderir.
export const OTURUM_KAPANDI_OLAYI = "fizyo-oturum-kapandi";

// istek<T>: backend'e istek atar, cevabı T türünde döndürür.
// Backend hata dönerse ({ hata: "..." }) bu mesajla bir hata fırlatır,
// böylece sayfalar hatayı yakalayıp kullanıcıya gösterebilir.
export async function istek<T>(yol: string, secenekler: RequestInit = {}): Promise<T> {
  let cevap: Response;
  try {
    cevap = await fetch(API_URL + yol, {
      headers: { "Content-Type": "application/json" },
      // credentials: "include" → oturum çerezi her istekte backend'e gider
      credentials: "include",
      ...secenekler,
    });
  } catch {
    // Backend kapalıysa ya da bağlantı yoksa fetch hata fırlatır
    throw new Error("Sunucuya ulaşılamadı. Backend çalışıyor mu?");
  }

  // Cevap JSON değilse (ya da boşsa) null kabul et
  const veri = await cevap.json().catch(() => null);

  // 401: oturum kapalı. Giriş/çıkış/ben istekleri hariç uygulamaya haber veriyoruz.
  if (cevap.status === 401 && !yol.startsWith("/oturum/")) {
    window.dispatchEvent(new Event(OTURUM_KAPANDI_OLAYI));
  }

  // ok: durum kodu 200-299 arasıysa true (başarılı)
  if (!cevap.ok) {
    throw new Error(veri?.hata ?? "Bir hata oluştu.");
  }

  return veri as T;
}