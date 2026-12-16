/**
 * Geliştirme verisi: bir franchise ağı, merkez firma, iki franchise firması,
 * şubeler ve örnek kullanıcılar. Yalnızca yerel geliştirme ve testler içindir.
 */
import bcrypt from 'bcryptjs';
import type { Sql } from './baglanti.js';

export interface OrnekVeri {
  agId: string;
  merkezId: string;
  kadikoyId: string;
  cankayaId: string;
}

export async function ornekVeriYukle(sql: Sql, parola: string): Promise<OrnekVeri> {
  const ozet = await bcrypt.hash(parola, 10);
  return sql.begin(async (tx) => {
    const [ag] = await tx`INSERT INTO erp.ag (ad) VALUES ('Örnek Burger Zinciri') RETURNING id`;
    const [merkez] = await tx`INSERT INTO erp.firma (ag_id, tur, unvan, vergi_no)
      VALUES (${ag.id}, 'merkez', 'Örnek Burger Gıda A.Ş.', '1111111111') RETURNING id`;
    const [fr1] = await tx`INSERT INTO erp.firma (ag_id, tur, unvan, vergi_no)
      VALUES (${ag.id}, 'franchise', 'Kadıköy Burger Ltd. Şti.', '2222222222') RETURNING id`;
    const [fr2] = await tx`INSERT INTO erp.firma (ag_id, tur, unvan, vergi_no)
      VALUES (${ag.id}, 'franchise', 'Çankaya Burger Ltd. Şti.', '3333333333') RETURNING id`;
    await tx`INSERT INTO erp.sube (firma_id, kod, ad) VALUES
      (${merkez.id}, 'MD', 'Merkez Depo'),
      (${fr1.id}, 'KDK-01', 'Kadıköy Moda'),
      (${fr2.id}, 'ANK-01', 'Çankaya Tunalı')`;
    const [yonetici] = await tx`INSERT INTO erp.rol (ag_id, kod, ad, izinler)
      VALUES (${ag.id}, 'yonetici', 'Yönetici', ${['*']}) RETURNING id`;
    const [franchiseSahibi] = await tx`INSERT INTO erp.rol (ag_id, kod, ad, izinler)
      VALUES (${ag.id}, 'franchise_sahibi', 'Franchise sahibi', ${['sube.oku', 'sube.yaz', 'firma.oku']}) RETURNING id`;
    const [merkezKul] = await tx`INSERT INTO erp.kullanici (ag_id, eposta, ad_soyad, parola_ozeti)
      VALUES (${ag.id}, 'merkez@ornek.test', 'Merkez Yönetici', ${ozet}) RETURNING id`;
    const [frKul] = await tx`INSERT INTO erp.kullanici (ag_id, eposta, ad_soyad, parola_ozeti)
      VALUES (${ag.id}, 'kadikoy@ornek.test', 'Kadıköy Franchise Sahibi', ${ozet}) RETURNING id`;
    await tx`INSERT INTO erp.kullanici_yetki (kullanici_id, firma_id, rol_id) VALUES
      (${merkezKul.id}, ${merkez.id}, ${yonetici.id}),
      (${frKul.id}, ${fr1.id}, ${franchiseSahibi.id})`;
    return { agId: ag.id, merkezId: merkez.id, kadikoyId: fr1.id, cankayaId: fr2.id };
  }) as Promise<OrnekVeri>;
}
