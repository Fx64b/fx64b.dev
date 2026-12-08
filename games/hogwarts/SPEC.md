# Hogwarts - game spec

A castle-school and village builder in the browser, set in the Harry Potter
world. For personal use. The player builds Hogwarts on a cliff above the lake
and grows Hogsmeade in the valley below. Students and villagers live in both
places and walk between them. The school year is the clock. The game is calm
for a long time. Danger comes in small amounts at first, and becomes real only
after a major castle upgrade.

The game starts as a copy of Thornwick (`games/thornwick`). It keeps the
Thornwick look (isometric tiles, buildings drawn in code, painted ground,
weather, day and night) and the Thornwick placing tools.

## 1. Decisions

| Topic          | Decision                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Name           | Working title "Hogwarts". Folder and URL slug: `hogwarts`.                                                                                     |
| Base           | A copy of `games/thornwick`. No shared engine. Fixes in one game are ported by hand to the other.                                              |
| File names     | Keep the Thornwick module names where the job stays the same. This makes it easy to port fixes.                                                |
| Visual style   | The same as Thornwick: 2:1 isometric tiles, sprites drawn pixel by pixel with light on three faces.                                            |
| Places         | One school (on the castle plateau) and one village (Hogsmeade). Both on one map.                                                               |
| Clock          | The school year: three terms and the summer holidays.                                                                                          |
| Houses         | Four houses. The Sorting Hat decides. The player cannot choose a student's house.                                                              |
| Height         | Real terrain height in levels 0 to 3. Drawn raised, with cliff faces.                                                                          |
| Danger         | Phase 1: small, irregular monster visits that cannot destroy buildings. Phase 2: the Dark years, which start after the "Great Castle" upgrade. |
| Rival lords    | Removed. Only one hostile side exists: the Dark side, in phase 2.                                                                              |
| Saves          | None at first, the same as Thornwick. One autosave slot is in "Later" (section 15).                                                            |
| Where it lives | `games/hogwarts`, built into `public/games/`. Unlisted on fx64b.dev (see section 13).                                                          |
| Difficulty     | Thornwick's five levels. Here they change how often monsters come and how hard the Dark side hits.                                             |

## 2. Core loop

1. The player starts with a small hall on the plateau, a station and a few
   cottages in the valley, and some Galleons.
2. In the summer holidays the player builds. There are no students, and work
   goes faster.
3. On 1 September the Hogwarts Express arrives. First-years cross the lake by
   boat. Older students ride the carriages up the road. All go to the Great
   Hall to be sorted.
4. During the terms, students walk between their house tower, the Great Hall
   and their classrooms. The castle layout decides how long these walks are.
5. Villagers work in Hogsmeade. They make the goods that the school needs and
   carry them up to the castle. On Hogsmeade weekends, older students walk
   down to the village and spend money there.
6. At the end of the summer term: exams, results, the House Cup and the
   leaving feast. Students go home by train. Seventh-years graduate. Some
   graduates stay and live in Hogsmeade.
7. The results give reputation and Galleons. More reputation brings more
   first-years next year. The player builds again.

## 3. Time

Thornwick runs one year as four seasons of 150 s. Here one school year is
540 s (9 minutes at normal speed):

| Part            | Length | Season shown | What happens                                                          |
| --------------- | ------ | ------------ | --------------------------------------------------------------------- |
| Autumn term     | 180 s  | Autumn       | Arrival, sorting, lessons, first Quidditch match, Halloween feast     |
| Spring term     | 150 s  | Winter       | Lessons, snow, Christmas (some students stay), second match           |
| Summer term     | 150 s  | Spring       | Lessons, last match, exams in the last 30 s, House Cup, leaving feast |
| Summer holidays | 60 s   | Summer       | No students. Construction is 50% faster. Fees for next year are paid. |

- Day and night still run on their own cycle (`DAYLEN`), as in Thornwick.
  Astronomy lessons happen only at night.
- Each term has two Hogsmeade weekends of 20 s each. A message card tells the
  player before each one.
- The speed buttons from Thornwick stay.

## 4. Map

The map is made from a seed, but it always follows one plan:

