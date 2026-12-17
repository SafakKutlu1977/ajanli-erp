import { useMemo, useState } from 'react';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { Ikon } from '../bilesenler/Ikon';
import type { Irsaliye, IrsaliyeDurumu, SiparisDetay } from '../api/tipler';

type Yon = 'satis' | 'alis';
type DurumSecimi = 'hepsi' | 'bekleyen' | 'faturalandi' | 'iptal';

const DURUM: Record<IrsaliyeDurumu, { ad: string; sinif: string }> = {
  acik: { ad: 'Faturalanmadı', sinif: 'sari' }, kismi: { ad: 'Kısmen faturalandı', sinif: 'mavi' },
  faturalandi: { ad: 'Faturalandı', sinif: 'yesil' }, iptal: { ad: 'İptal', sinif: 'soluk' },
};
const DURUM_SECIMLERI: [DurumSecimi, string][] = [['bekleyen', 'Faturalanmayı bekleyen'], ['faturalandi', 'Faturalandı'], ['iptal', 'İptal'], ['hepsi', 'Tümü']];
const faturalanabilir = (i: { durum: IrsaliyeDurumu }) => i.durum === 'acik' || i.durum === 'kismi';

export const IrsaliyeDurumEtiketi = ({ durum }: { durum: IrsaliyeDurumu }) => <span className={`etiket durum ${DURUM[durum].sinif}`}>{DURUM[durum].ad}</span>;

