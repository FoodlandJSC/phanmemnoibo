import { Global, Module } from '@nestjs/common';
import { MonitorController } from './monitor.controller';
import { MonitorStore } from './monitor.store';

/** Bộ đo cho công cụ giám sát riêng; chỉ hoạt động khi đặt `MONITOR_TOKEN`. */
@Global()
@Module({ controllers: [MonitorController], providers: [MonitorStore], exports: [MonitorStore] })
export class MonitorModule {}
