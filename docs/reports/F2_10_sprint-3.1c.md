# F2-10: Спринт 3.1c — пак данных №2 и генератор составов низших лиг

## Итог

Играбельны **320 команд из 326** (было 132), в базе 6638 игроков: 5826 реальных и 812 сгенерированных.

Выполнено не полностью: из 36 клубов Эредивизи и Примейры играбельны 30. Им не хватает настоящих
вратарей или игроков, а генератор в высших лигах запрещён.

| Клуб без состава | Игроков / вратарей (нужно 16 / 2) |
|---|---|
| Fortuna Sittard | 16 / 1 |
| Cambuur | 15 / 2 |
| Marítimo | 21 / 1 |
| Campomaiorense | 16 / 1 |
| Rio Ave | 8 / 0 |
| Santa Clara | 16 / 0 |

## Лиги

Только лиги с клубами. «Макс. в клубе» — наибольшая доля сгенерированных в одной команде.

| Лига | Тир | Клубов | verified | partial | pending | Игроков | реальных | сген. | доля сген. | макс. в клубе |
|---|---|---|---|---|---|---|---|---|---|---|
| `de_t1` | 1 | 18 | 18 | 0 | 0 | 396 | 396 | 0 | 0% | 0% |
| `de_t2` | 2 | 18 | 2 | 16 | 0 | 381 | 377 | 4 | 1% | 11% |
| `de_t3_nord` | 3 | 18 | 0 | 18 | 0 | 324 | 121 | 203 | 63% | 100% |
| `de_t3_nordost` | 3 | 18 | 0 | 18 | 0 | 326 | 138 | 188 | 58% | 94% |
| `de_t3_west` | 3 | 20 | 0 | 20 | 0 | 360 | 183 | 177 | 49% | 100% |
| `de_t3_sued` | 3 | 18 | 0 | 18 | 0 | 328 | 125 | 203 | 62% | 94% |
| `en_t1` | 1 | 20 | 20 | 0 | 0 | 440 | 440 | 0 | 0% | 0% |
| `en_t2` | 2 | 24 | 24 | 0 | 0 | 528 | 528 | 0 | 0% | 0% |
| `it_t1` | 1 | 18 | 18 | 0 | 0 | 396 | 396 | 0 | 0% | 0% |
| `it_t2` | 2 | 20 | 20 | 0 | 0 | 440 | 440 | 0 | 0% | 0% |
| `es_t1` | 1 | 20 | 20 | 0 | 0 | 440 | 440 | 0 | 0% | 0% |
| `es_t2` | 2 | 22 | 1 | 21 | 0 | 445 | 415 | 30 | 7% | 28% |
| `fr_t1` | 1 | 18 | 18 | 0 | 0 | 396 | 396 | 0 | 0% | 0% |
| `fr_t2` | 2 | 20 | 0 | 20 | 0 | 432 | 425 | 7 | 2% | 22% |
| `nl_t1` | 1 | 18 | 5 | 11 | 2 | 328 | 328 | 0 | 0% | 0% |
| `pt_t1` | 1 | 18 | 3 | 11 | 4 | 282 | 282 | 0 | 0% | 0% |
| Сборные | — | 18 | 16 | 2 | 0 | 396 | 396 | 0 | 0% | 0% |
| **Всего** | | 326 | 165 | 155 | 6 | 6638 | 5826 | 812 | 12% | 100% |

- `de_t2`: «Вальдхоф» и «Оффенбах» закрыты генератором, играбельны 18 из 18.
- `de_t3_*`: генератор применён и к Regionalliga (тир 3 допускает до 100%), хотя в составе пака она не
  названа. Играбельны все 74 клуба, 771 из 1338 игроков там выдуманы.
- `verified` — состав со страницы клуба за сезон или из FootballSquads (один источник, перекрёстно не
  сверялся). `partial` — биографии и Wikidata либо есть сгенерированные игроки.

## Генератор

- `tier 2` и `tier 3`: добор до 18 человек, минимум 2 GK, 4 DF, 4 MF, 2 FW; в `tier 2` не больше 50%.
- Детерминирован: два прогона `import-season` дали одинаковые файлы.
- Имена — из пулов по странам (`tools/names-season.mjs`), без совпадений с реальными игроками базы.
- Возраст 18–33, чаще 22–28; уровень ниже реальных игроков того же клуба на 4 пункта базы.
- `fictional: true` на игроке; в игре он отдельно не отмечен.
- `validate-data` проверяет лимиты (0% / 50% / 100%, сборные 0%).

