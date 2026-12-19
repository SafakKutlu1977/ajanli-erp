-- Depo yönetimi (WMS) ve taşıma yönetimi (TMS).
--
-- WMS: depo içi adresler (lokasyon), lokasyon bazında stok defteri (lot / SKT / seri numarasıyla),
-- mal kabul, yerleştirme, toplama, sayım ve adres değiştirme görevleri. Depo toplam stoğu her zaman
-- erp.stok_hareket'tedir; WMS defteri o stoğun depo içinde nerede durduğunu tutar. Lokasyona
-- yerleşmemiş miktar = depo stoğu - lokasyonlardaki miktar.
--
-- TMS: şoförler, araç ayrıntıları, navlun tarifeleri, seferler (bir araçla birden çok sevkiyat),
-- duraklar, sefer olayları (teslimat takibi) ve sefer masrafları.

-- ================================================================ WMS
CREATE TABLE erp.wms_lokasyon (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  depo_id          uuid NOT NULL REFERENCES erp.depo(id),
  kod              text NOT NULL CHECK (length(kod) BETWEEN 1 AND 30),
  bolge            text NOT NULL,
  koridor          text,
  raf              text,
  seviye           text,
  goz              text,
  tip              text NOT NULL DEFAULT 'raf' CHECK (tip IN ('raf', 'zemin', 'kabul', 'sevk', 'karantina', 'iade')),
  kapasite         numeric(18,3) CHECK (kapasite > 0),
  karisik_urun     boolean NOT NULL DEFAULT false,
  toplama_sirasi   int,
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (depo_id, kod)
);
CREATE INDEX ON erp.wms_lokasyon (firma_id, depo_id);

-- Sabit toplama gözü: göz bu ürüne ayrılır; asgari seviyenin altına inince ikmal önerilir.
CREATE TABLE erp.wms_lokasyon_urun (
  lokasyon_id      uuid NOT NULL REFERENCES erp.wms_lokasyon(id) ON DELETE CASCADE,
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  urun_id          uuid NOT NULL REFERENCES erp.urun(id),
  asgari           numeric(18,3) NOT NULL DEFAULT 0 CHECK (asgari >= 0),
  azami            numeric(18,3) NOT NULL CHECK (azami > 0),
  PRIMARY KEY (lokasyon_id),
  CHECK (asgari <= azami)
);

CREATE TABLE erp.wms_gorev (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id           uuid NOT NULL REFERENCES erp.firma(id),
  depo_id            uuid NOT NULL REFERENCES erp.depo(id),
  tur                text NOT NULL CHECK (tur IN ('yerlestirme', 'toplama', 'sayim', 'transfer')),
  sira               int NOT NULL,
  no                 text NOT NULL,
  durum              text NOT NULL DEFAULT 'acik' CHECK (durum IN ('acik', 'devam', 'tamamlandi', 'iptal')),
  oncelik            smallint NOT NULL DEFAULT 2 CHECK (oncelik BETWEEN 1 AND 3),
  irsaliye_id        uuid REFERENCES erp.irsaliye(id),
  atanan             text,
  -- Sayımda sistem miktarı sayana gösterilmez.
  kor_sayim          boolean NOT NULL DEFAULT false,
  stoga_yansit       boolean NOT NULL DEFAULT false,
  stok_evrak_id      uuid REFERENCES erp.stok_evrak(id),
  aciklama           text,
  olusturan          uuid REFERENCES erp.kullanici(id),
  olusturma_zamani   timestamptz NOT NULL DEFAULT now(),
  baslama_zamani     timestamptz,
  tamamlanma_zamani  timestamptz,
  UNIQUE (firma_id, no)
);
CREATE INDEX ON erp.wms_gorev (firma_id, durum, tur);
CREATE UNIQUE INDEX wms_gorev_irsaliye_tekil ON erp.wms_gorev (irsaliye_id) WHERE irsaliye_id IS NOT NULL AND durum <> 'iptal';

-- Toplama görevi birden çok sevkiyatı (dalga) kapsayabilir.
CREATE TABLE erp.wms_gorev_sevkiyat (
  gorev_id         uuid NOT NULL REFERENCES erp.wms_gorev(id) ON DELETE CASCADE,
  sevkiyat_id      uuid NOT NULL REFERENCES erp.sevkiyat(id),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  PRIMARY KEY (gorev_id, sevkiyat_id)
);
CREATE INDEX ON erp.wms_gorev_sevkiyat (sevkiyat_id);

