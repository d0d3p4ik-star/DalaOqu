# Judge Worker на EthioDeploy

EthioDeploy (https://ethiodeploy.com) — PaaS: подключаете GitHub, он собирает ваш `Dockerfile`
и выдаёт адрес `https://<slug>.ethiodeploy.app` с HTTPS.

## Что где лежит

| | |
|---|---|
| Dockerfile воркера | `apps/judge-worker/Dockerfile` (от корня репозитория) |
| Контекст сборки | **корень репозитория** (Dockerfile копирует `packages/shared/src` и `apps/judge-worker/src`) |
| Команда запуска | `node /app/server.js` (это `CMD` в Dockerfile; Start Command задавать не нужно) |
| Порт | переменная `PORT` (EthioDeploy задаёт её сам; по умолчанию в образе 4100) |
| Проверка здоровья | `GET /health` — без авторизации |

Локально тот же образ: `docker build -f apps/judge-worker/Dockerfile -t dalaoqu-judge .`

## Настройка проекта

1. ethiodeploy.com → войти → установить их GitHub App только для репозитория `d0d3p4ik-star/DalaOqu`.
2. New project → репозиторий `DalaOqu`, тип **Web Service** (воркеру нужен входящий HTTPS — тип «Worker» без HTTP не подходит).
3. Settings → **Build & Deploy**:
   * **Root Directory**: пусто (корень репозитория);
   * **Builder**: `Dockerfile`;
   * **Dockerfile Path**: `apps/judge-worker/Dockerfile`;
   * **Start Command**: пусто;
   * Watch paths (если есть): `apps/judge-worker/**`, `packages/shared/**` — чтобы изменения сайта не пересобирали воркер.
4. Environment Variables (отметьте **Runtime only**):

   | Переменная | Значение |
   |---|---|
   | `JUDGE_WORKER_SECRET` | из `.data/vercel-secrets.local.env` на вашем компьютере — то же значение, что в Vercel |
   | `JUDGE_CONCURRENCY` | `1` на тарифе Free (256 МБ), `2` на Pro |

5. Deploy. Затем откройте `https://<slug>.ethiodeploy.app/health` — ожидается `"status":"ok","sandbox":"container"`.
6. Пришлите мне адрес — я пропишу `JUDGE_WORKER_URL` в Vercel и проверю отправку решений на сайте.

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
