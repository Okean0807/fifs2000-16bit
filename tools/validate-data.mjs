/** Проверка собранной базы: `npm run validate-data`. Выход с кодом 1 при любой ошибке. */
import { readFileSync, readdirSync } from 'node:fs';
import {
  fictionalLimit, FORMATIONS, KIT_CLASH, MAX_SQUAD, MIN_KEEPERS, MIN_SQUAD, PATTERNS, STAT_KEYS, kitDistance,
} from './lib-season.mjs';

const DATA = new URL('../public/assets/fifa2000/data/', import.meta.url);
const DEFAULT_TEAMS = ['es_real_madrid', 'it_juventus'];
const json = (path) => JSON.parse(readFileSync(new URL(path, DATA), 'utf8'));

const errors = [];
const check = (ok, message) => ok || errors.push(message);
function unique(list, what) {
  const seen = new Set();
  for (const id of list) {
    check(!seen.has(id), `${what}: повтор ${id}`);
    seen.add(id);
  }
  return seen;
}

const index = json('world_index.json');
const confederations = unique(index.confederations.map((c) => c.id), 'конфедерации');
check(confederations.size === 6, 'конфедераций должно быть 6');
unique(index.countries.map((c) => c.id), 'страны');
unique(index.leagues.map((l) => l.id), 'лиги');
unique(index.teams.map((t) => t.id), 'команды');
const clubs = index.teams.filter((t) => t.leagueId !== null);
const nationalIds = unique(index.nationalTeams.map((t) => t.id), 'сборные');
const countries = new Map(index.countries.map((c) => [c.id, c]));
const leagues = new Map(index.leagues.map((l) => [l.id, l]));

for (const country of index.countries) {
  check(confederations.has(country.confederation), `${country.id}: неизвестная конфедерация`);
  for (const id of country.leagueIds) check(leagues.get(id)?.countryId === country.id, `${country.id}: лига ${id}`);
  check(country.nationalTeamId === null || nationalIds.has(country.nationalTeamId), `${country.id}: сборная`);
}
for (const team of index.nationalTeams) check(countries.has(team.countryId), `${team.id}: страна`);

for (const league of index.leagues) {
  if (league.kind !== undefined) {
    check(league.kind === 'continental_rep' && countries.get(league.countryId)?.confederation === 'UEFA' && league.tier === 1,
      `${league.id}: расчётная лига — только тир 1 УЕФА`);
  }
  check(countries.get(league.countryId)?.leagueIds.includes(league.id), `${league.id}: не числится за страной`);
  for (const [rule, step] of [['promotion', -1], ['relegation', 1]]) {
    const { targetLeagueId, regionalTargets = [] } = league[rule];
    for (const id of [targetLeagueId, ...regionalTargets].filter(Boolean)) {
      const target = leagues.get(id);
      check(target, `${league.id}.${rule}: нет лиги ${id}`);
      if (target) {
        check(target.countryId === league.countryId && target.tier === league.tier + step, `${league.id}.${rule}: ${id} не соседний дивизион`);
      }
    }
  }
  const inLeague = index.teams.filter((t) => t.leagueId === league.id).length;
  check(inLeague === 0 || inLeague === league.teamCount,
    `${league.id}: клубов ${inLeague}, ожидалось ${league.teamCount}`);
}

const HEX = /^#[0-9a-f]{6}$/;
for (const team of index.teams) {
  check(team.leagueId === null ? nationalIds.has(team.id) : leagues.has(team.leagueId), `${team.id}: нет лиги`);
  check(FORMATIONS[team.defaultFormation], `${team.id}: схема`);
  check(team.prestige >= 1 && team.prestige <= 5, `${team.id}: prestige`);
  for (const kit of [team.homeKit, team.awayKit]) {
    check(PATTERNS.includes(kit.pattern) && [kit.shirt, kit.shirtAlt, kit.shorts, kit.socks].every((c) => HEX.test(c)), `${team.id}: форма`);
  }
  check(kitDistance(team.homeKit, team.awayKit) >= KIT_CLASH, `${team.id}: основная и запасная формы сливаются`);
  check((team.ratings === null) === (team.rosterStatus === 'pending_import'), `${team.id}: рейтинги и статус`);
}

const players = [];
let fictional = 0;
const loaded = new Set();
const files = ['leagues', 'national'].flatMap((dir) => readdirSync(new URL(`${dir}/`, DATA)).map((file) => [dir, file]));
for (const [dir, file] of files) {
  const { leagueId = null, confederation, teams } = json(`${dir}/${file}`);
  if (dir === 'leagues') check(`${leagueId}.json` === file && leagues.has(leagueId), `${file}: id лиги`);
  else check(`${confederation?.toLowerCase()}.json` === file && confederations.has(confederation), `${file}: конфедерация`);
  for (const team of teams) {
    loaded.add(team.id);
    const summary = index.teams.find((t) => t.id === team.id);
    check(summary?.leagueId === leagueId && team.kind === (dir === 'leagues' ? 'club' : 'national') && summary.rosterStatus === team.rosterStatus, `${team.id}: расходится с индексом`);
    const squad = team.players;
    check(squad.length >= MIN_SQUAD && squad.length <= MAX_SQUAD, `${team.id}: игроков ${squad.length}`);
    check(squad.filter((p) => p.position === 'GK').length >= MIN_KEEPERS, `${team.id}: мало вратарей`);
    check(squad[0]?.position === 'GK' && squad.slice(1, 11).every((p) => p.position !== 'GK'), `${team.id}: стартовый состав`);
    unique(squad.map((p) => p.number), `${team.id}: номера`);
    const invented = squad.filter((p) => p.fictional).length;
    const limit = dir === 'national' ? 0 : fictionalLimit(leagues.get(leagueId));
    check(invented <= limit * squad.length,
      `${team.id}: сгенерированных ${invented} из ${squad.length}, лимит ${limit * 100}%`);
    check(!invented || team.rosterStatus !== 'verified', `${team.id}: verified с выдуманными игроками`);
    fictional += invented;
    for (const p of squad) {
      players.push(p.id);
      check(p.number >= 1 && p.number <= 99, `${p.id}: номер`);
      check(/^[ -~]{1,12}$/.test(p.shortName) && p.shortName === p.shortName.toUpperCase(), `${p.id}: shortName ${p.shortName}`);
      check(STAT_KEYS.every((k) => Number.isInteger(p.stats[k]) && p.stats[k] >= 1 && p.stats[k] <= 99), `${p.id}: статы`);
    }
  }
}
unique(players, 'игроки');
for (const team of index.teams) {
  check(team.rosterStatus === 'pending_import' || loaded.has(team.id), `${team.id}: нет состава в файле`);
}
for (const team of index.nationalTeams) {
  check((team.rosterStatus !== 'pending_import') === loaded.has(team.id), `${team.id}: статус сборной`);
}
for (const id of DEFAULT_TEAMS) check(loaded.has(id), `нет команды по умолчанию ${id}`);

if (errors.length) {
  console.error(errors.slice(0, 60).join('\n'));
  console.error(`ошибок: ${errors.length}`);
  process.exit(1);
}
console.log(`OK: ${countries.size} стран, ${leagues.size} лиг, ${clubs.length} клубов и ${index.teams.length - clubs.length} сборных (${loaded.size} с составом), ${players.length} игроков (из них сгенерированных ${fictional})`);
