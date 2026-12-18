/**
 * Satınalma modülü: siparişsiz alış faturası (bütün alış fatura türleri) ve satınalma iade fişi.
 * Tanımlar ve rapor satış ile ortak uçlardadır (satis-tanimlari, satis-raporu?yon=alis).
 * Tür kuralları @erp/ortak alisFatura.ts içinde.
 */
import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { ALIS_FATURA_TURLERI, alisFaturaHatasi, alisFaturaHesapla, alisFaturaTuru, type AlisFaturaGirdisi, type AlisFaturaTuru } from '@erp/ortak';
import { sistemNo } from './numaralandirma.js';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { otomatikMuhasebe } from './muhasebe.js';
import { depoKontrol, hareketYaz, urunKontrol } from './stok.js';
import { faturaDetay } from './fatura.js';
import { tanimKontrol } from './satis.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const bos = (v: unknown) => (v === '' ? undefined : v);
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

const faturaGirdisi = z.object({
  evrakTuru: z.enum(ALIS_FATURA_TURLERI.map((t) => t.kod) as [AlisFaturaTuru, ...AlisFaturaTuru[]]),
  cariId: z.string().uuid(),
  depoId: z.preprocess(bos, z.string().uuid().nullish()),
  tarih: z.preprocess(bos, z.string().date().optional()),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
  belgeNo: z.preprocess(bos, z.string().trim().max(30).nullish()),
  personelId: z.preprocess(bos, z.string().uuid().nullish()),
  tevkifatKodu: z.preprocess(bos, z.string().nullish()),
  iadeNedeniId: z.preprocess(bos, z.string().uuid().nullish()),
  iadeFaturaNo: z.preprocess(bos, z.string().trim().max(30).nullish()),
  iadeFaturaTarihi: z.preprocess(bos, z.string().date().nullish()),
  satirlar: z.array(z.object({
    urunId: z.string().uuid(),
    miktar: z.coerce.number(),
    birimFiyat: z.coerce.number(),
    iskontoOrani: z.coerce.number().default(0),
    kdvOrani: z.coerce.number().int().refine((v) => [0, 1, 10, 20].includes(v), 'KDV oranı 0, 1, 10 ya da 20 olmalı'),
    aciklama: z.preprocess(bos, z.string().trim().max(250).nullish()),
  })).min(1, 'En az bir satır girilmeli').max(500),
});

