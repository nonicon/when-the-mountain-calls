// The three quests of the mountain, and the gear that gates its dangers.
// Each seed picks exactly one quest. The true clue — found at the weathered
// signpost in the Pinewood — names the quest's target and the gear it needs,
// so a player who reads it never has to guess where to go or what to carry.

export const QUEST_KINDS = ['relic', 'curse', 'beast'];

export const QUESTS = {
  relic: {
    kind: 'relic',
    title: 'Recover the Relic',
    name: 'the Ember Idol',
    target: 'Summit',
    targetRegion: 9,
    objective: 'Take the Ember Idol from the Summit altar, then return to the Trailhead.',
    doneText: 'The Ember Idol is yours. Now get back down the mountain alive.',
  },
  curse: {
    kind: 'curse',
    title: 'Break the Curse',
    name: 'the Cursed Effigy',
    target: 'Summit',
    targetRegion: 9,
    objective: 'Destroy the Cursed Effigy on the Summit with salt from the Old Shrine, then return to the Trailhead.',
    doneText: 'The effigy shatters. The curse lifts like morning fog. Now get home.',
  },
  beast: {
    kind: 'beast',
    title: 'Drive Out the Beast',
    name: 'the Frostmaw Beast',
    target: 'Summit',
    targetRegion: 9,
    objective: 'Slay the Frostmaw Beast on the Summit — only an iron pike can pierce its hide — then return to the Trailhead.',
    doneText: 'The beast is driven out. The mountain is quiet again. Now get home.',
  },
};

// Every piece of gear, what it opens, and where the mountain hides it.
export const GEAR = {
  torch: { name: 'Torch', glyph: 'f', hint: 'wards wolves, lights the dark' },
  crampons: { name: 'Crampons', glyph: 'C', hint: 'cross the frozen stream' },
  lantern: { name: 'Lantern', glyph: 'L', hint: 'see in the dark cave' },
  rope: { name: 'Rope', glyph: 'R', hint: 'climb the Wind Gap cliff' },
  pike: { name: 'Iron Pike', glyph: 'P', hint: 'pierces the beast’s hide' },
  salt: { name: 'Salt', glyph: 'S', hint: 'breaks the Cursed Effigy' },
};

// The rumor every run starts with, and the true clue each quest's signpost tells.
export const RUMORS = {
  relic: 'Travellers whisper of a glowing idol somewhere high on the mountain.',
  curse: 'Travellers whisper the mountain is cursed, and something on the Summit keeps it so.',
  beast: 'Travellers whisper a beast dens on the Summit and no blade has turned it.',
};

export const CLUES = {
  relic: 'TRUE CLUE: The Ember Idol rests on the Summit altar (Region 9). The frozen stream in Region 5 bites — crampons carry you across. The Wind Gap cliff (Region 8) needs a rope.',
  curse: 'TRUE CLUE: The Cursed Effigy stands on the Summit (Region 9). Salt from the Old Shrine (Region 4) breaks it. Crampons carry you over the frozen stream (Region 5).',
  beast: 'TRUE CLUE: The Frostmaw Beast lairs on the Summit (Region 9). Only an iron pike — deep in the Ice Field cave (Region 7), past the dark — can pierce its hide. Bring a lantern, and a rope for the Wind Gap cliff (Region 8).',
};

export function questForSeed(rng) {
  const kind = rng.pick(QUEST_KINDS);
  return { ...QUESTS[kind] };
}
