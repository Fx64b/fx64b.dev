# Hogwarts: a student life game (SPEC)

A personal, unlisted game on the site. You are a new student at Hogwarts.
You live day to day: you go to lessons, learn spells, make friends (and
rivals), duel, explore the castle and do side quests. It is a sandbox over
seven school years, with no single main story.

This replaces the earlier builder version of the game in this folder (it is
in the git history). Thornwick does not change. The look is close to
Thornwick (the same kind of isometric voxel sprites, the same paper-and-ink
UI), but all sprites and rooms are new.

## 1. Rules of the setting

- All students are original characters.
- All staff are original. The headmaster and some key teachers resemble the
  well-known ones closely, but have their own names.
- The setting (Hogwarts, the four houses, Hogsmeade, spells, house points,
  the House Cup, exams with O/E/A/P/D/T grades) is used as is.
- Romance is optional and only from year 5. It is light (dates in
  Hogsmeade, a scene per level). Any classmate can be a partner. The player
  can ignore it fully.

## 2. Core loop

A school year is a calendar of days. Each day has four slots:

| Slot      | School day                  | Weekend / holiday |
| --------- | --------------------------- | ----------------- |
| Morning   | Lesson                      | Free              |
| Afternoon | Lesson                      | Free              |
| Evening   | Free                        | Free              |
| Night     | Optional (Astronomy, sneak) | Optional          |

- At breakfast, owl post comes: letters, invitations, parcels, allowance.
- In a slot you can walk to any place that is open, and talk briefly to the
  people there (small talk, once per person per day, free).
- Then you choose one **main action**. It ends the slot:
  - go to the lesson (or skip it: house points lost);
  - study (library, common room);
  - spend time with someone who is there;
  - practise spells, duel, explore, do a quest step, go to a club;
  - rest.
- At night you can sleep (energy back) or go out (risk: the caretaker).
- **Energy** (0 to 100) is the cost of actions. Sleep, food, rest and some
  items give it back. Low energy makes lessons and duels worse.
- The game saves itself at the end of each slot.

## 3. Calendar

- A year has 16 weeks of 7 days. The weeks have month labels (September to
  June), so a year feels complete without being long.
- Fixed events: the Sorting feast (year 1, day 1), Halloween feast (week 4),
  first Quidditch match (week 5), Christmas (end of week 8: stay or go
  home), Valentine's day (week 11), Easter (week 13), exams (week 16),
  end-of-year feast with the House Cup.
- Hogsmeade weekends from year 3, every fourth weekend.
- Between years there is a short summer screen (summary, new books,
  allowance). Year 7 ends with graduation and an epilogue built from your
  friendships, grades and choices. After that the save can still be loaded
  for free play in a "post-school" year with no lessons.

## 4. The player

- Name, look (skin, hair style, hair colour), pronouns.
- Sorting: a short question list gives a house. The Sorting Hat then lets
  you ask for another house (as in the books).
- **Traits** (0 to 100, shown as ranks 1 to 5): Courage, Kindness, Wit,
  Ambition. Actions raise them. Some dialogue options and friendships need
  a trait rank.
- **Subject skills**: level 1 to 10 for each subject, from XP.
- Galleons, an inventory, a journal (friends, spells, quests, cards, notes).

## 5. Places

The castle overview map shows the places and who is there now. A place is a
small isometric room. You walk in it with clicks. People stand or sit at
spots; click a person to talk.

Castle: Great Hall, your common room (one per house; you can only enter
your own, unless a quest says so), dormitory, Charms classroom,
Transfiguration classroom, Potions dungeon, Defence classroom, History
classroom, library (with the Restricted Section at night), hospital wing,
Grand Staircase, Astronomy Tower, Owlery, kitchens (secret), Room of
Requirement (secret), corridors.
Grounds: courtyard, greenhouses, lake shore, Quidditch pitch, groundskeeper's
hut, edge of the Forbidden Forest (forbidden).
Hogsmeade (year 3+ on visit weekends): high street, sweet shop, joke shop,
quill and book shop, the inn (butterbeer), post office.

Places have opening times. Some are forbidden at night or always.

## 6. Learning

Subjects (years 1 to 7): Charms, Transfiguration, Potions, Defence Against
the Dark Arts, Herbology, Astronomy (night), History of Magic. Flying in
year 1. From year 3: two electives chosen from Care of Magical Creatures,
Divination and Ancient Runes.

Each lesson is a short minigame. Score 0 to 100 gives a grade (O, E, A, P,
D, T), subject XP and sometimes house points. The player can also choose
"follow along": no minigame, a result from skill and energy, less XP.

| Minigame | Subjects                  | Play                                       |
| -------- | ------------------------- | ------------------------------------------ |
| Wandwork | Charms, Defence, Flying   | Trace the wand movement through the points |
| Brewing  | Potions                   | Ingredients in order, stir, keep the heat  |
| Pattern  | Transfiguration, Runes    | Repeat a growing sequence of symbols       |
| Garden   | Herbology, Creatures      | Give each plant or creature what it needs  |
| Stars    | Astronomy, Divination     | Join the stars of a constellation in order |
| Quiz     | History of Magic          | Three questions about the lore             |

