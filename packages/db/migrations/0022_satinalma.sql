-- Satınalma modülü: alış fatura türleri (toptan alış, alınan hizmet, alınan fiyat farkları, ithalat, KDV'siz,
-- tevkifatlı) ve satınalma iade fişi; satınalma personeli, iade nedenleri, tedarikçi türleri ve dosya türleri.
-- Tür kuralları @erp/ortak alisFatura.ts içinde.

ALTER TABLE erp.satis_tanim DROP CONSTRAINT satis_tanim_tur_check;
ALTER TABLE erp.satis_tanim ADD CONSTRAINT satis_tanim_tur_check CHECK (tur IN (
  'personel', 'iade_nedeni', 'iade_kesinti_nedeni',
  'sa_personel', 'sa_iade_nedeni', 'sa_iade_kesinti_nedeni', 'tedarikci_turu', 'tedarikci_dosya_turu'));

ALTER TABLE erp.fatura DROP CONSTRAINT fatura_evrak_turu_check;
ALTER TABLE erp.fatura ADD CONSTRAINT fatura_evrak_turu_check CHECK (evrak_turu IN (
  'toptan', 'perakende', 'hizmet', 'satis_fiyat_farki', 'alis_fiyat_farki', 'ihracat', 'kdvsiz', 'ihrac_kayitli', 'tevkifatli', 'iade',
  'alis', 'alis_hizmet', 'alinan_alis_fiyat_farki', 'alinan_satis_fiyat_farki', 'ithalat', 'alis_kdvsiz', 'alis_tevkifatli', 'alis_iade'));
