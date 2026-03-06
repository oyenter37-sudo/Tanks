// ═══════════════════════════════════════════════════════════
// TANK BATTLE - MULTIPLAYER SERVER (Render.com compatible)
// ═══════════════════════════════════════════════════════════

const WebSocket = require('ws');

// Конфигурация
const PORT = process.env.PORT || 3003;
const config = {
  maxPlayersPerRoom: 10,
  tickRate: 20,
  idleTimeout: 30 * 60 * 1000,
  maxRooms: 100,
};

// Создаём сервер
const wss = new WebSocket.Server({ port: PORT });

// Хранилища
const rooms = new Map();
const connections = new Map();

console.log(`🎮 Tank Battle Multiplayer Server started on port ${PORT}`);

// ═══════════════════════════════════════════════════════════
// УПРАВЛЕНИЕ КОМНАТАМИ
// ═══════════════════════════════════════════════════════════

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function createRoom(hostName, hostSkinId, hostWs) {
  if (rooms.size >= config.maxRooms) {
    cleanupOldestRoom();
  }

  const roomCode = generateRoomCode();
  const playerId = `p_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  const hostPlayer = {
    id: playerId,
    name: hostName,
    skinId: hostSkinId,
    ready: false,
    connected: true,
    ws: hostWs,
    tank: null,
    lastInput: null,
    lastShoot: 0,
  };

  const room = {
    code: roomCode,
    hostId: playerId,
    players: new Map([[playerId, hostPlayer]]),
    state: 'lobby',
    mapData: null,
    bullets: new Map(),
    healthPacks: new Map(),
    createdAt: Date.now(),
    lastActivity: Date.now(),
  };

  rooms.set(roomCode, room);
  console.log(`[Room] Created: ${roomCode} by ${hostName}`);

  return { room, playerId };
}

function joinRoom(roomCode, playerName, skinId, ws) {
  const room = rooms.get(roomCode.toUpperCase());
  
  if (!room) {
    return { success: false, error: 'Комната не найдена' };
  }
  if (room.state !== 'lobby') {
    return { success: false, error: 'Игра уже началась' };
  }
  if (room.players.size >= config.maxPlayersPerRoom) {
    return { success: false, error: 'Комната заполнена' };
  }

  const playerId = `p_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  const player = {
    id: playerId,
    name: playerName,
    skinId: skinId,
    ready: false,
    connected: true,
    ws: ws,
    tank: null,
    lastInput: null,
    lastShoot: 0,
  };

  room.players.set(playerId, player);
  room.lastActivity = Date.now();

  const players = getPlayersList(room);
  console.log(`[Room] ${playerName} joined ${roomCode}`);

  return { success: true, room, playerId, players };
}

function getPlayersList(room) {
  return Array.from(room.players.values()).map(p => ({
    id: p.id,
    name: p.name,
    skinId: p.skinId,
    ready: p.ready,
    connected: p.connected,
  }));
}

function removePlayer(roomCode, playerId) {
  const room = rooms.get(roomCode.toUpperCase());
  if (!room) return { roomEmpty: true, room: null };

  room.players.delete(playerId);
  room.lastActivity = Date.now();

  if (room.players.size === 0) {
    rooms.delete(roomCode.toUpperCase());
    return { roomEmpty: true, room: null };
  }

  if (room.hostId === playerId) {
    const newHost = room.players.values().next().value;
    if (newHost) {
      room.hostId = newHost.id;
    }
  }

  return { roomEmpty: false, room };
}

function cleanupOldestRoom() {
  let oldest = null;
  rooms.forEach((room, code) => {
    if (room.state === 'lobby' && (!oldest || room.lastActivity < oldest.lastActivity)) {
      oldest = { code, lastActivity: room.lastActivity };
    }
  });
  if (oldest) {
    const room = rooms.get(oldest.code);
    if (room) {
      room.players.forEach(player => {
        try {
          player.ws.send(JSON.stringify({ type: 'error', message: 'Сервер перегружен' }));
        } catch (e) {}
      });
    }
    rooms.delete(oldest.code);
  }
}

// ═══════════════════════════════════════════════════════════
// ИГРОВАЯ ЛОГИКА
// ═══════════════════════════════════════════════════════════

const GameConfig = {
  TANK_SPEED: 3,
  BULLET_SPEED: 8,
  TANK_SIZE: 30,
  BULLET_SIZE: 6,
  MAX_HEALTH: 100,
  BULLET_DAMAGE: 25,
  RESPAWN_TIME: 3000,
};

