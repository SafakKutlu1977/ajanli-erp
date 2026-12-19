import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import {
  irsaliyeNo, plakaDuzenle, sevkiyatNo, tcknGecerli, teslimSonrasiDurum, toplamaListesi, ublIrsaliyeXml,
} from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, izinVarMi, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { irsaliyeDetay, irsaliyeNumarasi } from './irsaliye.js';
import { hareketYaz } from './stok.js';
import { wmsSevkCikisi, wmsSevkIptali, wmsToplamaEngeli } from './wms.js';
import { entegratorGetir, type EntegratorFabrikasi } from './fatura.js';
import { entegratorOlustur, type GonderimSonucu } from '../efatura/entegrator.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bosuNullYap = (v: unknown) => (v === '' || v === null ? undefined : v);
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const saatIst = () => new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Istanbul' });
const metin = (en: number) => z.preprocess(bosuNullYap, z.string().trim().max(en).optional());

const plaka = z.preprocess(bosuNullYap, z.string().transform((p, c) => {
  const d = plakaDuzenle(p);
  if (!d) { c.addIssue({ code: 'custom', message: 'Plaka geçersiz (ör. 34 ABC 123)' }); return z.NEVER; }
  return d;
}).optional());
const tckn = z.preprocess(bosuNullYap, z.string().trim().refine(tcknGecerli, 'Şoförün T.C. kimlik numarası geçersiz').optional());

const aracGirdisi = z.object({
  plaka: plaka.refine((p) => !!p, 'Plaka girilmeli'),
  ad: metin(100), soforAd: metin(100), soforTckn: tckn,
  kapasiteKg: z.preprocess(bosuNullYap, z.coerce.number().positive().optional()),
  aktif: z.boolean().default(true),
});

const planGirdisi = z.object({
  planTarihi: z.preprocess(bosuNullYap, z.string().date().optional()),
  aracId: z.preprocess(bosuNullYap, z.string().uuid().optional()),
  teslimAdresi: metin(500), il: metin(50), ilce: metin(50), aciklama: metin(500),
  satirlar: z.array(z.object({ satirId: z.string().uuid(), miktar: z.coerce.number().nonnegative() })).max(200).optional(),
});

const BASLIK = `sv.id, sv.no, sv.irsaliye_no AS "irsaliyeNo", sv.ettn, sv.durum, sv.plan_tarihi::text AS "planTarihi",
  sv.siparis_id AS "siparisId", s.no AS "siparisNo", sv.cari_id AS "cariId", c.unvan AS "cariUnvan",
  sv.depo_id AS "depoId", d.ad AS "depoAdi", sv.arac_id AS "aracId", sv.plaka, sv.sofor_ad AS "soforAd",
  sv.sofor_tckn AS "soforTckn", sv.teslim_adresi AS "teslimAdresi", sv.il, sv.ilce, sv.aciklama,
  sv.sevk_zamani AS "sevkZamani", sv.teslim_zamani AS "teslimZamani", sv.teslim_alan AS "teslimAlan",
  sv.e_durum AS "eDurum", sv.entegrator, sv.entegrator_mesaj AS "entegratorMesaj", sv.olusturma_zamani AS "olusturmaZamani",
  (c.eirsaliye_etiket IS NOT NULL) AS "eIrsaliye",
  (SELECT i.id FROM erp.irsaliye i WHERE i.sevkiyat_id = sv.id) AS "irsaliyeId",
  (SELECT i.no FROM erp.irsaliye i WHERE i.sevkiyat_id = sv.id) AS "irsaliyeBelgeNo",
  (SELECT count(*)::int FROM erp.sevkiyat_satir x WHERE x.sevkiyat_id = sv.id) AS "satirSayisi",
  (SELECT coalesce(sum(x.miktar), 0)::float8 FROM erp.sevkiyat_satir x WHERE x.sevkiyat_id = sv.id) AS "toplamMiktar"`;

const KAYNAK = (tx: TxSql) => tx`erp.sevkiyat sv JOIN erp.siparis s ON s.id = sv.siparis_id
  JOIN erp.cari c ON c.id = sv.cari_id JOIN erp.depo d ON d.id = sv.depo_id`;

export async function sevkiyatDetay(tx: TxSql, firmaId: string, id: string) { return detay(tx, firmaId, id); }

async function detay(tx: TxSql, firmaId: string, id: string) {
  const [sv] = await tx`SELECT ${tx.unsafe(BASLIK)} FROM ${KAYNAK(tx)} WHERE sv.id = ${id} AND sv.firma_id = ${firmaId}`;
  if (!sv) throw bulunamadi('Sevkiyat');
  const satirlar = await tx`
    SELECT x.id, x.sira, x.siparis_satir_id AS "siparisSatirId", x.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi",
           u.birim, u.barkod, u.raf_reyon AS "rafReyon", x.miktar::float8 AS miktar, x.toplanan::float8 AS toplanan,
           coalesce((SELECT sum(h.yon * h.miktar) FROM erp.stok_hareket h WHERE h.depo_id = ${sv.depoId} AND h.urun_id = x.urun_id), 0)::float8 AS stok
    FROM erp.sevkiyat_satir x JOIN erp.urun u ON u.id = x.urun_id
    WHERE x.sevkiyat_id = ${id} ORDER BY x.sira`;
  return { ...sv, satirlar };
}

