import { createContext, useContext } from 'react';
import type { Api, Ben } from './api/tipler';

export interface UygulamaBaglami {
  api: Api;
  ben: Ben;
  firmaId: string;
  git: (rota: string) => void;
  izin: (i: string) => boolean;
}
export const Baglam = createContext<UygulamaBaglami>(null!);
export const useBaglam = () => useContext(Baglam);
