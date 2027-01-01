/**
 * Пулы имён и фамилий для сгенерированных игроков низших лиг (сезон 1999/2000).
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
    'Aguado,Alonso,Arroyo,Barrios,Beltrán,Benítez,Blanco,Bravo,Caballero,Calvo,Campos,Cano,Carmona,Cortés,Crespo,Delgado,Durán,Esteban,Gallego,Herrero,Hidalgo,Ibáñez,Lorenzo,Lozano,Marín,Medina,Méndez,Montero,Mora,Nieto,Pardo,Pascual,Prieto,Rojas,Rubio,Sáez,Santana,Soler,Vega,Velasco',
  ),
  ITA: pool(
    'Alessandro Andrea Angelo Antonio Christian Claudio Daniele Davide Emanuele Enrico Fabio Federico Francesco Giacomo Gianluca Giorgio Giovanni Giuseppe Luca Marco Massimo Matteo Michele Mirko Paolo Roberto Salvatore Simone Stefano Vincenzo',
    'Amato,Barbieri,Basile,Bellini,Benedetti,Bernardi,Caputo,Carbone,Cattaneo,Colombo,Conte,Costantini,DAmico,Fabbri,Farina,Ferrara,Fiore,Fontana,Gallo,Gatti,Gentile,Giuliani,Grassi,Leone,Lombardi,Longo,Mancini,Marchetti,Mariani,Martini,Monti,Negri,Pagano,Palumbo,Pellegrino,Rinaldi,Ruggiero,Sartori,Serra,Vitale',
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
};
