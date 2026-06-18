import { renderApp } from './ui/render.js';
import { getReplayStage } from './ui/replay.js';

const appRoot = document.querySelector('#app');
const ROOM_STORAGE_KEY = 'ai-town-active-room';
const ROOM_IDENTITY_STORAGE_KEY = 'ai-town-room-identities';

let worldState = null;
let runtimeState = {
  canRetry: false,
  persistence: null,
  storyProvider: null,
  updatedAt: null,
};
let presenceState = {
  players: [],
  messages: [],
};
let roomState = {
  currentRoom: null,
  rooms: [],
  draftName: '',
  shareLink: '',
};
let viewerState = {
  mode: 'spectator',
  currentPlayer: null,
  joinDraft: '',
  chatDraft: '',
};
let playbackState = {
  activeBeatIndex: 0,
  isPlaying: false,
  previousPositions: {},
  replayKey: '',
};
let activeDashboardTab = 'story';
let hasEnteredPortal = false;
let isAutoPlaying = false;
let isBusy = false;
let errorMessage = '';
let replayTimer = 0;

function sleep(duration) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, duration);
  });
}

function getRoomFromUrl() {
  const params = new URL(window.location.href).searchParams;
  const room = params.get('room');
  return room ? room.trim() : '';
}

function getPreferredRoomId() {
  return getRoomFromUrl() || window.localStorage.getItem(ROOM_STORAGE_KEY) || '';
}

