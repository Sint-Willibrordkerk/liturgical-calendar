# Liturgical Calendar

Generates the Catholic liturgical calendar of a year under the 1960 Code of
Rubrics (the 1962 Missal): which celebration each day keeps, what it is
commemorated with, which season it falls in and which color its Mass wears.

## Language

Liturgical identifiers — the types of day, the seasons, the ids of
celebrations — are Latin, in the words the rubrics use, written as lowercase
hyphenated slugs. Colors are plain English: they name what a reader shows, not a
rite.

**Season**:
One of the ten stretches the rubrics divide the year into (nn. 71–78), named by
its Latin genitive as in *tempus Adventus*: `adventus`, `nativitatis`,
`epiphaniae`, `per-annum`, `septuagesimae`, `quadragesimae`, `passionis`,
`paschatis`, `ascensionis`, `pentecostes`.
_Avoid_: tide, period, "ordinary time" (a 1969 term)

**Color**:
The color of the vestments a Mass is said in (nn. 117–134): `white`, `red`,
`green`, `violet`, `rose` or `black`.
_Avoid_: albus/ruber and the other Latin names, colour, hue

**Alternative Color**:
A color the rubrics permit in place of the prescribed one of the day's own Mass:
rose on Gaudete and Laetare Sunday (n. 127), and nowhere else. The prescribed
color stays violet. The colors a **Chosen Mass** may take are another matter.
_Avoid_: optional color, secondary color

**Id**:
What a day is, the same in every language: the slug the calendar gives it, such
as `dominica-i-adventus`, which its propers are filed under and its names keyed
on. A feria the calendar names nothing for has none.
_Avoid_: title (for the slug), key, name

**Title**:
What a day is called in a language: the name the language gives its id, or,
where it has none, the **Mass Title**. A day nothing names has no title; its id
still says which day it is.
_Avoid_: id, name (of a day)

**Mass Title**:
What a day's Mass is called: the Latin title of its source, unless the language
calls the Mass otherwise than the day. The Saturday of Our Lady is one day with
a Mass for each part of the year: the day is "Onze Lieve Vrouw op zaterdag",
its Mass in Advent "Onze Lieve Vrouw op zaterdag in de Advent". A Mass is titled
by the id it is filed under, so a day that borrows it says it under the same
title.
_Avoid_: name (of a Mass: the `name` of the propers is the saint's, for the N.
of a common)

**Name**:
What a language calls a thing the calendar identifies: the Dutch "Advent" for
the season `adventus`, "paars" for the color `violet`, a day's **Title**. A
language supplies names; it never changes an identifier.
_Avoid_: label, translation (of an identifier)

**Martyrology**:
The *Martyrologium Romanum*, read at Prime: for each date its date line in the
Roman reckoning, the age of the moon, and the **Elogia**. The Martyrology of a
date is read on the day before it; a day carries the reading of its own date.
_Avoid_: martyrologium as an English word, saints of the day

**Elogium**:
One entry of the Martyrology: where, and how, a saint was born into heaven.
_Avoid_: entry (in prose about the rite), notice, bio

**Movable Announcement**:
What the Martyrology reads before the elogia on a movable day — Septuagesima,
Easter, Christ the King — keyed to the date it is read before.
_Avoid_: movable feast (the announcement is of a day, not always a feast)

**Office**:
The *Officium divinum* of the Breviary: the Hours a day prays — first Vespers
on the evening before, Matins, Lauds, Prime, Terce, Sext, None, Vespers. What
the calendar gives a day of it is its **propers**: the texts the day says of its
own or takes from its common — hymns, antiphons, lessons, responsories,
chapters, versicles — not the Hours assembled.
_Avoid_: breviary (for the texts of a day), divine office in lowercase, liturgy of the hours (a 1971 term)

**Ordo Missae**:
The fixed prayers of the Mass, from the prayers at the foot of the altar to the
Last Gospel, with the day's propers in their places. A day says the Ordo as its
kind of day and its own **Rule** require: with or without Gloria and Credo,
with its Preface, the Communicantes of its season, its dismissal. Its rubrics
are part of it.
_Avoid_: ordinary (for the whole Ordo: the Ordinary is its sung parts), order of Mass, canon (one part of it)

**Rule**:
The lines of a day's `[Rule]` in the sources that change its Ordo — *Gloria*,
*no Credo*, *Benedicamus Domino*, *omit incipit* — published with its Mass as
its `regula` and read by the calendar; never published on the day.
_Avoid_: rubric (a rubric is an instruction in the text)

**Votive Mass**:
A Mass said outside the order of the Office (n. 306), of a mystery of the Lord,
Our Lady, the angels, a saint, or for an occasion (n. 307). It is said as a
votive of the first to fourth class (n. 325), which decides the days it may be
said on. It is said only where asked for: on the days the rubrics give it (the
first Friday, the rogations) or on dates given (a wedding, the Forty Hours).
The day keeps its Office, and is still the day its type says.
_Avoid_: devotional Mass, optional Mass, Missa ad libitum

