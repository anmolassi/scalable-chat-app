// import { attachSocket } from './socket';
// import { createClient, RedisClientType } from 'redis';
// import { NestFactory } from '@nestjs/core';
// import { AppModule } from './app.module';

// async function bootstrap() {
//   const app = await NestFactory.create(AppModule);
//   const PORT = process.env.PORT ?? 3000
//   await app.listen(PORT);
//   const pubClient: RedisClientType = createClient({
//     url: 'redis://localhost:6379',
//   });
//   const subClient: RedisClientType = pubClient.duplicate();

//   await pubClient.connect();
//   await subClient.connect();
//   // attach socket.io
//   // attachSocket(app, pubClient, subClient);

//   console.log(`Server listening on ${PORT}`);
// }
// bootstrap().catch((e) => console.error(e));

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { RedisIoAdapter } from './adapters/redis-io.adapter';
import { createClient } from 'redis';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const PORT = process.env.PORT ?? 3000;

  // Uncomment these lines to use the Redis adapter:
  const redisIoAdapter = new RedisIoAdapter(app);
  await redisIoAdapter.connectToRedis();
  app.useWebSocketAdapter(redisIoAdapter);

  await app.listen(PORT);
  console.log(`Application is running on: ${await app.getUrl()}`);
}
export const redis = createClient({ url: 'redis://localhost:6379' });
redis.connect();
bootstrap();
