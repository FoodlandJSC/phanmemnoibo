import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { loadEnv } from '../config/env';
import { MonitorStore } from '../modules/monitor/monitor.store';
import { createDb, type Db } from './client';

export const DB = Symbol('DB');
export const InjectDb = () => Inject(DB);

@Injectable()
class DbShutdown implements OnApplicationShutdown {
  constructor(@InjectDb() private readonly db: Db) {}
  async onApplicationShutdown() {
    await this.db.destroy();
  }
}

@Global()
@Module({
  providers: [{ provide: DB, inject: [MonitorStore], useFactory: (monitor: MonitorStore): Db => createDb(loadEnv().DATABASE_URL, loadEnv().MONITOR_TOKEN ? (ms, sql, failed) => monitor.query(ms, sql, failed) : undefined) }, DbShutdown],
  exports: [DB],
})
export class DbModule {}
