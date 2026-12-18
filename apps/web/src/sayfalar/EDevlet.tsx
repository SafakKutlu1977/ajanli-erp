/**
 * E-Devlet modülü (Desen'deki E-Devlet sekmesi): e-Fatura posta kutusu, e-Arşiv toplu işlemler ve e-İrsaliye posta kutusu.
 * Satış ve satınalmada kesilen belgeler türüne göre buraya düşer: e-Fatura mükellefine kesilen fatura e-Fatura kutusuna,
 * mükellef olmayana kesilen e-Arşiv'e, e-İrsaliye etiketi olan alıcıya düzenlenen irsaliye e-İrsaliye kutusuna.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { useBaglam } from '../baglam';
import { Durum, Pencere, bugun, hataMesaji, tarih, tl, useVeri } from '../bilesenler/ortak';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { Islem, IslemGrubu, ListeDuzeni, OzetSerit, SayfaSerit, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { FaturaAyarlari } from './Faturalar';
import type { EBelgeSeri, Fatura, FaturaDurumu, Irsaliye } from '../api/tipler';
import { ALIS_FATURA_TURLERI, EBELGE_SERI_TURLERI, EVRAK_NUMARALARI, IRSALIYE_TURLERI, SATIS_FATURA_TURLERI, alisFaturaTuru, evrakNo, evrakOnEkiHatasi, irsaliyeTuru, satisFaturaTuru, uygunSeriTurleri, type EBelgeSeriTuru } from '@erp/ortak';

export type Kutu = 'efatura' | 'earsiv' | 'eirsaliye';
/** Posta kutusunda tek satır: fatura ya da irsaliye. */
interface Belge {
  id: string; no: string; tarih: string; cariId: string; cariKodu: string; cariUnvan: string; tur: string; senaryo: string;
  tutar: number; durum: string; mesaj: string | null; ettn: string | null; xml: boolean;
  /** İrsaliye sevkiyattan doğduysa gönderim sevkiyat üzerinden yapılır. */
  sevkiyatId?: string | null; ac: string;
  ebelgeNo?: string | null; evrakTuru?: string | null;
}
interface DurumSecenegi { kod: string; ad: string; ikon: IkonAdi; sinif: string; kosul: (b: Belge) => boolean }

const gun = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv-SE'); };
const FATURA_DURUM: Record<FaturaDurumu, string> = {
  kesildi: 'Onay bekliyor', gonderiliyor: 'Gönderiliyor', gonderildi: 'Teslim edildi', kabul: 'Kabul edildi', red: 'Ret edildi', hata: 'Gönderilemedi', iptal: 'İptal',
};
const IRS_DURUM: Record<string, string> = {
  hazir: 'Onay bekliyor', gonderiliyor: 'Gönderiliyor', gonderildi: 'Teslim edildi', kabul: 'Kabul edildi', red: 'Ret edildi', hata: 'Gönderilemedi', kagit: 'Kâğıt irsaliye',
};

