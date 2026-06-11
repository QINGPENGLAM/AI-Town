import { getReplayStage } from './replay.js';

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

  return `
    <section class="panel">
      <div class="panel-heading">
        <p class="eyebrow">共享房间</p>
        <h2>${escapeHtml(currentRoom?.name || '未选择房间')}</h2>
        <p class="muted">每个房间都是独立的小镇进度，适合做不同剧情分支或分享专属入口。</p>
      </div>
      <div class="room-highlight">
        <div>
          <span>当前房间 ID</span>
          <strong>${escapeHtml(currentRoom?.id || '-')}</strong>
        </div>
        <div>
          <span>房间链接</span>
          <small class="room-link">${escapeHtml(options.shareLink || '-')}</small>
        </div>
      </div>
      <form id="room-create-form" class="room-create">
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
      <div class="room-list">
        ${rooms
          .map(
            (room) => `
              <article class="room-card ${room.id === currentRoom?.id ? 'room-card-active' : ''}">
                <div class="room-card-topline">
                  <div>
                    <h3>${escapeHtml(room.name)}</h3>
                    <p>Day ${room.dayNumber} · ${room.playerCount || 0} 位玩家 · ${escapeHtml(room.lastTitle)}</p>
                  </div>
                  ${room.id === currentRoom?.id ? '<span class="room-badge">当前</span>' : ''}
                </div>
                <button
                  type="button"
                  class="ghost-button room-switch-button"
                  data-room-switch="${escapeHtml(room.id)}"
                  ${options.isBusy || room.id === currentRoom?.id ? 'disabled' : ''}
                >
                  ${room.id === currentRoom?.id ? '正在查看' : '切换到这个房间'}
                </button>
              </article>
            `,
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderPresencePanel(options) {
  const players = options.players || [];
  const messages = options.messages || [];
  const viewer = options.viewer || { mode: 'spectator', currentPlayer: null };
  const isPlayerMode = viewer.mode === 'player';

  return `
    <section class="panel">
      <div class="panel-heading">
        <p class="eyebrow">进入房间</p>
        <h2>${isPlayerMode ? `你是 ${escapeHtml(viewer.currentPlayer?.name || '玩家')}` : '先看懂玩法，再决定要不要加入'}</h2>
        <p class="muted">
          ${isPlayerMode
            ? '你的发言会进入房间聊天，并作为新流言写进世界记忆池。'
            : '这是一个“你说一句话，NPC 明天会把它带进剧情里”的小镇房间。'}
        </p>
      </div>
      <div class="how-to-play">
        <div class="how-to-play-header">
          <strong>30 秒玩法说明</strong>
          <span>${isPlayerMode ? '你已经在房间里了' : '第一次进来建议先看这里'}</span>
        </div>
        <div class="how-to-play-steps">
          <article class="guide-step">
            <span class="guide-step-number">1</span>
            <div>
              <h3>先选房间</h3>
              <p>上方可以切换已有房间，或者新建一个自己的房间开始独立剧情。</p>
            </div>
          </article>
          <article class="guide-step">
            <span class="guide-step-number">2</span>
            <div>
              <h3>两种进入方式</h3>
              <p>不想参与就继续旁观；想影响剧情就输入昵称，以玩家身份加入房间。</p>
            </div>
          </article>
          <article class="guide-step">
            <span class="guide-step-number">3</span>
            <div>
              <h3>发一句话就能改剧情</h3>
              <p>你的消息会进入房间聊天，也会变成“玩家消息”写进世界记忆。</p>
            </div>
          </article>
          <article class="guide-step">
            <span class="guide-step-number">4</span>
            <div>
              <h3>推进一天看结果</h3>
              <p>点击“推进一天”，观察 NPC 会不会把你的线索、流言或提醒带进第二天。</p>
            </div>
          </article>
        </div>
      </div>
      ${
        isPlayerMode
          ? `
            <div class="presence-status">
              <span>当前身份</span>
              <strong>${escapeHtml(viewer.currentPlayer?.name || '玩家')}</strong>
              <button id="spectate-room" type="button" class="ghost-button">切换为旁观</button>
            </div>
            <form id="player-chat-form" class="presence-form">
              <label class="sr-only" for="player-chat-input">发送房间消息</label>
              <textarea
                id="player-chat-input"
                class="room-textarea"
                maxlength="220"
                placeholder="给 NPC 或房间里的其他玩家留一句话"
                ${options.isBusy ? 'disabled' : ''}
              >${escapeHtml(viewer.chatDraft || '')}</textarea>
              <button type="submit" class="primary-button" ${options.isBusy ? 'disabled' : ''}>发送消息</button>
            </form>
          `
          : `
            <form id="player-join-form" class="presence-form">
              <p class="form-helper">如果你只是想看剧情，点“继续旁观”；如果你想插一句话影响 NPC，输入昵称后加入。</p>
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
      <div class="presence-roster">
        <div class="presence-title-row">
          <h3>房间玩家</h3>
          <span>${players.length} 人</span>
        </div>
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
      <div class="presence-chat">
        <div class="presence-title-row">
          <h3>房间聊天</h3>
          <span>${messages.length} 条</span>
        </div>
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
    </section>
  `;
}

