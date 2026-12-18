/**
 * Numaralandırma: sistem içi evrak ön ekleri ve e-Belge seri grupları (E-Devlet › Seri tanımları).
 * e-Fatura / e-Arşiv numarası gönderim anında seçilen seriden verilir (bkz. fatura.ts gönder).
 */
import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { EBELGE_SERI_TURLERI, EVRAK_NUMARALARI, evrakNo, evrakOnEki, type EBelgeSeriTuru, type EvrakNumaraTuru } from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const SERI_TURLERI = EBELGE_SERI_TURLERI.map((t) => t.tur) as [EBelgeSeriTuru, ...EBelgeSeriTuru[]];

/** Firmanın bu evrak için tanımladığı ön ek (yoksa varsayılan: SF, SIF, SAIF, IRS, AIR). */
export async function onEkGetir(tx: TxSql, firmaId: string, evrak: EvrakNumaraTuru): Promise<string> {
  const [r] = await tx`SELECT on_ek FROM erp.evrak_numara WHERE firma_id = ${firmaId} AND evrak = ${evrak}`;
  return evrakOnEki(evrak, r ? { [evrak]: r.on_ek } : null);
}
/** Sistem içi evrak numarası: SF-2026-00001. */
export async function sistemNo(tx: TxSql, firmaId: string, evrak: EvrakNumaraTuru, tarih: string, sira: number) {
  return evrakNo(await onEkGetir(tx, firmaId, evrak), Number(tarih.slice(0, 4)), sira);
}
/** Bu türlerden varsayılan (yoksa ilk etkin) seri. */
export async function seriSec(tx: TxSql, firmaId: string, turler: EBelgeSeriTuru[]) {
  if (!turler.length) return undefined;
  const [s] = await tx`SELECT id, tur, kod FROM erp.ebelge_seri WHERE firma_id = ${firmaId} AND aktif AND tur = ANY(${turler})
    ORDER BY array_position(${turler}::text[], tur), varsayilan DESC, olusturma_zamani LIMIT 1`;
  return s as { id: string; tur: EBelgeSeriTuru; kod: string } | undefined;
}

const seriGirdisi = z.object({
  tur: z.enum(SERI_TURLERI),
  kod: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3}$/, 'Seri tam 3 harf ya da rakam olmalı (ör. AYM).'),
  aciklama: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(200).nullish()),
  aktif: z.boolean().default(true),
  varsayilan: z.boolean().default(false),
});

