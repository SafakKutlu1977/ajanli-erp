import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { belgeAyarHatasi, type TeklifFirmasi, epostaGecerliMi, satirTutari, teklifAcikMi, teklifEpostaKonusu, teklifHtml, teklifMetni, teklifNo, type TeklifDurumu } from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { satirlariHazirla, siparisOlustur } from './siparis.js';
import type { EpostaGonderici } from '../eposta.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const teklifParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

const teklifGirdisi = z.object({
  cariId: z.string().uuid(),
  depoId: z.string().uuid(),
  tarih: z.preprocess(bos, z.string().date().optional()),
  gecerlilikTarihi: z.preprocess(bos, z.string().date().optional()),
  teslimTarihi: z.preprocess(bos, z.string().date().optional()),
  aciklama: z.preprocess(bos, z.string().trim().max(1000).optional()),
  satirlar: z.array(z.object({
    urunId: z.string().uuid(),
    miktar: z.coerce.number().positive(),
    birimFiyat: z.preprocess(bos, z.coerce.number().nonnegative().optional()),
    iskontoOrani: z.preprocess(bos, z.coerce.number().min(0).max(100).optional()),
    kdvOrani: z.coerce.number().pipe(z.union([z.literal(0), z.literal(1), z.literal(10), z.literal(20)])).optional(),
  })).min(1, 'En az bir satır girilmeli').max(200),
}).refine((g) => !g.gecerlilikTarihi || g.gecerlilikTarihi >= (g.tarih ?? bugun()), { message: 'Geçerlilik tarihi teklif tarihinden önce olamaz.', path: ['gecerlilikTarihi'] });
type TeklifGirdisi = z.infer<typeof teklifGirdisi>;

const gonderGirdisi = z.object({
  kime: z.string().trim().refine(epostaGecerliMi, 'Geçerli bir e-posta adresi girin.'),
  bilgi: z.preprocess(bos, z.string().trim().refine(epostaGecerliMi, 'Bilgi adresi geçersiz.').optional()),
  not: z.preprocess(bos, z.string().trim().max(2000).optional()),
});

const BASLIK = `t.id, t.no, t.tarih::text AS tarih, t.gecerlilik_tarihi::text AS "gecerlilikTarihi", t.teslim_tarihi::text AS "teslimTarihi",
  t.durum, t.aciklama, t.red_nedeni AS "redNedeni", t.cari_id AS "cariId", c.unvan AS "cariUnvan", c.kod AS "cariKodu", c.eposta AS "cariEposta",
  t.depo_id AS "depoId", d.ad AS "depoAdi", t.siparis_id AS "siparisId", sp.no AS "siparisNo",
  t.ara_toplam::float8 AS "araToplam", t.kdv_toplam::float8 AS "kdvToplam", t.genel_toplam::float8 AS "genelToplam",
  t.olusturma_zamani AS "olusturmaZamani", t.sonuc_zamani AS "sonucZamani",
  (SELECT max(zaman) FROM erp.teklif_eposta e WHERE e.teklif_id = t.id) AS "sonGonderim"`;
const KAYNAK = `erp.teklif t JOIN erp.cari c ON c.id = t.cari_id JOIN erp.depo d ON d.id = t.depo_id LEFT JOIN erp.siparis sp ON sp.id = t.siparis_id`;

async function teklifGetir(tx: TxSql, firmaId: string, id: string) {
  const [t] = await tx`SELECT id, no, durum FROM erp.teklif WHERE id = ${id} AND firma_id = ${firmaId} FOR UPDATE`;
  if (!t) throw bulunamadi('Teklif');
  return t as { id: string; no: string; durum: TeklifDurumu };
}

function acikOlmali(t: { durum: TeklifDurumu }, islem: string) {
  if (!teklifAcikMi(t.durum)) throw new IsHatasi(409, 'gecersiz_durum', `Bu teklif ${islem} için uygun durumda değil.`);
}

interface TeklifSatiri { id: string; urunId: string; urunKodu: string; urunAdi: string; birim: string; miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: 0 | 1 | 10 | 20; tutar: number }
interface TeklifBasligi {
  id: string; no: string; tarih: string; gecerlilikTarihi: string | null; teslimTarihi: string | null; durum: TeklifDurumu;
  aciklama: string | null; cariId: string; cariUnvan: string; cariEposta: string | null; cariAdres: string | null; cariIl: string | null;
  depoId: string; araToplam: number; kdvToplam: number; genelToplam: number;
}

