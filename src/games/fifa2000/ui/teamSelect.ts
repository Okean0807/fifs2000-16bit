/**
 * Выбор команд: слева хозяева, справа гости. Всё, что видно на карточках, пересчитывается по
 * нажатию (`refresh`), кадр только читает готовые строки и картинки.
 */
import type { ConsoleAudio } from '../../../console/audio';
import type { BufferPool } from '../../../console/buffer';
import type { InputManager } from '../../../console/input';
import type { SportFont } from '../../../console/sportFont';
import { type ButtonHint, MenuNav, type UiKit } from '../../../console/uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import { VIEW_H, VIEW_W } from '../core/constants';
import { type Catalog, type Confederation, isPlayable, type Place } from '../data/catalog';
import { resolveMatchKits } from '../data/kits';
import { displayName } from '../data/names';
import type { TeamSetup } from '../data/exhibition';
import type { TeamRepository } from '../data/teamRepository';
import type { MatchKits, MatchMode, TeamSummary } from '../types/contracts';
import type { MenuFrame } from './frame';
import { JerseyCache } from './jersey';
import { MANAGEMENT_HINTS, TeamManagement, TeamPlan } from './teamManagement';

const R_CONF = 0;
const R_COUNTRY = 1;
const R_LEAGUE = 2;
const R_CLUB = 3;
const R_KIT = 4;
const R_LINEUP = 5;
const R_START = 6;
const ROW_LABELS = ['CONF', 'NATION', 'LEAGUE', 'CLUB'] as const;
const STAT_LABELS = ['ATT', 'MID', 'DEF', 'OVR'] as const;
const SIDE_X = [62, 344] as const;
const SIDE_W = 278;
/** Ширина значения между стрелками. */
const VALUE_W = 190;
const REPEAT_DELAY = 0.35;
const REPEAT_STEP = 0.09;
/** Сколько держится объяснение, почему матч не начался, с. */
const NOTICE_TIME = 2;

const HINTS: readonly ButtonHint[] = [
  { button: 'C', key: 'L', label: 'OK' },
  { button: 'B', key: 'K', label: 'BACK' },
  { button: 'X', key: 'U', label: 'FILTER' },
  { button: 'Y', key: 'I', label: 'SIDE' },
  { button: 'Z', key: 'O', label: 'SQUAD' },
  { button: 'S', key: 'ENTER', label: 'KICK OFF' },
];
/** Всё видимое об одной стороне. */
interface SideView {
  team: TeamSummary;
  /** Значения четырёх строк выбора, уже обрезанные по ширине. */
  values: string[];
  name: string;
  tier: string;
  playable: boolean;
  formation: string;
  ratings: number[];
  jersey: HTMLCanvasElement | null;
  kitLabel: string;
}

export interface Selection {
  home: TeamSummary;
  away: TeamSummary;
  homeAlternate: boolean;
  awayAlternate: boolean;
  /** Заявки, собранные игроком; `undefined` — по умолчанию. */
  homeSetup?: TeamSetup;
  awaySetup?: TeamSetup;
}

export type SelectAction = 'none' | 'back' | 'start';

export class TeamSelect {
  private mode: MatchMode = 'match';
  private allWorld = false;
  private side: 0 | 1 = 0;
  private row = R_CLUB;
  private lineupOpen = false;
  private notice = '';
  private noticeTime = 0;
  private warning = '';
  private kits!: MatchKits;
  private held = 0;
  private readonly nav = new MenuNav();
  private readonly jerseys: JerseyCache;
  private readonly places: Place[];
  private readonly alternate = [false, false];
  private readonly views: SideView[] = [];
  /** Заявки по id команды: `null` — грузится, `false` — не загрузилась. */
  private readonly plans = new Map<string, TeamPlan | null | false>();
  private readonly management: TeamManagement;

  constructor(
    private readonly ui: UiKit,
    private readonly frame: MenuFrame,
    pool: BufferPool,
    private readonly audio: ConsoleAudio,
    private readonly catalog: Catalog,
    private readonly repository: TeamRepository,
    private readonly showKeys: boolean,
    homeId: string,
    awayId: string,
  ) {
    this.jerseys = new JerseyCache(pool);
    this.management = new TeamManagement(ui, frame, audio);
    const home = catalog.find(catalog.playable, homeId) ?? { confederation: 0, country: 0, division: 0, team: 0 };
    this.places = [home, catalog.find(catalog.playable, awayId) ?? { ...home }];
    this.refresh(0);
    this.refresh(1);
  }

  open(mode: MatchMode, input: InputManager): void {
    this.mode = mode;
    this.lineupOpen = false;
    this.side = 0;
    this.row = R_CLUB;
    this.noticeTime = 0;
    this.nav.update(input);
  }

