const TOKEN_OFFSETS = [
  [0, -10],
  [11, 4],
  [-11, 4],
  [0, 14],
  [14, -8],
  [-14, -8],
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getFallbackAssignments(worldState) {
  return new Map((worldState.characters || []).map((character) => [character.id, character.locationId]));
}

export function getReplayStage(worldState, requestedBeatIndex = 0) {
  const characters = worldState?.characters || [];
  const locations = worldState?.scene?.locations || [];
  const beats = worldState?.lastDay?.beats || [];
  const locationsById = new Map(locations.map((location) => [location.id, location]));
  const beatsBySlot = new Map();
  const slotAssignments = new Map();

  for (const beat of beats) {
    if (!beatsBySlot.has(beat.slot)) {
      beatsBySlot.set(beat.slot, []);
      slotAssignments.set(beat.slot, new Map());
    }

    beatsBySlot.get(beat.slot).push(beat);

    for (const participantId of beat.participants) {
      slotAssignments.get(beat.slot).set(participantId, beat.locationId);
    }
  }

  const activeBeatIndex = beats.length > 0 ? clamp(requestedBeatIndex, 0, beats.length - 1) : 0;
  const activeBeat = beats[activeBeatIndex] || null;
  const activeSlot = activeBeat?.slot || null;
  const activeSlotBeats = activeSlot ? beatsBySlot.get(activeSlot) || [] : [];
  const activeAssignments = activeSlot ? slotAssignments.get(activeSlot) || getFallbackAssignments(worldState) : getFallbackAssignments(worldState);
  const locationBuckets = new Map(locations.map((location) => [location.id, []]));
  const travelerStates = [];
  const positionsByCharacter = {};

  for (const character of characters) {
    const locationId = activeAssignments.get(character.id) || character.locationId;
    if (!locationBuckets.has(locationId)) {
      locationBuckets.set(locationId, []);
    }
    locationBuckets.get(locationId).push(character);
  }

  for (const location of locations) {
    const occupants = locationBuckets.get(location.id) || [];
    occupants.forEach((character, index) => {
      const offset = TOKEN_OFFSETS[index % TOKEN_OFFSETS.length];
      const ring = Math.floor(index / TOKEN_OFFSETS.length);
      const spread = ring * 6;
      const x = clamp(location.x + offset[0], 8, 92);
      const y = clamp(location.y + offset[1] + spread, 10, 90);
      const traveler = {
        character,
        characterId: character.id,
        location,
        locationId: location.id,
        x,
        y,
        isActive:
          Boolean(activeBeat) &&
          activeBeat.locationId === location.id &&
          activeBeat.participants.includes(character.id),
      };

      travelerStates.push(traveler);
      positionsByCharacter[character.id] = traveler;
    });
  }

  const activeLocation = activeBeat ? locationsById.get(activeBeat.locationId) || null : null;
  const parallelBeats = activeBeat ? activeSlotBeats.filter((beat) => beat !== activeBeat) : [];

  return {
    beats,
    activeBeatIndex,
    activeBeat,
    activeSlot,
    activeSlotBeats,
    activeLocation,
    hasReplay: beats.length > 0,
    parallelBeats,
    positionsByCharacter,
    travelerStates,
    locationBuckets,
  };
}
