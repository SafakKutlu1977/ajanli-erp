import { CariSekmeleri } from './Ekstreler';
import { Ikon } from '../bilesenler/Ikon';
import { useState } from 'react';
import type { BelgeTuru, CariTuru, FiyatGrubu } from '../api/tipler';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, tarih, tl, useForm, useVeri } from '../bilesenler/ortak';

export const CARI_TURLERI: Record<CariTuru, string> = { musteri: 'Müşteri', tedarikci: 'Tedarikçi', her_ikisi: 'Müşteri ve tedarikçi' };
export const BELGE_TURLERI: Record<BelgeTuru, string> = {
  acilis: 'Açılış', fatura: 'Fatura', tahsilat: 'Tahsilat', odeme: 'Ödeme', iade: 'İade', duzeltme: 'Düzeltme',
};

function Bakiye({ n }: { n: number }) {
  if (n === 0) return <span>{tl(0)}</span>;
  return <span className={n > 0 ? 'arti' : 'eksi'}>{tl(Math.abs(n))} {n > 0 ? '(B)' : '(A)'}</span>;
}

export function Cariler() {
  const { api, firmaId, git, izin } = useBaglam();
  const [ara, setAra] = useState('');
  const [tur, setTur] = useState<'' | CariTuru>('');
  const [acik, setAcik] = useState(false);
  const { veri, hata, yenile } = useVeri(() => api.cariler(firmaId, ara.trim() || undefined), [firmaId, ara]);
  const gruplar = useVeri(() => (acik ? api.fiyatGruplari(firmaId) : Promise.resolve(undefined)), [firmaId, acik]);
  const form = useForm({ kod: '', tur: 'musteri', unvan: '', vergiNo: '', vergiDairesi: '', telefon: '', eposta: '', riskLimiti: '', adres: '', il: '', ilce: '', efaturaMukellefi: false, efaturaEtiket: '', eirsaliyeEtiket: '', satisFiyatGrubuId: '', alisFiyatGrubuId: '' });
  const liste = veri?.filter((c) => !tur || c.tur === tur || c.tur === 'her_ikisi');

  return (
    <>
      <Baslik ikon="cariler" baslik="Cariler" aciklama="Müşteri ve tedarikçi hesapları. (B) borçlu, (A) alacaklı bakiye.">
        {izin('cari.yaz') && <button className="ana" onClick={() => { form.sifirla(); setAcik(true); }}><Ikon ad="arti" />Yeni cari</button>}
      </Baslik>
      <CariSekmeleri aktif="liste" />
      <div className="filtre">
        <label>Ara<input id="cari-ara" placeholder="Unvan, kod veya vergi no" value={ara} onChange={(e) => setAra(e.target.value)} /></label>
        <label>Tür<select id="cari-tur" value={tur} onChange={(e) => setTur(e.target.value as CariTuru | '')}>
          <option value="">Tümü</option><option value="musteri">Müşteriler</option><option value="tedarikci">Tedarikçiler</option>
        </select></label>
      </div>
      <section className="panel">
        <Durum hata={hata} yukleniyor={!veri} />
        {liste && (liste.length === 0 ? <p className="bos">Kayıt bulunamadı.</p> : (
          <div className="scroll"><table className="stack">
            <thead><tr><th>Kod</th><th>Unvan</th><th>Tür</th><th>Fiyat grubu</th><th>Vergi no</th><th className="s">Bakiye</th></tr></thead>
            <tbody>{liste.map((c) => (
              <tr key={c.id} className="tik" onClick={() => git(`cari-${c.id}`)}>
                <td className="kod">{c.kod}</td><td><b>{c.unvan}</b></td><td>{CARI_TURLERI[c.tur]}</td>
                <td data-l="Fiyat grubu">{[c.satisFiyatGrubu, c.alisFiyatGrubu].filter(Boolean).map((g) => <span key={g} className="etiket durum v">{g}</span>)}</td>
                <td>{c.vergiNo ?? ''}</td><td className="s"><Bakiye n={c.bakiye} /></td>
              </tr>))}</tbody>
          </table></div>
        ))}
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

  return (
    <>
      <div><button className="sade" onClick={() => git('cariler')}>← Cariler</button></div>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <>
          <Baslik ikon="cariler" baslik={veri.unvan} aciklama={<>{veri.kod} · {CARI_TURLERI[veri.tur]}{veri.vergiNo && ` · VKN ${veri.vergiNo}`}{veri.telefon && ` · ${veri.telefon}`}</>}>
            <button onClick={() => git(`cariekstre-${cariId}`)}><Ikon ad="rapor" />Cari ekstresi</button>
            {izin('cari.yaz') && <button className="ana" onClick={() => { form.sifirla(); setAcik(true); }}><Ikon ad="arti" />Hareket ekle</button>}
          </Baslik>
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
