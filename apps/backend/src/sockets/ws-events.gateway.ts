import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server } from 'socket.io';

@WebSocketGateway({ cors: { origin: '*' } })
export class WsEventsGateway {
  @WebSocketServer()
  server!: Server;
  private readonly pending: Array<{ channel: string; payload: unknown }> = [];
  private flushHandle: NodeJS.Immediate | null = null;

  emitRestaurant(restaurantId: string, event: string, payload: unknown) {
    this.pending.push({
      channel: `restaurant:${restaurantId}:${event}`,
      payload,
    });
    this.scheduleFlush();
  }

  private scheduleFlush() {
    if (this.flushHandle) return;
    this.flushHandle = setImmediate(() => {
      this.flushHandle = null;
      const batch = this.pending.splice(0, this.pending.length);
      for (const item of batch) {
        this.server.emit(item.channel, item.payload);
      }
      if (this.pending.length > 0) {
        this.scheduleFlush();
      }
    });
  }
}
