# otel-lab

Песочница чтобы понять OpenTelemetry + Grafana руками. Ничего из batele не трогает.

## Что внутри

| Файл | Что |
|------|-----|
| `tracing.js` | OTel SDK: трейсы → Tempo, метрики → Prometheus. Грузится ПЕРВЫМ. |
| `app.js` | Express-приложение: auto-routes + кастомная метрика + ручной спан. |
| `load.js` | Стучит по роутам, генерит данные. |
| `docker-compose.yml` | `grafana/otel-lgtm` — весь стек в одном контейнере. |

## Запуск

```bash
# 1) подними стек (Grafana + Tempo + Prometheus + Collector)
docker compose up -d
#    Grafana: http://localhost:3000   (логин не нужен)
#    ждать ~30с пока внутри всё стартует

# 2) поставь зависимости (один раз)
npm install

# 3) запусти приложение
npm start                 # lab-app on http://localhost:3001

# 4) в другом терминале — сгенери нагрузку
npm run load
```

## Смотреть в Grafana

Открой `http://localhost:3000` → слева **Explore**.

### Трейсы (datasource = Tempo)
- Query type **Search** → Run query → список запросов.
- Кликни `checkout-flow` → дерево спанов: `calc-price` (50мс) + `odengi-charge` (80мс).
- ~30% `odengi-charge` красные — `recordException` видно в деталях.
- Открой `/slow` трейс → внутри вложенный `GET /hello` = **context propagation**.

### Метрики (datasource = Prometheus)
```promql
orders_created_total                      # счётчик растёт
sum by (source) (orders_created_total)    # разбивка по источнику (метки!)
orders_active                             # UpDownCounter, пила вверх-вниз
order_amount_som_sum / order_amount_som_count   # средняя сумма заказа
```
Технические метрики (бесплатно от auto-instrumentation):
```promql
http_server_duration_milliseconds_count   # RPS по роутам
```

## 3 типа инструментов метрик

| Тип | Когда | Метод |
|-----|-------|-------|
| Counter | события, только растёт | `.add(1, {label})` |
| Histogram | распределение (суммы, latency) | `.record(value, {label})` |
| UpDownCounter | текущее кол-во | `.add(1)` / `.add(-1)` |

⚠️ Метки = низкокардинальные (enum: source/status). НЕ клади orderId/userId — взорвёшь Prometheus.

## Ручной спан — правила

- `tracer.startActiveSpan(name, async (span) => {...})` — спан становится текущим, вложенные авто-цепляются как дети.
- `span.end()` **обязателен** (в `finally`), иначе утечёт.
- `span.setAttribute(k, v)` — контекст (тут можно id, это трейс не метрика).
- ошибка: `span.recordException(e)` + `span.setStatus({ code: SpanStatusCode.ERROR })`.

## Прибраться

```bash
docker compose down -v   # -v удалит и данные
```
