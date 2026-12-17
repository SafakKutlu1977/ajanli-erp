-- Faturalar ve e-Fatura / e-Arşiv gönderimi.
-- Satış faturası kesildiğinde cariye borç, alış faturası kaydedildiğinde alacak yazılır.
-- Satış faturaları UBL-TR 1.2 XML'i olarak entegratöre (EDM, İzibiz) gönderilir.

ALTER TABLE erp.firma ADD COLUMN adres text, ADD COLUMN il text, ADD COLUMN ilce text,
  ADD COLUMN fatura_on_eki text CHECK (fatura_on_eki ~ '^[A-Z0-9]{3}$');
ALTER TABLE erp.cari ADD COLUMN il text, ADD COLUMN ilce text,
  ADD COLUMN efatura_mukellefi boolean NOT NULL DEFAULT false,
  ADD COLUMN efatura_etiket text;

CREATE TABLE erp.fatura (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  yon              text NOT NULL CHECK (yon IN ('satis', 'alis')),
  senaryo          text NOT NULL CHECK (senaryo IN ('TEMELFATURA', 'TICARIFATURA', 'EARSIVFATURA', 'KAGIT')),
  tip              text NOT NULL DEFAULT 'SATIS' CHECK (tip IN ('SATIS', 'IADE')),
  sira             integer NOT NULL,
  no               text NOT NULL,
  ettn             uuid NOT NULL DEFAULT gen_random_uuid(),
  cari_id          uuid NOT NULL REFERENCES erp.cari(id),
  siparis_id       uuid REFERENCES erp.siparis(id),
  tarih            date NOT NULL DEFAULT current_date,
  saat             time NOT NULL DEFAULT localtime(0),
  para_birimi      text NOT NULL DEFAULT 'TRY',
  ara_toplam       numeric(18,2) NOT NULL,
  kdv_toplam       numeric(18,2) NOT NULL,
  genel_toplam     numeric(18,2) NOT NULL,
  aciklama         text,
  -- kesildi: muhasebeleşti; gonderiliyor/gonderildi/kabul/red/hata: entegratör süreci
  durum            text NOT NULL DEFAULT 'kesildi'
                   CHECK (durum IN ('kesildi', 'gonderiliyor', 'gonderildi', 'kabul', 'red', 'hata', 'iptal')),
  entegrator       text,
  entegrator_mesaj text,
  gonderim_zamani  timestamptz,
  xml              text,
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, yon, no),
  UNIQUE (ettn)
);
CREATE INDEX ON erp.fatura (firma_id, yon, tarih DESC);

CREATE TABLE erp.fatura_satir (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fatura_id        uuid NOT NULL REFERENCES erp.fatura(id) ON DELETE CASCADE,
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sira             smallint NOT NULL,
  urun_id          uuid NOT NULL REFERENCES erp.urun(id),
  siparis_satir_id uuid REFERENCES erp.siparis_satir(id),
  miktar           numeric(18,3) NOT NULL CHECK (miktar > 0),
  birim            text NOT NULL,
  birim_fiyat      numeric(18,4) NOT NULL CHECK (birim_fiyat >= 0),
  iskonto_orani    numeric(5,2) NOT NULL DEFAULT 0,
  kdv_orani        smallint NOT NULL,
  tutar            numeric(18,2) NOT NULL
);
CREATE INDEX ON erp.fatura_satir (fatura_id);

ALTER TABLE erp.siparis_satir ADD COLUMN fatura_miktar numeric(18,3) NOT NULL DEFAULT 0
  CHECK (fatura_miktar >= 0 AND fatura_miktar <= miktar);
ALTER TABLE erp.cari_hareket ADD COLUMN fatura_id uuid REFERENCES erp.fatura(id);

-- Firma başına entegratör ayarı. Parola uygulama anahtarıyla şifreli saklanır.
CREATE TABLE erp.entegrator_ayar (
  firma_id         uuid PRIMARY KEY REFERENCES erp.firma(id),
  saglayici        text NOT NULL CHECK (saglayici IN ('test', 'edm', 'izibiz')),
  kullanici        text,
  parola_sifreli   text,
  test_ortami      boolean NOT NULL DEFAULT true,
  gonderici_etiket text,
  guncelleme       timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON erp.fatura, erp.fatura_satir, erp.entegrator_ayar TO erp_app;
ALTER TABLE erp.fatura ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.fatura_satir ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.entegrator_ayar ENABLE ROW LEVEL SECURITY;
CREATE POLICY fatura_oku ON erp.fatura FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY fatura_ekle ON erp.fatura FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY fatura_guncelle ON erp.fatura FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY fatura_satir_oku ON erp.fatura_satir FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY fatura_satir_ekle ON erp.fatura_satir FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY entegrator_oku ON erp.entegrator_ayar FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY entegrator_ekle ON erp.entegrator_ayar FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY entegrator_guncelle ON erp.entegrator_ayar FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Rapor veri seti: fatura satırları.
CREATE VIEW erp.rv_faturalar WITH (security_invoker = true) AS
SELECT fa.firma_id,
       f.unvan AS firma,
       CASE fa.yon WHEN 'satis' THEN 'Satış' ELSE 'Alış' END AS fatura_yonu,
       CASE fa.senaryo WHEN 'EARSIVFATURA' THEN 'e-Arşiv' WHEN 'KAGIT' THEN 'Kâğıt' ELSE 'e-Fatura' END AS belge_turu,
       fa.no AS fatura_no,
       c.unvan AS cari,
       u.ad AS urun,
       u.kod AS urun_kodu,
       fa.tarih::text AS gun,
       to_char(fa.tarih, 'YYYY-MM') AS ay,
       fs.miktar, fs.tutar, round(fs.tutar * fs.kdv_orani / 100.0, 2) AS kdv,
       round(fs.tutar * (1 + fs.kdv_orani / 100.0), 2) AS kdvli_tutar
FROM erp.fatura_satir fs
JOIN erp.fatura fa ON fa.id = fs.fatura_id
JOIN erp.firma f ON f.id = fa.firma_id
JOIN erp.cari c ON c.id = fa.cari_id
JOIN erp.urun u ON u.id = fs.urun_id
WHERE fa.durum <> 'iptal';
GRANT SELECT ON erp.rv_faturalar TO erp_app;

UPDATE erp.rol SET izinler = izinler || ARRAY['fatura.oku', 'fatura.yaz']
WHERE kod = 'franchise_sahibi' AND NOT izinler @> ARRAY['fatura.oku'];
