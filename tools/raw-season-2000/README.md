# Сырые данные сезона 1999/2000

Отсюда `npm run import-season` собирает `public/assets/fifa2000/data/` (папка пересоздаётся целиком),
`npm run validate-data` проверяет результат. Файлы — UTF-8.

| Файл | Что в нём |
|---|---|
| `world.json` | конфедерации, страны, лиги (без команд), сборные |
| `clubs/<leagueId>.json` | клубы лиги: id, названия, престиж 1..5, бюджет, схема, формы |
| `squads/<leagueId>.csv` | игроки клубов этой лиги |
| `overrides.json` | ручные поправки для отдельных игроков |
| `national/teams.json` | сборные: id `nt_<страна>` из `world.json`, названия, формы |
| `national/squads.csv` | заявки сборных в том же формате; `apps` — число матчей за сборную |

Лига без файла в `clubs/` попадает в индекс как `pending_import` без команд. Клуб, у которого меньше
16 игроков или двух вратарей, — `pending_import` без состава.

## Генератор игроков низших лиг

| Лиги | Доля сгенерированных в клубе |
|---|---|
| `tier 1` и сборные | 0% |
| `tier 2` | не больше 50% |
| `tier 3` | до 100% |

В `tier 2` и `tier 3` `import-season` добирает заявку до 18 человек (не меньше 2 вратарей, 4 защитников,
4 полузащитников, 2 нападающих). Если для этого выдуманных понадобилось бы больше лимита, клуб остаётся
`pending_import`. Игроки детерминированы (зерно — id клуба), имена — из `tools/names-season.mjs`,
имён реальных игроков базы не повторяют, помечены `fictional: true` и играют слабее. Команда с ними
всегда `partial`. Лимиты — `FICTIONAL_LIMIT` в `tools/lib-season.mjs`, проверяет `validate-data`.

## squads/<leagueId>.csv

Разделитель `,` или `;`, первая строка — заголовок, значения с разделителем берутся в кавычки.
Обязательны `team_id`, `name`, `position`; остальное — по возможности.

| Колонка | Другие принимаемые названия | Значения |
|---|---|---|
| `team_id` | `club_id`, `team`, `club` | id из `clubs/<leagueId>.json` |
| `number` | `shirt_number`, `squad_number`, `no` | 1..99; пусто — назначит конвейер |
| `name` | `player`, `player_name` | как в источнике |
| `position` | `pos`, `positions` | `GK`, `Goalkeeper`, `D`, `Centre-Back`, `D RC`, `DM`, `M/F`, `FW`, `S C` … |
| `birth_date` | `date_of_birth`, `dob`, `born`, `birth_year` | `1975-03-01`, `01-03-75`, `01.03.1975`, `1975` |
| `age` | | возраст в 1999 году, если даты нет (выгрузки CM) |
| `nationality` | `nat`, `nation` | трёхбуквенный код |
| `apps`, `goals` | `appearances`, `caps`, `league_apps`, `gls` | за сезон |
| `source` | | `footballsquads`, `wikipedia-season`, `wikipedia` или своё |

Статус команды: `partial`, если хоть одна строка из `wikipedia` или `wikipedia-copa`, иначе `verified`.
Без `apps` высокий номер снижает базовый уровень (больше 23 и больше 30).

**CM 99/00, Transfermarkt, WorldFootball/Wikipedia:** выгрузите таблицу в CSV и переименуйте колонки
по таблице выше; `team_id` добавьте сами. Атрибуты CM (1..20) не читаются — характеристики всегда
считает конвейер. Убедитесь, что условия источника разрешают использование данных.

## overrides.json

Ключ — `"<team_id>:<name>"` точно как в CSV или `"*:<name>"` для игрока в любой команде (без учёта
диакритики). Сборным достаются и клубные поправки того же игрока. Все поля необязательны: `rating` (базовый уровень),
`stats` (`{"spd": 94}`), `traits`, `skinTone` (`light|tan|dark`), `hairColor`
(`black|brown|fair|ginger|shaved`), `shortName`.

## Что в этих файлах — факты, а что оценка

- **Из источников:** имена, номера, позиции, даты рождения, гражданство, состав клуба.
- **Оценка проекта:** характеристики, престиж, бюджет, схема, цвета форм, кожа и волосы.

## Источники и условия

- `footballsquads`: Source of Material is <http://www.footballsquads.com>. Material: © FootballSquads.com,
  1999 -, All Rights Reserved. **Только некоммерческое использование**, с этой пометкой
  (<http://www.footballsquads.co.uk/tou.htm>).
- `wikipedia-tournament`: заявки с «UEFA Euro 2000 squads», `wikipedia-copa`: с «1999 Copa América
  squads»; CC BY-SA 4.0.
- `wikipedia-season`: составы со страниц сезона клубов (немецкая, итальянская, английская и
  нидерландская Википедии), CC BY-SA 4.0.
- `wikipedia`: составы по биографиям игроков (Википедии на разных языках, CC BY-SA 4.0) и по датам
  выступлений из Wikidata (CC0).
