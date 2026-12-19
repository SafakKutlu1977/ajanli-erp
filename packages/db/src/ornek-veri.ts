/**
 * Geliştirme verisi: bir franchise ağı, merkez firma, iki franchise firması,
 * şubeler ve örnek kullanıcılar. Yalnızca yerel geliştirme ve testler içindir.
 */
import bcrypt from 'bcryptjs';
import type { Sql } from './baglanti.js';
import { standartHesapPlani } from '@erp/ortak';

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
    const [merkez] = await tx`INSERT INTO erp.firma (ag_id, tur, unvan, vergi_no, vergi_dairesi, adres, il, ilce, fatura_on_eki)
      VALUES (${ag.id}, 'merkez', 'Örnek Burger Gıda A.Ş.', '1111111111', 'Kozyatağı', 'Örnek Cad. No:1', 'İstanbul', 'Ataşehir', 'ORB') RETURNING id`;
    const [fr1] = await tx`INSERT INTO erp.firma (ag_id, tur, unvan, vergi_no, vergi_dairesi, adres, il, ilce, fatura_on_eki)
      VALUES (${ag.id}, 'franchise', 'Kadıköy Burger Ltd. Şti.', '2222222222', 'Kadıköy', 'Moda Cad. No:10', 'İstanbul', 'Kadıköy', 'KDK') RETURNING id`;
    const [fr2] = await tx`INSERT INTO erp.firma (ag_id, tur, unvan, vergi_no)
      VALUES (${ag.id}, 'franchise', 'Çankaya Burger Ltd. Şti.', '3333333333') RETURNING id`;
    const [mdSube, kdkSube, ankSube] = await tx`INSERT INTO erp.sube (firma_id, kod, ad) VALUES
      (${merkez.id}, 'MD', 'Merkez Depo'),
      (${fr1.id}, 'KDK-01', 'Kadıköy Moda'),
      (${fr2.id}, 'ANK-01', 'Çankaya Tunalı') RETURNING id`;
    const [yonetici] = await tx`INSERT INTO erp.rol (ag_id, kod, ad, izinler)
      VALUES (${ag.id}, 'yonetici', 'Yönetici', ${['*']}) RETURNING id`;
    const [franchiseSahibi] = await tx`INSERT INTO erp.rol (ag_id, kod, ad, izinler)
      VALUES (${ag.id}, 'franchise_sahibi', 'Franchise sahibi', ${['sube.oku', 'sube.yaz', 'firma.oku', 'cari.oku', 'cari.yaz', 'stok.oku', 'stok.yaz', 'siparis.oku', 'siparis.yaz', 'fatura.oku', 'fatura.yaz', 'muhasebe.oku', 'muhasebe.yaz', 'ik.oku', 'ik.yaz']}) RETURNING id`;
    const [merkezKul] = await tx`INSERT INTO erp.kullanici (ag_id, eposta, ad_soyad, parola_ozeti)
      VALUES (${ag.id}, 'merkez@ornek.test', 'Merkez Yönetici', ${ozet}) RETURNING id`;
    const [frKul] = await tx`INSERT INTO erp.kullanici (ag_id, eposta, ad_soyad, parola_ozeti)
      VALUES (${ag.id}, 'kadikoy@ornek.test', 'Kadıköy Franchise Sahibi', ${ozet}) RETURNING id`;
    await tx`INSERT INTO erp.kullanici_yetki (kullanici_id, firma_id, rol_id) VALUES
      (${merkezKul.id}, ${merkez.id}, ${yonetici.id}),
      (${frKul.id}, ${fr1.id}, ${franchiseSahibi.id})`;
    // Depolar
    const [mdDepo] = await tx`INSERT INTO erp.depo (firma_id, sube_id, kod, ad)
      VALUES (${merkez.id}, ${mdSube.id}, 'ANA', 'Merkez Ana Depo') RETURNING id`;
    const [kdkDepo] = await tx`INSERT INTO erp.depo (firma_id, sube_id, kod, ad)
      VALUES (${fr1.id}, ${kdkSube.id}, 'KDK-MUTFAK', 'Kadıköy Moda Mutfak') RETURNING id`;
    await tx`INSERT INTO erp.depo (firma_id, sube_id, kod, ad)
      VALUES (${fr2.id}, ${ankSube.id}, 'ANK-MUTFAK', 'Çankaya Mutfak')`;
    // Merkezin tüm ağla paylaştığı ürünler
    const urunler = await tx`INSERT INTO erp.urun (ag_id, firma_id, ortak, kod, ad, birim, kdv_orani, kritik_stok, skt_takibi)
      VALUES
      (${ag.id}, ${merkez.id}, true, 'HAM-001', 'Burger köftesi 120 g', 'ADET', 1, 200, true),
      (${ag.id}, ${merkez.id}, true, 'HAM-002', 'Brioche ekmek', 'ADET', 1, 150, true),
      (${ag.id}, ${merkez.id}, true, 'HAM-003', 'Cheddar dilim', 'ADET', 1, 300, true),
      (${ag.id}, ${merkez.id}, true, 'HAM-004', 'Patates (dondurulmuş)', 'KG', 1, 50, true),
      (${ag.id}, ${merkez.id}, true, 'AMB-001', 'Burger kutusu', 'ADET', 20, 500, false)
      RETURNING id, kod`;
    await tx`UPDATE erp.urun SET alis_kdv = kdv_orani, iade_kdv = kdv_orani WHERE ag_id = ${ag.id}`;
    // Depoda toplama sırası raf/reyon koduna göre çıkar.
    await tx`UPDATE erp.urun SET raf_reyon = CASE kod WHEN 'HAM-001' THEN 'S1-A-01' WHEN 'HAM-002' THEN 'K2-B-04'
      WHEN 'HAM-003' THEN 'S1-A-03' WHEN 'HAM-004' THEN 'D1-C-02' ELSE 'K1-A-01' END WHERE ag_id = ${ag.id}`;
    // Sevkiyat: irsaliye serisi ve dağıtım aracı
    await tx`UPDATE erp.firma SET irsaliye_on_eki = 'ORI' WHERE id = ${merkez.id}`;
    await tx`INSERT INTO erp.arac (firma_id, plaka, ad, sofor_ad, sofor_tckn, kapasite_kg)
      VALUES (${merkez.id}, '34DWN101', 'Soğuk zincir kamyonet', 'Mehmet Demir', '10000000146', 1500)`;
    const u = Object.fromEntries(urunler.map((r) => [r.kod, r.id]));
    await tx`INSERT INTO erp.stok_hareket (firma_id, depo_id, urun_id, tur, yon, miktar, birim_maliyet, aciklama) VALUES
      (${merkez.id}, ${mdDepo.id}, ${u['HAM-001']}, 'acilis', 1, 2400, 18.50, 'Açılış stoğu'),
      (${merkez.id}, ${mdDepo.id}, ${u['HAM-002']}, 'acilis', 1, 1800, 6.20, 'Açılış stoğu'),
      (${merkez.id}, ${mdDepo.id}, ${u['HAM-003']}, 'acilis', 1, 3000, 2.10, 'Açılış stoğu'),
      (${merkez.id}, ${mdDepo.id}, ${u['HAM-004']}, 'acilis', 1, 400, 45.00, 'Açılış stoğu'),
      (${merkez.id}, ${mdDepo.id}, ${u['AMB-001']}, 'acilis', 1, 6000, 1.35, 'Açılış stoğu'),
      (${fr1.id}, ${kdkDepo.id}, ${u['HAM-001']}, 'acilis', 1, 240, 18.50, 'Açılış stoğu'),
      (${fr1.id}, ${kdkDepo.id}, ${u['HAM-002']}, 'acilis', 1, 120, 6.20, 'Açılış stoğu'),
      (${fr1.id}, ${kdkDepo.id}, ${u['HAM-004']}, 'acilis', 1, 35, 45.00, 'Açılış stoğu')`;
    // Elle girilen hareketler stok evraklarına bağlanır (düzenlenebilsin diye).
    await tx`SELECT erp.hareketleri_evrakla()`;
    // Cariler
    const [tedarikci] = await tx`INSERT INTO erp.cari (firma_id, kod, tur, unvan, vergi_no, telefon)
      VALUES (${merkez.id}, 'T-001', 'tedarikci', 'Anadolu Et Ürünleri A.Ş.', '4440001112', '0216 000 00 00') RETURNING id`;
    await tx`INSERT INTO erp.cari_hareket (firma_id, cari_id, belge_turu, belge_no, aciklama, alacak) VALUES
      (${merkez.id}, ${tedarikci.id}, 'fatura', 'AET2026000123', 'Köfte alımı', 44400.00)`;
    const [kdkCari] = await tx`INSERT INTO erp.cari (firma_id, kod, tur, unvan, vergi_no, vergi_dairesi, risk_limiti, il, ilce, adres, efatura_mukellefi, efatura_etiket)
      VALUES (${merkez.id}, 'F-001', 'musteri', 'Kadıköy Burger Ltd. Şti.', '2222222222', 'Kadıköy', 250000, 'İstanbul', 'Kadıköy',
              'Moda Cad. No:10', true, 'urn:mail:defaultpk@kadikoyburger.example') RETURNING id`;
    await tx`UPDATE erp.cari SET eirsaliye_etiket = 'urn:mail:irsaliyepk@kadikoyburger.example' WHERE id = ${kdkCari.id}`;
    // Fiyat grupları: franchise bayilerine özel fiyat, miktar kademesi; varsayılan kart fiyatı
    const [bayi] = await tx`INSERT INTO erp.fiyat_grubu (firma_id, kod, ad, tur, aciklama)
      VALUES (${merkez.id}, 'BAYI', 'Franchise bayi', 'satis', 'Ağdaki franchise şubeleri') RETURNING id`;
    await tx`INSERT INTO erp.fiyat_grubu (firma_id, kod, ad, tur) VALUES (${merkez.id}, 'TOPTAN', 'Toptan', 'satis'), (${merkez.id}, 'ANLASMALI', 'Anlaşmalı tedarik', 'alis')`;
    await tx`UPDATE erp.cari SET satis_fiyat_grubu_id = ${bayi.id} WHERE id = ${kdkCari.id}`;
    await tx`INSERT INTO erp.urun_fiyat (ag_id, firma_id, urun_id, tur, liste, fiyat_grubu_id, birim, min_miktar, fiyat) VALUES
      (${ag.id}, ${merkez.id}, ${u['HAM-001']}, 'satis', 'Genel', NULL, 'ADET', 1, 26),
      (${ag.id}, ${merkez.id}, ${u['HAM-001']}, 'satis', 'Franchise bayi', ${bayi.id}, 'ADET', 1, 24),
      (${ag.id}, ${merkez.id}, ${u['HAM-001']}, 'satis', 'Franchise bayi', ${bayi.id}, 'ADET', 500, 23)`;
    await tx`INSERT INTO erp.urun_fiyat_ayar (firma_id, urun_id, satis_fiyati, satis_iskonto, alis_fiyati, hedef_karlilik) VALUES
      (${merkez.id}, ${u['HAM-001']}, 27, 0, 18.5, 30),
      (${merkez.id}, ${u['HAM-002']}, 8.4, 2.5, 6.2, 25)`;
    await tx`INSERT INTO erp.cari_hareket (firma_id, cari_id, belge_turu, belge_no, aciklama, borc) VALUES
      (${merkez.id}, ${kdkCari.id}, 'fatura', 'MRK2026000045', 'Haftalık ikmal', 18250.00)`;
    await tx`INSERT INTO erp.cari (firma_id, kod, tur, unvan, telefon)
      VALUES (${fr1.id}, 'M-001', 'musteri', 'Moda Ofis Yemek Siparişleri', '0216 111 11 11')`;
    const [banka] = await tx`INSERT INTO erp.finans_hesap (firma_id, tur, kod, ad, banka_adi, sube, iban) VALUES
      (${merkez.id}, 'banka', 'BNK-01', 'Ziraat Bankası TL', 'Ziraat Bankası', 'Ataşehir', 'TR330001000000000000000001') RETURNING id`;
    await tx`INSERT INTO erp.finans_hesap (firma_id, tur, kod, ad) VALUES (${merkez.id}, 'kasa', 'KASA-01', 'Merkez kasa'), (${fr1.id}, 'kasa', 'KASA-01', 'Moda kasa')`;
    await tx`INSERT INTO erp.finans_hesap (firma_id, tur, kod, ad, banka_adi, banka_hesap_id, komisyon_orani)
      VALUES (${merkez.id}, 'pos', 'POS-01', 'Ziraat sanal POS', 'Ziraat Bankası', ${banka.id}, 1.6)`;
    // Muhasebe: merkez ve Kadıköy için standart hesap planı; kasa/banka/POS kartları muhasebe hesabına bağlı.
    for (const f of [merkez.id, fr1.id]) {
      await tx`INSERT INTO erp.muhasebe_hesap ${tx(standartHesapPlani().map((h) => ({ firma_id: f, kod: h.kod, ad: h.ad, bakiye_turu: h.bakiyeTuru })))}`;
    }
    await tx`UPDATE erp.finans_hesap SET muhasebe_kodu = CASE tur WHEN 'kasa' THEN '100.01' WHEN 'banka' THEN '102.01' ELSE '108.01' END
      WHERE firma_id IN (${merkez.id}, ${fr1.id})`;
    return { agId: ag.id, merkezId: merkez.id, kadikoyId: fr1.id, cankayaId: fr2.id };
  }) as Promise<OrnekVeri>;
}
