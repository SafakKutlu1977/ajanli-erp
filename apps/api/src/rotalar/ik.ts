/**
 * İnsan kaynakları: İK tanımları, personel kartları, izinler, resmi tatiller, PDKS, bordro (hesaplama, elle düzeltme,
 * başka programdan aktarma), tahakkuk ve ödeme fişleri (muhasebeye "ik" kaynağıyla işlenir), eğitim ve sınavlar.
 * Hesap kuralları @erp/ortak ik.ts içinde.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import {
  IK_TANIM_TURLERI, VARSAYILAN_IK_AYARI, VARSAYILAN_IK_TANIMLARI, aktarimdanBordro, bordroAktarimSatiriDogrula, bordroSatirGirdisi,
  bordroSatirGirdisiHatasi, bordroToplami, donemBasi, donemGecerliMi, donemSonu, ikAyariHatasi, ikFisNo, ikTanimEkiniDogrula, izinDurumu,
  izinGunuSay, pdksHesapla, personelBordrosu, personelHatasi, resmiTatiller, ucretsizIzinGunu,
  type BordroSatirGirdisi, type BordroSonucu, type IkAyari, type IkFisTuru, type IkTanimTuru, type PersonelBordroBilgisi, type ResmiTatil, type VardiyaEk,
} from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { degisiklikKaydet } from '../kayit.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { kaynakFisiniSil, otomatikMuhasebe } from './muhasebe.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const ist = <T extends z.ZodTypeAny>(t: T) => z.preprocess(bos, t.nullish());
const tarih = z.string().date();
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const TANIM_TURLERI = IK_TANIM_TURLERI.map((t) => t.tur) as [IkTanimTuru, ...IkTanimTuru[]];
const yuvarla = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ------------------------------------------------------------------ Yükleyiciler

/** Firmanın ilk İK kullanımında varsayılan tanımları ekler. */
async function tanimlariKur(tx: TxSql, firmaId: string) {
  const [var_] = await tx`SELECT 1 FROM erp.ik_tanim WHERE firma_id = ${firmaId} LIMIT 1`;
  if (var_) return;
  await tx`INSERT INTO erp.ik_tanim ${tx(VARSAYILAN_IK_TANIMLARI.map((t) => ({ firma_id: firmaId, tur: t.tur, kod: t.kod, ad: t.ad, ek: tx.json((t.ek ?? {}) as never) })))}
    ON CONFLICT DO NOTHING`;
}

async function ayarOku(tx: TxSql, firmaId: string): Promise<IkAyari> {
  const [a] = await tx`SELECT yillik_izin AS "yillikIzin", cumartesi_is_gunu AS "cumartesiIsGunu", genc_yasli_asgari AS "gencYasliAsgari",
    haftalik_saat::float8 AS "haftalikSaat" FROM erp.ik_ayar WHERE firma_id = ${firmaId}`;
  return a ? (a as unknown as IkAyari) : structuredClone(VARSAYILAN_IK_AYARI);
}

async function tatilleriOku(tx: TxSql, firmaId: string, bas: string, bit: string): Promise<ResmiTatil[]> {
  const r = await tx`SELECT tarih::text, ad, yarim FROM erp.ik_resmi_tatil WHERE firma_id = ${firmaId} AND tarih BETWEEN ${bas} AND ${bit}`;
  const yillar = new Set(r.map((t) => t.tarih.slice(0, 4)));
  const ek: ResmiTatil[] = [];
  // Firmanın kendi listesi olmayan yıllarda yasal tatiller kullanılır.
  for (let y = Number(bas.slice(0, 4)); y <= Number(bit.slice(0, 4)); y++) if (!yillar.has(String(y))) ek.push(...resmiTatiller(y));
  return [...(r as unknown as ResmiTatil[]), ...ek];
}

const PERSONEL = (tx: TxSql) => tx`
  SELECT p.id, p.kod, p.ad, p.soyad, p.ad || ' ' || p.soyad AS "adSoyad", p.tckn, p.cinsiyet, p.dogum_tarihi::text AS "dogumTarihi",
    p.medeni_durum AS "medeniDurum", p.cocuk_sayisi AS "cocukSayisi", p.telefon, p.eposta, p.adres, p.iban,
    p.sube_id AS "subeId", s.ad AS sube, p.departman_id AS "departmanId", d.ad AS departman, p.unvan_id AS "unvanId", u.ad AS unvan,
    p.bolum_id AS "bolumId", b.ad AS bolum, p.vardiya_id AS "vardiyaId", v.ad AS vardiya, p.yonetici_id AS "yoneticiId",
    y.ad || ' ' || y.soyad AS yonetici, p.ise_giris::text AS "iseGiris", p.cikis_tarihi::text AS "cikisTarihi", p.cikis_nedeni AS "cikisNedeni",
    p.ucret_tipi AS "ucretTipi", p.ucret::float8 AS ucret, p.sgk_durumu AS "sgkDurumu", p.engellilik, p.tesvik, p.izin_devir::float8 AS "izinDevir",
    p.ek_odemeler AS "ekOdemeler", p.notlar, (p.cikis_tarihi IS NULL OR p.cikis_tarihi >= ${bugunIst()}) AS aktif
  FROM erp.personel p
  LEFT JOIN erp.sube s ON s.id = p.sube_id LEFT JOIN erp.ik_tanim d ON d.id = p.departman_id LEFT JOIN erp.ik_tanim u ON u.id = p.unvan_id
  LEFT JOIN erp.ik_tanim b ON b.id = p.bolum_id LEFT JOIN erp.ik_tanim v ON v.id = p.vardiya_id LEFT JOIN erp.personel y ON y.id = p.yonetici_id`;

async function personelOku(tx: TxSql, firmaId: string, id: string) {
  const [p] = await tx`${PERSONEL(tx)} WHERE p.firma_id = ${firmaId} AND p.id = ${id}`;
  if (!p) throw bulunamadi('Personel');
  return p;
}

const IZIN = (tx: TxSql) => tx`
  SELECT i.id, i.personel_id AS "personelId", p.kod AS "personelKod", p.ad || ' ' || p.soyad AS "adSoyad", d.ad AS departman,
    i.izin_turu_id AS "izinTuruId", t.ad AS "izinTuru", coalesce((t.ek->>'ucretli')::boolean, true) AS ucretli,
    coalesce((t.ek->>'yillik')::boolean, false) AS yillik, i.baslangic::text, i.bitis::text, i.gun::float8 AS gun, i.durum, i.aciklama
  FROM erp.ik_izin i JOIN erp.personel p ON p.id = i.personel_id JOIN erp.ik_tanim t ON t.id = i.izin_turu_id
  LEFT JOIN erp.ik_tanim d ON d.id = p.departman_id`;

async function tanimDogrula(tx: TxSql, firmaId: string, id: string | null | undefined, tur: IkTanimTuru, ne: string) {
  if (!id) return;
  const [t] = await tx`SELECT 1 FROM erp.ik_tanim WHERE id = ${id} AND firma_id = ${firmaId} AND tur = ${tur}`;
  if (!t) throw new IsHatasi(400, 'gecersiz_girdi', `${ne} bulunamadı.`);
}

// ------------------------------------------------------------------ Bordro

interface BordroKaydi { id: string; donem: string; durum: 'taslak' | 'tahakkuk' | 'odendi'; kaynak: 'hesap' | 'aktarim' }

const FIS = (tx: TxSql) => tx`
  SELECT f.id, f.bordro_id AS "bordroId", b.donem, f.tur, f.no, f.tarih::text, f.tutar::float8 AS tutar, f.odeme_hesabi AS "odemeHesabi", f.aciklama,
    m.id AS "muhasebeFisId", m.no AS "muhasebeFisNo"
  FROM erp.ik_fis f JOIN erp.ik_bordro b ON b.id = f.bordro_id
  LEFT JOIN erp.muhasebe_fis m ON m.firma_id = f.firma_id AND m.kaynak_tur = 'ik' AND m.kaynak_id = f.id`;

