import { useEffect, useMemo, useRef, useState } from 'react';
import { Ikon } from '../bilesenler/Ikon';
import { useBaglam } from '../baglam';
import { Baslik, Durum, hataMesaji, miktar, tl, useVeri } from '../bilesenler/ortak';
import { HESAP_TURLERI } from '../api/urunKarti';
import { StokSekmeleri } from '../bilesenler/StokSekmeleri';
import { olayYay } from '../bilesenler/olaylar';
import type { Urun } from '../api/tipler';

export { BIRIMLER } from '../api/urunKarti';

type Sutun = { ad: string; baslik: string; s?: boolean; deger: (u: Urun) => string | number | null | undefined; goster?: (u: Urun) => React.ReactNode };

/**
 * Stok listesi ana ekranı: soldaki işlemler, sütun başlıklarının altında süzme satırı,
 * seçili stoğun depo miktarları alt panelde. Çift tıklama ya da Enter kartı açar.
 */
export function Urunler() {
  const { api, firmaId, ben, izin, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const { veri, hata } = useVeri(async () => {
    const [urunler, stok, depolar] = await Promise.all([api.urunler(firmaId), api.stok(firmaId), api.depolar(firmaId)]);
    return { urunler, stok, depolar };
  }, [firmaId, yenile]);
  const [filtre, setFiltre] = useState<Record<string, string>>({});
  const [pasif, setPasif] = useState(false);
  const [secili, setSecili] = useState<string>();
  const [mesaj, setMesaj] = useState<{ tur: 'hata' | 'basari'; metin: string }>();
  const tabloRef = useRef<HTMLDivElement>(null);
  const merkezFirma = ben.firmalar.find((f) => f.id === firmaId)?.tur === 'merkez';
  const yazabilir = izin('stok.yaz');

  const sutunlar: Sutun[] = [
    { ad: 'kod', baslik: 'Kod', deger: (u) => u.kod, goster: (u) => <span className="kod">{u.kod}</span> },
    { ad: 'ad', baslik: 'Adı', deger: (u) => u.ad, goster: (u) => <b>{u.ad}</b> },
    { ad: 'hesapTuru', baslik: 'Hesap türü', deger: (u) => (u.hesapTuru ? HESAP_TURLERI[u.hesapTuru] : '') },
    { ad: 'kategori1', baslik: 'Kategori', deger: (u) => u.kategori1 },
    { ad: 'marka', baslik: 'Marka', deger: (u) => u.marka },
    { ad: 'miktar', baslik: 'Miktar', s: true, deger: (u) => u.toplamStok,
      goster: (u) => <span className={u.kritikStok > 0 && u.toplamStok <= u.kritikStok ? 'eksi' : u.toplamStok < 0 ? 'eksi' : ''}>{miktar(u.toplamStok)}</span> },
    { ad: 'birim', baslik: 'Birim', deger: (u) => u.birim },
    { ad: 'alisKdv', baslik: 'Alış KDV', s: true, deger: (u) => u.alisKdv ?? u.kdvOrani, goster: (u) => `%${u.alisKdv ?? u.kdvOrani}` },
    { ad: 'alisFiyati', baslik: 'Alış fiyatı', s: true, deger: (u) => u.alisFiyati, goster: (u) => (u.alisFiyati == null ? '' : tl(u.alisFiyati)) },
    { ad: 'kdvOrani', baslik: 'Satış KDV', s: true, deger: (u) => u.kdvOrani, goster: (u) => `%${u.kdvOrani}` },
    { ad: 'satisFiyati', baslik: 'Satış fiyatı', s: true, deger: (u) => u.satisFiyati, goster: (u) => (u.satisFiyati == null ? '' : tl(u.satisFiyati)) },
    { ad: 'kaynak', baslik: 'Kaynak', deger: (u) => (u.ortak ? 'Merkez' : 'Yerel'), goster: (u) => (u.ortak ? <span className="etiket v">Merkez</span> : <span className="etiket">Yerel</span>) },
  ];

  const liste = useMemo(() => (veri?.urunler ?? []).filter((u) => (pasif || u.aktif) && sutunlar.every((s) => {
    const f = filtre[s.ad]?.trim();
    if (!f) return true;
    const v = s.deger(u);
    if (s.ad === 'kod' && u.barkod === f) return true;
    return String(v ?? '').toLocaleLowerCase('tr').includes(f.toLocaleLowerCase('tr'));
  })), [veri, filtre, pasif]); // eslint-disable-line react-hooks/exhaustive-deps

  const sec = liste.find((u) => u.id === secili) ?? liste[0];
  const depoSatirlari = sec ? (veri?.stok ?? []).filter((s) => s.urunId === sec.id) : [];
  const silinebilir = !!sec && yazabilir && !sec.hareketVar && sec.sahipFirmaId === firmaId && (!sec.ortak || merkezFirma);

  async function sil() {
    if (!sec || !silinebilir) return;
    if (!confirm(`${sec.kod} · ${sec.ad} stok kartı silinsin mi? Bu işlem geri alınamaz.`)) return;
    try {
      await api.urunSil(firmaId, sec.id);
      setMesaj({ tur: 'basari', metin: `${sec.kod} silindi.` });
      setSecili(undefined); setYenile((x) => x + 1);
    } catch (e) {
      setMesaj({ tur: 'hata', metin: hataMesaji(e) }); olayYay({ tur: 'hata', mesaj: hataMesaji(e) });
    }
  }

  // Klavye: ↑↓ seçim, Enter/F4 aç, Insert yeni, F5 tazele, Ctrl+Delete sil
  const k = useRef({ liste, sec, sil });
  k.current = { liste, sec, sil };
  useEffect(() => {
    const dinle = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const yazi = (e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT';
      const { liste: l, sec: s } = k.current;
      if (e.key === 'Insert' && yazabilir) { e.preventDefault(); git('urun-yeni'); }
      else if (e.key === 'F5') { e.preventDefault(); setYenile((x) => x + 1); }
      else if (e.key === 'F4' && s) { e.preventDefault(); git(`urun-${s.id}`); }
      else if (e.key === 'Delete' && e.ctrlKey) { e.preventDefault(); k.current.sil(); }
      else if (!yazi && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && l.length) {
        e.preventDefault();
        const i = Math.max(0, l.findIndex((u) => u.id === s?.id));
        const y = l[Math.min(l.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        setSecili(y.id);
        tabloRef.current?.querySelector(`[data-id="${y.id}"]`)?.scrollIntoView({ block: 'nearest' });
      } else if (!yazi && e.key === 'Enter' && s) { e.preventDefault(); git(`urun-${s.id}`); }
    };
    addEventListener('keydown', dinle);
    return () => removeEventListener('keydown', dinle);
  }, [git, yazabilir]);

  return (
    <>
      <Baslik ikon="stok" baslik="Stok" aciklama={merkezFirma
        ? 'Stok listesi. Satırı seçin, çift tıklayarak kartı açın. Sütun başlıklarının altındaki kutularla süzebilirsiniz.'
        : 'Merkezin ortak stok kartlarında kendi fiyat, depo ve tedarikçinizi tanımlayabilir, size özel kart açabilirsiniz.'}>
        {yazabilir && <button className="ana" onClick={() => git('urun-yeni')}><Ikon ad="arti" />Yeni stok kartı</button>}
      </Baslik>
      <StokSekmeleri aktif="kartlar" />
      <div className="stok-liste-duzen">
        <aside className="islemler" aria-label="İşlemler">
          <div className="islem-baslik">İşlemler</div>
          {yazabilir && <button className="ana" onClick={() => git('urun-yeni')}><Ikon ad="arti" /><span>Yeni</span><kbd>Ins</kbd></button>}
          <button disabled={!sec} onClick={() => sec && git(`urun-${sec.id}`)}><Ikon ad="not" /><span>Aç</span><kbd>F4</kbd></button>
          <button disabled={!sec} onClick={() => sec && git(`stokekstre-${sec.id}`)}><Ikon ad="hareket" /><span>Stok ekstresi</span></button>
          {yazabilir && <button disabled={!sec} onClick={() => sec && git(`evrak-yeni-giris.${sec.id}`)}><Ikon ad="depo" /><span>Giriş evrakı</span></button>}
          {yazabilir && <button disabled={!sec} onClick={() => sec && git(`evrak-yeni-cikis.${sec.id}`)}><Ikon ad="transfer" /><span>Çıkış evrakı</span></button>}
          <button onClick={() => git('stokevraklari')}><Ikon ad="not" /><span>Stok evrakları</span></button>
          <button onClick={() => setYenile((x) => x + 1)}><Ikon ad="yenile" /><span>Tazele</span><kbd>F5</kbd></button>
          {yazabilir && (
            <button className="tehlike" disabled={!silinebilir} onClick={sil}
              title={!sec ? '' : sec.hareketVar ? 'Hareketi olan stok silinemez' : !silinebilir ? 'Bu kartı silemezsiniz' : 'Hareketi olmadığı için silinebilir'}>
              <Ikon ad="sil" /><span>Sil</span><kbd>Ctrl+Del</kbd>
            </button>
          )}
          {sec && yazabilir && !silinebilir && <p className="ipucu kisayollar">{sec.hareketVar ? 'Hareketi olan stok silinemez; kartta pasife alabilirsiniz.' : 'Merkezin ortak kartını yalnızca merkez siler.'}</p>}
        </aside>

        <div className="stok-liste-govde">
          {mesaj && <div className={mesaj.tur === 'hata' ? 'hata' : 'basari'} role="status">{mesaj.tur === 'basari' && <Ikon ad="onay" />}{mesaj.metin}</div>}
          <section className="panel izgara-panel">
            <Durum hata={hata} yukleniyor={!veri} />
            {veri && (
              <div className="scroll izgara-kaydir" ref={tabloRef}>
                <table className="veri-izgara">
                  <thead>
                    <tr><th className="no">#</th><th className="orta">Aktif</th>{sutunlar.map((s) => <th key={s.ad} className={s.s ? 's' : ''}>{s.baslik}</th>)}</tr>
                    <tr className="suzgec">
                      <th className="no"><Ikon ad="ara" boyut={14} /></th>
                      <th><input type="checkbox" aria-label="Pasifleri de göster" title="Pasifleri de göster" checked={pasif} onChange={(e) => setPasif(e.target.checked)} /></th>
                      {sutunlar.map((s) => (
                        <th key={s.ad}><input aria-label={`${s.baslik} süz`} id={`suz-${s.ad}`} value={filtre[s.ad] ?? ''} onChange={(e) => setFiltre({ ...filtre, [s.ad]: e.target.value })} /></th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {liste.map((u, i) => (
                      <tr key={u.id} data-id={u.id} className={`${sec?.id === u.id ? 'secili' : ''} ${u.aktif ? '' : 'soluk'}`}
                        onClick={() => setSecili(u.id)} onDoubleClick={() => git(`urun-${u.id}`)}>
                        <td className="no">{i + 1}</td>
                        <td className="orta">{u.aktif ? <Ikon ad="onay" boyut={16} /> : ''}</td>
                        {sutunlar.map((s) => <td key={s.ad} className={s.s ? 's' : ''}>{s.goster ? s.goster(u) : s.deger(u) ?? ''}</td>)}
                      </tr>
                    ))}
                    {liste.length === 0 && <tr><td colSpan={sutunlar.length + 2} className="bos">Kayıt bulunamadı.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
            <div className="izgara-alt">
              <span>{liste.length} / {veri?.urunler.length ?? 0} kayıt</span>
              {Object.values(filtre).some((x) => x.trim()) && <button className="sade" onClick={() => setFiltre({})}>Süzgeçleri temizle</button>}
            </div>
          </section>

          <section className="panel depo-alt">
            <h2><Ikon ad="depolar" />{sec ? <>{sec.kod} · {sec.ad} <small>depo miktarları</small></> : 'Depo miktarları'}</h2>
            {!sec ? <p className="bos">Bir stok seçin.</p> : (
              <table className="veri-izgara kucuk-izgara">
                <thead><tr><th>Depo kodu</th><th>Depo adı</th><th>Birim</th><th className="s">Miktar</th><th className="s">Kritik seviye</th></tr></thead>
                <tbody>
                  {depoSatirlari.length === 0 && <tr><td colSpan={5} className="bos">Bu stok hiçbir depoda yok.</td></tr>}
                  {depoSatirlari.map((d) => (
                    <tr key={d.depoId}>
                      <td className="kod">{veri?.depolar.find((x) => x.id === d.depoId)?.kod ?? ''}</td><td>{d.depoAdi}</td><td>{d.birim}</td>
                      <td className={`s ${d.kritik ? 'eksi' : ''}`}><b>{miktar(d.miktar)}</b></td><td className="s">{d.kritikStok ? miktar(d.kritikStok) : ''}</td>
                    </tr>
                  ))}
                </tbody>
                {depoSatirlari.length > 1 && <tfoot><tr><td colSpan={3}>Toplam</td><td className="s"><b>{miktar(depoSatirlari.reduce((t, d) => t + d.miktar, 0))}</b></td><td /></tr></tfoot>}
              </table>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
