import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { advanceWorld, createInitialState } from './src/sim/engine.js';
import { generateLocalDailyStory, LOCAL_STORY_PROVIDER } from './src/sim/storyProvider.js';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);
const ROOT = fileURLToPath(new URL('.', import.meta.url));
const WORK_DIR = join(ROOT, 'work');
const LEGACY_STATE_FILE = join(WORK_DIR, 'world-state.json');
const ROOMS_DIR = join(WORK_DIR, 'rooms');
const ROOMS_INDEX_FILE = join(ROOMS_DIR, 'index.json');
const ROOM_ID_PATTERN = /^[a-z0-9-]{3,48}$/;

const CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

mkdirSync(WORK_DIR, { recursive: true });
mkdirSync(ROOMS_DIR, { recursive: true });

function resolvePath(urlPath) {
  const cleanPath = urlPath === '/' ? '/index.html' : urlPath;
  const normalized = normalize(cleanPath).replace(/^(\.\.[/\\])+/, '');
  return join(ROOT, normalized);
}

function roomFilePath(roomId) {
  return join(ROOMS_DIR, `${roomId}.json`);
}

function createInitialSession(room) {
  const timestamp = new Date().toISOString();
  return {
    version: 1,
    roomId: room.id,
    roomName: room.name,
    createdAt: room.createdAt || timestamp,
    updatedAt: timestamp,
    retryBaseState: null,
    retryCount: 0,
    players: [],
    messages: [],
    worldState: createInitialState(),
  };
}

function buildRoomSummary(baseRoom, session) {
  return {
    id: baseRoom.id,
    name: baseRoom.name,
    createdAt: session.createdAt || baseRoom.createdAt,
    updatedAt: session.updatedAt,
    dayNumber: session.worldState.dayNumber,
    lastTitle: session.worldState.lastDay?.title || '还没开演',
    playerCount: session.players?.length || 0,
  };
}

function createRuntime(session, roomSummary) {
  return {
    canRetry: Boolean(session.retryBaseState),
    persistence: {
      type: 'local-file-room',
      label: '房间独立存档',
      path: `work/rooms/${roomSummary.id}.json`,
    },
    storyProvider: LOCAL_STORY_PROVIDER,
    updatedAt: session.updatedAt,
  };
}

function createPayload(index, roomSummary, session) {
  return {
    currentRoom: roomSummary,
    rooms: index.rooms,
    worldState: session.worldState,
    presence: {
      players: session.players,
      messages: session.messages,
    },
    runtime: createRuntime(session, roomSummary),
  };
}

function normalizeRoomId(input) {
  if (typeof input !== 'string') {
    return null;
  }

  const value = input.trim().toLowerCase();
  if (!ROOM_ID_PATTERN.test(value)) {
    return null;
  }

  return value;
}

function normalizeRoomName(input, index) {
  const value = typeof input === 'string' ? input.trim().slice(0, 24) : '';
  return value || `萤火镇房间 ${index.rooms.length + 1}`;
}

function normalizePlayerName(input, session) {
  const cleaned = typeof input === 'string' ? input.trim().slice(0, 20) : '';
  if (!cleaned) {
    throw new Error('请输入玩家昵称。');
  }

  const duplicate = (session.players || []).find((player) => player.name === cleaned);
  if (duplicate) {
    return duplicate.name;
  }

  return cleaned;
}

function slugifyRoomName(name) {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 18) || 'room'
  );
}

function createUniqueRoomId(name, index) {
  const existing = new Set(index.rooms.map((room) => room.id));
  const stem = slugifyRoomName(name);
  const baseStem = stem === 'room' ? 'town-room' : stem;
  let candidate = stem === 'room' ? `${baseStem}-${index.rooms.length + 1}` : baseStem;
  let counter = 1;

  while (existing.has(candidate) || !ROOM_ID_PATTERN.test(candidate)) {
    counter += 1;
    candidate = `${baseStem}-${counter}`.slice(0, 48);
  }

  return candidate;
}

async function writeJson(filePath, value) {
  await writeFile(filePath, JSON.stringify(value, null, 2), 'utf8');
}

async function readJson(filePath) {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

async function saveRoomsIndex(index) {
  await writeJson(ROOMS_INDEX_FILE, index);
  return index;
}

async function loadRoomsIndex() {
  const parsed = await readJson(ROOMS_INDEX_FILE);
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.rooms)) {
    throw new Error('Rooms index is invalid.');
  }
  return parsed;
}

async function loadLegacySession() {
  const parsed = await readJson(LEGACY_STATE_FILE);
  if (!parsed || parsed.version !== 1 || !parsed.worldState) {
    throw new Error('Legacy session is invalid.');
  }
  return parsed;
}

