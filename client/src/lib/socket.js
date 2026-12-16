import { io } from 'socket.io-client';

export function connect() {
  return io({ transports: ['websocket', 'polling'], withCredentials: true, reconnectionDelayMax: 3000 });
}

export const emitAck = (socket, event, payload) =>
  new Promise((resolve) => socket.timeout(8000).emit(event, payload, (err, res) => resolve(err ? { error: 'Keine Verbindung zum Server.' } : res)));
