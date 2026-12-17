-- Teklif (ve ileride diğer belgeler) için firma kimliği: logo, iletişim, vurgu rengi, standart koşullar.
-- Logo PNG/JPEG/WEBP data URL olarak tutulur (en fazla ~300 KB); SVG kabul edilmez.
ALTER TABLE erp.firma
  ADD COLUMN logo text CHECK (logo IS NULL OR (length(logo) <= 420000 AND logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$')),
  ADD COLUMN telefon text CHECK (length(telefon) <= 40),
  ADD COLUMN eposta text CHECK (length(eposta) <= 254),
  ADD COLUMN web text CHECK (length(web) <= 200),
  ADD COLUMN belge_rengi text CHECK (belge_rengi ~ '^#[0-9a-fA-F]{6}$'),
  ADD COLUMN teklif_kosullari text CHECK (length(teklif_kosullari) <= 2000),
  ADD COLUMN iban text CHECK (length(iban) <= 40);
