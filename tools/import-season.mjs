/**
 * Конвейер импорта сезона 1999/2000: `tools/raw-season-2000/` → `public/assets/fifa2000/data/`.
 * Формат входных файлов — в `raw-season-2000/README.md`. Один и тот же вход даёт один и тот же выход.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import {
  fictionalLimit, strengthTier, FORMATIONS, MAX_SQUAD, MIN_KEEPERS, MIN_SQUAD, STAT_KEYS,
} from './lib-season.mjs';
import { NAME_POOLS } from './names-season.mjs';

const RAW = new URL('./raw-season-2000/', import.meta.url);
const OUT = new URL('../public/assets/fifa2000/data/', import.meta.url);
/** Год, относительно которого считается возраст в сезоне. */
const SEASON_YEAR = 1999;

const json = (url) => JSON.parse(readFileSync(url, 'utf8'));

// ───────────────────────── Чтение сырых файлов ─────────────────────────

/** CSV с кавычками; разделитель — запятая или точка с запятой (по строке заголовка). */
function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const head = clean.slice(0, clean.indexOf('\n'));
  const sep = head.split(';').length > head.split(',').length ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') cell += clean[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((v) => v.trim()));
}

/** Названия колонок в разных выгрузках. */
const ALIASES = {
  team: ['team_id', 'club_id', 'team', 'club'],
  number: ['number', 'shirt_number', 'squad_number', 'no', '#'],
  name: ['name', 'player', 'player_name'],
  position: ['position', 'pos', 'positions'],
  born: ['birth_date', 'date_of_birth', 'dob', 'born', 'birth_year'],
  age: ['age'],
  nationality: ['nationality', 'nat', 'nation'],
  apps: ['apps', 'appearances', 'caps', 'league_apps'],
  goals: ['goals', 'gls', 'league_goals'],
  source: ['source'],
};

function records(url) {
  const [header, ...rows] = parseCsv(readFileSync(url, 'utf8'));
  const names = header.map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const column = Object.fromEntries(
    Object.entries(ALIASES).map(([key, list]) => [key, names.findIndex((n) => list.includes(n))]),
  );
  if (column.team < 0 || column.name < 0 || column.position < 0) {
    throw new Error(`${url.pathname}: нужны колонки team_id, name, position`);
  }
  return rows.map((r) => Object.fromEntries(
    Object.entries(column).map(([key, at]) => [key, at < 0 ? '' : (r[at] ?? '').trim()]),
  ));
}

/** `GK`, `Goalkeeper`, `Centre-Back`, `D RC`, `M/F`, `S C` … → GK / DF / MF / FW. */
export function parsePosition(raw) {
  const p = raw.toUpperCase();
  if (/^(G|GK)\b|KEEPER/.test(p)) return 'GK';
  if (/BACK|DEFENDER|^(DF|D)\b|^SW\b/.test(p)) return 'DF';
  if (/MIDFIELD|WINGER|^(MF|M|DM|AM)\b/.test(p)) return 'MF';
  if (/FORWARD|STRIKER|ATTACK|^(FW|F|ST|S)\b/.test(p)) return 'FW';
  return null;
}

/** Год из `1975-03-01`, `01-03-75`, `01.03.1975`, `1975` или из возраста. */
function birthYear(born, age) {
  const year = /(?:^|\D)(19\d\d)(?:\D|$)/.exec(born);
  if (year) return Number(year[1]);
  const short = /^\d{1,2}[-./]\d{1,2}[-./](\d\d)$/.exec(born);
  if (short) return 1900 + Number(short[1]);
  return Number(age) > 0 ? SEASON_YEAR - Number(age) : null;
}

const SPECIAL = { Þ: 'TH', þ: 'TH', ß: 'SS', œ: 'OE', Œ: 'OE', ø: 'O', Ø: 'O', ł: 'L', Ł: 'L', đ: 'D', Đ: 'D', æ: 'AE', ı: 'I', ð: 'D', '’': "'" };
const ascii = (s) => s.replace(/[ÞþßœŒøØłŁđĐæıð’]/g, (c) => SPECIAL[c]).normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');
/** Ключ сравнения имён из разных источников: без диакритики и регистра. */
const fold = (s) => ascii(s).toLowerCase().trim();
const PARTICLES = new Set(['van', 'von', 'de', 'der', 'den', 'del', 'di', 'da', 'le', 'el', 'al', 'ten', 'ter']);

