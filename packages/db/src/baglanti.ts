import postgres from 'postgres';

export type Sql = postgres.Sql;
export type TxSql = postgres.TransactionSql;

/** Her istekte RLS politikalarına verilen bağlam. */
export interface IstekBaglami {
  agId: string;
  kullaniciId: string;
  firmaIdler: string[];
  merkezYetkili: boolean;
}

export function baglantiOlustur(url: string, max = 10): Sql {
  return postgres(url, { max, onnotice: () => {} });
}

/**
 * Bir transaction açar, RLS bağlamını yalnızca bu transaction için ayarlar
 * (set_config(..., true)) ve fonksiyonu çalıştırır. Bağlantı havuza döndüğünde
 * bağlam otomatik temizlenir.
 */
export async function baglamIleCalistir<T>(
  sql: Sql,
  baglam: IstekBaglami,
  fn: (tx: TxSql) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`
      SELECT set_config('app.ag_id', ${baglam.agId}, true),
             set_config('app.kullanici_id', ${baglam.kullaniciId}, true),
             set_config('app.firma_idler', ${baglam.firmaIdler.join(',')}, true),
             set_config('app.merkez_yetkili', ${baglam.merkezYetkili ? '1' : '0'}, true)`;
    return fn(tx);
  }) as Promise<T>;
}
