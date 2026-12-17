-- İrsaliyeler: siparişin her teslimatı (satışta sevk irsaliyesi, satınalmada mal kabul irsaliyesi)
-- ayrı bir belge olur. Stok hareketleri irsaliyeye bağlanır; fatura bir ya da birden çok irsaliyeden kesilir.
-- Sevkiyat (lojistik) yola çıktığında da aynı tabloya bir irsaliye yazılır.

CREATE TABLE erp.irsaliye (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  yon              text NOT NULL CHECK (yon IN ('satis', 'alis')),
  sira             int NOT NULL,
  no               text NOT NULL,
  ettn             uuid NOT NULL DEFAULT gen_random_uuid(),
  tarih            date NOT NULL,
  cari_id          uuid NOT NULL REFERENCES erp.cari(id),
  siparis_id       uuid NOT NULL REFERENCES erp.siparis(id),
  depo_id          uuid NOT NULL REFERENCES erp.depo(id),
  sevkiyat_id      uuid UNIQUE REFERENCES erp.sevkiyat(id),
  -- Alışta tedarikçinin irsaliye numarası
  belge_no         text,
  aciklama         text,
  plaka            text,
  sofor_ad         text,
  sofor_tckn       text,
  teslim_adresi    text,
  xml              text,
  iptal            boolean NOT NULL DEFAULT false,
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, yon, no)
);
CREATE INDEX ON erp.irsaliye (firma_id, yon, tarih DESC);
CREATE INDEX ON erp.irsaliye (siparis_id);

CREATE TABLE erp.irsaliye_satir (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  irsaliye_id      uuid NOT NULL REFERENCES erp.irsaliye(id) ON DELETE CASCADE,
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sira             smallint NOT NULL,
  siparis_satir_id uuid NOT NULL REFERENCES erp.siparis_satir(id),
  urun_id          uuid NOT NULL REFERENCES erp.urun(id),
  miktar           numeric(18,3) NOT NULL CHECK (miktar > 0),
  fatura_miktar    numeric(18,3) NOT NULL DEFAULT 0,
  CHECK (fatura_miktar >= 0 AND fatura_miktar <= miktar)
);
CREATE INDEX ON erp.irsaliye_satir (irsaliye_id);
CREATE INDEX ON erp.irsaliye_satir (siparis_satir_id);

-- Hangi fatura hangi irsaliyeleri kapsıyor
CREATE TABLE erp.irsaliye_fatura (
  irsaliye_id uuid NOT NULL REFERENCES erp.irsaliye(id),
  fatura_id   uuid NOT NULL REFERENCES erp.fatura(id),
  firma_id    uuid NOT NULL REFERENCES erp.firma(id),
  PRIMARY KEY (irsaliye_id, fatura_id)
);
CREATE INDEX ON erp.irsaliye_fatura (fatura_id);

ALTER TABLE erp.stok_hareket ADD COLUMN irsaliye_id uuid REFERENCES erp.irsaliye(id);
CREATE INDEX ON erp.stok_hareket (irsaliye_id);
ALTER TABLE erp.fatura_satir ADD COLUMN irsaliye_satir_id uuid REFERENCES erp.irsaliye_satir(id);

GRANT SELECT, INSERT, UPDATE ON erp.irsaliye, erp.irsaliye_satir TO erp_app;
GRANT SELECT, INSERT ON erp.irsaliye_fatura TO erp_app;

ALTER TABLE erp.irsaliye ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.irsaliye_satir ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.irsaliye_fatura ENABLE ROW LEVEL SECURITY;
CREATE POLICY irsaliye_tum ON erp.irsaliye FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY irsaliye_satir_tum ON erp.irsaliye_satir FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY irsaliye_fatura_tum ON erp.irsaliye_fatura FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
-- İptal edilen (faturalanmamış) irsaliyenin hareketleri silinebilir.
CREATE POLICY stok_hareket_irsaliye_sil ON erp.stok_hareket FOR DELETE
  USING (firma_id = ANY (erp.baglam_firma_idler()) AND irsaliye_id IS NOT NULL AND sevkiyat_id IS NULL);