export async function numaralandirmaRotalari(app: FastifyInstance): Promise<void> {
  app.get('/firmalar/:firmaId/ebelge-seriler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'fatura.oku');
    return app.baglamla(istek, async (tx) => {
      const seriler = await tx`SELECT id, tur, kod, aciklama, aktif, varsayilan FROM erp.ebelge_seri WHERE firma_id = ${firmaId} ORDER BY tur, kod`;
      // En son kullanılan numaralar: fatura serilerinde e-Belge numarası, irsaliyede irsaliye numarası.
      const son = await tx`
        SELECT left(no, 3) AS kod, substr(no, 4, 4)::int AS yil, max(substr(no, 8)::int)::int AS sira, max(tarih)::text AS tarih FROM (
          SELECT ebelge_no AS no, tarih FROM erp.fatura WHERE firma_id = ${firmaId} AND ebelge_no IS NOT NULL
          UNION ALL SELECT no, tarih FROM erp.irsaliye WHERE firma_id = ${firmaId} AND no ~ '^[A-Z0-9]{3}[0-9]{13}$'
        ) x GROUP BY 1, 2 ORDER BY 1, 2 DESC`;
      return seriler.map((s) => ({ ...s, sonNumaralar: son.filter((x) => x.kod === s.kod).map(({ kod: _k, ...x }) => x) }));
    });
  });

  const kaydet = async (istek: Parameters<typeof app.baglamla>[0], firmaId: string, id?: string) => {
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
    const g = seriGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [ayni] = await tx`SELECT id FROM erp.ebelge_seri WHERE firma_id = ${firmaId} AND kod = ${g.kod} AND id IS DISTINCT FROM ${id ?? null}`;
      if (ayni) throw new IsHatasi(409, 'kod_kullaniliyor', `${g.kod} serisi zaten tanımlı.`);
      if (id) {
        const [once] = await tx`SELECT kod, tur FROM erp.ebelge_seri WHERE id = ${id} AND firma_id = ${firmaId}`;
        if (!once) throw bulunamadi('Seri');
        if (once.kod !== g.kod || once.tur !== g.tur) {
          const [{ var: kullanildi }] = await tx`SELECT EXISTS (SELECT 1 FROM erp.fatura WHERE ebelge_seri_id = ${id}) AS var`;
          if (kullanildi) throw new IsHatasi(409, 'cakisma', 'Bu seriyle belge gönderildi; kodu ve türü değiştirilemez. Pasife alıp yeni seri ekleyin.');
        }
      }
      const varsayilan = g.varsayilan && g.aktif;
      if (varsayilan) await tx`UPDATE erp.ebelge_seri SET varsayilan = false WHERE firma_id = ${firmaId} AND tur = ${g.tur} AND varsayilan`;
      const [s] = id
        ? await tx`UPDATE erp.ebelge_seri SET tur = ${g.tur}, kod = ${g.kod}, aciklama = ${g.aciklama ?? null}, aktif = ${g.aktif}, varsayilan = ${varsayilan}
            WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id, tur, kod, aciklama, aktif, varsayilan`
        : await tx`INSERT INTO erp.ebelge_seri (firma_id, tur, kod, aciklama, aktif, varsayilan)
            VALUES (${firmaId}, ${g.tur}, ${g.kod}, ${g.aciklama ?? null}, ${g.aktif}, ${varsayilan}) RETURNING id, tur, kod, aciklama, aktif, varsayilan`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'ebelge_seri', kayitId: s.id, sonraki: g });
      return s;
    });
  };
  app.post('/firmalar/:firmaId/ebelge-seriler', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const s = await kaydet(istek, firmaId);
    return yanit.code(201).send(s);
  });
  app.put('/firmalar/:firmaId/ebelge-seriler/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    return kaydet(istek, firmaId, id);
  });

  app.get('/firmalar/:firmaId/evrak-numaralari', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'fatura.oku');
    return app.baglamla(istek, async (tx) => {
      const r = await tx`SELECT evrak, on_ek FROM erp.evrak_numara WHERE firma_id = ${firmaId}`;
      return EVRAK_NUMARALARI.map((e) => ({ evrak: e.evrak, onEk: r.find((x) => x.evrak === e.evrak)?.on_ek ?? e.varsayilan }));
    });
  });
  app.put('/firmalar/:firmaId/evrak-numaralari', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
    const g = z.array(z.object({
      evrak: z.enum(EVRAK_NUMARALARI.map((e) => e.evrak) as [EvrakNumaraTuru, ...EvrakNumaraTuru[]]),
      onEk: z.string().trim().toUpperCase().regex(/^[A-Z]{2,4}$/, 'Ön ek 2-4 büyük harf olmalı (ör. SF).'),
    })).max(EVRAK_NUMARALARI.length).parse(istek.body);
    const onEkler = g.map((x) => x.onEk);
    if (new Set(onEkler).size !== onEkler.length) throw new IsHatasi(400, 'gecersiz_girdi', 'Her evrak türünün ön eki farklı olmalı.');
    await app.baglamla(istek, async (tx) => {
      for (const x of g) {
        await tx`INSERT INTO erp.evrak_numara (firma_id, evrak, on_ek) VALUES (${firmaId}, ${x.evrak}, ${x.onEk})
          ON CONFLICT (firma_id, evrak) DO UPDATE SET on_ek = excluded.on_ek`;
      }
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'evrak_numara', kayitId: firmaId, sonraki: { onEkler: g } });
    });
    return { tamam: true };
  });
}