  get selection(): Selection {
    return {
      home: this.views[0].team,
      away: this.views[1].team,
      homeAlternate: this.alternate[0],
      awayAlternate: this.alternate[1],
      homeSetup: this.planOf(0)?.setup,
      awaySetup: this.planOf(1)?.setup,
    };
  }

  update(dt: number, input: InputManager): SelectAction {
    if (this.noticeTime > 0) this.noticeTime -= dt;
    const { nav } = this;
    nav.update(input);
    const stepX = this.repeat(dt, input, nav.stepX);
    const press = input.A.justPressed || input.C.justPressed;

    if (this.lineupOpen) {
      if (input.Y.justPressed) this.showLineup(this.side === 0 ? 1 : 0);
      else if (this.management.update(input, nav, stepX, this.planOf(this.side))) {
        this.lineupOpen = false;
        // Схема и оценки на карточке — из заявки.
        this.refresh(0);
        this.refresh(1);
      }
      return 'none';
    }
    if (input.start.justPressed) return this.tryStart();
    if (input.B.justPressed) {
      this.audio.ui(UI_BACK);
      if (this.side === 0) return 'back';
      this.side = 0;
      this.row = R_CLUB;
      return 'none';
    }
    if (input.X.justPressed) {
      this.toggleFilter();
    } else if (input.Y.justPressed) {
      this.side = this.side === 0 ? 1 : 0;
      if (this.row === R_START) this.row = R_CLUB;
      this.audio.ui(UI_MOVE);
    } else if (input.Z.justPressed) {
      this.showLineup(this.side);
    } else if (nav.stepY !== 0) {
      this.row = (this.row + nav.stepY + R_START + 1) % (R_START + 1);
      this.audio.ui(UI_MOVE);
    } else if (stepX !== 0) {
      if (this.row <= R_CLUB) this.cycle(this.row, stepX > 0 ? 1 : -1);
      else if (this.row === R_KIT) this.toggleKit();
      else {
        this.side = stepX > 0 ? 1 : 0;
        this.audio.ui(UI_MOVE);
      }
    } else if (press) {
      return this.confirm();
    }
    return 'none';
  }

  /** Крестовина вбок с автоповтором: стран в полном мире почти сотня. */
  private repeat(dt: number, input: InputManager, step: number): number {
    const x = input.screenDirX > 0.5 ? 1 : input.screenDirX < -0.5 ? -1 : 0;
    if (x === 0 || step !== 0) {
      this.held = 0;
      return step;
    }
    this.held += dt;
    if (this.held < REPEAT_DELAY) return 0;
    this.held -= REPEAT_STEP;
    return x;
  }

  private confirm(): SelectAction {
    if (this.row === R_START) return this.tryStart();
    if (this.row === R_KIT) this.toggleKit();
    else if (this.row === R_LINEUP) this.showLineup(this.side);
    else {
      this.audio.ui(UI_SELECT);
      if (this.side === 0) {
        this.side = 1;
        this.row = R_CLUB;
      } else this.row = R_START;
    }
    return 'none';
  }

  private tryStart(): SelectAction {
    const [home, away] = this.views;
    const problem = !home.playable || !away.playable ? 'NO ROSTER: PICK ANOTHER CLUB'
      : home.team.id === away.team.id ? 'PICK TWO DIFFERENT CLUBS' : '';
    if (problem !== '') {
      this.notice = problem;
      this.noticeTime = NOTICE_TIME;
      this.audio.ui(UI_BACK);
      return 'none';
    }
    this.audio.ui(UI_SELECT);
    return 'start';
  }

  private tree(): readonly Confederation[] {
    return this.allWorld ? this.catalog.world : this.catalog.playable;
  }

  private toggleFilter(): void {
    const ids = [this.views[0].team.id, this.views[1].team.id];
    this.allWorld = !this.allWorld;
    for (let t = 0; t < 2; t++) {
      // Скрытая фильтром команда заменяется первой играбельной.
      this.places[t] = this.catalog.find(this.tree(), ids[t]) ?? { confederation: 0, country: 0, division: 0, team: 0 };
    }
    this.refresh(0);
    this.refresh(1);
    this.audio.ui(UI_SELECT);
  }

