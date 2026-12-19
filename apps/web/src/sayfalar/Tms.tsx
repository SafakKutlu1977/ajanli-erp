/**
 * Taşıma yönetimi (TMS): canlı takip, sefer planlama (rota optimizasyonu, kapasite), sefer detayı
 * (yükleme, yola çıkış, durak teslimleri, masraf, konum), araç ve şoför kayıtları, navlun tarifeleri,
 * belge uyarıları, navlun maliyet raporu ve ayarlar.
 */
import { useMemo, useState, type ReactNode } from 'react';
import {
  ARAC_SAHIPLIK, ARAC_TIPLERI, DAGITIM_YONTEMLERI, DURAK_DURUMLARI, EHLIYET_SINIFLARI, IL_MERKEZLERI, MASRAF_TURLERI, SEFER_DURUMLARI, SEFER_OLAY_TURLERI,
  TESLIM_EDILEMEDI_NEDENLERI, konumBul, sureYaz, zamanindaTeslimOrani, type AracSahiplik, type DagitimYontemi, type DurakDurumu, type MasrafTuru, type SeferDurumu,
} from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { Islem, IslemGrubu, ListeDuzeni, SayfaSerit, useKisayollar } from '../bilesenler/ListeDuzeni';
import { Ikon } from '../bilesenler/Ikon';
import { onayla } from '../bilesenler/Onay';
import type { NavlunTarifeKaydi, SeferDetay, SeferDuragi, Sofor, TmsArac, TmsAyari } from '../api/lojistikTipler';

const sayiOku = (s: string) => Number(String(s).replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
const sayiYaz = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));
const bosSayi = (s: string) => (s.trim() ? sayiOku(s) : undefined);
const zaman = (s: string | null) => s ? new Date(s).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const saat = (s: string | null) => s ? new Date(s).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
const SEFER_SINIF: Record<SeferDurumu, string> = { planlandi: '', yukleniyor: 'mavi', yolda: 'sari', tamamlandi: 'yesil', iptal: 'soluk' };
const DURAK_SINIF: Record<DurakDurumu, string> = { bekliyor: '', vardi: 'mavi', teslim_edildi: 'yesil', teslim_edilemedi: 'v' };
export const SeferDurumEtiketi = ({ d }: { d: SeferDurumu }) => <span className={`etiket durum ${SEFER_SINIF[d]}`}>{SEFER_DURUMLARI[d]}</span>;
const DurakEtiketi = ({ d }: { d: DurakDurumu }) => <span className={`etiket durum ${DURAK_SINIF[d]}`}>{DURAK_DURUMLARI[d]}</span>;
const Oran = ({ ad, deger, oran }: { ad: string; deger: string; oran: number | null }) => (
  <div className="kapasite">
    <span>{ad}</span><b>{deger}</b>
    {oran != null && <><div className={`cubuk${oran > 100 ? ' asim' : ''}`}><i style={{ width: `${Math.min(100, oran)}%` }} /></div><small className={oran > 100 ? 'kotu' : ''}>%{miktar(oran)}</small></>}
  </div>
);

function useIslem(yenile: () => void) {
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string>();
  const calistir = async <T,>(f: () => Promise<T>): Promise<T | undefined> => {
    setMesgul(true); setHata(undefined);
    try { const r = await f(); yenile(); return r; } catch (e) { setHata(hataMesaji(e)); return undefined; } finally { setMesgul(false); }
  };
  return { mesgul, hata, calistir };
}

/** Tarayıcının konumu (izin verilirse). */
const konumAl = () => new Promise<{ enlem: number; boylam: number } | undefined>((r) => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return r(undefined);
  navigator.geolocation.getCurrentPosition((p) => r({ enlem: Math.round(p.coords.latitude * 1e6) / 1e6, boylam: Math.round(p.coords.longitude * 1e6) / 1e6 }), () => r(undefined), { timeout: 5000 });
});

// ------------------------------------------------------------------ Takip panosu

export function TmsTakip() {
  const { api, firmaId, git } = useBaglam();
  const { veri: takip, hata } = useVeri(() => api.tmsTakip(firmaId), [firmaId]);
  const { veri: seferler } = useVeri(() => api.tmsSeferler(firmaId), [firmaId]);
  const { veri: uyarilar } = useVeri(() => api.tmsUyarilar(firmaId), [firmaId]);
  const { veri: planlanacak } = useVeri(() => api.tmsPlanlanacak(firmaId), [firmaId]);
  const bugunPlan = (seferler ?? []).filter((s) => s.tarih === bugun() && s.durum === 'planlandi');
  const gecen = (uyarilar ?? []).filter((u) => u.durum === 'gecti');
  return (
    <>
      <Baslik ikon="kamyon" baslik="Taşıma yönetimi" aciklama="Sevkiyatları seferlere toplayın: rota optimizasyonu, araç kapasitesi, yola çıkış, durak durak teslim takibi ve navlun maliyeti.">
        <button className="ana" onClick={() => git('tms-planla')}><Ikon ad="arti" />Sefer planla</button>
      </Baslik>
      <Durum hata={hata} yukleniyor={!takip && !hata} />
      {takip && (
        <>
          <div className="rakamlar">
            <div><span className="rakam-ikon iyi"><Ikon ad="kamyon" /></span><b>{takip.filter((t) => t.durum === 'yolda').length}</b><span>Yoldaki sefer</span></div>
            <div><span className="rakam-ikon"><Ikon ad="toplama" /></span><b>{takip.filter((t) => t.durum === 'yukleniyor').length + bugunPlan.length}</b><span>Bugün yüklenecek / planlı</span></div>
            <div className={planlanacak?.length ? 'uyari' : ''}><span className="rakam-ikon"><Ikon ad="siparisler" /></span><b>{planlanacak?.length ?? '…'}</b><span>Sefere atanmamış sevkiyat</span></div>
            <div className={gecen.length ? 'uyari' : ''}><span className="rakam-ikon v"><Ikon ad="uyari" /></span><b>{uyarilar?.length ?? '…'}</b><span>Belge uyarısı{gecen.length ? ` (${gecen.length} süresi geçti)` : ''}</span></div>
          </div>
          {takip.length === 0 ? <p className="bos">Şu an yolda ya da yüklenen sefer yok.</p> : (
            <div className="sefer-kartlari">
              {takip.map((t) => (
                <button key={t.id} className="sevk-kart" onClick={() => git(`tms-sefer-${t.id}`)}>
                  <span className="sk-ust"><b><span className="plaka">{t.plaka}</span> {t.soforAdi ?? ''}</b><span className="kod">{t.no}</span></span>
                  <span className="sk-satir"><SeferDurumEtiketi d={t.durum} /> {t.kapananDurak} / {t.durakSayisi} durak{t.cikisZamani && ` · çıkış ${saat(t.cikisZamani)}`}</span>
                  <div className="cubuk"><i style={{ width: `${t.durakSayisi ? (t.kapananDurak / t.durakSayisi) * 100 : 0}%` }} /></div>
                  {t.siradakiDurak && <span className="sk-satir"><Ikon ad="konum" boyut={15} />Sıradaki: {t.siradakiDurak.cari}{t.siradakiDurak.il && `, ${t.siradakiDurak.il}`}{t.siradakiDurak.planlananVaris && ` · ~${saat(t.siradakiDurak.planlananVaris)}`}</span>}
                  {t.sonOlay && <span className="sk-zaman">{SEFER_OLAY_TURLERI[t.sonOlay.tur]} · {zaman(t.sonOlay.zaman)}{t.sonOlay.aciklama && ` · ${t.sonOlay.aciklama}`}</span>}
                </button>
              ))}
            </div>
          )}
          {!!uyarilar?.length && (
            <section className="panel">
              <div className="panel-ust"><h2>Yaklaşan belge süreleri</h2><button onClick={() => git('tms-uyarilar')}>Tümü</button></div>
              <UyariTablosu uyarilar={uyarilar.slice(0, 6)} />
            </section>
          )}
        </>
      )}
    </>
  );
}

function UyariTablosu({ uyarilar }: { uyarilar: Awaited<ReturnType<ReturnType<typeof useBaglam>['api']['tmsUyarilar']>> }) {
  return (
    <div className="scroll"><table className="stack veri-izgara sik">
      <thead><tr><th>Kaynak</th><th>Belge</th><th>Bitiş</th><th className="s">Kalan</th></tr></thead>
      <tbody>{uyarilar.map((u) => (
        <tr key={`${u.kaynak}-${u.belge}`}>
          <td data-l="Kaynak">{u.tur === 'arac' ? <span className="plaka">{u.kaynak}</span> : u.kaynak}</td>
          <td data-l="Belge">{u.belge}</td>
          <td data-l="Bitiş">{tarih(u.bitis)}</td>
          <td data-l="Kalan" className="s"><span className={`etiket durum ${u.durum === 'gecti' ? 'v' : 'sari'}`}>{u.kalanGun < 0 ? `${-u.kalanGun} gün geçti` : u.kalanGun === 0 ? 'Bugün' : `${u.kalanGun} gün`}</span></td>
        </tr>))}</tbody>
    </table></div>
  );
}

