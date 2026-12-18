-- Şirket bilgileri ekranı: ERP'yi kullanan (merkez) şirketin künyesi.
-- Adres parçaları, sicil/MERSİS/NACE, e-Belge etiketleri, e-Arşiv imza, e-Defter durumu, özel alanlar ve dokümanlar.
-- Şema @erp/ortak sirket.ts içinde; adres kolonu parçalardan üretilir.
ALTER TABLE erp.firma ADD COLUMN IF NOT EXISTS kunye jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE erp.firma ADD CONSTRAINT firma_kunye_nesne CHECK (jsonb_typeof(kunye) = 'object');
