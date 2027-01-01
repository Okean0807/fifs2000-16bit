/** Заявка до матча: расстановка игроков по местам схемы и оценки команды. Зовётся по нажатию. */
import { FORMATIONS } from '../sim/formations';
import type { Formation, PlayerData, Position, TeamRatings } from '../types/contracts';
import { playerOverall } from './ratings';

const LINE: Readonly<Record<Position, number>> = { GK: -5, DF: 0, MF: 1, FW: 2 };

/** Оценка игрока на месте `role`: чужое амплуа дешевле, а полевой в воротах считается вратарём. */
export function overallAt(player: PlayerData, role: Position): number {
  if (player.position === role) return playerOverall(player);
  if (role === 'GK') return playerOverall({ ...player, position: 'GK' });
  if (player.position === 'GK') return Math.round(playerOverall({ ...player, position: role }) * 0.6);
  return Math.round(playerOverall(player) * (Math.abs(LINE[player.position] - LINE[role]) === 1 ? 0.92 : 0.85));
}

export function lineupRatings(order: readonly PlayerData[], formation: Formation): TeamRatings {
  const slots = FORMATIONS[formation];
  const sum = [0, 0, 0, 0];
  const count = [0, 0, 0, 0];
  for (let i = 0; i < 11; i++) {
    const { role } = slots[i];
    const value = overallAt(order[i], role);
    const line = role === 'FW' ? 0 : role === 'MF' ? 1 : 2;
    sum[line] += value;
    count[line]++;
    sum[3] += value;
    count[3]++;
  }
  const mean = (i: number): number => (count[i] === 0 ? 0 : Math.round(sum[i] / count[i]));
  return { att: mean(0), mid: mean(1), def: mean(2), ovr: mean(3) };
}

/** Те же 11 под новую схему: каждый по возможности на своё амплуа, порядок внутри амплуа сохранён. */
export function arrange(order: PlayerData[], formation: Formation): void {
  const slots = FORMATIONS[formation];
  const left = order.slice(0, 11);
  const placed: (PlayerData | null)[] = slots.map((slot) => {
    const at = left.findIndex((p) => p.position === slot.role);
    return at < 0 ? null : left.splice(at, 1)[0];
  });
  for (let i = 0; i < 11; i++) order[i] = placed[i] ?? left.shift()!;
}