async function sevkiyatKilitle(tx: TxSql, firmaId: string, id: string) {
  const [sv] = await tx`SELECT id, no, durum, siparis_id, depo_id, cari_id FROM erp.sevkiyat
    WHERE id = ${id} AND firma_id = ${firmaId} FOR UPDATE`;
  if (!sv) throw bulunamadi('Sevkiyat');
  return sv as { id: string; no: string; durum: string; siparis_id: string; depo_id: string; cari_id: string };
}

function durumGerekli(sv: { durum: string }, izinli: string[], islem: string) {
  if (!izinli.includes(sv.durum)) throw new IsHatasi(409, 'gecersiz_durum', `Bu sevkiyat ${islem} için uygun durumda değil.`);
}

/** Sipariş satırının henüz teslim edilmemiş ve açık bir sevkiyata da bağlanmamış miktarı. */
export async function planlanabilirMiktarlar(tx: TxSql, siparisId: string, haricSevkiyat?: string) {
  return tx<{ id: string; sira: number; urun_id: string; urun_ad: string; miktar: number; teslim: number; planli: number }[]>`
    SELECT ss.id, ss.sira, ss.urun_id, u.ad AS urun_ad, ss.miktar::float8 AS miktar, ss.teslim_miktar::float8 AS teslim,
           coalesce((SELECT sum(x.miktar) FROM erp.sevkiyat_satir x JOIN erp.sevkiyat sv ON sv.id = x.sevkiyat_id
                     WHERE x.siparis_satir_id = ss.id AND sv.durum IN ('planlandi', 'toplandi')
                       ${haricSevkiyat ? tx`AND sv.id <> ${haricSevkiyat}` : tx``}), 0)::float8 AS planli
    FROM erp.siparis_satir ss JOIN erp.urun u ON u.id = ss.urun_id
    WHERE ss.siparis_id = ${siparisId} ORDER BY ss.sira`;
}

const yuvarla3 = (n: number) => Math.round(n * 1000) / 1000;

/** Aktif bir TMS seferindeki sevkiyat sefer ekranından yönetilir. */
export async function seferEngeli(tx: TxSql, sevkiyatId: string, islem: string): Promise<void> {
  const [s] = await tx`SELECT s.no FROM erp.tms_durak d JOIN erp.tms_sefer s ON s.id = d.sefer_id
    WHERE d.sevkiyat_id = ${sevkiyatId} AND s.durum NOT IN ('tamamlandi', 'iptal') LIMIT 1`;
  if (s) throw new IsHatasi(409, 'gecersiz_durum', `Bu sevkiyat ${s.no} seferinde. Sefer ekranından ${islem}.`);
}

/** Teslim kaydı; TMS durağı teslim edilince de çağrılır. */
export async function sevkiyatiTeslimEt(tx: TxSql, yetki: Yetki, firmaId: string, id: string, teslimAlan: string) {
  const sv = await sevkiyatKilitle(tx, firmaId, id);
  durumGerekli(sv, ['yolda'], 'teslim');
  await tx`UPDATE erp.sevkiyat SET durum = 'teslim_edildi', teslim_zamani = now(), teslim_alan = ${teslimAlan} WHERE id = ${id}`;
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'sevkiyat', kayitId: id,
    onceki: { durum: sv.durum }, sonraki: { durum: 'teslim_edildi', teslimAlan }, olay: 'SevkiyatTeslimEdildi' });
  return detay(tx, firmaId, id);
}

export interface YolaCikisGirdisi { aracId?: string; plaka?: string; soforAd?: string; soforTckn?: string }

/**
 * Yola çıkış: stok düşülür, sipariş teslim miktarı artar, irsaliye numarası ve XML'i üretilir,
 * sevk alanında bekleyen mal lokasyon defterinden düşülür. TMS seferi de bu fonksiyonu çağırır.
 */