CREATE TABLE erp.wms_gorev_satir (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gorev_id            uuid NOT NULL REFERENCES erp.wms_gorev(id) ON DELETE CASCADE,
  firma_id            uuid NOT NULL REFERENCES erp.firma(id),
  sira                int NOT NULL,
  urun_id             uuid NOT NULL REFERENCES erp.urun(id),
  lot_no              text,
  skt                 date,
  seri_no             text,
  kaynak_lokasyon_id  uuid REFERENCES erp.wms_lokasyon(id),
  hedef_lokasyon_id   uuid REFERENCES erp.wms_lokasyon(id),
  miktar              numeric(18,3) NOT NULL CHECK (miktar >= 0),
  gerceklesen         numeric(18,3) NOT NULL DEFAULT 0 CHECK (gerceklesen >= 0),
  -- Sayım: görev açıldığındaki sistem miktarı ve sayılan miktar.
  sistem_miktar       numeric(18,3),
  sayilan             numeric(18,3) CHECK (sayilan >= 0),
  sevkiyat_satir_id   uuid REFERENCES erp.sevkiyat_satir(id),
  durum               text NOT NULL DEFAULT 'bekliyor' CHECK (durum IN ('bekliyor', 'tamam', 'eksik')),
  islem_zamani        timestamptz
);
CREATE INDEX ON erp.wms_gorev_satir (gorev_id);
CREATE INDEX ON erp.wms_gorev_satir (sevkiyat_satir_id);

-- Lokasyon stok defteri: miktar işaretlidir (+ giriş, - çıkış); hareketler değiştirilmez.
CREATE TABLE erp.wms_hareket (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  depo_id          uuid NOT NULL REFERENCES erp.depo(id),
  lokasyon_id      uuid NOT NULL REFERENCES erp.wms_lokasyon(id),
  urun_id          uuid NOT NULL REFERENCES erp.urun(id),
  lot_no           text NOT NULL DEFAULT '',
  skt              date,
  seri_no          text NOT NULL DEFAULT '',
  miktar           numeric(18,3) NOT NULL CHECK (miktar <> 0),
  tur              text NOT NULL CHECK (tur IN ('kabul', 'yerlestirme', 'toplama', 'transfer', 'sayim', 'sevk', 'iade', 'duzeltme')),
  gorev_id         uuid REFERENCES erp.wms_gorev(id),
  gorev_satir_id   uuid REFERENCES erp.wms_gorev_satir(id),
  -- Sevk alanına toplanan mal hangi sevkiyat için bekliyor.
  sevkiyat_id      uuid REFERENCES erp.sevkiyat(id),
  irsaliye_id      uuid REFERENCES erp.irsaliye(id),
  aciklama         text,
  olusturan        uuid REFERENCES erp.kullanici(id),
  zaman            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON erp.wms_hareket (lokasyon_id, urun_id);
CREATE INDEX ON erp.wms_hareket (depo_id, urun_id);
CREATE INDEX ON erp.wms_hareket (sevkiyat_id) WHERE sevkiyat_id IS NOT NULL;
CREATE INDEX ON erp.wms_hareket (firma_id, zaman DESC);

CREATE VIEW erp.wms_bakiye WITH (security_invoker = true) AS
  SELECT firma_id, depo_id, lokasyon_id, urun_id, lot_no, min(skt) AS skt, seri_no, sum(miktar) AS miktar
  FROM erp.wms_hareket
  GROUP BY firma_id, depo_id, lokasyon_id, urun_id, lot_no, seri_no
  HAVING sum(miktar) <> 0;

GRANT SELECT, INSERT, UPDATE ON erp.wms_lokasyon, erp.wms_gorev, erp.wms_gorev_satir TO erp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON erp.wms_lokasyon_urun, erp.wms_gorev_sevkiyat TO erp_app;
GRANT DELETE ON erp.wms_gorev_satir TO erp_app;
GRANT SELECT, INSERT ON erp.wms_hareket TO erp_app;
GRANT SELECT ON erp.wms_bakiye TO erp_app;

ALTER TABLE erp.wms_lokasyon ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.wms_lokasyon_urun ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.wms_gorev ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.wms_gorev_sevkiyat ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.wms_gorev_satir ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.wms_hareket ENABLE ROW LEVEL SECURITY;
CREATE POLICY wms_lokasyon_tum ON erp.wms_lokasyon FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY wms_lokasyon_urun_tum ON erp.wms_lokasyon_urun FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY wms_gorev_tum ON erp.wms_gorev FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY wms_gorev_sevkiyat_tum ON erp.wms_gorev_sevkiyat FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY wms_gorev_satir_tum ON erp.wms_gorev_satir FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY wms_hareket_oku ON erp.wms_hareket FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY wms_hareket_ekle ON erp.wms_hareket FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Rapor veri seti: lokasyon stokları.
CREATE VIEW erp.rv_lokasyon_stoklari WITH (security_invoker = true) AS
SELECT b.firma_id, f.unvan AS firma, d.ad AS depo, l.kod AS lokasyon, l.bolge,
       CASE l.tip WHEN 'raf' THEN 'Raf gözü' WHEN 'zemin' THEN 'Zemin' WHEN 'kabul' THEN 'Mal kabul' WHEN 'sevk' THEN 'Sevk alanı'
                  WHEN 'karantina' THEN 'Karantina' ELSE 'İade' END AS lokasyon_tipi,
       u.kod AS urun_kodu, u.ad AS urun, u.birim, nullif(b.lot_no, '') AS lot_no, b.skt::text AS skt, nullif(b.seri_no, '') AS seri_no,
       b.miktar::float8 AS miktar
FROM erp.wms_bakiye b
JOIN erp.firma f ON f.id = b.firma_id
JOIN erp.depo d ON d.id = b.depo_id
JOIN erp.wms_lokasyon l ON l.id = b.lokasyon_id
JOIN erp.urun u ON u.id = b.urun_id;
GRANT SELECT ON erp.rv_lokasyon_stoklari TO erp_app;

-- ================================================================ TMS
ALTER TABLE erp.depo ADD COLUMN enlem double precision, ADD COLUMN boylam double precision, ADD COLUMN il text;
ALTER TABLE erp.cari ADD COLUMN enlem double precision, ADD COLUMN boylam double precision;
ALTER TABLE erp.sevkiyat ADD COLUMN enlem double precision, ADD COLUMN boylam double precision;

CREATE TABLE erp.tms_sofor (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id           uuid NOT NULL REFERENCES erp.firma(id),
  ad_soyad           text NOT NULL CHECK (length(ad_soyad) BETWEEN 2 AND 100),
  tckn               text CHECK (tckn ~ '^[1-9][0-9]{10}$'),
  telefon            text,
  ehliyet_sinifi     text,
  ehliyet_no         text,
  ehliyet_bitis      date,
  src_bitis          date,
  psikoteknik_bitis  date,
  gunluk_harcirah    numeric(12,2) NOT NULL DEFAULT 0 CHECK (gunluk_harcirah >= 0),
  aktif              boolean NOT NULL DEFAULT true,
  olusturma_zamani   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, tckn)
);

