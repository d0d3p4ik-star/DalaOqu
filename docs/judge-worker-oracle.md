# Judge Worker на Oracle Cloud Always Free — пошаговая инструкция

Результат: отдельный сервер, который проверяет код учеников для `https://dalaoqu.vercel.app`.
Стоимость: 0 ₸ в пределах Always Free. Время: около 40–60 минут.

> **Честно о проверке.** Файлы из `deploy/oracle/` написаны под Linux, но ещё **не запускались** —
> на компьютере разработки нет Docker и Linux. Шаг 9 («Проверка») обязателен: пока он не пройден,
> изоляция кода считается **не проверенной**.

## Что важно знать заранее

* Регистрация в Oracle Cloud требует банковскую карту **для проверки личности** (может пройти
  временная блокировка ~1 $, её возвращают). Ресурсы с пометкой **Always Free** бесплатны.
  Не нажимайте «Upgrade to Pay As You Go», если не хотите платных ресурсов.
* Свободные мощности Ampere A1 в популярных регионах иногда заканчиваются («Out of capacity»).
  Тогда повторите позже или выберите другую зону доступности (AD).
* Oracle может забрать **простаивающий** Always Free сервер (загрузка CPU очень низкая 7 дней подряд).
  Перед важным экзаменом зайдите в консоль и проверьте, что сервер работает.
* Регион выбирается при регистрации навсегда. Ближе всего к Казахстану и к базе Neon
  (Франкфурт) — **Germany Central (Frankfurt)**.

## 1. Создать сервер

1. Зарегистрируйтесь на https://www.oracle.com/cloud/free/ (Home Region: Frankfurt).
2. Консоль → **Compute → Instances → Create instance**.
3. **Image:** Canonical **Ubuntu 24.04** (или 22.04).
4. **Shape:** Change shape → **Ampere** → `VM.Standard.A1.Flex`, **4 OCPU, 24 GB** (максимум Always Free).
   Должна быть надпись *Always Free-eligible*.
5. **Networking:** оставьте новую VCN и публичную подсеть, *Assign a public IPv4 address* — включено.
6. **SSH keys:** *Generate a key pair for me* → скачайте **приватный ключ** (`.key`) — без него вход невозможен.
7. **Create**. Через 1–2 минуты появится **Public IP address** — запишите его (далее `IP`).

## 2. Открыть порты 80 и 443

**а) В облаке:** Instance → Subnet → **Security List** → *Add Ingress Rules*:

| Source CIDR | Protocol | Destination port |
|---|---|---|
| `0.0.0.0/0` | TCP | `80` |
| `0.0.0.0/0` | TCP | `443` |

Порт 4100 **не открывайте**: воркер доступен только через HTTPS.

**б) На сервере** (шаг 3) — образ Ubuntu от Oracle дополнительно блокирует порты своим iptables.

## 3. Подключиться и подготовить сервер

На Windows (PowerShell), путь к ключу — ваш:

```powershell
ssh -i "$HOME\Downloads\ssh-key.key" ubuntu@IP
```

Если ругается на права ключа: `icacls "$HOME\Downloads\ssh-key.key" /inheritance:r /grant:r "$($env:USERNAME):R"`.

Дальше — команды на сервере:

```bash
sudo apt update && sudo apt -y upgrade
# порты 80/443 в локальном файрволе Oracle Ubuntu
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo apt -y install iptables-persistent && sudo netfilter-persistent save
# Docker (официальный скрипт) + git
curl -fsSL https://get.docker.com | sudo sh
sudo apt -y install git
```

## 4. Получить код

Репозиторий приватный? Тогда создайте на GitHub *fine-grained token* с доступом **только на чтение**
к `DalaOqu` и используйте его как пароль при `git clone`. Публичный — токен не нужен.

```bash
sudo mkdir -p /opt/dalaoqu && sudo chown ubuntu:ubuntu /opt/dalaoqu
git clone https://github.com/d0d3p4ik-star/DalaOqu.git /opt/dalaoqu
cd /opt/dalaoqu
```

## 5. Секрет воркера

Секрет уже создан и записан в Vercel. На **вашем компьютере** он лежит в
`C:\Users\Redmi Book\Desktop\DalaOqu\.data\vercel-secrets.local.env` (строка `JUDGE_WORKER_SECRET=…`).
Скопируйте файл на сервер одной командой из PowerShell (секрет не появится на экране):