/** Фамилия для HUD: с приставкой (`VAN DER SAR`), не длиннее 12 знаков. */
function shortName(name) {
  const words = ascii(name.replace(/\s*\(.*\)$/, '')).split(/\s+/);
  let from = words.length - 1;
  while (from > 1 && PARTICLES.has(words[from - 1].toLowerCase())) from--;
  const full = words.slice(from).join(' ').toUpperCase();
  return (full.length > 12 ? words.at(-1).toUpperCase() : full).slice(0, 12);
}

// ───────────────────────── Калибровка ─────────────────────────

/** FNV-1a: одинаковый разброс для одного игрока при каждом прогоне. */
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const TIER_BASE = { 1: 70, 2: 61, 3: 53 };
/** Поправки к базовому уровню по амплуа, в порядке `STAT_KEYS`; у полевых `ref` и `hnd` — константы. */
const ROLE = {
  GK: [-16, -10, -6, 2, -28, -10, -48, -4, -28, -36, -48, 6, -24, 6, 4],
  DF: [-1, -2, 2, 7, -8, -3, -20, 1, -14, 6, 8, 3, 6, 0, 0],
  MF: [1, 2, 7, -1, 4, 6, -3, 1, 2, -6, -2, 3, 0, 0, 0],
  FW: [6, 7, -1, 2, 4, -4, 8, 6, 0, 3, -28, 5, -6, 0, 0],
};

function calibrate(id, position, age, tier, prestige, apps, goals, number, override) {
  let base = override?.rating ?? TIER_BASE[tier] + (prestige - 3) * 3.5;
  if (override?.rating === undefined) {
    if (age !== null) base += age < 20 ? -6 : age < 22 ? -3 : age < 24 ? -1 : age > 34 ? -4 : age > 32 ? -2 : 0;
    // Игровая практика за сезон: известна не во всех источниках.
    if (apps !== null) base += (Math.min(apps, 30) / 30 - 0.5) * 8;
    // Без статистики высокий номер — признак дубля или позднего новичка.
    else base -= number > 30 ? 6 : number > 23 ? 3 : 0;
    if (goals !== null && apps > 0 && position !== 'GK') base += Math.min(4, (goals / apps) * 8);
  }
  const stats = {};
  STAT_KEYS.forEach((key, i) => {
    const noise = (hash(`${id}:${key}`) % 9) - 4;
    let value = base + ROLE[position][i] + noise;
    if (age !== null && age > 29) {
      if (key === 'spd' || key === 'acc') value -= (age - 29) * 1.6;
      if (key === 'sta' && age > 31) value -= (age - 31) * 2;
      if (key === 'awr') value += Math.min(3, age - 29);
    }
    if (position !== 'GK' && key === 'ref') value = 15 + (noise >> 1);
    if (position !== 'GK' && key === 'hnd') value = 12 + (noise >> 1);
    stats[key] = Math.max(1, Math.min(99, Math.round(override?.stats?.[key] ?? value)));
  });
  return stats;
}

function overall(position, s) {
  const value = position === 'GK' ? (s.ref * 2 + s.hnd * 2 + s.awr) / 5
    : position === 'DF' ? (s.tac * 2 + s.awr + s.hea + s.str + s.spd) / 6
      : position === 'MF' ? (s.pas * 2 + s.dri + s.awr + s.sta + (s.tac + s.sho) / 2) / 6
        : (s.sho * 2 + s.spd + s.dri + s.awr + (s.hea + s.acc) / 2) / 6;
  return Math.round(value);
}

const mean = (list) => Math.round(list.reduce((a, b) => a + b, 0) / list.length);

// ───────────────────────── Состав ─────────────────────────

