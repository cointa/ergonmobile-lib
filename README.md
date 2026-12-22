# Ergon Mobile Lib

Librerie JavaScript remote per l'applicazione mobile Ergon.

## Diagnostica Flutter

Le librerie v2.0.0 leggono il contratto host `window.__ergonDevTools` V1:
senza contratto valido debug/developer restano spenti. Gli errori operativi conservati
sono statici e sanificati. Le distribuzioni Cordova precedenti non sono modificate.

L'host fornisce l'oggetto prima degli script di ogni documento WebView. Sono richiesti
`version === 1` e i quattro campi booleani `debugAllowed`, `developerAllowed`,
`debugEnabled`, `developerEnabled`. Ogni funzione richiede il proprio consenso
(`Allowed`) e interruttore (`Enabled`) entrambi a `true`; configurazioni non valide
disabilitano entrambe le funzioni. Lo stato viene letto a ogni uso, senza fallback
ai vecchi flag.

Developer e debug sono indipendenti. Anche nell'app Release pubblicata, Flutter può
fornire `developerAllowed: true` e `developerEnabled: true` dopo autorizzazione remota
verificata nativamente, mantenendo `debugAllowed: false` e `debugEnabled: false`.
L'autorizzazione developer non accende la diagnostica e non implica una build Debug.
Non cambia la struttura o la versione del contratto V1.

`app.config.debug` è rimosso dagli artefatti ora generati: i consumatori leggono
direttamente il contratto V1. I client Flutter precedenti senza contratto devono
mantenere le normali funzionalità con debug/developer spenti; il collaudo dei
template effettivi resta necessario. Non sono introdotti strumenti developer.

Questo repository contiene gli artefatti di distribuzione. I sorgenti canonici,
la generazione e i test sono nel repository fratello `ergon-mobile`.
L'helper diagnostico è incorporato in `fn.min.js`: non occorrono script aggiuntivi
nei template. Non modificare separatamente i file generati.

### Generazione dai sorgenti canonici

Dalla radice del repository fratello `ergon-mobile`:

```text
node scripts/windows/frontend/build-remote-libraries.cjs --output ../ergonmobile-lib/v2.0.0/flutter
node scripts/windows/frontend/build-remote-libraries.cjs --check --output ../ergonmobile-lib/v2.0.0/flutter
```

Sono generati soltanto:

- `flutter/flutter-bridge.js`: copia identica di `assets/www/flutter-bridge-postmessage.js`;
- `flutter/js/config.min.js`: da `assets/www/js/config.js`;
- `flutter/js/lib/file.min.js`: da `assets/www/js/lib/file.js`;
- `flutter/js/lib/fn.min.js`: da `assets/www/js/lib/fn.js`;
- `flutter/js/lib/media.min.js`: da `assets/www/js/lib/media.js`.

I quattro `.min.js` usano la stessa minificazione conservativa Terser delle build
Release dell'app; non vengono distribuite source map private. `--check` non scrive
e rileva qualsiasi divergenza. I comandi non pubblicano nulla e non modificano le
distribuzioni `v1.x`, profili, cookie o sessioni.

Gli artefatti locali ora includono le correzioni comuni sul salvataggio dei profili,
sulla normalizzazione delle chiavi e sugli errori di lettura. Non cancellano doppioni
già presenti. Il bridge comune conserva anche il fix FastClick iOS con Onsen
caricato prima o dopo il bridge. Vedere `ergon-mobile/docs/remote-libraries.md`
per prerequisiti, test e procedura di verifica prima della pubblicazione.

### Attivazione e responsabilità Flutter/template

Il servizio di attivazione restituisce `instance`, `license`, `url`, `activation`,
`kind`. Flutter deve distinguere `kind: "profile"` da `kind: "developer"` prima di
creare, unire o salvare un profilo o navigare. Per compatibilità, `kind` assente nelle
risposte ordinarie può essere trattato come `profile`; un valore sconosciuto non
concede autorizzazioni. Le righe developer hanno `instance`, `license` e `url` vuoti:
non sono profili e non devono entrare nell'elenco o causare navigazioni.

