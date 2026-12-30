// Loaded into a server or worker process before its own code. Windows can't send a process a real SIGTERM, so a
// message from the test takes its place. The code that handles the signal is the real one.
process.once('message', () => {
  process.disconnect();
  process.emit('SIGTERM');
});