async function migrateToRoomStore() {
  const baseRoom = {
    id: 'default-town',
    name: '默认房间',
    createdAt: new Date().toISOString(),
  };

  let session;
  try {
    const legacy = existsSync(LEGACY_STATE_FILE) ? await loadLegacySession() : null;
    if (legacy) {
      session = {
        ...legacy,
        roomId: baseRoom.id,
        roomName: baseRoom.name,
        createdAt: legacy.createdAt || legacy.updatedAt || baseRoom.createdAt,
        updatedAt: legacy.updatedAt || baseRoom.createdAt,
      };
    }
  } catch {
    session = null;
  }

  if (!session) {
    session = createInitialSession(baseRoom);
  }

  const roomSummary = buildRoomSummary(baseRoom, session);
  const index = {
    version: 1,
    rooms: [roomSummary],
  };

  await writeJson(roomFilePath(roomSummary.id), session);
  await saveRoomsIndex(index);
  return index;
}

async function ensureRoomStore() {
  if (!existsSync(ROOMS_INDEX_FILE)) {
    return migrateToRoomStore();
  }

  try {
    return await loadRoomsIndex();
  } catch {
    return migrateToRoomStore();
  }
}

async function loadRoomSession(roomId) {
  const filePath = roomFilePath(roomId);
  if (!existsSync(filePath)) {
    throw new Error('房间不存在或已被移除。');
  }

  const parsed = await readJson(filePath);
  if (!parsed || parsed.version !== 1 || !parsed.worldState) {
    throw new Error('房间存档已损坏。');
  }
  parsed.players = Array.isArray(parsed.players) ? parsed.players : [];
  parsed.messages = Array.isArray(parsed.messages) ? parsed.messages : [];
  return parsed;
}

async function saveRoomSession(index, roomSummary, session) {
  session.updatedAt = new Date().toISOString();
  await writeJson(roomFilePath(roomSummary.id), session);

  const nextSummary = buildRoomSummary(roomSummary, session);
  index.rooms = index.rooms.map((room) => (room.id === nextSummary.id ? nextSummary : room));
  if (!index.rooms.some((room) => room.id === nextSummary.id)) {
    index.rooms.push(nextSummary);
  }
  await saveRoomsIndex(index);
  return nextSummary;
}

function resolveRequestedRoom(index, requestUrl) {
  const explicitRoomId = requestUrl.searchParams.get('room');
  if (!explicitRoomId) {
    return index.rooms[0];
  }

  const normalized = normalizeRoomId(explicitRoomId);
  if (!normalized) {
    throw new Error('房间地址无效。');
  }

  const room = index.rooms.find((entry) => entry.id === normalized);
  if (!room) {
    throw new Error('指定房间不存在。');
  }

  return room;
}

async function readJsonBody(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) {
    return {};
  }
  const body = Buffer.concat(chunks).toString('utf8');
  return JSON.parse(body);
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}

function sendText(response, statusCode, payload) {
  response.writeHead(statusCode, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(payload);
}

async function advanceSession(session, seedOffset) {
  session.worldState = await advanceWorld(session.worldState, {
    seedOffset,
    storyGenerator: generateLocalDailyStory,
  });
  return session;
}

function appendGeneratedMemory(targetState, memory) {
  targetState.generatedMemories = [memory, ...(targetState.generatedMemories || [])].slice(0, 16);
}

function appendRoomMemory(session, memory) {
  appendGeneratedMemory(session.worldState, memory);
  if (session.retryBaseState?.generatedMemories) {
    appendGeneratedMemory(session.retryBaseState, memory);
  }
}

function createRoomMessage({ type, authorId = null, authorName, text }) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    authorId,
    authorName,
    text,
    createdAt: new Date().toISOString(),
  };
}

