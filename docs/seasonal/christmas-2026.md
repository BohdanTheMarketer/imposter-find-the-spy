# Christmas 2026: пуші, In-App Event, QA

Івент у коді: `SeasonalEvent.christmas2026`, з 15.12.2026 00:00 UTC до 08.01.2027 00:00 UTC.
Пак `christmas.json` безкоштовний, у TR він називається Yılbaşı. Muslim-markets виключені (`excludedRegions`).

## Пуші (Firebase Messaging → New campaign → Notifications)

- **Target:** User segment → app iOS + **Language** (en / es / fr / pt / tr). Не топік `all_devices`: він не фільтрує мову.
- **Scheduling:** "Recipient's time zone".
- **Conversion event:** `game_start`.
- **Analytics label:** `xmas26_<дата>_<локаль>`. Відкриття потрапляють в Amplitude як `push_opened` з `campaign_name`.
- Deeplink не потрібен: пак закріплений першим на екрані Categories.
- OneSignal цими днями не використовуємо, щоб пуші не дублювались.

### 19.12 (пт), 18:00 — запуск пака. Усі мови, крім tr

| Мова | Title | Body |
|---|---|---|
| en | Secret Santa is among you 🎅 | New Christmas pack is live. Find the fake Santa before he finds you! |
| es | El Santa falso está entre ustedes 🎅 | Ya llegó el pack de Navidad: posadas, piñatas y un impostor. ¡Descúbranlo! |
| fr | Un faux Père Noël parmi vous 🎅 | Le pack Noël est arrivé. Démasquez l'imposteur avant le réveillon ! |
| pt | Tem um Papai Noel falso na roda 🎅 | Chegou o pack de Natal: ceia, amigo secreto e um impostor. Descubra quem é! |

### 24.12, 16:00 — Christmas Eve. en, es, fr, pt

| Мова | Title | Body |
|---|---|---|
| en | Family's here? | Play one round before dinner: who's the fake Santa at your table? |
| es | ¿Ya llegó la familia? | Una ronda antes de la cena: ¿quién es el Santa falso de la mesa? |
| fr | Toute la famille est là ? | Une partie avant le réveillon : qui est le faux Père Noël à table ? |
| pt | A família já chegou? | Uma rodada antes da ceia: quem é o Papai Noel falso da mesa? |

### 31.12, 17:00 — NYE. Усі мови

| Мова | Title | Body |
|---|---|---|
| en | NYE party game, ready | Before the countdown: find the imposter among your friends. |
| es | Juego para Año Nuevo | Antes de las doce uvas: encuentren al impostor del grupo. |
| fr | Le jeu du réveillon | Avant le compte à rebours : trouvez l'imposteur parmi vous. |
| pt | Jogo pro Réveillon | Antes da virada: descubra quem é o impostor da turma. |
| tr | Yılbaşı oyunu hazır | Geri sayımdan önce: aranızdaki sahtekârı bulun! |

### 05.01, 18:00 — Día de Reyes. Тільки es + Country MX

| Мова | Title | Body |
|---|---|---|
| es | ¿Quién es el impostor de la rosca? | Mañana es Día de Reyes: una ronda más del pack de Navidad antes de que se acabe. |

## App Store In-App Event (App Store Connect → In-App Events)

- **Badge:** Special Event.
- **Event start:** 15.12.2026. **Event end:** 07.01.2027.
- **Publish start:** одразу після апруву (Apple показує подію до 14 днів наперед).
- **Purpose:** Appropriate for all users. **Priority:** High.
- **Deep link:** немає, відкривається застосунок.
- **Медіа:** `event_card.png` (1920×1080) і `event_details.png` (1080×1920) лежать у `christmas-2026-skin/05_in_app_event/output`. На них святкове лого й іконка пака на зеленому фоні.

| Локаль ASC | Event name (≤30) | Short description (≤50) | Long description (≤120) |
|---|---|---|---|
| English (U.S.) | Secret Santa Imposter | Find the fake Santa at your holiday party | A free Christmas word pack: Santa, stockings and one sneaky imposter. Play it with family and friends until Jan 7. |
| Spanish (Mexico) | Navidad: el Santa falso | Encuentren al Santa falso en la posada | Pack de Navidad gratis: posadas, piñatas, rosca de Reyes y un impostor. Disponible hasta el 7 de enero. |
| French | Noël : le faux Père Noël | Démasquez le faux Père Noël au réveillon | Un pack Noël gratuit : bûche, sapin et un imposteur. À jouer en famille et entre amis jusqu'au 7 janvier. |
| Portuguese (Brazil) | Natal: o Papai Noel falso | Descubra o Papai Noel falso na ceia | Pack de Natal grátis: ceia, amigo secreto e um impostor. Jogue com a família e os amigos até 7 de janeiro. |
| Turkish | Yılbaşı: sahte Noel Baba | Yılbaşı partisinde sahtekârı bulun | Ücretsiz Yılbaşı paketi: çam ağacı, piyango ve bir sahtekâr. Aile ve arkadaşlarla 7 Ocak'a kadar oyna. |

## Іконка застосунку

- `AppIcon` — детектив з лупою на синьому фоні, звичайна версія.
- `AppIcon-Xmas` — він же в шапці Санти. Лежить у білді як альтернативна іконка (для Product Page Optimization), сама не вмикається.
- `BrandLogo` / `BrandLogo_xmas` — ті самі зображення на loader-і; святкове перемикається автоматично за датами івенту.

## QA (TestFlight)

1. На екрані гравців: меню гравця → admin-поле → `admin_event_on`. Івент вмикається незалежно від дат і регіону. `admin_event_auto` повертає реальний розклад, `admin_debug_status` показує `activeEvents`.
2. Loader показує святкове лого (`BrandLogo_xmas`).
3. Categories: перший пак — Christmas / Navidad / Noël / Natal / Yılbaşı, на зеленій картці із золотою рамкою, чипом LIMITED і новою іконкою.
4. Сніг і гірлянди в кутах видно на PlayerSetup, Categories, GameSettings, GameTimer, Voting, Result. На onboarding, paywall і RoleReveal їх нема.
5. Гірлянди не перекривають кнопки в хедері, тапи по кнопках проходять.
6. Settings → Accessibility → Reduce Motion: сніг і гірлянди стоять на місці.
7. Гра на Christmas-паку: у imposter-а на картці ролі 🎅.
8. Мови: перемкнути на es/fr/pt/tr і перевірити назву та слова пака.
9. `admin_event_off`: пак, сніг і святкове лого зникають.

## Cleanup після 08.01.2027

Пак і декор зникнуть самі, але в коді і бандлі вони лишаються. У наступному релізі прибрати:
- `christmas2026` із `SeasonalEvent.all`;
- `WordPacks/*/christmas.json`;
- папку `Resources/Assets.xcassets/Seasonal`;
- `AppIcon-Xmas.appiconset` і його назву в `ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES` (`project.yml`, `project.pbxproj`);
- рядок `christmas` у `scripts/validate_wordpacks.sh`;
- кольори в `// MARK: - Seasonal` перенастроїти під наступний івент.
