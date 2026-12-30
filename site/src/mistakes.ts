/** Every text with its place, such as `opening.headline`. */
function flat(part: unknown, place = ''): [string, unknown][] {
  if (typeof part !== 'object' || part === null) return [[place, part]];
  return Object.entries(part).flatMap(([key, inner]) =>
    flat(inner, place ? `${place}.${key}` : key),
  );
}

/** The marks in a text, in any order. */
const marks = (text: unknown) => (String(text).match(/\$\w+\$|\*\*/g) ?? []).sort().join(' ');

/** What is wrong with a translation, in words for the one who made it. */
export function mistakes(language: string, translation: object, english: object): string[] {
  const texts = new Map(flat(translation));
  const originals = new Map(flat(english));
  const found = [...originals].flatMap(([place, original]) => {
    const text = texts.get(place);
    if (!text || typeof text !== 'string') return `${place} is missing`;
    if (marks(text) !== marks(original))
      return `${place} has to have these marks: ${marks(original) || 'none'}`;
    return [];
  });
  for (const place of texts.keys()) if (!originals.has(place)) found.push(`${place} is not a text`);
  if (!/^[a-z]{2,3}(-([A-Z]{2}|\d{3}))?$/.test(language))
    found.push('the name has to be like pt-BR.json');
  const locale = String(texts.get('language.locale'));
  if (!/^[a-z]+_[A-Z]{2}$/.test(locale) || !locale.startsWith(language.split(/[-_]/)[0]!))
    found.push('language.locale has to be the one of this language, like pt_BR');
  return found.map((mistake) => `src/texts/${language}.json: ${mistake}`);
}
