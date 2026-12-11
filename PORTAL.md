# MYVE Portál — portal.myve.media

Klientský portál: klient zadá kód, uvidí stav svých projektů, log průběhu a chat.
Admin (vy) vidí všechny klienty, spravuje projekty, píše do logu a chatuje.

Žije ve stejném repu jako marketingový web a sdílí s ním design systém,
komponenty i Supabase klienta — je to druhý Vite entry, ne druhá aplikace.

## Struktura

| Cesta | Co to je |
| --- | --- |
| `portal.html` | HTML entry portálu (Vite ho staví vedle `index.html`) |
| `src/portal/` | Veškerý kód portálu |
| `src/portal/lib/types.ts` | Ručně psané typy portálových tabulek |
| `src/portal/lib/db.ts` | Typovaný klient, redeem kódu, přílohy |
| `src/portal/lib/theme.tsx` | Přepínač světlý/tmavý režim |
| `src/portal/lib/richText.ts` | Sanitizace HTML v záznamech logu |
| `supabase/migrations/20260826120000_portal_schema.sql` | Tabulky, RLS, storage |
| `supabase/functions/redeem-code/` | Výměna kódu za session |
| `supabase/functions/portal-mcp/` | MCP server pro Clauda |
| `src/portal/pages/AdminMcp.tsx` | Správa MCP tokenů + návod na připojení |

Marketingový web se nezměnil — jen `vite.config.ts` (druhý entry) a
`vercel.json` (rewrite podle hostname).

## Nástroje klienta (moduly) a vlastní subdoména

Každý klient může mít nad základním portálem vlastní nástroje (Vít, 2026-12-04:
„každý ten klient by tam měl svoji vlastní věc“). Zapínají se klíčem ve sloupci
`portal_clients.modules`, ve správě klienta → Projekty → **Nástroje klienta**.

| Modul | Co to je | Kód |
| --- | --- | --- |
| `planner` | **Plánovač obsahu**: kanban příspěvků (Návrhy na reely → Čeká na záběry → Ve výrobě → Ke schválení → Naplánováno → Zveřejněno). MYVE dělá všechno; klient přidává a upravuje své karty v prvních dvou sloupcích a schvaluje karty v „Ke schválení“ (RPC `portal_board_approve`). Pravidla jsou v RLS i v `lib/board.ts` → `canEditCard`. | `components/Board.tsx`, `pages/ClientPlanner.tsx`, tabulka `portal_board_cards` (migrace `20261204154118_portal_board`) |

**Vlastní subdoména** (`portal_clients.subdomain`, např. `tupy` → tupy.myve.media)
otevře portál rovnou na nástroji klienta (index → `/plan`, „Projekt“ je pak na
`/projekt`). Nová subdoména potřebuje tři věci:
1. subdoménu u klienta ve správě,
2. tři host pravidla ve `vercel.json` (kopie pravidel `portal.myve.media`; test
   `src/test/portal-board.test.ts` hlídá, že jsou stejná),
3. `vercel domains add <název>.myve.media <projekt> --scope myve` (DNS má wildcard).

## Jak funguje přihlášení kódem

Supabase neumí „přihlásit se libovolným kódem", takže to řeší edge funkce:

1. Klient zadá kód (`XXXX-XXXX`, 8 znaků z 32-znakové abecedy bez `I/O/0/1`).
2. `redeem-code` kód ověří service rolí, najde klienta a vytvoří mu (jednou
   provždy) skrytého auth uživatele `<client_id>@clients.myve.media`.
3. Funkce tomu uživateli **nastaví nové náhodné heslo**, hned se s ním přihlásí
   a vrátí tokeny. Heslo se nikde neukládá — existuje jen po dobu requestu.
4. `supabase-js` si session uloží a sám ji obnovuje → klient zůstane přihlášený
   v prohlížeči i v nainstalované appce.

Proti hádání kódu chrání `portal_code_attempts`: 8 neúspěchů z jedné IP za
15 minut a další pokusy dostanou 429.

