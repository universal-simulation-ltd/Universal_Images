// The map's boundary data (src/data/world.json) names countries in English, a
// good many of them shortened ("Dem. Rep. Congo"). The browser knows every
// country's name in every language, so this finds the country's ISO code from
// its English name and asks for the name in the app's language. English keeps
// the data's own name, and so does anything the browser does not know (N.
// Cyprus, Somaliland and a few reefs).

const ALIASES: Record<string, string> = {
  'Vatican': 'VA', 'Marshall Is.': 'MH', 'N. Mariana Is.': 'MP', 'U.S. Virgin Is.': 'VI',
  'United States of America': 'US', 'S. Geo. and the Is.': 'GS', 'Br. Indian Ocean Ter.': 'IO',
  'Saint Helena': 'SH', 'Pitcairn Is.': 'PN', 'Falkland Is.': 'FK', 'Cayman Is.': 'KY',
  'British Virgin Is.': 'VG', 'Turks and Caicos Is.': 'TC', 'Turkey': 'TR', 'Trinidad and Tobago': 'TT',
  'eSwatini': 'SZ', 'S. Sudan': 'SS', 'Solomon Is.': 'SB', 'São Tomé and Principe': 'ST',
  'St. Vin. and Gren.': 'VC', 'Saint Lucia': 'LC', 'St. Kitts and Nevis': 'KN', 'Cook Is.': 'CK',
  'W. Sahara': 'EH', 'Macedonia': 'MK', 'Palestine': 'PS', 'St. Pierre and Miquelon': 'PM',
  'Wallis and Futuna Is.': 'WF', 'St-Martin': 'MF', 'St-Barthélemy': 'BL', 'Fr. Polynesia': 'PF',
  'Fr. S. Antarctic Lands': 'TF', 'Åland': 'AX', 'Eq. Guinea': 'GQ', 'Dominican Rep.': 'DO',
  'Faeroe Is.': 'FO', 'Côte d\'Ivoire': 'CI', 'Dem. Rep. Congo': 'CD', 'Congo': 'CG', 'Macao': 'MO',
  'Hong Kong': 'HK', 'Central African Rep.': 'CF', 'Cabo Verde': 'CV', 'Myanmar': 'MM',
  'Bosnia and Herz.': 'BA', 'Heard I. and McDonald Is.': 'HM', 'Antigua and Barb.': 'AG',
}

let codes: Map<string, string> | null = null

function codeFor(english: string): string | undefined {
  if (!codes) {
    codes = new Map(Object.entries(ALIASES))
    const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })
    for (let a = 65; a <= 90; a++) {
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b)
        const name = names.of(code)
        if (name && !codes.has(name)) codes.set(name, code)
      }
    }
  }
  return codes.get(english)
}

export function countryName(english: string, locale: string): string {
  if (locale.startsWith('en')) return english
  try {
    const code = codeFor(english)
    return (code && new Intl.DisplayNames(locale, { type: 'region' }).of(code)) || english
  } catch {
    return english // an old browser with no Intl.DisplayNames
  }
}
