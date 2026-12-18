import { useState } from 'react';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { onayla } from '../bilesenler/Onay';
import { Ikon } from '../bilesenler/Ikon';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import type { Irsaliye, IrsaliyeDurumu, SiparisDetay } from '../api/tipler';
import { IRSALIYE_TURLERI, irsaliyeTuru, type IrsaliyeTuru } from '@erp/ortak';

type Yon = 'satis' | 'alis';
type DurumSecimi = 'hepsi' | 'bekleyen' | 'faturalandi' | 'iptal';

const DURUM: Record<IrsaliyeDurumu, { ad: string; sinif: string }> = {
  acik: { ad: 'Faturalanmadı', sinif: 'sari' }, kismi: { ad: 'Kısmen faturalandı', sinif: 'mavi' },
  faturalandi: { ad: 'Faturalandı', sinif: 'yesil' }, iptal: { ad: 'İptal', sinif: 'soluk' },
};
const DURUM_SECIMLERI: [DurumSecimi, string][] = [['bekleyen', 'Faturalanmayı bekleyen'], ['faturalandi', 'Faturalandı'], ['iptal', 'İptal'], ['hepsi', 'Tümü']];
const faturalanabilir = (i: { durum: IrsaliyeDurumu }) => i.durum === 'acik' || i.durum === 'kismi';
/** Listede kısa tür adı: "Toptan Satış İrsaliyesi" → "Toptan satış". */
export const irsTurKisa = (i: Pick<Irsaliye, 'evrakTuru' | 'yon'>) => {
  const t = irsaliyeTuru(i.evrakTuru, i.yon);
  return t.ad.replace(/ İrsaliyesi$/, '').replace(/^(\S+) (.*)$/, (_, a: string, b: string) => `${a} ${b.toLocaleLowerCase('tr')}`);
};
const iadeMi = (i: Pick<Irsaliye, 'evrakTuru' | 'yon'>) => irsaliyeTuru(i.evrakTuru, i.yon).iade;

export const IrsaliyeDurumEtiketi = ({ durum }: { durum: IrsaliyeDurumu }) => <span className={`etiket durum ${DURUM[durum].sinif}`}>{DURUM[durum].ad}</span>;

