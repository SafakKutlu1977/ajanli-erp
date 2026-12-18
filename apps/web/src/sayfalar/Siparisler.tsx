import { useEffect, useState } from 'react';
import { SIPARIS_DURUMLARI, satirTutari, siparisToplamlari, type SiparisDurumu } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { onayla } from '../bilesenler/Onay';
import { Ikon } from '../bilesenler/Ikon';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, Kunye, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { SevkiyatPlanPenceresi, SiparisSevkiyatlari } from './Sevkiyat';
import { FaturalaPenceresi } from './Faturalar';
import { SiparisIrsaliyeleri } from './Irsaliyeler';
import type { Cari, Depo, Siparis, SiparisDetay, SiparisTuru, Urun } from '../api/tipler';

const TUR_ADI: Record<SiparisTuru, string> = { satis: 'Satış', satinalma: 'Satınalma' };
const DURUM_SINIFI: Record<SiparisDurumu, string> = { taslak: '', onaylandi: 'mavi', kismi: 'sari', tamamlandi: 'yesil', iptal: 'soluk' };

export function DurumEtiketi({ durum }: { durum: SiparisDurumu }) {
  return <span className={`etiket durum ${DURUM_SINIFI[durum]}`}>{SIPARIS_DURUMLARI[durum]}</span>;
}

/** elle: kullanıcı fiyatı kendisi yazdı (otomatik fiyat üzerine yazılmaz). kaynak: fiyatın nereden geldiği. */
export interface FormSatiri { urunId: string; miktar: string; birimFiyat: string; iskontoOrani: string; elle?: boolean; kaynak?: string }
export const bosSatir = (): FormSatiri => ({ urunId: '', miktar: '1', birimFiyat: '', iskontoOrani: '0' });

