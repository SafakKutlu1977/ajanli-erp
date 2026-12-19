-- İnsan kaynakları: personel kartları, İK tanımları, izinler, resmi tatiller, PDKS, bordro (hesaplanan ya da
-- başka programdan aktarılan), tahakkuk ve ödeme fişleri, eğitim ve sınavlar.
-- Hesap kuralları @erp/ortak ik.ts içinde.

CREATE TABLE erp.ik_tanim (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tur              text NOT NULL CHECK (tur IN ('departman', 'unvan', 'bolum', 'izin_turu', 'vardiya', 'odeme_anahtari', 'egitim_kategori', 'egitim_grubu', 'soru_kategori')),
  kod              text NOT NULL CHECK (length(kod) BETWEEN 1 AND 20),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 2 AND 150),
  ek               jsonb NOT NULL DEFAULT '{}',
  aktif            boolean NOT NULL DEFAULT true,
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, tur, kod)
);

CREATE TABLE erp.ik_ayar (
  firma_id           uuid PRIMARY KEY REFERENCES erp.firma(id),
  yillik_izin        jsonb NOT NULL,
  cumartesi_is_gunu  boolean NOT NULL DEFAULT true,
  genc_yasli_asgari  smallint NOT NULL DEFAULT 20,
  haftalik_saat      numeric(4,1) NOT NULL DEFAULT 45
);

CREATE TABLE erp.personel (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  sube_id          uuid REFERENCES erp.sube(id),
  kod              text NOT NULL CHECK (length(kod) BETWEEN 1 AND 20),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 1 AND 60),
  soyad            text NOT NULL CHECK (length(soyad) BETWEEN 1 AND 60),
  tckn             text CHECK (tckn ~ '^[1-9][0-9]{10}$'),
  cinsiyet         text CHECK (cinsiyet IN ('E', 'K')),
  dogum_tarihi     date,
  medeni_durum     text CHECK (medeni_durum IN ('bekar', 'evli')),
  cocuk_sayisi     smallint NOT NULL DEFAULT 0 CHECK (cocuk_sayisi BETWEEN 0 AND 20),
  telefon          text CHECK (length(telefon) <= 40),
  eposta           text CHECK (length(eposta) <= 254),
  adres            text CHECK (length(adres) <= 500),
  iban             text CHECK (iban ~ '^TR[0-9]{24}$'),
  departman_id     uuid REFERENCES erp.ik_tanim(id),
  unvan_id         uuid REFERENCES erp.ik_tanim(id),
  bolum_id         uuid REFERENCES erp.ik_tanim(id),
  vardiya_id       uuid REFERENCES erp.ik_tanim(id),
  yonetici_id      uuid REFERENCES erp.personel(id),
  ise_giris        date NOT NULL,
  cikis_tarihi     date,
  cikis_nedeni     text CHECK (cikis_nedeni ~ '^[0-9]{2}$'),
  ucret_tipi       text NOT NULL DEFAULT 'brut' CHECK (ucret_tipi IN ('brut', 'net')),
  ucret            numeric(14,2) NOT NULL DEFAULT 0 CHECK (ucret >= 0),
  sgk_durumu       text NOT NULL DEFAULT 'normal' CHECK (sgk_durumu IN ('normal', 'emekli', 'cirak')),
  engellilik       smallint NOT NULL DEFAULT 0 CHECK (engellilik BETWEEN 0 AND 3),
  tesvik           boolean NOT NULL DEFAULT false,
  izin_devir       numeric(5,1) NOT NULL DEFAULT 0,
  ek_odemeler      jsonb NOT NULL DEFAULT '[]',
  notlar           text CHECK (length(notlar) <= 2000),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, kod),
  UNIQUE (firma_id, tckn),
  CHECK (cikis_tarihi IS NULL OR cikis_tarihi >= ise_giris),
  CHECK (yonetici_id IS NULL OR yonetici_id <> id)
);

