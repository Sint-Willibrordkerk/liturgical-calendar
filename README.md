# Liturgical Calendar

Generate a Catholic liturgical calendar in accordance with the 1960 Code of
Rubrics, as promulgated in the 1962 Missal (Traditional Latin Mass /
Extraordinary Form). The rubrics are of 1960 and the books of 1962, which is
why the calendar data is `calendar1962.yml` and the propers are published
under the `1962` rubric.

## Overview

This library generates a complete liturgical calendar for any given year. It supports:

- **Base calendar**: The universal calendar
- **Local propers**: Add the local propers of your diocese or congregation to this repository; see Ultrajectum as an example.
- **Mass propers**: The Introit, readings, chants and prayers of each day,
  generated from Divinum Officium
- **Office propers**: The Breviary's texts of each day, Hour by Hour — hymns,
  antiphons, Matins lessons and responsories, chapters and versicles (opt-in)
- **Translations**: Latin, Dutch and English; see nl or en as an example.

## Installation

The calendar and the propers are published separately: this package holds the
calendar and the days of the propers, which are the same in every language, and
each language holds its words for them — its readings, prayers, chants and the
texts of its Office — and its translations. Install the calendar and the languages you read.

```bash
pnpm add @sint-willibrordkerk/liturgical-calendar @sint-willibrordkerk/liturgical-calendar-la
# or Dutch, or English, or several
pnpm add @sint-willibrordkerk/liturgical-calendar @sint-willibrordkerk/liturgical-calendar-nl
pnpm add @sint-willibrordkerk/liturgical-calendar @sint-willibrordkerk/liturgical-calendar-en
```

A language runs to a few megabytes, so a caller carries only the languages they
ask for.

Keep the calendar and its languages at the same version. The days hold keys and
a language says what the keys mean, so the two are right for each other only
when they were generated together; each carries the version of the days it was
generated with (`dataVersion`), and the calendar throws when it is handed a
language whose texts are keyed to other days, rather than leaving texts out or
saying another day's.

## Usage

### Basic Example

```javascript
import generateCalendar from '@sint-willibrordkerk/liturgical-calendar';
import la from '@sint-willibrordkerk/liturgical-calendar-la';

// Generate calendar for 2026
const calendar = generateCalendar({ year: 2026, languages: [la] });

// Access a specific day
const january1 = calendar[1][1]; // January 1st
console.log(january1.id); // "in-circumcisione-domini"
console.log(january1.title); // "In Circumcisione Domini"
console.log(january1.mass.introitus); // the Introit, in Latin
```

Every day the calendar names has an `id`, the same in every language, to
compare and look up by. Its `title` is what the language calls it — or, where
the language has no name for the day, the title of its Mass — and is absent
where nothing names it.

The Mass has a `title` of its own: the Latin title of its source, unless the
language calls the Mass otherwise than the day. The Saturday of Our Lady is one
day with a Mass for each part of the year:

```javascript
const saturday = calendar[11][28]; // 28 November 2026, in Dutch
console.log(saturday.title); // "Onze Lieve Vrouw op zaterdag"
console.log(saturday.mass.title); // "Onze Lieve Vrouw op zaterdag vanaf Zondag Trinitate tot de zaterdag voor de eerste zondag van de Advent"
```

A language calls a day and its Mass apart by giving both titles under the day's
id in its translations:

```yaml
maria-in-sabbato-in-tempore-adventus:
  title: Onze Lieve Vrouw op zaterdag
  mass: Onze Lieve Vrouw op zaterdag in de Advent
```

Called without a language the calendar is still generated — the days fall where
they fall, each with its id — but no day carries a Mass or a title.

### Options

`generateCalendar` takes one object, every field of it optional:

- `year` (number): The year for which to generate the calendar; this year by
  default.