export async function teklifDetay(tx: TxSql, firmaId: string, id: string) {
  const [t] = await tx<TeklifBasligi[]>`SELECT ${tx.unsafe(BASLIK)}, c.adres AS "cariAdres", c.il AS "cariIl" FROM ${tx.unsafe(KAYNAK)}
    WHERE t.id = ${id} AND t.firma_id = ${firmaId}`;
  if (!t) throw bulunamadi('Teklif');
  const satirlar = await tx<TeklifSatiri[]>`
    SELECT ts.id, ts.sira, ts.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim,
           ts.miktar::float8 AS miktar, ts.birim_fiyat::float8 AS "birimFiyat", ts.iskonto_orani::float8 AS "iskontoOrani",
           ts.kdv_orani AS "kdvOrani", ts.tutar::float8 AS tutar
    FROM erp.teklif_satir ts JOIN erp.urun u ON u.id = ts.urun_id
    WHERE ts.teklif_id = ${id} ORDER BY ts.sira`;
  const epostalar = await tx`
    SELECT e.id, e.alici, e.bilgi, e.konu, e.zaman, k.ad_soyad AS gonderen
    FROM erp.teklif_eposta e LEFT JOIN erp.kullanici k ON k.id = e.gonderen
    WHERE e.teklif_id = ${id} ORDER BY e.zaman DESC`;
  const [firma] = await tx<TeklifFirmasi[]>`SELECT unvan, adres, il, vergi_dairesi AS "vergiDairesi", vergi_no AS "vergiNo",
    logo, telefon, eposta, web, belge_rengi AS "belgeRengi", teklif_kosullari AS "teklifKosullari", iban FROM erp.firma WHERE id = ${firmaId}`;
  return { ...t, satirlar, epostalar, firma, suresiDoldu: !!t.gecerlilikTarihi && t.gecerlilikTarihi < bugun() };
}

async function satirlariYaz(tx: TxSql, firmaId: string, teklifId: string, g: TeklifGirdisi) {
  const { satirlar, toplam } = await satirlariHazirla(tx, firmaId, { ...g, tur: 'satis' });
  await tx`INSERT INTO erp.teklif_satir ${tx(satirlar.map((x, i) => ({
    teklif_id: teklifId, firma_id: firmaId, sira: i + 1, urun_id: x.urunId, miktar: x.miktar, birim_fiyat: x.birimFiyat,
    iskonto_orani: x.iskontoOrani, kdv_orani: x.kdvOrani, tutar: satirTutari(x),
  })))}`;
  return toplam;
}

