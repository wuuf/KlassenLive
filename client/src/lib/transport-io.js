import { io } from 'socket.io-client';

// Echtzeit über WebSockets (Node-Server).
export function connect() {
  return io({ transports: ['websocket', 'polling'], withCredentials: true, reconnectionDelayMax: 3000 });
}
