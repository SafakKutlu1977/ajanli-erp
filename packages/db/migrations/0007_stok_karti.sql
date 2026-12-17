-- Sekmeli stok kartı: kart alanları ve alt tablolar.
--
-- Ürüne ait (ürünün sahibi düzenler, ortak üründe merkez): birimler, barkodlar.
-- Firmaya ait (her firma kendi değerini tutar, ortak üründe de): fiyatlar,
-- depo ayarları, tedarikçiler, alternatifler. Merkez "ortak" işaretli fiyat
-- tanımlayarak ağa tavsiye fiyat yayabilir.

-- Eski tekil barkod indeksi yeni tabloyla aynı adı taşıyordu.
ALTER INDEX erp.urun_barkod RENAME TO urun_ana_barkod_tekil;

ALTER TABLE erp.urun
  ADD COLUMN kisa_ad        text,
  ADD COLUMN diger_ad       text,
  ADD COLUMN marka          text,
  ADD COLUMN model          text,
  ADD COLUMN kategori1      text,
  ADD COLUMN kategori2      text,
  ADD COLUMN kategori3      text,
  ADD COLUMN hesap_turu     text NOT NULL DEFAULT 'ticari_mal'
    CHECK (hesap_turu IN ('ticari_mal', 'hammadde', 'yari_mamul', 'mamul', 'sarf', 'hizmet', 'demirbas')),
  ADD COLUMN alis_kdv       int NOT NULL DEFAULT 20 CHECK (alis_kdv IN (0, 1, 10, 20)),
  ADD COLUMN iade_kdv       int NOT NULL DEFAULT 20 CHECK (iade_kdv IN (0, 1, 10, 20)),
  ADD COLUMN otv_orani      numeric(6,2) NOT NULL DEFAULT 0 CHECK (otv_orani >= 0),
  ADD COLUMN gtip_no        text,
  ADD COLUMN mensei         text,
  ADD COLUMN raf_reyon      text,
  ADD COLUMN tedarik_gun    int NOT NULL DEFAULT 0 CHECK (tedarik_gun >= 0),
  ADD COLUMN tuketim_gun    int NOT NULL DEFAULT 0 CHECK (tuketim_gun >= 0),
  ADD COLUMN optimum_stok   numeric(18,3) NOT NULL DEFAULT 0 CHECK (optimum_stok >= 0),
  ADD COLUMN seri_takibi    boolean NOT NULL DEFAULT false,
  ADD COLUMN bakiye_kontrolu boolean NOT NULL DEFAULT true,
  ADD COLUMN iade_gun       int NOT NULL DEFAULT 0 CHECK (iade_gun >= 0),
  ADD COLUMN iade_edilemez  boolean NOT NULL DEFAULT false,
  ADD COLUMN pos_kodu       text,
  ADD COLUMN posa_gitsin    boolean NOT NULL DEFAULT false,
  ADD COLUMN terazi_urunu   boolean NOT NULL DEFAULT false,
  ADD COLUMN terazi_carpani numeric(12,4) NOT NULL DEFAULT 1 CHECK (terazi_carpani > 0),
  ADD COLUMN aciklama       text,
  ADD COLUMN ek_aciklama    text,
  ADD COLUMN ozel_alanlar   jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN guncelleme     timestamptz NOT NULL DEFAULT now();

-- Mevcut ürünlerde alış ve iade KDV'si satış KDV'siyle başlar.
UPDATE erp.urun SET alis_kdv = kdv_orani, iade_kdv = kdv_orani;

-- Ürünün sahibi tarafından düzenlenebilir mi (ortakta yalnızca merkez)?
CREATE FUNCTION erp.urun_duzenlenebilir(p_urun uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM erp.urun u WHERE u.id = p_urun
                 AND u.ag_id = erp.baglam_ag_id() AND u.firma_id = ANY (erp.baglam_firma_idler())
                 AND (NOT u.ortak OR erp.baglam_merkez_yetkili()));
$$;

-- ---------------------------------------------------------------- Birimler
-- 1 <birim> = carpan × ana birim (ör. 1 KOLI = 24 ADET).
CREATE TABLE erp.urun_birim (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  urun_id uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  birim   text NOT NULL CHECK (birim IN ('ADET','KG','GR','LT','ML','PAKET','KOLI','PORSIYON')),
  carpan  numeric(18,6) NOT NULL CHECK (carpan > 0),
  UNIQUE (urun_id, birim)
);

-- ---------------------------------------------------------------- Barkodlar
CREATE TABLE erp.urun_barkod (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id uuid NOT NULL REFERENCES erp.firma(id),
  urun_id  uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  barkod   text NOT NULL CHECK (length(barkod) BETWEEN 1 AND 50),
  birim    text NOT NULL DEFAULT 'ADET',
  UNIQUE (firma_id, barkod)
);
CREATE INDEX ON erp.urun_barkod (urun_id);

-- ---------------------------------------------------------------- Fiyatlar
CREATE TABLE erp.urun_fiyat (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ag_id       uuid NOT NULL REFERENCES erp.ag(id),
  firma_id    uuid NOT NULL REFERENCES erp.firma(id),
  urun_id     uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  ortak       boolean NOT NULL DEFAULT false,
  tur         text NOT NULL CHECK (tur IN ('satis', 'alis')),
  liste       text NOT NULL DEFAULT 'Genel' CHECK (length(liste) BETWEEN 1 AND 50),
  birim       text NOT NULL DEFAULT 'ADET',
  fiyat       numeric(18,4) NOT NULL CHECK (fiyat >= 0),
  para_birimi text NOT NULL DEFAULT 'TRY' CHECK (para_birimi IN ('TRY', 'USD', 'EUR')),
  kdv_dahil   boolean NOT NULL DEFAULT false,
  baslangic   date,
  bitis       date,
  CHECK (bitis IS NULL OR baslangic IS NULL OR bitis >= baslangic)
);
CREATE INDEX ON erp.urun_fiyat (urun_id, firma_id);