const DURUMLAR: Record<Kutu, DurumSecenegi[]> = {
  efatura: [
    { kod: 'onay', ad: 'Onay bekleyenler', ikon: 'not', sinif: 'sari', kosul: (b) => b.durum === 'kesildi' },
    { kod: 'gonderiliyor', ad: 'Gönderiliyor', ikon: 'gonder', sinif: 'mavi', kosul: (b) => b.durum === 'gonderiliyor' },
    { kod: 'hata', ad: 'Gönderilemedi', ikon: 'uyari', sinif: 'v', kosul: (b) => b.durum === 'hata' },
    { kod: 'cevapsiz', ad: 'Teslim edildi · onay gerekmiyor', ikon: 'onay', sinif: 'yesil', kosul: (b) => b.durum === 'gonderildi' && b.senaryo !== 'TICARIFATURA' },
    { kod: 'cevap', ad: 'Teslim edildi · onay bekleniyor', ikon: 'yenile', sinif: 'mavi', kosul: (b) => b.durum === 'gonderildi' && b.senaryo === 'TICARIFATURA' },
    { kod: 'kabul', ad: 'Teslim edildi · kabul edildi', ikon: 'onay', sinif: 'yesil', kosul: (b) => b.durum === 'kabul' },
    { kod: 'red', ad: 'Teslim edildi · ret edildi', ikon: 'kapat', sinif: 'v', kosul: (b) => b.durum === 'red' },
    { kod: 'iptal', ad: 'İptal edilenler', ikon: 'sil', sinif: 'soluk', kosul: (b) => b.durum === 'iptal' },
  ],
  earsiv: [
    { kod: 'onay', ad: 'Onay bekleyenler', ikon: 'not', sinif: 'sari', kosul: (b) => b.durum === 'kesildi' },
    { kod: 'gonderiliyor', ad: 'Gönderiliyor', ikon: 'gonder', sinif: 'mavi', kosul: (b) => b.durum === 'gonderiliyor' },
    { kod: 'hata', ad: 'Gönderilemedi', ikon: 'uyari', sinif: 'v', kosul: (b) => b.durum === 'hata' },
    { kod: 'gonderildi', ad: 'Raporlananlar (GİB)', ikon: 'onay', sinif: 'yesil', kosul: (b) => b.durum === 'gonderildi' || b.durum === 'kabul' },
    { kod: 'iptal', ad: 'İptal edilenler', ikon: 'sil', sinif: 'soluk', kosul: (b) => b.durum === 'iptal' },
  ],
  eirsaliye: [
    { kod: 'onay', ad: 'Onay bekleyenler', ikon: 'not', sinif: 'sari', kosul: (b) => b.durum === 'hazir' },
    { kod: 'gonderiliyor', ad: 'Gönderiliyor', ikon: 'gonder', sinif: 'mavi', kosul: (b) => b.durum === 'gonderiliyor' },
    { kod: 'hata', ad: 'Gönderilemedi', ikon: 'uyari', sinif: 'v', kosul: (b) => b.durum === 'hata' },
    { kod: 'cevap', ad: 'Teslim edildi · cevap bekleniyor', ikon: 'yenile', sinif: 'mavi', kosul: (b) => b.durum === 'gonderildi' },
    { kod: 'kabul', ad: 'Teslim edildi · kabul edildi', ikon: 'onay', sinif: 'yesil', kosul: (b) => b.durum === 'kabul' },
    { kod: 'red', ad: 'Teslim edildi · ret edildi', ikon: 'kapat', sinif: 'v', kosul: (b) => b.durum === 'red' },
    { kod: 'kagit', ad: 'Kâğıt (alıcı mükellef değil)', ikon: 'yazdir', sinif: 'soluk', kosul: (b) => b.durum === 'kagit' },
  ],
};
const KUTU: Record<Kutu, { baslik: string; ikon: IkonAdi; giden: string; gelen?: string }> = {
  efatura: { baslik: 'e-Fatura posta kutusu', ikon: 'fatura', giden: 'Giden e-Faturalar', gelen: 'Gelen e-Faturalar' },
  earsiv: { baslik: 'e-Arşiv toplu işlemler', ikon: 'fatura', giden: 'e-Arşiv faturaları' },
  eirsaliye: { baslik: 'e-İrsaliye posta kutusu', ikon: 'irsaliye', giden: 'Giden e-İrsaliyeler', gelen: 'Gelen e-İrsaliyeler' },
};
const eFatura = (f: Fatura) => f.senaryo === 'TICARIFATURA' || f.senaryo === 'TEMELFATURA';
const faturaTurAdi = (f: Fatura) => (f.yon === 'alis' ? alisFaturaTuru(f.evrakTuru).ad : satisFaturaTuru(f.evrakTuru).ad);
const senaryoAdi = (s: string) => ({ TICARIFATURA: 'Ticari', TEMELFATURA: 'Temel', EARSIVFATURA: 'e-Arşiv', KAGIT: 'Kâğıt' }[s] ?? s);

const faturadan = (f: Fatura): Belge => ({ id: f.id, no: f.no, tarih: f.tarih, cariId: f.cariId, cariKodu: f.cariKodu ?? '', cariUnvan: f.cariUnvan,
  tur: faturaTurAdi(f), senaryo: f.senaryo, tutar: f.genelToplam, durum: f.durum, mesaj: f.entegratorMesaj, ettn: f.ettn, xml: f.yon === 'satis', ac: `fatura-${f.id}`,
  ebelgeNo: f.yon === 'satis' ? f.ebelgeNo ?? null : f.no, evrakTuru: f.evrakTuru ?? null });
const irsaliyeden = (i: Irsaliye): Belge => ({ id: i.id, no: i.no, tarih: i.tarih, cariId: i.cariId, cariKodu: i.cariKodu, cariUnvan: i.cariUnvan,
  tur: irsaliyeTuru(i.evrakTuru, i.yon).ad, senaryo: i.sevkiyatNo ? `Sevkiyat ${i.sevkiyatNo}` : 'Temel irsaliye', tutar: i.tutar,
  durum: i.eDurum ?? 'kagit', mesaj: i.entegratorMesaj ?? null, ettn: i.ettn, xml: i.xmlVar, sevkiyatId: i.sevkiyatId, ac: `irsaliye-${i.id}` });

