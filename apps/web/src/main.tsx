import { createRoot } from 'react-dom/client';
import './stil.css';
import { Uygulama } from './Uygulama';
import { httpApi } from './api/http';
import { demoApi } from './api/demo';
import { olayliApi } from './bilesenler/olaylar';

declare const __DEMO__: boolean;

// Dar ekranda .stack tablolarının hücrelerine sütun başlığını etiket olarak yazar.
new MutationObserver(() => {
  for (const c of document.querySelectorAll<HTMLTableCellElement>('.stack td:not([data-l])')) {
    let i = 0;
    let p: Element | null = c;
    while ((p = p.previousElementSibling)) i += (p as HTMLTableCellElement).colSpan;
    c.dataset.l = c.closest('table')?.rows[0]?.cells[i]?.textContent ?? '';
  }
}).observe(document, { childList: true, subtree: true });

const demo = __DEMO__;
const ham = demo ? demoApi() : httpApi();
const api = olayliApi(ham);
createRoot(document.getElementById('kok')!).render(
  <Uygulama api={api} demo={demo} sifirla={demo ? (ham as ReturnType<typeof demoApi>).sifirla : undefined} />,
);
