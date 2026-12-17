import { useState } from 'react';
import type { DonemToplami, KarlilikDonemi, KarlilikSatiri, YonetimCariSatiri, YonetimGrubu } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import { Baslik, Durum, tarih, useVeri } from '../bilesenler/ortak';

const KUR = 'erp.yonetim.kur';
const para = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tam = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const tl = (n: number) => `${para.format(n)} TL`;
const yuzde = (yeni: number, eski: number) => (eski === 0 ? null : Math.round(((yeni - eski) / Math.abs(eski)) * 1000) / 10);
const KOVALAR = ['0–30 gün', '31–60 gün', '61–90 gün', '90+ gün'];

/** Yönetim özeti: borç alacak toplu listesi ve yöneticinin bir bakışta görmek istediği göstergeler. */
export function Yonetim() {
  const { api, firmaId, ben, git, izin } = useBaglam();
  const [kur, setKur] = useState<number | null>(() => {
    const k = Number(localStorage.getItem(KUR)); return k > 0 ? k : null;
  });
  const { veri: o, hata, yenile } = useVeri(() => api.yonetimOzeti(firmaId), [firmaId]);
  const firma = ben.firmalar.find((f) => f.id === firmaId)?.unvan;
  const usd = (n: number) => (kur ? `$ ${tam.format(n / kur)}` : null);
  const kurYaz = (v: string) => {
    const n = Number(v.replace(',', '.'));
    setKur(n > 0 ? n : null);
    try { n > 0 ? localStorage.setItem(KUR, String(n)) : localStorage.removeItem(KUR); } catch { /* yok say */ }
  };

  return (
    <>
      <Baslik ikon="yonetim" baslik="Yönetim" aciklama="Alacaklar, borçlar, stok değeri, satış performansı ve bekleyen işler tek sayfada.">
        <button onClick={() => yenile()}><Ikon ad="yenile" />Tazele</button>
        <button onClick={() => print()} disabled={!o}><Ikon ad="yazdir" />Yazdır</button>
      </Baslik>
      <Durum hata={hata} yukleniyor={!o && !hata} />
      {o && (
        <div className="yonetim">
          <div className="yonetim-ust">
            <div><b>{firma}</b> · {tarih(o.bugun)} · tutarlar KDV hariç TL{kur ? `, 1 USD = ${para.format(kur)} TL` : ''}</div>
            <label className="kur">USD kuru<input id="yonetim-kur" inputMode="decimal" placeholder="Örn. 42,50" defaultValue={kur ? String(kur).replace('.', ',') : ''} onBlur={(e) => kurYaz(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') kurYaz(e.currentTarget.value); }} /></label>
          </div>

          <div className="yonetim-kpi">
            <Kpi ad="Toplam alacak" deger={o.alacaklar.toplam} alt={usd(o.alacaklar.toplam)} ikon="para" tur="iyi" />
            <Kpi ad="Toplam borç" deger={o.borclar.toplam} alt={usd(o.borclar.toplam)} ikon="cikis" tur="kotu" />
            <Kpi ad="Fark (alacak − borç)" deger={o.fark} alt={usd(o.fark)} ikon="hareket" tur={o.fark >= 0 ? 'iyi' : 'kotu'} />
            {o.stok && <Kpi ad="Stok değeri" deger={o.stok.deger} alt={usd(o.stok.deger) ?? `${o.stok.kalem} kalem, ortalama maliyetle`} ikon="stok" />}
            <Kpi ad="Net durum (fark + stok)" deger={o.netDurum} alt={usd(o.netDurum)} ikon="yonetim" tur={o.netDurum >= 0 ? 'iyi' : 'kotu'} vurgu />
          </div>

          <div className="ab-tablolar">
            <AbTablo baslik="Alacaklarımız" tur="alacak" kur={kur} toplam={o.alacaklar.toplam} satirlar={[
              { ad: 'Müşterilerden alacaklar', g: o.alacaklar.musteriler },
              { ad: 'Tedarikçilere verilen avanslar', g: o.alacaklar.tedarikciAvanslari },
            ]} />
            <AbTablo baslik="Borçlarımız" tur="borc" kur={kur} toplam={o.borclar.toplam} satirlar={[
              { ad: 'Tedarikçilere borçlar', g: o.borclar.tedarikciler },
              { ad: 'Müşterilerden alınan avanslar', g: o.borclar.musteriAvanslari },
            ]} />
          </div>

          <div className="yonetim-iki">
            <section className="panel">
              <h2><Ikon ad="hareket" />Dönem karşılaştırması</h2>
              <DonemTablosu buAy={o.donem.buAy} gecenAy={o.donem.gecenAy} buYil={o.donem.buYil} />
            </section>
            <section className="panel">
              <h2><Ikon ad="uyari" />Vade yaşlandırması</h2>
              <Yaslandirma alacak={o.yaslandirma.alacak} borc={o.yaslandirma.borc} />
              <p className="ipucu">Açık bakiye, carinin en yeni faturalarından geriye doğru eşlenerek yaşlandırılır.</p>
            </section>
          </div>

          <section className="panel">
            <h2><Ikon ad="siparisler" />Bekleyen işler</h2>
            <div className="is-kutulari">
              <IsKutusu ikon="satis" ad="Açık satış siparişi" sayi={o.siparisler.satis.adet} alt={`${tl(o.siparisler.satis.tutar)} teslim bekliyor`} uyari={o.siparisler.satis.geciken ? `${o.siparisler.satis.geciken} sipariş gecikmiş` : undefined} git={() => git('siparisler')} />
              <IsKutusu ikon="satinalma" ad="Açık satınalma siparişi" sayi={o.siparisler.satinalma.adet} alt={`${tl(o.siparisler.satinalma.tutar)} gelecek`} uyari={o.siparisler.satinalma.geciken ? `${o.siparisler.satinalma.geciken} sipariş gecikmiş` : undefined} git={() => git('siparisler')} />
              <IsKutusu ikon="kamyon" ad="Bekleyen sevkiyat" sayi={o.sevkiyat.bekleyen} alt={`${o.sevkiyat.yolda} araç yolda`} git={() => git('sevkiyat')} />
              <IsKutusu ikon="fatura" ad="e-Fatura sorunu" sayi={o.efatura.hatali} alt={o.efatura.bekleyen ? `${o.efatura.bekleyen} fatura gönderiliyor` : 'Hatalı ya da reddedilen'} uyari={o.efatura.hatali ? 'İncelenmeli' : undefined} git={() => git('faturalar')} />
              {o.stok && <IsKutusu ikon="uyari" ad="Kritik stok" sayi={o.stok.kritik} alt="Kritik seviyede ya da altında" uyari={o.stok.kritik ? 'Sipariş verilmeli' : undefined} git={() => git('stok')} />}
              {o.stok && <IsKutusu ikon="stok" ad="Eksi stok" sayi={o.stok.eksi} alt="Bakiyesi eksiye düşmüş" uyari={o.stok.eksi ? 'Sayım gerekli' : undefined} git={() => git('rapor-envanter')} />}
              <IsKutusu ikon="cariler" ad="Risk limitini aşan" sayi={o.riskAsanlar.length} alt="Cari" uyari={o.riskAsanlar.length ? 'Sevkiyat öncesi kontrol' : undefined} />
            </div>
          </section>

          {izin('stok.oku') && <KarlilikBolumu />}

          {o.riskAsanlar.length > 0 && (
            <section className="panel">
              <h2><Ikon ad="uyari" />Risk limitini aşan cariler</h2>
              <div className="scroll"><table className="stack yonetim-tablo">
                <thead><tr><th>Cari</th><th className="s">Bakiye</th><th className="s">Risk limiti</th><th className="s">Aşım</th><th className="s">En eski açık</th></tr></thead>
                <tbody>{o.riskAsanlar.map((c) => (
                  <tr key={c.id} className="tik" onClick={() => git(`cariekstre-${c.id}`)}>
                    <td data-l="Cari"><b>{c.unvan}</b> <span className="kod">{c.kod}</span></td>
                    <td data-l="Bakiye" className="s">{tl(c.tutar)}</td><td data-l="Risk limiti" className="s">{tl(c.riskLimiti ?? 0)}</td>
                    <td data-l="Aşım" className="s eksi"><b>{tl(c.riskAsimi ?? 0)}</b></td><td data-l="En eski açık" className="s">{c.enEskiGun ?? '—'} gün</td>
                  </tr>
                ))}</tbody>
              </table></div>
            </section>
          )}

          {o.ag.length > 1 && (
            <section className="panel">
              <h2><Ikon ad="firma" />Franchise ağı karşılaştırması</h2>
              <div className="scroll"><table className="stack yonetim-tablo">
                <thead><tr><th>Firma</th><th className="s">Alacak</th><th className="s">Borç</th><th className="s">Fark</th><th className="s">Stok değeri</th><th className="s">Bu ay satış</th><th className="s">Net durum</th></tr></thead>
                <tbody>{o.ag.map((f) => (
                  <tr key={f.firmaId} className={f.firmaId === firmaId ? 'secili' : ''}>
                    <td data-l="Firma"><b>{f.unvan}</b></td>
                    <td data-l="Alacak" className="s">{tl(f.alacak)}</td><td data-l="Borç" className="s">{tl(f.borc)}</td>
                    <td data-l="Fark" className={`s ${f.fark < 0 ? 'eksi' : ''}`}>{tl(f.fark)}</td>
                    <td data-l="Stok değeri" className="s">{f.stokDegeri === null ? '—' : tl(f.stokDegeri)}</td>
                    <td data-l="Bu ay satış" className="s">{tl(f.buAySatis)}</td>
                    <td data-l="Net durum" className={`s ${f.netDurum < 0 ? 'eksi' : ''}`}><b>{tl(f.netDurum)}</b></td>
                  </tr>
                ))}</tbody>
                <tfoot><tr>
                  <td>Ağ toplamı</td>
                  {(['alacak', 'borc', 'fark'] as const).map((k) => <td key={k} className="s">{tl(o.ag.reduce((t, f) => t + f[k], 0))}</td>)}
                  <td className="s">{tl(o.ag.reduce((t, f) => t + (f.stokDegeri ?? 0), 0))}</td>
                  <td className="s">{tl(o.ag.reduce((t, f) => t + f.buAySatis, 0))}</td>
                  <td className="s">{tl(o.ag.reduce((t, f) => t + f.netDurum, 0))}</td>
                </tr></tfoot>
              </table></div>
            </section>
          )}

          <h2 className="yonetim-ara-baslik">Ayrıntılar</h2>
          <div className="detay-iki">
            <div className="detay-kolon">
              <DetayGrubu baslik="Müşterilerden alacaklar" g={o.alacaklar.musteriler} kur={kur} />
              <DetayGrubu baslik="Tedarikçilere verilen avanslar" g={o.alacaklar.tedarikciAvanslari} kur={kur} />
            </div>
            <div className="detay-kolon">
              <DetayGrubu baslik="Tedarikçilere borçlar" g={o.borclar.tedarikciler} kur={kur} borc />
              <DetayGrubu baslik="Müşterilerden alınan avanslar" g={o.borclar.musteriAvanslari} kur={kur} borc />
            </div>
          </div>
          <p className="ipucu">Kasa, banka ve çek/senet hesapları bu sürümde yok; o modüller eklenince nakit mevcutları ve portföydeki çekler de bu rapora girecek.</p>
        </div>
      )}
    </>
  );
}

function Kpi(p: { ad: string; deger: number; alt?: string | null; ikon: IkonAdi; tur?: 'iyi' | 'kotu'; vurgu?: boolean }) {
  return (
    <div className={`kpi ${p.tur ?? ''} ${p.vurgu ? 'vurgu' : ''}`}>
      <span className="kpi-ikon"><Ikon ad={p.ikon} /></span>
      <span className="kpi-ad">{p.ad}</span>
      <b>{tl(p.deger)}</b>
      {p.alt && <small>{p.alt}</small>}
    </div>
  );
}

function AbTablo(p: { baslik: string; tur: 'alacak' | 'borc'; kur: number | null; toplam: number; satirlar: { ad: string; g: YonetimGrubu }[] }) {
  return (
    <table className={`ab-tablo ${p.tur}`}>
      <thead><tr><th>{p.baslik}</th><th className="s">TL</th>{p.kur && <th className="s">USD</th>}</tr></thead>
      <tbody>{p.satirlar.map((s) => (
        <tr key={s.ad}><td>{s.ad} <span className="adet">{s.g.adet}</span></td><td className="s">{para.format(s.g.toplam)}</td>{p.kur && <td className="s">{tam.format(s.g.toplam / p.kur)}</td>}</tr>
      ))}</tbody>
      <tfoot><tr><td>Toplam</td><td className="s">{para.format(p.toplam)}</td>{p.kur && <td className="s">{tam.format(p.toplam / p.kur)}</td>}</tr></tfoot>
    </table>
  );
}

function DonemTablosu({ buAy, gecenAy, buYil }: { buAy: DonemToplami; gecenAy: DonemToplami; buYil: DonemToplami }) {
  const satirlar: { ad: string; k: keyof DonemToplami; iyiArtis: boolean }[] = [
    { ad: 'Satış', k: 'satis', iyiArtis: true }, { ad: 'Alış', k: 'alis', iyiArtis: false },
    { ad: 'Tahsilat', k: 'tahsilat', iyiArtis: true }, { ad: 'Ödeme', k: 'odeme', iyiArtis: false },
  ];
  const brut = (d: DonemToplami) => d.satis - d.alis;
  const net = (d: DonemToplami) => d.tahsilat - d.odeme;
  const Degisim = ({ y, e, iyi }: { y: number; e: number; iyi: boolean }) => {
    const d = yuzde(y, e);
    if (d === null) return <td className="s">—</td>;
    const olumlu = (d > 0) === iyi;
    return <td className={`s ${d === 0 ? '' : olumlu ? 'arti' : 'eksi'}`}>{d > 0 ? '▲' : d < 0 ? '▼' : ''} %{para.format(Math.abs(d))}</td>;
  };
  return (
    <div className="scroll"><table className="yonetim-tablo donem">
      <thead><tr><th /><th className="s">Bu ay</th><th className="s">Geçen ay</th><th className="s">Değişim</th><th className="s">Bu yıl</th></tr></thead>
      <tbody>
        {satirlar.map((s) => (
          <tr key={s.k}><td>{s.ad}</td><td className="s"><b>{para.format(buAy[s.k])}</b></td><td className="s">{para.format(gecenAy[s.k])}</td><Degisim y={buAy[s.k]} e={gecenAy[s.k]} iyi={s.iyiArtis} /><td className="s">{para.format(buYil[s.k])}</td></tr>
        ))}
        <tr className="ara-toplam"><td>Satış − alış</td><td className="s"><b>{para.format(brut(buAy))}</b></td><td className="s">{para.format(brut(gecenAy))}</td><Degisim y={brut(buAy)} e={brut(gecenAy)} iyi /><td className="s">{para.format(brut(buYil))}</td></tr>
        <tr className="ara-toplam"><td title="Tahsilat − ödeme">Nakit akışı</td><td className="s"><b>{para.format(net(buAy))}</b></td><td className="s">{para.format(net(gecenAy))}</td><Degisim y={net(buAy)} e={net(gecenAy)} iyi /><td className="s">{para.format(net(buYil))}</td></tr>
      </tbody>
    </table></div>
  );
}

function Yaslandirma({ alacak, borc }: { alacak: number[]; borc: number[] }) {
  const satir = (ad: string, l: number[], tur: string) => {
    const t = l.reduce((a, b) => a + b, 0);
    return (
      <div className={`yas-satir ${tur}`}>
        <div className="yas-ust"><b>{ad}</b><span>{tl(t)}</span></div>
        <div className="yas-cubuk" role="img" aria-label={`${ad} yaşlandırması`}>
          {l.map((v, i) => v > 0 && <span key={i} className={`k${i}`} style={{ flexGrow: v }} title={`${KOVALAR[i]}: ${tl(v)}`} />)}
          {t === 0 && <span className="bos-cubuk" />}
        </div>
        <div className="yas-kovalar">{l.map((v, i) => <div key={i}><small><i className={`k${i}`} />{KOVALAR[i]}</small><span>{para.format(v)}</span></div>)}</div>
      </div>
    );
  };
  return <div className="yaslandirma">{satir('Alacaklar', alacak, 'alacak')}{satir('Borçlar', borc, 'borc')}</div>;
}

function IsKutusu(p: { ikon: IkonAdi; ad: string; sayi: number; alt: string; uyari?: string; git?: () => void }) {
  const icerik = <>
    <span className="is-ikon"><Ikon ad={p.ikon} /></span>
    <b>{p.sayi}</b><span className="is-ad">{p.ad}</span><small>{p.alt}</small>
    {p.uyari && <em>{p.uyari}</em>}
  </>;
  return p.git
    ? <button type="button" className={`is-kutu ${p.uyari ? 'dikkat' : ''}`} onClick={p.git}>{icerik}</button>
    : <div className={`is-kutu ${p.uyari ? 'dikkat' : ''}`}>{icerik}</div>;
}

function DetayGrubu({ baslik, g, kur, borc }: { baslik: string; g: YonetimGrubu; kur: number | null; borc?: boolean }) {
  const { git } = useBaglam();
  return (
    <section className={`detay-grup ${borc ? 'borc' : 'alacak'}`}>
      <header><span>{baslik} <em>{g.adet}</em></span><b>{tl(g.toplam)}</b></header>
      {g.satirlar.length === 0 ? <p className="bos">Kayıt yok.</p> : (
        <table>
          <tbody>{g.satirlar.map((c: YonetimCariSatiri, i) => (
            <tr key={c.id} className="tik" onClick={() => git(`cariekstre-${c.id}`)} title="Cari ekstresini aç">
              <td className="no">{i + 1}/{g.adet}</td>
              <td><b>{c.unvan}</b><span className="kod">{c.kod}{c.enEskiGun !== null ? ` · ${c.enEskiGun} gün` : ''}{c.riskAsimi ? ' · risk aşıldı' : ''}</span></td>
              <td className="s">{para.format(c.tutar)}{kur && <small>$ {tam.format(c.tutar / kur)}</small>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}

const DONEMLER: { ad: KarlilikDonemi; yazi: string }[] = [
  { ad: 'buAy', yazi: 'Bu ay' }, { ad: 'gecenAy', yazi: 'Geçen ay' }, { ad: 'son3Ay', yazi: 'Son 3 ay' }, { ad: 'buYil', yazi: 'Bu yıl' },
];
type Siralama = 'kar' | 'satisTutari' | 'marj' | 'satisMiktari' | 'stokGunu';
const yzd = (n: number | null) => (n === null ? '—' : `%${para.format(n)}`);
const mkt = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });

/** Ürün bazında satış ve kârlılık: dönem ve depo seçilir, en kârlı ve zarar eden ürünler öne çıkar. */
function KarlilikBolumu() {
  const { api, firmaId, git } = useBaglam();
  const [donem, setDonem] = useState<KarlilikDonemi>('buAy');
  const [depoId, setDepoId] = useState('');
  const [sirala, setSirala] = useState<Siralama>('kar');
  const depolar = useVeri(() => api.depolar(firmaId), [firmaId]);
  const { veri: k, hata } = useVeri(() => api.urunKarliligi(firmaId, { donem, depoId: depoId || undefined }), [firmaId, donem, depoId]);
  const satirlar = [...(k?.satirlar ?? [])].sort((a, b) => sirala === 'stokGunu'
    ? (a.stokGunu ?? Infinity) - (b.stokGunu ?? Infinity)
    : (b[sirala] ?? -Infinity) - (a[sirala] ?? -Infinity));
  const enKarli = (k?.satirlar ?? []).filter((x) => (x.kar ?? 0) > 0).slice(0, 5);
  const enYuksek = Math.max(1, ...enKarli.map((x) => x.kar ?? 0));
  const zarar = (k?.satirlar ?? []).filter((x) => x.kar !== null && x.kar < 0).sort((a, b) => (a.kar ?? 0) - (b.kar ?? 0)).slice(0, 5);
  const Th = ({ ad, yazi, s }: { ad: Siralama; yazi: string; s?: boolean }) => (
    <th className={`${s ? 's' : ''} siralanir ${sirala === ad ? 'aktif' : ''}`} aria-sort={sirala === ad ? 'descending' : undefined}>
      <button type="button" onClick={() => setSirala(ad)}>{yazi}{sirala === ad ? ' ▼' : ''}</button>
    </th>
  );
  const marjSinif = (m: number | null) => (m === null ? '' : m < 0 ? 'eksi' : m < 15 ? 'dusuk' : 'arti');
  return (
    <section className="panel karlilik">
      <div className="karlilik-ust">
        <h2><Ikon ad="para" />Ürün satışları ve kârlılık</h2>
        <div className="karlilik-secim">
          <div className="secmeli" role="group" aria-label="Dönem">
            {DONEMLER.map((d) => <button key={d.ad} type="button" className={donem === d.ad ? 'secili' : ''} onClick={() => setDonem(d.ad)}>{d.yazi}</button>)}
          </div>
          <select id="karlilik-depo" aria-label="Depo" value={depoId} onChange={(e) => setDepoId(e.target.value)}>
            <option value="">Tüm depolar</option>{depolar.veri?.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
          </select>
        </div>
      </div>
      <Durum hata={hata} yukleniyor={!k && !hata} />
      {k && (
        <>
          <p className="ipucu">{tarih(k.baslangic)} – {tarih(k.bitis)} arası satış faturaları (iadeler düşülmüş, KDV hariç). Maliyet: son 1 yılın ağırlıklı ortalama alış maliyeti; alış yoksa son alış fiyatı.</p>
          <div className="karlilik-ozet">
            <div><span>Satış</span><b>{tl(k.toplam.satisTutari)}</b></div>
            <div><span>Satılan malın maliyeti</span><b>{tl(k.toplam.maliyetTutari)}</b></div>
            <div className={k.toplam.kar < 0 ? 'kotu' : 'iyi'}><span>Brüt kâr</span><b>{tl(k.toplam.kar)}</b></div>
            <div><span>Kâr marjı (kâr / satış)</span><b>{yzd(k.toplam.marj)}</b></div>
            <div><span>Kâr oranı (kâr / maliyet)</span><b>{yzd(k.toplam.karOrani)}</b></div>
          </div>
          {k.satirlar.length === 0 ? <p className="bos">Bu dönemde{depoId ? ' bu depodan' : ''} satış faturası yok.</p> : (
            <>
              <div className="karlilik-iki">
                <div>
                  <h3>En çok kâr getirenler</h3>
                  {enKarli.length === 0 ? <p className="bos">Kâr eden ürün yok.</p> : enKarli.map((x) => (
                    <div key={x.urunId} className="kar-cubuk">
                      <span className="ad">{x.ad}</span>
                      <span className="cubuk"><i style={{ width: `${((x.kar ?? 0) / enYuksek) * 100}%` }} /></span>
                      <b>{tl(x.kar ?? 0)}</b><small>{yzd(x.marj)}</small>
                    </div>
                  ))}
                </div>
                <div>
                  <h3>Zarar edenler</h3>
                  {zarar.length === 0 ? <p className="iyi-not"><Ikon ad="onay" />Bu dönemde maliyetinin altında satılan ürün yok.</p> : zarar.map((x) => (
                    <div key={x.urunId} className="kar-cubuk zarar">
                      <span className="ad">{x.ad}</span><b>{tl(x.kar ?? 0)}</b><small>{yzd(x.marj)}</small>
                    </div>
                  ))}
                  {k.toplam.maliyetsizKalem > 0 && <p className="ipucu">{k.toplam.maliyetsizKalem} ürünün alış maliyeti olmadığı için kârı hesaplanamadı.</p>}
                </div>
              </div>
              <div className="scroll"><table className="stack yonetim-tablo karlilik-tablo">
                <thead><tr>
                  <th>Ürün</th><Th ad="satisMiktari" yazi="Satış miktarı" s /><Th ad="satisTutari" yazi="Satış tutarı" s />
                  <th className="s">Ort. satış fiyatı</th><th className="s">Birim maliyet</th><th className="s">Maliyet</th>
                  <Th ad="kar" yazi="Kâr" s /><Th ad="marj" yazi="Marj" s /><th className="s">Kâr oranı</th>
                  <th className="s">{depoId ? 'Depoda' : 'Stokta'}</th><Th ad="stokGunu" yazi="Stok günü" s />
                </tr></thead>
                <tbody>{satirlar.map((x: KarlilikSatiri) => (
                  <tr key={x.urunId} className="tik" title="Stok ekstresini aç" onClick={() => git(`rapor-stokekstre-${x.urunId}`)}>
                    <td data-l="Ürün"><b>{x.ad}</b> <span className="kod">{x.kod}{x.kategori ? ` · ${x.kategori}` : ''}</span></td>
                    <td data-l="Satış miktarı" className="s">{mkt.format(x.satisMiktari)} {x.birim}</td>
                    <td data-l="Satış tutarı" className="s">{para.format(x.satisTutari)}</td>
                    <td data-l="Ort. satış fiyatı" className="s">{x.ortalamaSatisFiyati === null ? '—' : para.format(x.ortalamaSatisFiyati)}</td>
                    <td data-l="Birim maliyet" className="s">{x.birimMaliyet === null ? '—' : para.format(x.birimMaliyet)}</td>
                    <td data-l="Maliyet" className="s">{x.maliyetTutari === null ? '—' : para.format(x.maliyetTutari)}</td>
                    <td data-l="Kâr" className={`s ${x.kar !== null && x.kar < 0 ? 'eksi' : ''}`}><b>{x.kar === null ? '—' : para.format(x.kar)}</b></td>
                    <td data-l="Marj" className="s"><span className={`marj ${marjSinif(x.marj)}`}>{yzd(x.marj)}</span></td>
                    <td data-l="Kâr oranı" className="s">{yzd(x.karOrani)}</td>
                    <td data-l={depoId ? 'Depoda' : 'Stokta'} className={`s ${x.stok < 0 ? 'eksi' : ''}`}>{mkt.format(x.stok)}</td>
                    <td data-l="Stok günü" className="s">{x.stokGunu === null ? '—' : `${x.stokGunu} gün`}</td>
                  </tr>
                ))}</tbody>
                <tfoot><tr>
                  <td>Toplam · {k.satirlar.length} ürün</td><td /><td className="s">{para.format(k.toplam.satisTutari)}</td><td /><td />
                  <td className="s">{para.format(k.toplam.maliyetTutari)}</td><td className="s">{para.format(k.toplam.kar)}</td>
                  <td className="s">{yzd(k.toplam.marj)}</td><td className="s">{yzd(k.toplam.karOrani)}</td><td /><td />
                </tr></tfoot>
              </table></div>
              <p className="ipucu">Stok günü: mevcut stoğun bu dönemdeki satış hızıyla kaç gün yeteceği. Satıra tıklayınca ürünün ekstresi açılır.</p>
            </>
          )}
        </>
      )}
    </section>
  );
}
