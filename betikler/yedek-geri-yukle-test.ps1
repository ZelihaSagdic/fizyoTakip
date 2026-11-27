# yedek-geri-yukle-test.ps1
# Amac: Alinan yedegin gercekten geri yuklenebildigini test etmek.
# Asil veritabanina (FizyoTakip) DOKUNMAZ; yedegi ayri adli bir test veritabanina yukler.
# Calistirma (proje kokunde):
#   powershell -ExecutionPolicy Bypass -File .\betikler\yedek-geri-yukle-test.ps1
# Test veritabanini silmeden birakmak icin sonuna: -Birak
# Belirli bir yedek icin: -YedekDosyasi "C:\FizyoYedek\FizyoTakip_2026-10-14_1030.bak"

param(
    [string]$Sunucu = "localhost,1433",
    [string]$AsilVeritabani = "FizyoTakip",
    [string]$HedefVeritabani = "FizyoTakip_GeriYuklemeTesti",
    [string]$YedekKlasoru = "C:\FizyoYedek",
    [string]$YedekDosyasi = "",
    [switch]$Birak
)

$ErrorActionPreference = "Stop"

# Guvenlik: hedef asla asil veritabani olamaz
if ($HedefVeritabani -eq $AsilVeritabani) {
    Write-Host "HATA: Hedef veritabani asil veritabaniyla ayni olamaz!" -ForegroundColor Red
    exit 1
}

# Yedek dosyasi verilmediyse klasordeki en yeni .bak dosyasi secilir
if ($YedekDosyasi -eq "") {
    $enYeni = Get-ChildItem -Path $YedekKlasoru -Filter "*.bak" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($null -eq $enYeni) {
        Write-Host "HATA: $YedekKlasoru icinde .bak dosyasi bulunamadi. Once yedek-al.ps1 calistirin." -ForegroundColor Red
        exit 1
    }
    $YedekDosyasi = $enYeni.FullName
}

if (-not (Test-Path $YedekDosyasi)) {
    Write-Host "HATA: Yedek dosyasi bulunamadi: $YedekDosyasi" -ForegroundColor Red
    exit 1
}

Write-Host "Yedek dosyasi : $YedekDosyasi"
Write-Host "Test veritabani: $HedefVeritabani"
Write-Host ""

# master veritabanina Windows kullanicisiyla baglanti
$baglanti = New-Object System.Data.SqlClient.SqlConnection
$baglanti.ConnectionString = "Server=$Sunucu;Database=master;Integrated Security=True;TrustServerCertificate=True"

# Yardimci: sonuc dondurmeyen komut calistirir (zaman asimi yok)
function Komut([string]$sql) {
    $k = $baglanti.CreateCommand()
    $k.CommandText = $sql
    $k.CommandTimeout = 0
    [void]$k.ExecuteNonQuery()
}

# Yardimci: sonucu tablo olarak dondurur
function Sorgu([string]$sql) {
    $k = $baglanti.CreateCommand()
    $k.CommandText = $sql
    $k.CommandTimeout = 0
    $tablo = New-Object System.Data.DataTable
    $okuyucu = $k.ExecuteReader()
    $tablo.Load($okuyucu)
    $okuyucu.Close()
    return ,$tablo
}

# Yardimci: test veritabani varsa siler
function TestVeritabaniniSil {
    Komut "IF DB_ID(N'$HedefVeritabani') IS NOT NULL BEGIN ALTER DATABASE [$HedefVeritabani] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$HedefVeritabani]; END"
}

