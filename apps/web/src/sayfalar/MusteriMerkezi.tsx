/**
 * Müşteri Merkezi (Desen): solda cari listesi, sağda seçili carinin bakiyesi, cari için tek tıkla açılan
 * ödeme / tahsilat / satış / satınalma / stok / finans / dekont işlemleri ve altta cari hareketleri.
 */
import { useMemo, useState } from 'react';
import type { Cari, CariHareket } from '../api/tipler';
import { Ikon } from '../bilesenler/Ikon';
import { Durum, Pencere, bugun, tarih, tl, useForm, useVeri } from '../bilesenler/ortak';
import { useBaglam } from '../baglam';
import { BELGE_TURLERI } from './Cariler';
import { YeniSiparis } from './Siparisler';

type Dekont = 'acilis' | 'alacak' | 'borc' | 'kurfarki';
const DEKONT_ADI: Record<Dekont, string> = { acilis: 'Cari açılış fişi', alacak: 'Cari alacak dekontu', borc: 'Cari borç dekontu', kurfarki: 'Kur farkı fişi' };
const SECILI = 'erp.musterimerkezi.cari';

const telefonlar = (c: Cari) => {
  const l = [c.telefon, ...((c.kart?.telefonlar ?? []).map((t) => t.telefon))].filter((x): x is string => !!x);
  return [...new Set(l)];
};

