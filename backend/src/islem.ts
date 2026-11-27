// Ortak iş kuralı hatası yardımcıları.
// Transaction içinde IslemHatasi fırlatılınca yapılan her şey otomatik geri alınır,
// hataGonder de mesajı { hata } biçiminde, doğru durum koduyla gönderir.
import { Response } from "express";

export class IslemHatasi extends Error {
  durum: number;
  constructor(durum: number, mesaj: string) {
    super(mesaj);
    this.durum = durum;
  }
}

// IslemHatasi ise { hata } olarak gönder, değilse genel 500 yakalayıcıya bırak
export function hataGonder(res: Response, e: unknown) {
  if (e instanceof IslemHatasi) {
    res.status(e.durum).json({ hata: e.message });
    return;
  }
  throw e;
}