# Calisthenics — PWA personale

App web per seguire le schede di allenamento sull'iPhone. Funziona offline, si aggiunge alla Home e non ha storico: mostra la scheda, spunta le serie e gestisce i timer.

## Formato delle schede (.txt)

```
# Nome programma            ← un file può contenere più programmi
recupero: 90                ← secondi, valido per tutto il programma (default 90)
serie: 3                    ← serie di default per le righe senza "Nx" (default 1)
riscaldamento: sì           ← aggiunge "Riscaldamento" all'inizio di ogni giorno
stretching: sì              ← aggiunge "Stretching" alla fine di ogni giorno

## Nome settimana           ← recupero / serie / note: qui valgono solo per la settimana
note: EL 8

### Nome giorno
Dips: 4x15 +20kg            ← serie x reps, carico opzionale
Planche Lean Hold: 4x12s    ← "s" = secondi → compare il pulsante timer della tenuta
Push-up inclinati: max      ← fino a esaurimento
Pseudo Planche Push-ups: 5x6 | 2" lean al top     ← dopo "|" una nota
Muscle-up: 4x3 | rec 120    ← "rec N" cambia il recupero di quella riga

SUPERSET 3x | rec 90        ← esercizi di fila senza pausa, per N giri
- Push-ups parallele: 10
- Body rows barre alte: 10

EMOM 12 alternato | rec 120 ← minuti dispari il primo, pari il secondo
- Pull-up: 5
- Australian Rows: 5

EMOM 12                     ← senza "alternato": tutti gli esercizi ogni minuto
- Pull Up: 4
- Dip: 8
```

Le righe vuote chiudono un SUPERSET o un EMOM. Le righe che iniziano con `//` sono commenti. Se il file ha un errore, l'app non lo importa e indica il numero di riga.

## Aggiornare le schede

Scrivi il .txt sul Mac, salvalo su Drive, poi nell'app: **Importa scheda → Sfoglia → Drive**. Un programma con lo stesso nome (`# Nome`) sostituisce quello vecchio.

## Aggiornare l'app

Carica i file modificati nel repository e cambia `VERSION` in `sw.js` (es. `v2`), altrimenti l'iPhone continua a usare la versione in cache. Sull'iPhone chiudi e riapri l'app due volte.
