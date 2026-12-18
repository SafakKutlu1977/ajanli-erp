import { evrakAc } from './evrak.js';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { aktarimPlanla, cariSatiriDogrula, eksikUstHesaplar, hesapSatiriDogrula, urunSatiriDogrula, type AktarimSonucu } from '@erp/ortak';
import { otomatikMuhasebe } from './muhasebe.js';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';

const parametre = z.object({ firmaId: z.string().uuid(), tur: z.enum(['cari', 'urun', 'hesap']) });
const govde = z.object({
  satirlar: z.array(z.record(z.unknown())).max(5000, 'Tek seferde en fazla 5000 satır aktarılabilir'),
  kaydet: z.boolean().default(false),
  depoId: z.string().uuid().optional(),
  kaynak: z.string().max(100).optional(),
});

/**
 * Excel/CSV'den gelen ve sütunları arayüzde hedef alanlara eşlenmiş satırları
 * aktarır. kaydet=false ise yalnızca önizleme (doğrulama sonucu) döner.
 * Kaydetme tek transaction'dır: ya hepsi ya hiçbiri.
 */
export async function aktarimRotalari(app: FastifyInstance): Promise<void> {
  app.post('/firmalar/:firmaId/aktarim/:tur', async (istek) => {
    const { firmaId, tur } = parametre.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, tur === 'cari' ? 'cari.yaz' : tur === 'hesap' ? 'muhasebe.yaz' : 'stok.yaz');
    const g = govde.parse(istek.body);

    return app.baglamla(istek, async (tx): Promise<AktarimSonucu> => {
      if (tur === 'cari') {
        const mevcut = new Set((await tx`SELECT upper(kod) AS k FROM erp.cari WHERE firma_id = ${firmaId}`).map((r) => r.k as string));
        const { gecerli, sonuc } = aktarimPlanla(g.satirlar, cariSatiriDogrula, mevcut);
        if (!g.kaydet || gecerli.length === 0) return { ...sonuc, kaydedildi: false };
        const eklenen = await tx`INSERT INTO erp.cari ${tx(gecerli.map(({ veri: v }) => ({
          firma_id: firmaId, kod: v.kod, tur: v.tur, unvan: v.unvan, vergi_no: v.vergiNo ?? null,
          vergi_dairesi: v.vergiDairesi ?? null, telefon: v.telefon ?? null, eposta: v.eposta ?? null,
          adres: v.adres ?? null, risk_limiti: v.riskLimiti ?? null,
        })))} RETURNING id, kod`;
        const idler = new Map(eklenen.map((r) => [r.kod as string, r.id as string]));
        const acilis = gecerli.filter(({ veri: v }) => v.bakiye).map(({ veri: v }) => ({
          firma_id: firmaId, cari_id: idler.get(v.kod)!, belge_turu: 'acilis', aciklama: 'Aktarım açılış bakiyesi',
          borc: v.bakiye! > 0 ? v.bakiye! : 0, alacak: v.bakiye! < 0 ? -v.bakiye! : 0, olusturan: yetki.kullaniciId,
        }));
        if (acilis.length) {
          const h = await tx`INSERT INTO erp.cari_hareket ${tx(acilis)} RETURNING id`;
          for (const r of h) await otomatikMuhasebe(tx, yetki, firmaId, 'cari', r.id);
        }
        await ozetKaydet(tx, yetki, firmaId, 'cari', g.kaynak, sonuc);
        return { ...sonuc, kaydedildi: true };
      }

      if (tur === 'hesap') {
        const mevcutKodlar = (await tx`SELECT kod FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId}`).map((r) => r.kod as string);
        const mevcut = new Set(mevcutKodlar.map((k) => k.toLocaleUpperCase('tr')));
        const { gecerli, sonuc } = aktarimPlanla(g.satirlar, hesapSatiriDogrula, mevcut);
        // Üst hesabı ne dosyada ne planda olan satırlar hatalı sayılır.
        const tumu = new Set([...mevcutKodlar, ...gecerli.map((x) => x.veri.kod)]);
        const eksik = new Set(eksikUstHesaplar(tumu));
        const uygun = gecerli.filter((x) => {
          const yok = eksik.size ? [...eksik].find((u) => x.veri.kod.startsWith(u + '.')) : undefined;
          if (yok) sonuc.hatalar.push({ satir: x.satir, mesajlar: [`Üst hesap ${yok} dosyada ve planda yok`] });
          return !yok;
        });
        sonuc.hatali = sonuc.hatalar.length; sonuc.eklenecek = uygun.length;
        sonuc.hatalar.sort((a, b) => a.satir - b.satir);
        if (!g.kaydet || uygun.length === 0) return { ...sonuc, kaydedildi: false };
        await tx`INSERT INTO erp.muhasebe_hesap ${tx(uygun.map(({ veri: v }) => ({
          firma_id: firmaId, kod: v.kod, ad: v.ad, bakiye_turu: v.bakiyeTuru, aktif: v.aktif, aciklama: v.aciklama ?? null,
        })))}`;
        await ozetKaydet(tx, yetki, firmaId, 'hesap', g.kaynak, sonuc);
        return { ...sonuc, kaydedildi: true };
      }

      // Ürünler: firmanın kendi kodları ve merkezin ortak ürün kodları "mevcut" sayılır.
      const mevcut = new Set((await tx`SELECT upper(kod) AS k FROM erp.urun WHERE firma_id = ${firmaId} OR ortak`).map((r) => r.k as string));
      const { gecerli, sonuc } = aktarimPlanla(g.satirlar, urunSatiriDogrula, mevcut);
      if (!g.kaydet || gecerli.length === 0) return { ...sonuc, kaydedildi: false };
      const stokluVar = gecerli.some(({ veri: v }) => v.miktar);
      if (stokluVar) {
        if (!g.depoId) throw new IsHatasi(400, 'gecersiz_girdi', 'Açılış stoğu için bir depo seçilmeli.');
        const [d] = await tx`SELECT id FROM erp.depo WHERE id = ${g.depoId} AND firma_id = ${firmaId} AND aktif`;
        if (!d) throw bulunamadi('Depo');
      }
      const eklenen = await tx`INSERT INTO erp.urun ${tx(gecerli.map(({ veri: v }) => ({
        ag_id: yetki.agId, firma_id: firmaId, ortak: false, kod: v.kod, ad: v.ad, barkod: v.barkod ?? null,
        birim: v.birim, kdv_orani: v.kdvOrani, alis_kdv: v.kdvOrani, iade_kdv: v.kdvOrani, kritik_stok: v.kritikStok,
      })))} RETURNING id, kod`;
      const idler = new Map(eklenen.map((r) => [r.kod as string, r.id as string]));
      // Açılış stoğu tek bir açılış evrakında toplanır.
      const ev = stokluVar ? await evrakAc(tx, yetki, firmaId, { tur: 'acilis', depoId: g.depoId!, aciklama: 'Aktarım açılış stoğu' }) : undefined;
      const acilis = gecerli.filter(({ veri: v }) => v.miktar).map(({ veri: v }) => ({ evrak_id: ev?.id ?? null,
        firma_id: firmaId, depo_id: g.depoId!, urun_id: idler.get(v.kod)!, tur: 'acilis', yon: 1, miktar: v.miktar!,
        birim_maliyet: v.birimMaliyet ?? null, aciklama: 'Aktarım açılış stoğu', olusturan: yetki.kullaniciId,
      }));
      if (acilis.length) await tx`INSERT INTO erp.stok_hareket ${tx(acilis)}`;
      if (ev) await otomatikMuhasebe(tx, yetki, firmaId, 'stok', ev.id);
      await ozetKaydet(tx, yetki, firmaId, 'urun', g.kaynak, sonuc);
      return { ...sonuc, kaydedildi: true };
    });
  });
}

async function ozetKaydet(
  tx: Parameters<typeof degisiklikKaydet>[0], yetki: Parameters<typeof degisiklikKaydet>[1],
  firmaId: string, tur: string, kaynak: string | undefined, sonuc: Omit<AktarimSonucu, 'kaydedildi'>,
) {
  await degisiklikKaydet(tx, yetki, {
    firmaId, islem: 'ekle', tablo: 'aktarim', kayitId: randomUUID(), olay: 'AktarimTamamlandi',
    sonraki: { tur, kaynak: kaynak ?? null, eklenen: sonuc.eklenecek, atlanan: sonuc.atlanacak, hatali: sonuc.hatali },
  });
}
