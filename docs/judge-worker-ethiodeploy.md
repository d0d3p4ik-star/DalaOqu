# Judge Worker на EthioDeploy

EthioDeploy (https://ethiodeploy.com) — PaaS: подключаете GitHub, он собирает ваш `Dockerfile`
и выдаёт адрес `https://<slug>.ethiodeploy.app` с HTTPS.

## Что где лежит

| | |
|---|---|
| Dockerfile воркера | `apps/judge-worker/Dockerfile` (от корня репозитория) |
| Контекст сборки | **корень репозитория** (Dockerfile копирует `packages/shared/src` и `apps/judge-worker/src`) |
| Команда запуска | `node /app/server.js` (это `CMD` в Dockerfile; Start Command задавать не нужно) |
| Порт | переменная `PORT`; по умолчанию в образе **3000** — это порт, на который EthioDeploy направляет трафик |
| Проверка здоровья | `GET /health` и `GET /` — без авторизации, HTTP 200 + JSON |

Локально тот же образ: `docker build -f apps/judge-worker/Dockerfile -t dalaoqu-judge .`

## Настройка проекта (точные значения)

1. ethiodeploy.com → установить их GitHub App только для репозитория `d0d3p4ik-star/DalaOqu`.
2. New project → репозиторий `DalaOqu`, тип **Web Service** (воркеру нужен входящий HTTPS; тип «Background worker» без HTTP не подходит).
3. **Settings → Build & Deploy**:

   | Настройка | Значение |
   |---|---|
   | Builder | **Dockerfile** (не Auto и не auto-detect: Dockerfile лежит не в корне) |
   | Root Directory | **пусто** — корень репозитория; это и контекст сборки |
   | Dockerfile Path | `apps/judge-worker/Dockerfile` |
   | Install Command / Build Command | пусто (для Dockerfile не используются) |
   | Start Command | **пусто** или `node /app/server.js` |
   | Health Check Path | `/health` |
   | Watch paths (если есть) | `apps/judge-worker/**`, `packages/shared/**` |

   Если в проекте есть вкладка **Services** — откройте сервис воркера и проверьте там те же Start Command и
   Root Directory: настройки сервиса перекрывают настройки проекта.

4. **Environment Variables** (отметьте **Runtime only**):

   | Переменная | Значение |
   |---|---|
   | `JUDGE_WORKER_SECRET` | из `.data/vercel-secrets.local.env` на вашем компьютере — то же значение, что в Vercel |
   | `JUDGE_CONCURRENCY` | `1` на тарифе Free (256 МБ), `2` на Pro |

   `PORT` не задавайте (или задайте `3000`). В переменных не должно быть `PORT=4100` или `JUDGE_PORT`. Воркер слушает `0.0.0.0:$PORT`.

5. **Redeploy** (с очисткой кэша сборки, если есть такая опция). В логах должно появиться
   `[worker] DalaOqu Judge Worker 1.0.0 on :3000 — sandbox=container` (именно **:3000**; `:4100` означает старый образ), а `https://<slug>.ethiodeploy.app/health`
   — вернуть `"status":"ok","sandbox":"container"`.
6. Пришлите мне адрес — я пропишу `JUDGE_WORKER_URL` в Vercel и проверю отправку решений на сайте.

### Сервис висит на «Waking up…» (503)

Причина: контейнер слушал порт 4100, а EthioDeploy направляет трафик и проверку здоровья на порт 3000
(«must listen on the `PORT` environment variable (3000)»). Кроме того, проверка по умолчанию идёт на `/`,
где воркер отвечал 404. Исправлено: порт по умолчанию в образе — 3000, а `GET /` отвечает 200 как `/health`.
Нужен redeploy, чтобы собрался новый образ.

### Ошибка `npm error enoent Could not read package.json: /app/package.json`

Причина: по документации EthioDeploy «a Start Command replaces the image's `CMD`», а для Node-репозиториев
по умолчанию используется `npm start`. В образе в `/app` лежал только `server.js`, поэтому `npm start` падал.

Исправлено двумя способами: в образе теперь есть `/app/package.json` со скриптом
`"start": "node /app/server.js"`, так что `npm start` тоже запускает воркер; и правильная настройка —
пустой Start Command или `node /app/server.js`. Оба способа проверены на настоящем контейнере в
GitHub Actions (workflow `judge-worker container`).

## Ограничения, которые нужно знать

* **Free тариф**: 256 МБ памяти и 0.5 CPU, **засыпает после 30 минут простоя**. Первая посылка после
  сна ждёт, пока сервис проснётся (сайт сам повторит отправку). Компиляция C++ с `-O2` в 256 МБ может
  не уложиться — для экзаменов нужен минимум Pro (1 ГБ, без сна, $10/мес). Платный тариф подключаете
  только вы.
* **Изоляция на EthioDeploy не подтверждена.** В их документации ничего не сказано про root, права
  контейнера (`SETUID`/`SETGID`), запрет сети и лимиты процессов. Воркер сам определяет, что доступно:
  * если контейнер запущен от root со стандартными правами Docker — каждая проверка идёт от отдельного
    непривилегированного пользователя с лимитами `prlimit` (как в docker-compose);
  * если нет — в логах будет предупреждение `running as a non-root user`, и программы учеников смогут
    читать окружение воркера (секрет). Тогда EthioDeploy для экзаменов не подходит.
* **Сеть для кода учеников на PaaS не отключается** (нет доступа к файрволу хоста). Программа ученика
  сможет обращаться в интернет. Для серьёзных экзаменов используйте свой сервер с Docker
  (`docs/judge-worker-oracle.md`), где сеть блокируется.
* Перед отправкой каждого задания воркер **не** запускает отдельный Docker-контейнер: изоляция — это
  отдельные пользователи Linux и лимиты ресурсов внутри одного контейнера воркера.

## Проверка после деплоя

1. `/health` показывает `"sandbox":"container"`.
2. В логах EthioDeploy **нет** строки `running as a non-root user`.
3. Запрос без подписи отклоняется: `curl -X POST https://<slug>.ethiodeploy.app/internal/v1/jobs` → `401`.
4. После подключения к сайту — отправка решения на C++ и Python получает вердикт.