- `propers` (string[]): Array of proper names to include (e.g., `['neerlandia/ultrajectum', 'fsspx']`)
- `languages` (Language[]): Language packages —
  `@sint-willibrordkerk/liturgical-calendar-la`, `…-nl`, `…-en` — imported and passed
  in. The first supplies the words of the Mass propers and the names of the
  days; the rest say a text where the first has none; see
  [Several languages](#several-languages). Omit it for the bare calendar, whose
  days have no Mass.
- `martyrologium` (boolean): give each day the Roman Martyrology; see
  [The Martyrology](#the-martyrology).
- `officium` (boolean): give each day the propers of its Office; see
  [The Office](#the-office).
- `ordo` (boolean, or `{ sollemnis: true }`): give each day the Ordo Missae,
  the fixed prayers of its Mass; see [The Ordo Missae](#the-ordo-missae).
- `votiveMasses` (VotiveMassRequest[]): the votive Masses said, on the days
  the rubrics give them or on dates of your own; see
  [Votive Masses](#votive-masses).
- `masses` (DatedMassChoice[]): the Mass chosen for a date in place of the
  day's, of any kind the rubrics allow; see
  [Choosing the Mass of a day](#choosing-the-mass-of-a-day).

### With Local Propers

```javascript
import nl from '@sint-willibrordkerk/liturgical-calendar-nl';

// Generate calendar with local propers (e.g., Utrecht diocese)
const calendar = generateCalendar({ year: 2026, propers: ['neerlandia/ultrajectum'], languages: [nl] });

// November 7th will show local feast
const november7 = calendar[11][7];
console.log(november7.title); // "H. Willibrordus" (in Dutch)
```

### Several languages

A language may have no words for a text a day refers to. Divinum Officium has
no Dutch for the days of a local calendar, for one, so the Dutch Mass of
7 November, the feast of H. Willibrordus, has no collect, epistle, secret or
postcommunion. With one language such a text is left out. Pass a list and it is
said in the next language that has it:

```javascript
import la from '@sint-willibrordkerk/liturgical-calendar-la';
import nl from '@sint-willibrordkerk/liturgical-calendar-nl';

const calendar = generateCalendar({ year: 2026, propers: ['neerlandia/ultrajectum'], languages: [nl, la] });

const { mass } = calendar[11][7];
mass.oratio;   // the Latin collect
mass.fallback; // { oratio: 'la', lectio: 'la', secreta: 'la', ... }
```

The first language is the one asked for: the translations, such as the names of
the seasons and colors, are its own. The others say what it lacks, the first that
has it first. That reaches the Mass, the [Office](#the-office) and the
[Martyrology](#the-martyrology) alike, and a calendar of `[nl, la]` reads Latin
where the Dutch package has no Martyrology at all.

Whatever is said in another language is named in a `fallback` on the part that
holds it, each by the code of the language it was said in, so a site can label
it. It is absent where everything is in the first language:

- the Mass: `mass.fallback`, by section (`oratio`, `lectio`, …);
- the Office: `officium.fallback` for the collect, and on each Hour and each
  part that holds others, by field: `officium.laudes.fallback` is
  `{ capitulum: 'la', benedictus: 'la' }`, and a lesson of Matins carries
  `{ lectio: 'la' }`;
- the Martyrology: `martyrologium.fallback`, by field (`titulus`, `elogia`,
  `lunaName`, `mobile`, `conclusio`). A date is read whole from the first
  language that prints it; only what that one lacks is taken from the next.

Every language is a package the caller imports: the Dutch package carries no
Latin.

### Votive Masses

A votive Mass is said outside the order of the Office (n. 306 of the general
rubrics of the Missal), as a devotion or for an occasion, so none is said unless
you ask for it. Ask by id, for the days the rubrics give it:

```javascript
generateCalendar({
  year: 2026,
  languages: [la],
  votiveMasses: [
    'sacratissimi-cordis-domini-nostri-jesu-christi', // every first Friday
    'immaculati-cordis-beatae-mariae-virginis', // every first Saturday
  ],
});
```

Or give the dates it is said on, and the class it is said as, where the
occasion decides them, as a wedding, the Forty Hours or a patronal feast does:

```javascript
votiveMasses: [
  { id: 'pro-sponso-et-sponsa', dates: ['2026-06-13'] },
  { id: 'sanctissimi-sacramenti', liturgicalClass: 2, dates: ['2026-03-12', '2026-03-13'] },
  { id: 'in-anniversario-electionis-seu-consecrationis-episcopi', dates: ['21-09'] },
  { id: 'domini-nostri-jesu-christi-summi-et-aeterni-sacerdotis', weekday: 'sabbato' },
]
```

A request is an id alone, or an object with:

- `id`: a votive of the catalogue below, or the id of any feast whose Mass is
  said as a votive (nn. 308b, 309, 310a, 311), such as
  `apostolorum-petri-et-pauli` or `angelorum-custodum`. A feast's Mass is said
  in that feast's color.
- `liturgicalClass` (1–4): the class it is said as (n. 325). It must be one the
  votive may be said as. Without it, the catalogue's own class is used, or the
  fourth for a feast's Mass (n. 388).
- `dates`: the dates it is said on, in place of the days the rubrics give it.
  `'DD-MM'` holds in every year, as the calendar writes a date. `'YYYY-MM-DD'`
  or a `Date` holds in that year only. `{ date: 'easter', difference: n }` is
  counted from Easter, and `'advent'` from the First Sunday of Advent.
- `weekday`: for a votive said on the first of a weekday each month, or every
  week, another weekday than the catalogue's. The Eternal High Priest may be
  said on the first Thursday or the first Saturday (n. 385a).

The class decides which days a votive may be said on:

| Class | Said on days of | Never on | Admits |
| --- | --- | --- | --- |
| 1st (n. 328) | any class | nos. 1–8 of the table of precedence: Christmas, Easter, Pentecost, the triduum, the first-class feasts of the Lord, the Immaculate Conception and the Assumption, the vigil and octave day of Christmas, the first-class Sundays, Ash Wednesday and Holy Week, All Souls | privileged commemorations only |
| 2nd (n. 341) | 2nd, 3rd, 4th class | — | one commemoration |
| 3rd (n. 384) | 3rd, 4th class | — | two |
| 4th (n. 387) | 4th class only | — | two |

On a day that doesn't admit it, the votive isn't said and the day keeps its own
Mass. This is never an error. The collect of an impeded votive of the first or
second class is then in the day's `collects`, to be said with the day's own under
one conclusion (nn. 318, 330c, 343c, 380); the Ordo does not say it. If two votives fall on one day, the higher class
is said; within the same class, the one listed first. Where the votive is said, its
id, title, class, color and Mass take the day's place. `votive` is `true`, and
`type` stays that of the day, whose Office is still said. The day is
commemorated as any day given way is (nn. 106–114), within what the votive's
class admits. Only a day of the same Person or saint is not (n. 317): on a day of
the first or second class such a votive isn't said at all, and on a day of the
third or fourth neither commemorates the other. The Ordo says the Gloria and the Credo as the
votive's class requires (nn. 330a, 343a, 386a, 389), not as the borrowed feast
does.

The catalogue (`assets/votive.yml`) holds the votives the rubrics name:

| id | Class | Days | Rubric |
| --- | --- | --- | --- |
| `sacratissimi-cordis-domini-nostri-jesu-christi` | 3 (or 4, 2, 1) | first Friday | 385b |
| `immaculati-cordis-beatae-mariae-virginis` | 3 (or 4, 2, 1) | first Saturday | 385c |
| `domini-nostri-jesu-christi-summi-et-aeterni-sacerdotis` | 3 (or 4, 2, 1) | first Thursday | 385a |
| `sanctorum-angelorum` | 4 (or 2, 1) | every Tuesday | 310b |
| `joseph-sponsi-beatae-mariae-virginis`, `sanctorum-apostolorum-petri-et-pauli`, `omnium-sanctorum-apostolorum` | 4 (or 2, 1) | dates given | 311 |
| `rogationum` | 2 | 25 April, and the three days before the Ascension | 346 |
| `solemnitas-externa-sacratissimi-cordis-domini-nostri-jesu-christi` | 2 | third Sunday after Pentecost | 358a |
| `solemnitas-externa-sanctissimi-rosarii-beatae-mariae-virginis` | 2 | first Sunday of October | 358b |
| `sanctissimae-trinitatis`, `sanctissimi-nominis-jesu`, `pretiosissimi-sanguinis-domini-nostri-jesu-christi`, `domini-nostri-jesu-christi-regis`, `sanctae-crucis`, `passionis-domini-nostri-jesu-christi`, `sanctae-familiae-jesu-mariae-joseph`, `spiritus-sancti` | 4 (or 2, 1) | dates given | 308a |
| `sanctissimi-sacramenti` | 4 (or 3, 2, 1) | dates given: 2 for the Forty Hours, 1–3 at a Eucharistic congress | 308a, 335–353 |
| `beatae-mariae-virginis` | 4 (or 2, 1) | dates given | 309a |
| `in-dedicatione-ecclesiae` | 1 | dates given: the consecration of a church | 329a, 331 |
| `in-anniversario-coronationis-papae`, `in-anniversario-electionis-seu-consecrationis-episcopi` | 2 | dates given | 362 |
| `pro-re-gravi` | 2 | dates given | 366 |
| `pro-fidei-propagatione` | 2 (or 4) | dates given | 369 |
| `pro-sponso-et-sponsa` | 2, never on a Sunday | dates given | 378–381 |
| `in-anniversario-nuptiarum` | 2, never on a Sunday | dates given | 382 |
| `contra-persecutores-ecclesiae`, `pro-ecclesiae-unitate`, `tempore-belli`, `pro-pace`, `tempore-mortalitatis`, `pro-remissione-peccatorum`, `pro-peregrinantibus-et-iter-agentibus`, `pro-infirmis`, `ad-postulandam-gratiam-bene-moriendi`, `pro-quacumque-necessitate`, `pro-eligendo-summo-pontifice`, `pro-gratiarum-actione` | 4 (or 2) | dates given | 129, 313 |

Other occasions the rubrics name take one of these Masses, or a feast's, at the
class they give. Give the class with the dates. Examples: the external
solemnity of a patron or titular feast (n. 360), the blessing of a church
(n. 345), an extraordinary celebration (n. 340) or a parish occasion
(nn. 371–372). These are all of the second class, or the first for the sung
Mass of n. 340.

Not done yet:

- **Missing Mass texts.** Divinum Officium holds the votive Masses of the
  Passion, St Joseph (outside paschaltide), Our Lady by season and the Pope's
  coronation, and no others the Missal gives a text of its own. These days carry
  the votive's id but no Mass: the Eternal High Priest, the Holy Spirit, the
  angels, Ss Peter and Paul, all the Apostles, the dedication, the wedding Mass,
  the bishop's anniversary, the Mass for a grave matter, and those for various
  occasions but the propagation of the faith.
- **Anniversaries.** Those of the Pope and the bishop are not moved when impeded
  (n. 363).
- **Rogations in the Easter octave.** The greater litany is not moved when
  25 April falls within the Easter octave.

### Choosing the Mass of a day

On most days the rubrics leave a priest a choice of Mass. `massesOn` lists what
may be said on a date, `checkMass` says whether one Mass may be, and why not, and
`generateDay` gives the day with the Mass chosen. A site can have an editor
choose, and show only what was chosen:

```javascript
import generateCalendar, { generateDay, massesOn, checkMass } from '@sint-willibrordkerk/liturgical-calendar';

const propers = ['neerlandia/ultrajectum', 'fsspx'];
const languages = [nl, la];

// 14 April 2027, St Lidwina in Utrecht, who impedes St Justin.
massesOn({ date: '2027-04-14', propers, languages }).masses;
// [ { kind: 'day', id: 'liduinae-virginis', ... },
//   { kind: 'festive', id: 'justini-martyris', rubric: '302a', colors: ['red'], ... },
//   { kind: 'votive', id: 'sanctissimae-trinitatis', liturgicalClasses: [2, 1], ... }, ... ]

const mass = { kind: 'festive', id: 'justini-martyris' };
checkMass({ date: '2027-04-14', mass, propers }); // { allowed: true }
generateDay({ date: '2027-04-14', mass, propers, languages, ordo: true });
```

A year takes the same choices, each with its date:
`generateCalendar({ year: 2027, propers, languages, masses: [{ date: '2027-04-14', ...mass }] })`.
A choice for a date goes before the year's `votiveMasses`.

The `kind` of a choice:

| `kind` | What it is | When | Rubric |
| --- | --- | --- | --- |
| `day` | the day's own Mass, or one of the three of Christmas and All Souls | always | 270, 403 |
| `festive` | a feast impeded that day; a saint of the Martyrology | one of the third class on a feast of the third class; any commemorated, or in the Martyrology, on a day of the fourth | 302, 303 |
| `votive` | a votive of the catalogue above, a feast's Mass, or a saint's | as its class admits | 306–389 |
| `solemnity` | the external solemnity of a feast of the first or second class | as a votive of the second class | 356–361 |
| `dead` | a Mass of the dead (`assets/defunctorum.yml`) | as its class admits | 390–423 |

The other fields of a choice, all optional but `id`, or for a saint `formulary`:

- `id`: the Mass, one that `massesOn` lists.
- `liturgicalClass`: the class a votive is said as, of its `liturgicalClasses`: the
  first of them where absent.
- `color`: another color, where the rubrics leave one: rose on Gaudete and
  Laetare, the day's color for a votive of the fourth class (n. 323), violet on
  All Souls during exposition.
- `formulary`: the Mass its texts are taken from, where that is open: for a
  priest who has died the first Mass of All Souls (n. 394), for a saint without a
  Mass one of the `commons` that `massesOn` lists (nn. 305, 315), and for a saint
  whose Mass the package does not hold one of the commons among its
  `formularies`.
- `saint`: for a saint said by a common, by language code, the `name` its prayers
  say for the `N.`, in the case they need, and for one without an `id` the
  `title` the Mass is called by:
  `{ title: { nl: 'H. Blasius' }, name: { nl: 'Blasius', la: 'Blásii' } }`.

The day then has `chosen`, the kind of Mass said. Its `id`, `title`, class, color
and Mass are the chosen one's, and what the day was is among its
`commemorations`, except in a Mass of the dead, which has none (n. 391). A choice
the rubrics do not allow is not said: the day keeps its own Mass, has no `chosen`,
and nothing throws. `checkMass` gives the `reason`:

| `reason` | |
| --- | --- |
| `unknown` | there is no such Mass |
| `mystery` | a mystery of the life of the Lord or of Our Lady, which is never votive (nn. 308, 309) |
| `class` | it may not be said as that class |
| `day` | the day does not admit it |
| `same-person` | the day is of the same Person or saint, and of the first or second class (n. 317) |
| `festive` | the day commemorates that saint, whose Mass is festive and not votive (n. 306) |
| `formulary` | its texts may not be taken from that Mass |
| `color` | it may not be said in that color |

Some conditions the calendar cannot know, and leaves to whoever chooses: that the
Mass owed to the Office is said besides (nn. 304, 326, 393), that the bishop
consents (nn. 366, 371), that a Mass in the day's color is a low Mass (n. 323),
that the saint is in the Martyrology that day (n. 302c), and that the Mass is
applied for the dead it is said for (nn. 411, 421).

A Mass whose texts the sources do not hold may still be chosen; `massesOn` marks
it with `texts: false` on its formulary. Besides the votives above, these are the
Masses on the day of death or burial and on its anniversary, and those of some
saints who are only commemorated, whose file in the source holds the Mass of the
greater feast of their day. For these saints the commons are offered instead.

### Calendar Structure

The returned calendar is a nested object:

```typescript
type Calendar = Record<
  number, // month (1-12)
  Record<
    number, // day (1-31)
    LiturgicalDay | undefined
  >
>;

type Commemoration = {
  id?: string; // what the day is: a slug, the same in every language
  title?: string; // what the language calls it, where anything names it
  type: "dominica" | "feria" | "vigilia" | "festum" | "octava";
  liturgicalClass: 1 | 2 | 3 | 4;
  mass?: RawMassProper; // where the language says something of it
};

type LiturgicalDay = Commemoration & {
  season: Season;
  color: Color;
  alternativeColor?: Color;
  seasonName?: string;
  colorName?: string;
  alternativeColorName?: string;
  votive?: boolean; // true where a votive Mass asked for is said
  chosen?: "day" | "festive" | "votive" | "solemnity" | "dead"; // where a Mass was chosen
  commemorations?: Commemoration[]; // absent where there are none
  collects?: Commemoration[]; // of a votive the day impedes (n. 318)
  martyrologium?: Martyrologium;
  officium?: Officium;
  ordo?: OrdoMissae;
};
```

A day has a key only for what it has: one without a Mass in the language has no
`mass`, and one that commemorates nothing has no `commemorations`.

### Seasons and Colors

Every day carries the season it falls in and the color its Mass wears, as the
1960 rubrics divide the year (nn. 71–78) and assign the vestments (nn. 117–134).

```javascript
const gaudete = calendar[12][13]; // the Third Sunday of Advent, 2026
console.log(gaudete.season); // "adventus"
console.log(gaudete.color); // "violet"
console.log(gaudete.alternativeColor); // "rose"
```

The seasons are named as the rubrics name them:

| `season`        | From                        | To                                  |
| --------------- | --------------------------- | ----------------------------------- |
| `adventus`      | First Sunday of Advent      | Vigil of the Nativity               |
| `nativitatis`   | Christmas Day               | 5 January                           |
| `epiphaniae`    | Epiphany                    | 13 January                          |
| `per-annum`     | 14 January                  | Saturday before Septuagesima        |
| `septuagesimae` | Septuagesima Sunday         | Shrove Tuesday                      |
| `quadragesimae` | Ash Wednesday               | Saturday before Passion Sunday      |
| `passionis`     | Passion Sunday              | Holy Saturday                       |
| `paschatis`     | Easter Sunday               | Vigil of the Ascension              |
| `ascensionis`   | Ascension                   | Vigil of Pentecost                  |
| `pentecostes`   | Pentecost                   | Saturday in the octave of Pentecost |
| `per-annum`     | Trinity Sunday              | Saturday before Advent              |

The colors are `white`, `red`, `green`, `violet`, `rose` and `black`. The color
is that of the Mass said; a commemoration carries none, being a collect added to
that Mass rather than a Mass of its own. `alternativeColor` is set only on
Gaudete and Laetare Sunday, where rose may be worn in place of violet.

`season` and `color` are identifiers and never change with the language. The
language names them beside the identifier, in `seasonName`, `colorName` and
`alternativeColorName` — "Advent" and "paars" in Dutch, "Tempus Adventus" and
"violaceus" in Latin — and without a language those fields are absent.

A day's color comes from its entry in the calendar data where that names one,
and otherwise from a rule: a feast is white, a vigil outside paschaltide is
violet, and any other day — a Sunday, a feria, a day of an octave — wears the
color of its season. So the calendar data names only the exceptions: the
martyrs, the apostles and evangelists, and the feasts of the Cross and the
Precious Blood are marked `red`; Good Friday and All Souls `black`; the Vigil of
Pentecost `red`; the September Ember days `violet`.

Holy Saturday is given to Passiontide and wears violet; the Mass of the Easter
Vigil, celebrated that night, is white.

### The Martyrology

Ask for it and each day carries the Roman Martyrology printed under its date,
as the 1960 rubrics have it:

```javascript
const calendar = generateCalendar({ year: 2026, languages: [la], martyrologium: true });
const reading = calendar[1][21].martyrologium;
console.log(reading.titulus); // "Duodécimo Kaléndas Februárii"
console.log(reading.lunaName); // "Luna secúnda"
console.log(reading.elogia[0]); // "Romæ pássio sanctæ Agnétis, …"
```

```typescript
type Martyrologium = {
  titulus: string; // the date in the Roman reckoning
  luna?: number; // the age of the moon, 1–30
  lunaName?: string; // as the language says it
  mobile?: string[]; // the announcement of a movable day, read first
  elogia: string[]; // the entries, in the order they are read
  conclusio?: { versus: string; responsum: string };
};
```

The Martyrology of a date is **read the day before**, at Prime: the reading on
the 21st of January above is the one said on the 20th. A day carries the
reading of its own date so that the entries stay with the saints' day; whoever
reads it, reads it a day early. So Easter's *Hac die quam fecit Dóminus*, said on
Easter Sunday before the Martyrology of the Monday, is in the Monday's
`mobile`.

The text is Divinum Officium's. The age of the moon is reckoned from the
Martyrology's own tables, for the years they cover (1582–2299); in a leap year
the 24th and 25th of February are both *Sexto Kaléndas Mártii*, with the same
moon. Rubrics addressed to the reader — *Hic vox elevatur…* — are left out of
the text.

The Martyrology is in Latin and English: Divinum Officium has no Dutch one, so
a Dutch calendar asked for it carries none. The English is the translation
Divinum Officium prints — *Upon the 21st day of January, were born into the
better life* — and its date line names the date in English rather than the
Roman reckoning. It adds about half a megabyte to each package that has it and
a few kilobytes to each day, which is why it is left out unless asked for.

### The Ordo Missae

Ask for it and each day carries the fixed prayers of its Mass, from the prayers
at the foot of the altar to the Last Gospel, as that day says them, with its
propers in their places:

```javascript
const calendar = generateCalendar({ year: 2026, languages: [nl, la], ordo: true });
const ordo = calendar[12][8].ordo;
console.log(ordo.map((part) => part.titulus)); // ["Incipit", "Introitus", "Kyrie", …, "Conclusio", "Orationes Leonis XIII"]
```

```typescript
type OrdoMissae = OrdoPars[];
type OrdoPars = { titulus?: string; segmenta: OrdoSegmentum[]; fallback?: Fallback };
type OrdoSegmentum =
  | { lineae: OrdoLinea[]; fallback?: Fallback } // the Ordo's own words
  | { proprium: string }; // the day's proper of that section, in `mass`
type OrdoLinea =
  | { rubrica: string } // what the priest does
  | { titulus: string } // a heading within a part: "Gloria", "Secreta"
  | { verba: string } // the words of consecration
  | { text: string; persona?: "V" | "R" | "S" | "M" | "D" | "O" };
```

The day settles which parts are said: the Gloria and the Credo, the Preface
(the Mass's own, or its season's), the Communicantes and Hanc igitur of
Christmas, the Epiphany, Easter, the Ascension and Pentecost, the dismissal,
a Requiem's changes, and what Passiontide leaves out. It does so by the
rubrics' rule for its kind of day, and by its own rule where the sources give
one. A rubric within a text stands in parentheses, and `✠` marks the sign of
the cross.

It is a low Mass, with the prayers after it, unless `{ sollemnis: true }` asks
for a solemn one, with incensation and the Asperges on Sundays. Every language
gives the same segments in the same order, so a translation can be set beside
the Latin. Good Friday and the Easter Vigil are rites of their own, and carry
none.

### The Office

Ask for it and each day carries the propers of its Office — what the Breviary
gives the day of its own, or takes from its common — Hour by Hour:

```javascript
const calendar = generateCalendar({ year: 2026, languages: [la], officium: true });
const agnes = calendar[1][21].officium;
console.log(agnes.laudes.benedictus.text); // "Ecce, quod concupívi, * jam vídeo: …"
console.log(agnes.matutinum.nocturni[1].lectiones[0].lectio.ref); // "Liber 1, post initium"
console.log(agnes.vesperae.hymnus.strophae[0][0]); // "Jesu, coróna Vírginum,"
```

```typescript
type Officium = {
  primaeVesperae?: Vesperae; // said on the evening before
  matutinum?: {
    invitatorium?: Antiphona;
    hymnus?: Hymnus;
    psalmodia?: Psalmodia;
    nocturni?: { versus?: Versus; lectiones: LectioMatutini[] }[];
    legenda?: Reading; // the saint's legend in one lesson
  };
  laudes?: { psalmodia?; capitulum?; hymnus?; versus?; benedictus?: Antiphona };
  prima?: { lectioBrevis?: Capitulum };
  tertia?: HoraMinor; // { capitulum?, responsorium?, versus? }
  sexta?: HoraMinor;
  nona?: HoraMinor;
  vesperae?: Vesperae; // { psalmodia?, capitulum?, hymnus?, versus?, magnificat? }
  oratio?: { text: string; closure: string };
};

type Antiphona = { text: string }; // its * marks where the choir takes up the intonation
type Psalmodia = { antiphonae: ({ text?: string; psalmus?: string } | Versus)[] };
type Hymnus = { strophae: string[][]; doxologia?: string[] };
type Capitulum = { ref?: string; text: string };
type Responsorium = { responsum: string; versus: string; repetitio?: string; gloria?: string };
type Versus = { versus: string; responsum: string }; // in the Easter octave an Antiphona ({ text }) stands where it is said
type LectioMatutini = { numerus: number; lectio: Reading | Homilia; responsorium?: Responsorium };
type Homilia = { ref?: string; text: string; evangelium: Reading }; // the homily, and the Gospel it expounds
```

These are the **propers**, not the Hours assembled. The psalms, the ordinary and
the rubrics that put an Hour together are left to the reader, and an Hour, or a
part of one, the day says nothing of is said from the psalter: a feast of the
third class gives its Lauds no antiphons, and says the psalms of the day of the
week. Where the day gives second Vespers no antiphons, hymn, versicle or
antiphon at the *Magnificat* of their own, they are first Vespers'. The chapter
of Lauds is said at Terce, and at Vespers where they have none of their own.

A text is published only as the shape its type declares. One the sources leave
as the lines they could not make sense of, or with a directive of Divinum
Officium unresolved in it, says nothing, and its Hour is said from the psalter
like any other the day does not give. The *Te Deum* closing the last lesson of
Matins is the reader's: the lesson ends without it.

What the propers cannot yet say:

- **Ferias with no id** — most ferias of the year — have no Office: the
  lessons of the occurring Scripture are not yet laid on them, and their collect
  is the Sunday's (`mass.oratio`).
- **The resumed Sundays** after Pentecost have none either.
- **Alleluias** are as the sources print them; the ones paschaltide adds are
  the reader's to add.
- **Commemorations** carry no Office of their own.

The text is Divinum Officium's. A language has the Office its sources translate:
the English Breviary covers every day the Latin does, but Divinum Officium's
Dutch Breviary is far from complete, so a Dutch calendar asked for it carries
the Office of about half the days, often only in part. The Office adds a few
megabytes to the Latin and English packages and a few kilobytes to each day,
which is why it is left out unless asked for.

### Colors in Local Propers

A day in a local proper is white unless it says otherwise. Give a martyr's day
its color beside its id:

```yaml
dioecesis-3:
  15-07: plechelmi-episcopi-et-confessoris
  18-07: { id: frederici-episcopi-et-martyris, color: red }
```

### The Propers of a Local Calendar

Divinum Officium keeps the days of some places in local calendars of their own.
A local proper is filed as the sources file its calendar, slugified:
`assets/propers/neerlandia/ultrajectum.yml` is their `Neerlandia/Ultrajectum`,
and is asked for as `neerlandia/ultrajectum`.

The proper's own days look for their propers in that local calendar before the
general ones. The days of the base calendar keep their own, with or without the
proper: a local calendar may file a different saint under the same name. Only
the local calendars a local proper reads are published: today the archdiocese
of Utrecht.

## Development

### Building

```bash
pnpm install
pnpm build            # the calendar
pnpm build:languages  # the language packages
```

The propers are generated from [Divinum
Officium](https://github.com/DivinumOfficium/divinum-officium) rather than kept
in this repository. [`convert-do/source.json`](convert-do/source.json) names the
commit they are generated from, so that what is published can be generated
again and comes out the same. To rebuild them, point `DIVINUM_OFFICIUM_BASE` (in
`.env`) at a checkout of that commit and run:

```bash
pnpm pipeline
pnpm copy-mass-propers
```

The pipeline refuses a checkout at another commit, or one with changes that are
not committed. To take newer sources, check them out, run `pnpm pipeline
--unpinned --force` to see what they change, and write their commit in
`convert-do/source.json`.

### Testing

```bash
pnpm test        # vitest, watching
pnpm typecheck
pnpm knip
```

The tests that read the generated propers (`*.published.test.ts`) are skipped
where the propers have not been generated. CI generates them from the pinned
commit on every pull request, so there they always run.

### Releasing

The calendar and the language packages are released together, at one version: a
language says what the keys of the calendar's days mean, so the two are only
right for each other when they come from the same build. Set the version in
every `package.json` (`node scripts/package-versions.mjs` checks they agree),
merge, and push the tag:

```bash
git tag v3.6.0 && git push origin v3.6.0
```

The release workflow generates the propers from the pinned commit, runs the
tests, and stages all the packages on npm. A staged version is not public until
a maintainer approves it with 2FA:

```bash
npm stage list @sint-willibrordkerk/liturgical-calendar
npm stage approve <stage-id> # once for each package
```

It stages through npm's trusted publishing: each package trusts this
repository's `release.yml` to stage publish, with no environment.

Only a commit on main is released: the workflow refuses a tag that is not on
main, and the repository's `Release tags` ruleset lets only admins create, move
or delete a `v*` tag.

### Running

```bash
pnpm start # uses scripts/main.js to generate test_output.yml
```

### Project Structure

```
├── assets/              # What every language shares
│   ├── calendar1962.yml # Base calendar
│   ├── propers/         # Local proper calendars
│   └── mass-propers/    # The days of the propers, Mass and Office, keys only (generated)
├── languages/           # One package per language: what the keys say
│   ├── la/assets/       #   mass-propers/la/, martyrologium/la/ (generated)
│   ├── nl/assets/       #   mass-propers/nl/ (generated), translations/nl/
│   └── en/assets/       #   mass-propers/en/, martyrologium/en/ (generated), translations/en/
├── convert-do/          # The pipeline that generates the propers
│   └── source.json      #   the commit of Divinum Officium it reads
├── src/                 # TypeScript source
├── dist/                # Compiled output
└── scripts/             # Utility scripts
```

## License

MIT

## Author

Sint Willibrordus Stichting