/** Первые 11 — старт по схеме (вратарь, защита, полузащита, атака), дальше запас. */
function select(players, formation) {
  const rest = [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const take = (test) => {
    const at = rest.findIndex(test);
    return at < 0 ? null : rest.splice(at, 1)[0];
  };
  const [df, mf, fw] = FORMATIONS[formation];
  const lines = [['GK', 1], ['DF', df], ['MF', mf], ['FW', fw]];
  const starters = lines.flatMap(([position, count]) => Array.from(
    { length: count },
    () => take((p) => p.position === position) ?? take((p) => p.position !== 'GK'),
  ));
  // Запас: вратарь и по игроку каждой линии, потом лучшие из оставшихся.
  const bench = ['GK', 'DF', 'MF', 'FW'].map((position) => take((p) => p.position === position)).filter(Boolean);
  const third = players.filter((p) => p.position === 'GK').length > 2 ? 3 : 2;
  while (starters.length + bench.length < MAX_SQUAD && rest.length) {
    const keepers = [...starters, ...bench].filter((p) => p?.position === 'GK').length;
    const next = take((p) => p.position !== 'GK' || keepers < third);
    if (!next) break;
    bench.push(next);
  }
  return [...starters, ...bench];
}

function assignNumbers(squad) {
  const used = new Set();
  let assigned = false;
  for (const p of squad) {
    if (p.number > 0 && p.number < 100 && !used.has(p.number)) used.add(p.number);
    else p.number = 0;
  }
  for (const p of squad) {
    if (p.number) continue;
    assigned = true;
    let n = p.position === 'GK' ? 1 : 2;
    while (used.has(n)) n++;
    p.number = n;
    used.add(n);
  }
  return assigned;
}

// ───────────────────────── Генератор игроков низших лиг ─────────────────────────

/** До стольких игроков генератор добирает заявку и не меньше стольких в каждой линии. */
const GENERATED_SQUAD = 18;
const LINE_TARGET = { GK: 2, DF: 6, MF: 6, FW: 4 };
const LINE_MIN = { GK: 2, DF: 4, MF: 4, FW: 2 };
/** Сгенерированный игрок слабее среднего реального своего клуба. */
const GENERATED_PENALTY = 4;

/** Каких амплуа не хватает: сперва минимум по линиям, потом добор заявки до `target`. */
function shortage(players, target) {
  const have = { GK: 0, DF: 0, MF: 0, FW: 0 };
  for (const p of players) have[p.position]++;
  const need = [];
  const add = (position) => {
    have[position]++;
    need.push(position);
  };
  for (const [position, min] of Object.entries(LINE_MIN)) while (have[position] < min) add(position);
  // Третий и следующие вратари сверх трёх в минимум заявки не идут.
  while (players.length + need.length - Math.max(0, have.GK - 3) < target) {
    const gap = (position) => have[position] / LINE_TARGET[position];
    add(['DF', 'MF', 'FW', 'GK'].reduce((best, position) => (gap(position) < gap(best) ? position : best)));
  }
  return need;
}

/** У FNV-1a младшие биты похожих строк связаны; перемешивание убирает это для `% длина пула`. */
function draw(text, size) {
  let h = hash(text);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) % size;
}

/** Один и тот же клуб при каждом прогоне получает одних и тех же игроков. */
function generate(club, league, positions, taken) {
  const country = club.countryId ?? league.countryId;
  const names = NAME_POOLS[country];
  if (!names) throw new Error(`Нет пула имён для ${country}`);
  return positions.map((position, i) => {
    const seed = `${club.id}:gen:${i}`;
    let name;
    for (let attempt = 0; ; attempt++) {
      if (attempt > 1000) throw new Error(`${seed}: в пуле ${country} не осталось свободных имён`);
      name = `${names.first[draw(`${seed}:first:${attempt}`, names.first.length)]} `
        + `${names.last[draw(`${seed}:last:${attempt}`, names.last.length)]}`;
      if (!taken.has(fold(name))) break;
    }
    taken.add(fold(name));
    // Сумма двух бросков: чаще 22–28 лет, реже юниоры и ветераны.
    const age = 18 + draw(`${seed}:age1`, 9) + draw(`${seed}:age2`, 8);
    const rating = TIER_BASE[league.tier] + (club.prestige - 3) * 3.5 - GENERATED_PENALTY
      + (age < 21 ? -3 : age > 31 ? -2 : 0);
    const stats = calibrate(`${seed}:${name}`, position, age, league.tier, club.prestige, null, null, 0, { rating });
    return {
      name, position, birthYear: SEASON_YEAR - age, nationality: country,
      number: 0, stats, override: undefined, score: overall(position, stats), fictional: true,
    };
  });
}

const kit = ([pattern, shirt, shirtAlt, shorts, socks]) => ({ pattern, shirt, shirtAlt, shorts, socks });
/** Источники, по которым состав может быть неполным или не того месяца: команда `partial`. */
const PARTIAL = new Set(['wikipedia', 'wikipedia-copa', 'wikipedia-match']);
const SOURCES = {
  'wikipedia-tournament': 'Wikipedia, заявки Евро-2000 (CC BY-SA)',
  'wikipedia-copa': 'Wikipedia, заявки Копа Америка 1999 (CC BY-SA)',
  footballsquads: 'FootballSquads.com',
  'wikipedia-match': 'Wikipedia, заявки на матчи отбора Евро-2000 (CC BY-SA)',
  'wikipedia-season': 'Wikipedia, страница сезона клуба (CC BY-SA)',
  wikipedia: 'Wikipedia (биографии игроков, CC BY-SA), кандидаты из Wikidata',
};

