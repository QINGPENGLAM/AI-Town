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

function inferSoloTone(focusMemory, location, weather, rng) {
  const tags = focusMemory.tags || [];

  if (
    weather.label === '细雨落港' ||
    tags.includes('秘密') ||
    tags.includes('异样') ||
    tags.includes('夜晚')
  ) {
    return 'mysterious';
  }

  if (location.indoor || tags.includes('热茶') || tags.includes('等待')) {
    return 'warm';
  }

  if (tags.includes('流言') || tags.includes('聚会') || tags.includes('公告')) {
    return rng() > 0.42 ? 'playful' : 'warm';
  }

  return rng() > 0.5 ? 'mysterious' : 'playful';
}

function createVisualDirection({ tone, slot, weather, location, focusTopic, kind, participantCount }) {
  const styleLibrary = {
    warm: {
      styleId: 'watercolor',
      styleLabel: '市井江湖',
      paletteLabel: '旧纸暖金和茶汤褐绿',
      cameraId: 'push',
      cameraPair: '推镜对话中景',
      cameraSolo: '人物独白近景',
      motionPair: '并肩靠近与轻幅换步',
      motionSolo: '停顿抬眼与轻微摆袖',
    },
    playful: {
      styleId: 'storybook',
      styleLabel: '快意游侠',
      paletteLabel: '湖青、赭石和旧布米白',
      cameraId: 'track',
      cameraPair: '横移追拍镜头',
      cameraSolo: '轻快跟身镜头',
      motionPair: '抢话回身和快步试探',
      motionSolo: '碎步探身和利落抬手',
    },
    tense: {
      styleId: 'noir',
      styleLabel: '刀锋夜话',
      paletteLabel: '墨黑、旧金和冷灰留白',
      cameraId: 'locked',
      cameraPair: '压迫对峙近景',
      cameraSolo: '凝住不动的特写',
      motionPair: '停顿僵持和骤然逼近',
      motionSolo: '收势站定和短促侧身',
    },
    mysterious: {
      styleId: 'mist',
      styleLabel: '夜雨疑云',
      paletteLabel: '雨青、烟灰和潮木褐',
      cameraId: 'drift',
      cameraPair: '错层窥看镜头',
      cameraSolo: '慢漂人物镜头',
      motionPair: '交错遮挡和缓慢错身',
      motionSolo: '游移驻足和低幅回望',
    },
  };

  const lightingBySlot = {
    清晨: '晨雾斜光',
    午后: '日照切面',
    夜晚: '檐灯冷边光',
  };

  const effectsByWeather = {
    薄雾晴天: { label: '纸灰浮尘', id: 'dust' },
    海风偏大: { label: '旗角风切', id: 'gust' },
    细雨落港: { label: '雨线和积水反光', id: 'rain' },
    晚霞很亮: { label: '晚霞扫光', id: 'glow' },
  };
  const transitionBySlot = {
    清晨: { label: '刷墨开场', id: 'brush-rise' },
    午后: { label: '翻页切镜', id: 'page-slide' },
    夜晚: { label: '帘落转场', id: 'curtain-fall' },
  };

  const style = styleLibrary[tone] || styleLibrary.mysterious;
  const isPairScene = participantCount > 1;
  const effect = effectsByWeather[weather.label] || { label: '空气尘纹', id: 'dust' };
  const transition = transitionBySlot[slot] || { label: '平切转场', id: 'page-slide' };

  return {
    tone,
    styleId: style.styleId,
    styleLabel: style.styleLabel,
    paletteLabel: style.paletteLabel,
    cameraId: style.cameraId,
    cameraLabel: isPairScene ? style.cameraPair : style.cameraSolo,
    motionLabel: isPairScene ? style.motionPair : style.motionSolo,
    lightingLabel: lightingBySlot[slot] || '柔和环境光',
    transitionId: transition.id,
    transitionLabel: transition.label,
    fxId: effect.id,
    fxLabel: effect.label,
    stageLabel: `${location.shortName}${kind === 'encounter' ? '对手戏' : '独白段落'}`,
    tagline: `${focusTopic}把镜头拉向${location.shortName}`,
  };
}

function createStoryDirection({ beats, weather, scene, highlight }) {
  const toneCounts = beats.reduce((counts, beat) => {
    const tone = beat.tone || beat.direction?.tone || 'mysterious';
    counts.set(tone, (counts.get(tone) || 0) + 1);
    return counts;
  }, new Map());

  const dominantTone =
    [...toneCounts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ||
    highlight?.tone ||
    'mysterious';

  return createVisualDirection({
    tone: dominantTone,
    slot: highlight?.slot || '夜晚',
    weather,
    location: {
      shortName: highlight?.locationName || scene.name,
    },
    focusTopic: highlight?.topicLabel || highlight?.memoryTitle || scene.name,
    kind: highlight?.kind || 'encounter',
    participantCount: highlight?.participants?.length || 2,
  });
}

export function createSoloBeat({ slot, character, focusMemory, location, weather, rng }) {
  const focusTopic = focusLabel(focusMemory);
  const tone = inferSoloTone(focusMemory, location, weather, rng);
  const direction = createVisualDirection({
    tone,
    slot,
    weather,
    location,
    focusTopic,
    kind: 'solo',
    participantCount: 1,
  });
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
    tone,
    direction,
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
  weather,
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
  const direction = createVisualDirection({
    tone,
    slot,
    weather,
    location,
    focusTopic: sharedTags[0] || memoryFocus,
    kind: 'encounter',
    participantCount: participants.length,
  });

  return {
    kind: 'encounter',
    tone,
    direction,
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
  const visualDirection = createStoryDirection({ beats, weather, scene, highlight });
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
    visualDirection,
    posterLine: `${visualDirection.styleLabel} · ${visualDirection.cameraLabel} · ${visualDirection.fxLabel}`,
  };
}
