-- Cari kartının ek bilgileri (Ayarlar sekmesi, telefon rehberi, adres defteri, banka hesapları,
-- istihbarat, teminat, kimlik ve kefil, notlar, etiketler). Şema @erp/ortak cariKart.ts içinde.
ALTER TABLE erp.cari ADD COLUMN IF NOT EXISTS kart jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE erp.cari ADD CONSTRAINT cari_kart_nesne CHECK (jsonb_typeof(kart) = 'object');