**Festive Mass**:
The Mass of a feast said on a day that is kept as another (n. 302): one the day
impedes, one it commemorates, or a saint the **Martyrology** names that day. It
is said as on the feast itself, so it is not votive (n. 306).
_Avoid_: optional memorial (a 1969 term), votive (of a saint kept that day)

**External Solemnity**:
The Mass of a feast said again on another day, mostly the Sunday after, for the
good of the faithful (n. 356). It is a votive of the second class, and the one
way a mystery of the Lord's life is said as a votive.
_Avoid_: transferred feast (the feast stays on its day)

**Mass of the Dead**:
A Requiem outside All Souls (n. 390): of a funeral, an anniversary, the daily
Mass. It is of one of four classes, which decides its days as a votive's does,
and it commemorates nothing (n. 391).
_Avoid_: requiem (in identifiers), funeral (for all of them)

**Common**:
A Mass for a kind of saint — a martyr, a virgin — said of a saint the Missal
gives none of his own, with his **Name** for the `N.`.
_Avoid_: template, generic Mass

**Formulary**:
The Mass a Mass takes its texts from, where that is not settled by what it is of:
a **Common**, or for a dead priest the first Mass of All Souls.
_Avoid_: propers (the texts themselves), source

**Chosen Mass**:
The one Mass said on a date out of those the rubrics allow, as somebody chose it.
The calendar weighs the choice and never makes it: a choice the rubrics do not
allow is not said, and the day keeps its own Mass.
_Avoid_: override, custom Mass, alternative

**Local Proper**:
The calendar of a diocese, region, church or congregation, filling the slots
the base calendar leaves for it; it names the color of its own days and is
white where it says nothing. It may name the **local calendars** of the sources
its days are read from — the Netherlands, the archdiocese of Utrecht — which are
searched before the general calendar's.
_Avoid_: diocesan calendar, supplement

**Data Version**:
Which days of the propers a package was generated with: a digest of the days,
which hold keys alone. A language's stores say what those keys mean, so they
are right for the days they were generated with and for no others. The calendar
and every language carry it, and the calendar reads no stores keyed to other
days than its own.
_Avoid_: schema version, format version (it names the days, not their shape)

## Relationships

- Every **Liturgical Day** falls in exactly one **Season**; the season belongs to
  the date, not to the celebration kept on it.
- A day belongs to the season of its office. A vigil Mass that opens the next
  season does not move the day: the Vigil of Pentecost is in `ascensionis` and
  Holy Saturday in `passionis`, whatever their Mass that evening wears.
- Where the rubrics leave a day between seasons, it takes the season of the
  Sunday or feria under it: Trinity Sunday, kept on the First Sunday after
  Pentecost, is in `per-annum`.
- Every **Liturgical Day** wears exactly one **Color**, that of the Mass said.
  A **Commemoration** wears none: it is a collect added to that Mass, not a
  Mass of its own. When a commemorated celebration is chosen as the Mass (n. 302)
  it has a color, and that is the color of that Mass, not of the commemoration.
- A feast of the Lord kept on a Sunday by its own date (n. 17: the Holy Name,
  the Holy Family, the Trinity, Christ the King) takes the place of the Sunday
  and commemorates no Sunday. A feast that merely falls on a Sunday, such as
  All Saints, commemorates it. Either way, the ferias of that week say the
  Sunday's own Mass.
- A **Color** comes from the day's entry in the calendar data where that names
  one, and otherwise from the rubrics' rule: a feast is white, a vigil outside
  paschaltide is violet, any other day wears its **Season**'s. The data names
  only the exceptions (see ADR 0001).
- A **Season** and a **Color** are identifiers and are never translated; each
  language, Latin included, gives them a **Name** beside the identifier. A
  **Title** is already a name and is translated in place.

## Boundaries

- The calendar states what the rubrics prescribe for a day: its celebration,
  its commemorations, its season and the color of its Mass. The Masses that
  *may* be said instead are outside it unless asked for. A **Chosen Mass** takes
  the day's Mass, with a color of its own, never a color on a **Commemoration**.
- What the calendar cannot know of a choice it leaves to whoever chooses: whether
  the Mass owed to the Office is said besides, whether the bishop consents,
  whether the Mass is low, whether a saint is in the Martyrology that day.
- A day has one **Color**, that of its Mass. The rites within a day — the
  Easter Vigil on Holy Saturday, the procession of Palm Sunday, a blessing —
  are not modelled, so Holy Saturday and Palm Sunday are violet.
- The **Office** of a day is its propers. The psalter, the ordinary and the
  rubrics that assemble an Hour from them are the reader's; a part of an Hour
  the day says nothing of is said from the psalter.
- The **Seasons** are the rubrics' ten and nothing finer. Holy Week and the
  Triduum are the last days of `passionis`, recognisable by their ids; the
  octaves show through the day's type. No field names a period within a
  season.

## Flagged ambiguities

- "Tijd door het jaar", the Dutch name of `per-annum`, renders the rubrics'
  own *tempus «per annum»* (n. 78); it is not the 1969 "ordinary time", which
  the identifiers avoid.
- Seasons were named in Latin and colors in English on purpose: a season is a
  liturgical identifier like `type`, a color is a presentation value a consumer
  maps straight to a swatch.
