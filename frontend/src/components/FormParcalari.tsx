// Formlarda tekrar tekrar kullanılan küçük parçalar.
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

// Etiket + alan ikilisi
export function Alan({
  etiket,
  htmlFor,
  children,
}: {
  etiket: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {etiket}
      </label>
      {children}
    </div>
  );
}

// Form bölüm başlığı (simge + yazı + alt çizgi)
export function BolumBasligi({ ikon, children }: { ikon: ReactNode; children: ReactNode }) {
  return (
    <h2 className="mb-4 flex items-center gap-2 border-b pb-2 font-semibold">
      <span className="text-primary">{ikon}</span>
      {children}
    </h2>
  );
}

// Temaya uygun açılır seçim kutusu (normal <select> ile aynı şekilde kullanılır)
export function Secim({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
        className
      )}
      {...props}
    />
  );
}

// Hata veya bilgi mesajı kutusu
export function Mesaj({ tur, children }: { tur: "hata" | "basari"; children: ReactNode }) {
  return (
    <p
      className={cn(
        "rounded-md border px-3 py-2 text-sm",
        tur === "hata"
          ? "border-destructive/30 bg-destructive/5 text-destructive"
          : "border-primary/30 bg-primary/5 text-primary"
      )}
    >
      {children}
    </p>
  );
}