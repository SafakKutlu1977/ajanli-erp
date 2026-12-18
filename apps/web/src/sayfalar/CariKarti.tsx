/**
 * Desen tarzı cari kartı: üstte kimlik alanları, altta sekmeler (Ayarlar, Telefon rehberi, Adres defteri,
 * Banka hesapları, İstihbarat, Risk limiti, E-Devlet, Özel alanlar, Kimlik & Kefil, Açıklama, Notlar, Etiketler).
 * Ana bilgiler cari kolonlarına, geri kalanı `kart` alanına yazılır (şema: @erp/ortak cariKart.ts).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CARI_AYAR_ALANLARI, CARI_UST_ALANLARI, KISI_TURLERI, tcknGecerli, vknGecerli,
  type CariKart, type CariSinifi, type KartAlani,
} from '@erp/ortak';
import type { Cari, CariGirdisi, CariTuru } from '../api/tipler';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import { KartMuhasebeAlanlari } from '../bilesenler/HesapSecici';
import { onayla } from '../bilesenler/Onay';
import { Durum, bugun, hataMesaji, tarih, tl, useVeri } from '../bilesenler/ortak';
import { useBaglam } from '../baglam';
import { CARI_TURLERI } from './Cariler';

type Durumu = Omit<CariGirdisi, 'kart'> & { kart: CariKart };
type Sekme = 'ayarlar' | 'telefon' | 'adres' | 'banka' | 'istihbarat' | 'risk' | 'edevlet' | 'ozel' | 'kimlik' | 'aciklama' | 'notlar' | 'etiketler';

const SABLON = (firmaId: string) => `erp.carisablon.${firmaId}`;
let sonrakiMesaj: string | undefined;

const bosCari = (sablon?: CariKart): Durumu => ({
  kod: '', tur: 'musteri', unvan: '', vergiNo: '', vergiDairesi: '', telefon: '', eposta: '', adres: '', il: '', ilce: '',
  efaturaMukellefi: false, efaturaEtiket: '', eirsaliyeEtiket: '', satisFiyatGrubuId: '', alisFiyatGrubuId: '', muhasebeKodu: '', muhBaglantiId: '',
  kart: { calismaDovizi: 'TL', bakiyeKontrolu: 'serbest', ...(sablon ?? {}) },
});
const caridenDurum = (c: Cari): Durumu => ({
  kod: c.kod, tur: c.tur, unvan: c.unvan, vergiNo: c.vergiNo ?? '', vergiDairesi: c.vergiDairesi ?? '', telefon: c.telefon ?? '', eposta: c.eposta ?? '',
  adres: c.adres ?? '', il: c.il ?? '', ilce: c.ilce ?? '', riskLimiti: c.riskLimiti ?? undefined, efaturaMukellefi: !!c.efaturaMukellefi,
  efaturaEtiket: c.efaturaEtiket ?? '', eirsaliyeEtiket: c.eirsaliyeEtiket ?? '', satisFiyatGrubuId: c.satisFiyatGrubuId ?? '', alisFiyatGrubuId: c.alisFiyatGrubuId ?? '',
  muhasebeKodu: c.muhasebeKodu ?? '', muhBaglantiId: c.muhBaglantiId ?? '', kart: { calismaDovizi: 'TL', bakiyeKontrolu: 'serbest', ...(c.kart ?? {}) },
});
const disari = (g: Durumu, sinif?: CariSinifi): CariGirdisi => {
  const t = (s?: string | null) => (s ?? '').trim() || undefined;
  return {
    kod: g.kod.trim(), tur: g.tur, unvan: g.unvan.trim(), vergiNo: t(g.vergiNo), vergiDairesi: t(g.vergiDairesi), telefon: t(g.telefon), eposta: t(g.eposta),
    adres: t(g.adres), il: t(g.il), ilce: t(g.ilce), riskLimiti: g.riskLimiti ?? undefined, efaturaMukellefi: !!g.efaturaMukellefi,
    efaturaEtiket: g.efaturaMukellefi ? t(g.efaturaEtiket) : undefined, eirsaliyeEtiket: g.efaturaMukellefi ? t(g.eirsaliyeEtiket) : undefined,
    satisFiyatGrubuId: g.tur !== 'tedarikci' ? t(g.satisFiyatGrubuId) ?? null : null, alisFiyatGrubuId: g.tur !== 'musteri' ? t(g.alisFiyatGrubuId) ?? null : null,
    muhasebeKodu: t(g.muhasebeKodu) ?? null, muhBaglantiId: t(g.muhBaglantiId) ?? null, kart: g.kart, ...(sinif ? { sinif } : {}),
  };
};

/** Önekle başlayan en büyük sayısal kodun bir fazlası: "120.34." → "120.34.534", "C-" → "C-0013". */
export function sonrakiCariKodu(onEk: string, kodlar: string[]): string {
  const on = onEk.replace(/[0-9]+$/, '');
  let enBuyuk = 0; let hane = 3;
  for (const k of kodlar) {
    if (!k.startsWith(on)) continue;
    const kuyruk = k.slice(on.length);
    if (!/^[0-9]+$/.test(kuyruk)) continue;
    enBuyuk = Math.max(enBuyuk, Number(kuyruk)); hane = Math.max(hane, kuyruk.length);
  }
  return `${on}${String(enBuyuk + 1).padStart(hane, '0')}`;
}

