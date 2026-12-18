-- e-İrsaliye gönderim durumu irsaliyenin kendisinde (sevkiyattan doğanlar sevkiyatın durumunu kullanır).
ALTER TABLE erp.irsaliye
  ADD COLUMN e_durum text CHECK (e_durum IN ('hazir', 'gonderiliyor', 'gonderildi', 'kabul', 'red', 'hata')),
  ADD COLUMN entegrator text,
  ADD COLUMN entegrator_mesaj text,
  ADD COLUMN gonderim_zamani timestamptz;
UPDATE erp.irsaliye i SET e_durum = 'hazir' FROM erp.cari c
  WHERE c.id = i.cari_id AND c.eirsaliye_etiket IS NOT NULL AND i.xml IS NOT NULL AND i.sevkiyat_id IS NULL;