export function EBelgeKutusu({ kutu, gelen = false }: { kutu: Kutu; gelen?: boolean }) {
  const { api, firmaId, izin, git } = useBaglam();
  const k = KUTU[kutu];
  const [bas, setBas] = useState(gun(30));
  const [bit, setBit] = useState(bugun());
  const [durumSec, setDurumSec] = useState(gelen ? '' : 'onay');
  const [secili, setSecili] = useState<string[]>([]);
  const [mesgul, setMesgul] = useState(false);
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: ReactNode }>();
  const { veri, hata, yenile } = useVeri(async (): Promise<Belge[]> => {
    if (kutu === 'eirsaliye') {
      const l = await api.irsaliyeler(firmaId, { yon: gelen ? 'alis' : 'satis', baslangic: bas, bitis: bit });
      // Satınalma iade irsaliyesi de malı tedarikçiye gönderdiğimiz için giden kutusundadır.
      const iade = gelen ? [] : await api.irsaliyeler(firmaId, { yon: 'alis', evrakTuru: 'alis_iade', baslangic: bas, bitis: bit });
      return [...l, ...iade].filter((i) => !i.iptal && (gelen ? irsaliyeTuru(i.evrakTuru, i.yon).stok === 'giris' : i.xmlVar)).map(irsaliyeden);
    }
    const l = await api.faturalar(firmaId, { yon: gelen ? 'alis' : 'satis' });
    return l.filter((f) => f.tarih >= bas && f.tarih <= bit && (kutu === 'earsiv' ? f.senaryo === 'EARSIVFATURA' : eFatura(f))).map(faturadan);
  }, [firmaId, kutu, gelen, bas, bit]);
  const durumlar = DURUMLAR[kutu];
  const aktif = durumlar.find((d) => d.kod === durumSec);
  const gorunen = useMemo(() => (veri ?? []).filter((b) => gelen || !aktif || aktif.kosul(b)), [veri, gelen, aktif]);

  const gonderilebilir = (b: Belge) => !gelen && (kutu === 'eirsaliye' ? ['hazir', 'hata'].includes(b.durum) : ['kesildi', 'hata'].includes(b.durum));
  const sorgulanabilir = (b: Belge) => !gelen && b.durum === 'gonderildi';
  const sutunlar: IzgaraSutunu<Belge>[] = [
    { ad: 'no', baslik: kutu === 'eirsaliye' ? 'İrsaliye no' : 'Evrak no', deger: (b) => b.no, goster: (b) => <span className="kod">{b.no}</span> },
    ...(kutu !== 'eirsaliye' ? [{ ad: 'ebelge', baslik: 'e-Belge no', deger: (b: Belge) => b.ebelgeNo ?? '',
      goster: (b: Belge) => (b.ebelgeNo ? <span className="kod"><b>{b.ebelgeNo}</b></span> : <small className="soluk">Gönderimde verilir</small>) }] : []),
    { ad: 'tarih', baslik: 'Tarih', deger: (b) => b.tarih, metin: (b) => tarih(b.tarih), goster: (b) => tarih(b.tarih) },
    { ad: 'cariKodu', baslik: 'Cari kodu', deger: (b) => b.cariKodu, goster: (b) => <span className="kod">{b.cariKodu}</span> },
    { ad: 'cari', baslik: 'Cari hesap adı', deger: (b) => b.cariUnvan, goster: (b) => <b>{b.cariUnvan}</b> },
    { ad: 'tur', baslik: 'Evrak türü', deger: (b) => b.tur },
    { ad: 'senaryo', baslik: kutu === 'eirsaliye' ? 'Kaynak' : 'Senaryo', deger: (b) => (kutu === 'eirsaliye' ? b.senaryo : senaryoAdi(b.senaryo)) },
    { ad: 'tutar', baslik: 'Tutar', s: true, deger: (b) => b.tutar, metin: (b) => tl(b.tutar), goster: (b) => <b>{tl(b.tutar)}</b> },
    { ad: 'durum', baslik: 'Entegrasyon durumu', deger: (b) => (kutu === 'eirsaliye' ? IRS_DURUM[b.durum] : FATURA_DURUM[b.durum as FaturaDurumu]) ?? b.durum,
      goster: (b) => {
        const d = durumlar.find((x) => x.kosul(b));
        return <span className={`etiket durum ${d?.sinif ?? ''}`}>{gelen ? 'Alındı' : d?.ad ?? b.durum}</span>;
      } },
    { ad: 'mesaj', baslik: 'Entegratör mesajı', deger: (b) => b.mesaj ?? '', goster: (b) => <small className="soluk">{b.mesaj ?? ''}</small> },
    { ad: 'ettn', baslik: 'ETTN', deger: (b) => b.ettn ?? '', goster: (b) => <span className="kod">{b.ettn ?? ''}</span> },
  ];
  const iz = useListeIzgarasi<Belge>({
    ad: `ebelge-${kutu}`, satirlar: gorunen, sutunlar, gizli: ['cariKodu', 'ettn'], kimlik: (b) => b.id, ac: (b) => git(b.ac),
    isaret: !gelen ? { secili, degistir: setSecili, secilebilir: (b) => gonderilebilir(b) || sorgulanabilir(b), baslik: 'Seç' } : undefined,
    altBilgi: (l) => <>Say: <b>{l.length}</b> · Toplam <b>{tl(l.reduce((t, b) => t + b.tutar, 0))}</b></>,
    bosMetin: gelen ? 'Bu tarih aralığında gelen belge yok.' : `${aktif?.ad ?? 'Bu durumda'} belge yok.`,
  });
  const sec = iz.sec;
  const secilenler = gorunen.filter((b) => secili.includes(b.id));
  const hedef = secilenler.length ? secilenler : sec ? [sec] : [];
  const yetki = izin(kutu === 'eirsaliye' ? 'siparis.yaz' : 'fatura.yaz');

  const toplu = async (ad: string, uygun: (b: Belge) => boolean, fn: (b: Belge) => Promise<unknown>) => {
    const l = hedef.filter(uygun);
    if (!l.length) return;
    setMesgul(true); setMesaj(undefined);
    const hatalar: string[] = [];
    for (const b of l) { try { await fn(b); } catch (e) { hatalar.push(`${b.no}: ${hataMesaji(e)}`); } }
    setMesgul(false); setSecili([]); yenile();
    setMesaj(hatalar.length ? { hata: true, metin: <>{l.length - hatalar.length} belge {ad}; {hatalar.length} hata: {hatalar.join(' · ')}</> }
      : { metin: `${l.length} belge ${ad}.` });
  };
  const [seriAcik, setSeriAcik] = useState(false);
  const gonder = (seriId?: string) => toplu('entegratöre gönderildi', gonderilebilir, (b) => (kutu !== 'eirsaliye' ? api.faturaGonder(firmaId, b.id, seriId)
    : b.sevkiyatId ? api.irsaliyeGonder(firmaId, b.sevkiyatId) : api.irsaliyeEGonder(firmaId, b.id)));
  const sorgula = () => toplu('sorgulandı', sorgulanabilir, (b) => (kutu !== 'eirsaliye' ? api.faturaDurum(firmaId, b.id)
    : b.sevkiyatId ? api.irsaliyeDurum(firmaId, b.sevkiyatId) : api.irsaliyeEDurum(firmaId, b.id)));
  const xmlIndir = async () => {
    if (!sec?.xml) return;
    try {
      const xml = kutu === 'eirsaliye' ? (sec.sevkiyatId ? await api.irsaliyeXml(firmaId, sec.sevkiyatId) : await api.irsaliyeBelgeXml(firmaId, sec.id)) : await api.faturaXml(firmaId, sec.id);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
      a.download = `${sec.no}.xml`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  useKisayollar({ F5: yenile, F4: !!sec && (() => git(sec.ac)) });
  const sayi = (d: DurumSecenegi) => (veri ?? []).filter(d.kosul).length;
  const bekleyen = (veri ?? []).filter((b) => gonderilebilir(b));
  const rota = (g: boolean) => (g ? `${kutu}-gelen` : kutu);

  return (
    <>
      <SayfaSerit ikon={k.ikon} baslik={k.baslik} sayi={`${iz.liste.length} kayıt`}>
        {k.gelen && (
          <div className="secmeli sekme" role="tablist">
            <button role="tab" aria-selected={!gelen} className={!gelen ? 'secili' : ''} onClick={() => git(rota(false))}><Ikon ad="gonder" />{k.giden}</button>
            <button role="tab" aria-selected={gelen} className={gelen ? 'secili' : ''} onClick={() => git(rota(true))}><Ikon ad="eposta" />{k.gelen}</button>
          </div>
        )}
      </SayfaSerit>
      {veri && !gelen && <OzetSerit ogeler={[
        { ikon: 'not', deger: bekleyen.length, ad: 'gönderim bekleyen', uyari: bekleyen.length > 0 },
        { ikon: 'para', deger: tl(bekleyen.reduce((t, b) => t + b.tutar, 0)), ad: 'bekleyen tutar' },
        { ikon: 'uyari', deger: (veri ?? []).filter((b) => b.durum === 'hata' || b.durum === 'red').length, ad: 'hatalı / reddedilen' },
        { ikon: 'onay', deger: (veri ?? []).filter((b) => ['gonderildi', 'kabul'].includes(b.durum)).length, ad: 'teslim edilen' },
      ]} />}
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar={`ebelge.${kutu}.tarih`} baslik={kutu === 'eirsaliye' ? 'İrsaliye tarihi' : 'Fatura tarihi'}>
          <div className="ebelge-tarih">
            <input type="date" aria-label="Başlangıç" value={bas} onChange={(e) => setBas(e.target.value)} />
            <input type="date" aria-label="Bitiş" value={bit} onChange={(e) => setBit(e.target.value)} />
          </div>
        </IslemGrubu>
        {!gelen && (
          <IslemGrubu anahtar={`ebelge.${kutu}.durum`} baslik="Gönderim işlemleri">
            {durumlar.map((d) => (
              <button key={d.kod} type="button" className={`ebelge-durum ${d.sinif}`} aria-pressed={durumSec === d.kod} onClick={() => { setDurumSec(d.kod); setSecili([]); }}>
                <Ikon ad={d.ikon} /><span>{d.ad}</span><kbd>{sayi(d)}</kbd>
              </button>
            ))}
          </IslemGrubu>
        )}
        <IslemGrubu anahtar={`ebelge.${kutu}.islem`} baslik="İşlemler">
          {yetki && !gelen && <Islem ikon="gonder" yazi={hedef.filter(gonderilebilir).length > 1 ? `Onayla ve gönder (${hedef.filter(gonderilebilir).length})` : 'Onayla ve gönder'}
            disabled={mesgul || !hedef.some(gonderilebilir)} onClick={() => (kutu === 'eirsaliye' ? gonder() : setSeriAcik(true))} />}
          {yetki && !gelen && <Islem ikon="yenile" yazi="Durum sorgula" disabled={mesgul || !hedef.some(sorgulanabilir)} onClick={sorgula} />}
          <Islem ikon="not" yazi="Belgeyi aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(sec.ac)} />
          <Islem ikon="indir" yazi="XML indir" disabled={!sec?.xml} onClick={xmlIndir} />
          <Islem ikon="yenile" yazi="Yenile" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <IslemGrubu anahtar={`ebelge.${kutu}.yardimci`} baslik="Yardımcı işlemler">
          <Islem ikon="cariler" yazi="Cari ekstresi" disabled={!sec} onClick={() => sec && git(`cariekstre-${sec.cariId}`)} />
          <Islem ikon="ayarlar" yazi="e-Belge ayarları" onClick={() => git('ebelgeayarlari')} />
        </IslemGrubu>
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        <div className="ebelge-baslik">[ {gelen ? k.gelen : aktif?.ad ?? k.giden} ] listesi</div>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
      </ListeDuzeni>
      {kutu !== 'eirsaliye' && <SeriSecPenceresi acik={seriAcik} kapat={() => setSeriAcik(false)} faturalar={hedef.filter(gonderilebilir)} gonder={gonder} />}
    </>
  );
}

/** Evrak türlerinin e-Belge karşılığı: hangi tür hangi kutuya ve hangi GİB tipiyle gider. */
export function EBelgeEslestirme() {
  return (
    <>
      <SayfaSerit ikon="etiket" baslik="Evrak türü eşleştirmesi" sayi="e-Fatura · e-Arşiv · e-İrsaliye" />
      <div className="ebelge-eslestirme">
        <section className="panel">
          <h3 className="ara-baslik"><Ikon ad="satis" boyut={18} /> Satış faturaları</h3>
          <table className="veri-izgara kucuk-izgara">
            <thead><tr><th>Evrak türü</th><th>GİB tipi</th><th>Alıcı e-Fatura mükellefi</th><th>Mükellef değil</th></tr></thead>
            <tbody>{SATIS_FATURA_TURLERI.map((t) => (
              <tr key={t.kod}><td><b>{t.ad}</b></td><td className="kod">{t.tip}</td>
                <td>{t.eBelge ? <span className="etiket durum mavi">e-Fatura kutusu</span> : <span className="etiket">Kâğıt fiş</span>}</td>
                <td>{t.eBelge ? <span className="etiket durum yesil">e-Arşiv</span> : <span className="etiket">Kâğıt fiş</span>}</td></tr>
            ))}</tbody>
          </table>
        </section>
        <section className="panel">
          <h3 className="ara-baslik"><Ikon ad="satinalma" boyut={18} /> Satınalma faturaları</h3>
          <table className="veri-izgara kucuk-izgara">
            <thead><tr><th>Evrak türü</th><th>GİB tipi</th><th>Tedarikçi e-Fatura mükellefi</th></tr></thead>
            <tbody>{ALIS_FATURA_TURLERI.map((t) => (
              <tr key={t.kod}><td><b>{t.ad}</b></td><td className="kod">{t.tip}</td>
                <td>{t.kod === 'alis_iade' ? <span className="etiket">Kâğıt iade fişi</span> : <span className="etiket durum mavi">Gelen e-Faturalar</span>}</td></tr>
            ))}</tbody>
          </table>
        </section>
        <section className="panel">
          <h3 className="ara-baslik"><Ikon ad="irsaliye" boyut={18} /> İrsaliyeler</h3>
          <table className="veri-izgara kucuk-izgara">
            <thead><tr><th>Evrak türü</th><th>Stok</th><th>e-İrsaliye</th></tr></thead>
            <tbody>{IRSALIYE_TURLERI.map((t) => (
              <tr key={t.kod}><td><b>{t.ad}</b></td><td>{t.stok === 'cikis' ? 'Çıkış' : 'Giriş'}</td>
                <td>{t.stok === 'cikis' ? <span className="etiket durum mavi">Giden e-İrsaliyeler (alıcının etiketi varsa)</span> : <span className="etiket durum yesil">Gelen e-İrsaliyeler</span>}</td></tr>
            ))}</tbody>
          </table>
        </section>
        <p className="ipucu">Kutu seçimi carinin kartındaki e-Fatura ve e-İrsaliye etiketlerine göre otomatik yapılır; etiketi olmayan alıcıya e-Arşiv fatura ya da kâğıt irsaliye düzenlenir.</p>
      </div>
    </>
  );
}

/** Sistem › e-Belge ve fatura ayarları: firma kimliği, ön ekler ve entegratör. */
export function EBelgeAyarlari() {
  const { api, firmaId, izin, git } = useBaglam();
  const [acik, setAcik] = useState(false);
  const { veri, hata, yenile } = useVeri(() => api.faturaAyarlari(firmaId), [firmaId, acik]);
  const e = veri?.entegrator;
  const satir = (ad: string, deger: ReactNode, eksik?: boolean) => (
    <div className={`ebelge-ayar${eksik ? ' eksik' : ''}`}><small>{ad}</small><b>{deger || 'Tanımlı değil'}</b></div>
  );
  return (
    <>
      <SayfaSerit ikon="ayarlar" baslik="e-Belge ve fatura ayarları" sayi="Sistem" />
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="ebelgeayar.islem" baslik="İşlemler">
            {izin('fatura.yaz') && <Islem ikon="ayarlar" yazi="Ayarları düzenle" onClick={() => setAcik(true)} />}
            <Islem ikon="yenile" yazi="Yenile" onClick={yenile} />
          </IslemGrubu>
          <IslemGrubu anahtar="ebelgeayar.yardimci" baslik="E-Devlet">
            <Islem ikon="fatura" yazi="e-Fatura posta kutusu" onClick={() => git('efatura')} />
            <Islem ikon="fatura" yazi="e-Arşiv toplu işlemler" onClick={() => git('earsiv')} />
            <Islem ikon="irsaliye" yazi="e-İrsaliye posta kutusu" onClick={() => git('eirsaliye')} />
            <Islem ikon="etiket" yazi="Evrak türü eşleştirmesi" onClick={() => git('ebelgeeslestirme')} />
            <Islem ikon="etiket" yazi="Seri tanımları" onClick={() => git('ebelgeseriler')} />
            <Islem ikon="etiket" yazi="Evrak numaraları" onClick={() => git('numaralandirma')} />
          </IslemGrubu>
        </>}>
          <section className="panel">
            <h3 className="ara-baslik"><Ikon ad="firma" boyut={18} /> Faturada satıcı bilgileri</h3>
            <div className="ebelge-ayarlar">
              {satir('Unvan', veri.firma.unvan)}
              {satir('VKN', <span className="kod">{veri.firma.vergiNo}</span>)}
              {satir('Vergi dairesi', veri.firma.vergiDairesi, !veri.firma.vergiDairesi)}
              {satir('Adres', [veri.firma.adres, veri.firma.ilce, veri.firma.il].filter(Boolean).join(', '), !veri.firma.adres)}
            </div>
          </section>
          <section className="panel">
            <h3 className="ara-baslik"><Ikon ad="etiket" boyut={18} /> Numaralandırma</h3>
            <div className="ebelge-ayarlar">
              {satir('e-Belge serileri', <button type="button" className="sade" onClick={() => git('ebelgeseriler')}>Seri tanımlarını aç →</button>)}
              {satir('Sistem evrak numaraları', <button type="button" className="sade" onClick={() => git('numaralandirma')}>SF-{new Date().getFullYear()}-00001 · düzenle →</button>)}
              {satir('Varsayılan e-Fatura serisi', veri.firma.faturaOnEki && <span className="kod">{veri.firma.faturaOnEki}{new Date().getFullYear()}000000001</span>, !veri.firma.faturaOnEki)}
              {satir('Varsayılan e-İrsaliye serisi', veri.firma.irsaliyeOnEki && <span className="kod">{veri.firma.irsaliyeOnEki}{new Date().getFullYear()}000000001</span>, !veri.firma.irsaliyeOnEki)}
            </div>
          </section>
          <section className="panel">
            <h3 className="ara-baslik"><Ikon ad="gonder" boyut={18} /> Entegratör</h3>
            <div className="ebelge-ayarlar">
              {satir('Sağlayıcı', e ? ({ test: 'Test modu (gönderim yapılmaz)', edm: 'EDM Bilişim', izibiz: 'İzibiz' } as Record<string, string>)[e.saglayici] ?? e.saglayici : '', !e)}
              {satir('Ortam', e ? (e.testOrtami ? 'Test ortamı' : 'Canlı') : '')}
              {satir('Gönderici etiketi', e?.gondericiEtiket && <span className="kod">{e.gondericiEtiket}</span>)}
              {satir('Parola', e?.parolaKayitli ? 'Şifreli olarak kayıtlı' : e?.saglayici === 'test' ? 'Gerekmiyor' : '', !!e && e.saglayici !== 'test' && !e.parolaKayitli)}
            </div>
          </section>
        </ListeDuzeni>
      )}
      <FaturaAyarlari acik={acik} kapat={() => setAcik(false)} />
    </>
  );
}

