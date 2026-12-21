# Scopa Club — versione Render

Gioco multiplayer per browser, con backend Node.js indipendente da Hatchable e frontend compilato (public/game.js). Include carte napoletane, account, amici, chat, stanze, classifiche, partite classiche e ranked, tornei e modalità spettatore. Il server valida le mosse e il timer da 10 secondi. Il client aggiorna la stanza circa ogni secondo e la lista amici ogni 2,4 secondi, senza servizi Hatchable.

## Pubblicazione su Render
1. Estrai questo ZIP. Crea un repository GitHub (es. scopaclub) e carica **il contenuto** della cartella estratta, inclusi package.json, render.yaml, server.js, public, api, lib, migrations e migrations-sqlite.
2. Crea un database PostgreSQL dedicato (anche esterno a Render, ad esempio un servizio con piano gratuito se disponibile). Copia il suo URL di connessione. Non pubblicare mai questo URL su GitHub.
3. Su https://dashboard.render.com/ scegli New → Web Service e collega il repository. Usa il nome scopaclub (se disponibile), runtime Node, piano Free, regione vicina al database e ai giocatori. Non selezionare Static Site.
4. Build Command: npm install
5. Start Command: npm start
6. Environment Variables: DATABASE_URL = URL di connessione PostgreSQL; NODE_VERSION = 22.16.0.
7. Deploy. Il server crea automaticamente lo schema del database nuovo. Il nome del dominio assegnato dipende dalla disponibilità su Render. In alternativa usa New → Blueprint e seleziona il repository con render.yaml; inserisci DATABASE_URL quando richiesta.

Il database deve essere dedicato a Scopa Club e inizialmente vuoto. Gli account/classifiche di altri hosting non vengono importati automaticamente. I riavvii e aggiornamenti non cancellano i dati se DATABASE_URL punta sempre allo stesso database. Conserva backup periodici.

## Avvio in locale
Installa Node.js 22.13+ (preferibilmente 22.16+), poi esegui:
```sh
npm install
npm start
```
Apri http://localhost:3000. In mancanza di DATABASE_URL, il server locale usa SQLite in data/scopaclub.sqlite. Per avviare con PostgreSQL configura DATABASE_URL nell'ambiente prima di npm start. Non usare SQLite sul piano gratuito Render per conservare i dati: il filesystem è effimero. Il server su Render richiede DATABASE_URL salvo scelta esplicita di SQLITE_PATH.

## Limiti del piano gratuito
Render può sospendere il web service inattivo; la prima apertura può essere lenta. Il PostgreSQL gratuito integrato in Render scade dopo 30 giorni secondo i documenti ufficiali: https://render.com/docs/free. Usa un database persistente adatto alla durata desiderata. Nessun servizio gratuito garantisce conservazione per sempre o assenza di lag.

## Test
```sh
npm test
```
Test automatico in memoria: registrazione, avvio stanza, carte nascoste allo spettatore, giocata, timer scaduto, consenso per nuova partita, resa e chiusura. Test API e avvio HTTP con SQLite eseguiti. La configurazione PostgreSQL su Render richiede una verifica dopo il deploy; la partita non è stata provata in un browser reale in questa versione.

## Struttura
- public/: frontend e risorse; game.js è il bundle JavaScript eseguibile nel browser, game.css il foglio di stile.
- api/game.js: API e logica multiplayer.
- lib/: motore Scopa, progressione, adattatori database.
- migrations/: schema PostgreSQL.
- migrations-sqlite/: schema locale.
- server.js: server HTTP e API avatar.
- render.yaml: configurazione facoltativa Render Blueprint.