function renderReplayPanel(replay, options) {
  if (!replay.hasReplay || !replay.activeBeat) {
    return `
      <div class="scene-replay scene-replay-empty">
        <p class="eyebrow">当日演出回放</p>
        <h3>推进一天后，这里会开始动起来。</h3>
        <p class="muted">清晨、午后、夜晚的 NPC 位置和交流会在地图上回放出来，不再只是文字摘要。</p>
      </div>
    `;
  }

  const activeBeat = replay.activeBeat;
  const beatCount = replay.beats.length;

  return `
    <div class="scene-replay">
      <div class="scene-replay-topline">
        <div>
          <p class="eyebrow">当日演出回放</p>
          <h3>${escapeHtml(activeBeat.slot)} · ${escapeHtml(activeBeat.locationName)}</h3>
          <p class="muted">${escapeHtml(activeBeat.participantNames.join('、'))}正在推进“${escapeHtml(activeBeat.topicLabel || activeBeat.memoryTitle)}”。</p>
        </div>
        <div class="scene-replay-controls">
          <button id="replay-prev" type="button" class="ghost-button" ${options.playback.activeBeatIndex <= 0 ? 'disabled' : ''}>上一幕</button>
          <button id="replay-auto" type="button" class="secondary-button" ${beatCount <= 1 ? 'disabled' : ''}>
            ${options.playback.isPlaying ? '停止回放' : '自动回放'}
          </button>
          <button id="replay-next" type="button" class="ghost-button" ${options.playback.activeBeatIndex >= beatCount - 1 ? 'disabled' : ''}>下一幕</button>
        </div>
      </div>

      <div class="scene-beat-strip">
        ${replay.beats
          .map(
            (beat, index) => `
              <button
                type="button"
                class="beat-pill ${index === options.playback.activeBeatIndex ? 'beat-pill-active' : ''}"
                data-beat-index="${index}"
              >
                <span>${escapeHtml(beat.slot)}</span>
                <strong>${escapeHtml(beat.participantNames.join('、'))}</strong>
                <small>${escapeHtml(beat.locationName)}</small>
              </button>
            `,
          )
          .join('')}
      </div>

      <div class="scene-replay-grid">
        <article class="scene-dialogue-card">
          <p class="eyebrow">当前对白</p>
          <h4>${escapeHtml(activeBeat.participantNames.join('、'))}</h4>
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
  `;
}

function renderLocationMap(worldState, options) {
  const replay = getReplayStage(worldState, options.playback?.activeBeatIndex || 0);
  const occupantsByLocation = replay.hasReplay ? replay.locationBuckets : new Map();

  if (!replay.hasReplay) {
    for (const character of worldState.characters) {
      if (!occupantsByLocation.has(character.locationId)) {
        occupantsByLocation.set(character.locationId, []);
      }
      occupantsByLocation.get(character.locationId).push(character);
    }
  }

  return `
    <section class="panel map-panel">
      <div class="panel-heading">
        <p class="eyebrow">${replay.hasReplay ? '动态主地图' : '单场景主地图'}</p>
        <h2>${escapeHtml(worldState.scene.name)}</h2>
        <p class="muted">${escapeHtml(replay.hasReplay ? '现在可以回放 NPC 在一天里的走位和互动。' : worldState.scene.subtitle)}</p>
      </div>
      <div class="scene-board">
        ${worldState.scene.locations
          .map((location) => {
            const occupants = occupantsByLocation.get(location.id) || [];
            return `
              <article
                class="scene-node ${location.indoor ? 'scene-node-indoor' : ''} ${replay.activeBeat?.locationId === location.id ? 'scene-node-active' : ''}"
                style="left:${location.x}%;top:${location.y}%;"
              >
                <div class="scene-node-header">
                  <h3>${escapeHtml(location.shortName)}</h3>
                  <span>${occupants.length} 人</span>
                </div>
                <p>${escapeHtml(location.description)}</p>
                <div class="occupants">
                  ${occupants
                    .map(
                      (character) => `
                        <span class="occupant ${replay.activeBeat?.participants.includes(character.id) ? 'occupant-active' : ''}" style="--occupant:${character.color}">
                          ${escapeHtml(character.name)}
                        </span>
                      `,
                    )
                    .join('')}
                </div>
              </article>
            `;
          })
          .join('')}
        ${
          replay.hasReplay
            ? `
              ${replay.travelerStates
                .map((traveler) => {
                  const from = options.playback.previousPositions?.[traveler.characterId] || traveler;
                  return `
                    <article
                      class="scene-traveler ${traveler.isActive ? 'scene-traveler-active' : ''}"
                      style="
                        --from-x:${from.x}%;
                        --from-y:${from.y}%;
                        --to-x:${traveler.x}%;
                        --to-y:${traveler.y}%;
                        --traveler:${traveler.character.color};
                        --traveler-soft:${traveler.character.accent};
                      "
                    >
                      <span class="scene-traveler-dot"></span>
                      <strong>${escapeHtml(traveler.character.name)}</strong>
                    </article>
                  `;
                })
                .join('')}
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
            `
            : ''
        }
      </div>
      ${renderReplayPanel(replay, options)}
    </section>
  `;
}

