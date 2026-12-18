/**
 * Muhasebe hesabı seçme kutusu: kod yazılır ya da listeden seçilir, seçilen hesabın adı altında görünür.
 * Kartlardaki "Muhasebe hesabı" alanları, bağlantı tanımları ve elle fiş satırları bunu kullanır.
 */
import { useId } from 'react';
import type { MuhasebeHesabi } from '../api/tipler';
import { useVeri } from './ortak';
import { useBaglam } from '../baglam';

/** Firmanın hesap planını bir kez yükler (muhasebe izni yoksa boş liste). */
export function useHesapPlani() {
  const { api, firmaId, izin } = useBaglam();
  return useVeri(() => (izin('muhasebe.oku') ? api.muhasebeHesaplari(firmaId) : Promise.resolve([] as MuhasebeHesabi[])), [firmaId]);
}

export function HesapSecici(p: {
  id?: string; value: string; onChange: (kod: string) => void; hesaplar?: MuhasebeHesabi[];
  /** Yalnızca alt hesabı olmayan (kayıt yapılabilen) hesaplar listelensin. */
  yalnizMuavin?: boolean; required?: boolean; disabled?: boolean; placeholder?: string; adGizle?: boolean;
}) {
  const liste = useId();
  const hs = p.hesaplar ?? [];
  const secenekler = hs.filter((h) => h.aktif && (!p.yalnizMuavin || !h.altVar));
  const sec = hs.find((h) => h.kod === p.value.trim());
  const uyari = p.value.trim() && hs.length > 0 && (!sec ? 'Hesap planında yok' : p.yalnizMuavin && sec.altVar ? 'Alt hesabı var, kayıt yapılamaz' : undefined);
  return (
    <span className="hesap-secici">
      <input id={p.id} list={liste} value={p.value} required={p.required} disabled={p.disabled} placeholder={p.placeholder ?? 'Hesap kodu'}
        autoComplete="off" spellCheck={false} onChange={(e) => p.onChange(e.target.value.split(' ')[0])} className="kod" />
      <datalist id={liste}>{secenekler.map((h) => <option key={h.kod} value={h.kod}>{h.ad}</option>)}</datalist>
      {!p.adGizle && <small className={uyari ? 'uyari-yazi' : ''}>{uyari || sec?.ad || '\u00a0'}</small>}
    </span>
  );
}

/**
 * Kartlardaki "Muhasebe hesabı" ve "Muh. bağlantısı" alanları (stok ve cari kartı).
 * Hesap boşsa bağlantı kodunun hesabı, o da yoksa genel bağlantı kullanılır.
 */
export function KartMuhasebeAlanlari(p: {
  tur: 'stok' | 'cari'; kod: string; baglantiId: string; degistir: (x: { kod?: string; baglantiId?: string }) => void; disabled?: boolean; onEk?: string;
}) {
  const { api, firmaId, izin } = useBaglam();
  const plan = useHesapPlani();
  const baglantilar = useVeri(() => (izin('muhasebe.oku') ? api.muhasebeBaglantilari(firmaId, p.tur) : Promise.resolve([])), [firmaId, p.tur]);
  if (!izin('muhasebe.oku')) return <p className="ipucu">Muhasebe alanlarını görme yetkiniz yok.</p>;
  const b = baglantilar.veri?.find((x) => x.id === p.baglantiId);
  const onEk = p.onEk ?? 'k';
  return (
    <>
      <label>Muhasebe hesabı
        <HesapSecici id={`${onEk}-muhasebeKodu`} value={p.kod} onChange={(kod) => p.degistir({ kod })} hesaplar={plan.veri} yalnizMuavin disabled={p.disabled}
          placeholder={p.tur === 'cari' ? 'Boşsa otomatik açılır' : 'Boşsa bağlantıdan'} />
      </label>
      <label>Muh. bağlantısı
        <select id={`${onEk}-muhBaglantiId`} value={p.baglantiId} disabled={p.disabled} onChange={(e) => p.degistir({ baglantiId: e.target.value })}>
          <option value="">Genel bağlantı</option>
          {(baglantilar.veri ?? []).filter((x) => x.aktif || x.id === p.baglantiId).map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.ad}</option>)}
        </select>
        <small>{b ? Object.values(b.hesaplar).filter(Boolean).join(' · ') || '\u00a0' : 'Genel ve KDV bağlantıları kullanılır'}</small>
      </label>
    </>
  );
}
