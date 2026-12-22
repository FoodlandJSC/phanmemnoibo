import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { todayIso } from '@/common/today';
import { ownDocsOf } from '@/common/ownership';
import { StockQueryService } from './stock-query.service';

const codes = (value?: string) => (value ? value.split(',').filter(Boolean) : []);

/** Tồn kho. Cần quyền "Tồn kho, tồn đầu kỳ" mức Xem. */
@Controller('stock')
@Permission('stock')
export class StockController {
  constructor(private readonly stock: StockQueryService) {}

  @Get('overview')
  overview(@Query('warehouses') warehouses?: string, @Query('priceFrom') priceFrom?: string, @Query('priceTo') priceTo?: string) {
    return this.stock.overview(codes(warehouses), priceFrom ?? `${todayIso().slice(0, 4)}-01-01`, priceTo ?? todayIso());
  }

  @Get('lots')
  lots(@Query('itemCode') itemCode?: string, @Query('warehouses') warehouses?: string) {
    return itemCode ? this.stock.lotsByCode(itemCode, codes(warehouses)) : [];
  }

  @Get('detail/:itemId')
  detail(@CurrentActor() actor: Actor, @Param('itemId') itemId: string, @Query('warehouses') warehouses?: string) {
    return this.stock.detail(itemId, codes(warehouses), ownDocsOf(actor));
  }
}
