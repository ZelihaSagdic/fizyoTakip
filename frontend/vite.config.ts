// Vite'ın ayar dosyası: frontend nasıl çalıştırılacak ve hangi eklentiler kullanılacak

// path: klasör adreslerini hesaplamak için Node.js aracı
import path from "path";
import { defineConfig } from "vite";
// React desteği için eklenti
import react from "@vitejs/plugin-react";
// Tailwind CSS desteği için eklenti
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Kullanılan eklentiler: React ve Tailwind
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // "@" kısayolu src klasörünü gösterir.
      // Örnek: "@/components/ui/button" → "src/components/ui/button"
      // import.meta.dirname: bu dosyanın bulunduğu klasör (eski __dirname'in yeni karşılığı)
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});