ALTER TABLE erp.arac
  ADD COLUMN tip              text,
  ADD COLUMN sahiplik         text NOT NULL DEFAULT 'oz' CHECK (sahiplik IN ('oz', 'kiralik', 'taseron')),
  ADD COLUMN taseron_cari_id  uuid REFERENCES erp.cari(id),
  ADD COLUMN kapasite_m3      numeric(10,3) CHECK (kapasite_m3 > 0),
  ADD COLUMN kapasite_palet   int CHECK (kapasite_palet > 0),
  ADD COLUMN yakit_tuketimi   numeric(6,2) CHECK (yakit_tuketimi > 0),
  ADD COLUMN km               numeric(12,1) NOT NULL DEFAULT 0 CHECK (km >= 0),
  ADD COLUMN muayene_bitis    date,
  ADD COLUMN sigorta_bitis    date,
  ADD COLUMN kasko_bitis      date,
  ADD COLUMN sogutmali        boolean NOT NULL DEFAULT false,
  ADD COLUMN sofor_id         uuid REFERENCES erp.tms_sofor(id);

CREATE TABLE erp.tms_tarife (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 2 AND 100),
  taseron_cari_id  uuid REFERENCES erp.cari(id),
  sabit_ucret      numeric(12,2) NOT NULL DEFAULT 0 CHECK (sabit_ucret >= 0),
  km_ucreti        numeric(12,4) NOT NULL DEFAULT 0 CHECK (km_ucreti >= 0),
  kg_ucreti        numeric(12,4) NOT NULL DEFAULT 0 CHECK (kg_ucreti >= 0),
  desi_ucreti      numeric(12,4) NOT NULL DEFAULT 0 CHECK (desi_ucreti >= 0),
  durak_ucreti     numeric(12,2) NOT NULL DEFAULT 0 CHECK (durak_ucreti >= 0),
  asgari_ucret     numeric(12,2) NOT NULL DEFAULT 0 CHECK (asgari_ucret >= 0),
  aktif            boolean NOT NULL DEFAULT true,
  UNIQUE (firma_id, ad)
);

