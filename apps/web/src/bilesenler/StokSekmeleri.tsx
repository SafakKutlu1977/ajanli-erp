/**
 * Stok modülünün Desen tarzı şerit menüsü: Tanımlar, Hesaplar ve Evrak listesi grupları.
 * Stok bölümündeki her ekranın üstünde durur; küçültülebilir ve durumu hatırlanır.
 */
import { useState } from 'react';
import { useBaglam } from '../baglam';
import { Ikon, type IkonAdi } from './Ikon';
import { useKalici } from './ListeDuzeni';

export interface Oge { yazi: string; rota: string; ikon: IkonAdi; esdeger?: string[] }
export interface Grup { baslik: string; sutunlar: Oge[][] }

const t = (tur: string) => `stoktanim-${tur}`;
export const STOK_MENUSU: Grup[] = [
  { baslik: 'Tanımlar', sutunlar: [
    [{ yazi: 'Parti takibi', rota: 'stokpartiler', ikon: 'barkod' }, { yazi: 'Stok gider grupları', rota: t('gider_grubu'), ikon: 'para' }, { yazi: 'Fiyat listesi', rota: 'fiyatlistesi-satis', ikon: 'etiket' }],
    [{ yazi: 'Fiyat listesi alış', rota: 'fiyatlistesi-alis', ikon: 'etiket' }, { yazi: 'Fiyat şablonları', rota: t('fiyat_sablonu'), ikon: 'kopyala' }, { yazi: 'İndirim grupları', rota: t('indirim_grubu'), ikon: 'para' }],
    [{ yazi: 'Ek hizmet listesi', rota: t('ek_hizmet'), ikon: 'arti' }, { yazi: 'Birim tanımları', rota: 'birimtanimlari', ikon: 'birim' }, { yazi: 'Depo listesi', rota: 'depolar', ikon: 'depolar' }],
    [{ yazi: 'Marka listesi', rota: t('marka'), ikon: 'etiket' }, { yazi: 'Sezon listesi', rota: t('sezon'), ikon: 'not' }, { yazi: 'Fiyat grupları', rota: 'fiyatgruplari', ikon: 'etiket' }],
    [{ yazi: 'Sevkiyat rutları', rota: t('sevk_rutu'), ikon: 'konum' }, { yazi: 'Sevkiyat grupları', rota: t('sevk_grubu'), ikon: 'kamyon' }, { yazi: 'Sevkiyat firmaları', rota: t('sevk_firmasi'), ikon: 'kamyon' }],
    [{ yazi: 'Boyut listesi', rota: t('boyut'), ikon: 'ozet' }, { yazi: 'Boyut grupları', rota: t('boyut_grubu'), ikon: 'ozet' }, { yazi: 'Asorti listesi', rota: t('asorti'), ikon: 'toplama' }],
    [{ yazi: 'Sayım şablonu listesi', rota: t('sayim_sablonu'), ikon: 'onay' }, { yazi: 'Stok eşleştirme listesi', rota: 'stokeslestirme', ikon: 'transfer' }, { yazi: 'Stok eşleştirme analizi', rota: 'stokeslestirme-analiz', ikon: 'rapor' }],
    [{ yazi: 'Stok parti toplu işlem', rota: 'stokpartiler-toplu', ikon: 'barkod' }, { yazi: 'ÖTV grubu listesi', rota: t('otv_grubu'), ikon: 'para' }, { yazi: 'Yazar listesi', rota: t('yazar'), ikon: 'cariler' }],
    [{ yazi: 'Kategori 1 listesi', rota: t('kategori1'), ikon: 'etiket' }, { yazi: 'Kategori 2 listesi', rota: t('kategori2'), ikon: 'etiket' }, { yazi: 'Kategori 3 listesi', rota: t('kategori3'), ikon: 'etiket' }],
    [{ yazi: 'Stok nitelik listesi', rota: t('nitelik'), ikon: 'onay' }],
  ] },
  { baslik: 'Hesaplar', sutunlar: [
    [{ yazi: 'Hizmet hesapları', rota: 'stokkartlari-hizmet', ikon: 'restoran' }, { yazi: 'Malzeme hesapları', rota: 'stokkartlari', ikon: 'urunler', esdeger: ['urunler'] }, { yazi: 'Serili malzeme hesapları', rota: 'stokkartlari-serili', ikon: 'barkod' }],
    [{ yazi: 'Parti listesi', rota: 'stokpartiler-liste', ikon: 'barkod' }, { yazi: 'Stok durumu', rota: 'stok', ikon: 'stok' }, { yazi: 'Toplu malzeme güncelleme', rota: 'stoktoplu', ikon: 'yenile' }],
    [{ yazi: 'Hızlı stok', rota: 'stokhizli', ikon: 'arti' }],
  ] },
  { baslik: 'Evrak listesi', sutunlar: [
    [{ yazi: 'Stok hareket listesi', rota: 'stokhareketleri', ikon: 'hareket' }, { yazi: 'Stok ekstresi', rota: 'stokekstre', ikon: 'rapor' }, { yazi: 'Stok parti hareket listesi', rota: 'stokhareketleri-parti', ikon: 'barkod' }],
    [{ yazi: 'Stok evrakları', rota: 'stokevraklari', ikon: 'not' }, { yazi: 'Stok envanteri', rota: 'rapor-envanter', ikon: 'raporlar' }, { yazi: 'Raporlar', rota: 'raporlar', ikon: 'raporlar' }],
  ] },
];