// ===================================================================== Seri tanımları
const SERI_TUR_AD: Record<EBelgeSeriTuru, string> = Object.fromEntries(EBELGE_SERI_TURLERI.map((t) => [t.tur, t.ad])) as Record<EBelgeSeriTuru, string>;

/** E-Devlet › Seri tanımları: e-Fatura, e-Arşiv, e-İhracat ve e-İrsaliye seri grupları (3 karakter). */
export function EBelgeSeriTanimlari() {
  const { api, firmaId, izin } = useBaglam();
  const { veri, hata, yenile } = useVeri(() => api.ebelgeSeriler(firmaId), [firmaId]);
  const [secId, setSecId] = useState<string>();
  const [form, setForm] = useState<{ id?: string; tur: EBelgeSeriTuru; kod: string; aciklama: string; aktif: boolean; varsayilan: boolean }>();
  const sec = veri?.find((s) => s.id === secId) ?? veri?.[0];
  const yazabilir = izin('fatura.yaz');
  const ac = (s?: EBelgeSeri) => setForm(s ? { id: s.id, tur: s.tur, kod: s.kod, aciklama: s.aciklama ?? '', aktif: s.aktif, varsayilan: s.varsayilan }
    : { tur: 'efatura', kod: '', aciklama: '', aktif: true, varsayilan: false });
  useKisayollar({ F5: yenile, Insert: yazabilir && (() => ac()), F4: yazabilir && !!sec && (() => ac(sec)) });

  return (
    <>
      <SayfaSerit ikon="etiket" baslik="E-Devlet seri tanımları" sayi={veri && `${veri.length} seri`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="ebelgeseri.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni seri ekle" kisayol="Ins" onClick={() => ac()} />}
          {yazabilir && <Islem ikon="not" yazi="Düzenle" kisayol="F4" disabled={!sec} onClick={() => sec && ac(sec)} />}
          <Islem ikon="yenile" yazi="Yenile" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {sec && (
          <IslemGrubu anahtar="ebelgeseri.son" baslik={`${sec.kod} · son numaralar`}>
            <table className="veri-izgara kucuk-izgara seri-son">
              <thead><tr><th>Yıl</th><th className="s">Sıra no</th><th>Tarih</th></tr></thead>
              <tbody>{sec.sonNumaralar?.length ? sec.sonNumaralar.map((x) => (
                <tr key={x.yil}><td>{x.yil}</td><td className="s"><b>{x.sira}</b></td><td>{tarih(x.tarih)}</td></tr>
              )) : <tr><td colSpan={3} className="bos">Henüz kullanılmadı</td></tr>}</tbody>
            </table>
          </IslemGrubu>
        )}
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        <div className="ebelge-baslik">Seri grubu tanımları [ bütün iş yerleri ve depolar için ]</div>
        {veri && (
          <section className="panel">
            <div className="scroll"><table className="veri-izgara seri-tablo" id="seri-tablo">
              <thead><tr><th>Aktif</th><th>Varsayılan</th><th>Seri</th><th>Açıklama</th><th>Örnek numara</th><th>Son sıra</th></tr></thead>
              {EBELGE_SERI_TURLERI.map((t) => {
                const l = veri.filter((s) => s.tur === t.tur);
                return (
                  <tbody key={t.tur}>
                    <tr className="seri-grup"><th colSpan={6}><Ikon ad={t.tur === 'eirsaliye' ? 'irsaliye' : 'fatura'} boyut={16} /> Seri grubu türü: {t.ad} <small>{l.length} seri</small></th></tr>
                    {l.length ? l.map((s) => (
                      <tr key={s.id} className={`tik${s.id === sec?.id ? ' secili' : ''}${s.aktif ? '' : ' soluk'}`} onClick={() => setSecId(s.id)} onDoubleClick={() => yazabilir && ac(s)}>
                        <td>{s.aktif ? <Ikon ad="onay" boyut={16} /> : ''}</td>
                        <td>{s.varsayilan ? <span className="etiket durum yesil">Varsayılan</span> : ''}</td>
                        <td className="kod"><b>{s.kod}</b></td>
                        <td>{s.aciklama ?? ''}</td>
                        <td className="kod soluk">{s.kod}{new Date().getFullYear()}000000001</td>
                        <td>{s.sonNumaralar?.[0] ? `${s.sonNumaralar[0].yil} / ${s.sonNumaralar[0].sira}` : '–'}</td>
                      </tr>
                    )) : <tr><td colSpan={6} className="bos">Tanımlı seri yok. {t.aciklama}</td></tr>}
                  </tbody>
                );
              })}
            </table></div>
          </section>
        )}
        <p className="ipucu">Fatura kesilince sistem içi evrak numarası alır; GİB numarası e-Fatura / e-Arşiv gönderilirken seçilen seriden verilir. Bir seriyle belge gönderildikten sonra kodu değiştirilemez, pasife alınabilir.</p>
      </ListeDuzeni>
      <Pencere genis baslik={form?.id ? `${form.kod} serisini düzenle` : 'E-Devlet seri şablonu tanımı'} acik={!!form} kapat={() => setForm(undefined)}
        onKaydet={async () => {
          if (!form) return;
          const s = await api.ebelgeSeriKaydet(firmaId, { tur: form.tur, kod: form.kod, aciklama: form.aciklama || null, aktif: form.aktif, varsayilan: form.varsayilan }, form.id);
          setSecId(s.id); yenile();
        }}>
        {form && (
          <div className="seri-form">
            <div className="secenek-kartlari dikey" role="radiogroup" aria-label="Seri grubu türü">
              {EBELGE_SERI_TURLERI.map((t) => (
                <button type="button" key={t.tur} role="radio" aria-checked={form.tur === t.tur} className={form.tur === t.tur ? 'secili' : ''}
                  onClick={() => setForm({ ...form, tur: t.tur })}><b>{t.ad}</b><small>{t.aciklama}</small></button>
              ))}
            </div>
            <div className="seri-alanlar">
              <label className="zorunlu">Seri grubu
                <input id="seri-kod" required maxLength={3} minLength={3} pattern="[A-Za-z0-9]{3}" autoFocus placeholder="AYM" className="kod seri-kod"
                  value={form.kod} onChange={(e) => setForm({ ...form, kod: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) })} />
                <small className="ipucu">Tam 3 harf ya da rakam. Numara: <b className="kod">{form.kod.padEnd(3, '_')}{new Date().getFullYear()}000000001</b></small>
              </label>
              <label>Açıklama<input id="seri-aciklama" maxLength={200} value={form.aciklama} onChange={(e) => setForm({ ...form, aciklama: e.target.value })} /></label>
              <label className="kutu"><input id="seri-varsayilan" type="checkbox" checked={form.varsayilan} onChange={(e) => setForm({ ...form, varsayilan: e.target.checked })} />Varsayılan ({SERI_TUR_AD[form.tur]})</label>
              <label className="kutu"><input id="seri-aktif" type="checkbox" checked={form.aktif} onChange={(e) => setForm({ ...form, aktif: e.target.checked })} />Aktif</label>
            </div>
          </div>
        )}
      </Pencere>
    </>
  );
}