-- Eski teslimatları irsaliyeye çevirir: sevkiyat başına bir irsaliye, sevkiyatsız teslimlerde
-- sipariş + gün + belge numarası başına bir irsaliye. Faturalanmış miktar satırlara sırayla dağıtılır.
CREATE FUNCTION erp.irsaliyeleri_olustur() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  r record; hh record; v_id uuid; v_sira int; v_no text; v_yil text; v_satir int; v_ss uuid; n int := 0;
BEGIN
  FOR r IN
    SELECT h.firma_id, h.siparis_id, h.sevkiyat_id, s.tur, s.cari_id, s.depo_id,
           (h.tarih AT TIME ZONE 'Europe/Istanbul')::date AS gun, h.belge_no,
           min(h.olusturma_zamani) AS zaman, min(h.olusturan::text)::uuid AS olusturan
    FROM erp.stok_hareket h JOIN erp.siparis s ON s.id = h.siparis_id
    WHERE h.irsaliye_id IS NULL AND h.siparis_id IS NOT NULL AND h.tur IN ('sevk', 'kabul')
    GROUP BY h.firma_id, h.siparis_id, h.sevkiyat_id, s.tur, s.cari_id, s.depo_id, 7, h.belge_no
    ORDER BY 7, min(h.olusturma_zamani)
  LOOP
    v_yil := to_char(r.gun, 'YYYY');
    SELECT coalesce(max(sira), 0) + 1 INTO v_sira FROM erp.irsaliye
      WHERE firma_id = r.firma_id AND no LIKE (CASE WHEN r.tur = 'satis' THEN 'IRS-' ELSE 'AIR-' END) || v_yil || '-%';
    v_no := NULL;
    IF r.sevkiyat_id IS NOT NULL THEN
      SELECT irsaliye_no, coalesce(irsaliye_sira, v_sira) INTO v_no, v_sira FROM erp.sevkiyat WHERE id = r.sevkiyat_id;
      IF v_no IS NULL THEN
        SELECT coalesce(max(sira), 0) + 1 INTO v_sira FROM erp.irsaliye WHERE firma_id = r.firma_id AND no LIKE 'IRS-' || v_yil || '-%';
      END IF;
    END IF;
    v_no := coalesce(v_no, CASE WHEN r.tur = 'satis' THEN 'IRS' ELSE 'AIR' END || '-' || v_yil || '-' || lpad(v_sira::text, 5, '0'));
    INSERT INTO erp.irsaliye (firma_id, yon, sira, no, tarih, cari_id, siparis_id, depo_id, sevkiyat_id, belge_no, olusturan, olusturma_zamani,
                              plaka, sofor_ad, sofor_tckn, teslim_adresi, xml)
    SELECT r.firma_id, CASE WHEN r.tur = 'satis' THEN 'satis' ELSE 'alis' END, v_sira, v_no, r.gun, r.cari_id, r.siparis_id, r.depo_id,
           r.sevkiyat_id, CASE WHEN r.tur = 'satis' THEN NULL ELSE r.belge_no END, r.olusturan, r.zaman,
           sv.plaka, sv.sofor_ad, sv.sofor_tckn, sv.teslim_adresi, sv.xml
    FROM (SELECT 1) x LEFT JOIN erp.sevkiyat sv ON sv.id = r.sevkiyat_id
    RETURNING id INTO v_id;
    v_satir := 0;
    FOR hh IN
      SELECT id, urun_id, miktar FROM erp.stok_hareket
      WHERE irsaliye_id IS NULL AND siparis_id = r.siparis_id AND sevkiyat_id IS NOT DISTINCT FROM r.sevkiyat_id
        AND belge_no IS NOT DISTINCT FROM r.belge_no AND (tarih AT TIME ZONE 'Europe/Istanbul')::date = r.gun AND tur IN ('sevk', 'kabul')
      ORDER BY olusturma_zamani, id
    LOOP
      SELECT id INTO v_ss FROM erp.siparis_satir WHERE siparis_id = r.siparis_id AND urun_id = hh.urun_id ORDER BY sira LIMIT 1;
      CONTINUE WHEN v_ss IS NULL;
      v_satir := v_satir + 1;
      INSERT INTO erp.irsaliye_satir (irsaliye_id, firma_id, sira, siparis_satir_id, urun_id, miktar)
      VALUES (v_id, r.firma_id, v_satir, v_ss, hh.urun_id, hh.miktar);
      UPDATE erp.stok_hareket SET irsaliye_id = v_id WHERE id = hh.id;
    END LOOP;
    n := n + 1;
  END LOOP;

  -- Siparişte faturalanmış miktarı irsaliye satırlarına tarih sırasıyla dağıt
  FOR hh IN
    SELECT ss.id, ss.fatura_miktar - coalesce((SELECT sum(x.fatura_miktar) FROM erp.irsaliye_satir x WHERE x.siparis_satir_id = ss.id), 0) AS kalan
    FROM erp.siparis_satir ss WHERE ss.fatura_miktar > 0
  LOOP
    CONTINUE WHEN hh.kalan <= 0;
    DECLARE xx record; v_kalan numeric := hh.kalan; v_pay numeric;
    BEGIN
      FOR xx IN SELECT s.id, s.miktar - s.fatura_miktar AS acik FROM erp.irsaliye_satir s JOIN erp.irsaliye i ON i.id = s.irsaliye_id
               WHERE s.siparis_satir_id = hh.id AND NOT i.iptal ORDER BY i.tarih, i.olusturma_zamani, s.sira
      LOOP
        EXIT WHEN v_kalan <= 0;
        v_pay := least(v_kalan, xx.acik);
        CONTINUE WHEN v_pay <= 0;
        UPDATE erp.irsaliye_satir SET fatura_miktar = fatura_miktar + v_pay WHERE id = xx.id;
        v_kalan := v_kalan - v_pay;
      END LOOP;
    END;
  END LOOP;
  RETURN n;
END $$;

SELECT erp.irsaliyeleri_olustur();
