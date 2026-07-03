const COMMAND_WORDS = [
  'найди',
  'найти',
  'покажи',
  'показать',
  'ищи',
  'искать',
  'добавь',
  'добавить',
  'товар',
  'товары',
  'каталог',
  'в каталоге',
]

export function cleanVoiceSearchQuery(transcript: string) {
  let query = transcript.toLowerCase().replace(/ё/g, 'е')

  for (const word of COMMAND_WORDS) {
    query = query.replace(new RegExp(`(^|\\s)${word}(?=\\s|$)`, 'gi'), ' ')
  }

  return query
    .replace(/[.,!?;:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