function loadIdentityRegistry() {
  try {
    return JSON.parse(window.localStorage.getItem(ROOM_IDENTITY_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveIdentityRegistry(registry) {
  window.localStorage.setItem(ROOM_IDENTITY_STORAGE_KEY, JSON.stringify(registry));
}

function getStoredIdentity(roomId) {
  const registry = loadIdentityRegistry();
  return roomId ? registry[roomId] || null : null;
}

function setStoredIdentity(roomId, identity) {
  if (!roomId) {
    return;
  }

  const registry = loadIdentityRegistry();
  if (identity) {
    registry[roomId] = identity;
  } else {
    delete registry[roomId];
  }
  saveIdentityRegistry(registry);
}

function createRoomScopedPath(path, roomId = roomState.currentRoom?.id) {
  const url = new URL(path, window.location.origin);
  if (roomId) {
    url.searchParams.set('room', roomId);
  }
  return `${url.pathname}${url.search}`;
}

function createShareLink(roomId) {
  if (!roomId) {
    return '';
  }

  const url = new URL(window.location.href);
  url.searchParams.set('room', roomId);
  return url.toString();
}

function syncRoomLocation(roomId, mode = 'replace') {
  const url = new URL(window.location.href);
  if (roomId) {
    url.searchParams.set('room', roomId);
    window.localStorage.setItem(ROOM_STORAGE_KEY, roomId);
  } else {
    url.searchParams.delete('room');
    window.localStorage.removeItem(ROOM_STORAGE_KEY);
  }
  window.history[mode === 'push' ? 'pushState' : 'replaceState']({}, '', url);
}

function resolveViewer(roomId, presence) {
  const stored = getStoredIdentity(roomId);
  const players = presence.players || [];

  if (stored?.mode === 'player' && stored.playerId) {
    const player = players.find((entry) => entry.id === stored.playerId);
    if (player) {
      return {
        mode: 'player',
        currentPlayer: player,
      };
    }
    setStoredIdentity(roomId, { mode: 'spectator' });
  }

  return {
    mode: 'spectator',
    currentPlayer: null,
  };
}

function currentReplayKey(nextWorldState = worldState, nextRoomId = roomState.currentRoom?.id) {
  return [
    nextRoomId || '',
    nextWorldState?.lastDay?.dayNumber || 0,
    nextWorldState?.lastDay?.beats?.length || 0,
  ].join(':');
}

function getReplayPositions(nextWorldState = worldState, beatIndex = playbackState.activeBeatIndex) {
  if (!nextWorldState?.scene) {
    return {};
  }

  return getReplayStage(nextWorldState, beatIndex).positionsByCharacter;
}

function stopReplayPlayback({ rerender = true } = {}) {
  if (replayTimer) {
    window.clearTimeout(replayTimer);
    replayTimer = 0;
  }

  const wasPlaying = playbackState.isPlaying;
  playbackState = {
    ...playbackState,
    isPlaying: false,
  };

  if (rerender && wasPlaying) {
    render();
  }
}

function syncPlaybackToWorld(nextWorldState, nextRoomId) {
  const nextKey = currentReplayKey(nextWorldState, nextRoomId);
  const beatCount = nextWorldState?.lastDay?.beats?.length || 0;
  const shouldReset = playbackState.replayKey !== nextKey;
  const nextBeatIndex = beatCount > 0 ? Math.min(playbackState.activeBeatIndex, beatCount - 1) : 0;

  if (shouldReset) {
    stopReplayPlayback({ rerender: false });
  }

  playbackState = {
    ...playbackState,
    activeBeatIndex: shouldReset ? 0 : nextBeatIndex,
    previousPositions: getReplayPositions(nextWorldState, shouldReset ? 0 : nextBeatIndex),
    replayKey: nextKey,
  };
}

function setReplayBeatIndex(nextBeatIndex) {
  const beats = worldState?.lastDay?.beats || [];
  if (beats.length === 0) {
    return;
  }

  const clampedIndex = Math.max(0, Math.min(nextBeatIndex, beats.length - 1));
  if (clampedIndex === playbackState.activeBeatIndex) {
    return;
  }

  playbackState = {
    ...playbackState,
    previousPositions: getReplayPositions(worldState, playbackState.activeBeatIndex),
    activeBeatIndex: clampedIndex,
  };
  render();
}

function startReplayPlayback() {
  const beats = worldState?.lastDay?.beats || [];
  if (beats.length <= 1) {
    return;
  }

  stopReplayPlayback({ rerender: false });

  if (playbackState.activeBeatIndex >= beats.length - 1) {
    playbackState = {
      ...playbackState,
      activeBeatIndex: 0,
      previousPositions: getReplayPositions(worldState, 0),
    };
  }

  playbackState = {
    ...playbackState,
    isPlaying: true,
  };
  render();

  const advanceBeat = () => {
    if (!playbackState.isPlaying) {
      return;
    }

    if (playbackState.activeBeatIndex >= beats.length - 1) {
      playbackState = {
        ...playbackState,
        isPlaying: false,
      };
      replayTimer = 0;
      render();
      return;
    }

    playbackState = {
      ...playbackState,
      previousPositions: getReplayPositions(worldState, playbackState.activeBeatIndex),
      activeBeatIndex: playbackState.activeBeatIndex + 1,
    };
    render();
    replayTimer = window.setTimeout(advanceBeat, 1400);
  };

  replayTimer = window.setTimeout(advanceBeat, 1400);
}

function toggleReplayPlayback() {
  if (playbackState.isPlaying) {
    stopReplayPlayback();
    return;
  }

  startReplayPlayback();
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || '请求失败，请稍后重试。');
  }

  return payload;
}

function applyPayload(payload, historyMode = null) {
  worldState = payload.worldState;
  runtimeState = payload.runtime;
  presenceState = payload.presence || { players: [], messages: [] };
  roomState = {
    ...roomState,
    currentRoom: payload.currentRoom,
    rooms: payload.rooms,
    shareLink: createShareLink(payload.currentRoom?.id),
  };
  syncPlaybackToWorld(payload.worldState, payload.currentRoom?.id);

  const resolvedViewer = resolveViewer(payload.currentRoom?.id, presenceState);
  viewerState = {
    ...viewerState,
    ...resolvedViewer,
    chatDraft: resolvedViewer.mode === 'player' ? viewerState.chatDraft : '',
  };

  if (payload.currentRoom?.id && historyMode) {
    syncRoomLocation(payload.currentRoom.id, historyMode);
  }

  errorMessage = '';
}

function render() {
  renderApp(appRoot, worldState, {
    hasEnteredPortal,
    canRetry: runtimeState.canRetry,
    isAutoPlaying,
    isBusy,
    runtime: runtimeState,
    errorMessage,
    currentRoom: roomState.currentRoom,
    rooms: roomState.rooms,
    draftRoomName: roomState.draftName,
    shareLink: roomState.shareLink,
    players: presenceState.players,
    messages: presenceState.messages,
    viewer: viewerState,
    activeDashboardTab,
    playback: {
      activeBeatIndex: playbackState.activeBeatIndex,
      isPlaying: playbackState.isPlaying,
      previousPositions: playbackState.previousPositions,
    },
  });

  if (!worldState) {
    return;
  }

  playbackState = {
    ...playbackState,
    previousPositions: getReplayPositions(worldState, playbackState.activeBeatIndex),
  };

  if (!hasEnteredPortal) {
    const enterCurrentButton = document.querySelector('#enter-current-room');
    if (enterCurrentButton) {
      enterCurrentButton.addEventListener('click', enterCurrentRoom);
    }

    const createAndEnterButton = document.querySelector('#create-room-and-enter');
    if (createAndEnterButton) {
      createAndEnterButton.addEventListener('click', createRoomAndEnter);
    }

    const quickEnterButtons = document.querySelectorAll('[data-enter-room]');
    quickEnterButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const roomId = button.getAttribute('data-enter-room');
        enterSpecificRoom(roomId);
      });
    });
    return;
  }

  document.querySelector('#advance-day').addEventListener('click', runNextDay);
  document.querySelector('#auto-play').addEventListener('click', autoPlayThreeDays);
  document.querySelector('#retry-day').addEventListener('click', retryCurrentDay);
  document.querySelector('#reset-world').addEventListener('click', resetWorld);

  document.querySelectorAll('[data-dashboard-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextTab = button.getAttribute('data-dashboard-tab');
      if (!nextTab || nextTab === activeDashboardTab) {
        return;
      }
      activeDashboardTab = nextTab;
      render();
    });
  });

  const replayPrevButton = document.querySelector('#replay-prev');
  if (replayPrevButton) {
    replayPrevButton.addEventListener('click', () => {
      stopReplayPlayback({ rerender: false });
      setReplayBeatIndex(playbackState.activeBeatIndex - 1);
    });
  }

  const replayNextButton = document.querySelector('#replay-next');
  if (replayNextButton) {
    replayNextButton.addEventListener('click', () => {
      stopReplayPlayback({ rerender: false });
      setReplayBeatIndex(playbackState.activeBeatIndex + 1);
    });
  }

  const replayAutoButton = document.querySelector('#replay-auto');
  if (replayAutoButton) {
    replayAutoButton.addEventListener('click', toggleReplayPlayback);
  }

  document.querySelectorAll('[data-beat-index]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextBeatIndex = Number(button.getAttribute('data-beat-index'));
      const wasPlaying = playbackState.isPlaying;
      stopReplayPlayback({ rerender: false });
      if (Number.isFinite(nextBeatIndex)) {
        if (nextBeatIndex === playbackState.activeBeatIndex) {
          if (wasPlaying) {
            render();
          }
          return;
        }
        setReplayBeatIndex(nextBeatIndex);
      }
    });
  });

  document.querySelectorAll('[data-room-switch]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextRoomId = button.getAttribute('data-room-switch');
      switchRoom(nextRoomId);
    });
  });

  const roomNameInput = document.querySelector('#room-name-input');
  const roomCreateForm = document.querySelector('#room-create-form');
  if (roomNameInput && roomCreateForm) {
    roomNameInput.addEventListener('input', (event) => {
      roomState = {
        ...roomState,
        draftName: event.target.value,
      };
    });

    roomCreateForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await createRoom();
    });
  }

  const spectateButton = document.querySelector('#spectate-room');
  if (spectateButton) {
    spectateButton.addEventListener('click', switchToSpectator);
  }

  const joinInput = document.querySelector('#player-name-input');
  const joinForm = document.querySelector('#player-join-form');
  if (joinInput && joinForm) {
    joinInput.addEventListener('input', (event) => {
      viewerState = {
        ...viewerState,
        joinDraft: event.target.value,
      };
    });

    joinForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await joinCurrentRoom();
    });
  }

  const chatInput = document.querySelector('#player-chat-input');
  const chatForm = document.querySelector('#player-chat-form');
  if (chatInput && chatForm) {
    chatInput.addEventListener('input', (event) => {
      viewerState = {
        ...viewerState,
        chatDraft: event.target.value,
      };
    });

    chatForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await sendRoomMessage();
    });
  }
}