/** sabitYon: Satış / Satınalma menüsünden açılınca liste o yöne sabitlenir. */
export function Irsaliyeler({ sabitYon, ilkTur }: { sabitYon?: Yon; ilkTur?: IrsaliyeTuru } = {}) {
  const { api, firmaId, izin, git } = useBaglam();
  const [yon, setYon] = useState<Yon>(() => sabitYon ?? ((sessionStorage.getItem('erp.irsaliye.yon') as Yon) || 'satis'));
  const [durum, setDurum] = useState<DurumSecimi>(ilkTur ? 'hepsi' : 'bekleyen');
  const [turSec, setTurSec] = useState<IrsaliyeTuru | ''>(ilkTur ?? '');
  const [baslangic, setBaslangic] = useState('');
  const [bitis, setBitis] = useState('');
  const [secili, setSecili] = useState<string[]>([]);
  const [faturaAcik, setFaturaAcik] = useState(false);
  const [altGoster, setAltGoster] = useKalici('erp.irsaliyeliste.alt', true);
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const { veri, hata, yenile } = useVeri(() => api.irsaliyeler(firmaId, { yon }), [firmaId, yon]);
  const yonSec = (y: Yon) => { setYon(y); setSecili([]); setTurSec(''); try { sessionStorage.setItem('erp.irsaliye.yon', y); } catch { /* yok say */ } };
  const satis = yon === 'satis';

  const secilenler = (veri ?? []).filter((i) => secili.includes(i.id));
  const uyumlu = (a: Irsaliye, b: Irsaliye) => a.cariId === b.cariId && iadeMi(a) === iadeMi(b) && !a.siparisId === !b.siparisId;
  const faturaYetkisi = izin('fatura.yaz');
  const sutunlar: IzgaraSutunu<Irsaliye>[] = [
    { ad: 'no', baslik: 'İrsaliye no', deger: (i) => i.no, goster: (i) => <span className="kod">{i.no}</span> },
    { ad: 'tarih', baslik: 'Tarih', deger: (i) => i.tarih, metin: (i) => tarih(i.tarih), goster: (i) => tarih(i.tarih) },
    { ad: 'cariKodu', baslik: 'Cari kodu', deger: (i) => i.cariKodu, goster: (i) => <span className="kod">{i.cariKodu}</span> },
    { ad: 'cari', baslik: satis ? 'Müşteri' : 'Tedarikçi', deger: (i) => i.cariUnvan, goster: (i) => <b>{i.cariUnvan}</b> },
    { ad: 'tur', baslik: 'Evrak türü', deger: (i) => irsTurKisa(i), goster: (i) => <span className={`etiket${iadeMi(i) ? ' durum sari' : ''}`}>{irsTurKisa(i)}</span> },
    { ad: 'siparis', baslik: 'Sipariş', deger: (i) => i.siparisNo ?? '', goster: (i) => (i.siparisNo ? <span className="kod">{i.siparisNo}</span> : <small className="soluk">Siparişsiz</small>) },
    { ad: 'depo', baslik: 'Depo', deger: (i) => i.depoAdi },
    { ad: 'arac', baslik: satis ? 'Plaka' : 'Belge no', deger: (i) => (satis ? i.plaka : i.belgeNo), goster: (i) => <span className="kod">{(satis ? i.plaka : i.belgeNo) ?? ''}</span> },
    { ad: 'sofor', baslik: 'Şoför', deger: (i) => i.soforAd },
    { ad: 'sevkiyat', baslik: 'Sevkiyat', deger: (i) => i.sevkiyatNo, goster: (i) => (i.sevkiyatNo ? <span className="kod"><Ikon ad="kamyon" boyut={14} /> {i.sevkiyatNo}</span> : '') },
    { ad: 'kalem', baslik: 'Kalem', s: true, deger: (i) => i.satirSayisi },
    { ad: 'miktar', baslik: 'Miktar', s: true, deger: (i) => i.toplamMiktar, metin: (i) => miktar(i.toplamMiktar), goster: (i) => miktar(i.toplamMiktar) },
    { ad: 'tutar', baslik: 'Tutar', s: true, deger: (i) => i.tutar, metin: (i) => tl(i.tutar), goster: (i) => <b>{tl(i.tutar)}</b> },
    { ad: 'durum', baslik: 'Fatura', deger: (i) => DURUM[i.durum].ad, goster: (i) => <IrsaliyeDurumEtiketi durum={i.durum} /> },
  ];
  const iz = useListeIzgarasi<Irsaliye>({
    ad: 'irsaliyeliste', satirlar: veri, sutunlar, gizli: ['cariKodu', 'sofor', 'kalem', 'depo'], kimlik: (i) => i.id, ac: (i) => git(`irsaliye-${i.id}`),
    ekKosul: (i) => (!turSec || irsaliyeTuru(i.evrakTuru, i.yon).kod === turSec) && (durum === 'hepsi' || (durum === 'bekleyen' ? faturalanabilir(i) : i.durum === durum)) && (!baslangic || i.tarih >= baslangic) && (!bitis || i.tarih <= bitis),
    satirSinifi: (i) => (i.iptal ? 'soluk' : ''),
    isaret: faturaYetkisi ? { secili, degistir: (ids) => {
      // Tek faturada yalnızca aynı carinin, aynı türdeki (iade / normal, siparişli / siparişsiz) irsaliyeleri birleşir.
      const ilk = (veri ?? []).find((i) => ids.includes(i.id));
      setSecili(ids.filter((id) => { const x = (veri ?? []).find((i) => i.id === id); return !!x && !!ilk && uyumlu(ilk, x); }));
    }, secilebilir: (i) => faturalanabilir(i) && (!secilenler[0] || uyumlu(secilenler[0], i)), baslik: 'Seç' } : undefined,
    altBilgi: (l) => <>Toplam <b>{tl(l.reduce((t, i) => t + i.tutar, 0))}</b> (KDV hariç)</>,
    bosMetin: `Henüz ${satis ? 'satış' : 'alış'} irsaliyesi yok. "Yeni irsaliye" ile siparişsiz, sipariş ekranındaki "İrsaliye oluştur" ile siparişten ya da sevkiyat yola çıkınca oluşur.`,
  });
  const sec = iz.sec;
  const detay = useVeri(() => (sec && altGoster ? api.irsaliye(firmaId, sec.id) : Promise.resolve(undefined)), [firmaId, sec?.id, altGoster, veri]);
  const iptalEdilebilir = !!sec && !sec.iptal && !sec.sevkiyatId && sec.durum === 'acik' && izin('siparis.yaz') && izin('stok.yaz');
  const iptal = async () => {
    if (!sec || !(await onayla(`${sec.no} iptal edilsin mi? Stok hareketleri geri alınır.`, { tehlike: true }))) return;
    setMesaj(undefined);
    try { await api.irsaliyeIptal(firmaId, sec.id); setMesaj({ metin: `${sec.no} iptal edildi.` }); yenile(); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const tekFatura = () => { if (sec && faturalanabilir(sec)) { setSecili([sec.id]); setFaturaAcik(true); } };
  useKisayollar({ F5: yenile, F4: !!sec && (() => git(`irsaliye-${sec.id}`)) });

  const bekleyen = veri?.filter(faturalanabilir) ?? [];
  const buAy = bugun().slice(0, 7);
  const sayac = (d: DurumSecimi) => (veri ?? []).filter((i) => d === 'hepsi' || (d === 'bekleyen' ? faturalanabilir(i) : i.durum === d)).length;

  return (
    <>
      <SayfaSerit ikon="irsaliye" baslik="İrsaliyeler" sayi={`${iz.liste.length} kayıt`}>
        <div className="secmeli sekme" role="tablist">
          {(['satis', 'alis'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={yon === t} className={yon === t ? 'secili' : ''} onClick={() => yonSec(t)}>
              <Ikon ad={t === 'satis' ? 'kamyon' : 'satinalma'} />{t === 'satis' ? 'Satış' : 'Alış'}
            </button>
          ))}
        </div>
        <div className="secmeli sekme irs-durum" role="group" aria-label="Fatura durumu">
          {DURUM_SECIMLERI.map(([k, ad]) => (
            <button key={k} aria-pressed={durum === k} className={durum === k ? 'secili' : ''} onClick={() => setDurum(k)}>{ad} <small>{sayac(k)}</small></button>
          ))}
        </div>
      </SayfaSerit>
      {veri && <OzetSerit ogeler={[
        { ikon: 'irsaliye', deger: bekleyen.length, ad: 'faturalanmayı bekleyen', uyari: bekleyen.length > 0 },
        { ikon: 'para', deger: tl(bekleyen.reduce((t, i) => t + i.tutar, 0)), ad: 'bekleyen tutar (KDV hariç)' },
        { ikon: 'onay', deger: veri.filter((i) => i.tarih.startsWith(buAy) && !i.iptal).length, ad: 'bu ay kesilen' },
        { ikon: 'kamyon', deger: veri.filter((i) => i.sevkiyatId).length, ad: 'sevkiyattan gelen' },
      ]} />}
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="irsaliye.islem" baslik="İşlemler">
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(`irsaliye-${sec.id}`)} />
          {faturaYetkisi && <Islem ikon="fatura" yazi={secilenler.length ? `Seçilenleri faturala (${secilenler.length})` : 'Seçilenleri faturala'} disabled={!secilenler.length} onClick={() => setFaturaAcik(true)} />}
          {faturaYetkisi && <Islem ikon="fatura" yazi="Bu irsaliyeyi faturala" disabled={!sec || !faturalanabilir(sec)} onClick={tekFatura} />}
          <Islem ikon="siparisler" yazi="Siparişe git" disabled={!sec?.siparisId} onClick={() => sec?.siparisId && git(`siparis-${sec.siparisId}`)} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {izin('siparis.yaz') && izin('stok.yaz') && <IslemGrubu anahtar="irsaliye.yeni" baslik="Yeni irsaliye">
          {IRSALIYE_TURLERI.filter((t) => t.yon === yon).map((t) => (
            <Islem key={t.kod} ikon={t.iade ? 'transfer' : 'arti'} yazi={t.ad} onClick={() => git(`irsaliyeyeni-${t.kod}`)} />
          ))}
        </IslemGrubu>}
        <IslemGrubu anahtar="irsaliye.silme" baslik="Silme işlemleri">
          <Islem ikon="sil" yazi="İptal et" tehlike disabled={!iptalEdilebilir} onClick={iptal}
            title={sec?.sevkiyatId ? 'Sevkiyattan gelen irsaliye sevkiyattan yönetilir' : 'Faturalanmamış irsaliye iptal edilir, stok geri alınır'} />
        </IslemGrubu>
        <IslemGrubu anahtar="irsaliye.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="siparisler" yazi="Siparişler" onClick={() => git('siparisler')} />
          <Islem ikon="kamyon" yazi="Sevkiyat panosu" onClick={() => git('sevkiyat')} />
          <Islem ikon="fatura" yazi="Faturalar" onClick={() => git('satisfaturalari')} />
        </IslemGrubu>
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        <Durum hata={hata} yukleniyor={!veri} />
        {secilenler.length > 0 && (
          <div className="secim-cubugu" role="status">
            <span><b>{secilenler.length} irsaliye</b> · {secilenler[0].cariUnvan}</span>
            <span className="tutar">{tl(secilenler.reduce((t, i) => t + i.tutar, 0))} <small>KDV hariç</small></span>
            <button className="sade" onClick={() => setSecili([])}>Seçimi temizle</button>
            <button className="ana" onClick={() => setFaturaAcik(true)}><Ikon ad="fatura" />Faturala</button>
          </div>
        )}
        {veri && iz.izgara}
        {altGoster && sec && (
          <AltPanel ikon="irsaliye" baslik={<>{sec.no} · {sec.cariUnvan} <small>irsaliye satırları</small></>}>
            {!detay.veri ? <p className="bos">Yükleniyor…</p> : (
              <table className="veri-izgara kucuk-izgara">
                <thead><tr><th>Kod</th><th>Ürün</th><th className="s">Miktar</th><th className="s">Faturalanan</th><th className="s">Birim fiyat</th><th className="s">Tutar</th></tr></thead>
                <tbody>{detay.veri.satirlar.map((x) => (
                  <tr key={x.id}><td className="kod">{x.urunKodu}</td><td>{x.urunAdi}</td><td className="s">{miktar(x.miktar)} {x.birim}</td>
                    <td className="s">{miktar(x.faturaMiktar)}</td><td className="s">{tl(x.birimFiyat)}</td><td className="s"><b>{tl(x.tutar)}</b></td></tr>
                ))}</tbody>
              </table>
            )}
          </AltPanel>
        )}
        <ListeSecenekleri>
          <label className="kutu tarih-secenek">Evrak türü
            <select id="irs-tur" value={turSec} onChange={(e) => { setTurSec(e.target.value as IrsaliyeTuru | ''); setSecili([]); }}>
              <option value="">Tümü</option>
              {IRSALIYE_TURLERI.filter((t) => t.yon === yon).map((t) => <option key={t.kod} value={t.kod}>{t.ad}</option>)}
            </select>
          </label>
          <label className="kutu tarih-secenek">Başlangıç<input id="irs-bas" type="date" value={baslangic} onChange={(e) => setBaslangic(e.target.value)} /></label>
          <label className="kutu tarih-secenek">Bitiş<input id="irs-bit" type="date" value={bitis} onChange={(e) => setBitis(e.target.value)} /></label>
          <SecenekKutusu etiket="İrsaliye satırlarını göster" deger={altGoster} degistir={setAltGoster} />
        </ListeSecenekleri>
      </ListeDuzeni>
      <IrsaliyeFaturalaPenceresi irsaliyeler={secilenler} yon={yon} acik={faturaAcik} kapat={() => setFaturaAcik(false)} />
    </>
  );
}

/** Bir ya da birden çok irsaliyeyi tek faturaya çevirir. */
export function IrsaliyeFaturalaPenceresi({ irsaliyeler, yon, acik, kapat }: { irsaliyeler: Irsaliye[]; yon: Yon; acik: boolean; kapat: () => void }) {
  const { api, firmaId, git } = useBaglam();
  const iade = !!irsaliyeler[0] && iadeMi(irsaliyeler[0]);
  const [belgeNo, setBelgeNo] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [faturaTarihi, setFaturaTarihi] = useState(bugun());
  return (
    <Pencere baslik={iade ? (yon === 'satis' ? 'İade irsaliyesinden satış iade fişi' : 'İade irsaliyesinden satınalma iade fişi')
      : yon === 'satis' ? 'İrsaliyelerden satış faturası' : 'İrsaliyelerden alış faturası'} kaydetYazi={iade ? 'İade fişi oluştur' : yon === 'satis' ? 'Faturayı kes' : 'Kaydet'}
      acik={acik} kapat={kapat}
      onKaydet={async () => {
        const f = await api.irsaliyelerdenFatura(firmaId, { irsaliyeIdler: irsaliyeler.map((i) => i.id), tarih: faturaTarihi, aciklama: aciklama || undefined, belgeNo: belgeNo || undefined });
        git(`fatura-${f.id}`);
      }}>
      <ul className="irs-ozet">
        {irsaliyeler.map((i) => <li key={i.id}><span className="kod">{i.no}</span><span>{tarih(i.tarih)}</span><span className="kod">{i.siparisNo ?? irsTurKisa(i)}</span><b>{tl(i.tutar)}</b></li>)}
      </ul>
      <p className="not">Faturalanmamış satırların tamamı faturaya girer; fatura notunda irsaliye numaraları yer alır. Stok irsaliyede hareket ettiği için fatura stoğa dokunmaz.{' '}
        {iade ? (yon === 'satis' ? 'Müşterinin cari hesabına alacak olarak işlenir.' : 'Tedarikçinin cari hesabına borç olarak işlenir.')
          : yon === 'satis' ? 'Müşteri e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv kesilir.' : 'Tedarikçinin cari hesabına alacak olarak işlenir.'}</p>
      <div className="izgara">
        <label>Fatura tarihi<input id="irsf-tarih" type="date" required value={faturaTarihi} onChange={(e) => setFaturaTarihi(e.target.value)} /></label>
        {yon === 'alis' && !iade && <label>Tedarikçinin fatura no<input id="irsf-belge" required maxLength={30} value={belgeNo} onChange={(e) => setBelgeNo(e.target.value)} /></label>}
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
  const t = i ? irsaliyeTuru(i.evrakTuru, i.yon) : undefined;
  const cikis = t?.stok === 'cikis';
  const liste = satis ? 'irsaliyeler-satis' : 'irsaliyeler-alis';
  useKisayollar({ Escape: () => git(liste) });
  const iptalEdilebilir = i && !i.iptal && !i.sevkiyatId && i.durum === 'acik' && izin('siparis.yaz') && izin('stok.yaz');
  const bant = !i ? '' : i.iptal ? 'Bu irsaliye iptal edildi; stok hareketleri geri alındı.'
    : i.durum === 'faturalandi' ? 'Tüm satırlar faturalandı.'
    : i.durum === 'kismi' ? 'Bir kısmı faturalandı; kalan miktar faturalanmayı bekliyor.'
    : t?.kod === 'satis_iade' ? 'Müşteriden dönen mal stoğa girdi. Faturalayınca satış iade fişi oluşur.'
    : t?.kod === 'alis_iade' ? 'Mal stoktan düştü ve tedarikçiye geri gitti. Faturalayınca satınalma iade fişi oluşur.'
    : satis ? 'Mal stoktan düştü ve müşteriye çıktı. Faturalanmayı bekliyor.' : 'Mal stoğa girdi. Tedarikçinin faturası geldiğinde faturalayın.';

  return (
    <>
      <SayfaSerit ikon="irsaliye" baslik={i?.no ?? 'İrsaliye'} sayi={t?.ad}>
        <button className="sade" onClick={() => git(liste)}>← İrsaliyeler</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!i && !hata} />
      {i && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="irsaliyedetay.islem" baslik="İşlemler">
            {izin('fatura.yaz') && faturalanabilir(i) && <Islem ikon="fatura" yazi="Faturala" onClick={() => setFaturaAcik(true)} />}
            <Islem ikon="yazdir" yazi="Yazdır" kisayol="Ctrl+P" onClick={() => print()} />
            {i.xmlVar && <Islem ikon="indir" yazi="e-İrsaliye XML indir" disabled={mesgul} onClick={xmlIndir} />}
            <Islem ikon="kapat" yazi="Listeye dön" kisayol="Esc" onClick={() => git(liste)} />
          </IslemGrubu>
          {iptalEdilebilir && <IslemGrubu anahtar="irsaliyedetay.silme" baslik="Silme işlemleri">
            <Islem ikon="sil" yazi="İrsaliyeyi iptal et" tehlike disabled={mesgul} onClick={async () => { if (await onayla(`${i.no} iptal edilsin mi? Stok hareketleri geri alınır.`, { tehlike: true })) islem(() => api.irsaliyeIptal(firmaId, id)); }} />
          </IslemGrubu>}
          <IslemGrubu anahtar="irsaliyedetay.yardimci" baslik="Yardımcı işlemler">
            {i.siparisId && <Islem ikon="siparisler" yazi={`${i.siparisNo} siparişi`} onClick={() => git(`siparis-${i.siparisId}`)} />}
            {i.sevkiyatId && <Islem ikon="kamyon" yazi={`${i.sevkiyatNo} sevkiyatı`} onClick={() => git(`sevk-${i.sevkiyatId}`)} />}
            <Islem ikon="cariler" yazi="Cari kartı" onClick={() => git(`cari-${i.cariId}`)} />
            <Islem ikon="rapor" yazi="Cari ekstresi" onClick={() => git(`cariekstre-${i.cariId}`)} />
          </IslemGrubu>
        </>}>
          {islemHata && <div className="hata" role="alert">{islemHata}</div>}
          <div className={`durum-bandi ${i.iptal ? '' : i.durum === 'faturalandi' ? 'yesil' : i.durum === 'kismi' ? 'mavi' : 'v'}`}>
            <IrsaliyeDurumEtiketi durum={i.durum} />
            <span>{bant}</span>
            {i.ettn && <span className="kod">ETTN {i.ettn}</span>}
          </div>
          <section className="panel irsaliye-kagit">
            <div className="kagit-ust yazdir-goster">
              <b>{t!.ad.toLocaleUpperCase('tr')}</b><span className="kod">{i.no}</span>
            </div>
            <div className="fatura-taraflar irs-taraflar">
              <div><small>{cikis ? 'Alıcı' : 'Gönderen'}</small><a href={`#cari-${i.cariId}`}><b>{i.cariUnvan}</b></a><span className="kod">{i.cariKodu}</span></div>
              <div><small>Sipariş</small>{i.siparisId ? <a href={`#siparis-${i.siparisId}`}>{i.siparisNo}</a> : <b>Siparişsiz</b>}</div>
              <div><small>{cikis ? 'Çıkış deposu' : 'Giriş deposu'}</small><b>{i.depoAdi}</b></div>
              <div><small>Tarih</small><b>{tarih(i.tarih)}</b></div>
              {i.sevkiyatNo && <div><small>Sevkiyat</small><a href={`#sevk-${i.sevkiyatId}`}>{i.sevkiyatNo}</a></div>}
              {i.iadeNedeni && <div><small>İade nedeni</small><b>{i.iadeNedeni}</b></div>}
              {i.personel && <div><small>Personel</small><b>{i.personel}</b></div>}
              {i.belgeNo && <div><small>{t!.belgeNoZorunlu ? (satis ? 'Müşteri iade irsaliye no' : 'Tedarikçi irsaliye no') : 'Belge no'}</small><b className="kod">{i.belgeNo}</b></div>}
              {(i.plaka || i.soforAd) && <div><small>Araç / şoför</small><b>{[i.plaka, i.soforAd].filter(Boolean).join(' · ')}</b></div>}
              {i.teslimAdresi && <div className="genis"><small>Teslim adresi</small><span>{i.teslimAdresi}</span></div>}
            </div>
            <div className="scroll"><table className="stack veri-izgara sik">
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
        </ListeDuzeni>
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
