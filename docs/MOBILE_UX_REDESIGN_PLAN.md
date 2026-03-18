# Plán úprav mobilního UX/UI – QuestLayer

## 1. Současný stav – analýza

### 1.1 Architektura UI

Aplikace používá **panelový systém** s 8 typy panelů:
- `map` (Explore), `zone`, `quest`, `staking`, `profile`, `messages`, `create`, `settings`

**Dock (spodní navigace):** Explore | Zones | Quest | Stake | Chat | Create

**Stav panelů:**
- `activePanel` – aktuálně zobrazený panel
- `panelOpen` – zda je panel otevřený (true = overlay nad mapou)
- `closePanel()` → vždy přepne na `map` a `panelOpen: false`

### 1.2 Identifikované problémy

#### A) Blokující login dialog (kritické)
- **Kde:** `sessionReady && !hasActiveProfile` (ř. 2814–2856)
- **Problém:** Modal „Traveler Login“ blokuje celou obrazovku, nelze zavřít
- **Důsledek:** Uživatel nemůže prozkoumat mapu bez vytvoření profilu
- **Pro mobilní hru:** Špatný onboarding – hráč chce nejdřív vidět, co hra nabízí

#### B) Panely jako „dialogy“ místo tabů
- **Problém:** Panely se chovají jako overlay dialogy – překrývají mapu, mají tlačítko Close
- **UX:** Uživatel musí explicitně zavírat (Close) nebo kliknout na jiný tab
- **Očekávání u mobilní hry:** Taby = přepnutí view, ne otevření dialogu

#### C) Redundance „Explore“ panelu
- **Problém:** Panel „map“/Explore zobrazuje obsah (Mission, Nearby Zones, Map Controls), přitom mapa je vždy vidět na pozadí
- **Důsledek:** Zbytečná vrstva – uživatel vidí mapu + panel s informacemi o mapě

#### D) Chybějící gesta pro zavření
- **Problém:** Panely nelze zavřít swipe-down (typické pro mobilní bottom sheets)
- **Problém:** Tap mimo panel neuzavře panel

#### E) Komplexní layout na mobilu
- **compactShell** vs plný shell – dva různé layouty podle `panelOpen`
- Na mobilu: když `panelOpen`, horní sekce se zmenší na compact shell (jen QuestLayer + název panelu)
- Mnoho podmíněného renderování (`sm:hidden`, `sm:block`) – matoucí na různých breakpointech

#### F) „Locked“ panely
- Profile, Staking, Messages, Create, Settings vyžadují přihlášení
- `renderLockedPanel()` zobrazí panel s textem „Create a traveler profile…“ a Close
- Uživatel musí zavřít a přihlásit se – zbytečný krok

---

## 2. Návrh cílového mobilního UX

### 2.1 Principy

1. **Mapa jako primární view** – vždy viditelná, ostatní obsah jako overlay
2. **Bottom sheet pattern** – Zone/Quest detail jako vysouvací sheet, ne full-screen dialog
3. **Guest mode** – prozkoumat bez přihlášení, login až když je potřeba
4. **Taby = přepnutí kontextu**, ne otevření modalu
5. **Swipe-to-dismiss** – sheet lze stáhnout dolů
6. **Minimalizovat počet vrstev** – méně překrývajících se UI prvků

### 2.2 Konkrétní změny

#### Změna 1: Login jako neblokující bottom sheet
- **Před:** Fixed modal uprostřed, nelze zavřít
- **Po:** Malý banner/card dole s „Create profile“ – lze zavřít (X) nebo odložit
- **Alternativa:** Collapsible card „Start your journey“ – rozbalí se při tapu, lze sbalit
- **Guest flow:** Uživatel může prohlížet mapu, zóny, questy (read-only). Login se vyžaduje až při: dokončení questu, stakingu, chatu, vytváření questu

#### Změna 2: Panely jako bottom sheets s gesty
- **Zone panel, Quest panel:** Bottom sheet – vysouvá se zdola, max ~70 % výšky
- **Swipe down** = zavřít / minimalizovat
- **Tap na mapu** (mimo sheet) = zavřít sheet
- **Handle** (malý pruh nahoře) = vizuální indikátor pro swipe

#### Změna 3: Dock jako skutečné taby
- **Explore:** Zobrazí mapu (bez overlay panelu) – mapa je „Explore“
- **Zones:** Otevře bottom sheet se seznamem zón (nebo zůstane na mapě + sheet s detailem při výběru zóny)
- **Quest:** Otevře sheet s aktivním questem / seznamem
- **Stake, Chat, Create:** Otevře sheet – pokud není přihlášen, sheet obsahuje inline CTA „Create profile“

#### Změna 4: Zrušit redundantní „Explore“ panel
- Panel „map“/Explore dnes zobrazuje Mission + Nearby Zones + Map Controls
- **Návrh:** Tyto informace přesunout do:
  - **Mission** → malý floating card nad mapou (vždy viditelný, lze sbalit)
  - **Nearby Zones** → v panelu Zones (nebo jako expandable sekce v bottom sheet)
  - **Map Controls** → do Settings nebo jako tooltip při prvním spuštění

#### Změna 5: Jednotný bottom sheet komponent
- Vytvořit `BottomSheet` komponent s:
  - `isOpen`, `onClose`
  - Swipe-down gesture
  - Backdrop s tap-to-close
  - Možnost „peek“ stavu (např. 20 % výšky – náhled)
  - Respektování `safe-area-inset-bottom`

