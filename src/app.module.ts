import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import * as http from 'http';
import * as https from 'https';
import { TaeApiClient } from './api/tae-api.client';
import { AuthTokenService } from './auth/auth-token.service';
import { BotRunnerService } from './bots/bot-runner.service';
import { BotsController } from './bots/bots.controller';
import { DashboardController } from './dashboard/dashboard.controller';
import { SaldoAsignacionService } from './saldos/saldo-asignacion.service';
import { SaldosController } from './saldos/saldos.controller';
import { SwitcherService } from './switcher/switcher.service';
import { SwitcherController } from './switcher/switcher.controller';
import { RunStatsService } from './runs/run-stats.service';
import { RunsController } from './runs/runs.controller';
import { ScheduleService } from './schedule/schedule.service';
import { ScheduleController } from './schedule/schedule.controller';
import { SqliteService } from './storage/sqlite.service';
import { SimuladorController } from './simulador/simulador.controller';
import { SimuladorService } from './simulador/simulador.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    HttpModule.register({
      timeout: 30000,
      maxRedirects: 3,
      httpAgent: new http.Agent({
        keepAlive: true,
        maxSockets: 512,
        maxFreeSockets: 128,
      }),
      httpsAgent: new https.Agent({
        keepAlive: true,
        maxSockets: 512,
        maxFreeSockets: 128,
      }),
    }),
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'public'),
      exclude: ['/api/{*path}'],
    }),
  ],
  controllers: [
    BotsController,
    DashboardController,
    SaldosController,
    SwitcherController,
    RunsController,
    ScheduleController,
    SimuladorController,
  ],
  providers: [
    SqliteService,
    SimuladorService,
    TaeApiClient,
    AuthTokenService,
    RunStatsService,
    BotRunnerService,
    SaldoAsignacionService,
    SwitcherService,
    ScheduleService,
  ],
})
export class AppModule {}