function generateMap() {
  const width = 1200;
  const height = 800;
  
  const walls = [
    { x: 500, y: 300, width: 200, height: 20 },
    { x: 500, y: 480, width: 200, height: 20 },
    { x: 580, y: 300, width: 20, height: 200 },
    { x: 100, y: 100, width: 100, height: 20 },
    { x: 100, y: 100, width: 20, height: 100 },
    { x: 1000, y: 100, width: 100, height: 20 },
    { x: 1080, y: 100, width: 20, height: 100 },
    { x: 100, y: 680, width: 100, height: 20 },
    { x: 100, y: 600, width: 20, height: 100 },
    { x: 1000, y: 680, width: 100, height: 20 },
    { x: 1080, y: 600, width: 20, height: 100 },
    { x: 300, y: 350, width: 20, height: 100 },
    { x: 880, y: 350, width: 20, height: 100 },
  ];

  const spawnPoints = {
    blue: [
      { x: 100, y: 400 },
      { x: 150, y: 300 },
      { x: 150, y: 500 },
      { x: 200, y: 400 },
      { x: 100, y: 200 },
    ],
    red: [
      { x: 1100, y: 400 },
      { x: 1050, y: 300 },
      { x: 1050, y: 500 },
      { x: 1000, y: 400 },
      { x: 1100, y: 600 },
    ],
  };

  return { width, height, walls, spawnPoints };
}

function createTank(player, team, spawnPoint) {
  return {
    id: player.id,
    x: spawnPoint.x,
    y: spawnPoint.y,
    angle: team === 'blue' ? 0 : Math.PI,
    turretAngle: team === 'blue' ? 0 : Math.PI,
    health: GameConfig.MAX_HEALTH,
    skinId: player.skinId,
    team: team,
    isAlive: true,
    respawnTimer: 0,
  };
}

function updateTank(tank, input, mapData) {
  if (!tank.isAlive) return;

  const newX = tank.x + input.move.x * GameConfig.TANK_SPEED;
  const newY = tank.y + input.move.y * GameConfig.TANK_SPEED;

  let finalX = Math.max(GameConfig.TANK_SIZE, Math.min(mapData.width - GameConfig.TANK_SIZE, newX));
  let finalY = Math.max(GameConfig.TANK_SIZE, Math.min(mapData.height - GameConfig.TANK_SIZE, newY));

  // Проверка стен
  for (const wall of mapData.walls) {
    if (checkTankWallCollision(finalX, finalY, wall)) {
      if (!checkTankWallCollision(finalX, tank.y, wall)) {
        finalY = tank.y;
      } else if (!checkTankWallCollision(tank.x, finalY, wall)) {
        finalX = tank.x;
      } else {
        finalX = tank.x;
        finalY = tank.y;
      }
      break;
    }
  }

  tank.x = finalX;
  tank.y = finalY;

  if (input.move.x !== 0 || input.move.y !== 0) {
    tank.angle = Math.atan2(input.move.y, input.move.x);
  }
  tank.turretAngle = input.angle;
}

function checkTankWallCollision(tankX, tankY, wall) {
  return (
    tankX + GameConfig.TANK_SIZE > wall.x &&
    tankX - GameConfig.TANK_SIZE < wall.x + wall.width &&
    tankY + GameConfig.TANK_SIZE > wall.y &&
    tankY - GameConfig.TANK_SIZE < wall.y + wall.height
  );
}

