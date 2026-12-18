-- Satış modülü: satış fatura türleri (toptan, perakende, hizmet, fiyat farkları, ihracat, KDV'siz, ihraç kayıtlı,
-- tevkifatlı, iade), siparişsiz doğrudan fatura (depo ve stok etkisiyle), satış personeli ve iade nedenleri.
-- Tür kuralları @erp/ortak satisFatura.ts içinde.

CREATE TABLE erp.satis_tanim (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('personel', 'iade_nedeni', 'iade_kesinti_nedeni')),
  kod              text NOT NULL CHECK (length(kod) BETWEEN 1 AND 20),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 2 AND 150),
  telefon          text CHECK (length(telefon) <= 40),
  eposta           text CHECK (length(eposta) <= 254),
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, tur, kod)
);

ALTER TABLE erp.fatura DROP CONSTRAINT fatura_tip_check;
ALTER TABLE erp.fatura ADD CONSTRAINT fatura_tip_check CHECK (tip IN ('SATIS', 'IADE', 'ISTISNA', 'IHRACKAYITLI', 'TEVKIFAT'));
ALTER TABLE erp.fatura
  ADD COLUMN evrak_turu text NOT NULL DEFAULT 'toptan'
    CHECK (evrak_turu IN ('toptan', 'perakende', 'hizmet', 'satis_fiyat_farki', 'alis_fiyat_farki', 'ihracat', 'kdvsiz', 'ihrac_kayitli', 'tevkifatli', 'iade', 'alis')),
  ADD COLUMN depo_id uuid REFERENCES erp.depo(id),
  ADD COLUMN satis_personeli_id uuid REFERENCES erp.satis_tanim(id),
  ADD COLUMN iade_nedeni_id uuid REFERENCES erp.satis_tanim(id),
  ADD COLUMN istisna_kodu text CHECK (istisna_kodu ~ '^[0-9]{3}$'),
  ADD COLUMN tevkifat_kodu text CHECK (tevkifat_kodu ~ '^[0-9]{3}$'),
  ADD COLUMN tevkifat_orani numeric(4,2) NOT NULL DEFAULT 0 CHECK (tevkifat_orani BETWEEN 0 AND 1),
  ADD COLUMN tevkifat_tutari numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN iade_fatura_no text CHECK (length(iade_fatura_no) <= 30),
  ADD COLUMN iade_fatura_tarihi date;
UPDATE erp.fatura SET evrak_turu = 'alis' WHERE yon = 'alis';
UPDATE erp.fatura SET evrak_turu = 'iade' WHERE yon = 'satis' AND tip = 'IADE';
ALTER TABLE erp.fatura_satir ADD COLUMN aciklama text CHECK (length(aciklama) <= 250);

-- Faturadan doğan stok hareketi (siparişsiz satışta çıkış, iadede giriş).
ALTER TABLE erp.stok_hareket DROP CONSTRAINT stok_hareket_tur_check;
ALTER TABLE erp.stok_hareket ADD CONSTRAINT stok_hareket_tur_check
  CHECK (tur IN ('acilis', 'giris', 'cikis', 'transfer', 'sayim_fazlasi', 'sayim_eksigi', 'fire', 'sevk', 'kabul', 'iade'));
ALTER TABLE erp.stok_hareket ADD COLUMN fatura_id uuid REFERENCES erp.fatura(id);

GRANT SELECT, INSERT, UPDATE ON erp.satis_tanim TO erp_app;
ALTER TABLE erp.satis_tanim ENABLE ROW LEVEL SECURITY;
CREATE POLICY satis_tanim_oku ON erp.satis_tanim FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY satis_tanim_ekle ON erp.satis_tanim FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY satis_tanim_guncelle ON erp.satis_tanim FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
