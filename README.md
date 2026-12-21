# Klínovec Ski Tracker (PWA)

Mobilní webová aplikace pro záznam sjezdového lyžování na Klínovci s okamžitým vyhodnocením všech 9 rychlostních úseků hned po průjezdu cílovou bránou a exportem do Stravy.

## Co aplikace umí
- **Živý GPS záznam:** měří rychlost, maximálku, vzdálenost, klesání, přesnost GPS a hlídá Wake Lock (nezhasíná displej).
- **Všech 9 sjezdových úseků Klínovce:** skutečné GPS brány startu a cíle pro Pařezovku (4 úseky), Turistickou (3 úseky) a Dámskou (2 úseky) včetně rekordů CR, TOP 10 a tvých osobních rekordů.
- **Okamžité vyhodnocení po dojezdu:** ve chvíli, kdy projedeš cílem úseku, vyskočí výsledková karta (čas, rozdíl k CR a PR, 6 mezičasů na Pařezovce proti CR 1:00, mini-mapa stopy s grafem rychlosti) a volitelně se výsledek ohlásí česky hlasem do sluchátek.
- **Demo simulátor:** umožní otestovat všechny funkce doma bez pohybu na svahu.
- **Export do Stravy:** jedním kliknutím stáhne validní `.gpx` soubor (`AlpineSki`) připravený pro nahrání na `https://www.strava.com/upload/select`, případně umí přímý upload přes vlastní Strava API v3 Access Token.

## Jak spustit
- **Na počítači:** spusť lokální server ve složce projektu (např. `python -m http.server 8090`) a otevři `http://localhost:8090`.
- **Na mobilu na sjezdovce (kvůli GPS):** prohlížeče vyžadují **HTTPS**. Stačí složku nahrát na GitHub Pages (zdarma HTTPS) a na mobilu zvolit **Přidat na plochu** — aplikace pak funguje i offline bez signálu díky Service Workeru.