/**
 * Поправки: сначала своя `"<team_id>:<name>"`, затем общая `"*:<name>"`. Сборным достаются и
 * клубные поправки того же игрока: отдельный список для них не нужен.
 */
function overrideFinder(overrides) {
  const common = new Map();
  const anyClub = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    const at = key.indexOf(':');
    const name = fold(key.slice(at + 1));
    (key.startsWith('*:') ? common : anyClub).set(name, value);
  }
  return (team, name) => overrides[`${team.id}:${name}`] ?? common.get(fold(name))
    ?? (team.national ? anyClub.get(fold(name)) : undefined);
}

function buildTeam(club, league, rows, findOverride, taken) {
  const byName = new Map();
  for (const row of rows) {
    const position = parsePosition(row.position);
    // Тёзки в одном клубе бывают (два «Toni»), различает дата рождения.
    const key = `${row.name}|${row.born}`;
    if (!position || byName.has(key)) continue;
    const override = findOverride(club, row.name);
    const year = birthYear(row.born, row.age);
    const apps = row.apps === '' ? null : Number(row.apps);
    const goals = row.goals === '' ? null : Number(row.goals);
    const stats = calibrate(
      `${club.id}:${row.name}`, position, year === null ? null : SEASON_YEAR - year,
      strengthTier(league), club.prestige, apps, goals, Number(row.number) || 0, override,
    );
    // Низкий номер — слабый признак основы, когда статистики игр нет.
    const number = Number(row.number) || 0;
    byName.set(key, {
      name: row.name, position, birthYear: year, nationality: row.nationality.toUpperCase().slice(0, 3),
      number, stats, override, score: overall(position, stats) + (number > 0 && number <= 11 ? 3 : 0),
    });
  }
  const all = [...byName.values()];
  const found = all.length;
  const limit = fictionalLimit(league);
  if (limit > 0) {
    // Сначала полная заявка, а если лимит не позволяет, то минимальная.
    for (const target of [GENERATED_SQUAD, MIN_SQUAD]) {
      const need = shortage(all, target);
      if (need.length && need.length <= limit * (found + need.length)) {
        all.push(...generate(club, league, need, taken));
        break;
      }
      if (!need.length) break;
    }
  }
  const keepers = all.filter((p) => p.position === 'GK').length;
  // В состав попадают не больше трёх вратарей: лишние не в счёт минимума.
  const filled = all.length - Math.max(0, keepers - 3) >= MIN_SQUAD && keepers >= MIN_KEEPERS;
  const summary = {
    id: club.id, name: club.name, shortName: club.shortName, countryId: club.countryId ?? league.countryId,
    leagueId: club.national ? null : league.id, tier: club.national ? null : league.tier, prestige: club.prestige, budget: club.budget,
    defaultFormation: club.formation, ratings: null, homeKit: kit(club.home), awayKit: kit(club.away),
    rosterStatus: 'pending_import',
  };
  if (!filled) return { summary, team: null, found };

  const squad = select(all, club.formation);
  const numbersAssigned = assignNumbers(squad);
  const generated = squad.filter((p) => p.fictional).length;
  const source = found ? SOURCES[rows[0].source] ?? (rows[0].source || 'import') : '';
  const xi = squad.slice(0, 11);
  const line = (...positions) => mean(xi.filter((p) => positions.includes(p.position)).map((p) => overall(p.position, p.stats)));
  summary.ratings = { att: line('FW'), mid: line('MF'), def: line('DF', 'GK'), ovr: line('GK', 'DF', 'MF', 'FW') };
  summary.rosterStatus = !generated && rows.every((r) => !PARTIAL.has(r.source)) ? 'verified' : 'partial';
  const players = squad.map((p) => ({
    id: `${club.id}-${p.number}`, name: p.name, shortName: p.override?.shortName ? ascii(p.override.shortName.replace('_', ' ')).toUpperCase().slice(0, 12) : shortName(p.name),
    number: p.number, position: p.position, birthYear: p.birthYear, nationality: p.nationality,
    stats: p.stats, traits: p.override?.traits ?? [],
    skinTone: p.override?.skinTone ?? 'light', hairColor: p.override?.hairColor ?? ['brown', 'black', 'brown', 'fair'][hash(p.name) % 4],
    ...(p.fictional && { fictional: true }),
  }));
  return {
    summary,
    team: {
      ...summary, kind: club.national ? 'national' : 'club', numbersAssigned,
      source: [source, generated && 'сгенерированные игроки'].filter(Boolean).join('; '), players,
    },
    found,
  };
}

