# Drawing Night 🎨

Montagsmaler für den Fernseher: **Gemalt wird auf dem Handy, geraten wird am TV.**
Läuft wie Quiznight komplett im Browser, ohne eigenen Server und ohne App-Installation.

## Spielen

1. Auf dem **Fernseher** (Smart-TV-Browser, Fire TV oder Laptop per HDMI) `…/drawingnight/tv.html` öffnen.
2. Mit den **Handys** den QR-Code scannen oder `…/play.html` öffnen und den Raum-Code eingeben.
3. Wer zuerst beitritt, ist die **Spielleitung**: Modus, Malzeit und Rundenzahl wählen, starten.

Der Ton am Fernseher geht von selbst an. Manche Browser verlangen dafür einmal einen Klick, dann erscheint unten der
Knopf **„Ton einschalten“**. Kann der TV-Browser
keine Namen vorlesen, übernimmt das Handy der Person, die gebuzzert hat.

Alle Geräte am besten im selben WLAN. Der TV-Tab muss offen bleiben, denn dort läuft das Spiel.

## Ablauf einer Runde

1. Wer malt, sucht sich am Handy eines von drei Wörtern aus (1, 2 oder 3 Punkte).
2. Die Zeichnung erscheint live auf dem Fernseher.
3. Wer es weiß, **buzzert**. Malen und Uhr stoppen, der TV zeigt groß, wer dran ist. Dazu
   ertönt der Buzzer, und der Name wird vorgelesen. Dann zählt der TV groß **5, 4, 3, 2, 1, Zeit um!** Die Antwort
   wird **laut gesagt**.
4. Gewertet wird per Tipp, das Urteil steht danach groß auf dem TV und kurz auf den Handys:
   - **Richtig** (mit kurzer Rückfrage)**:** Punkte, das Wort erscheint auf dem TV.
   - **Fast richtig:** Der TV zeigt es als Hinweis für alle. Keine Punkte, aber auch keine Sperre.
   - **Falsch:** es geht weiter, Person oder Team ist 8 Sekunden gesperrt.
5. Buzzern mehrere innerhalb von 3 Sekunden, raten sie **nacheinander**. Erst wenn alle daneben lagen, wird
   weitergemalt. Danach ist der Buzzer für alle 3 Sekunden aus. (Abschaltbar: „Nur wer zuerst drückt“.)

**Im Duell** hält nur das Team an, das gebuzzert hat. Die anderen malen weiter, und die Uhr läuft. Wer vor Ablauf
gebuzzert hat, darf noch zu Ende raten.

**Pause:** Alle können am Handy oben rechts anhalten und weiterspielen.

## Modi

Eine Kurzanleitung zum gewählten Modus steht vor dem Start auf dem Fernseher und auf den Handys.

| Modus | Wer malt | Wer rät | Wer wertet | Punkte |
|---|---|---|---|---|
| Alle gegen alle (ab 2) | eine Person | alle anderen | wer malt | Wortpunkte für beide |
| Teams (ab 4) | eine Person, Teams abwechselnd | alle Teams | wer malt | Wortpunkte, +1 fürs eigene Team |
| Duell (ab 4) | je Team eine Person gleichzeitig | jedes Team sein eigenes Bild | wer im eigenen Team malt | Wortpunkte fürs schnellste Team |

Es gibt 2 bis 4 Teams, selbst gewählt oder ausgelost. Im Duell bekommt jedes Team ein anderes Wort derselben
Schwierigkeit. Der Fernseher merkt sich benutzte Wörter auch über den Abend hinaus; sie kommen erst wieder,
wenn eine Stufe aufgebraucht ist.

## Eigene Wörter

Alle Wörter stehen in [`js/words.js`](js/words.js), sortiert nach Schwierigkeit. Einfach mit Komma ergänzen.

## Technik

- Reines HTML/CSS/JavaScript ohne Build-Schritt, gedacht für GitHub Pages
- `js/game.js` Spielregeln (laufen im TV-Browser) · `js/tv.js` Fernseher · `js/play.js` Handy · `js/net.js` Verbindung
- Verbindung aus Quiznight übernommen: direkt per WebRTC ([PeerJS](https://peerjs.com)), sonst automatisch über
  öffentliche MQTT-Relays (HiveMQ, EMQX). Über das Relay laufen Namen, Wörter und Striche unverschlüsselt.
- Bibliotheken in `vendor/`, Schrift Grandstander (OFL) in `fonts/`

```bash
npm start   # http://localhost:8000/tv.html?local, Handys als weitere Tabs desselben Browsers
npm test    # Spielregeln prüfen
```