/** gorunum: Satış menüsündeki "Güncel sipariş" (açık siparişler) ve "Kısmi sipariş" (kısmen teslim edilmiş) listeleri. */
export function Siparisler({ gorunum }: { gorunum?: 'guncel' | 'kismi' | 'satinalma' } = {}) {
  const { api, firmaId, izin, git } = useBaglam();
  const [tur, setTur] = useState<SiparisTuru>(() => (gorunum ? (gorunum === 'satinalma' ? 'satinalma' : 'satis') : (sessionStorage.getItem('erp.siparis.tur') as SiparisTuru) || 'satis'));
  const [acik, setAcik] = useState(false);
  const [altGoster, setAltGoster] = useKalici('erp.siparisliste.alt', true);
  const [kapananlar, setKapananlar] = useKalici('erp.siparisliste.kapanan', true);
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const { veri, hata, yenile } = useVeri(() => api.siparisler(firmaId, { tur }), [firmaId, tur]);
  const turSec = (t: SiparisTuru) => { setTur(t); try { sessionStorage.setItem('erp.siparis.tur', t); } catch { /* yok say */ } };
  const yazabilir = izin('siparis.yaz');
  const satis = tur === 'satis';

  const sutunlar: IzgaraSutunu<Siparis>[] = [
    { ad: 'no', baslik: 'No', deger: (x) => x.no, goster: (x) => <span className="kod">{x.no}</span> },
    { ad: 'tarih', baslik: 'Tarih', deger: (x) => x.tarih, metin: (x) => tarih(x.tarih), goster: (x) => tarih(x.tarih) },
    { ad: 'cari', baslik: satis ? 'Müşteri' : 'Tedarikçi', deger: (x) => x.cariUnvan, goster: (x) => <b>{x.cariUnvan}</b> },
    { ad: 'depo', baslik: 'Depo', deger: (x) => x.depoAdi },
    { ad: 'teslimTarihi', baslik: 'Teslim tarihi', deger: (x) => x.teslimTarihi, metin: (x) => (x.teslimTarihi ? tarih(x.teslimTarihi) : ''), goster: (x) => (x.teslimTarihi ? tarih(x.teslimTarihi) : '') },
    { ad: 'durum', baslik: 'Durum', deger: (x) => SIPARIS_DURUMLARI[x.durum], goster: (x) => <DurumEtiketi durum={x.durum} /> },
    { ad: 'teslim', baslik: 'Teslim', s: true, deger: (x) => Math.round((x.teslimOrani ?? 0) * 100), metin: (x) => `%${Math.round((x.teslimOrani ?? 0) * 100)}`,
      goster: (x) => <div className="cubuk" title={`%${Math.round((x.teslimOrani ?? 0) * 100)}`}><i style={{ width: `${(x.teslimOrani ?? 0) * 100}%` }} /></div> },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (x) => x.aciklama },
    { ad: 'ara', baslik: 'Ara toplam', s: true, deger: (x) => x.araToplam, metin: (x) => tl(x.araToplam), goster: (x) => tl(x.araToplam) },
    { ad: 'kdv', baslik: 'KDV', s: true, deger: (x) => x.kdvToplam, metin: (x) => tl(x.kdvToplam), goster: (x) => tl(x.kdvToplam) },
    { ad: 'tutar', baslik: 'Tutar', s: true, deger: (x) => x.genelToplam, metin: (x) => tl(x.genelToplam), goster: (x) => <b>{tl(x.genelToplam)}</b> },
  ];
  const iz = useListeIzgarasi<Siparis>({
    ad: 'siparisliste', satirlar: veri, sutunlar, gizli: ['aciklama', 'ara', 'kdv', 'teslimTarihi'], kimlik: (x) => x.id, ac: (x) => git(`siparis-${x.id}`),
    ekKosul: (x) => (gorunum === 'kismi' ? x.durum === 'kismi' : gorunum === 'guncel' ? x.durum === 'onaylandi' || x.durum === 'kismi'
      : kapananlar || (x.durum !== 'tamamlandi' && x.durum !== 'iptal')),
    satirSinifi: (x) => (x.durum === 'iptal' ? 'soluk' : ''),
    altBilgi: (l) => <>Toplam <b>{tl(l.reduce((t, x) => t + x.genelToplam, 0))}</b></>,
    bosMetin: `Henüz ${TUR_ADI[tur].toLocaleLowerCase('tr')} siparişi yok.`,
  });
  const sec = iz.sec;
  const detay = useVeri(() => (sec && altGoster ? api.siparis(firmaId, sec.id) : Promise.resolve(undefined)), [firmaId, sec?.id, altGoster, veri]);
  const islem = async (fn: () => Promise<unknown>, metin: string) => {
    setMesaj(undefined);
    try { await fn(); setMesaj({ metin }); yenile(); } catch (e) { setMesaj({ hata: true, metin: e instanceof Error ? e.message : 'İşlem başarısız.' }); }
  };
  useKisayollar({ Insert: yazabilir && (() => setAcik(true)), F5: yenile, F4: !!sec && (() => git(`siparis-${sec.id}`)) });

  const acikSiparisler = veri?.filter((x) => x.durum === 'onaylandi' || x.durum === 'kismi') ?? [];
  const taslaklar = veri?.filter((x) => x.durum === 'taslak').length ?? 0;
  const buAy = bugun().slice(0, 7);
  const ayToplam = veri?.filter((x) => x.tarih.startsWith(buAy) && x.durum !== 'iptal').reduce((t, x) => t + x.genelToplam, 0) ?? 0;

  return (
    <>
      <SayfaSerit ikon="siparisler" baslik={gorunum === 'kismi' ? 'Kısmi sipariş listesi' : gorunum === 'guncel' ? 'Güncel sipariş listesi' : gorunum === 'satinalma' ? 'Satınalma sipariş listesi' : 'Siparişler'} sayi={`${iz.liste.length} kayıt`}>
        <div className="secmeli sekme" role="tablist" hidden={!!gorunum}>
          {(['satis', 'satinalma'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tur === t} className={tur === t ? 'secili' : ''} onClick={() => turSec(t)}>
              <Ikon ad={t === 'satis' ? 'satis' : 'satinalma'} />{TUR_ADI[t]}
            </button>
          ))}
        </div>
      </SayfaSerit>
      {veri && <OzetSerit ogeler={[
        { ikon: 'siparisler', deger: acikSiparisler.length, ad: satis ? 'sevk bekleyen' : 'teslim bekleyen' },
        { ikon: 'para', deger: tl(acikSiparisler.reduce((t, x) => t + x.genelToplam * (1 - (x.teslimOrani ?? 0)), 0)), ad: 'bekleyen tutar' },
        { ikon: satis ? 'satis' : 'satinalma', deger: tl(ayToplam), ad: 'bu ay' },
        { ikon: 'kaydet', deger: taslaklar, ad: 'onay bekleyen taslak', uyari: taslaklar > 0 },
      ]} />}
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="siparis.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi={`Yeni ${TUR_ADI[tur].toLocaleLowerCase('tr')} siparişi`} kisayol="Ins" onClick={() => setAcik(true)} />}
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(`siparis-${sec.id}`)} />
          {yazabilir && <Islem ikon="onay" yazi="Onayla" disabled={sec?.durum !== 'taslak'} onClick={() => sec && islem(() => api.siparisOnayla(firmaId, sec.id), `${sec.no} onaylandı.`)} />}
          {yazabilir && <Islem ikon={satis ? 'irsaliye' : 'irsaliye'} yazi={satis ? 'İrsaliye / sevkiyat' : 'Mal kabul'} disabled={!sec || !['onaylandi', 'kismi'].includes(sec.durum)} onClick={() => sec && git(`siparis-${sec.id}`)} title="Siparişi açar; irsaliye ve sevkiyat oradan" />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar="siparis.silme" baslik="Silme işlemleri">
          <Islem ikon="sil" yazi="İptal et" tehlike disabled={!sec || !['taslak', 'onaylandi'].includes(sec.durum)}
            onClick={async () => sec && (await onayla(`${sec.no} iptal edilsin mi?`, { tehlike: true })) && islem(() => api.siparisIptal(firmaId, sec.id), `${sec.no} iptal edildi.`)} />
        </IslemGrubu>}
        <IslemGrubu anahtar="siparis.yardimci" baslik="Yardımcı işlemler">
          {satis && <Islem ikon="teklif" yazi="Teklifler" onClick={() => git('teklifler')} />}
          {satis && <Islem ikon="kamyon" yazi="Sevkiyat panosu" onClick={() => git('sevkiyat')} />}
          <Islem ikon="irsaliye" yazi="İrsaliyeler" onClick={() => git('irsaliyeler')} />
          <Islem ikon="fatura" yazi="Faturalar" onClick={() => git('satisfaturalari')} />
        </IslemGrubu>
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {altGoster && sec && (
          <AltPanel ikon="siparisler" baslik={<>{sec.no} · {sec.cariUnvan} <small>sipariş satırları</small></>}>
            {!detay.veri ? <p className="bos">Yükleniyor…</p> : (
              <table className="veri-izgara kucuk-izgara">
                <thead><tr><th>Kod</th><th>Ürün</th><th className="s">Miktar</th><th className="s">Teslim</th><th className="s">Kalan</th><th className="s">Birim fiyat</th><th className="s">Tutar</th></tr></thead>
                <tbody>{detay.veri.satirlar.map((x) => (
                  <tr key={x.id}><td className="kod">{x.urunKodu}</td><td>{x.urunAdi}</td><td className="s">{miktar(x.miktar)} {x.birim}</td>
                    <td className="s">{miktar(x.teslimMiktar)}</td><td className="s"><b>{miktar(x.miktar - x.teslimMiktar)}</b></td>
                    <td className="s">{tl(x.birimFiyat)}</td><td className="s">{tl(x.tutar)}</td></tr>
                ))}</tbody>
              </table>
            )}
          </AltPanel>
        )}
        <ListeSecenekleri>
          <SecenekKutusu etiket="Tamamlanan ve iptal siparişleri göster" deger={kapananlar} degistir={setKapananlar} />
          <SecenekKutusu etiket="Sipariş satırlarını göster" deger={altGoster} degistir={setAltGoster} />
        </ListeSecenekleri>
      </ListeDuzeni>
      <YeniSiparis tur={tur} acik={acik} kapat={() => setAcik(false)} olustu={(x) => { yenile(); git(`siparis-${x.id}`); }} />
    </>
  );
}