Verifica del codice presso il servizio HTTPS autorizzato, autorizzazione nella
sessione nativa e disattivazione dalla pagina Info appartengono a Flutter. Il codice
riservato resta sul server, mai negli asset pubblicati. Il JS non ripete la verifica,
non interpreta `kind` per concedere developer e non ripristina autorizzazioni da
`shared.json`, `localStorage`, `app.config` o altri flag legacy. Nessun controllo
sull'IP locale viene usato come autorizzazione. L'host non deve accettare come prova
di autorizzazione un semplice messaggio JS, booleano o JSON arbitrario.

Flutter deve aggiornare il contratto nel documento corrente quando cambia lo stato
e reiniettarlo prima degli script di ogni nuovo documento WebView. Disattivare
developer non richiede modifiche a profili, credenziali, cookie o sessioni applicative.

In questo repository l'attivazione compare come definizione di `config.endpoint.app`;
`fn.getEntryPoint` individua un endpoint, ma non classifica le risposte di attivazione.
Le API `newProfile`, `mergeProfile`, `editProfile`, `updateProfile`, `storeProfiles`
sono generiche e **non filtrano `kind`**: il chiamante deve escludere le righe developer
prima di usarle. La scrittura dei dati condivisi esclude il vecchio flag developer;
gli altri dati applicativi rimangono preservati.
Non sono presenti template gestionali o codice Flutter: eventuali template che
leggono il vecchio developer dai dati condivisi o gestiscono l'attivazione vanno
censiti e coordinati con Flutter prima di modificarli. Gli strumenti nei template
devono consultare direttamente il contratto V1 a ogni uso, senza fallback legacy.

### Verifica precedente della compatibilità developer/debug

Questa verifica precede la rigenerazione dai sorgenti canonici descritta sopra:
non attesta l'identità fra i nuovi artefatti locali e quelli ancora pubblicati.

Il 22 dicembre 2026 i cinque asset pubblicati sono stati confrontati in sola lettura
con la revisione `eb0514c`: coincidono byte per byte. I lettori V1 di bridge, config e fn
supportano già developer acceso/debug spento. Nessun JavaScript, endpoint, query,
template, versione o distribuzione legacy è stato modificato per questo allineamento.

23 test temporanei Node superati fuori dal repository: combinazioni dei quattro booleani,
contratti assenti/non validi, aggiornamento dello stato e simulazione di nuovi
documenti, flag legacy, risposte con diversi `kind` senza effetti automatici,
compatibilità client senza contratto e smoke test delle API. Le risposte di
attivazione sono simulate: non certificano il filtraggio nel chiamante Flutter/template.
Restano da collaudare build native, navigazione WebView reale e template effettivi.

La discovery degli artefatti rigenerati usa i due host HTTPS del frontend locale.
`getProfiles` inizializza profili vuoti solo in caso di file realmente assente
(`code: 1`); gli altri errori vengono propagati senza reset. Questi cambiamenti
richiedono collaudo con i client effettivi prima della pubblicazione.

Prima di pubblicare, censire gli utilizzatori della directory condivisa e verificare
client Flutter precedenti, Firefox supportati, template e cache. Conservare una copia
degli artefatti precedenti per il ripristino; invalidare solo le cache degli asset,
senza cancellare profili, cookie o sessioni. Nessuna pubblicazione automatica.

## Struttura Repository

Questa repository contiene le librerie JavaScript necessarie per il funzionamento dell'app mobile Ergon nelle sue varie versioni. Ogni versione è organizzata in una directory separata.

## Versioni Disponibili

### v2.0.0
**Tipo**: Flutter  
**Data rilascio**: Dicembre 2025  
**Piattaforme**: Android, iOS  
**Note**: Prima versione basata su Flutter con bridge postMessage

**INCOMPATIBILE con app Cordova** - Solo per app Flutter

**Contenuto**:
- `flutter/flutter-bridge.js` - Bridge postMessage universale
  - Sostituisce `cordova.js` e `cordova_plugins.js`
  - Emula API Cordova via postMessage
  - Comunicazione JavaScript - Flutter