async function bordroOzetleri(tx: TxSql, firmaId: string, filtre: { yil?: number; id?: string }) {
  const r = await tx`
    SELECT b.id, b.donem, b.durum, b.kaynak, b.kaynak_program AS "kaynakProgram", b.aciklama, count(s.id)::int AS kisi,
      coalesce(sum((s.sonuc->>'brut')::numeric), 0)::float8 AS brut, coalesce(sum((s.sonuc->>'net')::numeric), 0)::float8 AS net,
      coalesce(sum((s.sonuc->>'odenecek')::numeric), 0)::float8 AS odenecek, coalesce(sum((s.sonuc->>'maliyet')::numeric), 0)::float8 AS maliyet
    FROM erp.ik_bordro b LEFT JOIN erp.ik_bordro_satir s ON s.bordro_id = b.id
    WHERE b.firma_id = ${firmaId} ${filtre.yil ? tx`AND b.donem LIKE ${`${filtre.yil}-%`}` : tx``} ${filtre.id ? tx`AND b.id = ${filtre.id}` : tx``}
    GROUP BY b.id ORDER BY b.donem DESC`;
  const fisler = r.length ? await tx`${FIS(tx)} WHERE f.firma_id = ${firmaId} AND f.bordro_id IN ${tx(r.map((b) => b.id))}` : [];
  return r.map((b) => ({ ...b, tahakkukFisi: fisler.find((f) => f.bordroId === b.id && f.tur === 'tahakkuk') ?? null,
    odemeFisi: fisler.find((f) => f.bordroId === b.id && f.tur === 'odeme') ?? null }));
}

async function bordroDetay(tx: TxSql, firmaId: string, id: string) {
  const [o] = await bordroOzetleri(tx, firmaId, { id });
  if (!o) throw bulunamadi('Bordro');
  const satirlar = await tx`
    SELECT s.id, s.personel_id AS "personelId", p.kod AS "personelKod", p.ad || ' ' || p.soyad AS "adSoyad", p.tckn, d.ad AS departman,
      s.girdi, s.elle, s.sonuc
    FROM erp.ik_bordro_satir s JOIN erp.personel p ON p.id = s.personel_id LEFT JOIN erp.ik_tanim d ON d.id = p.departman_id
    WHERE s.bordro_id = ${id} ORDER BY p.ad, p.soyad`;
  return { ...o, satirlar, toplam: bordroToplami(satirlar.map((s) => s.sonuc as BordroSonucu)) };
}

async function bordroKilitle(tx: TxSql, firmaId: string, id: string): Promise<BordroKaydi> {
  const [b] = await tx`SELECT id, donem, durum, kaynak FROM erp.ik_bordro WHERE id = ${id} AND firma_id = ${firmaId} FOR UPDATE`;
  if (!b) throw bulunamadi('Bordro');
  return b as unknown as BordroKaydi;
}

/** Yılın önceki dönemlerinden devreden gelir vergisi matrahı, personel başına. */
async function kumulatifMatrahlar(tx: TxSql, firmaId: string, donem: string) {
  const r = await tx`SELECT s.personel_id AS id, sum((s.sonuc->>'gvMatrahi')::numeric)::float8 AS m
    FROM erp.ik_bordro_satir s JOIN erp.ik_bordro b ON b.id = s.bordro_id
    WHERE b.firma_id = ${firmaId} AND b.donem LIKE ${`${donem.slice(0, 4)}-%`} AND b.donem < ${donem} GROUP BY s.personel_id`;
  return new Map(r.map((x) => [x.id as string, x.m as number]));
}

const BORDRO_PERSONEL = (tx: TxSql) => tx`SELECT p.id, p.ise_giris::text AS "iseGiris", p.cikis_tarihi::text AS "cikisTarihi", p.ucret_tipi AS "ucretTipi",
  p.ucret::float8 AS ucret, p.sgk_durumu AS "sgkDurumu", p.engellilik, p.tesvik, p.ek_odemeler AS "ekOdemeler", p.vardiya_id AS "vardiyaId" FROM erp.personel p`;

/** Taslak bordroyu personel kartları, izinler ve PDKS'den kurar; elle düzeltilmiş satırların girdisi korunur (tumunu ile sıfırlanır). */
async function bordroKur(tx: TxSql, yetki: Yetki, firmaId: string, donem: string, tumunu: boolean) {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`ikbordro:${firmaId}:${donem}`}))`;
  let [b] = await tx`SELECT id, durum, kaynak FROM erp.ik_bordro WHERE firma_id = ${firmaId} AND donem = ${donem} FOR UPDATE`;
  if (b && b.durum !== 'taslak') throw new IsHatasi(409, 'bordro_kesin', 'Bu dönemin bordrosu tahakkuk etmiş; önce tahakkuku geri alın.');
  if (b && b.kaynak === 'aktarim') throw new IsHatasi(409, 'bordro_aktarim', 'Bu dönemin bordrosu başka programdan aktarıldı; yeniden hesaplamak için önce silin.');
  if (!b) [b] = await tx`INSERT INTO erp.ik_bordro (firma_id, donem, olusturan) VALUES (${firmaId}, ${donem}, ${yetki.kullaniciId}) RETURNING id`;
  const bas = donemBasi(donem), son = donemSonu(donem);
  const personeller = await tx`${BORDRO_PERSONEL(tx)} WHERE p.firma_id = ${firmaId} AND p.ise_giris <= ${son} AND (p.cikis_tarihi IS NULL OR p.cikis_tarihi >= ${bas})`;
  const izinler = await tx`SELECT i.personel_id AS "personelId", i.baslangic::text, i.bitis::text, i.durum, coalesce((t.ek->>'ucretli')::boolean, true) AS ucretli
    FROM erp.ik_izin i JOIN erp.ik_tanim t ON t.id = i.izin_turu_id WHERE i.firma_id = ${firmaId} AND i.baslangic <= ${son} AND i.bitis >= ${bas}`;
  const vardiyalar = new Map((await tx`SELECT id, ek FROM erp.ik_tanim WHERE firma_id = ${firmaId} AND tur = 'vardiya'`).map((v) => [v.id as string, v.ek as VardiyaEk]));
  const pdks = await tx`SELECT personel_id AS "personelId", giris, cikis, vardiya_id AS "vardiyaId" FROM erp.ik_pdks WHERE firma_id = ${firmaId} AND tarih BETWEEN ${bas} AND ${son}`;
  const anahtarlar = (await tx`SELECT id, ad, ek FROM erp.ik_tanim WHERE firma_id = ${firmaId} AND tur = 'odeme_anahtari'`) as unknown as { id: string; ad: string; ek: never }[];
  const kumulatif = await kumulatifMatrahlar(tx, firmaId, donem);
  const mevcut = new Map((await tx`SELECT personel_id AS "personelId", girdi, elle FROM erp.ik_bordro_satir WHERE bordro_id = ${b.id}`).map((s) => [s.personelId as string, s]));
  const satirlar = personeller.map((p) => {
    const m = mevcut.get(p.id);
    let girdi: BordroSatirGirdisi;
    const elle = !tumunu && !!m?.elle;
    if (elle) girdi = m!.girdi as BordroSatirGirdisi;
    else {
      const fm = pdks.filter((x) => x.personelId === p.id).reduce((t, x) => {
        const v = vardiyalar.get(x.vardiyaId ?? p.vardiyaId);
        return t + pdksHesapla(x.giris, x.cikis, v).fazlaMesai;
      }, 0);
      girdi = bordroSatirGirdisi(p as unknown as PersonelBordroBilgisi, donem, ucretsizIzinGunu(donem, izinler.filter((i) => i.personelId === p.id) as never), fm, anahtarlar);
    }
    const sonuc = personelBordrosu(p as unknown as PersonelBordroBilgisi, donem, girdi, kumulatif.get(p.id) ?? 0);
    return { bordro_id: b.id, firma_id: firmaId, personel_id: p.id, girdi: tx.json(girdi as never), elle, sonuc: tx.json(sonuc as never) };
  });
  await tx`DELETE FROM erp.ik_bordro_satir WHERE bordro_id = ${b.id}`;
  if (satirlar.length) await tx`INSERT INTO erp.ik_bordro_satir ${tx(satirlar)}`;
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'ik_bordro', kayitId: b.id, sonraki: { donem, kisi: satirlar.length } });
  return b.id as string;
}

async function fisOlustur(tx: TxSql, yetki: Yetki, firmaId: string, b: BordroKaydi, tur: IkFisTuru, tarihi: string, odemeHesabi: 'banka' | 'kasa' | null) {
  const yil = Number(tarihi.slice(0, 4));
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`ikfis:${firmaId}:${tur}:${yil}`}))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.ik_fis WHERE firma_id = ${firmaId} AND tur = ${tur} AND extract(year FROM tarih) = ${yil}`;
  const [t] = await tx`SELECT coalesce(sum((sonuc->>${tur === 'tahakkuk' ? 'maliyet' : 'odenecek'})::numeric), 0)::float8 AS tutar FROM erp.ik_bordro_satir WHERE bordro_id = ${b.id}`;
  const no = ikFisNo(tur, yil, sira);
  const [f] = await tx`INSERT INTO erp.ik_fis (firma_id, bordro_id, tur, sira, no, tarih, tutar, odeme_hesabi, olusturan)
    VALUES (${firmaId}, ${b.id}, ${tur}, ${sira}, ${no}, ${tarihi}, ${yuvarla(t.tutar)}, ${odemeHesabi}, ${yetki.kullaniciId}) RETURNING id`;
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'ik_fis', kayitId: f.id, sonraki: { no, tur, donem: b.donem, tutar: t.tutar },
    olay: tur === 'tahakkuk' ? 'BordroTahakkukEtti' : 'BordroOdendi' });
  await otomatikMuhasebe(tx, yetki, firmaId, 'ik', f.id);
}