async function runRequest(url, options = {}, ui = {}) {
  stopReplayPlayback({ rerender: false });
  isBusy = true;
  render();

  try {
    const payload = await requestJson(url, options);
    applyPayload(payload, ui.historyMode || null);

    if (ui.clearDraftName) {
      roomState = {
        ...roomState,
        draftName: '',
      };
    }

    if (ui.afterSuccess) {
      ui.afterSuccess(payload);
    }

    if (ui.preserveMessage) {
      errorMessage = ui.preserveMessage;
    }

    return payload;
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : '发生未知错误。';
    return null;
  } finally {
    isBusy = false;
    render();
  }
}

async function loadRoom(roomId, historyMode = 'replace') {
  const path = roomId ? createRoomScopedPath('/api/world', roomId) : '/api/world';
  return runRequest(path, {}, { historyMode });
}

async function bootstrap() {
  const preferredRoomId = getPreferredRoomId();
  const loaded = await loadRoom(preferredRoomId, 'replace');

  if (!loaded && preferredRoomId) {
    errorMessage = '指定房间不存在，已切回默认房间。';
    await runRequest('/api/world', {}, { historyMode: 'replace', preserveMessage: errorMessage });
  }
}

async function switchRoom(roomId) {
  if (isBusy || !roomId || roomId === roomState.currentRoom?.id) {
    return;
  }

  isAutoPlaying = false;
  stopReplayPlayback({ rerender: false });
  viewerState = {
    ...viewerState,
    chatDraft: '',
    joinDraft: '',
  };
  await loadRoom(roomId, 'push');
}