CREATE TABLE erp.tms_ayar (
  firma_id          uuid PRIMARY KEY REFERENCES erp.firma(id),
  yakit_fiyati      numeric(10,2) NOT NULL DEFAULT 0 CHECK (yakit_fiyati >= 0),
  yol_katsayisi     numeric(4,2) NOT NULL DEFAULT 1.3 CHECK (yol_katsayisi BETWEEN 1 AND 3),
  ortalama_hiz      numeric(5,1) NOT NULL DEFAULT 50 CHECK (ortalama_hiz BETWEEN 5 AND 120),
  durak_suresi      int NOT NULL DEFAULT 15 CHECK (durak_suresi BETWEEN 0 AND 240),
  dagitim_yontemi   text NOT NULL DEFAULT 'agirlik' CHECK (dagitim_yontemi IN ('agirlik', 'desi', 'esit', 'mesafe')),
  depoya_donus      boolean NOT NULL DEFAULT true,
  kapasite_asimi_engelle boolean NOT NULL DEFAULT true
);

CREATE TABLE erp.tms_sefer (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id           uuid NOT NULL REFERENCES erp.firma(id),
  sira               int NOT NULL,
  no                 text NOT NULL,
  tarih              date NOT NULL,
  planlanan_cikis    timestamptz,
  depo_id            uuid NOT NULL REFERENCES erp.depo(id),
  arac_id            uuid NOT NULL REFERENCES erp.arac(id),
  sofor_id           uuid REFERENCES erp.tms_sofor(id),
  tarife_id          uuid REFERENCES erp.tms_tarife(id),
  durum              text NOT NULL DEFAULT 'planlandi' CHECK (durum IN ('planlandi', 'yukleniyor', 'yolda', 'tamamlandi', 'iptal')),
  plaka              text,
  baslangic_km       numeric(12,1),
  bitis_km           numeric(12,1),
  planlanan_km       numeric(10,1),
  planlanan_sure     int,
  cikis_zamani       timestamptz,
  donus_zamani       timestamptz,
  navlun_tutari      numeric(12,2),
  maliyet_toplami    numeric(12,2),
  navlun_belge_no    text,
  aciklama           text,
  olusturan          uuid REFERENCES erp.kullanici(id),
  olusturma_zamani   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, no),
  CHECK (bitis_km IS NULL OR baslangic_km IS NULL OR bitis_km >= baslangic_km)
);
CREATE INDEX ON erp.tms_sefer (firma_id, tarih DESC);
CREATE INDEX ON erp.tms_sefer (arac_id, durum);

CREATE TABLE erp.tms_durak (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sefer_id           uuid NOT NULL REFERENCES erp.tms_sefer(id) ON DELETE CASCADE,
  firma_id           uuid NOT NULL REFERENCES erp.firma(id),
  sira               int NOT NULL,
  sevkiyat_id        uuid NOT NULL REFERENCES erp.sevkiyat(id),
  durum              text NOT NULL DEFAULT 'bekliyor' CHECK (durum IN ('bekliyor', 'vardi', 'teslim_edildi', 'teslim_edilemedi')),
  mesafe_km          numeric(10,1),
  planlanan_varis    timestamptz,
  varis_zamani       timestamptz,
  teslim_zamani      timestamptz,
  teslim_alan        text,
  neden              text,
  notlar             text,
  agirlik_kg         numeric(12,3) NOT NULL DEFAULT 0,
  hacim_m3           numeric(12,4) NOT NULL DEFAULT 0,
  desi               numeric(12,2) NOT NULL DEFAULT 0,
  maliyet_payi       numeric(12,2)
);
CREATE INDEX ON erp.tms_durak (sefer_id, sira);
CREATE INDEX ON erp.tms_durak (sevkiyat_id);

