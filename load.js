// Fire a burst of requests so there is data to look at in Grafana.
const base = 'http://localhost:3001';

async function hit(method, path) {
  try {
    await fetch(base + path, { method });
  } catch {
    /* ignore */
  }
}

async function main() {
  console.log('sending load...');
  for (let i = 0; i < 40; i++) await hit('GET', '/hello');
  for (let i = 0; i < 10; i++) await hit('GET', '/slow');
  for (let i = 0; i < 30; i++) await hit('POST', '/order');
  for (let i = 0; i < 15; i++) await hit('GET', '/checkout');
  console.log('done. open http://localhost:3000 -> Explore');
}

main();
