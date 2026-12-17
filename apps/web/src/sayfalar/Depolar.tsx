import { Ikon } from '../bilesenler/Ikon';
import { useState } from 'react';
import { useBaglam } from '../baglam';
import { Durum, Pencere, miktar, useForm, useVeri } from '../bilesenler/ortak';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, ListeDuzeni, ListeSecenekleri, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import type { Depo } from '../api/tipler';

export function Depolar() {
  const { api, firmaId, git, izin } = useBaglam();
  const [acik, setAcik] = useState(false);
  const [pasif, setPasif] = useKalici('erp.depoliste.pasif', false);
  const [altGoster, setAltGoster] = useKalici('erp.depoliste.alt', true);
  const { veri, hata, yenile } = useVeri(async () => {
    const [depolar, subeler] = await Promise.all([api.depolar(firmaId), api.subeler(firmaId)]);
    return { depolar, subeler };
  }, [firmaId]);
  const form = useForm({ kod: '', ad: '', subeId: '' });
  const yazabilir = izin('stok.yaz');
  const yeni = () => { form.sifirla(); setAcik(true); };

  const sutunlar: IzgaraSutunu<Depo>[] = [
    { ad: 'kod', baslik: 'Depo kodu', deger: (d) => d.kod, goster: (d) => <span className="kod">{d.kod}</span> },
    { ad: 'ad', baslik: 'Depo adı', deger: (d) => d.ad, goster: (d) => <b>{d.ad}</b> },
    { ad: 'sube', baslik: 'Şube', deger: (d) => d.subeAdi },
    { ad: 'urun', baslik: 'Stoktaki ürün', s: true, deger: (d) => d.urunSayisi },
  ];
  const iz = useListeIzgarasi<Depo>({
    ad: 'depoliste', satirlar: veri?.depolar, sutunlar, kimlik: (d) => d.id, ac: (d) => git(`stok-${d.id}`),
    aktif: { deger: (d) => d.aktif, pasifGoster: pasif, setPasifGoster: setPasif }, bosMetin: 'Henüz depo yok.',
  });
  const sec = iz.sec;
  const stok = useVeri(() => (sec && altGoster ? api.stok(firmaId, sec.id) : Promise.resolve(undefined)), [firmaId, sec?.id, altGoster]);
  useKisayollar({ Insert: yazabilir && yeni, F5: yenile, F4: !!sec && (() => git(`stok-${sec.id}`)) });

  return (
    <>
      <SayfaSerit ikon="depolar" baslik="Depolar" sayi={`${iz.liste.length} kayıt`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="depo.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni depo" kisayol="Ins" onClick={yeni} />}
          <Islem ikon="stok" yazi="Depo stoğu" kisayol="F4" disabled={!sec} onClick={() => sec && git(`stok-${sec.id}`)} />
          {yazabilir && <Islem ikon="transfer" yazi="Transfer evrakı" onClick={() => git('evrak-yeni-transfer')} />}
          {yazabilir && <Islem ikon="not" yazi="Sayım evrakı" onClick={() => git('evrak-yeni-sayim')} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <IslemGrubu anahtar="depo.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="urunler" yazi="Stok listesi" onClick={() => git('stokkartlari')} />
          <Islem ikon="not" yazi="Stok evrakları" onClick={() => git('stokevraklari')} />
          <Islem ikon="rapor" yazi="Envanter raporu" onClick={() => git('rapor-envanter')} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {altGoster && sec && (
          <AltPanel ikon="depolar" baslik={<>{sec.kod} · {sec.ad} <small>depodaki ürünler</small></>}>
            {!stok.veri ? <p className="bos">Yükleniyor…</p> : stok.veri.length === 0 ? <p className="bos">Bu depoda ürün yok.</p> : (
              <table className="veri-izgara kucuk-izgara">
                <thead><tr><th>Kod</th><th>Ürün</th><th>Birim</th><th className="s">Miktar</th><th className="s">Kritik seviye</th><th>Durum</th></tr></thead>
                <tbody>{stok.veri.map((x) => (
                  <tr key={x.urunId}><td className="kod">{x.urunKodu}</td><td>{x.urunAdi}</td><td>{x.birim}</td>
                    <td className={`s ${x.kritik ? 'eksi' : ''}`}><b>{miktar(x.miktar)}</b></td><td className="s">{x.kritikStok ? miktar(x.kritikStok) : ''}</td>
                    <td>{x.miktar < 0 ? <span className="etiket durum turuncu">Eksi stok</span> : x.kritik ? <span className="etiket durum sari">Kritik</span> : <span className="etiket durum yesil">Yeterli</span>}</td></tr>
                ))}</tbody>
              </table>
            )}
          </AltPanel>
        )}
        <ListeSecenekleri>
          <SecenekKutusu etiket="Pasif depoları göster" deger={pasif} degistir={setPasif} />
          <SecenekKutusu etiket="Depodaki ürünleri göster" deger={altGoster} degistir={setAltGoster} />
        </ListeSecenekleri>
      </ListeDuzeni>
      <Pencere baslik="Yeni depo" acik={acik} kapat={() => setAcik(false)} onKaydet={async () => {
        await api.depoEkle(firmaId, { kod: form.f.kod, ad: form.f.ad, subeId: form.f.subeId || undefined });
        yenile();
      }}>
        <div className="izgara">
          <label>Kod<input required {...form.alan('kod')} /></label>
          <label>Şube<select {...form.alan('subeId')}><option value="">Şubeye bağlı değil</option>
            {veri?.subeler.map((s) => <option key={s.id} value={s.id}>{s.ad}</option>)}</select></label>
        </div>
        <label>Ad<input required minLength={2} {...form.alan('ad')} /></label>
      </Pencere>
    </>
  );
}
