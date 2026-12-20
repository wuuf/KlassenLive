// Welche Echtzeit-Verbindung genutzt wird, entscheidet der Build (siehe vite.config.js):
// WebSockets für den Node-Server, Polling für die PHP-Variante auf Shared Hosting.
export { connect } from 'klassenlive-transport';

export const emitAck = (socket, event, payload) =>
  new Promise((resolve) => socket.timeout(8000).emit(event, payload, (err, res) => resolve(err ? { error: 'Keine Verbindung zum Server.' } : res)));
