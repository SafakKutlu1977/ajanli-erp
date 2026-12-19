/**
 * Bordro ekranları: bordro listesi ve detayı (hesapla, elle düzelt, tahakkuk, ödeme, geri al), başka programdan
 * bordro aktarımı, İK tahakkuk/ödeme fişleri ve maaş raporları (brüt/net yıllık tablo, genel tablo, maaş listesi).
 */
import { useMemo, useState } from 'react';
import {
  AY_ADLARI, BORDRO_AKTARIM_ALANLARI, BORDRO_ALAN_ADLARI, aylikGenelTablo, bordroAktarimEsle, bordroHesapla, bordroParametreleri, donemAdi, sadelestir, yillikTablo,
  type BordroKalemi, type BordroRaporSatiri, type BordroSatirGirdisi, type BordroSonucu, type IkFisTuru,
} from '@erp/ortak';
import type { BordroAktarimSonucu, BordroDetay, BordroDurumu, BordroOzeti, BordroSatiri, IkFisKaydi, Personel } from '../api/ikTipler';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import { type IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, Kunye, ListeDuzeni, OzetSerit, SayfaSerit, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { onayla } from '../bilesenler/Onay';
import { Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { dosyaIndir, xlsxYaz, XLSX_TURU } from '../bilesenler/xlsxYaz';
import { dosyaOku, type Dosya } from './Aktarim';

export const BORDRO_DURUMLARI: Record<BordroDurumu, { ad: string; sinif: string }> = {
  taslak: { ad: 'Taslak', sinif: 'sari' }, tahakkuk: { ad: 'Tahakkuk etti', sinif: 'mavi' }, odendi: { ad: 'Ödendi', sinif: 'yesil' },
};
const yilSecenekleri = () => { const y = Number(bugun().slice(0, 4)); return [y + 1, y, y - 1, y - 2]; };
const oncekiAy = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

// ===================================================================== Bordro listesi
export function BordroListesi() {
  const { api, firmaId, izin, git } = useBaglam();
  const [yil, setYil] = useState(Number(bugun().slice(0, 4)));
  const [yeni, setYeni] = useState(false);
  const [donem, setDonem] = useState(bugun().slice(0, 7));
  const { veri, hata, yenile } = useVeri(() => api.bordrolar(firmaId, yil), [firmaId, yil]);
  const yazabilir = izin('ik.yaz');
  const sutunlar: IzgaraSutunu<BordroOzeti>[] = [
    { ad: 'donem', baslik: 'Dönem', deger: (b) => b.donem, metin: (b) => donemAdi(b.donem), goster: (b) => <b>{donemAdi(b.donem)}</b> },
    { ad: 'durum', baslik: 'Durum', deger: (b) => BORDRO_DURUMLARI[b.durum].ad, goster: (b) => <span className={`etiket durum ${BORDRO_DURUMLARI[b.durum].sinif}`}>{BORDRO_DURUMLARI[b.durum].ad}</span> },
    { ad: 'kaynak', baslik: 'Kaynak', deger: (b) => (b.kaynak === 'aktarim' ? `Aktarım${b.kaynakProgram ? ` (${b.kaynakProgram})` : ''}` : 'Dawn hesapladı') },
    { ad: 'kisi', baslik: 'Kişi', s: true, deger: (b) => b.kisi },
    { ad: 'brut', baslik: 'Toplam brüt', s: true, deger: (b) => b.brut, metin: (b) => tl(b.brut) },
    { ad: 'net', baslik: 'Net', s: true, deger: (b) => b.net, metin: (b) => tl(b.net) },
    { ad: 'odenecek', baslik: 'Ödenecek', s: true, deger: (b) => b.odenecek, metin: (b) => tl(b.odenecek), goster: (b) => <b>{tl(b.odenecek)}</b> },
    { ad: 'maliyet', baslik: 'İşveren maliyeti', s: true, deger: (b) => b.maliyet, metin: (b) => tl(b.maliyet) },
    { ad: 'tahakkuk', baslik: 'Tahakkuk fişi', deger: (b) => b.tahakkukFisi?.no ?? '' },
    { ad: 'odeme', baslik: 'Ödeme fişi', deger: (b) => b.odemeFisi?.no ?? '' },
  ];
  const iz = useListeIzgarasi<BordroOzeti>({ ad: 'ikbordro', satirlar: veri, sutunlar, kimlik: (b) => b.id, ac: (b) => git(`ik-bordro-${b.id}`),
    bosMetin: `${yil} yılında bordro yok. "Yeni bordro" ile dönemi seçip hesaplatın ya da başka programdan aktarın.`,
    altBilgi: (l) => <>Brüt <b>{tl(l.reduce((t, b) => t + b.brut, 0))}</b> · Maliyet <b>{tl(l.reduce((t, b) => t + b.maliyet, 0))}</b></> });
  const ac = () => { setDonem(veri?.some((b) => b.donem === bugun().slice(0, 7)) ? bugun().slice(0, 7) : oncekiAy() > (veri?.[0]?.donem ?? '') ? oncekiAy() : bugun().slice(0, 7)); setYeni(true); };
  useKisayollar({ Insert: yazabilir && ac, F4: !!iz.sec && (() => git(`ik-bordro-${iz.sec!.id}`)), F5: yenile });
  return (
    <>
      <SayfaSerit ikon="fatura" baslik="Bordro listesi" sayi={`${iz.liste.length} dönem`}>
        <label className="satir-ici">Yıl<select id="bordro-yil" value={yil} onChange={(e) => setYil(Number(e.target.value))}>{yilSecenekleri().map((y) => <option key={y}>{y}</option>)}</select></label>
      </SayfaSerit>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="ikbordro.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni bordro (hesapla)" kisayol="Ins" onClick={ac} />}
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && git(`ik-bordro-${iz.sec.id}`)} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <IslemGrubu anahtar="ikbordro.yardimci" baslik="Yardımcı işlemler">
          {yazabilir && <Islem ikon="aktarim" yazi="Başka programdan aktar" onClick={() => git('ik-bordroaktar')} />}
          <Islem ikon="muhasebe" yazi="Tahakkuk fişleri" onClick={() => git('ik-fisler-tahakkuk')} />
          <Islem ikon="para" yazi="Ödeme fişleri" onClick={() => git('ik-fisler-odeme')} />
          <Islem ikon="rapor" yazi="Brüt maaş tablosu" onClick={() => git('ik-rapor-brut')} />
        </IslemGrubu>
        <p className="ipucu panel-not">Bordro personel kartlarındaki ücretten, ay içindeki ücretsiz izin/rapor günlerinden, PDKS fazla mesaisinden ve sabit ek ödemelerden hesaplanır. Parametreler {bordroParametreleri(yil).yil} yılı içindir.</p>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
      </ListeDuzeni>
      <Pencere baslik="Yeni bordro" kaydetYazi="Hesapla" acik={yeni} kapat={() => setYeni(false)}
        onKaydet={async () => { const b = await api.bordroHesapla(firmaId, donem); git(`ik-bordro-${b.id}`); }}>
        <label>Dönem<input id="bordro-donem" type="month" required value={donem} onChange={(e) => setDonem(e.target.value)} /></label>
        <p className="ipucu">Dönemde çalışan bütün personelin bordrosu taslak olarak hesaplanır. Dönemin taslak bordrosu varsa yeniden hesaplanır; elle düzelttiğiniz satırlar korunur.</p>
      </Pencere>
    </>
  );
}

