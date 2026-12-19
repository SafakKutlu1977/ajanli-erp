import { Ikon } from '../bilesenler/Ikon';
import { useState } from 'react';
import type { StokHareketGirdisi, StokHareketTuru } from '../api/tipler';
import { useBaglam } from '../baglam';
import { StokSekmeleri } from '../bilesenler/StokSekmeleri';
import { Baslik, Durum, Pencere, bugun, miktar, tarih, useForm, useVeri } from '../bilesenler/ortak';

export const HAREKET_ADLARI: Record<StokHareketTuru, string> = {
  acilis: 'Açılış', giris: 'Giriş', cikis: 'Çıkış', sayim_fazlasi: 'Sayım fazlası',
  sayim_eksigi: 'Sayım eksiği', fire: 'Fire', transfer: 'Transfer', sevk: 'Satış sevki', kabul: 'Mal kabul', iade: 'Satış iadesi',
  uretim_giris: 'Üretim girişi', uretim_cikis: 'Üretime çıkış',
};

export function Stok({ depoId: ilkDepo }: { depoId?: string }) {
  const { api, firmaId, izin } = useBaglam();
  const [depoId, setDepoId] = useState(ilkDepo ?? '');
  const [pencere, setPencere] = useState<'' | 'hareket' | 'transfer'>('');
  const { veri, hata, yenile } = useVeri(async () => {
    const [stok, hareketler, depolar, urunler] = await Promise.all([
      api.stok(firmaId, depoId || undefined), api.stokHareketleri(firmaId, { depoId: depoId || undefined }),
      api.depolar(firmaId), api.urunler(firmaId),
    ]);
    return { stok, hareketler, depolar, urunler };
  }, [firmaId, depoId]);
  const ilk = () => ({ depoId: depoId || veri?.depolar[0]?.id || '', hedefDepoId: '', urunId: veri?.urunler[0]?.id ?? '', tur: 'giris',
    miktar: '', birimMaliyet: '', lotNo: '', skt: '', belgeNo: '', aciklama: '' });
  const form = useForm(ilk());
  const ac = (p: 'hareket' | 'transfer') => { form.setF(ilk()); setPencere(p); };
  const secili = veri?.urunler.find((u) => u.id === form.f.urunId);
  const enBuyuk = Math.max(1, ...(veri?.stok.map((s) => Math.max(s.miktar, s.kritikStok * 2)) ?? [1]));

  return (
    <>
      <Baslik ikon="stok" baslik="Stok" aciklama="Stok kartları, depo bazında anlık miktarlar ve hareket geçmişi.">
        {izin('stok.yaz') && <>
          <button className="ana" onClick={() => ac('hareket')}><Ikon ad="hareket" />Stok hareketi</button>
          <button onClick={() => ac('transfer')}><Ikon ad="transfer" />Depolar arası transfer</button>
        </>}
      </Baslik>
      <StokSekmeleri aktif="durum" />
      <div className="filtre">
        <label>Depo<select id="stok-depo" value={depoId} onChange={(e) => setDepoId(e.target.value)}>
          <option value="">Tüm depolar</option>{veri?.depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
        </select></label>
      </div>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <>
          <section className="panel">
            <h2>Anlık stok</h2>
            {veri.stok.length === 0 ? <p className="bos">Bu depoda stok yok.</p> : (
              <div className="scroll"><table className="stack">
                <thead><tr><th>Ürün</th><th>Depo</th><th className="s">Miktar</th><th style={{ width: '22%' }}>Seviye</th><th className="s">Kritik</th></tr></thead>
                <tbody>{veri.stok.map((s) => (
                  <tr key={s.depoId + s.urunId}>
                    <td><b>{s.urunAdi}</b><div className="kod">{s.urunKodu}</div></td><td>{s.depoAdi}</td>
                    <td className={`s ${s.kritik ? 'eksi' : ''}`}>{miktar(s.miktar)} {s.birim}</td>
                    <td><div className={`cubuk ${s.kritik ? 'k' : ''}`} title={`${miktar(s.miktar)} / kritik ${miktar(s.kritikStok)}`}>
                      <i style={{ width: `${Math.max(0, Math.min(100, (s.miktar / enBuyuk) * 100))}%` }} /></div></td>
                    <td className="s">{s.kritikStok ? miktar(s.kritikStok) : ''}</td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </section>
          <section className="panel">
            <h2>Hareket geçmişi</h2>
            {veri.hareketler.length === 0 ? <p className="bos">Henüz hareket yok.</p> : (
              <div className="scroll"><table className="stack">
                <thead><tr><th>Tarih</th><th>Ürün</th><th>Depo</th><th>Tür</th><th className="s">Miktar</th><th>Açıklama</th></tr></thead>
                <tbody>{veri.hareketler.map((h) => (
                  <tr key={h.id}>
                    <td className="kod">{tarih(h.tarih)}</td><td>{h.urunAdi}</td><td>{h.depoAdi}</td><td>{HAREKET_ADLARI[h.tur]}</td>
                    <td className={`s ${h.yon < 0 ? 'eksi' : 'arti'}`}>{h.yon < 0 ? '−' : '+'}{miktar(h.miktar)} {h.birim}</td>
                    <td>{[h.belgeNo, h.aciklama].filter(Boolean).join(' · ')}</td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}
      <Pencere baslik="Stok hareketi" acik={pencere === 'hareket'} kapat={() => setPencere('')} onKaydet={async () => {
        const f = form.f;
        await api.stokHareketEkle(firmaId, {
          depoId: f.depoId, urunId: f.urunId, tur: f.tur as StokHareketGirdisi['tur'], miktar: Number(f.miktar),
          birimMaliyet: f.birimMaliyet ? Number(f.birimMaliyet) : undefined, lotNo: f.lotNo || undefined,
          skt: f.skt || undefined, belgeNo: f.belgeNo || undefined, aciklama: f.aciklama || undefined,
        });
        yenile();
      }}>
        <div className="izgara">
          <label>Tür<select {...form.alan('tur')}>
            {(['giris', 'cikis', 'fire', 'sayim_fazlasi', 'sayim_eksigi', 'acilis'] as const).map((t) => <option key={t} value={t}>{HAREKET_ADLARI[t]}</option>)}
          </select></label>
          <label>Depo<select required {...form.alan('depoId')}>{veri?.depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>
        </div>
        <label>Ürün<select required {...form.alan('urunId')}>{veri?.urunler.map((u) => <option key={u.id} value={u.id}>{u.kod} · {u.ad}</option>)}</select></label>
        <div className="izgara">
          <label>Miktar{secili && ` (${secili.birim})`}<input type="number" required min="0.001" step="0.001" {...form.alan('miktar')} /></label>
          {['giris', 'acilis'].includes(form.f.tur) && <label>Birim maliyet (TL)<input type="number" min="0" step="0.0001" {...form.alan('birimMaliyet')} /></label>}
          {secili?.lotTakibi && <label>Lot no<input {...form.alan('lotNo')} /></label>}
          {secili?.sktTakibi && ['giris', 'acilis'].includes(form.f.tur) && <label>Son kullanma<input type="date" min={bugun()} {...form.alan('skt')} /></label>}
          <label>Belge no<input {...form.alan('belgeNo')} /></label>
        </div>
        <label>Açıklama<input {...form.alan('aciklama')} /></label>
      </Pencere>
      <Pencere baslik="Depolar arası transfer" kaydetYazi="Transfer et" acik={pencere === 'transfer'} kapat={() => setPencere('')} onKaydet={async () => {
        const f = form.f;
        await api.transfer(firmaId, { kaynakDepoId: f.depoId, hedefDepoId: f.hedefDepoId, urunId: f.urunId, miktar: Number(f.miktar), aciklama: f.aciklama || undefined });
        yenile();
      }}>
        {veri && veri.depolar.length < 2 ? <p className="hata">Transfer için bu firmada en az iki depo olmalı. Önce Depolar sayfasından yeni bir depo ekleyin.</p> : (
          <>
            <div className="izgara">
              <label>Çıkış deposu<select required {...form.alan('depoId')}>{veri?.depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>
              <label>Giriş deposu<select required {...form.alan('hedefDepoId')}><option value="">Seçin</option>
                {veri?.depolar.filter((d) => d.id !== form.f.depoId).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>
            </div>
            <label>Ürün<select required {...form.alan('urunId')}>{veri?.urunler.map((u) => <option key={u.id} value={u.id}>{u.kod} · {u.ad}</option>)}</select></label>
            <div className="izgara">
              <label>Miktar{secili && ` (${secili.birim})`}<input type="number" required min="0.001" step="0.001" {...form.alan('miktar')} /></label>
              <label>Açıklama<input {...form.alan('aciklama')} /></label>
            </div>
          </>
        )}
      </Pencere>
    </>
  );
}
