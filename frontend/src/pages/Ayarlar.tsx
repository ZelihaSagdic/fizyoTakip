// Ayarlar sayfası: iki sekme (fizyoterapistler ve tedavi türleri).
// Her sekme aynı TanimYonetimi bileşenini farklı bilgilerle kullanır.
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import TanimYonetimi from "@/components/TanimYonetimi";

export default function Ayarlar() {
  return (
    <div className="space-y-6">
      {/* Sayfa başlığı */}
      <div>
        <h1 className="text-2xl font-bold">Sistem Ayarları</h1>
        <p className="text-muted-foreground">
          Klinik tanımlarını ve sistemde kullanılan seçenekleri yönetin.
        </p>
      </div>

      {/* defaultValue: sayfa açıldığında seçili olan sekme */}
      <Tabs defaultValue="fizyoterapistler">
        <TabsList>
          <TabsTrigger value="fizyoterapistler">Fizyoterapistler</TabsTrigger>
          <TabsTrigger value="tedavi">Tedavi Türleri</TabsTrigger>
        </TabsList>

        <TabsContent value="fizyoterapistler" className="mt-4">
          <TanimYonetimi
            baslik="Fizyoterapist Listesi"
            aciklama="Klinikte çalışan fizyoterapistleri ekleyin."
            yol="/fizyoterapistler"
            alan="AdSoyad"
            etiket="Ad Soyad"
            ornek="Örn: Ayşe Yılmaz"
            bosMesaj="Henüz fizyoterapist eklenmemiş."
          />
        </TabsContent>

        <TabsContent value="tedavi" className="mt-4">
          <TanimYonetimi
            baslik="Tedavi Türü Listesi"
            aciklama="Pilates, Fizik Tedavi ve diğer hizmet türlerini ekleyin."
            yol="/tedavi-turleri"
            alan="TedaviAdi"
            etiket="Tedavi Türü"
            ornek="Örn: Manuel Terapi"
            bosMesaj="Henüz tedavi türü eklenmemiş."
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}