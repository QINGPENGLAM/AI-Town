function pick(rng, values) {
  return values[Math.floor(rng() * values.length)];
}

function focusLabel(memory) {
  return memory.focusLabel || memory.title;
}

function titleCaseLocation(location) {
  return location.shortName || location.name;
}

function joinNames(participants) {
  if (participants.length === 1) {
    return participants[0].name;
  }
  if (participants.length === 2) {
    return `${participants[0].name}和${participants[1].name}`;
  }
  return `${participants[0].name}、${participants[1].name}和${participants[2].name}`;
}

export function createSoloBeat({ slot, character, focusMemory, location, weather, rng }) {
  const focusTopic = focusLabel(focusMemory);
  const actions = [
    `反复琢磨“${focusTopic}”`,
    `把新的猜想写进手账`,
    `盯着周围细节，想找出下一步`,
    `借着${weather.feel}整理思路`,
  ];

  const summaries = [
    `${slot}时分，${character.name}在${titleCaseLocation(location)}独自停留，${pick(rng, actions)}。`,
    `${character.name}在${titleCaseLocation(location)}没有等人，只把注意力全压在“${focusTopic}”上。`,
    `${slot}的${titleCaseLocation(location)}相对安静，${character.name}趁机把零散线索重新排了一遍。`,
  ];

  const quote = pick(rng, [
    `“如果这条线索是真的，今晚一定还会有人出现。”`,
    `“先别急着下结论，再看一个地方就知道了。”`,
    `“故事不会平白无故冒出来，它总得有个入口。”`,
  ]);

  return {
    kind: 'solo',
    slot,
    locationId: location.id,
    locationName: location.name,
    participants: [character.id],
    participantNames: [character.name],
    summary: pick(rng, summaries),
    quote,
    topicLabel: focusTopic,
    memoryTags: [...new Set([focusTopic, ...focusMemory.tags, location.shortName])].slice(0, 4),
    memoryTitle: `${character.name}在${titleCaseLocation(location)}重新咀嚼${focusTopic}`,
    memoryText: `${slot}，${character.name}在${location.name}${pick(rng, actions)}，并把注意力继续锁定在“${focusTopic}”。`,
  };
}

export function createEncounterBeat({
  slot,
  location,
  participants,
  focusMemories,
  sharedTags,
  tone,
  relationShift,
  rng,
}) {
  const names = joinNames(participants);
  const tagPhrase =
    sharedTags.length > 0 ? `围绕“${sharedTags[0]}”越聊越深` : `把零散的消息拼成了一条新传闻`;

  const toneSummaries = {
    warm: [
      `${slot}时，${names}在${titleCaseLocation(location)}碰头，${tagPhrase}，气氛比预想中更顺。`,
      `${names}在${titleCaseLocation(location)}刚一见面就接上话头，像早就约好了同一件事。`,
    ],
    playful: [
      `${slot}时，${names}在${titleCaseLocation(location)}一边试探一边抛新消息，话里全是带笑的钩子。`,
      `${names}在${titleCaseLocation(location)}聊得飞快，谁都不肯先把底牌全部亮出来。`,
    ],
    tense: [
      `${slot}时，${names}在${titleCaseLocation(location)}的交谈带着一点火药味，但谁都没真走开。`,
      `${names}在${titleCaseLocation(location)}对同一条线索有不同判断，场面短暂发紧。`,
    ],
  };

  const quotes = {
    warm: [
      `“先把线索凑齐，今晚就能知道谁在撒网。”`,
      `“你那边的碎片，刚好能接上我这里缺的一角。”`,
    ],
    playful: [
      `“你先说真话，我就告诉你我为什么会提前到。”`,
      `“消息可以交换，但别指望我免费送完整版本。”`,
    ],
    tense: [
      `“我不是不信你，我只是不想让整座镇子跟着误判。”`,
      `“你要是再快一步，也许就不是来解释，而是来收场了。”`,
    ],
  };

  const memoryFocus =
    focusMemories.length > 0
      ? [...new Set(focusMemories.map((memory) => focusLabel(memory)))].slice(0, 2).join(' / ')
      : '今晚的新变数';

  const shiftText =
    relationShift > 0
      ? '他们之间的默契明显上升。'
      : relationShift < 0
        ? '他们之间留下了一点新的拉扯。'
        : '他们暂时谁也没彻底说服谁。';

  return {
    kind: 'encounter',
    slot,
    locationId: location.id,
    locationName: location.name,
    participants: participants.map((participant) => participant.id),
    participantNames: participants.map((participant) => participant.name),
    summary: pick(rng, toneSummaries[tone]),
    quote: pick(rng, quotes[tone]),
    topicLabel: sharedTags[0] || memoryFocus,
    memoryTags: [...new Set([sharedTags[0] || memoryFocus, ...sharedTags, location.shortName])].slice(0, 4),
    memoryTitle: `${titleCaseLocation(location)}的碰头串起了${memoryFocus}`,
    memoryText: `${slot}，${names}在${location.name}相遇，围绕${memoryFocus}交换情报。${shiftText}`,
  };
}

export function buildDailyStory({ dayNumber, weather, scene, beats, relationChanges, rng }) {
  const highlight =
    beats.find((beat) => beat.kind === 'encounter' && beat.participants.length >= 2) || beats[0];
  const closingBeat = beats[beats.length - 1];
  const topRelation = relationChanges[0];
  const spark =
    highlight.participantNames.length > 1
      ? `${highlight.participantNames.join('、')}在${highlight.locationName}把一天的碎片扣到了一起`
      : `${highlight.participantNames[0]}在${highlight.locationName}先一步嗅到了异样`;

  const titleOptions = [
    `${highlight.locationName}的今天，故事先开口了`,
    `${highlight.locationName}把线索推到了台前`,
    `${scene.name}第${dayNumber}天：${highlight.locationName}有了回声`,
  ];

  let relationshipNote = '今天的关系网没有大起大落，但张力在慢慢累积。';
  if (topRelation) {
    relationshipNote =
      topRelation.delta > 0
        ? `${topRelation.names.join('和')}明显更站在同一边了。`
        : `${topRelation.names.join('和')}之间多出了一层新的别扭。`;
  }

  return {
    title: pick(rng, titleOptions),
    summary: `第${dayNumber}天的${scene.name}是${weather.label}。${spark}。${closingBeat.summary} ${relationshipNote}`,
    quote: highlight.quote,
  };
}
