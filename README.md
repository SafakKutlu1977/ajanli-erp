# Ajanlı ERP

Franchise yapısını destekleyen, yapay zekâ ajanlarıyla çalışan bulut ERP.
Mimari taslak: proje dokümanı "Ajanlı ERP mimari taslağı".

## Durum

**Temel aşama** tamamlandı:

- Organizasyon yapısı: ağ → firma (merkez / franchise / bağımsız) → şube
- Kullanıcı, rol ve firma/şube bazlı yetki
- PostgreSQL satır düzeyi güvenlik (RLS): bir franchise firması diğerinin verisini göremez, merkez tüm ağı görür
- Her yazma işlemi için denetim kaydı ve aynı transaction'da outbox olayı (ajanların tetikleneceği yer)
- REST API (Fastify): giriş, firmalar, şubeler
- Entegrasyon testleri (gerçek PostgreSQL üzerinde)

Sıradaki: Faz 1 — Cari, Stok, Depo, veri aktarımı ve rapor tasarımcısı.

## Yapı

```
apps/api        REST API (Fastify + zod + JWT)
packages/db     Migration'lar, veritabanı bağlantısı, RLS bağlamı, örnek veri
```

## Yerelde çalıştırma

Gerekenler: Node.js 22, pnpm 10, Docker.

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm build
set -a; source .env; set +a
pnpm db:migrate
pnpm db:seed          # örnek franchise ağı ve kullanıcılar
pnpm dev              # http://localhost:3000
```

Örnek kullanıcılar (parola `Gelistirme123!`):

| E-posta | Rol |
| --- | --- |
| merkez@ornek.test | Merkez yöneticisi, tüm ağı görür |
| kadikoy@ornek.test | Kadıköy franchise sahibi, yalnızca kendi firmasını görür |

```bash
TOKEN=$(curl -s localhost:3000/auth/giris -H 'content-type: application/json' \
  -d '{"eposta":"merkez@ornek.test","parola":"Gelistirme123!"}' | jq -r .token)
curl -s localhost:3000/firmalar -H "authorization: Bearer $TOKEN"
```

## Testler

Testler her çalıştırmada geçici bir veritabanı açar ve sonunda siler.

```bash
TEST_DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:5432/postgres pnpm test
```

## Güvenlik notları

- API veritabanına `erp_app` kullanıcısıyla bağlanır; bu kullanıcı RLS'e tabidir ve tablo sahibi değildir.
- RLS bağlamı (`app.ag_id`, `app.firma_idler`, `app.merkez_yetkili`) her istekte yalnızca o transaction için ayarlanır.
- Yetkiler her istekte veritabanından okunur; geri alınan yetki bir sonraki istekte geçerli olur.