function renderCharacterCards(worldState) {
  const locationNameById = new Map(worldState.scene.locations.map((location) => [location.id, location.name]));

  return `
    <section class="panel">
      <div class="panel-heading">
        <p class="eyebrow">3 个角色</p>
        <h2>NPC 状态</h2>
      </div>
      <div class="character-grid">
        ${worldState.characters
          .map(
            (character) => `
              <article class="character-card" style="--card-accent:${character.color};--card-soft:${character.accent}">
                <div class="character-topline">
                  <span class="avatar">${escapeHtml(character.name.slice(0, 1))}</span>
                  <div>
                    <h3>${escapeHtml(character.name)}</h3>
                    <p>${escapeHtml(character.role)}</p>
                  </div>
                </div>
                <p class="character-summary">${escapeHtml(character.summary)}</p>
                <dl class="fact-list">
                  <div>
                    <dt>当前地点</dt>
                    <dd>${escapeHtml(locationNameById.get(character.locationId) || '-')}</dd>
                  </div>
                  <div>
                    <dt>目标</dt>
                    <dd>${escapeHtml(character.goal)}</dd>
                  </div>
                  <div>
                    <dt>情绪</dt>
                    <dd>${escapeHtml(character.mood)}</dd>
                  </div>
                  <div>
                    <dt>今日意图</dt>
                    <dd>${escapeHtml(character.todayIntent)}</dd>
                  </div>
                </dl>
                <div class="chip-row">
                  ${character.traits.map((trait) => `<span class="chip">${escapeHtml(trait)}</span>`).join('')}
                </div>
                <p class="relationship-line">${escapeHtml(character.relationshipSummary || '关系还没开始波动。')}</p>
              </article>
            `,
          )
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
    <section class="panel">
      <div class="panel-heading">
        <p class="eyebrow">每日小剧情</p>
        <h2>${escapeHtml(day.title)}</h2>
        <p class="muted">${escapeHtml(day.summary)}</p>
      </div>
      <blockquote class="story-quote">${escapeHtml(day.quote)}</blockquote>
      <div class="timeline">
        ${day.beats
          .map(
            (beat, index) => `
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
                <p>${escapeHtml(beat.summary)}</p>
                <p class="timeline-quote">${escapeHtml(beat.quote)}</p>
              </button>
            `,
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderMemoryLists(worldState) {
  return `
    <section class="panel panel-split">
      <div>
        <div class="panel-heading">
          <p class="eyebrow">10 条种子记忆</p>
          <h2>初始记忆池</h2>
        </div>
        <div class="memory-list">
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
      </div>
      <div>
        <div class="panel-heading">
          <p class="eyebrow">新生成</p>
          <h2>最近记忆</h2>
        </div>
        <div class="memory-list recent-memory-list">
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
      </div>
    </section>
  `;
}

function renderArchive(worldState) {
  if (worldState.storyArchive.length === 0) {
    return '';
  }

  return `
    <section class="panel">
      <div class="panel-heading">
        <p class="eyebrow">故事回看</p>
        <h2>最近 6 天</h2>
      </div>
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

  target.innerHTML = `
    <main class="app-shell">
      <section class="hero">
        <div>
          <p class="eyebrow">AI 小镇 / NPC 社交游戏 MVP</p>
          <h1>3 个角色在 1 个场景里，用 10 条记忆每天长出一段新剧情。</h1>
          <p class="hero-copy">${escapeHtml(worldState.scene.overview)}</p>
          ${options.errorMessage ? `<p class="notice-banner notice-error">${escapeHtml(options.errorMessage)}</p>` : ''}
        </div>
        <div class="hero-side">
          <div class="day-badge">${currentDayLabel}</div>
          <div class="weather-card">
            <span>天气走势</span>
            <strong>${escapeHtml(worldState.lastDay ? worldState.lastDay.weather.label : '等待开场')}</strong>
          </div>
          <div class="meta-stack">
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
          <div class="controls">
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
        <div class="main-column">
          ${renderLocationMap(worldState, options)}
          ${renderDayStory(worldState, options)}
          ${renderArchive(worldState)}
        </div>
        <div class="side-column">
          ${renderRoomPanel(options)}
          ${renderPresencePanel(options)}
          ${renderCharacterCards(worldState)}
        </div>
      </section>

      ${renderMemoryLists(worldState)}
    </main>
  `;
}
