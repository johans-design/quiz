# Allmänbildningsquiz (PWA)

Mobilvänligt quiz på svenska, tio frågor per omgång. Läggs på hemskärmen (iPhone: Dela → *Lägg till på hemskärmen*).
Framgång (sedda frågor, frågor att öva på, statistik) sparas i `localStorage` på varje enhet.

Live: https://johans-design.github.io/quiz/

## Filer
- `index.html`, `style.css`, `app.js` – gränssnittet
- `logic.js` – ren logik (rundor, repetition), testas med `node test.js`
- `questions.json` – frågebanken
- `manifest.json`, `sw.js`, `icons/` – PWA (nätverk först för allt, så nya frågor syns direkt; cache används offline)

## Lägga till nya frågor (för den dagliga rutinen)
`questions.json` är en JSON-array. **Lägg nya frågor sist i arrayen** (äldst först i filen). Appen visar
nyaste `added`-datum först och visar aldrig en fråga som redan setts förrän banken är slut.

```json
{
  "id": 509,
  "q": "Frågan?",
  "a": "Kort svar",
  "d": "Valfri kort ledtråd/förklaring på en rad (kan vara tom sträng)",
  "more": "2–4 meningar för knappen Berätta mer.",
  "added": "2026-11-29"
}
```

Regler:
- `id`: heltal, **stabilt och unikt** – använd högsta befintliga id + 1 och ändra aldrig gamla id:n (sparad framgång hänvisar till dem).
- `added`: dagens datum `YYYY-MM-DD`. Frågor med samma datum slumpas inbördes.
- Ta inte bort frågor och skriv inte om gamla (dubbletter på samma frågetext ignoreras av appen).
- Håll filen giltig JSON (`node -e "JSON.parse(require('fs').readFileSync('questions.json'))"`).

Exempel (append med node + push):

```bash
cd /workspace/quiz-app   # git clone https://github.com/johans-design/quiz om mappen saknas
git pull --rebase
node append.js nya.json  # nya.json = array med {q,a,d,more}; id och added sätts automatiskt
node test.js
git add questions.json && git commit -m "Nya frågor $(date +%F)" && git push
```

`append.js` tar en JSON-fil med en array av `{q, a, d, more}`, tilldelar nästa lediga id, sätter `added` till dagens datum,
hoppar över frågor som redan finns och skriver till `questions.json`. GitHub Pages publicerar om automatiskt inom ~1 minut.

## Tester
`node test.js` (logik) och `npm i --no-save jsdom && node test-dom.js` (gränssnitt). Testerna använder dynamiska datum.
Vid ändring av appfiler: höj `?v=` i `index.html` och `CACHE` i `sw.js` så att installerade hemskärmsappar uppdateras.
