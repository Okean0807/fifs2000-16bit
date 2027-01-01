/** Атласы шрифтов — ASCII: диакритика снимается, немногие особые буквы заменяются. */
const SPECIAL: Readonly<Record<string, string>> = {
  'ß': 'SS', 'ø': 'O', 'Ø': 'O', 'ł': 'L', 'Ł': 'L', 'đ': 'D', 'Đ': 'D', 'æ': 'AE', 'Æ': 'AE', 'œ': 'OE',
  'ı': 'I', 'þ': 'TH', 'ð': 'D', '’': "'",
};

/** Название или имя для меню: верхний регистр ASCII. */
export function displayName(name: string): string {
  return name
    .replace(/[ßøØłŁđĐæÆœıþð’]/g, (c) => SPECIAL[c])
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}