  private cycle(level: number, step: 1 | -1): void {
    const place = this.places[this.side];
    const tree = this.tree();
    const country = tree[place.confederation].countries[place.country];
    const wrap = (value: number, count: number): number => (value + step + count) % count;
    if (level === R_CONF) {
      place.confederation = wrap(place.confederation, tree.length);
      place.country = place.division = place.team = 0;
    } else if (level === R_COUNTRY) {
      place.country = wrap(place.country, tree[place.confederation].countries.length);
      place.division = place.team = 0;
    } else if (level === R_LEAGUE) {
      place.division = wrap(place.division, country.divisions.length);
      place.team = 0;
    } else {
      const count = country.divisions[place.division].teams.length;
      if (count === 0) return;
      place.team = wrap(place.team, count);
    }
    this.refresh(this.side);
    this.audio.ui(UI_MOVE);
  }

  private toggleKit(): void {
    if (!this.views[this.side].playable) return;
    this.alternate[this.side] = !this.alternate[this.side];
    this.dress();
    this.audio.ui(UI_SELECT);
  }

  private refresh(side: number): void {
    const place = this.places[side];
    const confederation = this.tree()[place.confederation];
    const country = confederation.countries[place.country];
    const division = country.divisions[place.division];
    const team = division?.teams[place.team] ?? emptyTeam();
    const playable = isPlayable(team);
    const plan = this.plans.get(team.id);
    const r = plan ? plan.ratings : team.ratings;
    const tier = division?.league ? (division.league.kind ? 'EURO CUPS' : `TIER ${division.league.tier}`) : playable ? 'NATION' : '';
    this.views[side] = {
      team,
      values: [
        confederation.id,
        this.fit(displayName(country.data.name)),
        this.fit(division ? displayName(division.name) : 'NO LEAGUES'),
        this.fit(displayName(team.name)),
      ],
      name: displayName(team.name),
      tier,
      playable,
      formation: plan ? plan.formation : team.defaultFormation,
      ratings: r ? [r.att, r.mid, r.def, r.ovr] : [0, 0, 0, 0],
      jersey: null,
      kitLabel: '',
    };
    if (this.views[0] && this.views[1]) this.dress();
  }

  /** Формы пары: выбранные игроком, разведённые по цветам. */
  private dress(): void {
    const [home, away] = this.views;
    const kits = resolveMatchKits(home.team, away.team, this.alternate[0], this.alternate[1]);
    this.kits = kits;
    const wanted = this.alternate[1] ? away.team.awayKit : away.team.homeKit;
    this.warning = home.playable && away.playable && kits.away !== wanted
      ? (kits.away === away.team.homeKit || kits.away === away.team.awayKit
        ? 'COLOUR CLASH: AWAY SWITCHES KIT' : 'COLOUR CLASH: AWAY WEARS PLAIN KIT')
      : '';
    home.jersey = home.playable ? this.jerseys.get(kits.home) : null;
    away.jersey = away.playable ? this.jerseys.get(kits.away) : null;
    home.kitLabel = this.alternate[0] ? 'KIT: AWAY' : 'KIT: HOME';
    away.kitLabel = this.alternate[1] ? 'KIT: AWAY' : 'KIT: HOME';
  }

  private fit(text: string): string {
    const font = this.ui.small;
    if (font.width(text) <= VALUE_W) return text;
    let cut = text.length - 1;
    while (cut > 1 && font.width(`${text.slice(0, cut)}..`) > VALUE_W) cut--;
    return `${text.slice(0, cut)}..`;
  }

  private planOf(side: number): TeamPlan | null {
    return this.plans.get(this.views[side].team.id) || null;
  }

  /** Состав грузится при первом открытии; файл лиги кэширует репозиторий. */
  private showLineup(side: 0 | 1): void {
    const { team, playable } = this.views[side];
    this.side = side;
    this.lineupOpen = true;
    this.management.open();
    this.audio.ui(UI_SELECT);
    if (!playable || this.plans.get(team.id) || this.plans.get(team.id) === null) return;
    this.plans.set(team.id, null);
    this.repository.loadTeam(team.id).then(
      (data) => this.plans.set(team.id, new TeamPlan(data)),
      (error: unknown) => {
        this.plans.set(team.id, false);
        console.warn(error);
      },
    );
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { ui, frame } = this;
    ctx.fillStyle = '#0a1416';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    frame.draw(ctx, this.lineupOpen ? (this.showKeys ? 'TEAM MANAGEMENT' : 'MANAGEMENT') : this.mode === 'match' ? 'TEAM SELECT' : 'PENALTIES');
    if (!this.lineupOpen) {
      ui.drawCapsule(ctx, 62, 15, 128, 20, this.allWorld);
      ui.small.drawCentered(ctx, this.allWorld ? 'ALL WORLD' : 'PLAYABLE ONLY', 126, 21);
    }
    if (this.lineupOpen) {
      this.renderManagement(ctx);
      ui.drawButtonHints(ctx, MANAGEMENT_HINTS, this.showKeys);
      return;
    }
    this.renderSide(ctx, 0);
    this.renderSide(ctx, 1);
    const message = this.noticeTime > 0 ? this.notice : this.warning;
    const start = this.row === R_START;
    ui.drawCapsule(ctx, 258, 309, 168, 22, start);
    (start ? ui.smallLime : ui.small).drawCentered(ctx, this.mode === 'match' ? 'KICK OFF' : 'SHOOTOUT', 342, 316);
    if (message !== '') ui.smallGold.drawCentered(ctx, message, 342, 297);
    ui.drawButtonHints(ctx, HINTS, this.showKeys);
  }