try {
    $baglanti.Open()

    # SQL Server'in varsayilan veri ve log klasorleri (test dosyalari buraya yazilir)
    $yollar = Sorgu "SELECT CAST(SERVERPROPERTY('InstanceDefaultDataPath') AS nvarchar(400)) AS Veri, CAST(SERVERPROPERTY('InstanceDefaultLogPath') AS nvarchar(400)) AS Log"
    $veriKlasoru = $yollar.Rows[0].Veri
    $logKlasoru = $yollar.Rows[0].Log

    # Yedegin icindeki dosyalarin mantiksal adlari (MOVE icin gerekli)
    $dosyalar = Sorgu "RESTORE FILELISTONLY FROM DISK = N'$YedekDosyasi'"

    # Her dosya icin yeni fiziksel ad: asil dosyalarin ustune yazilmasin
    $moveListesi = @()
    $sira = 0
    foreach ($satir in $dosyalar.Rows) {
        $sira++
        if ($satir.Type -eq "L") {
            $yeniYol = Join-Path $logKlasoru "$($HedefVeritabani)_log$sira.ldf"
        } else {
            $yeniYol = Join-Path $veriKlasoru "$($HedefVeritabani)_$sira.mdf"
        }
        $moveListesi += "MOVE N'$($satir.LogicalName)' TO N'$yeniYol'"
    }

    # Onceki denemeden kalan test veritabani varsa silinir
    TestVeritabaniniSil

    # 1) Geri yukleme
    Write-Host "1) Geri yukleniyor..." -ForegroundColor Cyan
    $moveMetni = $moveListesi -join ", "
    Komut "RESTORE DATABASE [$HedefVeritabani] FROM DISK = N'$YedekDosyasi' WITH $moveMetni, CHECKSUM, RECOVERY"
    Write-Host "   Geri yukleme tamamlandi." -ForegroundColor Green

    # 2) Butunluk kontrolu (hata varsa istisna firlatir)
    Write-Host "2) Butunluk kontrolu (DBCC CHECKDB)..." -ForegroundColor Cyan
    Komut "DBCC CHECKDB ([$HedefVeritabani]) WITH NO_INFOMSGS"
    Write-Host "   Veritabani saglam." -ForegroundColor Green

    # 3) Tablo satir sayilarini karsilastirma
    Write-Host "3) Tablo satir sayilari (Asil / Yedek):" -ForegroundColor Cyan
    $sayimSql = @"
SELECT t.name AS Tablo,
       ISNULL((SELECT SUM(p.rows) FROM [$AsilVeritabani].sys.tables a
               JOIN [$AsilVeritabani].sys.partitions p ON p.object_id = a.object_id AND p.index_id IN (0,1)
               WHERE a.name = t.name), -1) AS Asil,
       (SELECT SUM(p.rows) FROM [$HedefVeritabani].sys.partitions p
        WHERE p.object_id = t.object_id AND p.index_id IN (0,1)) AS Yedek
FROM [$HedefVeritabani].sys.tables t
ORDER BY t.name
"@
    $sayimlar = Sorgu $sayimSql
    $farkVar = $false
    foreach ($s in $sayimlar.Rows) {
        $isaret = ""
        if ([int64]$s.Asil -ne [int64]$s.Yedek) { $isaret = "  <-- fark"; $farkVar = $true }
        Write-Host ("   {0,-28} {1,8} / {2,-8}{3}" -f $s.Tablo, $s.Asil, $s.Yedek, $isaret)
    }
    if ($farkVar) {
        Write-Host "   Not: Fark, yedekten SONRA eklenen/silinen kayitlardan olabilir. Yeni yedek alip tekrar deneyebilirsiniz." -ForegroundColor Yellow
    }

    # 4) Temizlik
    if ($Birak) {
        Write-Host "4) Test veritabani birakildi: $HedefVeritabani (isiniz bitince -Birak olmadan tekrar calistirin ya da elle silin)" -ForegroundColor Yellow
    } else {
        Write-Host "4) Test veritabani siliniyor..." -ForegroundColor Cyan
        TestVeritabaniniSil
        Write-Host "   Silindi." -ForegroundColor Green
    }

    Write-Host ""
    Write-Host "BASARILI: Yedek geri yuklenebiliyor." -ForegroundColor Green
}
catch {
    Write-Host ""
    Write-Host "HATA: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
finally {
    if ($baglanti.State -eq "Open") { $baglanti.Close() }
}