export function CariKartiSayfasi({ id, sinif }: { id?: string; sinif?: CariSinifi }) {
  const { api, firmaId, git, izin } = useBaglam();
  const yeni = !id;
  const yazabilir = izin('cari.yaz');
  const [g, setG] = useState<Durumu>();
  const [ilk, setIlk] = useState<string>('');
  const [kayit, setKayit] = useState<Cari>();
  const [yukHata, setYukHata] = useState<string>();
  const [hata, setHata] = useState<string>();
  const [bilgi, setBilgi] = useState<string | undefined>(() => { const m = sonrakiMesaj; sonrakiMesaj = undefined; return m; });
  const [mesgul, setMesgul] = useState(false);
  const [sekme, setSekme] = useState<Sekme>('ayarlar');
  const [kimlik, setKimlik] = useState<'vkn' | 'tckn'>('vkn');
  const cariler = useVeri(() => api.cariler(firmaId), [firmaId]);
  const subeler = useVeri(() => api.subeler(firmaId).catch(() => []), [firmaId]);
  const gruplar = useVeri(() => (izin('stok.oku') || izin('cari.oku') ? api.fiyatGruplari(firmaId).catch(() => []) : Promise.resolve([])), [firmaId]);
  const kodRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (yeni) {
      let s: CariKart | undefined;
      try { s = JSON.parse(localStorage.getItem(SABLON(firmaId)) ?? 'null') ?? undefined; } catch { /* yok say */ }
      const d = bosCari(s); setG(d); setIlk(JSON.stringify(d));
      if (s) setBilgi('Kayıtlı şablon yüklendi.');
      setTimeout(() => kodRef.current?.focus(), 50);
      return;
    }
    api.cari(firmaId, id!).then((c) => { setKayit(c); setKimlik(c.vergiNo?.length === 11 ? 'tckn' : 'vkn'); const d = caridenDurum(c); setG(d); setIlk(JSON.stringify(d)); }, (e) => setYukHata(hataMesaji(e)));
  }, [api, firmaId, id, yeni]);

  const degisti = !!g && JSON.stringify(g) !== ilk;
  const set = <K extends keyof Durumu>(k: K, v: Durumu[K]) => setG((x) => x && { ...x, [k]: v });
  const kset = (ad: string, v: unknown) => setG((x) => {
    if (!x) return x;
    const kart = { ...x.kart, [ad]: v } as CariKart;
    if (v === '' || v === undefined || v === false || v === null) delete kart[ad];
    return { ...x, kart };
  });

  const kaydet = async () => {
    if (!g || mesgul || !yazabilir) return;
    setHata(undefined); setBilgi(undefined);
    if (!g.kod.trim() || g.unvan.trim().length < 2) { setHata('Kodu ve adı (en az 2 harf) zorunlu.'); setSekme('ayarlar'); return; }
    setMesgul(true);
    try {
      if (yeni) {
        const c = await api.cariEkle(firmaId, disari(g, sinif));
        sonrakiMesaj = `${c.kod} kaydedildi.`;
        setIlk(JSON.stringify(g));
        git(`carikart-${c.id}`);
      } else {
        const c = await api.cariGuncelle(firmaId, id!, disari(g));
        const d = caridenDurum(c); setKayit((k) => ({ ...c, bakiye: k?.bakiye ?? c.bakiye })); setG(d); setIlk(JSON.stringify(d));
        setBilgi('Kaydedildi.');
      }
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  const vazgec = async () => {
    if (degisti && !(await onayla('Kaydedilmemiş değişiklikler kaybolacak. Çıkılsın mı?'))) return;
    git(yeni ? (sinif === 'aday' ? 'cariler-aday' : sinif === 'perakende' ? 'cariler-perakende' : 'cariler') : `cari-${id}`);
  };
  const kodTamamla = () => {
    if (!g) return;
    const kodlar = (cariler.veri ?? []).filter((c) => c.id !== id).map((c) => c.kod);
    const on = g.kod.trim() || (g.tur === 'tedarikci' ? 'T-' : 'M-');
    set('kod', sonrakiCariKodu(on, kodlar));
    setBilgi('Sıradaki boş kod verildi.');
  };
  const tcKontrol = () => {
    if (!g) return;
    const v = (g.vergiNo ?? '').trim();
    if (!v) { setHata('Önce vergi no ya da TC kimlik no girin.'); return; }
    const ok = v.length === 11 ? tcknGecerli(v) : vknGecerli(v);
    setHata(ok ? undefined : `${v.length === 11 ? 'TC kimlik no' : 'Vergi no'} geçersiz (kontrol hanesi tutmuyor).`);
    setBilgi(ok ? `${v.length === 11 ? 'TC kimlik no' : 'Vergi no'} geçerli.` : undefined);
  };
  const sablonKaydet = () => {
    if (!g) return;
    const { kisaAd: _k, aciklama: _a, bagliCariId: _b, telefonlar: _t, adresler: _ad, bankalar: _bn, kefiller: _kf, notlar: _n, sadakatKartNo: _s, musteriNo: _m,
      kimlikAdSoyad: _ka, kimlikSeriNo: _ks, ...sablon } = g.kart;
    try { localStorage.setItem(SABLON(firmaId), JSON.stringify(sablon)); setBilgi('Ayarlar şablon olarak kaydedildi; yeni cari kartları bu ayarlarla açılır.'); } catch { setHata('Şablon kaydedilemedi.'); }
  };
  const sablonSil = () => { try { localStorage.removeItem(SABLON(firmaId)); } catch { /* yok say */ } setBilgi('Şablon silindi.'); };

  const SEKME_SIRASI: Sekme[] = ['ayarlar', 'telefon', 'adres', 'banka', 'istihbarat', 'risk', 'edevlet', 'ozel', 'kimlik', 'aciklama', 'notlar', 'etiketler'];
  const kisayol = useRef({ kaydet, vazgec, kodTamamla });
  kisayol.current = { kaydet, vazgec, kodTamamla };
  useEffect(() => {
    const dinle = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'F2' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) { e.preventDefault(); kisayol.current.kaydet(); }
      else if (e.key === 'Escape') { e.preventDefault(); kisayol.current.vazgec(); }
      else if (e.ctrlKey && e.key.toLowerCase() === 't') { e.preventDefault(); kisayol.current.kodTamamla(); }
      else if (e.altKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); setSekme(SEKME_SIRASI[Number(e.key) - 1]); }
    };
    addEventListener('keydown', dinle);
    return () => removeEventListener('keydown', dinle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Metin alanları için daha önce girilmiş değerlerden öneri listesi.
  const oneriler = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const c of cariler.veri ?? []) for (const [k, v] of Object.entries(c.kart ?? {})) if (typeof v === 'string' && v.length < 60) {
      if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(v);
    }
    return m;
  }, [cariler.veri]);

  if (yukHata) return <><button className="sade geri" onClick={() => git('cariler')}>← Cariler</button><Durum hata={yukHata} yukleniyor={false} /></>;
  if (!g) return <Durum yukleniyor />;
  const k = g.kart;
  const kilitli = !yazabilir;
  const say = (n?: unknown[] | Record<string, unknown>) => (Array.isArray(n) ? n.length : n ? Object.keys(n).length : 0);
  const SEKMELER: { ad: Sekme; baslik: string; ikon: IkonAdi; sayi?: number }[] = [
    { ad: 'ayarlar', baslik: 'Ayarlar', ikon: 'ayarlar' },
    { ad: 'telefon', baslik: 'Telefon rehberi', ikon: 'cariler', sayi: say(k.telefonlar) },
    { ad: 'adres', baslik: 'Adres defteri', ikon: 'konum', sayi: say(k.adresler) },
    { ad: 'banka', baslik: 'Banka hesapları', ikon: 'banka', sayi: say(k.bankalar) },
    { ad: 'istihbarat', baslik: 'İstihbarat bilgileri', ikon: 'ara' },
    { ad: 'risk', baslik: 'Risk limiti', ikon: 'uyari' },
    { ad: 'edevlet', baslik: 'E-Devlet', ikon: 'eposta' },
    { ad: 'ozel', baslik: 'Özel alanlar', ikon: 'etiket', sayi: say(k.ozelAlanlar) },
    { ad: 'kimlik', baslik: 'Kimlik & kefil', ikon: 'cariler', sayi: say(k.kefiller) },
    { ad: 'aciklama', baslik: 'Açıklama', ikon: 'not' },
    { ad: 'notlar', baslik: 'Notlar', ikon: 'not', sayi: say(k.notlar) },
    { ad: 'etiketler', baslik: 'Etiketler', ikon: 'etiket', sayi: say(k.etiketler) },
  ];
  const alan = (a: KartAlani) => <KartAlaniKutusu key={a.ad} a={a} deger={k[a.ad]} degistir={(v) => kset(a.ad, v)} kilitli={kilitli} oneriler={oneriler.get(a.ad)} />;
  const ust = (ad: string) => CARI_UST_ALANLARI.find((x) => x.ad === ad)!;
  const sutun = (n: 1 | 2 | 3) => CARI_AYAR_ALANLARI.filter((a) => a.sutun === n);
  const vergi = (g.vergiNo ?? '').trim();
  const bagli = (cariler.veri ?? []).find((c) => c.id === k.bagliCariId);
  const harf = (k.kisaAd as string | undefined) || g.unvan;

  return (
    <>
      <button className="sade geri" onClick={vazgec}>← {yeni ? 'Cariler' : 'Cari detayı'}</button>
      <div className="kart-duzen cari-karti">
        <aside className="islemler" aria-label="İşlemler">
          <div className="islem-baslik">İşlemler</div>
          {yazabilir && <button className="ana" id="ck-kaydet" onClick={kaydet} disabled={mesgul}><Ikon ad="kaydet" /><span>{mesgul ? 'Kaydediliyor…' : 'Kaydet'}</span><kbd>F2</kbd></button>}
          <button onClick={vazgec}><Ikon ad="kapat" /><span>Vazgeç</span><kbd>Esc</kbd></button>
          {!yeni && kayit && <button onClick={() => git(`cari-${id}`)}><Ikon ad="cariler" /><span>Cari detayı</span></button>}
          <div className="islem-baslik ikinci">Yardımcı işlemler</div>
          <button onClick={tcKontrol}><Ikon ad="onay" /><span>TC kimlik / VKN kontrol</span></button>
          {yazabilir && <button onClick={kodTamamla}><Ikon ad="ayarlar" /><span>Otom. kod tamamla</span><kbd>Ctrl+T</kbd></button>}
          {!yeni && <button onClick={() => git(`cariekstre-${id}`)}><Ikon ad="rapor" /><span>Cari ekstresi</span></button>}
          {yazabilir && <button onClick={sablonKaydet}><Ikon ad="kopyala" /><span>Şablon olarak kaydet</span></button>}
          {yazabilir && <button onClick={sablonSil}><Ikon ad="sil" /><span>Şablonu sil</span></button>}
          <p className="ipucu kisayollar">Alt + 1…9 ile sekmeler arasında geçebilirsiniz.</p>
        </aside>

        <div className="kart-govde">
          <section className="panel kart-ust">
            <div className="kart-kimlik">
              <span className="cari-logo" aria-hidden>{harf.trim().slice(0, 2).toLocaleUpperCase('tr') || <Ikon ad="cariler" boyut={26} />}</span>
              <div>
                <h1>{yeni ? (sinif === 'aday' ? 'Yeni cari adayı' : sinif === 'perakende' ? 'Yeni perakende cari' : 'Yeni cari kartı') : g.unvan || kayit?.unvan}</h1>
                <div className="kart-rozetler">
                  <span className="etiket">{CARI_TURLERI[g.tur]}</span>
                  {g.efaturaMukellefi ? <span className="etiket v">e-Fatura mükellefi</span> : <span className="etiket">e-Arşiv</span>}
                  {kayit && <span className={`etiket durum ${kayit.bakiye > 0 ? 'sari' : 'yesil'}`}>Bakiye: {tl(Math.abs(kayit.bakiye))} {kayit.bakiye > 0 ? '(B)' : kayit.bakiye < 0 ? '(A)' : ''}</span>}
                  {kayit && !kayit.aktif && <span className="etiket durum soluk">Pasif</span>}
                  {k.satisDurumuPasif === true && <span className="etiket durum soluk">Satış pasif</span>}
                  {(k.etiketler ?? []).map((e) => <span key={e} className="etiket">#{e}</span>)}
                  {degisti && <span className="etiket durum sari">Kaydedilmedi</span>}
                </div>
              </div>
            </div>
            {bilgi && <div className="basari" role="status"><Ikon ad="onay" />{bilgi}</div>}
            {hata && <div className="hata" role="alert">{hata}</div>}
            <div className="kart-alanlar">
              <label className="zorunlu">Kodu
                <span className="yan-yana">
                  <input id="ck-kod" ref={kodRef} required maxLength={30} disabled={kilitli} value={g.kod} onChange={(e) => set('kod', e.target.value)} />
                  {!kilitli && <button type="button" title="Sıradaki kodu ver (Ctrl+T)" aria-label="Kod tamamla" onClick={kodTamamla}><Ikon ad="ayarlar" /></button>}
                </span>
              </label>
              <label className="zorunlu genis2">Adı<input id="ck-unvan" required maxLength={250} disabled={kilitli} value={g.unvan} onChange={(e) => set('unvan', e.target.value)} /></label>
              {alan(ust('kisaAd'))}
              <label>İşyeri
                <select id="ck-isyeriId" disabled={kilitli} value={(k.isyeriId as string) ?? ''} onChange={(e) => kset('isyeriId', e.target.value)}>
                  <option value="">Merkez</option>
                  {(subeler.veri ?? []).map((s) => <option key={s.id} value={s.id}>{s.kod} · {s.ad}</option>)}
                </select>
              </label>
              <label>Türü
                <select id="ck-kisiTuru" disabled={kilitli} value={(k.kisiTuru as string) ?? ''} onChange={(e) => kset('kisiTuru', e.target.value)}>
                  {KISI_TURLERI.map(([v, a]) => <option key={v} value={v}>{a}</option>)}
                </select>
              </label>
              <label className="zorunlu">Cari tipi
                <select id="ck-tur" disabled={kilitli} value={g.tur} onChange={(e) => set('tur', e.target.value as CariTuru)}>
                  {Object.entries(CARI_TURLERI).map(([v, a]) => <option key={v} value={v}>{a}</option>)}
                </select>
              </label>
              <label className="zorunlu">Vergilendirme tipi
                <select id="ck-vergilendirme" disabled={kilitli} value={g.efaturaMukellefi ? 'e' : 'h'} onChange={(e) => set('efaturaMukellefi', e.target.value === 'e')}>
                  <option value="h">Mükellef değil (e-Arşiv)</option><option value="e">e-Fatura mükellefi</option>
                </select>
              </label>
              <label className="genis2">Açıklama<input id="ck-aciklama" maxLength={250} disabled={kilitli} value={(k.aciklama as string) ?? ''} onChange={(e) => kset('aciklama', e.target.value)} /></label>
            </div>
          </section>

          <div className="kart-sekmeler" role="tablist" aria-label="Cari kartı sekmeleri">
            {SEKMELER.map((s, i) => (
              <button key={s.ad} id={`ck-sekme-${s.ad}`} role="tab" aria-selected={sekme === s.ad} className={sekme === s.ad ? 'secili' : ''} onClick={() => setSekme(s.ad)} title={i < 9 ? `Alt + ${i + 1}` : undefined}>
                <Ikon ad={s.ikon} boyut={18} />{s.baslik}{!!s.sayi && <span className="sayac">{s.sayi}</span>}
              </button>
            ))}
          </div>

          <section className="panel kart-icerik" role="tabpanel">
            {sekme === 'ayarlar' && (
              <div className="cari-ayar">
                <div className="cari-sutun">
                  <label className={kimlik === 'tckn' && vergi ? 'soluk-alan' : ''}>Vergi dairesi<input id="ck-vergiDairesi" maxLength={100} disabled={kilitli} value={g.vergiDairesi ?? ''} onChange={(e) => set('vergiDairesi', e.target.value)} /></label>
                  <label className={kimlik === 'tckn' && vergi ? 'soluk-alan' : ''}>Vergi no
                    <input id="ck-vergiNo" inputMode="numeric" maxLength={10} disabled={kilitli || (kimlik === 'tckn' && !!vergi)} value={kimlik === 'vkn' ? vergi : ''}
                      onChange={(e) => { setKimlik('vkn'); set('vergiNo', e.target.value.replace(/\D/g, '')); }} />
                  </label>
                  <label className={kimlik === 'vkn' && vergi ? 'soluk-alan' : 'vurgulu'}>TC kimlik no
                    <input id="ck-tckn" inputMode="numeric" maxLength={11} disabled={kilitli || (kimlik === 'vkn' && !!vergi)} value={kimlik === 'tckn' ? vergi : ''}
                      onChange={(e) => { setKimlik('tckn'); set('vergiNo', e.target.value.replace(/\D/g, '')); }} />
                  </label>
                  {vergi && (kimlik === 'vkn' ? (vergi.length !== 10 || !vknGecerli(vergi)) : (vergi.length !== 11 || !tcknGecerli(vergi))) && <small className="uyari-yazi">{kimlik === 'vkn' ? (vergi.length !== 10 ? 'Vergi no 10 hane olmalı.' : 'Vergi no kontrol hanesi tutmuyor.') : (vergi.length !== 11 ? 'TC kimlik no 11 hane olmalı.' : 'TC kimlik no kontrol hanesi tutmuyor.')}</small>}
                  {izin('muhasebe.oku') && <KartMuhasebeAlanlari tur="cari" onEk="ck" kod={g.muhasebeKodu ?? ''} baglantiId={g.muhBaglantiId ?? ''} disabled={kilitli}
                    degistir={(x) => { if (x.kod !== undefined) set('muhasebeKodu', x.kod); if (x.baglantiId !== undefined) set('muhBaglantiId', x.baglantiId); }} />}
                  {sutun(1).map(alan)}
                </div>
                <div className="cari-sutun">{sutun(2).map(alan)}</div>
                <div className="cari-sutun">
                  {sutun(3).slice(0, 4).map(alan)}
                  <fieldset className="grup kucuk">
                    <legend>Bağlı olduğu</legend>
                    <label>Cari
                      <select id="ck-bagliCariId" disabled={kilitli} value={(k.bagliCariId as string) ?? ''} onChange={(e) => kset('bagliCariId', e.target.value)}>
                        <option value="">Yok</option>
                        {(cariler.veri ?? []).filter((c) => c.id !== id).map((c) => <option key={c.id} value={c.id}>{c.kod} · {c.unvan}</option>)}
                      </select>
                    </label>
                    {bagli && <small>{bagli.unvan} · bakiye {tl(bagli.bakiye)}</small>}
                  </fieldset>
                  {sutun(3).slice(4, 7).map(alan)}
                  {g.tur !== 'tedarikci' && <label>Fiyat grubu
                    <select id="ck-satisFiyatGrubuId" disabled={kilitli} value={g.satisFiyatGrubuId ?? ''} onChange={(e) => set('satisFiyatGrubuId', e.target.value)}>
                      <option value="">Genel fiyat</option>
                      {(gruplar.veri ?? []).filter((x) => x.tur === 'satis' && (x.aktif || x.id === g.satisFiyatGrubuId)).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
                    </select>
                  </label>}
                  {g.tur !== 'musteri' && <label>Alış fiyat grubu
                    <select id="ck-alisFiyatGrubuId" disabled={kilitli} value={g.alisFiyatGrubuId ?? ''} onChange={(e) => set('alisFiyatGrubuId', e.target.value)}>
                      <option value="">Genel fiyat</option>
                      {(gruplar.veri ?? []).filter((x) => x.tur === 'alis' && (x.aktif || x.id === g.alisFiyatGrubuId)).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
                    </select>
                  </label>}
                  {sutun(3).slice(7).map(alan)}
                </div>
              </div>
            )}

            {sekme === 'telefon' && <>
              <div className="cari-ayar iki">
                <label>Ana telefon<input id="ck-telefon" type="tel" maxLength={30} disabled={kilitli} value={g.telefon ?? ''} onChange={(e) => set('telefon', e.target.value)} /></label>
                <label>Ana e-posta<input id="ck-eposta" type="email" disabled={kilitli} value={g.eposta ?? ''} onChange={(e) => set('eposta', e.target.value)} /></label>
              </div>
              <ListeEditoru kimlik="telefon" kilitli={kilitli} satirlar={k.telefonlar ?? []} degistir={(l) => kset('telefonlar', l.length ? l : undefined)}
                bos={{ ad: '' }} sutunlar={[{ ad: 'ad', baslik: 'Ad soyad' }, { ad: 'gorev', baslik: 'Görevi' }, { ad: 'telefon', baslik: 'Telefon', tip: 'tel' }, { ad: 'eposta', baslik: 'E-posta', tip: 'email' }]}
                bosMetin="Yetkili kişi eklenmemiş." />
            </>}

            {sekme === 'adres' && <>
              <div className="cari-ayar iki">
                <label className="tam">Fatura adresi<input id="ck-adres" maxLength={500} disabled={kilitli} value={g.adres ?? ''} onChange={(e) => set('adres', e.target.value)} /></label>
                <label>İl<input id="ck-il" maxLength={50} disabled={kilitli} value={g.il ?? ''} onChange={(e) => set('il', e.target.value)} /></label>
                <label>İlçe<input id="ck-ilce" maxLength={50} disabled={kilitli} value={g.ilce ?? ''} onChange={(e) => set('ilce', e.target.value)} /></label>
              </div>
              <ListeEditoru kimlik="adres" kilitli={kilitli} satirlar={k.adresler ?? []} degistir={(l) => kset('adresler', l.length ? l : undefined)}
                bos={{ baslik: '', adres: '' }} sutunlar={[{ ad: 'baslik', baslik: 'Başlık' }, { ad: 'adres', baslik: 'Adres', genis: true }, { ad: 'il', baslik: 'İl' }, { ad: 'ilce', baslik: 'İlçe' },
                  { ad: 'postaKodu', baslik: 'Posta kodu' }, { ad: 'sevk', baslik: 'Sevk', tip: 'kutu' }, { ad: 'fatura', baslik: 'Fatura', tip: 'kutu' }]}
                bosMetin="Şube, depo ya da sevk adresi eklenmemiş." />
            </>}

            {sekme === 'banka' && <ListeEditoru kimlik="banka" kilitli={kilitli} satirlar={k.bankalar ?? []} degistir={(l) => kset('bankalar', l.length ? l : undefined)}
              bos={{ banka: '', doviz: 'TL' }} sutunlar={[{ ad: 'banka', baslik: 'Banka' }, { ad: 'sube', baslik: 'Şube' }, { ad: 'hesapNo', baslik: 'Hesap no' }, { ad: 'iban', baslik: 'IBAN', genis: true }, { ad: 'doviz', baslik: 'Döviz' }]}
              bosMetin="Carinin banka hesabı eklenmemiş. Ödeme talimatlarında IBAN buradan alınır." />}

            {sekme === 'istihbarat' && <div className="cari-ayar">
              <div className="cari-sutun">{['istihbaratTarihi', 'istihbaratKaynagi', 'istihbaratPuani'].map((a) => alan(ust(a)))}</div>
              <div className="cari-sutun">{['kurulusYili', 'calisanSayisi', 'yillikCiro'].map((a) => alan(ust(a)))}</div>
              <div className="cari-sutun"><label>İstihbarat notu<textarea id="ck-istihbaratNotu" rows={6} disabled={kilitli} value={(k.istihbaratNotu as string) ?? ''} onChange={(e) => kset('istihbaratNotu', e.target.value)} /></label></div>
            </div>}

            {sekme === 'risk' && <div className="cari-ayar">
              <div className="cari-sutun">
                <label>Risk limiti (TL)<input id="ck-riskLimiti" type="number" min="0" step="0.01" disabled={kilitli} value={g.riskLimiti ?? ''} onChange={(e) => set('riskLimiti', e.target.value === '' ? undefined : Number(e.target.value))} /></label>
                {alan(CARI_AYAR_ALANLARI.find((a) => a.ad === 'bakiyeKontrolu')!)}
                {kayit && <p className="ipucu">Güncel bakiye: <b>{tl(kayit.bakiye)}</b>{g.riskLimiti ? <> · kullanılabilir: <b>{tl(Math.max(0, g.riskLimiti - kayit.bakiye))}</b></> : null}</p>}
              </div>
              <div className="cari-sutun">{['teminatTutari', 'teminatTuru', 'teminatBitis'].map((a) => alan(ust(a)))}</div>
              <div className="cari-sutun">{alan(ust('riskAciklama'))}</div>
            </div>}

            {sekme === 'edevlet' && <div className="cari-ayar">
              <div className="cari-sutun">
                <label>e-Fatura posta kutusu<input id="ck-efaturaEtiket" disabled={kilitli || !g.efaturaMukellefi} placeholder="urn:mail:defaultpk@firma.com.tr" value={g.efaturaEtiket ?? ''} onChange={(e) => set('efaturaEtiket', e.target.value)} /></label>
                <label>e-İrsaliye posta kutusu<input id="ck-eirsaliyeEtiket" disabled={kilitli || !g.efaturaMukellefi} placeholder="urn:mail:irsaliyepk@firma.com.tr" value={g.eirsaliyeEtiket ?? ''} onChange={(e) => set('eirsaliyeEtiket', e.target.value)} /></label>
                {!g.efaturaMukellefi && <small className="ipucu">Mükellef olmayan cariye e-Arşiv fatura kesilir. Vergilendirme tipini değiştirerek etiket girebilirsiniz.</small>}
              </div>
              <div className="cari-sutun">{['kepAdresi', 'mersisNo'].map((a) => alan(ust(a)))}</div>
              <div className="cari-sutun">{['ticaretSicilNo', 'webAdresi'].map((a) => alan(ust(a)))}</div>
            </div>}

            {sekme === 'ozel' && <OzelAlanlar deger={k.ozelAlanlar ?? {}} kilitli={kilitli} degistir={(o) => kset('ozelAlanlar', Object.keys(o).length ? o : undefined)} />}

            {sekme === 'kimlik' && <>
              <div className="cari-ayar">
                <div className="cari-sutun">{['kimlikAdSoyad', 'kimlikBabaAdi'].map((a) => alan(ust(a)))}</div>
                <div className="cari-sutun">{['kimlikDogumYeri', 'kimlikDogumTarihi'].map((a) => alan(ust(a)))}</div>
                <div className="cari-sutun">{alan(ust('kimlikSeriNo'))}</div>
              </div>
              <h3 className="alt-baslik">Kefiller</h3>
              <ListeEditoru kimlik="kefil" kilitli={kilitli} satirlar={k.kefiller ?? []} degistir={(l) => kset('kefiller', l.length ? l : undefined)}
                bos={{ adSoyad: '' }} sutunlar={[{ ad: 'adSoyad', baslik: 'Ad soyad' }, { ad: 'tckn', baslik: 'TC kimlik no' }, { ad: 'telefon', baslik: 'Telefon', tip: 'tel' }, { ad: 'adres', baslik: 'Adres', genis: true }, { ad: 'tutar', baslik: 'Kefalet tutarı', tip: 'sayi' }]}
                bosMetin="Kefil eklenmemiş." />
            </>}

            {sekme === 'aciklama' && <label>Açıklama<textarea id="ck-uzunAciklama" rows={10} maxLength={4000} disabled={kilitli} value={(k.uzunAciklama as string) ?? ''} onChange={(e) => kset('uzunAciklama', e.target.value)} /></label>}

            {sekme === 'notlar' && <Notlar notlar={k.notlar ?? []} kilitli={kilitli} degistir={(l) => kset('notlar', l.length ? l : undefined)} />}

            {sekme === 'etiketler' && <Etiketler etiketler={k.etiketler ?? []} kilitli={kilitli} degistir={(l) => kset('etiketler', l.length ? l : undefined)}
              oneriler={[...new Set((cariler.veri ?? []).flatMap((c) => c.kart?.etiketler ?? []))]} />}
          </section>
        </div>
      </div>
    </>
  );
}

function KartAlaniKutusu({ a, deger, degistir, kilitli, oneriler }: { a: KartAlani; deger: unknown; degistir: (v: unknown) => void; kilitli: boolean; oneriler?: Set<string> }) {
  const id = `ck-${a.ad}`;
  if (a.tip === 'kutu') {
    return <label className="kutu" title={a.ipucu}><input id={id} type="checkbox" disabled={kilitli} checked={deger === true} onChange={(e) => degistir(e.target.checked)} />{a.baslik}</label>;
  }
  let girdi: ReactNode;
  if (a.tip === 'secim') {
    girdi = <select id={id} disabled={kilitli} value={(deger as string) ?? ''} onChange={(e) => degistir(e.target.value)}>
      {a.secenekler!.map(([v, ad]) => <option key={v} value={v}>{ad}</option>)}
    </select>;
  } else if (a.tip === 'sayi') {
    girdi = <input id={id} type="number" step="any" min={a.enAz} max={a.enCok} disabled={kilitli} value={deger == null ? '' : String(deger)} className="s"
      onChange={(e) => degistir(e.target.value === '' ? undefined : Number(e.target.value))} />;
  } else {
    const liste = oneriler && oneriler.size > 0 && a.tip === 'metin' ? `dl-${a.ad}` : undefined;
    girdi = <>
      <input id={id} type={a.tip === 'tarih' ? 'date' : a.tip === 'eposta' ? 'email' : 'text'} list={liste} maxLength={a.azami ?? 250} disabled={kilitli}
        value={(deger as string) ?? ''} onChange={(e) => degistir(e.target.value)} />
      {liste && <datalist id={liste}>{[...oneriler!].map((o) => <option key={o} value={o} />)}</datalist>}
    </>;
  }
  return <label title={a.ipucu}>{a.baslik}{girdi}{a.ipucu && a.ad === 'hesapKesimGunu' && <small className="ipucu">{a.ipucu}</small>}</label>;
}

interface Sutun { ad: string; baslik: string; tip?: 'tel' | 'email' | 'kutu' | 'sayi'; genis?: boolean }
function ListeEditoru<T extends object>({ kimlik, satirlar, degistir, sutunlar, bos, bosMetin, kilitli }: {
  kimlik: string; satirlar: T[]; degistir: (l: T[]) => void; sutunlar: Sutun[]; bos: T; bosMetin: string; kilitli: boolean;
}) {
  const r = satirlar as unknown as Record<string, unknown>[];
  const deg = (i: number, ad: string, v: unknown) => degistir(r.map((s, j) => (j === i ? { ...s, [ad]: v === '' ? undefined : v } : s)) as unknown as T[]);
  return (
    <div className="liste-editoru">
      <div className="scroll"><table className="veri-izgara sik" id={`ck-liste-${kimlik}`}>
        <thead><tr><th className="no">#</th>{sutunlar.map((s) => <th key={s.ad}>{s.baslik}</th>)}<th /></tr></thead>
        <tbody>
          {r.map((s, i) => (
            <tr key={i}>
              <td className="no">{i + 1}</td>
              {sutunlar.map((c) => (
                <td key={c.ad} className={c.genis ? 'genis' : c.tip === 'kutu' ? 'orta' : ''}>
                  {c.tip === 'kutu'
                    ? <input type="checkbox" aria-label={c.baslik} disabled={kilitli} checked={s[c.ad] === true} onChange={(e) => deg(i, c.ad, e.target.checked || undefined)} />
                    : <input aria-label={c.baslik} type={c.tip === 'sayi' ? 'number' : c.tip ?? 'text'} disabled={kilitli} value={s[c.ad] == null ? '' : String(s[c.ad])}
                      onChange={(e) => deg(i, c.ad, c.tip === 'sayi' && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />}
                </td>
              ))}
              <td>{!kilitli && <button type="button" className="sade" aria-label="Satırı sil" onClick={() => degistir(r.filter((_, j) => j !== i) as unknown as T[])}><Ikon ad="sil" boyut={16} /></button>}</td>
            </tr>
          ))}
          {r.length === 0 && <tr><td colSpan={sutunlar.length + 2} className="bos">{bosMetin}</td></tr>}
        </tbody>
      </table></div>
      {!kilitli && <button type="button" className="sade" id={`ck-ekle-${kimlik}`} onClick={() => degistir([...satirlar, { ...bos }])}><Ikon ad="arti" boyut={16} />Satır ekle</button>}
      <p className="ipucu">Boş bırakılan zorunlu sütunlu satırlar (ilk sütun) kaydedilmez.</p>
    </div>
  );
}

export function OzelAlanlar({ deger, degistir, kilitli }: { deger: Record<string, string>; degistir: (o: Record<string, string>) => void; kilitli: boolean }) {
  const [l, setL] = useState(() => Object.entries(deger).map(([ad, v]) => ({ ad, v })));
  const yaz = (y: { ad: string; v: string }[]) => { setL(y); degistir(Object.fromEntries(y.filter((x) => x.ad.trim() && x.v.trim()).map((x) => [x.ad.trim(), x.v]))); };
  return (
    <div className="liste-editoru">
      <table className="veri-izgara sik" id="ck-liste-ozel">
        <thead><tr><th>Alan adı</th><th>Değer</th><th /></tr></thead>
        <tbody>
          {l.map((x, i) => <tr key={i}>
            <td><input aria-label="Alan adı" disabled={kilitli} value={x.ad} onChange={(e) => yaz(l.map((y, j) => (j === i ? { ...y, ad: e.target.value } : y)))} /></td>
            <td className="genis"><input aria-label="Değer" disabled={kilitli} value={x.v} onChange={(e) => yaz(l.map((y, j) => (j === i ? { ...y, v: e.target.value } : y)))} /></td>
            <td>{!kilitli && <button type="button" className="sade" aria-label="Sil" onClick={() => yaz(l.filter((_, j) => j !== i))}><Ikon ad="sil" boyut={16} /></button>}</td>
          </tr>)}
          {l.length === 0 && <tr><td colSpan={3} className="bos">Özel alan yok. Sözleşme no, temsilci gibi firmanıza özel bilgileri ekleyin.</td></tr>}
        </tbody>
      </table>
      {!kilitli && <button type="button" className="sade" onClick={() => setL([...l, { ad: '', v: '' }])}><Ikon ad="arti" boyut={16} />Alan ekle</button>}
    </div>
  );
}

function Notlar({ notlar, degistir, kilitli }: { notlar: { tarih: string; metin: string; yazan?: string }[]; degistir: (l: { tarih: string; metin: string; yazan?: string }[]) => void; kilitli: boolean }) {
  const { ben } = useBaglam();
  const [m, setM] = useState('');
  return (
    <div className="cari-notlar">
      {!kilitli && <form className="yan-yana" onSubmit={(e) => { e.preventDefault(); if (!m.trim()) return; degistir([{ tarih: bugun(), metin: m.trim(), yazan: ben.adSoyad }, ...notlar]); setM(''); }}>
        <input id="ck-not" placeholder="Not yazın (görüşme, söz, şikâyet…)" value={m} onChange={(e) => setM(e.target.value)} />
        <button type="submit" className="ana">Ekle</button>
      </form>}
      {notlar.length === 0 ? <p className="bos">Not yok.</p> : <ul className="not-listesi">{notlar.map((n, i) => (
        <li key={i}><div><b>{tarih(n.tarih)}</b>{n.yazan && <span className="soluk"> · {n.yazan}</span>}</div><p>{n.metin}</p>
          {!kilitli && <button type="button" className="sade" aria-label="Notu sil" onClick={() => degistir(notlar.filter((_, j) => j !== i))}><Ikon ad="sil" boyut={14} /></button>}</li>
      ))}</ul>}
      <p className="ipucu">Notlar kart kaydedilince saklanır.</p>
    </div>
  );
}

function Etiketler({ etiketler, degistir, kilitli, oneriler }: { etiketler: string[]; degistir: (l: string[]) => void; kilitli: boolean; oneriler: string[] }) {
  const [m, setM] = useState('');
  const ekle = (e: string) => { const t = e.trim().replace(/^#/, ''); if (t && !etiketler.includes(t)) degistir([...etiketler, t]); setM(''); };
  return (
    <div className="cari-etiketler">
      <div className="kart-rozetler">
        {etiketler.map((e) => <span key={e} className="etiket">#{e}{!kilitli && <button type="button" className="sade" aria-label={`${e} etiketini kaldır`} onClick={() => degistir(etiketler.filter((x) => x !== e))}>×</button>}</span>)}
        {etiketler.length === 0 && <span className="soluk">Etiket yok.</span>}
      </div>
      {!kilitli && <form className="yan-yana" onSubmit={(e) => { e.preventDefault(); ekle(m); }}>
        <input id="ck-etiket" list="dl-etiket" placeholder="vip, toptan, kampanya…" value={m} onChange={(e) => setM(e.target.value)} />
        <datalist id="dl-etiket">{oneriler.filter((o) => !etiketler.includes(o)).map((o) => <option key={o} value={o} />)}</datalist>
        <button type="submit">Ekle</button>
      </form>}
    </div>
  );
}
