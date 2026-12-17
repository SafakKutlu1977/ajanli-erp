import { useState } from 'react';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { Ikon } from '../bilesenler/Ikon';
import type { FaturaAyarGirdisi, FaturaDurumu, FaturaSenaryo } from '../api/tipler';

const DURUM: Record<FaturaDurumu, { ad: string; sinif: string }> = {
  kesildi: { ad: 'Kesildi', sinif: '' }, gonderiliyor: { ad: 'Gönderiliyor', sinif: 'mavi' }, gonderildi: { ad: 'Alıcıya iletildi', sinif: 'mavi' },
  kabul: { ad: 'Kabul edildi', sinif: 'yesil' }, red: { ad: 'Reddedildi', sinif: 'v' }, hata: { ad: 'Gönderim hatası', sinif: 'v' }, iptal: { ad: 'İptal', sinif: 'soluk' },
};
const SENARYO: Record<FaturaSenaryo, string> = { TEMELFATURA: 'e-Fatura (temel)', TICARIFATURA: 'e-Fatura (ticari)', EARSIVFATURA: 'e-Arşiv', KAGIT: 'Kâğıt' };

export const FaturaDurumEtiketi = ({ durum }: { durum: FaturaDurumu }) => <span className={`etiket durum ${DURUM[durum].sinif}`}>{DURUM[durum].ad}</span>;

