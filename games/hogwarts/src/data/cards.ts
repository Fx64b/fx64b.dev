/* Wizard cards: an original collectible set (with a few figures of old myth). */
export interface Card {
    id: string
    name: string
    text: string
    rare?: boolean
}
export const CARDS: Card[] = [
    { id: 'merlin', name: 'Merlin', text: 'Advisor to kings, and the most famous wizard of all. Nobody knows where he is buried. He may not be.', rare: true },
    { id: 'morgan', name: 'Morgan le Fay', text: 'Enchantress, healer and shape-shifter. The stories do not agree whether she was good. She liked it that way.', rare: true },
    { id: 'circe', name: 'Circe', text: 'Ancient witch of an island in the sea. Famous for turning sailors into pigs, which they mostly deserved.' },
    { id: 'agrippina', name: 'Agrippina Thorne', text: 'Invented the self-stirring cauldron in 1347, after she burned her eyebrows off for the ninth time.' },
    { id: 'osric', name: 'Osric the Unmoved', text: 'Stood still for forty days during a duel to prove a point. Nobody remembers the point.' },
    { id: 'hildegard', name: 'Hildegard Wrenfield', text: 'First witch to tame a Hebridean Black dragon. She called it Muffin.' },
    { id: 'bartholomew', name: 'Bartholomew Quince', text: 'Wrote "One Thousand Fungi of the Wizarding World", all of them tasted by himself.' },
    { id: 'yara', name: 'Yara Okonkwo', text: 'Healer who found the cure for Dragon Pox in the leaves of a common shrub. Saved half a continent.' },
    { id: 'ingrid', name: 'Ingrid Halvorsen', text: 'Quidditch Seeker who caught the Snitch in four seconds. The record still stands.' },
    { id: 'fenwick', name: 'Fenwick Hollow', text: 'Inventor of the Remembrall, after he forgot his own wedding.' },
    { id: 'mirabel', name: 'Mirabel Ashgrove', text: 'Astronomer who mapped the moons of Jupiter with a telescope she made from a teapot.' },
    { id: 'tobiah', name: 'Tobiah Fernmoss', text: 'Herbologist. His Whomping hedge still guards a garden in Kent. Nobody has seen the gardener since 1902.' },
    { id: 'saoirse', name: 'Saoirse Kelleher', text: 'Wrote the Duelling Code of 1754. Rule one: bow. Rule two: duck.' },
    { id: 'aurelian', name: 'Aurelian Brask', text: 'Wandmaker who said that the wand chooses the wizard. The wands agreed.' },
    { id: 'pell', name: 'Pell the Patient', text: 'A goblin silversmith of great skill. Spoke for peace in the Rebellion of 1612.' },
    { id: 'odalys', name: 'Odalys Vane', text: 'Charms master. Made a library that sorts itself. It still argues with her ghost.' },
    { id: 'kwame', name: 'Kwame Asante', text: 'Transfiguration genius. Turned a mountain into a molehill, on a bet.' },
    { id: 'beatrix', name: 'Beatrix Bloxham', text: 'Wrote cheerful tales for wizard children. The children did not always find them cheerful.' },
    { id: 'gorm', name: 'Gorm Halfhand', text: 'Giant-speaker and diplomat. Lost a hand, kept the peace.' },
    { id: 'lin', name: 'Lin Shu-fen', text: 'Potioneer. First to brew a Draught of Peace that did not also put you to sleep for a week.' },
    { id: 'edwin', name: 'Edwin Marlow', text: 'Explorer. Walked under the sea from Dover to Calais with a Bubble-head charm.' },
    { id: 'rosalind', name: 'Rosalind Dray', text: 'Ministry official who wrote 3,000 new laws. Most were about the size of cauldron bottoms.' },
    { id: 'ignatius', name: 'Ignatius Pyre', text: 'Fire-eater, fire-maker, fire-fighter. Owned no eyebrows, ever.' },
    { id: 'wenna', name: 'Wenna of Cornwall', text: 'Sea-witch who could talk to merpeople. She said they were rude, but funny.' },
    { id: 'alaric', name: 'Alaric Thew', text: 'Arithmancer. Proved that Tuesdays are luckier by 0.3 percent.' },
    { id: 'priya', name: 'Priya Ramakrishnan', text: 'Curse-breaker of the tombs of the south. Broke more curses than anyone, and caught only two.' },
    { id: 'hugo', name: 'Hugo Flint', text: 'Inventor of the Flint Fireworks. The 1888 show is still going in a valley in Wales.' },
    { id: 'meredith', name: 'Meredith Gale', text: 'Broom-maker. Her Galewind 3 was the first broom that did not try to throw you off.' },
    { id: 'founders', name: 'The Four Founders', text: 'They built a school together on a hill above a lake. They argued, and it lasted a thousand years anyway.', rare: true },
    { id: 'squid', name: 'The Giant Squid', text: 'Not a wizard. Lives in the lake. Has saved more first years than any teacher.', rare: true },
]
export const cardById = (id: string) => CARDS.find((c) => c.id === id)