- Study in the library or common room gives XP without a minigame.
- Spells unlock at subject levels. Spells are used in duels, in
  exploration (Alohomora opens doors, Lumos lets you go into dark places)
  and in quests.
- Exams in week 16: one minigame per subject. Year 5 exams are OWLs and year
  7 exams are NEWTs. Results go in the journal and into the epilogue.

## 7. People and relationships

- 12 classmates, three per house, all in your year. They have a
  personality, likes and dislikes (gifts, topics, activities), a weekly
  routine (where they are each slot) and a personal story.
- Staff: headmaster, heads of house, other teachers, the caretaker (with
  cat), the librarian, the matron, the groundskeeper. A new Defence teacher
  every year.
- **Friendship** is a value from -100 to 100. Below 0 it is a rivalry.
  Levels: Rival, Stranger, Acquaintance, Friend, Good friend, Close friend,
  Best friend.
- Small talk: a small gain, once a day. Spending time together (main
  action): a scene with a choice. The answer that fits the person gives
  more. Gifts: liked, neutral or disliked.
- At each new level a short story scene plays. At "Close friend" the
  person's side quest opens.
- Rivals: some classmates start cold. Duels and choices can turn a rival
  into a friend.
- Romance (year 5+, Close friend or higher): "Ask to Hogsmeade". After a
  date the person can become your partner.

## 8. Duelling

Turn based. Both duellers choose a spell at the same time, then both are
shown.

- Each spell has a type: **Attack**, **Shield** or **Trick**.
  Attack beats Trick, Trick beats Shield, Shield beats Attack.
  Same type against same type: both take a small effect.
- Spells also have power, a Focus cost and an effect (for example:
  Expelliarmus takes away the next turn, Stupefy stuns, Protego sends back
  part of the damage, Tarantallegra makes the next choice random).
- Duellers have Stamina and Focus. Stamina comes from Defence and Charms
  levels; Focus comes from energy and Wit.
- Every opponent has habits (for example "shields after a hit"). The duel
  log helps you see them. A higher Wit rank shows a hint before you choose.
- Duels: the Duelling Club ladder (evenings, from year 2), friendly
  practice with friends, corridor challenges from rivals (lose points if a
  teacher sees it), and quest duels.

## 9. Exploration, items and side quests

- "Explore" in a place finds things: Galleons, items, wizard cards (an
  original collectible set), notes about the castle, secret passages that
  open new places or shortcuts.
- At night you can go to forbidden places. The caretaker and his cat walk
  routes. If they catch you: points lost and a detention (an evening).
- Items: gifts, sweets (energy), potions (energy, focus in duels), books
  (XP), quest items. Before year 3 you buy by owl order (delivered next
  morning). From year 3 also in Hogsmeade.
- Side quests: short chains of steps with conditions (be at a place, have
  an item, a spell, a friendship level). Each classmate has one, and the
  castle has general quests (for example: the missing greenhouse seeds, the
  ghost who lost a key, the cat in the Owlery).

## 10. House points and the House Cup

You win points for good grades, quest help and duel ladder wins. You lose
them for skipped lessons, detentions and fights. The other houses gain
points on their own over the year. The House Cup is given at the end-of-year
feast.

## 11. Screens

- Title: continue, new game, three save slots, help.
- Creation and Sorting.
- Map (castle and grounds) with markers for places and people.
- Room: the isometric room with people, a top bar (date, slot, energy,
  Galleons, house points), an action list and a menu button.
- Dialogue box with portrait, text and choices.
- Journal: friends, subjects, spells, quests, cards, items.
- Minigames, duel, end of day, end of year, epilogue.

Mouse, touch and keyboard. Light and dark theme from the site.

## 12. Technical plan

- Vite + TypeScript, built with `pnpm build:hogwarts` into
  public/games/hogwarts (unchanged scripts and vercel routes).
- `src/gfx`: the voxel sprite kit (from Thornwick, cut down), people
  sprites, room props, room and map drawing.
- `src/core`: state and saves (localStorage), calendar, stats,
  relationships, dialogue runner, quests.
- `src/data`: people, places, subjects, spells, items, scenes, quests,
  lore. Content is data, not code.
- `src/ui`: DOM screens over one canvas.
- `src/games`: the minigames and the duel.
- A debug hook `window.__hw` for tests.

## 13. Phases

0. New skeleton: remove the builder, sprite kit, title screen, saves,
   creation and Sorting.
1. World: map, rooms, props, people sprites, walking, places and exits.
2. Time: calendar, slots, timetable, routines (who is where), energy, owl
   post, end of day.
3. Learning: subjects, six minigames, follow along, study, skills, spells,
   exams, house points.
4. People: dialogue runner, small talk, time together, gifts, friendship
   levels and scenes for the 12 classmates, rivals, romance from year 5.
5. Duelling: the duel, opponents and habits, the club ladder, challenges.
6. Exploration and quests: explore, night and the caretaker, items, owl
   order, Hogsmeade shops, cards, side quests.
7. The years: events and feasts, Quidditch, Christmas, electives, the new
   Defence teacher each year, OWLs and NEWTs, the House Cup, graduation and
   epilogue, help sheet, balance and polish.
