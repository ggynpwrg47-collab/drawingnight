// Drei Schwierigkeitsstufen: 1 = leicht, 2 = mittel, 3 = schwer.
// Neue Wörter einfach mit Komma getrennt ergänzen. Kein Wort doppelt eintragen (npm test prüft das).
const list = (s) => s.split(',').map((w) => w.trim()).filter(Boolean);

export const WORDS = {
  1: list(`
    Haus, Baum, Sonne, Mond, Stern, Auto, Fahrrad, Schiff, Flugzeug, Rakete, Hund, Katze, Maus, Fisch, Vogel,
    Elefant, Giraffe, Schlange, Schildkröte, Schmetterling, Spinne, Schnecke, Biene, Pinguin, Krokodil, Hase, Igel,
    Apfel, Banane, Kirsche, Erdbeere, Ananas, Karotte, Pilz, Pizza, Eis, Torte, Brezel, Hamburger, Spiegelei, Käse,
    Tasse, Flasche, Gabel, Messer, Löffel, Tisch, Stuhl, Bett, Lampe, Tür, Fenster, Schlüssel, Uhr, Brille, Hut,
    Schuh, Socke, Hose, Krone, Regenschirm, Rucksack, Buch, Bleistift, Schere, Hammer, Säge, Leiter, Kerze, Ball,
    Luftballon, Geschenk, Herz, Auge, Nase, Hand, Fuß, Ohr, Zahn, Blume, Kaktus, Palme, Blatt, Wolke, Regenbogen,
    Blitz, Schneemann, Berg, Insel, Brücke, Zaun, Zelt, Anker, Gitarre, Trommel, Trompete, Roboter, Gespenst, Drache,
    Kürbis, Fernseher, Computer, Handy, Würfel, Ampel, Bus, Traktor, Eimer, Besen, Glocke, Feuer, Knochen, Feder,
    Schmetterlingsnetz, Weihnachtsbaum, Osterei, Sandburg, Schaukel, Rutsche, Badewanne, Toilette, Zahnbürste, Kamm
  `),
  2: list(`
    Feuerwehr, Leuchtturm, Windmühle, Heißluftballon, U-Boot, Hubschrauber, Achterbahn, Riesenrad, Karussell, Seilbahn,
    Zebrastreifen, Baustelle, Tankstelle, Bahnhof, Flughafen, Krankenhaus, Schule, Friedhof, Zirkus, Schwimmbad,
    Pirat, Ritter, Hexe, Zauberer, Meerjungfrau, Vampir, Astronaut, Clown, Koch, Zahnarzt, Gärtner, Polizist, Taucher,
    Einhorn, Dinosaurier, Känguru, Tintenfisch, Seepferdchen, Flamingo, Papagei, Fledermaus, Maulwurf, Eichhörnchen,
    Kamel, Nashorn, Qualle, Chamäleon, Faultier, Waschbär, Spaghetti, Sushi, Döner, Currywurst, Popcorn, Zuckerwatte,
    Pfannkuchen, Fondue, Lebkuchenhaus, Toaster, Mikrowelle, Waschmaschine, Staubsauger, Bügeleisen, Kühlschrank,
    Wecker, Taschenlampe, Fernglas, Kompass, Schatzkarte, Sanduhr, Lupe, Mikroskop, Teleskop, Kopfhörer, Mikrofon,
    Klavier, Geige, Dudelsack, Schlagzeug, Schlitten, Schlittschuhe, Skateboard, Surfbrett, Angel, Boxhandschuh,
    Golfschläger, Pokal, Schach, Puzzle, Trampolin, Seifenblasen, Vogelscheuche, Vogelhaus, Spinnennetz, Bienenstock,
    Vulkan, Wasserfall, Wüste, Tornado, Lagerfeuer, Hängematte, Liegestuhl, Sonnenbrand, Hochzeit, Geburtstag,
    Silvester, Adventskranz, Krawatte, Bikini, Lederhose, Dirndl, Schnurrbart, Perücke, Tattoo, Gipsbein, Rollstuhl,
    Kinderwagen, Briefkasten, Mülltonne, Einkaufswagen, Aufzug, Rolltreppe, Schornstein, Burg, Pyramide, Eiffelturm
  `),
  3: list(`
    Schlafwandler, Schwerkraft, Zeitreise, Klimawandel, Heimweh, Schadenfreude, Fernweh, Eifersucht, Langeweile,
    Stromausfall, Verspätung, Stau, Überraschung, Albtraum, Muskelkater, Schluckauf, Höhenangst, Gänsehaut, Ohrwurm,
    Eselsbrücke, Glückspilz, Angsthase, Pechvogel, Naschkatze, Morgenmuffel, Frechdachs, Bücherwurm, Wasserratte,
    Partylöwe, Kater nach der Party, Rabeneltern, Zimmerpflanze, Nachbarschaft, Freundschaft, Demokratie, Freiheit,
    Gerechtigkeit, Steuererklärung, Bewerbungsgespräch, Homeoffice, Kündigung, Mittagspause, Überstunden, Inflation,
    Lottogewinn, Bankraub, Fingerabdruck, Zeuge, Detektiv, Geheimagent, Doppelgänger, Erfinder, Hypnose, Wahrsagerin,
    Dornröschen, Rotkäppchen, Frosch im Hals, Tomaten auf den Augen, Schmetterlinge im Bauch, Elefant im Porzellanladen,
    Nadel im Heuhaufen, Den Faden verlieren, Auf Wolke sieben, Ins Fettnäpfchen treten, Kalte Füße bekommen,
    Die Katze im Sack kaufen, Zwei linke Hände, Hals über Kopf, Flitterwochen, Blind Date, Liebeskummer, Heiratsantrag,
    Schwiegermutter, Klassentreffen, Kindheit, Pubertät, Rentner, Generationen, Frühjahrsputz, Umzug, Flohmarkt,
    Mitternacht, Sonnenfinsternis, Sommerzeit, Milchstraße, Schwarzes Loch, Urknall, Evolution, Photosynthese,
    Treibhauseffekt, Kreislauf, Echo, Schatten, Spiegelbild, Unsichtbar, Kurzschluss, Passwort, Virus, Datenklau,
    Suchmaschine, Selfie, Funkloch, Influencer, Podcast, Horrorfilm, Zeitlupe, Stummfilm, Werbung, Applaus, Lampenfieber,
    Warteschlange, Schnäppchen, Diät, Vegetarier, Reste vom Vortag, Erkältung, Betriebsausflug, Handtuchkrieg am Pool,
    Notausgang, Einbahnstraße, Rettungsgasse, Tempolimit, Elfmeter, Schiedsrichter, Fehlstart, Weltrekord, Marathon
  `),
};
