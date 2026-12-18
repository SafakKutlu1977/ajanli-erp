/**
 * E-Devlet modülü (Desen'deki E-Devlet sekmesi): e-Fatura posta kutusu, e-Arşiv toplu işlemler ve e-İrsaliye posta kutusu.
 * Satış ve satınalmada kesilen belgeler türüne göre buraya düşer: e-Fatura mükellefine kesilen fatura e-Fatura kutusuna,
 * mükellef olmayana kesilen e-Arşiv'e, e-İrsaliye etiketi olan alıcıya düzenlenen irsaliye e-İrsaliye kutusuna.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { useBaglam } from '../baglam';
import { Durum, bugun, hataMesaji, tarih, tl, useVeri } from '../bilesenler/ortak';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { Islem, IslemGrubu, ListeDuzeni, OzetSerit, SayfaSerit, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { FaturaAyarlari } from './Faturalar';
import type { Fatura, FaturaDurumu, Irsaliye } from '../api/tipler';
import { ALIS_FATURA_TURLERI, IRSALIYE_TURLERI, SATIS_FATURA_TURLERI, alisFaturaTuru, irsaliyeTuru, satisFaturaTuru } from '@erp/ortak';

export type Kutu = 'efatura' | 'earsiv' | 'eirsaliye';
/** Posta kutusunda tek satır: fatura ya da irsaliye. */
interface Belge {
  id: string; no: string; tarih: string; cariId: string; cariKodu: string; cariUnvan: string; tur: string; senaryo: string;
  tutar: number; durum: string; mesaj: string | null; ettn: string | null; xml: boolean;
  /** İrsaliye sevkiyattan doğduysa gönderim sevkiyat üzerinden yapılır. */
  sevkiyatId?: string | null; ac: string;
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
  tur: faturaTurAdi(f), senaryo: f.senaryo, tutar: f.genelToplam, durum: f.durum, mesaj: f.entegratorMesaj, ettn: f.ettn, xml: f.yon === 'satis', ac: `fatura-${f.id}` });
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
    { ad: 'no', baslik: kutu === 'eirsaliye' ? 'İrsaliye no' : 'Fatura no', deger: (b) => b.no, goster: (b) => <span className="kod">{b.no}</span> },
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
  const gonder = () => toplu('entegratöre gönderildi', gonderilebilir, (b) => (kutu !== 'eirsaliye' ? api.faturaGonder(firmaId, b.id)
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
            disabled={mesgul || !hedef.some(gonderilebilir)} onClick={gonder} />}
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
              {satir('Fatura ön eki (e-Fatura / e-Arşiv)', veri.firma.faturaOnEki && <span className="kod">{veri.firma.faturaOnEki}{new Date().getFullYear()}000000001</span>, !veri.firma.faturaOnEki)}
              {satir('e-İrsaliye ön eki', veri.firma.irsaliyeOnEki && <span className="kod">{veri.firma.irsaliyeOnEki}{new Date().getFullYear()}000000001</span>, !veri.firma.irsaliyeOnEki)}
              {satir('Satış iade fişi', <span className="kod">SIF-{new Date().getFullYear()}-00001</span>)}
              {satir('Satınalma iade fişi', <span className="kod">SAIF-{new Date().getFullYear()}-00001</span>)}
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