/** Gönderim öncesi seri seçimi: uygun seriler, varsayılan seçili gelir. */
export function SeriSecPenceresi({ acik, kapat, faturalar, gonder }: {
  acik: boolean; kapat: () => void; faturalar: { no: string; senaryo: string; evrakTuru?: string | null; ebelgeNo?: string | null }[];
  gonder: (seriId: string | undefined) => Promise<void>;
}) {
  const { api, firmaId, git } = useBaglam();
  const { veri } = useVeri(() => (acik ? api.ebelgeSeriler(firmaId) : Promise.resolve(undefined)), [firmaId, acik]);
  const turler = [...new Set(faturalar.filter((f) => !f.ebelgeNo).flatMap((f) => uygunSeriTurleri(f.senaryo, f.evrakTuru)))];
  const uygun = (veri ?? []).filter((s) => s.aktif && turler.includes(s.tur))
    .sort((a, b) => turler.indexOf(a.tur) - turler.indexOf(b.tur) || Number(b.varsayilan) - Number(a.varsayilan));
  const [seriId, setSeriId] = useState('');
  const secili = seriId && uygun.some((s) => s.id === seriId) ? seriId : uygun[0]?.id ?? '';
  const numarali = faturalar.filter((f) => f.ebelgeNo).length;
  return (
    <Pencere baslik="Onayla ve gönder" kaydetYazi={`${faturalar.length} belgeyi gönder`} acik={acik} kapat={kapat} onKaydet={() => gonder(secili || undefined)}>
      <p className="not">Seçilen belgeler entegratöre gönderilir. GİB numarası bu seriden sırayla verilir; numara verildikten sonra değişmez.</p>
      {turler.length > 0 ? (
        <label className="zorunlu">Seri
          <select id="gonder-seri" value={secili} onChange={(e) => setSeriId(e.target.value)}>
            {!uygun.length && <option value="">Uygun seri yok</option>}
            {uygun.map((s) => <option key={s.id} value={s.id}>{s.kod} · {SERI_TUR_AD[s.tur]}{s.varsayilan ? ' (varsayılan)' : ''}{s.aciklama ? ` · ${s.aciklama}` : ''}</option>)}
          </select>
        </label>
      ) : null}
      {veri && turler.length > 0 && !uygun.length && <p className="hata">Bu belge türü için tanımlı seri yok. <button type="button" className="sade" onClick={() => { kapat(); git('ebelgeseriler'); }}>Seri tanımlarına git</button></p>}
      {numarali > 0 && <p className="ipucu">{numarali} belge daha önce numara aldı; aynı numarayla yeniden gönderilir.</p>}
      <ul className="irs-ozet">{faturalar.slice(0, 8).map((f) => <li key={f.no}><span className="kod">{f.no}</span><span>{senaryoAdi(f.senaryo)}</span><span className="kod">{f.ebelgeNo ?? '→ yeni numara'}</span></li>)}</ul>
    </Pencere>
  );
}