export async function sevkiyatiYolaCikar(tx: TxSql, yetki: Yetki, firmaId: string, id: string, g: YolaCikisGirdisi, s0: { seferden?: boolean } = {}) {
  if (!s0.seferden) await seferEngeli(tx, id, 'yola çıkarın');
  const sv = await sevkiyatKilitle(tx, firmaId, id);
  durumGerekli(sv, ['toplandi'], 'yola çıkış');
  const [s] = await tx`SELECT id, no, tarih::text AS tarih, durum FROM erp.siparis WHERE id = ${sv.siparis_id} FOR UPDATE`;
  if (!['onaylandi', 'kismi'].includes(s.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Sipariş artık sevk edilebilir durumda değil.');

  // Araç ve şoför: girdi > seçilen araç > planlamadaki bilgi
  const [mevcut] = await tx`SELECT arac_id, plaka, sofor_ad, sofor_tckn FROM erp.sevkiyat WHERE id = ${id}`;
  let arac = { id: mevcut.arac_id as string | null, plaka: mevcut.plaka as string | null, soforAd: mevcut.sofor_ad as string | null, soforTckn: mevcut.sofor_tckn as string | null };
  if (g.aracId) {
    const [a] = await tx`SELECT id, plaka, sofor_ad, sofor_tckn FROM erp.arac WHERE id = ${g.aracId} AND firma_id = ${firmaId} AND aktif`;
    if (!a) throw bulunamadi('Araç');
    arac = { id: a.id, plaka: a.plaka, soforAd: a.sofor_ad, soforTckn: a.sofor_tckn };
  }
  arac = { ...arac, plaka: g.plaka ?? arac.plaka, soforAd: g.soforAd ?? arac.soforAd, soforTckn: g.soforTckn ?? arac.soforTckn };
  if (!arac.plaka) throw new IsHatasi(400, 'gecersiz_girdi', 'Yola çıkış için araç ya da plaka girin.');

  const [firma] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce, irsaliye_on_eki FROM erp.firma WHERE id = ${firmaId}`;
  const [cari] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce, eirsaliye_etiket FROM erp.cari WHERE id = ${sv.cari_id}`;
  const eIrsaliye = !!(firma.irsaliye_on_eki && cari.eirsaliye_etiket);
  if (eIrsaliye) {
    if (!arac.soforAd || !arac.soforTckn) throw new IsHatasi(400, 'gecersiz_girdi', 'e-İrsaliye için şoförün adı ve T.C. kimlik numarası gerekir.');
    if (!cari.vergi_no) throw new IsHatasi(400, 'gecersiz_girdi', 'Carinin vergi ya da TC kimlik numarası eksik.');
  }

  const satirlar = await tx<{ id: string; sira: number; siparis_satir_id: string; urun_id: string; miktar: number; toplanan: number | null;
    kod: string; ad: string; birim: string; kritik_stok: string; bakiye_kontrolu: boolean; siparis_sira: number }[]>`
    SELECT x.id, x.sira, x.siparis_satir_id, x.urun_id, x.miktar::float8 AS miktar, x.toplanan::float8 AS toplanan,
           u.kod, u.ad, u.birim, u.kritik_stok, u.bakiye_kontrolu, ss.sira AS siparis_sira
    FROM erp.sevkiyat_satir x JOIN erp.urun u ON u.id = x.urun_id JOIN erp.siparis_satir ss ON ss.id = x.siparis_satir_id
    WHERE x.sevkiyat_id = ${id} ORDER BY x.sira`;
  const sevk = satirlar.map((x) => ({ ...x, adet: x.toplanan ?? x.miktar })).filter((x) => x.adet > 0);
  if (!sevk.length) throw new IsHatasi(400, 'gecersiz_girdi', 'Sevk edilecek toplanmış ürün yok.');

  // Her yola çıkış bir satış irsaliyesi olur; e-İrsaliye ön eki varsa GİB numarası alır.
  const irTarih = bugunIst();
  const ir = await irsaliyeNumarasi(tx, firmaId, 'satis', irTarih);
  const no: string | null = ir.gib ? ir.no : null;
  const irSira: number | null = ir.gib ? ir.sira : null;
  const [irs] = await tx`
    INSERT INTO erp.irsaliye (firma_id, yon, sira, no, tarih, cari_id, siparis_id, depo_id, sevkiyat_id, plaka, sofor_ad, sofor_tckn,
                              teslim_adresi, olusturan)
    SELECT ${firmaId}, 'satis', ${ir.sira}, ${ir.no}, ${irTarih}, ${sv.cari_id}, ${s.id}, ${sv.depo_id}, ${id}, ${arac.plaka},
           ${arac.soforAd}, ${arac.soforTckn}, sv.teslim_adresi, ${yetki.kullaniciId}
    FROM erp.sevkiyat sv WHERE sv.id = ${id}
    RETURNING id`;
  for (const [i, x] of sevk.entries()) {
    await tx`INSERT INTO erp.irsaliye_satir (irsaliye_id, firma_id, sira, siparis_satir_id, urun_id, miktar)
      VALUES (${irs.id}, ${firmaId}, ${i + 1}, ${x.siparis_satir_id}, ${x.urun_id}, ${x.adet})`;
  }

  for (const x of sevk) {
    await hareketYaz(tx, yetki, firmaId, {
      depoId: sv.depo_id, urun: { id: x.urun_id, kod: x.kod, ad: x.ad, kritik_stok: x.kritik_stok, bakiye_kontrolu: x.bakiye_kontrolu },
      tur: 'sevk', yon: -1, miktar: x.adet, belgeNo: ir.no, aciklama: `${s.no} sevkiyat ${sv.no}`, siparisId: s.id, sevkiyatId: id, irsaliyeId: irs.id,
    });
    const [ss] = await tx`UPDATE erp.siparis_satir SET teslim_miktar = teslim_miktar + ${x.adet}
      WHERE id = ${x.siparis_satir_id} AND teslim_miktar + ${x.adet} <= miktar RETURNING id`;
    if (!ss) throw new IsHatasi(409, 'cakisma', `${x.ad} için sipariş miktarı aşılıyor.`);
  }
  const tum = await tx`SELECT miktar::float8 AS miktar, teslim_miktar::float8 AS "teslimMiktar" FROM erp.siparis_satir WHERE siparis_id = ${s.id}`;
  await tx`UPDATE erp.siparis SET durum = ${teslimSonrasiDurum(tum as never)} WHERE id = ${s.id}`;

  const [ust] = await tx`SELECT ettn, teslim_adresi, il, ilce, aciklama FROM erp.sevkiyat WHERE id = ${id}`;
  const tarih = bugunIst(); const saat = saatIst();
  const xml = no ? ublIrsaliyeXml({
    no, ettn: ust.ettn, tarih, saat, notlar: [ust.aciklama, `Sevkiyat: ${sv.no}`].filter(Boolean),
    siparis: { no: s.no, tarih: s.tarih },
    gonderici: { vknTckn: firma.vergi_no, unvan: firma.unvan, vergiDairesi: firma.vergi_dairesi, adres: firma.adres, il: firma.il, ilce: firma.ilce },
    alici: { vknTckn: cari.vergi_no ?? '11111111111', unvan: cari.unvan, vergiDairesi: cari.vergi_dairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce },
    teslimAdresi: { adres: ust.teslim_adresi, il: ust.il, ilce: ust.ilce },
    sevk: { tarih, saat, plaka: arac.plaka, sofor: arac.soforAd && arac.soforTckn ? { ad: arac.soforAd, tckn: arac.soforTckn } : null },
    satirlar: sevk.map((x, i) => ({ sira: i + 1, urunKodu: x.kod, urunAdi: x.ad, miktar: x.adet, birim: x.birim, siparisSatirSira: x.siparis_sira })),
  }) : null;

  await tx`UPDATE erp.sevkiyat SET durum = 'yolda', sevk_zamani = now(), arac_id = ${arac.id}, plaka = ${arac.plaka},
    sofor_ad = ${arac.soforAd}, sofor_tckn = ${arac.soforTckn}, irsaliye_no = ${no}, irsaliye_sira = ${irSira},
    xml = ${xml}, e_durum = ${eIrsaliye ? 'hazir' : null} WHERE id = ${id}`;
  if (xml) await tx`UPDATE erp.irsaliye SET xml = ${xml}, ettn = ${ust.ettn} WHERE id = ${irs.id}`;
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'sevkiyat', kayitId: id,
    onceki: { durum: sv.durum }, sonraki: { durum: 'yolda', irsaliyeNo: no, plaka: arac.plaka }, olay: 'SevkiyatYolaCikti' });
  await wmsSevkCikisi(tx, yetki, firmaId, id);
  return detay(tx, firmaId, id);
}

