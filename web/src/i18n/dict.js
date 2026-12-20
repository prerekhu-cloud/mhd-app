/* Ručně přeložené nejviditelnější texty rozhraní. Řádek: čeština|English|Deutsch|slovenčina|polski|українська.
   {0}, {1} = vložené hodnoty (čísla, časy, názvy). Ostatní texty a jazyky dopřekládá worker (Cloudflare AI). */
const COLS = ['en', 'de', 'sk', 'pl', 'uk'];
const ROWS = `
Oblíbené|Favourites|Favoriten|Obľúbené|Ulubione|Обране
Jízda|Journey|Reise|Cesta|Podróż|Подорож
Odkud:|From:|Von:|Odkiaľ:|Skąd:|Звідки:
změnit|change|ändern|zmeniť|zmień|змінити
Odkud|From|Von|Odkiaľ|Skąd|Звідки
Kam|To|Nach|Kam|Dokąd|Куди
Odjezdy|Departures|Abfahrten|Odchody|Odjazdy|Відправлення
Spojení|Connections|Verbindungen|Spojenia|Połączenia|Маршрути
Mapa|Map|Karte|Mapa|Mapa|Мапа
Pan Linka|Mr Linka|Herr Linka|Pán Linka|Pan Linka|Пан Лінка
Nastavení|Settings|Einstellungen|Nastavenia|Ustawienia|Налаштування
Hledat|Search|Suchen|Hľadať|Szukaj|Шукати
Hledat spojení|Find connections|Verbindung suchen|Hľadať spojenie|Szukaj połączenia|Знайти маршрут
Najít spojení|Find connection|Verbindung finden|Nájsť spojenie|Znajdź połączenie|Знайти маршрут
Kam jedete?|Where are you going?|Wohin fahren Sie?|Kam idete?|Dokąd jedziesz?|Куди їдете?
Kam? Obec, zastávka, adresa|Where to? Town, stop, address|Wohin? Ort, Haltestelle, Adresse|Kam? Obec, zastávka, adresa|Dokąd? Miejscowość, przystanek, adres|Куди? Місто, зупинка, адреса
Kam – obec, zastávka nebo adresa|To – town, stop or address|Nach – Ort, Haltestelle oder Adresse|Kam – obec, zastávka alebo adresa|Dokąd – miejscowość, przystanek lub adres|Куди – місто, зупинка або адреса
Odkud – obec, zastávka nebo adresa|From – town, stop or address|Von – Ort, Haltestelle oder Adresse|Odkiaľ – obec, zastávka alebo adresa|Skąd – miejscowość, przystanek lub adres|Звідки – місто, зупинка або адреса
Odkud – zastávka nebo adresa|From – stop or address|Von – Haltestelle oder Adresse|Odkiaľ – zastávka alebo adresa|Skąd – przystanek lub adres|Звідки – зупинка або адреса
Zastávka, adresa nebo místo|Stop, address or place|Haltestelle, Adresse oder Ort|Zastávka, adresa alebo miesto|Przystanek, adres lub miejsce|Зупинка, адреса або місце
Adresa nebo zastávka|Address or stop|Adresse oder Haltestelle|Adresa alebo zastávka|Adres lub przystanek|Адреса або зупинка
Moje poloha|My location|Mein Standort|Moja poloha|Moja lokalizacja|Моє місцезнаходження
moje poloha|my location|mein Standort|moja poloha|moja lokalizacja|моє місцезнаходження
Domů|Home|Nach Hause|Domov|Dom|Додому
Práce|Work|Arbeit|Práca|Praca|Робота
Do práce|To work|Zur Arbeit|Do práce|Do pracy|На роботу
Zpět|Back|Zurück|Späť|Wstecz|Назад
Zavřít|Close|Schließen|Zavrieť|Zamknij|Закрити
Zrušit|Cancel|Abbrechen|Zrušiť|Anuluj|Скасувати
Nahlásit|Report|Melden|Nahlásiť|Zgłoś|Поскаржитися
Ochrana soukromí|Privacy policy|Datenschutz|Ochrana súkromia|Prywatność|Конфіденційність
mhdGO není oficiální aplikací žádného dopravce.|mhdGO is not an official app of any transport operator.|mhdGO ist keine offizielle App eines Verkehrsunternehmens.|mhdGO nie je oficiálnou aplikáciou žiadneho dopravcu.|mhdGO nie jest oficjalną aplikacją żadnego przewoźnika.|mhdGO не є офіційним застосунком жодного перевізника.
Nahlásit odpověď|Report answer|Antwort melden|Nahlásiť odpoveď|Zgłoś odpowiedź|Поскаржитися на відповідь
Proč ji nahlašujete?|Why are you reporting it?|Warum melden Sie sie?|Prečo ju nahlasujete?|Dlaczego ją zgłaszasz?|Чому ви скаржитеся?
Nevhodná|Inappropriate|Unangemessen|Nevhodná|Nieodpowiednia|Неприйнятна
Chybná|Wrong|Falsch|Chybná|Błędna|Помилкова
Jiný důvod|Other reason|Anderer Grund|Iný dôvod|Inny powód|Інша причина
Odesílám…|Sending…|Wird gesendet…|Odosielam…|Wysyłanie…|Надсилаю…
Nahlášeno, díky. Odpověď prověříme.|Reported, thank you. We will review the answer.|Gemeldet, danke. Wir prüfen die Antwort.|Nahlásené, ďakujeme. Odpoveď preveríme.|Zgłoszono, dziękujemy. Sprawdzimy odpowiedź.|Скаргу надіслано, дякуємо. Ми перевіримо відповідь.
Nepodařilo se odeslat – zkusit znovu|Could not send – try again|Senden fehlgeschlagen – erneut versuchen|Nepodarilo sa odoslať – skúsiť znova|Nie udało się wysłać – spróbuj ponownie|Не вдалося надіслати – спробувати ще раз
Uložit|Save|Speichern|Uložiť|Zapisz|Зберегти
Smazat|Delete|Löschen|Vymazať|Usuń|Видалити
Vymazat|Clear|Leeren|Vymazať|Wyczyść|Очистити
Sdílet|Share|Teilen|Zdieľať|Udostępnij|Поділитися
Hotovo|Done|Fertig|Hotovo|Gotowe|Готово
Pokračovat|Continue|Weiter|Pokračovať|Dalej|Продовжити
Rozumím|Got it|Verstanden|Rozumiem|Rozumiem|Зрозуміло
Zkusit znovu|Try again|Erneut versuchen|Skúsiť znova|Spróbuj ponownie|Спробувати ще раз
Odebrat|Remove|Entfernen|Odstrániť|Usuń|Прибрати
Více|More|Mehr|Viac|Więcej|Більше
Vše|All|Alle|Všetko|Wszystko|Усе
Detail|Details|Details|Detail|Szczegóły|Деталі
Prohodit|Swap|Tauschen|Prehodiť|Zamień|Поміняти
Navigovat|Navigate|Navigieren|Navigovať|Nawiguj|Навігація
Načítám jízdní řády…|Loading timetables…|Fahrpläne werden geladen…|Načítavam cestovné poriadky…|Wczytuję rozkłady jazdy…|Завантажую розклади…
Načítám jízdní řády celé ČR…|Loading timetables for all of Czechia…|Fahrpläne für ganz Tschechien werden geladen…|Načítavam cestovné poriadky celej ČR…|Wczytuję rozkłady jazdy całych Czech…|Завантажую розклади всієї Чехії…
Načítám odjezdy…|Loading departures…|Abfahrten werden geladen…|Načítavam odchody…|Wczytuję odjazdy…|Завантажую відправлення…
Načítám počasí…|Loading weather…|Wetter wird geladen…|Načítavam počasie…|Wczytuję pogodę…|Завантажую погоду…
Hledám…|Searching…|Suche…|Hľadám…|Szukam…|Шукаю…
Hledám nejbližší spojení…|Finding the nearest connection…|Suche die nächste Verbindung…|Hľadám najbližšie spojenie…|Szukam najbliższego połączenia…|Шукаю найближчий маршрут…
Hledám zastávky v okolí…|Finding nearby stops…|Suche Haltestellen in der Nähe…|Hľadám zastávky v okolí…|Szukam przystanków w pobliżu…|Шукаю зупинки поблизу…
Jízdní řády se nepodařilo načíst|Timetables could not be loaded|Fahrpläne konnten nicht geladen werden|Cestovné poriadky sa nepodarilo načítať|Nie udało się wczytać rozkładów jazdy|Не вдалося завантажити розклади
Dobré ráno|Good morning|Guten Morgen|Dobré ráno|Dzień dobry|Доброго ранку
Dobrý den|Hello|Guten Tag|Dobrý deň|Dzień dobry|Добрий день
Dobrý večer|Good evening|Guten Abend|Dobrý večer|Dobry wieczór|Добрий вечір
Dobrou noc|Good night|Gute Nacht|Dobrú noc|Dobranoc|На добраніч
Dobrý den, jsem pan Linka!|Hello, I'm Mr Linka!|Guten Tag, ich bin Herr Linka!|Dobrý deň, som pán Linka!|Dzień dobry, jestem Pan Linka!|Добрий день, я пан Лінка!
Zeptejte se pana Linky…|Ask Mr Linka…|Fragen Sie Herrn Linka…|Opýtajte sa pána Linku…|Zapytaj Pana Linkę…|Запитайте пана Лінку…
Zeptat se pana Linky|Ask Mr Linka|Herrn Linka fragen|Opýtať sa pána Linku|Zapytaj Pana Linkę|Запитати пана Лінку
Nová konverzace|New conversation|Neues Gespräch|Nová konverzácia|Nowa rozmowa|Нова розмова
Historie konverzací|Conversation history|Gesprächsverlauf|História konverzácií|Historia rozmów|Історія розмов
Přečíst nahlas|Read aloud|Vorlesen|Prečítať nahlas|Przeczytaj na głos|Прочитати вголос
Zastavit čtení|Stop reading|Vorlesen stoppen|Zastaviť čítanie|Zatrzymaj czytanie|Зупинити читання
Poslouchám…|Listening…|Ich höre zu…|Počúvam…|Słucham…|Слухаю…
Zeptat se hlasem|Ask by voice|Per Sprache fragen|Opýtať sa hlasom|Zapytaj głosem|Запитати голосом
Odeslat|Send|Senden|Odoslať|Wyślij|Надіслати
Všechna spojení|All connections|Alle Verbindungen|Všetky spojenia|Wszystkie połączenia|Усі маршрути
Bez přestupu|Direct|Ohne Umstieg|Bez prestupu|Bez przesiadek|Без пересадок
Málo chůze|Less walking|Wenig Fußweg|Málo chôdze|Mniej chodzenia|Менше пішки
Dřívější spoje|Earlier|Frühere Verbindungen|Skoršie spoje|Wcześniejsze|Раніші рейси
Další spoje|Later|Spätere Verbindungen|Ďalšie spoje|Późniejsze|Пізніші рейси
Jiný čas|Other time|Andere Zeit|Iný čas|Inny czas|Інший час
Čas odjezdu|Departure time|Abfahrtszeit|Čas odchodu|Godzina odjazdu|Час відправлення
Nyní|Now|Jetzt|Teraz|Teraz|Зараз
Teď|Now|Jetzt|Teraz|Teraz|Зараз
teď|now|jetzt|teraz|teraz|зараз
Dnes|Today|Heute|Dnes|Dziś|Сьогодні
Zítra|Tomorrow|Morgen|Zajtra|Jutro|Завтра
dnes {0}|today {0}|heute {0}|dnes {0}|dziś {0}|сьогодні {0}
zítra {0}|tomorrow {0}|morgen {0}|zajtra {0}|jutro {0}|завтра {0}
včera {0}|yesterday {0}|gestern {0}|včera {0}|wczoraj {0}|вчора {0}
zítra|tomorrow|morgen|zajtra|jutro|завтра
včera|yesterday|gestern|včera|wczoraj|вчора
Odjezd|Departure|Abfahrt|Odchod|Odjazd|Відправлення
Odjezd teď|Leaving now|Abfahrt jetzt|Odchod teraz|Odjazd teraz|Відправлення зараз
odjezd teď|leaving now|Abfahrt jetzt|odchod teraz|odjazd teraz|відправлення зараз
odjezd hned|leaving now|fährt gleich ab|odchod hneď|odjazd zaraz|відправлення зараз
odjezd {0}|departs {0}|Abfahrt {0}|odchod {0}|odjazd {0}|відправлення {0}
příjezd|arrival|Ankunft|príchod|przyjazd|прибуття
· příjezd|· arrival|· Ankunft|· príchod|· przyjazd|· прибуття
příjezd do cíle|arrival at destination|Ankunft am Ziel|príchod do cieľa|przyjazd do celu|прибуття до мети
za {0} min|in {0} min|in {0} Min.|o {0} min|za {0} min|через {0} хв
{0} min|{0} min|{0} Min.|{0} min|{0} min|{0} хв
{0} min pěšky|{0} min walk|{0} Min. zu Fuß|{0} min pešo|{0} min pieszo|{0} хв пішки
{0} min na zastávku|{0} min to the stop|{0} Min. zur Haltestelle|{0} min na zastávku|{0} min do przystanku|{0} хв до зупинки
{0} min do cíle|{0} min to destination|{0} Min. zum Ziel|{0} min do cieľa|{0} min do celu|{0} хв до мети
{0} min čekání na přestup|{0} min wait for transfer|{0} Min. Umsteigezeit|{0} min čakanie na prestup|{0} min oczekiwania na przesiadkę|{0} хв очікування пересадки
{0}× přestup|{0}× transfer|{0}× Umstieg|{0}× prestup|{0}× przesiadka|{0}× пересадка
min pěšky|min walk|Min. zu Fuß|min pešo|min pieszo|хв пішки
min na zastávku|min to the stop|Min. zur Haltestelle|min na zastávku|min do przystanku|хв до зупинки
min na přestup|min to transfer|Min. zum Umsteigen|min na prestup|min na przesiadkę|хв на пересадку
min do cíle|min to destination|Min. zum Ziel|min do cieľa|min do celu|хв до мети
min čekání|min wait|Min. Wartezeit|min čakania|min czekania|хв очікування
Přestup|Transfer|Umstieg|Prestup|Przesiadka|Пересадка
přestup|transfer|Umstieg|prestup|przesiadka|пересадка
přestup ihned|immediate transfer|sofort umsteigen|prestup ihneď|przesiadka od razu|пересадка одразу
Přestup pěšky|Transfer on foot|Umstieg zu Fuß|Prestup pešo|Przesiadka pieszo|Пересадка пішки
Přestup nenavazuje|Missed transfer|Anschluss nicht erreichbar|Prestup nenadväzuje|Przesiadka nie zdąży|Пересадка не стикується
Pěšky|On foot|Zu Fuß|Pešo|Pieszo|Пішки
Jen pěšky|Walk only|Nur zu Fuß|Len pešo|Tylko pieszo|Лише пішки
Trasa pěšky|Walking route|Fußweg|Trasa pešo|Trasa piesza|Пішохідний маршрут
nástup|boarding|Einstieg|nástup|wsiadanie|посадка
výstup|alighting|Ausstieg|výstup|wysiadanie|висадка
Výstup|Get off|Ausstieg|Výstup|Wysiadanie|Висадка
Cíl|Destination|Ziel|Cieľ|Cel|Мета
cíl|destination|Ziel|cieľ|cel|мета
na znamení|request stop|Bedarfshalt|na znamenie|na żądanie|на вимогу
včas|on time|pünktlich|načas|punktualnie|вчасно
· včas|· on time|· pünktlich|· načas|· punktualnie|· вчасно
zpoždění|delay|Verspätung|meškanie|opóźnienie|затримка
zpoždění {0} min|{0} min late|{0} Min. Verspätung|meškanie {0} min|opóźnienie {0} min|затримка {0} хв
· zpoždění {0} min|· {0} min late|· {0} Min. Verspätung|· meškanie {0} min|· opóźnienie {0} min|· затримка {0} хв
plán|scheduled|Plan|plán|plan|за розкладом
živě|live|live|naživo|na żywo|наживо
Živě|Live|Live|Naživo|Na żywo|Наживо
zrušeno|cancelled|ausgefallen|zrušené|odwołany|скасовано
Výluka|Disruption|Störung|Výluka|Utrudnienie|Обмеження руху
výluka|disruption|Störung|výluka|utrudnienie|обмеження руху
Mimořádnost|Incident|Störungsmeldung|Mimoriadnosť|Zdarzenie|Надзвичайна подія
Výluky a mimořádnosti|Disruptions and incidents|Störungen und Sperrungen|Výluky a mimoriadnosti|Utrudnienia i zdarzenia|Обмеження та надзвичайні події
směr|direction|Richtung|smer|kierunek|напрямок
Linka|Line|Linie|Linka|Linia|Лінія
Linky|Lines|Linien|Linky|Linie|Лінії
Linka {0}|Line {0}|Linie {0}|Linka {0}|Linia {0}|Лінія {0}
Odjezdy linky {0}|Line {0} departures|Abfahrten der Linie {0}|Odchody linky {0}|Odjazdy linii {0}|Відправлення лінії {0}
Zastávky|Stops|Haltestellen|Zastávky|Przystanki|Зупинки
Zastávky v okolí|Nearby stops|Haltestellen in der Nähe|Zastávky v okolí|Przystanki w pobliżu|Зупинки поблизу
Odjezdy z okolí|Departures nearby|Abfahrten in der Nähe|Odchody z okolia|Odjazdy w pobliżu|Відправлення поблизу
Odjezdy ze zastávky|Departures from stop|Abfahrten ab Haltestelle|Odchody zo zastávky|Odjazdy z przystanku|Відправлення із зупинки
Nejbližší zastávka|Nearest stop|Nächste Haltestelle|Najbližšia zastávka|Najbliższy przystanek|Найближча зупинка
Další zastávka|Next stop|Nächster Halt|Ďalšia zastávka|Następny przystanek|Наступна зупинка
Příští zastávka|Next stop|Nächster Halt|Nasledujúca zastávka|Następny przystanek|Наступна зупинка
Konečná zastávka|Terminus|Endhaltestelle|Konečná zastávka|Przystanek końcowy|Кінцева зупинка
Celý spoj|Whole trip|Ganze Fahrt|Celý spoj|Cały kurs|Увесь рейс
celý spoj|whole trip|ganze Fahrt|celý spoj|cały kurs|увесь рейс
Na mapě|On map|Auf der Karte|Na mape|Na mapie|На мапі
Trasa na mapě|Route on map|Route auf der Karte|Trasa na mape|Trasa na mapie|Маршрут на мапі
Ukázat trasu na mapě|Show route on map|Route auf der Karte zeigen|Ukázať trasu na mape|Pokaż trasę na mapie|Показати маршрут на мапі
Ukázat odjezdy|Show departures|Abfahrten zeigen|Ukázať odchody|Pokaż odjazdy|Показати відправлення
Spojení odsud|Connections from here|Verbindungen von hier|Spojenia odtiaľto|Połączenia stąd|Маршрути звідси
Spojení sem|Connections to here|Verbindungen hierher|Spojenia sem|Połączenia tutaj|Маршрути сюди
Odsud|From here|Von hier|Odtiaľto|Stąd|Звідси
Sem|To here|Hierher|Sem|Tutaj|Сюди
V okolí|Nearby|In der Nähe|V okolí|W pobliżu|Поблизу
Vozidla|Vehicles|Fahrzeuge|Vozidlá|Pojazdy|Транспорт
Sledovat vozidlo|Follow vehicle|Fahrzeug folgen|Sledovať vozidlo|Śledź pojazd|Стежити за транспортом
Jízda 3D|3D ride|3D-Fahrt|Jazda 3D|Przejazd 3D|Поїздка 3D
Ukončit jízdu|End ride|Fahrt beenden|Ukončiť jazdu|Zakończ przejazd|Завершити поїздку
3D mapa|3D map|3D-Karte|3D mapa|Mapa 3D|3D-мапа
Zpět na 2D mapu|Back to 2D map|Zurück zur 2D-Karte|Späť na 2D mapu|Wróć do mapy 2D|Назад до 2D-мапи
Zpět do hledání|Back to search|Zurück zur Suche|Späť do hľadania|Wróć do wyszukiwania|Назад до пошуку
Zpět na spojení|Back to connection|Zurück zur Verbindung|Späť na spojenie|Wróć do połączenia|Назад до маршруту
Zpět na odjezdy|Back to departures|Zurück zu den Abfahrten|Späť na odchody|Wróć do odjazdów|Назад до відправлень
Tramvaje|Trams|Straßenbahnen|Električky|Tramwaje|Трамваї
Trolejbusy|Trolleybuses|Obusse|Trolejbusy|Trolejbusy|Тролейбуси
Vlaky|Trains|Züge|Vlaky|Pociągi|Поїзди
Metro|Metro|U-Bahn|Metro|Metro|Метро
Lanovka|Cable car|Seilbahn|Lanovka|Kolejka linowa|Канатна дорога
Přívozy|Ferries|Fähren|Prievozy|Promy|Пороми
Regionální autobusy|Regional buses|Regionalbusse|Regionálne autobusy|Autobusy regionalne|Регіональні автобуси
Meziregionální a dálkové|Interregional and long-distance|Überregional und Fernverkehr|Medziregionálne a diaľkové|Międzyregionalne i dalekobieżne|Міжрегіональні та далекі
tramvaj|tram|Straßenbahn|električka|tramwaj|трамвай
trolejbus|trolleybus|Obus|trolejbus|trolejbus|тролейбус
autobus MHD|city bus|Stadtbus|autobus MHD|autobus miejski|міський автобус
autobus|bus|Bus|autobus|autobus|автобус
dálkový autobus|long-distance bus|Fernbus|diaľkový autobus|autobus dalekobieżny|далекий автобус
vlak|train|Zug|vlak|pociąg|поїзд
lanovka|cable car|Seilbahn|lanovka|kolejka linowa|канатна дорога
přívoz|ferry|Fähre|prievoz|prom|пором
metro|metro|U-Bahn|metro|metro|метро
Vlak|Train|Zug|Vlak|Pociąg|Поїзд
Počasí|Weather|Wetter|Počasie|Pogoda|Погода
Vítr|Wind|Wind|Vietor|Wiatr|Вітер
Vlhkost|Humidity|Luftfeuchte|Vlhkosť|Wilgotność|Вологість
Tlak|Pressure|Luftdruck|Tlak|Ciśnienie|Тиск
Nárazy|Gusts|Böen|Nárazy|Porywy|Пориви
Srážky dnes|Precipitation today|Niederschlag heute|Zrážky dnes|Opady dziś|Опади сьогодні
Východ|Sunrise|Sonnenaufgang|Východ|Wschód|Схід
Západ|Sunset|Sonnenuntergang|Západ|Zachód|Захід
zataženo|overcast|bedeckt|zamračené|pochmurno|хмарно
déšť|rain|Regen|dážď|deszcz|дощ
prší|raining|Regen|prší|pada deszcz|дощ
slabý déšť|light rain|leichter Regen|slabý dážď|słaby deszcz|слабкий дощ
silný déšť|heavy rain|starker Regen|silný dážď|silny deszcz|сильний дощ
přeháňky|showers|Schauer|prehánky|przelotne opady|зливи
sněžení|snow|Schneefall|sneženie|śnieg|сніг
bouřka|thunderstorm|Gewitter|búrka|burza|гроза
mrholení|drizzle|Nieselregen|mrholenie|mżawka|мряка
Oznámení|Notifications|Benachrichtigungen|Oznámenia|Powiadomienia|Сповіщення
Upozornění|Alerts|Hinweise|Upozornenia|Przypomnienia|Нагадування
Upozornit na spojení|Remind me of this connection|An Verbindung erinnern|Upozorniť na spojenie|Przypomnij o połączeniu|Нагадати про маршрут
Zapnout upozornění|Turn on alert|Hinweis einschalten|Zapnúť upozornenie|Włącz przypomnienie|Увімкнути нагадування
Vypnout upozornění|Turn off alert|Hinweis ausschalten|Vypnúť upozornenie|Wyłącz przypomnienie|Вимкнути нагадування
Upozornění zapnuto|Alert on|Hinweis aktiv|Upozornenie zapnuté|Przypomnienie włączone|Нагадування увімкнено
Vzhled|Appearance|Darstellung|Vzhľad|Wygląd|Вигляд
Světlý|Light|Hell|Svetlý|Jasny|Світлий
Tmavý|Dark|Dunkel|Tmavý|Ciemny|Темний
Světlá|Light|Hell|Svetlá|Jasna|Світла
Tmavá|Dark|Dunkel|Tmavá|Ciemna|Темна
Podle systému|System default|Wie System|Podľa systému|Jak w systemie|Як у системі
Podle slunce|By sunlight|Nach Sonnenstand|Podľa slnka|Według słońca|За сонцем
Podklad mapy|Map style|Kartenstil|Podklad mapy|Styl mapy|Стиль мапи
Účet|Account|Konto|Účet|Konto|Обліковий запис
Přihlásit|Sign in|Anmelden|Prihlásiť|Zaloguj|Увійти
Přihlásit se|Sign in|Anmelden|Prihlásiť sa|Zaloguj się|Увійти
Odhlásit|Sign out|Abmelden|Odhlásiť|Wyloguj|Вийти
Vytvořit účet|Create account|Konto erstellen|Vytvoriť účet|Utwórz konto|Створити обліковий запис
Heslo|Password|Passwort|Heslo|Hasło|Пароль
Offline režim|Offline mode|Offline-Modus|Offline režim|Tryb offline|Офлайн-режим
Stáhnout|Download|Herunterladen|Stiahnuť|Pobierz|Завантажити
O aplikaci|About|Über die App|O aplikácii|O aplikacji|Про застосунок
Zdroje|Sources|Quellen|Zdroje|Źródła|Джерела
Odkud jsou data|Data sources|Datenquellen|Odkiaľ sú dáta|Skąd są dane|Звідки дані
Widgety|Widgets|Widgets|Widgety|Widżety|Віджети
Hodinky|Watch|Uhr|Hodinky|Zegarek|Годинник
Připojit zařízení|Connect a device|Gerät verbinden|Pripojiť zariadenie|Połącz urządzenie|Підключити пристрій
Připojit|Connect|Verbinden|Pripojiť|Połącz|Підключити
Odpojit|Disconnect|Trennen|Odpojiť|Rozłącz|Відключити
Hlas|Voice|Stimme|Hlas|Głos|Голос
Jazyk|Language|Sprache|Jazyk|Język|Мова
Jazyk aplikace|App language|App-Sprache|Jazyk aplikácie|Język aplikacji|Мова застосунку
Historie hledání|Search history|Suchverlauf|História hľadania|Historia wyszukiwania|Історія пошуку
Oblíbené linky|Favourite lines|Lieblingslinien|Obľúbené linky|Ulubione linie|Улюблені лінії
Oblíbené trasy|Favourite routes|Lieblingsrouten|Obľúbené trasy|Ulubione trasy|Улюблені маршрути
Moje zastávky|My stops|Meine Haltestellen|Moje zastávky|Moje przystanki|Мої зупинки
Přidat místo|Add place|Ort hinzufügen|Pridať miesto|Dodaj miejsce|Додати місце
Přidat linku|Add line|Linie hinzufügen|Pridať linku|Dodaj linię|Додати лінію
Přidat Domů nebo Práci|Add Home or Work|Zuhause oder Arbeit hinzufügen|Pridať Domov alebo Prácu|Dodaj Dom lub Pracę|Додати Дім або Роботу
V oblíbených|In favourites|In Favoriten|V obľúbených|W ulubionych|В обраному
Odebrat z oblíbených|Remove from favourites|Aus Favoriten entfernen|Odstrániť z obľúbených|Usuń z ulubionych|Прибрати з обраного
Zatím žádná oblíbená místa|No favourite places yet|Noch keine Lieblingsorte|Zatiaľ žiadne obľúbené miesta|Brak ulubionych miejsc|Ще немає улюблених місць
Žádné oblíbené linky|No favourite lines|Keine Lieblingslinien|Žiadne obľúbené linky|Brak ulubionych linii|Немає улюблених ліній
Žádné oblíbené trasy|No favourite routes|Keine Lieblingsrouten|Žiadne obľúbené trasy|Brak ulubionych tras|Немає улюблених маршрутів
Dnes už nic nejede|No more services today|Heute fährt nichts mehr|Dnes už nič nejde|Dziś już nic nie jedzie|Сьогодні вже нічого не їде
Teď odsud nic nejede.|Nothing leaves from here now.|Von hier fährt jetzt nichts.|Teraz odtiaľto nič nejde.|Teraz stąd nic nie odjeżdża.|Звідси зараз нічого не їде.
V tuto dobu odsud nic nejede|Nothing leaves from here at this time|Zu dieser Zeit fährt von hier nichts|V tomto čase odtiaľto nič nejde|O tej porze stąd nic nie odjeżdża|У цей час звідси нічого не їде
V okolí nejsou žádné zastávky.|There are no stops nearby.|Keine Haltestellen in der Nähe.|V okolí nie sú žiadne zastávky.|W pobliżu nie ma przystanków.|Поблизу немає зупинок.
Nic nenalezeno.|Nothing found.|Nichts gefunden.|Nič sa nenašlo.|Nic nie znaleziono.|Нічого не знайдено.
Poloha není dostupná|Location unavailable|Standort nicht verfügbar|Poloha nie je dostupná|Lokalizacja niedostępna|Місцезнаходження недоступне
Povolit polohu|Allow location|Standort erlauben|Povoliť polohu|Zezwól na lokalizację|Дозволити геолокацію
Použít moji polohu|Use my location|Meinen Standort verwenden|Použiť moju polohu|Użyj mojej lokalizacji|Використати моє місцезнаходження
Offline – jen uložená data|Offline – saved data only|Offline – nur gespeicherte Daten|Offline – len uložené dáta|Offline – tylko zapisane dane|Офлайн – лише збережені дані
Pan Linka je offline|Mr Linka is offline|Herr Linka ist offline|Pán Linka je offline|Pan Linka jest offline|Пан Лінка офлайн
Dopravce|Operator|Verkehrsunternehmen|Dopravca|Przewoźnik|Перевізник
Jízdní řády:|Timetables:|Fahrpläne:|Cestovné poriadky:|Rozkłady jazdy:|Розклади:
Modely vozidel jsou ilustrační|Vehicle models are illustrative|Fahrzeugmodelle sind illustrativ|Modely vozidiel sú ilustračné|Modele pojazdów są poglądowe|Моделі транспорту ілюстративні
pondělí|Monday|Montag|pondelok|poniedziałek|понеділок
úterý|Tuesday|Dienstag|utorok|wtorek|вівторок
středa|Wednesday|Mittwoch|streda|środa|середа
čtvrtek|Thursday|Donnerstag|štvrtok|czwartek|четвер
pátek|Friday|Freitag|piatok|piątek|пʼятниця
sobota|Saturday|Samstag|sobota|sobota|субота
neděle|Sunday|Sonntag|nedeľa|niedziela|неділя
v pondělí|on Monday|am Montag|v pondelok|w poniedziałek|у понеділок
v úterý|on Tuesday|am Dienstag|v utorok|we wtorek|у вівторок
ve středu|on Wednesday|am Mittwoch|v stredu|w środę|у середу
ve čtvrtek|on Thursday|am Donnerstag|vo štvrtok|w czwartek|у четвер
v pátek|on Friday|am Freitag|v piatok|w piątek|у пʼятницю
v sobotu|on Saturday|am Samstag|v sobotu|w sobotę|у суботу
v neděli|on Sunday|am Sonntag|v nedeľu|w niedzielę|у неділю
Ráno|Morning|Morgen|Ráno|Rano|Ранок
Den|Day|Tag|Deň|Dzień|День
Večer|Evening|Abend|Večer|Wieczór|Вечір
Noc|Night|Nacht|Noc|Noc|Ніч
`;
const D = {};
for (const c of COLS) D[c] = {};
for (const line of ROWS.split('\n')) {
 const f = line.split('|'); if (f.length !== COLS.length + 1) continue;
 COLS.forEach((c, i) => { D[c][f[0]] = f[i + 1]; });
}
export default D;
