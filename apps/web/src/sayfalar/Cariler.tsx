import { CariSekmeleri } from './Ekstreler';
import { Ikon } from '../bilesenler/Ikon';
import { useState } from 'react';
import type { BelgeTuru, Cari, CariTuru, FiyatGrubu } from '../api/tipler';
import { DegerSuzgeci, SutunSecici, SuzgecCipleri, useIzgaraSuzgeci, useSutunAyari, type IzgaraSutunu, type SutunAyari } from '../bilesenler/IzgaraAraclari';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, hataMesaji, tarih, tl, useForm, useVeri } from '../bilesenler/ortak';

export const CARI_TURLERI: Record<CariTuru, string> = { musteri: 'Müşteri', tedarikci: 'Tedarikçi', her_ikisi: 'Müşteri ve tedarikçi' };
export const BELGE_TURLERI: Record<BelgeTuru, string> = {
  acilis: 'Açılış', fatura: 'Fatura', tahsilat: 'Tahsilat', odeme: 'Ödeme', iade: 'İade', duzeltme: 'Düzeltme',
};

function Bakiye({ n }: { n: number }) {
  if (n === 0) return <span>{tl(0)}</span>;
  return <span className={n > 0 ? 'arti' : 'eksi'}>{tl(Math.abs(n))} {n > 0 ? '(B)' : '(A)'}</span>;
}

const CARI_GIZLI = ['alisFiyatGrubu', 'vergiDairesi', 'eposta', 'ilce', 'adres', 'efatura', 'riskLimiti'];

