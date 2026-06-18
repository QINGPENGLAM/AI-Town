import { buildNovelLineup, getCharacterArt, resolveSpeaker } from './characterVisuals.js';
import { getReplayStage } from './replay.js';

const IDLE_TOKEN_OFFSETS = [
  [0, -10],
  [11, 4],
  [-11, 4],
  [0, 14],
  [14, -8],
  [-14, -8],
];

const STAGE_PARTICLES = [
  { left: 8, delay: '0ms', duration: '5.8s' },
  { left: 16, delay: '700ms', duration: '6.6s' },
  { left: 27, delay: '1200ms', duration: '5.2s' },
  { left: 39, delay: '400ms', duration: '7.1s' },
  { left: 52, delay: '1100ms', duration: '6.1s' },
  { left: 66, delay: '200ms', duration: '5.5s' },
  { left: 78, delay: '900ms', duration: '6.9s' },
  { left: 88, delay: '1500ms', duration: '5.9s' },
];

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function createFocusBubbleStyle(location) {
  const horizontalShift = location.x > 56 ? -18 : 18;
  const verticalShift = location.y < 30 ? 18 : -18;
  const left = clamp(location.x + horizontalShift, 18, 82);
  const top = clamp(location.y + verticalShift, 16, 84);
  return `left:${left}%;top:${top}%;`;
}

function getSlotThemeId(slot) {
  if (slot === '清晨') {
    return 'dawn';
  }
  if (slot === '午后') {
    return 'day';
  }
  if (slot === '夜晚') {
    return 'night';
  }
  return 'idle';
}

function getWeatherThemeId(label) {
  if (label === '薄雾晴天') {
    return 'mist';
  }
  if (label === '海风偏大') {
    return 'wind';
  }
  if (label === '细雨落港') {
    return 'rain';
  }
  if (label === '晚霞很亮') {
    return 'sunset';
  }
  return 'calm';
}

function inferLegacyBeatTone(beat) {
  const text = `${beat?.summary || ''} ${beat?.quote || ''}`;

  if (text.includes('火药味') || text.includes('误判') || text.includes('收场') || text.includes('不同判断')) {
    return 'tense';
  }
  if (text.includes('带笑') || text.includes('聊得飞快') || text.includes('免费送') || text.includes('试探')) {
    return 'playful';
  }
  if (text.includes('更顺') || text.includes('接上话头') || text.includes('碎片') || text.includes('凑齐')) {
    return 'warm';
  }
  if (beat?.kind === 'solo' || beat?.participants?.length === 1) {
    return 'mysterious';
  }
  return 'warm';
}