/** Satış teklifi rotaları. Yetki olarak sipariş izinleri kullanılır. */
export function teklifRotalari(eposta: EpostaGonderici | null) {
  return async (app: FastifyInstance): Promise<void> => {
    // ------------------------------------------------------------ Belge ayarları (logo, iletişim, renk, koşullar)
    app.get('/firmalar/:firmaId/belge-ayarlari', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
      return app.baglamla(istek, async (tx) => {
        const [a] = await tx`SELECT logo, telefon, eposta, web, belge_rengi AS "belgeRengi", teklif_kosullari AS "teklifKosullari", iban
          FROM erp.firma WHERE id = ${firmaId}`;
        return a;
      });
    });
    app.put('/firmalar/:firmaId/belge-ayarlari', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
      const bos = (v: unknown) => (typeof v === 'string' && !v.trim() ? null : v);
      const g = z.object({
        logo: z.preprocess(bos, z.string().max(420000).nullable()),
        telefon: z.preprocess(bos, z.string().trim().max(40).nullable()),
        eposta: z.preprocess(bos, z.string().trim().max(254).nullable()),
        web: z.preprocess(bos, z.string().trim().max(200).nullable()),
        belgeRengi: z.preprocess(bos, z.string().nullable()),
        teklifKosullari: z.preprocess(bos, z.string().trim().max(2000).nullable()),
        iban: z.preprocess(bos, z.string().trim().toUpperCase().max(40).nullable()),
      }).parse(istek.body);
      const h = belgeAyarHatasi(g);
      if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
      return app.baglamla(istek, async (tx) => {
        await tx`UPDATE erp.firma SET logo = ${g.logo}, telefon = ${g.telefon}, eposta = ${g.eposta}, web = ${g.web},
          belge_rengi = ${g.belgeRengi}, teklif_kosullari = ${g.teklifKosullari}, iban = ${g.iban} WHERE id = ${firmaId}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'firma', kayitId: firmaId, sonraki: { ...g, logo: g.logo ? `(${g.logo.length} karakter)` : null } });
        return g;
      });
    });

    app.get('/firmalar/:firmaId/teklifler', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      const q = z.object({ durum: z.string().optional(), cariId: z.string().uuid().optional() }).parse(istek.query);
      firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
      return app.baglamla(istek, (tx) => tx`
        SELECT ${tx.unsafe(BASLIK)}, (SELECT count(*) FROM erp.teklif_satir s WHERE s.teklif_id = t.id)::int AS "satirSayisi"
        FROM ${tx.unsafe(KAYNAK)}
        WHERE t.firma_id = ${firmaId}
          ${q.durum ? tx`AND t.durum = ${q.durum}` : tx``}
          ${q.cariId ? tx`AND t.cari_id = ${q.cariId}` : tx``}
        ORDER BY t.tarih DESC, t.sira DESC LIMIT 500`);
    });

    app.get('/firmalar/:firmaId/teklifler/:id', async (istek) => {
      const { firmaId, id } = teklifParam.parse(istek.params);
      firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
      return app.baglamla(istek, (tx) => teklifDetay(tx, firmaId, id));
    });

    app.post('/firmalar/:firmaId/teklifler', async (istek, yanit) => {
      const { firmaId } = firmaParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const g = teklifGirdisi.parse(istek.body);
      const sonuc = await app.baglamla(istek, async (tx) => {
        await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':teklif'}, 0))`;
        const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.teklif WHERE firma_id = ${firmaId}`;
        const tarih = g.tarih ?? bugun();
        const [t] = await tx`
          INSERT INTO erp.teklif (firma_id, sira, no, cari_id, depo_id, tarih, gecerlilik_tarihi, teslim_tarihi, aciklama, olusturan)
          VALUES (${firmaId}, ${sira}, ${teklifNo(Number(tarih.slice(0, 4)), sira)}, ${g.cariId}, ${g.depoId}, ${tarih},
                  ${g.gecerlilikTarihi ?? null}, ${g.teslimTarihi ?? null}, ${g.aciklama ?? null}, ${yetki.kullaniciId})
          RETURNING id`;
        const top = await satirlariYaz(tx, firmaId, t.id, g);
        await tx`UPDATE erp.teklif SET ara_toplam = ${top.araToplam}, kdv_toplam = ${top.kdvToplam}, genel_toplam = ${top.genelToplam} WHERE id = ${t.id}`;
        const d = await teklifDetay(tx, firmaId, t.id);
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'teklif', kayitId: t.id, sonraki: d, olay: 'TeklifOlusturuldu' });
        return d;
      });
      return yanit.status(201).send(sonuc);
    });

    /** Taslak ya da gönderilmiş teklifin satırları ve başlığı değiştirilir. */
    app.put('/firmalar/:firmaId/teklifler/:id', async (istek) => {
      const { firmaId, id } = teklifParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const g = teklifGirdisi.parse(istek.body);
      return app.baglamla(istek, async (tx) => {
        const t = await teklifGetir(tx, firmaId, id);
        acikOlmali(t, 'düzenleme');
        const onceki = await teklifDetay(tx, firmaId, id);
        await tx`DELETE FROM erp.teklif_satir WHERE teklif_id = ${id}`;
        const top = await satirlariYaz(tx, firmaId, id, g);
        await tx`UPDATE erp.teklif SET cari_id = ${g.cariId}, depo_id = ${g.depoId}, tarih = ${g.tarih ?? onceki.tarih},
          gecerlilik_tarihi = ${g.gecerlilikTarihi ?? null}, teslim_tarihi = ${g.teslimTarihi ?? null}, aciklama = ${g.aciklama ?? null},
          ara_toplam = ${top.araToplam}, kdv_toplam = ${top.kdvToplam}, genel_toplam = ${top.genelToplam}
          WHERE id = ${id}`;
        const d = await teklifDetay(tx, firmaId, id);
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'teklif', kayitId: id, onceki, sonraki: d });
        return d;
      });
    });

    /** Teklifi carinin e-posta adresine gönderir; taslak teklif "gönderildi" olur. */
    app.post('/firmalar/:firmaId/teklifler/:id/gonder', async (istek) => {
      const { firmaId, id } = teklifParam.parse(istek.params);
      const yetki: Yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const g = gonderGirdisi.parse(istek.body);
      if (!eposta) throw new IsHatasi(503, 'eposta_kapali', 'E-posta sunucusu (SMTP) ayarlanmamış. Sistem yöneticinizden SMTP ayarlarını girmesini isteyin.');
      return app.baglamla(istek, async (tx) => {
        const t = await teklifGetir(tx, firmaId, id);
        if (t.durum === 'iptal' || t.durum === 'reddedildi') throw new IsHatasi(409, 'gecersiz_durum', 'İptal edilmiş ya da reddedilmiş teklif gönderilemez.');
        const d = await teklifDetay(tx, firmaId, id);
        const [k] = await tx`SELECT ad_soyad, eposta FROM erp.kullanici WHERE id = ${yetki.kullaniciId}`;
        const belge = { ...d, cariAdres: [d.cariAdres, d.cariIl].filter(Boolean).join(', ') || null };
        const konu = teklifEpostaKonusu(d, d.firma);
        try {
          await eposta.gonder({
            kime: g.kime, bilgi: g.bilgi, konu, html: teklifHtml(belge, d.firma, g.not), metin: teklifMetni(belge, d.firma, g.not),
            yanitAdresi: k?.eposta, gonderenAdi: k?.ad_soyad ? `${k.ad_soyad} · ${d.firma.unvan}` : d.firma.unvan,
          });
        } catch {
          throw new IsHatasi(502, 'eposta_gonderilemedi', 'E-posta gönderilemedi. Adresi ve SMTP ayarlarını kontrol edip tekrar deneyin.');
        }
        await tx`INSERT INTO erp.teklif_eposta (teklif_id, firma_id, alici, bilgi, konu, gonderen)
          VALUES (${id}, ${firmaId}, ${g.kime}, ${g.bilgi ?? null}, ${konu}, ${yetki.kullaniciId})`;
        if (t.durum === 'taslak') await tx`UPDATE erp.teklif SET durum = 'gonderildi' WHERE id = ${id}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'teklif', kayitId: id,
          onceki: { durum: t.durum }, sonraki: { durum: t.durum === 'taslak' ? 'gonderildi' : t.durum, eposta: g.kime }, olay: 'TeklifGonderildi' });
        return teklifDetay(tx, firmaId, id);
      });
    });

    /** Müşteri onayı: aynı satır ve fiyatlarla onaylı satış siparişi oluşturur. */
    app.post('/firmalar/:firmaId/teklifler/:id/onayla', async (istek) => {
      const { firmaId, id } = teklifParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      return app.baglamla(istek, async (tx) => {
        const t = await teklifGetir(tx, firmaId, id);
        acikOlmali(t, 'onay');
        const d = await teklifDetay(tx, firmaId, id);
        const siparisId = await siparisOlustur(tx, yetki, firmaId, {
          tur: 'satis', cariId: d.cariId, depoId: d.depoId, teslimTarihi: d.teslimTarihi ?? undefined,
          aciklama: `${d.no} numaralı tekliften${d.aciklama ? ` · ${d.aciklama}` : ''}`.slice(0, 500),
          satirlar: d.satirlar.map((s) => ({ urunId: s.urunId, miktar: s.miktar, birimFiyat: s.birimFiyat, iskontoOrani: s.iskontoOrani, kdvOrani: s.kdvOrani })),
        }, 'onaylandi');
        await tx`UPDATE erp.teklif SET durum = 'onaylandi', siparis_id = ${siparisId}, sonuc_zamani = now() WHERE id = ${id}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'teklif', kayitId: id,
          onceki: { durum: t.durum }, sonraki: { durum: 'onaylandi', siparisId }, olay: 'TeklifOnaylandi' });
        return teklifDetay(tx, firmaId, id);
      });
    });

    app.post('/firmalar/:firmaId/teklifler/:id/reddet', async (istek) => {
      const { firmaId, id } = teklifParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      const g = z.object({ neden: z.preprocess(bos, z.string().trim().max(500).optional()) }).parse(istek.body ?? {});
      return app.baglamla(istek, async (tx) => {
        const t = await teklifGetir(tx, firmaId, id);
        acikOlmali(t, 'ret');
        await tx`UPDATE erp.teklif SET durum = 'reddedildi', red_nedeni = ${g.neden ?? null}, sonuc_zamani = now() WHERE id = ${id}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'teklif', kayitId: id,
          onceki: { durum: t.durum }, sonraki: { durum: 'reddedildi', neden: g.neden }, olay: 'TeklifReddedildi' });
        return teklifDetay(tx, firmaId, id);
      });
    });

    app.post('/firmalar/:firmaId/teklifler/:id/iptal', async (istek) => {
      const { firmaId, id } = teklifParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
      return app.baglamla(istek, async (tx) => {
        const t = await teklifGetir(tx, firmaId, id);
        acikOlmali(t, 'iptal');
        await tx`UPDATE erp.teklif SET durum = 'iptal', sonuc_zamani = now() WHERE id = ${id}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'teklif', kayitId: id,
          onceki: { durum: t.durum }, sonraki: { durum: 'iptal' } });
        return teklifDetay(tx, firmaId, id);
      });
    });
  };
}
