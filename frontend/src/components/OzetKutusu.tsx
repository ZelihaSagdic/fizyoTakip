// Küçük özet kutusu: üstte başlık, altta büyük değer.
// Paket listesi, paket onayı ve ödeme sayfalarında kullanılır.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function OzetKutusu({
  baslik,
  deger,
  vurgu,
}: {
  baslik: string;
  deger: ReactNode;
  vurgu?: "uyari" | "tamam"; // uyari: sarı (borç vb.), tamam: turkuaz
}) {
  return (
    <div
      className={cn(
        "rounded-lg border bg-background p-3",
        vurgu === "uyari" && "border-amber-300 bg-amber-50",
        vurgu === "tamam" && "border-primary/30 bg-primary/5"
      )}
    >
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{baslik}</p>
      <p
        className={cn(
          "mt-1 text-lg font-bold",
          vurgu === "uyari" && "text-amber-900",
          vurgu === "tamam" && "text-primary"
        )}
      >
        {deger}
      </p>
    </div>
  );
}