Vy se přihlašujete normálně e-mailem a heslem (tlačítko „Jsem správce") —
stejný účet jako do stávající `/admin`.

## Nasazení

### 1. Databáze — ✅ hotovo

Migrace jsou nasazené v projektu **Myve Media** (`nkfefurnjhupzealopym`):

| Verze | Migrace |
| --- | --- |
| `20260826111227` | `portal_schema` — tabulky, RLS, storage, realtime |
| `20260826111433` | `portal_restrict_function_execution` — odebrání RPC přístupu roli `anon` |
| `20260826114803` | `portal_push_subscriptions` — odběry push notifikací |
| `20260826124808` | `portal_updates_rich_text` — sloupec `is_html` pro formátovaný log |

`config.toml` byl přepsaný na správný ref (byl tam `gewjbombgrhqlebkwcjq`,
což je jiný projekt). Lokální soubory v `supabase/migrations/` mají stejné
verze jako vzdálená historie, takže `supabase db push` je nebude aplikovat znovu.

Bootstrap adminů proběhl a vytvořil **jeden** profil — v projektu byl jediný
auth uživatel (vy). Není co promazávat.

### 2. Edge funkce

| Funkce | Stav |
| --- | --- |
| `redeem-code` | ✅ nasazená (`verify_jwt = false`) |
| `send-push` | ✅ nasazená |
| `portal-mcp` | ✅ nasazená (`PORTAL_MCP_TOKEN` nastaven) — viz [MCP](#mcp--ovládání-portálu-claudem) |

`verify_jwt = false` u `redeem-code` je záměr — funkci volají lidé, kteří ještě
žádnou session nemají, a autentizaci si řeší sama (kód + rate limit). Env
proměnné (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)
doplňuje Supabase sám.

### 3. Doména

**Druhý Vercel projekt není potřeba.** Ve Vercelu k **existujícímu** projektu
přidejte doménu `portal.myve.media` (u registrátora `CNAME portal →
cname.vercel-dns.com`).

#### Proč `routes` a ne `rewrites`

`vercel.json` používá starší pole `routes`, i když by `rewrites` vypadalo
čistěji. Důvod je pořadí vyhodnocování ve Vercelu:

```
redirects → headers → filesystem → rewrites
```

`rewrites` se vyhodnocují **až za** filesystemem. Požadavek na `/` z domény
`portal.myve.media` by tak nejdřív našel `dist/index.html` a poslal
marketingový web — na rewrite by vůbec nedošlo. Přesně tenhle příznak
(„subdoména ukazuje normální web") to způsobuje.

`routes` běží **před** filesystemem, takže se dá `/` odchytit dřív:

1. `/` na portálové doméně → `portal.html` (ještě před filesystemem)
2. `handle: filesystem` → skutečné soubory (`/assets/*`, favicony, manifest)
3. cokoli dalšího na portálové doméně → `portal.html` (SPA fallback)
4. cokoli dalšího jinde → `index.html` (SPA fallback marketingu)

Pozor: `routes` se nedá kombinovat s `rewrites`, `redirects` ani `headers` —
buď jedno, nebo druhé.

### 4. Nasazení do gitu

Vercel staví z GitHubu, takže dokud portál není zacommitovaný a pushnutý,
subdoména bude servírovat starý build (= marketingový web):

```bash
git add portal.html src/portal public/portal-manifest.webmanifest \
        supabase vercel.json vite.config.ts PORTAL.md
git commit -m "Add client portal at portal.myve.media"
git push
```

### 5. Zkouška

Lokálně: `npm run dev` → <http://localhost:8080/portal.html>

Ostrý provoz: přihlaste se jako správce → „Nový klient" → zkopírujte kód →
otevřete v anonymním okně a kód zadejte.

## Vzhled

Portál má **světlý režim jako výchozí** — klienti ho čtou přes den a na
telefonu. Tmavý je na jedno kliknutí (ikona slunce/měsíce v hlavičce, na
desktopu přepínač v levém panelu, klient také v **Kontakt → Vzhled**). Volba se
ukládá do `localStorage` pro dané zařízení.

**Marketingový web zůstává tmavý a nic z toho se ho netýká.** Světlá paleta je
schovaná pod `:root[data-portal-theme='light']` a ten atribut nastavuje jedině
`portal.html` — inline skriptem *před* prvním vykreslením, aby při startu
neproblikla bílá. Ze stejného důvodu je i Tailwind varianta `dark:`
nakonfigurovaná na tenhle atribut, ne na `.dark`.

Značka se nemění: korálová zůstává korálová, text na ní je v obou režimech
tmavý (bílá na korálové má kontrast jen 3,3 : 1).

### Mobil vs. počítač

Jedny routy, dvě šasi. Do šířky `lg` je to appka — horní lišta a spodní
záložky pod palcem. Od `lg` výš je to desktopová aplikace — trvalý levý panel,
žádné spodní záložky, širší obsah. Řeší to `PortalShell`, stránky o tom nevědí.

## Odznaky nepřečtených

Jako na telefonu: korálová bublinka s počtem na ikoně.

- **Klient** ji vidí na **Chat** (nové zprávy od vás) a na **Projekt** (nové
  záznamy v logu).
- **Vy** ji vidíte na **Klienti** (součet) a u konkrétního klienta v seznamu,
  který navíc zvýrazní rámeček a ztuční jméno.

Zprávy, které jste poslal sám, se nikdy nepočítají jako nepřečtené.

Stav čtení drží `portal_read_state` — dvě značky (`messages_seen_at`,
`updates_seen_at`) na dvojici uživatel + klient. Ne příznak u každé zprávy:
odpovědět na otázku „je něco nového?" jedním `upsert` je levnější než přepsat N
řádků, a stejný mechanismus pokrývá i log, který žádný sloupec o přečtení nemá.
Značka je v databázi, takže odznaky sedí i když se přihlásíte na jiném zařízení.

Počty vrací jediné volání `portal_unread_summary()`. Seznam klientů by jinak
potřeboval dotaz na klienta a PostgREST neumí grupovat na klientovi.

Odznak naskočí **živě** — `portal_messages` i `portal_updates` už jsou
v publikaci `supabase_realtime`. Co dorazí na obrazovku, na kterou se zrovra
díváte, se rovnou označí jako přečtené, takže vám nenaskočí bublinka na kartě,
kterou máte otevřenou.

## Formátovaný log

Záznamy v logu se píšou v editoru s formátováním (tučně, kurzíva, mezinadpis,
odrážky, odkazy) a ukládají se jako HTML. Sloupec `is_html` říká, čím záznam
je — staré záznamy mají `false` a renderují se dál jako čistý text. Hádat to
podle obsahu by rozbilo každý záznam, který legitimně obsahuje `<`.

HTML se sanitizuje **dvakrát**: při uložení a znovu při vykreslení
(`sanitizeRichText`, allowlist). Do logu píše jen admin, takže to není poslední
obranná linie — je to pojistka proti tomu, aby se z portálu stalo uložené XSS.

### Markdown

Editor rozumí Markdownu, takže se nemusíte trefovat do tlačítek:

| Napíšete | Dostanete |
| --- | --- |
| `# `, `## `, `### ` | nadpis (tři úrovně) |
| `- ` / `1. ` | odrážky / číslovaný seznam |
| `**tučně**`, `*kurzíva*` | tučně, kurzíva |
| `> ` | citace |

**Kopírování formátování funguje oběma směry.** Vložíte-li text s nadpisy
(z dokumentu, z jiného záznamu), nadpisy zůstanou — proto editor povoluje tři
úrovně nadpisů, ne jednu. Vložíte-li **čistý text**, který vypadá jako Markdown,
převede se na skutečné formátování; jinak by se `##` a `-` vysypaly na zem jako
obyčejné znaky.

Převodník `markdownToHtml` je **jeden** a sdílí ho editor i MCP server, takže
Markdown znamená totéž, ať píše člověk nebo Claude. Vstup se nejdřív
naescapuje a HTML se pak skládá jen z povolených značek — proto tam není žádný
sanitizer a ani být nemusí. Test hlídá, že výstup projde `sanitizeRichText`
beze změny; kdyby se rozešly, MCP by uměl vyrobit značky, které portál zahodí.

## Denní používání

1. **Nový klient** → vyplníte jméno (a rovnou první projekt). Kód se vygeneruje
   v databázi sám.
2. **Pošlete kód** klientovi. Jeden kód = jeden klient = všechny jeho projekty,
   takže druhý projekt přidáte a klient ho uvidí pod stejným kódem.
3. **Průběh** měníte posuvníkem a stavovými štítky, **log** píšete pod projektem.
4. **Chat** je jedno vlákno na klienta napříč projekty, realtime, s přílohami.

Přílohy jdou do privátního bucketu `portal-attachments` pod `<client_id>/…`,
odkazy se podepisují na hodinu. Přijímáme obrázky (PNG, JPEG, GIF, WebP, AVIF),
PDF, dokumenty Office a TXT/CSV, do 10 MB. Limit hlídá appka i samotný bucket —
seznam je na dvou místech (`ATTACHMENT_TYPES` v `src/portal/lib/db.ts` a
`allowed_mime_types` v migraci `20260913120000_portal_attachment_limits.sql`) a
musí zůstat stejný.

## Push notifikace

Klient i vy můžete zapnout upozornění na nové zprávy — v portálu je přepínač
(klient: **Kontakt**, vy: nahoře v seznamu klientů). Funguje i se zavřeným
portálem.

### Jak to funguje

1. Prohlížeč se zaregistruje u push služby a subscription se uloží do
   `portal_push_subscriptions` (jeden řádek na zařízení).
2. Po odeslání zprávy zavolá odesílatelův prohlížeč funkci `send-push`.
3. Ta ověří JWT, dohledá **protistranu** (klient napsal → všichni admini;
   vy jste napsal → ten konkrétní klient) a rozešle notifikaci.
4. Mrtvé subscriptions (404/410) se rovnou mažou.

Volání z prohlížeče místo databázového triggeru s `pg_net` je záměr: žádné
tajemství ve vaultu, žádná další infrastruktura. Nejhorší případ — odesílateli
spadne karta uprostřed requestu — znamená nedoručenou notifikaci, ne
ztracenou zprávu.

### Nastavení (jednorázově)

```bash
npx web-push generate-vapid-keys
```

**Veřejný klíč** → do `.env.local` a do Vercelu (Settings → Environment
Variables) jako `VITE_VAPID_PUBLIC_KEY`. Je součástí buildu, takže po jeho
přidání musíte znovu nasadit.

**Privátní klíč** → jen do Supabase, nikdy do repa. Vše na **jednom řádku** —
PowerShell nezná `\` jako pokračování řádku (bere ho jako další argument, což
skončí chybou „Invalid secret pair"). Hodnoty v uvozovkách, aby se `@` a `:`
nerozbily:

```powershell
supabase secrets set "VAPID_PUBLIC_KEY=xxx" "VAPID_PRIVATE_KEY=yyy" "VAPID_SUBJECT=mailto:fendvit.bis@gmail.com" --project-ref nkfefurnjhupzealopym
```

```powershell
supabase functions deploy send-push --project-ref nkfefurnjhupzealopym
```

Kontrola, že se secrets uložily:

```powershell
supabase secrets list --project-ref nkfefurnjhupzealopym
```

### Na čem to funguje

| Platforma | Stav |
| --- | --- |
| Android Chrome/Edge | funguje i v prohlížeči |
| Desktop Chrome/Edge/Firefox | funguje |
| **iPhone / iPad** | **jen po „Přidat na plochu"** — Apple push webu v Safari nedává |

Portál to pozná a na iOS místo přepínače rovnou ukáže návod na instalaci.

`portal-sw.js` schválně **nic necachuje**. Klientský portál, který ukazuje
zastaralý stav projektu nebo starý chat, je horší než ten, co chce připojení.

## MCP — ovládání portálu Claudem

`supabase/functions/portal-mcp/` je MCP server. Po připojení umí Claude zakládat
klienty, přidávat projekty, měnit stav a průběh, psát formátované záznamy do
logu, číst chat a sbírat podklady na reporty.

| Nástroj | Co dělá |
| --- | --- |
| `list_clients` | Seznam klientů s projekty a kódy |
| `get_client` | Detail klienta včetně posledních záznamů |
| `create_client` | Nový klient (kód vygeneruje databáze) |
| `create_project` / `update_project` | Projekty, stav, průběh, odkaz |
| `post_update` | Záznam do logu — píše se v Markdownu |
| `list_updates` / `read_chat` | Čtení logu a konverzace |
| `send_message` | Zpráva klientovi do chatu |
| `project_report` | Podklady pro report za období |
| `list_cards` | Plánovač obsahu klienta: všechny karty po sloupcích |
| `create_card` / `update_card` | Nová karta, přejmenování, přesun do sloupce (na konec), datum, poznámka, odkaz, čísla po zveřejnění (doplní se k existujícím) |
| `delete_card` | Smazání karty — jen podle ID nebo **přesného** celého názvu |

Plánovač se tak od 7. 12. 2026 ovládá jen přes MCP, **ne klikáním v adminu**
(Vít: „nebudeme nic klikat v Chromu ručně“). Sloupce a druhy přijímá klíčem
(`vyroba`) i názvem („Ve výrobě“); datum `2026-12-19` i `19. 12. 2026`.
Slovník je v `portal-mcp/board.ts` a `src/test/portal-mcp-board.test.ts` hlídá,
že je stejný jako v `src/portal/lib/board.ts`.

Klienta i projekt lze pojmenovat ID, kódem nebo jménem. Když jméno sedí na víc
záznamů, nástroj **skončí chybou a vypíše kandidáty** — netipuje, protože špatný
tip zapisuje do portálu cizího klienta.

### ⚠️ Token je plný přístup

Token zastupuje service role: **kdo ho má, má plný přístup ke všem datům všech
klientů.** Nedávejte ho nikam, kam byste nedali service role key.

### Správa tokenů — `/admin/mcp`

Tokeny se vyrábějí a ruší v portálu, v záložce **Claude**. Obrazovka je zároveň
návod: po vygenerování ukáže hotový `claude mcp add` i JSON do konfigurace.

V databázi je jen **SHA-256 otisk**. Plaintext vznikne v prohlížeči a ukáže se
jednou; server ho neumí zrekonstruovat, takže ani únik zálohy databáze přístup
nevydá. `token_hint` je pár prvních znaků, aby šel řádek v seznamu poznat.

Zneplatnění řádek nemaže — zůstává jako historie, kdo měl přístup a dokdy.
`last_used_at` píše edge funkce při každém přijatém volání, takže je vidět
zapomenutý token dřív, než ho zrušíte.

Rotace = vyrobit nový, přepsat konfiguraci, starý zneplatnit.

### Starý `PORTAL_MCP_TOKEN`

Funkce ho pořád bere, aby se nerozbilo připojení, které vzniklo před touhle
obrazovkou. Je to **fallback, ne cesta pro nové tokeny** — z UI ho zrušit nejde.
Až budete jet na tokenu z portálu, secret smažte:

```powershell
supabase secrets unset PORTAL_MCP_TOKEN --project-ref nkfefurnjhupzealopym
```

### Nasazení

```powershell
supabase db push
supabase functions deploy portal-mcp --project-ref nkfefurnjhupzealopym
```

Pozor: `db push` **nemá** přepínač `--project-ref` (na rozdíl od
`functions deploy`) — jede na projekt z `supabase link`. S `--project-ref` skončí
na `unknown flag`.

Když migraci pustíte ručně (SQL editor v dashboardu), remote historie o ní neví
a příští `db push` ji bude chtít pustit znovu. Dorovnat:

```powershell
supabase migration repair --status applied 20260829120000
```

`verify_jwt = false` je už v `config.toml` — volá to desktopový asistent, který
žádnou Supabase session nemá, a autentizaci si funkce řeší sama tím tokenem.

### Ověření, že server odpovídá

```powershell
curl -X POST https://nkfefurnjhupzealopym.supabase.co/functions/v1/portal-mcp `
  -H "Authorization: Bearer sem-ten-token" -H "Content-Type: application/json" `
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### Co MCP nedělá

- **Zprávy z `send_message` neposílají push.** Push funkce ověřuje JWT
  přihlášeného uživatele a MCP žádné nemá. Zpráva dorazí, notifikace ne.
- **Reporty nepíše server.** `project_report` vrátí data — text napíše Claude a
  teprve `post_update` ho zveřejní. Jinak by reporty psal kus kódu v edge funkci.
- **Není tam OAuth**, takže vlastní konektor na claude.ai (který OAuth chce)
  tímhle nepřipojíte. Claude Code s hlavičkou ano.

## Bezpečnost — co zbývá v linteru

Supabase security linter po nasazení hlásí ještě tohle a **je to v pořádku**:

- *Signed-In Users Can Execute SECURITY DEFINER Function* (3×) — `portal_is_admin()`
  a `portal_my_client_id()` volají samotné RLS politiky, takže roli
  `authenticated` musí zůstat právo je spustit; jinak se politiky rozbijí.
  Každá funkce prozradí jen údaje o volajícím samotném. Roli `anon` už přístup
  odebraný má.
- *RLS Enabled No Policy* na `portal_code_attempts` — záměr. Žádná politika =
  nikdo kromě service role (edge funkce) se k tabulce nedostane.

Jedna věc k zapnutí ručně v dashboardu (Authentication → Policies):
**Leaked password protection**. Týká se to vašeho admin hesla, kontroluje ho
proti HaveIBeenPwned.

## Nativní appka — kde na to portál je

Portál je teď instalovatelná PWA. Do App Store / Google Play ho dostane
**Capacitor**, ne Expo: Capacitor zabalí přesně tenhle kód, Expo by znamenalo
přepsat celý design systém (Tailwind, shadcn, Radix) do React Native. Nic
z toho, co je níž, ten závěr nemění — jen upřesňuje, kolik práce zbývá.

### Co funguje beze změny

| | Proč |
| --- | --- |
| Přihlášení a session | `localStorage` + `persistSession`; WebView ho drží stejně jako prohlížeč |
| Realtime (chat, odznaky) | WebSocket ve WebView funguje |
| Celý vzhled | je to web CSS — přesně důvod, proč Capacitor |
| Bezpečné zóny (výřez, home indicator) | `env(safe-area-inset-*)` a `viewport-fit=cover` už v kódu jsou |
| Mobilní rozvržení | spodní záložky a horní lišta jsou appka už teď |

### Android — hotovo (26. 8. 2026)

Capacitor je nastavený a `android/` projekt se staví. Příkazy:

| Příkaz | Co dělá |
| --- | --- |
| `npm run build:native` | postaví **jen** portál do `dist-native/` |
| `npm run sync:native` | totéž + `cap sync android` |
| `npm run build:aab` | celý řetěz až po AAB pro Play |
| `npm run icons` | přegeneruje ikony z `public/favicon.png` |
| `npm run open:android` | otevře projekt v Android Studiu |

Tři věci, které na tom nejsou zřejmé:

1. **`--mode native` staví do `dist-native/` a přejmenuje `portal.html`
   na `index.html`.** WebView otevírá dokument v kořeni, takže bez přejmenování
   naběhne prázdná obrazovka. Dělá to plugin `nativePayload` ve `vite.config.ts`.
2. **Nativní build vypíná `publicDir`.** V `public/` je ~40 MB marketingových
   frames a videí, které portál nikdy nenačte — zkopírovaná dovnitř dělala 98 %
   payloadu (41 MB → 1,1 MB). Zpátky se kopíruje jen allowlist ve `vite.config.ts`.
3. **Cesta k repu má diakritiku** (`Střední škola…`, `soukromé`), což Android
   Gradle Plugin na Windows odmítá. Řeší to `android.overridePathCheck=true`
   v `android/gradle.properties`. Funguje to, ale Google to označuje za
   nepodporované — když nativní build začne selhávat divně, hledej to tady první.

**Podepisování**: klíč a hesla jsou **mimo repo**, v `~/.keys/myve-android/`
(`myve-upload.jks` + `keystore.properties`). Ne kvůli gitu — ten je řeší
`.gitignore` — ale kvůli **OneDrivu**: celá pracovní kopie se synchronizuje do
cloudu a na všechny počítače pod účtem, a podpisový klíč je jediná věc, která
se nedá rotovat. Jinou cestu nastavíš proměnnou `MYVE_KEYSTORE_PROPERTIES`;
čtou ji `android/app/build.gradle` i `scripts/build-aab.ts`.
`android/keystore.properties.example` je návod včetně `keytool` příkazu.

Bez toho souboru se AAB postaví **nepodepsaný** — Gradle to hlásí jako úspěch
a Play to odmítne až při uploadu. `npm run build:aab` proto podpis kontroluje
sám: chybí-li konfigurace úplně, jen varuje (hodí se na lokální testování);
je-li rozdělaná, build rovnou zastaví, aby nepadal až v Gradlu.

Certifikát je platný do roku 2054 (Play vyžaduje aspoň do října 2033).
`versionCode` je zatím `1` — před každým dalším uploadem ho zvyš.

### Push notifikace — kód hotový, chybí Firebase

Web Push ve WebView nefunguje, takže nativní zařízení jdou přes **FCM**. Kód je
napsaný, ale bez projektu ve Firebase se nespojí. Co zbývá udělat rukama:

1. Založit projekt ve [Firebase](https://console.firebase.google.com/), přidat
   Android appku s package name **`media.myve.portal`**.
2. Stáhnout `google-services.json` a dát ho do **`android/app/`**. Bez něj se
   appka postaví, ale registrace tokenu selže (`registrationError`).
3. Ve Firebase → Project settings → Service accounts vygenerovat privátní klíč
   a uložit ho do Supabase secrets. **V PowerShellu jako base64, na jeden řádek**:

   ```
   supabase secrets set "FCM_SERVICE_ACCOUNT=$([Convert]::ToBase64String([IO.File]::ReadAllBytes('service-account.json')))"
   ```

   `$(cat soubor.json)` **nefunguje**: PowerShell vrátí pole řádků a rozstřelí je
   na samostatné argumenty, takže CLI spadne na `Invalid secret pair: PRIVATE`.
   base64 projde jakýmkoliv shellem. `fcm.ts` bere obě podoby — čistý JSON
   (hodí se pro vložení přes dashboard) i base64.
4. Nasadit migraci `20260826170000_portal_push_native_tokens.sql`
   a funkci `send-push`.

**Instrukce z Firebase konzole o Gradle přeskoč.** Ukazují Kotlin DSL
(`build.gradle.kts`) pro čerstvý projekt v Android Studiu. Tenhle projekt má
Groovy DSL a Capacitor už všechno zapojil: `classpath com.google.gms:google-services`
je v `android/build.gradle` a `android/app/build.gradle` plugin aplikuje sám,
jakmile `google-services.json` existuje. `firebase-messaging` táhne
`@capacitor/push-notifications`. Kopírovat to z konzole by vyrobilo duplicitní
deklarace.

**Klíč od service accountu je admin přístup k celému Firebase projektu.** Patří
mimo repo, vedle podpisového klíče (`~/.keys/myve-android/`) — `.gitignore` ho
sice pokrývá (`*firebase-adminsdk*.json`), ale OneDrive gitignore nezajímá.

Jak to je poskládané:

- `portal_push_subscriptions.endpoint` je teď **obecná adresa** — URL push služby
  pro web, FCM token pro nativ — a `platform` říká, kterou cestou poslat.
  `p256dh`/`auth` jsou jen pro web; check constraint hlídá, aby web řádek klíče
  měl a nativní neměl.
- `send-push` větví podle `platform`. Když `FCM_SERVICE_ACCOUNT` chybí, nativní
  zařízení **přeskočí a web push pošle dál** — jinak by nenasazená Firebase
  shodila notifikace i lidem v prohlížeči.
- FCM v1 chce OAuth2 token podepsaný service accountem, ne starý server key.
  Podepisování JWT a výměna za access token (cachovaný na hodinu) je
  v `supabase/functions/send-push/fcm.ts`.
- `POST_NOTIFICATIONS` je ručně v `AndroidManifest.xml`. Plugin ho **nedeklaruje**
  a od Androidu 13 bez něj `requestPermissions()` vrátí `denied`, aniž by se
  na cokoliv zeptal — appka cílí na 35, takže by to tiše nefungovalo všude.

### Klávesnice (30. 9. 2026)

Appka cílí na SDK 36, takže od Androidu 15 je vynucené edge-to-edge a okno se
kvůli klávesnici **nezmenšuje** — klávesnice prostě překreslila spodek portálu
i s políčkem chatu. Řeší to tři kusy, každý pro jinou platformu:

| Kde | Co |
| --- | --- |
| Android appka | `MainActivity.java` dá WebView spodní okraj vysoký jako klávesnice (+ `adjustResize` v manifestu) |
| Chrome na Androidu | `interactive-widget=resizes-content` v `portal.html` |
| iOS | `useViewportFit` (`src/portal/lib/viewport.ts`) — výška šasi z `visualViewport`, stránka připnutá nahoru |

Když je klávesnice nahoře, `<html data-portal-keyboard="open">` schová spodní
záložky. Chat na telefonu nemá velkou hlavičku s logy, jen tenký pruh s tím,
s kým si píšete (`slimTitle` v `PortalShell`).

### Co je potřeba dodělat

1. **Přílohy.** `target="_blank"` na podepsané odkazy chce `@capacitor/browser`,
   jinak se soubor otevře uvnitř appky nebo vůbec. Focení přílohy chce
   `@capacitor/camera`.
3. **iOS.** `cap add ios` potřebuje macOS a účet Apple Developer.
4. **Play Console.** Osobní účty registrované po listopadu 2023 musí před
   produkcí projít **uzavřeným testem: 12 testerů, 14 dní**.

Krátká odpověď: **Android build je hotový, zbývá push, přílohy a Play účet.**

## Nahrávání záběrů klientem (od 7. 12. 2026)

Klient s modulem `planner` nahraje videa a fotky v plné kvalitě: tlačítko
**Nahrát záběry** nad plánovačem (bez kartičky) nebo sekce **Záběry** v kartičce.

| Část | Kde |
| --- | --- |
| Worker `myve-upload` (Cloudflare, `https://myve-upload.myve.workers.dev`) | `workers/upload/` — nasazení `cd workers/upload && wrangler deploy` |
| Úložiště | R2 bucket `myve-client-uploads` (EEUR); čekárna `in/<klient>/<kartička\|obecne>/…`, značky `done/…` |
| Pravidla sdílená portálem i Workerem | `src/portal/lib/uploadRules.ts` (16MB části, 4 GB na soubor, 8 GB čekajících, jen video/foto) |
| Nahrávání v prohlížeči | `src/portal/lib/uploads.ts` (části přes XHR kvůli průběhu, 8 pokusů s rostoucí pauzou), `uploadQueue.ts` (fronta mimo dialog, wake lock) |
| UI | `src/portal/components/Uploads.tsx` (`UploadPanel`, `UploadBar`) |
| Stažení k nám | PC: `C:\AI-OS\systems\client-footage\footage_sync.py` (každých 5 min), klient = `portal_client_id` v `clients.json` |

Přihlášení: Worker ověří token klienta přes Supabase `/auth/v1/user` a jeho
klienta/kartičku dotazem s jeho tokenem (RLS), takže nedrží žádný Supabase
secret. Části nesou HMAC token (`TOKEN_SECRET`), `/admin/*` jen `ADMIN_TOKEN`
(PC). Secrets nastavuje `C:\AI-OS\systems\client-footage\r2_setup.py`
(opakované spuštění je otočí). PC soubor stáhne, ověří velikost + SHA-256 a
`/admin/stored` ho v R2 smaže → v portálu „Uloženo u nás“.

Nový klient = modul `planner` v portálu + řádek v `clients.json` s
`portal_client_id` a `dst_portal`. Bez řádku zůstanou jeho soubory v R2.

## Soubory — sdílené soubory s každým klientem (od 11. 12. 2026)

Vít, 11. 12. 2026: „v myve portálu přidej nahrávání souborů a automatické
stahování úplně pro všechny klienty“ (upřesnil: hlavně aby klient mohl nahrávat,
klidně oboustranně). Záložka **Soubory** u každého klienta (žádný modul) a stejná
záložka ve správě klienta. Dokumenty, obrázky, videa a ZIP, jeden soubor do 4 GB.

| Část | Kde |
| --- | --- |
| Tabulka (index + práva) | `portal_files`, migrace `20261211095128_portal_files.sql` |
| Bajty | R2 `myve-client-uploads`, složka `files/<klient>/…` — **trvale** (na rozdíl od `in/`, které si stahuje a maže PC) |
| Worker | `workers/upload`: `/f/start`, společné `/u/part` + `/u/complete` + `/u/abort`, `/f/link`, `/f/get`, `/f/delete` |
| Pravidla (sdílí portál i Worker) | `src/portal/lib/uploadRules.ts` → `SHARED_EXTENSIONS` (allowlist), `sharedFileKey`, `attachmentDisposition`, `MAX_SHARED_TOTAL_BYTES` (20 GB všech klientů) |
| Portál | `lib/files.ts` (seznam s cache, realtime, stažení, mazání), `components/SharedFiles.tsx`, fronta `lib/uploadQueue.ts` (`dest: "shared"`) |
| Push | `send-push` kind `file` → klient „Máte nový soubor“ (otevře `/soubory`), admin „Nový soubor — <klient>“ |

**Kdo smí co (RLS, ověřeno 11. 12. na ostré DB v transakci s rollbackem, 14/14):**
klient vidí a přidává jen soubory své složky, maže jen to, co sám nahrál; MYVE
vidí, přidává a maže všechno; nikdo řádek nepřepisuje (žádný UPDATE); `anon` nic.
Kdo soubor nahrál (`uploaded_by`, `sender_role`) dosazuje trigger z přihlášení,
klíč musí ležet ve složce řádkového klienta (check constraint). Ověření znovu:
`supabase/tests/portal_files_rls.template.sql` (doplnit dva klienty + admina,
pustit; vše skončí rollbackem).

**„Automaticky“** = soubor od druhé strany se objeví sám (realtime + odznak
`unread_files` na záložce + push) a stáhne se jedním ťuknutím: Worker podepíše
hodinový odkaz na náš vlastní R2 objekt, odpověď je `Content-Disposition:
attachment` + `nosniff` + `CSP sandbox`, takže se soubor uloží, nikdy nevykreslí.

**Nativní appka:** do vydání s `@capacitor/filesystem` + `@capacitor/share` se
stažení předá systémovému prohlížeči (taky jedno ťuknutí, uloží do Stažených).
S pluginy (`npx cap sync` + nové vydání) se soubor uloží rovnou do
`Dokumenty/MYVE` a nabídne se otevřít / sdílet — kód v `lib/files.ts` je na to
připravený (`registerPlugin`, `isPluginAvailable`). Android 10 by navíc chtěl
`requestLegacyExternalStorage` v manifestu.

**Soubory od klienta si PC stáhne samo a z R2 je smaže** (Vít, 11. 12.: „once
client upload file, the pc download it automatically and we can delete it from
the r2 so we can stay free“). Úloha „AIOS Client Footage“ (každých 5 min,
`C:\AI-OS\systems\client-footage\footage_sync.py` → `pull_shared`) si přes MCP
`list_files waiting_for_pc` vezme každý klientův soubor bez `stored_at`, stáhne
ho z Workeru (`/admin/object`), ověří velikost + SHA-256 a zavolá
`mark_file_stored`: ten nejdřív smaže R2 kopii (`/admin/shared-delete`, kontrola
velikosti) a pak nastaví `stored_at`. V portálu je pak soubor „uloženo u MYVE“
(admin: „uloženo v počítači“) a už se nestahuje (`/f/link` → 410). **Soubory od
MYVE zůstávají v R2**, ty si klient stahuje.

**MCP nástroje** (`portal-mcp/files.ts`): `list_files`, `share_file` +
`finish_file_share` (MYVE pošle klientovi soubor, klientovi přijde push),
`mark_file_stored` (jen pro PC), `delete_file`. Soubor z disku:
`python C:\AI-OS\systems\client-footage\share_file.py "<klient>" "<cesta>"`.
Edge funkce se k Workeru hlásí svým vestavěným `SUPABASE_SERVICE_ROLE_KEY`;
Worker ho ověří jedním dotazem na `/auth/v1/admin/users` (cache 10 min), takže
není žádný další secret. PC trasy (`/admin/pending`, `/admin/stored`) dál berou
jen `ADMIN_TOKEN` z PC. `send-push` přijme service role jen pro kind `file`.

**Nasazeno 11. 12. 2026:** migrace `20261211095128_portal_files` (MCP
`apply_migration`), Worker (`cd workers/upload && wrangler deploy`), merge #27.
Edge funkce `portal-mcp` + `send-push` nasazuje Vít (Claude nesmí sáhnout na
jeho Supabase token):
`npx supabase functions deploy portal-mcp send-push --project-ref nkfefurnjhupzealopym --use-api`.
Pořadí pro příště: migrace → Worker → funkce → merge (obráceně nový portál volá
neexistující tabulku).

Smazání klienta (`delete-client`) maže řádky kaskádou, ale **R2 objekty v
`files/<klient>/` zůstanou** — zatím ručně, viz PR.

## Co záměrně ještě není

- **Faktury z Fakturoidu**, archivace klientů, více adminů.
- **Odznaky u jednotlivých projektů.** Značka je na klienta, ne na projekt, takže
  otevření jednoho projektu smaže odznak i pro ostatní. U klienta s jedním
  projektem (běžný případ) se to nepozná; jinak by to chtělo druhou tabulku.