// ===================================================================== Bordro detayı
const PARA = (n: number) => tl(n);
export function BordroDetaySayfasi({ id }: { id: string }) {
  const { api, firmaId, izin, git } = useBaglam();
  const [b, setB] = useState<BordroDetay>();
  const [yHata, setYHata] = useState<string>();
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const [duzen, setDuzen] = useState<BordroSatiri>();
  const [g, setG] = useState<BordroSatirGirdisi>({ gun: 30, fazlaMesaiSaat: 0, ekOdemeler: [], kesintiler: [] });
  const [odeme, setOdeme] = useState<{ tarih: string; hesap: 'banka' | 'kasa' }>();
  const [pusula, setPusula] = useState(false);
  useMemo(() => { api.bordro(firmaId, id).then(setB, (e) => setYHata(hataMesaji(e))); }, [api, firmaId, id]);
  const yazabilir = izin('ik.yaz');
  const islem = async (fn: () => Promise<BordroDetay>, basari: string) => {
    setMesaj(undefined);
    try { setB(await fn()); setMesaj({ metin: basari }); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const sutunlar: IzgaraSutunu<BordroSatiri>[] = [
    { ad: 'kod', baslik: 'Sicil', deger: (s) => s.personelKod, goster: (s) => <span className="kod">{s.personelKod}</span> },
    { ad: 'ad', baslik: 'Adı soyadı', deger: (s) => s.adSoyad, goster: (s) => <b>{s.adSoyad}{s.elle && <small title="Elle düzeltildi"> ✎</small>}</b> },
    { ad: 'departman', baslik: 'Departman', deger: (s) => s.departman },
    { ad: 'gun', baslik: 'Gün', s: true, deger: (s) => s.sonuc.gun },
    ...(['asilUcret', 'fazlaMesai', 'ekOdeme', 'brut', 'sgkMatrahi', 'sgkIsci', 'issizlikIsci', 'gvMatrahi', 'kumulatifMatrah', 'hesaplananGv', 'gvIstisnasi', 'gelirVergisi',
      'damgaVergisi', 'net', 'kesinti', 'odenecek', 'sgkIsveren', 'issizlikIsveren', 'tesvikTutari', 'maliyet'] as const).map((k): IzgaraSutunu<BordroSatiri> => ({
      ad: k, baslik: BORDRO_ALAN_ADLARI[k], s: true, deger: (s) => s.sonuc[k], metin: (s) => PARA(s.sonuc[k]),
      goster: (s) => (['odenecek', 'net', 'brut'].includes(k) ? <b>{PARA(s.sonuc[k])}</b> : s.sonuc[k] ? PARA(s.sonuc[k]) : ''),
    })),
  ];
  const iz = useListeIzgarasi<BordroSatiri>({
    ad: 'ikbordrodetay', satirlar: b?.satirlar, sutunlar, kimlik: (s) => s.id,
    gizli: ['departman', 'sgkMatrahi', 'gvMatrahi', 'kumulatifMatrah', 'hesaplananGv', 'gvIstisnasi', 'issizlikIsveren', 'tesvikTutari', 'kesinti'],
    ac: yazabilir && b?.durum === 'taslak' && b.kaynak === 'hesap' ? (s) => { setDuzen(s); setG(structuredClone(s.girdi)); } : undefined,
    altBilgi: (l) => <>Brüt <b>{tl(l.reduce((t, s) => t + s.sonuc.brut, 0))}</b> · Ödenecek <b>{tl(l.reduce((t, s) => t + s.sonuc.odenecek, 0))}</b></>,
  });
  const taslak = b?.durum === 'taslak';
  const geriAl = async () => {
    if (!b || !(await onayla(b.durum === 'odendi' ? 'Ödeme fişi ve muhasebe kaydı silinsin mi?' : 'Tahakkuk fişi ve muhasebe kaydı silinip bordro taslağa dönsün mü?', { tehlike: true, evet: 'Geri al' }))) return;
    islem(() => api.bordroGeriAl(firmaId, id), 'Geri alındı.');
  };
  const sil = async () => {
    if (!b || !(await onayla(`${donemAdi(b.donem)} bordrosu silinsin mi?`, { tehlike: true, evet: 'Sil' }))) return;
    try { await api.bordroSil(firmaId, id); git('ik-bordrolar'); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const excel = () => {
    if (!b) return;
    const kalemler = ['gun', 'asilUcret', 'fazlaMesai', 'ekOdeme', 'brut', 'sgkMatrahi', 'sgkIsci', 'issizlikIsci', 'gvMatrahi', 'kumulatifMatrah', 'hesaplananGv', 'gvIstisnasi',
      'gelirVergisi', 'hesaplananDv', 'dvIstisnasi', 'damgaVergisi', 'net', 'kesinti', 'odenecek', 'sgkIsveren', 'issizlikIsveren', 'tesvikTutari', 'maliyet'] as const;
    const baslik = ['Sicil', 'TC kimlik no', 'Adı soyadı', ...kalemler.map((k) => (k === 'gun' ? 'Gün' : BORDRO_ALAN_ADLARI[k]))];
    const satirlar = b.satirlar.map((s) => [s.personelKod, s.tckn ?? '', s.adSoyad, ...kalemler.map((k) => s.sonuc[k])]);
    dosyaIndir(`bordro-${b.donem}.xlsx`, xlsxYaz([{ ad: donemAdi(b.donem), satirlar: [baslik, ...satirlar] }]), XLSX_TURU).catch(() => undefined);
  };
  useKisayollar({ F5: () => api.bordro(firmaId, id).then(setB), Escape: () => git('ik-bordrolar') });
  if (yHata) return <><button className="sade geri" onClick={() => git('ik-bordrolar')}>← Bordro listesi</button><Durum hata={yHata} yukleniyor={false} /></>;
  if (!b) return <Durum yukleniyor />;
  const t = b.toplam;
  const sec = iz.sec;
  return (
    <>
      <button className="sade geri" onClick={() => git('ik-bordrolar')}>← Bordro listesi</button>
      <SayfaSerit ikon="fatura" baslik={`${donemAdi(b.donem)} bordrosu`} sayi={<span className={`etiket durum ${BORDRO_DURUMLARI[b.durum].sinif}`}>{BORDRO_DURUMLARI[b.durum].ad}</span>} />
      {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{mesaj.metin}</div>}
      <Kunye ogeler={[
        ['Kaynak', b.kaynak === 'aktarim' ? `Başka programdan aktarıldı${b.kaynakProgram ? ` (${b.kaynakProgram})` : ''}` : 'Dawn hesapladı'],
        ['Personel', b.kisi], ['Toplam brüt', tl(t.brut)], ['SGK işçi + işsizlik', tl(t.sgkIsci + t.issizlikIsci)], ['Gelir vergisi', tl(t.gelirVergisi)],
        ['Damga vergisi', tl(t.damgaVergisi)], ['Net', tl(t.net)], ['Kesintiler', tl(t.kesinti)], ['Ödenecek', tl(t.odenecek)],
        ['İşveren SGK + işsizlik', tl(t.sgkIsveren + t.issizlikIsveren)], ['Teşvik', t.tesvikTutari ? tl(t.tesvikTutari) : ''], ['İşveren maliyeti', tl(t.maliyet)],
        ['Tahakkuk fişi', b.tahakkukFisi ? `${b.tahakkukFisi.no} · ${tarih(b.tahakkukFisi.tarih)}${b.tahakkukFisi.muhasebeFisNo ? ` · muhasebe ${b.tahakkukFisi.muhasebeFisNo}` : ''}` : ''],
        ['Ödeme fişi', b.odemeFisi ? `${b.odemeFisi.no} · ${tarih(b.odemeFisi.tarih)} · ${b.odemeFisi.odemeHesabi === 'kasa' ? 'kasa' : 'banka'}${b.odemeFisi.muhasebeFisNo ? ` · muhasebe ${b.odemeFisi.muhasebeFisNo}` : ''}` : ''],
      ]} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="ikbordrodetay.islem" baslik="İşlemler">
          {yazabilir && taslak && b.kaynak === 'hesap' && <Islem ikon="yenile" yazi="Yeniden hesapla" onClick={() => islem(() => api.bordroHesapla(firmaId, b.donem), 'Yeniden hesaplandı; elle düzeltilen satırlar korundu.')} />}
          {yazabilir && taslak && b.kaynak === 'hesap' && <Islem ikon="ayarlar" yazi="Kartlardan sıfırdan hesapla" onClick={async () => {
            if (await onayla('Elle yapılan düzeltmeler silinip bütün satırlar personel kartlarından yeniden hesaplansın mı?', { evet: 'Hesapla' })) islem(() => api.bordroHesapla(firmaId, b.donem, true), 'Bütün satırlar yeniden hesaplandı.');
          }} />}
          {yazabilir && taslak && b.kaynak === 'hesap' && <Islem ikon="not" yazi="Satırı düzelt" kisayol="Enter" disabled={!sec} onClick={() => { if (sec) { setDuzen(sec); setG(structuredClone(sec.girdi)); } }} />}
          {yazabilir && taslak && <Islem ikon="onay" yazi="Tahakkuk et" onClick={() => islem(() => api.bordroTahakkuk(firmaId, id), 'Tahakkuk fişi oluşturuldu ve muhasebeye işlendi.')} />}
          {yazabilir && b.durum === 'tahakkuk' && <Islem ikon="para" yazi="Ödeme yap" onClick={() => setOdeme({ tarih: bugun(), hesap: 'banka' })} />}
          {yazabilir && !taslak && <Islem ikon="yenile" yazi={b.durum === 'odendi' ? 'Ödemeyi geri al' : 'Tahakkuku geri al'} onClick={geriAl} />}
        </IslemGrubu>
        <IslemGrubu anahtar="ikbordrodetay.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="yazdir" yazi="Bordro pusulası" disabled={!sec} onClick={() => setPusula(true)} />
          <Islem ikon="indir" yazi="Excel'e aktar" onClick={excel} />
          <Islem ikon="yazdir" yazi="Bordroyu yazdır" onClick={() => print()} />
          {b.tahakkukFisi?.muhasebeFisId && <Islem ikon="muhasebe" yazi="Tahakkuk muhasebe fişi" onClick={() => git(`muhfis-${b.tahakkukFisi!.muhasebeFisId}`)} />}
          {b.odemeFisi?.muhasebeFisId && <Islem ikon="muhasebe" yazi="Ödeme muhasebe fişi" onClick={() => git(`muhfis-${b.odemeFisi!.muhasebeFisId}`)} />}
        </IslemGrubu>
        {yazabilir && taslak && <IslemGrubu anahtar="ikbordrodetay.sil" baslik="Silme işlemleri"><Islem ikon="sil" yazi="Bordroyu sil" tehlike onClick={sil} /></IslemGrubu>}
      </>}>
        {iz.izgara}
        {sec && (
          <AltPanel ikon="para" baslik={<>{sec.adSoyad} · hesap dökümü</>}>
            <BordroDokumu s={sec.sonuc} girdi={sec.girdi} />
          </AltPanel>
        )}
      </ListeDuzeni>
      <Pencere genis baslik={duzen ? `${duzen.adSoyad} · ${donemAdi(b.donem)}` : ''} acik={!!duzen} kapat={() => setDuzen(undefined)} kaydetYazi="Hesapla ve kaydet"
        onKaydet={async () => { setB(await api.bordroSatirGuncelle(firmaId, id, duzen!.id, g)); setMesaj({ metin: 'Satır yeniden hesaplandı.' }); }}>
        <div className="izgara">
          <label>Ücrete esas gün<input id="bs-gun" type="number" min={0} max={30} step="1" value={g.gun} onChange={(e) => setG({ ...g, gun: Number(e.target.value) })} /></label>
          <label>Fazla mesai (saat)<input id="bs-fm" type="number" min={0} step="0.5" value={g.fazlaMesaiSaat} onChange={(e) => setG({ ...g, fazlaMesaiSaat: Number(e.target.value) })} /></label>
        </div>
        <KalemTablosu baslik="Ek ödemeler" kalemler={g.ekOdemeler} ekOdeme degistir={(k) => setG({ ...g, ekOdemeler: k })} />
        <KalemTablosu baslik="Kesintiler (netten)" kalemler={g.kesintiler} degistir={(k) => setG({ ...g, kesintiler: k })} />
      </Pencere>
      <Pencere baslik="Bordro ödemesi" kaydetYazi="Ödeme fişi oluştur" acik={!!odeme} kapat={() => setOdeme(undefined)}
        onKaydet={async () => { setB(await api.bordroOde(firmaId, id, odeme!)); setMesaj({ metin: 'Ödeme fişi oluşturuldu ve muhasebeye işlendi.' }); }}>
        {odeme && <div className="izgara">
          <label>Ödeme tarihi<input id="bo-tarih" type="date" required value={odeme.tarih} onChange={(e) => setOdeme({ ...odeme, tarih: e.target.value })} /></label>
          <label>Ödeme hesabı<select id="bo-hesap" value={odeme.hesap} onChange={(e) => setOdeme({ ...odeme, hesap: e.target.value as 'banka' })}><option value="banka">Banka (toplu maaş ödemesi)</option><option value="kasa">Kasa</option></select></label>
        </div>}
        <p className="ipucu">Ödenecek net {tl(t.odenecek)} · {b.kisi} personel.</p>
      </Pencere>
      {pusula && sec && (
        <dialog open className="genis pusula" onClose={() => setPusula(false)}>
          <h2>Ücret hesap pusulası · {donemAdi(b.donem)}</h2>
          <p><b>{sec.adSoyad}</b> · Sicil {sec.personelKod}{sec.tckn ? ` · TCKN ${sec.tckn}` : ''}{sec.departman ? ` · ${sec.departman}` : ''}</p>
          <BordroDokumu s={sec.sonuc} girdi={sec.girdi} />
          <div className="dugmeler"><button className="ana" onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button><button onClick={() => setPusula(false)}>Kapat</button></div>
        </dialog>
      )}
    </>
  );
}

function KalemTablosu({ baslik, kalemler, degistir, ekOdeme }: { baslik: string; kalemler: BordroKalemi[]; degistir: (k: BordroKalemi[]) => void; ekOdeme?: boolean }) {
  const s = (i: number, x: Partial<BordroKalemi>) => degistir(kalemler.map((k, j) => (j === i ? { ...k, ...x } : k)));
  return (
    <>
      <h3>{baslik}</h3>
      <table className="veri-izgara sik"><thead><tr><th>Açıklama</th><th className="s">Tutar</th>{ekOdeme && <><th>SGK</th><th>GV</th><th>DV</th></>}<th /></tr></thead><tbody>
        {kalemler.map((k, i) => (
          <tr key={i}>
            <td><input aria-label="Açıklama" required maxLength={80} value={k.ad} onChange={(e) => s(i, { ad: e.target.value })} /></td>
            <td className="s"><input aria-label="Tutar" type="number" step="0.01" min={0} value={k.tutar} onChange={(e) => s(i, { tutar: Number(e.target.value) })} /></td>
            {ekOdeme && (['sgk', 'gv', 'dv'] as const).map((a) => <td key={a}><input type="checkbox" aria-label={a} checked={k[a] !== false} onChange={(e) => s(i, { [a]: e.target.checked })} /></td>)}
            <td><button type="button" className="sade" aria-label="Sil" onClick={() => degistir(kalemler.filter((_, j) => j !== i))}><Ikon ad="sil" /></button></td>
          </tr>
        ))}
        {!kalemler.length && <tr><td colSpan={ekOdeme ? 6 : 3} className="bos">Kalem yok.</td></tr>}
      </tbody></table>
      <button type="button" onClick={() => degistir([...kalemler, ekOdeme ? { ad: '', tutar: 0, sgk: true, gv: true, dv: true } : { ad: '', tutar: 0 }])}><Ikon ad="arti" />Kalem ekle</button>
    </>
  );
}

function BordroDokumu({ s, girdi }: { s: BordroSonucu; girdi: BordroSatirGirdisi }) {
  const satir = (a: string, v: number, sinif = '') => <tr key={a} className={sinif}><td>{a}</td><td className="s">{v < 0 ? <span className="eksi">{tl(v)}</span> : tl(v)}</td></tr>;
  return (
    <div className="bordro-dokum">
      <table className="veri-izgara sik"><caption>Kazançlar · {s.gun} gün</caption><tbody>
        {satir('Asıl ücret', s.asilUcret)}
        {s.fazlaMesai > 0 && satir(`Fazla mesai (${miktar(girdi.fazlaMesaiSaat)} saat)`, s.fazlaMesai)}
        {girdi.ekOdemeler.map((e) => satir(`${e.ad}${e.sgk === false ? ' (SGK istisna)' : ''}`, e.tutar))}
        {satir('Toplam brüt', s.brut, 'toplam')}
      </tbody></table>
      <table className="veri-izgara sik"><caption>Yasal kesintiler</caption><tbody>
        {satir(`SGK işçi payı (matrah ${tl(s.sgkMatrahi)})`, -s.sgkIsci)}
        {s.issizlikIsci > 0 && satir('İşsizlik işçi payı', -s.issizlikIsci)}
        {s.engelliIndirimi > 0 && satir('Engelli indirimi (matrahtan)', s.engelliIndirimi)}
        {satir(`Gelir vergisi (matrah ${tl(s.gvMatrahi)}, kümülatif ${tl(s.kumulatifMatrah)})`, -s.hesaplananGv)}
        {s.gvIstisnasi > 0 && satir('Asgari ücret GV istisnası', s.gvIstisnasi)}
        {satir('Damga vergisi', -s.hesaplananDv)}
        {s.dvIstisnasi > 0 && satir('Asgari ücret DV istisnası', s.dvIstisnasi)}
        {satir('Net ücret', s.net, 'toplam')}
      </tbody></table>
      <table className="veri-izgara sik"><caption>Ödeme ve işveren</caption><tbody>
        {girdi.kesintiler.map((k) => satir(k.ad, -k.tutar))}
        {satir('Ödenecek net', s.odenecek, 'toplam')}
        {satir('SGK işveren payı', s.sgkIsveren)}
        {s.issizlikIsveren > 0 && satir('İşsizlik işveren payı', s.issizlikIsveren)}
        {s.tesvikTutari > 0 && satir('5 puanlık hazine teşviki', -s.tesvikTutari)}
        {satir('İşveren maliyeti', s.maliyet, 'toplam')}
      </tbody></table>
    </div>
  );
}

// ===================================================================== Bordro aktarımı
const ORNEK_SUTUNLAR = ['TC Kimlik No', 'Sicil No', 'Adı Soyadı', 'Prim Günü', 'Toplam Brüt', 'SGK İşçi Payı', 'İşsizlik İşçi Payı', 'Gelir Vergisi', 'Damga Vergisi', 'Net Ücret', 'Diğer Kesintiler', 'Ödenecek', 'SGK İşveren Payı', 'İşsizlik İşveren Payı'];
function ornekDosya(personeller: Personel[], donem: string): Dosya {
  const satirlar = personeller.filter((p) => p.aktif && p.tckn).slice(0, 5).map((p) => {
    const s = bordroHesapla({ donem, gun: 30, ucretTipi: p.ucretTipi, ucret: p.ucret, sgkDurumu: p.sgkDurumu });
    const f = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return [p.tckn, p.kod, p.adSoyad, '30', f(s.brut), f(s.sgkIsci), f(s.issizlikIsci), f(s.gelirVergisi), f(s.damgaVergisi), f(s.net), '0,00', f(s.net), f(s.sgkIsveren), f(s.issizlikIsveren)];
  });
  satirlar.push(['10000000146', '', 'Yeni Çalışan', '15', '16.515,00', '2.312,10', '165,15', '0,00', '0,00', '14.037,75', '0,00', '14.037,75', '3.592,01', '330,30']);
  satirlar.push(['12345678901', '', 'Hatalı Satır', '30', 'abc', '', '', '', '', '', '', '', '', '']);
  return { ad: 'logo-bordro-icmal.xlsx (örnek)', sutunlar: ORNEK_SUTUNLAR, satirlar: satirlar.map((r) => Object.fromEntries(ORNEK_SUTUNLAR.map((c, i) => [c, r[i]]))) };
}
const sablonAnahtari = (sutunlar: string[]) => `erp.bordroaktar.${sutunlar.map(sadelestir).join('|')}`;

export function BordroAktarimi() {
  const { api, firmaId, git } = useBaglam();
  const [dosya, setDosya] = useState<Dosya>();
  const [esleme, setEsleme] = useState<Record<string, string>>({});
  const [donem, setDonem] = useState(oncekiAy());
  const [program, setProgram] = useState('');
  const [personelAc, setPersonelAc] = useState(true);
  const [sonuc, setSonuc] = useState<BordroAktarimSonucu>();
  const [hata, setHata] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const personeller = useVeri(() => api.personeller(firmaId), [firmaId]);
  const yukle = (d: Dosya) => {
    let k: Record<string, string> | undefined;
    try { k = JSON.parse(localStorage.getItem(sablonAnahtari(d.sutunlar)) ?? 'null') ?? undefined; } catch { /* yok say */ }
    setDosya(d); setSonuc(undefined); setHata(undefined); setEsleme(k ?? bordroAktarimEsle(d.sutunlar));
  };
  const eksik = !esleme.brut || (!esleme.tckn && !esleme.sicil);
  const calistir = async (kaydet: boolean) => {
    if (!dosya) return;
    setMesgul(true); setHata(undefined);
    try {
      const satirlar = dosya.satirlar.filter((r) => Object.values(r).some((v) => v !== null && v !== undefined && String(v).trim() !== ''))
        .map((r) => Object.fromEntries(Object.entries(esleme).filter(([, s]) => s).map(([a, s]) => [a, r[s]])));
      const r = await api.bordroAktar(firmaId, { donem, kaynakProgram: program || undefined, satirlar, personelAc, kaydet });
      setSonuc(r);
      if (kaydet) try { localStorage.setItem(sablonAnahtari(dosya.sutunlar), JSON.stringify(esleme)); } catch { /* yok say */ }
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  return (
    <>
      <SayfaSerit ikon="aktarim" baslik="Bordro aktarımı (başka programdan)" />
      <section className="panel adim">
        <h2>1. Dosya ve dönem</h2>
        <p className="not">Logo, Mikro, Netsis, Luca, Zirve gibi programların bordro icmal ya da personel bazında bordro dökümünü (.xlsx ya da .csv) yükleyin. Personel TC kimlik numarası ya da sicil numarasıyla eşleşir; bulunamayanlar için kart açılabilir.</p>
        <div className="filtre">
          <label>Dönem<input id="ba-donem" type="month" required value={donem} onChange={(e) => { setDonem(e.target.value); setSonuc(undefined); }} /></label>
          <label>Kaynak program<input id="ba-program" maxLength={100} placeholder="ör. Logo Bordro Plus" value={program} onChange={(e) => setProgram(e.target.value)} /></label>
          <label>Dosya (.xlsx veya .csv)
            <input type="file" id="ba-dosya" accept=".xlsx,.csv,.txt" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { yukle(await dosyaOku(f)); } catch (x) { setHata(hataMesaji(x)); } }} />
          </label>
          <div><button type="button" id="ba-ornek" disabled={!personeller.veri} onClick={() => { yukle(ornekDosya(personeller.veri ?? [], donem)); setProgram('Logo Bordro Plus'); }}>Örnek bordro dosyasıyla dene</button></div>
        </div>
        {hata && !dosya && <div className="hata" role="alert">{hata}</div>}
      </section>
      {dosya && (
        <section className="panel adim">
          <h2>2. Sütunları eşleştir</h2>
          <p className="not">{dosya.ad}: {dosya.satirlar.length} satır. Eksik bırakılan kalemler tamamlanır (ör. SGK matrahı brütten, net brütten kesintiler düşülerek); verilen net hesaplananla tutmazsa uyarı verilir.</p>
          <div className="esleme">
            {BORDRO_AKTARIM_ALANLARI.map((a) => (
              <label key={a.ad}>{a.baslik}{a.zorunlu && ' *'}
                <select id={`ba-esle-${a.ad}`} value={esleme[a.ad] ?? ''} onChange={(e) => { setEsleme({ ...esleme, [a.ad]: e.target.value }); setSonuc(undefined); }}>
                  <option value="">Aktarma</option>{dosya.sutunlar.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            ))}
          </div>
          <label className="kutu"><input id="ba-personelac" type="checkbox" checked={personelAc} onChange={(e) => { setPersonelAc(e.target.checked); setSonuc(undefined); }} />Bulunamayan personel için kart aç</label>
          {eksik && <div className="hata">Toplam brüt ve TC kimlik no ya da sicil no sütunu eşleşmeli.</div>}
          <div className="dugmeler"><button className="ana" id="ba-onizle" disabled={mesgul || eksik} onClick={() => calistir(false)}>{mesgul ? 'Kontrol ediliyor…' : 'Önizle ve kontrol et'}</button></div>
        </section>
      )}
      {dosya && sonuc && (
        <section className="panel adim">
          <h2>3. {sonuc.bordroId ? 'Aktarım tamamlandı' : 'Kontrol sonucu'}</h2>
          <div className="rakamlar">
            <div><b className="arti">{sonuc.gecerli}</b><span>{sonuc.bordroId ? 'Satır aktarıldı' : 'Aktarılacak satır'}</span></div>
            <div><b>{sonuc.eslesen}</b><span>Mevcut personelle eşleşti</span></div>
            <div><b>{sonuc.yeniPersonel}</b><span>Yeni personel kartı</span></div>
            <div className={sonuc.uyariSayisi ? 'uyari' : ''}><b>{sonuc.uyariSayisi}</b><span>Uyarılı satır</span></div>
            <div className={sonuc.satirlar.some((s) => s.hatalar.length) ? 'uyari' : ''}><b>{sonuc.satirlar.filter((s) => s.hatalar.length).length}</b><span>Hatalı satır, aktarılmayacak</span></div>
          </div>
          <div className="scroll"><table className="veri-izgara sik">
            <thead><tr><th>Satır</th><th>Adı soyadı</th><th>Personel</th><th className="s">Brüt</th><th className="s">Net</th><th>Not</th></tr></thead>
            <tbody>{sonuc.satirlar.map((s) => (
              <tr key={s.satir} className={s.hatalar.length ? 'soluk' : ''}>
                <td>{s.satir}</td><td>{s.adSoyad}</td><td>{s.personel ?? (s.yeni ? <span className="etiket durum sari">Yeni kart</span> : '')}</td>
                <td className="s">{s.brut != null ? tl(s.brut) : ''}</td><td className="s">{s.net != null ? tl(s.net) : ''}</td>
                <td>{s.hatalar.length > 0 && <span className="eksi">{s.hatalar.join('; ')}</span>}{s.uyarilar.length > 0 && <span className="uyari-yazi">{s.uyarilar.join('; ')}</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {hata && <div className="hata" role="alert">{hata}</div>}
          <div className="dugmeler">
            {!sonuc.bordroId && <button className="ana" id="ba-aktar" disabled={mesgul || !sonuc.gecerli} onClick={async () => {
              if (await onayla(`${donemAdi(donem)} bordrosu ${sonuc.gecerli} satırla kaydedilsin mi? Dönemin taslak bordrosu varsa yerine geçer.`, { evet: 'Aktar' })) calistir(true);
            }}>{mesgul ? 'Aktarılıyor…' : `${sonuc.gecerli} satırı ${donemAdi(donem)} bordrosu olarak aktar`}</button>}
            {sonuc.bordroId && <button className="ana" onClick={() => git(`ik-bordro-${sonuc.bordroId}`)}>Bordroya git</button>}
            {sonuc.bordroId && <button onClick={() => { setDosya(undefined); setSonuc(undefined); }}>Yeni aktarım</button>}
          </div>
        </section>
      )}
    </>
  );
}

// ===================================================================== İK fişleri
export function IkFisListesi({ tur }: { tur: IkFisTuru }) {
  const { api, firmaId, git } = useBaglam();
  const { veri, hata, yenile } = useVeri(() => api.ikFisleri(firmaId, tur), [firmaId, tur]);
  const sutunlar: IzgaraSutunu<IkFisKaydi>[] = [
    { ad: 'no', baslik: 'Fiş no', deger: (f) => f.no, goster: (f) => <span className="kod">{f.no}</span> },
    { ad: 'tarih', baslik: 'Tarih', deger: (f) => f.tarih, metin: (f) => tarih(f.tarih), goster: (f) => tarih(f.tarih) },
    { ad: 'donem', baslik: 'Bordro dönemi', deger: (f) => f.donem, metin: (f) => donemAdi(f.donem), goster: (f) => <b>{donemAdi(f.donem)}</b> },
    ...(tur === 'odeme' ? [{ ad: 'hesap', baslik: 'Ödeme hesabı', deger: (f: IkFisKaydi) => (f.odemeHesabi === 'kasa' ? 'Kasa' : 'Banka') }] : []),
    { ad: 'tutar', baslik: tur === 'tahakkuk' ? 'Tahakkuk (maliyet)' : 'Ödenen', s: true, deger: (f) => f.tutar, metin: (f) => tl(f.tutar), goster: (f) => <b>{tl(f.tutar)}</b> },
    { ad: 'muh', baslik: 'Muhasebe fişi', deger: (f) => f.muhasebeFisNo ?? '', goster: (f) => f.muhasebeFisNo ?? <span className="uyari-yazi">Muhasebeleşmedi</span> },
  ];
  const iz = useListeIzgarasi<IkFisKaydi>({ ad: `ikfis-${tur}`, satirlar: veri, sutunlar, kimlik: (f) => f.id, ac: (f) => git(`ik-bordro-${f.bordroId}`),
    bosMetin: tur === 'tahakkuk' ? 'Tahakkuk fişi yok. Bordroyu "Tahakkuk et" ile kesinleştirdiğinizde oluşur.' : 'Ödeme fişi yok.',
    altBilgi: (l) => <>Toplam <b>{tl(l.reduce((t, f) => t + f.tutar, 0))}</b></> });
  useKisayollar({ F5: yenile });
  return (
    <>
      <SayfaSerit ikon={tur === 'tahakkuk' ? 'muhasebe' : 'para'} baslik={tur === 'tahakkuk' ? 'Tahakkuk fişi listesi' : 'Ödeme fişi listesi'} sayi={`${iz.liste.length} fiş`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="ikfis.islem" baslik="İşlemler">
          <Islem ikon="fatura" yazi="Bordroyu aç" disabled={!iz.sec} onClick={() => iz.sec && git(`ik-bordro-${iz.sec.bordroId}`)} />
          <Islem ikon="muhasebe" yazi="Muhasebe fişi" disabled={!iz.sec?.muhasebeFisId} onClick={() => iz.sec?.muhasebeFisId && git(`muhfis-${iz.sec.muhasebeFisId}`)} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <p className="ipucu panel-not">{tur === 'tahakkuk' ? 'Tahakkuk: 770 personel giderleri borç; 335 ödenecek ücretler, 360 gelir ve damga vergisi, 361 SGK ve 336 kesintiler alacak.' : 'Ödeme: 335 ödenecek ücretler borç, banka ya da kasa alacak.'} Hesaplar Muhasebe › Genel bağlantılar'dan değiştirilir.</p>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Raporlar
function useRaporYili() {
  const { api, firmaId } = useBaglam();
  const [yil, setYil] = useState(Number(bugun().slice(0, 4)));
  const v = useVeri(() => api.bordroRaporu(firmaId, yil), [firmaId, yil]);
  const secici = <label className="satir-ici">Yıl<select id="ikrapor-yil" value={yil} onChange={(e) => setYil(Number(e.target.value))}>{yilSecenekleri().map((y) => <option key={y}>{y}</option>)}</select></label>;
  return { yil, ...v, secici };
}

export function MaasTablosu({ alan }: { alan: 'brut' | 'net' }) {
  const { yil, veri, hata, secici } = useRaporYili();
  const tablo = useMemo(() => yillikTablo((veri ?? []) as BordroRaporSatiri[], alan === 'net' ? 'odenecek' : 'brut'), [veri, alan]);
  const ayToplam = (i: number) => tablo.reduce((t, x) => t + x.aylar[i], 0);
  const excel = () => dosyaIndir(`${alan}-maas-${yil}.xlsx`, xlsxYaz([{ ad: String(yil), satirlar: [['Sicil', 'Adı soyadı', 'Departman', ...AY_ADLARI, 'Toplam'],
    ...tablo.map((x) => [x.personelKod, x.adSoyad, x.departman ?? '', ...x.aylar, x.toplam])] }]), XLSX_TURU).catch(() => undefined);
  return (
    <>
      <SayfaSerit ikon="rapor" baslik={alan === 'brut' ? 'Brüt maaş tablosu' : 'Net maaş yıllık tablosu'} sayi={`${tablo.length} personel`}>
        {secici}<button onClick={excel}><Ikon ad="indir" />Excel</button><button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <section className="panel"><div className="scroll"><table className="veri-izgara sik ik-matris">
          <thead><tr><th>Personel</th><th>Departman</th>{AY_ADLARI.map((a) => <th key={a} className="s">{a}</th>)}<th className="s">Toplam</th></tr></thead>
          <tbody>
            {tablo.map((x) => <tr key={x.personelId}><td><b>{x.adSoyad}</b></td><td>{x.departman}</td>{x.aylar.map((v, i) => <td key={i} className="s">{v ? tl(v).replace(' TL', '') : ''}</td>)}<td className="s"><b>{tl(x.toplam)}</b></td></tr>)}
            {!tablo.length && <tr><td colSpan={15} className="bos">{yil} yılında bordro yok.</td></tr>}
          </tbody>
          {tablo.length > 0 && <tfoot><tr><td colSpan={2}>Toplam</td>{AY_ADLARI.map((_, i) => <td key={i} className="s">{ayToplam(i) ? tl(ayToplam(i)).replace(' TL', '') : ''}</td>)}<td className="s">{tl(tablo.reduce((t, x) => t + x.toplam, 0))}</td></tr></tfoot>}
        </table></div></section>
      )}
      <p className="ipucu">{alan === 'net' ? 'Net tablo, kesintiler düşüldükten sonra personele ödenen tutarı gösterir.' : 'Brüt tablo fazla mesai ve ek ödemeler dahil toplam brütü gösterir.'}</p>
    </>
  );
}

export function MaasTablosuGenel() {
  const { yil, veri, hata, secici } = useRaporYili();
  const aylar = useMemo(() => aylikGenelTablo((veri ?? []) as BordroRaporSatiri[]), [veri]);
  const kalemler = ['kisi', 'brut', 'sgkIsci', 'issizlikIsci', 'gelirVergisi', 'damgaVergisi', 'net', 'kesinti', 'odenecek', 'sgkIsveren', 'issizlikIsveren', 'tesvikTutari', 'maliyet'] as const;
  const ad = (k: (typeof kalemler)[number]) => (k === 'kisi' ? 'Kişi' : BORDRO_ALAN_ADLARI[k]);
  return (
    <>
      <SayfaSerit ikon="raporlar" baslik="Brüt maaş tablosu (genel)" sayi={`${yil}`}>{secici}<button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button></SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <section className="panel"><div className="scroll"><table className="veri-izgara sik ik-matris">
          <thead><tr><th>Kalem</th>{AY_ADLARI.map((a) => <th key={a} className="s">{a}</th>)}<th className="s">Toplam</th></tr></thead>
          <tbody>{kalemler.map((k) => (
            <tr key={k} className={['brut', 'odenecek', 'maliyet'].includes(k) ? 'toplam' : ''}><td>{ad(k)}</td>
              {aylar.map((a) => <td key={a.ay} className="s">{a[k] ? (k === 'kisi' ? a[k] : tl(a[k]).replace(' TL', '')) : ''}</td>)}
              <td className="s"><b>{k === 'kisi' ? '' : tl(aylar.reduce((t, a) => t + a[k], 0))}</b></td></tr>
          ))}</tbody>
        </table></div></section>
      )}
    </>
  );
}

export function PersonelMaasListesi() {
  const { api, firmaId, git } = useBaglam();
  const { veri, hata } = useVeri(() => api.personeller(firmaId), [firmaId]);
  const donem = bugun().slice(0, 7);
  type S = Personel & { b: BordroSonucu };
  const satirlar = useMemo(() => (veri ?? []).filter((p) => p.aktif).map((p): S => ({ ...p, b: bordroHesapla({ donem, gun: 30, ucretTipi: p.ucretTipi, ucret: p.ucret, sgkDurumu: p.sgkDurumu, engellilik: p.engellilik, tesvik: p.tesvik }) })), [veri, donem]);
  const sutunlar: IzgaraSutunu<S>[] = [
    { ad: 'kod', baslik: 'Sicil', deger: (p) => p.kod, goster: (p) => <span className="kod">{p.kod}</span> },
    { ad: 'ad', baslik: 'Adı soyadı', deger: (p) => p.adSoyad, goster: (p) => <b>{p.adSoyad}</b> },
    { ad: 'departman', baslik: 'Departman', deger: (p) => p.departman },
    { ad: 'unvan', baslik: 'Ünvan', deger: (p) => p.unvan },
    { ad: 'tip', baslik: 'Ücret tipi', deger: (p) => (p.ucretTipi === 'net' ? 'Net' : 'Brüt') },
    { ad: 'ucret', baslik: 'Sözleşme ücreti', s: true, deger: (p) => p.ucret, metin: (p) => tl(p.ucret) },
    { ad: 'brut', baslik: 'Brüt', s: true, deger: (p) => p.b.brut, metin: (p) => tl(p.b.brut) },
    { ad: 'net', baslik: 'Net', s: true, deger: (p) => p.b.net, metin: (p) => tl(p.b.net), goster: (p) => <b>{tl(p.b.net)}</b> },
    { ad: 'maliyet', baslik: 'İşveren maliyeti', s: true, deger: (p) => p.b.maliyet, metin: (p) => tl(p.b.maliyet) },
    { ad: 'sgk', baslik: 'SGK durumu', deger: (p) => (p.sgkDurumu === 'emekli' ? 'SGDP' : p.sgkDurumu === 'cirak' ? 'Çırak' : 'Normal') },
    { ad: 'iban', baslik: 'IBAN', deger: (p) => p.iban },
  ];
  const iz = useListeIzgarasi<S>({ ad: 'ikmaaslistesi', satirlar: veri ? satirlar : undefined, sutunlar, kimlik: (p) => p.id, ac: (p) => git(`ik-personelkart-${p.id}`), gizli: ['iban', 'unvan'],
    altBilgi: (l) => <>Brüt <b>{tl(l.reduce((t, p) => t + p.b.brut, 0))}</b> · Net <b>{tl(l.reduce((t, p) => t + p.b.net, 0))}</b> · Maliyet <b>{tl(l.reduce((t, p) => t + p.b.maliyet, 0))}</b></> });
  return (
    <>
      <SayfaSerit ikon="para" baslik="Personel maaş listesi" sayi={`${donemAdi(donem)} parametreleriyle, tam ay`}><button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button></SayfaSerit>
      <OzetSerit ogeler={[
        { ikon: 'cariler', deger: satirlar.length, ad: 'aktif personel' },
        { ikon: 'para', deger: tl(satirlar.reduce((t, p) => t + p.b.net, 0)), ad: 'aylık net' },
        { ikon: 'analiz', deger: tl(satirlar.reduce((t, p) => t + p.b.maliyet, 0)), ad: 'aylık işveren maliyeti' },
      ]} />
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && iz.izgara}
    </>
  );
}
