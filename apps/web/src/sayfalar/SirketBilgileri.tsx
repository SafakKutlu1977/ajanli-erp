/**
 * Sistem › Şirket Bilgileri: ERP'yi kullanan merkez şirketin künyesi (Desen düzeninde).
 * Franchise şubeleri burada değil, merkezde cari kart olarak tutulur.
 * Kayıt düzenleme kipinde yapılır: Düzenle (F4) → Kaydet (F2) / Vazgeç (Ctrl+Esc).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HESAP_DOVIZLERI, SIRKET_DURUMLARI, adresBirlestir, type SirketKunye } from '@erp/ortak';
import type { SirketBilgileri, SirketBilgileriGirdisi } from '../api/tipler';
import { Ikon } from '../bilesenler/Ikon';
import { onayla } from '../bilesenler/Onay';
import { Durum, hataMesaji } from '../bilesenler/ortak';
import { useBaglam } from '../baglam';
import { OzelAlanlar } from './CariKarti';

type Sekme = 'bilgiler' | 'dokumanlar' | 'ozel';
type Form = SirketBilgileriGirdisi;
type MetinAlani = 'unvan' | 'vergiNo' | 'vergiDairesi' | 'il' | 'ilce' | 'telefon' | 'eposta' | 'web' | 'iban';
type KunyeMetni = Exclude<keyof SirketKunye, 'earsivImza' | 'ozelAlanlar' | 'dokumanlar'>;

const LOGO_AZAMI = 300 * 1024;
const DOKUMAN_AZAMI = 500 * 1024;

const formaCevir = (s: SirketBilgileri): Form => {
  const { tur: _t, adres, ...g } = s;
  const kunye = { ...s.kunye };
  // Eski kayıtlarda adres tek satırdı; parçalar boşsa cadde alanında göster.
  if (adres && !adresBirlestir(kunye)) kunye.cadde = adres;
  return { ...g, kunye };
};

const dosyaOku = (f: File) => new Promise<string>((ok, hata) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result)); r.onerror = () => hata(new Error('Dosya okunamadı.'));
  r.readAsDataURL(f);
});

export function SirketBilgileriSayfasi() {
  const { api, firmaId, izin, git } = useBaglam();
  const yazabilir = izin('firma.yaz');
  const [kayit, setKayit] = useState<SirketBilgileri>();
  const [g, setG] = useState<Form>();
  const [duzenle, setDuzenle] = useState(false);
  const [sekme, setSekme] = useState<Sekme>('bilgiler');
  const [hata, setHata] = useState<string>();
  const [yukHata, setYukHata] = useState<string>();
  const [bilgi, setBilgi] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const logoGirdi = useRef<HTMLInputElement>(null);
  const dokGirdi = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let iptal = false;
    api.sirketBilgileri(firmaId).then((s) => { if (!iptal) { setKayit(s); setG(formaCevir(s)); } }).catch((e) => !iptal && setYukHata(hataMesaji(e)));
    return () => { iptal = true; };
  }, [api, firmaId]);

  const degisti = !!kayit && !!g && JSON.stringify(g) !== JSON.stringify(formaCevir(kayit));
  const kilitli = !duzenle;
  const set = (ad: MetinAlani, v: string) => setG((x) => x && { ...x, [ad]: v });
  const kset = (ad: KunyeMetni, v: string) => setG((x) => x && { ...x, kunye: { ...x.kunye, [ad]: v } });
  const iset = (ad: 'adSoyad' | 'tckn' | 'unvan', v: string) => setG((x) => x && { ...x, kunye: { ...x.kunye, earsivImza: { ...x.kunye.earsivImza, [ad]: v } } });

  const duzenleAc = () => { if (yazabilir) { setDuzenle(true); setBilgi(undefined); setHata(undefined); } };
  const kaydet = async () => {
    if (!g || !duzenle || mesgul) return;
    setHata(undefined); setBilgi(undefined);
    if (kayit && (g.unvan.trim() !== kayit.unvan || g.vergiNo.trim() !== kayit.vergiNo)
      && !(await onayla('Şirket adı veya vergi no değişiyor. Bu bilgiler faturalarda, e-Belgelerde ve lisansta kullanılır. Devam edilsin mi?'))) return;
    setMesgul(true);
    try {
      const s = await api.sirketBilgileriKaydet(firmaId, g);
      setKayit(s); setG(formaCevir(s)); setDuzenle(false); setBilgi('Şirket bilgileri kaydedildi.');
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  const vazgec = async () => {
    if (!duzenle) return;
    if (degisti && !(await onayla('Kaydedilmemiş değişiklikler kaybolacak. Vazgeçilsin mi?'))) return;
    if (kayit) setG(formaCevir(kayit));
    setDuzenle(false); setHata(undefined);
  };

  const kisayol = useRef({ kaydet, vazgec, duzenleAc });
  kisayol.current = { kaydet, vazgec, duzenleAc };
  useEffect(() => {
    const dinle = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'F2') { e.preventDefault(); kisayol.current.kaydet(); }
      else if (e.key === 'F4') { e.preventDefault(); kisayol.current.duzenleAc(); }
      else if (e.ctrlKey && e.key === 'Escape') { e.preventDefault(); kisayol.current.vazgec(); }
    };
    addEventListener('keydown', dinle);
    return () => removeEventListener('keydown', dinle);
  }, []);

  const logoSec = async (f?: File) => {
    if (!f || !g) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { setHata('Logo PNG, JPEG ya da WEBP olmalı.'); return; }
    if (f.size > LOGO_AZAMI) { setHata('Logo 300 KB\'ı geçmemeli.'); return; }
    const veri = await dosyaOku(f);
    setG({ ...g, logo: veri }); setHata(undefined);
  };
  const dokumanEkle = async (dosyalar: FileList | null) => {
    if (!dosyalar || !g) return;
    const liste = [...(g.kunye.dokumanlar ?? [])];
    for (const f of [...dosyalar]) {
      if (f.size > DOKUMAN_AZAMI) { setHata(`${f.name}: dosya 500 KB'ı geçmemeli.`); continue; }
      if (liste.length >= 10) { setHata('En fazla 10 doküman eklenebilir.'); break; }
      liste.push({ ad: f.name, tur: f.type || 'application/octet-stream', boyut: f.size, veri: await dosyaOku(f), tarih: new Date().toISOString().slice(0, 10) });
    }
    setG({ ...g, kunye: { ...g.kunye, dokumanlar: liste } });
  };

  if (yukHata) return <Durum hata={yukHata} yukleniyor={false} />;
  if (!g || !kayit) return <Durum yukleniyor />;
  if (kayit.tur === 'franchise') return <Durum hata="Şirket bilgilerini yalnızca merkez düzenler. Franchise şubeleri merkezde cari kart olarak tutulur." yukleniyor={false} />;
  const k = g.kunye;
  const imza = k.earsivImza ?? {};
  const dokSayi = k.dokumanlar?.length ?? 0;
  const ozelSayi = Object.keys(k.ozelAlanlar ?? {}).length;

  const satir = (etiket: ReactNode, girdi: ReactNode, id?: string) => (
    <div className="sb-satir"><label htmlFor={id}>{etiket}</label>{girdi}</div>
  );
  const metin = (ad: MetinAlani, etiket: ReactNode, ek: { zorunlu?: boolean; azami?: number; tip?: string; sayisal?: boolean } = {}) => satir(
    <>{etiket}{ek.zorunlu && <b className="zorunlu"> *</b>}</>,
    <input id={`sb-${ad}`} type={ek.tip ?? 'text'} inputMode={ek.sayisal ? 'numeric' : undefined} maxLength={ek.azami ?? 100} disabled={kilitli}
      value={(g[ad] as string | null) ?? ''} onChange={(e) => set(ad, e.target.value)} />, `sb-${ad}`);
  const kmetin = (ad: KunyeMetni, etiket: ReactNode, ek: { edefter?: boolean; azami?: number; sayisal?: boolean; ipucu?: string } = {}) => satir(
    <>{etiket}{ek.edefter && <b className="edefter" title="e-Defterde de kullanılır"> **</b>}</>,
    <input id={`sb-${ad}`} inputMode={ek.sayisal ? 'numeric' : undefined} maxLength={ek.azami ?? 100} disabled={kilitli} placeholder={ek.ipucu}
      value={(k[ad] as string | undefined) ?? ''} onChange={(e) => kset(ad, e.target.value)} />, `sb-${ad}`);

  return (
    <>
      <div className="kart-duzen sirket-bilgileri">
        <aside className="islemler" aria-label="İşlemler">
          <div className="islem-baslik">İşlemler</div>
          <button className={duzenle ? 'ana' : ''} id="sb-kaydet" onClick={kaydet} disabled={!duzenle || mesgul}><Ikon ad="kaydet" /><span>{mesgul ? 'Kaydediliyor…' : 'Kaydet'}</span><kbd>F2</kbd></button>
          {yazabilir && <button id="sb-duzenle" className={duzenle ? '' : 'ana'} onClick={duzenleAc} disabled={duzenle}><Ikon ad="not" /><span>Düzenle</span><kbd>F4</kbd></button>}
          <button id="sb-vazgec" onClick={vazgec} disabled={!duzenle}><Ikon ad="kapat" /><span>Vazgeç</span><kbd>Ctrl+Esc</kbd></button>
          <div className="islem-baslik ikinci">Bağlantılı ayarlar</div>
          <button onClick={() => git('ebelgeayarlari')}><Ikon ad="fatura" /><span>Fatura ve entegratör</span></button>
          <button onClick={() => git('uyarilar')}><Ikon ad="uyari" /><span>Uyarılar</span></button>
          {!yazabilir && <p className="ipucu kisayollar">Şirket bilgilerini yalnızca yönetici düzenleyebilir.</p>}
        </aside>

        <div className="kart-govde">
          <section className="panel kart-ust sb-ust">
            <div className="sb-logo-kucuk">{g.logo ? <img src={g.logo} alt="" /> : <Ikon ad="firma" boyut={28} />}</div>
            <div>
              <h1>{g.unvan || 'Şirket bilgileri'}</h1>
              <p className="soluk">{k.kisaAd ? `${k.kisaAd} · ` : ''}VKN {g.vergiNo}{g.vergiDairesi ? ` · ${g.vergiDairesi}` : ''} · {kayit.tur === 'merkez' ? 'Merkez' : 'Bağımsız firma'}</p>
            </div>
            <span className={`rozet ${duzenle ? 'uyari' : ''}`}>{duzenle ? 'Düzenleniyor' : 'Görüntüleme'}</span>
          </section>
          {bilgi && <div className="basari" role="status"><Ikon ad="onay" />{bilgi}</div>}
          {hata && <div className="hata" role="alert">{hata}</div>}

          <div className="kart-sekmeler" role="tablist" aria-label="Şirket bilgileri sekmeleri">
            {([['bilgiler', 'Şirket bilgileri', 'firma', 0], ['dokumanlar', 'Dokümanlar', 'not', dokSayi], ['ozel', 'Özel alanlar', 'etiket', ozelSayi]] as const).map(([ad, baslik, ikon, sayi]) => (
              <button key={ad} id={`sb-sekme-${ad}`} role="tab" aria-selected={sekme === ad} className={sekme === ad ? 'secili' : ''} onClick={() => setSekme(ad)}>
                <Ikon ad={ikon} boyut={18} />{baslik}{!!sayi && <span className="sayac">{sayi}</span>}
              </button>
            ))}
          </div>

          <section className="panel kart-icerik" role="tabpanel">
            {sekme === 'bilgiler' && (
              <div className="sb-izgara">
                <div>
                  <h3 className="sb-baslik">Şirket tanımları</h3>
                  {metin('unvan', 'Şirket adı', { zorunlu: true, azami: 250 })}
                  {kmetin('kisaAd', 'Kısa ad')}
                  {metin('vergiNo', 'Vergi no', { zorunlu: true, azami: 11, sayisal: true })}
                  {metin('vergiDairesi', 'Vergi dairesi')}
                  {kmetin('sskNo', 'SSK no', { azami: 30 })}
                  {kmetin('ticaretSicilNo', 'Ticari sicil no', { azami: 30 })}
                  {kmetin('mersisNo', 'MERSİS no', { azami: 16, sayisal: true, ipucu: '16 hane' })}
                  {kmetin('mahalle', 'Mahalle', { edefter: true })}
                  {kmetin('cadde', 'Cadde', { edefter: true })}
                  {kmetin('sokak', 'Sokak', { edefter: true })}
                  <div className="sb-satir"><label htmlFor="sb-binaNo">Bina no</label>
                    <div className="sb-ikili">
                      <input id="sb-binaNo" maxLength={20} disabled={kilitli} value={k.binaNo ?? ''} onChange={(e) => kset('binaNo', e.target.value)} />
                      <label htmlFor="sb-kapiNo">Kapı no</label>
                      <input id="sb-kapiNo" maxLength={20} disabled={kilitli} value={k.kapiNo ?? ''} onChange={(e) => kset('kapiNo', e.target.value)} />
                    </div>
                  </div>
                  {kmetin('binaAdi', 'Bina adı')}
                  {kmetin('postaKodu', 'Posta kodu', { edefter: true, azami: 5, sayisal: true })}
                  {metin('ilce', 'İlçe', { azami: 50 })}
                  {metin('il', 'İl', { azami: 50 })}
                  {satir(<>Telefon<b className="edefter"> **</b></>, <input id="sb-telefon" type="tel" maxLength={40} disabled={kilitli} value={g.telefon ?? ''} onChange={(e) => set('telefon', e.target.value)} />, 'sb-telefon')}
                  {kmetin('fax', <>Fax</>, { edefter: true, azami: 40 })}
                  {satir(<>E-posta<b className="edefter"> **</b></>, <input id="sb-eposta" type="email" maxLength={254} disabled={kilitli} value={g.eposta ?? ''} onChange={(e) => set('eposta', e.target.value)} />, 'sb-eposta')}
                  {satir(<>Web sitesi<b className="edefter"> **</b></>, <input id="sb-web" maxLength={200} disabled={kilitli} value={g.web ?? ''} onChange={(e) => set('web', e.target.value)} />, 'sb-web')}
                  {kmetin('naceKodu', 'NACE kodu', { edefter: true, azami: 10, ipucu: 'ör. 46.39.03' })}

                  <h3 className="sb-baslik">E-Defter tanımları</h3>
                  <p className="ipucu sb-not"><Ikon ad="uyari" boyut={16} />E-Defter bilgilerini yalnızca yönetici düzenleyebilir.</p>
                  {satir('Şirket durumu', <select id="sb-sirketDurumu" disabled={kilitli} value={k.sirketDurumu ?? 'faal'} onChange={(e) => kset('sirketDurumu', e.target.value)}>
                    {SIRKET_DURUMLARI.map(([d, a]) => <option key={d} value={d}>{a}</option>)}
                  </select>, 'sb-sirketDurumu')}
                </div>

                <div>
                  <h3 className="sb-baslik">E-Fatura tanımları</h3>
                  {metin('iban', 'Banka hesabı IBAN', { azami: 40 })}
                  {satir('Hesap döviz türü', <select id="sb-hesapDoviz" disabled={kilitli} value={k.hesapDoviz ?? ''} onChange={(e) => kset('hesapDoviz', e.target.value)}>
                    {HESAP_DOVIZLERI.map(([d, a]) => <option key={d} value={d}>{a}</option>)}
                  </select>, 'sb-hesapDoviz')}
                  {kmetin('efaturaPk', 'E-Fatura PK etiketi', { azami: 200, ipucu: 'urn:mail:pk@...' })}
                  {kmetin('efaturaGb', 'E-Fatura GB etiketi', { azami: 200, ipucu: 'urn:mail:gb@...' })}
                  {kmetin('eirsaliyePk', 'E-İrsaliye PK etiketi', { azami: 200, ipucu: 'urn:mail:...' })}
                  {kmetin('eirsaliyeGb', 'E-İrsaliye GB etiketi', { azami: 200, ipucu: 'urn:mail:...' })}
                  {kmetin('maliMuhurSeriNo', 'Mali mühür seri no')}
                  {kmetin('efaturaIdGrubu', 'E-Fatura ID grubu')}
                  <div className="sb-logo">
                    {g.logo ? <img src={g.logo} alt="Şirket logosu" /> : <span className="soluk">Logo yüklenmemiş</span>}
                    {!kilitli && <div className="sb-logo-dugmeler">
                      <button type="button" className="sade" onClick={() => logoGirdi.current?.click()}><Ikon ad="indir" boyut={16} />Logo seç</button>
                      {g.logo && <button type="button" className="sade" onClick={() => setG({ ...g, logo: null })}><Ikon ad="sil" boyut={16} />Kaldır</button>}
                      <input ref={logoGirdi} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void logoSec(e.target.files?.[0]); e.target.value = ''; }} />
                    </div>}
                  </div>
                  <label className="sb-tam">E-Fatura dip not açıklaması
                    <textarea id="sb-dipNot" rows={3} maxLength={1000} disabled={kilitli} value={k.dipNot ?? ''} onChange={(e) => kset('dipNot', e.target.value)} placeholder="Her e-Faturanın altına yazılacak not" />
                  </label>

                  <h3 className="sb-baslik">E-Arşiv tanımları</h3>
                  <p className="ipucu sb-alt">E-Arşiv yetkili imza bilgileri</p>
                  {satir('Yetkili ad soyad', <input id="sb-imzaAd" maxLength={100} disabled={kilitli} value={imza.adSoyad ?? ''} onChange={(e) => iset('adSoyad', e.target.value)} />, 'sb-imzaAd')}
                  {satir('Yetkili TC kimlik no', <input id="sb-imzaTckn" inputMode="numeric" maxLength={11} disabled={kilitli} value={imza.tckn ?? ''} onChange={(e) => iset('tckn', e.target.value)} />, 'sb-imzaTckn')}
                  {satir('Yetkili unvanı', <input id="sb-imzaUnvan" maxLength={100} disabled={kilitli} value={imza.unvan ?? ''} onChange={(e) => iset('unvan', e.target.value)} />, 'sb-imzaUnvan')}
                </div>

                <div className="sb-dipnot">
                  <p>* Şirket adı veya vergi no değiştiğinde faturalar ve e-Belgeler yeni bilgilerle düzenlenir; lisansınızın güncellenmesi gerekebilir.</p>
                  <p>** Bu bilgiler aynı zamanda e-Defterde kullanılacaktır.</p>
                  <p>Adres alanlarından fatura adresi otomatik oluşur{adresBirlestir(k) ? `: ${adresBirlestir(k)}` : '.'}</p>
                </div>
              </div>
            )}

            {sekme === 'dokumanlar' && (
              <div className="liste-editoru">
                <table className="veri-izgara sik" id="sb-dokumanlar">
                  <thead><tr><th>Doküman</th><th>Tür</th><th className="sayi">Boyut</th><th>Eklenme</th><th /></tr></thead>
                  <tbody>
                    {(k.dokumanlar ?? []).map((d, i) => (
                      <tr key={i}>
                        <td><a href={d.veri} download={d.ad}>{d.ad}</a></td><td>{d.tur}</td><td className="sayi">{(d.boyut / 1024).toFixed(0)} KB</td><td>{d.tarih}</td>
                        <td>{!kilitli && <button type="button" className="sade" aria-label="Sil" onClick={() => setG({ ...g, kunye: { ...k, dokumanlar: k.dokumanlar!.filter((_, j) => j !== i) } })}><Ikon ad="sil" boyut={16} /></button>}</td>
                      </tr>
                    ))}
                    {!dokSayi && <tr><td colSpan={5} className="bos">Doküman yok. Vergi levhası, imza sirküleri, ticaret sicil gazetesi gibi belgeleri ekleyin.</td></tr>}
                  </tbody>
                </table>
                {!kilitli && <>
                  <button type="button" className="sade" onClick={() => dokGirdi.current?.click()}><Ikon ad="arti" boyut={16} />Doküman ekle</button>
                  <input ref={dokGirdi} type="file" multiple hidden onChange={(e) => { void dokumanEkle(e.target.files); e.target.value = ''; }} />
                  <p className="ipucu">Dosya başına en fazla 500 KB, toplam 10 doküman.</p>
                </>}
              </div>
            )}

            {sekme === 'ozel' && (
              <OzelAlanlar key={String(duzenle) + kayit.unvan} deger={k.ozelAlanlar ?? {}} kilitli={kilitli}
                degistir={(o) => setG({ ...g, kunye: { ...k, ozelAlanlar: o } })} />
            )}
          </section>
        </div>
      </div>
    </>
  );
}