## Источники и лицензии

| Лига | Источник |
|---|---|
| `en_t2` | FootballSquads (все 24) |
| `it_t2` | итальянская Википедия, страницы сезона клубов (все 20) |
| `es_t2` | Википедия и Wikidata; «Спортинг Хихон» — страница сезона |
| `fr_t2` | Википедия и Wikidata |
| `nl_t1` | страницы сезона «Аякса», ПСВ, «Фейеноорда», «Витесса», «Спарты»; остальные — Википедия и Wikidata |
| `pt_t1` | страницы сезона «Спортинга», «Порту», «Бенфики»; остальные — Википедия и Wikidata |

FootballSquads — © FootballSquads.com, **только некоммерческое использование** с пометкой об источнике.
Википедия — CC BY-SA 4.0, Wikidata — CC0. Пометки лежат в `world_index.json` (`credits`).

Составы по биографиям строятся по датам выступлений за клуб: возможны лишние и пропущенные игроки,
номеров в источнике нет. Игрок, попавший так в два клуба, оставлен в одном; исключение — клуб высшей
лиги, который без него не набирает заявку.

## Аудит УЕФА

Все 51 страна УЕФА из `world_index.json`, статусы после этого спринта. «—» — лиги этого тира в пирамиде
нет. В этом спринте впервые получили составы `en_t2`, `es_t2`, `it_t2`, `fr_t2`, `nl_t1`, `pt_t1`.

| Страна | Сборная | Тир 1 | Тир 2 | Тир 3 |
|---|---|---|---|---|
| Germany (`DEU`) | verified | `de_t1` verified | `de_t2` partial | `de_t3_nord` partial; `de_t3_nordost` partial; `de_t3_west` partial; `de_t3_sued` partial |
| England (`ENG`) | verified | `en_t1` verified | `en_t2` verified | `en_t3` pending_import |
| Italy (`ITA`) | verified | `it_t1` verified | `it_t2` verified | `it_t3_a` pending_import; `it_t3_b` pending_import |
| Spain (`ESP`) | verified | `es_t1` verified | `es_t2` partial | `es_t3_g1` pending_import; `es_t3_g2` pending_import; `es_t3_g3` pending_import; `es_t3_g4` pending_import |
| France (`FRA`) | verified | `fr_t1` verified | `fr_t2` partial | `fr_t3` pending_import |
| Netherlands (`NLD`) | verified | `nl_t1` partial | `nl_t2` pending_import | — |
| Portugal (`PRT`) | verified | `pt_t1` partial | `pt_t2` pending_import | `pt_t3` pending_import |
| Russia (`RUS`) | pending_import | `ru_t1` pending_import | `ru_t2` pending_import | `ru_t3` pending_import |
| Ukraine (`UKR`) | pending_import | `ua_t1` pending_import | `ua_t2` pending_import | `ua_t3` pending_import |
| Turkey (`TUR`) | verified | `tr_t1` pending_import | `tr_t2` pending_import | `tr_t3` pending_import |
| Greece (`GRC`) | pending_import | `gr_t1` pending_import | `gr_t2` pending_import | `gr_t3` pending_import |
| Scotland (`SCO`) | pending_import | `sco_t1` pending_import | `sco_t2` pending_import | `sco_t3` pending_import |
| Belgium (`BEL`) | verified | `be_t1` pending_import | `be_t2` pending_import | `be_t3` pending_import |
| Austria (`AUT`) | pending_import | `at_t1` pending_import | `at_t2` pending_import | `at_t3` pending_import |
| Switzerland (`CHE`) | pending_import | `ch_t1` pending_import | `ch_t2` pending_import | `ch_t3` pending_import |
| Czech Republic (`CZE`) | verified | `cz_t1` pending_import | `cz_t2` pending_import | — |
| Poland (`POL`) | pending_import | `pl_t1` pending_import | `pl_t2` pending_import | — |
| Croatia (`HRV`) | pending_import | `hr_t1` pending_import | `hr_t2` pending_import | — |
| FR Yugoslavia (`YUG`) | verified | `yu_t1` pending_import | `yu_t2` pending_import | — |
| Romania (`ROU`) | verified | `ro_t1` pending_import | `ro_t2` pending_import | `ro_t3` pending_import |
| Sweden (`SWE`) | verified | `se_t1` pending_import | `se_t2_norra` pending_import; `se_t2_sodra` pending_import | — |
| Norway (`NOR`) | verified | `no_t1` pending_import | `no_t2` pending_import | `no_t3` pending_import |
| Denmark (`DNK`) | verified | `dk_t1` pending_import | `dk_t2` pending_import | `dk_t3` pending_import |
| Hungary (`HUN`) | pending_import | `hu_t1` pending_import | `hu_t2` pending_import | — |
| Bulgaria (`BGR`) | pending_import | `bg_t1` pending_import | `bg_t2` pending_import | — |
| Slovakia (`SVK`) | pending_import | `sk_t1` pending_import | `sk_t2` pending_import | — |
| Slovenia (`SVN`) | verified | `si_t1` pending_import | `si_t2` pending_import | — |
| Israel (`ISR`) | pending_import | `il_t1` pending_import | `il_t2` pending_import | — |
| Republic of Ireland (`IRL`) | pending_import | `ie_t1` pending_import | `ie_t2` pending_import | — |
| Wales (`WAL`) | pending_import | — | — | — |
| Northern Ireland (`NIR`) | pending_import | — | — | — |
| Finland (`FIN`) | pending_import | — | — | — |
| Iceland (`ISL`) | pending_import | — | — | — |
| Bosnia and Herzegovina (`BIH`) | pending_import | — | — | — |
| FYR Macedonia (`MKD`) | pending_import | — | — | — |
| Belarus (`BLR`) | pending_import | — | — | — |
| Georgia (`GEO`) | pending_import | — | — | — |
| Latvia (`LVA`) | pending_import | — | — | — |
| Lithuania (`LTU`) | pending_import | — | — | — |
| Estonia (`EST`) | pending_import | — | — | — |
| Cyprus (`CYP`) | pending_import | — | — | — |
| Albania (`ALB`) | pending_import | — | — | — |
| Armenia (`ARM`) | pending_import | — | — | — |
| Azerbaijan (`AZE`) | pending_import | — | — | — |
| Moldova (`MDA`) | pending_import | — | — | — |
| Luxembourg (`LUX`) | pending_import | — | — | — |
| Malta (`MLT`) | pending_import | — | — | — |
| Faroe Islands (`FRO`) | pending_import | — | — | — |
| Liechtenstein (`LIE`) | pending_import | — | — | — |
| Andorra (`AND`) | pending_import | — | — | — |
| San Marino (`SMR`) | pending_import | — | — | — |