async function fisSil(tx: TxSql, firmaId: string, bordroId: string, tur: IkFisTuru) {
  const [f] = await tx`SELECT id FROM erp.ik_fis WHERE bordro_id = ${bordroId} AND tur = ${tur}`;
  if (!f) return;
  await kaynakFisiniSil(tx, firmaId, 'ik', f.id);
  await tx`DELETE FROM erp.ik_fis WHERE id = ${f.id}`;
}

// ------------------------------------------------------------------ Girdiler

const tanimGirdisi = z.object({
  tur: z.enum(TANIM_TURLERI), kod: z.string().trim().min(1).max(20), ad: z.string().trim().min(2).max(150),
  ek: z.record(z.unknown()).optional(), aktif: z.boolean().default(true),
});
const personelGirdisi = z.object({
  kod: z.string().trim().min(1).max(20), ad: z.string().trim().min(1).max(60), soyad: z.string().trim().min(1).max(60),
  tckn: ist(z.string().trim()), cinsiyet: ist(z.enum(['E', 'K'])), dogumTarihi: ist(tarih), medeniDurum: ist(z.enum(['bekar', 'evli'])),
  cocukSayisi: z.number().int().min(0).max(20).default(0), telefon: ist(z.string().trim().max(40)), eposta: ist(z.string().trim().email('E-posta geçersiz').max(254)),
  adres: ist(z.string().trim().max(500)), iban: ist(z.string().transform((s) => s.replace(/\s+/g, '').toUpperCase())),
  subeId: ist(z.string().uuid()), departmanId: ist(z.string().uuid()), unvanId: ist(z.string().uuid()), bolumId: ist(z.string().uuid()),
  vardiyaId: ist(z.string().uuid()), yoneticiId: ist(z.string().uuid()),
  iseGiris: tarih, cikisTarihi: ist(tarih), cikisNedeni: ist(z.string().regex(/^\d{2}$/)),
  ucretTipi: z.enum(['brut', 'net']), ucret: z.number().min(0).max(10_000_000), sgkDurumu: z.enum(['normal', 'emekli', 'cirak']),
  engellilik: z.number().int().min(0).max(3).default(0), tesvik: z.boolean().default(false), izinDevir: z.number().min(-60).max(365).default(0),
  ekOdemeler: z.array(z.object({ anahtarId: z.string().uuid(), tutar: z.number().min(0).max(10_000_000) })).max(30).default([]),
  notlar: ist(z.string().trim().max(2000)),
});
const izinGirdisi = z.object({
  personelId: z.string().uuid(), izinTuruId: z.string().uuid(), baslangic: tarih, bitis: tarih,
  durum: z.enum(['talep', 'onaylandi', 'reddedildi']).default('onaylandi'), aciklama: ist(z.string().trim().max(500)),
});
const saat = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Saat SS:DD biçiminde olmalı');
const pdksGirdisi = z.object({ personelId: z.string().uuid(), tarih, giris: saat, cikis: saat, vardiyaId: ist(z.string().uuid()), aciklama: ist(z.string().trim().max(250)) });
const kalem = z.object({ ad: z.string().trim().min(1).max(80), tutar: z.number().min(0).max(10_000_000), sgk: z.boolean().optional(), gv: z.boolean().optional(),
  dv: z.boolean().optional(), anahtarId: ist(z.string().uuid()) });
const satirGirdisi = z.object({ gun: z.number().min(0).max(30), fazlaMesaiSaat: z.number().min(0).max(270),
  ekOdemeler: z.array(kalem).max(30).default([]), kesintiler: z.array(kalem).max(30).default([]) });
const egitimGirdisi = z.object({
  ad: z.string().trim().min(2).max(200), kategoriId: ist(z.string().uuid()), grupId: ist(z.string().uuid()), baslangic: tarih, bitis: tarih,
  sureSaat: z.number().min(0).max(10000).default(0), egitmen: ist(z.string().trim().max(150)), yer: ist(z.string().trim().max(150)),
  aciklama: ist(z.string().trim().max(1000)), sinavTarihi: ist(tarih), gecmeNotu: z.number().min(0).max(100).nullish(), soruKategoriId: ist(z.string().uuid()),
  katilimcilar: z.array(z.object({ personelId: z.string().uuid(), durum: z.enum(['kayitli', 'katildi', 'katilmadi']).default('kayitli'),
    puan: z.number().min(0).max(100).nullish() })).max(1000).default([]),
});

// ------------------------------------------------------------------ Rotalar

