import type { LauncherSlot } from './console/cartridge';
import { InputManager } from './console/input';
import { setupScreen } from './console/screen';
import { ConsoleShell } from './console/shell';
import { Fifa2000 } from './games/fifa2000';

/** Единственное место, где оболочка встречается с играми: список слотов. */
const slots: readonly LauncherSlot[] = [
  new Fifa2000(),
  { id: 'hockey', title: 'ICE HOCKEY', subtitle: 'COMING SOON', comingSoon: true, emblem: 'puck' },
];

const ctx = setupScreen(document.getElementById('screen') as HTMLCanvasElement);
const touch = matchMedia('(any-pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);

const input = new InputManager();
input.attach(window);
input.attachTouch(document.getElementById('touch') as HTMLElement);

const shell = new ConsoleShell(ctx, input, slots, touch);
shell.start();

// Доступ из консоли браузера и автотестов, в production-сборку не попадает.
if (import.meta.env.DEV) Object.assign(window, { shell });
