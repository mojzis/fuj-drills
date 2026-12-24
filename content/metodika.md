---
title: Metodika
description: Jak dělat animace drillů ultimate, aby opravdu pomáhaly, a jak přidat nový drill – zásady, postup, formát dat.
---

Animace nemá být pěkný film. Má hráčům ukázat **rozhodnutí a načasování**: kdo se kdy hýbe, proč a kam letí disk. Podle těchto zásad je udělaný [vzorový drill](../drilly/lajna-nabeh/).

## Zásady

**1. Jedna fáze = jedna myšlenka.** Drill rozdělíme na 3–6 fází. Každá trvá 1–3 s skutečného času a má název (co se děje) a 1–3 věty (kdo, co, proč). Fáze, kterou nejde popsat jednou větou, se rozdělí.

**2. Názvosloví z Tactics booku.** Otevřená a zavřená strana, break, dump, lajna, marker, stall, náběh s náznakem. Stejná slova v textu, v animaci i na tréninku. Anglický termín uvedeme jednou v závorce.

**3. Říct, kam se dívat.** V každé fázi jsou zvýraznění 1–3 hráči (pulzující kroužek), ostatní jsou ztlumení. Krátká bublina u hráče říká jeho úkol („náznak na dlouhou“, „stínuje“).

**4. Ukázat záměr dřív než pohyb.** Na začátku fáze už je vidět tečkovaná dráha, kam zvýraznění hráči poběží, a čárkovaná dráha disku, kudy poletí. Divák ví, co přijde, a sleduje provedení.

**5. Skutečné rozměry a rychlosti.** Všechno je v metrech na hřišti 37 × 100 m. Hráč se rozbíhá a brzdí, nejezdí jako figurka:

| co | hodnota |
| --- | --- |
| sprint juniora | 6–8 m/s (validátor hlídá max 8,5) |
| klus, posun lajny | 2–4 m/s |
| změna směru | hráč zastaví („stop“), pak znovu zrychluje |
| reakce obránce | 0,2–0,4 s po útočníkovi |
| přihrávka | průměrně 8–20 m/s, krátká ~10 m/s, dlouhá pomaleji a výš |
| odstup lajny | 10 m venku, 7 m v hale |
| dump | 3–5 m za diskem, 45° v otevřené |

**6. Disk letí podle fyziky, ne od oka.** Tvar letu počítá program podle typu hodu (viz [Hody](../hody/)). Autor zadá jen typ, cíl a dobu letu. Backhand a forehand letí rovně; liší se stranou, kde pravák disk pouští: backhand vlevo od markera, forehand vpravo (proto pivot). Around = vypuštěný široko, letí ven a stáčí se zpátky. Inside-out = vypuštěný u markera, začne dovnitř a stáčí se ven. Hammer letí vysoko, vzhůru nohama a lehce se stáčí doprava (jako backhand around). Levák zrcadlově (`"hand": "L"` u hráče). Výšku ukazuje stín.

**7. Hod míří před hráče.** Cíl hodu je místo, kam nabíhač doběhne, ne místo, kde je při odhodu. Validátor zkontroluje, že chytač je v čase chycení u disku.

**8. Ukázat i chybu.** Druhá varianta ukáže, co se stane, když se pravidlo poruší. Ve vzorovém drillu se marker nechá nalákat do otevřené a útok hodí break. Chyba se pamatuje líp než pravidlo.

**9. Pomalu a po fázích.** Výchozí rychlost je 0,5× a po každé fázi se animace zastaví, aby šel dočíst text. 1× = skutečné tempo, to pustit nakonec, aby hráči viděli, jak rychle se to ve hře děje.

**10. Pohled shora, útok nahoru.** Vždycky stejně, aby se nemuselo přemýšlet. Výřez hřiště jen tam, kde se něco děje. Tečky: oranžová = útok, modrá = obrana. Zelená a červená plocha = otevřená a zavřená strana od disku.

**11. Hlavně na telefonu.** Trenér to ukazuje na hřišti z mobilu. Tlačítka jsou velká a text je pod hřištěm.

## Postup: nový drill

1. **Slovy (trenér).** Cíl drillu, úroveň (Level-0, 1, …), rozestavení, fáze jako odrážky. Klidně přímo v Tactics booku.
2. **Náčrt s metry.** Na papír nebo tabuli: kde kdo stojí (x přes hřiště 0–37, y podél hřiště, útok k vyššímu y), kudy kdo běží, kam se hází.
3. **Data.** Přepsat do `static/drills/<nazev>.json`. Nejrychlejší je dát Claudovi text z bodu 1 a tuhle stránku: „Udělej drill podle metodiky v repu fuj-drills, text: …“.
4. **Kontrola.** `node --test "tests/*.test.mjs"` spustí validátor. Ten hlásí nadlidské rychlosti, hody, které nemůžou letět tak rychle nebo pomalu, chytače, který není u disku, a díry mezi fázemi.
5. **Podívat se.** `uv run deedum serve`, pustit při 0,25× i 1×. Otázky: Pochopí junior fázi za 5 sekund? Je jasné, kam se dívat? Odpovídá to tomu, co chceme na tréninku?
6. **Projít s trenérem**, doladit časy a texty.
7. **Stránka.** `content/drilly/<nazev>.md` s `template: drill.html` a `drill: <nazev>`, karta v části Drilly na titulní stránce. Po pushi do `main` se web sám nasadí.

## Formát dat

```json
{
  "title": "Název drillu",
  "view": { "x0": 0, "x1": 37, "y0": 33, "y1": 69 },
  "actors": {
    "H": { "team": "o", "label": "H", "name": "Rozehrávač" },
    "M": { "team": "d", "label": "M", "name": "Marker" }
  },
  "variants": [{
    "id": "a",
    "title": "A: …",
    "tracks": {
      "H": [[0, 16, 40]],
      "C1": [[0, 17, 50], [3.0, 17, 50], [4.6, 18.6, 55, "stop"], [6.95, 24.2, 47.6]]
    },
    "disc": [
      { "t": 0, "hold": "H" },
      { "t": 4.3, "fake": { "type": "forehand", "to": [23, 47] } },
      { "t": 6.0, "throw": { "from": "H", "type": "forehand", "to": [24.2, 47.6], "flight": 0.95, "catch": "C1" } }
    ],
    "phases": [
      { "start": 0, "end": 3, "open": "right", "title": "…", "text": "…",
        "focus": ["C1"], "notes": [{ "actor": "C1", "text": "náznak" }] }
    ]
  }]
}
```

- `tracks`: body `[čas, x, y]`. Mezi nimi hráč plynule zrychluje a brzdí. `"stop"` = zastaví se (změna směru). Před prvním a po posledním bodu stojí.
- `disc`: `hold` = kdo má disk, `fake` = naznačený hod (ruka jde k místu odhodu), `throw` = hod. Typy hodů: `backhand`, `forehand`, `backhand-around`, `forehand-around`, `backhand-io`, `forehand-io`, `hammer`, `scoober`, `huck`.
- `phases`: navazují na sebe bez mezer. `open` = otevřená strana (`right` / `left`), `focus` = zvýraznění hráči, `notes` = bubliny.

## Otevřené otázky

Výchozí odstupy a časy čekají na potvrzení od trenéra. Seznam otázek je v souboru `TODO.md` v repu.
