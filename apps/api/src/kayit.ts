import type { TxSql } from '@erp/db';
import type { Yetki } from './yetki.js';

interface DegisiklikGirdisi {
  firmaId: string | null;
  islem: 'ekle' | 'guncelle' | 'sil';
  tablo: string;
  kayitId: string;
  onceki?: unknown;
  sonraki?: unknown;
  /** Outbox'a yazılacak olay türü, ör. 'SubeOlusturuldu'. */
  olay?: string;
  ajanCalismaId?: string;
}

/**
 * Bir yazma işleminin denetim kaydını ve (varsa) olayını iş kaydıyla
 * aynı transaction içinde yazar.
 */
export async function degisiklikKaydet(tx: TxSql, yetki: Yetki, g: DegisiklikGirdisi): Promise<void> {
  await tx`
    INSERT INTO erp.denetim_kaydi
      (ag_id, firma_id, kullanici_id, ajan_calisma_id, islem, tablo, kayit_id, onceki, sonraki)
    VALUES (${yetki.agId}, ${g.firmaId}, ${yetki.kullaniciId}, ${g.ajanCalismaId ?? null},
            ${g.islem}, ${g.tablo}, ${g.kayitId},
            ${g.onceki === undefined ? null : tx.json(g.onceki as never)},
            ${g.sonraki === undefined ? null : tx.json(g.sonraki as never)})`;
  if (g.olay) {
    await tx`
      INSERT INTO erp.outbox (ag_id, firma_id, olay_turu, kayit_id, veri)
      VALUES (${yetki.agId}, ${g.firmaId}, ${g.olay}, ${g.kayitId},
              ${tx.json((g.sonraki ?? {}) as never)})`;
  }
}