/** Sipariş ve teklif formlarının satır düzenleyicisi: ürün seçilince carinin fiyat grubundan fiyat getirir. */
export function useSatirlar(tur: SiparisTuru) {
  const { api, firmaId } = useBaglam();
  const [satirlar, setSatirlar] = useState<FormSatiri[]>([bosSatir()]);
  const guncelle = (i: number, d: Partial<FormSatiri>) => setSatirlar((x) => x.map((s, j) => (j === i ? { ...s, ...d } : s)));
  // Carinin fiyat grubuna göre fiyatı getirir; elle yazılmış fiyata dokunmaz.
  const fiyatGetir = (i: number, satir: FormSatiri, cari: string) => {
    if (!satir.urunId || satir.elle) return;
    const miktarN = sayiOku(satir.miktar) || 1;
    api.fiyat(firmaId, { urunId: satir.urunId, cariId: cari || undefined, tur: tur === 'satis' ? 'satis' : 'alis', miktar: miktarN }).then((f) => {
      setSatirlar((x) => x.map((s, j) => {
        if (j !== i || s.urunId !== satir.urunId || s.miktar !== satir.miktar || s.elle) return s;
        if (f.birimFiyat == null) return { ...s, kaynak: 'Fiyat tanımlı değil' };
        if (f.paraBirimi && f.paraBirimi !== 'TRY') return { ...s, kaynak: `Fiyat ${f.fiyat} ${f.paraBirimi}; TL fiyatı yazın` };
        const kaynak = f.kaynak === 'grup' ? `${f.grupAdi} fiyatı` : f.kaynak === 'genel' ? 'Genel fiyat' : 'Kart fiyatı';
        return { ...s, birimFiyat: String(f.birimFiyat).replace('.', ','), iskontoOrani: String(f.iskontoOrani ?? 0).replace('.', ','),
          kaynak: f.minMiktar && f.minMiktar > 1 ? `${kaynak} · ${f.minMiktar}+ kademe` : kaynak };
      }));
    }).catch(() => { /* fiyat bulunamazsa kullanıcı yazar */ });
  };
  return {
    satirlar, setSatirlar, guncelle, fiyatGetir,
    /** Cari değişince elle yazılmamış fiyatları yeniden getirir. */
    cariDegisti: (cari: string) => satirlar.forEach((s, i) => fiyatGetir(i, s, cari)),
    sifirla: () => setSatirlar([bosSatir()]),
    /** Sunucuya gidecek satırlar. */
    girdi: () => satirlar.filter((x) => x.urunId).map((x) => ({ urunId: x.urunId, miktar: sayiOku(x.miktar), birimFiyat: sayiOku(x.birimFiyat), iskontoOrani: sayiOku(x.iskontoOrani) })),
  };
}
export type SatirDuzenleyici = ReturnType<typeof useSatirlar>;
export const sayiOku = (v: string) => Number(v.replace(',', '.')) || 0;
export const formSatiri = (s: { urunId: string; miktar: number; birimFiyat: number; iskontoOrani: number }): FormSatiri => ({
  urunId: s.urunId, miktar: String(s.miktar).replace('.', ','), birimFiyat: String(s.birimFiyat).replace('.', ','),
  iskontoOrani: String(s.iskontoOrani).replace('.', ','), elle: true,
});