export function MusteriMerkezi() {
  const { api, firmaId, git, izin } = useBaglam();
  const yaz = izin('cari.yaz');
  const sipYaz = izin('siparis.yaz');
  const stokYaz = izin('stok.yaz');
  const liste = useVeri(() => api.cariler(firmaId), [firmaId]);
  const [ara, setAra] = useState('');
  const [secId, setSecId] = useState<string | undefined>(() => { try { return sessionStorage.getItem(SECILI) ?? undefined; } catch { return undefined; } });
  const [siparis, setSiparis] = useState<'satis' | 'satinalma'>();
  const [dekont, setDekont] = useState<Dekont>();
  const form = useForm({ tarih: bugun(), belgeNo: '', tutar: '', yon: 'borc', aciklama: '' });

  const sec = (id: string) => { setSecId(id); try { sessionStorage.setItem(SECILI, id); } catch { /* yok say */ } };
  const filtreli = useMemo(() => {
    const a = ara.trim().toLocaleLowerCase('tr');
    return (liste.veri ?? []).filter((c) => c.aktif && c.sinif !== 'aday' && (!a || c.unvan.toLocaleLowerCase('tr').includes(a) || c.kod.toLocaleLowerCase('tr').includes(a)
      || telefonlar(c).some((t) => t.replace(/\D/g, '').includes(a.replace(/\D/g, '') || '#')) || c.vergiNo === a))
      .sort((x, y) => x.unvan.localeCompare(y.unvan, 'tr'));
  }, [liste.veri, ara]);
  const secili = filtreli.find((c) => c.id === secId) ?? (liste.veri ?? []).find((c) => c.id === secId && c.aktif) ?? filtreli[0];
  const detay = useVeri(() => (secili ? api.cari(firmaId, secili.id) : Promise.resolve(undefined)), [firmaId, secili?.id]);

  const fin = (t: string) => secili && git(`finansyeni-${t}~${secili.id}`);
  const musteri = secili && secili.tur !== 'tedarikci';
  const tedarikci = secili && secili.tur !== 'musteri';
  const dekontAc = (d: Dekont) => { form.sifirla(); form.setF((x) => ({ ...x, yon: d === 'alacak' ? 'alacak' : 'borc', aciklama: d === 'kurfarki' ? 'Kur farkı' : '' })); setDekont(d); };

  const Dugme = ({ yazi, onClick, kapali }: { yazi: string; onClick: () => void; kapali?: boolean }) => (
    <button type="button" className="mm-dugme" disabled={!secili || kapali} onClick={onClick}>{yazi}</button>
  );

  return (
    <div className="musteri-merkezi">
      <section className="panel mm-liste">
        <input id="mm-ara" className="mm-ara" placeholder="Cari adı, kodu, telefon ya da vergi no ile ara…" value={ara} onChange={(e) => setAra(e.target.value)} autoFocus />
        <Durum hata={liste.hata} yukleniyor={!liste.veri && !liste.hata} />
        <div className="scroll"><table className="veri-izgara sik" id="mm-cariler">
          <thead><tr><th className="no">#</th><th>Cari adı</th><th>Cari kodu</th><th>Telefon</th><th>Telefon 2</th><th>Telefon 3</th><th className="s">Bakiye</th></tr></thead>
          <tbody>
            {filtreli.map((c, i) => {
              const t = telefonlar(c);
              return (
                <tr key={c.id} className={secili?.id === c.id ? 'secili' : ''} onClick={() => sec(c.id)} onDoubleClick={() => git(`cari-${c.id}`)}>
                  <td className="no">{i + 1}</td><td className="ad" title={c.unvan}>{c.unvan}</td><td className="kod">{c.kod}</td>
                  <td>{t[0] ?? ''}</td><td>{t[1] ?? ''}</td><td>{t[2] ?? ''}</td>
                  <td className={`s ${c.bakiye > 0 ? 'arti' : c.bakiye < 0 ? 'eksi' : ''}`}>{Math.round(c.bakiye * 100) ? tl(c.bakiye) : ''}</td>
                </tr>
              );
            })}
            {liste.veri && filtreli.length === 0 && <tr><td colSpan={7} className="bos">Aramaya uyan cari yok.</td></tr>}
          </tbody>
        </table></div>
        <div className="izgara-alt"><span>{filtreli.length} cari</span>{yaz && <button className="sade" onClick={() => git('carikart-yeni')}><Ikon ad="arti" boyut={16} />Yeni cari</button>}</div>
      </section>

      <div className="mm-sag">
        <div className="mm-baslik">
          {secili ? <a href={`#cari-${secili.id}`} id="mm-cari-adi">{secili.unvan}</a> : <span className="soluk">Soldan bir cari seçin</span>}
          {secili && <span className="mm-bakiye" id="mm-bakiye">Bakiye: <b className={secili.bakiye > 0 ? 'arti' : secili.bakiye < 0 ? 'eksi' : ''}>{tl(Math.abs(secili.bakiye))}{secili.bakiye > 0 ? ' (B)' : secili.bakiye < 0 ? ' (A)' : ''}</b></span>}
          {secili && <a href={`#carikart-${secili.id}`} className="mm-ac">Aç</a>}
        </div>

        <div className="mm-gruplar">
          <fieldset className="mm-grup"><legend>Cari ödeme</legend>
            <Dugme yazi="Gönderilen havale" kapali={!yaz} onClick={() => fin('banka_giden')} />
            <Dugme yazi="Nakit ödeme" kapali={!yaz} onClick={() => fin('kasa_odeme')} />
            <Dugme yazi="Çek çıkış" kapali={!yaz} onClick={() => fin('cek_cikis')} />
            <Dugme yazi="Kendi çekimizi öde" kapali={!yaz} onClick={() => fin('cek_odeme')} />
            <Dugme yazi="Senet çıkış" kapali={!yaz} onClick={() => fin('cek_cikis')} />
          </fieldset>
          <fieldset className="mm-grup"><legend>Cari tahsilat</legend>
            <Dugme yazi="Gelen havale" kapali={!yaz} onClick={() => fin('banka_gelen')} />
            <Dugme yazi="Nakit tahsilat" kapali={!yaz} onClick={() => fin('kasa_tahsilat')} />
            <Dugme yazi="Çek giriş" kapali={!yaz} onClick={() => fin('cek_giris')} />
            <Dugme yazi="Senet giriş" kapali={!yaz} onClick={() => fin('cek_giris')} />
            <Dugme yazi="Kredi kartı tahsilatı" kapali={!yaz} onClick={() => fin('pos_tahsilat')} />
          </fieldset>
          <fieldset className="mm-grup"><legend>Satış</legend>
            <Dugme yazi="Satış siparişi" kapali={!sipYaz || !musteri} onClick={() => setSiparis('satis')} />
            <Dugme yazi="Teklif" kapali={!sipYaz || !musteri} onClick={() => git('teklifler')} />
            <Dugme yazi="İrsaliye" onClick={() => git('irsaliyeler')} />
            <Dugme yazi="Satış faturası" onClick={() => git('satisfaturayeni-toptan')} />
          </fieldset>
          <fieldset className="mm-grup"><legend>Satınalma</legend>
            <Dugme yazi="Satınalma siparişi" kapali={!sipYaz || !tedarikci} onClick={() => setSiparis('satinalma')} />
            <Dugme yazi="İrsaliye" onClick={() => git('irsaliyeler')} />
            <Dugme yazi="Satınalma faturası" onClick={() => git('alisfaturayeni-alis')} />
          </fieldset>
          <fieldset className="mm-grup"><legend>Stok</legend>
            <Dugme yazi="Açılış fişi" kapali={!stokYaz} onClick={() => git('evrak-yeni-acilis')} />
            <Dugme yazi="Sayım fişi" kapali={!stokYaz} onClick={() => git('evrak-yeni-sayim')} />
            <Dugme yazi="Fire fişi" kapali={!stokYaz} onClick={() => git('evrak-yeni-fire')} />
            <Dugme yazi="Sarf fişi" kapali={!stokYaz} onClick={() => git('evrak-yeni-cikis')} />
            <Dugme yazi="Depolar arası transfer" kapali={!stokYaz} onClick={() => git('evrak-yeni-transfer')} />
            <Dugme yazi="Hızlı stok" kapali={!stokYaz} onClick={() => git('stokhizli')} />
          </fieldset>
          <fieldset className="mm-grup genis"><legend>Finans</legend>
            <Dugme yazi="Kasa virman" kapali={!yaz} onClick={() => git('finansyeni-virman')} />
            <Dugme yazi="Bankaya yatırılan" kapali={!yaz} onClick={() => git('finansyeni-virman')} />
            <Dugme yazi="Bankadan çekilen" kapali={!yaz} onClick={() => git('finansyeni-virman')} />
            <Dugme yazi="Banka virman" kapali={!yaz} onClick={() => git('finansyeni-virman')} />
            <Dugme yazi="Çek / senet bordrosu" onClick={() => git('finansevrak-bordro')} />
            <Dugme yazi="Toplu fiş (mahsup)" kapali={!yaz} onClick={() => fin('mahsup')} />
          </fieldset>
          <fieldset className="mm-grup genis"><legend>Cari dekontları</legend>
            <Dugme yazi="Cari açılış fişi" kapali={!yaz} onClick={() => dekontAc('acilis')} />
            <Dugme yazi="Cari alacak dekontu" kapali={!yaz} onClick={() => dekontAc('alacak')} />
            <Dugme yazi="Cari borç dekontu" kapali={!yaz} onClick={() => dekontAc('borc')} />
            <Dugme yazi="Cari virman fişi" kapali={!yaz} onClick={() => fin('mahsup')} />
            <Dugme yazi="Kur farkı fişi" kapali={!yaz} onClick={() => dekontAc('kurfarki')} />
          </fieldset>
        </div>

        <section className="panel mm-hareket">
          <div className="panel-ust"><h2>Cari hareketler</h2>{secili && <button className="sade" onClick={() => git(`cariekstre-${secili.id}`)}><Ikon ad="yazdir" boyut={16} />Yazdır / ekstre</button>}</div>
          <Durum hata={detay.hata} yukleniyor={!!secili && !detay.veri && !detay.hata} />
          {detay.veri && <div className="scroll"><table className="veri-izgara sik" id="mm-hareketler">
            <thead><tr><th>Tarih</th><th>Evrak türü</th><th>Evrak no</th><th>Döviz</th><th className="s">Tutar</th><th className="s">Kur</th><th className="s">Yerel tutar</th><th className="s">Bakiye</th><th>Açıklama</th></tr></thead>
            <tbody>
              {detay.veri.hareketler.map((h: CariHareket) => {
                const t = h.borc - h.alacak;
                return (
                  <tr key={h.id} onDoubleClick={() => h.finansEvrakId && git(`finansevrakdetay-${h.finansEvrakId}`)}>
                    <td>{tarih(h.tarih)}</td><td>{BELGE_TURLERI[h.belgeTuru]}</td>
                    <td className="kod">{h.finansEvrakId ? <a href={`#finansevrakdetay-${h.finansEvrakId}`}>{h.belgeNo}</a> : h.belgeNo ?? ''}</td>
                    <td>TL</td><td className={`s ${t < 0 ? 'eksi' : ''}`}>{tl(t)}</td><td className="s">1,0000</td><td className={`s ${t < 0 ? 'eksi' : ''}`}>{tl(t)}</td>
                    <td className="s">{tl(h.bakiye ?? 0)}</td><td className="sar">{h.aciklama ?? ''}</td>
                  </tr>
                );
              })}
              {detay.veri.hareketler.length === 0 && <tr><td colSpan={9} className="bos">Bu carinin hareketi yok.</td></tr>}
            </tbody>
          </table></div>}
        </section>
      </div>

      {siparis && <YeniSiparis tur={siparis} acik ilkCariId={secili?.id} kapat={() => setSiparis(undefined)} olustu={(x) => git(`siparis-${x.id}`)} />}
      <Pencere baslik={dekont ? `${DEKONT_ADI[dekont]} · ${secili?.unvan ?? ''}` : ''} acik={!!dekont} kapat={() => setDekont(undefined)} onKaydet={async () => {
        if (!secili || !dekont) return;
        const t = Number(form.f.tutar);
        const borc = dekont === 'borc' || ((dekont === 'acilis' || dekont === 'kurfarki') && form.f.yon === 'borc');
        await api.cariHareketEkle(firmaId, secili.id, {
          tarih: form.f.tarih, belgeTuru: dekont === 'acilis' ? 'acilis' : 'duzeltme', belgeNo: form.f.belgeNo || undefined,
          aciklama: form.f.aciklama || DEKONT_ADI[dekont], borc: borc ? t : 0, alacak: borc ? 0 : t,
        });
        detay.yenile(); liste.yenile();
      }}>
        <div className="izgara">
          <label>Tarih<input type="date" required {...form.alan('tarih')} /></label>
          <label>Belge no<input {...form.alan('belgeNo')} /></label>
          {(dekont === 'acilis' || dekont === 'kurfarki') && <label>Yön<select {...form.alan('yon')}>
            <option value="borc">Borç (cari bize borçlu)</option><option value="alacak">Alacak (biz cariye borçluyuz)</option>
          </select></label>}
          <label>Tutar (TL)<input type="number" required min="0.01" step="0.01" {...form.alan('tutar')} /></label>
        </div>
        <label>Açıklama<input {...form.alan('aciklama')} /></label>
        <p className="ipucu">{dekont === 'alacak' ? 'Cariyi alacaklandırır (bakiyesini azaltır).' : dekont === 'borc' ? 'Cariyi borçlandırır (bakiyesini artırır).' : 'Muhasebe fişi arka planda oluşur.'}</p>
      </Pencere>
    </div>
  );
}
