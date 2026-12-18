-- Maliyet analizi: firmanın satılan malın maliyetini neye göre hesaplayacağı.
CREATE TABLE erp.maliyet_ayar (
  firma_id          uuid PRIMARY KEY REFERENCES erp.firma(id),
  yontem            text NOT NULL DEFAULT 'hareketliOrtalama'
                    CHECK (yontem IN ('hareketliOrtalama', 'fifo', 'donemOrtalama', 'sonAlis', 'standart')),
  recete_maliyeti   boolean NOT NULL DEFAULT true,
  fire_payi         numeric(6,2) NOT NULL DEFAULT 0 CHECK (fire_payi BETWEEN 0 AND 100),
  gider_payi        numeric(6,2) NOT NULL DEFAULT 0 CHECK (gider_payi BETWEEN 0 AND 500),
  maliyet_yoksa     text NOT NULL DEFAULT 'standart' CHECK (maliyet_yoksa IN ('standart', 'sonAlis', 'sifir')),
  hedef_marj        numeric(5,2) NOT NULL DEFAULT 25 CHECK (hedef_marj >= 0 AND hedef_marj < 100),
  iadeleri_dus      boolean NOT NULL DEFAULT true,
  guncelleyen       uuid REFERENCES erp.kullanici(id),
  guncelleme_zamani timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON erp.maliyet_ayar TO erp_app;
ALTER TABLE erp.maliyet_ayar ENABLE ROW LEVEL SECURITY;
CREATE POLICY maliyet_ayar_oku ON erp.maliyet_ayar FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY maliyet_ayar_ekle ON erp.maliyet_ayar FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY maliyet_ayar_guncelle ON erp.maliyet_ayar FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