CREATE TABLE erp.tms_olay (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sefer_id         uuid NOT NULL REFERENCES erp.tms_sefer(id) ON DELETE CASCADE,
  durak_id         uuid REFERENCES erp.tms_durak(id) ON DELETE CASCADE,
  tur              text NOT NULL CHECK (tur IN ('cikis', 'konum', 'varis', 'teslim', 'teslim_edilemedi', 'not', 'ariza', 'donus')),
  zaman            timestamptz NOT NULL DEFAULT now(),
  enlem            double precision,
  boylam           double precision,
  aciklama         text,
  olusturan        uuid REFERENCES erp.kullanici(id)
);
CREATE INDEX ON erp.tms_olay (sefer_id, zaman);

CREATE TABLE erp.tms_masraf (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sefer_id         uuid NOT NULL REFERENCES erp.tms_sefer(id) ON DELETE CASCADE,
  tur              text NOT NULL CHECK (tur IN ('yakit', 'otoyol', 'kopru', 'otopark', 'konaklama', 'harcirah', 'bakim', 'navlun', 'diger')),
  tarih            date NOT NULL,
  tutar            numeric(12,2) NOT NULL CHECK (tutar > 0),
  kdv_orani        smallint NOT NULL DEFAULT 20 CHECK (kdv_orani IN (0, 1, 10, 20)),
  litre            numeric(10,2) CHECK (litre > 0),
  belge_no         text,
  aciklama         text,
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON erp.tms_masraf (sefer_id);

GRANT SELECT, INSERT, UPDATE ON erp.tms_sofor, erp.tms_tarife, erp.tms_ayar, erp.tms_sefer, erp.tms_durak TO erp_app;
GRANT DELETE ON erp.tms_durak TO erp_app;
GRANT SELECT, INSERT ON erp.tms_olay TO erp_app;
GRANT SELECT, INSERT, DELETE ON erp.tms_masraf TO erp_app;

ALTER TABLE erp.tms_sofor ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.tms_tarife ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.tms_ayar ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.tms_sefer ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.tms_durak ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.tms_olay ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.tms_masraf ENABLE ROW LEVEL SECURITY;
CREATE POLICY tms_sofor_tum ON erp.tms_sofor FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY tms_tarife_tum ON erp.tms_tarife FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY tms_ayar_tum ON erp.tms_ayar FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY tms_sefer_tum ON erp.tms_sefer FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY tms_durak_tum ON erp.tms_durak FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY tms_olay_oku ON erp.tms_olay FOR SELECT USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY tms_olay_ekle ON erp.tms_olay FOR INSERT WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY tms_masraf_tum ON erp.tms_masraf FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

-- Rapor veri seti: sefer durakları ve navlun maliyeti.
CREATE VIEW erp.rv_seferler WITH (security_invoker = true) AS
SELECT s.firma_id, f.unvan AS firma, s.no AS sefer_no, s.tarih::text AS gun, to_char(s.tarih, 'YYYY-MM') AS ay,
       coalesce(s.plaka, a.plaka) AS plaka, coalesce(so.ad_soyad, '-') AS sofor,
       CASE s.durum WHEN 'planlandi' THEN 'Planlandı' WHEN 'yukleniyor' THEN 'Yükleniyor' WHEN 'yolda' THEN 'Yolda'
                    WHEN 'tamamlandi' THEN 'Tamamlandı' ELSE 'İptal' END AS sefer_durumu,
       sv.no AS sevkiyat_no, c.unvan AS cari, coalesce(sv.il, '-') AS il,
       CASE dr.durum WHEN 'bekliyor' THEN 'Bekliyor' WHEN 'vardi' THEN 'Adreste' WHEN 'teslim_edildi' THEN 'Teslim edildi'
                     ELSE 'Teslim edilemedi' END AS durak_durumu,
       dr.agirlik_kg::float8 AS agirlik_kg, dr.desi::float8 AS desi, coalesce(dr.mesafe_km, 0)::float8 AS mesafe_km,
       coalesce(dr.maliyet_payi, 0)::float8 AS navlun_maliyeti
FROM erp.tms_durak dr
JOIN erp.tms_sefer s ON s.id = dr.sefer_id
JOIN erp.firma f ON f.id = s.firma_id
JOIN erp.arac a ON a.id = s.arac_id
LEFT JOIN erp.tms_sofor so ON so.id = s.sofor_id
JOIN erp.sevkiyat sv ON sv.id = dr.sevkiyat_id
JOIN erp.cari c ON c.id = sv.cari_id;
GRANT SELECT ON erp.rv_seferler TO erp_app;

-- Rol izinleri: WMS stok izinleriyle, TMS sipariş izinleriyle çalışır; ayrıca izin gerekmez.