export function TmsUyarilar() {
  const { api, firmaId } = useBaglam();
  const [gun, setGun] = useState(60);
  const { veri, hata } = useVeri(() => api.tmsUyarilar(firmaId, gun), [firmaId, gun]);
  return (
    <>
      <SayfaSerit ikon="uyari" baslik="Belge uyarıları" sayi={veri && `${veri.length} uyarı`}>
        <label className="filtre-secici">Önümüzdeki<select value={gun} onChange={(e) => setGun(Number(e.target.value))}>{[15, 30, 60, 90, 180].map((g) => <option key={g} value={g}>{g} gün</option>)}</select></label>
      </SayfaSerit>
      <p className="not">Araç muayene, trafik sigortası, kasko; şoför ehliyet, SRC ve psikoteknik süreleri. Muayenesi ya da sigortası geçmiş araç, belgesi geçmiş şoför sefere atanamaz.</p>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (veri.length ? <section className="panel"><UyariTablosu uyarilar={veri} /></section> : <p className="bos">Süresi yaklaşan belge yok.</p>)}
    </>
  );
}

// ------------------------------------------------------------------ Seferler

export function TmsSeferler() {
  const { api, firmaId, git } = useBaglam();
  const [durum, setDurum] = useState<'acik' | 'tamamlandi' | 'hepsi'>('acik');
  const { veri, hata } = useVeri(() => api.tmsSeferler(firmaId, { durum: durum === 'acik' ? 'planlandi,yukleniyor,yolda' : durum === 'tamamlandi' ? 'tamamlandi' : undefined }), [firmaId, durum]);
  return (
    <>
      <SayfaSerit ikon="kamyon" baslik="Seferler" sayi={veri && `${veri.length} sefer`}><button className="ana" onClick={() => git('tms-planla')}><Ikon ad="arti" />Sefer planla</button></SayfaSerit>
      <div className="filtre"><div className="secmeli" role="tablist">
        {([['acik', 'Açık'], ['tamamlandi', 'Tamamlanan'], ['hepsi', 'Tümü']] as const).map(([k, ad]) => (
          <button key={k} role="tab" aria-selected={durum === k} className={durum === k ? 'secili' : ''} onClick={() => setDurum(k)}>{ad}</button>))}
      </div></div>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (veri.length === 0 ? <p className="bos">Sefer yok.</p> : (
        <section className="panel"><div className="scroll"><table className="stack veri-izgara">
          <thead><tr><th>Sefer</th><th>Tarih</th><th>Araç / şoför</th><th className="s">Durak</th><th className="s">Yük</th><th className="s">Km</th><th className="s">Maliyet</th><th>Durum</th></tr></thead>
          <tbody>{veri.map((s) => (
            <tr key={s.id} className="tik" onClick={() => git(`tms-sefer-${s.id}`)}>
              <td data-l="Sefer"><b>{s.no}</b><div className="kod">{s.depoAdi}</div></td>
              <td data-l="Tarih">{tarih(s.tarih)}</td>
              <td data-l="Araç"><span className="plaka">{s.plaka}</span> {s.soforAdi ?? ''}{s.sahiplik === 'taseron' && <span className="etiket">Taşeron</span>}</td>
              <td data-l="Durak" className="s">{s.teslimSayisi}/{s.durakSayisi}{s.edilemediSayisi > 0 && <div className="kod kotu">{s.edilemediSayisi} edilemedi</div>}</td>
              <td data-l="Yük" className="s">{miktar(s.agirlikKg)} kg{s.kapasiteKg ? <div className="kod">%{miktar(Math.round((s.agirlikKg / s.kapasiteKg) * 100))}</div> : null}</td>
              <td data-l="Km" className="s">{s.gercekKm != null ? miktar(s.gercekKm) : s.planlananKm != null ? `~${miktar(s.planlananKm)}` : '—'}</td>
              <td data-l="Maliyet" className="s">{s.maliyetToplami != null ? tl(s.maliyetToplami) : '—'}</td>
              <td data-l="Durum"><SeferDurumEtiketi d={s.durum} /></td>
            </tr>))}</tbody>
        </table></div></section>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ Sefer planlama

export function TmsPlanla() {
  const { api, firmaId, git, izin } = useBaglam();
  const { veri: depolar } = useVeri(() => api.tmsDepolar(firmaId), [firmaId]);
  const [depoId, setDepoId] = useState('');
  const depo = depoId || depolar?.[0]?.id || '';
  const { veri: liste, hata } = useVeri(() => depo ? api.tmsPlanlanacak(firmaId, depo) : Promise.resolve([]), [firmaId, depo]);
  const { veri: araclar } = useVeri(() => api.tmsAraclar(firmaId), [firmaId]);
  const { veri: soforler } = useVeri(() => api.tmsSoforler(firmaId), [firmaId]);
  const { veri: tarifeler } = useVeri(() => api.tmsTarifeler(firmaId), [firmaId]);
  const [secim, setSecim] = useState<Set<string>>(new Set());
  const [f, setF] = useState({ aracId: '', soforId: '', tarifeId: '', tarih: bugun(), cikis: '', optimize: true, aciklama: '' });
  const is = useIslem(() => undefined);
  const arac = araclar?.find((a) => a.id === f.aracId);
  const secili = (liste ?? []).filter((s) => secim.has(s.id));
  const kg = secili.reduce((t, s) => t + s.agirlikKg, 0); const m3 = secili.reduce((t, s) => t + s.hacimM3, 0); const desi = secili.reduce((t, s) => t + s.desi, 0);
  const olcusuz = secili.reduce((t, s) => t + s.olcusuzKalem, 0);
  const iller = [...new Set(secili.map((s) => s.il).filter(Boolean))];
  const uygunAraclar = (araclar ?? []).filter((a) => a.aktif && !a.aktifSefer);
  return (
    <>
      <SayfaSerit ikon="arti" baslik="Sefer planla" sayi={liste && `${liste.length} sevkiyat bekliyor`}>
        {depolar && depolar.length > 1 && <label className="filtre-secici">Çıkış deposu<select value={depo} onChange={(e) => { setDepoId(e.target.value); setSecim(new Set()); }}>
          {depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>}
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!liste && !hata} />
      {liste && (
        <div className="planla-duzen">
          <section className="panel">
            <h2>Sevkiyatlar</h2>
            {liste.length === 0 ? <p className="bos">Sefere eklenecek sevkiyat yok. Satış siparişinden sevkiyat planlandığında burada görünür.</p> : (
              <div className="scroll"><table className="stack veri-izgara sik">
                <thead><tr><th><input type="checkbox" aria-label="Tümünü seç" checked={secim.size === liste.length && liste.length > 0} onChange={(e) => setSecim(new Set(e.target.checked ? liste.map((s) => s.id) : []))} /></th>
                  <th>Sevkiyat</th><th>Müşteri / adres</th><th className="s">Ağırlık</th><th className="s">Desi</th><th>Durum</th></tr></thead>
                <tbody>{liste.map((s) => (
                  <tr key={s.id} className="tik" onClick={() => setSecim((x) => { const y = new Set(x); y.has(s.id) ? y.delete(s.id) : y.add(s.id); return y; })}>
                    <td><input type="checkbox" aria-label={`${s.no} seç`} checked={secim.has(s.id)} readOnly /></td>
                    <td data-l="Sevkiyat"><b>{s.no}</b><div className="kod">{tarih(s.planTarihi)} · {s.siparisNo}</div></td>
                    <td data-l="Müşteri">{s.cariUnvan}<div className="kod">{[s.adres, s.ilce, s.il].filter(Boolean).join(', ') || 'Adres yok'}{s.enlem == null && (s.il ? ' · il merkezine göre' : ' · konum yok')}</div></td>
                    <td data-l="Ağırlık" className="s">{miktar(s.agirlikKg)} kg</td>
                    <td data-l="Desi" className="s">{miktar(s.desi)}{s.olcusuzKalem > 0 && <div className="kod" title="Stok kartında kargo ölçüsü olmayan kalem">{s.olcusuzKalem} ölçüsüz</div>}</td>
                    <td data-l="Durum"><span className={`etiket durum ${s.durum === 'toplandi' ? 'mavi' : ''}`}>{s.durum === 'toplandi' ? 'Toplandı' : 'Toplanacak'}</span></td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </section>
          {izin('siparis.yaz') && (
            <section className="panel panel-form">
              <h2>Sefer</h2>
              <div className="izgara">
                <label>Araç<select id="plan-arac" required value={f.aracId} onChange={(e) => setF((x) => ({ ...x, aracId: e.target.value, soforId: '' }))}>
                  <option value="">Seçin</option>
                  {uygunAraclar.map((a) => <option key={a.id} value={a.id}>{a.plaka} · {a.tip ?? a.ad ?? ''}{a.kapasiteKg ? ` · ${miktar(a.kapasiteKg)} kg` : ''}{a.uyarilar?.some((u) => u.durum === 'gecti') ? ' ⚠' : ''}</option>)}
                </select></label>
                <label>Şoför<select id="plan-sofor" value={f.soforId} onChange={(e) => setF((x) => ({ ...x, soforId: e.target.value }))}>
                  <option value="">{arac?.soforAdi ? `Aracın şoförü (${arac.soforAdi})` : 'Seçin'}</option>
                  {(soforler ?? []).filter((s) => s.aktif && !s.aktifSefer).map((s) => <option key={s.id} value={s.id}>{s.adSoyad}{s.ehliyetSinifi ? ` · ${s.ehliyetSinifi}` : ''}</option>)}
                </select></label>
                <label>Navlun tarifesi<select id="plan-tarife" value={f.tarifeId} onChange={(e) => setF((x) => ({ ...x, tarifeId: e.target.value }))}>
                  <option value="">{arac?.sahiplik === 'taseron' ? 'Nakliyecinin tarifesi' : 'Yok (öz mal maliyeti)'}</option>
                  {(tarifeler ?? []).filter((t) => t.aktif).map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}
                </select></label>
                <label>Tarih<input id="plan-tarih" type="date" value={f.tarih} onChange={(e) => setF((x) => ({ ...x, tarih: e.target.value }))} /></label>
                <label>Planlanan çıkış<input id="plan-cikis" type="time" value={f.cikis} onChange={(e) => setF((x) => ({ ...x, cikis: e.target.value }))} /></label>
                <label>Açıklama<input id="plan-aciklama" value={f.aciklama} onChange={(e) => setF((x) => ({ ...x, aciklama: e.target.value }))} /></label>
              </div>
              <label className="kutu"><input type="checkbox" checked={f.optimize} onChange={(e) => setF((x) => ({ ...x, optimize: e.target.checked }))} />Rotayı optimize et (en kısa sıra)</label>
              <div className="kapasiteler">
                <Oran ad="Ağırlık" deger={`${miktar(Math.round(kg * 10) / 10)} kg`} oran={arac?.kapasiteKg ? Math.round((kg / arac.kapasiteKg) * 1000) / 10 : null} />
                <Oran ad="Hacim" deger={`${miktar(Math.round(m3 * 100) / 100)} m³`} oran={arac?.kapasiteM3 ? Math.round((m3 / arac.kapasiteM3) * 1000) / 10 : null} />
                <Oran ad="Desi" deger={miktar(Math.round(desi))} oran={null} />
              </div>
              <p className="not">{secili.length} durak{iller.length ? ` · ${iller.join(', ')}` : ''}{olcusuz ? ` · ${olcusuz} kalemin kargo ölçüsü stok kartında yok; ağırlığa katılmadı.` : ''}</p>
              {arac?.uyarilar?.filter((u) => u.durum === 'gecti').map((u) => <div key={u.belge} className="hata">{arac.plaka}: {u.belge} süresi {tarih(u.bitis)} tarihinde doldu.</div>)}
              {is.hata && <div className="hata" role="alert">{is.hata}</div>}
              <div className="dugmeler"><button className="ana" disabled={is.mesgul || !secili.length || !f.aracId} onClick={async () => {
                const s = await is.calistir(() => api.tmsSeferOlustur(firmaId, { depoId: depo, aracId: f.aracId, soforId: f.soforId || undefined, tarifeId: f.tarifeId || undefined,
                  tarih: f.tarih || undefined, planlananCikis: f.cikis ? new Date(`${f.tarih || bugun()}T${f.cikis}:00`).toISOString() : undefined, aciklama: f.aciklama || undefined,
                  sevkiyatIdler: secili.map((x) => x.id), optimize: f.optimize }));
                if (s) git(`tms-sefer-${s.id}`);
              }}><Ikon ad="kamyon" />Seferi oluştur</button></div>
            </section>
          )}
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Sefer detayı

const AKIS: SeferDurumu[] = ['planlandi', 'yukleniyor', 'yolda', 'tamamlandi'];

export function TmsSeferDetay({ id }: { id: string }) {
  const { api, firmaId, izin, git } = useBaglam();
  const { veri: s, hata, yenile } = useVeri(() => api.tmsSefer(firmaId, id), [firmaId, id]);
  const is = useIslem(yenile);
  const [pencere, setPencere] = useState<'cikis' | 'tamamla' | 'masraf' | 'olay' | { tur: 'teslim' | 'edilemedi'; d: SeferDuragi }>();
  const yaz = izin('siparis.yaz');
  useKisayollar({ Escape: () => git('tms-seferler') });
  const planli = s && (s.durum === 'planlandi' || s.durum === 'yukleniyor');
  const tasi = (i: number, yon: -1 | 1) => {
    if (!s) return;
    const sira = s.duraklar.map((d) => d.id);
    const j = i + yon;
    if (j < 0 || j >= sira.length) return;
    [sira[i], sira[j]] = [sira[j], sira[i]];
    is.calistir(() => api.tmsSeferGuncelle(firmaId, id, { sira }));
  };
  const zamaninda = s ? zamanindaTeslimOrani(s.ilerleme.sapmalar) : null;
  return (
    <>
      <SayfaSerit ikon="kamyon" baslik={s?.no ?? 'Sefer'} sayi={s && `${tarih(s.tarih)} · ${s.depoAdi}`}>
        <button className="sade" onClick={() => git('tms-seferler')}>← Seferler</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!s && !hata} />
      {s && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="sefer.islem" baslik="İşlemler">
            {yaz && s.durum === 'planlandi' && <Islem ikon="toplama" yazi="Yüklemeye başla" disabled={is.mesgul} onClick={() => is.calistir(() => api.tmsSeferYukle(firmaId, id))} />}
            {yaz && planli && <Islem ikon="konum" yazi="Rotayı optimize et" disabled={is.mesgul} onClick={() => is.calistir(() => api.tmsSeferOptimize(firmaId, id))} />}
            {yaz && planli && izin('stok.yaz') && <Islem ikon="kamyon" yazi="Yola çıkar" disabled={is.mesgul} onClick={() => setPencere('cikis')} />}
            {yaz && (s.durum === 'yolda' || s.durum === 'yukleniyor') && <Islem ikon="konum" yazi="Konum bildir" disabled={is.mesgul} onClick={async () => {
              const k = await konumAl();
              if (k) is.calistir(() => api.tmsSeferOlay(firmaId, id, { tur: 'konum', ...k }));
              else setPencere('olay');
            }} />}
            {yaz && (s.durum === 'yolda' || s.durum === 'yukleniyor') && <Islem ikon="not" yazi="Not / arıza ekle" onClick={() => setPencere('olay')} />}
            {yaz && s.durum !== 'tamamlandi' && s.durum !== 'iptal' && <Islem ikon="para" yazi="Masraf ekle" onClick={() => setPencere('masraf')} />}
            {yaz && s.durum === 'yolda' && <Islem ikon="onay" yazi="Seferi tamamla (dönüş)" disabled={is.mesgul} onClick={() => setPencere('tamamla')} />}
            <Islem ikon="yazdir" yazi="Sefer föyü yazdır" kisayol="Ctrl+P" onClick={() => print()} />
          </IslemGrubu>
          {yaz && planli && <IslemGrubu anahtar="sefer.silme" baslik="Silme işlemleri">
            <Islem ikon="sil" yazi="Seferi iptal et" tehlike disabled={is.mesgul} onClick={async () => {
              if (await onayla(`${s.no} iptal edilsin mi? Sevkiyatlar yeniden planlanabilir.`, { tehlike: true })) is.calistir(() => api.tmsSeferIptal(firmaId, id));
            }} />
          </IslemGrubu>}
          <IslemGrubu anahtar="sefer.yardimci" baslik="Yardımcı işlemler">
            <Islem ikon="toplama" yazi="Depo toplama görevi" onClick={() => git('wms-toplama')} />
            <Islem ikon="kapat" yazi="Seferlere dön" kisayol="Esc" onClick={() => git('tms-seferler')} />
          </IslemGrubu>
        </>}>
          {is.hata && <div className="hata" role="alert">{is.hata}</div>}
          {s.durum === 'iptal' ? <div className="durum-bandi"><SeferDurumEtiketi d="iptal" /><span>Bu sefer iptal edildi.</span></div> : (
            <ol className="akis">{AKIS.map((d, i) => {
              const k = AKIS.indexOf(s.durum);
              return <li key={d} className={i < k ? 'gecti' : i === k ? 'simdi' : ''}><span>{i < k ? '✓' : i + 1}</span>{SEFER_DURUMLARI[d]}</li>;
            })}</ol>
          )}
          <div className="fatura-taraflar">
            <div><small>Araç</small><b><span className="plaka">{s.plaka}</span></b><span>{[s.aracTipi, s.sahiplik === 'taseron' ? 'Taşeron' : s.sahiplik === 'kiralik' ? 'Kiralık' : null].filter(Boolean).join(' · ')}</span></div>
            <div><small>Şoför</small><b>{s.soforAdi ?? '—'}</b><span>{s.soforTelefon ?? ''}</span></div>
            <div><small>Rota</small><b>{s.kmGercek != null ? `${miktar(s.kmGercek)} km` : s.planlananKm != null ? `~${miktar(s.planlananKm)} km` : '—'}</b>
              <span>{s.planlananSure != null && `Tahmini ${sureYaz(s.planlananSure)}`}{s.cikisZamani && ` · çıkış ${zaman(s.cikisZamani)}`}{s.donusZamani && ` · dönüş ${zaman(s.donusZamani)}`}</span></div>
            <div><small>Maliyet</small><b>{tl(s.maliyetToplami ?? s.maliyet.toplam)}</b><span>{s.maliyet.kmBasina != null && `${tl(s.maliyet.kmBasina)}/km`}{s.maliyet.yakitTahmini && ' · yakıt tahmini'}{s.tarifeAdi && ` · ${s.tarifeAdi}`}</span></div>
          </div>
          <section className="panel">
            <h2>Yükleme</h2>
            <div className="kapasiteler">
              <Oran ad="Ağırlık" deger={`${miktar(s.yukleme.kg)} kg${s.kapasiteKg ? ` / ${miktar(s.kapasiteKg)}` : ''}`} oran={s.yukleme.kgOran} />
              <Oran ad="Hacim" deger={`${miktar(s.yukleme.m3)} m³${s.kapasiteM3 ? ` / ${miktar(s.kapasiteM3)}` : ''}`} oran={s.yukleme.m3Oran} />
              <Oran ad="Desi" deger={miktar(s.yukleme.desi)} oran={null} />
              {s.ilerleme.teslim > 0 && <Oran ad="Zamanında teslim" deger={zamaninda == null ? '—' : `%${miktar(zamaninda)}`} oran={null} />}
            </div>
            {s.yukleme.asimlar.map((a) => <div key={a} className="hata">{a}</div>)}
            {planli && <p className="not">Yükleme sırası (son teslim edilecek önce yüklenir): {s.yukleme.yuklemeSirasi.map((x) => s.duraklar.find((d) => d.id === x)?.cariUnvan).join(' → ')}</p>}
          </section>
          <section className="panel">
            <div className="panel-ust"><h2>Duraklar</h2><RotaKrokisi s={s} /></div>
            <div className="scroll"><table className="stack veri-izgara sik">
              <thead><tr><th>#</th><th>Müşteri / adres</th><th className="s">Mesafe</th><th>Varış</th><th className="s">Yük</th><th>Durum</th><th /></tr></thead>
              <tbody>{s.duraklar.map((d, i) => (
                <tr key={d.id}>
                  <td data-l="#"><b>{d.sira}</b>{yaz && planli && <span className="sira-oklar">
                    <button className="sade" aria-label="Yukarı" disabled={i === 0 || is.mesgul} onClick={() => tasi(i, -1)}>↑</button>
                    <button className="sade" aria-label="Aşağı" disabled={i === s.duraklar.length - 1 || is.mesgul} onClick={() => tasi(i, 1)}>↓</button></span>}</td>
                  <td data-l="Müşteri"><b>{d.cariUnvan}</b> <a className="kod" href={`#sevk-${d.sevkiyatId}`}>{d.sevkiyatNo}</a>
                    <div className="kod">{[d.adres, d.ilce, d.il].filter(Boolean).join(', ') || 'Adres yok'}{d.cariTelefon && ` · ${d.cariTelefon}`}</div>
                    {d.irsaliyeBelgeNo && <div className="kod">İrsaliye {d.irsaliyeBelgeNo}</div>}
                    {d.teslimAlan && <div className="kod iyi">Teslim alan: {d.teslimAlan}</div>}
                    {d.neden && <div className="kod kotu">{d.neden}{d.notlar && ` · ${d.notlar}`}</div>}</td>
                  <td data-l="Mesafe" className="s">{d.mesafeKm != null ? `${miktar(d.mesafeKm)} km` : '—'}</td>
                  <td data-l="Varış">{d.planlananVaris && <>~{saat(d.planlananVaris)}</>}{d.teslimZamani && <div className="kod">teslim {saat(d.teslimZamani)}</div>}</td>
                  <td data-l="Yük" className="s">{miktar(d.agirlikKg)} kg<div className="kod">{miktar(d.desi)} desi</div>{d.maliyetPayi != null && <div className="kod">{tl(d.maliyetPayi)}</div>}</td>
                  <td data-l="Durum"><DurakEtiketi d={d.durum} />{d.durum === 'bekliyor' && planli && d.sevkiyatDurumu !== 'toplandi' && <div className="kod kotu">Toplanmadı</div>}</td>
                  <td>{yaz && s.durum === 'yolda' && (d.durum === 'bekliyor' || d.durum === 'vardi') && <div className="dugme-satiri">
                    {d.durum === 'bekliyor' && <button disabled={is.mesgul} onClick={async () => { const k = await konumAl(); is.calistir(() => api.tmsDurakVaris(firmaId, id, d.id, k)); }}>Vardı</button>}
                    <button className="ana" disabled={is.mesgul} onClick={() => setPencere({ tur: 'teslim', d })}>Teslim</button>
                    <button disabled={is.mesgul} onClick={() => setPencere({ tur: 'edilemedi', d })}>Edilemedi</button>
                  </div>}</td>
                </tr>))}</tbody>
            </table></div>
          </section>
          <div className="detay-iki">
            <section className="panel">
              <h2>Masraf ve maliyet</h2>
              {s.masraflar.length === 0 ? <p className="bos">Masraf girilmedi.{s.maliyet.yakitTahmini && ' Yakıt km ve araç tüketiminden tahmin edildi.'}</p> : (
                <table className="stack veri-izgara sik">
                  <thead><tr><th>Tür</th><th>Tarih</th><th>Belge</th><th className="s">Tutar</th><th /></tr></thead>
                  <tbody>{s.masraflar.map((m) => (
                    <tr key={m.id}><td data-l="Tür">{MASRAF_TURLERI[m.tur]}{m.litre ? ` · ${miktar(m.litre)} L` : ''}</td><td data-l="Tarih">{tarih(m.tarih)}</td>
                      <td data-l="Belge">{m.belgeNo ?? ''}{m.aciklama && <div className="kod">{m.aciklama}</div>}</td><td data-l="Tutar" className="s">{tl(m.tutar)}</td>
                      <td>{yaz && s.durum !== 'tamamlandi' && s.durum !== 'iptal' && <button className="sade" aria-label="Masrafı sil" onClick={() => is.calistir(() => api.tmsMasrafSil(firmaId, id, m.id))}><Ikon ad="sil" boyut={16} /></button>}</td></tr>))}</tbody>
                </table>
              )}
              <dl className="toplamlar">
                {(Object.entries(s.maliyet.kalemler) as [MasrafTuru, number][]).filter(([, v]) => v > 0).map(([k, v]) => <div key={k}><dt>{MASRAF_TURLERI[k]}{k === 'yakit' && s.maliyet.yakitTahmini ? ' (tahmin)' : ''}</dt><dd>{tl(v)}</dd></div>)}
                {s.navlun && <div><dt>Navlun hesabı{s.navlun.asgariUygulandi ? ' (asgari ücret)' : ''}</dt><dd>{tl(s.navlun.tutar)}</dd></div>}
                <div className="toplam"><dt>Toplam</dt><dd>{tl(s.maliyet.toplam)}</dd></div>
                {s.maliyet.gercekTuketim != null && <div><dt>Gerçek tüketim</dt><dd>{miktar(s.maliyet.gercekTuketim)} L/100 km</dd></div>}
              </dl>
            </section>
            <section className="panel">
              <h2>Olaylar</h2>
              {s.olaylar.length === 0 ? <p className="bos">Henüz olay yok.</p> : (
                <ul className="not-listesi">{s.olaylar.map((o) => (
                  <li key={o.id}><b>{SEFER_OLAY_TURLERI[o.tur]}</b> <span className="kod">{zaman(o.zaman)}{o.kullanici && ` · ${o.kullanici}`}</span>
                    {o.aciklama && <div>{o.aciklama}</div>}
                    {o.enlem != null && <div className="kod"><a href={`https://www.openstreetmap.org/?mlat=${o.enlem}&mlon=${o.boylam}#map=14/${o.enlem}/${o.boylam}`} target="_blank" rel="noreferrer">{o.enlem}, {o.boylam}</a></div>}</li>))}</ul>
              )}
            </section>
          </div>
        </ListeDuzeni>
      )}
      {s && pencere === 'cikis' && <CikisPenceresi s={s} kapat={() => setPencere(undefined)} kaydedildi={yenile} />}
      {s && pencere === 'tamamla' && <TamamlaPenceresi s={s} kapat={() => setPencere(undefined)} kaydedildi={yenile} />}
      {s && pencere === 'masraf' && <MasrafPenceresi s={s} kapat={() => setPencere(undefined)} kaydedildi={yenile} />}
      {s && pencere === 'olay' && <OlayPenceresi s={s} kapat={() => setPencere(undefined)} kaydedildi={yenile} />}
      {s && typeof pencere === 'object' && <TeslimPenceresi s={s} d={pencere.d} tur={pencere.tur} kapat={() => setPencere(undefined)} kaydedildi={yenile} />}
    </>
  );
}

/** Depo ve durakların konumundan küçük bir rota krokisi (harita servisi gerektirmez). */
function RotaKrokisi({ s }: { s: SeferDetay }) {
  const noktalar = useMemo(() => {
    const depo = konumBul({ enlem: s.depoEnlem, boylam: s.depoBoylam, il: s.depoIl });
    const d = s.duraklar.map((x) => ({ x, k: konumBul(x) }));
    return { depo, d };
  }, [s]);
  const hepsi = [noktalar.depo, ...noktalar.d.map((x) => x.k)].filter((k): k is NonNullable<typeof k> => !!k);
  if (hepsi.length < 2) return null;
  const minE = Math.min(...hepsi.map((k) => k.enlem)); const maxE = Math.max(...hepsi.map((k) => k.enlem));
  const minB = Math.min(...hepsi.map((k) => k.boylam)); const maxB = Math.max(...hepsi.map((k) => k.boylam));
  const G = 220; const Y = 120; const p = 14;
  const ol = Math.max(maxB - minB, (maxE - minE) * 1.3, 0.01);
  const xy = (k: { enlem: number; boylam: number }) => [p + ((k.boylam - minB) / ol) * (G - 2 * p), Y - p - ((k.enlem - minE) / ol) * 1.3 * (Y - 2 * p)] as const;
  const yol = [noktalar.depo, ...noktalar.d.map((x) => x.k)].filter((k): k is NonNullable<typeof k> => !!k).map(xy);
  return (
    <svg className="rota-krokisi" viewBox={`0 0 ${G} ${Y}`} width={G} height={Y} role="img" aria-label="Rota krokisi">
      <polyline points={yol.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" strokeDasharray="4 3" />
      {noktalar.depo && (() => { const [x, y] = xy(noktalar.depo); return <rect x={x - 5} y={y - 5} width="10" height="10" rx="2" className="depo-nokta"><title>{s.depoAdi}</title></rect>; })()}
      {noktalar.d.map(({ x: d, k }) => k && (() => { const [x, y] = xy(k); return (
        <g key={d.id}><circle cx={x} cy={y} r="8" className={`durak-nokta ${d.durum}`}><title>{d.cariUnvan}</title></circle><text x={x} y={y + 3.5} textAnchor="middle" fontSize="9" fill="#fff">{d.sira}</text></g>
      ); })())}
    </svg>
  );
}

function CikisPenceresi({ s, kapat, kaydedildi }: { s: SeferDetay; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [km, setKm] = useState('');
  const [soforAd, setSoforAd] = useState('');
  const [tckn, setTckn] = useState('');
  return (
    <Pencere baslik={`${s.no} yola çıkış`} acik kapat={kapat} kaydetYazi="Yola çıkar" onKaydet={async () => {
      const k = await konumAl();
      await api.tmsSeferCikis(firmaId, s.id, { baslangicKm: bosSayi(km), soforAd: soforAd || undefined, soforTckn: tckn || undefined, ...k });
      kaydedildi();
    }}>
      <p className="not">Her durağın sevkiyatı yola çıkar: stok düşer, irsaliye (e-İrsaliye ön eki varsa e-İrsaliye) kesilir, depo sevk alanındaki mal lokasyon defterinden düşülür. Tüm sevkiyatlar toplanmış olmalı.</p>
      <div className="izgara">
        <label>Başlangıç km<input id="cikis-km" inputMode="decimal" placeholder="Araç kaydındaki km" value={km} onChange={(e) => setKm(e.target.value)} /></label>
        {!s.soforId && <>
          <label>Şoför adı<input id="cikis-sofor" value={soforAd} onChange={(e) => setSoforAd(e.target.value)} /></label>
          <label>Şoför T.C. kimlik no<input id="cikis-tckn" inputMode="numeric" maxLength={11} value={tckn} onChange={(e) => setTckn(e.target.value)} /></label>
        </>}
      </div>
      {!s.soforId && <p className="not">Seferde kayıtlı şoför yok (ör. taşeron aracı). e-İrsaliye için şoför adı ve T.C. kimlik numarası gerekir.</p>}
    </Pencere>
  );
}

function TamamlaPenceresi({ s, kapat, kaydedildi }: { s: SeferDetay; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [km, setKm] = useState(s.baslangicKm != null && s.planlananKm != null ? sayiYaz(Math.round(s.baslangicKm + s.planlananKm)) : '');
  const [belge, setBelge] = useState('');
  return (
    <Pencere baslik={`${s.no} dönüş`} acik kapat={kapat} kaydetYazi="Seferi tamamla" onKaydet={async () => {
      await api.tmsSeferTamamla(firmaId, s.id, { bitisKm: bosSayi(km), navlunBelgeNo: belge || undefined });
      kaydedildi();
    }}>
      <p className="not">Gerçek km, masraflar ve navlun tarifesiyle sefer maliyeti hesaplanır ve ayarlardaki yönteme göre sevkiyatlara dağıtılır.</p>
      <div className="izgara">
        <label>Dönüş km<input id="donus-km" inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} /></label>
        <label>Navlun fatura / belge no<input id="donus-belge" value={belge} onChange={(e) => setBelge(e.target.value)} /></label>
      </div>
      {s.baslangicKm != null && <p className="not">Çıkış km: {miktar(s.baslangicKm)}</p>}
    </Pencere>
  );
}

function MasrafPenceresi({ s, kapat, kaydedildi }: { s: SeferDetay; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [f, setF] = useState({ tur: 'yakit' as MasrafTuru, tarih: bugun(), tutar: '', kdvOrani: '20', litre: '', belgeNo: '', aciklama: '' });
  const a = (k: 'tarih' | 'tutar' | 'litre' | 'belgeNo' | 'aciklama') => ({ id: `masraf-${k}`, value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Pencere baslik={`${s.no} masrafı`} acik kapat={kapat} onKaydet={async () => {
      await api.tmsMasrafEkle(firmaId, s.id, { tur: f.tur, tarih: f.tarih, tutar: sayiOku(f.tutar), kdvOrani: Number(f.kdvOrani), litre: bosSayi(f.litre), belgeNo: f.belgeNo || undefined, aciklama: f.aciklama || undefined });
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Tür<select id="masraf-tur" value={f.tur} onChange={(e) => setF((x) => ({ ...x, tur: e.target.value as MasrafTuru }))}>
          {Object.entries(MASRAF_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Tarih<input type="date" {...a('tarih')} /></label>
        <label>Tutar (KDV dahil)<input required inputMode="decimal" {...a('tutar')} /></label>
        <label>KDV<select id="masraf-kdv" value={f.kdvOrani} onChange={(e) => setF((x) => ({ ...x, kdvOrani: e.target.value }))}>{['0', '1', '10', '20'].map((k) => <option key={k} value={k}>%{k}</option>)}</select></label>
        {f.tur === 'yakit' && <label>Litre<input inputMode="decimal" {...a('litre')} /></label>}
        <label>Belge no<input {...a('belgeNo')} /></label>
        <label>Açıklama<input {...a('aciklama')} /></label>
      </div>
    </Pencere>
  );
}

function OlayPenceresi({ s, kapat, kaydedildi }: { s: SeferDetay; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [tur, setTur] = useState<'not' | 'ariza' | 'konum'>('not');
  const [aciklama, setAciklama] = useState('');
  const [konum, setKonum] = useState('');
  return (
    <Pencere baslik={`${s.no} takip kaydı`} acik kapat={kapat} onKaydet={async () => {
      const [e, b] = konum.split(/[,\s]+/).map(Number);
      await api.tmsSeferOlay(firmaId, s.id, { tur, aciklama: aciklama || undefined, ...(konum ? { enlem: e, boylam: b } : {}) });
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Tür<select id="olay-tur" value={tur} onChange={(e) => setTur(e.target.value as typeof tur)}><option value="not">Not</option><option value="ariza">Arıza / gecikme</option><option value="konum">Konum</option></select></label>
        <label>Konum (enlem, boylam)<input id="olay-konum" placeholder="41.0082, 28.9784" value={konum} onChange={(e) => setKonum(e.target.value)} required={tur === 'konum'} /></label>
        <label>Açıklama<input id="olay-aciklama" value={aciklama} onChange={(e) => setAciklama(e.target.value)} /></label>
      </div>
    </Pencere>
  );
}

function TeslimPenceresi({ s, d, tur, kapat, kaydedildi }: { s: SeferDetay; d: SeferDuragi; tur: 'teslim' | 'edilemedi'; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [alan, setAlan] = useState('');
  const [neden, setNeden] = useState<string>(TESLIM_EDILEMEDI_NEDENLERI[0]);
  const [notlar, setNotlar] = useState('');
  return (
    <Pencere baslik={`${d.cariUnvan} · ${tur === 'teslim' ? 'teslim' : 'teslim edilemedi'}`} acik kapat={kapat} kaydetYazi={tur === 'teslim' ? 'Teslim edildi' : 'Kaydet'} onKaydet={async () => {
      const k = await konumAl();
      if (tur === 'teslim') await api.tmsDurakTeslim(firmaId, s.id, d.id, { teslimAlan: alan, notlar: notlar || undefined, ...k });
      else await api.tmsDurakTeslimEdilemedi(firmaId, s.id, d.id, { neden, notlar: notlar || undefined });
      kaydedildi();
    }}>
      <div className="izgara">
        {tur === 'teslim' ? <label>Teslim alan<input id="teslim-alan" required autoFocus value={alan} onChange={(e) => setAlan(e.target.value)} /></label>
          : <label>Neden<select id="teslim-neden" value={neden} onChange={(e) => setNeden(e.target.value)}>{TESLIM_EDILEMEDI_NEDENLERI.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>}
        <label>Not<input id="teslim-not" value={notlar} onChange={(e) => setNotlar(e.target.value)} /></label>
      </div>
      {tur === 'edilemedi' && <p className="not">Mal araçla depoya döner; sevkiyat "yolda" kalır. Satış iade irsaliyesiyle geri alın ya da yeniden teslim için not düşün.</p>}
    </Pencere>
  );
}

// ------------------------------------------------------------------ Araçlar

export function TmsAraclar() {
  const { api, firmaId, izin } = useBaglam();
  const { veri, hata, yenile } = useVeri(() => api.tmsAraclar(firmaId), [firmaId]);
  const [duzenle, setDuzenle] = useState<TmsArac | 'yeni'>();
  const yaz = izin('siparis.yaz');
  return (
    <>
      <SayfaSerit ikon="kamyon" baslik="Araçlar" sayi={veri && `${veri.length} araç`}>{yaz && <button className="ana" onClick={() => setDuzenle('yeni')}><Ikon ad="arti" />Araç ekle</button>}</SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (veri.length === 0 ? <p className="bos">Henüz araç yok.</p> : (
        <section className="panel"><div className="scroll"><table className="stack veri-izgara">
          <thead><tr><th>Plaka</th><th>Tip / sahiplik</th><th>Şoför</th><th className="s">Kapasite</th><th className="s">Km</th><th>Belgeler</th><th>Durum</th></tr></thead>
          <tbody>{veri.map((a) => (
            <tr key={a.id} className={yaz ? 'tik' : ''} onClick={() => yaz && setDuzenle(a)}>
              <td data-l="Plaka"><span className="plaka">{a.plaka}</span>{a.ad && <div className="kod">{a.ad}</div>}</td>
              <td data-l="Tip">{a.tip ?? '—'}{a.sogutmali && <span className="etiket durum mavi">Soğutmalı</span>}<div className="kod">{ARAC_SAHIPLIK[a.sahiplik]}{a.taseronUnvan && ` · ${a.taseronUnvan}`}</div></td>
              <td data-l="Şoför">{a.soforAdi ?? '—'}</td>
              <td data-l="Kapasite" className="s">{a.kapasiteKg ? `${miktar(a.kapasiteKg)} kg` : '—'}{a.kapasiteM3 ? <div className="kod">{miktar(a.kapasiteM3)} m³</div> : null}</td>
              <td data-l="Km" className="s">{miktar(a.km)}{a.yakitTuketimi ? <div className="kod">{miktar(a.yakitTuketimi)} L/100</div> : null}</td>
              <td data-l="Belgeler">{a.uyarilar?.length ? a.uyarilar.map((u) => <span key={u.belge} className={`etiket durum ${u.durum === 'gecti' ? 'v' : 'sari'}`}>{u.belge} {u.kalanGun < 0 ? 'geçti' : `${u.kalanGun} gün`}</span>) : <span className="etiket durum yesil">Güncel</span>}</td>
              <td data-l="Durum">{!a.aktif ? <span className="etiket durum soluk">Pasif</span> : a.aktifSefer ? <span className="etiket durum sari">{a.aktifSefer}</span> : <span className="etiket durum yesil">Müsait</span>}</td>
            </tr>))}</tbody>
        </table></div></section>
      ))}
      {duzenle && <AracPenceresi a={duzenle === 'yeni' ? undefined : duzenle} kapat={() => setDuzenle(undefined)} kaydedildi={yenile} />}
    </>
  );
}

function AracPenceresi({ a, kapat, kaydedildi }: { a?: TmsArac; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const { veri: soforler } = useVeri(() => api.tmsSoforler(firmaId), [firmaId]);
  const { veri: cariler } = useVeri(() => api.cariler(firmaId), [firmaId]);
  const [f, setF] = useState({ plaka: a?.plaka ?? '', ad: a?.ad ?? '', tip: a?.tip ?? '', sahiplik: (a?.sahiplik ?? 'oz') as AracSahiplik, taseronCariId: a?.taseronCariId ?? '',
    kapasiteKg: sayiYaz(a?.kapasiteKg), kapasiteM3: sayiYaz(a?.kapasiteM3), kapasitePalet: sayiYaz(a?.kapasitePalet), yakitTuketimi: sayiYaz(a?.yakitTuketimi), km: sayiYaz(a?.km ?? 0),
    muayeneBitis: a?.muayeneBitis ?? '', sigortaBitis: a?.sigortaBitis ?? '', kaskoBitis: a?.kaskoBitis ?? '', sogutmali: a?.sogutmali ?? false, soforId: a?.soforId ?? '', aktif: a?.aktif ?? true });
  type Metin = Exclude<keyof typeof f, 'sogutmali' | 'aktif' | 'sahiplik'>;
  const al = (k: Metin) => ({ id: `arac-${k}`, value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Pencere genis baslik={a ? `${a.plaka} aracı` : 'Yeni araç'} acik kapat={kapat} onKaydet={async () => {
      await api.tmsAracKaydet(firmaId, { plaka: f.plaka, ad: f.ad || null, tip: f.tip || null, sahiplik: f.sahiplik, taseronCariId: f.taseronCariId || null,
        kapasiteKg: bosSayi(f.kapasiteKg) ?? null, kapasiteM3: bosSayi(f.kapasiteM3) ?? null, kapasitePalet: bosSayi(f.kapasitePalet) ?? null, yakitTuketimi: bosSayi(f.yakitTuketimi) ?? null,
        km: bosSayi(f.km) ?? 0, muayeneBitis: f.muayeneBitis || null, sigortaBitis: f.sigortaBitis || null, kaskoBitis: f.kaskoBitis || null, sogutmali: f.sogutmali,
        soforId: f.soforId || null, aktif: f.aktif }, a?.id);
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Plaka<input required placeholder="34 ABC 123" autoCapitalize="characters" {...al('plaka')} /></label>
        <label>Ad<input {...al('ad')} /></label>
        <label>Tip<select {...al('tip')}><option value="">—</option>{ARAC_TIPLERI.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
        <label>Sahiplik<select id="arac-sahiplik" value={f.sahiplik} onChange={(e) => setF((x) => ({ ...x, sahiplik: e.target.value as AracSahiplik }))}>
          {Object.entries(ARAC_SAHIPLIK).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {f.sahiplik === 'taseron' && <label>Nakliyeci (cari)<select required {...al('taseronCariId')}><option value="">Seçin</option>
          {(cariler ?? []).filter((c) => c.aktif).map((c) => <option key={c.id} value={c.id}>{c.kod} · {c.unvan}</option>)}</select></label>}
        <label>Varsayılan şoför<select {...al('soforId')}><option value="">—</option>{(soforler ?? []).filter((s) => s.aktif).map((s) => <option key={s.id} value={s.id}>{s.adSoyad}</option>)}</select></label>
        <label>Kapasite (kg)<input inputMode="decimal" {...al('kapasiteKg')} /></label>
        <label>Hacim (m³)<input inputMode="decimal" {...al('kapasiteM3')} /></label>
        <label>Palet<input inputMode="numeric" {...al('kapasitePalet')} /></label>
        <label>Yakıt tüketimi (L/100 km)<input inputMode="decimal" {...al('yakitTuketimi')} /></label>
        <label>Km<input inputMode="decimal" {...al('km')} /></label>
        <label>Muayene bitişi<input type="date" {...al('muayeneBitis')} /></label>
        <label>Trafik sigortası bitişi<input type="date" {...al('sigortaBitis')} /></label>
        <label>Kasko bitişi<input type="date" {...al('kaskoBitis')} /></label>
      </div>
      <label className="kutu"><input type="checkbox" checked={f.sogutmali} onChange={(e) => setF((x) => ({ ...x, sogutmali: e.target.checked }))} />Soğutmalı (frigorifik)</label>
      <label className="kutu"><input type="checkbox" checked={f.aktif} onChange={(e) => setF((x) => ({ ...x, aktif: e.target.checked }))} />Kullanımda</label>
    </Pencere>
  );
}

// ------------------------------------------------------------------ Şoförler

export function TmsSoforler() {
  const { api, firmaId, izin } = useBaglam();
  const { veri, hata, yenile } = useVeri(() => api.tmsSoforler(firmaId), [firmaId]);
  const [duzenle, setDuzenle] = useState<Sofor | 'yeni'>();
  const yaz = izin('siparis.yaz');
  return (
    <>
      <SayfaSerit ikon="cariler" baslik="Şoförler" sayi={veri && `${veri.length} şoför`}>{yaz && <button className="ana" onClick={() => setDuzenle('yeni')}><Ikon ad="arti" />Şoför ekle</button>}</SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (veri.length === 0 ? <p className="bos">Henüz şoför yok.</p> : (
        <section className="panel"><div className="scroll"><table className="stack veri-izgara">
          <thead><tr><th>Ad soyad</th><th>Telefon</th><th>Ehliyet</th><th>Belgeler</th><th className="s">Sefer</th><th>Durum</th></tr></thead>
          <tbody>{veri.map((s) => (
            <tr key={s.id} className={yaz ? 'tik' : ''} onClick={() => yaz && setDuzenle(s)}>
              <td data-l="Ad"><b>{s.adSoyad}</b>{!s.tckn && <div className="kod">TCKN eksik (e-İrsaliye için gerekli)</div>}</td>
              <td data-l="Telefon">{s.telefon ?? '—'}</td>
              <td data-l="Ehliyet">{s.ehliyetSinifi ?? '—'}{s.ehliyetBitis && <div className="kod">{tarih(s.ehliyetBitis)}</div>}</td>
              <td data-l="Belgeler">{s.uyarilar?.length ? s.uyarilar.map((u) => <span key={u.belge} className={`etiket durum ${u.durum === 'gecti' ? 'v' : 'sari'}`}>{u.belge} {u.kalanGun < 0 ? 'geçti' : `${u.kalanGun} gün`}</span>) : <span className="etiket durum yesil">Güncel</span>}</td>
              <td data-l="Sefer" className="s">{s.seferSayisi ?? 0}</td>
              <td data-l="Durum">{!s.aktif ? <span className="etiket durum soluk">Pasif</span> : s.aktifSefer ? <span className="etiket durum sari">{s.aktifSefer}</span> : <span className="etiket durum yesil">Müsait</span>}</td>
            </tr>))}</tbody>
        </table></div></section>
      ))}
      {duzenle && <SoforPenceresi s={duzenle === 'yeni' ? undefined : duzenle} kapat={() => setDuzenle(undefined)} kaydedildi={yenile} />}
    </>
  );
}

function SoforPenceresi({ s, kapat, kaydedildi }: { s?: Sofor; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [f, setF] = useState({ adSoyad: s?.adSoyad ?? '', tckn: s?.tckn ?? '', telefon: s?.telefon ?? '', ehliyetSinifi: s?.ehliyetSinifi ?? '', ehliyetNo: s?.ehliyetNo ?? '',
    ehliyetBitis: s?.ehliyetBitis ?? '', srcBitis: s?.srcBitis ?? '', psikoteknikBitis: s?.psikoteknikBitis ?? '', gunlukHarcirah: sayiYaz(s?.gunlukHarcirah ?? 0), aktif: s?.aktif ?? true });
  const al = (k: Exclude<keyof typeof f, 'aktif'>) => ({ id: `sofor-${k}`, value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Pencere baslik={s ? s.adSoyad : 'Yeni şoför'} acik kapat={kapat} onKaydet={async () => {
      await api.tmsSoforKaydet(firmaId, { adSoyad: f.adSoyad, tckn: f.tckn || null, telefon: f.telefon || null, ehliyetSinifi: f.ehliyetSinifi || null, ehliyetNo: f.ehliyetNo || null,
        ehliyetBitis: f.ehliyetBitis || null, srcBitis: f.srcBitis || null, psikoteknikBitis: f.psikoteknikBitis || null, gunlukHarcirah: bosSayi(f.gunlukHarcirah) ?? 0, aktif: f.aktif }, s?.id);
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Ad soyad<input required {...al('adSoyad')} /></label>
        <label>T.C. kimlik no<input inputMode="numeric" maxLength={11} {...al('tckn')} /></label>
        <label>Telefon<input type="tel" {...al('telefon')} /></label>
        <label>Ehliyet sınıfı<select {...al('ehliyetSinifi')}><option value="">—</option>{EHLIYET_SINIFLARI.map((e) => <option key={e} value={e}>{e}</option>)}</select></label>
        <label>Ehliyet no<input {...al('ehliyetNo')} /></label>
        <label>Ehliyet bitişi<input type="date" {...al('ehliyetBitis')} /></label>
        <label>SRC bitişi<input type="date" {...al('srcBitis')} /></label>
        <label>Psikoteknik bitişi<input type="date" {...al('psikoteknikBitis')} /></label>
        <label>Günlük harcırah (TL)<input inputMode="decimal" {...al('gunlukHarcirah')} /></label>
      </div>
      <label className="kutu"><input type="checkbox" checked={f.aktif} onChange={(e) => setF((x) => ({ ...x, aktif: e.target.checked }))} />Çalışıyor</label>
    </Pencere>
  );
}

// ------------------------------------------------------------------ Tarifeler

export function TmsTarifeler() {
  const { api, firmaId, izin } = useBaglam();
  const { veri, hata, yenile } = useVeri(() => api.tmsTarifeler(firmaId), [firmaId]);
  const [duzenle, setDuzenle] = useState<NavlunTarifeKaydi | 'yeni'>();
  const yaz = izin('siparis.yaz');
  return (
    <>
      <SayfaSerit ikon="para" baslik="Navlun tarifeleri" sayi={veri && `${veri.length} tarife`}>{yaz && <button className="ana" onClick={() => setDuzenle('yeni')}><Ikon ad="arti" />Tarife ekle</button>}</SayfaSerit>
      <p className="not">Taşeron ya da kiralık araç bedeli: sabit + km + kg + desi + durak ücreti, en az asgari ücret. Nakliyeciye bağlı tarife, o nakliyecinin aracıyla planlanan sefere kendiliğinden atanır.</p>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (veri.length === 0 ? <p className="bos">Tarife yok.</p> : (
        <section className="panel"><div className="scroll"><table className="stack veri-izgara">
          <thead><tr><th>Tarife</th><th>Nakliyeci</th><th className="s">Sabit</th><th className="s">Km</th><th className="s">Kg</th><th className="s">Desi</th><th className="s">Durak</th><th className="s">Asgari</th></tr></thead>
          <tbody>{veri.map((t) => (
            <tr key={t.id} className={`${yaz ? 'tik' : ''} ${t.aktif ? '' : 'soluk'}`} onClick={() => yaz && setDuzenle(t)}>
              <td data-l="Tarife"><b>{t.ad}</b></td><td data-l="Nakliyeci">{t.taseronUnvan ?? 'Genel'}</td>
              <td data-l="Sabit" className="s">{tl(t.sabitUcret)}</td><td data-l="Km" className="s">{tl(t.kmUcreti)}</td><td data-l="Kg" className="s">{tl(t.kgUcreti)}</td>
              <td data-l="Desi" className="s">{tl(t.desiUcreti)}</td><td data-l="Durak" className="s">{tl(t.durakUcreti)}</td><td data-l="Asgari" className="s">{tl(t.asgariUcret)}</td>
            </tr>))}</tbody>
        </table></div></section>
      ))}
      {duzenle && <TarifePenceresi t={duzenle === 'yeni' ? undefined : duzenle} kapat={() => setDuzenle(undefined)} kaydedildi={yenile} />}
    </>
  );
}

function TarifePenceresi({ t, kapat, kaydedildi }: { t?: NavlunTarifeKaydi; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const { veri: cariler } = useVeri(() => api.cariler(firmaId), [firmaId]);
  const [f, setF] = useState({ ad: t?.ad ?? '', taseronCariId: t?.taseronCariId ?? '', sabitUcret: sayiYaz(t?.sabitUcret ?? 0), kmUcreti: sayiYaz(t?.kmUcreti ?? 0), kgUcreti: sayiYaz(t?.kgUcreti ?? 0),
    desiUcreti: sayiYaz(t?.desiUcreti ?? 0), durakUcreti: sayiYaz(t?.durakUcreti ?? 0), asgariUcret: sayiYaz(t?.asgariUcret ?? 0), aktif: t?.aktif ?? true });
  const al = (k: Exclude<keyof typeof f, 'aktif'>) => ({ id: `tarife-${k}`, value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Pencere baslik={t ? t.ad : 'Yeni tarife'} acik kapat={kapat} onKaydet={async () => {
      await api.tmsTarifeKaydet(firmaId, { ad: f.ad, taseronCariId: f.taseronCariId || null, sabitUcret: bosSayi(f.sabitUcret) ?? 0, kmUcreti: bosSayi(f.kmUcreti) ?? 0,
        kgUcreti: bosSayi(f.kgUcreti) ?? 0, desiUcreti: bosSayi(f.desiUcreti) ?? 0, durakUcreti: bosSayi(f.durakUcreti) ?? 0, asgariUcret: bosSayi(f.asgariUcret) ?? 0, aktif: f.aktif }, t?.id);
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Ad<input required {...al('ad')} /></label>
        <label>Nakliyeci<select {...al('taseronCariId')}><option value="">Genel</option>{(cariler ?? []).filter((c) => c.aktif).map((c) => <option key={c.id} value={c.id}>{c.kod} · {c.unvan}</option>)}</select></label>
        <label>Sabit ücret<input inputMode="decimal" {...al('sabitUcret')} /></label>
        <label>Km ücreti<input inputMode="decimal" {...al('kmUcreti')} /></label>
        <label>Kg ücreti<input inputMode="decimal" {...al('kgUcreti')} /></label>
        <label>Desi ücreti<input inputMode="decimal" {...al('desiUcreti')} /></label>
        <label>Durak ücreti<input inputMode="decimal" {...al('durakUcreti')} /></label>
        <label>Asgari ücret<input inputMode="decimal" {...al('asgariUcret')} /></label>
      </div>
      <label className="kutu"><input type="checkbox" checked={f.aktif} onChange={(e) => setF((x) => ({ ...x, aktif: e.target.checked }))} />Kullanımda</label>
    </Pencere>
  );
}

// ------------------------------------------------------------------ Maliyet raporu

export function TmsMaliyet() {
  const { api, firmaId, git } = useBaglam();
  const ayBasi = bugun().slice(0, 8) + '01';
  const [aralik, setAralik] = useState({ baslangic: ayBasi, bitis: bugun() });
  const { veri: r, hata } = useVeri(() => api.tmsMaliyetRaporu(firmaId, aralik), [firmaId, aralik.baslangic, aralik.bitis]);
  return (
    <>
      <SayfaSerit ikon="rapor" baslik="Navlun maliyet raporu">
        <label className="filtre-secici">Başlangıç<input type="date" value={aralik.baslangic} onChange={(e) => setAralik((x) => ({ ...x, baslangic: e.target.value }))} /></label>
        <label className="filtre-secici">Bitiş<input type="date" value={aralik.bitis} onChange={(e) => setAralik((x) => ({ ...x, bitis: e.target.value }))} /></label>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!r && !hata} />
      {r && (
        <>
          <div className="rakamlar">
            <div><span className="rakam-ikon"><Ikon ad="kamyon" /></span><b>{r.toplam.sefer}</b><span>Tamamlanan sefer · {miktar(Math.round(r.toplam.km))} km</span></div>
            <div><span className="rakam-ikon v"><Ikon ad="para" /></span><b>{tl(r.toplam.maliyet)}</b><span>Toplam taşıma maliyeti</span></div>
            <div><span className="rakam-ikon"><Ikon ad="konum" /></span><b>{r.toplam.kmBasina != null ? tl(r.toplam.kmBasina) : '—'}</b><span>Km başına · {r.toplam.kgBasina != null ? `${tl(r.toplam.kgBasina)}/kg` : '—'}</span></div>
            <div><span className="rakam-ikon iyi"><Ikon ad="onay" /></span><b>{r.toplam.teslimOrani != null ? `%${miktar(r.toplam.teslimOrani)}` : '—'}</b><span>Teslim oranı · {r.toplam.teslim}/{r.toplam.durak} durak</span></div>
          </div>
          <div className="detay-iki">
            <section className="panel">
              <h2>Seferler</h2>
              {r.seferler.length === 0 ? <p className="bos">Bu aralıkta tamamlanan sefer yok.</p> : (
                <div className="scroll"><table className="stack veri-izgara sik">
                  <thead><tr><th>Sefer</th><th>Araç</th><th className="s">Km</th><th className="s">Kg</th><th className="s">Durak</th><th className="s">Maliyet</th></tr></thead>
                  <tbody>{r.seferler.map((s) => (
                    <tr key={s.id} className="tik" onClick={() => git(`tms-sefer-${s.id}`)}>
                      <td data-l="Sefer"><b>{s.no}</b><div className="kod">{tarih(s.tarih)}</div></td>
                      <td data-l="Araç"><span className="plaka">{s.plaka}</span>{s.soforAdi && <div className="kod">{s.soforAdi}</div>}</td>
                      <td data-l="Km" className="s">{s.km != null ? miktar(s.km) : '—'}</td><td data-l="Kg" className="s">{miktar(s.kg)}</td>
                      <td data-l="Durak" className="s">{s.teslim}/{s.durak}</td><td data-l="Maliyet" className="s">{s.maliyet != null ? tl(s.maliyet) : '—'}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </section>
            <section className="panel">
              <h2>Müşteri bazında</h2>
              {r.cariler.length === 0 ? <p className="bos">Veri yok.</p> : (
                <div className="scroll"><table className="stack veri-izgara sik">
                  <thead><tr><th>Müşteri</th><th className="s">Sevkiyat</th><th className="s">Maliyet</th><th className="s">Sipariş tutarı</th><th className="s">Oran</th></tr></thead>
                  <tbody>{r.cariler.map((c) => (
                    <tr key={c.cariId}>
                      <td data-l="Müşteri">{c.unvan}</td><td data-l="Sevkiyat" className="s">{c.sevkiyat}</td><td data-l="Maliyet" className="s">{tl(c.maliyet)}</td>
                      <td data-l="Sipariş" className="s">{tl(c.siparisTutari)}</td>
                      <td data-l="Oran" className="s">{c.siparisTutari > 0 ? `%${miktar(Math.round((c.maliyet / c.siparisTutari) * 1000) / 10)}` : '—'}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Ayarlar

export function TmsAyarlar() {
  const { api, firmaId, izin } = useBaglam();
  const { veri: a, hata } = useVeri(() => api.tmsAyar(firmaId), [firmaId]);
  const { veri: depolar, yenile: depoYenile } = useVeri(() => api.tmsDepolar(firmaId), [firmaId]);
  const { veri: cariler, yenile: cariYenile } = useVeri(() => api.cariler(firmaId), [firmaId]);
  const yaz = izin('siparis.yaz');
  return (
    <>
      <SayfaSerit ikon="ayarlar" baslik="Taşıma ayarları" />
      <Durum hata={hata} yukleniyor={!a && !hata} />
      {a && <AyarFormu a={a} yaz={yaz} />}
      <section className="panel">
        <h2>Depo konumları</h2>
        <p className="not">Rota mesafesi depo ve müşteri konumundan hesaplanır. Koordinat girilmezse il merkezi kullanılır (yaklaşık).</p>
        <div className="scroll"><table className="stack veri-izgara sik">
          <thead><tr><th>Depo</th><th>İl</th><th>Enlem</th><th>Boylam</th><th /></tr></thead>
          <tbody>{(depolar ?? []).map((d) => <KonumSatiri key={d.id} ad={`${d.kod} · ${d.ad}`} il={d.il} enlem={d.enlem} boylam={d.boylam} yaz={yaz} ilDuzenlenir
            kaydet={async (g) => { await api.tmsDepoKonum(firmaId, d.id, g); depoYenile(); }} />)}</tbody>
        </table></div>
      </section>
      <section className="panel">
        <h2>Müşteri konumları</h2>
        <div className="scroll"><table className="stack veri-izgara sik">
          <thead><tr><th>Müşteri</th><th>İl</th><th>Enlem</th><th>Boylam</th><th /></tr></thead>
          <tbody>{(cariler ?? []).filter((c) => c.tur !== 'tedarikci' && c.aktif).map((c) => {
            const k = c as typeof c & { enlem?: number | null; boylam?: number | null };
            return <KonumSatiri key={c.id} ad={`${c.kod} · ${c.unvan}`} il={c.il ?? null} enlem={k.enlem ?? null} boylam={k.boylam ?? null} yaz={yaz}
              kaydet={async (g) => { await api.tmsCariKonum(firmaId, c.id, { enlem: g.enlem, boylam: g.boylam }); cariYenile(); }} />;
          })}</tbody>
        </table></div>
      </section>
    </>
  );
}

function AyarFormu({ a, yaz }: { a: TmsAyari; yaz: boolean }) {
  const { api, firmaId } = useBaglam();
  const [f, setF] = useState({ yakitFiyati: sayiYaz(a.yakitFiyati), yolKatsayisi: sayiYaz(a.yolKatsayisi), ortalamaHiz: sayiYaz(a.ortalamaHiz), durakSuresi: String(a.durakSuresi),
    dagitimYontemi: a.dagitimYontemi, depoyaDonus: a.depoyaDonus, kapasiteAsimiEngelle: a.kapasiteAsimiEngelle });
  const [mesaj, setMesaj] = useState<{ iyi: boolean; metin: string }>();
  const al = (k: 'yakitFiyati' | 'yolKatsayisi' | 'ortalamaHiz' | 'durakSuresi') => ({ id: `tmsayar-${k}`, value: f[k], disabled: !yaz, onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <section className="panel panel-form">
      <h2>Rota ve maliyet</h2>
      <div className="izgara">
        <label>Yakıt fiyatı (TL/L)<input inputMode="decimal" {...al('yakitFiyati')} /></label>
        <label>Yol katsayısı<input inputMode="decimal" title="Kuş uçuşu mesafeyi karayolu mesafesine çeviren çarpan" {...al('yolKatsayisi')} /></label>
        <label>Ortalama hız (km/sa)<input inputMode="decimal" {...al('ortalamaHiz')} /></label>
        <label>Durak süresi (dk)<input inputMode="numeric" {...al('durakSuresi')} /></label>
        <label>Maliyet dağıtımı<select id="tmsayar-dagitim" disabled={!yaz} value={f.dagitimYontemi} onChange={(e) => setF((x) => ({ ...x, dagitimYontemi: e.target.value as DagitimYontemi }))}>
          {Object.entries(DAGITIM_YONTEMLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <label className="kutu"><input type="checkbox" disabled={!yaz} checked={f.depoyaDonus} onChange={(e) => setF((x) => ({ ...x, depoyaDonus: e.target.checked }))} />Rota depoya dönüşü içersin</label>
      <label className="kutu"><input type="checkbox" disabled={!yaz} checked={f.kapasiteAsimiEngelle} onChange={(e) => setF((x) => ({ ...x, kapasiteAsimiEngelle: e.target.checked }))} />Araç kapasitesi aşılırsa seferi engelle</label>
      {mesaj && <p className={mesaj.iyi ? 'iyi-not' : 'hata'} role="status">{mesaj.metin}</p>}
      {yaz && <div className="dugmeler"><button className="ana" onClick={async () => {
        try {
          await api.tmsAyarKaydet(firmaId, { yakitFiyati: sayiOku(f.yakitFiyati) || 0, yolKatsayisi: sayiOku(f.yolKatsayisi), ortalamaHiz: sayiOku(f.ortalamaHiz), durakSuresi: Number(f.durakSuresi) || 0,
            dagitimYontemi: f.dagitimYontemi, depoyaDonus: f.depoyaDonus, kapasiteAsimiEngelle: f.kapasiteAsimiEngelle });
          setMesaj({ iyi: true, metin: 'Kaydedildi.' });
        } catch (e) { setMesaj({ iyi: false, metin: hataMesaji(e) }); }
      }}><Ikon ad="kaydet" />Kaydet</button></div>}
    </section>
  );
}

function KonumSatiri({ ad, il, enlem, boylam, yaz, ilDuzenlenir, kaydet }: {
  ad: string; il: string | null; enlem: number | null; boylam: number | null; yaz: boolean; ilDuzenlenir?: boolean; kaydet: (g: { enlem?: number; boylam?: number; il?: string }) => Promise<void>;
}) {
  const [f, setF] = useState({ il: il ?? '', enlem: sayiYaz(enlem), boylam: sayiYaz(boylam) });
  const [durum, setDurum] = useState<string>();
  const degisti = f.il !== (il ?? '') || f.enlem !== sayiYaz(enlem) || f.boylam !== sayiYaz(boylam);
  const ilBilinir = !!f.il && !!IL_MERKEZLERI[f.il.toLocaleLowerCase('tr')];
  return (
    <tr>
      <td data-l="Ad">{ad}</td>
      <td data-l="İl">{ilDuzenlenir && yaz ? <input aria-label="İl" value={f.il} onChange={(e) => setF((x) => ({ ...x, il: e.target.value }))} /> : (il ?? '—')}
        {f.il && !ilBilinir && !f.enlem && <div className="kod kotu">İl tanınmadı</div>}</td>
      <td data-l="Enlem"><input aria-label="Enlem" inputMode="decimal" disabled={!yaz} placeholder={ilBilinir ? 'il merkezi' : ''} value={f.enlem} onChange={(e) => setF((x) => ({ ...x, enlem: e.target.value }))} /></td>
      <td data-l="Boylam"><input aria-label="Boylam" inputMode="decimal" disabled={!yaz} value={f.boylam} onChange={(e) => setF((x) => ({ ...x, boylam: e.target.value }))} /></td>
      <td>{yaz && degisti && <button onClick={async () => {
        try { await kaydet({ enlem: bosSayi(f.enlem), boylam: bosSayi(f.boylam), il: f.il || undefined }); setDurum(undefined); } catch (e) { setDurum(hataMesaji(e)); }
      }}>Kaydet</button>}{durum && <div className="kod kotu">{durum}</div>}</td>
    </tr>
  );
}

export function TmsSayfasi({ rota }: { rota: string }): ReactNode {
  if (rota.startsWith('tms-sefer-')) return <TmsSeferDetay key={rota} id={rota.slice(10)} />;
  switch (rota) {
    case 'tms-seferler': return <TmsSeferler />;
    case 'tms-planla': return <TmsPlanla />;
    case 'tms-araclar': return <TmsAraclar />;
    case 'tms-soforler': return <TmsSoforler />;
    case 'tms-tarifeler': return <TmsTarifeler />;
    case 'tms-uyarilar': return <TmsUyarilar />;
    case 'tms-maliyet': return <TmsMaliyet />;
    case 'tms-ayarlar': return <TmsAyarlar />;
    default: return <TmsTakip />;
  }
}
