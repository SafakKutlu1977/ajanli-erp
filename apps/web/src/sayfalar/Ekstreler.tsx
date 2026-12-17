import { useState } from 'react';
import { useBaglam } from '../baglam';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import { Baslik, Durum, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { StokSekmeleri } from '../bilesenler/StokSekmeleri';
import { HAREKET_ADLARI } from './Stok';
import { BELGE_TURLERI } from './Cariler';
import type { EkstreSorgusu, StokEkstresi } from '../api/tipler';

/** Ekstreler hem kendi bölümünde (Stok / Cariler) hem Raporlar'da açılır; hangisinde olduğu sekmeleri ve adresi belirler. */
export type EkstreBolumu = 'rapor' | 'stok' | 'cari';

type RaporAdi = 'tasarim' | 'envanter' | 'stok' | 'cari';
const RAPOR_GRUPLARI: { baslik: string; raporlar: { ad: RaporAdi; yazi: string; ikon: IkonAdi; rota: string }[] }[] = [
  { baslik: 'Stok raporları', raporlar: [
    { ad: 'envanter', yazi: 'Stok envanteri', ikon: 'depolar', rota: 'rapor-envanter' },
    { ad: 'stok', yazi: 'Stok ekstresi', ikon: 'stok', rota: 'rapor-stokekstre' },
  ] },
  { baslik: 'Cari raporları', raporlar: [{ ad: 'cari', yazi: 'Cari ekstresi', ikon: 'cariler', rota: 'rapor-cariekstre' }] },
  { baslik: 'Kendi raporlarınız', raporlar: [{ ad: 'tasarim', yazi: 'Rapor tasarımcısı', ikon: 'raporlar', rota: 'raporlar' }] },
];

/** Raporlar bölümünün gruplu menüsü: stok, cari ve kendi tasarladığınız raporlar. */
export function RaporSekmeleri({ aktif }: { aktif: RaporAdi }) {
  const { git } = useBaglam();
  return (
    <nav className="rapor-menu" aria-label="Rapor türleri">
      {RAPOR_GRUPLARI.map((g) => (
        <div key={g.baslik} className="rapor-grup">
          <span>{g.baslik}</span>
          <div className="secmeli sekme" role="tablist" aria-label={g.baslik}>
            {g.raporlar.map((x) => <button key={x.ad} role="tab" aria-selected={aktif === x.ad} className={aktif === x.ad ? 'secili' : ''} onClick={() => git(x.rota)}><Ikon ad={x.ikon} />{x.yazi}</button>)}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function CariSekmeleri({ aktif }: { aktif: 'liste' | 'hareketler' | 'ekstre' }) {
  const { git } = useBaglam();
  const s: { ad: typeof aktif; yazi: string; ikon: IkonAdi; rota: string }[] = [
    { ad: 'liste', yazi: 'Cari listesi', ikon: 'cariler', rota: 'cariler' },
    { ad: 'hareketler', yazi: 'Cari hareketleri', ikon: 'hareket', rota: 'carihareketler' },
    { ad: 'ekstre', yazi: 'Cari ekstresi', ikon: 'rapor', rota: 'cariekstre' },
  ];
  return (
    <div className="secmeli sekme" role="tablist" aria-label="Cari bölümleri">
      {s.map((x) => <button key={x.ad} role="tab" aria-selected={aktif === x.ad} className={aktif === x.ad ? 'secili' : ''} onClick={() => git(x.rota)}><Ikon ad={x.ikon} />{x.yazi}</button>)}
    </div>
  );
}

/** Tarih aralığı ve hızlı seçimler (Bu ay, Bu yıl, Tümü). */
function DonemSecimi({ q, setQ }: { q: EkstreSorgusu; setQ: (q: EkstreSorgusu) => void }) {
  const b = new Date();
  const g = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return (
    <>
      <label>Başlangıç<input id="ekstre-bas" type="date" value={q.baslangic ?? ''} onChange={(e) => setQ({ ...q, baslangic: e.target.value || undefined })} /></label>
      <label>Bitiş<input id="ekstre-bit" type="date" value={q.bitis ?? ''} onChange={(e) => setQ({ ...q, bitis: e.target.value || undefined })} /></label>
      <div className="hizli-donem">
        <button type="button" className="kucuk" onClick={() => setQ({ ...q, baslangic: g(new Date(b.getFullYear(), b.getMonth(), 1)), bitis: undefined })}>Bu ay</button>
        <button type="button" className="kucuk" onClick={() => setQ({ ...q, baslangic: `${b.getFullYear()}-01-01`, bitis: undefined })}>Bu yıl</button>
        <button type="button" className="kucuk" onClick={() => setQ({ ...q, baslangic: undefined, bitis: undefined })}>Tümü</button>
      </div>
    </>
  );
}

const donemYazi = (q: EkstreSorgusu) => (q.baslangic || q.bitis ? `${q.baslangic ? tarih(q.baslangic) : 'Başlangıç'} – ${q.bitis ? tarih(q.bitis) : 'bugün'}` : 'Tüm dönem');

/** Hareketin kaynak belgesine bağlantı: stok evrakı, sevkiyat ya da sipariş. */
function KaynakBag({ s }: { s: StokEkstresi['satirlar'][number] }) {
  if (s.evrakId) return <a href={`#evrak-${s.evrakId}`} className="kod">{s.evrakNo}</a>;
  if (s.sevkiyatId) return <a href={`#sevk-${s.sevkiyatId}`} className="kod">{s.sevkiyatNo}</a>;
  if (s.siparisId) return <a href={`#siparis-${s.siparisId}`} className="kod">{s.siparisNo}</a>;
  return <span className="kod">{s.belgeNo ?? '—'}</span>;
}

export function StokEkstresiSayfasi({ urunId, bolum }: { urunId?: string; bolum: EkstreBolumu }) {
  const { api, firmaId, git, ben } = useBaglam();
  const [q, setQ] = useState<EkstreSorgusu>({});
  const yardimci = useVeri(async () => {
    const [urunler, depolar] = await Promise.all([api.urunler(firmaId), api.depolar(firmaId)]);
    return { urunler, depolar };
  }, [firmaId]);
  const { veri, hata } = useVeri(async () => (urunId ? api.stokEkstresi(firmaId, urunId, q) : undefined), [firmaId, urunId, q]);
  const onEk = bolum === 'rapor' ? 'rapor-stokekstre' : 'stokekstre';
  const firma = ben.firmalar.find((f) => f.id === firmaId)?.unvan;
  const u = veri?.urun;
  return (
    <>
      <Baslik ikon={bolum === 'rapor' ? 'raporlar' : 'stok'} baslik={bolum === 'rapor' ? 'Raporlar' : 'Stok'}
        aciklama="Bir stoğun seçilen dönemdeki tüm giriş ve çıkışları, devir ve yürüyen bakiyesiyle.">
        {veri && <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>}
        {urunId && bolum !== 'rapor' && <button onClick={() => git(`urun-${urunId}`)}><Ikon ad="urunler" />Stok kartı</button>}
      </Baslik>
      {bolum === 'rapor' ? <RaporSekmeleri aktif="stok" /> : <StokSekmeleri aktif="ekstre" />}
      <div className="filtre">
        <label>Stok
          <select id="ekstre-urun" value={urunId ?? ''} onChange={(e) => git(e.target.value ? `${onEk}-${e.target.value}` : onEk)}>
            <option value="">Stok seçin</option>
            {(yardimci.veri?.urunler ?? []).map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.ad}</option>)}
          </select>
        </label>
        <label>Depo
          <select id="ekstre-depo" value={q.depoId ?? ''} onChange={(e) => setQ({ ...q, depoId: e.target.value || undefined })}>
            <option value="">Tüm depolar</option>
            {(yardimci.veri?.depolar ?? []).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
          </select>
        </label>
        <DonemSecimi q={q} setQ={setQ} />
      </div>
      {!urunId && <section className="panel"><p className="bos">Ekstresini görmek istediğiniz stoğu seçin.</p></section>}
      {urunId && <Durum hata={hata} yukleniyor={!veri} />}
      {veri && u && (
        <section className="panel ekstre">
          <div className="ekstre-baslik">
            <div><small>{firma}</small><h2>{u.kod} · {u.ad}</h2><span className="kod">Stok ekstresi · {donemYazi(q)}{q.depoId ? ` · ${yardimci.veri?.depolar.find((d) => d.id === q.depoId)?.ad}` : ''}</span></div>
            <dl className="ekstre-ozet">
              <div><dt>Devir</dt><dd>{miktar(veri.devir)} {u.birim}</dd></div>
              <div><dt>Giriş</dt><dd className="arti">{miktar(veri.toplamGiris)}</dd></div>
              <div><dt>Çıkış</dt><dd className="eksi">{miktar(veri.toplamCikis)}</dd></div>
              <div><dt>Bakiye</dt><dd><b>{miktar(veri.sonBakiye)} {u.birim}</b></dd></div>
            </dl>
          </div>
          {veri.satirlar.length === 0 && !q.baslangic ? <p className="bos">Bu stoğun hareketi yok.</p> : (
            <div className="scroll"><table className="stack ekstre-tablo">
              <thead><tr><th>Tarih</th><th>Evrak / belge</th><th>Hareket</th><th>Depo</th><th>Açıklama</th><th className="s">Giriş</th><th className="s">Çıkış</th><th className="s">Bakiye</th><th className="s">Birim maliyet</th></tr></thead>
              <tbody>
                {q.baslangic && <tr className="devir"><td data-l="Tarih">{tarih(q.baslangic)}</td><td colSpan={4}>Devreden bakiye</td><td /><td /><td data-l="Bakiye" className="s"><b>{miktar(veri.devir)}</b></td><td /></tr>}
                {veri.satirlar.map((s) => (
                  <tr key={s.id}>
                    <td data-l="Tarih">{tarih(s.tarih)}</td>
                    <td data-l="Evrak"><KaynakBag s={s} /></td>
                    <td data-l="Hareket">{HAREKET_ADLARI[s.tur]}</td>
                    <td data-l="Depo">{s.depoAdi}</td>
                    <td data-l="Açıklama">{s.aciklama ?? ''}</td>
                    <td data-l="Giriş" className="s arti">{s.giris ? miktar(s.giris) : ''}</td>
                    <td data-l="Çıkış" className="s eksi">{s.cikis ? miktar(s.cikis) : ''}</td>
                    <td data-l="Bakiye" className={`s ${s.bakiye < 0 ? 'eksi' : ''}`}><b>{miktar(s.bakiye)}</b></td>
                    <td data-l="Birim maliyet" className="s">{s.birimMaliyet == null ? '' : tl(s.birimMaliyet)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={5}>Toplam ({veri.satirlar.length} hareket)</td><td className="s">{miktar(veri.toplamGiris)}</td><td className="s">{miktar(veri.toplamCikis)}</td><td className="s"><b>{miktar(veri.sonBakiye)}</b></td><td /></tr></tfoot>
            </table></div>
          )}
        </section>
      )}
    </>
  );
}

function Bakiye({ n }: { n: number }) {
  if (Math.abs(n) < 0.005) return <span>{tl(0)}</span>;
  return <span className={n > 0 ? 'arti' : 'eksi'}>{tl(Math.abs(n))} {n > 0 ? '(B)' : '(A)'}</span>;
}

export function CariEkstresiSayfasi({ cariId, bolum }: { cariId?: string; bolum: EkstreBolumu }) {
  const { api, firmaId, git, ben } = useBaglam();
  const [q, setQ] = useState<EkstreSorgusu>({});
  const cariler = useVeri(() => api.cariler(firmaId), [firmaId]);
  const { veri, hata } = useVeri(async () => (cariId ? api.cariEkstresi(firmaId, cariId, q) : undefined), [firmaId, cariId, q]);
  const onEk = bolum === 'rapor' ? 'rapor-cariekstre' : 'cariekstre';
  const firma = ben.firmalar.find((f) => f.id === firmaId)?.unvan;
  const c = veri?.cari;
  return (
    <>
      <Baslik ikon={bolum === 'rapor' ? 'raporlar' : 'cariler'} baslik={bolum === 'rapor' ? 'Raporlar' : 'Cariler'}
        aciklama="Carinin seçilen dönemdeki borç ve alacakları, devreden bakiye ve yürüyen bakiyeyle. (B) borçlu, (A) alacaklı.">
        {veri && <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>}
        {cariId && <button onClick={() => git(`cari-${cariId}`)}><Ikon ad="cariler" />Cari kartı</button>}
      </Baslik>
      {bolum === 'rapor' ? <RaporSekmeleri aktif="cari" /> : <CariSekmeleri aktif="ekstre" />}
      <div className="filtre">
        <label>Cari
          <select id="ekstre-cari" value={cariId ?? ''} onChange={(e) => git(e.target.value ? `${onEk}-${e.target.value}` : onEk)}>
            <option value="">Cari seçin</option>
            {(cariler.veri ?? []).map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.unvan}</option>)}
          </select>
        </label>
        <DonemSecimi q={q} setQ={setQ} />
      </div>
      {!cariId && <section className="panel"><p className="bos">Ekstresini görmek istediğiniz cariyi seçin.</p></section>}
      {cariId && <Durum hata={hata} yukleniyor={!veri} />}
      {veri && c && (
        <section className="panel ekstre">
          <div className="ekstre-baslik">
            <div>
              <small>{firma}</small><h2>{c.unvan}</h2>
              <span className="kod">{c.kod}{c.vergiNo ? ` · VKN ${c.vergiNo}` : ''}{c.vergiDairesi ? ` · ${c.vergiDairesi}` : ''}</span>
              {(c.adres || c.il) && <div className="kod">{[c.adres, c.ilce, c.il].filter(Boolean).join(', ')}</div>}
              <div className="kod">Cari hesap ekstresi · {donemYazi(q)}</div>
            </div>
            <dl className="ekstre-ozet">
              <div><dt>Devir</dt><dd><Bakiye n={veri.devir} /></dd></div>
              <div><dt>Borç</dt><dd>{tl(veri.toplamBorc)}</dd></div>
              <div><dt>Alacak</dt><dd>{tl(veri.toplamAlacak)}</dd></div>
              <div><dt>Bakiye</dt><dd><b><Bakiye n={veri.sonBakiye} /></b></dd></div>
            </dl>
          </div>
          {veri.satirlar.length === 0 && !q.baslangic ? <p className="bos">Bu carinin hareketi yok.</p> : (
            <div className="scroll"><table className="stack ekstre-tablo">
              <thead><tr><th>Tarih</th><th>Belge türü</th><th>Belge no</th><th>Açıklama</th><th className="s">Borç</th><th className="s">Alacak</th><th className="s">Bakiye</th></tr></thead>
              <tbody>
                {q.baslangic && <tr className="devir"><td data-l="Tarih">{tarih(q.baslangic)}</td><td colSpan={3}>Devreden bakiye</td><td /><td /><td data-l="Bakiye" className="s"><b><Bakiye n={veri.devir} /></b></td></tr>}
                {veri.satirlar.map((s) => (
                  <tr key={s.id}>
                    <td data-l="Tarih">{tarih(s.tarih)}</td>
                    <td data-l="Belge türü">{BELGE_TURLERI[s.belgeTuru]}</td>
                    <td data-l="Belge no">{s.faturaId ? <a className="kod" href={`#fatura-${s.faturaId}`}>{s.belgeNo}</a> : <span className="kod">{s.belgeNo ?? ''}</span>}</td>
                    <td data-l="Açıklama">{s.aciklama ?? ''}</td>
                    <td data-l="Borç" className="s">{s.borc ? tl(s.borc) : ''}</td>
                    <td data-l="Alacak" className="s">{s.alacak ? tl(s.alacak) : ''}</td>
                    <td data-l="Bakiye" className="s"><b><Bakiye n={s.bakiye} /></b></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={4}>Toplam ({veri.satirlar.length} hareket)</td><td className="s">{tl(veri.toplamBorc)}</td><td className="s">{tl(veri.toplamAlacak)}</td><td className="s"><b><Bakiye n={veri.sonBakiye} /></b></td></tr></tfoot>
            </table></div>
          )}
        </section>
      )}
    </>
  );
}

/** Tüm carilerin hareketleri: cari, belge türü, tarih ve metinle süzülür. */
export function CariHareketleri() {
  const { api, firmaId, git } = useBaglam();
  const [f, setF] = useState<{ ara?: string; cariId?: string; belgeTuru?: string; baslangic?: string; bitis?: string }>({});
  const cariler = useVeri(() => api.cariler(firmaId), [firmaId]);
  const { veri, hata } = useVeri(() => api.cariHareketleri(firmaId, f), [firmaId, f]);
  const toplam = (veri ?? []).reduce((t, h) => ({ borc: t.borc + h.borc, alacak: t.alacak + h.alacak }), { borc: 0, alacak: 0 });
  return (
    <>
      <Baslik ikon="cariler" baslik="Cariler" aciklama="Tüm carilerin fatura, tahsilat, ödeme ve diğer hareketleri. Satıra tıklayınca carinin ekstresi açılır." />
      <CariSekmeleri aktif="hareketler" />
      <div className="filtre">
        <label>Ara<input id="ch-ara" placeholder="Ünvan, belge no, açıklama" value={f.ara ?? ''} onChange={(e) => setF({ ...f, ara: e.target.value || undefined })} /></label>
        <label>Cari<select id="ch-cari" value={f.cariId ?? ''} onChange={(e) => setF({ ...f, cariId: e.target.value || undefined })}>
          <option value="">Tüm cariler</option>{(cariler.veri ?? []).map((c) => <option key={c.id} value={c.id}>{c.unvan}</option>)}
        </select></label>
        <label>Belge türü<select id="ch-tur" value={f.belgeTuru ?? ''} onChange={(e) => setF({ ...f, belgeTuru: e.target.value || undefined })}>
          <option value="">Tümü</option>{Object.entries(BELGE_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
        <label>Başlangıç<input type="date" value={f.baslangic ?? ''} onChange={(e) => setF({ ...f, baslangic: e.target.value || undefined })} /></label>
        <label>Bitiş<input type="date" value={f.bitis ?? ''} onChange={(e) => setF({ ...f, bitis: e.target.value || undefined })} /></label>
      </div>
      <section className="panel">
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && (veri.length === 0 ? <p className="bos">Hareket bulunamadı.</p> : (
          <div className="scroll"><table className="stack">
            <thead><tr><th>Tarih</th><th>Cari</th><th>Belge türü</th><th>Belge no</th><th>Açıklama</th><th className="s">Borç</th><th className="s">Alacak</th></tr></thead>
            <tbody>{veri.map((h) => (
              <tr key={h.id} className="tik" onClick={() => git(`cariekstre-${h.cariId}`)}>
                <td data-l="Tarih">{tarih(h.tarih)}</td>
                <td data-l="Cari"><b>{h.cariUnvan}</b><div className="kod">{h.cariKod}</div></td>
                <td data-l="Belge türü">{BELGE_TURLERI[h.belgeTuru]}</td>
                <td data-l="Belge no">{h.faturaId ? <a className="kod" href={`#fatura-${h.faturaId}`} onClick={(e) => e.stopPropagation()}>{h.belgeNo}</a> : <span className="kod">{h.belgeNo ?? ''}</span>}</td>
                <td data-l="Açıklama">{h.aciklama ?? ''}</td>
                <td data-l="Borç" className="s">{h.borc ? tl(h.borc) : ''}</td>
                <td data-l="Alacak" className="s">{h.alacak ? tl(h.alacak) : ''}</td>
              </tr>
            ))}</tbody>
            <tfoot><tr><td colSpan={5}>Toplam ({veri.length} hareket)</td><td className="s">{tl(toplam.borc)}</td><td className="s">{tl(toplam.alacak)}</td></tr></tfoot>
          </table></div>
        ))}
      </section>
    </>
  );
}
