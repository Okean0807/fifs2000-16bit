/**
 * Пулы имён и фамилий для сгенерированных игроков (низшие лиги, клубы-представители, добор в лигах вне топ-5) (сезон 1999/2000).
 * Имя и фамилия выбираются независимо; совпадения с реальными игроками базы отсекает импорт.
 */
const pool = (first, last) => ({ first: first.split(' '), last: last.split(',') });

export const NAME_POOLS = {
  DEU: pool(
    'Andreas Christian Daniel Dirk Florian Frank Jan Jens Joerg Kai Lars Marco Markus Martin Matthias Michael Nils Oliver Patrick Rene Sascha Sebastian Stefan Steffen Sven Thomas Thorsten Timo Tobias Uwe',
    'Albrecht,Bergmann,Brandt,Busch,Dietrich,Ebert,Engel,Franke,Friedrich,Fuchs,Graf,Gross,Haas,Hahn,Heinrich,Herrmann,Horn,Jung,Keller,Koenig,Krause,Kuhn,Lang,Lorenz,Ludwig,Maurer,Otto,Peters,Pfeiffer,Pohl,Roth,Sauer,Schreiber,Seidel,Simon,Sommer,Stein,Vogel,Winkler,Ziegler',
  ),
  ENG: pool(
    'Adam Alan Andrew Ben Carl Chris Craig Danny Darren Dean Gareth Gary Ian James Jamie Jason Lee Mark Matthew Michael Neil Paul Richard Robert Ryan Scott Shaun Simon Steve Wayne',
    'Abbott,Baldwin,Barrett,Bates,Bradshaw,Burgess,Carver,Chapman,Dawson,Dyer,Ellison,Fletcher,Garner,Goodwin,Hadley,Harding,Hartley,Holloway,Hutton,Kendall,Lawton,Marsden,Mellor,Naylor,Osborne,Parrish,Pearce,Ramsden,Rowland,Sadler,Shelton,Stansfield,Thorne,Tindall,Walton,Wardle,Weston,Whitlock,Winstanley,Yardley',
  ),
  ESP: pool(
    'Alberto Alfonso Álvaro Antonio Carlos César Daniel David Eduardo Enrique Fernando Francisco Gonzalo Ignacio Iván Javier Jesús Jorge José Juan Luis Manuel Marcos Miguel Óscar Pablo Pedro Rafael Raúl Sergio',
    'Aguado,Alonso,Arroyo,Barrios,Beltrán,Benítez,Blanco,Bravo,Caballero,Calvo,Campos,Cano,Carmona,Cortés,Crespo,Delgado,Durán,Esteban,Gallego,Herrero,Hidalgo,Ibáñez,Lorenzo,Lozano,Marín,Medina,Méndez,Montero,Mora,Nieto,Pardo,Pascual,Prieto,Rojas,Rubio,Sáez,Santana,Soler,Vega,Velasco,Acosta,Aguilar,Aguirre,Alcaraz,Amador,Aranda,Arias,Ayala,Baena,Ballesteros,Barroso,Bermejo,Bernal,Cabello,Cabrera,Calderón,Cámara,Carrasco,Carrillo,Casado,Castaño,Cordero,Correa,Cuesta,Escobar,Espinosa,Expósito,Ferrer,Franco,Gálvez,Gil,Gómez,Guerrero,Guillén,Heredia,Izquierdo,Jurado,Lara,Luque,Macías,Maldonado,Manzano,Márquez,Mateos,Merino,Millán,Miranda,Moya,Navas,Ojeda,Ortega,Palacios,Peña,Peralta,Quesada,Quintana,Redondo,Reyes,Rivas,Robles,Román,Salas,Salazar,Salinas,Segura,Serrano,Sierra,Solís,Tapia,Toledo,Trujillo,Valero,Vallejo,Vargas,Vázquez,Vidal,Villar,Zamora',
  ),
  ITA: pool(
    'Alessandro Andrea Angelo Antonio Christian Claudio Daniele Davide Emanuele Enrico Fabio Federico Francesco Giacomo Gianluca Giorgio Giovanni Giuseppe Luca Marco Massimo Matteo Michele Mirko Paolo Roberto Salvatore Simone Stefano Vincenzo',
    'Amato,Barbieri,Basile,Bellini,Benedetti,Bernardi,Caputo,Carbone,Cattaneo,Colombo,Conte,Costantini,DAmico,Fabbri,Farina,Ferrara,Fiore,Fontana,Gallo,Gatti,Gentile,Giuliani,Grassi,Leone,Lombardi,Longo,Mancini,Marchetti,Mariani,Martini,Monti,Negri,Pagano,Palumbo,Pellegrino,Rinaldi,Ruggiero,Sartori,Serra,Vitale,Albertini,Arena,Bassi,Bertoni,Bianchi,Brambilla,Bruni,Caruso,Castelli,Cavalli,Coppola,DeAngelis,DeLuca,Esposito,Ferretti,Gherardi,Greco,Guidi,Marino,Mazza,Morelli,Neri,Orlando,Piras,Ricci,Riva,Romano,Rossetti,Russo,Sala,Sanna,Santoro,Silvestri,Testa,Valentini,Villa',
  ),
  FRA: pool(
    'Alexandre Anthony Arnaud Benoît Bruno Cédric Christophe David Fabien Florent Franck Frédéric Grégory Guillaume Jérôme Julien Laurent Ludovic Mathieu Mickaël Nicolas Olivier Pascal Philippe Romain Samuel Sébastien Stéphane Sylvain Yannick',
    'Aubert,Barbier,Baron,Berger,Besson,Blanchard,Bouvier,Brunet,Carpentier,Charpentier,Collet,Cordier,Delmas,Deschamps,Dumont,Fabre,Fleury,Gaillard,Gauthier,Guérin,Hamon,Joubert,Klein,Lacroix,Leclerc,Lefèvre,Lemaire,Maillard,Marchand,Masson,Ménard,Meunier,Pasquier,Perrier,Renard,Rivière,Roussel,Tessier,Vasseur,Weber',
  ),
  NLD: pool(
    'Arjan Bas Bart Dennis Edwin Erik Frank Jeroen Johan Marc Marcel Martijn Michiel Niels Patrick Peter Raymond Richard Rob Robin Ronald Sander Stefan Wesley Wouter',
    'Bakker,Beekman,Bosman,Brouwer,Dekker,Dijkstra,Groot,Hendriks,Hoekstra,Huisman,Jacobs,Kramer,Kuiper,Meijer,Mulder,Peeters,Postma,Prins,Schouten,Smits,Timmer,Veenstra,Verhoef,Vermeulen,Willems',
  ),
  PRT: pool(
    'Alexandre André António Bruno Carlos Daniel Fernando Filipe Francisco Hélder Hugo João Jorge José Luís Manuel Marco Mário Nuno Paulo Pedro Ricardo Rui Sérgio Tiago',
    'Abreu,Almeida,Amaral,Araújo,Azevedo,Barbosa,Barros,Brito,Cardoso,Carneiro,Coelho,Correia,Cunha,Duarte,Faria,Fonseca,Freitas,Gaspar,Leal,Lobo,Machado,Matos,Moura,Pacheco,Peixoto',
  ),
  HUN: pool(
    'Attila Balázs Csaba Dániel Gábor Gergely István János László Levente Márk Péter Róbert Tamás Zoltán Zsolt',
    'Bakos,Balogh,Bodnár,Deák,Fábián,Farkas,Fehér,Fekete,Halász,Hegedűs,Juhász,Kerekes,Kiss,Kovács,Lakatos,Major,Mészáros,Molnár,Orosz,Pintér,Rácz,Somogyi,Szabó,Szalai,Szilágyi,Takács,Varga,Vass,Vincze,Virág',
  ),
  BGR: pool(
    'Aleksandar Boyan Dimitar Georgi Hristo Ivan Krasimir Lyubomir Martin Nikolay Petar Plamen Rosen Stanimir Todor Vladimir',
    'Angelov,Atanasov,Bozhilov,Danailov,Dimov,Donchev,Gospodinov,Iliev,Kanchev,Kolev,Kostadinov,Lazarov,Marinov,Mihaylov,Minchev,Naydenov,Nedelchev,Pavlov,Radev,Rusev,Simeonov,Spasov,Stoyanov,Tsvetkov,Vasilev,Velikov,Yankov,Zhelev,Zlatev,Yordanov',
  ),
  SVK: pool(
    'Anton Branislav Ján Jozef Juraj Ľubomír Marek Martin Michal Milan Miroslav Peter Radoslav Róbert Stanislav Tomáš',
    'Baláž,Bartoš,Beňo,Bielik,Čech,Ďurica,Gajdoš,Holub,Hudec,Jančo,Kollár,Kováč,Krajčí,Lacko,Majerník,Michalík,Mráz,Novák,Ondruš,Pekár,Polák,Šimko,Sloboda,Švec,Urban,Valent,Varga,Vavro,Vlček,Zeman',
  ),
  SVN: pool(
    'Aleš Andrej Boštjan Damir Dejan Gregor Igor Jure Marko Matej Miha Mitja Primož Rok Sebastjan Simon',
    'Bizjak,Bregar,Čeh,Golob,Hočevar,Horvat,Hribar,Jerman,Kastelic,Kavčič,Knez,Kolar,Korošec,Kos,Kotnik,Kralj,Lah,Logar,Mlakar,Novak,Pavlin,Petek,Potočnik,Rozman,Turk,Vidmar,Zajc,Zorko,Zupan,Žagar',
  ),
  ISR: pool(
    'Alon Amir Assaf Avi Boaz Dror Eli Eyal Gal Guy Idan Lior Nir Ofer Ronen Yaniv',
    'Abutbul,Amar,Avraham,Azulay,Baruch,Biton,Cohen,Dahan,David,Edri,Friedman,Gabay,Golan,Hadad,Katz,Levi,Malka,Mizrahi,Ohana,Peretz,Regev,Sasson,Segal,Shalom,Shapira,Sharabi,Suissa,Vaknin,Yosef,Zohar',
  ),
  IRL: pool(
    'Alan Brian Ciaran Colin Conor Damien Darragh Declan Eamonn Fergal Kevin Liam Niall Pádraig Shane Stephen',
    'Brennan,Byrne,Callaghan,Carroll,Clancy,Cullen,Daly,Deegan,Dempsey,Doyle,Duggan,Fagan,Fitzgerald,Flanagan,Foley,Gallagher,Hanlon,Hickey,Kavanagh,Kinsella,Lacey,Maguire,Molloy,Moran,Nolan,Quigley,Rafferty,Sheridan,Tierney,Whelan',
  ),
  WAL: pool(
    'Aled Alun Carwyn Dafydd Dai Dylan Emyr Gareth Geraint Huw Ieuan Iwan Owain Rhodri Rhys Tomos',
    'Beynon,Bevan,Bowen,Edwards,Ellis,Evans,Griffiths,Harries,Howells,Humphreys,Jenkins,Lewis,Lloyd,Llewellyn,Morgan,Morris,Owen,Parry,Phillips,Powell,Preece,Price,Pritchard,Probert,Rees,Richards,Roberts,Thomas,Vaughan,Watkins',
  ),
  NIR: pool(
    'Adrian Alistair Andrew Colin Darren David Gary Glenn Jonathan Kyle Mark Neil Paul Raymond Stuart William',
    'Adair,Agnew,Armstrong,Baxter,Bell,Boyd,Campbell,Craig,Crawford,Dickson,Ferguson,Gibson,Gilmore,Hamilton,Hanna,Irvine,Kerr,Kirk,Lyttle,Magee,McBride,McClean,McDowell,Mulgrew,Orr,Patterson,Reid,Scates,Smyth,Wilson',
  ),
  FIN: pool(
    'Antti Janne Jari Jarkko Jukka Juha Markus Marko Mika Mikko Petri Sami Tero Timo Toni Ville',
    'Aalto,Ahonen,Anttila,Haapala,Heikkinen,Hirvonen,Honkanen,Hyvönen,Jokinen,Kallio,Karjalainen,Kettunen,Kinnunen,Koskinen,Laaksonen,Lahtinen,Laine,Lehtonen,Leppänen,Manninen,Mattila,Nieminen,Niskanen,Peltonen,Rantanen,Salminen,Salonen,Savolainen,Toivonen,Virtanen',
  ),
  ISL: pool(
    'Arnar Atli Baldur Bjarni Einar Gunnar Haraldur Hilmar Ingi Jóhann Kristján Magnús Ólafur Sigurður Steinar Þórður',
    'Andrésson,Árnason,Ásgeirsson,Baldvinsson,Bergsson,Birgisson,Einarsson,Eiríksson,Friðriksson,Gíslason,Guðjónsson,Guðmundsson,Halldórsson,Hallgrímsson,Helgason,Hermannsson,Ingason,Jakobsson,Jóhannesson,Jónsson,Karlsson,Magnússon,Ólafsson,Pálsson,Ragnarsson,Sigurðsson,Stefánsson,Sveinsson,Þorsteinsson,Valsson',
  ),
  BIH: pool(
    'Adnan Admir Alen Almir Amer Damir Dino Edin Emir Haris Jasmin Kenan Mirza Nermin Samir Senad',
    'Alić,Bajramović,Begić,Bešić,Čaušević,Delić,Dizdarević,Duraković,Fazlić,Hadžić,Halilović,Hasanović,Hodžić,Husić,Ibrahimović,Imamović,Jahić,Karić,Kovačević,Mehić,Memić,Mujić,Musić,Omerović,Osmanović,Salihović,Selimović,Smajić,Spahić,Zukić',
  ),
  MKD: pool(
    'Aleksandar Boban Dejan Dragan Goran Igor Jovica Kire Marjan Nikola Risto Saško Stevica Toni Vlatko Zoran',
    'Angelovski,Atanasovski,Blaževski,Dimitrovski,Georgievski,Gjorgjievski,Ilievski,Jovanovski,Kostovski,Krstevski,Lazarevski,Markovski,Mitrevski,Naumovski,Nikolovski,Pandevski,Petrovski,Popovski,Ristovski,Simonovski,Spasovski,Stankovski,Stojanovski,Tasevski,Todorovski,Trajkovski,Velkovski,Zdravkovski,Mladenovski,Serafimovski',
  ),
  BLR: pool(
    'Aleksandr Aleksey Andrey Denis Dmitry Igor Maksim Mikhail Oleg Pavel Roman Sergey Vadim Vitaly Vladimir Yury',
    'Antonovich,Baranov,Bondarenko,Borisevich,Dubovik,Gerasimenko,Gritskevich,Kazak,Khomich,Klimovich,Kovalevich,Kozlovsky,Kuchinsky,Lavrinovich,Levkovich,Martynovich,Matusevich,Mazurkevich,Novik,Pavlovich,Petrovsky,Rudenok,Savitsky,Shimanovich,Sinitsky,Tereshko,Yaroshevich,Yurevich,Zhdanovich,Zhuk',
  ),
  GEO: pool(
    'Aleksandre Beka Davit Giorgi Gocha Irakli Kakha Lasha Levan Mamuka Merab Nikoloz Paata Revaz Shalva Zurab',
    'Abashidze,Arveladze,Beridze,Bolkvadze,Chikhradze,Dolidze,Gelashvili,Giorgadze,Gogoladze,Japaridze,Kapanadze,Kiknadze,Kobiashvili,Kvaratskhelia,Lomidze,Maisuradze,Makharadze,Mamulashvili,Meskhi,Mikeladze,Nozadze,Sichinava,Tabatadze,Tevzadze,Tskitishvili,Tsereteli,Ugrekhelidze,Zarandia,Zirakishvili,Kankava',
  ),
  LVA: pool(
    'Aivars Andris Artūrs Dainis Edgars Guntis Igors Ivars Jānis Juris Kaspars Māris Mārtiņš Oskars Raimonds Vitālijs',
    'Āboliņš,Apinis,Balodis,Bērziņš,Briedis,Dreimanis,Eglītis,Grīnbergs,Jansons,Kalējs,Kalniņš,Kārkliņš,Krūmiņš,Liepiņš,Lūsis,Ozols,Pētersons,Podnieks,Priede,Riekstiņš,Siliņš,Skuja,Vilks,Vītols,Zariņš,Zeltiņš,Zīle,Zvirbulis,Lācis,Vanags',
  ),
  LTU: pool(
    'Andrius Arūnas Darius Deividas Donatas Gediminas Giedrius Kęstutis Marius Mindaugas Nerijus Paulius Rimantas Saulius Tomas Vidas',
    'Adomaitis,Balčiūnas,Baranauskas,Butkus,Dambrauskas,Grigas,Jankauskas,Jonaitis,Kairys,Kazlauskas,Kavaliauskas,Lukoševičius,Mažeika,Mikalauskas,Navickas,Norkus,Paulauskas,Petrauskas,Pocius,Rimkus,Sabaliauskas,Šimkus,Stankevičius,Urbonas,Vaitkus,Vasiliauskas,Žukauskas,Žemaitis,Ramanauskas,Gedvilas',
  ),
  EST: pool(
    'Aivar Andres Indrek Janek Jüri Kaido Margus Marko Martin Mati Meelis Priit Raivo Sergei Tarmo Urmas',
    'Allik,Aas,Ilves,Jõgi,Kaasik,Kallas,Kask,Kivi,Koppel,Kukk,Kuusk,Lepik,Lepp,Luik,Mägi,Männik,Mets,Org,Paju,Parts,Pärn,Põder,Raudsepp,Rebane,Saar,Sepp,Tamm,Teder,Vaher,Oja',
  ),
  CYP: pool(
    'Andreas Antonis Charalambos Christos Costas Demetris Giorgos Marios Michalis Nektarios Nicos Panayiotis Petros Savvas Stavros Yiannis',
    'Andreou,Antoniou,Chararambous,Christodoulou,Christofi,Constantinou,Demetriou,Economou,Evripidou,Georgiou,Hadjipetrou,Ioannou,Kyriacou,Loizou,Louca,Michaelides,Neophytou,Nicolaou,Panayiotou,Papadopoulos,Pavlou,Photiou,Savva,Socratous,Sophocleous,Stylianou,Theodorou,Vassiliou,Zachariou,Kleanthous',
  ),
  ALB: pool(
    'Agim Altin Arben Ardian Artan Besnik Bledar Dritan Edmond Elvis Gentian Ilir Klodian Sokol Taulant Ylli',
    'Abazi,Ahmeti,Bajrami,Basha,Berisha,Dervishi,Dushku,Gjata,Gjoka,Hasani,Hoxha,Kola,Kuka,Lika,Leka,Marku,Meta,Mezini,Murati,Ndreu,Prenga,Qosja,Rama,Sallaku,Shehu,Sina,Toska,Troshani,Zeneli,Duka',
  ),
  ARM: pool(
    'Aram Armen Arsen Artak Artur Ashot Gagik Garik Hayk Hovhannes Karen Levon Mher Samvel Tigran Vardan',
    'Abrahamyan,Arakelyan,Asatryan,Avagyan,Babayan,Baghdasaryan,Danielyan,Davtyan,Gevorgyan,Ghazaryan,Grigoryan,Hakobyan,Harutyunyan,Hovsepyan,Karapetyan,Khachatryan,Manukyan,Margaryan,Martirosyan,Melkonyan,Minasyan,Mkrtchyan,Muradyan,Nazaryan,Petrosyan,Sahakyan,Sargsyan,Simonyan,Vardanyan,Zakaryan',
  ),
  AZE: pool(
    'Anar Elchin Elmar Elshan Emin Farid Ilgar Kamran Namiq Rashad Ramil Rovshan Samir Tarlan Vugar Zaur',
    'Abbasov,Agayev,Akhundov,Aliyev,Asadov,Babayev,Bagirov,Guliyev,Gurbanov,Hajiyev,Hasanov,Huseynov,Ibrahimov,Ismayilov,Jafarov,Karimov,Mammadov,Mirzayev,Musayev,Nabiyev,Novruzov,Orujov,Rahimov,Rzayev,Safarov,Suleymanov,Taghiyev,Valiyev,Yusifov,Zeynalov',
  ),
  MDA: pool(
    'Adrian Alexandru Andrei Boris Corneliu Dumitru Eugen Ion Iurie Marin Mihai Oleg Radu Serghei Valeriu Vitalie',
    'Apostol,Bejenaru,Botnaru,Bulat,Caraman,Cebotari,Ceban,Chirilov,Ciobanu,Cojocari,Croitor,Dascal,Frunza,Grosu,Guzun,Lungu,Munteanu,Negru,Olaru,Plamadeala,Popovici,Rotaru,Rusu,Sandu,Spinu,Tcaciuc,Turcan,Ursu,Vieru,Zgura',
  ),
  LUX: pool(
    'Alain Carlo Christian Claude Daniel Frank Gilles Jeff Joël Luc Marc Patrick Paul Serge Tom Yves',
    'Becker,Biver,Braun,Diederich,Faber,Feltes,Hansen,Hoffmann,Kayser,Kieffer,Klein,Krier,Lentz,Majerus,Meyers,Muller,Nilles,Peters,Reding,Reuter,Schaack,Schiltz,Schmit,Schroeder,Thill,Wagner,Weber,Weis,Welter,Wiltgen',
  ),
  MLT: pool(
    'Adrian Brian Carmel Chris Clayton David Gilbert Ivan Jeffrey Joseph Luke Mario Noel Roderick Stefan Simon',
    'Abela,Agius,Attard,Azzopardi,Bonello,Borg,Bugeja,Buttigieg,Calleja,Camilleri,Caruana,Cassar,Cutajar,Debono,Falzon,Farrugia,Fenech,Galea,Grech,Mallia,Micallef,Mifsud,Pace,Portelli,Saliba,Schembri,Spiteri,Vassallo,Vella,Zammit',
  ),
  FRO: pool(
    'Atli Bárður Bogi Eyðun Fróði Hans Heini Jákup Jóannes Jón Óli Pauli Rógvi Símun Súni Tórður',
    'Andreasen,Arge,Berg,Biskupstø,Dalsgaard,Dam,Djurhuus,Ennigarð,Gregersen,Hansen,Højgaard,Jacobsen,Joensen,Johannesen,Johansen,Justinussen,Kjærbo,Lakjuni,Mikkelsen,Mortensen,Nattestad,Niclasen,Olsen,Petersen,Poulsen,Rasmussen,Samuelsen,Simonsen,Thomsen,Zachariassen',
  ),
  LIE: pool(
    'Andreas Christian Daniel Fabian Marco Mario Martin Michael Patrick Peter Ralf Roger Stefan Thomas',
    'Beck,Biedermann,Büchel,Frick,Gassner,Hanselmann,Hasler,Hilti,Kindle,Marxer,Meier,Nigg,Ospelt,Quaderer,Ritter,Schädler,Vogt,Wanger,Wohlwend,Zech',
  ),
  AND: pool(
    'Albert Antoni Carles David Jordi Josep Marc Òscar Pere Ramon Sergi Xavier Francesc Joan',
    'Aixàs,Alonso,Armengol,Baró,Call,Casals,Cerni,Duró,Escura,Farré,Gil,Jonama,Lima,Lucendo,Martí,Pintat,Pons,Rius,Ruiz,Sánchez,Santuré,Sonejee,Soria,Tarrado,Vales',
  ),
  SMR: pool(
    'Alex Andrea Davide Fabio Federico Luca Marco Matteo Michele Mirco Paolo Simone Stefano Nicola',
    'Bacciocchi,Benedettini,Berardi,Bollini,Casadei,Ceccoli,Felici,Francini,Gasperoni,Gennari,Gobbi,Guerra,Marani,Mariotti,Matteoni,Michelotti,Montagna,Muccioli,Selva,Simoncini,Stolfi,Tomassoni,Toccaceli,Valentini,Vannucci,Zafferani,Zonzini,Della Valle',
  ),
  SCO: pool(
    'Alan Andrew Barry Brian Colin Craig David Derek Gary Gordon Graeme Iain Jamie John Kevin Ross Scott Stuart',
    'Aitken,Baird,Brodie,Buchan,Cairns,Cowie,Dalgleish,Docherty,Drummond,Duthie,Fyfe,Galloway,Geddes,Gilchrist,Inglis,Kinnaird,Laird,Lockhart,Mathieson,Meldrum,Nisbet,Ogilvie,Rennie,Strachan,Urquhart',
  ),
  RUS: pool(
    'Aleksandr Aleksei Andrei Anton Artyom Denis Dmitri Igor Ilya Ivan Maksim Mikhail Nikolai Oleg Pavel Roman Sergei Vadim Viktor Yuri',
    'Abramov,Belyaev,Bobrov,Bykov,Davydov,Dorofeev,Efimov,Gromov,Gusev,Isaev,Kalinin,Komarov,Konovalov,Krylov,Lazarev,Makarov,Markov,Nazarov,Nikitin,Orlov,Panov,Rodionov,Savin,Tarasov,Vlasov',
  ),
  UKR: pool(
    'Andriy Anatoliy Bohdan Dmytro Ihor Ivan Maksym Mykola Oleh Oleksandr Petro Roman Serhiy Taras Vasyl Viktor Volodymyr Yuriy',
    'Bondar,Boyko,Dudka,Hnatyuk,Horbenko,Hrytsenko,Ivanenko,Kolomiets,Kovalchuk,Kravets,Lysenko,Marchenko,Melnyk,Moroz,Panasyuk,Petrenko,Ponomarenko,Savchuk,Tkachenko,Zinchenko',
  ),
  TUR: pool(
    'Ahmet Ali Bülent Emre Erkan Fatih Gökhan Hakan Hasan İbrahim Mehmet Murat Mustafa Okan Onur Serkan Tolga Uğur Volkan Yusuf',
    'Acar,Aksoy,Arslan,Aslan,Bulut,Çelik,Doğan,Erdem,Güler,Güneş,Kaplan,Kara,Kılıç,Koç,Kurt,Özdemir,Özkan,Polat,Şahin,Tekin,Turan,Yavuz,Yıldırım,Yılmaz',
  ),
  GRC: pool(
    'Alexandros Andreas Christos Dimitris Giannis Giorgos Ilias Kostas Manolis Michalis Nikos Panagiotis Petros Stelios Thanasis Vasilis',
    'Alexiou,Anagnostou,Christodoulou,Dimou,Fotiadis,Georgiou,Ioannidis,Kalogiros,Karagiannis,Katsaros,Kostopoulos,Lambrou,Makris,Manolakis,Nikolaidis,Papadakis,Pappas,Petrakis,Samaras,Vlachos',
  ),
  BEL: pool(
    'Bart Bert Christophe David Dieter Filip Geert Jan Kevin Koen Kristof Nicolas Olivier Peter Stijn Tom Wim Yves',
    'Aerts,Claes,Claeys,Cools,DeSmet,Devos,Dumont,Goossens,Hermans,Lambert,Lemmens,Maes,Martens,Mertens,Michiels,Pauwels,Vandamme,Verbeke,Vermeiren,Wouters',
  ),
  AUT: pool(
    'Andreas Christian Christoph Dietmar Gerald Günther Hannes Harald Jürgen Manfred Markus Martin Michael Roland Stefan Thomas Wolfgang',
    'Aigner,Auer,Brandstätter,Eder,Fasching,Gruber,Haider,Hofer,Holzer,Lechner,Leitner,Maierhofer,Moser,Pichler,Reiter,Riegler,Schwarz,Steiner,Wallner,Wimmer,Zauner',
  ),
  CHE: pool(
    'Alain Christophe Daniel Fabian Marc Marco Markus Michel Patrick Pascal Reto Roger Stefan Stéphane Thomas Urs',
    'Ammann,Baumann,Bischof,Bühler,Favre,Fischer,Gerber,Graber,Hofmann,Huber,Imhof,Kunz,Meier,Meyer,Rochat,Rossi,Schmid,Schneider,Suter,Wyss,Zbinden',
  ),
  CZE: pool(
    'David Jan Jaroslav Jiří Josef Libor Lukáš Marek Martin Michal Milan Pavel Petr Radek Roman Tomáš Václav Vladimír',
    'Beneš,Černý,Doležal,Dvořák,Fiala,Hájek,Horák,Jelínek,Kadlec,Kolář,Král,Kratochvíl,Kučera,Marek,Němec,Novák,Pospíšil,Procházka,Sedláček,Svoboda,Urban,Veselý,Vlček,Zeman',
  ),
  POL: pool(
    'Adam Andrzej Artur Dariusz Grzegorz Jacek Krzysztof Łukasz Maciej Marcin Mariusz Michał Paweł Piotr Rafał Robert Sławomir Tomasz',
    'Adamczyk,Baran,Borkowski,Czerwiński,Dąbrowski,Duda,Górski,Jabłoński,Kaczmarek,Kamiński,Kozłowski,Krawczyk,Kubiak,Lewandowski,Mazur,Michalak,Nowak,Pawlak,Piotrowski,Sadowski,Sikora,Szymański,Wójcik,Zalewski',
  ),
  HRV: pool(
    'Ante Damir Darko Davor Dino Goran Igor Ivan Josip Krunoslav Marijan Mario Marko Mislav Nikola Renato Tomislav Zoran',
    'Babić,Barić,Bilić,Blažević,Brkić,Grgić,Horvat,Jurić,Knežević,Kovačević,Lovrić,Marić,Matić,Pavić,Perković,Radić,Šarić,Tomić,Vidović,Vuković',
  ),
  YUG: pool(
    'Aleksandar Bojan Branko Darko Dejan Dragan Goran Igor Ivan Marko Milan Miloš Nebojša Nenad Nikola Predrag Saša Vladimir Zoran',
    'Antić,Bogdanović,Đorđević,Đurić,Gavrilović,Ilić,Janković,Jovanović,Lazić,Marković,Milošević,Mitrović,Nikolić,Pavlović,Petrović,Ristić,Simić,Stanković,Stojanović,Todorović',
  ),
  ROU: pool(
    'Adrian Alexandru Bogdan Ciprian Claudiu Cosmin Cristian Daniel Florin Gabriel George Ionuț Laurențiu Marius Mihai Răzvan Sorin Vasile',
    'Albu,Barbu,Ciobanu,Constantin,Cristea,Dobre,Dumitru,Enache,Florea,Georgescu,Ionescu,Lazăr,Manea,Marin,Moldovan,Munteanu,Nistor,Oprea,Popa,Stan,Tudor,Voicu',
  ),
  SWE: pool(
    'Anders Andreas Christian Daniel Fredrik Henrik Johan Jonas Magnus Marcus Mattias Mikael Niklas Patrik Peter Stefan Tobias',
    'Berglund,Björklund,Eklund,Forsberg,Hedlund,Holmberg,Isaksson,Jansson,Lindberg,Lindgren,Lindström,Lundqvist,Mattsson,Nordin,Nyström,Sandberg,Sjöberg,Söderström,Wallin,Öberg',
  ),
  NOR: pool(
    'Anders Bjørn Christian Eirik Espen Frode Geir Håvard Jan Jørgen Kjetil Lars Morten Øyvind Petter Roger Stian Tore Trond',
    'Aas,Bakken,Brekke,Dahl,Eide,Fossum,Haugen,Hauge,Holm,Lie,Lunde,Moen,Myklebust,Nygård,Ruud,Sandvik,Solheim,Strømme,Tangen,Vik',
  ),
  DNK: pool(
    'Anders Brian Christian Claus Henrik Jacob Jan Jeppe Jesper Kenneth Lars Mads Martin Michael Morten Peter Søren Thomas',
    'Andreasen,Bruun,Christiansen,Dahl,Frandsen,Friis,Holm,Iversen,Jepsen,Kjær,Kristensen,Lauridsen,Mikkelsen,Mogensen,Overgaard,Poulsen,Ravn,Skov,Thomsen,Vestergaard',
  ),
};
