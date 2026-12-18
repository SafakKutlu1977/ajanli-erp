/**
 * Finans: kasa / banka / POS hesapları, finans evrakları (tahsilat, ödeme, havale, virman,
 * çek-senet bordroları, toplu fiş), hesap hareketleri, çek-senet portföyü, vadeli cari
 * hareketler ve Ba-Bs mutabakat izleme.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import {
  FINANS_EVRAK_TURLERI, acikKalemler, babsHesapla, cariBelgeTuru, finansEvrakHatasi, finansEvrakNo, kurus, tutarYaz,
  type FinansEvrakTuru, type FinansSatirGirdisi, type SatirCozumu,
} from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { kartHesabiDenetle, otomatikMuhasebe } from './muhasebe.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const EVRAK_TURLERI = Object.keys(FINANS_EVRAK_TURLERI) as [FinansEvrakTuru, ...FinansEvrakTuru[]];

const hesapGirdisi = z.object({
  tur: z.enum(['kasa', 'banka', 'pos']),
  kod: z.string().trim().min(1).max(30),
  ad: z.string().trim().min(2).max(120),
  paraBirimi: z.preprocess(bos, z.string().regex(/^[A-Z]{3}$/).default('TRY')),
  bankaAdi: z.preprocess(bos, z.string().trim().max(100).optional()),
  sube: z.preprocess(bos, z.string().trim().max(100).optional()),
  hesapNo: z.preprocess(bos, z.string().trim().max(40).optional()),
  iban: z.preprocess((v) => (typeof v === 'string' ? (v.replace(/\s/g, '').toUpperCase() || undefined) : bos(v)),
    z.string().regex(/^TR[0-9]{24}$/, 'IBAN TR ile başlayan 26 karakter olmalı').optional()),
  bankaHesapId: z.preprocess(bos, z.string().uuid().optional()),
  komisyonOrani: z.preprocess(bos, z.coerce.number().min(0).max(100).optional()),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
  aktif: z.boolean().default(true),
  muhasebeKodu: z.preprocess(bos, z.string().trim().max(60).optional()),
});

const satirGirdisi = z.object({
  hesapId: z.preprocess(bos, z.string().uuid().optional()),
  cariId: z.preprocess(bos, z.string().uuid().optional()),
  cekId: z.preprocess(bos, z.string().uuid().optional()),
  yeniCek: z.object({
    tur: z.enum(['cek', 'senet']), no: z.string().trim().min(1).max(40), vade: z.string().date(),
    banka: z.preprocess(bos, z.string().trim().max(100).optional()), sube: z.preprocess(bos, z.string().trim().max(100).optional()),
    hesapNo: z.preprocess(bos, z.string().trim().max(40).optional()), kesideci: z.preprocess(bos, z.string().trim().max(200).optional()),
  }).optional(),
  borc: z.coerce.number().nonnegative().default(0),
  alacak: z.coerce.number().nonnegative().default(0),
  vade: z.preprocess(bos, z.string().date().optional()),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
});
const evrakGirdisi = z.object({
  tur: z.enum(EVRAK_TURLERI),
  tarih: z.preprocess(bos, z.string().date().optional()),
  belgeNo: z.preprocess(bos, z.string().trim().max(50).optional()),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
  satirlar: z.array(satirGirdisi).min(2, 'Evrakta en az iki satır olmalı').max(200),
});
type EvrakGirdisi = z.infer<typeof evrakGirdisi>;

const HESAP_ALANLARI = `h.id, h.tur, h.kod, h.ad, h.para_birimi AS "paraBirimi", h.banka_adi AS "bankaAdi", h.sube, h.hesap_no AS "hesapNo", h.iban,
  h.banka_hesap_id AS "bankaHesapId", (SELECT ad FROM erp.finans_hesap WHERE id = h.banka_hesap_id) AS "bankaHesapAdi",
  h.komisyon_orani::float8 AS "komisyonOrani", h.aciklama, h.aktif, h.muhasebe_kodu AS "muhasebeKodu",
  coalesce(b.giris, 0)::float8 AS giris, coalesce(b.cikis, 0)::float8 AS cikis, coalesce(b.bakiye, 0)::float8 AS bakiye,
  (SELECT max(e.tarih)::text FROM erp.finans_satir s JOIN erp.finans_evrak e ON e.id = s.evrak_id WHERE s.hesap_id = h.id) AS "sonHareket"`;

/** Satırların karşı tarafını tek metinde gösterir (cari unvanı, hesap adı ya da çek no). */
const SATIR_AD = `coalesce(c.unvan, fh.ad, CASE cs.tur WHEN 'senet' THEN 'Senet ' ELSE 'Çek ' END || cs.no)`;