export function Cariler() {
  const { api, firmaId, git, izin } = useBaglam();
  const [acik, setAcik] = useState(false);
  const [pasif, setPasif] = useState(false);
  const { veri, hata, yenile } = useVeri(() => api.cariler(firmaId), [firmaId]);
  const gruplar = useVeri(() => (acik ? api.fiyatGruplari(firmaId) : Promise.resolve(undefined)), [firmaId, acik]);
  const form = useForm({ kod: '', tur: 'musteri', unvan: '', vergiNo: '', vergiDairesi: '', telefon: '', eposta: '', riskLimiti: '', adres: '', il: '', ilce: '', efaturaMukellefi: false, efaturaEtiket: '', eirsaliyeEtiket: '', satisFiyatGrubuId: '', alisFiyatGrubuId: '' });

  const sutunlar: IzgaraSutunu<Cari>[] = [
    { ad: 'kod', baslik: 'Kod', deger: (c) => c.kod, goster: (c) => <span className="kod">{c.kod}</span> },
    { ad: 'unvan', baslik: 'Unvan', deger: (c) => c.unvan, goster: (c) => <b>{c.unvan}</b> },
    { ad: 'tur', baslik: 'Tür', deger: (c) => CARI_TURLERI[c.tur] },
    { ad: 'satisFiyatGrubu', baslik: 'Satış fiyat grubu', deger: (c) => c.satisFiyatGrubu, goster: (c) => (c.satisFiyatGrubu ? <span className="etiket durum v">{c.satisFiyatGrubu}</span> : '') },
    { ad: 'alisFiyatGrubu', baslik: 'Alış fiyat grubu', deger: (c) => c.alisFiyatGrubu, goster: (c) => (c.alisFiyatGrubu ? <span className="etiket durum v">{c.alisFiyatGrubu}</span> : '') },
    { ad: 'vergiNo', baslik: 'Vergi no', deger: (c) => c.vergiNo, goster: (c) => <span className="kod">{c.vergiNo ?? ''}</span> },
    { ad: 'vergiDairesi', baslik: 'Vergi dairesi', deger: (c) => c.vergiDairesi },
    { ad: 'telefon', baslik: 'Telefon', deger: (c) => c.telefon },
    { ad: 'eposta', baslik: 'E-posta', deger: (c) => c.eposta },
    { ad: 'il', baslik: 'İl', deger: (c) => c.il },
    { ad: 'ilce', baslik: 'İlçe', deger: (c) => c.ilce },
    { ad: 'adres', baslik: 'Adres', deger: (c) => c.adres },
    { ad: 'efatura', baslik: 'e-Fatura', deger: (c) => (c.efaturaMukellefi ? 'e-Fatura' : 'e-Arşiv') },
    { ad: 'riskLimiti', baslik: 'Risk limiti', s: true, deger: (c) => c.riskLimiti, metin: (c) => (c.riskLimiti == null ? '' : tl(c.riskLimiti)), goster: (c) => (c.riskLimiti == null ? '' : tl(c.riskLimiti)) },
    { ad: 'bakiye', baslik: 'Bakiye', s: true, deger: (c) => c.bakiye,
      metin: (c) => (c.bakiye === 0 ? tl(0) : `${tl(Math.abs(c.bakiye))} ${c.bakiye > 0 ? '(B)' : '(A)'}`), goster: (c) => <Bakiye n={c.bakiye} /> },
  ];
  const varsayilan: SutunAyari[] = sutunlar.map((s) => ({ ad: s.ad, gorunur: !CARI_GIZLI.includes(s.ad) }));
  const [ayar, setAyar] = useSutunAyari('erp.cariliste.sutunlar', varsayilan);
  const gorunur = ayar.filter((a) => a.gorunur).map((a) => sutunlar.find((s) => s.ad === a.ad)!).filter(Boolean);
  const sz = useIzgaraSuzgeci(veri ?? [], sutunlar, (c) => pasif || c.aktif);
  const toplam = sz.liste.reduce((t, c) => t + c.bakiye, 0);

  return (
    <>
      <Baslik ikon="cariler" baslik="Cariler" aciklama="Müşteri ve tedarikçi hesapları. (B) borçlu, (A) alacaklı bakiye. Sütun altına yazarak ya da huniden birden çok değer seçerek süzün.">
        {izin('cari.yaz') && <button className="ana" onClick={() => { form.sifirla(); setAcik(true); }}><Ikon ad="arti" />Yeni cari</button>}
      </Baslik>
      <CariSekmeleri aktif="liste" />
      <section className="panel izgara-panel cari-izgara">
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && (
          <>
            <div className="izgara-ust">
              <SutunSecici sutunlar={sutunlar} ayar={ayar} degistir={setAyar} varsayilan={varsayilan} />
              <SuzgecCipleri sutunlar={sutunlar} gorunur={gorunur} secimler={sz.secimler} kaldir={(ad) => sz.setSecimler((m) => ({ ...m, [ad]: undefined }))} />
            </div>
            <div className="scroll izgara-kaydir">
              <table className="veri-izgara">
                <thead>
                  <tr><th className="no">#</th><th className="orta">Aktif</th>{gorunur.map((s) => <th key={s.ad} className={s.s ? 's' : ''}>{s.baslik}</th>)}</tr>
                  <tr className="suzgec">
                    <th className="no"><Ikon ad="ara" boyut={14} /></th>
                    <th><input type="checkbox" aria-label="Pasifleri de göster" title="Pasifleri de göster" checked={pasif} onChange={(e) => setPasif(e.target.checked)} /></th>
                    {gorunur.map((s) => (
                      <th key={s.ad}><div className="suzgec-hucre">
                        <input aria-label={`${s.baslik} süz`} id={`cari-suz-${s.ad}`} value={sz.filtre[s.ad] ?? ''} onChange={(e) => sz.setFiltre({ ...sz.filtre, [s.ad]: e.target.value })} />
                        <DegerSuzgeci baslik={s.baslik} secim={sz.secimler[s.ad]} degerleriGetir={() => sz.degerler(s)}
                          degistir={(x) => sz.setSecimler((m) => ({ ...m, [s.ad]: x }))} />
                      </div></th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sz.liste.map((c, i) => (
                    <tr key={c.id} className={`tik ${c.aktif ? '' : 'soluk'}`} onClick={() => git(`cari-${c.id}`)}>
                      <td className="no">{i + 1}</td>
                      <td className="orta">{c.aktif ? <Ikon ad="onay" boyut={16} /> : ''}</td>
                      {gorunur.map((s) => <td key={s.ad} className={s.s ? 's' : ''}>{s.goster ? s.goster(c) : String(s.deger(c) ?? '')}</td>)}
                    </tr>
                  ))}
                  {sz.liste.length === 0 && <tr><td colSpan={gorunur.length + 2} className="bos">Kayıt bulunamadı.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="izgara-alt">
              <span>{sz.liste.length} / {veri.length} kayıt · Toplam bakiye <b><Bakiye n={toplam} /></b></span>
              {sz.suzguVar && <button className="sade" onClick={sz.temizle}>Süzgeçleri temizle</button>}
            </div>
          </>
        )}
      </section>
      <Pencere baslik="Yeni cari" acik={acik} kapat={() => setAcik(false)} onKaydet={async () => {
        const f = form.f;
        await api.cariEkle(firmaId, {
          kod: f.kod, tur: f.tur as CariTuru, unvan: f.unvan, vergiNo: f.vergiNo || undefined, vergiDairesi: f.vergiDairesi || undefined,
          telefon: f.telefon || undefined, eposta: f.eposta || undefined, riskLimiti: f.riskLimiti ? Number(f.riskLimiti) : undefined,
          adres: f.adres || undefined, il: f.il || undefined, ilce: f.ilce || undefined,
          efaturaMukellefi: f.efaturaMukellefi, efaturaEtiket: f.efaturaMukellefi ? f.efaturaEtiket || undefined : undefined,
          eirsaliyeEtiket: f.efaturaMukellefi ? f.eirsaliyeEtiket || undefined : undefined,
          satisFiyatGrubuId: f.tur !== 'tedarikci' ? f.satisFiyatGrubuId || undefined : undefined,
          alisFiyatGrubuId: f.tur !== 'musteri' ? f.alisFiyatGrubuId || undefined : undefined,
        });
        yenile();
      }}>
        <div className="izgara">
          <label>Kod<input required {...form.alan('kod')} /></label>
          <label>Tür<select {...form.alan('tur')}>{Object.entries(CARI_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <label>Unvan<input required minLength={2} {...form.alan('unvan')} /></label>
        <div className="izgara">
          <label>Vergi / TC kimlik no<input inputMode="numeric" pattern="[0-9]{10,11}" {...form.alan('vergiNo')} /></label>
          <label>Vergi dairesi<input {...form.alan('vergiDairesi')} /></label>
          <label>Telefon<input type="tel" {...form.alan('telefon')} /></label>
          <label>E-posta<input type="email" {...form.alan('eposta')} /></label>
          <label>Risk limiti (TL)<input type="number" min="0" step="0.01" {...form.alan('riskLimiti')} /></label>
          <label>İl<input {...form.alan('il')} /></label>
          <label>İlçe<input {...form.alan('ilce')} /></label>
          {form.f.tur !== 'tedarikci' && <label>Satış fiyat grubu<GrupSecimi tur="satis" gruplar={gruplar.veri} {...form.alan('satisFiyatGrubuId')} /></label>}
          {form.f.tur !== 'musteri' && <label>Alış fiyat grubu<GrupSecimi tur="alis" gruplar={gruplar.veri} {...form.alan('alisFiyatGrubuId')} /></label>}
        </div>
        <label>Adres<input {...form.alan('adres')} /></label>
        <label className="kutu"><input {...form.kutu('efaturaMukellefi')} />e-Fatura mükellefi (değilse e-Arşiv fatura kesilir)</label>
        {form.f.efaturaMukellefi && <label>Posta kutusu etiketi<input placeholder="urn:mail:defaultpk@firma.com.tr" pattern="urn:mail:.+@.+" {...form.alan('efaturaEtiket')} /></label>}
        {form.f.efaturaMukellefi && <label>e-İrsaliye etiketi (boşsa kâğıt irsaliye)<input placeholder="urn:mail:irsaliyepk@firma.com.tr" pattern="urn:mail:.+@.+" {...form.alan('eirsaliyeEtiket')} /></label>}
      </Pencere>
    </>
  );
}

function GrupSecimi({ tur, gruplar, ...p }: { tur: 'satis' | 'alis'; gruplar?: FiyatGrubu[]; id?: string; value: string; onChange: (e: { target: { value: string } }) => void }) {
  return (
    <select {...p}>
      <option value="">Genel fiyat (grup yok)</option>
      {(gruplar ?? []).filter((g) => g.tur === tur && (g.aktif || g.id === p.value)).map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
    </select>
  );
}

export function CariDetay({ cariId }: { cariId: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const [acik, setAcik] = useState(false);
  const [grupAcik, setGrupAcik] = useState(false);
  const gruplar = useVeri(() => (grupAcik ? api.fiyatGruplari(firmaId) : Promise.resolve(undefined)), [firmaId, grupAcik]);
  const grupForm = useForm({ satisFiyatGrubuId: '', alisFiyatGrubuId: '' });
  const { veri, hata, yenile } = useVeri(() => api.cari(firmaId, cariId), [firmaId, cariId]);
  const form = useForm({ tarih: bugun(), belgeTuru: 'fatura', belgeNo: '', aciklama: '', yon: 'borc', tutar: '' });
  const risk = veri?.riskLimiti && veri.bakiye > veri.riskLimiti;
  const [aktiflikHata, setAktiflikHata] = useState<string>();

  return (
    <>
      <div><button className="sade" onClick={() => git('cariler')}>← Cariler</button></div>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <>
          <Baslik ikon="cariler" baslik={veri.unvan} aciklama={<>{!veri.aktif && <span className="etiket durum soluk">Pasif</span>} {veri.kod} · {CARI_TURLERI[veri.tur]}{veri.vergiNo && ` · VKN ${veri.vergiNo}`}{veri.telefon && ` · ${veri.telefon}`}</>}>
            <button onClick={() => git(`cariekstre-${cariId}`)}><Ikon ad="rapor" />Cari ekstresi</button>
            {izin('cari.yaz') && <button title={veri.aktif ? 'Bakiyesi sıfırsa ve açık siparişi yoksa pasife alınır' : 'Cariyi yeniden kullanıma açar'} onClick={async () => {
              if (veri.aktif && !confirm(`${veri.unvan} pasife alınsın mı? Pasif cariye hareket ve sipariş girilemez.`)) return;
              setAktiflikHata(undefined);
              try { await api.cariAktiflik(firmaId, cariId, !veri.aktif); yenile(); } catch (e) { setAktiflikHata(hataMesaji(e)); }
            }}><Ikon ad={veri.aktif ? 'kapat' : 'onay'} />{veri.aktif ? 'Pasife al' : 'Aktif et'}</button>}
            {izin('cari.yaz') && veri.aktif && <button className="ana" onClick={() => { form.sifirla(); setAcik(true); }}><Ikon ad="arti" />Hareket ekle</button>}
          </Baslik>
          {aktiflikHata && <div className="hata" role="alert">{aktiflikHata}</div>}
          <div className="rakamlar">
            <div className={risk ? 'uyari' : ''}><b><Bakiye n={veri.bakiye} /></b><span>Bakiye</span></div>
            <div><b>{tl(veri.hareketler.reduce((t, h) => t + h.borc, 0))}</b><span>Toplam borç</span></div>
            <div><b>{tl(veri.hareketler.reduce((t, h) => t + h.alacak, 0))}</b><span>Toplam alacak</span></div>
            {veri.riskLimiti != null && <div className={risk ? 'uyari' : ''}><b>{tl(veri.riskLimiti)}</b><span>{risk ? 'Risk limiti aşıldı' : 'Risk limiti'}</span></div>}
          </div>
          <section className="panel cari-fiyat">
            <div className="panel-ust">
              <div>
                <h2><Ikon ad="etiket" />Fiyat grubu</h2>
                <p className="not">
                  {veri.tur !== 'tedarikci' && <>Satış: <b>{veri.satisFiyatGrubu ?? 'Genel fiyat'}</b>{veri.tur === 'her_ikisi' && ' · '}</>}
                  {veri.tur !== 'musteri' && <>Alış: <b>{veri.alisFiyatGrubu ?? 'Genel fiyat'}</b></>}
                  {' '}— siparişlerde bu grubun fiyatları otomatik gelir.
                </p>
              </div>
              {izin('cari.yaz') && <button id="cari-grup-degistir" onClick={() => {
                grupForm.sifirla(); grupForm.setF({ satisFiyatGrubuId: veri.satisFiyatGrubuId ?? '', alisFiyatGrubuId: veri.alisFiyatGrubuId ?? '' }); setGrupAcik(true);
              }}><Ikon ad="ayarlar" />Değiştir</button>}
            </div>
          </section>
          <section className="panel">
            <div className="panel-ust"><h2>Hesap hareketleri</h2><button className="sade" onClick={() => git(`cariekstre-${cariId}`)}>Tarih aralıklı ekstre ve yazdırma ›</button></div>
            {veri.hareketler.length === 0 ? <p className="bos">Henüz hareket yok.</p> : (
              <div className="scroll"><table className="stack">
                <thead><tr><th>Tarih</th><th>Belge</th><th>Açıklama</th><th className="s">Borç</th><th className="s">Alacak</th><th className="s">Bakiye</th></tr></thead>
                <tbody>{veri.hareketler.map((h) => (
                  <tr key={h.id}>
                    <td>{tarih(h.tarih)}</td>
                    <td>{BELGE_TURLERI[h.belgeTuru]}{h.belgeNo && <div className="kod">{h.belgeNo}</div>}</td>
                    <td>{h.aciklama ?? ''}</td>
                    <td className="s">{h.borc ? tl(h.borc) : ''}</td><td className="s">{h.alacak ? tl(h.alacak) : ''}</td>
                    <td className="s"><Bakiye n={h.bakiye ?? 0} /></td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}
      <Pencere baslik="Fiyat grubunu değiştir" acik={grupAcik} kapat={() => setGrupAcik(false)} onKaydet={async () => {
        await api.cariFiyatGrubuKaydet(firmaId, cariId, {
          satisFiyatGrubuId: veri?.tur !== 'tedarikci' ? grupForm.f.satisFiyatGrubuId || null : null,
          alisFiyatGrubuId: veri?.tur !== 'musteri' ? grupForm.f.alisFiyatGrubuId || null : null,
        });
        yenile();
      }}>
        <div className="izgara">
          {veri?.tur !== 'tedarikci' && <label>Satış fiyat grubu<GrupSecimi tur="satis" gruplar={gruplar.veri} {...grupForm.alan('satisFiyatGrubuId')} /></label>}
          {veri?.tur !== 'musteri' && <label>Alış fiyat grubu<GrupSecimi tur="alis" gruplar={gruplar.veri} {...grupForm.alan('alisFiyatGrubuId')} /></label>}
        </div>
        <p className="ipucu">Grupları <a href="#fiyatgruplari">Stok › Fiyat grupları</a> ekranından tanımlayabilirsiniz.</p>
      </Pencere>
      <Pencere baslik="Cari hareket ekle" acik={acik} kapat={() => setAcik(false)} onKaydet={async () => {
        const f = form.f; const t = Number(f.tutar);
        await api.cariHareketEkle(firmaId, cariId, {
          tarih: f.tarih, belgeTuru: f.belgeTuru as BelgeTuru, belgeNo: f.belgeNo || undefined, aciklama: f.aciklama || undefined,
          borc: f.yon === 'borc' ? t : 0, alacak: f.yon === 'alacak' ? t : 0,
        });
        yenile();
      }}>
        <div className="izgara">
          <label>Tarih<input type="date" required {...form.alan('tarih')} /></label>
          <label>Belge türü<select {...form.alan('belgeTuru')}>{Object.entries(BELGE_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Belge no<input {...form.alan('belgeNo')} /></label>
          <label>Yön<select {...form.alan('yon')}><option value="borc">Borç (cari bize borçlanır)</option><option value="alacak">Alacak (biz cariye borçlanırız)</option></select></label>
          <label>Tutar (TL)<input type="number" required min="0.01" step="0.01" {...form.alan('tutar')} /></label>
        </div>
        <label>Açıklama<input {...form.alan('aciklama')} /></label>
      </Pencere>
    </>
  );
}