/** Formun anlık toplamları (KDV kartın oranından). */
export function formToplamlari(satirlar: FormSatiri[], urunler: Urun[]) {
  return siparisToplamlari(satirlar.filter((s) => s.urunId).map((s) => ({
    miktar: sayiOku(s.miktar), birimFiyat: sayiOku(s.birimFiyat), iskontoOrani: sayiOku(s.iskontoOrani),
    kdvOrani: urunler.find((u) => u.id === s.urunId)?.kdvOrani ?? 20,
  })));
}

export function SatirlarAlani({ d, urunler, cariId, onEk = 'sp' }: { d: SatirDuzenleyici; urunler: Urun[]; cariId: string; onEk?: string }) {
  const { satirlar, setSatirlar, guncelle, fiyatGetir } = d;
  return (
    <div className="siparis-satirlari">
      <div className="ss-baslik" aria-hidden="true"><span>Ürün</span><span>Miktar</span><span>Birim fiyat</span><span>İsk. %</span><span>Tutar</span><span /></div>
      {satirlar.map((s, i) => {
        const u = urunler.find((x) => x.id === s.urunId);
        return (
          <div key={i} className="ss-satir">
            <select aria-label="Ürün" id={`${onEk}-urun-${i}`} required={i === 0} value={s.urunId} onChange={(e) => {
              const y = { ...s, urunId: e.target.value, elle: false, birimFiyat: '', kaynak: undefined };
              guncelle(i, y); fiyatGetir(i, y, cariId);
            }}>
              <option value="">Ürün seçin</option>
              {urunler.map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.ad}</option>)}
            </select>
            <input aria-label="Miktar" id={`${onEk}-miktar-${i}`} inputMode="decimal" value={s.miktar} onChange={(e) => { const y = { ...s, miktar: e.target.value }; guncelle(i, y); fiyatGetir(i, y, cariId); }} />
            <input aria-label="Birim fiyat" id={`${onEk}-fiyat-${i}`} inputMode="decimal" placeholder="0,00" required={!!s.urunId} value={s.birimFiyat} onChange={(e) => guncelle(i, { birimFiyat: e.target.value, elle: true, kaynak: e.target.value ? 'Elle girildi' : undefined })} />
            <input aria-label="İskonto yüzdesi" id={`${onEk}-isk-${i}`} inputMode="decimal" value={s.iskontoOrani} onChange={(e) => guncelle(i, { iskontoOrani: e.target.value })} />
            <span className="ss-tutar">{u ? tl(satirTutari({ miktar: sayiOku(s.miktar), birimFiyat: sayiOku(s.birimFiyat), iskontoOrani: sayiOku(s.iskontoOrani), kdvOrani: 0 })) : ''}{u && <small>{u.birim} · KDV %{u.kdvOrani}</small>}{s.kaynak && <small className="fiyat-kaynak">{s.kaynak}</small>}</span>
            <button type="button" className="sade" aria-label="Satırı sil" disabled={satirlar.length === 1} onClick={() => setSatirlar((x) => x.filter((_, j) => j !== i))}><Ikon ad="kapat" boyut={18} /></button>
          </div>
        );
      })}
      <button type="button" onClick={() => setSatirlar((x) => [...x, bosSatir()])}><Ikon ad="arti" />Satır ekle</button>
    </div>
  );
}

