-- Stok evrakları: elle girilen stok hareketlerini (açılış, giriş, çıkış, fire, sayım, transfer)
-- tek belgede toplar. Evrak düzenlenebilir ya da silinebilir; bunun için evraka bağlı hareketler
-- tek işlemde silinip yeniden yazılır ve her değişiklik denetim kaydına geçer.
-- Sipariş ve sevkiyattan gelen hareketlerin evrakı yoktur; onlar kendi belgesinden yönetilir.

CREATE TABLE erp.stok_evrak (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id          uuid NOT NULL REFERENCES erp.firma(id),
  tur               text NOT NULL CHECK (tur IN ('acilis', 'giris', 'cikis', 'fire', 'sayim', 'transfer')),
  no                text NOT NULL,
  sira              int NOT NULL,
  tarih             date NOT NULL,
  depo_id           uuid NOT NULL REFERENCES erp.depo(id),
  hedef_depo_id     uuid REFERENCES erp.depo(id),
  belge_no          text,
  aciklama          text,
  olusturan         uuid REFERENCES erp.kullanici(id),
  olusturma_zamani  timestamptz NOT NULL DEFAULT now(),
  guncelleme_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, no),
  CHECK ((tur = 'transfer') = (hedef_depo_id IS NOT NULL)),
  CHECK (hedef_depo_id IS DISTINCT FROM depo_id)
);
CREATE INDEX ON erp.stok_evrak (firma_id, tarih DESC);

