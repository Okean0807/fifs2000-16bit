/** Главное меню режимов и общие настройки матча. */
import type { ConsoleAudio } from '../../../console/audio';
import { AUDIO_HINTS, AudioPanel } from '../../../console/audioPanel';
import type { InputManager } from '../../../console/input';
import type { CartridgeStorage } from '../../../console/storage';
import { type ButtonHint, MenuNav, type UiKit } from '../../../console/uiKit';
import { UI_BACK, UI_MOVE, UI_SELECT } from '../../../console/uiSounds';
import { VIEW_H, VIEW_W } from '../core/constants';
import { defaultSettings, loadSettings, saveSettings, type Settings, TOGGLES } from '../settings';
import type { MenuFrame } from './frame';
import {
  changeOption, OPTIONS, renderAudio, renderOptions, renderRules, RULES, toggleRule,
} from './settingsPanels';

const MAIN = [
  'FRIENDLY MATCH', 'PENALTY SHOOTOUT', 'SEASON / CAREER', 'TOURNAMENTS', 'GAME SETTINGS', 'EXIT TO CONSOLE',
] as const;
const M_FRIENDLY = 0;
const M_PENALTIES = 1;
const M_SETTINGS = 4;
const M_EXIT = 5;
const SOON: readonly boolean[] = [false, false, true, true, false, false];
const INFO: readonly (readonly [string, string])[] = [
  ['ONE MATCH BETWEEN', 'ANY TWO CLUBS'],
  ['FIVE KICKS EACH,', 'THEN SUDDEN DEATH'],
  ['LEAGUES AND TRANSFERS', 'COMING IN STAGE 4'],
  ['CUPS AND EUROPE', 'COMING IN STAGE 4'],
  ['MATCH, RULES', 'AND SOUND'],
  ['BACK TO THE', 'CARTRIDGE SELECT'],
];
const SETTINGS_ROWS = ['MATCH OPTIONS', 'RULES', 'AUDIO', 'CAMERA', 'BACK'] as const;

const HINTS_MAIN: readonly ButtonHint[] = [
  { button: 'D', key: 'WASD', label: 'SELECT' },
  { button: 'C', key: 'L', label: 'OK' },
  { button: 'B', key: 'K', label: 'TITLE' },
];
const HINTS_SUB: readonly ButtonHint[] = [
  { button: 'D', key: 'WASD', label: 'SELECT / CHANGE' },
  { button: 'C', key: 'L', label: 'OK' },
  { button: 'B', key: 'K', label: 'BACK' },
];
const TITLES = {
  main: 'MAIN MENU', settings: 'GAME SETTINGS', options: 'MATCH OPTIONS', rules: 'RULES', audio: 'AUDIO',
} as const;

type Screen = keyof typeof TITLES;

export type MainAction = 'none' | 'friendly' | 'penalties' | 'title' | 'exit';

export class MainMenu {
  private screen: Screen = 'main';
  private cursor = 0;
  private mainCursor = 0;
  private settingsCursor = 0;
  private readonly nav = new MenuNav();
  private readonly panel: AudioPanel;
  private settings: Settings;

  constructor(
    private readonly ui: UiKit,
    private readonly frame: MenuFrame,
    private readonly audio: ConsoleAudio,
    private readonly storage: CartridgeStorage,
    private readonly showKeys: boolean,
  ) {
    this.panel = new AudioPanel(ui, audio);
    this.settings = loadSettings(storage, defaultSettings());
  }

  /** Вход на экран: настройки могли измениться на паузе матча. */
  open(input: InputManager): void {
    this.screen = 'main';
    this.cursor = this.mainCursor;
    this.settings = loadSettings(this.storage, defaultSettings());
    this.nav.update(input);
  }

  update(input: InputManager): MainAction {
    if (this.screen === 'audio') {
      if (this.panel.update(input)) this.toSettings();
      this.nav.update(input);
      return 'none';
    }
    const { nav, screen } = this;
    nav.update(input);
    const count = screen === 'main' ? MAIN.length
      : screen === 'settings' ? SETTINGS_ROWS.length : screen === 'options' ? OPTIONS.length : RULES.length;
    if (nav.stepY !== 0) {
      this.cursor = (this.cursor + nav.stepY + count) % count;
      this.audio.ui(UI_MOVE);
    }
    const press = input.A.justPressed || input.C.justPressed;
    if (screen === 'main') return this.main(input, press || input.start.justPressed);
    if (screen === 'settings') {
      this.settingsMenu(input, press);
      return 'none';
    }
    if (input.B.justPressed || (press && this.cursor === count - 1)) {
      this.audio.ui(UI_BACK);
      this.toSettings();
      return 'none';
    }
    const step = nav.stepX !== 0 ? nav.stepX : press ? 1 : 0;
    if (step === 0 || this.cursor === count - 1) return 'none';
    this.audio.ui(UI_SELECT);
    if (screen === 'rules') toggleRule(this.settings, this.cursor);
    else changeOption(this.settings, this.cursor, step > 0 ? 1 : -1);
    saveSettings(this.storage, this.settings);
    return 'none';
  }

