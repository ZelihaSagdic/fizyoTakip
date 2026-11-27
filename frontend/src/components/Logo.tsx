// FizyoTakip logosu: amblem + yazı.
// Amblem: turkuaz kare içinde nabız çizgisi ve hareket eden bir figürü
// simgeleyen nokta. Renk temadaki "primary" renginden gelir.
export default function Logo() {
  return (
    <div className="flex items-center gap-3">
      {/* SVG: çizimle oluşturulmuş, her boyutta net görünen görsel */}
      <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0" aria-hidden="true">
        {/* Yuvarlak köşeli turkuaz kare (fill-primary = tema rengi) */}
        <rect width="40" height="40" rx="11" className="fill-primary" />
        {/* Nabız çizgisi */}
        <path
          d="M7 22h7l3-8 5 14 3-9 2 3h6"
          fill="none"
          stroke="white"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Nabzın tepesindeki nokta: hareket eden bir figürün başı */}
        <circle cx="17" cy="9.5" r="2.2" fill="white" />
      </svg>

      {/* Yazı kısmı: "Fizyo" koyu, "Takip" turkuaz */}
      <div className="leading-tight">
        <p className="text-lg font-bold tracking-tight">
          Fizyo<span className="text-primary">Takip</span>
        </p>
        <p className="text-xs text-muted-foreground">Klinik Yönetim Sistemi</p>
      </div>
    </div>
  );
}