# FizyoTakip veritabani yedegi
# Veritabaninin tam yedegini .bak dosyasi olarak alir, saglamligini kontrol eder,
# SaklamaGunu'nden eski yedekleri siler.
# Not: Ekrana yazilan mesajlarda Turkce karakter kullanmiyoruz; Windows PowerShell
# bu dosyayi okurken Turkce harfleri bozuk gosterebiliyor.

# Ayarlar (canlida farkli olursa calistirirken degistirilebilir)
param(
  [string]$Sunucu = "localhost,1433",      # SQL Server adresi ve portu (.env'deki ile ayni)
  [string]$Veritabani = "FizyoTakip",
  [string]$YedekKlasoru = "C:\FizyoYedek",  # proje klasorunun DISINDA (hasta verisi git'e girmesin)
  [int]$SaklamaGunu = 30                    # bundan eski yedekler silinir
)

# Herhangi bir hata olursa betik devam etmesin, catch kismina dussun
$ErrorActionPreference = "Stop"

# Klasor yoksa olustur
if (-not (Test-Path $YedekKlasoru)) {
  New-Item -ItemType Directory -Path $YedekKlasoru | Out-Null
}

# Dosya adi: FizyoTakip_2026-10-14_0230.bak (tarih_saat; her yedek ayri dosya)
$zaman = Get-Date -Format "yyyy-MM-dd_HHmm"
$dosya = Join-Path $YedekKlasoru "$($Veritabani)_$zaman.bak"

# Windows kullanicisiyla baglaniyoruz (backend'deki integratedSecurity ile ayni mantik)
$baglantiMetni = "Server=$Sunucu;Database=master;Integrated Security=True;TrustServerCertificate=True"
$baglanti = New-Object System.Data.SqlClient.SqlConnection $baglantiMetni

try {
  $baglanti.Open()
  Write-Host "Yedek aliniyor: $dosya"

  # 1) Yedegi al. CHECKSUM: veri sayfalarini kontrol ederek yazar (bozuk veri varsa hata verir)
  $komut = $baglanti.CreateCommand()
  $komut.CommandTimeout = 0  # buyuk veritabaninda zaman asimina dusmesin
  $komut.CommandText = "BACKUP DATABASE @vt TO DISK = @dosya WITH CHECKSUM, INIT, NAME = @ad"
  $komut.Parameters.AddWithValue("@vt", $Veritabani) | Out-Null
  $komut.Parameters.AddWithValue("@dosya", $dosya) | Out-Null
  $komut.Parameters.AddWithValue("@ad", "$Veritabani tam yedek $zaman") | Out-Null
  $komut.ExecuteNonQuery() | Out-Null

  # 2) Dosyanin okunabilir ve saglam oldugunu kontrol et (geri yuklemeden)
  $kontrol = $baglanti.CreateCommand()
  $kontrol.CommandTimeout = 0
  $kontrol.CommandText = "RESTORE VERIFYONLY FROM DISK = @dosya WITH CHECKSUM"
  $kontrol.Parameters.AddWithValue("@dosya", $dosya) | Out-Null
  $kontrol.ExecuteNonQuery() | Out-Null

  $boyutMB = [math]::Round((Get-Item $dosya).Length / 1MB, 2)
  Write-Host "Yedek basarili ve dogrulandi. Boyut: $boyutMB MB" -ForegroundColor Green

  # 3) Eski yedekleri sil (sadece bu veritabaninin .bak dosyalari, yeni alinan haric)
  $sinir = (Get-Date).AddDays(-$SaklamaGunu)
  $eskiler = Get-ChildItem -Path $YedekKlasoru -Filter "$($Veritabani)_*.bak" |
    Where-Object { $_.LastWriteTime -lt $sinir -and $_.FullName -ne $dosya }
  foreach ($eski in $eskiler) {
    Remove-Item $eski.FullName
    Write-Host "Eski yedek silindi: $($eski.Name)"
  }
}
catch {
  # Hata mesajini kirmizi yaz ve "basarisiz" koduyla cik (ileride zamanlayici bunu gorebilsin)
  Write-Host "YEDEK ALINAMADI: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
finally {
  # Basarili da olsa hatali da olsa baglantiyi kapat
  $baglanti.Close()
}