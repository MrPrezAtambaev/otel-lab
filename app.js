// 1) telemetry FIRST, before anything else
require('./tracing');

// 2) normal app
const express = require('express');
const { metrics, trace, SpanStatusCode } = require('@opentelemetry/api');

const app = express();
app.use(express.json());

// ---------------------------------------------------------------------------
// CUSTOM METRICS  (business numbers -> Prometheus)
// ---------------------------------------------------------------------------
const meter = metrics.getMeter('lab-business');

// Counter: only goes up. Count of events.
const ordersCreated = meter.createCounter('orders_created_total', {
  description: 'How many orders were created',
});

// Histogram: distribution of values (amounts, sizes, durations).
const orderAmount = meter.createHistogram('order_amount_som', {
  description: 'Order amount in som',
});

// UpDownCounter: goes up and down. Current count of something.
const activeOrders = meter.createUpDownCounter('orders_active', {
  description: 'Orders currently in progress',
});

// ---------------------------------------------------------------------------
// MANUAL SPANS  (your business logic -> Tempo)
// ---------------------------------------------------------------------------
const tracer = trace.getTracer('lab-business');

const SOURCES = ['CLIENT_APP', 'QR_MENU', 'VENDOR'];
const pick = (arr) => arr[Math.floor((process.hrtime()[1] / 1e3) % arr.length)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// --- index: list available routes -------------------------------------------
app.get('/', (_req, res) => {
  res.json({
    app: 'otel-lab',
    routes: {
      'GET /hello': 'auto-instrumented, fake 1-200ms work',
      'GET /slow': 'nested call to /hello (context propagation)',
      'POST /order': 'custom metrics: counter + histogram + updown',
      'GET /checkout': 'manual spans: calc-price + odengi-charge (~30% fail)',
    },
    grafana: 'http://localhost:3000',
  });
});

// --- auto-instrumented routes (no manual code, span comes for free) ---------
app.get('/hello', async (_req, res) => {
  await wait((process.hrtime()[1] % 200) + 1); // fake work 1..200ms
  res.json({ ok: true });
});

app.get('/slow', async (_req, res) => {
  // nested HTTP call -> shows context propagation across "services"
  await fetch('http://localhost:3001/hello').catch(() => {});
  res.json({ done: true });
});

// --- custom metric route ----------------------------------------------------
app.post('/order', (_req, res) => {
  const amount = (process.hrtime()[1] % 5000) + 100;
  const source = pick(SOURCES);

  ordersCreated.add(1, { source }); // +1, labelled by source
  orderAmount.record(amount, { source }); // record the amount
  activeOrders.add(1); // one more in progress

  setTimeout(() => activeOrders.add(-1), 3000); // closes after 3s -> -1

  res.json({ amount, source });
});

// --- manual span route ------------------------------------------------------
app.get('/checkout', async (_req, res) => {
  await tracer.startActiveSpan('checkout-flow', async (span) => {
    span.setAttribute('cart.items', 3);

    // nested span: price calculation
    await tracer.startActiveSpan('calc-price', async (child) => {
      await wait(50);
      child.setAttribute('price.som', 1200);
      child.end(); // ALWAYS end the span
    });

    // nested span: payment, with error handling
    await tracer.startActiveSpan('odengi-charge', async (child) => {
      try {
        await wait(80);
        if (process.hrtime()[1] % 10 < 3) throw new Error('payment declined'); // ~30% fail
        child.setStatus({ code: SpanStatusCode.OK });
        res.json({ done: true });
      } catch (e) {
        child.recordException(e); // attach error to span
        child.setStatus({ code: SpanStatusCode.ERROR, message: e.message });
        res.status(402).json({ error: e.message });
      } finally {
        child.end();
      }
    });

    span.end();
  });
});

app.listen(3001, () => console.log('lab-app on http://localhost:3001'));