export function sevkiyatRotalari(fabrika: EntegratorFabrikasi = entegratorOlustur) {
  return async (app: FastifyInstance): Promise<void> => {
    // ------------------------------------------------------------ Araçlar
    app.get('/firmalar/:firmaId/araclar', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
      return app.baglamla(istek, (tx) => tx`
        SELECT a.id, a.plaka, a.ad, a.sofor_ad AS "soforAd", a.sofor_tckn AS "soforTckn", a.kapasite_kg::float8 AS "kapasiteKg", a.aktif,
               (SELECT count(*)::int FROM erp.sevkiyat sv WHERE sv.arac_id = a.id AND sv.durum = 'yolda') AS "yoldaSevkiyat"
        FROM erp.arac a WHERE a.firma_id = ${firmaId} ORDER BY a.aktif DESC, a.plaka`);
    });

    const aracYaz = async (istek: Parameters<typeof app.baglamla>[0], firmaId: string, id: string | undefined) => {
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const g = aracGirdisi.parse(istek.body);
      return app.baglamla(istek, async (tx) => {
        const [cakisan] = await tx`SELECT id FROM erp.arac WHERE firma_id = ${firmaId} AND plaka = ${g.plaka!} ${id ? tx`AND id <> ${id}` : tx``}`;
        if (cakisan) throw new IsHatasi(409, 'cakisma', 'Bu plaka zaten kayıtlı.');
        const deger = { plaka: g.plaka!, ad: g.ad ?? null, sofor_ad: g.soforAd ?? null, sofor_tckn: g.soforTckn ?? null,
          kapasite_kg: g.kapasiteKg ?? null, aktif: g.aktif };
        const [a] = id
          ? await tx`UPDATE erp.arac SET ${tx(deger)} WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`
          : await tx`INSERT INTO erp.arac ${tx({ ...deger, firma_id: firmaId })} RETURNING id`;
        if (!a) throw bulunamadi('Araç');
        await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'arac', kayitId: a.id, sonraki: deger });
        return { id: a.id, ...g };
      });
    };
    app.post('/firmalar/:firmaId/araclar', async (istek, yanit) => {
      const { firmaId } = firmaParam.parse(istek.params);
      return yanit.status(201).send(await aracYaz(istek, firmaId, undefined));
    });
    app.put('/firmalar/:firmaId/araclar/:id', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      return aracYaz(istek, firmaId, id);
    });

    // ------------------------------------------------------------ Sevkiyatlar
    app.get('/firmalar/:firmaId/sevkiyatlar', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      const f = z.object({ durum: z.string().optional(), siparisId: z.string().uuid().optional() }).parse(istek.query);
      firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
      return app.baglamla(istek, (tx) => tx`
        SELECT ${tx.unsafe(BASLIK)} FROM ${KAYNAK(tx)}
        WHERE sv.firma_id = ${firmaId}
          ${f.durum ? tx`AND sv.durum = ANY(${f.durum.split(',')}::text[])` : tx``}
          ${f.siparisId ? tx`AND sv.siparis_id = ${f.siparisId}` : tx``}
        ORDER BY sv.plan_tarihi DESC, sv.sira DESC LIMIT 500`);
    });

    app.get('/firmalar/:firmaId/sevkiyatlar/:id', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
      return app.baglamla(istek, (tx) => detay(tx, firmaId, id));
    });

    /** Bekleyen (planlanmış) sevkiyatların ürün bazında birleşik toplama listesi, raf sırasıyla. */
    app.get('/firmalar/:firmaId/toplama-listesi', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      const f = z.object({ depoId: z.string().uuid().optional() }).parse(istek.query);
      firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
      const kalemler = await app.baglamla(istek, (tx) => tx`
        SELECT x.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, u.raf_reyon AS "rafReyon",
               x.miktar::float8 AS miktar, sv.no AS "sevkiyatNo", c.unvan AS cari
        FROM erp.sevkiyat_satir x JOIN erp.sevkiyat sv ON sv.id = x.sevkiyat_id
        JOIN erp.urun u ON u.id = x.urun_id JOIN erp.cari c ON c.id = sv.cari_id
        WHERE sv.firma_id = ${firmaId} AND sv.durum = 'planlandi' ${f.depoId ? tx`AND sv.depo_id = ${f.depoId}` : tx``}`);
      return toplamaListesi(kalemler as never);
    });

    app.post('/firmalar/:firmaId/siparisler/:id/sevkiyat', async (istek, yanit) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const g = planGirdisi.parse(istek.body ?? {});
      const sonuc = await app.baglamla(istek, async (tx) => {
        const [s] = await tx`SELECT s.id, s.tur, s.no, s.durum, s.depo_id, s.cari_id, c.adres, c.il, c.ilce
          FROM erp.siparis s JOIN erp.cari c ON c.id = s.cari_id WHERE s.id = ${id} AND s.firma_id = ${firmaId} FOR UPDATE OF s`;
        if (!s) throw bulunamadi('Sipariş');
        if (s.tur !== 'satis') throw new IsHatasi(400, 'gecersiz_girdi', 'Sevkiyat yalnızca satış siparişinden planlanır.');
        if (!['onaylandi', 'kismi'].includes(s.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Sevkiyat için sipariş onaylı olmalı.');

        const satirlar = await planlanabilirMiktarlar(tx, id);
        const istenen = g.satirlar
          ? g.satirlar.filter((x) => x.miktar > 0)
          : satirlar.map((x) => ({ satirId: x.id, miktar: yuvarla3(x.miktar - x.teslim - x.planli) })).filter((x) => x.miktar > 0);
        if (!istenen.length) throw new IsHatasi(409, 'gecersiz_durum', 'Sevk edilecek kalan miktar yok.');
        const kalemler = istenen.map((t) => {
          const x = satirlar.find((y) => y.id === t.satirId);
          if (!x) throw bulunamadi('Sipariş satırı');
          const kalan = yuvarla3(x.miktar - x.teslim - x.planli);
          if (t.miktar > kalan + 1e-9) throw new IsHatasi(400, 'gecersiz_girdi', `${x.urun_ad} için en fazla ${kalan} planlanabilir.`);
          return { ...t, urunId: x.urun_id };
        });

        let arac: { id: string; plaka: string; sofor_ad: string | null; sofor_tckn: string | null } | undefined;
        if (g.aracId) {
          [arac] = await tx`SELECT id, plaka, sofor_ad, sofor_tckn FROM erp.arac WHERE id = ${g.aracId} AND firma_id = ${firmaId} AND aktif`;
          if (!arac) throw bulunamadi('Araç');
        }
        await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':sevkiyat'}, 0))`;
        const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.sevkiyat WHERE firma_id = ${firmaId}`;
        const planTarihi = g.planTarihi ?? bugunIst();
        const [sv] = await tx`
          INSERT INTO erp.sevkiyat (firma_id, sira, no, siparis_id, cari_id, depo_id, plan_tarihi, arac_id, plaka, sofor_ad, sofor_tckn,
                                    teslim_adresi, il, ilce, aciklama, olusturan)
          VALUES (${firmaId}, ${sira}, ${sevkiyatNo(Number(planTarihi.slice(0, 4)), sira)}, ${id}, ${s.cari_id}, ${s.depo_id}, ${planTarihi},
                  ${arac?.id ?? null}, ${arac?.plaka ?? null}, ${arac?.sofor_ad ?? null}, ${arac?.sofor_tckn ?? null},
                  ${g.teslimAdresi ?? s.adres ?? null}, ${g.il ?? s.il ?? null}, ${g.ilce ?? s.ilce ?? null}, ${g.aciklama ?? null}, ${yetki.kullaniciId})
          RETURNING id`;
        await tx`INSERT INTO erp.sevkiyat_satir ${tx(kalemler.map((k, i) => ({
          sevkiyat_id: sv.id, firma_id: firmaId, sira: i + 1, siparis_satir_id: k.satirId, urun_id: k.urunId, miktar: k.miktar,
        })))}`;
        const d = await detay(tx, firmaId, sv.id);
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'sevkiyat', kayitId: sv.id, sonraki: d, olay: 'SevkiyatPlanlandi' });
        return d;
      });
      return yanit.status(201).send(sonuc);
    });

    /** Toplama: okutulan/sayılan miktarlar kaydedilir. Eksik toplanan kalem eksik sevk edilir. */
    app.post('/firmalar/:firmaId/sevkiyatlar/:id/topla', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const g = z.object({
        satirlar: z.array(z.object({ satirId: z.string().uuid(), toplanan: z.coerce.number().nonnegative() })).min(1).max(200),
      }).parse(istek.body);
      return app.baglamla(istek, async (tx) => {
        const sv = await sevkiyatKilitle(tx, firmaId, id);
        durumGerekli(sv, ['planlandi', 'toplandi'], 'toplama');
        await wmsToplamaEngeli(tx, id);
        const satirlar = await tx`SELECT x.id, x.miktar::float8 AS miktar, u.ad FROM erp.sevkiyat_satir x JOIN erp.urun u ON u.id = x.urun_id
          WHERE x.sevkiyat_id = ${id}`;
        for (const t of g.satirlar) {
          const x = satirlar.find((y) => y.id === t.satirId);
          if (!x) throw bulunamadi('Sevkiyat satırı');
          if (t.toplanan > x.miktar + 1e-9) throw new IsHatasi(400, 'gecersiz_girdi', `${x.ad} için en fazla ${x.miktar} toplanabilir.`);
          await tx`UPDATE erp.sevkiyat_satir SET toplanan = ${t.toplanan} WHERE id = ${x.id}`;
        }
        const [{ toplam }] = await tx`SELECT coalesce(sum(toplanan), 0)::float8 AS toplam FROM erp.sevkiyat_satir WHERE sevkiyat_id = ${id}`;
        if (toplam <= 0) throw new IsHatasi(400, 'gecersiz_girdi', 'Hiç ürün toplanmadı.');
        await tx`UPDATE erp.sevkiyat SET durum = 'toplandi' WHERE id = ${id}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'sevkiyat', kayitId: id,
          onceki: { durum: sv.durum }, sonraki: { durum: 'toplandi', satirlar: g.satirlar }, olay: 'SevkiyatToplandi' });
        return detay(tx, firmaId, id);
      });
    });

    /** Yola çıkış: stok düşülür, sipariş teslim miktarı artar, irsaliye numarası ve XML'i üretilir. */
    app.post('/firmalar/:firmaId/sevkiyatlar/:id/yola-cikar', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki: Yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      if (!izinVarMi(yetki, firmaId, 'stok.yaz')) throw new IsHatasi(403, 'yasak', 'Sevkiyat için stok yazma yetkisi gerekir.');
      const g = z.object({ aracId: z.preprocess(bosuNullYap, z.string().uuid().optional()), plaka, soforAd: metin(100), soforTckn: tckn })
        .parse(istek.body ?? {});
      return app.baglamla(istek, (tx) => sevkiyatiYolaCikar(tx, yetki, firmaId, id, g));
    });

    app.post('/firmalar/:firmaId/sevkiyatlar/:id/teslim', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const g = z.object({ teslimAlan: z.string().trim().min(2, 'Teslim alan kişiyi yazın').max(100) }).parse(istek.body);
      return app.baglamla(istek, async (tx) => {
        await seferEngeli(tx, id, 'teslimini kaydedin');
        return sevkiyatiTeslimEt(tx, yetki, firmaId, id, g.teslimAlan);
      });
    });

    app.post('/firmalar/:firmaId/sevkiyatlar/:id/iptal', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      return app.baglamla(istek, async (tx) => {
        await seferEngeli(tx, id, 'çıkarın ya da seferi iptal edin');
        const sv = await sevkiyatKilitle(tx, firmaId, id);
        durumGerekli(sv, ['planlandi', 'toplandi'], 'iptal');
        await wmsSevkIptali(tx, yetki, firmaId, id);
        await tx`UPDATE erp.sevkiyat SET durum = 'iptal' WHERE id = ${id}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'sevkiyat', kayitId: id,
          onceki: { durum: sv.durum }, sonraki: { durum: 'iptal' }, olay: 'SevkiyatIptalEdildi' });
        return detay(tx, firmaId, id);
      });
    });

    app.get('/firmalar/:firmaId/sevkiyatlar/:id/xml', async (istek, yanit) => {
      const { firmaId, id } = idParam.parse(istek.params);
      firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
      const [sv] = await app.baglamla(istek, (tx) => tx`SELECT irsaliye_no, xml FROM erp.sevkiyat WHERE id = ${id} AND firma_id = ${firmaId}`);
      if (!sv?.xml) throw bulunamadi('İrsaliye XML');
      return yanit.type('application/xml; charset=utf-8').header('content-disposition', `attachment; filename="${sv.irsaliye_no}.xml"`).send(sv.xml);
    });

    // ------------------------------------------------------------ e-İrsaliye gönderimi
    const sonucuYaz = (istek: Parameters<typeof app.baglamla>[0], yetki: Yetki, firmaId: string, id: string, s: GonderimSonucu, ad: string) =>
      app.baglamla(istek, async (tx) => {
        await tx`UPDATE erp.sevkiyat SET e_durum = ${s.durum}, entegrator = ${ad}, entegrator_mesaj = ${s.mesaj},
          gonderim_zamani = coalesce(gonderim_zamani, now()) WHERE id = ${id}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'sevkiyat', kayitId: id,
          sonraki: { eDurum: s.durum, mesaj: s.mesaj }, olay: s.durum === 'hata' ? 'IrsaliyeGonderimHatasi' : 'IrsaliyeDurumuDegisti' });
        return detay(tx, firmaId, id);
      });

    app.post('/firmalar/:firmaId/sevkiyatlar/:id/gonder', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const hazir = await app.baglamla(istek, async (tx) => {
        const [sv] = await tx`SELECT sv.e_durum, sv.irsaliye_no, sv.ettn, sv.xml, c.vergi_no, c.eirsaliye_etiket, fi.vergi_no AS gvkn
          FROM erp.sevkiyat sv JOIN erp.cari c ON c.id = sv.cari_id JOIN erp.firma fi ON fi.id = sv.firma_id
          WHERE sv.id = ${id} AND sv.firma_id = ${firmaId} FOR UPDATE OF sv`;
        if (!sv) throw bulunamadi('Sevkiyat');
        if (!sv.xml || !sv.e_durum) throw new IsHatasi(409, 'gecersiz_durum', 'Bu sevkiyatın gönderilecek e-İrsaliyesi yok.');
        if (!['hazir', 'hata'].includes(sv.e_durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Bu irsaliye zaten gönderildi.');
        const ayar = await entegratorGetir(tx, firmaId);
        await tx`UPDATE erp.sevkiyat SET e_durum = 'gonderiliyor' WHERE id = ${id}`;
        return { sv, ayar };
      });
      const entegrator = fabrika(hazir.ayar);
      let s: GonderimSonucu;
      try {
        s = await entegrator.irsaliyeGonder({ xml: hazir.sv.xml, ettn: hazir.sv.ettn, no: hazir.sv.irsaliye_no, gondericiVkn: hazir.sv.gvkn,
          gondericiEtiket: hazir.ayar.gondericiEtiket, aliciVkn: hazir.sv.vergi_no, aliciEtiket: hazir.sv.eirsaliye_etiket });
      } catch (e) {
        s = { durum: 'hata', mesaj: (e as Error).message };
      }
      return sonucuYaz(istek, yetki, firmaId, id, s, entegrator.ad);
    });

    // ------------------------------------------------------------ Sevkiyatsız irsaliyelerin e-İrsaliye gönderimi
    const irsSonucuYaz = (istek: Parameters<typeof app.baglamla>[0], yetki: Yetki, firmaId: string, id: string, s: GonderimSonucu, ad: string) =>
      app.baglamla(istek, async (tx) => {
        await tx`UPDATE erp.irsaliye SET e_durum = ${s.durum}, entegrator = ${ad}, entegrator_mesaj = ${s.mesaj},
          gonderim_zamani = coalesce(gonderim_zamani, now()) WHERE id = ${id}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'irsaliye', kayitId: id,
          sonraki: { eDurum: s.durum, mesaj: s.mesaj }, olay: s.durum === 'hata' ? 'IrsaliyeGonderimHatasi' : 'IrsaliyeDurumuDegisti' });
        return irsaliyeDetay(tx, firmaId, id);
      });
    const irsGetir = async (tx: TxSql, firmaId: string, id: string) => {
      const [i] = await tx`SELECT i.e_durum, i.sevkiyat_id, i.no, i.ettn, i.xml, c.vergi_no, c.eirsaliye_etiket, fi.vergi_no AS gvkn
        FROM erp.irsaliye i JOIN erp.cari c ON c.id = i.cari_id JOIN erp.firma fi ON fi.id = i.firma_id
        WHERE i.id = ${id} AND i.firma_id = ${firmaId} AND NOT i.iptal FOR UPDATE OF i`;
      if (!i) throw bulunamadi('İrsaliye');
      if (i.sevkiyat_id) throw new IsHatasi(409, 'gecersiz_durum', 'Sevkiyattan doğan irsaliye sevkiyat ekranından gönderilir.');
      return i;
    };

    app.post('/firmalar/:firmaId/irsaliyeler/:id/gonder', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const hazir = await app.baglamla(istek, async (tx) => {
        const i = await irsGetir(tx, firmaId, id);
        if (!i.xml || !i.e_durum) throw new IsHatasi(409, 'gecersiz_durum', 'Bu irsaliyenin gönderilecek e-İrsaliyesi yok.');
        if (!['hazir', 'hata'].includes(i.e_durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Bu irsaliye zaten gönderildi.');
        if (!i.eirsaliye_etiket) throw new IsHatasi(409, 'gecersiz_durum', 'Carinin e-İrsaliye posta kutusu etiketi yok.');
        const ayar = await entegratorGetir(tx, firmaId);
        await tx`UPDATE erp.irsaliye SET e_durum = 'gonderiliyor' WHERE id = ${id}`;
        return { i, ayar };
      });
      const entegrator = fabrika(hazir.ayar);
      let s: GonderimSonucu;
      try {
        s = await entegrator.irsaliyeGonder({ xml: hazir.i.xml, ettn: hazir.i.ettn, no: hazir.i.no, gondericiVkn: hazir.i.gvkn,
          gondericiEtiket: hazir.ayar.gondericiEtiket, aliciVkn: hazir.i.vergi_no, aliciEtiket: hazir.i.eirsaliye_etiket });
      } catch (e) {
        s = { durum: 'hata', mesaj: (e as Error).message };
      }
      return irsSonucuYaz(istek, yetki, firmaId, id, s, entegrator.ad);
    });

    app.post('/firmalar/:firmaId/irsaliyeler/:id/durum', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const hazir = await app.baglamla(istek, async (tx) => {
        const i = await irsGetir(tx, firmaId, id);
        if (!['gonderildi', 'gonderiliyor'].includes(i.e_durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Durumu sorgulanacak bir gönderim yok.');
        return { i, ayar: await entegratorGetir(tx, firmaId) };
      });
      const entegrator = fabrika(hazir.ayar);
      const s = await entegrator.irsaliyeDurumu({ ettn: hazir.i.ettn });
      return irsSonucuYaz(istek, yetki, firmaId, id, s, entegrator.ad);
    });

    app.post('/firmalar/:firmaId/sevkiyatlar/:id/durum', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const hazir = await app.baglamla(istek, async (tx) => {
        const [sv] = await tx`SELECT e_durum, ettn FROM erp.sevkiyat WHERE id = ${id} AND firma_id = ${firmaId}`;
        if (!sv) throw bulunamadi('Sevkiyat');
        if (!['gonderildi', 'gonderiliyor'].includes(sv.e_durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Durumu sorgulanacak bir gönderim yok.');
        return { sv, ayar: await entegratorGetir(tx, firmaId) };
      });
      const entegrator = fabrika(hazir.ayar);
      const s = await entegrator.irsaliyeDurumu({ ettn: hazir.sv.ettn });
      return sonucuYaz(istek, yetki, firmaId, id, s, entegrator.ad);
    });
  };
}
