// .env dosyasındaki ayarları okur (her şeyden önce çalışmalı)
import "dotenv/config";

import path from "node:path";
import fs from "node:fs";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";

// Oturum kontrolü (giriş yapılmadan korumalı adreslere erişilemez)
import { girisZorunlu } from "./oturum";

// WhatsApp gönderici (kuyruktaki mesajları Meta'ya gönderir; .env'de açılıp kapanır)
import { whatsappGondericiyiBaslat } from "./whatsappGonderici";

// Bölümlerin endpoint dosyaları
import oturumRouter from "./routes/oturum";
import sifreRouter from "./routes/sifre";
import fizyoterapistlerRouter from "./routes/fizyoterapistler";
import tedaviTurleriRouter from "./routes/tedaviTurleri";
import hastalarRouter from "./routes/hastalar";
import hastaYonetimiRouter from "./routes/hastaYonetimi";
import sureclerRouter from "./routes/surecler";
import randevularRouter from "./routes/randevular";
import paketlerRouter from "./routes/paketler";
import pilatesRouter from "./routes/pilates";
import raporlarRouter from "./routes/raporlar";
import dashboardRouter from "./routes/dashboard";

// ---- Ayarlar (.env'den okunur; yazılmazsa geliştirme için uygun varsayılanlar kullanılır) ----

// Backend'in çalışacağı port. Yazılmazsa 3000.
const PORT = Number(process.env.PORT ?? 3000);

// Dinlenecek adres. Canlıda "127.0.0.1" yazılacak: sadece bu bilgisayardan erişilebilir,
// ağdaki başka cihazlar doğrudan bağlanamaz. Geliştirmede boş bırakılır (eskisi gibi).
const HOST = process.env.HOST;

// Canlıda mı çalışıyoruz?
const CANLI = process.env.NODE_ENV === "production";

// Site HTTPS ile mi açılıyor? (VPS'te "true", laptop planında boş/false)
const HTTPS_KULLANILIYOR = process.env.HTTPS_KULLANILIYOR === "true";

// CORS sadece frontend ve backend farklı adreslerdeyken (geliştirmede) gerekir.
// Canlıda ikisi aynı adreste olacağı için varsayılan olarak kapalı.
const CORS_ADRESI = process.env.CORS_ORIGIN ?? (CANLI ? "" : "http://localhost:5173");

// Frontend'in build klasörü (npm run build ile oluşur).
// Varsayılan: backend klasöründen bakınca ../frontend/dist
const FRONTEND_KLASORU = path.resolve(process.env.FRONTEND_KLASORU ?? "../frontend/dist");

const app = express();

// Canlıda backend'in önünde bir ara program (Caddy, Cloudflare tüneli vb.) olacak.
// Bu ayar "aynı bilgisayardaki ara programa güven, gerçek ziyaretçi IP'sini ondan oku" der.
// Hatalı giriş kilidi (req.ip) bu sayede herkesi tek IP'den geliyor sanmaz.
app.set("trust proxy", "loopback");

// Güvenlik başlıkları (sayfanın başka sitelere gömülmesini engelleme vb.).
// HTTPS yoksa (laptop planı) "her şeyi HTTPS'e yönlendir" talimatlarını kapatıyoruz,
// yoksa tarayıcı olmayan bir HTTPS adresine gitmeye çalışır.
app.use(
  helmet({
    hsts: HTTPS_KULLANILIYOR,
    contentSecurityPolicy: {
      directives: {
        upgradeInsecureRequests: HTTPS_KULLANILIYOR ? [] : null,
      },
    },
  })
);

// Sadece izin verilen frontend adresi istek atabilir; credentials: true → oturum çerezi gidip gelebilir.
if (CORS_ADRESI) {
  app.use(
    cors({
      origin: CORS_ADRESI,
      credentials: true,
    })
  );
}
app.use(express.json());  // gelen JSON verisini okuyabil
app.use(cookieParser());  // gelen çerezleri okuyabil (oturum çerezi için)

// Giriş/çıkış adresleri serbest (giriş yapmadan da erişilebilmeli)
app.use("/api/oturum", oturumRouter);

// Buradan sonraki BÜTÜN /api adresleri giriş zorunlu (PHP'deki auth.php'nin karşılığı)
app.use("/api", girisZorunlu);

// Her bölümü kendi adresine bağla.
// Şifre değiştirme: giriş zorunlu olduğu için girisZorunlu'dan SONRA
app.use("/api/sifre", sifreRouter);
app.use("/api/fizyoterapistler", fizyoterapistlerRouter);
app.use("/api/tedavi-turleri", tedaviTurleriRouter);
// İki dosya aynı adresi paylaşıyor: listeleme/ekleme + yönetim işlemleri
app.use("/api/hastalar", hastalarRouter);
app.use("/api/hastalar", hastaYonetimiRouter);
app.use("/api/surecler", sureclerRouter);
app.use("/api/randevular", randevularRouter);
app.use("/api/paketler", paketlerRouter);
app.use("/api/pilates", pilatesRouter);
app.use("/api/raporlar", raporlarRouter);
app.use("/api/dashboard", dashboardRouter);

// Olmayan bir /api adresi istenirse JSON 404 dön.
// (Bu olmasaydı aşağıdaki "frontend'i ver" kuralı bu isteğe sayfa döndürürdü.)
app.use("/api", (_req, res) => {
  res.status(404).json({ hata: "Adres bulunamadı." });
});

// Frontend build klasörü varsa onu da backend sunar (canlıda tek adres).
// Geliştirmede klasör yoksa bu kısım atlanır, frontend Vite'tan (5173) açılır.
if (fs.existsSync(path.join(FRONTEND_KLASORU, "index.html"))) {
  // JS, CSS, resim gibi dosyalar (sadece dist klasörünün içi dışarı açılır)
  app.use(express.static(FRONTEND_KLASORU));

  // /danisanlar/15 gibi sayfa adreslerinde (F5 basılınca) frontend'in ana dosyasını ver;
  // hangi sayfanın açılacağına react-router karar verir.
  app.get("/{*sayfa}", (_req, res) => {
    res.sendFile(path.join(FRONTEND_KLASORU, "index.html"));
  });
  console.log("Frontend sunuluyor:", FRONTEND_KLASORU);
} else {
  console.log("Frontend build klasörü yok; sadece API çalışıyor (geliştirmede normal).");
}

// Beklenmeyen hatalar için son güvenlik ağı
app.use(
  (err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ hata: "Sunucuda beklenmeyen bir hata oluştu." });
  }
);

// Sunucu başlarken hata olursa (ör. port başka program tarafından kullanılıyorsa) açıkça yaz.
function basladi(hata?: Error) {
  if (hata) {
    console.error("Sunucu başlatılamadı:", hata.message);
    process.exit(1);
  }
  console.log(`Sunucu çalışıyor: http://${HOST ?? "localhost"}:${PORT}`);

  // Sunucu açıldıktan sonra WhatsApp göndericiyi başlat (kapalıysa sadece bilgi yazar)
  whatsappGondericiyiBaslat();
}

// HOST verildiyse sadece o adreste, verilmediyse eskisi gibi dinle
if (HOST) {
  app.listen(PORT, HOST, basladi);
} else {
  app.listen(PORT, basladi);
}