  private main(input: InputManager, press: boolean): MainAction {
    this.mainCursor = this.cursor;
    if (input.B.justPressed) {
      this.audio.ui(UI_BACK);
      return 'title';
    }
    if (!press) return 'none';
    if (SOON[this.cursor]) {
      this.audio.ui(UI_BACK);
      return 'none';
    }
    this.audio.ui(UI_SELECT);
    if (this.cursor === M_FRIENDLY) return 'friendly';
    if (this.cursor === M_PENALTIES) return 'penalties';
    if (this.cursor === M_EXIT) return 'exit';
    if (this.cursor === M_SETTINGS) {
      this.screen = 'settings';
      this.cursor = this.settingsCursor = 0;
    }
    return 'none';
  }

  private settingsMenu(input: InputManager, press: boolean): void {
    const last = SETTINGS_ROWS.length - 1;
    if (input.B.justPressed || (press && this.cursor === last)) {
      this.audio.ui(UI_BACK);
      this.screen = 'main';
      this.cursor = this.mainCursor;
      return;
    }
    // CAMERA — переключатель прямо в списке.
    if (this.cursor === 3 && (press || this.nav.stepX !== 0)) {
      this.settings.camera = this.settings.camera === 'iso' ? 'side' : 'iso';
      saveSettings(this.storage, this.settings);
      this.audio.ui(UI_SELECT);
      return;
    }
    if (!press) return;
    this.audio.ui(UI_SELECT);
    this.settingsCursor = this.cursor;
    this.screen = this.cursor === 0 ? 'options' : this.cursor === 1 ? 'rules' : 'audio';
    this.cursor = 0;
    if (this.screen === 'audio') this.panel.open(input);
  }

  private toSettings(): void {
    this.screen = 'settings';
    this.cursor = this.settingsCursor;
  }

  render(ctx: CanvasRenderingContext2D): void {
    const { ui, frame } = this;
    ctx.fillStyle = '#0a1416';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    frame.draw(ctx, TITLES[this.screen]);
    switch (this.screen) {
      case 'main': this.renderMain(ctx); break;
      case 'settings': this.renderSettings(ctx); break;
      case 'options':
        renderOptions(ctx, ui, this.settings, this.cursor);
        ui.drawInset(ctx, 414, 72, 200, 244);
        frame.drawCup(ctx, 490, 116);
        ui.gold.drawCentered(ctx, 'EXHIBITION', 514, 196);
        ui.small.drawCentered(ctx, 'USED BY EVERY', 514, 226);
        ui.small.drawCentered(ctx, 'FRIENDLY MATCH', 514, 244);
        break;
      case 'rules':
        renderRules(ctx, ui, frame, this.settings, this.cursor);
        break;
      case 'audio':
        renderAudio(ctx, ui, frame, this.panel);
        break;
    }
    const hints = this.screen === 'main' ? HINTS_MAIN : this.screen === 'audio' ? AUDIO_HINTS : HINTS_SUB;
    ui.drawButtonHints(ctx, hints, this.showKeys);
  }

  private renderMain(ctx: CanvasRenderingContext2D): void {
    const { ui, frame } = this;
    for (let i = 0; i < MAIN.length; i++) {
      const row = 78 + i * 40;
      ui.drawMenuItem(ctx, 70, row, 262, MAIN[i], i === this.cursor);
      if (!SOON[i]) continue;
      ui.drawCapsule(ctx, 280, row + 3, 46, 16, false);
      ui.smallGold.drawCentered(ctx, 'SOON', 303, row + 7);
    }
    ui.drawInset(ctx, 350, 72, 264, 244);
    frame.drawCup(ctx, 458, 92);
    ui.item.drawCentered(ctx, MAIN[this.cursor], 482, 166);
    ui.small.drawCentered(ctx, INFO[this.cursor][0], 482, 206);
    ui.small.drawCentered(ctx, INFO[this.cursor][1], 482, 224);
    if (SOON[this.cursor]) {
      ui.drawCapsule(ctx, 446, 266, 72, 22, false);
      ui.gold.drawCentered(ctx, 'SOON', 482, 272);
    }
  }

  private renderSettings(ctx: CanvasRenderingContext2D): void {
    const { ui, frame, settings } = this;
    ui.drawInset(ctx, 68, 72, 332, 244);
    for (let i = 0; i < SETTINGS_ROWS.length; i++) {
      const row = 88 + i * 46;
      ui.drawMenuItem(ctx, 76, row, 316, SETTINGS_ROWS[i], i === this.cursor);
      if (i === 3) ui.drawSelector(ctx, 310, row, 74, settings.camera === 'iso' ? 'ISO FIFA 98' : 'SIDE TV', i === this.cursor);
    }
    ui.drawInset(ctx, 414, 72, 200, 244);
    frame.drawCup(ctx, 490, 116);
    ui.gold.drawCentered(ctx, 'SAVED', 514, 196);
    ui.small.drawCentered(ctx, 'SETTINGS STAY', 514, 226);
    let on = 0;
    for (let i = 0; i < TOGGLES.length; i++) if (settings.rules[TOGGLES[i]]) on++;
    ui.small.drawCentered(ctx, 'ON THIS DEVICE', 514, 244);
    ui.dim.draw(ctx, 'RULES ON', 478, 276);
    ui.smallGold.drawInt(ctx, on, 546, 276);
  }
}