interface EvrakSatiri { hesapId: string | null; cariId: string | null; cekId: string | null; borc: number; alacak: number; vade: string | null }
interface EvrakBasligi { id: string; tur: FinansEvrakTuru; no: string; iptalEdilenId: string | null; iptalEdenId: string | null; iptalEdenNo: string | null }

async function evrakDetay(tx: TxSql, firmaId: string, id: string): Promise<EvrakBasligi & { tutar: number; satirlar: EvrakSatiri[] }> {
  const [e] = await tx`
    SELECT e.id, e.tur, e.no, e.tarih::text, e.belge_no AS "belgeNo", e.aciklama, e.olusturma_zamani AS "olusturmaZamani",
           e.iptal_edilen_id AS "iptalEdilenId", (SELECT no FROM erp.finans_evrak WHERE id = e.iptal_edilen_id) AS "iptalEdilenNo",
           e.iptal_eden_id AS "iptalEdenId", (SELECT no FROM erp.finans_evrak WHERE id = e.iptal_eden_id) AS "iptalEdenNo",
           (SELECT ad_soyad FROM erp.kullanici WHERE id = e.olusturan) AS olusturan
    FROM erp.finans_evrak e WHERE e.id = ${id} AND e.firma_id = ${firmaId}`;
  if (!e) throw bulunamadi('Evrak');
  const satirlar = await tx`
    SELECT s.id, s.sira, s.hesap_id AS "hesapId", s.cari_id AS "cariId", s.cek_id AS "cekId", s.borc::float8, s.alacak::float8,
           s.vade::text, s.aciklama, ${tx.unsafe(SATIR_AD)} AS ad,
           CASE WHEN s.hesap_id IS NOT NULL THEN fh.tur WHEN s.cari_id IS NOT NULL THEN 'cari' ELSE cs.tur END AS "satirTuru",
           coalesce(c.kod, fh.kod, cs.banka) AS kod, cs.vade::text AS "cekVade"
    FROM erp.finans_satir s
    LEFT JOIN erp.cari c ON c.id = s.cari_id LEFT JOIN erp.finans_hesap fh ON fh.id = s.hesap_id LEFT JOIN erp.cek_senet cs ON cs.id = s.cek_id
    WHERE s.evrak_id = ${id} ORDER BY s.sira`;
  const tutar = kurus(satirlar.reduce((t, s) => t + s.borc, 0));
  return { ...(e as unknown as EvrakBasligi), tutar, satirlar: satirlar as unknown as EvrakSatiri[] };
}