/** Siparişe bağlı olmayan alış faturasını kaydeder ya da satınalma iade fişi keser; stok, cari ve muhasebe etkisini işler. */
export async function alisFaturasiKaydet(tx: TxSql, yetki: Yetki, firmaId: string, g: AlisFaturaGirdisi) {
  const h = alisFaturaHatasi(g);
  if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
  const tur = alisFaturaTuru(g.evrakTuru);
  const iade = tur.kod === 'alis_iade';
  const [cari] = await tx`SELECT id, kod, unvan, tur, sinif, aktif, efatura_mukellefi FROM erp.cari WHERE id = ${g.cariId} AND firma_id = ${firmaId}`;
  if (!cari || !cari.aktif) throw bulunamadi('Cari');
  if (cari.sinif === 'aday') throw new IsHatasi(400, 'gecersiz_girdi', 'Cari adayından fatura alınamaz; önce cari karta dönüştürün.');
  if (tur.cari === 'tedarikci' && cari.tur === 'musteri') throw new IsHatasi(400, 'gecersiz_girdi', `${tur.ad} tedarikçiden alınır; müşteri seçildi.`);
  if (tur.cari === 'musteri' && cari.tur === 'tedarikci') throw new IsHatasi(400, 'gecersiz_girdi', `${tur.ad} müşteriden gelir; tedarikçi seçildi.`);
  if (g.depoId) await depoKontrol(tx, firmaId, g.depoId);
  await tanimKontrol(tx, firmaId, g.personelId, 'sa_personel', 'Satınalma personeli');
  await tanimKontrol(tx, firmaId, g.iadeNedeniId, 'sa_iade_nedeni', 'İade nedeni');

  const urunler = new Map<string, { id: string; kod: string; ad: string; birim: string; hesap_turu: string; kritik_stok: string; bakiye_kontrolu?: boolean }>();
  for (const s of g.satirlar) {
    if (urunler.has(s.urunId)) continue;
    await urunKontrol(tx, s.urunId);
    const [u] = await tx`SELECT id, kod, ad, birim, hesap_turu, kritik_stok, bakiye_kontrolu FROM erp.urun WHERE id = ${s.urunId}`;
    urunler.set(s.urunId, u as never);
  }
  const hesap = alisFaturaHesapla(g.evrakTuru, g.satirlar, g.tevkifatKodu);
  const tarih = g.tarih ?? bugunIst();
  const saat = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Istanbul' });

  // Alış faturasının numarası tedarikçinin numarasıdır; iade fişi kendi serisinde boşluksuz ilerler.
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':fatura:alis'}, 0))`;
  const [{ sira }] = iade
    ? await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.fatura WHERE firma_id = ${firmaId} AND yon = 'alis' AND evrak_turu = 'alis_iade'`
    : await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.fatura WHERE firma_id = ${firmaId} AND yon = 'alis' AND evrak_turu <> 'alis_iade'`;
  const no = iade ? await sistemNo(tx, firmaId, 'alis_iade', tarih, sira) : g.belgeNo!.trim();
  const [cakisan] = await tx`SELECT 1 FROM erp.fatura WHERE firma_id = ${firmaId} AND yon = 'alis' AND no = ${no}`;
  if (cakisan) throw new IsHatasi(409, 'belge_no_kullaniliyor', `${no} numaralı alış faturası zaten kayıtlı.`);
  const [fa] = await tx`
    INSERT INTO erp.fatura (firma_id, yon, senaryo, tip, sira, no, cari_id, tarih, saat, ara_toplam, kdv_toplam, genel_toplam, aciklama, olusturan,
      evrak_turu, depo_id, satis_personeli_id, iade_nedeni_id, tevkifat_kodu, tevkifat_orani, tevkifat_tutari, iade_fatura_no, iade_fatura_tarihi)
    VALUES (${firmaId}, 'alis', ${!iade && cari.efatura_mukellefi ? 'TICARIFATURA' : 'KAGIT'}, ${tur.tip}, ${sira}, ${no}, ${cari.id}, ${tarih}, ${saat},
      ${hesap.araToplam}, ${hesap.kdvToplam}, ${hesap.genelToplam}, ${g.aciklama ?? null}, ${yetki.kullaniciId},
      ${tur.kod}, ${tur.stok ? g.depoId ?? null : null}, ${g.personelId ?? null}, ${iade ? g.iadeNedeniId ?? null : null},
      ${tur.kod === 'alis_tevkifatli' ? g.tevkifatKodu ?? null : null}, ${hesap.tevkifatOrani}, ${hesap.tevkifatTutari},
      ${iade ? g.iadeFaturaNo ?? null : null}, ${iade ? g.iadeFaturaTarihi ?? null : null})
    RETURNING id`;
  const satirlar = hesap.satirlar.map((s, i) => {
    const u = urunler.get(g.satirlar[i].urunId)!;
    return { fatura_id: fa.id, firma_id: firmaId, sira: i + 1, urun_id: u.id, miktar: s.miktar, birim: u.birim, birim_fiyat: s.birimFiyat,
      iskonto_orani: s.iskontoOrani, kdv_orani: s.kdvOrani, tutar: s.tutar, aciklama: g.satirlar[i].aciklama ?? null };
  });
  await tx`INSERT INTO erp.fatura_satir ${tx(satirlar, 'fatura_id', 'firma_id', 'sira', 'urun_id', 'miktar', 'birim', 'birim_fiyat', 'iskonto_orani', 'kdv_orani', 'tutar', 'aciklama')}`;

  // Stok: alışta net birim maliyetle giriş, iadede çıkış. Hizmet ve demirbaş kartları stok tutmaz.
  if (tur.stok && g.depoId) {
    for (const s of satirlar) {
      const u = urunler.get(s.urun_id)!;
      if (u.hesap_turu === 'hizmet' || u.hesap_turu === 'demirbas') continue;
      await hareketYaz(tx, yetki, firmaId, {
        depoId: g.depoId, urun: u, tur: iade ? 'iade' : 'kabul', yon: iade ? -1 : 1, miktar: s.miktar,
        birimMaliyet: iade ? undefined : Math.round((s.tutar / s.miktar) * 10000) / 10000,
        belgeNo: no, aciklama: `${tur.ad} ${no} · ${cari.unvan}`, tarih: `${tarih}T${saat}`, faturaId: fa.id,
      });
    }
  }

  // Cari: alışta tedarikçi alacaklanır, iadede borçlanır.
  await tx`INSERT INTO erp.cari_hareket (firma_id, cari_id, tarih, belge_turu, belge_no, aciklama, borc, alacak, olusturan, fatura_id)
    VALUES (${firmaId}, ${cari.id}, ${tarih}, ${iade ? 'iade' : 'fatura'}, ${no}, ${g.aciklama || tur.ad},
            ${iade ? hesap.genelToplam : 0}, ${iade ? 0 : hesap.genelToplam}, ${yetki.kullaniciId}, ${fa.id})`;
  await otomatikMuhasebe(tx, yetki, firmaId, 'fatura', fa.id);
  const d = await faturaDetay(tx, firmaId, fa.id);
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'fatura', kayitId: fa.id, sonraki: { ...d, satirlar: undefined }, olay: 'AlisFaturasiKaydedildi' });
  return d;
}

export async function satinalmaRotalari(app: FastifyInstance): Promise<void> {
  app.post('/firmalar/:firmaId/alis-faturalari', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
    const g = faturaGirdisi.parse(istek.body) as AlisFaturaGirdisi;
    const d = await app.baglamla(istek, (tx) => alisFaturasiKaydet(tx, yetki, firmaId, g));
    return yanit.status(201).send(d);
  });
}
