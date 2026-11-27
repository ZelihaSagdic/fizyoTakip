// Pilates gelişim grafikleri: ölçümlerin zaman içindeki değişimi (Recharts).
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TrendingUp } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { tarihGoster } from "@/lib/bicim";

// Detay sayfasından gelen ölçüm satırı
export type PilatesOlcumu = {
  Id: number;
  OlcumTarihi: string | null;
  Kilo: number | null;
  Bel: number | null;
  Kalca: number | null;
  Gogus: number | null;
  SagKol: number | null;
  SolKol: number | null;
  SagBacak: number | null;
  SolBacak: number | null;
};

type Alan = Exclude<keyof PilatesOlcumu, "Id" | "OlcumTarihi">;

type Grafik = {
  baslik: string;
  birim: string;
  cizgiler: { alan: Alan; ad: string; renk: string }[];
};

// Birimi ve ölçeği benzer olan ölçüler aynı grafikte
const GRAFIKLER: Grafik[] = [
  { baslik: "Kilo", birim: "kg", cizgiler: [{ alan: "Kilo", ad: "Kilo", renk: "#0d9488" }] },
  {
    baslik: "Gövde",
    birim: "cm",
    cizgiler: [
      { alan: "Bel", ad: "Bel", renk: "#0d9488" },
      { alan: "Kalca", ad: "Kalça", renk: "#d97706" },
      { alan: "Gogus", ad: "Göğüs", renk: "#0284c7" },
    ],
  },
  {
    baslik: "Kollar",
    birim: "cm",
    cizgiler: [
      { alan: "SagKol", ad: "Sağ Kol", renk: "#0d9488" },
      { alan: "SolKol", ad: "Sol Kol", renk: "#d97706" },
    ],
  },
  {
    baslik: "Bacaklar",
    birim: "cm",
    cizgiler: [
      { alan: "SagBacak", ad: "Sağ Bacak", renk: "#0d9488" },
      { alan: "SolBacak", ad: "Sol Bacak", renk: "#d97706" },
    ],
  },
];

// Türkçe sayı (72.5 → "72,5")
function sayi(x: number) {
  return x.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
}

export function PilatesGrafikleri({ olcumler }: { olcumler: PilatesOlcumu[] }) {
  // Tarihi olan ölçümler, eskiden yeniye (aynı gün ise önce kaydedilen)
  const veri = olcumler
    .filter((o) => o.OlcumTarihi)
    .map((o) => ({ ...o, Tarih: o.OlcumTarihi!.slice(0, 10) }))
    .sort((a, b) => a.Tarih.localeCompare(b.Tarih) || a.Id - b.Id);

  if (veri.length === 0) return null;

  if (veri.length < 2) {
    return (
      <Card>
        <CardContent className="text-sm text-muted-foreground">
          Gelişim grafikleri en az 2 ölçüm kaydedildiğinde gösterilir.
        </CardContent>
      </Card>
    );
  }

  // En az 2 ölçümde değeri olan grafikler gösterilir
  const gosterilecekler = GRAFIKLER.filter(
    (g) => veri.filter((o) => g.cizgiler.some((c) => o[c.alan] !== null)).length >= 2
  );
  if (gosterilecekler.length === 0) return null;

  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 font-bold">
        <TrendingUp className="h-4 w-4 text-primary" /> Gelişim Grafikleri
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        {gosterilecekler.map((g) => (
          <Card key={g.baslik} className="gap-2 py-4">
            <CardContent className="px-2 sm:px-4">
              <p className="mb-2 px-2 text-sm font-semibold">
                {g.baslik} <span className="font-normal text-muted-foreground">({g.birim})</span>
              </p>

              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={veri} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#d5ebe9" />
                    {/* Alt eksende "GG.AA" */}
                    <XAxis
                      dataKey="Tarih"
                      tick={{ fontSize: 12 }}
                      tickFormatter={(t) => tarihGoster(String(t)).slice(0, 5)}
                    />
                    {/* Eksen veriye göre ayarlanır (0'dan başlamaz, küçük değişimler görünür) */}
                    <YAxis
                      width={40}
                      domain={["auto", "auto"]}
                      tick={{ fontSize: 12 }}
                      tickFormatter={(v) => sayi(Number(v))}
                    />
                    {/* Üzerine gelince tam tarih ve birimli değer */}
                    <Tooltip
                      labelFormatter={(t) => tarihGoster(String(t))}
                      formatter={(deger, ad) => [`${sayi(Number(deger))} ${g.birim}`, ad]}
                    />
                    {g.cizgiler.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
                    {g.cizgiler.map((c) => (
                      <Line
                        key={c.alan}
                        type="monotone"
                        dataKey={c.alan}
                        name={c.ad}
                        stroke={c.renk}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                        connectNulls // arada boş bırakılan ölçüm çizgiyi koparmasın
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}