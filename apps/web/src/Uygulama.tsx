import { useEffect, useMemo, useState } from 'react';
import type { Api, Ben } from './api/tipler';
import { Baglam } from './baglam';
import { Durum, hataMesaji } from './bilesenler/ortak';
import { Giris } from './sayfalar/Giris';
import { Panel } from './sayfalar/Panel';
import { CariDetay, Cariler } from './sayfalar/Cariler';
import { Urunler } from './sayfalar/Urunler';
import { Depolar } from './sayfalar/Depolar';
import { Stok } from './sayfalar/Stok';
import { Aktarim } from './sayfalar/Aktarim';
import { Raporlar } from './sayfalar/Raporlar';
import { Asistan } from './sayfalar/Asistan';

const MENU = [
  { rota: 'panel', ad: 'Özet', izin: '' },
  { rota: 'asistan', ad: 'Asistan', izin: 'cari.oku|stok.oku' },
  { rota: 'cariler', ad: 'Cariler', izin: 'cari.oku' },
  { rota: 'urunler', ad: 'Ürünler', izin: 'stok.oku' },
  { rota: 'depolar', ad: 'Depolar', izin: 'stok.oku' },
  { rota: 'stok', ad: 'Stok', izin: 'stok.oku' },
  { rota: 'raporlar', ad: 'Raporlar', izin: 'cari.oku|stok.oku' },
  { rota: 'aktarim', ad: 'Veri aktarımı', izin: 'cari.yaz|stok.yaz' },
];

const hashOku = () => location.hash.slice(1) || 'panel';
const sakla = (k: string, v?: string) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* yok say */ } };
const getir = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

export function Uygulama({ api, demo, sifirla }: { api: Api; demo: boolean; sifirla?: () => void }) {
  const [oturum, setOturum] = useState(api.oturumVar());
  const [ben, setBen] = useState<Ben>();
  const [hata, setHata] = useState<string>();
  const [firmaId, setFirmaId] = useState<string>();
  const [rota, setRota] = useState(hashOku);

  useEffect(() => {
    const dinle = () => setRota(hashOku());
    addEventListener('hashchange', dinle);
    return () => removeEventListener('hashchange', dinle);
  }, []);

  useEffect(() => {
    if (!oturum) return;
    api.ben().then((b) => {
      setBen(b);
      const kayitli = getir('erp.firma');
      setFirmaId(b.firmalar.some((f) => f.id === kayitli) ? kayitli! : b.firmalar[0]?.id);
    }, (e) => { setHata(hataMesaji(e)); api.cikis(); setOturum(false); });
  }, [oturum, api]);

  const baglam = useMemo(() => ben && firmaId ? {
    api, ben, firmaId,
    git: (r: string) => { location.hash = r; },
    izin: (i: string) => {
      const iz = ben.firmalar.find((f) => f.id === firmaId)?.izinler ?? [];
      return iz.includes('*') || iz.includes(i);
    },
  } : undefined, [api, ben, firmaId]);

  if (!oturum) return <Giris api={api} demo={demo} girildi={() => { setHata(undefined); setOturum(true); }} />;
  if (!baglam) return <main><Durum hata={hata} yukleniyor /></main>;

  const anaRota = rota.startsWith('cari-') ? 'cariler' : rota.startsWith('stok') ? 'stok' : rota;
  let sayfa;
  if (rota.startsWith('cari-')) sayfa = <CariDetay key={rota} cariId={rota.slice(5)} />;
  else if (rota.startsWith('stok-')) sayfa = <Stok key={rota} depoId={rota.slice(5)} />;
  else if (rota === 'cariler') sayfa = <Cariler />;
  else if (rota === 'urunler') sayfa = <Urunler />;
  else if (rota === 'depolar') sayfa = <Depolar />;
  else if (rota === 'stok') sayfa = <Stok key="stok" />;
  else if (rota === 'aktarim') sayfa = <Aktarim />;
  else if (rota === 'raporlar') sayfa = <Raporlar />;
  else if (rota === 'asistan') sayfa = <Asistan />;
  else sayfa = <Panel />;

  return (
    <Baglam.Provider value={baglam}>
      <div className="duzen">
        <aside className="yan">
          <div className="logo">Ajanlı <span>ERP</span></div>
          {ben!.firmalar.length > 1 && (
            <select aria-label="Firma" id="firma-secici" value={firmaId} onChange={(e) => {
              setFirmaId(e.target.value); sakla('erp.firma', e.target.value);
              if (rota.includes('-')) location.hash = anaRota;
            }}>
              {ben!.firmalar.map((f) => <option key={f.id} value={f.id}>{f.unvan}</option>)}
            </select>
          )}
          <nav>
            {MENU.filter((m) => !m.izin || m.izin.split('|').some(baglam.izin)).map((m) => (
              <a key={m.rota} href={`#${m.rota}`} className={anaRota === m.rota ? 'aktif' : ''}>{m.ad}</a>
            ))}
          </nav>
          <div className="alt">
            <span>{ben!.adSoyad}</span>
            <button onClick={() => { api.cikis(); sakla('erp.firma'); setBen(undefined); setOturum(false); }}>Çıkış</button>
            {demo && sifirla && <button onClick={() => { sifirla(); location.reload(); }}>Örnek veriyi sıfırla</button>}
          </div>
        </aside>
        <main key={firmaId}>{sayfa}</main>
      </div>
    </Baglam.Provider>
  );
}