```
          mountains
   forbidden forest     |  plateau (castle)  |   mountains
   (deep, unexplored)   |  levels 2 to 3     |
   -------------------- cliff --------------------
          black lake         |  grounds (level 1)
                             |  pitch, greenhouses, hut
   ------- road and viaduct --------------------
          hogsmeade valley (level 0), station, fields, river
```

- **Plateau:** the only place for castle buildings. It rises in levels 2 and
  3 above the lake.
- **Grounds:** level 1, between the castle and the forest. Greenhouses, the
  Quidditch pitch, the gamekeeper's hut and the boathouse go here.
- **Black Lake:** first-years cross it by boat. Grindylows live in it. Lake
  plants (gillyweed) grow at its shore.
- **Forbidden Forest:** wood and potion ingredients. It is hidden at first, the
  same as unexplored land in Thornwick. It opens when the player explores it
  (gamekeeper, Care of Magical Creatures). Deeper parts hold more danger and
  better ingredients.
- **Hogsmeade valley:** level 0. Cottages, shops, farms, the station.
- **Road:** from the station, through the village, up to the castle gates.
  It is about 40 tiles long. People who walk between the two places use it.

Thornwick's growing world (`world.ts`) is reduced: the map has a fixed size.
Only the forest opens step by step.

## 5. Height

Thornwick has no real height. "High ground" is only a flag for hill regions
(`highAt`). This game needs real levels.

- Each tile has a level from 0 to 3.
- A raised tile is drawn 8 px higher on screen for each level.
- Where a tile is higher than the tile in front of it, the painter draws a
  cliff face (rock in the lower levels, castle stone under castle buildings).
- Picking (screen to tile) tests tiles from the highest level down. The first
  tile whose diamond holds the point wins.
- People walk only between tiles of the same level, or across a link:
    - **Stairs** (1 tile, grounds and castle): one level up or down.
    - **Grand Staircase** (2x2, castle only): links all castle levels. See 9.
    - **Viaduct** (dragged, like a Thornwick wall): crosses a ravine at one level.
- A building on a higher level has more reach (+1 tile for each level above
  the grounds) and lets the player see further.
- The Potions classroom must be on the lowest castle level (the dungeons).
  The Astronomy Tower must be on the highest.

Height is the largest change to the renderer. Phases 1 to 4 run on flat
ground. Height comes in phase 5 (section 14).

## 6. Buildings

