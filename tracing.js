// OpenTelemetry setup. MUST be required BEFORE any app code (express etc.),
// so auto-instrumentation can patch the libraries as they load.
const { NodeSDK } = require('@opentelemetry/sdk-node');
const {
  getNodeAutoInstrumentations,
} = require('@opentelemetry/auto-instrumentations-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-grpc');
const {
  OTLPMetricExporter,
} = require('@opentelemetry/exporter-metrics-otlp-grpc');
const { PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics');

const endpoint =
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4317';

const sdk = new NodeSDK({
  serviceName: 'lab-app',
  // TRACES -> Tempo
  traceExporter: new OTLPTraceExporter({ url: endpoint }),
  // METRICS -> Prometheus (pushed every 5s)
  metricReader: new PeriodicExportingMetricReader({
    exporter: new OTLPMetricExporter({ url: endpoint }),
    exportIntervalMillis: 5000,
  }),
  // Auto-patch http/express/grpc/pg/redis/...
  instrumentations: [getNodeAutoInstrumentations()],
});

sdk.start();
console.log(`[otel] exporting to ${endpoint}`);

// Flush buffers on exit so nothing is lost.
process.on('SIGTERM', () => void sdk.shutdown());
process.on('SIGINT', () => {
  sdk.shutdown().finally(() => process.exit(0));
});
