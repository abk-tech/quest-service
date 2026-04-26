import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
  }));
  
  app.setGlobalPrefix('api');
  
  const port = process.env.SERVICE_PORT || 3008;
  await app.listen(port);
  console.log(`Leaderboard service running on port ${port}`);
}

bootstrap();