-- ---------------------------------------------------------------- Depo ayarları
CREATE TABLE erp.urun_depo (
  firma_id uuid NOT NULL REFERENCES erp.firma(id),
  urun_id  uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  depo_id  uuid NOT NULL REFERENCES erp.depo(id),
  asgari   numeric(18,3) NOT NULL DEFAULT 0 CHECK (asgari >= 0),
  azami    numeric(18,3) CHECK (azami IS NULL OR azami >= 0),
  raf      text,
  PRIMARY KEY (urun_id, depo_id)
);

-- ---------------------------------------------------------------- Tedarikçiler
CREATE TABLE erp.urun_tedarikci (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id             uuid NOT NULL REFERENCES erp.firma(id),
  urun_id              uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  cari_id              uuid NOT NULL REFERENCES erp.cari(id),
  tedarikci_urun_kodu  text,
  tedarik_gun          int NOT NULL DEFAULT 0 CHECK (tedarik_gun >= 0),
  fiyat                numeric(18,4) CHECK (fiyat IS NULL OR fiyat >= 0),
  varsayilan           boolean NOT NULL DEFAULT false,
  UNIQUE (firma_id, urun_id, cari_id)
);

-- ---------------------------------------------------------------- Alternatifler
CREATE TABLE erp.urun_alternatif (
  firma_id      uuid NOT NULL REFERENCES erp.firma(id),
  urun_id       uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  alternatif_id uuid NOT NULL REFERENCES erp.urun(id) ON DELETE CASCADE,
  PRIMARY KEY (firma_id, urun_id, alternatif_id),
  CHECK (urun_id <> alternatif_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON erp.urun_birim, erp.urun_barkod, erp.urun_fiyat,
  erp.urun_depo, erp.urun_tedarikci, erp.urun_alternatif TO erp_app;
GRANT EXECUTE ON FUNCTION erp.urun_duzenlenebilir(uuid) TO erp_app;

ALTER TABLE erp.urun_birim      ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.urun_barkod     ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.urun_fiyat      ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.urun_depo       ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.urun_tedarikci  ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.urun_alternatif ENABLE ROW LEVEL SECURITY;

-- Ürüne ait tablolar: ürünü görebilen görür, düzenleyebilen yazar.
CREATE POLICY urun_birim_oku ON erp.urun_birim FOR SELECT
  USING (EXISTS (SELECT 1 FROM erp.urun u WHERE u.id = urun_id));
CREATE POLICY urun_birim_yaz ON erp.urun_birim FOR ALL
  USING (erp.urun_duzenlenebilir(urun_id)) WITH CHECK (erp.urun_duzenlenebilir(urun_id));
CREATE POLICY urun_barkod_oku ON erp.urun_barkod FOR SELECT
  USING (EXISTS (SELECT 1 FROM erp.urun u WHERE u.id = urun_id));
CREATE POLICY urun_barkod_yaz ON erp.urun_barkod FOR ALL
  USING (erp.urun_duzenlenebilir(urun_id))
  WITH CHECK (erp.urun_duzenlenebilir(urun_id)
              AND firma_id = (SELECT u.firma_id FROM erp.urun u WHERE u.id = urun_id));

-- Fiyat: kendi firmanınki ve merkezin ağla paylaştığı tavsiye fiyatlar.
CREATE POLICY urun_fiyat_oku ON erp.urun_fiyat FOR SELECT
  USING (ag_id = erp.baglam_ag_id() AND (firma_id = ANY (erp.baglam_firma_idler()) OR ortak));
CREATE POLICY urun_fiyat_yaz ON erp.urun_fiyat FOR ALL
  USING (ag_id = erp.baglam_ag_id() AND firma_id = ANY (erp.baglam_firma_idler())
         AND (NOT ortak OR erp.baglam_merkez_yetkili()))
  WITH CHECK (ag_id = erp.baglam_ag_id() AND firma_id = ANY (erp.baglam_firma_idler())
              AND (NOT ortak OR erp.baglam_merkez_yetkili()));

CREATE POLICY urun_depo_hepsi ON erp.urun_depo FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY urun_tedarikci_hepsi ON erp.urun_tedarikci FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY urun_alternatif_hepsi ON erp.urun_alternatif FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Anlık stok raporuna marka, kategori ve hesap türü.
CREATE OR REPLACE VIEW erp.rv_anlik_stok WITH (security_invoker = true) AS
SELECT b.firma_id,
       f.unvan AS firma,
       d.ad AS depo,
       u.ad AS urun,
       u.kod AS urun_kodu,
       u.birim,
       CASE WHEN u.kritik_stok > 0 AND b.miktar <= u.kritik_stok THEN 'Kritik' ELSE 'Normal' END AS durum,
       b.miktar,
       coalesce(u.marka, '(yok)') AS marka,
       coalesce(u.kategori1, '(yok)') AS kategori,
       CASE u.hesap_turu WHEN 'ticari_mal' THEN 'Ticari mal' WHEN 'hammadde' THEN 'Hammadde'
                         WHEN 'yari_mamul' THEN 'Yarı mamul' WHEN 'mamul' THEN 'Mamul'
                         WHEN 'sarf' THEN 'Sarf malzemesi' WHEN 'hizmet' THEN 'Hizmet'
                         ELSE 'Demirbaş' END AS hesap_turu
FROM erp.stok_bakiye b
JOIN erp.firma f ON f.id = b.firma_id
JOIN erp.depo d ON d.id = b.depo_id
JOIN erp.urun u ON u.id = b.urun_id
WHERE b.miktar <> 0;
