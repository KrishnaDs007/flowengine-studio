const heartbeatInterval = setInterval(() => {
  console.log('Execution worker is idle.');
}, 60_000);

function shutdown(signal: NodeJS.Signals): void {
  clearInterval(heartbeatInterval);
  console.log(`Execution worker stopped after ${signal}.`);
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

console.log('Execution worker started.');
