import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OnayContext, type OnaySecenekleri } from "@/lib/onay";

// Uygulamanın tamamına tek bir onay penceresi sağlar (tarayıcının window.confirm kutusunun yerine)
export default function OnaySaglayici({ children }: { children: ReactNode }) {
  const [acik, setAcik] = useState(false);
  const [secenekler, setSecenekler] = useState<OnaySecenekleri>({ baslik: "", mesaj: "" });
  // Bekleyen sorunun cevabını iletecek fonksiyon (Promise'in resolve'u)
  const cevapRef = useRef<((sonuc: boolean) => void) | null>(null);

  // Sayfalar bunu çağırır; pencere açılır, kullanıcı seçince Promise true/false ile biter
  const onayla = useCallback(
    (yeni: OnaySecenekleri) =>
      new Promise<boolean>((resolve) => {
        cevapRef.current?.(false); // açık bir soru varsa vazgeçilmiş say
        cevapRef.current = resolve;
        setSecenekler(yeni);
        setAcik(true);
      }),
    [],
  );

  // Cevabı ilet ve pencereyi kapat (aynı soru iki kez cevaplanmaz)
  function kapat(sonuc: boolean) {
    cevapRef.current?.(sonuc);
    cevapRef.current = null;
    setAcik(false);
  }

  return (
    <OnayContext.Provider value={onayla}>
      {children}
      {/* Esc tuşu veya dışarı tıklama = vazgeç */}
      <AlertDialog open={acik} onOpenChange={(a) => { if (!a) kapat(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{secenekler.baslik}</AlertDialogTitle>
            <AlertDialogDescription>{secenekler.mesaj}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => kapat(false)}>
              {secenekler.vazgecMetni ?? "Vazgeç"}
            </AlertDialogCancel>
            {/* Tehlikeli işlerde kırmızı buton */}
            <AlertDialogAction
              onClick={() => kapat(true)}
              className={secenekler.tehlikeli ? cn(buttonVariants({ variant: "destructive" })) : undefined}
            >
              {secenekler.onayMetni ?? "Evet"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </OnayContext.Provider>
  );
}