export function Toplamlar({ t }: { t: { araToplam: number; kdvToplam: number; genelToplam: number } }) {
  return (
    <div className="toplamlar">
      <span>Ara toplam <b>{tl(t.araToplam)}</b></span><span>KDV <b>{tl(t.kdvToplam)}</b></span><span className="genel">Genel toplam <b>{tl(t.genelToplam)}</b></span>
    </div>
  );
}

export function YeniSiparis({ tur, acik, kapat, olustu, ilkCariId }: { tur: SiparisTuru; acik: boolean; kapat: () => void; olustu: (s: SiparisDetay) => void; ilkCariId?: string }) {
  const { api, firmaId } = useBaglam();
  const { veri } = useVeri(async () => {
    if (!acik) return undefined;
    const [cariler, depolar, urunler] = await Promise.all([api.cariler(firmaId), api.depolar(firmaId), api.urunler(firmaId)]);
    return { cariler, depolar, urunler };
  }, [acik, firmaId]);
  const [cariId, setCariId] = useState('');
  const [depoId, setDepoId] = useState('');
  const [teslimTarihi, setTeslimTarihi] = useState('');
  const [aciklama, setAciklama] = useState('');
  const d = useSatirlar(tur);

  useEffect(() => { if (acik && ilkCariId) { setCariId(ilkCariId); d.cariDegisti(ilkCariId); } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acik, ilkCariId]);
  const uygunCariler = (veri?.cariler ?? []).filter((c: Cari) => c.aktif && (tur === 'satis' ? c.tur !== 'tedarikci' : c.tur !== 'musteri'));
  const depolar = (veri?.depolar ?? []).filter((x: Depo) => x.aktif);
  const urunler = (veri?.urunler ?? []).filter((u: Urun) => u.aktif);

  return (
    <Pencere genis baslik={`Yeni ${TUR_ADI[tur].toLocaleLowerCase('tr')} siparişi`} acik={acik} kaydetYazi="Taslak olarak kaydet"
      kapat={() => { kapat(); d.sifirla(); setCariId(''); setDepoId(''); setTeslimTarihi(''); setAciklama(''); }}
      onKaydet={async () => {
        const s = await api.siparisEkle(firmaId, {
          tur, cariId, depoId: depoId || depolar[0]?.id, teslimTarihi: teslimTarihi || undefined, aciklama: aciklama || undefined,
          satirlar: d.girdi(),
        });
        olustu(s);
      }}>
      <div className="izgara">
        <label>{tur === 'satis' ? 'Müşteri' : 'Tedarikçi'}
          <select id="sp-cari" required value={cariId} onChange={(e) => { setCariId(e.target.value); d.cariDegisti(e.target.value); }}>
            <option value="">Seçin</option>
            {uygunCariler.map((c) => <option key={c.id} value={c.id}>{c.unvan}</option>)}
          </select>
        </label>
        <label>{tur === 'satis' ? 'Çıkış deposu' : 'Giriş deposu'}
          <select id="sp-depo" value={depoId || depolar[0]?.id || ''} onChange={(e) => setDepoId(e.target.value)}>
            {depolar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
          </select>
        </label>
        <label>Teslim tarihi<input id="sp-teslim" type="date" value={teslimTarihi} onChange={(e) => setTeslimTarihi(e.target.value)} /></label>
      </div>
      <SatirlarAlani d={d} urunler={urunler} cariId={cariId} />
      <label>Açıklama<input id="sp-aciklama" value={aciklama} maxLength={500} onChange={(e) => setAciklama(e.target.value)} /></label>
      <Toplamlar t={formToplamlari(d.satirlar, urunler)} />
    </Pencere>
  );
}

export function SiparisDetaySayfasi({ id }: { id: string }) {
  const { api, firmaId, izin, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const [teslimAcik, setTeslimAcik] = useState(false);
  const [faturaAcik, setFaturaAcik] = useState(false);
  const [planAcik, setPlanAcik] = useState(false);
  const [islemHata, setIslemHata] = useState<string>();
  const { veri, hata } = useVeri(() => api.siparis(firmaId, id), [firmaId, id, yenile]);
  const [teslim, setTeslim] = useState<Record<string, string>>({});
  const [irs, setIrs] = useState({ tarih: bugun(), belgeNo: '', plaka: '', soforAd: '', aciklama: '' });
  const irsAlan = (ad: keyof typeof irs) => ({ id: `irs-${ad}`, value: irs[ad], onChange: (e: { target: { value: string } }) => setIrs((x) => ({ ...x, [ad]: e.target.value })) });

  const islem = async (fn: () => Promise<unknown>) => {
    setIslemHata(undefined);
    try { await fn(); setYenile((x) => x + 1); } catch (e) { setIslemHata(e instanceof Error ? e.message : 'İşlem başarısız.'); }
  };
  const satis = veri?.tur === 'satis';
  const yazabilir = izin('siparis.yaz');
  useKisayollar({ Escape: () => git('siparisler') });

  return (
    <>
      <SayfaSerit ikon={veri && !satis ? 'satinalma' : 'satis'} baslik={veri?.no ?? 'Sipariş'} sayi={veri && `${TUR_ADI[veri.tur]} siparişi`}>
        <button className="sade" onClick={() => git('siparisler')}>← Siparişler</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="siparisdetay.islem" baslik="İşlemler">
            {yazabilir && veri.durum === 'taslak' && <Islem ikon="onay" yazi="Onayla" onClick={() => islem(() => api.siparisOnayla(firmaId, id))} />}
            {yazabilir && satis && (veri.durum === 'onaylandi' || veri.durum === 'kismi') && <Islem ikon="kamyon" yazi="Sevkiyat planla" onClick={() => setPlanAcik(true)} />}
            {yazabilir && izin('stok.yaz') && (veri.durum === 'onaylandi' || veri.durum === 'kismi') && (
              <Islem ikon="irsaliye" yazi={satis ? 'İrsaliye oluştur' : 'Mal kabul irsaliyesi'}
                title={satis ? 'Toplama ve araç adımı olmadan irsaliye keser, stoktan düşer' : 'Gelen malı irsaliyeyle stoğa alır'} onClick={() => {
                  setTeslim(Object.fromEntries(veri.satirlar.map((s) => [s.id, String(s.miktar - s.teslimMiktar)])));
                  setIrs({ tarih: bugun(), belgeNo: '', plaka: '', soforAd: '', aciklama: '' });
                  setTeslimAcik(true);
                }} />
            )}
            {izin('fatura.yaz') && veri.satirlar.some((s) => s.teslimMiktar > (s.faturaMiktar ?? 0)) && <Islem ikon="fatura" yazi="Faturala" onClick={() => setFaturaAcik(true)} />}
            <Islem ikon="yazdir" yazi="Yazdır" kisayol="Ctrl+P" onClick={() => print()} />
            <Islem ikon="kapat" yazi="Listeye dön" kisayol="Esc" onClick={() => git('siparisler')} />
          </IslemGrubu>
          {yazabilir && (veri.durum === 'taslak' || veri.durum === 'onaylandi') && <IslemGrubu anahtar="siparisdetay.silme" baslik="Silme işlemleri">
            <Islem ikon="sil" yazi="Siparişi iptal et" tehlike onClick={async () => { if (await onayla(`${veri.no} iptal edilsin mi?`, { tehlike: true })) islem(() => api.siparisIptal(firmaId, id)); }} />
          </IslemGrubu>}
          <IslemGrubu anahtar="siparisdetay.yardimci" baslik="Yardımcı işlemler">
            <Islem ikon="cariler" yazi="Cari kartı" onClick={() => git(`cari-${veri.cariId}`)} />
            <Islem ikon="rapor" yazi="Cari ekstresi" onClick={() => git(`cariekstre-${veri.cariId}`)} />
            {veri.teklif && <Islem ikon="teklif" yazi={`${veri.teklif.no} teklifi`} onClick={() => git(`teklif-${veri.teklif!.id}`)} />}
          </IslemGrubu>
        </>}>
          <Kunye ogeler={[
            ['Durum', <DurumEtiketi durum={veri.durum} />], ['Tarih', tarih(veri.tarih)], ['Cari', veri.cariUnvan], ['Depo', veri.depoAdi],
            ['Teslim tarihi', veri.teslimTarihi && tarih(veri.teslimTarihi)], ['Teklif', veri.teklif && <a href={`#teklif-${veri.teklif.id}`}>{veri.teklif.no}</a>],
            ['Genel toplam', tl(veri.genelToplam)],
          ]} />
          {islemHata && <div className="hata" role="alert">{islemHata}</div>}
          <AkisCizgisi durum={veri.durum} satis={satis} />
          <section className="panel">
            <div className="scroll"><table className="stack veri-izgara sik">
              <thead><tr><th>Ürün</th><th className="s">Miktar</th><th className="s">Birim fiyat</th><th className="s">İsk.</th><th className="s">KDV</th><th className="s">Tutar</th><th>Teslim</th></tr></thead>
              <tbody>{veri.satirlar.map((s) => (
                <tr key={s.id}>
                  <td data-l="Ürün"><b>{s.urunAdi}</b> <span className="kod">{s.urunKodu}</span></td>
                  <td data-l="Miktar" className="s">{miktar(s.miktar)} {s.birim}</td>
                  <td data-l="Birim fiyat" className="s">{tl(s.birimFiyat)}</td>
                  <td data-l="İsk." className="s">{s.iskontoOrani ? `%${s.iskontoOrani}` : '–'}</td>
                  <td data-l="KDV" className="s">%{s.kdvOrani}</td>
                  <td data-l="Tutar" className="s"><b>{tl(s.tutar)}</b></td>
                  <td data-l="Teslim"><div className="teslim"><div className="cubuk"><i style={{ width: `${(s.teslimMiktar / s.miktar) * 100}%` }} /></div><small>{miktar(s.teslimMiktar)} / {miktar(s.miktar)}</small></div></td>
                </tr>))}</tbody>
            </table></div>
            <div className="toplamlar">
              <span>Ara toplam <b>{tl(veri.araToplam)}</b></span><span>KDV <b>{tl(veri.kdvToplam)}</b></span><span className="genel">Genel toplam <b>{tl(veri.genelToplam)}</b></span>
            </div>
            {veri.aciklama && <p className="not">{veri.aciklama}</p>}
          </section>
          <SiparisIrsaliyeleri sp={veri} />
          {satis && <SiparisSevkiyatlari siparisId={id} yenile={yenile} />}
          <FaturalaPenceresi siparisId={id} tur={veri.tur} acik={faturaAcik} kapat={() => setFaturaAcik(false)} />
          {satis && <SevkiyatPlanPenceresi sp={veri} acik={planAcik} kapat={() => setPlanAcik(false)} />}
          <Pencere genis baslik={satis ? `${veri.no} için sevk irsaliyesi` : `${veri.no} için mal kabul irsaliyesi`} kaydetYazi={satis ? 'İrsaliyeyi kes ve stoktan düş' : 'İrsaliyeyi kaydet ve stoğa ekle'}
            acik={teslimAcik} kapat={() => setTeslimAcik(false)}
            onKaydet={async () => {
              const ir = await api.siparistenIrsaliye(firmaId, id, {
                satirlar: Object.entries(teslim).map(([satirId, m]) => ({ satirId, miktar: Number(m.replace(',', '.')) || 0 })),
                tarih: irs.tarih || undefined, belgeNo: irs.belgeNo.trim() || undefined, aciklama: irs.aciklama.trim() || undefined,
                plaka: satis ? irs.plaka.trim() || undefined : undefined, soforAd: satis ? irs.soforAd.trim() || undefined : undefined,
              });
              setYenile((x) => x + 1);
              git(`irsaliye-${ir.id}`);
            }}>
            <p className="not">{veri.depoAdi} deposu {satis ? 'çıkış' : 'giriş'} olarak işlenir. Kısmi teslim için miktarı azaltın; kalan miktar için sonra yeni irsaliye kesebilirsiniz.</p>
            <div className="izgara">
              <label>İrsaliye tarihi<input type="date" required {...irsAlan('tarih')} /></label>
              {satis ? (
                <>
                  <label>Plaka<input placeholder="34 ABC 123" maxLength={12} {...irsAlan('plaka')} /></label>
                  <label>Şoför<input maxLength={100} {...irsAlan('soforAd')} /></label>
                </>
              ) : <label>Tedarikçinin irsaliye no<input required maxLength={30} {...irsAlan('belgeNo')} /></label>}
            </div>
            <div className="scroll"><table>
              <thead><tr><th>Ürün</th><th className="s">Kalan</th><th>Bu teslimat</th></tr></thead>
              <tbody>{veri.satirlar.filter((s) => s.teslimMiktar < s.miktar).map((s) => (
                <tr key={s.id}>
                  <td>{s.urunAdi}</td><td className="s">{miktar(s.miktar - s.teslimMiktar)} {s.birim}</td>
                  <td><input aria-label={`${s.urunAdi} teslim miktarı`} id={`teslim-${s.id}`} inputMode="decimal" value={teslim[s.id] ?? ''}
                    onChange={(e) => setTeslim((x) => ({ ...x, [s.id]: e.target.value }))} /></td>
                </tr>))}</tbody>
            </table></div>
            <label>Açıklama<input maxLength={500} {...irsAlan('aciklama')} /></label>
          </Pencere>
        </ListeDuzeni>
      )}
    </>
  );
}

function AkisCizgisi({ durum, satis }: { durum: SiparisDurumu; satis: boolean }) {
  if (durum === 'iptal') return <div className="hata">Bu sipariş iptal edildi.</div>;
  const adimlar = ['Taslak', 'Onaylandı', satis ? 'Sevk ediliyor' : 'Teslim alınıyor', 'Tamamlandı'];
  const aktif = { taslak: 0, onaylandi: 1, kismi: 2, tamamlandi: 3 }[durum];
  return (
    <ol className="akis" aria-label="Sipariş durumu">
      {adimlar.map((a, i) => <li key={a} className={i < aktif ? 'gecti' : i === aktif ? 'simdi' : ''}><span>{i < aktif ? <Ikon ad="onay" boyut={16} /> : i + 1}</span>{a}</li>)}
    </ol>
  );
}
