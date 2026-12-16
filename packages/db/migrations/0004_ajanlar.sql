-- Ajan çalışmaları: her ajan isteği, attığı adımlar ve harcadığı token kaydedilir.
-- Ajanlar araçlarını isteyen kullanıcının RLS bağlamıyla çalıştırır; bu tablo
-- "ajan neyi, kimin adına, hangi veriye bakarak yaptı" sorusunun cevabıdır.
CREATE TABLE erp.ajan_calisma (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ag_id            uuid NOT NULL REFERENCES erp.ag(id),
  kullanici_id     uuid NOT NULL REFERENCES erp.kullanici(id),
  ajan             text NOT NULL,
  istek            text NOT NULL CHECK (length(istek) BETWEEN 1 AND 4000),
  durum            text NOT NULL DEFAULT 'calisiyor'
                   CHECK (durum IN ('calisiyor', 'tamamlandi', 'hata', 'reddedildi')),
  yanit            text,
  sonuc            jsonb,
  adimlar          jsonb NOT NULL DEFAULT '[]',
  giris_token      integer NOT NULL DEFAULT 0,
  cikis_token      integer NOT NULL DEFAULT 0,
  baslangic        timestamptz NOT NULL DEFAULT now(),
  bitis            timestamptz
);
CREATE INDEX ajan_calisma_kullanici ON erp.ajan_calisma (kullanici_id, baslangic DESC);
GRANT SELECT, INSERT, UPDATE ON erp.ajan_calisma TO erp_app;
ALTER TABLE erp.ajan_calisma ENABLE ROW LEVEL SECURITY;
-- Kullanıcı kendi çalışmalarını, merkez yetkilisi ağdakilerin tümünü görür.
CREATE POLICY ajan_calisma_oku ON erp.ajan_calisma FOR SELECT
  USING (ag_id = erp.baglam_ag_id() AND (kullanici_id = erp.baglam_kullanici_id() OR erp.baglam_merkez_yetkili()));
CREATE POLICY ajan_calisma_ekle ON erp.ajan_calisma FOR INSERT
  WITH CHECK (ag_id = erp.baglam_ag_id() AND kullanici_id = erp.baglam_kullanici_id());
CREATE POLICY ajan_calisma_guncelle ON erp.ajan_calisma FOR UPDATE
  USING (ag_id = erp.baglam_ag_id() AND kullanici_id = erp.baglam_kullanici_id())
  WITH CHECK (ag_id = erp.baglam_ag_id() AND kullanici_id = erp.baglam_kullanici_id());
