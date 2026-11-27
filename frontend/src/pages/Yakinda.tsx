// Henüz yazılmamış bölümler için geçici sayfa.
// Her bölümü yazdıkça buradaki geçici sayfa yerine gerçeğini koyacağız.
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// Bu bileşen dışarıdan bir "baslik" bilgisi alır (props)
type Props = {
  baslik: string;
};

export default function Yakinda({ baslik }: Props) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{baslik}</CardTitle>
        <CardDescription>Bu bölüm yakında eklenecek.</CardDescription>
      </CardHeader>
    </Card>
  );
}