// ───────────────────────── Сборка ─────────────────────────

/** Сборные — по файлу на конфедерацию; в общий список команд попадают только с составом. */
function importNational(world, summaries, pending, findOverride) {
  const teams = json(new URL('national/teams.json', RAW));
  const rows = records(new URL('national/squads.csv', RAW));
  const unknown = rows.find((r) => !teams.some((t) => t.id === r.team));
  if (unknown) throw new Error(`national/squads.csv: неизвестная сборная ${unknown.team}`);
  const byConfederation = new Map(world.confederations.map((c) => [c.id, []]));
  for (const team of teams) {
    const slot = world.nationalTeams.find((n) => n.id === team.id);
    if (!slot) throw new Error(`Нет сборной ${team.id} в world.json`);
    const built = buildTeam(
      { ...team, national: true }, { tier: 1 }, rows.filter((r) => r.team === team.id), findOverride,
    );
    if (!built.team) {
      pending.push(`сборная ${team.name} (найдено ${built.found})`);
      continue;
    }
    slot.rosterStatus = built.summary.rosterStatus;
    summaries.push(built.summary);
    byConfederation.get(slot.confederation).push(built.team);
  }
  for (const [id, list] of byConfederation) {
    writeFileSync(new URL(`national/${id.toLowerCase()}.json`, OUT), JSON.stringify({ confederation: id, teams: list }));
  }
}

export function importSeason() {
  const world = json(new URL('world.json', RAW));
  const findOverride = overrideFinder(json(new URL('overrides.json', RAW)));
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(new URL('leagues/', OUT), { recursive: true });
  mkdirSync(new URL('national/', OUT), { recursive: true });

  const summaries = [];
  const pending = [];
  // Имена всех реальных игроков: генератор их не повторяет.
  const taken = new Set();
  for (const file of readdirSync(new URL('squads/', RAW))) {
    for (const row of records(new URL(`squads/${file}`, RAW))) taken.add(fold(row.name));
  }
  for (const row of records(new URL('national/squads.csv', RAW))) taken.add(fold(row.name));
  const files = new Set(readdirSync(new URL('clubs/', RAW)).map((f) => f.replace(/\.json$/, '')));
  for (const league of world.leagues) {
    if (!files.delete(league.id)) {
      league.rosterStatus = 'pending_import';
      continue;
    }
    const clubs = json(new URL(`clubs/${league.id}.json`, RAW));
    const csv = new URL(`squads/${league.id}.csv`, RAW);
    const rows = existsSync(csv) ? records(csv) : [];
    const unknown = rows.find((r) => !clubs.some((c) => c.id === r.team));
    if (unknown) throw new Error(`${league.id}.csv: неизвестный клуб ${unknown.team}`);
    const teams = [];
    for (const club of clubs) {
      const built = buildTeam(club, league, rows.filter((r) => r.team === club.id), findOverride, taken);
      summaries.push(built.summary);
      if (built.team) teams.push(built.team);
      else pending.push(`${league.id}: ${club.name} (найдено ${built.found})`);
    }
    const count = (status) => clubs.length && teams.filter((t) => t.rosterStatus === status).length;
    // Лига verified, только если все её клубы заведены и у всех полный состав.
    league.rosterStatus = count('verified') >= league.teamCount ? 'verified'
      : teams.length ? 'partial' : 'pending_import';
    writeFileSync(new URL(`leagues/${league.id}.json`, OUT), JSON.stringify({ leagueId: league.id, teams }));
  }
  if (files.size) throw new Error(`Нет лиги в world.json: ${[...files].join(', ')}`);

  const clubCount = summaries.length;
  importNational(world, summaries, pending, findOverride);
  writeFileSync(new URL('world_index.json', OUT), JSON.stringify({ ...world, teams: summaries }));

  const national = summaries.length - clubCount;
  const by = (status) => summaries.filter((t) => t.rosterStatus === status).length;
  console.log(`стран ${world.countries.length}, лиг ${world.leagues.length}, клубов ${clubCount}, сборных ${national}: `
    + `verified ${by('verified')}, partial ${by('partial')}, pending_import ${by('pending_import')}`);
  for (const line of pending) console.log(`  pending ${line}`);
}

importSeason();