function createPlayerMemory(session, playerName, text, kind) {
  const dayNumber = Math.max(1, session.worldState.dayNumber - 1);
  const normalizedText = text.slice(0, 120);
  const title =
    kind === 'join' ? `${playerName}加入了房间` : `${playerName}在房间里留下了一句新消息`;

  return {
    id: `player-memory-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ownerIds: [],
    focusLabel: kind === 'join' ? '玩家加入' : '玩家消息',
    title,
    text: normalizedText,
    tags: ['流言', '玩家', playerName].slice(0, 4),
    dayNumber,
  };
}

async function loadRoomPayload(requestUrl) {
  const index = await ensureRoomStore();
  const roomSummary = resolveRequestedRoom(index, requestUrl);
  const session = await loadRoomSession(roomSummary.id);
  const refreshedSummary = buildRoomSummary(roomSummary, session);

  index.rooms = index.rooms.map((room) => (room.id === refreshedSummary.id ? refreshedSummary : room));
  await saveRoomsIndex(index);

  return { index, roomSummary: refreshedSummary, session };
}

async function handleApi(request, response, requestUrl) {
  const pathname = requestUrl.pathname;

  if (request.method === 'GET' && pathname === '/api/world') {
    const { index, roomSummary, session } = await loadRoomPayload(requestUrl);
    sendJson(response, 200, createPayload(index, roomSummary, session));
    return true;
  }

  if (request.method === 'GET' && pathname === '/api/rooms') {
    const index = await ensureRoomStore();
    sendJson(response, 200, { rooms: index.rooms });
    return true;
  }

  if (request.method === 'POST' && pathname === '/api/rooms') {
    const index = await ensureRoomStore();
    const body = await readJsonBody(request).catch(() => ({}));
    const roomName = normalizeRoomName(body.name, index);
    const roomSummary = {
      id: createUniqueRoomId(roomName, index),
      name: roomName,
      createdAt: new Date().toISOString(),
    };
    const session = createInitialSession(roomSummary);
    const savedRoom = await saveRoomSession(index, roomSummary, session);
    sendJson(response, 200, createPayload(index, savedRoom, session));
    return true;
  }

  if (request.method === 'POST' && pathname === '/api/room/join') {
    const { index, roomSummary, session } = await loadRoomPayload(requestUrl);
    const body = await readJsonBody(request).catch(() => ({}));
    const playerName = normalizePlayerName(body.name, session);
    const existingPlayer = session.players.find((player) => player.name === playerName);
    const player =
      existingPlayer ||
      {
        id: `${roomSummary.id}-player-${session.players.length + 1}-${Date.now().toString(36).slice(-4)}`,
        name: playerName,
        joinedAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
      };

    if (!existingPlayer) {
      session.players = [...session.players, player];
      const joinText = `${player.name}以玩家身份加入了${roomSummary.name}。`;
      session.messages = [
        createRoomMessage({
          type: 'system',
          authorName: '系统',
          text: joinText,
        }),
        ...session.messages,
      ].slice(0, 30);
      appendRoomMemory(session, createPlayerMemory(session, player.name, joinText, 'join'));
    } else {
      existingPlayer.lastSeenAt = new Date().toISOString();
    }

    const savedRoom = await saveRoomSession(index, roomSummary, session);
    sendJson(response, 200, {
      ...createPayload(index, savedRoom, session),
      joinedPlayer: player,
    });
    return true;
  }

  if (request.method === 'POST' && pathname === '/api/room/chat') {
    const { index, roomSummary, session } = await loadRoomPayload(requestUrl);
    const body = await readJsonBody(request).catch(() => ({}));
    const playerId = typeof body.playerId === 'string' ? body.playerId : '';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 220) : '';
    if (!text) {
      throw new Error('请输入想说的话。');
    }

    const player = session.players.find((entry) => entry.id === playerId);
    if (!player) {
      throw new Error('当前玩家身份已失效，请重新加入房间。');
    }

    player.lastSeenAt = new Date().toISOString();
    session.messages = [
      createRoomMessage({
        type: 'player',
        authorId: player.id,
        authorName: player.name,
        text,
      }),
      ...session.messages,
    ].slice(0, 30);

    appendRoomMemory(session, createPlayerMemory(session, player.name, `${player.name}说：“${text}”`, 'chat'));
    const savedRoom = await saveRoomSession(index, roomSummary, session);
    sendJson(response, 200, createPayload(index, savedRoom, session));
    return true;
  }

  if (request.method === 'POST' && pathname === '/api/world/advance') {
    const { index, roomSummary, session } = await loadRoomPayload(requestUrl);
    session.retryBaseState = structuredClone(session.worldState);
    session.retryCount = 0;
    await advanceSession(session, 0);
    const savedRoom = await saveRoomSession(index, roomSummary, session);
    sendJson(response, 200, createPayload(index, savedRoom, session));
    return true;
  }

  if (request.method === 'POST' && pathname === '/api/world/retry') {
    const { index, roomSummary, session } = await loadRoomPayload(requestUrl);
    if (!session.retryBaseState) {
      sendJson(response, 409, { error: '当前没有可以重试的一天。' });
      return true;
    }

    session.retryCount += 1;
    session.worldState = await advanceWorld(structuredClone(session.retryBaseState), {
      seedOffset: session.retryCount,
      storyGenerator: generateLocalDailyStory,
    });
    const savedRoom = await saveRoomSession(index, roomSummary, session);
    sendJson(response, 200, createPayload(index, savedRoom, session));
    return true;
  }

  if (request.method === 'POST' && pathname === '/api/world/reset') {
    const { index, roomSummary } = await loadRoomPayload(requestUrl);
    const session = createInitialSession(roomSummary);
    session.createdAt = roomSummary.createdAt;
    const savedRoom = await saveRoomSession(index, roomSummary, session);
    sendJson(response, 200, createPayload(index, savedRoom, session));
    return true;
  }

  return false;
}

const server = createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host}`);

  try {
    if (await handleApi(request, response, requestUrl)) {
      return;
    }

    const filePath = resolvePath(requestUrl.pathname);

    if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
      sendText(response, 404, 'Not found');
      return;
    }

    const extension = extname(filePath);
    const contentType = CONTENT_TYPES[extension] || 'application/octet-stream';

    response.writeHead(200, { 'Content-Type': contentType });
    createReadStream(filePath).pipe(response);
  } catch (error) {
    console.error(error);
    const message = error instanceof Error ? error.message : 'Server error';
    const statusCode = message.includes('不存在') || message.includes('无效') ? 404 : 500;
    sendJson(response, statusCode, { error: message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`AI Town MVP is running at http://${HOST}:${PORT}`);
});