ALTER TABLE erp.stok_hareket ADD COLUMN evrak_id uuid REFERENCES erp.stok_evrak(id);
CREATE INDEX ON erp.stok_hareket (evrak_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON erp.stok_evrak TO erp_app;
-- Yalnızca evraka bağlı hareketler silinebilir (sipariş/sevkiyat hareketleri silinemez).
GRANT DELETE ON erp.stok_hareket TO erp_app;
GRANT DELETE ON erp.urun TO erp_app;

ALTER TABLE erp.stok_evrak ENABLE ROW LEVEL SECURITY;
CREATE POLICY stok_evrak_tum ON erp.stok_evrak FOR ALL
  USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY stok_hareket_sil ON erp.stok_hareket FOR DELETE
  USING (firma_id = ANY (erp.baglam_firma_idler()) AND evrak_id IS NOT NULL);
-- Ürünü yalnızca sahibi firma siler; ortak ürünü yalnızca merkez yetkilisi.
-- Hareketi, siparişi ya da faturası olan ürün yabancı anahtarlar sayesinde silinemez.
CREATE POLICY urun_sil ON erp.urun FOR DELETE
  USING (ag_id = erp.baglam_ag_id() AND firma_id = ANY (erp.baglam_firma_idler())
         AND (NOT ortak OR erp.baglam_merkez_yetkili()));

-- Evrak numarası: GRS-2026-00001 gibi (tür kısaltması, yıl, sıra).
CREATE FUNCTION erp.stok_evrak_on_eki(p_tur text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_tur WHEN 'acilis' THEN 'ACL' WHEN 'giris' THEN 'GRS' WHEN 'cikis' THEN 'CKS'
                    WHEN 'fire' THEN 'FIR' WHEN 'sayim' THEN 'SAY' WHEN 'transfer' THEN 'TRF' END
$$;
GRANT EXECUTE ON FUNCTION erp.stok_evrak_on_eki(text) TO erp_app;

-- Evraksız elle girilmiş hareketleri evraka bağlar (eski kayıtlar ve örnek veri için).
-- Transfer çiftleri tek evrak olur; diğerleri hareket başına bir evrak.
CREATE FUNCTION erp.hareketleri_evrakla() RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  r record;
  v_tur text;
  v_sira int;
  v_id uuid;
  n int := 0;
BEGIN
  FOR r IN
    SELECT h.firma_id, h.transfer_id, min(h.id::text)::uuid AS ilk_id,
           min(h.tarih) AS tarih, min(h.tur) AS tur, min(h.olusturan::text)::uuid AS olusturan,
           (array_agg(h.depo_id ORDER BY h.yon))[1] AS depo_id,
           CASE WHEN h.transfer_id IS NOT NULL THEN (array_agg(h.depo_id ORDER BY h.yon DESC))[1] END AS hedef_depo_id,
           min(h.belge_no) AS belge_no, min(h.aciklama) AS aciklama
    FROM erp.stok_hareket h
    WHERE h.evrak_id IS NULL AND h.siparis_id IS NULL AND h.sevkiyat_id IS NULL
    GROUP BY h.firma_id, h.transfer_id, CASE WHEN h.transfer_id IS NULL THEN h.id END
    ORDER BY min(h.tarih), min(h.olusturma_zamani)
  LOOP
    v_tur := CASE WHEN r.transfer_id IS NOT NULL THEN 'transfer'
                  WHEN r.tur IN ('sayim_fazlasi', 'sayim_eksigi') THEN 'sayim' ELSE r.tur END;
    SELECT coalesce(max(sira), 0) + 1 INTO v_sira FROM erp.stok_evrak
      WHERE firma_id = r.firma_id AND tur = v_tur
        AND extract(year FROM tarih) = extract(year FROM (r.tarih AT TIME ZONE 'Europe/Istanbul'));
    INSERT INTO erp.stok_evrak (firma_id, tur, no, sira, tarih, depo_id, hedef_depo_id, belge_no, aciklama, olusturan, olusturma_zamani)
    VALUES (r.firma_id, v_tur,
            erp.stok_evrak_on_eki(v_tur) || '-' || to_char(r.tarih AT TIME ZONE 'Europe/Istanbul', 'YYYY') || '-' || lpad(v_sira::text, 5, '0'),
            v_sira, (r.tarih AT TIME ZONE 'Europe/Istanbul')::date, r.depo_id, r.hedef_depo_id, r.belge_no, r.aciklama, r.olusturan, r.tarih)
    RETURNING id INTO v_id;
    UPDATE erp.stok_hareket SET evrak_id = v_id
      WHERE (r.transfer_id IS NOT NULL AND transfer_id = r.transfer_id) OR (r.transfer_id IS NULL AND id = r.ilk_id);
    n := n + 1;
  END LOOP;
  RETURN n;
END
$$;

SELECT erp.hareketleri_evrakla();

-- Rapor görünümüne evrak numarası
CREATE OR REPLACE VIEW erp.rv_stok_hareketleri WITH (security_invoker = true) AS
SELECT h.firma_id,
       f.unvan AS firma,
       d.ad AS depo,
       u.ad AS urun,
       u.kod AS urun_kodu,
       CASE h.tur WHEN 'acilis' THEN 'Açılış' WHEN 'giris' THEN 'Giriş' WHEN 'cikis' THEN 'Çıkış'
                  WHEN 'sayim_fazlasi' THEN 'Sayım fazlası' WHEN 'sayim_eksigi' THEN 'Sayım eksiği'
                  WHEN 'fire' THEN 'Fire' WHEN 'transfer' THEN 'Transfer'
                  WHEN 'sevk' THEN 'Satış sevki' WHEN 'kabul' THEN 'Mal kabul' END AS tur,
       CASE WHEN h.yon = 1 THEN 'Giriş' ELSE 'Çıkış' END AS yon,
       u.birim,
       (h.tarih AT TIME ZONE 'Europe/Istanbul')::date::text AS gun,
       to_char(h.tarih AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM') AS ay,
       h.yon * h.miktar AS net_miktar,
       CASE WHEN h.yon = 1 THEN h.miktar ELSE 0 END AS giris,
       CASE WHEN h.yon = -1 THEN h.miktar ELSE 0 END AS cikis,
       CASE WHEN h.tur = 'fire' THEN h.miktar ELSE 0 END AS fire,
       CASE WHEN h.yon = 1 THEN h.miktar * coalesce(h.birim_maliyet, 0) ELSE 0 END AS giris_tutari,
       e.no AS evrak_no
FROM erp.stok_hareket h
JOIN erp.firma f ON f.id = h.firma_id
JOIN erp.depo d ON d.id = h.depo_id
JOIN erp.urun u ON u.id = h.urun_id
LEFT JOIN erp.stok_evrak e ON e.id = h.evrak_id;
