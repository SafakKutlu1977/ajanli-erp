/**
 * Depo yönetimi (WMS): pano, lokasyonlar, lokasyon stokları, mal kabul, görevler ve el terminali
 * (barkodla yerleştirme / toplama / sayım), dalga toplama, sayım, yerleşmemiş stok, ikmal, hareketler.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { LOKASYON_TIPLERI, WMS_GOREV_DURUMLARI, WMS_GOREV_TURLERI, WMS_HAREKET_TURLERI, type LokasyonTipi, type WmsGorevDurumu, type WmsGorevTuru } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, hataMesaji, miktar, tarih, useVeri } from '../bilesenler/ortak';
import { Islem, IslemGrubu, ListeDuzeni, SayfaSerit, useKisayollar } from '../bilesenler/ListeDuzeni';
import { Ikon } from '../bilesenler/Ikon';
import { metinIste, onayla } from '../bilesenler/Onay';
import { olayYay } from '../bilesenler/olaylar';
import type { Depo, Urun } from '../api/tipler';
import type { BarkodSonucu, Lokasyon, LokasyonStogu, MalKabulIrsaliyesi, WmsGorevDetay, WmsGorevSatiri, WmsKalem } from '../api/lojistikTipler';

const sayiOku = (s: string) => Number(String(s).replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
const sayiYaz = (n: number) => String(n).replace('.', ',');
const zaman = (s: string | null) => s ? new Date(s).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const GOREV_DURUM_SINIF: Record<WmsGorevDurumu, string> = { acik: '', devam: 'mavi', tamamlandi: 'yesil', iptal: 'soluk' };
export const GorevDurumu = ({ d }: { d: WmsGorevDurumu }) => <span className={`etiket durum ${GOREV_DURUM_SINIF[d]}`}>{WMS_GOREV_DURUMLARI[d]}</span>;
const TIP_SINIF: Partial<Record<LokasyonTipi, string>> = { kabul: 'mavi', sevk: 'sari', karantina: 'v', iade: 'sari' };
const TipEtiketi = ({ t }: { t: LokasyonTipi }) => <span className={`etiket durum ${TIP_SINIF[t] ?? ''}`}>{LOKASYON_TIPLERI[t]}</span>;
const SktEtiketi = ({ skt }: { skt: string | null }) => {
  if (!skt) return null;
  const gun = Math.round((Date.parse(skt) - Date.parse(bugun())) / 86_400_000);
  return <span className={`etiket durum ${gun < 0 ? 'v' : gun <= 30 ? 'sari' : ''}`} title={gun < 0 ? 'Süresi geçmiş' : `${gun} gün kaldı`}>SKT {tarih(skt)}</span>;
};
const Takip = ({ lot, skt, seri }: { lot: string | null; skt: string | null; seri: string | null }) => (
  <>{lot && <span className="etiket">Lot {lot}</span>} {seri && <span className="etiket">Seri {seri}</span>} <SktEtiketi skt={skt} /></>
);

// ------------------------------------------------------------------ Depo seçimi

const DEPO_ANAHTARI = 'erp.wms.depo';
function useDepo(): { depoId: string | undefined; setDepoId: (v: string) => void; depolar: Depo[] | undefined } {
  const { api, firmaId } = useBaglam();
  const { veri } = useVeri(() => api.depolar(firmaId), [firmaId]);
  const [depoId, setDepo] = useState<string | undefined>(() => { try { return localStorage.getItem(DEPO_ANAHTARI) ?? undefined; } catch { return undefined; } });
  const aktif = veri?.filter((d) => d.aktif);
  const secili = aktif?.some((d) => d.id === depoId) ? depoId : aktif?.[0]?.id;
  return { depoId: secili, depolar: aktif, setDepoId: (v) => { setDepo(v); try { localStorage.setItem(DEPO_ANAHTARI, v); } catch { /* yok say */ } } };
}
function DepoSecici({ d }: { d: ReturnType<typeof useDepo> }) {
  if (!d.depolar || d.depolar.length < 2) return null;
  return (
    <label className="filtre-secici">Depo
      <select id="wms-depo" value={d.depoId} onChange={(e) => d.setDepoId(e.target.value)}>
        {d.depolar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
      </select>
    </label>
  );
}

function useIslem(yenile: () => void) {
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string>();
  const calistir = async <T,>(f: () => Promise<T>): Promise<T | undefined> => {
    setMesgul(true); setHata(undefined);
    try { const r = await f(); yenile(); return r; } catch (e) { setHata(hataMesaji(e)); return undefined; } finally { setMesgul(false); }
  };
  return { mesgul, hata, calistir, setHata };
}

// ------------------------------------------------------------------ Pano

export function WmsPano() {
  const { api, firmaId, git } = useBaglam();
  const d = useDepo();
  const { veri: oz, hata } = useVeri(() => d.depoId ? api.wmsOzet(firmaId, d.depoId) : Promise.resolve(undefined), [firmaId, d.depoId]);
  const { veri: gorevler } = useVeri(() => api.wmsGorevler(firmaId, { durum: 'acik,devam', depoId: d.depoId }), [firmaId, d.depoId]);
  const acik = (t: WmsGorevTuru) => oz?.acikGorev[t] ?? 0;
  return (
    <>
      <Baslik ikon="depo" baslik="Depo yönetimi" aciklama="Malın depoda hangi gözde durduğunu yönetin: mal kabul, yerleştirme, FEFO toplama, sayım ve ikmal görevleri; barkodlu el terminali.">
        <DepoSecici d={d} />
      </Baslik>
      <Durum hata={hata} yukleniyor={!oz && !hata} />
      {oz && (
        <>
          <div className="rakamlar">
            <div className={oz.bekleyenKabul ? 'uyari' : ''}><span className="rakam-ikon"><Ikon ad="irsaliye" /></span><b>{oz.bekleyenKabul}</b><span>Mal kabul bekleyen irsaliye</span></div>
            <div><span className="rakam-ikon"><Ikon ad="toplama" /></span><b>{oz.toplanacakSevkiyat}</b><span>Toplama görevi açılmamış sevkiyat</span></div>
            <div className={oz.yerlesmemisUrun ? 'uyari' : ''}><span className="rakam-ikon v"><Ikon ad="depo" /></span><b>{oz.yerlesmemisUrun}</b><span>Göze yerleşmemiş ürün</span></div>
            <div><span className="rakam-ikon iyi"><Ikon ad="konum" /></span><b>{oz.doluluk.dolulukYuzde == null ? '—' : `%${miktar(oz.doluluk.dolulukYuzde)}`}</b>
              <span>Doluluk · {oz.doluluk.doluGoz} dolu / {oz.doluluk.bosGoz} boş göz</span></div>
          </div>
          <div className="is-kutulari">
            {([['yerlestirme', 'Yerleştirme', 'depo'], ['toplama', 'Toplama', 'toplama'], ['sayim', 'Sayım', 'barkod'], ['transfer', 'Adres değiştirme / ikmal', 'transfer']] as const).map(([t, ad, ikon]) => (
              <button key={t} className="is-kutu" onClick={() => git('wms-gorevler')}>
                <span className="is-ikon"><Ikon ad={ikon} /></span><span className="is-ad">{ad}</span><b>{acik(t)}</b><small>açık görev</small>
              </button>
            ))}
          </div>
          {(oz.sktGecen > 0 || oz.sktYaklasan > 0 || oz.fazlaKayit > 0) && (
            <div className="uyari-listesi">
              {oz.sktGecen > 0 && <div className="uyari-kart"><Ikon ad="uyari" /><span>{oz.sktGecen} gözde son kullanma tarihi geçmiş mal var. Toplamaya verilmez; karantinaya alın.</span><button onClick={() => git('wms-stok')}>Göster</button></div>}
              {oz.sktYaklasan > 0 && <div className="uyari-kart"><Ikon ad="uyari" /><span>{oz.sktYaklasan} gözde 30 gün içinde süresi dolacak mal var (FEFO ile önce bunlar toplanır).</span><button onClick={() => git('wms-stok')}>Göster</button></div>}
              {oz.fazlaKayit > 0 && <div className="uyari-kart"><Ikon ad="uyari" /><span>{oz.fazlaKayit} üründe lokasyon kaydı depo stoğundan fazla. Sayım yapın.</span><button onClick={() => git('wms-yerlesmemis')}>Göster</button></div>}
            </div>
          )}
          <section className="panel">
            <div className="panel-ust"><h2>Açık görevler</h2><button onClick={() => git('wms-gorevler')}>Tümü</button></div>
            <GorevTablosu gorevler={gorevler?.slice(0, 12)} />
          </section>
        </>
      )}
    </>
  );
}

function GorevTablosu({ gorevler }: { gorevler?: Awaited<ReturnType<ReturnType<typeof useBaglam>['api']['wmsGorevler']>> }) {
  const { git } = useBaglam();
  if (!gorevler) return <p className="bos">Yükleniyor…</p>;
  if (!gorevler.length) return <p className="bos">Görev yok.</p>;
  return (
    <div className="scroll"><table className="stack veri-izgara">
      <thead><tr><th>No</th><th>Tür</th><th>Açıklama</th><th>Atanan</th><th className="s">İlerleme</th><th>Durum</th><th>Oluşturma</th></tr></thead>
      <tbody>{gorevler.map((g) => (
        <tr key={g.id} className="tik" onClick={() => git(`wms-gorev-${g.id}`)}>
          <td data-l="No"><b>{g.no}</b>{g.oncelik === 1 && <span className="etiket v"> Acil</span>}</td>
          <td data-l="Tür">{WMS_GOREV_TURLERI[g.tur].ad}</td>
          <td data-l="Açıklama">{g.aciklama}{g.sevkiyatlar && <div className="kod">{g.sevkiyatlar}</div>}{g.irsaliyeNo && <div className="kod">{g.irsaliyeNo}</div>}</td>
          <td data-l="Atanan">{g.atanan ?? '—'}</td>
          <td data-l="İlerleme" className="s">
            <div className="cubuk" title={`${g.tamamSatir} / ${g.satirSayisi}`}><i style={{ width: `${g.satirSayisi ? (g.tamamSatir / g.satirSayisi) * 100 : 0}%` }} /></div>
            <small>{g.tamamSatir} / {g.satirSayisi} satır</small>
          </td>
          <td data-l="Durum"><GorevDurumu d={g.durum} /></td>
          <td data-l="Oluşturma">{zaman(g.olusturmaZamani)}</td>
        </tr>))}</tbody>
    </table></div>
  );
}

// ------------------------------------------------------------------ Lokasyonlar

export function WmsLokasyonlar() {
  const { api, firmaId, izin } = useBaglam();
  const d = useDepo();
  const { veri, hata, yenile } = useVeri(() => d.depoId ? api.wmsLokasyonlar(firmaId, d.depoId) : Promise.resolve([]), [firmaId, d.depoId]);
  const { veri: urunler } = useVeri(() => api.urunler(firmaId), [firmaId]);
  const [ara, setAra] = useState('');
  const [duzenle, setDuzenle] = useState<Lokasyon | 'yeni'>();
  const [toplu, setToplu] = useState(false);
  const [sabit, setSabit] = useState<Lokasyon>();
  const yaz = izin('stok.yaz');
  const liste = useMemo(() => (veri ?? []).filter((l) => !ara || `${l.kod} ${l.sabitUrunAdi ?? ''}`.toLocaleLowerCase('tr').includes(ara.toLocaleLowerCase('tr'))), [veri, ara]);
  return (
    <>
      <SayfaSerit ikon="konum" baslik="Lokasyonlar" sayi={veri && `${veri.length} göz`}><DepoSecici d={d} /></SayfaSerit>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="wmslok.islem" baslik="İşlemler">
          {yaz && <Islem ikon="arti" yazi="Yeni lokasyon" onClick={() => setDuzenle('yeni')} />}
          {yaz && <Islem ikon="kopyala" yazi="Toplu göz aç" onClick={() => setToplu(true)} />}
          <Islem ikon="yazdir" yazi="Etiket listesi yazdır" onClick={() => print()} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        <div className="filtre"><input type="search" placeholder="Kod ya da sabit ürün ara" aria-label="Ara" value={ara} onChange={(e) => setAra(e.target.value)} /></div>
        {veri && (liste.length === 0 ? <p className="bos">{veri.length ? 'Eşleşen lokasyon yok.' : 'Bu depoda lokasyon yok. "Toplu göz aç" ile koridor/raf/seviye aralığı verip gözleri tek seferde açın.'}</p> : (
          <div className="scroll"><table className="stack veri-izgara sik">
            <thead><tr><th>Kod</th><th>Tip</th><th className="s">Kapasite</th><th className="s">Mevcut</th><th>Doluluk</th><th>Sabit ürün (toplama gözü)</th><th>Durum</th></tr></thead>
            <tbody>{liste.map((l) => {
              const oran = l.kapasite ? Math.min(100, (l.miktar / l.kapasite) * 100) : null;
              return (
                <tr key={l.id} className={yaz ? 'tik' : ''} onClick={() => yaz && setDuzenle(l)}>
                  <td data-l="Kod"><span className="raf">{l.kod}</span></td>
                  <td data-l="Tip"><TipEtiketi t={l.tip} />{l.karisikUrun && <span className="etiket">Karışık</span>}</td>
                  <td data-l="Kapasite" className="s">{l.kapasite ? miktar(l.kapasite) : '∞'}</td>
                  <td data-l="Mevcut" className="s">{miktar(l.miktar)}{l.urunSayisi > 1 && <div className="kod">{l.urunSayisi} ürün</div>}</td>
                  <td data-l="Doluluk">{oran != null ? <div className="cubuk" title={`%${miktar(Math.round(oran))}`}><i style={{ width: `${oran}%` }} /></div> : '—'}</td>
                  <td data-l="Sabit ürün" onClick={(e) => e.stopPropagation()}>
                    {l.sabitUrunAdi ? <>{l.sabitUrunAdi} <span className="kod">asg. {miktar(l.sabitAsgari ?? 0)} / az. {miktar(l.sabitAzami ?? 0)}</span></> : <span className="soluk">—</span>}
                    {yaz && (l.tip === 'raf' || l.tip === 'zemin') && <button className="sade" onClick={() => setSabit(l)}>{l.sabitUrunAdi ? 'Değiştir' : 'Ata'}</button>}
                  </td>
                  <td data-l="Durum">{l.aktif ? <span className="etiket durum yesil">Aktif</span> : <span className="etiket durum soluk">Pasif</span>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        ))}
      </ListeDuzeni>
      {duzenle && d.depoId && <LokasyonPenceresi l={duzenle === 'yeni' ? undefined : duzenle} depoId={d.depoId} kapat={() => setDuzenle(undefined)} kaydedildi={yenile} />}
      {toplu && d.depoId && <TopluPenceresi depoId={d.depoId} kapat={() => setToplu(false)} kaydedildi={yenile} />}
      {sabit && <SabitUrunPenceresi l={sabit} urunler={urunler ?? []} kapat={() => setSabit(undefined)} kaydedildi={yenile} />}
    </>
  );
}

function LokasyonPenceresi({ l, depoId, kapat, kaydedildi }: { l?: Lokasyon; depoId: string; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [f, setF] = useState({ kod: l?.kod ?? '', bolge: l?.bolge ?? 'A', koridor: l?.koridor ?? '', raf: l?.raf ?? '', seviye: l?.seviye ?? '', goz: l?.goz ?? '',
    tip: (l?.tip ?? 'raf') as LokasyonTipi, kapasite: l?.kapasite ? sayiYaz(l.kapasite) : '', karisikUrun: l?.karisikUrun ?? false,
    toplamaSirasi: l?.toplamaSirasi != null ? String(l.toplamaSirasi) : '', aktif: l?.aktif ?? true });
  const a = (k: 'kod' | 'bolge' | 'koridor' | 'raf' | 'seviye' | 'goz' | 'kapasite' | 'toplamaSirasi') => ({ id: `lok-${k}`, value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Pencere baslik={l ? `${l.kod} lokasyonu` : 'Yeni lokasyon'} acik kapat={kapat} onKaydet={async () => {
      await api.wmsLokasyonKaydet(firmaId, { depoId, kod: l ? f.kod : f.kod || undefined, bolge: f.bolge, koridor: f.koridor, raf: f.raf, seviye: f.seviye, goz: f.goz, tip: f.tip,
        kapasite: f.kapasite ? sayiOku(f.kapasite) : undefined, karisikUrun: f.karisikUrun, toplamaSirasi: f.toplamaSirasi ? Number(f.toplamaSirasi) : undefined, aktif: f.aktif }, l?.id);
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Bölge<input required maxLength={10} {...a('bolge')} /></label>
        <label>Koridor<input maxLength={10} {...a('koridor')} /></label>
        <label>Raf<input maxLength={10} {...a('raf')} /></label>
        <label>Seviye<input maxLength={10} {...a('seviye')} /></label>
        <label>Göz<input maxLength={10} {...a('goz')} /></label>
        <label>Kod<input maxLength={30} placeholder="Boş bırakılırsa adresten (A-01-02-3)" {...a('kod')} /></label>
        <label>Tip<select id="lok-tip" value={f.tip} onChange={(e) => setF((x) => ({ ...x, tip: e.target.value as LokasyonTipi }))}>
          {Object.entries(LOKASYON_TIPLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Kapasite (birim)<input inputMode="decimal" placeholder="Sınırsız" {...a('kapasite')} /></label>
        <label>Toplama sırası<input inputMode="numeric" placeholder="Adres sırası" {...a('toplamaSirasi')} /></label>
      </div>
      <label className="kutu"><input type="checkbox" checked={f.karisikUrun} onChange={(e) => setF((x) => ({ ...x, karisikUrun: e.target.checked }))} />Aynı gözde farklı ürünler durabilir</label>
      <label className="kutu"><input type="checkbox" checked={f.aktif} onChange={(e) => setF((x) => ({ ...x, aktif: e.target.checked }))} />Kullanımda</label>
    </Pencere>
  );
}

function TopluPenceresi({ depoId, kapat, kaydedildi }: { depoId: string; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [f, setF] = useState({ bolge: 'A', k1: '1', k2: '4', r1: '1', r2: '10', s1: '1', s2: '4', g1: '', g2: '', hane: '2', tip: 'raf' as LokasyonTipi, kapasite: '', karisikUrun: false });
  const a = (k: Exclude<keyof typeof f, 'tip' | 'karisikUrun'>) => ({ id: `toplu-${k}`, value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const n = (x: string) => Number(x) || 0;
  const adet = (n(f.k2) - n(f.k1) + 1) * (n(f.r2) - n(f.r1) + 1) * (f.s1 && f.s2 ? n(f.s2) - n(f.s1) + 1 : 1) * (f.g1 && f.g2 ? n(f.g2) - n(f.g1) + 1 : 1);
  const [sonuc, setSonuc] = useState<string>();
  return (
    <Pencere baslik="Toplu göz aç" acik kapat={kapat} kaydetYazi={`${Math.max(0, adet)} göz aç`} onKaydet={async () => {
      const r = await api.wmsTopluLokasyon(firmaId, { depoId, bolge: f.bolge, koridor: [n(f.k1), n(f.k2)], raf: [n(f.r1), n(f.r2)],
        seviye: f.s1 && f.s2 ? [n(f.s1), n(f.s2)] : undefined, goz: f.g1 && f.g2 ? [n(f.g1), n(f.g2)] : undefined, hane: n(f.hane) || 2, tip: f.tip,
        kapasite: f.kapasite ? sayiOku(f.kapasite) : undefined, karisikUrun: f.karisikUrun });
      setSonuc(`${r.eklenen} göz açıldı${r.mevcut ? `, ${r.mevcut} zaten vardı` : ''}.`);
      kaydedildi();
    }}>
      <p className="not">Kodlar bölge-koridor-raf-seviye-göz düzeninde oluşur (ör. A-01-03-2). Var olan kodlar atlanır.</p>
      <div className="izgara">
        <label>Bölge<input required maxLength={10} {...a('bolge')} /></label>
        <label>Koridor (ilk)<input inputMode="numeric" {...a('k1')} /></label><label>Koridor (son)<input inputMode="numeric" {...a('k2')} /></label>
        <label>Raf (ilk)<input inputMode="numeric" {...a('r1')} /></label><label>Raf (son)<input inputMode="numeric" {...a('r2')} /></label>
        <label>Seviye (ilk)<input inputMode="numeric" {...a('s1')} /></label><label>Seviye (son)<input inputMode="numeric" {...a('s2')} /></label>
        <label>Göz (ilk)<input inputMode="numeric" placeholder="Yok" {...a('g1')} /></label><label>Göz (son)<input inputMode="numeric" placeholder="Yok" {...a('g2')} /></label>
        <label>Hane<input inputMode="numeric" {...a('hane')} /></label>
        <label>Tip<select id="toplu-tip" value={f.tip} onChange={(e) => setF((x) => ({ ...x, tip: e.target.value as LokasyonTipi }))}>
          <option value="raf">Raf</option><option value="zemin">Zemin (blok istif)</option></select></label>
        <label>Kapasite (birim)<input inputMode="decimal" placeholder="Sınırsız" {...a('kapasite')} /></label>
      </div>
      <label className="kutu"><input type="checkbox" checked={f.karisikUrun} onChange={(e) => setF((x) => ({ ...x, karisikUrun: e.target.checked }))} />Karışık ürün kabul etsin</label>
      {sonuc && <p className="iyi-not" role="status">{sonuc}</p>}
    </Pencere>
  );
}

function UrunSecici({ urunler, deger, degistir, id }: { urunler: Urun[]; deger: string; degistir: (v: string) => void; id: string }) {
  return (
    <select id={id} value={deger} onChange={(e) => degistir(e.target.value)}>
      <option value="">— Ürün seçin —</option>
      {urunler.filter((u) => u.aktif).map((u) => <option key={u.id} value={u.id}>{u.kod} · {u.ad}</option>)}
    </select>
  );
}

function SabitUrunPenceresi({ l, urunler, kapat, kaydedildi }: { l: Lokasyon; urunler: Urun[]; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [urunId, setUrunId] = useState(l.sabitUrunId ?? '');
  const [asgari, setAsgari] = useState(l.sabitAsgari != null ? sayiYaz(l.sabitAsgari) : '');
  const [azami, setAzami] = useState(l.sabitAzami != null ? sayiYaz(l.sabitAzami) : l.kapasite ? sayiYaz(l.kapasite) : '');
  return (
    <Pencere baslik={`${l.kod} toplama gözü`} acik kapat={kapat} onKaydet={async () => {
      await api.wmsSabitUrun(firmaId, l.id, { urunId: urunId || undefined, asgari: asgari ? sayiOku(asgari) : 0, azami: azami ? sayiOku(azami) : undefined });
      kaydedildi();
    }}>
      <p className="not">Göz bu ürüne ayrılır; yerleştirmede önce buraya önerilir. Mevcut miktar asgarinin altına düşünce rezerv gözlerden azamiye tamamlayan ikmal görevi önerilir. Boş bırakırsanız ayrım kalkar.</p>
      <div className="izgara">
        <label>Ürün<UrunSecici id="sabit-urun" urunler={urunler} deger={urunId} degistir={setUrunId} /></label>
        <label>Asgari<input id="sabit-asgari" inputMode="decimal" value={asgari} onChange={(e) => setAsgari(e.target.value)} /></label>
        <label>Azami<input id="sabit-azami" inputMode="decimal" value={azami} onChange={(e) => setAzami(e.target.value)} /></label>
      </div>
    </Pencere>
  );
}

// ------------------------------------------------------------------ Lokasyon stokları ve transfer

export function WmsStok() {
  const { api, firmaId, izin } = useBaglam();
  const d = useDepo();
  const { veri, hata, yenile } = useVeri(() => d.depoId ? api.wmsStok(firmaId, { depoId: d.depoId }) : Promise.resolve([]), [firmaId, d.depoId]);
  const [ara, setAra] = useState('');
  const [tasi, setTasi] = useState<LokasyonStogu>();
  const liste = useMemo(() => (veri ?? []).filter((s) => !ara || `${s.lokasyonKodu} ${s.urunKodu} ${s.urunAdi} ${s.lotNo ?? ''} ${s.seriNo ?? ''}`.toLocaleLowerCase('tr').includes(ara.toLocaleLowerCase('tr'))), [veri, ara]);
  const toplam = liste.reduce((t, s) => t + s.miktar, 0);
  return (
    <>
      <SayfaSerit ikon="stok" baslik="Lokasyon stokları" sayi={veri && `${liste.length} kayıt · ${miktar(toplam)} birim`}><DepoSecici d={d} /></SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      <div className="filtre"><input type="search" placeholder="Göz, ürün, lot ya da seri ara" aria-label="Ara" value={ara} onChange={(e) => setAra(e.target.value)} /></div>
      {veri && (liste.length === 0 ? <p className="bos">Gözlerde mal yok.</p> : (
        <section className="panel"><div className="scroll"><table className="stack veri-izgara sik">
          <thead><tr><th>Göz</th><th>Ürün</th><th>Lot / seri / SKT</th><th className="s">Miktar</th><th /></tr></thead>
          <tbody>{liste.map((s) => (
            <tr key={`${s.lokasyonId}-${s.urunId}-${s.lotNo}-${s.seriNo}`}>
              <td data-l="Göz"><span className="raf">{s.lokasyonKodu}</span> {s.lokasyonTipi !== 'raf' && <TipEtiketi t={s.lokasyonTipi} />}</td>
              <td data-l="Ürün"><b>{s.urunAdi}</b> <span className="kod">{s.urunKodu}</span></td>
              <td data-l="Takip"><Takip lot={s.lotNo} skt={s.skt} seri={s.seriNo} />{s.sevkiyatId && <span className="etiket durum sari">Sevkiyata ayrıldı</span>}</td>
              <td data-l="Miktar" className={`s ${s.miktar < 0 ? 'kotu' : ''}`}><b>{miktar(s.miktar)}</b> {s.birim}</td>
              <td>{izin('stok.yaz') && s.miktar > 0 && !s.sevkiyatId && <button className="sade" onClick={() => setTasi(s)}><Ikon ad="transfer" boyut={16} />Taşı</button>}</td>
            </tr>))}</tbody>
        </table></div></section>
      ))}
      {tasi && <TransferPenceresi s={tasi} kapat={() => setTasi(undefined)} kaydedildi={yenile} />}
    </>
  );
}

function TransferPenceresi({ s, kapat, kaydedildi }: { s: LokasyonStogu; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [hedef, setHedef] = useState('');
  const [m, setM] = useState(sayiYaz(s.miktar));
  const [aciklama, setAciklama] = useState('');
  return (
    <Pencere baslik={`${s.urunAdi} · ${s.lokasyonKodu} gözünden taşı`} acik kapat={kapat} kaydetYazi="Taşı" onKaydet={async () => {
      const r = await api.wmsBarkod(firmaId, s.depoId, hedef);
      if (r.tur !== 'lokasyon') throw new Error(`${hedef} bir göz kodu değil.`);
      await api.wmsTransfer(firmaId, { kaynakLokasyonId: s.lokasyonId, hedefLokasyonId: r.lokasyon.id, urunId: s.urunId, miktar: sayiOku(m), lotNo: s.lotNo ?? undefined,
        seriNo: s.seriNo ?? undefined, aciklama: aciklama || undefined });
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Hedef göz<input id="tasi-hedef" required autoFocus placeholder="Göz barkodunu okutun (ör. A-02-01-1)" value={hedef} onChange={(e) => setHedef(e.target.value)} /></label>
        <label>Miktar<input id="tasi-miktar" required inputMode="decimal" value={m} onChange={(e) => setM(e.target.value)} disabled={!!s.seriNo} /></label>
        <label>Açıklama<input id="tasi-aciklama" value={aciklama} onChange={(e) => setAciklama(e.target.value)} /></label>
      </div>
      <p className="not"><Takip lot={s.lotNo} skt={s.skt} seri={s.seriNo} /> Gözde {miktar(s.miktar)} {s.birim} var.</p>
    </Pencere>
  );
}

// ------------------------------------------------------------------ Mal kabul

export function WmsMalKabul() {
  const { api, firmaId, git, izin } = useBaglam();
  const d = useDepo();
  const [hepsi, setHepsi] = useState(false);
  const { veri, hata, yenile } = useVeri(() => api.wmsMalKabulListesi(firmaId, { depoId: d.depoId, hepsi }), [firmaId, d.depoId, hepsi]);
  const [kabul, setKabul] = useState<MalKabulIrsaliyesi>();
  return (
    <>
      <SayfaSerit ikon="irsaliye" baslik="Mal kabul" sayi={veri && `${veri.length} irsaliye`}><DepoSecici d={d} /></SayfaSerit>
      <p className="not">Alış ve satış iade irsaliyeleriyle gelen mal sayılarak (lot, SKT, seri numarasıyla) mal kabul alanına alınır ve önerilen gözlere yerleştirme görevi açılır.</p>
      <label className="kutu"><input type="checkbox" checked={hepsi} onChange={(e) => setHepsi(e.target.checked)} />Kabulü tamamlananları da göster</label>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (veri.length === 0 ? <p className="bos">Mal kabul bekleyen irsaliye yok. Satınalma menüsünden alış irsaliyesi girildiğinde burada görünür.</p> : (
        <section className="panel"><div className="scroll"><table className="stack veri-izgara">
          <thead><tr><th>İrsaliye</th><th>Tarih</th><th>Tedarikçi / müşteri</th><th className="s">Kalem</th><th className="s">Miktar</th><th>Görev</th><th /></tr></thead>
          <tbody>{veri.map((i) => (
            <tr key={i.id}>
              <td data-l="İrsaliye"><b>{i.no}</b>{i.belgeNo && <div className="kod">Belge {i.belgeNo}</div>}{i.evrakTuru === 'satis_iade' && <span className="etiket durum sari">İade</span>}</td>
              <td data-l="Tarih">{tarih(i.tarih)}</td>
              <td data-l="Cari">{i.cariUnvan}<div className="kod">{i.depoAdi}</div></td>
              <td data-l="Kalem" className="s">{i.satirSayisi}</td>
              <td data-l="Miktar" className="s">{miktar(i.toplamMiktar)}</td>
              <td data-l="Görev">{i.gorevId ? <a href={`#wms-gorev-${i.gorevId}`}>{i.gorevNo}</a> : '—'} {i.gorevDurumu && <GorevDurumu d={i.gorevDurumu} />}</td>
              <td>{!i.gorevId && izin('stok.yaz') && <button className="ana" onClick={() => setKabul(i)}><Ikon ad="barkod" boyut={16} />Kabul et</button>}</td>
            </tr>))}</tbody>
        </table></div></section>
      ))}
      {kabul && <MalKabulPenceresi irsaliye={kabul} kapat={() => setKabul(undefined)} tamam={(id) => { yenile(); git(`wms-gorev-${id}`); }} />}
    </>
  );
}

interface KabulSatiri { anahtar: string; urunId: string; miktar: string; lotNo: string; skt: string; seriNo: string }

function MalKabulPenceresi({ irsaliye, kapat, tamam }: { irsaliye: MalKabulIrsaliyesi; kapat: () => void; tamam: (gorevId: string) => void }) {
  const { api, firmaId } = useBaglam();
  const { veri: dt, hata } = useVeri(() => api.wmsMalKabulDetay(firmaId, irsaliye.id), [firmaId, irsaliye.id]);
  const [satirlar, setSatirlar] = useState<KabulSatiri[]>([]);
  const [barkod, setBarkod] = useState('');
  const [mesaj, setMesaj] = useState<{ iyi: boolean; metin: string }>();
  const sayac = useRef(0);
  useEffect(() => {
    if (!dt) return;
    // Seri takipli ürünler okutularak eklenir; diğerleri irsaliye miktarıyla gelir.
    setSatirlar(dt.satirlar.filter((s) => !s.seriTakibi).map((s) => ({ anahtar: `s${sayac.current++}`, urunId: s.urunId, miktar: sayiYaz(s.miktar), lotNo: '', skt: '', seriNo: '' })));
  }, [dt]);
  const urun = (id: string) => dt?.satirlar.find((s) => s.urunId === id);
  const degis = (k: string, alan: keyof KabulSatiri, v: string) => setSatirlar((x) => x.map((s) => (s.anahtar === k ? { ...s, [alan]: v } : s)));
  const okut = async (e: FormEvent) => {
    e.preventDefault();
    const kod = barkod.trim();
    setBarkod('');
    if (!kod || !dt) return;
    try {
      const r: BarkodSonucu = await api.wmsBarkod(firmaId, dt.depoId, kod);
      if (r.tur !== 'urun' || !urun(r.urun.id)) { setMesaj({ iyi: false, metin: `${kod} bu irsaliyede yok.` }); return; }
      const u = urun(r.urun.id)!;
      if (u.seriTakibi) {
        if (!r.seriNo) { setMesaj({ iyi: false, metin: `${u.urunAdi} seri numaralı: GS1 seri numaralı etiketi okutun.` }); return; }
        if (satirlar.some((s) => s.urunId === u.urunId && s.seriNo === r.seriNo)) { setMesaj({ iyi: false, metin: `${r.seriNo} zaten okutuldu.` }); return; }
        setSatirlar((x) => [...x, { anahtar: `s${sayac.current++}`, urunId: u.urunId, miktar: '1', lotNo: r.lotNo ?? '', skt: r.skt ?? '', seriNo: r.seriNo! }]);
        setMesaj({ iyi: true, metin: `${u.urunAdi} · seri ${r.seriNo}` });
        return;
      }
      const ayni = satirlar.find((s) => s.urunId === u.urunId && (!r.lotNo || s.lotNo === r.lotNo || !s.lotNo));
      const ek = r.miktar ?? 1;
      if (ayni && (r.lotNo || r.skt) && !ayni.lotNo) {
        setSatirlar((x) => x.map((s) => (s === ayni ? { ...s, lotNo: r.lotNo ?? s.lotNo, skt: r.skt ?? s.skt } : s)));
        setMesaj({ iyi: true, metin: `${u.urunAdi}: lot ${r.lotNo ?? '—'}${r.skt ? `, SKT ${tarih(r.skt)}` : ''} yazıldı.` });
      } else if (ayni && ayni.lotNo === (r.lotNo ?? ayni.lotNo)) {
        setMesaj({ iyi: true, metin: `${u.urunAdi} zaten listede (${ayni.miktar}).` });
      } else {
        setSatirlar((x) => [...x, { anahtar: `s${sayac.current++}`, urunId: u.urunId, miktar: sayiYaz(ek), lotNo: r.lotNo ?? '', skt: r.skt ?? '', seriNo: '' }]);
        setMesaj({ iyi: true, metin: `${u.urunAdi}: yeni lot satırı ${r.lotNo ?? ''}` });
      }
    } catch (x) { setMesaj({ iyi: false, metin: hataMesaji(x) }); }
  };
  const sayilan = (id: string) => satirlar.filter((s) => s.urunId === id).reduce((t, s) => t + (sayiOku(s.miktar) || 0), 0);
  return (
    <Pencere genis baslik={`${irsaliye.no} mal kabulü`} acik kapat={kapat} kaydetYazi="Kabul et ve yerleştirme görevi aç" onKaydet={async () => {
      const kalemler: WmsKalem[] = satirlar.filter((s) => sayiOku(s.miktar) > 0).map((s) => ({ urunId: s.urunId, miktar: sayiOku(s.miktar), lotNo: s.lotNo || undefined, skt: s.skt || undefined, seriNo: s.seriNo || undefined }));
      const g = await api.wmsMalKabul(firmaId, { irsaliyeId: irsaliye.id, satirlar: kalemler });
      const fark = g.kabulFarklari?.length ? ` ${g.kabulFarklari.length} üründe irsaliyeden eksik sayıldı.` : '';
      tamam(g.id);
    }}>
      <Durum hata={hata} yukleniyor={!dt && !hata} />
      {dt && (
        <>
          <p className="not">{dt.cariUnvan} · {dt.depoAdi}. Gelen malı sayın; lot ve SKT takipli ürünlerde lot ve son kullanma tarihini girin ya da GS1 etiketini okutun.</p>
          <form className="barkod-okut" onSubmit={okut}>
            <label>Barkod okut<input id="kabul-barkod" autoComplete="off" placeholder="Ürün ya da GS1-128 etiketi, Enter" value={barkod} onChange={(e) => setBarkod(e.target.value)} /></label>
            {mesaj && <span className={mesaj.iyi ? 'iyi' : 'kotu'} role="status">{mesaj.metin}</span>}
          </form>
          <div className="scroll"><table className="stack veri-izgara sik">
            <thead><tr><th>Ürün</th><th className="s">İrsaliye</th><th className="s">Sayılan</th><th>Lot</th><th>SKT</th><th>Seri</th><th /></tr></thead>
            <tbody>{satirlar.map((s) => {
              const u = urun(s.urunId)!;
              return (
                <tr key={s.anahtar}>
                  <td data-l="Ürün"><b>{u.urunAdi}</b> <span className="kod">{u.urunKodu}</span></td>
                  <td data-l="İrsaliye" className="s">{miktar(u.miktar)} {u.birim}</td>
                  <td data-l="Sayılan"><input aria-label={`${u.urunAdi} sayılan`} inputMode="decimal" value={s.miktar} disabled={!!s.seriNo} onChange={(e) => degis(s.anahtar, 'miktar', e.target.value)} /></td>
                  <td data-l="Lot"><input aria-label={`${u.urunAdi} lot`} value={s.lotNo} required={u.lotTakibi} placeholder={u.lotTakibi ? 'Zorunlu' : ''} onChange={(e) => degis(s.anahtar, 'lotNo', e.target.value)} /></td>
                  <td data-l="SKT"><input aria-label={`${u.urunAdi} SKT`} type="date" value={s.skt} required={u.sktTakibi} onChange={(e) => degis(s.anahtar, 'skt', e.target.value)} /></td>
                  <td data-l="Seri">{s.seriNo || '—'}</td>
                  <td><button type="button" className="sade" aria-label="Satırı sil" onClick={() => setSatirlar((x) => x.filter((y) => y !== s))}><Ikon ad="sil" boyut={16} /></button>
                    {!u.seriTakibi && <button type="button" className="sade" title="Başka lot ekle" onClick={() => setSatirlar((x) => [...x, { anahtar: `s${sayac.current++}`, urunId: s.urunId, miktar: '', lotNo: '', skt: '', seriNo: '' }])}><Ikon ad="arti" boyut={16} /></button>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
          <div className="dagilim">{dt.satirlar.map((u) => {
            const t = sayilan(u.urunId);
            return <span key={u.urunId} className={`etiket durum ${t === u.miktar ? 'yesil' : t > u.miktar ? 'v' : 'sari'}`}>{u.urunKodu}: {miktar(t)} / {miktar(u.miktar)}</span>;
          })}</div>
        </>
      )}
    </Pencere>
  );
}

// ------------------------------------------------------------------ Görevler

export function WmsGorevler() {
  const { api, firmaId, git, izin } = useBaglam();
  const d = useDepo();
  const [durum, setDurum] = useState<'acik' | 'kapali' | 'hepsi'>('acik');
  const [tur, setTur] = useState('');
  const { veri, hata } = useVeri(() => api.wmsGorevler(firmaId, { depoId: d.depoId, tur: tur || undefined,
    durum: durum === 'acik' ? 'acik,devam' : durum === 'kapali' ? 'tamamlandi,iptal' : undefined }), [firmaId, d.depoId, durum, tur]);
  return (
    <>
      <SayfaSerit ikon="not" baslik="Depo görevleri" sayi={veri && `${veri.length} görev`}>
        {izin('stok.yaz') && <button onClick={() => git('wms-sayim')}><Ikon ad="barkod" />Yeni sayım</button>}
        {izin('stok.yaz') && <button onClick={() => git('wms-malkabul')}><Ikon ad="irsaliye" />Mal kabul</button>}
        <DepoSecici d={d} />
      </SayfaSerit>
      <div className="filtre">
        <div className="secmeli" role="tablist">
          {([['acik', 'Açık'], ['kapali', 'Kapanan'], ['hepsi', 'Tümü']] as const).map(([k, ad]) => (
            <button key={k} role="tab" aria-selected={durum === k} className={durum === k ? 'secili' : ''} onClick={() => setDurum(k)}>{ad}</button>))}
        </div>
        <select aria-label="Görev türü" value={tur} onChange={(e) => setTur(e.target.value)}>
          <option value="">Tüm türler</option>
          {Object.entries(WMS_GOREV_TURLERI).map(([k, v]) => <option key={k} value={k}>{v.ad}</option>)}
        </select>
      </div>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      <section className="panel"><GorevTablosu gorevler={veri} /></section>
    </>
  );
}

/** Görev detayı ve el terminali: göz ve ürün barkodu okutularak satırlar onaylanır. */
export function WmsGorevDetay({ id }: { id: string }) {
  const { api, firmaId, izin, git } = useBaglam();
  const { veri: g, hata, yenile } = useVeri(() => api.wmsGorev(firmaId, id), [firmaId, id]);
  const is = useIslem(yenile);
  const yaz = izin('stok.yaz');
  const acik = g && (g.durum === 'acik' || g.durum === 'devam');
  const [sayimKapat, setSayimKapat] = useState(false);
  useKisayollar({ Escape: () => git('wms-gorevler') });
  return (
    <>
      <SayfaSerit ikon={g?.tur === 'toplama' ? 'toplama' : g?.tur === 'sayim' ? 'barkod' : 'depo'} baslik={g?.no ?? 'Görev'}
        sayi={g && `${WMS_GOREV_TURLERI[g.tur].ad} · ${g.depoAdi}`}>
        <button className="sade" onClick={() => git('wms-gorevler')}>← Görevler</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!g && !hata} />
      {g && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="wmsgorev.islem" baslik="İşlemler">
            {yaz && acik && <Islem ikon="onay" yazi={g.tur === 'sayim' ? 'Sayımı tamamla' : 'Görevi tamamla'} disabled={is.mesgul}
              onClick={() => (g.tur === 'sayim' ? setSayimKapat(true) : gorevTamamla(g, is.calistir, (x) => api.wmsGorevTamamla(firmaId, id, x)))} />}
            {yaz && acik && <Islem ikon="cariler" yazi="Personel ata" disabled={is.mesgul} onClick={async () => {
              const k = await metinIste('Görevi kime atayalım?', 'Personel');
              if (k !== null) is.calistir(() => api.wmsGorevGuncelle(firmaId, id, { atanan: k }));
            }} />}
            {yaz && acik && <Islem ikon="uyari" yazi={g.oncelik === 1 ? 'Önceliği normale al' : 'Acil yap'} disabled={is.mesgul} onClick={() => is.calistir(() => api.wmsGorevGuncelle(firmaId, id, { atanan: g.atanan ?? undefined, oncelik: g.oncelik === 1 ? 2 : 1 }))} />}
            <Islem ikon="yazdir" yazi="Görev listesini yazdır" kisayol="Ctrl+P" onClick={() => print()} />
          </IslemGrubu>
          {yaz && acik && <IslemGrubu anahtar="wmsgorev.silme" baslik="Silme işlemleri">
            <Islem ikon="sil" yazi="Görevi iptal et" tehlike disabled={is.mesgul} onClick={async () => {
              if (await onayla(`${g.no} iptal edilsin mi? Yapılmış taşımalar geri alınır.`, { tehlike: true })) is.calistir(() => api.wmsGorevIptal(firmaId, id));
            }} />
          </IslemGrubu>}
          <IslemGrubu anahtar="wmsgorev.yardimci" baslik="Yardımcı işlemler">
            {g.irsaliyeId && <Islem ikon="irsaliye" yazi={`${g.irsaliyeNo} irsaliyesi`} onClick={() => git(`irsaliye-${g.irsaliyeId}`)} />}
            {g.sevkiyatlar.map((s) => <Islem key={s.id} ikon="kamyon" yazi={`${s.no} sevkiyatı`} onClick={() => git(`sevk-${s.id}`)} />)}
            {g.stokEvrakId && <Islem ikon="stok" yazi={`${g.stokEvrakNo} sayım fişi`} onClick={() => git(`evrak-${g.stokEvrakId}`)} />}
            <Islem ikon="kapat" yazi="Görevlere dön" kisayol="Esc" onClick={() => git('wms-gorevler')} />
          </IslemGrubu>
        </>}>
          {is.hata && <div className="hata" role="alert">{is.hata}</div>}
          <div className="fatura-taraflar">
            <div><small>Durum</small><b><GorevDurumu d={g.durum} />{g.oncelik === 1 && <span className="etiket v"> Acil</span>}</b><span>{g.aciklama}</span></div>
            <div><small>İlerleme</small><b>{g.ozet.tamam} / {g.ozet.satir} satır</b><span>{miktar(g.ozet.gerceklesen)} / {miktar(g.ozet.miktar)} birim</span></div>
            <div><small>Atanan</small><b>{g.atanan ?? '—'}</b><span>{zaman(g.olusturmaZamani)}{g.tamamlanmaZamani && ` → ${zaman(g.tamamlanmaZamani)}`}</span></div>
            {g.irsaliyeNo && <div><small>İrsaliye</small><b>{g.irsaliyeNo}</b><span>{g.irsaliyeCari}</span></div>}
            {g.tur === 'sayim' && <div><small>Sayım</small><b>{g.korSayim ? 'Kör sayım' : 'Açık sayım'}</b><span>{g.stogaYansit ? 'Fark depo stoğuna yansır' : 'Yalnızca lokasyon düzeltilir'}</span></div>}
          </div>
          {g.tur === 'sayim' ? <SayimEkrani g={g} yaz={!!(yaz && acik)} yenile={yenile} /> : <TerminalEkrani g={g} yaz={!!(yaz && acik)} yenile={yenile} />}
          {sayimKapat && <SayimTamamlaPenceresi g={g} kapat={() => setSayimKapat(false)} tamamla={async (x) => { await api.wmsGorevTamamla(firmaId, id, x); setSayimKapat(false); yenile(); }} />}
        </ListeDuzeni>
      )}
    </>
  );
}

async function gorevTamamla(g: WmsGorevDetay, calistir: ReturnType<typeof useIslem>['calistir'], tamamla: (x?: { eksikKapat?: boolean; stogaYansit?: boolean }) => Promise<unknown>) {
  const bekleyen = g.satirlar.filter((s) => s.durum === 'bekliyor').length;
  if (bekleyen && !(await onayla(`${bekleyen} satır onaylanmadı. Eksik olarak kapatılsın mı? Mal kaynak gözde kalır.`, { tehlike: true, evet: 'Eksik kapat' }))) return;
  calistir(() => tamamla({ eksikKapat: bekleyen > 0 }));
}

/**
 * Sayımı kapatma penceresi. Vazgeçmek sayımı kapatmaz; kapatırken farkın depo stoğuna
 * (stok sayım fişiyle) yansıyıp yansımayacağı açıkça seçilir. Ürün bazında depo stoğunun
 * nasıl değişeceği ve sayıma girmeyen "yerleşmemiş stok" gösterilir; istenirse o da sıfırlanır.
 */
function SayimTamamlaPenceresi({ g, kapat, tamamla }: { g: WmsGorevDetay; kapat: () => void; tamamla: (x: { eksikKapat: boolean; stogaYansit: boolean; yerlesmemisSifirla: boolean }) => Promise<void> }) {
  const { api, firmaId, izin } = useBaglam();
  const stokYaz = izin('stok.yaz');
  const [yansit, setYansit] = useState(stokYaz);
  // Kullanıcı beklentisi: sayım sonrası stok = sayılan. Yerleşmemiş stok varsa sıfırlama varsayılan olarak seçili gelir.
  const [sifirla, setSifirla] = useState(true);
  const { veri } = useVeri(() => Promise.all([api.wmsStok(firmaId, { depoId: g.depoId }), api.wmsMutabakat(firmaId, g.depoId)]), [firmaId, g.depoId]);
  const bekleyen = g.satirlar.filter((s) => s.durum === 'bekliyor').length;
  const urunler = useMemo(() => {
    if (!veri) return undefined;
    const [stok, mutabakat] = veri;
    const m = new Map<string, { urunId: string; kod: string; ad: string; birim: string; sistem: number; sayilan: number; yerlesmemis: number; depo: number }>();
    for (const s of g.satirlar) {
      const sistem = stok.filter((x) => x.lokasyonId === s.kaynakLokasyonId && x.urunId === s.urunId && (x.lotNo ?? '') === (s.lotNo ?? '') && (x.seriNo ?? '') === (s.seriNo ?? ''))
        .reduce((t, x) => t + x.miktar, 0);
      let u = m.get(s.urunId);
      if (!u) {
        const yer = mutabakat.find((x) => x.urunId === s.urunId)?.fark ?? 0;
        const goz = stok.filter((x) => x.urunId === s.urunId).reduce((t, x) => t + x.miktar, 0);
        u = { urunId: s.urunId, kod: s.urunKodu, ad: s.urunAdi, birim: s.birim, sistem: 0, sayilan: 0, yerlesmemis: yer, depo: goz + yer };
        m.set(s.urunId, u);
      }
      u.sistem += sistem; u.sayilan += s.sayilan ?? sistem;
    }
    return [...m.values()];
  }, [veri, g.satirlar]);
  const yerlesmemisVar = !!urunler?.some((u) => Math.abs(u.yerlesmemis) > 1e-9);
  const sonra = (u: NonNullable<typeof urunler>[number]) => (yansit ? u.depo + (u.sayilan - u.sistem) - (sifirla ? u.yerlesmemis : 0) : u.depo);
  return (
    <Pencere baslik={`${g.no} sayımını tamamla`} acik genis kapat={kapat} kaydetYazi={yansit ? 'Tamamla ve stoğa yansıt' : 'Tamamla'}
      onKaydet={() => tamamla({ eksikKapat: true, stogaYansit: yansit, yerlesmemisSifirla: yansit && sifirla && yerlesmemisVar })}>
      {bekleyen > 0 && <p className="not">{bekleyen} satır sayılmadı; bu satırlar farksız kabul edilir.</p>}
      <fieldset className="grup">
        <label className="kutu"><input type="radio" name="sayim-yansit" checked={yansit} disabled={!stokYaz} onChange={() => setYansit(true)} />
          <span><b>Farkı depo stoğuna yansıt</b><br /><small>Stok sayım fişi kesilir; Stok modülündeki miktarlar ve muhasebe güncellenir.</small></span></label>
        <label className="kutu"><input type="radio" name="sayim-yansit" checked={!yansit} onChange={() => setYansit(false)} />
          <span><b>Yalnızca lokasyonları düzelt</b><br /><small>Depo stoğu değişmez; gözlerdeki miktarlar sayılana düzeltilir.</small></span></label>
      </fieldset>
      {!stokYaz && <p className="not">Stoğa yansıtmak için stok yazma yetkisi gerekir.</p>}
      {yerlesmemisVar && yansit && (
        <div className="uyari-kutu dikey" role="note">
          <p><b>Dikkat: bu ürünlerin bir kısmı hiçbir göze yerleşmemiş.</b> Sayım yalnızca saydığınız gözleri kapsar; yerleşmemiş miktar
            (açılış, stok fişi girişi ya da henüz yerleştirilmemiş mal kabulü) depo stoğunda olduğu gibi kalır. Bu yüzden Stok&apos;taki miktar saydığınız rakama eşit olmayabilir.</p>
          <label className="kutu"><input type="checkbox" checked={sifirla} onChange={(e) => setSifirla(e.target.checked)} />
            <span><b>Yerleşmemiş stoğu da sıfırla</b> — depoda saydığım gözler dışında bu üründen mal yok. Stok, sayılan miktara eşitlenir.</span></label>
          <p><small>Mal gerçekten depoda ama rafa konmadıysa bu kutuyu işaretlemeyin; <a href="#wms-yerlesmemis">Yerleşmemiş stok</a> ekranından gözlere yerleştirin.</small></p>
        </div>
      )}
      {urunler && (() => {
        const degisen = urunler.filter((u) => Math.abs(sonra(u) - u.depo) > 1e-9).length;
        return degisen
          ? <p className="iyi-not"><Ikon ad="onay" />Tamamlanınca {degisen} ürünün stoğu değişecek; aşağıdaki &quot;Tamamlanınca&quot; sütunu Stok&apos;ta göreceğiniz miktardır.</p>
          : <div className="uyari-kutu dikey" role="note"><p><b>Bu sayım Stok&apos;u değiştirmeyecek.</b> {yansit ? 'Saydığınız miktarlar gözlerdeki miktarlarla aynı ve yerleşmemiş stok sıfırlanmıyor.' : 'Yalnızca lokasyonları düzelt seçili.'}</p></div>;
      })()}
      {!urunler ? <p className="not">Stok etkisi hesaplanıyor…</p> : (
        <div className="scroll"><table className="stack veri-izgara sik">
          <thead><tr><th>Ürün</th><th className="s">Gözlerde (sistem)</th><th className="s">Sayılan</th><th className="s">Yerleşmemiş</th><th className="s">Depo stoğu şimdi</th><th className="s">Tamamlanınca</th></tr></thead>
          <tbody>{urunler.map((u) => {
            const yeni = sonra(u); const fark = Math.round((yeni - u.depo) * 1000) / 1000;
            return (
              <tr key={u.urunId}>
                <td data-l="Ürün"><b>{u.ad}</b> <span className="kod">{u.kod}</span></td>
                <td data-l="Gözlerde" className="s">{g.korSayim ? '—' : miktar(u.sistem)}</td>
                <td data-l="Sayılan" className="s">{miktar(u.sayilan)}</td>
                <td data-l="Yerleşmemiş" className={`s ${Math.abs(u.yerlesmemis) > 1e-9 ? 'kotu' : ''}`}>{miktar(u.yerlesmemis)}</td>
                <td data-l="Şimdi" className="s">{miktar(u.depo)} {u.birim}</td>
                <td data-l="Sonra" className="s"><b>{miktar(yeni)} {u.birim}</b>{fark ? <div className={`kod ${fark < 0 ? 'kotu' : 'iyi'}`}>{fark > 0 ? '+' : ''}{miktar(fark)}</div> : null}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </Pencere>
  );
}

function TerminalEkrani({ g, yaz, yenile }: { g: WmsGorevDetay; yaz: boolean; yenile: () => void }) {
  const { api, firmaId } = useBaglam();
  const [goz, setGoz] = useState<{ id: string; kod: string }>();
  const [barkod, setBarkod] = useState('');
  const [mesaj, setMesaj] = useState<{ iyi: boolean; metin: string }>();
  const [miktarlar, setMiktarlar] = useState<Record<string, string>>({});
  const [mesgul, setMesgul] = useState(false);
  const toplama = g.tur === 'toplama';
  const bekleyen = g.satirlar.filter((s) => s.durum === 'bekliyor');
  const siradaki = bekleyen[0];
  const onerilen = (s: WmsGorevSatiri) => (toplama ? s.kaynakKod : s.hedefKod);
  const onayla_ = async (s: WmsGorevSatiri, m: number, lokasyonId?: string, ek?: { lotNo?: string; seriNo?: string; skt?: string }) => {
    setMesgul(true);
    try {
      await api.wmsSatirOnay(firmaId, g.id, s.id, { miktar: m, lokasyonId, ...ek });
      setMesaj({ iyi: true, metin: `${s.urunAdi}: ${miktar(m)} ${s.birim} onaylandı${lokasyonId && goz ? ` (${goz.kod})` : ''}.` });
      setMiktarlar((x) => ({ ...x, [s.id]: '' }));
      setGoz(undefined); // her satır kendi gözüyle okutulur
      yenile();
    } catch (e) { setMesaj({ iyi: false, metin: hataMesaji(e) }); } finally { setMesgul(false); }
  };
  const okut = async (e: FormEvent) => {
    e.preventDefault();
    const kod = barkod.trim(); setBarkod('');
    if (!kod) return;
    try {
      const r = await api.wmsBarkod(firmaId, g.depoId, kod);
      if (r.tur === 'lokasyon') {
        setGoz({ id: r.lokasyon.id, kod: r.lokasyon.kod });
        const beklenen = siradaki && onerilen(siradaki);
        setMesaj(beklenen && beklenen !== r.lokasyon.kod ? { iyi: false, metin: `${r.lokasyon.kod} okutuldu; önerilen göz ${beklenen}. Ürünü okutursanız bu gözden/göze işlenir.` }
          : { iyi: true, metin: `Göz ${r.lokasyon.kod}. Şimdi ürünü okutun.` });
        return;
      }
      const urunId = r.tur === 'urun' ? r.urun.id : r.urunId;
      const seri = r.seriNo ?? undefined; const lot = r.lotNo ?? undefined;
      const aday = bekleyen.filter((s) => s.urunId === urunId);
      const s = aday.find((x) => goz && (toplama ? x.kaynakLokasyonId : x.hedefLokasyonId) === goz.id && (!lot || !x.lotNo || x.lotNo === lot)) ?? aday.find((x) => !lot || !x.lotNo || x.lotNo === lot) ?? aday[0];
      if (!s) { setMesaj({ iyi: false, metin: 'Bu ürün için bekleyen satır yok.' }); olayYay({ tur: 'hata', mesaj: 'Bu ürün için bekleyen satır yok.' }); return; }
      const lokasyonId = goz?.id ?? (toplama ? s.kaynakLokasyonId : s.hedefLokasyonId) ?? undefined;
      if (!lokasyonId && !toplama) { setMesaj({ iyi: false, metin: 'Önce hedef gözü okutun.' }); return; }
      const kalan = Math.round((s.miktar - s.gerceklesen) * 1000) / 1000;
      const m = seri ? 1 : (r.tur === 'urun' && r.miktar) || Math.min(1, kalan) || kalan;
      await onayla_(s, Math.min(m, kalan), lokasyonId, { lotNo: lot, seriNo: seri, skt: r.skt ?? undefined });
    } catch (x) { setMesaj({ iyi: false, metin: hataMesaji(x) }); }
  };
  return (
    <>
      {yaz && (
        <section className="panel terminal">
          <div className="terminal-ust">
            {siradaki ? (
              <div className="terminal-sira">
                <small>Sıradaki</small>
                <b>{toplama ? (siradaki.kaynakKod ?? 'Yerleşmemiş stoktan') : `${siradaki.kaynakKod ?? '—'} → ${siradaki.hedefKod ?? 'Göz okutun'}`}</b>
                <span>{siradaki.urunAdi} · {miktar(siradaki.miktar - siradaki.gerceklesen)} {siradaki.birim} <Takip lot={siradaki.lotNo} skt={siradaki.skt} seri={siradaki.seriNo} /></span>
                {siradaki.sevkiyatNo && <span className="kod">{siradaki.sevkiyatNo} · {siradaki.cariUnvan}</span>}
              </div>
            ) : <div className="terminal-sira"><b>Tüm satırlar tamam</b></div>}
            {goz && <span className="etiket durum mavi">Okutulan göz: {goz.kod} <button className="sade" aria-label="Gözü temizle" onClick={() => setGoz(undefined)}>×</button></span>}
          </div>
          <form className="barkod-okut" onSubmit={okut}>
            <label>Barkod okut<input id="terminal-barkod" autoFocus autoComplete="off" placeholder="Göz, ürün ya da GS1 etiketi, Enter" value={barkod} disabled={mesgul} onChange={(e) => setBarkod(e.target.value)} /></label>
            {mesaj && <span className={mesaj.iyi ? 'iyi' : 'kotu'} role="status">{mesaj.metin}</span>}
          </form>
        </section>
      )}
      <section className="panel"><div className="scroll"><table className="stack veri-izgara sik">
        <thead><tr><th>Sıra</th><th>{toplama ? 'Kaynak göz' : 'Kaynak → hedef'}</th><th>Ürün</th><th>Lot / seri / SKT</th><th className="s">Miktar</th><th className="s">Yapılan</th><th>{yaz ? 'Onay' : 'Durum'}</th></tr></thead>
        <tbody>{g.satirlar.map((s, i) => {
          const kalan = Math.round((s.miktar - s.gerceklesen) * 1000) / 1000;
          return (
            <tr key={s.id} className={s.durum !== 'bekliyor' ? 'soluk' : s === siradaki ? 'secili' : ''}>
              <td data-l="Sıra">{i + 1}</td>
              <td data-l="Göz">{toplama ? <span className="raf">{s.kaynakKod ?? 'Yerleşmemiş'}</span> : <><span className="raf">{s.kaynakKod ?? 'Yerleşmemiş'}</span> → <span className="raf">{s.hedefKod ?? '?'}</span></>}</td>
              <td data-l="Ürün"><b>{s.urunAdi}</b> <span className="kod">{s.urunKodu}</span>{s.sevkiyatNo && <div className="kod">{s.sevkiyatNo} · {s.cariUnvan}</div>}</td>
              <td data-l="Takip"><Takip lot={s.lotNo} skt={s.skt} seri={s.seriNo} /></td>
              <td data-l="Miktar" className="s">{miktar(s.miktar)} {s.birim}</td>
              <td data-l="Yapılan" className="s">{miktar(s.gerceklesen)}</td>
              <td data-l="Onay">{s.durum !== 'bekliyor' ? <span className={`etiket durum ${s.durum === 'tamam' ? 'yesil' : 'sari'}`}>{s.durum === 'tamam' ? 'Tamam' : 'Eksik'}</span> : yaz ? (
                <div className="toplama-hucre">
                  <input aria-label={`${s.urunAdi} miktar`} inputMode="decimal" placeholder={miktar(kalan)} value={miktarlar[s.id] ?? ''} onChange={(e) => setMiktarlar((x) => ({ ...x, [s.id]: e.target.value }))} />
                  <button className="ana" disabled={mesgul || (!toplama && !s.hedefLokasyonId && !goz)} title={!toplama && !s.hedefLokasyonId && !goz ? 'Önce hedef gözü okutun' : undefined}
                    onClick={() => onayla_(s, miktarlar[s.id] ? sayiOku(miktarlar[s.id]) : kalan, goz?.id)}>Onayla</button>
                </div>
              ) : <span className="etiket">Bekliyor</span>}</td>
            </tr>
          );
        })}</tbody>
      </table></div></section>
      {g.kabulFarklari && g.kabulFarklari.length > 0 && <p className="not">İrsaliyeden eksik sayılan ürünler var; tedarikçiyle mutabakat yapın.</p>}
    </>
  );
}

function SayimEkrani({ g, yaz, yenile }: { g: WmsGorevDetay; yaz: boolean; yenile: () => void }) {
  const { api, firmaId } = useBaglam();
  const [sayilan, setSayilan] = useState<Record<string, string>>(() => Object.fromEntries(g.satirlar.map((s) => [s.id, s.sayilan == null ? '' : sayiYaz(s.sayilan)])));
  const [ekle, setEkle] = useState(false);
  const is = useIslem(yenile);
  const degisen = g.satirlar.filter((s) => (sayilan[s.id] ?? '') !== '' && sayiOku(sayilan[s.id]) !== s.sayilan);
  const kapali = !yaz;
  return (
    <>
      {is.hata && <div className="hata" role="alert">{is.hata}</div>}
      {yaz && (
        <div className="dugme-satiri">
          <button className="ana" disabled={is.mesgul || !degisen.length} onClick={() => is.calistir(() => api.wmsSayimGir(firmaId, g.id, degisen.map((s) => ({ satirId: s.id, sayilan: sayiOku(sayilan[s.id]) }))))}>
            <Ikon ad="kaydet" />Sayımı kaydet{degisen.length ? ` (${degisen.length})` : ''}</button>
          <button onClick={() => setEkle(true)}><Ikon ad="arti" />Listede olmayan mal bulundu</button>
          {g.korSayim && <span className="not">Kör sayım: sistem miktarı görev kapanana kadar gizli.</span>}
        </div>
      )}
      <section className="panel"><div className="scroll"><table className="stack veri-izgara sik">
        <thead><tr><th>Göz</th><th>Ürün</th><th>Lot / seri / SKT</th><th className="s">Sistem</th><th className="s">Sayılan</th><th className="s">Fark</th></tr></thead>
        <tbody>{g.satirlar.map((s) => {
          const fark = s.sayilan != null && s.sistemMiktar != null ? Math.round((s.sayilan - s.sistemMiktar) * 1000) / 1000 : null;
          return (
            <tr key={s.id} className={s.durum === 'tamam' ? '' : 'soluk-degil'}>
              <td data-l="Göz"><span className="raf">{s.kaynakKod}</span></td>
              <td data-l="Ürün"><b>{s.urunAdi}</b> <span className="kod">{s.urunKodu}</span></td>
              <td data-l="Takip"><Takip lot={s.lotNo} skt={s.skt} seri={s.seriNo} /></td>
              <td data-l="Sistem" className="s">{s.sistemMiktar == null ? '•••' : miktar(s.sistemMiktar)}</td>
              <td data-l="Sayılan" className="s">{kapali ? (s.sayilan == null ? '—' : miktar(s.sayilan)) : (
                <input aria-label={`${s.kaynakKod} ${s.urunAdi} sayılan`} inputMode="decimal" value={sayilan[s.id] ?? ''} placeholder={s.durum === 'tamam' ? '' : 'Say'}
                  onChange={(e) => setSayilan((x) => ({ ...x, [s.id]: e.target.value }))} />)}</td>
              <td data-l="Fark" className={`s ${fark ? (fark < 0 ? 'kotu' : 'iyi') : ''}`}>{fark == null ? '' : fark > 0 ? `+${miktar(fark)}` : miktar(fark)}</td>
            </tr>
          );
        })}</tbody>
      </table></div></section>
      {ekle && <BulunanMalPenceresi g={g} kapat={() => setEkle(false)} kaydedildi={yenile} />}
    </>
  );
}

function BulunanMalPenceresi({ g, kapat, kaydedildi }: { g: WmsGorevDetay; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const { veri: urunler } = useVeri(() => api.urunler(firmaId), [firmaId]);
  const [f, setF] = useState({ goz: '', urunId: '', sayilan: '', lotNo: '', skt: '', seriNo: '' });
  const a = (k: 'goz' | 'sayilan' | 'lotNo' | 'skt' | 'seriNo') => ({ id: `bulunan-${k}`, value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Pencere baslik="Bulunan mal" acik kapat={kapat} onKaydet={async () => {
      const l = await api.wmsBarkod(firmaId, g.depoId, f.goz);
      if (l.tur !== 'lokasyon') throw new Error(`${f.goz} bir göz kodu değil.`);
      await api.wmsSayimGir(firmaId, g.id, [{ lokasyonId: l.lokasyon.id, urunId: f.urunId, sayilan: sayiOku(f.sayilan), lotNo: f.lotNo || undefined, skt: f.skt || undefined, seriNo: f.seriNo || undefined }]);
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Göz<input required placeholder="A-01-02-1" {...a('goz')} /></label>
        <label>Ürün<UrunSecici id="bulunan-urun" urunler={urunler ?? []} deger={f.urunId} degistir={(v) => setF((x) => ({ ...x, urunId: v }))} /></label>
        <label>Sayılan<input required inputMode="decimal" {...a('sayilan')} /></label>
        <label>Lot<input {...a('lotNo')} /></label>
        <label>SKT<input type="date" {...a('skt')} /></label>
        <label>Seri no<input {...a('seriNo')} /></label>
      </div>
    </Pencere>
  );
}

// ------------------------------------------------------------------ Dalga toplama

export function WmsToplama() {
  const { api, firmaId, git, izin } = useBaglam();
  const d = useDepo();
  const { veri, hata, yenile } = useVeri(() => api.wmsToplanacak(firmaId, d.depoId), [firmaId, d.depoId]);
  const [secim, setSecim] = useState<Set<string>>(new Set());
  const [atanan, setAtanan] = useState('');
  const is = useIslem(yenile);
  const secili = (veri ?? []).filter((s) => secim.has(s.id));
  return (
    <>
      <SayfaSerit ikon="toplama" baslik="Toplama (dalga)" sayi={veri && `${veri.length} sevkiyat bekliyor`}><DepoSecici d={d} /></SayfaSerit>
      <p className="not">Birden çok sevkiyatı tek turda toplayın: göz stoklarından son kullanma tarihi en yakın olan önce (FEFO) ayrılır, satırlar depoda yürüme sırasına dizilir. Toplanan mal sevk alanında sevkiyatı bekler; araç yola çıkınca düşülür.</p>
      {is.hata && <div className="hata" role="alert">{is.hata}</div>}
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (veri.length === 0 ? <p className="bos">Toplanacak sevkiyat yok. Satış siparişinden sevkiyat planlandığında burada görünür.</p> : (
        <>
          {izin('stok.yaz') && (
            <div className="secim-cubugu">
              <span>{secili.length} sevkiyat · {miktar(secili.reduce((t, s) => t + s.toplamMiktar, 0))} birim</span>
              <input aria-label="Toplayıcı" placeholder="Toplayıcı (isteğe bağlı)" value={atanan} onChange={(e) => setAtanan(e.target.value)} />
              <button className="ana" disabled={!secili.length || is.mesgul} onClick={async () => {
                const g = await is.calistir(() => api.wmsToplamaGorevi(firmaId, { sevkiyatIdler: secili.map((s) => s.id), atanan: atanan || undefined }));
                if (g) git(`wms-gorev-${g.id}`);
              }}><Ikon ad="toplama" />Toplama görevi oluştur</button>
            </div>
          )}
          <section className="panel"><div className="scroll"><table className="stack veri-izgara">
            <thead><tr><th><input type="checkbox" aria-label="Tümünü seç" checked={secim.size === veri.length} onChange={(e) => setSecim(new Set(e.target.checked ? veri.map((s) => s.id) : []))} /></th>
              <th>Sevkiyat</th><th>Plan</th><th>Müşteri</th><th>Sipariş</th><th className="s">Kalem</th><th className="s">Miktar</th></tr></thead>
            <tbody>{veri.map((s) => (
              <tr key={s.id} className="tik" onClick={() => setSecim((x) => { const y = new Set(x); y.has(s.id) ? y.delete(s.id) : y.add(s.id); return y; })}>
                <td><input type="checkbox" aria-label={`${s.no} seç`} checked={secim.has(s.id)} readOnly /></td>
                <td data-l="Sevkiyat"><b>{s.no}</b></td>
                <td data-l="Plan">{tarih(s.planTarihi)}</td>
                <td data-l="Müşteri">{s.cariUnvan}</td>
                <td data-l="Sipariş">{s.siparisNo}</td>
                <td data-l="Kalem" className="s">{s.satirSayisi}</td>
                <td data-l="Miktar" className="s">{miktar(s.toplamMiktar)}</td>
              </tr>))}</tbody>
          </table></div></section>
        </>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ Sayım

export function WmsSayim() {
  const { api, firmaId, git, izin } = useBaglam();
  const d = useDepo();
  const { veri: lok } = useVeri(() => d.depoId ? api.wmsLokasyonlar(firmaId, d.depoId) : Promise.resolve([]), [firmaId, d.depoId]);
  const { veri: urunler } = useVeri(() => api.urunler(firmaId), [firmaId]);
  const { veri: gorevler } = useVeri(() => api.wmsGorevler(firmaId, { tur: 'sayim', depoId: d.depoId }), [firmaId, d.depoId]);
  const { veri: mutabakat } = useVeri(() => d.depoId ? api.wmsMutabakat(firmaId, d.depoId) : Promise.resolve([]), [firmaId, d.depoId]);
  const yerlesmemis = (mutabakat ?? []).filter((x) => x.fark > 1e-9);
  const bolgeler = useMemo(() => [...new Set((lok ?? []).filter((l) => l.tip === 'raf' || l.tip === 'zemin').map((l) => l.bolge))].sort(), [lok]);
  const [f, setF] = useState({ kapsam: 'bolge' as 'bolge' | 'goz' | 'urun' | 'tum', bolge: '', gozler: '', urunId: '', korSayim: true, stogaYansit: true, atanan: '' });
  const is = useIslem(() => undefined);
  return (
    <>
      <SayfaSerit ikon="barkod" baslik="Lokasyon sayımı"><DepoSecici d={d} /></SayfaSerit>
      <div className="detay-iki">
        {izin('stok.yaz') && (
          <section className="panel panel-form">
            <h2>Yeni sayım görevi</h2>
            <p className="not">Sayım başladığı andaki göz miktarları alınır. Kör sayımda sayan kişi sistem miktarını görmez. Fark, istenirse stok sayım fişiyle depo stoğuna ve muhasebeye yansır.</p>
            {yerlesmemis.length > 0 && (
              <div className="uyari-kutu dikey" role="note">
                <p><b>{yerlesmemis.length} üründe hiçbir göze yerleşmemiş stok var.</b> Sayım yalnızca gözleri kapsar; yerleşmemiş miktar sayıma girmez ve depo stoğunda kalır.
                  Örneğin {yerlesmemis[0].urunAdi}: depoda {miktar(yerlesmemis[0].depoMiktari)}, gözlerde {miktar(yerlesmemis[0].lokasyonMiktari)} {yerlesmemis[0].birim}.</p>
                <p><small>Sayımdan önce <a href="#wms-yerlesmemis">Yerleşmemiş stok</a> ekranından gözlere yerleştirin ya da sayımı tamamlarken &quot;Yerleşmemiş stoğu da sıfırla&quot; seçeneğini kullanın.</small></p>
              </div>
            )}
            <div className="izgara">
              <label>Kapsam<select id="sayim-kapsam" value={f.kapsam} onChange={(e) => setF((x) => ({ ...x, kapsam: e.target.value as typeof f.kapsam }))}>
                <option value="bolge">Bölge</option><option value="goz">Belirli gözler</option><option value="urun">Bir ürünün bulunduğu gözler</option><option value="tum">Tüm depo</option></select></label>
              {f.kapsam === 'bolge' && <label>Bölge<select id="sayim-bolge" value={f.bolge} onChange={(e) => setF((x) => ({ ...x, bolge: e.target.value }))}>
                <option value="">Seçin</option>{bolgeler.map((b) => <option key={b} value={b}>{b}</option>)}</select></label>}
              {f.kapsam === 'goz' && <label>Göz kodları<input id="sayim-gozler" placeholder="A-01-01-1, A-01-02-1" value={f.gozler} onChange={(e) => setF((x) => ({ ...x, gozler: e.target.value }))} /></label>}
              {f.kapsam === 'urun' && <label>Ürün<UrunSecici id="sayim-urun" urunler={urunler ?? []} deger={f.urunId} degistir={(v) => setF((x) => ({ ...x, urunId: v }))} /></label>}
              <label>Sayan<input id="sayim-atanan" value={f.atanan} onChange={(e) => setF((x) => ({ ...x, atanan: e.target.value }))} /></label>
            </div>
            <label className="kutu"><input type="checkbox" checked={f.korSayim} onChange={(e) => setF((x) => ({ ...x, korSayim: e.target.checked }))} />Kör sayım</label>
            <label className="kutu"><input type="checkbox" checked={f.stogaYansit} onChange={(e) => setF((x) => ({ ...x, stogaYansit: e.target.checked }))} />Farkı depo stoğuna yansıt (stok sayım fişi)</label>
            {is.hata && <div className="hata" role="alert">{is.hata}</div>}
            <div className="dugmeler"><button className="ana" disabled={is.mesgul || !d.depoId} onClick={async () => {
              const kodlar = f.gozler.split(/[,\s]+/).map((x) => x.trim().toLocaleUpperCase('tr')).filter(Boolean);
              const lokasyonIdler = f.kapsam === 'goz' ? (lok ?? []).filter((l) => kodlar.includes(l.kod)).map((l) => l.id) : undefined;
              const g = await is.calistir(() => {
                if (f.kapsam === 'goz' && !lokasyonIdler?.length) throw new Error('Girilen kodlarla göz bulunamadı.');
                if (f.kapsam === 'bolge' && !f.bolge) throw new Error('Bölge seçin.');
                if (f.kapsam === 'urun' && !f.urunId) throw new Error('Ürün seçin.');
                return api.wmsSayimGorevi(firmaId, { depoId: d.depoId!, bolge: f.kapsam === 'bolge' ? f.bolge : undefined, lokasyonIdler, urunId: f.kapsam === 'urun' ? f.urunId : undefined,
                  korSayim: f.korSayim, stogaYansit: f.stogaYansit, atanan: f.atanan || undefined });
              });
              if (g) git(`wms-gorev-${g.id}`);
            }}><Ikon ad="barkod" />Sayımı başlat</button></div>
          </section>
        )}
        <section className="panel">
          <div className="panel-ust"><h2>Sayım görevleri</h2></div>
          <GorevTablosu gorevler={gorevler} />
        </section>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Yerleşmemiş stok (mutabakat)

export function WmsYerlesmemis() {
  const { api, firmaId, git, izin } = useBaglam();
  const d = useDepo();
  const { veri, hata, yenile } = useVeri(() => d.depoId ? api.wmsMutabakat(firmaId, d.depoId) : Promise.resolve([]), [firmaId, d.depoId]);
  const { veri: urunler } = useVeri(() => api.urunler(firmaId), [firmaId]);
  const [secim, setSecim] = useState<Record<string, { miktar: string; lotNo: string; skt: string }>>({});
  const is = useIslem(yenile);
  const yerlesmemis = (veri ?? []).filter((x) => x.fark > 0);
  const fazla = (veri ?? []).filter((x) => x.fark < 0);
  const takip = (id: string) => urunler?.find((u) => u.id === id);
  return (
    <>
      <SayfaSerit ikon="depo" baslik="Yerleşmemiş stok" sayi={veri && `${yerlesmemis.length} ürün`}><DepoSecici d={d} /></SayfaSerit>
      <p className="not">Depo stoğunda olup henüz bir göze yerleşmemiş miktar (açılış, stok fişi girişi ya da WMS öncesi stok). Seçip yerleştirme görevi açın; sistem uygun gözleri önerir.</p>
      {is.hata && <div className="hata" role="alert">{is.hata}</div>}
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (
        <>
          {yerlesmemis.length === 0 ? <p className="bos">Tüm depo stoğu gözlere yerleşmiş.</p> : (
            <section className="panel">
              {izin('stok.yaz') && <div className="secim-cubugu">
                <span>{Object.keys(secim).length} ürün seçili</span>
                <button className="ana" disabled={!Object.keys(secim).length || is.mesgul} onClick={async () => {
                  const g = await is.calistir(() => api.wmsYerlestirmeGorevi(firmaId, { depoId: d.depoId!, satirlar: Object.entries(secim).map(([urunId, s]) => ({
                    urunId, miktar: sayiOku(s.miktar), lotNo: s.lotNo || undefined, skt: s.skt || undefined })) }));
                  if (g) git(`wms-gorev-${g.id}`);
                }}><Ikon ad="depo" />Yerleştirme görevi aç</button>
              </div>}
              <div className="scroll"><table className="stack veri-izgara sik">
                <thead><tr><th /><th>Ürün</th><th className="s">Depo stoğu</th><th className="s">Gözlerde</th><th className="s">Yerleşmemiş</th><th>Yerleştirilecek</th></tr></thead>
                <tbody>{yerlesmemis.map((x) => {
                  const s = secim[x.urunId]; const u = takip(x.urunId);
                  return (
                    <tr key={x.urunId}>
                      <td><input type="checkbox" aria-label={`${x.urunAdi} seç`} checked={!!s} onChange={(e) => setSecim((v) => {
                        const y = { ...v }; if (e.target.checked) y[x.urunId] = { miktar: sayiYaz(x.fark), lotNo: '', skt: '' }; else delete y[x.urunId]; return y;
                      })} /></td>
                      <td data-l="Ürün"><b>{x.urunAdi}</b> <span className="kod">{x.urunKodu}</span>{x.rafReyon && <div className="kod">Kartta raf: {x.rafReyon}</div>}</td>
                      <td data-l="Depo" className="s">{miktar(x.depoMiktari)} {x.birim}</td>
                      <td data-l="Gözlerde" className="s">{miktar(x.lokasyonMiktari)}</td>
                      <td data-l="Yerleşmemiş" className="s"><b>{miktar(x.fark)}</b></td>
                      <td data-l="Yerleştirilecek">{s && <div className="toplama-hucre">
                        <input aria-label="Miktar" inputMode="decimal" value={s.miktar} onChange={(e) => setSecim((v) => ({ ...v, [x.urunId]: { ...s, miktar: e.target.value } }))} />
                        {u?.lotTakibi && <input aria-label="Lot" placeholder="Lot" value={s.lotNo} onChange={(e) => setSecim((v) => ({ ...v, [x.urunId]: { ...s, lotNo: e.target.value } }))} />}
                        {u?.sktTakibi && <input aria-label="SKT" type="date" value={s.skt} onChange={(e) => setSecim((v) => ({ ...v, [x.urunId]: { ...s, skt: e.target.value } }))} />}
                      </div>}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            </section>
          )}
          {fazla.length > 0 && (
            <section className="panel">
              <h2>Lokasyon kaydı fazla olanlar</h2>
              <p className="not">Bu ürünlerde gözlerdeki kayıt depo stoğundan fazla (gözden alınmadan stok çıkışı yapılmış olabilir). İlgili gözleri sayın.</p>
              <div className="scroll"><table className="stack veri-izgara sik">
                <thead><tr><th>Ürün</th><th className="s">Depo stoğu</th><th className="s">Gözlerde</th><th className="s">Fark</th></tr></thead>
                <tbody>{fazla.map((x) => (
                  <tr key={x.urunId}><td data-l="Ürün"><b>{x.urunAdi}</b> <span className="kod">{x.urunKodu}</span></td><td data-l="Depo" className="s">{miktar(x.depoMiktari)}</td>
                    <td data-l="Gözlerde" className="s">{miktar(x.lokasyonMiktari)}</td><td data-l="Fark" className="s kotu">{miktar(x.fark)}</td></tr>))}</tbody>
              </table></div>
            </section>
          )}
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ İkmal

export function WmsIkmal() {
  const { api, firmaId, git, izin } = useBaglam();
  const d = useDepo();
  const { veri, hata, yenile } = useVeri(() => d.depoId ? api.wmsIkmal(firmaId, d.depoId) : Promise.resolve([]), [firmaId, d.depoId]);
  const is = useIslem(yenile);
  return (
    <>
      <SayfaSerit ikon="yenile" baslik="İkmal" sayi={veri && `${veri.length} öneri`}><DepoSecici d={d} /></SayfaSerit>
      <p className="not">Ürüne ayrılmış toplama gözleri asgari seviyenin altına düşünce rezerv gözlerden (FEFO) azamiye tamamlayan taşıma önerilir. Toplama gözü atamak için Lokasyonlar ekranında "Sabit ürün" sütununu kullanın.</p>
      {is.hata && <div className="hata" role="alert">{is.hata}</div>}
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (veri.length === 0 ? <p className="bos">İkmal gereken toplama gözü yok.</p> : (
        <section className="panel">
          {izin('stok.yaz') && <div className="secim-cubugu"><span>{veri.length} göz</span>
            <button className="ana" disabled={is.mesgul} onClick={async () => { const g = await is.calistir(() => api.wmsIkmalGorevi(firmaId, d.depoId!)); if (g) git(`wms-gorev-${g.id}`); }}>
              <Ikon ad="transfer" />İkmal görevi oluştur</button></div>}
          <div className="scroll"><table className="stack veri-izgara sik">
            <thead><tr><th>Toplama gözü</th><th>Ürün</th><th className="s">Mevcut</th><th className="s">Asgari / azami</th><th className="s">Taşınacak</th><th>Kaynak gözler</th></tr></thead>
            <tbody>{veri.map((o) => (
              <tr key={o.hedefLokasyonId}>
                <td data-l="Göz"><span className="raf">{o.hedefKod}</span></td>
                <td data-l="Ürün"><b>{o.urunAdi}</b> <span className="kod">{o.urunKodu}</span></td>
                <td data-l="Mevcut" className="s kotu">{miktar(o.mevcut)}</td>
                <td data-l="Asgari / azami" className="s">{miktar(o.asgari)} / {miktar(o.azami)}</td>
                <td data-l="Taşınacak" className="s"><b>{miktar(o.miktar)}</b>{o.eksik > 0 && <div className="kod kotu">{miktar(o.eksik)} rezervde yok</div>}</td>
                <td data-l="Kaynak"><div className="dagilim">{o.kaynaklar.map((k) => <span key={`${k.lokasyonId}${k.lotNo}`} className="etiket">{k.kod}: {miktar(k.miktar)}{k.skt ? ` · SKT ${tarih(k.skt)}` : ''}</span>)}</div></td>
              </tr>))}</tbody>
          </table></div>
        </section>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ Hareketler

export function WmsHareketler() {
  const { api, firmaId } = useBaglam();
  const d = useDepo();
  const { veri, hata } = useVeri(() => api.wmsHareketler(firmaId, { depoId: d.depoId }), [firmaId, d.depoId]);
  const [ara, setAra] = useState('');
  const liste = (veri ?? []).filter((h) => !ara || `${h.lokasyonKodu} ${h.urunKodu} ${h.urunAdi} ${h.gorevNo ?? ''} ${h.sevkiyatNo ?? ''} ${h.irsaliyeNo ?? ''} ${h.lotNo ?? ''}`
    .toLocaleLowerCase('tr').includes(ara.toLocaleLowerCase('tr')));
  return (
    <>
      <SayfaSerit ikon="hareket" baslik="Lokasyon hareketleri" sayi={veri && `${liste.length} hareket`}><DepoSecici d={d} /></SayfaSerit>
      <div className="filtre"><input type="search" placeholder="Göz, ürün, görev, sevkiyat ara" aria-label="Ara" value={ara} onChange={(e) => setAra(e.target.value)} /></div>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (liste.length === 0 ? <p className="bos">Hareket yok.</p> : (
        <section className="panel"><div className="scroll"><table className="stack veri-izgara sik">
          <thead><tr><th>Zaman</th><th>Tür</th><th>Göz</th><th>Ürün</th><th>Lot / seri</th><th className="s">Miktar</th><th>Belge</th><th>Kullanıcı</th></tr></thead>
          <tbody>{liste.map((h) => (
            <tr key={h.id}>
              <td data-l="Zaman">{zaman(h.zaman)}</td>
              <td data-l="Tür">{WMS_HAREKET_TURLERI[h.tur]}</td>
              <td data-l="Göz"><span className="raf">{h.lokasyonKodu}</span></td>
              <td data-l="Ürün">{h.urunAdi} <span className="kod">{h.urunKodu}</span></td>
              <td data-l="Takip"><Takip lot={h.lotNo} skt={h.skt} seri={h.seriNo} /></td>
              <td data-l="Miktar" className={`s ${h.miktar < 0 ? 'kotu' : 'iyi'}`}>{h.miktar > 0 ? '+' : ''}{miktar(h.miktar)}</td>
              <td data-l="Belge">{[h.gorevNo, h.sevkiyatNo, h.irsaliyeNo].filter(Boolean).join(' · ')}{h.aciklama && <div className="kod">{h.aciklama}</div>}</td>
              <td data-l="Kullanıcı">{h.kullanici ?? ''}</td>
            </tr>))}</tbody>
        </table></div></section>
      ))}
    </>
  );
}

export function WmsSayfasi({ rota }: { rota: string }): ReactNode {
  if (rota.startsWith('wms-gorev-')) return <WmsGorevDetay key={rota} id={rota.slice(10)} />;
  switch (rota) {
    case 'wms-lokasyonlar': return <WmsLokasyonlar />;
    case 'wms-stok': return <WmsStok />;
    case 'wms-malkabul': return <WmsMalKabul />;
    case 'wms-gorevler': return <WmsGorevler />;
    case 'wms-toplama': return <WmsToplama />;
    case 'wms-sayim': return <WmsSayim />;
    case 'wms-yerlesmemis': return <WmsYerlesmemis />;
    case 'wms-ikmal': return <WmsIkmal />;
    case 'wms-hareketler': return <WmsHareketler />;
    default: return <WmsPano />;
  }
}