## Изменения

- Конвейер: генератор в `tools/import-season.mjs`, новый `tools/names-season.mjs`, лимиты в
  `tools/lib-season.mjs` и `tools/validate-data.mjs`, буква `Þ` в фамилиях.
- Данные: `clubs/` и `squads/` шести новых лиг; `world.json` — вылеты шести лиг и евроквоты NL и PT;
  рейтинги звёзд в `overrides.json`; пересобранная `public/assets/fifa2000/data/`.
- Код: `PlayerData.fictional` в `types/contracts.ts`; на карточке сборной `NATION` вместо `CLUB`.
- Документы: `HANDOFF.md`, `ARCHITECTURE.md`, README сырых данных, этот отчёт.

## Проверки

| Проверка | Результат |
|---|---|
| `import-season`, `validate-data`, `typecheck`, `build` | без ошибок |
| Формы: все пары 320 команд × варианты (408 320) | слившихся нет |
| Загрузка всех 320 команд через `TeamRepository` | без ошибок |
| Листание стран и лиг | самый долгий кадр 18 мс |
| Ленивая загрузка | в матче грузится только файл своей лиги |
| Матчи AJA–PSV, FCP–SLB, MCI–FUL, NAP–SAM, FRA–ITA | 60 FPS, на поле заявленные 11, доиграны, консоль чистая |
| Основной JS-бандл | 188,84 кБ против 188,80 кБ: +0,04 кБ кода, данных в нём нет |

Chromium 640×360. Матчи с участием сгенерированных игроков, телефон и геймпад не проверялись.

## Известные упрощения

- Формы — по клубным цветам, не по комплектам сезона. У «Аякса» вместо широкой вертикальной полосы
  диагональная: такого узора в игре нет.
- Подпись `NATION` на карточке сборной повторяет подпись строки выбора страны.
- Характеристики, престиж, бюджет, схемы и внешность — оценка проекта.

## Следующий спринт

3.1d: пак данных №3 — остальная Европа, Россия и сборная. Добрать шесть клубов NL и PT.