/** Sistem › Evrak numaraları: sistem içi evrak ön ekleri. */
export function EvrakNumaralari() {
  const { api, firmaId, izin } = useBaglam();
  const { veri, hata, yenile } = useVeri(() => api.evrakNumaralari(firmaId), [firmaId]);
  const [degerler, setDegerler] = useState<Record<string, string>>({});
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const deger = (e: string) => degerler[e] ?? veri?.find((x) => x.evrak === e)?.onEk ?? '';
  const yil = new Date().getFullYear();
  const kaydet = async () => {
    setMesaj(undefined);
    try {
      await api.evrakNumaraKaydet(firmaId, EVRAK_NUMARALARI.map((e) => ({ evrak: e.evrak, onEk: deger(e.evrak) })));
      setDegerler({}); yenile(); setMesaj({ metin: 'Evrak numaraları kaydedildi. Yeni evraklar bu ön eklerle numaralanır.' });
    } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  useKisayollar({ F2: izin('fatura.yaz') && kaydet });
  return (
    <>
      <SayfaSerit ikon="etiket" baslik="Evrak numaraları" sayi="Sistem içi" />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="evraknumara.islem" baslik="İşlemler">
          {izin('fatura.yaz') && <Islem ikon="kaydet" yazi="Kaydet" kisayol="F2" onClick={kaydet} />}
          <Islem ikon="yenile" yazi="Yenile" onClick={() => { setDegerler({}); yenile(); }} />
        </IslemGrubu>
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && (
          <section className="panel">
            <table className="veri-izgara" id="evrak-numaralari">
              <thead><tr><th>Evrak</th><th>Ön ek</th><th>Örnek</th><th>Açıklama</th></tr></thead>
              <tbody>{EVRAK_NUMARALARI.map((e) => {
                const v = deger(e.evrak);
                const h = evrakOnEkiHatasi(v);
                return (
                  <tr key={e.evrak}>
                    <td><b>{e.ad}</b></td>
                    <td><input aria-label={`${e.ad} ön eki`} id={`on-${e.evrak}`} className={`kod on-ek${h ? ' gecersiz' : ''}`} maxLength={4} disabled={!izin('fatura.yaz')}
                      value={v} onChange={(x) => setDegerler({ ...degerler, [e.evrak]: x.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} /></td>
                    <td className="kod">{h ? <small className="hata-metin">{h}</small> : evrakNo(v, yil, 1)}</td>
                    <td><small className="soluk">{e.aciklama}</small></td>
                  </tr>
                );
              })}</tbody>
            </table>
            <p className="ipucu">Bu numaralar sisteme özeldir ve evrak kaydedilince verilir. e-Fatura, e-Arşiv ve e-İrsaliye numaraları ise E-Devlet › Seri tanımlarındaki 3 karakterli serilerden gönderimde verilir. Sıra her evrak türünde kaldığı yerden devam eder.</p>
          </section>
        )}
      </ListeDuzeni>
    </>
  );
}