```powershell
scp -i "$HOME\Downloads\ssh-key.key" "C:\Users\Redmi Book\Desktop\DalaOqu\.data\vercel-secrets.local.env" ubuntu@IP:/tmp/secrets.env
```

На сервере оставьте в `.env` только секрет воркера:

```bash
cd /opt/dalaoqu
grep '^JUDGE_WORKER_SECRET=' /tmp/secrets.env > .env && rm /tmp/secrets.env
chmod 600 .env
grep -c '^JUDGE_WORKER_SECRET=' .env   # должно вывести 1
```

## 6. Запустить воркер

```bash
cd /opt/dalaoqu
sudo docker compose -f docker-compose.yml -f deploy/oracle/docker-compose.oracle.yml up -d --build judge-worker
sudo docker compose -f docker-compose.yml -f deploy/oracle/docker-compose.oracle.yml ps
curl -s http://127.0.0.1:4100/health
```

Ожидается `"status":"ok"` и **`"sandbox":"container"`**. В логах не должно быть предупреждения
`running as a non-root user`:

```bash
sudo docker compose -f docker-compose.yml -f deploy/oracle/docker-compose.oracle.yml logs judge-worker | tail -20
```

Первая сборка на ARM занимает 5–10 минут.

## 7. Отключить сеть для кода учеников

```bash
sudo chmod +x /opt/dalaoqu/deploy/oracle/judge-firewall.sh
sudo cp /opt/dalaoqu/deploy/oracle/judge-firewall.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now judge-firewall
sudo systemctl status judge-firewall --no-pager | head -5
```

Правило блокирует любые новые соединения **из** контейнера воркера (в интернет, к другим
контейнерам и к самому серверу), а ответы на запросы сайта проходят.

## 8. HTTPS через Caddy (бесплатный сертификат)

Имя хоста: IP с дефисами + `.sslip.io`, например для `141.147.10.20` → `141-147-10-20.sslip.io`
(или свой домен, указывающий на IP).

```bash
sudo apt -y install debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt -y install caddy

HOST=141-147-10-20.sslip.io     # ← подставьте свой
sed "s/JUDGE_HOST_NAME/$HOST/" /opt/dalaoqu/deploy/oracle/Caddyfile | sudo tee /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl -s https://$HOST/health
```

## 9. Проверка (обязательно)

На сервере:

```bash
cd /opt/dalaoqu
C="sudo docker compose -f docker-compose.yml -f deploy/oracle/docker-compose.oracle.yml"
# 1) у кода нет сети — должно вывести NET BLOCKED
$C exec judge-worker node -e "fetch('https://example.com',{signal:AbortSignal.timeout(5000)}).then(()=>console.log('NET OPEN')).catch(()=>console.log('NET BLOCKED'))"
# 2) служебные пользователи для изоляции существуют
$C exec judge-worker id sbx0
# 3) без подписи доступ запрещён — должно быть 401
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://$HOST/internal/v1/jobs
```

> Проверка 1 запускается от процесса воркера, а не от программы ученика, но правило файрвола
> одно для всего контейнера, поэтому результат показателен.

## 10. Подключить к сайту

Пришлите мне адрес вида `https://141-147-10-20.sslip.io` — я пропишу `JUDGE_WORKER_URL` в Vercel
(Production и Preview), пересоберу сайт и проверю отправку решения на C++ и Python на живом сайте.

Сами это можно сделать так (с вашего компьютера, папка проекта):

```powershell
"https://141-147-10-20.sslip.io" | vercel env add JUDGE_WORKER_URL production --scope real-pugs
```

## Обслуживание

```bash
# обновление кода воркера
cd /opt/dalaoqu && git pull
sudo docker compose -f docker-compose.yml -f deploy/oracle/docker-compose.oracle.yml up -d --build judge-worker
# логи
sudo docker compose -f docker-compose.yml -f deploy/oracle/docker-compose.oracle.yml logs -f --tail 50 judge-worker
```

Пока воркер выключен, сайт работает, а посылки ждут в очереди и проверяются после его запуска.

## Оставшиеся риски

* Контейнер — не виртуальная машина: уязвимость ядра Linux теоретически позволяет выйти из него.
  Держите систему обновлённой (`sudo apt upgrade`) и не размещайте на этом сервере ничего, кроме воркера.
* Секрет воркера хранится в `/opt/dalaoqu/.env` (права 600). При подозрении на утечку сгенерируйте новый
  и обновите его и на сервере, и в Vercel.
* Always Free не гарантирует доступность; для важных экзаменов проверьте воркер заранее.
