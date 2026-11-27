// Oturum yardımcıları: token üretme, çerez ayarları ve giriş kontrolü (PHP'deki auth.php'nin karşılığı).
import type { Request, Response, NextFunction, CookieOptions } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "./prisma";

// Tarayıcıdaki çerezin adı.
export const CEREZ_ADI = "fizyo_oturum";

// PHP'deki gibi 30 dakika işlem yapılmazsa oturum kapanır.
const OTURUM_DAKIKA = 30;

// Token 5 dakikadan eskiyse her istekte yenilenir (süre "son işlemden itibaren" sayılır).
const YENILEME_DAKIKA = 5;

// .env'deki gizli anahtarı okur; yoksa sunucu açıkça hata verir.
function gizliAnahtar(): string {
  const anahtar = process.env.OTURUM_ANAHTARI;
  if (!anahtar || anahtar.length < 32) {
    throw new Error("OTURUM_ANAHTARI .env dosyasında tanımlı değil veya çok kısa.");
  }
  return anahtar;
}

// Çerez güvenlik ayarları: JavaScript okuyamaz, başka siteden gelen isteklerde gönderilmez.
export function cerezAyarlari(): CookieOptions {
  return {
    httpOnly: true,
    // Site HTTPS ile açılıyorsa (.env'de HTTPS_KULLANILIYOR=true) çerez sadece şifreli bağlantıda gönderilir.
    // Geliştirmede ve laptop planında HTTPS olmadığı için kapalı kalır.
    secure: process.env.HTTPS_KULLANILIYOR === "true",
    sameSite: "lax",
    path: "/",
    maxAge: OTURUM_DAKIKA * 60 * 1000,
  };
}

// Giriş başarılı olunca token üretip çereze yazar.
export function oturumAc(res: Response, kullaniciId: number) {
  const token = jwt.sign({ id: kullaniciId }, gizliAnahtar(), {
    expiresIn: OTURUM_DAKIKA * 60, // saniye cinsinden
  });
  res.cookie(CEREZ_ADI, token, cerezAyarlari());
}

// Çıkışta çerezi siler (maxAge hariç aynı ayarlarla silinmesi gerekir).
export function oturumKapat(res: Response) {
  const { maxAge: _kullanilmiyor, ...ayarlar } = cerezAyarlari();
  res.clearCookie(CEREZ_ADI, ayarlar);
}

// Token'ı önce çerezden, yoksa "Authorization: Bearer ..." başlığından okur (ileride mobil uygulama için).
function tokenOku(req: Request): { token: string; cerezden: boolean } | null {
  const cerez = req.cookies?.[CEREZ_ADI];
  if (typeof cerez === "string" && cerez !== "") {
    return { token: cerez, cerezden: true };
  }
  const baslik = req.headers.authorization;
  if (baslik && baslik.startsWith("Bearer ")) {
    return { token: baslik.slice(7), cerezden: false };
  }
  return null;
}

// İstekteki token geçerliyse ve kullanıcı hâlâ aktifse kullanıcıyı döner, değilse null.
export async function oturumKullanicisi(req: Request, res: Response) {
  const okunan = tokenOku(req);
  if (!okunan) return null;

  // İmza veya süre geçersizse jwt.verify hata fırlatır.
  let veri: jwt.JwtPayload;
  try {
    const cozulen = jwt.verify(okunan.token, gizliAnahtar());
    if (typeof cozulen === "string") return null;
    veri = cozulen;
  } catch {
    return null;
  }

  const id = Number(veri.id);
  if (!Number.isInteger(id) || id <= 0) return null;

  // Kullanıcı pasife alındıysa oturumu hemen geçersiz sayıyoruz.
  const kullanici = await prisma.kullanicilar.findFirst({
    where: { Id: id, Aktif: true },
    select: { Id: true, AdSoyad: true, KullaniciAdi: true, Rol: true },
  });
  if (!kullanici) return null;

  // Kayan süre: çerezle gelen token 5 dakikadan eskiyse yenisini veriyoruz.
  const simdiSaniye = Math.floor(Date.now() / 1000);
  if (okunan.cerezden && veri.iat && simdiSaniye - veri.iat > YENILEME_DAKIKA * 60) {
    oturumAc(res, kullanici.Id);
  }

  return kullanici;
}

// Korumalı bütün /api adreslerinin önüne konacak kontrol.
export async function girisZorunlu(req: Request, res: Response, next: NextFunction) {
  const kullanici = await oturumKullanicisi(req, res);
  if (!kullanici) {
    oturumKapat(res);
    res.status(401).json({ hata: "Oturumunuz kapalı. Lütfen tekrar giriş yapın." });
    return;
  }
  // Route'lar ihtiyaç olursa giriş yapan kullanıcıya res.locals.kullanici ile ulaşır.
  res.locals.kullanici = kullanici;
  next();
}