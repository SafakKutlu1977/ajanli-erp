-- Numaralandırma: firmaya özel sistem içi evrak ön ekleri ve e-Belge seri grupları.
-- Satış faturası kesilince sistem numarası (SF-2026-00001) alır; e-Fatura / e-Arşiv numarası gönderimde seçilen seriden verilir.

CREATE TABLE erp.ebelge_seri (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('efatura', 'eihracat', 'earsiv', 'eticaret', 'eirsaliye')),
  kod              text NOT NULL CHECK (kod ~ '^[A-Z0-9]{3}$'),
  aciklama         text CHECK (length(aciklama) <= 200),
  aktif            boolean NOT NULL DEFAULT true,
  varsayilan       boolean NOT NULL DEFAULT false,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);
CREATE UNIQUE INDEX ebelge_seri_varsayilan ON erp.ebelge_seri (firma_id, tur) WHERE varsayilan;
GRANT SELECT, INSERT, UPDATE ON erp.ebelge_seri TO erp_app;
ALTER TABLE erp.ebelge_seri ENABLE ROW LEVEL SECURITY;
CREATE POLICY ebelge_seri_oku ON erp.ebelge_seri FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY ebelge_seri_ekle ON erp.ebelge_seri FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY ebelge_seri_guncelle ON erp.ebelge_seri FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

CREATE TABLE erp.evrak_numara (
  firma_id uuid NOT NULL REFERENCES erp.firma(id),
  evrak    text NOT NULL CHECK (evrak IN ('satis_fatura', 'satis_iade', 'alis_iade', 'irsaliye_satis', 'irsaliye_alis')),
  on_ek    text NOT NULL CHECK (on_ek ~ '^[A-Z]{2,4}$'),
  PRIMARY KEY (firma_id, evrak)
);
GRANT SELECT, INSERT, UPDATE ON erp.evrak_numara TO erp_app;
ALTER TABLE erp.evrak_numara ENABLE ROW LEVEL SECURITY;
CREATE POLICY evrak_numara_oku ON erp.evrak_numara FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY evrak_numara_ekle ON erp.evrak_numara FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY evrak_numara_guncelle ON erp.evrak_numara FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

ALTER TABLE erp.fatura
  ADD COLUMN ebelge_no text CHECK (ebelge_no ~ '^[A-Z0-9]{3}[0-9]{13}$'),
  ADD COLUMN ebelge_seri_id uuid REFERENCES erp.ebelge_seri(id),
  ADD CONSTRAINT fatura_ebelge_no_tekil UNIQUE (firma_id, ebelge_no);

-- Var olan ayarlardan seri grupları; eski e-Belge faturalarının numarası GİB numarasıdır.
INSERT INTO erp.ebelge_seri (firma_id, tur, kod, aciklama, varsayilan)
  SELECT id, 'efatura', fatura_on_eki, 'e-Fatura serisi', true FROM erp.firma WHERE fatura_on_eki IS NOT NULL;
INSERT INTO erp.ebelge_seri (firma_id, tur, kod, aciklama, varsayilan)
  SELECT id, 'eirsaliye', irsaliye_on_eki, 'e-İrsaliye serisi', true FROM erp.firma WHERE irsaliye_on_eki IS NOT NULL;
UPDATE erp.fatura SET ebelge_no = no WHERE yon = 'satis' AND senaryo <> 'KAGIT' AND no ~ '^[A-Z0-9]{3}[0-9]{13}$';
