import { Module } from '@nestjs/common';
import { ToolAllocationsController, ToolDecreasesController, ToolsController, ToolStocktakesController } from './tools.controller';
import { ToolsService } from './tools.service';
import { ToolVouchersService } from './tool-vouchers.service';

@Module({ controllers: [ToolsController, ToolAllocationsController, ToolDecreasesController, ToolStocktakesController], providers: [ToolsService, ToolVouchersService], exports: [ToolVouchersService] })
export class ToolsModule {}
