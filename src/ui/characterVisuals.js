const CHARACTER_ART = {
  momo: {
    standee: '/src/assets/characters/momo-standee.png',
    slot: 'left',
    portraitPosition: 'center 18%',
    cardPosition: 'center 14%',
    scale: 1,
    label: '书店学徒',
  },
  lan: {
    standee: '/src/assets/characters/lan-standee.png',
    slot: 'center',
    portraitPosition: 'center 16%',
    cardPosition: 'center 12%',
    scale: 1.04,
    label: '码头跑腿',
  },
  shen: {
    standee: '/src/assets/characters/shen-standee.png',
    slot: 'right',
    portraitPosition: 'center 10%',
    cardPosition: 'center 8%',
    scale: 0.98,
    label: '茶屋老板',
  },
};

const SLOT_ORDER = ['left', 'center', 'right'];

function sortBySlot(left, right) {
  return SLOT_ORDER.indexOf(left.slot) - SLOT_ORDER.indexOf(right.slot);
}

export function getCharacterArt(characterId) {
  return (
    CHARACTER_ART[characterId] || {
      standee: '',
      slot: 'center',
      portraitPosition: 'center top',
      cardPosition: 'center top',
      scale: 1,
      label: '',
    }
  );
}

export function buildNovelLineup(worldState, replay) {
  const charactersById = new Map((worldState.characters || []).map((character) => [character.id, character]));
  const activeBeat = replay.activeBeat || null;
  const activeIds = new Set(activeBeat?.participants || []);
  const speakerId = activeBeat?.participants?.[0] || worldState.characters?.[0]?.id || null;

  return (worldState.characters || [])
    .map((character) => {
      const art = getCharacterArt(character.id);
      return {
        ...character,
        art,
        slot: art.slot,
        standee: art.standee,
        isSpeaker: character.id === speakerId,
        isParticipant: activeIds.size === 0 ? true : activeIds.has(character.id),
        isSupport: activeIds.size > 0 && !activeIds.has(character.id),
        motionLabel:
          replay.activeBeat?.participants?.includes(character.id)
            ? replay.activeBeat?.direction?.motionLabel || replay.activeBeat?.slot || '当前登场'
            : character.focusMemoryTitle || character.role,
      };
    })
    .sort(sortBySlot);
}

export function resolveSpeaker(lineup) {
  return lineup.find((character) => character.isSpeaker) || lineup.find((character) => character.isParticipant) || lineup[0] || null;
}