async function createRoom(options = {}) {
  if (isBusy) {
    return;
  }

  const name = roomState.draftName.trim();
  const payload = await runRequest('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ name }),
  }, {
    historyMode: options.historyMode || 'push',
    clearDraftName: true,
  });

  return payload;
}

function enterCurrentRoom() {
  hasEnteredPortal = true;
  render();
}

async function createRoomAndEnter() {
  const payload = await createRoom({ historyMode: 'push' });
  if (payload) {
    hasEnteredPortal = true;
    render();
  }
}

async function enterSpecificRoom(roomId) {
  if (isBusy || !roomId) {
    return;
  }

  const payload = await loadRoom(roomId, 'push');
  if (payload) {
    hasEnteredPortal = true;
    render();
  }
}

async function joinCurrentRoom() {
  if (isBusy || !roomState.currentRoom) {
    return;
  }

  const name = viewerState.joinDraft.trim();
  const payload = await runRequest(createRoomScopedPath('/api/room/join'), {
    method: 'POST',
    body: JSON.stringify({ name }),
  }, {
    afterSuccess(responsePayload) {
      if (responsePayload.joinedPlayer) {
        setStoredIdentity(roomState.currentRoom.id, {
          mode: 'player',
          playerId: responsePayload.joinedPlayer.id,
        });
        viewerState = {
          ...viewerState,
          mode: 'player',
          currentPlayer: responsePayload.joinedPlayer,
          chatDraft: '',
          joinDraft: '',
        };
        applyPayload(responsePayload, null);
      }
    },
  });

  return payload;
}

function switchToSpectator() {
  if (!roomState.currentRoom) {
    return;
  }

  setStoredIdentity(roomState.currentRoom.id, { mode: 'spectator' });
  viewerState = {
    ...viewerState,
    mode: 'spectator',
    currentPlayer: null,
    chatDraft: '',
  };
  render();
}

async function sendRoomMessage() {
  if (isBusy || viewerState.mode !== 'player' || !viewerState.currentPlayer) {
    return;
  }

  const text = viewerState.chatDraft.trim();
  const payload = await runRequest(createRoomScopedPath('/api/room/chat'), {
    method: 'POST',
    body: JSON.stringify({
      playerId: viewerState.currentPlayer.id,
      text,
    }),
  }, {
    afterSuccess() {
      viewerState = {
        ...viewerState,
        chatDraft: '',
      };
    },
  });

  return payload;
}

async function runNextDay() {
  if (isBusy) {
    return;
  }

  await runRequest(createRoomScopedPath('/api/world/advance'), {
    method: 'POST',
    body: '{}',
  });
}

async function retryCurrentDay() {
  if (isBusy || !runtimeState.canRetry) {
    return;
  }

  await runRequest(createRoomScopedPath('/api/world/retry'), {
    method: 'POST',
    body: '{}',
  });
}

async function resetWorld() {
  if (isBusy) {
    return;
  }

  isAutoPlaying = false;
  stopReplayPlayback({ rerender: false });
  await runRequest(createRoomScopedPath('/api/world/reset'), {
    method: 'POST',
    body: '{}',
  });
}

async function autoPlayThreeDays() {
  if (isAutoPlaying || isBusy) {
    return;
  }

  stopReplayPlayback({ rerender: false });
  isAutoPlaying = true;
  render();

  try {
    for (let index = 0; index < 3; index += 1) {
      await runNextDay();
      await sleep(500);
    }
  } finally {
    isAutoPlaying = false;
    render();
  }
}

window.addEventListener('popstate', async () => {
  const roomId = getRoomFromUrl();
  if (isBusy) {
    return;
  }

  if (!roomId && roomState.currentRoom?.id) {
    await loadRoom('', null);
    return;
  }

  if (!roomId || roomId === roomState.currentRoom?.id) {
    return;
  }
  await loadRoom(roomId, null);
});

render();
bootstrap();
