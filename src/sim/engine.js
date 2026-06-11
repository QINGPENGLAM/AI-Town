import {
  CHARACTER_TEMPLATES,
  RELATIONSHIP_LABELS,
  SEED_MEMORIES,
  TIME_SLOTS,
  TOWN_SCENE,
} from '../data/world.js';
import { buildDailyStory, createEncounterBeat, createSoloBeat } from './story.js';

const WEATHER_SEQUENCE = [
  { label: '薄雾晴天', feel: '微凉的晨风' },
  { label: '海风偏大', feel: '偏快的海风' },
  { label: '细雨落港', feel: '潮湿的细雨' },
  { label: '晚霞很亮', feel: '金色的余光' },
];

const LOCATION_SLOT_BIAS = {
  清晨: ['paper-nook', 'north-dock', 'mist-tea-house'],
  午后: ['clock-square', 'mist-tea-house', 'paper-nook'],
  夜晚: ['mist-tea-house', 'north-dock', 'clock-square'],
};

function createSeededRng(seed) {
  let value = seed % 2147483647;
  if (value <= 0) {
    value += 2147483646;
  }

  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function pick(rng, values) {
  return values[Math.floor(rng() * values.length)];
}

function weightedPick(rng, items) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let cursor = rng() * total;

  for (const item of items) {
    cursor -= item.weight;
    if (cursor <= 0) {
      return item.value;
    }
  }

  return items[items.length - 1].value;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function memoryLabel(memory) {
  return memory.focusLabel || memory.title;
}

function getLocationById(locationId) {
  return TOWN_SCENE.locations.find((location) => location.id === locationId);
}

function getCharacterById(characters, characterId) {
  return characters.find((character) => character.id === characterId);
}

function relevantMemoriesFor(character, memoryPool) {
  return memoryPool.filter(
    (memory) =>
      memory.ownerIds.includes(character.id) ||
      memory.tags.some((tag) => character.preferredTags.includes(tag)) ||
      memory.tags.includes('流言'),
  );
}

function chooseFocusMemory(character, memoryPool, rng) {
  const candidates = relevantMemoriesFor(character, memoryPool);
  return pick(rng, candidates.length > 0 ? candidates : memoryPool);
}

function chooseLocation(character, focusMemory, slot, weather, rng) {
  const bias = LOCATION_SLOT_BIAS[slot];
  const weightedLocations = TOWN_SCENE.locations.map((location) => {
    let score = 1;

    if (character.favoriteLocations.includes(location.id)) {
      score += 3;
    }
    if (bias.includes(location.id)) {
      score += 2;
    }
    if (location.tags.some((tag) => focusMemory.tags.includes(tag))) {
      score += 4;
    }
    if (location.tags.some((tag) => character.preferredTags.includes(tag))) {
      score += 2;
    }
    if (weather.label === '细雨落港' && location.indoor) {
      score += 2;
    }
    if (weather.label === '海风偏大' && location.id === 'north-dock') {
      score += 1;
    }

    return {
      value: location,
      weight: score + rng(),
    };
  });

  return weightedPick(rng, weightedLocations);
}

function groupByLocation(plans) {
  const groups = new Map();
  for (const plan of plans) {
    if (!groups.has(plan.location.id)) {
      groups.set(plan.location.id, []);
    }
    groups.get(plan.location.id).push(plan);
  }
  return [...groups.values()];
}

function overlapTags(memories) {
  const counts = new Map();
  for (const memory of memories) {
    for (const tag of memory.tags) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([tag]) => tag);
}

function computeTone(participants, sharedTags, location, rng) {
  const ids = participants.map((participant) => participant.id);
  const baseScores = [];

  for (let index = 0; index < ids.length; index += 1) {
    for (let other = index + 1; other < ids.length; other += 1) {
      baseScores.push(participants[index].relationships[ids[other]] || 0);
    }
  }

  const relationshipAverage =
    baseScores.length > 0 ? baseScores.reduce((sum, value) => sum + value, 0) / baseScores.length : 0;

  if (sharedTags.length > 0 && relationshipAverage >= 1) {
    return 'warm';
  }
  if (location.id === 'north-dock' && relationshipAverage <= 0 && rng() > 0.45) {
    return 'tense';
  }
  if (relationshipAverage < 0 && rng() > 0.35) {
    return 'tense';
  }
  return rng() > 0.55 ? 'playful' : 'warm';
}

function computePairDelta(first, second, sharedTags, tone, rng) {
  let delta = 0;

  if (sharedTags.length > 0) {
    delta += 1;
  }
  if (tone === 'warm') {
    delta += 1;
  }
  if (tone === 'tense') {
    delta -= 1;
  }
  if (first.archetype === 'anchor' && second.archetype === 'spark' && tone === 'tense') {
    delta -= 1;
  }
  if (rng() > 0.82) {
    delta += tone === 'tense' ? -1 : 1;
  }

  return clamp(delta, -2, 2);
}

function labelRelationship(score) {
  return RELATIONSHIP_LABELS.find((entry) => score >= entry.min).label;
}

export function createInitialState() {
  const characters = structuredClone(CHARACTER_TEMPLATES).map((character) => ({
    ...character,
    locationId: character.home,
    mood: character.baseMood,
    energy: 72,
    todayIntent: '等待新的一天',
    lastSeen: `${getLocationById(character.home).name}里还算平静。`,
  }));

  return {
    scene: structuredClone(TOWN_SCENE),
    seedMemories: structuredClone(SEED_MEMORIES),
    generatedMemories: [],
    storyArchive: [],
    dayNumber: 1,
    lastDay: null,
    characters,
  };
}

export async function advanceWorld(previousState, options = {}) {
  const seedOffset = options.seedOffset || 0;
  const storyGenerator = options.storyGenerator || (async (payload) => ({ provider: null, story: buildDailyStory(payload) }));
  const state = structuredClone(previousState);
  const rng = createSeededRng(state.dayNumber * 7919 + state.storyArchive.length * 101 + seedOffset * 313);
  const weather = WEATHER_SEQUENCE[(state.dayNumber - 1 + seedOffset) % WEATHER_SEQUENCE.length];
  const memoryPool = [...state.seedMemories, ...state.generatedMemories];
  const dailyFocus = new Map();
  const relationChanges = [];
  const beats = [];

  for (const character of state.characters) {
    const focusMemory = chooseFocusMemory(character, memoryPool, rng);
    dailyFocus.set(character.id, focusMemory);
    character.focusMemoryTitle = memoryLabel(focusMemory);
  }

  for (const slot of TIME_SLOTS) {
    const plans = state.characters.map((character) => {
      const focusMemory = dailyFocus.get(character.id);
      const location = chooseLocation(character, focusMemory, slot, weather, rng);

      character.locationId = location.id;
      character.todayIntent = `想在${location.shortName}推进“${memoryLabel(focusMemory)}”`;

      return {
        character,
        focusMemory,
        location,
      };
    });

    const groupedPlans = groupByLocation(plans);

    for (const group of groupedPlans) {
      const location = group[0].location;

      if (group.length === 1) {
        const [plan] = group;
        const beat = createSoloBeat({
          slot,
          character: plan.character,
          focusMemory: plan.focusMemory,
          location,
          weather,
          rng,
        });
        plan.character.mood = pick(rng, ['专注', '敏锐', '安静盘算']);
        plan.character.energy = clamp(plan.character.energy - 4 + Math.round(rng() * 2), 36, 100);
        plan.character.lastSeen = beat.summary;
        beats.push(beat);
        continue;
      }

      const participants = group.map((plan) => plan.character);
      const focusMemories = group.map((plan) => plan.focusMemory);
      const sharedTags = overlapTags(focusMemories);
      const tone = computeTone(participants, sharedTags, location, rng);

      let relationShiftTotal = 0;
      for (let index = 0; index < participants.length; index += 1) {
        for (let other = index + 1; other < participants.length; other += 1) {
          const first = participants[index];
          const second = participants[other];
          const delta = computePairDelta(first, second, sharedTags, tone, rng);
          first.relationships[second.id] = clamp((first.relationships[second.id] || 0) + delta, -4, 6);
          second.relationships[first.id] = clamp((second.relationships[first.id] || 0) + delta, -4, 6);
          relationShiftTotal += delta;

          relationChanges.push({
            key: [first.id, second.id].sort().join('-'),
            names: [first.name, second.name],
            delta,
          });
        }
      }

      const beat = createEncounterBeat({
        slot,
        location,
        participants,
        focusMemories,
        sharedTags,
        tone,
        weather,
        relationShift: relationShiftTotal,
        rng,
      });

      for (const participant of participants) {
        participant.mood = tone === 'tense' ? '嘴硬心热' : tone === 'warm' ? '被点燃了' : '兴致正高';
        participant.energy = clamp(participant.energy - 7 + Math.round(rng() * 4), 30, 100);
        participant.lastSeen = beat.summary;
      }

      beats.push(beat);
    }
  }

  const uniqueRelationChanges = [...new Map(relationChanges.map((entry) => [entry.key, entry])).values()].sort(
    (left, right) => Math.abs(right.delta) - Math.abs(left.delta),
  );

  const createdMemories = beats.map((beat, index) => ({
    id: `day-${state.dayNumber}-memory-${index + 1}-${seedOffset}`,
    ownerIds: [...beat.participants],
    focusLabel: beat.topicLabel || beat.memoryTitle,
    title: beat.memoryTitle,
    text: beat.memoryText,
    tags: beat.memoryTags || [beat.locationName, ...beat.participantNames].slice(0, 4),
    dayNumber: state.dayNumber,
  }));

  const { provider, story } = await storyGenerator({
    dayNumber: state.dayNumber,
    weather,
    scene: state.scene,
    beats,
    relationChanges: uniqueRelationChanges,
    rng,
  });

  state.generatedMemories = [...createdMemories, ...state.generatedMemories].slice(0, 12);
  state.lastDay = {
    dayNumber: state.dayNumber,
    weather,
    beats,
    relationChanges: uniqueRelationChanges,
    generatedMemories: createdMemories,
    title: story.title,
    summary: story.summary,
    quote: story.quote,
    visualDirection: story.visualDirection || null,
    posterLine: story.posterLine || '',
    storyProvider: provider,
  };
  state.storyArchive = [state.lastDay, ...state.storyArchive].slice(0, 6);
  state.dayNumber += 1;

  for (const character of state.characters) {
    character.relationshipSummary = Object.entries(character.relationships)
      .map(([otherId, score]) => {
        const other = getCharacterById(state.characters, otherId);
        return `${other.name}：${labelRelationship(score)}`;
      })
      .join(' / ');
  }

  return state;
}