#### Změna 6: Zjednodušit horní UI na mobilu
- Méně přepínání mezi compact/full shell
- Horní bar: logo/název + XP/profil + theme/camera/settings
- Když je sheet otevřený: v sheetu je header s názvem a close

---

## 3. Implementační plán

### Fáze 1: Příprava (nízké riziko)
| # | Úkol | Soubory | Popis |
|---|------|---------|-------|
| 1.1 | Vytvořit `BottomSheet` komponent | `components/BottomSheet.tsx` | Reusable bottom sheet s gesture, backdrop, animací |
| 1.2 | Přidat `useSwipeGesture` hook | `hooks/useSwipeGesture.ts` | Detekce swipe down pro zavření |
| 1.3 | Rozšířit `PanelFrame` o variantu „sheet“ | `PanelFrame.tsx` | Volitelný režim pro mobil |

### Fáze 2: Login flow (střední riziko)
| # | Úkol | Soubory | Popis |
|---|------|---------|-------|
| 2.1 | Změnit login z modalu na dismissible banner/card | `QuestLayerPage.tsx` | Přidat tlačítko zavřít, `sessionReady && !hasActiveProfile` |
| 2.2 | Implementovat guest mode | `QuestLayerPage.tsx` | Povolit prohlížení zón/questů bez profilu |
| 2.3 | Odložit login prompt | `QuestLayerPage.tsx` | State `loginDismissed` – uživatel může odložit, znovu zobrazit při akci vyžadující profil |

### Fáze 3: Panely jako bottom sheets (vyšší riziko)
| # | Úkol | Soubory | Popis |
|---|------|---------|-------|
| 3.1 | Nahradit fixed overlay panelů za `BottomSheet` na mobilu | `QuestLayerPage.tsx` | Breakpoint `md` nebo `lg` – pod ním použít sheet |
| 3.2 | Přidat tap-outside-to-close | `BottomSheet.tsx` | Backdrop s `onClick` → `onClose` |
| 3.3 | Přidat swipe-down-to-close | `BottomSheet.tsx` | Integrace `useSwipeGesture` |
| 3.4 | Zachovat stávající chování na desktopu | `QuestLayerPage.tsx` | `lg:` breakpoint – panely zůstávají jako sidebar |

### Fáze 4: Zjednodušení Explore / Mission (střední riziko)
| # | Úkol | Soubory | Popis |
|---|------|---------|-------|
| 4.1 | Odstranit panel „map“ jako full overlay | `QuestLayerPage.tsx` | Když `activePanel === "map"` a `panelOpen` – nezobrazovat overlay, jen mapu |
| 4.2 | Mission jako floating card | `QuestLayerPage.tsx` | Malá karta „Mission“ s možností sbalit, ne panel |
| 4.3 | Přesunout Nearby Zones do Zones tabu | `QuestLayerPage.tsx` | Při Zones bez výběru zóny – seznam zón |

### Fáze 5: UX polish (nízké riziko)
| # | Úkol | Soubory | Popis |
|---|------|---------|-------|
| 5.1 | Locked panely – inline CTA místo samostatného panelu | `QuestLayerPage.tsx` | V sheetu zobrazit „Create profile to unlock“ + tlačítko |
| 5.2 | Zjednodušit compact shell logiku | `QuestLayerPage.tsx` | Méně podmínek, konzistentnější layout |
| 5.3 | Zvýšit touch targets na mobilu | `globals.css`, komponenty | Min 44px pro tlačítka v docku |

---

## 4. Rozsah změn – shrnutí

| Oblast | Současný stav | Cílový stav |
|--------|---------------|-------------|
| Login | Blokující modal, nelze zavřít | Dismissible banner/card, guest mode |
| Panely | Fixed overlay, Close button | Bottom sheet, swipe + tap-outside |
| Explore panel | Redundantní overlay nad mapou | Odstraněn, Mission = floating card |
| Dock | Toggle panel open/close | Taby přepínají kontext, sheet se otevírá/zavírá |
| Locked panely | Samostatný panel s Close | Inline CTA v sheetu |

---

## 5. Doporučené pořadí implementace

1. **Fáze 1** – BottomSheet komponent (základ pro další změny)
2. **Fáze 2** – Login flow (největší UX problém)
3. **Fáze 4** – Zjednodušení Explore (rychlé zlepšení)
4. **Fáze 3** – Panely jako sheets (větší refaktor)
5. **Fáze 5** – Polish

---

## 6. Rizika a mitigace

| Riziko | Mitigace |
|--------|----------|
| Rozbití desktop layoutu | Zachovat `lg:` breakpoint, změny jen pro mobil |
| Regrese v navigaci | Zachovat `handleDockSelect`, `showPanel`, `closePanel` – jen změnit vizuální chování |
| Gesture konflikty s mapou | Bottom sheet má vlastní touch handler, mapa pod ním zůstává scrollable/zoomable |

---

## 7. Soubory k úpravě

- `frontend/src/components/QuestLayerPage.tsx` – hlavní logika, layout, stavy
- `frontend/src/components/PanelFrame.tsx` – rozšíření o sheet variantu
- `frontend/src/components/BottomSheet.tsx` – **nový**
- `frontend/src/hooks/useSwipeGesture.ts` – **nový**
- `frontend/src/styles/globals.css` – případné nové utility pro sheet
- `frontend/src/game/types.ts` – případně rozšíření `PanelId` (není nutné)

---

*Dokument připraven k odsouhlasení před implementací. Po schválení lze postupovat podle fází.*
