// Veritabanı bağlantısı: tek bir yerde oluşturulur,
// tüm route dosyaları bunu buradan içe aktarır.
import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();