export function Irsaliyeler() {
  const { api, firmaId, izin, git } = useBaglam();
  const [yon, setYon] = useState<Yon>(() => (sessionStorage.getItem('erp.irsaliye.yon') as Yon) || 'satis');
  const [durum, setDurum] = useState<DurumSecimi>('bekleyen');
  const [ara, setAra] = useState('');
  const [baslangic, setBaslangic] = useState('');
  const [bitis, setBitis] = useState('');
  const [secili, setSecili] = useState<string[]>([]);
  const [faturaAcik, setFaturaAcik] = useState(false);
  const { veri, hata } = useVeri(() => api.irsaliyeler(firmaId, { yon }), [firmaId, yon]);
  const yonSec = (y: Yon) => { setYon(y); setSecili([]); try { sessionStorage.setItem('erp.irsaliye.yon', y); } catch { /* yok say */ } };

  const liste = useMemo(() => {
    const a = ara.trim().toLocaleLowerCase('tr');
    return (veri ?? []).filter((i) => (durum === 'hepsi' || (durum === 'bekleyen' ? faturalanabilir(i) : i.durum === durum))
      && (!baslangic || i.tarih >= baslangic) && (!bitis || i.tarih <= bitis)
      && (!a || [i.no, i.cariUnvan, i.cariKodu, i.siparisNo, i.belgeNo ?? '', i.plaka ?? ''].some((v) => v.toLocaleLowerCase('tr').includes(a))));
  }, [veri, durum, ara, baslangic, bitis]);

  const bekleyen = veri?.filter(faturalanabilir) ?? [];
  const buAy = bugun().slice(0, 7);
  const secilenler = (veri ?? []).filter((i) => secili.includes(i.id));
  const seciliCari = secilenler[0]?.cariId;
  const sayac = (d: DurumSecimi) => (veri ?? []).filter((i) => d === 'hepsi' || (d === 'bekleyen' ? faturalanabilir(i) : i.durum === d)).length;
  const sec = (i: Irsaliye) => setSecili((x) => (x.includes(i.id) ? x.filter((y) => y !== i.id) : [...x, i.id]));
  const secilebilir = (i: Irsaliye) => faturalanabilir(i) && (!seciliCari || seciliCari === i.cariId);
  const hepsiSecilebilir = liste.filter(secilebilir);
  const faturaYetkisi = izin('fatura.yaz');

  return (
    <>
      <Baslik ikon="irsaliye" baslik="İrsaliyeler" aciklama="Siparişten kesilen sevk ve mal kabul irsaliyeleri. Aynı carinin irsaliyelerini seçip tek faturada birleştirebilirsiniz.">
        {faturaYetkisi && <button className="ana" disabled={!secilenler.length} onClick={() => setFaturaAcik(true)}>
          <Ikon ad="fatura" />{secilenler.length ? `Seçilenleri faturala (${secilenler.length})` : 'Seçilenleri faturala'}
        </button>}
      </Baslik>

      <div className="secmeli sekme" role="tablist">
        {(['satis', 'alis'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={yon === t} className={yon === t ? 'secili' : ''} onClick={() => yonSec(t)}>
            <Ikon ad={t === 'satis' ? 'kamyon' : 'satinalma'} />{t === 'satis' ? 'Satış irsaliyeleri' : 'Alış irsaliyeleri'}
          </button>
        ))}
      </div>

      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <>
          <div className="rakamlar">
            <div className={bekleyen.length ? 'uyari' : ''}><span className="rakam-ikon v"><Ikon ad="irsaliye" /></span><b>{bekleyen.length}</b><span>Faturalanmayı bekleyen</span></div>
            <div><span className="rakam-ikon"><Ikon ad="para" /></span><b>{tl(bekleyen.reduce((t, i) => t + i.tutar, 0))}</b><span>Bekleyen tutar (KDV hariç)</span></div>
            <div><span className="rakam-ikon iyi"><Ikon ad="onay" /></span><b>{veri.filter((i) => i.tarih.startsWith(buAy) && !i.iptal).length}</b><span>Bu ay kesilen</span></div>
            <div><span className="rakam-ikon"><Ikon ad="kamyon" /></span><b>{veri.filter((i) => i.sevkiyatId).length}</b><span>Sevkiyattan gelen</span></div>
          </div>

          <section className="panel irsaliye-liste">
            <div className="irs-filtre">
              <div className="cipler" role="group" aria-label="Fatura durumu">
                {DURUM_SECIMLERI.map(([k, ad]) => (
                  <button key={k} type="button" className={`cip secim ${durum === k ? 'secili' : ''}`} aria-pressed={durum === k} onClick={() => setDurum(k)}>
                    {ad}<span className="sayi">{sayac(k)}</span>
                  </button>
                ))}
              </div>
              <label className="ara-kutu"><Ikon ad="ara" boyut={18} /><input id="irs-ara" type="search" placeholder="No, cari, sipariş, plaka ara" value={ara} onChange={(e) => setAra(e.target.value)} aria-label="İrsaliye ara" /></label>
              <label className="tarih-kutu">Başlangıç<input id="irs-bas" type="date" value={baslangic} onChange={(e) => setBaslangic(e.target.value)} /></label>
              <label className="tarih-kutu">Bitiş<input id="irs-bit" type="date" value={bitis} onChange={(e) => setBitis(e.target.value)} /></label>
            </div>

            {liste.length === 0 ? (
              <p className="bos">{veri.length === 0
                ? `Henüz ${yon === 'satis' ? 'satış' : 'alış'} irsaliyesi yok. Sipariş ekranındaki "İrsaliye oluştur" düğmesiyle ya da sevkiyat yola çıkınca oluşur.`
                : 'Bu filtreye uyan irsaliye yok.'}</p>
            ) : (
              <div className="scroll"><table className="stack">
                <thead><tr>
                  {faturaYetkisi && <th className="secim-sutun">
                    <input type="checkbox" aria-label="Görünen faturalanabilir irsaliyelerin hepsini seç" disabled={!hepsiSecilebilir.length}
                      checked={hepsiSecilebilir.length > 0 && hepsiSecilebilir.every((i) => secili.includes(i.id))}
                      onChange={(e) => {
                        const hedef = seciliCari ? hepsiSecilebilir : hepsiSecilebilir.filter((i) => i.cariId === hepsiSecilebilir[0]?.cariId);
                        setSecili(e.target.checked ? [...new Set([...secili, ...hedef.map((i) => i.id)])] : secili.filter((id) => !hedef.some((i) => i.id === id)));
                      }} />
                  </th>}
                  <th>İrsaliye</th><th>Tarih</th><th>{yon === 'satis' ? 'Müşteri' : 'Tedarikçi'}</th><th>{yon === 'satis' ? 'Araç' : 'Belge no'}</th>
                  <th className="s">Miktar</th><th className="s">Tutar</th><th>Fatura</th>
                </tr></thead>
                <tbody>{liste.map((i) => {
                  const kilit = !secilebilir(i);
                  return (
                    <tr key={i.id} className={`tik ${secili.includes(i.id) ? 'secili-satir' : ''}`} onClick={() => git(`irsaliye-${i.id}`)}>
                      {faturaYetkisi && <td className="secim-sutun" data-l="Seç" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`${i.no} seç`} checked={secili.includes(i.id)} disabled={kilit && !secili.includes(i.id)}
                          title={!faturalanabilir(i) ? 'Bu irsaliye faturalanamaz' : kilit ? 'Tek faturada yalnızca aynı carinin irsaliyeleri birleşir' : undefined}
                          onChange={() => sec(i)} />
                      </td>}
                      <td data-l="İrsaliye" className="kod"><a href={`#irsaliye-${i.id}`} onClick={(e) => e.stopPropagation()}>{i.no}</a>
                        {i.sevkiyatNo && <div className="irs-kaynak"><Ikon ad="kamyon" boyut={14} />{i.sevkiyatNo}</div>}</td>
                      <td data-l="Tarih">{tarih(i.tarih)}</td>
                      <td data-l="Cari"><b>{i.cariUnvan}</b><div className="kod">{i.siparisNo} · {i.depoAdi}</div></td>
                      <td data-l={yon === 'satis' ? 'Araç' : 'Belge no'} className="kod">{(yon === 'satis' ? i.plaka : i.belgeNo) ?? '—'}</td>
                      <td data-l="Miktar" className="s">{miktar(i.toplamMiktar)}<small className="soluk"> · {i.satirSayisi} kalem</small></td>
                      <td data-l="Tutar" className="s"><b>{tl(i.tutar)}</b></td>
                      <td data-l="Fatura"><IrsaliyeDurumEtiketi durum={i.durum} /></td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            )}
          </section>

          {secilenler.length > 0 && (
            <div className="secim-cubugu" role="status">
              <span><b>{secilenler.length} irsaliye</b> · {secilenler[0].cariUnvan}</span>
              <span className="tutar">{tl(secilenler.reduce((t, i) => t + i.tutar, 0))} <small>KDV hariç</small></span>
              <button className="sade" onClick={() => setSecili([])}>Seçimi temizle</button>
              <button className="ana" onClick={() => setFaturaAcik(true)}><Ikon ad="fatura" />Faturala</button>
            </div>
          )}
        </>
      )}
      <IrsaliyeFaturalaPenceresi irsaliyeler={secilenler} yon={yon} acik={faturaAcik} kapat={() => setFaturaAcik(false)} />
    </>
  );
}

/** Bir ya da birden çok irsaliyeyi tek faturaya çevirir. */
export function IrsaliyeFaturalaPenceresi({ irsaliyeler, yon, acik, kapat }: { irsaliyeler: Irsaliye[]; yon: Yon; acik: boolean; kapat: () => void }) {
  const { api, firmaId, git } = useBaglam();
  const [belgeNo, setBelgeNo] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [faturaTarihi, setFaturaTarihi] = useState(bugun());
  return (
    <Pencere baslik={yon === 'satis' ? 'İrsaliyelerden satış faturası' : 'İrsaliyelerden alış faturası'} kaydetYazi={yon === 'satis' ? 'Faturayı kes' : 'Kaydet'}
      acik={acik} kapat={kapat}
      onKaydet={async () => {
        const f = await api.irsaliyelerdenFatura(firmaId, { irsaliyeIdler: irsaliyeler.map((i) => i.id), tarih: faturaTarihi, aciklama: aciklama || undefined, belgeNo: belgeNo || undefined });
        git(`fatura-${f.id}`);
      }}>
      <ul className="irs-ozet">
        {irsaliyeler.map((i) => <li key={i.id}><span className="kod">{i.no}</span><span>{tarih(i.tarih)}</span><span className="kod">{i.siparisNo}</span><b>{tl(i.tutar)}</b></li>)}
      </ul>
      <p className="not">Faturalanmamış satırların tamamı faturaya girer; fatura notunda irsaliye numaraları yer alır. {yon === 'satis' ? 'Müşteri e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv kesilir.' : 'Tedarikçinin cari hesabına alacak olarak işlenir.'}</p>
      <div className="izgara">
        <label>Fatura tarihi<input id="irsf-tarih" type="date" required value={faturaTarihi} onChange={(e) => setFaturaTarihi(e.target.value)} /></label>
        {yon === 'alis' && <label>Tedarikçinin fatura no<input id="irsf-belge" required maxLength={30} value={belgeNo} onChange={(e) => setBelgeNo(e.target.value)} /></label>}
      </div>
      <label>Açıklama<input id="irsf-aciklama" maxLength={500} value={aciklama} onChange={(e) => setAciklama(e.target.value)} /></label>
    </Pencere>
  );
}

export function IrsaliyeDetaySayfasi({ id }: { id: string }) {
  const { api, firmaId, izin, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const [mesgul, setMesgul] = useState(false);
  const [islemHata, setIslemHata] = useState<string>();
  const [faturaAcik, setFaturaAcik] = useState(false);
  const { veri: i, hata } = useVeri(() => api.irsaliye(firmaId, id), [firmaId, id, yenile]);

  const islem = async (fn: () => Promise<unknown>) => {
    setMesgul(true); setIslemHata(undefined);
    try { await fn(); setYenile((x) => x + 1); } catch (e) { setIslemHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  const xmlIndir = () => islem(async () => {
    const xml = await api.irsaliyeBelgeXml(firmaId, id);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
    a.download = `${i!.no}.xml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const satis = i?.yon === 'satis';
  const iptalEdilebilir = i && !i.iptal && !i.sevkiyatId && i.durum === 'acik' && izin('siparis.yaz') && izin('stok.yaz');
  const bant = !i ? '' : i.iptal ? 'Bu irsaliye iptal edildi; stok hareketleri geri alındı.'
    : i.durum === 'faturalandi' ? 'Tüm satırlar faturalandı.'
    : i.durum === 'kismi' ? 'Bir kısmı faturalandı; kalan miktar faturalanmayı bekliyor.'
    : satis ? 'Mal stoktan düştü ve müşteriye çıktı. Faturalanmayı bekliyor.' : 'Mal stoğa girdi. Tedarikçinin faturası geldiğinde faturalayın.';

  return (
    <>
      <button className="sade geri" onClick={() => git('irsaliyeler')}>← İrsaliyeler</button>
      <Durum hata={hata} yukleniyor={!i} />
      {i && (
        <>
          <Baslik ikon="irsaliye" baslik={i.no}
            aciklama={<>{satis ? 'Satış (sevk) irsaliyesi' : 'Alış (mal kabul) irsaliyesi'} · {i.cariUnvan} · {tarih(i.tarih)}</>}>
            {izin('fatura.yaz') && faturalanabilir(i) && <button className="ana" onClick={() => setFaturaAcik(true)}><Ikon ad="fatura" />Faturala</button>}
            <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>
            {i.xmlVar && <button disabled={mesgul} onClick={xmlIndir}><Ikon ad="indir" />XML</button>}
            {iptalEdilebilir && <button disabled={mesgul} onClick={() => { if (confirm(`${i.no} iptal edilsin mi? Stok hareketleri geri alınır.`)) islem(() => api.irsaliyeIptal(firmaId, id)); }}>
              <Ikon ad="kapat" />İptal et</button>}
          </Baslik>
          {islemHata && <div className="hata" role="alert">{islemHata}</div>}
          <div className={`durum-bandi ${i.iptal ? '' : i.durum === 'faturalandi' ? 'yesil' : i.durum === 'kismi' ? 'mavi' : 'v'}`}>
            <IrsaliyeDurumEtiketi durum={i.durum} />
            <span>{bant}</span>
            {i.ettn && <span className="kod">ETTN {i.ettn}</span>}
          </div>
          <section className="panel irsaliye-kagit">
            <div className="kagit-ust yazdir-goster">
              <b>{satis ? 'SEVK İRSALİYESİ' : 'MAL KABUL İRSALİYESİ'}</b><span className="kod">{i.no}</span>
            </div>
            <div className="fatura-taraflar irs-taraflar">
              <div><small>{satis ? 'Alıcı' : 'Gönderen'}</small><a href={`#cari-${i.cariId}`}><b>{i.cariUnvan}</b></a><span className="kod">{i.cariKodu}</span></div>
              <div><small>Sipariş</small><a href={`#siparis-${i.siparisId}`}>{i.siparisNo}</a></div>
              <div><small>{satis ? 'Çıkış deposu' : 'Giriş deposu'}</small><b>{i.depoAdi}</b></div>
              <div><small>Tarih</small><b>{tarih(i.tarih)}</b></div>
              {i.sevkiyatNo && <div><small>Sevkiyat</small><a href={`#sevk-${i.sevkiyatId}`}>{i.sevkiyatNo}</a></div>}
              {i.belgeNo && <div><small>{satis ? 'Belge no' : 'Tedarikçi irsaliye no'}</small><b className="kod">{i.belgeNo}</b></div>}
              {(i.plaka || i.soforAd) && <div><small>Araç / şoför</small><b>{[i.plaka, i.soforAd].filter(Boolean).join(' · ')}</b></div>}
              {i.teslimAdresi && <div className="genis"><small>Teslim adresi</small><span>{i.teslimAdresi}</span></div>}
            </div>
            <div className="scroll"><table className="stack">
              <thead><tr><th>#</th><th>Ürün</th><th className="s">Miktar</th><th className="s">Faturalanan</th><th className="s">Birim fiyat</th><th className="s">Tutar</th></tr></thead>
              <tbody>{i.satirlar.map((s) => (
                <tr key={s.id}>
                  <td data-l="#">{s.sira}</td>
                  <td data-l="Ürün"><b>{s.urunAdi}</b> <span className="kod">{s.urunKodu}</span></td>
                  <td data-l="Miktar" className="s"><b>{miktar(s.miktar)}</b> {s.birim}</td>
                  <td data-l="Faturalanan" className="s">
                    <div className="teslim"><div className="cubuk"><i style={{ width: `${Math.min(1, s.faturaMiktar / s.miktar) * 100}%` }} /></div><small>{miktar(s.faturaMiktar)} / {miktar(s.miktar)}</small></div>
                  </td>
                  <td data-l="Birim fiyat" className="s">{tl(s.birimFiyat)}{s.iskontoOrani ? <small className="soluk"> −%{s.iskontoOrani}</small> : null}</td>
                  <td data-l="Tutar" className="s"><b>{tl(s.tutar)}</b></td>
                </tr>))}</tbody>
            </table></div>
            <div className="toplamlar">
              <span>Toplam miktar <b>{miktar(i.toplamMiktar)}</b></span><span>Kalem <b>{i.satirSayisi}</b></span>
              <span className="genel">Tutar (KDV hariç) <b>{tl(i.tutar)}</b></span>
            </div>
            {i.aciklama && <p className="not">{i.aciklama}</p>}
            <div className="imza yazdir-goster"><div>Teslim eden</div><div>Teslim alan</div></div>
          </section>
          <section className="panel">
            <h3 className="ara-baslik"><Ikon ad="fatura" boyut={18} /> Faturalar</h3>
            {i.faturalar.length === 0 ? <p className="bos">Bu irsaliye henüz faturalanmadı.</p> : (
              <div className="scroll"><table className="stack">
                <thead><tr><th>Fatura</th><th>Tarih</th><th className="s">Tutar</th></tr></thead>
                <tbody>{i.faturalar.map((f) => (
                  <tr key={f.id} className="tik" onClick={() => git(`fatura-${f.id}`)}>
                    <td data-l="Fatura" className="kod"><a href={`#fatura-${f.id}`} onClick={(e) => e.stopPropagation()}>{f.no}</a></td>
                    <td data-l="Tarih">{tarih(f.tarih)}</td><td data-l="Tutar" className="s"><b>{tl(f.genelToplam)}</b></td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </section>
          <IrsaliyeFaturalaPenceresi irsaliyeler={[i]} yon={i.yon} acik={faturaAcik} kapat={() => setFaturaAcik(false)} />
        </>
      )}
    </>
  );
}

/** Sipariş ekranında siparişin irsaliyeleri. */
export function SiparisIrsaliyeleri({ sp }: { sp: SiparisDetay }) {
  const { git } = useBaglam();
  if (!sp.irsaliyeler?.length) return null;
  return (
    <section className="panel">
      <h3 className="ara-baslik"><Ikon ad="irsaliye" boyut={18} /> İrsaliyeler</h3>
      <div className="scroll"><table className="stack">
        <thead><tr><th>İrsaliye</th><th>Tarih</th><th className="s">Miktar</th><th className="s">Tutar</th><th>Fatura</th></tr></thead>
        <tbody>{sp.irsaliyeler.map((i) => (
          <tr key={i.id} className="tik" onClick={() => git(`irsaliye-${i.id}`)}>
            <td data-l="İrsaliye" className="kod"><a href={`#irsaliye-${i.id}`} onClick={(e) => e.stopPropagation()}>{i.no}</a>
              {i.sevkiyatNo && <div className="irs-kaynak"><Ikon ad="kamyon" boyut={14} />{i.sevkiyatNo}</div>}</td>
            <td data-l="Tarih">{tarih(i.tarih)}</td>
            <td data-l="Miktar" className="s">{miktar(i.toplamMiktar)}</td>
            <td data-l="Tutar" className="s"><b>{tl(i.tutar)}</b></td>
            <td data-l="Fatura"><IrsaliyeDurumEtiketi durum={i.durum} /></td>
          </tr>))}</tbody>
      </table></div>
    </section>
  );
}