- `flutter/js/`
   - `config.min.js` - Configurazione app con discovery HTTPS; debug nel contratto host V1
  - `lib/file.min.js` - Gestione file JSON (Con try-catch per errori)
  - `lib/fn.min.js` - Funzioni core app (Fix race condition + API aggiornata)
  - `lib/media.min.js` - Gestione media/immagini (Identico a v1.4.5)


**Novità v2.0.0**:
- Bridge postMessage per Flutter (sostituisce infrastruttura Cordova)
- Fix race condition in `getEntryPoint()`
- Gestione errori JSON parse con try-catch
- API HTTP aggiornata: `request()` invece di `sendRequest()`
- Device ID unificato: sempre `uuid` (non più `serial` con fallback)
- Diagnostica condizionata dal contratto host V1, senza payload sensibili
- Timeout su operazioni WiFi IP

---

### v1.4.5
**Tipo**: Cordova  
**Data rilascio**: Luglio 2024  
**Piattaforme**: Android, iOS  
**Note**: Versione stabile e testata per app Cordova

**Contenuto**:
- `cordova/android/platform_www/` 
  - `cordova.js` - Core Cordova per Android
  - `cordova_plugins.js` - Registro plugin
  - `plugins/` - Plugin Cordova nativi
- `cordova/ios/platform_www/`
  - `cordova.js` - Core Cordova per iOS
  - `cordova_plugins.js` - Registro plugin
  - `plugins/` - Plugin Cordova nativi
- `cordova/js/`
  - `config.min.js` - Configurazione app (445 bytes)
  - `lib/file.min.js` - Gestione file JSON (1.6 KB)
  - `lib/fn.min.js` - Funzioni core app (4.0 KB)
  - `lib/media.min.js` - Gestione media/immagini (1.7 KB)

---

### v1.4.2
**Tipo**: Cordova  
**Data rilascio**: n.d.  
**Piattaforme**: Android, iOS  
**Note**: Miglioramenti stabilità

**Contenuto**:
- `cordova/android/` - File Cordova per Android
- `cordova/ios/` - File Cordova per iOS
- `cordova/js/` - Librerie custom (config, file, fn, media)

---

### v1.3.2
**Tipo**: Cordova  
**Data rilascio**: n.d.  
**Piattaforme**: Android, iOS  
**Note**: Aggiornamenti minori e bugfix

**Contenuto**:
- `cordova/android/` - File Cordova per Android
- `cordova/ios/` - File Cordova per iOS
- `cordova/js/` - Librerie custom (config, file, fn, media)

---

### v1.2
**Tipo**: Cordova  
**Data rilascio**: n.d.  
**Piattaforme**: Android, iOS  
**Note**: Versione iniziale

**Contenuto**:
- `cordova/android/` - File Cordova per Android
- `cordova/ios/` - File Cordova per iOS
- `cordova/js/` - Librerie custom (config, file, fn, media)

---

## Differenze Principali tra Cordova e Flutter

| Caratteristica | Cordova (v1.x) | Flutter (v2.0.0) |
|----------------|----------------|------------------|
| **Architettura** | Cordova Native | Flutter + Bridge postMessage |
| **File Core** | cordova.js + cordova_plugins.js | flutter-bridge.js |
| **Plugin** | Nativi per piattaforma | Emulati via bridge |
| **Device ID** | `serial` con fallback a `uuid` | Sempre `uuid` |
| **HTTP API** | `sendRequest()` | `request()` |
| **Gestione Errori** | Base | Migliorata (try-catch) |
| **Debug** | Legacy | Contratto host V1, fail-closed |

---

## Compatibilità

### Versioni Supportate

- **v1.2** - Cordova (legacy)
- **v1.3.2** - Cordova (legacy)
- **v1.4.2** - Cordova (legacy)
- **v1.4.5** - Cordova (stabile)
- **v2.0.0** - Flutter (attiva)

### Retrocompatibilità

- Le versioni Cordova (v1.x) sono **compatibili tra loro**
- La versione Flutter (v2.x) è **incompatibile** con Cordova
- L'applicazione JSF gestisce automaticamente il routing

---

**Repository**: Ergon Mobile Lib  
**Maintainer**: Smeup BSA s.r.l. (sede di Monopoli)  
**Ultimo aggiornamento**: Dicembre 2025
