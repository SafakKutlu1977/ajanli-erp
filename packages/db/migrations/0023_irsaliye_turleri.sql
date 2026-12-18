-- Siparişsiz satış ve satınalma irsaliyeleri: irsaliye türü (toptan/perakende satış, satış iade,
-- toptan alış, satınalma iade), fiyatlı satırlar ve iade nedeni. Siparişten gelen irsaliyelerde
-- fiyat sipariş satırından okunur; siparişsizlerde satırda tutulur.
ALTER TABLE erp.irsaliye ALTER COLUMN siparis_id DROP NOT NULL;
ALTER TABLE erp.irsaliye
  ADD COLUMN evrak_turu text NOT NULL DEFAULT 'toptan_satis'
    CHECK (evrak_turu IN ('toptan_satis', 'perakende_satis', 'satis_iade', 'toptan_alis', 'alis_iade')),
  ADD COLUMN iade_nedeni_id uuid REFERENCES erp.satis_tanim(id),
  ADD COLUMN personel_id uuid REFERENCES erp.satis_tanim(id);
UPDATE erp.irsaliye SET evrak_turu = 'toptan_alis' WHERE yon = 'alis';

ALTER TABLE erp.irsaliye_satir ALTER COLUMN siparis_satir_id DROP NOT NULL;
ALTER TABLE erp.irsaliye_satir
  ADD COLUMN birim_fiyat numeric(18,4) CHECK (birim_fiyat >= 0),
  ADD COLUMN iskonto_orani numeric(5,2) CHECK (iskonto_orani BETWEEN 0 AND 100),
  ADD COLUMN kdv_orani smallint CHECK (kdv_orani IN (0, 1, 10, 20)),
  ADD CONSTRAINT irsaliye_satir_kaynak CHECK (siparis_satir_id IS NOT NULL OR birim_fiyat IS NOT NULL);