function createBullet(tank, power) {
  if (!tank.isAlive) return null;
  return {
    id: `b_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    x: tank.x + Math.cos(tank.turretAngle) * (GameConfig.TANK_SIZE + 5),
    y: tank.y + Math.sin(tank.turretAngle) * (GameConfig.TANK_SIZE + 5),
    vx: Math.cos(tank.turretAngle) * GameConfig.BULLET_SPEED * power,
    vy: Math.sin(tank.turretAngle) * GameConfig.BULLET_SPEED * power,
    ownerId: tank.id,
    team: tank.team,
  };
}

function updateBullet(bullet, mapData) {
  bullet.x += bullet.vx;
  bullet.y += bullet.vy;

  if (bullet.x < 0 || bullet.x > mapData.width || bullet.y < 0 || bullet.y > mapData.height) {
    return false;
  }

  for (const wall of mapData.walls) {
    if (bullet.x > wall.x && bullet.x < wall.x + wall.width &&
        bullet.y > wall.y && bullet.y < wall.y + wall.height) {
      return false;
    }
  }
  return true;
}

function checkBulletTankCollision(bullet, tank) {
  if (!tank.isAlive || bullet.team === tank.team) return false;
  const dx = bullet.x - tank.x;
  const dy = bullet.y - tank.y;
  return Math.sqrt(dx * dx + dy * dy) < (GameConfig.TANK_SIZE + GameConfig.BULLET_SIZE);
}

function assignTeams(players) {
  const teams = new Map();
  const arr = Array.from(players.values());
  
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  arr.forEach((player, index) => {
    teams.set(player.id, index % 2 === 0 ? 'blue' : 'red');
  });

  return teams;
}

// ═══════════════════════════════════════════════════════════
// ИГРОВОЙ ЦИКЛ
// ═══════════════════════════════════════════════════════════

function startGame(room) {
  room.state = 'playing';
  room.mapData = generateMap();

  const teams = assignTeams(room.players);
  let blueIndex = 0, redIndex = 0;

  room.players.forEach((player, id) => {
    const team = teams.get(id) || 'blue';
    const spawnPoints = team === 'blue' ? room.mapData.spawnPoints.blue : room.mapData.spawnPoints.red;
    const spawnIndex = team === 'blue' ? blueIndex++ : redIndex++;
    player.tank = createTank(player, team, spawnPoints[spawnIndex % spawnPoints.length]);
  });

  broadcast(room, { type: 'game_start', mapData: room.mapData });
  console.log(`[Game] Started in ${room.code} with ${room.players.size} players`);
}

function gameLoop() {
  rooms.forEach((room, roomCode) => {
    if (room.state !== 'playing') return;

    // Обновляем танки
    room.players.forEach((player) => {
      if (player.tank && player.lastInput) {
        updateTank(player.tank, player.lastInput, room.mapData);
      }
    });

    // Обновляем снаряды
    const bulletsToRemove = [];
    room.bullets.forEach((bullet, id) => {
      if (!updateBullet(bullet, room.mapData)) {
        bulletsToRemove.push(id);
        return;
      }

      room.players.forEach((player) => {
        if (player.tank && checkBulletTankCollision(bullet, player.tank)) {
          player.tank.health -= GameConfig.BULLET_DAMAGE;
          
          broadcast(room, {
            type: 'hit',
            victimId: player.id,
            damage: GameConfig.BULLET_DAMAGE,
            shooterId: bullet.ownerId,
          });

          if (player.tank.health <= 0) {
            player.tank.health = 0;
            player.tank.isAlive = false;
            player.tank.respawnTimer = Date.now() + GameConfig.RESPAWN_TIME;
            broadcast(room, { type: 'kill', victimId: player.id, killerId: bullet.ownerId });
          }

          bulletsToRemove.push(id);
        }
      });
    });
    bulletsToRemove.forEach(id => room.bullets.delete(id));

    // Респавн
    room.players.forEach((player) => {
      if (player.tank && !player.tank.isAlive && player.tank.respawnTimer > 0) {
        if (Date.now() >= player.tank.respawnTimer) {
          const spawnPoints = player.tank.team === 'blue' 
            ? room.mapData.spawnPoints.blue 
            : room.mapData.spawnPoints.red;
          const spawn = spawnPoints[Math.floor(Math.random() * spawnPoints.length)];
          
          player.tank.x = spawn.x;
          player.tank.y = spawn.y;
          player.tank.health = GameConfig.MAX_HEALTH;
          player.tank.isAlive = true;
          player.tank.respawnTimer = 0;
          
          broadcast(room, { type: 'respawn', playerId: player.id, x: spawn.x, y: spawn.y });
        }
      }
    });

    // Проверка победы
    let blueAlive = 0, redAlive = 0;
    room.players.forEach((player) => {
      if (player.tank && player.tank.isAlive) {
        if (player.tank.team === 'blue') blueAlive++;
        else redAlive++;
      }
    });

    if (blueAlive === 0 && redAlive > 0) {
      broadcast(room, { type: 'game_over', winner: 'red' });
      room.state = 'finished';
    } else if (redAlive === 0 && blueAlive > 0) {
      broadcast(room, { type: 'game_over', winner: 'blue' });
      room.state = 'finished';
    }

    // Отправляем состояние
    room.players.forEach((player) => {
      if (player.ws.readyState === WebSocket.OPEN) {
        player.ws.send(JSON.stringify({
          type: 'state',
          time: Date.now(),
          tanks: Array.from(room.players.values()).filter(p => p.tank).map(p => p.tank),
          bullets: Array.from(room.bullets.values()),
          healthPacks: Array.from(room.healthPacks.values()),
        }));
      }
    });
  });
}

setInterval(gameLoop, 1000 / config.tickRate);

// ═══════════════════════════════════════════════════════════
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ═══════════════════════════════════════════════════════════

function send(ws, message) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function broadcast(room, message) {
  const data = JSON.stringify(message);
  room.players.forEach((player) => {
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(data);
    }
  });
}

// ═══════════════════════════════════════════════════════════
// ОБРАБОТКА ПОДКЛЮЧЕНИЙ
// ═══════════════════════════════════════════════════════════

wss.on('connection', (ws) => {
  console.log(`[WS] New connection (total: ${wss.clients.size})`);

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      handleMessage(ws, msg);
    } catch (e) {
      send(ws, { type: 'error', message: 'Неверный формат' });
    }
  });

  ws.on('close', () => {
    const conn = connections.get(ws);
    if (conn) {
      const result = removePlayer(conn.roomCode, conn.playerId);
      if (!result.roomEmpty && result.room) {
        broadcast(result.room, { type: 'player_left', playerId: conn.playerId });
      }
      connections.delete(ws);
    }
    console.log(`[WS] Connection closed (total: ${wss.clients.size})`);
  });
});

function handleMessage(ws, msg) {
  switch (msg.type) {
    case 'create': {
      const { room, playerId } = createRoom(msg.playerName, msg.skinId, ws);
      connections.set(ws, { roomCode: room.code, playerId });
      send(ws, { type: 'room_created', roomCode: room.code, playerId });
      break;
    }

    case 'join': {
      const result = joinRoom(msg.roomCode, msg.playerName, msg.skinId, ws);
      if (!result.success) {
        send(ws, { type: 'error', message: result.error });
        return;
      }
      connections.set(ws, { roomCode: msg.roomCode.toUpperCase(), playerId: result.playerId });
      send(ws, { type: 'joined', roomCode: msg.roomCode.toUpperCase(), playerId: result.playerId, players: result.players });
      
      const room = rooms.get(msg.roomCode.toUpperCase());
      if (room) {
        const newPlayer = room.players.get(result.playerId);
        if (newPlayer) {
          broadcast(room, {
            type: 'player_joined',
            player: { id: newPlayer.id, name: newPlayer.name, skinId: newPlayer.skinId, ready: newPlayer.ready, connected: true },
          });
        }
      }
      break;
    }

    case 'input': {
      const conn = connections.get(ws);
      if (!conn) return;
      const room = rooms.get(conn.roomCode);
      if (!room) return;
      const player = room.players.get(conn.playerId);
      if (player) player.lastInput = { move: msg.move, angle: msg.angle };
      break;
    }

    case 'shoot': {
      const conn = connections.get(ws);
      if (!conn) return;
      const room = rooms.get(conn.roomCode);
      if (!room || room.state !== 'playing') return;
      const player = room.players.get(conn.playerId);
      if (!player || !player.tank || !player.tank.isAlive) return;
      
      const now = Date.now();
      if (now - player.lastShoot < 500) return;
      player.lastShoot = now;

      const bullet = createBullet(player.tank, msg.power || 1);
      if (bullet) room.bullets.set(bullet.id, bullet);
      break;
    }

    case 'ready': {
      const conn = connections.get(ws);
      if (!conn) return;
      const room = rooms.get(conn.roomCode);
      if (!room || room.state !== 'lobby') return;
      const player = room.players.get(conn.playerId);
      if (player) {
        player.ready = msg.ready;
        broadcast(room, {
          type: 'player_joined',
          player: { id: player.id, name: player.name, skinId: player.skinId, ready: player.ready, connected: true },
        });
      }
      break;
    }

    case 'start': {
      const conn = connections.get(ws);
      if (!conn) return;
      const room = rooms.get(conn.roomCode);
      if (!room || room.state !== 'lobby') return;
      if (room.hostId !== conn.playerId) {
        send(ws, { type: 'error', message: 'Только хост может начать' });
        return;
      }
      if (room.players.size < 2) {
        send(ws, { type: 'error', message: 'Нужно минимум 2 игрока' });
        return;
      }
      startGame(room);
      break;
    }

    case 'leave': {
      const conn = connections.get(ws);
      if (!conn) return;
      const result = removePlayer(conn.roomCode, conn.playerId);
      if (!result.roomEmpty && result.room) {
        broadcast(result.room, { type: 'player_left', playerId: conn.playerId });
      }
      connections.delete(ws);
      break;
    }

    case 'ping': {
      send(ws, { type: 'pong', time: Date.now() });
      break;
    }
  }
}

// Статистика
setInterval(() => {
  let totalPlayers = 0, playingRooms = 0;
  rooms.forEach(room => {
    totalPlayers += room.players.size;
    if (room.state === 'playing') playingRooms++;
  });
  console.log(`[Stats] ${rooms.size} rooms, ${totalPlayers} players, ${playingRooms} playing`);
}, 60000);