CREATE TABLE erp.ik_izin (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  personel_id      uuid NOT NULL REFERENCES erp.personel(id) ON DELETE CASCADE,
  izin_turu_id     uuid NOT NULL REFERENCES erp.ik_tanim(id),
  baslangic        date NOT NULL,
  bitis            date NOT NULL CHECK (bitis >= baslangic),
  gun              numeric(5,1) NOT NULL CHECK (gun >= 0),
  durum            text NOT NULL DEFAULT 'onaylandi' CHECK (durum IN ('talep', 'onaylandi', 'reddedildi')),
  aciklama         text CHECK (length(aciklama) <= 500),
  olusturma_zamani timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON erp.ik_izin (firma_id, baslangic);

CREATE TABLE erp.ik_resmi_tatil (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  tarih            date NOT NULL,
  ad               text NOT NULL CHECK (length(ad) BETWEEN 2 AND 150),
  yarim            boolean NOT NULL DEFAULT false,
  UNIQUE (firma_id, tarih)
);

CREATE TABLE erp.ik_pdks (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  personel_id      uuid NOT NULL REFERENCES erp.personel(id) ON DELETE CASCADE,
  tarih            date NOT NULL,
  giris            text NOT NULL CHECK (giris ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  cikis            text NOT NULL CHECK (cikis ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  vardiya_id       uuid REFERENCES erp.ik_tanim(id),
  kaynak           text NOT NULL DEFAULT 'elle' CHECK (kaynak IN ('elle', 'cihaz', 'aktarim')),
  aciklama         text CHECK (length(aciklama) <= 250),
  UNIQUE (personel_id, tarih)
);
CREATE INDEX ON erp.ik_pdks (firma_id, tarih);

CREATE TABLE erp.ik_bordro (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  donem            text NOT NULL CHECK (donem ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  durum            text NOT NULL DEFAULT 'taslak' CHECK (durum IN ('taslak', 'tahakkuk', 'odendi')),
  kaynak           text NOT NULL DEFAULT 'hesap' CHECK (kaynak IN ('hesap', 'aktarim')),
  kaynak_program   text CHECK (length(kaynak_program) <= 100),
  aciklama         text CHECK (length(aciklama) <= 500),
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, donem)
);

CREATE TABLE erp.ik_bordro_satir (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bordro_id        uuid NOT NULL REFERENCES erp.ik_bordro(id) ON DELETE CASCADE,
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  personel_id      uuid NOT NULL REFERENCES erp.personel(id),
  -- Hesaba giren değerler (gün, fazla mesai, ek ödeme ve kesintiler); elle değiştirildiyse yeniden hesapta korunur.
  girdi            jsonb NOT NULL,
  elle             boolean NOT NULL DEFAULT false,
  sonuc            jsonb NOT NULL,
  UNIQUE (bordro_id, personel_id)
);

CREATE TABLE erp.ik_fis (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  bordro_id        uuid NOT NULL REFERENCES erp.ik_bordro(id),
  tur              text NOT NULL CHECK (tur IN ('tahakkuk', 'odeme')),
  sira             integer NOT NULL,
  no               text NOT NULL,
  tarih            date NOT NULL,
  tutar            numeric(18,2) NOT NULL,
  odeme_hesabi     text CHECK (odeme_hesabi IN ('banka', 'kasa')),
  aciklama         text CHECK (length(aciklama) <= 500),
  olusturan        uuid REFERENCES erp.kullanici(id),
  olusturma_zamani timestamptz NOT NULL DEFAULT now(),
  UNIQUE (firma_id, no),
  UNIQUE (bordro_id, tur)
);

CREATE TABLE erp.ik_egitim (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firma_id         uuid NOT NULL REFERENCES erp.firma(id),
  ad               text NOT NULL CHECK (length(ad) BETWEEN 2 AND 200),
  kategori_id      uuid REFERENCES erp.ik_tanim(id),
  grup_id          uuid REFERENCES erp.ik_tanim(id),
  baslangic        date NOT NULL,
  bitis            date NOT NULL CHECK (bitis >= baslangic),
  sure_saat        numeric(6,1) NOT NULL DEFAULT 0 CHECK (sure_saat >= 0),
  egitmen          text CHECK (length(egitmen) <= 150),
  yer              text CHECK (length(yer) <= 150),
  aciklama         text CHECK (length(aciklama) <= 1000),
  sinav_tarihi     date,
  gecme_notu       numeric(5,1) CHECK (gecme_notu BETWEEN 0 AND 100),
  soru_kategori_id uuid REFERENCES erp.ik_tanim(id),
  katilimcilar     jsonb NOT NULL DEFAULT '[]',
  olusturma_zamani timestamptz NOT NULL DEFAULT now()
);

-- İK fişleri muhasebeye "ik" kaynağıyla işlenir.
ALTER TABLE erp.muhasebe_fis DROP CONSTRAINT muhasebe_fis_kaynak_tur_check;
ALTER TABLE erp.muhasebe_fis ADD CONSTRAINT muhasebe_fis_kaynak_tur_check CHECK (kaynak_tur IN ('fatura', 'finans', 'stok', 'cari', 'ik'));

GRANT SELECT, INSERT, UPDATE, DELETE ON erp.ik_tanim, erp.ik_ayar, erp.personel, erp.ik_izin, erp.ik_resmi_tatil, erp.ik_pdks,
  erp.ik_bordro, erp.ik_bordro_satir, erp.ik_fis, erp.ik_egitim TO erp_app;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ik_tanim', 'ik_ayar', 'personel', 'ik_izin', 'ik_resmi_tatil', 'ik_pdks', 'ik_bordro', 'ik_bordro_satir', 'ik_fis', 'ik_egitim'] LOOP
    EXECUTE format('ALTER TABLE erp.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON erp.%I FOR ALL USING (firma_id = ANY (erp.baglam_firma_idler())) WITH CHECK (firma_id = ANY (erp.baglam_firma_idler()))', t || '_tum', t);
  END LOOP;
END $$;

-- Franchise sahibi kendi personelini ve bordrosunu yönetir.
UPDATE erp.rol SET izinler = izinler || ARRAY['ik.oku', 'ik.yaz']
WHERE kod = 'franchise_sahibi' AND NOT izinler @> ARRAY['ik.oku'];
