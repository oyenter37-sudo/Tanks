# Tank Battle - Multiplayer Server

WebSocket сервер для мультиплеера игры "Tank Battle".

## Деплой на Render.com

### 1. Создать аккаунт на Render
- Зайди на https://render.com
- Зарегистрируйся (бесплатно)
- Подключи кредитку для верификации (не снимут)

### 2. Создать Web Service
- Нажми "New" → "Web Service"
- Подключи GitHub репозиторий
- Или используй "Public Git repository"

### 3. Настройки
```
Name: tank-battle-multiplayer
Region: Frankfurt (или ближайший)
Branch: main
Root Directory: . (или путь к этой папке)
Runtime: Node
Build Command: npm install
Start Command: npm start
Instance Type: Free
```

### 4. Переменные окружения (Environment Variables)
```
PORT=10000 (Render сам назначит порт)
```

### 5. Получить URL
После деплоя получишь URL вида:
`https://tank-battle-multiplayer.onrender.com`

Это и есть адрес твоего сервера!

## Локальный запуск

```bash
npm install
npm start
```

Сервер запустится на порту 3003.

## Протокол

### Клиент → Сервер
- `create` - создать комнату
- `join` - присоединиться к комнате
- `input` - движение танка
- `shoot` - выстрел
- `ready` - готовность
- `start` - начать игру (только хост)
- `leave` - покинуть комнату
- `ping` - пинг

### Сервер → Клиент
- `room_created` - комната создана
- `joined` - присоединился
- `player_joined` - новый игрок
- `player_left` - игрок вышел
- `game_start` - игра началась
- `state` - состояние игры (20 раз/сек)
- `hit` - попадание
- `kill` - убийство
- `respawn` - респавн
- `game_over` - конец игры
- `error` - ошибка
- `pong` - ответ на пинг

## Ограничения Free Tier

- 750 часов/месяц (хватает на весь месяц)
- 512 MB RAM
- Сервер "спит" через 15 мин неактивности
- Просыпается за ~30 секунд

## Стоимость

**Бесплатно навсегда!**
