import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { loadEnv } from '../config/env';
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
  providers: [{ provide: DB, useFactory: (): Db => createDb(loadEnv().DATABASE_URL) }, DbShutdown],
  exports: [DB],
})
export class DbModule {}