export function Faturalar() {
  const { api, firmaId, izin, git } = useBaglam();
  const [yon, setYon] = useState<'satis' | 'alis'>('satis');
  const [ayarAcik, setAyarAcik] = useState(false);
  const { veri, hata } = useVeri(() => api.faturalar(firmaId, { yon }), [firmaId, yon]);
  const buAy = bugun().slice(0, 7);
  const ay = veri?.filter((f) => f.tarih.startsWith(buAy) && f.durum !== 'iptal') ?? [];
  const bekleyen = veri?.filter((f) => f.yon === 'satis' && f.senaryo !== 'KAGIT' && (f.durum === 'kesildi' || f.durum === 'hata')) ?? [];

  return (
    <>
      <Baslik ikon="fatura" baslik="Faturalar" aciklama="Siparişten kesilen satış faturaları e-Fatura ya da e-Arşiv olarak entegratörünüze gönderilir; her fatura cari hesaba kendiliğinden işlenir.">
        {izin('fatura.yaz') && <button onClick={() => setAyarAcik(true)}><Ikon ad="ayarlar" />Fatura ayarları</button>}
      </Baslik>
      <div className="secmeli sekme" role="tablist">
        {(['satis', 'alis'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={yon === t} className={yon === t ? 'secili' : ''} onClick={() => setYon(t)}>
            <Ikon ad={t === 'satis' ? 'satis' : 'satinalma'} />{t === 'satis' ? 'Satış faturaları' : 'Alış faturaları'}
          </button>
        ))}
      </div>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <>
          <div className="rakamlar">
            <div><span className="rakam-ikon iyi"><Ikon ad="para" /></span><b>{tl(ay.reduce((t, f) => t + f.genelToplam, 0))}</b><span>Bu ay (KDV dahil)</span></div>
            <div><span className="rakam-ikon"><Ikon ad="fatura" /></span><b>{tl(ay.reduce((t, f) => t + f.kdvToplam, 0))}</b><span>Bu ayın KDV'si</span></div>
            {yon === 'satis' && <div className={bekleyen.length ? 'uyari' : ''}><span className="rakam-ikon v"><Ikon ad="gonder" /></span><b>{bekleyen.length}</b><span>Gönderim bekleyen</span></div>}
            <div><span className="rakam-ikon"><Ikon ad="onay" /></span><b>{veri.length}</b><span>Toplam fatura</span></div>
          </div>
          <section className="panel">
            {veri.length === 0 ? <p className="bos">Henüz {yon === 'satis' ? 'satış' : 'alış'} faturası yok. Faturalar sipariş ekranındaki "Faturala" düğmesiyle kesilir.</p> : (
              <div className="scroll"><table className="stack">
                <thead><tr><th>No</th><th>Tarih</th><th>Cari</th><th>Tür</th><th>Durum</th><th className="s">Tutar</th></tr></thead>
                <tbody>{veri.map((f) => (
                  <tr key={f.id} className="tik" onClick={() => git(`fatura-${f.id}`)}>
                    <td className="kod"><a href={`#fatura-${f.id}`} onClick={(e) => e.stopPropagation()}>{f.no}</a></td>
                    <td>{tarih(f.tarih)}</td>
                    <td><b>{f.cariUnvan}</b>{f.siparisNo && <div className="kod">{f.siparisNo}</div>}</td>
                    <td><span className="etiket">{SENARYO[f.senaryo]}</span></td>
                    <td><FaturaDurumEtiketi durum={f.durum} /></td>
                    <td className="s"><b>{tl(f.genelToplam)}</b></td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}
      <FaturaAyarlari acik={ayarAcik} kapat={() => setAyarAcik(false)} />
    </>
  );
}

function FaturaAyarlari({ acik, kapat }: { acik: boolean; kapat: () => void }) {
  const { api, firmaId } = useBaglam();
  const [f, setF] = useState<FaturaAyarGirdisi & { parola: string; kullanici: string; gondericiEtiket: string }>();
  const { veri } = useVeri(async () => {
    if (!acik) return undefined;
    const a = await api.faturaAyarlari(firmaId);
    setF({
      vergiDairesi: a.firma.vergiDairesi ?? '', adres: a.firma.adres ?? '', il: a.firma.il ?? '', ilce: a.firma.ilce ?? '', faturaOnEki: a.firma.faturaOnEki ?? '',
      irsaliyeOnEki: a.firma.irsaliyeOnEki ?? '',
      entegrator: { saglayici: a.entegrator?.saglayici ?? 'test', testOrtami: a.entegrator?.testOrtami ?? true },
      kullanici: a.entegrator?.kullanici ?? '', parola: '', gondericiEtiket: a.entegrator?.gondericiEtiket ?? '',
    });
    return a;
  }, [acik, firmaId]);
  const alan = (ad: 'vergiDairesi' | 'adres' | 'il' | 'ilce' | 'faturaOnEki' | 'irsaliyeOnEki' | 'kullanici' | 'parola' | 'gondericiEtiket') => ({
    id: `fa-${ad}`, value: f?.[ad] ?? '', onChange: (e: { target: { value: string } }) => setF((x) => x && { ...x, [ad]: e.target.value }),
  });
  const saglayici = f?.entegrator.saglayici ?? 'test';

  return (
    <Pencere genis baslik="Fatura ayarları" acik={acik} kapat={kapat} onKaydet={async () => {
      if (!f) return;
      await api.faturaAyarKaydet(firmaId, {
        vergiDairesi: f.vergiDairesi, adres: f.adres, il: f.il, ilce: f.ilce, faturaOnEki: f.faturaOnEki.toUpperCase(),
        irsaliyeOnEki: f.irsaliyeOnEki?.toUpperCase() || undefined,
        entegrator: { saglayici, testOrtami: f.entegrator.testOrtami, kullanici: f.kullanici || undefined, parola: f.parola || undefined,
          gondericiEtiket: f.gondericiEtiket || undefined },
      });
    }}>
      {!f ? <p className="bos">Yükleniyor…</p> : (
        <>
          <p className="not">{veri?.firma.unvan} · VKN {veri?.firma.vergiNo}. Bu bilgiler faturada satıcı olarak yer alır.</p>
          <div className="izgara">
            <label>Vergi dairesi<input required {...alan('vergiDairesi')} /></label>
            <label>İl<input required {...alan('il')} /></label>
            <label>İlçe<input required {...alan('ilce')} /></label>
            <label>Fatura ön eki<input required maxLength={3} pattern="[A-Za-z0-9]{3}" placeholder="ABC" {...alan('faturaOnEki')} /></label>
            <label>İrsaliye ön eki<input maxLength={3} pattern="[A-Za-z0-9]{3}" placeholder="ABI" title="Boş bırakılırsa irsaliye numarası verilmez" {...alan('irsaliyeOnEki')} /></label>
          </div>
          <label>Adres<input required {...alan('adres')} /></label>
          <h3 className="ara-baslik">Entegratör</h3>
          <div className="secenek-kartlari" role="radiogroup" aria-label="Entegratör">
            {([['test', 'Test modu', 'Hiçbir yere göndermez, süreci dener'], ['edm', 'EDM Bilişim', 'e-Fatura, e-Arşiv, e-İrsaliye'], ['izibiz', 'İzibiz', 'e-Fatura, e-Arşiv, e-İrsaliye']] as const).map(([k, ad, acik]) => (
              <button type="button" key={k} role="radio" aria-checked={saglayici === k} className={saglayici === k ? 'secili' : ''}
                onClick={() => setF((x) => x && { ...x, entegrator: { ...x.entegrator, saglayici: k } })}>
                <b>{ad}</b><small>{acik}</small>
              </button>
            ))}
          </div>
          {saglayici !== 'test' && (
            <>
              <div className="izgara">
                <label>Kullanıcı adı<input autoComplete="off" {...alan('kullanici')} /></label>
                <label>Parola<input type="password" autoComplete="new-password" placeholder={veri?.entegrator?.parolaKayitli ? 'Kayıtlı (değiştirmek için yazın)' : ''} {...alan('parola')} /></label>
              </div>
              <label>Gönderici posta kutusu etiketi<input placeholder="urn:mail:defaultgb@firma.com.tr" {...alan('gondericiEtiket')} /></label>
              <label className="kutu"><input id="fa-test" type="checkbox" checked={f.entegrator.testOrtami}
                onChange={(e) => setF((x) => x && { ...x, entegrator: { ...x.entegrator, testOrtami: e.target.checked } })} />Entegratörün test ortamını kullan</label>
              {!veri?.sifrelemeHazir && <p className="hata">Sunucuda şifreleme anahtarı tanımlı olmadığı için parola kaydedilemez.</p>}
            </>
          )}
        </>
      )}
    </Pencere>
  );
}

export function FaturaDetaySayfasi({ id }: { id: string }) {
  const { api, firmaId, izin, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const [mesgul, setMesgul] = useState(false);
  const [islemHata, setIslemHata] = useState<string>();
  const { veri: f, hata } = useVeri(() => api.fatura(firmaId, id), [firmaId, id, yenile]);

  const islem = async (fn: () => Promise<unknown>) => {
    setMesgul(true); setIslemHata(undefined);
    try { await fn(); setYenile((x) => x + 1); } catch (e) { setIslemHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  const xmlIndir = () => islem(async () => {
    const xml = await api.faturaXml(firmaId, id);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
    a.download = `${f!.no}.xml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const gonderilebilir = f && f.yon === 'satis' && f.senaryo !== 'KAGIT' && (f.durum === 'kesildi' || f.durum === 'hata');

  return (
    <>
      <button className="sade geri" onClick={() => git('faturalar')}>← Faturalar</button>
      <Durum hata={hata} yukleniyor={!f} />
      {f && (
        <>
          <Baslik ikon="fatura" baslik={f.no} aciklama={<>{f.yon === 'satis' ? 'Satış' : 'Alış'} faturası · {SENARYO[f.senaryo]} · {f.cariUnvan} · {tarih(f.tarih)}</>}>
            {izin('fatura.yaz') && gonderilebilir && <button className="ana" disabled={mesgul} onClick={() => islem(() => api.faturaGonder(firmaId, id))}><Ikon ad="gonder" />{mesgul ? 'Gönderiliyor…' : 'Entegratöre gönder'}</button>}
            {izin('fatura.yaz') && f.durum === 'gonderildi' && <button disabled={mesgul} onClick={() => islem(() => api.faturaDurum(firmaId, id))}><Ikon ad="yenile" />Durumu sorgula</button>}
            {f.yon === 'satis' && f.senaryo !== 'KAGIT' && <button disabled={mesgul} onClick={xmlIndir}><Ikon ad="indir" />XML indir</button>}
          </Baslik>
          {islemHata && <div className="hata" role="alert">{islemHata}</div>}
          <div className={`durum-bandi ${DURUM[f.durum].sinif}`}>
            <FaturaDurumEtiketi durum={f.durum} />
            <span>{f.entegratorMesaj ?? (f.yon === 'alis' ? 'Alış faturası kaydedildi ve tedarikçinin cari hesabına işlendi.' : 'Fatura kesildi ve cari hesaba işlendi. Entegratöre gönderilmeyi bekliyor.')}</span>
            <span className="kod">ETTN {f.ettn}</span>
          </div>
          <section className="panel">
            <div className="fatura-taraflar">
              <div><small>{f.yon === 'satis' ? 'Alıcı' : 'Satıcı'}</small><b>{f.cariUnvan}</b>{f.cariVergiNo && <span className="kod">VKN/TCKN {f.cariVergiNo}</span>}</div>
              {f.siparisNo && <div><small>Sipariş</small><a href={`#siparis-${f.siparisId}`}>{f.siparisNo}</a></div>}
              {!!f.irsaliyeler?.length && <div><small>İrsaliye</small><span className="irs-baglar">{f.irsaliyeler.map((i) => <a key={i.id} href={`#irsaliye-${i.id}`}>{i.no}</a>)}</span></div>}
              <div><small>Tarih</small><b>{tarih(f.tarih)} {f.saat.slice(0, 5)}</b></div>
            </div>
            <div className="scroll"><table className="stack">
              <thead><tr><th>Ürün</th><th className="s">Miktar</th><th className="s">Birim fiyat</th><th className="s">İsk.</th><th className="s">KDV</th><th className="s">Tutar</th></tr></thead>
              <tbody>{f.satirlar.map((s) => (
                <tr key={s.id}>
                  <td><b>{s.urunAdi}</b> <span className="kod">{s.urunKodu}</span></td>
                  <td className="s">{miktar(s.miktar)} {s.birim}</td><td className="s">{tl(s.birimFiyat)}</td>
                  <td className="s">{s.iskontoOrani ? `%${s.iskontoOrani}` : '–'}</td><td className="s">%{s.kdvOrani}</td>
                  <td className="s"><b>{tl(s.tutar)}</b></td>
                </tr>))}</tbody>
            </table></div>
            <div className="toplamlar">
              <span>Matrah <b>{tl(f.araToplam)}</b></span><span>KDV <b>{tl(f.kdvToplam)}</b></span><span className="genel">Ödenecek <b>{tl(f.genelToplam)}</b></span>
            </div>
            {f.aciklama && <p className="not">{f.aciklama}</p>}
          </section>
        </>
      )}
    </>
  );
}

/** Sipariş ekranındaki "Faturala" penceresi. */
export function FaturalaPenceresi({ siparisId, tur, acik, kapat }: { siparisId: string; tur: 'satis' | 'satinalma'; acik: boolean; kapat: () => void }) {
  const { api, firmaId, git } = useBaglam();
  const [belgeNo, setBelgeNo] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [faturaTarihi, setFaturaTarihi] = useState(bugun());
  return (
    <Pencere baslik={tur === 'satis' ? 'Satış faturası kes' : 'Alış faturasını kaydet'} kaydetYazi={tur === 'satis' ? 'Faturayı kes' : 'Kaydet'} acik={acik} kapat={kapat}
      onKaydet={async () => {
        const f = await api.siparisFaturala(firmaId, siparisId, { tarih: faturaTarihi, aciklama: aciklama || undefined, belgeNo: belgeNo || undefined });
        git(`fatura-${f.id}`);
      }}>
      <p className="not">Teslim edilmiş ve henüz faturalanmamış miktarlar faturaya girer. {tur === 'satis' ? 'Müşteri e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv fatura kesilir.' : 'Tedarikçinin cari hesabına alacak olarak işlenir.'}</p>
      <div className="izgara">
        <label>Fatura tarihi<input id="fat-tarih" type="date" required value={faturaTarihi} onChange={(e) => setFaturaTarihi(e.target.value)} /></label>
        {tur === 'satinalma' && <label>Tedarikçinin fatura no<input id="fat-belge" required maxLength={30} value={belgeNo} onChange={(e) => setBelgeNo(e.target.value)} /></label>}
      </div>
      <label>Açıklama<input id="fat-aciklama" maxLength={500} value={aciklama} onChange={(e) => setAciklama(e.target.value)} /></label>
    </Pencere>
  );
}