/** Evrakı denetler, numaralar, satırları ve bağlı cari/çek kayıtlarını yazar. */
async function evrakIsle(tx: TxSql, yetki: Yetki, firmaId: string, g: EvrakGirdisi, iptalEdilenId?: string) {
  const ids = (k: 'hesapId' | 'cariId' | 'cekId') => [...new Set(g.satirlar.map((s) => s[k]).filter((x): x is string => !!x))];
  const hesaplar = new Map((await tx`SELECT id, tur, ad, aktif FROM erp.finans_hesap WHERE firma_id = ${firmaId} AND id = ANY(${ids('hesapId')}::uuid[])`).map((r) => [r.id, r]));
  const cariler = new Map((await tx`SELECT id, unvan, aktif, sinif FROM erp.cari WHERE firma_id = ${firmaId} AND id = ANY(${ids('cariId')}::uuid[])`).map((r) => [r.id, r]));
  const cekler = new Map((await tx`SELECT id, no, yon, durum, tutar::float8 FROM erp.cek_senet WHERE firma_id = ${firmaId} AND id = ANY(${ids('cekId')}::uuid[]) FOR UPDATE`).map((r) => [r.id, r]));
  const coz = (s: FinansSatirGirdisi): SatirCozumu | undefined => {
    if (s.hesapId) { const h = hesaplar.get(s.hesapId); return h && { hesap: { tur: h.tur, ad: h.ad, aktif: h.aktif } }; }
    if (s.cariId) { const c = cariler.get(s.cariId); return c && { cari: { ad: c.unvan, aktif: c.aktif, aday: c.sinif === 'aday' } }; }
    if (s.cekId) { const c = cekler.get(s.cekId); return c && { cek: { no: c.no, yon: c.yon, durum: c.durum, tutar: c.tutar } }; }
    return {};
  };
  // İptal (ters) evrakında durum denetimi yapılmaz; çek evrakları zaten iptal edilemez.
  const hataMetni = iptalEdilenId ? null : finansEvrakHatasi(g.tur, g.satirlar, coz);
  if (hataMetni) throw new IsHatasi(400, 'gecersiz_girdi', hataMetni);

  const tarih = g.tarih ?? bugunIst();
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`finans:${firmaId}:${g.tur}`}))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.finans_evrak WHERE firma_id = ${firmaId} AND tur = ${g.tur}`;
  const no = finansEvrakNo(g.tur, Number(tarih.slice(0, 4)), sira);
  const [e] = await tx`
    INSERT INTO erp.finans_evrak (firma_id, tur, sira, no, tarih, belge_no, aciklama, iptal_edilen_id, olusturan)
    VALUES (${firmaId}, ${g.tur}, ${sira}, ${no}, ${tarih}, ${g.belgeNo ?? null}, ${g.aciklama ?? null}, ${iptalEdilenId ?? null}, ${yetki.kullaniciId})
    RETURNING id`;

  // Çıkış bordrosunda ciro edilen ya da verilen çekin karşı carisi (borç satırındaki ilk cari).
  const karsiCari = g.satirlar.find((s) => s.cariId)?.cariId ?? null;
  for (const [i, s] of g.satirlar.entries()) {
    let cekId = s.cekId ?? null;
    if (s.yeniCek) {
      const c = s.yeniCek;
      const [yeni] = await tx`
        INSERT INTO erp.cek_senet (firma_id, tur, yon, no, banka, sube, hesap_no, kesideci, tutar, vade, cari_id, son_cari_id, giris_evrak_id, son_evrak_id)
        VALUES (${firmaId}, ${c.tur}, ${g.tur === 'cek_giris' ? 'alinan' : 'verilen'}, ${c.no}, ${c.banka ?? null}, ${c.sube ?? null}, ${c.hesapNo ?? null},
                ${c.kesideci ?? null}, ${s.borc + s.alacak}, ${c.vade}, ${karsiCari}, ${karsiCari}, ${e.id}, ${e.id})
        RETURNING id`;
      cekId = yeni.id;
    } else if (cekId && !iptalEdilenId) {
      const durum = g.tur === 'cek_tahsil' ? 'tahsil' : g.tur === 'cek_cikis' ? 'ciro' : 'odendi';
      await tx`UPDATE erp.cek_senet SET durum = ${durum}, son_evrak_id = ${e.id}, son_cari_id = coalesce(${g.tur === 'cek_cikis' ? karsiCari : null}::uuid, son_cari_id) WHERE id = ${cekId}`;
    }
    const vade = s.vade ?? s.yeniCek?.vade ?? null;
    await tx`
      INSERT INTO erp.finans_satir (firma_id, evrak_id, sira, hesap_id, cari_id, cek_id, borc, alacak, vade, aciklama)
      VALUES (${firmaId}, ${e.id}, ${i + 1}, ${s.hesapId ?? null}, ${s.cariId ?? null}, ${cekId}, ${s.borc}, ${s.alacak}, ${vade}, ${s.aciklama ?? null})`;
    if (s.cariId) {
      const cekNo = g.satirlar.filter((x) => x.yeniCek || x.cekId).length;
      await tx`
        INSERT INTO erp.cari_hareket (firma_id, cari_id, tarih, belge_turu, belge_no, aciklama, borc, alacak, vade, olusturan, finans_evrak_id)
        VALUES (${firmaId}, ${s.cariId}, ${tarih}, ${iptalEdilenId ? 'duzeltme' : cariBelgeTuru(g.tur, s.borc)}, ${no},
                ${s.aciklama ?? g.aciklama ?? (cekNo ? `${FINANS_EVRAK_TURLERI[g.tur].kisa} (${cekNo} adet)` : FINANS_EVRAK_TURLERI[g.tur].ad)},
                ${s.borc}, ${s.alacak}, ${vade}, ${yetki.kullaniciId}, ${e.id})`;
    }
  }

  // Kasa eksiye düşemez (banka hesapları kredili olabilir).
  const kasalar = g.satirlar.filter((s) => s.alacak > 0 && s.hesapId && hesaplar.get(s.hesapId)?.tur === 'kasa').map((s) => s.hesapId!);
  if (kasalar.length) {
    const [eksi] = await tx`SELECT h.ad, b.bakiye::float8 FROM erp.finans_hesap_bakiye b JOIN erp.finans_hesap h ON h.id = b.hesap_id
      WHERE b.hesap_id = ANY(${kasalar}::uuid[]) AND b.bakiye < 0 LIMIT 1`;
    if (eksi) throw new IsHatasi(409, 'kasa_eksi', `${eksi.ad} bakiyesi yetersiz; bu işlemle ${tutarYaz(Math.abs(eksi.bakiye))} eksiye düşer.`);
  }
  await otomatikMuhasebe(tx, yetki, firmaId, 'finans', e.id);
  const detay = await evrakDetay(tx, firmaId, e.id);
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'finans_evrak', kayitId: e.id, sonraki: detay, olay: 'FinansEvrakiOlustu' });
  return detay;
}

export async function finansRotalari(app: FastifyInstance): Promise<void> {
  // ---------------------------------------------------------------- Hesaplar
  app.get('/firmalar/:firmaId/finans/hesaplar', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const { tur } = z.object({ tur: z.enum(['kasa', 'banka', 'pos']).optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT ${tx.unsafe(HESAP_ALANLARI)} FROM erp.finans_hesap h LEFT JOIN erp.finans_hesap_bakiye b ON b.hesap_id = h.id
      WHERE h.firma_id = ${firmaId} ${tur ? tx`AND h.tur = ${tur}` : tx``} ORDER BY h.tur, h.kod`);
  });

  const hesapKaydet = async (istek: FastifyRequest, id?: string) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = hesapGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const onceki = id ? (await tx`SELECT h.*, coalesce(b.bakiye, 0)::float8 AS bakiye FROM erp.finans_hesap h
        LEFT JOIN erp.finans_hesap_bakiye b ON b.hesap_id = h.id WHERE h.id = ${id} AND h.firma_id = ${firmaId} FOR UPDATE OF h`)[0] : undefined;
      if (id && !onceki) throw bulunamadi('Hesap');
      if (onceki && onceki.tur !== g.tur) throw new IsHatasi(409, 'tur_degismez', 'Hesabın türü değiştirilemez.');
      if (onceki?.aktif && !g.aktif && Math.round(onceki.bakiye * 100) !== 0) {
        throw new IsHatasi(409, 'bakiye_var', `${onceki.ad} hesabının bakiyesi sıfır değil; pasife almadan önce virmanla boşaltın.`);
      }
      if (g.tur === 'pos' && g.bankaHesapId) {
        const [b] = await tx`SELECT tur FROM erp.finans_hesap WHERE id = ${g.bankaHesapId} AND firma_id = ${firmaId}`;
        if (b?.tur !== 'banka') throw new IsHatasi(400, 'gecersiz_girdi', 'POS hesabının bağlı olduğu hesap bir banka hesabı olmalı.');
      }
      const v = { kod: g.kod, ad: g.ad, para_birimi: g.paraBirimi, banka_adi: g.tur === 'kasa' ? null : g.bankaAdi ?? null, sube: g.sube ?? null,
        hesap_no: g.hesapNo ?? null, iban: g.tur === 'banka' ? g.iban ?? null : null, banka_hesap_id: g.tur === 'pos' ? g.bankaHesapId ?? null : null,
        komisyon_orani: g.tur === 'pos' ? g.komisyonOrani ?? null : null, aciklama: g.aciklama ?? null, aktif: g.aktif,
        muhasebe_kodu: g.muhasebeKodu ?? null };
      await kartHesabiDenetle(tx, firmaId, g.muhasebeKodu);
      const [{ id: kid }] = id
        ? await tx`UPDATE erp.finans_hesap SET ${tx(v)} WHERE id = ${id} RETURNING id`
        : await tx`INSERT INTO erp.finans_hesap ${tx({ ...v, firma_id: firmaId, tur: g.tur })} RETURNING id`;
      const [h] = await tx`SELECT ${tx.unsafe(HESAP_ALANLARI)} FROM erp.finans_hesap h LEFT JOIN erp.finans_hesap_bakiye b ON b.hesap_id = h.id WHERE h.id = ${kid}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'finans_hesap', kayitId: kid, onceki, sonraki: h,
        olay: id ? 'FinansHesabiGuncellendi' : 'FinansHesabiAcildi' });
      return h;
    });
  };
  app.post('/firmalar/:firmaId/finans/hesaplar', async (istek, yanit) => yanit.status(201).send(await hesapKaydet(istek)));
  app.put('/firmalar/:firmaId/finans/hesaplar/:id', async (istek) => hesapKaydet(istek, idParam.parse(istek.params).id));

  /** Hesap ekstresi: dönem başı devir, hareketler ve yürüyen bakiye. */
  app.get('/firmalar/:firmaId/finans/hesaplar/:id/ekstre', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const q = z.object({ baslangic: z.preprocess(bos, z.string().date().optional()), bitis: z.preprocess(bos, z.string().date().optional()) }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const [hesap] = await tx`SELECT ${tx.unsafe(HESAP_ALANLARI)} FROM erp.finans_hesap h LEFT JOIN erp.finans_hesap_bakiye b ON b.hesap_id = h.id
        WHERE h.id = ${id} AND h.firma_id = ${firmaId}`;
      if (!hesap) throw bulunamadi('Hesap');
      const [{ devir }] = q.baslangic ? await tx`SELECT coalesce(sum(s.borc - s.alacak), 0)::float8 AS devir FROM erp.finans_satir s
        JOIN erp.finans_evrak e ON e.id = s.evrak_id WHERE s.hesap_id = ${id} AND e.tarih < ${q.baslangic}` : [{ devir: 0 }];
      const satirlar = await hareketSorgusu(tx, firmaId, { hesapId: id, baslangic: q.baslangic, bitis: q.bitis }, 'ASC');
      let bakiye = devir; let toplamGiris = 0; let toplamCikis = 0;
      const out = satirlar.map((s) => { toplamGiris += s.giris; toplamCikis += s.cikis; bakiye = kurus(bakiye + s.giris - s.cikis); return { ...s, bakiye }; });
      return { hesap, devir, satirlar: out, toplamGiris: kurus(toplamGiris), toplamCikis: kurus(toplamCikis), sonBakiye: bakiye };
    });
  });

  // ---------------------------------------------------------------- Hareketler
  const hareketFiltresi = z.object({
    tur: z.enum(['kasa', 'banka', 'pos']).optional(), hesapId: z.preprocess(bos, z.string().uuid().optional()),
    baslangic: z.preprocess(bos, z.string().date().optional()), bitis: z.preprocess(bos, z.string().date().optional()),
    ara: z.preprocess(bos, z.string().trim().max(100).optional()),
  });
  type HareketFiltresi = z.infer<typeof hareketFiltresi>;
  const hareketSorgusu = (tx: TxSql, firmaId: string, f: HareketFiltresi, yon: 'ASC' | 'DESC') => tx`
    SELECT s.id, e.tarih::text, e.id AS "evrakId", e.no AS "evrakNo", e.tur AS "evrakTuru", e.belge_no AS "belgeNo",
           coalesce(s.aciklama, e.aciklama) AS aciklama, h.id AS "hesapId", h.kod AS "hesapKodu", h.ad AS "hesapAdi", h.tur AS "hesapTuru",
           s.borc::float8 AS giris, s.alacak::float8 AS cikis, (e.iptal_eden_id IS NOT NULL OR e.iptal_edilen_id IS NOT NULL) AS iptal,
           (SELECT string_agg(${tx.unsafe(SATIR_AD)}, ', ' ORDER BY k.sira) FROM erp.finans_satir k
              LEFT JOIN erp.cari c ON c.id = k.cari_id LEFT JOIN erp.finans_hesap fh ON fh.id = k.hesap_id LEFT JOIN erp.cek_senet cs ON cs.id = k.cek_id
              WHERE k.evrak_id = e.id AND k.id <> s.id AND (k.borc > 0) <> (s.borc > 0)) AS karsi
    FROM erp.finans_satir s JOIN erp.finans_evrak e ON e.id = s.evrak_id JOIN erp.finans_hesap h ON h.id = s.hesap_id
    WHERE s.firma_id = ${firmaId}
      ${f.tur ? tx`AND h.tur = ${f.tur}` : tx``} ${f.hesapId ? tx`AND h.id = ${f.hesapId}` : tx``}
      ${f.baslangic ? tx`AND e.tarih >= ${f.baslangic}` : tx``} ${f.bitis ? tx`AND e.tarih <= ${f.bitis}` : tx``}
      ${f.ara ? tx`AND (e.no ILIKE ${'%' + f.ara + '%'} OR coalesce(s.aciklama, e.aciklama, '') ILIKE ${'%' + f.ara + '%'} OR coalesce(e.belge_no, '') ILIKE ${'%' + f.ara + '%'})` : tx``}
    ORDER BY e.tarih ${tx.unsafe(yon)}, e.olusturma_zamani ${tx.unsafe(yon)}, s.sira ${tx.unsafe(yon)}
    LIMIT 2000`;

  app.get('/firmalar/:firmaId/finans/hareketler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const f = hareketFiltresi.parse(istek.query);
    return app.baglamla(istek, (tx) => hareketSorgusu(tx, firmaId, f, 'DESC'));
  });

  // ---------------------------------------------------------------- Evraklar
  app.get('/firmalar/:firmaId/finans/evraklar', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const f = z.object({
      grup: z.enum(['kasa', 'banka', 'bordro', 'mahsup', 'cari']).optional(), tur: z.enum(EVRAK_TURLERI).optional(),
      cariId: z.preprocess(bos, z.string().uuid().optional()),
      baslangic: z.preprocess(bos, z.string().date().optional()), bitis: z.preprocess(bos, z.string().date().optional()),
      ara: z.preprocess(bos, z.string().trim().max(100).optional()),
    }).parse(istek.query);
    const grupTurleri = f.grup && f.grup !== 'cari' ? EVRAK_TURLERI.filter((t) => FINANS_EVRAK_TURLERI[t].grup === f.grup) : undefined;
    return app.baglamla(istek, (tx) => tx`
      SELECT e.id, e.tur, e.no, e.tarih::text, e.belge_no AS "belgeNo", e.aciklama,
             (SELECT sum(borc) FROM erp.finans_satir WHERE evrak_id = e.id)::float8 AS tutar,
             (SELECT count(*) FROM erp.finans_satir WHERE evrak_id = e.id)::int AS "satirSayisi",
             (SELECT string_agg(DISTINCT c.unvan, ', ') FROM erp.finans_satir s JOIN erp.cari c ON c.id = s.cari_id WHERE s.evrak_id = e.id) AS cariler,
             (SELECT string_agg(DISTINCT h.ad, ', ') FROM erp.finans_satir s JOIN erp.finans_hesap h ON h.id = s.hesap_id WHERE s.evrak_id = e.id) AS hesaplar,
             (SELECT count(*) FROM erp.finans_satir s WHERE s.evrak_id = e.id AND s.cek_id IS NOT NULL)::int AS "cekSayisi",
             e.iptal_eden_id IS NOT NULL AS iptal, e.iptal_edilen_id IS NOT NULL AS ters,
             (SELECT ad_soyad FROM erp.kullanici WHERE id = e.olusturan) AS olusturan
      FROM erp.finans_evrak e
      WHERE e.firma_id = ${firmaId}
        ${grupTurleri ? tx`AND e.tur = ANY(${grupTurleri})` : tx``}
        ${f.grup === 'cari' ? tx`AND EXISTS (SELECT 1 FROM erp.finans_satir s WHERE s.evrak_id = e.id AND s.cari_id IS NOT NULL)` : tx``}
        ${f.tur ? tx`AND e.tur = ${f.tur}` : tx``}
        ${f.cariId ? tx`AND EXISTS (SELECT 1 FROM erp.finans_satir s WHERE s.evrak_id = e.id AND s.cari_id = ${f.cariId})` : tx``}
        ${f.baslangic ? tx`AND e.tarih >= ${f.baslangic}` : tx``} ${f.bitis ? tx`AND e.tarih <= ${f.bitis}` : tx``}
        ${f.ara ? tx`AND (e.no ILIKE ${'%' + f.ara + '%'} OR coalesce(e.aciklama, '') ILIKE ${'%' + f.ara + '%'} OR coalesce(e.belge_no, '') ILIKE ${'%' + f.ara + '%'}
          OR EXISTS (SELECT 1 FROM erp.finans_satir s JOIN erp.cari c ON c.id = s.cari_id WHERE s.evrak_id = e.id AND c.unvan ILIKE ${'%' + f.ara + '%'}))` : tx``}
      ORDER BY e.tarih DESC, e.olusturma_zamani DESC LIMIT 1000`);
  });

  app.get('/firmalar/:firmaId/finans/evraklar/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    return app.baglamla(istek, (tx) => evrakDetay(tx, firmaId, id));
  });

  app.post('/firmalar/:firmaId/finans/evraklar', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = evrakGirdisi.parse(istek.body);
    return yanit.status(201).send(await app.baglamla(istek, (tx) => evrakIsle(tx, yetki, firmaId, g)));
  });

  /** Evrak silinmez: ters kayıtlı iptal evrakı oluşturulur. Çek/senet bordroları ters bordroyla düzeltilir. */
  app.post('/firmalar/:firmaId/finans/evraklar/:id/iptal', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    return app.baglamla(istek, async (tx) => {
      const [e] = await tx`SELECT id FROM erp.finans_evrak WHERE id = ${id} AND firma_id = ${firmaId} FOR UPDATE`;
      if (!e) throw bulunamadi('Evrak');
      const d = await evrakDetay(tx, firmaId, id);
      if (d.iptalEdenId) throw new IsHatasi(409, 'iptal_edilmis', `${d.no} zaten ${d.iptalEdenNo} ile iptal edildi.`);
      if (d.iptalEdilenId) throw new IsHatasi(409, 'iptal_evraki', `${d.no} bir iptal evrakı; iptal edilemez.`);
      if (FINANS_EVRAK_TURLERI[d.tur].grup === 'bordro') {
        throw new IsHatasi(409, 'bordro_iptal', 'Çek/senet bordroları iptal edilemez; çekin durumunu ters bordroyla (ör. çıkış, tahsil) düzeltin.');
      }
      const ters = await evrakIsle(tx, yetki, firmaId, {
        tur: d.tur, tarih: bugunIst(), belgeNo: d.no, aciklama: `${d.no} iptali`,
        satirlar: d.satirlar.map((s) =>
          ({ hesapId: s.hesapId ?? undefined, cariId: s.cariId ?? undefined, borc: s.alacak, alacak: s.borc, vade: s.vade ?? undefined, aciklama: `${d.no} iptali` })),
      }, id);
      await tx`UPDATE erp.finans_evrak SET iptal_eden_id = ${ters.id} WHERE id = ${id}`;
      return evrakDetay(tx, firmaId, id);
    });
  });

  // ---------------------------------------------------------------- Çek / senet
  app.get('/firmalar/:firmaId/finans/cekler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const f = z.object({ acik: z.enum(['1', '0']).optional(), yon: z.enum(['alinan', 'verilen']).optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT cs.id, cs.tur, cs.yon, cs.no, cs.banka, cs.sube, cs.hesap_no AS "hesapNo", cs.kesideci, cs.tutar::float8, cs.vade::text, cs.durum,
             cs.cari_id AS "cariId", c.unvan AS "cariUnvan", cs.son_cari_id AS "sonCariId", sc.unvan AS "sonCariUnvan",
             ge.id AS "girisEvrakId", ge.no AS "girisEvrakNo", ge.tarih::text AS "girisTarihi", se.id AS "sonEvrakId", se.no AS "sonEvrakNo"
      FROM erp.cek_senet cs LEFT JOIN erp.cari c ON c.id = cs.cari_id LEFT JOIN erp.cari sc ON sc.id = cs.son_cari_id
      JOIN erp.finans_evrak ge ON ge.id = cs.giris_evrak_id JOIN erp.finans_evrak se ON se.id = cs.son_evrak_id
      WHERE cs.firma_id = ${firmaId} ${f.acik === '1' ? tx`AND cs.durum = 'portfoy'` : tx``} ${f.yon ? tx`AND cs.yon = ${f.yon}` : tx``}
      ORDER BY cs.vade, cs.no`);
  });

  // ---------------------------------------------------------------- Vadeli hareketler, Ba-Bs
  app.get('/firmalar/:firmaId/finans/vadeli', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const { cariId } = z.object({ cariId: z.preprocess(bos, z.string().uuid().optional()) }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const hs = await tx`SELECT h.id, h.cari_id AS "cariId", h.tarih::text, h.vade::text, h.borc::float8, h.alacak::float8
        FROM erp.cari_hareket h WHERE h.firma_id = ${firmaId} ${cariId ? tx`AND h.cari_id = ${cariId}` : tx``}`;
      const kalemler = acikKalemler(hs as never, bugunIst());
      const ek = new Map((await tx`SELECT h.id, h.belge_turu AS "belgeTuru", h.belge_no AS "belgeNo", h.aciklama, c.kod AS "cariKod", c.unvan AS "cariUnvan"
        FROM erp.cari_hareket h JOIN erp.cari c ON c.id = h.cari_id WHERE h.id = ANY(${kalemler.map((k) => k.id)}::uuid[])`).map((r) => [r.id, r]));
      return kalemler.map((k) => ({ ...k, ...ek.get(k.id), id: k.id }));
    });
  });

  app.get('/firmalar/:firmaId/finans/babs', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const q = z.object({ ay: z.string().regex(/^\d{4}-\d{2}$/), esik: z.coerce.number().nonnegative().default(5000) }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const faturalar = await tx`SELECT cari_id AS "cariId", yon, tarih::text, ara_toplam::float8 AS matrah, durum = 'iptal' AS iptal
        FROM erp.fatura WHERE firma_id = ${firmaId} AND to_char(tarih, 'YYYY-MM') = ${q.ay}`;
      const satirlar = babsHesapla(faturalar as never, q.ay, q.esik);
      const c = new Map((await tx`SELECT id, kod, unvan, vergi_no AS "vergiNo", coalesce(kart->>'mutabakatEposta', eposta) AS eposta,
          coalesce((kart->>'babsMuaf')::boolean, false) AS muaf FROM erp.cari WHERE id = ANY(${satirlar.map((s) => s.cariId)}::uuid[])`).map((r) => [r.id, r]));
      return satirlar.filter((s) => !c.get(s.cariId)?.muaf).map((s) => ({ ...s, cariKod: c.get(s.cariId)?.kod, cariUnvan: c.get(s.cariId)?.unvan, vergiNo: c.get(s.cariId)?.vergiNo ?? null, eposta: c.get(s.cariId)?.eposta ?? null }));
    });
  });
}
