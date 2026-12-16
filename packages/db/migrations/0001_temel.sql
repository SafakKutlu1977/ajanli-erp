-- Temel: organizasyon yapısı (ağ → firma → şube), kullanıcı/rol/yetki,
-- denetim kaydı, outbox ve satır düzeyi güvenlik (RLS).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN
    CREATE ROLE erp_app NOLOGIN;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS erp;
GRANT USAGE ON SCHEMA erp TO erp_app;

-- Bir franchise ağı (veya tek başına bir işletme). Tüm veriler bir ağa aittir.
CREATE TABLE erp.ag (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ad               text NOT NULL,
  olusturma_zamani timestamptz NOT NULL DEFAULT now()
);

-- Tüzel kişilik. Merkez (franchise veren), franchise alan veya bağımsız firma.
CREATE TABLE erp.firma (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ag_id            uuid NOT NULL REFERENCES erp.ag(id),
  tur              text NOT NULL CHECK (tur IN ('merkez', 'franchise', 'bagimsiz')),
  unvan            text NOT NULL,
  vergi_no         text NOT NULL CHECK (vergi_no ~ '^[0-9]{10,11}$'),
  vergi_dairesi    text,
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ag_id, vergi_no)
);
CREATE UNIQUE INDEX firma_tek_merkez ON erp.firma (ag_id) WHERE tur = 'merkez';

-- Firmanın fiziksel noktası (restoran, mağaza, depo).
CREATE TABLE erp.sube (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  kod              text NOT NULL,
  ad               text NOT NULL,
  adres            text,
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod)
);

CREATE TABLE erp.kullanici (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ag_id            uuid NOT NULL REFERENCES erp.ag(id),
  eposta           text NOT NULL UNIQUE,
  ad_soyad         text NOT NULL,
  parola_ozeti     text NOT NULL,
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now()
);

-- Rol = izin listesi. '*' tüm izinler demektir.
CREATE TABLE erp.rol (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ag_id   uuid NOT NULL REFERENCES erp.ag(id),
  kod     text NOT NULL,
  ad      text NOT NULL,
  izinler text[] NOT NULL DEFAULT '{}',
  UNIQUE (ag_id, kod)
);

-- Kullanıcıya bir firmada (isteğe bağlı olarak tek bir şubede) rol verir.
CREATE TABLE erp.kullanici_yetki (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kullanici_id uuid NOT NULL REFERENCES erp.kullanici(id),
  firma_id     uuid NOT NULL REFERENCES erp.firma(id),
  sube_id      uuid REFERENCES erp.sube(id),
  rol_id       uuid NOT NULL REFERENCES erp.rol(id)
);
CREATE INDEX ON erp.kullanici_yetki (kullanici_id);

-- Her yazma işleminin kim tarafından (kullanıcı veya ajan) yapıldığının kaydı.
CREATE TABLE erp.denetim_kaydi (
  id               bigserial PRIMARY KEY,
  ag_id            uuid NOT NULL REFERENCES erp.ag(id),
  firma_id         uuid REFERENCES erp.firma(id),
  kullanici_id     uuid REFERENCES erp.kullanici(id),
  ajan_calisma_id  uuid,
  islem            text NOT NULL CHECK (islem IN ('ekle', 'guncelle', 'sil')),
  tablo            text NOT NULL,
  kayit_id         text NOT NULL,
  onceki           jsonb,
  sonraki          jsonb,
  zaman            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON erp.denetim_kaydi (ag_id, tablo, kayit_id);

-- Transactional outbox: iş kaydıyla aynı transaction'da yazılır,
-- olay yolu ve ajanlar buradan okur.
CREATE TABLE erp.outbox (
  id               bigserial PRIMARY KEY,
  ag_id            uuid NOT NULL REFERENCES erp.ag(id),
  firma_id         uuid REFERENCES erp.firma(id),
  olay_turu        text NOT NULL,
  kayit_id         text NOT NULL,
  veri             jsonb NOT NULL DEFAULT '{}',
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  islenme_zamani   timestamptz,
  deneme_sayisi    int NOT NULL DEFAULT 0
);
CREATE INDEX outbox_islenmemis ON erp.outbox (id) WHERE islenme_zamani IS NULL;

-- ---------------------------------------------------------------------------
-- İstek bağlamı. API her transaction başında set_config ile doldurur.
-- ---------------------------------------------------------------------------
CREATE FUNCTION erp.baglam_ag_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.ag_id', true), '')::uuid
$$;

CREATE FUNCTION erp.baglam_kullanici_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.kullanici_id', true), '')::uuid
$$;

CREATE FUNCTION erp.baglam_firma_idler() RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    string_to_array(nullif(current_setting('app.firma_idler', true), ''), ',')::uuid[],
    '{}'::uuid[])
$$;

CREATE FUNCTION erp.baglam_merkez_yetkili() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.merkez_yetkili', true), '') = '1'
$$;

