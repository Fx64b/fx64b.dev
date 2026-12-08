/* All classmate content: registered by person id, with their quests. */
import { addQuest } from '../../core/quests'
import { CHARS } from './registry'
import type { CharContent } from './types'
import bea from './bea'
import cassius from './cassius'
import elodie from './elodie'
import felix from './felix'
import imogen from './imogen'
import kofi from './kofi'
import mei from './mei'
import nell from './nell'
import oswin from './oswin'
import rowan from './rowan'
import tamsin from './tamsin'
import yusuf from './yusuf'

const ALL: CharContent[] = [bea, cassius, elodie, felix, imogen, kofi, mei, nell, oswin, rowan, tamsin, yusuf]
for (const c of ALL) {
    CHARS[c.id] = c
    if (c.quest) {
        addQuest(c.quest)
    }
}
