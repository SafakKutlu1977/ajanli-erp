import type { Api } from '../api/tipler';

/** Uygulama genelindeki olaylar (asistan karakteri dinler). */
export type ErpOlayi = { tur: 'hata'; mesaj: string } | { tur: 'basari'; islem: string };
const OLAY = 'erp:olay';

export const olayYay = (o: ErpOlayi) => dispatchEvent(new CustomEvent<ErpOlayi>(OLAY, { detail: o }));
export function olayDinle(f: (o: ErpOlayi) => void) {
  const d = (e: Event) => f((e as CustomEvent<ErpOlayi>).detail);
  addEventListener(OLAY, d);
  return () => removeEventListener(OLAY, d);
}

const YAZMA = /Ekle$|Guncelle$|Kaydet$|Onayla$|Iptal$|Teslim$|Gonder$|Faturala$|Planla$|Carileri$|Topla$|YolaCikar$|^aktar$|^transfer$/;

/** API çağrılarındaki hata ve başarılı kayıtları olay olarak yayar. */
export function olayliApi<T extends Api>(api: T): T {
  return new Proxy(api, {
    get(hedef, ad, alici) {
      const v = Reflect.get(hedef, ad, alici);
      if (typeof v !== 'function' || typeof ad !== 'string') return v;
      return (...arg: unknown[]) => {
        const s = v.apply(hedef, arg);
        if (s instanceof Promise) {
          s.then(
            () => { if (YAZMA.test(ad)) olayYay({ tur: 'basari', islem: ad }); },
            (e: unknown) => olayYay({ tur: 'hata', mesaj: e instanceof Error ? e.message : 'Bir hata oluştu.' }),
          );
        }
        return s;
      };
    },
  });
}