  private renderSide(ctx: CanvasRenderingContext2D, side: 0 | 1): void {
    const { ui } = this;
    const view = this.views[side];
    const x = SIDE_X[side];
    const active = this.side === side && this.row !== R_START;
    (active ? ui.smallLime : ui.smallGold).draw(ctx, side === 0 ? 'HOME' : 'AWAY', x + 6, 63);
    ui.small.drawRight(ctx, view.team.shortName, x + SIDE_W - 8, 63);
    for (let i = 0; i <= R_CLUB; i++) {
      const y = 74 + i * 20;
      const selected = active && this.row === i;
      if (selected) ui.drawCapsule(ctx, x, y, SIDE_W, 20, true);
      ui.dim.draw(ctx, i === R_CLUB && view.team.leagueId === null ? 'NATION' : ROW_LABELS[i], x + 8, y + 6);
      ui.drawSelector(ctx, x + 166, y - 1, 108, view.values[i], selected, this.valueFont(selected));
    }
    ui.drawInset(ctx, x, 156, SIDE_W, 132);
    ui.smallGold.draw(ctx, view.tier, x + 10, 164);
    ui.drawStars(ctx, x + 104, 161, view.team.prestige);
    ui.small.drawRight(ctx, view.formation, x + SIDE_W - 10, 164);
    if (view.jersey) {
      // Карточка гостей зеркальна: шкалы ближе к середине и не прячутся под тач-кнопками.
      const bars = side === 0 ? x + 88 : x + 10;
      ctx.drawImage(view.jersey, side === 0 ? x + 14 : x + SIDE_W - 74, 179);
      for (let i = 0; i < 4; i++) {
        const y = 180 + i * 15;
        const value = view.ratings[i];
        (i === 3 ? ui.smallGold : ui.dim).draw(ctx, STAT_LABELS[i], bars, y + 5);
        ui.drawMeterBar(ctx, bars + 32, y, Math.round(value / 10), 10);
        ui.small.drawInt(ctx, value, bars + 142, y + 5);
      }
    } else {
      ui.drawCapsule(ctx, x + SIDE_W / 2 - 56, 202, 112, 24, false);
      ui.smallGold.drawCentered(ctx, 'NO ROSTER', x + SIDE_W / 2, 210);
    }
    const kit = active && this.row === R_KIT;
    const lineup = active && this.row === R_LINEUP;
    ui.drawCapsule(ctx, x + 10, 263, 124, 20, kit);
    (kit ? ui.smallLime : ui.small).drawCentered(ctx, view.kitLabel, x + 72, 269);
    ui.drawCapsule(ctx, x + 144, 263, 124, 20, lineup);
    (lineup ? ui.smallLime : ui.small).drawCentered(ctx, 'MANAGE XI', x + 206, 269);
  }

  private valueFont(selected: boolean): SportFont {
    return selected ? this.ui.smallLime : this.ui.small;
  }

  private renderManagement(ctx: CanvasRenderingContext2D): void {
    const { team, playable } = this.views[this.side];
    const kits = this.kits;
    const plan = playable ? this.planOf(this.side) : null;
    const message = !playable ? 'NO ROSTER' : this.plans.get(team.id) === false ? 'LOAD ERROR' : 'LOADING...';
    this.management.render(
      ctx, plan, this.side, this.side === 0 ? kits.home : kits.away,
      this.side === 0 ? kits.homeKeeper : kits.awayKeeper, message,
    );
  }
}

/** Лига без клубов: карточка пустая, матч начать нельзя. */
function emptyTeam(): TeamSummary {
  const kit = { pattern: 'plain', shirt: '#6c7684', shirtAlt: '#6c7684', shorts: '#3a4450', socks: '#6c7684' } as const;
  return {
    id: '', name: 'NO CLUBS IN DATABASE', shortName: '---', countryId: '', leagueId: null, tier: null,
    prestige: 0, budget: 0, defaultFormation: '4-4-2', ratings: null, homeKit: kit, awayKit: kit,
    rosterStatus: 'pending_import',
  };
}