-- Giriş için: RLS'i aşarak e-postaya göre kullanıcıyı bulur.
CREATE FUNCTION erp.giris_bilgisi(p_eposta text)
RETURNS TABLE (id uuid, ag_id uuid, ad_soyad text, parola_ozeti text, aktif boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = erp, pg_temp AS $$
  SELECT id, ag_id, ad_soyad, parola_ozeti, aktif
  FROM erp.kullanici WHERE lower(eposta) = lower(p_eposta)
$$;

-- Kullanıcının yetkili olduğu firmalar ve izinleri. Merkezde yetkisi olan
-- kullanıcı, ağdaki tüm firmaları görür.
CREATE FUNCTION erp.yetki_baglami(p_kullanici_id uuid)
RETURNS TABLE (firma_id uuid, sube_id uuid, izinler text[], merkez boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = erp, pg_temp AS $$
  WITH dogrudan AS (
    SELECT y.firma_id, y.sube_id, r.izinler, f.tur = 'merkez' AS merkez, f.ag_id
    FROM erp.kullanici_yetki y
    JOIN erp.kullanici k ON k.id = y.kullanici_id AND k.aktif
    JOIN erp.rol r ON r.id = y.rol_id
    JOIN erp.firma f ON f.id = y.firma_id AND f.aktif
    WHERE y.kullanici_id = p_kullanici_id
  )
  SELECT firma_id, sube_id, izinler, merkez FROM dogrudan
  UNION ALL
  -- Merkez yetkisi ağdaki diğer firmalara aynı izinlerle yayılır.
  SELECT f.id, NULL, d.izinler, false
  FROM dogrudan d
  JOIN erp.firma f ON f.ag_id = d.ag_id AND f.tur <> 'merkez' AND f.aktif
  WHERE d.merkez AND d.sube_id IS NULL
$$;

REVOKE ALL ON FUNCTION erp.giris_bilgisi(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION erp.yetki_baglami(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION erp.giris_bilgisi(text), erp.yetki_baglami(uuid) TO erp_app;
GRANT EXECUTE ON FUNCTION erp.baglam_ag_id(), erp.baglam_kullanici_id(),
  erp.baglam_firma_idler(), erp.baglam_merkez_yetkili() TO erp_app;

-- ---------------------------------------------------------------------------
-- Yetkiler ve RLS politikaları
-- ---------------------------------------------------------------------------
GRANT SELECT ON erp.ag TO erp_app;
GRANT SELECT, INSERT, UPDATE ON erp.firma, erp.sube TO erp_app;
GRANT SELECT ON erp.kullanici, erp.rol, erp.kullanici_yetki TO erp_app;
GRANT SELECT, INSERT ON erp.denetim_kaydi TO erp_app;
GRANT SELECT, INSERT, UPDATE ON erp.outbox TO erp_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA erp TO erp_app;

ALTER TABLE erp.ag              ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.firma           ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.sube            ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.kullanici       ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.rol             ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.kullanici_yetki ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.denetim_kaydi   ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp.outbox          ENABLE ROW LEVEL SECURITY;

CREATE POLICY ag_oku ON erp.ag FOR SELECT USING (id = erp.baglam_ag_id());

CREATE POLICY firma_oku ON erp.firma FOR SELECT
  USING (ag_id = erp.baglam_ag_id()
         AND (id = ANY (erp.baglam_firma_idler()) OR erp.baglam_merkez_yetkili()));
CREATE POLICY firma_ekle ON erp.firma FOR INSERT
  WITH CHECK (ag_id = erp.baglam_ag_id() AND erp.baglam_merkez_yetkili() AND tur <> 'merkez');
CREATE POLICY firma_guncelle ON erp.firma FOR UPDATE
  USING (ag_id = erp.baglam_ag_id() AND id = ANY (erp.baglam_firma_idler()))
  WITH CHECK (ag_id = erp.baglam_ag_id() AND id = ANY (erp.baglam_firma_idler()));

CREATE POLICY sube_oku ON erp.sube FOR SELECT
  USING (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY sube_ekle ON erp.sube FOR INSERT
  WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));
CREATE POLICY sube_guncelle ON erp.sube FOR UPDATE
  USING (firma_id = ANY (erp.baglam_firma_idler()))
  WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()));

CREATE POLICY kullanici_oku ON erp.kullanici FOR SELECT USING (ag_id = erp.baglam_ag_id());
CREATE POLICY rol_oku ON erp.rol FOR SELECT USING (ag_id = erp.baglam_ag_id());
CREATE POLICY yetki_oku ON erp.kullanici_yetki FOR SELECT
  USING (kullanici_id = erp.baglam_kullanici_id() OR firma_id = ANY (erp.baglam_firma_idler()));

CREATE POLICY denetim_oku ON erp.denetim_kaydi FOR SELECT
  USING (ag_id = erp.baglam_ag_id()
         AND (firma_id = ANY (erp.baglam_firma_idler()) OR (firma_id IS NULL AND erp.baglam_merkez_yetkili())));
CREATE POLICY denetim_ekle ON erp.denetim_kaydi FOR INSERT
  WITH CHECK (ag_id = erp.baglam_ag_id() AND kullanici_id IS NOT DISTINCT FROM erp.baglam_kullanici_id());

CREATE POLICY outbox_oku ON erp.outbox FOR SELECT
  USING (ag_id = erp.baglam_ag_id()
         AND (firma_id = ANY (erp.baglam_firma_idler()) OR (firma_id IS NULL AND erp.baglam_merkez_yetkili())));
CREATE POLICY outbox_ekle ON erp.outbox FOR INSERT
  WITH CHECK (ag_id = erp.baglam_ag_id());