export async function ikRotalari(app: FastifyInstance): Promise<void> {
  const f = (s: string) => `/firmalar/:firmaId/ik${s}`;
  const oku = (istek: { params: unknown; yetki?: Yetki }) => { const { firmaId } = firmaParam.parse(istek.params); firmaIzniGerekli(istek.yetki, firmaId, 'ik.oku'); return firmaId; };
  const yaz = (istek: { params: unknown; yetki?: Yetki }) => { const { firmaId } = firmaParam.parse(istek.params); return { firmaId, yetki: firmaIzniGerekli(istek.yetki, firmaId, 'ik.yaz') }; };

  // ---------------------------------------------------------- Tanımlar ve ayar
  app.get(f('/tanimlar'), async (istek) => {
    const firmaId = oku(istek);
    const q = z.object({ tur: z.preprocess(bos, z.enum(TANIM_TURLERI).optional()) }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      await tanimlariKur(tx, firmaId);
      return tx`SELECT t.id, t.tur, t.kod, t.ad, t.ek, t.aktif,
          (SELECT count(*) FROM erp.personel p WHERE p.departman_id = t.id OR p.unvan_id = t.id OR p.bolum_id = t.id OR p.vardiya_id = t.id)::int
          + (SELECT count(*) FROM erp.ik_izin i WHERE i.izin_turu_id = t.id)::int
          + (SELECT count(*) FROM erp.ik_egitim e WHERE e.kategori_id = t.id OR e.grup_id = t.id OR e.soru_kategori_id = t.id)::int AS kullanim
        FROM erp.ik_tanim t WHERE t.firma_id = ${firmaId} ${q.tur ? tx`AND t.tur = ${q.tur}` : tx``} ORDER BY t.tur, t.aktif DESC, t.kod`;
    });
  });
  const tanimYaz = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = tanimGirdisi.parse(istek.body);
    const e = ikTanimEkiniDogrula(g.tur, g.ek as never);
    if (e.hata) throw new IsHatasi(400, 'gecersiz_girdi', e.hata);
    return app.baglamla(istek, async (tx) => {
      await tanimlariKur(tx, firmaId);
      if (id) {
        const [o] = await tx`SELECT tur FROM erp.ik_tanim WHERE id = ${id} AND firma_id = ${firmaId}`;
        if (!o) throw bulunamadi('Tanım');
        if (o.tur !== g.tur) throw new IsHatasi(400, 'gecersiz_girdi', 'Tanım türü değiştirilemez.');
      }
      const [k] = await tx`SELECT 1 FROM erp.ik_tanim WHERE firma_id = ${firmaId} AND tur = ${g.tur} AND kod = ${g.kod} ${id ? tx`AND id <> ${id}` : tx``}`;
      if (k) throw new IsHatasi(409, 'kod_kullaniliyor', `${g.kod} kodu kullanılıyor.`);
      const [x] = id
        ? await tx`UPDATE erp.ik_tanim SET kod = ${g.kod}, ad = ${g.ad}, ek = ${tx.json(e.ek as never)}, aktif = ${g.aktif} WHERE id = ${id} RETURNING id, tur, kod, ad, ek, aktif`
        : await tx`INSERT INTO erp.ik_tanim (firma_id, tur, kod, ad, ek, aktif) VALUES (${firmaId}, ${g.tur}, ${g.kod}, ${g.ad}, ${tx.json(e.ek as never)}, ${g.aktif})
            RETURNING id, tur, kod, ad, ek, aktif`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'ik_tanim', kayitId: x.id, sonraki: x });
      return { ...x, kullanim: 0 };
    });
  };
  app.post(f('/tanimlar'), async (istek, yanit) => yanit.status(201).send(await tanimYaz(istek)));
  app.put(f('/tanimlar/:id'), async (istek) => tanimYaz(istek, idParam.parse(istek.params).id));

  app.get(f('/ayar'), async (istek) => { const firmaId = oku(istek); return app.baglamla(istek, (tx) => ayarOku(tx, firmaId)); });
  app.put(f('/ayar'), async (istek) => {
    const { firmaId, yetki } = yaz(istek);
    const a = z.object({ yillikIzin: z.array(z.object({ kidemYili: z.number().int(), gun: z.number().int() })).min(1).max(20),
      cumartesiIsGunu: z.boolean(), gencYasliAsgari: z.number().int(), haftalikSaat: z.number() }).parse(istek.body);
    const h = ikAyariHatasi(a);
    if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
    a.yillikIzin.sort((x, y) => x.kidemYili - y.kidemYili);
    return app.baglamla(istek, async (tx) => {
      await tx`INSERT INTO erp.ik_ayar (firma_id, yillik_izin, cumartesi_is_gunu, genc_yasli_asgari, haftalik_saat)
        VALUES (${firmaId}, ${tx.json(a.yillikIzin as never)}, ${a.cumartesiIsGunu}, ${a.gencYasliAsgari}, ${a.haftalikSaat})
        ON CONFLICT (firma_id) DO UPDATE SET yillik_izin = excluded.yillik_izin, cumartesi_is_gunu = excluded.cumartesi_is_gunu,
          genc_yasli_asgari = excluded.genc_yasli_asgari, haftalik_saat = excluded.haftalik_saat`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'ik_ayar', kayitId: firmaId, sonraki: a });
      return ayarOku(tx, firmaId);
    });
  });

  // ---------------------------------------------------------- Personel
  app.get(f('/personel'), async (istek) => {
    const firmaId = oku(istek);
    return app.baglamla(istek, async (tx) => { await tanimlariKur(tx, firmaId); return tx`${PERSONEL(tx)} WHERE p.firma_id = ${firmaId} ORDER BY p.ad, p.soyad`; });
  });
  const personelYaz = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = personelGirdisi.parse(istek.body);
    const h = personelHatasi({ ...g, engellilik: g.engellilik as 0 });
    if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
    return app.baglamla(istek, async (tx) => {
      if (id) await personelOku(tx, firmaId, id);
      await tanimDogrula(tx, firmaId, g.departmanId, 'departman', 'Departman');
      await tanimDogrula(tx, firmaId, g.unvanId, 'unvan', 'Ünvan');
      await tanimDogrula(tx, firmaId, g.bolumId, 'bolum', 'Bölüm');
      await tanimDogrula(tx, firmaId, g.vardiyaId, 'vardiya', 'Vardiya');
      for (const e of g.ekOdemeler) await tanimDogrula(tx, firmaId, e.anahtarId, 'odeme_anahtari', 'Ödeme anahtarı');
      if (g.subeId) { const [s] = await tx`SELECT 1 FROM erp.sube WHERE id = ${g.subeId} AND firma_id = ${firmaId}`; if (!s) throw new IsHatasi(400, 'gecersiz_girdi', 'Şube bulunamadı.'); }
      if (g.yoneticiId) {
        // Yönetici zinciri kendine dönmemeli.
        let y: string | null = g.yoneticiId;
        for (let i = 0; y && i < 100; i++) {
          if (y === id) throw new IsHatasi(400, 'gecersiz_girdi', 'Personel kendi yöneticisinin yöneticisi olamaz.');
          const [r]: { yonetici_id: string | null }[] = await tx`SELECT yonetici_id FROM erp.personel WHERE id = ${y} AND firma_id = ${firmaId}`;
          if (!r) throw new IsHatasi(400, 'gecersiz_girdi', 'Yönetici bulunamadı.');
          y = r.yonetici_id;
        }
      }
      const [k] = await tx`SELECT kod, tckn FROM erp.personel WHERE firma_id = ${firmaId} AND (kod = ${g.kod} OR tckn = ${g.tckn ?? ''}) ${id ? tx`AND id <> ${id}` : tx``}`;
      if (k) throw new IsHatasi(409, 'kod_kullaniliyor', k.kod === g.kod ? `${g.kod} sicil numarası kullanılıyor.` : 'Bu TC kimlik numarasıyla kayıtlı personel var.');
      const v = {
        sube_id: g.subeId ?? null, kod: g.kod, ad: g.ad, soyad: g.soyad, tckn: g.tckn ?? null, cinsiyet: g.cinsiyet ?? null, dogum_tarihi: g.dogumTarihi ?? null,
        medeni_durum: g.medeniDurum ?? null, cocuk_sayisi: g.cocukSayisi, telefon: g.telefon ?? null, eposta: g.eposta ?? null, adres: g.adres ?? null,
        iban: g.iban ?? null, departman_id: g.departmanId ?? null, unvan_id: g.unvanId ?? null, bolum_id: g.bolumId ?? null, vardiya_id: g.vardiyaId ?? null,
        yonetici_id: g.yoneticiId ?? null, ise_giris: g.iseGiris, cikis_tarihi: g.cikisTarihi ?? null, cikis_nedeni: g.cikisTarihi ? g.cikisNedeni ?? null : null,
        ucret_tipi: g.ucretTipi, ucret: g.ucret, sgk_durumu: g.sgkDurumu, engellilik: g.engellilik, tesvik: g.tesvik, izin_devir: g.izinDevir,
        ek_odemeler: tx.json(g.ekOdemeler as never), notlar: g.notlar ?? null,
      };
      const [x] = id
        ? await tx`UPDATE erp.personel SET ${tx(v)} WHERE id = ${id} RETURNING id`
        : await tx`INSERT INTO erp.personel ${tx({ ...v, firma_id: firmaId })} RETURNING id`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'personel', kayitId: x.id,
        sonraki: { kod: g.kod, ad: g.ad, soyad: g.soyad }, olay: id ? undefined : 'PersonelEklendi' });
      return personelOku(tx, firmaId, x.id);
    });
  };
  app.post(f('/personel'), async (istek, yanit) => yanit.status(201).send(await personelYaz(istek)));
  app.put(f('/personel/:id'), async (istek) => personelYaz(istek, idParam.parse(istek.params).id));
  app.delete(f('/personel/:id'), async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const { id } = idParam.parse(istek.params);
    await app.baglamla(istek, async (tx) => {
      const p = await personelOku(tx, firmaId, id);
      const [b] = await tx`SELECT 1 FROM erp.ik_bordro_satir WHERE personel_id = ${id} LIMIT 1`;
      if (b) throw new IsHatasi(409, 'kullaniliyor', 'Bordrosu olan personel silinemez; çıkış tarihi girerek pasife alın.');
      await tx`UPDATE erp.personel SET yonetici_id = NULL WHERE yonetici_id = ${id}`;
      await tx`DELETE FROM erp.personel WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'personel', kayitId: id, onceki: { kod: p.kod, adSoyad: p.adSoyad } });
    });
    return yanit.status(204).send();
  });

  // ---------------------------------------------------------- İzinler ve tatiller
  app.get(f('/izinler'), async (istek) => {
    const firmaId = oku(istek);
    const q = z.object({ yil: z.coerce.number().int().optional(), personelId: z.preprocess(bos, z.string().uuid().optional()) }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`${IZIN(tx)} WHERE i.firma_id = ${firmaId}
      ${q.yil ? tx`AND i.bitis >= ${`${q.yil}-01-01`} AND i.baslangic <= ${`${q.yil}-12-31`}` : tx``} ${q.personelId ? tx`AND i.personel_id = ${q.personelId}` : tx``}
      ORDER BY i.baslangic DESC`);
  });
  const izinYaz = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = izinGirdisi.parse(istek.body);
    if (g.bitis < g.baslangic) throw new IsHatasi(400, 'gecersiz_girdi', 'Bitiş tarihi başlangıçtan önce olamaz.');
    return app.baglamla(istek, async (tx) => {
      if (id) { const [o] = await tx`SELECT 1 FROM erp.ik_izin WHERE id = ${id} AND firma_id = ${firmaId}`; if (!o) throw bulunamadi('İzin'); }
      const p = await personelOku(tx, firmaId, g.personelId);
      await tanimDogrula(tx, firmaId, g.izinTuruId, 'izin_turu', 'İzin türü');
      if (g.baslangic < p.iseGiris || (p.cikisTarihi && g.bitis > p.cikisTarihi)) throw new IsHatasi(400, 'gecersiz_girdi', 'İzin, personelin çalıştığı tarihler içinde olmalı.');
      const [c] = await tx`SELECT baslangic::text, bitis::text FROM erp.ik_izin WHERE personel_id = ${g.personelId} AND durum <> 'reddedildi'
        AND baslangic <= ${g.bitis} AND bitis >= ${g.baslangic} ${id ? tx`AND id <> ${id}` : tx``} LIMIT 1`;
      if (c && g.durum !== 'reddedildi') throw new IsHatasi(409, 'izin_cakisiyor', `Bu tarihlerde başka izin var (${c.baslangic} – ${c.bitis}).`);
      const ayar = await ayarOku(tx, firmaId);
      const gun = izinGunuSay(g.baslangic, g.bitis, await tatilleriOku(tx, firmaId, g.baslangic, g.bitis), ayar.cumartesiIsGunu);
      const v = { personel_id: g.personelId, izin_turu_id: g.izinTuruId, baslangic: g.baslangic, bitis: g.bitis, gun, durum: g.durum, aciklama: g.aciklama ?? null };
      const [x] = id ? await tx`UPDATE erp.ik_izin SET ${tx(v)} WHERE id = ${id} RETURNING id` : await tx`INSERT INTO erp.ik_izin ${tx({ ...v, firma_id: firmaId })} RETURNING id`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'ik_izin', kayitId: x.id, sonraki: { ...v } });
      const [r] = await tx`${IZIN(tx)} WHERE i.id = ${x.id}`;
      return r;
    });
  };
  app.post(f('/izinler'), async (istek, yanit) => yanit.status(201).send(await izinYaz(istek)));
  app.put(f('/izinler/:id'), async (istek) => izinYaz(istek, idParam.parse(istek.params).id));
  app.delete(f('/izinler/:id'), async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const { id } = idParam.parse(istek.params);
    await app.baglamla(istek, async (tx) => {
      const [x] = await tx`DELETE FROM erp.ik_izin WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`;
      if (!x) throw bulunamadi('İzin');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'ik_izin', kayitId: id });
    });
    return yanit.status(204).send();
  });
  app.get(f('/izin-durumlari'), async (istek) => {
    const firmaId = oku(istek);
    const q = z.object({ tarih: z.preprocess(bos, tarih.optional()) }).parse(istek.query);
    const t = q.tarih ?? bugunIst();
    return app.baglamla(istek, async (tx) => {
      const ayar = await ayarOku(tx, firmaId);
      const ps = await tx`SELECT p.id, p.kod, p.ad || ' ' || p.soyad AS "adSoyad", d.ad AS departman, p.ise_giris::text AS "iseGiris", p.dogum_tarihi::text AS dogum,
          p.cikis_tarihi::text AS cikis, p.izin_devir::float8 AS devir,
          coalesce((SELECT sum(i.gun) FROM erp.ik_izin i JOIN erp.ik_tanim it ON it.id = i.izin_turu_id
            WHERE i.personel_id = p.id AND i.durum = 'onaylandi' AND (it.ek->>'yillik')::boolean AND i.baslangic <= ${t}), 0)::float8 AS kullanilan
        FROM erp.personel p LEFT JOIN erp.ik_tanim d ON d.id = p.departman_id
        WHERE p.firma_id = ${firmaId} AND p.ise_giris <= ${t} AND (p.cikis_tarihi IS NULL OR p.cikis_tarihi >= ${t}) ORDER BY p.ad, p.soyad`;
      return ps.map((p) => ({ personelId: p.id, kod: p.kod, adSoyad: p.adSoyad, departman: p.departman, iseGiris: p.iseGiris, devir: p.devir,
        ...izinDurumu(p.iseGiris, p.dogum, t, p.kullanilan, ayar, p.devir, p.cikis) }));
    });
  });

  app.get(f('/resmi-tatiller'), async (istek) => {
    const firmaId = oku(istek);
    const { yil } = z.object({ yil: z.coerce.number().int().min(2000).max(2100) }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`SELECT id, tarih::text, ad, yarim FROM erp.ik_resmi_tatil
      WHERE firma_id = ${firmaId} AND tarih BETWEEN ${`${yil}-01-01`} AND ${`${yil}-12-31`} ORDER BY tarih`);
  });
  const tatilYaz = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ tarih, ad: z.string().trim().min(2).max(150), yarim: z.boolean().default(false) }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [k] = await tx`SELECT 1 FROM erp.ik_resmi_tatil WHERE firma_id = ${firmaId} AND tarih = ${g.tarih} ${id ? tx`AND id <> ${id}` : tx``}`;
      if (k) throw new IsHatasi(409, 'cakisma', 'Bu tarihte tatil zaten var.');
      const [x] = id
        ? await tx`UPDATE erp.ik_resmi_tatil SET tarih = ${g.tarih}, ad = ${g.ad}, yarim = ${g.yarim} WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id, tarih::text, ad, yarim`
        : await tx`INSERT INTO erp.ik_resmi_tatil (firma_id, tarih, ad, yarim) VALUES (${firmaId}, ${g.tarih}, ${g.ad}, ${g.yarim}) RETURNING id, tarih::text, ad, yarim`;
      if (!x) throw bulunamadi('Tatil');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'ik_resmi_tatil', kayitId: x.id, sonraki: g });
      return x;
    });
  };
  app.post(f('/resmi-tatiller'), async (istek, yanit) => yanit.status(201).send(await tatilYaz(istek)));
  app.put(f('/resmi-tatiller/:id'), async (istek) => tatilYaz(istek, idParam.parse(istek.params).id));
  app.delete(f('/resmi-tatiller/:id'), async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const { id } = idParam.parse(istek.params);
    await app.baglamla(istek, async (tx) => {
      const [x] = await tx`DELETE FROM erp.ik_resmi_tatil WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`;
      if (!x) throw bulunamadi('Tatil');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'ik_resmi_tatil', kayitId: id });
    });
    return yanit.status(204).send();
  });
  app.post(f('/resmi-tatiller/yukle'), async (istek) => {
    const { firmaId } = yaz(istek);
    const { yil } = z.object({ yil: z.number().int().min(2000).max(2100) }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const r = await tx`INSERT INTO erp.ik_resmi_tatil ${tx(resmiTatiller(yil).map((t) => ({ firma_id: firmaId, tarih: t.tarih, ad: t.ad, yarim: !!t.yarim })))}
        ON CONFLICT (firma_id, tarih) DO NOTHING RETURNING id`;
      return { eklenen: r.length };
    });
  });

  // ---------------------------------------------------------- PDKS
  const pdksOku = async (tx: TxSql, firmaId: string, kosul: ReturnType<TxSql>) => {
    const r = await tx`SELECT k.id, k.personel_id AS "personelId", p.kod AS "personelKod", p.ad || ' ' || p.soyad AS "adSoyad", k.tarih::text, k.giris, k.cikis,
        k.vardiya_id AS "vardiyaId", coalesce(v.ad, pv.ad) AS vardiya, coalesce(v.ek, pv.ek) AS "vardiyaEk", k.kaynak, k.aciklama
      FROM erp.ik_pdks k JOIN erp.personel p ON p.id = k.personel_id LEFT JOIN erp.ik_tanim v ON v.id = k.vardiya_id LEFT JOIN erp.ik_tanim pv ON pv.id = p.vardiya_id
      WHERE k.firma_id = ${firmaId} ${kosul} ORDER BY k.tarih DESC, p.ad`;
    return r.map(({ vardiyaEk, ...k }) => ({ ...k, ...pdksHesapla(k.giris, k.cikis, vardiyaEk as VardiyaEk | null) }));
  };
  app.get(f('/pdks'), async (istek) => {
    const firmaId = oku(istek);
    const q = z.object({ baslangic: tarih, bitis: tarih, personelId: z.preprocess(bos, z.string().uuid().optional()) }).parse(istek.query);
    return app.baglamla(istek, (tx) => pdksOku(tx, firmaId, tx`AND k.tarih BETWEEN ${q.baslangic} AND ${q.bitis} ${q.personelId ? tx`AND k.personel_id = ${q.personelId}` : tx``}`));
  });
  const pdksYaz = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = pdksGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const p = await personelOku(tx, firmaId, g.personelId);
      if (g.tarih < p.iseGiris || (p.cikisTarihi && g.tarih > p.cikisTarihi)) throw new IsHatasi(400, 'gecersiz_girdi', 'Tarih personelin çalıştığı dönem dışında.');
      await tanimDogrula(tx, firmaId, g.vardiyaId, 'vardiya', 'Vardiya');
      const [k] = await tx`SELECT 1 FROM erp.ik_pdks WHERE personel_id = ${g.personelId} AND tarih = ${g.tarih} ${id ? tx`AND id <> ${id}` : tx``}`;
      if (k) throw new IsHatasi(409, 'cakisma', 'Bu personelin o güne ait giriş-çıkış kaydı var.');
      const v = { personel_id: g.personelId, tarih: g.tarih, giris: g.giris, cikis: g.cikis, vardiya_id: g.vardiyaId ?? null, aciklama: g.aciklama ?? null };
      const [x] = id ? await tx`UPDATE erp.ik_pdks SET ${tx(v)} WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`
        : await tx`INSERT INTO erp.ik_pdks ${tx({ ...v, firma_id: firmaId })} RETURNING id`;
      if (!x) throw bulunamadi('PDKS kaydı');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'ik_pdks', kayitId: x.id, sonraki: v });
      return (await pdksOku(tx, firmaId, tx`AND k.id = ${x.id}`))[0];
    });
  };
  app.post(f('/pdks'), async (istek, yanit) => yanit.status(201).send(await pdksYaz(istek)));
  app.put(f('/pdks/:id'), async (istek) => pdksYaz(istek, idParam.parse(istek.params).id));
  app.delete(f('/pdks/:id'), async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const { id } = idParam.parse(istek.params);
    await app.baglamla(istek, async (tx) => {
      const [x] = await tx`DELETE FROM erp.ik_pdks WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`;
      if (!x) throw bulunamadi('PDKS kaydı');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'ik_pdks', kayitId: id });
    });
    return yanit.status(204).send();
  });

  // ---------------------------------------------------------- Bordro
  app.get(f('/bordrolar'), async (istek) => {
    const firmaId = oku(istek);
    const q = z.object({ yil: z.coerce.number().int().optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => bordroOzetleri(tx, firmaId, { yil: q.yil }));
  });
  app.get(f('/bordrolar/:id'), async (istek) => {
    const firmaId = oku(istek);
    const { id } = idParam.parse(istek.params);
    return app.baglamla(istek, (tx) => bordroDetay(tx, firmaId, id));
  });
  app.post(f('/bordrolar/hesapla'), async (istek) => {
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ donem: z.string().refine(donemGecerliMi, 'Dönem YYYY-AA biçiminde olmalı'), tumunu: z.boolean().default(false) }).parse(istek.body);
    return app.baglamla(istek, async (tx) => bordroDetay(tx, firmaId, await bordroKur(tx, yetki, firmaId, g.donem, g.tumunu)));
  });
  app.put(f('/bordrolar/:id/satirlar/:satirId'), async (istek) => {
    const { firmaId, yetki } = yaz(istek);
    const { id, satirId } = idParam.extend({ satirId: z.string().uuid() }).parse(istek.params);
    const g = satirGirdisi.parse(istek.body) as BordroSatirGirdisi;
    const h = bordroSatirGirdisiHatasi(g);
    if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
    return app.baglamla(istek, async (tx) => {
      const b = await bordroKilitle(tx, firmaId, id);
      if (b.durum !== 'taslak') throw new IsHatasi(409, 'bordro_kesin', 'Tahakkuk etmiş bordro değiştirilemez.');
      if (b.kaynak === 'aktarim') throw new IsHatasi(409, 'bordro_aktarim', 'Aktarılmış bordronun satırları değiştirilemez.');
      const [s] = await tx`SELECT personel_id FROM erp.ik_bordro_satir WHERE id = ${satirId} AND bordro_id = ${id}`;
      if (!s) throw bulunamadi('Bordro satırı');
      const [p] = await tx`${BORDRO_PERSONEL(tx)} WHERE p.id = ${s.personel_id}`;
      const kum = (await kumulatifMatrahlar(tx, firmaId, b.donem)).get(s.personel_id) ?? 0;
      const sonuc = personelBordrosu(p as unknown as PersonelBordroBilgisi, b.donem, g, kum);
      await tx`UPDATE erp.ik_bordro_satir SET girdi = ${tx.json(g as never)}, sonuc = ${tx.json(sonuc as never)}, elle = true WHERE id = ${satirId}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'ik_bordro_satir', kayitId: satirId, sonraki: g });
      return bordroDetay(tx, firmaId, id);
    });
  });
  app.delete(f('/bordrolar/:id'), async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const { id } = idParam.parse(istek.params);
    await app.baglamla(istek, async (tx) => {
      const b = await bordroKilitle(tx, firmaId, id);
      if (b.durum !== 'taslak') throw new IsHatasi(409, 'bordro_kesin', 'Tahakkuk etmiş bordro silinemez; önce tahakkuku geri alın.');
      await tx`DELETE FROM erp.ik_bordro WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'ik_bordro', kayitId: id, onceki: { donem: b.donem } });
    });
    return yanit.status(204).send();
  });
  app.post(f('/bordrolar/:id/tahakkuk'), async (istek) => {
    const { firmaId, yetki } = yaz(istek);
    const { id } = idParam.parse(istek.params);
    const g = z.object({ tarih: z.preprocess(bos, tarih.optional()) }).parse(istek.body ?? {});
    return app.baglamla(istek, async (tx) => {
      const b = await bordroKilitle(tx, firmaId, id);
      if (b.durum !== 'taslak') throw new IsHatasi(409, 'bordro_kesin', 'Bordro zaten tahakkuk etmiş.');
      const [s] = await tx`SELECT 1 FROM erp.ik_bordro_satir WHERE bordro_id = ${id} LIMIT 1`;
      if (!s) throw new IsHatasi(400, 'gecersiz_girdi', 'Bordroda personel yok.');
      await fisOlustur(tx, yetki, firmaId, b, 'tahakkuk', g.tarih ?? donemSonu(b.donem), null);
      await tx`UPDATE erp.ik_bordro SET durum = 'tahakkuk' WHERE id = ${id}`;
      return bordroDetay(tx, firmaId, id);
    });
  });
  app.post(f('/bordrolar/:id/odeme'), async (istek) => {
    const { firmaId, yetki } = yaz(istek);
    const { id } = idParam.parse(istek.params);
    const g = z.object({ tarih: z.preprocess(bos, tarih.optional()), hesap: z.enum(['banka', 'kasa']).default('banka') }).parse(istek.body ?? {});
    return app.baglamla(istek, async (tx) => {
      const b = await bordroKilitle(tx, firmaId, id);
      if (b.durum !== 'tahakkuk') throw new IsHatasi(409, 'bordro_durum', b.durum === 'odendi' ? 'Bordro zaten ödendi.' : 'Önce bordroyu tahakkuk ettirin.');
      const [t] = await tx`SELECT tarih::text FROM erp.ik_fis WHERE bordro_id = ${id} AND tur = 'tahakkuk'`;
      const tarihi = g.tarih ?? bugunIst();
      if (t && tarihi < t.tarih) throw new IsHatasi(400, 'gecersiz_girdi', 'Ödeme tarihi tahakkuk tarihinden önce olamaz.');
      await fisOlustur(tx, yetki, firmaId, b, 'odeme', tarihi, g.hesap);
      await tx`UPDATE erp.ik_bordro SET durum = 'odendi' WHERE id = ${id}`;
      return bordroDetay(tx, firmaId, id);
    });
  });
  app.post(f('/bordrolar/:id/geri-al'), async (istek) => {
    const { firmaId, yetki } = yaz(istek);
    const { id } = idParam.parse(istek.params);
    return app.baglamla(istek, async (tx) => {
      const b = await bordroKilitle(tx, firmaId, id);
      if (b.durum === 'taslak') throw new IsHatasi(409, 'bordro_durum', 'Taslak bordroda geri alınacak işlem yok.');
      const tur: IkFisTuru = b.durum === 'odendi' ? 'odeme' : 'tahakkuk';
      await fisSil(tx, firmaId, id, tur);
      await tx`UPDATE erp.ik_bordro SET durum = ${tur === 'odeme' ? 'tahakkuk' : 'taslak'} WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'ik_bordro', kayitId: id, onceki: { durum: b.durum } });
      return bordroDetay(tx, firmaId, id);
    });
  });

  app.post(f('/bordrolar/aktar'), async (istek) => {
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({
      donem: z.string().refine(donemGecerliMi, 'Dönem YYYY-AA biçiminde olmalı'), kaynakProgram: ist(z.string().trim().max(100)),
      satirlar: z.array(z.record(z.unknown())).min(1).max(5000), personelAc: z.boolean().default(true), kaydet: z.boolean().default(false),
    }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const personeller = await tx`SELECT id, kod, tckn, ad || ' ' || soyad AS "adSoyad" FROM erp.personel WHERE firma_id = ${firmaId}`;
      const kumulatif = await kumulatifMatrahlar(tx, firmaId, g.donem);
      const kodlar = new Set(personeller.map((p) => p.kod as string));
      let sonKod = Math.max(0, ...personeller.map((p) => Number(p.kod)).filter(Number.isFinite));
      const gorulen = new Set<string>();
      const satirlar = g.satirlar.map((h, i) => {
        const d = bordroAktarimSatiriDogrula(h);
        const v = d.veri;
        const p = v && personeller.find((x) => (v.tckn && x.tckn === v.tckn) || (v.sicil && x.kod === v.sicil));
        const hatalar = [...d.hatalar];
        if (v && !p && !g.personelAc) hatalar.push('Personel bulunamadı (TC kimlik ya da sicil no ile).');
        if (v && !p && g.personelAc && !v.adSoyad?.trim()) hatalar.push('Yeni personel için ad soyad gerekli.');
        const anahtar = p?.id ?? v?.tckn ?? v?.sicil ?? '';
        if (v && gorulen.has(anahtar)) hatalar.push('Bu personel dosyada iki kez var.');
        gorulen.add(anahtar);
        return { satir: i + 2, v, p, hatalar, uyarilar: d.uyarilar };
      });
      const gecerli = satirlar.filter((s) => !s.hatalar.length);
      let bordroId: string | undefined;
      if (g.kaydet && gecerli.length) {
        await tx`SELECT pg_advisory_xact_lock(hashtext(${`ikbordro:${firmaId}:${g.donem}`}))`;
        const [b] = await tx`SELECT id, durum FROM erp.ik_bordro WHERE firma_id = ${firmaId} AND donem = ${g.donem}`;
        if (b && b.durum !== 'taslak') throw new IsHatasi(409, 'bordro_kesin', 'Bu dönemin bordrosu tahakkuk etmiş; önce tahakkuku geri alın.');
        if (b) await tx`DELETE FROM erp.ik_bordro WHERE id = ${b.id}`;
        const [yb] = await tx`INSERT INTO erp.ik_bordro (firma_id, donem, kaynak, kaynak_program, olusturan)
          VALUES (${firmaId}, ${g.donem}, 'aktarim', ${g.kaynakProgram ?? null}, ${yetki.kullaniciId}) RETURNING id`;
        bordroId = yb.id;
        for (const s of gecerli) {
          let pid = s.p?.id as string | undefined;
          if (!pid) {
            const [ad, ...soyad] = s.v!.adSoyad!.trim().split(/\s+/);
            let kod = s.v!.sicil;
            if (!kod || kodlar.has(kod)) { do { sonKod += 1; kod = String(sonKod).padStart(4, '0'); } while (kodlar.has(kod)); }
            kodlar.add(kod);
            const [np] = await tx`INSERT INTO erp.personel (firma_id, kod, ad, soyad, tckn, ise_giris, ucret_tipi, ucret)
              VALUES (${firmaId}, ${kod}, ${ad}, ${soyad.join(' ') || '-'}, ${s.v!.tckn ?? null}, ${donemBasi(g.donem)}, 'brut', ${s.v!.brut ?? 0}) RETURNING id`;
            pid = np.id as string;
            await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'personel', kayitId: pid, sonraki: { kod, adSoyad: s.v!.adSoyad, kaynak: 'bordro_aktarim' } });
          }
          const sonuc = aktarimdanBordro(g.donem, s.v!, kumulatif.get(pid) ?? 0);
          const girdi: BordroSatirGirdisi = { gun: sonuc.gun, fazlaMesaiSaat: 0, ekOdemeler: [], kesintiler: sonuc.kesinti ? [{ ad: 'Kesintiler', tutar: sonuc.kesinti }] : [] };
          await tx`INSERT INTO erp.ik_bordro_satir (bordro_id, firma_id, personel_id, girdi, elle, sonuc)
            VALUES (${yb.id}, ${firmaId}, ${pid}, ${tx.json(girdi as never)}, true, ${tx.json(sonuc as never)})`;
        }
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'ik_bordro', kayitId: yb.id,
          sonraki: { donem: g.donem, kaynak: 'aktarim', program: g.kaynakProgram, kisi: gecerli.length }, olay: 'BordroAktarildi' });
      }
      return {
        gecerli: gecerli.length, eslesen: gecerli.filter((s) => s.p).length, yeniPersonel: gecerli.filter((s) => !s.p).length, bordroId,
        uyariSayisi: satirlar.filter((s) => s.uyarilar.length).length,
        satirlar: satirlar.map((s) => ({ satir: s.satir, adSoyad: s.v?.adSoyad ?? s.p?.adSoyad ?? '', personel: s.p ? `${s.p.kod} ${s.p.adSoyad}` : null,
          yeni: !s.p && !s.hatalar.length, brut: s.v?.brut ?? null, net: s.v?.net ?? null, hatalar: s.hatalar, uyarilar: s.uyarilar })),
      };
    });
  });

  app.get(f('/bordro-raporu'), async (istek) => {
    const firmaId = oku(istek);
    const { yil } = z.object({ yil: z.coerce.number().int().min(2000).max(2100) }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const r = await tx`SELECT s.sonuc, b.donem, s.personel_id AS "personelId", p.kod AS "personelKod", p.ad || ' ' || p.soyad AS "adSoyad", d.ad AS departman
        FROM erp.ik_bordro_satir s JOIN erp.ik_bordro b ON b.id = s.bordro_id JOIN erp.personel p ON p.id = s.personel_id
        LEFT JOIN erp.ik_tanim d ON d.id = p.departman_id
        WHERE b.firma_id = ${firmaId} AND b.donem LIKE ${`${yil}-%`} ORDER BY b.donem, p.ad`;
      return r.map(({ sonuc, ...x }) => ({ ...(sonuc as BordroSonucu), ...x }));
    });
  });
  app.get(f('/fisler'), async (istek) => {
    const firmaId = oku(istek);
    const q = z.object({ tur: z.preprocess(bos, z.enum(['tahakkuk', 'odeme']).optional()) }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`${FIS(tx)} WHERE f.firma_id = ${firmaId} ${q.tur ? tx`AND f.tur = ${q.tur}` : tx``} ORDER BY f.tarih DESC, f.no DESC`);
  });

  // ---------------------------------------------------------- Eğitim
  const EGITIM = (tx: TxSql) => tx`SELECT e.id, e.ad, e.kategori_id AS "kategoriId", k.ad AS kategori, e.grup_id AS "grupId", g.ad AS grup,
      e.baslangic::text, e.bitis::text, e.sure_saat::float8 AS "sureSaat", e.egitmen, e.yer, e.aciklama, e.sinav_tarihi::text AS "sinavTarihi",
      e.gecme_notu::float8 AS "gecmeNotu", e.soru_kategori_id AS "soruKategoriId", sk.ad AS "soruKategori",
      coalesce((SELECT json_agg(json_build_object('personelId', x->>'personelId', 'adSoyad', p.ad || ' ' || p.soyad, 'durum', x->>'durum',
        'puan', (x->>'puan')::float8) ORDER BY p.ad) FROM jsonb_array_elements(e.katilimcilar) x JOIN erp.personel p ON p.id = (x->>'personelId')::uuid), '[]') AS katilimcilar
    FROM erp.ik_egitim e LEFT JOIN erp.ik_tanim k ON k.id = e.kategori_id LEFT JOIN erp.ik_tanim g ON g.id = e.grup_id LEFT JOIN erp.ik_tanim sk ON sk.id = e.soru_kategori_id`;
  app.get(f('/egitimler'), async (istek) => {
    const firmaId = oku(istek);
    return app.baglamla(istek, (tx) => tx`${EGITIM(tx)} WHERE e.firma_id = ${firmaId} ORDER BY e.baslangic DESC`);
  });
  const egitimYaz = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = egitimGirdisi.parse(istek.body);
    if (g.bitis < g.baslangic) throw new IsHatasi(400, 'gecersiz_girdi', 'Bitiş tarihi başlangıçtan önce olamaz.');
    if (new Set(g.katilimcilar.map((k) => k.personelId)).size !== g.katilimcilar.length) throw new IsHatasi(400, 'gecersiz_girdi', 'Bir personel eğitime iki kez eklenemez.');
    return app.baglamla(istek, async (tx) => {
      await tanimDogrula(tx, firmaId, g.kategoriId, 'egitim_kategori', 'Eğitim kategorisi');
      await tanimDogrula(tx, firmaId, g.grupId, 'egitim_grubu', 'Eğitim grubu');
      await tanimDogrula(tx, firmaId, g.soruKategoriId, 'soru_kategori', 'Soru kategorisi');
      if (g.katilimcilar.length) {
        const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.personel WHERE firma_id = ${firmaId} AND id IN ${tx(g.katilimcilar.map((k) => k.personelId))}`;
        if (n !== g.katilimcilar.length) throw new IsHatasi(400, 'gecersiz_girdi', 'Katılımcılardan biri bulunamadı.');
      }
      const v = { ad: g.ad, kategori_id: g.kategoriId ?? null, grup_id: g.grupId ?? null, baslangic: g.baslangic, bitis: g.bitis, sure_saat: g.sureSaat,
        egitmen: g.egitmen ?? null, yer: g.yer ?? null, aciklama: g.aciklama ?? null, sinav_tarihi: g.sinavTarihi ?? null, gecme_notu: g.gecmeNotu ?? null,
        soru_kategori_id: g.soruKategoriId ?? null, katilimcilar: tx.json(g.katilimcilar.map((k) => ({ ...k, puan: k.puan ?? null })) as never) };
      const [x] = id ? await tx`UPDATE erp.ik_egitim SET ${tx(v)} WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`
        : await tx`INSERT INTO erp.ik_egitim ${tx({ ...v, firma_id: firmaId })} RETURNING id`;
      if (!x) throw bulunamadi('Eğitim');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'ik_egitim', kayitId: x.id, sonraki: { ad: g.ad } });
      const [r] = await tx`${EGITIM(tx)} WHERE e.id = ${x.id}`;
      return r;
    });
  };
  app.post(f('/egitimler'), async (istek, yanit) => yanit.status(201).send(await egitimYaz(istek)));
  app.put(f('/egitimler/:id'), async (istek) => egitimYaz(istek, idParam.parse(istek.params).id));
  app.delete(f('/egitimler/:id'), async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const { id } = idParam.parse(istek.params);
    await app.baglamla(istek, async (tx) => {
      const [x] = await tx`DELETE FROM erp.ik_egitim WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`;
      if (!x) throw bulunamadi('Eğitim');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'ik_egitim', kayitId: id });
    });
    return yanit.status(204).send();
  });
}