Sizes are in tiles. "Castle" means it must be on the plateau and touch a
corridor or another castle building (the same rule as Thornwick's `conn`).

### 6.1 Castle

| Building            | Size | Job                                                                                         |
| ------------------- | ---- | ------------------------------------------------------------------------------------------- |
| Great Hall          | 2x2  | The core (Thornwick's keep). Meals, sorting, feasts. Three tiers (see 6.4).                 |
| Corridor            | 1    | Dragged. Joins up like Thornwick walls. Links castle buildings.                             |
| Tower               | 1    | Placed on a corridor. Tall. More sight.                                                     |
| House tower (x4)    | 2x2  | Beds and common room for one house. Two upgrade steps add beds.                             |
| Classroom           | 1    | One per subject: Charms, Transfiguration, History of Magic, Divination.                     |
| Potions dungeon     | 1    | Lowest castle level only. Uses potion ingredients.                                          |
| Defence classroom   | 2x2  | Trains duellists. Needed for defence in phase 2.                                            |
| Astronomy Tower     | 1    | Highest level only. Night lessons. Large sight.                                             |
| Library             | 2x2  | Reach: classrooms in reach get better exam results. Uses books.                             |
| Hospital Wing       | 2x2  | Heals hurt students. Uses potions. Reach.                                                   |
| Kitchens            | 2x2  | Must touch the Great Hall. House-elves turn food into meals.                                |
| Owlery              | 1    | Sends letters. Its size sets how many first-years can be invited.                           |
| Staff rooms         | 1    | Beds for teachers. Each classroom needs one teacher.                                        |
| Grand Staircase     | 2x2  | Links castle levels. Moving staircases (see 9).                                             |
| Room of Requirement | 1    | One only, late. A secret way to the Hog's Head. Used to take young students out in phase 2. |

### 6.2 Grounds

| Building         | Size | Job                                                                              |
| ---------------- | ---- | -------------------------------------------------------------------------------- |
| Castle gates     | 1    | The road enters the grounds here. Upgrade to stone. Part of the ward line later. |
| Boathouse        | 1    | On the lake shore. Without it, first-years arrive late and unhappy.              |
| Greenhouse       | 2x2  | Herbology lessons. Grows herbs (potion ingredients).                             |
| Pumpkin patch    | 2x2  | Food. Thornwick's farm.                                                          |
| Gamekeeper's hut | 1    | Opens the forest step by step. Drives off small monsters (see 10.1).             |
| Creature paddock | 2x2  | Care of Magical Creatures lessons. Gives wand cores (rare).                      |
| Quidditch pitch  | 4x6  | Matches and practice. Joy. House points. A new flat footprint type.              |
| Stairs           | 1    | Links two levels on the grounds.                                                 |
| Viaduct          | 1    | Dragged. Crosses ravines.                                                        |

### 6.3 Hogsmeade

| Building          | Size | Thornwick source | Job                                                            |
| ----------------- | ---- | ---------------- | -------------------------------------------------------------- |
| Station           | 2x2  | new              | Train arrival and departure. One only.                         |
| Cottage           | 1    | house            | Villagers live here. Upgrade to a stone house.                 |
| Farm              | 2x2  | farm             | Food, barley, sugar beet.                                      |
| Woodcutter        | 1    | lumber           | Wood. Wand wood when next to the forest.                       |
| Quarry            | 1    | quarry           | Stone.                                                         |
| Sheep farm        | 2x2  | sheep            | Wool.                                                          |
| Gladrags (tailor) | 1    | weaver           | Wool into robes.                                               |
| Scrivenshaft's    | 1    | scriptorium      | Feathers from the owlery and reeds into parchment and books.   |
| Apothecary        | 1    | smith            | Herbs and lake plants into potions.                            |
| Wand maker        | 1    | new              | Wand wood and a core into wands.                               |
| Brewery           | 1    | brewery          | Barley into butterbeer.                                        |
| Three Broomsticks | 2x2  | tavern           | Butterbeer. Joy for villagers and visiting students.           |
| Honeydukes        | 1    | bakery           | Sugar into sweets. Joy.                                        |
| Hog's Head        | 1    | new              | In phase 2: Order members live here and fight.                 |
| Post office       | 1    | market           | Trade with the outside world: buy and sell goods for Galleons. |

### 6.4 Great Hall tiers

| Tier | Name           | Needs                                          | Unlocks                                                              |
| ---- | -------------- | ---------------------------------------------- | -------------------------------------------------------------------- |
| 1    | Founders' Hall | (start)                                        | Corridors, house towers, four classrooms, owlery, kitchens           |
| 2    | Castle         | 60 students, a library, Galleons, stone        | Grand Staircase, Astronomy Tower, hospital, pitch, more spells       |
| 3    | Great Castle   | 150 students, a won House Cup, Galleons, stone | The ward, Defence upgrades, Room of Requirement. **Starts phase 2.** |

Before tier 3 is built, a card warns the player:

> "A castle this great draws eyes from the dark. When the Great Castle is
> done, you can raise the protective enchantments around the grounds. But the
> Dark side will come for the school. You have one school year to prepare."

The player can choose to never build tier 3. Then the game stays in phase 1.

## 7. Goods and money

**Galleons** replace gold. Income:

- School fees: paid for each student in the summer holidays.
- Ministry grant: paid after exams. It grows with the exam results.
- Village trade: a share of what villagers and visiting students spend.
- Selling goods at the post office.

**Goods** (most reuse a Thornwick chain):

| Good        | Made by                                   | Used by                                    |
| ----------- | ----------------------------------------- | ------------------------------------------ |
| Food        | Farm, pumpkin patch, lake fishing         | Kitchens (meals), cottages                 |
| Meals       | Kitchens                                  | Great Hall: students eat three times a day |
| Wood, stone | Woodcutter, quarry                        | Construction                               |
| Robes       | Gladrags, from wool                       | Each student needs one set each year       |
| Books       | Scrivenshaft's, from feathers and reeds   | Classrooms, library                        |
| Wands       | Wand maker, from wand wood and a core     | Each first-year needs one to start         |
| Potions     | Apothecary or Potions dungeon, from herbs | Hospital Wing; in phase 2, defenders       |
| Butterbeer  | Brewery, from barley                      | Three Broomsticks                          |
| Sweets      | Honeydukes, from sugar beet               | Joy                                        |

Goods made in Hogsmeade go to the castle on foot. Villagers carry them with
carts up the road (Thornwick's caravans). A long or blocked road slows the
whole school.

## 8. Students and houses

### 8.1 Enrolment

Each summer, the number of new first-years is the smallest of:

- the letters that the owleries can send,
- the demand from reputation,
- the free beds in all house towers,
- the wands in store.

### 8.2 Sorting

- Sorting happens in the Great Hall on arrival. The player sees it as a short
  ceremony card with the count for each house.
- The hat sorts at random, about 25% for each house, with some variance each
  year. The player cannot change it.
- A student lives in the tower of their house. When a house tower is full,
  its students sleep in the Great Hall. They are unhappy and learn less.

House strengths:

| House      | Strength                                               |
| ---------- | ------------------------------------------------------ |
| Gryffindor | Better duellists in phase 2. Braver against monsters.  |
| Hufflepuff | Help in greenhouses and kitchens: more food and herbs. |
| Ravenclaw  | Better exam results.                                   |
| Slytherin  | Families pay more fees. Better trade prices.           |

### 8.3 A student's day

- **Day:** walk to lessons. A student gets credit for a lesson only if they
  arrive in time. Long walks, stairs and moving staircases make them late.
- **Meals:** walk to the Great Hall.
- **Night:** sleep in the house tower. Some go to the Astronomy Tower.
- **Free time:** the grounds, the pitch, the library.
- **Hogsmeade weekends:** third-years and older walk down the road to the
  village. They spend money at the Three Broomsticks and Honeydukes. Joy goes
  up. The road fills with students.

### 8.4 Needs

Each student has these needs. Each one changes happiness. Happiness changes
learning.

- Bed in the correct house tower
- Meals
- A seat and a teacher for each subject of their year
- Books and robes
- Joy: Quidditch, sweets, Hogsmeade, feasts
- Safety: no monster visits and no hurt friends this term

### 8.5 Exams and the House Cup

- Exams happen in the last 30 s of the summer term.
- The result for each student depends on: lessons attended, books, library
  reach, happiness and house strength.
- Fifth-years take OWLs and seventh-years take NEWTs. These count double for
  the Ministry grant.
- House points come from exams, Quidditch matches and events. A house loses
  points when its students are hurt or break rules in events.
- The House Cup is given at the leaving feast. A won cup gives reputation.
  The Great Castle needs at least one.

### 8.6 Graduates

Seventh-years graduate. About one in five stays and moves into a free cottage
in Hogsmeade. Graduates work better than other villagers. A graduate can also
become a teacher if there is a free staff bed.

### 8.7 Villagers and walking between places

Villagers live in Hogsmeade. Some walk to the castle:

- carriers with goods,
- the gamekeeper and helpers,
- teachers who live in the village when staff rooms are full (they are late
  more often).

Students walk to the village on Hogsmeade weekends and to the station at the
start and end of the year. The road is shared. A busy road is good to look at
and is a real cost.

## 9. Moving staircases

- The Grand Staircase links all castle levels.
- From time to time (on average once a term, more often in a large castle),
  the stairs move. For 40 s, the staircase links only some levels, picked at
  random. People who need it take a longer way, or wait.
- A message card names the cut links. The staircase sprite shows the stairs
  turned.
- The player can cast _Finite_ on the staircase to stop it early (see 11).
- A second Grand Staircase makes the castle less affected.

## 10. Danger

### 10.1 Phase 1: small monster visits

This starts in the second school year. Visits come at irregular times: a
random gap of 2 to 5 minutes, changed by difficulty. A visit cannot destroy a
building. It can only damage it to 25%. Nobody dies. Hurt students go to the
Hospital Wing.

| Monster        | Comes from        | Does                                                         |
| -------------- | ----------------- | ------------------------------------------------------------ |
| Cornish pixies | anywhere          | Take goods from a store and make a building stop for a while |
| Nifflers       | the forest        | Take Galleons. Run back to the forest.                       |
| Grindylows     | the lake          | Attack boats, fishers and people on the shore                |
| Boggart        | inside the castle | A classroom stops until the player taps it (_Riddikulus_)    |
| Acromantulas   | the deep forest   | Attack people on paths near the forest                       |
| Mountain troll | rare, the grounds | Walks into the castle and damages one building               |

Who deals with them:

- The gamekeeper (hut) goes after creatures on the grounds and at the forest.
- Teachers go after creatures inside the castle.
- The player can tap a monster to cast a spell (_Stupefy_, _Riddikulus_).
- Fewer monsters come from parts of the forest that are explored and have a
  hut nearby.

### 10.2 Phase 2: the Dark years

Phase 2 starts when tier 3 (Great Castle) is done.

1. The **ward** unlocks. The ward is a line of ward stones that the player
   drags around the grounds, the same as Thornwick walls. Gates are gaps that
   the player can close. The ward has HP. The castle charges it over time.
2. Small monsters cannot enter the warded land. Phase 1 visits end inside it.
3. After one school year of peace, the Dark side starts to attack. It is one
   hostile side, built from Thornwick's raid system (one lord, not eight).
4. Attacks grow in steps, one step about each school year:

| Step | Attackers                          | Target                                                                                       |
| ---- | ---------------------------------- | -------------------------------------------------------------------------------------------- |
| 1    | Dementors                          | They drain joy and happiness. Patronus beacons stop them.                                    |
| 2    | Death Eaters                       | They raid Hogsmeade first. Hogsmeade is outside the ward unless the player extends the ward. |
| 3    | Death Eaters, giants, acromantulas | They break the ward and attack the castle.                                                   |
| 4    | The final battle                   | One long siege. If the castle holds, the player wins.                                        |

Defence:

| Defender / building | From              | Job                                                     |
| ------------------- | ----------------- | ------------------------------------------------------- |
| Duellists           | Defence classroom | Students in year 5 and above, and teachers. They fight. |
| Order members       | Hog's Head        | Fighters who live in Hogsmeade.                         |
| Knight statues      | castle, tier 3    | Thornwick towers. They come alive and fight in reach.   |
| Whomping Willow     | grounds, tier 3   | A tree that hits all enemies next to it.                |
| Patronus beacon     | castle or village | Reach circle. Dementors cannot enter it.                |
| Astronomy Tower     | castle            | Sees attacks come from far away.                        |

During an attack, the player can send students in years 1 to 4 out through the
Room of Requirement to the Hog's Head, where they are safe.

**Loss:** if the Great Hall falls, the school closes and the game ends.
**Win:** if the castle holds through the final battle, the player gets the
"Victory" deed. The game then goes on in peace.

## 11. Spells as build tools

The spells are tools in the build bar, next to Thornwick's helpers. Each spell
has a cooldown. Stronger spells also cost Galleons.

| Spell                | Tool                                                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| _Reparo_             | Repair one building fully.                                                                                                                                                         |
| _Wingardium Leviosa_ | Lift a building that already stands and put it down at a new place. It keeps its tier, store and workers. The move must follow the normal placing rules. Thornwick cannot do this. |
| _Evanesco_           | Remove a building, rock or tree. Gives back 75% of the building's cost.                                                                                                            |
| _Herbivicus_         | One greenhouse or farm grows twice as fast for one term.                                                                                                                           |
| _Finite_             | Stop the moving staircases, or end a pixie mess.                                                                                                                                   |
| _Stupefy_            | Tap a monster or attacker to stun it.                                                                                                                                              |
| _Riddikulus_         | Tap a boggart to remove it.                                                                                                                                                        |
| _Protego_            | Phase 2. A shield on one building for 20 s.                                                                                                                                        |
| _Expecto Patronum_   | Phase 2. Drive all dementors from an area.                                                                                                                                         |

Some spells unlock with the tiers or with classrooms (for example, _Herbivicus_
needs a greenhouse).

## 12. Graphics

- Keep Thornwick's sprite drawing (`sprites.ts`): pixels with a depth buffer
  and light on three faces. Add new recipes. Do not use image files.
- **Castle kit:** grey-blue stone, dark slate roofs, tall thin spires, lit
  arched windows at night (Thornwick's `LIT`). The house towers show the house
  colour on banners.
- **Hogsmeade kit:** crooked cottages, steep roofs, snow on roofs in winter
  (Thornwick already draws snow).
- **New sprite sizes:** a tall size for towers (spires go higher than
  Thornwick's size 2 canvas), and a flat large footprint for the pitch.
- **New ground:** cliff faces (section 5), lake shore reeds, a dark forest
  floor, and the road.
- **Magic:** a small spark effect when a spell is cast, floating light at the
  Patronus beacons, a glow line on the ward.
- **Moving things:** boats on the lake in September, the train at the station,
  carriages on the road, owls flying to the owlery, brooms over the pitch
  during matches.
- Weather and day and night stay as in Thornwick. The dementor steps make the
  sky darker and colder.

## 13. Hosting (unlisted)

- `games/hogwarts/vite.config.ts` builds to `public/games/hogwarts/`. It moves
  the page to `public/games/hogwarts.html`, the same as Thornwick.
- `package.json`: add `build:hogwarts` and `dev:hogwarts` (on its own port).
  Add `build:hogwarts` to `build` and `predev`.
- `.gitignore`: add the two built paths.
- The URL is `https://fx64b.dev/games/hogwarts` (Vercel `cleanUrls`). The page
  opens full screen without the site layout.
- It is **not** added to `data/toolsData.ts`, `public/llms.txt`, the sitemap,
  the command menu or any navigation.
- `index.html` has `<meta name="robots" content="noindex, nofollow">`.
  `vercel.json` also sends `X-Robots-Tag: noindex` for `/games/hogwarts` and
  `/games/hogwarts/(.*)`.

Note: unlisted is not private. Anyone who has the URL can open it. The source
is in the public repository.

## 14. Build phases

Each phase ends with a game that runs.

| Phase | Work                                                                                                                                                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Copy Thornwick to `games/hogwarts`. Unlisted build (section 13). Remove the rival lords, travellers and the growing world. The result is a peaceful Thornwick at the new URL. |
| 1     | Map plan (section 4) on flat ground: lake, plateau area, forest, valley, road, station.                                                                                       |
| 2     | New buildings, sprites and goods (sections 6, 7, 12). Galleons. Great Hall tiers 1 and 2.                                                                                     |
| 3     | Students: school year clock, enrolment, sorting, houses, lessons, exams, House Cup, graduates, Hogsmeade weekends and walking between places.                                 |
| 4     | Spells as tools (section 11), with _Wingardium Leviosa_ as the largest item.                                                                                                  |
| 5     | Height (section 5): levels, cliff faces, picking, stairs, viaduct, Grand Staircase, moving staircases.                                                                        |
| 6     | Danger phase 1 (10.1).                                                                                                                                                        |
| 7     | Tier 3, the ward and the Dark years (10.2). Deeds, events and the chronicle in the new theme.                                                                                 |

## 15. Later

Autosave (one slot in localStorage), sound, a Triwizard Tournament event year,
Quidditch matches that the player can watch up close, Diagon Alley as a third
place.

## 15. Changes made during the build

These points differ from the plan above. The code follows this section.

- **Corridor** is called **Castle wing**. It joins like a Thornwick wall.
- The **Quidditch pitch** is 4x4, not 4x6.
- **Supplies:** carters in Hogsmeade carry supplies up to the Great Hall.
  The kitchens need them to cook meals, and stop when the meal store is full.
- **Height:** the valley and the grounds are flat (level 0 and 1 draw at the
  same height). The castle plateau stands 28 px high, and the crag behind it
  44 px. The castle road climbs a stepped ramp. Only towers, the Grand
  Staircase and decoration fit on the crag.
- **Students and teachers walk through castle buildings.** The castle counts
  as one big building with halls.
- **Moving staircases:** the Grand Staircase moves for 8 s about every 30 to
  60 s. Students on it wait. _Finite_ holds it still for 60 s.
- **The Dark side** is the outlaw side of Thornwick's raid system (side 9),
  with new looks (Death Eaters, giants, acromantulas). Dementors are moved by
  `dark.ts`. Steps come about every 0.85 school years after one year of peace.
- **Victory** shows the end screen with "Teach on in peace".
- **No saves.** Thornwick has none either.