function getBeatDirection(beat, weather) {
  if (!beat) {
    return null;
  }

  if (beat.direction) {
    return beat.direction;
  }

  const tone = beat.tone || inferLegacyBeatTone(beat);
  const directionByTone = {
    warm: {
      styleId: 'watercolor',
      styleLabel: '市井江湖',
      cameraId: 'push',
      cameraLabel: beat.participants?.length > 1 ? '推镜对话中景' : '人物独白近景',
      motionLabel: beat.participants?.length > 1 ? '并肩靠近与轻幅换步' : '停顿抬眼与轻微摆袖',
    },
    playful: {
      styleId: 'storybook',
      styleLabel: '快意游侠',
      cameraId: 'track',
      cameraLabel: beat.participants?.length > 1 ? '横移追拍镜头' : '轻快跟身镜头',
      motionLabel: beat.participants?.length > 1 ? '抢话回身和快步试探' : '碎步探身和利落抬手',
    },
    tense: {
      styleId: 'noir',
      styleLabel: '刀锋夜话',
      cameraId: 'locked',
      cameraLabel: beat.participants?.length > 1 ? '压迫对峙近景' : '凝住不动的特写',
      motionLabel: beat.participants?.length > 1 ? '停顿僵持和骤然逼近' : '收势站定和短促侧身',
    },
    mysterious: {
      styleId: 'mist',
      styleLabel: '夜雨疑云',
      cameraId: 'drift',
      cameraLabel: beat.participants?.length > 1 ? '错层窥看镜头' : '慢漂人物镜头',
      motionLabel: beat.participants?.length > 1 ? '交错遮挡和缓慢错身' : '游移驻足和低幅回望',
    },
  };

  const fxByWeather = {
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

  const base = directionByTone[tone] || directionByTone.mysterious;
  const fx = fxByWeather[weather?.label] || { label: '空气尘纹', id: 'dust' };
  const transition = transitionBySlot[beat.slot] || { label: '平切转场', id: 'page-slide' };
  return {
    tone,
    ...base,
    transitionId: transition.id,
    transitionLabel: transition.label,
    fxId: fx.id,
    fxLabel: fx.label,
    stageLabel: `${beat.locationName || '场景'}${beat.kind === 'encounter' ? '对手戏' : '独白段落'}`,
  };
}

function createStaticStageCast(worldState) {
  const locationsById = new Map(worldState.scene.locations.map((location) => [location.id, location]));
  const buckets = new Map();

  for (const character of worldState.characters) {
    if (!buckets.has(character.locationId)) {
      buckets.set(character.locationId, []);
    }
    buckets.get(character.locationId).push(character);
  }

  return [...buckets.entries()].flatMap(([locationId, characters]) => {
    const location = locationsById.get(locationId);
    if (!location) {
      return [];
    }

    return characters.map((character, index) => {
      const offset = IDLE_TOKEN_OFFSETS[index % IDLE_TOKEN_OFFSETS.length];
      const ring = Math.floor(index / IDLE_TOKEN_OFFSETS.length);
      const spread = ring * 6;

      return {
        character,
        characterId: character.id,
        location,
        locationId,
        x: clamp(location.x + offset[0], 8, 92),
        y: clamp(location.y + offset[1] + spread, 10, 90),
        isActive: false,
      };
    });
  });
}

function getStageCast(worldState, replay) {
  return replay.hasReplay ? replay.travelerStates : createStaticStageCast(worldState);
}

function getStageDirection(worldState, replay) {
  const weather = worldState.lastDay?.weather;
  const baseDirection =
    worldState.lastDay?.visualDirection ||
    getBeatDirection(worldState.lastDay?.beats?.[0], weather) ||
    {};
  const activeDirection = getBeatDirection(replay.activeBeat, weather) || {};
  const merged = {
    tone: 'idle',
    styleId: 'paper',
    styleLabel: '江湖待机',
    paletteLabel: '旧宣纸和浅茶雾',
    cameraId: 'settle',
    cameraLabel: '平视定场镜头',
    motionLabel: '轻微呼吸和低频摆动',
    lightingLabel: '环境柔光',
    transitionId: 'page-slide',
    transitionLabel: '平切转场',
    fxId: 'dust',
    fxLabel: '纸面纹理',
    stageLabel: '等待第一幕',
    tagline: '先推进一天，舞台会按剧情自动切换画风和动作。',
    ...baseDirection,
    ...activeDirection,
  };

  return {
    ...merged,
    slotId: getSlotThemeId(replay.activeBeat?.slot),
    weatherId: getWeatherThemeId(worldState.lastDay?.weather?.label),
    title: replay.activeBeat
      ? `${replay.activeBeat.slot} · ${replay.activeBeat.locationName}`
      : `待机镜头 · ${worldState.scene.name}`,
    castLine: replay.activeBeat
      ? replay.activeBeat.participantNames.join('、')
      : worldState.characters.map((character) => character.name).join('、'),
    focusLine:
      replay.activeBeat?.topicLabel ||
      replay.activeBeat?.memoryTitle ||
      worldState.lastDay?.posterLine ||
      worldState.scene.subtitle,
    quote:
      replay.activeBeat?.quote ||
      worldState.lastDay?.quote ||
      '推进一天后，角色会带着新关系和新线索把舞台演起来。',
  };
}

function renderNovelStage(worldState, replay, stageDirection) {
  const lineup = buildNovelLineup(worldState, replay);
  const speaker = resolveSpeaker(lineup);
  const activeBeat = replay.activeBeat;

  return `
    <div class="novel-stage-overlay">
      <div class="novel-scene-seal">
        <span>${escapeHtml(stageDirection.transitionLabel)}</span>
        <strong>${escapeHtml(stageDirection.title)}</strong>
        <small>${escapeHtml(stageDirection.styleLabel)} · ${escapeHtml(stageDirection.fxLabel)}</small>
      </div>
      <div class="novel-portrait-lineup">
        ${lineup
          .map(
            (character) => `
              <article class="novel-portrait novel-portrait-${character.slot} ${character.isSpeaker ? 'novel-portrait-speaker' : ''} ${character.isParticipant ? 'novel-portrait-active' : 'novel-portrait-muted'}">
                <div class="novel-portrait-frame">
                  <img
                    src="${escapeHtml(character.standee)}"
                    alt="${escapeHtml(character.name)}"
                    style="--portrait-scale:${character.art.scale};object-position:${character.art.portraitPosition};"
                    loading="lazy"
                  />
                </div>
                <div class="novel-portrait-tag">
                  <strong>${escapeHtml(character.name)}</strong>
                  <span>${escapeHtml(character.isParticipant ? (character.isSpeaker ? '当前开口' : '同场登场') : character.role)}</span>
                </div>
              </article>
            `,
          )
          .join('')}
      </div>
      <article class="novel-dialogue-box">
        <div class="novel-dialogue-topline">
          <span class="novel-nameplate">${escapeHtml(speaker?.name || '旁白')}</span>
          <small>${escapeHtml(`${stageDirection.cameraLabel} · ${stageDirection.motionLabel}`)}</small>
        </div>
        <p class="novel-narration">${escapeHtml(activeBeat?.summary || stageDirection.focusLine)}</p>
        <blockquote class="novel-quote">${escapeHtml(activeBeat?.quote || stageDirection.quote)}</blockquote>
        <div class="novel-meta-strip">
          <span>${escapeHtml(stageDirection.stageLabel)}</span>
          <span>${escapeHtml(activeBeat?.topicLabel || stageDirection.focusLine)}</span>
          <span>${escapeHtml(stageDirection.fxLabel)}</span>
        </div>
      </article>
    </div>
  `;
}

function renderBootingState(options) {
  return `
    <main class="app-shell">
      <section class="hero hero-single">
        <div>
          <p class="eyebrow">AI 小镇 / NPC 社交游戏 MVP</p>
          <h1>正在恢复这座小镇的存档。</h1>
          <p class="hero-copy">这次会从房间独立存档里恢复世界状态，不再因为刷新页面而回到第一天。</p>
          ${options.errorMessage ? `<p class="notice-banner notice-error">${escapeHtml(options.errorMessage)}</p>` : ''}
        </div>
      </section>
    </main>
  `;
}

function renderEntrancePage(options) {
  const currentRoom = options.currentRoom;
  const rooms = options.rooms || [];

  return `
    <main class="app-shell">
      <section class="entrance-shell">
        <section class="entrance-hero">
          <div class="entrance-copy">
            <p class="eyebrow">AI 小镇 / 登入页</p>
            <h1>不用账号密码，点一下就能进入这个会自己长剧情的小镇。</h1>
            <p class="hero-copy">你可以先旁观，也可以晚点再用昵称加入。重点不是注册，而是快速进房、留一句话、明天看 NPC 怎么把它写进故事里。</p>
            ${options.errorMessage ? `<p class="notice-banner notice-error">${escapeHtml(options.errorMessage)}</p>` : ''}
          </div>
          <div class="entrance-actions">
            <div class="entrance-pill">无需登录</div>
            <div class="entrance-pill">无需密码</div>
            <div class="entrance-pill">点按钮立即进入</div>
            <button id="enter-current-room" class="primary-button entrance-primary-button" ${options.isBusy ? 'disabled' : ''}>
              进入 ${escapeHtml(currentRoom?.name || '当前房间')}
            </button>
            <button id="create-room-and-enter" class="secondary-button" ${options.isBusy ? 'disabled' : ''}>
              新建一个房间再进入
            </button>
          </div>
        </section>

        <section class="entrance-grid">
          <article class="panel entrance-panel">
            <div class="panel-heading">
              <p class="eyebrow">玩法介绍</p>
              <h2>第一次进来怎么玩</h2>
            </div>
            <div class="entrance-steps">
              <article class="guide-step">
                <span class="guide-step-number">1</span>
                <div>
                  <h3>先进入一个房间</h3>
                  <p>每个房间都有独立剧情和独立存档。你可以直接进当前房间，也可以新建一个自己的房间。</p>
                </div>
              </article>
              <article class="guide-step">
                <span class="guide-step-number">2</span>
                <div>
                  <h3>先旁观也可以</h3>
                  <p>进入后你可以什么都不做，只看 NPC 自己推进剧情；想参与时再输入昵称加入。</p>
                </div>
              </article>
              <article class="guide-step">
                <span class="guide-step-number">3</span>
                <div>
                  <h3>发一句话就会留下痕迹</h3>
                  <p>你的聊天消息会进入房间记忆，下一天 NPC 可能会把它当作线索、流言或误会继续演下去。</p>
                </div>
              </article>
              <article class="guide-step">
                <span class="guide-step-number">4</span>
                <div>
                  <h3>点“推进一天”看后果</h3>
                  <p>推进一天之后，观察 NPC 的新记忆、当日意图和小剧情里有没有出现你留下的内容。</p>
                </div>
              </article>
            </div>
          </article>

          <article class="panel entrance-panel">
            <div class="panel-heading">
              <p class="eyebrow">当前入口</p>
              <h2>${escapeHtml(currentRoom?.name || '当前房间')}</h2>
              <p class="muted">这是你现在点“进入房间”后会落到的地方。</p>
            </div>
            <div class="entrance-room-summary">
              <div class="room-highlight">
                <div>
                  <span>房间 ID</span>
                  <strong>${escapeHtml(currentRoom?.id || '-')}</strong>
                </div>
                <div>
                  <span>当前进度</span>
                  <strong>Day ${escapeHtml(currentRoom?.dayNumber || 1)}</strong>
                </div>
                <div>
                  <span>房间现状</span>
                  <strong>${escapeHtml(currentRoom?.lastTitle || '还没开演')}</strong>
                </div>
              </div>
              <div class="entrance-room-list">
                <p class="eyebrow">也可以从这里直接进别的房间</p>
                ${rooms
                  .map(
                    (room) => `
                      <button
                        type="button"
                        class="entrance-room-button ${room.id === currentRoom?.id ? 'entrance-room-button-active' : ''}"
                        data-enter-room="${escapeHtml(room.id)}"
                        ${options.isBusy ? 'disabled' : ''}
                      >
                        <strong>${escapeHtml(room.name)}</strong>
                        <span>Day ${room.dayNumber} · ${room.playerCount || 0} 位玩家</span>
                      </button>
                    `,
                  )
                  .join('')}
              </div>
            </div>
          </article>
        </section>
      </section>
    </main>
  `;
}

function renderRoomPanel(options) {
  const rooms = options.rooms || [];
  const currentRoom = options.currentRoom;
  const currentLink = options.shareLink ? new URL(options.shareLink).search : '';

  return `
    <section class="panel compact-panel">
      <div class="panel-heading compact-heading">
        <p class="eyebrow">房间总览</p>
        <h2>${escapeHtml(currentRoom?.name || '未选择房间')}</h2>
        <p class="muted">当前剧情在哪个房间、进行到哪一天，一眼就能看到。</p>
      </div>
      <div class="compact-stats compact-stats-room">
        <article class="compact-stat">
          <span>Day</span>
          <strong>${escapeHtml(String(currentRoom?.dayNumber || 1))}</strong>
        </article>
        <article class="compact-stat">
          <span>玩家</span>
          <strong>${escapeHtml(String(currentRoom?.playerCount || 0))}</strong>
        </article>
        <article class="compact-stat compact-stat-wide">
          <span>入口</span>
          <strong>${escapeHtml(currentLink || `?room=${currentRoom?.id || ''}`)}</strong>
        </article>
      </div>
      <p class="compact-panel-note">${escapeHtml(currentRoom?.lastTitle || '还没开演')}</p>
      <details class="compact-details">
        <summary>
          <span>切换或新建房间</span>
          <small>${rooms.length} 个房间</small>
        </summary>
        <div class="compact-details-body">
          <form id="room-create-form" class="room-create room-create-compact">
            <label class="sr-only" for="room-name-input">新房间名称</label>
            <input
              id="room-name-input"
              class="room-input"
              type="text"
              name="roomName"
              maxlength="24"
              placeholder="给新房间起个名字"
              value="${escapeHtml(options.draftRoomName || '')}"
              ${options.isBusy ? 'disabled' : ''}
            />
            <button type="submit" class="secondary-button" ${options.isBusy ? 'disabled' : ''}>新建房间</button>
          </form>
          <div class="room-list room-list-compact">
            ${rooms
              .map(
                (room) => `
                  <article class="room-card ${room.id === currentRoom?.id ? 'room-card-active' : ''}">
                    <div class="room-card-topline">
                      <div>
                        <h3>${escapeHtml(room.name)}</h3>
                        <p>Day ${room.dayNumber} · ${room.playerCount || 0} 位玩家</p>
                      </div>
                      ${room.id === currentRoom?.id ? '<span class="room-badge">当前</span>' : ''}
                    </div>
                    <button
                      type="button"
                      class="ghost-button room-switch-button"
                      data-room-switch="${escapeHtml(room.id)}"
                      ${options.isBusy || room.id === currentRoom?.id ? 'disabled' : ''}
                    >
                      ${room.id === currentRoom?.id ? '正在查看' : '切换'}
                    </button>
                  </article>
                `,
              )
              .join('')}
          </div>
        </div>
      </details>
    </section>
  `;
}

function renderPresencePanel(options) {
  const players = options.players || [];
  const messages = options.messages || [];
  const viewer = options.viewer || { mode: 'spectator', currentPlayer: null };
  const isPlayerMode = viewer.mode === 'player';

  return `
    <section class="panel compact-panel">
      <div class="panel-heading compact-heading">
        <p class="eyebrow">进入房间</p>
        <h2>${isPlayerMode ? `你是 ${escapeHtml(viewer.currentPlayer?.name || '玩家')}` : '旁观中'}</h2>
        <p class="muted">
          ${isPlayerMode
            ? '你的发言会进入房间聊天，并作为新流言写进世界记忆池。'
            : '想影响剧情时再加入，不需要先看完整长说明。'}
        </p>
      </div>
      <div class="compact-stats">
        <article class="compact-stat">
          <span>房间玩家</span>
          <strong>${players.length}</strong>
        </article>
        <article class="compact-stat">
          <span>聊天</span>
          <strong>${messages.length}</strong>
        </article>
        <article class="compact-stat">
          <span>模式</span>
          <strong>${escapeHtml(isPlayerMode ? '玩家' : '旁观')}</strong>
        </article>
      </div>
      ${
        isPlayerMode
          ? `
            <form id="player-chat-form" class="presence-form presence-form-compact">
              <label class="sr-only" for="player-chat-input">发送房间消息</label>
              <input
                id="player-chat-input"
                class="room-input"
                type="text"
                maxlength="220"
                placeholder="给 NPC 或房间里的其他玩家留一句话"
                value="${escapeHtml(viewer.chatDraft || '')}"
                ${options.isBusy ? 'disabled' : ''}
              />
              <button type="submit" class="primary-button" ${options.isBusy ? 'disabled' : ''}>发送消息</button>
              <button id="spectate-room" type="button" class="ghost-button" ${options.isBusy ? 'disabled' : ''}>切换为旁观</button>
            </form>
          `
          : `
            <form id="player-join-form" class="presence-form presence-form-compact">
              <label class="sr-only" for="player-name-input">玩家昵称</label>
              <input
                id="player-name-input"
                class="room-input"
                type="text"
                maxlength="20"
                placeholder="输入昵称加入当前房间"
                value="${escapeHtml(viewer.joinDraft || '')}"
                ${options.isBusy ? 'disabled' : ''}
              />
              <button type="submit" class="primary-button" ${options.isBusy ? 'disabled' : ''}>以玩家身份加入</button>
              <button id="spectate-room" type="button" class="ghost-button" ${options.isBusy ? 'disabled' : ''}>继续旁观</button>
            </form>
          `
      }
      <details class="compact-details">
        <summary>
          <span>30 秒玩法说明</span>
          <small>${isPlayerMode ? '你已加入' : '可选阅读'}</small>
        </summary>
        <div class="compact-details-body">
          <ol class="compact-guide-list">
            <li><strong>先选房间</strong><span>上方可以切换已有房间，或者新建一个自己的房间开始独立剧情。</span></li>
            <li><strong>决定旁观还是加入</strong><span>先旁观即可；想影响剧情时再输入昵称加入。</span></li>
            <li><strong>发言会进记忆池</strong><span>你的消息会进入房间聊天，也会变成“玩家消息”写进世界记忆。</span></li>
            <li><strong>推进一天看结果</strong><span>点击“推进一天”，看 NPC 会不会把你的线索带进第二天。</span></li>
          </ol>
        </div>
      </details>
      <details class="compact-details">
        <summary>
          <span>房间玩家</span>
          <small>${players.length} 人</small>
        </summary>
        <div class="compact-details-body presence-roster">
          <div class="chip-row">
            ${
              players.length > 0
                ? players
                    .map(
                      (player) => `
                        <span class="chip ${viewer.currentPlayer?.id === player.id ? 'chip-active' : ''}">
                          ${escapeHtml(player.name)}
                        </span>
                      `,
                    )
                    .join('')
                : '<span class="muted">暂时还没有玩家加入。</span>'
            }
          </div>
        </div>
      </details>
      <details class="compact-details">
        <summary>
          <span>房间聊天</span>
          <small>${messages.length} 条</small>
        </summary>
        <div class="compact-details-body presence-chat compact-scroll">
          <div class="message-list">
            ${
              messages.length > 0
                ? messages
                    .map(
                      (message) => `
                        <article class="message-card ${message.type === 'system' ? 'message-card-system' : ''}">
                          <div class="message-header">
                            <strong>${escapeHtml(message.authorName)}</strong>
                            <span>${escapeHtml(new Date(message.createdAt).toLocaleString('zh-CN', {
                              month: 'numeric',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            }))}</span>
                          </div>
                          <p>${escapeHtml(message.text)}</p>
                        </article>
                      `,
                    )
                    .join('')
                : '<p class="muted">这个房间还没有聊天记录。</p>'
            }
          </div>
        </div>
      </details>
    </section>
  `;
}

function renderReplayPanel(replay, options) {
  if (!replay.hasReplay || !replay.activeBeat) {
    return `
      <div class="scene-replay scene-replay-empty">
        <p class="eyebrow">当日演出回放</p>
        <h3>推进一天后，这里会开始动起来。</h3>
        <p class="muted">清晨、午后、夜晚的 NPC 位置、画风和对白会一起进入 2D 舞台，不再只是文字摘要。</p>
      </div>
    `;
  }

  const activeBeat = replay.activeBeat;
  const activeDirection = getBeatDirection(activeBeat, options.weather);
  const beatCount = replay.beats.length;

  return `
    <div class="scene-replay">
      <div class="scene-replay-topline scene-replay-stagebar">
        <button id="replay-prev" type="button" class="ghost-button scene-replay-step" ${options.playback.activeBeatIndex <= 0 ? 'disabled' : ''}>上一幕</button>
        <div class="scene-replay-status">
          <p class="eyebrow">幕切换</p>
          <h3>${escapeHtml(activeBeat.slot)} · ${escapeHtml(activeBeat.locationName)}</h3>
          <p class="muted">${escapeHtml(`第 ${options.playback.activeBeatIndex + 1} 幕 / 共 ${beatCount} 幕 · ${activeBeat.participantNames.join('、')}正在推进“${activeBeat.topicLabel || activeBeat.memoryTitle}”。`)}</p>
        </div>
        <button id="replay-next" type="button" class="ghost-button scene-replay-step" ${options.playback.activeBeatIndex >= beatCount - 1 ? 'disabled' : ''}>下一幕</button>
        <button id="replay-auto" type="button" class="secondary-button scene-replay-auto" ${beatCount <= 1 ? 'disabled' : ''}>
          ${options.playback.isPlaying ? '停止回放' : '自动回放'}
        </button>
      </div>

      <div class="scene-beat-strip">
        ${replay.beats
          .map((beat, index) => {
            const beatDirection = getBeatDirection(beat, options.weather);
            return `
              <button
                type="button"
                class="beat-pill ${index === options.playback.activeBeatIndex ? 'beat-pill-active' : ''}"
                data-beat-index="${index}"
              >
                <span>${escapeHtml(beat.slot)}</span>
                <strong>${escapeHtml(beat.participantNames.join('、'))}</strong>
                <small>${escapeHtml(`${beat.locationName} · ${beatDirection?.styleLabel || '剧情演出'}`)}</small>
              </button>
            `;
          })
          .join('')}
      </div>
      <details class="compact-details scene-replay-details">
        <summary>
          <span>展开当前剧情说明</span>
          <small>${replay.parallelBeats.length > 0 ? `还有 ${replay.parallelBeats.length} 条支线` : '聚焦当前主线'}</small>
        </summary>
        <div class="compact-details-body">
          <div class="scene-replay-grid">
            <article class="scene-dialogue-card">
              <p class="eyebrow">当前对白</p>
              <h4>${escapeHtml(activeBeat.participantNames.join('、'))}</h4>
              <p class="scene-direction-line">${escapeHtml(`${activeDirection?.styleLabel || '剧情演出'} · ${activeDirection?.cameraLabel || '镜头推进'} · ${activeDirection?.motionLabel || '轻动作'}`)}</p>
              <p>${escapeHtml(activeBeat.summary)}</p>
              <blockquote>${escapeHtml(activeBeat.quote)}</blockquote>
            </article>
            <article class="scene-dialogue-card scene-dialogue-card-muted">
              <p class="eyebrow">同一时段，其他地方</p>
              <h4>${escapeHtml(activeBeat.slot)}里还发生了什么</h4>
              ${
                replay.parallelBeats.length > 0
                  ? replay.parallelBeats
                      .map(
                        (beat) => `
                          <div class="parallel-beat">
                            <strong>${escapeHtml(beat.locationName)} · ${escapeHtml(beat.participantNames.join('、'))}</strong>
                            <p>${escapeHtml(beat.summary)}</p>
                          </div>
                        `,
                      )
                      .join('')
                  : '<p class="muted">这一时段大家都聚在同一处，剧情火力集中在这里。</p>'
              }
            </article>
          </div>
        </div>
      </details>
    </div>
  `;
}

function renderLocationMap(worldState, options) {
  const replay = getReplayStage(worldState, options.playback?.activeBeatIndex || 0);
  const stageCast = getStageCast(worldState, replay);
  const stageDirection = getStageDirection(worldState, replay);
  const occupantsByLocation = replay.hasReplay ? replay.locationBuckets : new Map();

  if (!replay.hasReplay) {
    for (const character of worldState.characters) {
      if (!occupantsByLocation.has(character.locationId)) {
        occupantsByLocation.set(character.locationId, []);
      }
      occupantsByLocation.get(character.locationId).push(character);
    }
  }

  const activeLocationDescription =
    replay.activeLocation?.description ||
    worldState.scene.locations.find((location) => location.id === replay.activeBeat?.locationId)?.description ||
    worldState.scene.subtitle;
  const locationCards = worldState.scene.locations
    .map((location) => {
      const occupants = occupantsByLocation.get(location.id) || [];
      return `
        <article class="story-location-card ${replay.activeBeat?.locationId === location.id ? 'story-location-card-active' : ''}">
          <div class="story-location-topline">
            <strong>${escapeHtml(location.name)}</strong>
            <span>${occupants.length} 人</span>
          </div>
          <small>${escapeHtml(location.tags.slice(0, 3).join(' / '))}</small>
        </article>
      `;
    })
    .join('');

  return `
    <section class="panel map-panel">
      <div class="panel-heading">
        <p class="eyebrow">${replay.hasReplay ? '2D 动画舞台' : '待机舞台'}</p>
        <h2>${escapeHtml(worldState.scene.name)}</h2>
        <p class="muted">${escapeHtml(replay.hasReplay ? `${stageDirection.styleLabel} · ${stageDirection.cameraLabel} · ${stageDirection.fxLabel}` : '先推进一天，舞台就会根据剧情自动切换画风、粒子和角色动作。')}</p>
      </div>
      <div class="stage-layout">
        <div class="stage-main">
          <div class="scene-board story-stage story-stage-${escapeHtml(stageDirection.styleId)} story-stage-slot-${escapeHtml(stageDirection.slotId)} story-stage-weather-${escapeHtml(stageDirection.weatherId)} story-camera-${escapeHtml(stageDirection.cameraId)} story-transition-${escapeHtml(stageDirection.transitionId)} story-fx-${escapeHtml(stageDirection.fxId)}">
            <div class="story-stage-backdrop">
              <span class="story-stage-glow story-stage-glow-large"></span>
              <span class="story-stage-glow story-stage-glow-small"></span>
              <span class="story-stage-haze"></span>
            </div>
            <div class="story-stage-transition">
              <span class="story-stage-stroke"></span>
              <span class="story-stage-stroke"></span>
              <span class="story-stage-stroke"></span>
            </div>
            <div class="story-stage-floor"></div>
            <div class="story-stage-landmarks">
              ${worldState.scene.locations
                .map((location) => {
                  const occupants = occupantsByLocation.get(location.id) || [];
                  return `
                    <article
                      class="stage-landmark stage-landmark-${location.id} ${location.indoor ? 'stage-landmark-indoor' : ''} ${replay.activeBeat?.locationId === location.id ? 'stage-landmark-active' : ''}"
                      style="left:${location.x}%;top:${location.y}%;"
                    >
                      <span class="stage-landmark-body"></span>
                      <div class="stage-landmark-label">
                        <strong>${escapeHtml(location.shortName)}</strong>
                        <span>${occupants.length} 人</span>
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>
            <div class="story-stage-particles">
              ${STAGE_PARTICLES.map(
                (particle) => `
                  <span
                    class="story-stage-particle"
                    style="--particle-left:${particle.left}%;--particle-delay:${particle.delay};--particle-duration:${particle.duration};"
                  ></span>
                `,
              ).join('')}
            </div>
            <div class="story-stage-cast">
              ${stageCast
                .map((traveler, index) => {
                  const from = options.playback.previousPositions?.[traveler.characterId] || traveler;
                  const art = getCharacterArt(traveler.characterId);
                  return `
                    <article
                      class="stage-actor ${traveler.isActive ? 'stage-actor-active' : ''}"
                      style="
                        --from-x:${from.x}%;
                        --from-y:${from.y}%;
                        --to-x:${traveler.x}%;
                        --to-y:${traveler.y}%;
                        --actor:${traveler.character.color};
                        --actor-soft:${traveler.character.accent};
                        --actor-delay:${index * 90}ms;
                        --actor-float:${3.2 + index * 0.28}s;
                        --actor-scale:${art.scale};
                      "
                    >
                      <span class="stage-actor-shadow"></span>
                      <span class="stage-actor-halo"></span>
                      <span class="stage-actor-art">
                        <img
                          src="${escapeHtml(art.standee)}"
                          alt="${escapeHtml(traveler.character.name)}"
                          style="object-position:${art.portraitPosition};"
                          loading="lazy"
                        />
                      </span>
                      <div class="stage-actor-label">
                        <strong>${escapeHtml(traveler.character.name)}</strong>
                        <small>${escapeHtml(traveler.isActive ? stageDirection.motionLabel : traveler.location.shortName)}</small>
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>
            ${renderNovelStage(worldState, replay, stageDirection)}
            ${
              replay.activeLocation
                ? `
                  <article class="scene-focus-bubble" style="${createFocusBubbleStyle(replay.activeLocation)}">
                    <p>${escapeHtml(replay.activeBeat.slot)} · ${escapeHtml(replay.activeLocation.shortName)}</p>
                    <h3>${escapeHtml(replay.activeBeat.participantNames.join('、'))}</h3>
                    <blockquote>${escapeHtml(replay.activeBeat.quote)}</blockquote>
                  </article>
                `
                : ''
            }
          </div>
          ${renderReplayPanel(replay, { ...options, weather: worldState.lastDay?.weather })}
        </div>
        <aside class="stage-sidebar">
          <article class="stage-side-card">
            <p class="eyebrow">${replay.hasReplay ? '当前镜头' : '舞台设定'}</p>
            <h3>${escapeHtml(stageDirection.title)}</h3>
            <p class="muted">${escapeHtml(activeLocationDescription)}</p>
            <p class="stage-scene-cast">${escapeHtml(stageDirection.castLine)}</p>
            <div class="stage-direction-strip stage-direction-strip-sidebar">
              <article class="direction-chip">
                <span>画风</span>
                <strong>${escapeHtml(stageDirection.styleLabel)}</strong>
              </article>
              <article class="direction-chip">
                <span>镜头</span>
                <strong>${escapeHtml(stageDirection.cameraLabel)}</strong>
              </article>
              <article class="direction-chip">
                <span>转场</span>
                <strong>${escapeHtml(stageDirection.transitionLabel)}</strong>
              </article>
              <article class="direction-chip">
                <span>特效</span>
                <strong>${escapeHtml(stageDirection.fxLabel)}</strong>
              </article>
            </div>
          </article>
          <article class="stage-side-card">
            <div class="stage-side-heading">
              <div>
                <p class="eyebrow">地点索引</p>
                <h3>右侧场景标签</h3>
              </div>
              <span>${worldState.scene.locations.length} 处</span>
            </div>
            <div class="story-location-strip stage-location-strip">
              ${locationCards}
            </div>
          </article>
        </aside>
      </div>
    </section>
  `;
}

function renderCharacterCards(worldState) {
  const locationNameById = new Map(worldState.scene.locations.map((location) => [location.id, location.name]));

  return `
    <section class="panel compact-panel">
      <div class="panel-heading compact-heading">
        <p class="eyebrow">3 个角色</p>
        <h2>NPC 状态</h2>
        <p class="muted">只保留判断剧情走向最关键的状态。</p>
      </div>
      <div class="character-grid">
        ${worldState.characters
          .map((character) => {
            const art = getCharacterArt(character.id);
            return `
              <article class="character-card character-card-compact" style="--card-accent:${character.color};--card-soft:${character.accent}">
                <div class="character-portrait">
                  <img
                    src="${escapeHtml(art.standee)}"
                    alt="${escapeHtml(character.name)}"
                    style="object-position:${art.cardPosition};"
                    loading="lazy"
                  />
                </div>
                <div class="character-topline">
                  <span class="avatar">${escapeHtml(character.name.slice(0, 1))}</span>
                  <div>
                    <h3>${escapeHtml(character.name)}</h3>
                    <p>${escapeHtml(character.role)}</p>
                  </div>
                </div>
                <div class="compact-stats compact-stats-character">
                  <article class="compact-stat">
                    <span>地点</span>
                    <strong>${escapeHtml(locationNameById.get(character.locationId) || '-')}</strong>
                  </article>
                  <article class="compact-stat">
                    <span>情绪</span>
                    <strong>${escapeHtml(character.mood)}</strong>
                  </article>
                </div>
                <p class="character-goal-line"><strong>今日意图</strong>${escapeHtml(character.todayIntent)}</p>
                <p class="character-summary">${escapeHtml(character.goal)}</p>
                <div class="chip-row">
                  ${character.traits.map((trait) => `<span class="chip">${escapeHtml(trait)}</span>`).join('')}
                </div>
                <details class="compact-details compact-details-inline">
                  <summary>
                    <span>关系变化</span>
                    <small>展开</small>
                  </summary>
                  <div class="compact-details-body">
                    <p class="relationship-line">${escapeHtml(character.relationshipSummary || '关系还没开始波动。')}</p>
                  </div>
                </details>
              </article>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

function renderDayStory(worldState, options) {
  const day = worldState.lastDay;

  if (!day) {
    return `
      <section class="panel">
        <div class="panel-heading">
          <p class="eyebrow">每日小剧情</p>
          <h2>还没开演</h2>
          <p class="muted">点击“推进一天”后，角色会根据记忆和关系自动生成一段新剧情。</p>
        </div>
      </section>
    `;
  }

  return `
    <section class="panel compact-panel">
      <div class="panel-heading compact-heading">
        <p class="eyebrow">每日小剧情</p>
        <h2>${escapeHtml(day.title)}</h2>
        <p class="muted">${escapeHtml(day.summary)}</p>
      </div>
      <blockquote class="story-quote">${escapeHtml(day.quote)}</blockquote>
      <details class="compact-details day-story-details">
        <summary>
          <span>展开全部幕摘要</span>
          <small>${day.beats.length} 幕</small>
        </summary>
        <div class="compact-details-body">
          <div class="timeline">
            ${day.beats
              .map((beat, index) => {
                const beatDirection = getBeatDirection(beat, day.weather);
                return `
                  <button
                    type="button"
                    class="timeline-item timeline-item-button ${index === options.playback.activeBeatIndex ? 'timeline-item-active' : ''}"
                    data-beat-index="${index}"
                  >
                    <div class="timeline-meta">
                      <span>${escapeHtml(beat.slot)}</span>
                      <span>${escapeHtml(beat.locationName)}</span>
                    </div>
                    <h3>${escapeHtml(beat.participantNames.join('、'))}</h3>
                    <p class="timeline-scene-note">${escapeHtml(`${beatDirection?.styleLabel || '江湖演出'} · ${beatDirection?.transitionLabel || '切镜'} · ${beatDirection?.fxLabel || '场景特效'}`)}</p>
                    <p>${escapeHtml(beat.summary)}</p>
                    <p class="timeline-quote">${escapeHtml(beat.quote)}</p>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      </details>
    </section>
  `;
}

function renderMemoryLists(worldState) {
  return `
    <section class="panel compact-panel">
      <div class="panel-heading compact-heading">
        <p class="eyebrow">世界记忆</p>
        <h2>记忆池</h2>
        <p class="muted">默认先收起来，需要追溯时再展开，不占主界面高度。</p>
      </div>
      <div class="compact-stats">
        <article class="compact-stat">
          <span>种子记忆</span>
          <strong>${worldState.seedMemories.length}</strong>
        </article>
        <article class="compact-stat">
          <span>新生成</span>
          <strong>${worldState.generatedMemories.length}</strong>
        </article>
      </div>
      <div class="panel-split panel-split-compact">
        <details class="compact-details">
          <summary>
            <span>初始记忆池</span>
            <small>${worldState.seedMemories.length} 条</small>
          </summary>
          <div class="compact-details-body memory-list compact-scroll">
            ${worldState.seedMemories
              .map(
                (memory) => `
                  <article class="memory-card">
                    <h3>${escapeHtml(memory.title)}</h3>
                    <p>${escapeHtml(memory.text)}</p>
                  </article>
                `,
              )
              .join('')}
          </div>
        </details>
        <details class="compact-details">
          <summary>
            <span>最近记忆</span>
            <small>${worldState.generatedMemories.length} 条</small>
          </summary>
          <div class="compact-details-body memory-list recent-memory-list compact-scroll">
            ${worldState.generatedMemories.length > 0
              ? worldState.generatedMemories
                  .map(
                    (memory) => `
                      <article class="memory-card recent-memory">
                        <h3>${escapeHtml(memory.title)}</h3>
                        <p>${escapeHtml(memory.text)}</p>
                      </article>
                    `,
                  )
                  .join('')
              : '<p class="muted">今天还没有新记忆入库。</p>'}
          </div>
        </details>
      </div>
    </section>
  `;
}

function renderArchive(worldState) {
  if (worldState.storyArchive.length === 0) {
    return '';
  }

  return `
    <section class="panel compact-panel">
      <div class="panel-heading compact-heading">
        <p class="eyebrow">故事回看</p>
        <h2>最近 6 天</h2>
      </div>
      <details class="compact-details">
        <summary>
          <span>展开近期剧情</span>
          <small>${worldState.storyArchive.length} 天</small>
        </summary>
        <div class="compact-details-body">
          <div class="archive-grid">
            ${worldState.storyArchive
              .map(
                (day) => `
                  <article class="archive-card">
                    <span>Day ${day.dayNumber}</span>
                    <h3>${escapeHtml(day.title)}</h3>
                    <p>${escapeHtml(day.summary)}</p>
                  </article>
                `,
              )
              .join('')}
          </div>
        </div>
      </details>
    </section>
  `;
}

function renderDashboard(worldState, options) {
  const tabs = [
    {
      id: 'story',
      label: '剧情',
      meta: worldState.lastDay ? `${worldState.lastDay.beats.length} 幕` : '等待开场',
    },
    {
      id: 'room',
      label: '房间',
      meta: `Day ${options.currentRoom?.dayNumber || 1}`,
    },
    {
      id: 'presence',
      label: '互动',
      meta: `${options.players?.length || 0} 人 / ${options.messages?.length || 0} 条`,
    },
    {
      id: 'cast',
      label: '角色',
      meta: `${worldState.characters.length} 人`,
    },
    {
      id: 'memory',
      label: '记忆',
      meta: `${worldState.seedMemories.length + worldState.generatedMemories.length} 条`,
    },
  ];

  const activeTab = tabs.some((tab) => tab.id === options.activeDashboardTab) ? options.activeDashboardTab : 'story';
  let content = '';

  if (activeTab === 'story') {
    content = `
      <div class="dashboard-pane-stack">
        ${renderDayStory(worldState, options)}
        ${renderArchive(worldState)}
      </div>
    `;
  } else if (activeTab === 'room') {
    content = renderRoomPanel(options);
  } else if (activeTab === 'presence') {
    content = renderPresencePanel(options);
  } else if (activeTab === 'cast') {
    content = renderCharacterCards(worldState);
  } else if (activeTab === 'memory') {
    content = renderMemoryLists(worldState);
  }

  return `
    <section class="dashboard-shell">
      <div class="dashboard-tabbar" role="tablist" aria-label="信息面板">
        ${tabs
          .map(
            (tab) => `
              <button
                type="button"
                class="dashboard-tab ${tab.id === activeTab ? 'dashboard-tab-active' : ''}"
                data-dashboard-tab="${tab.id}"
                role="tab"
                aria-selected="${tab.id === activeTab ? 'true' : 'false'}"
              >
                <strong>${escapeHtml(tab.label)}</strong>
                <span>${escapeHtml(tab.meta)}</span>
              </button>
            `,
          )
          .join('')}
      </div>
      <div class="dashboard-pane">
        ${content}
      </div>
    </section>
  `;
}

export function renderApp(target, worldState, options) {
  if (!worldState) {
    target.innerHTML = renderBootingState(options);
    return;
  }

  if (!options.hasEnteredPortal) {
    target.innerHTML = renderEntrancePage(options);
    return;
  }

  const currentDayLabel = `第 ${worldState.dayNumber} 天`;
  const providerLabel = options.runtime?.storyProvider?.label || '未设置';
  const persistenceLabel = options.runtime?.persistence?.label || '未设置';
  const persistencePath = options.runtime?.persistence?.path || '';
  const currentRoom = options.currentRoom || null;
  const currentWeather = worldState.lastDay?.weather?.label || '等待开场';
  const currentTitle = worldState.lastDay?.title || '今天还没开演';
  const playerCount = options.players?.length || 0;
  const viewerModeLabel = options.viewer?.mode === 'player' ? `玩家：${options.viewer?.currentPlayer?.name || '已加入'}` : '旁观模式';

  target.innerHTML = `
    <main class="app-shell">
      <section class="hero hero-compact">
        <div class="hero-compact-main">
          <p class="eyebrow">AI 小镇 / NPC 社交游戏 MVP</p>
          <div class="hero-compact-titleline">
            <h1>${escapeHtml(worldState.scene.name)}</h1>
            <span class="day-badge">${currentDayLabel}</span>
          </div>
          <p class="hero-copy">${escapeHtml(currentTitle)}</p>
          <div class="hero-chip-row">
            <span class="hero-chip">天气 · ${escapeHtml(currentWeather)}</span>
            <span class="hero-chip">房间 · ${escapeHtml(currentRoom?.name || '未选择')}</span>
            <span class="hero-chip">玩家 · ${escapeHtml(String(playerCount))}</span>
            <span class="hero-chip">${escapeHtml(viewerModeLabel)}</span>
          </div>
          ${options.errorMessage ? `<p class="notice-banner notice-error">${escapeHtml(options.errorMessage)}</p>` : ''}
        </div>
        <div class="hero-side hero-side-compact">
          <div class="meta-stack meta-stack-compact">
            <div class="meta-card">
              <span>剧情模式</span>
              <strong>${escapeHtml(providerLabel)}</strong>
            </div>
            <div class="meta-card">
              <span>存档状态</span>
              <strong>${escapeHtml(persistenceLabel)}</strong>
              <small>${escapeHtml(persistencePath)}</small>
            </div>
          </div>
          <div class="controls controls-compact">
            <button id="advance-day" class="primary-button" ${options.isBusy ? 'disabled' : ''}>
              ${options.isBusy ? '处理中...' : worldState.lastDay ? '继续推进一天' : '推进一天'}
            </button>
            <button id="auto-play" class="secondary-button" ${options.isAutoPlaying || options.isBusy ? 'disabled' : ''}>
              ${options.isAutoPlaying ? '自动推进中...' : '自动连播 3 天'}
            </button>
            <button id="retry-day" class="secondary-button" ${options.canRetry && !options.isBusy ? '' : 'disabled'}>
              重试今天
            </button>
            <button id="reset-world" class="ghost-button" ${options.isBusy ? 'disabled' : ''}>重置世界</button>
          </div>
        </div>
      </section>

      <section class="content-grid">
        ${renderLocationMap(worldState, options)}
        ${renderDashboard(worldState, options)}
      </section>
    </main>
  `;
}