/** Bir rotanın menüde hangi öğeye düştüğü (detay ekranları kendi listesini işaretler). */
function aktifMi(o: Oge, rota: string) {
  if (rota === o.rota || o.esdeger?.includes(rota)) return true;
  if (o.rota === 'stokevraklari' && rota.startsWith('evrak-')) return true;
  if (o.rota === 'stokekstre' && rota.startsWith('stokekstre-')) return true;
  if (o.rota === 'stokkartlari' && rota.startsWith('urun-')) return true;
  return false;
}

export function StokMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="Stok" ikon="stok" anahtar="erp.stokmenu.acik" menu={STOK_MENUSU} rota={rota} aktifMi={aktifMi} />;
}

/** Desen tarzı şerit menü: üstte gruplar (sekme), altta seçili grubun öğeleri. Küçültülebilir, durumu hatırlanır. */
export function SeritMenu({ modul, ikon, anahtar, menu, rota, aktifMi: aktif }: {
  modul: string; ikon: IkonAdi; anahtar: string; menu: Grup[]; rota: string; aktifMi: (o: Oge, rota: string) => boolean;
}) {
  const { git } = useBaglam();
  const [acik, setAcik] = useKalici(anahtar, typeof matchMedia === 'undefined' || matchMedia('(min-width: 700px)').matches);
  const rotaGrubu = menu.find((g) => g.sutunlar.flat().some((o) => aktif(o, rota)))?.baslik;
  const [secim, setSecim] = useState<string>();
  const grup = menu.find((g) => g.baslik === (secim ?? rotaGrubu)) ?? menu[0];
  return (
    <nav className={`serit-menu${acik ? '' : ' kucuk'}`} aria-label={`${modul} menüsü`}>
      <div className="serit-sekmeler" role="tablist">
        <span className="serit-modul"><Ikon ad={ikon} boyut={16} />{modul}</span>
        {menu.map((g) => (
          <button key={g.baslik} type="button" role="tab" aria-selected={g === grup && acik} className={g === grup && acik ? 'secili' : ''}
            onClick={() => { setSecim(g.baslik); setAcik(true); }}>
            {g.baslik}{g.baslik === rotaGrubu && <i className="serit-nokta" aria-hidden />}
          </button>
        ))}
        <button type="button" className="serit-kucult" aria-expanded={acik} title={acik ? 'Menüyü küçült' : 'Menüyü aç'} onClick={() => setAcik(!acik)}>
          <Ikon ad="asagi" boyut={16} />
        </button>
      </div>
      {acik && (
        <div className="serit-ogeler" role="tabpanel" aria-label={grup.baslik}>
          {grup.sutunlar.flat().map((o) => (
            <button key={o.rota} type="button" className={aktif(o, rota) ? 'secili' : ''} aria-current={aktif(o, rota) ? 'page' : undefined} onClick={() => git(o.rota)}>
              <Ikon ad={o.ikon} boyut={15} /><span>{o.yazi}</span>
            </button>
          ))}
        </div>
      )}
    </nav>
  );
}

/** Eski sekme şeridi: yerini üstteki şerit menüsü aldı. */
export function StokSekmeleri(_: { aktif: string }) {
  return null;
}
