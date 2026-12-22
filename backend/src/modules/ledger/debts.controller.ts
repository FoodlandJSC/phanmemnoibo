import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { levelOf, type FunctionKey } from '@foodland/shared';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { forbidden } from '@/common/errors';
import { ZodPipe } from '@/common/zod.pipe';
import { DebtsService } from './debts.service';
import { OffsetsService, driveSchema, nettingSchema, offsetCommitSchema, offsetCreateSchema, type DriveInput, type NettingInput } from './offsets.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const kind = z.enum(['receivable', 'payable']);
const asOf = new ZodPipe(z.object({ asOf: date }));
const fnOf = (k: 'receivable' | 'payable'): FunctionKey => (k === 'receivable' ? 'receivables' : 'payables');
/** Phải thu cần quyền "Công nợ phải thu", phải trả cần quyền "Công nợ phải trả" (xem: Xem; ghi: Toàn quyền). */
function need(actor: Actor, k: 'receivable' | 'payable', level: 'view' | 'full') {
  const have = levelOf(actor.role, fnOf(k));
  if (level === 'full' ? have !== 'full' : have === 'none') throw forbidden();
}

@Controller('debts')
export class DebtsController {
  constructor(private readonly debts: DebtsService, private readonly offsets: OffsetsService) {}
  @Get(':kind') list(@Param('kind', new ZodPipe(kind)) k: 'receivable' | 'payable', @Query(asOf) q: { asOf: string }, @CurrentActor() actor: Actor) { need(actor, k, 'view'); return this.debts.list(k, q.asOf, actor); }
}

/** Đối trừ chứng từ, bù trừ công nợ, đợt thu nợ. */
@Controller('debt-offsets')
export class DebtOffsetsController {
  constructor(private readonly offsets: OffsetsService) {}
  @Get(':kind/candidates/:partnerId') candidates(@Param('kind', new ZodPipe(kind)) k: 'receivable' | 'payable', @Param('partnerId') partnerId: string, @Query(asOf) q: { asOf: string }, @CurrentActor() actor: Actor) { need(actor, k, 'view'); return this.offsets.candidates(k, partnerId, q.asOf, actor); }
  @Get(':kind/partners') partners(@Param('kind', new ZodPipe(kind)) k: 'receivable' | 'payable', @Query(asOf) q: { asOf: string }, @CurrentActor() actor: Actor) { need(actor, k, 'view'); return this.offsets.partners(k, q.asOf, actor); }
  @Get(':kind/lines/:partnerId') lines(@Param('kind', new ZodPipe(kind)) k: 'receivable' | 'payable', @Param('partnerId') partnerId: string, @CurrentActor() actor: Actor) { need(actor, k, 'view'); return this.offsets.lines(k, partnerId, actor); }
  @Post('preview') preview(@Body(new ZodPipe(offsetCommitSchema)) b: { kind: 'receivable' | 'payable'; date: string; partnerIds: string[] }, @CurrentActor() actor: Actor) { need(actor, b.kind, 'view'); return this.offsets.preview(b.kind, b.partnerIds, b.date); }
  @Post('commit') async commit(@Body(new ZodPipe(offsetCommitSchema)) b: { kind: 'receivable' | 'payable'; date: string; partnerIds: string[] }, @CurrentActor() actor: Actor) { need(actor, b.kind, 'full'); return { count: await this.offsets.commit(b.kind, b.date, b.partnerIds, actor) }; }
  @Post() create(@Body(new ZodPipe(offsetCreateSchema)) b: { kind: 'receivable' | 'payable'; partnerId: string; date: string; payments: { docId: string; amount: number }[]; debts: { docId: string; amount: number }[] }, @CurrentActor() actor: Actor) { need(actor, b.kind, 'full'); return this.offsets.create(b.kind, b.partnerId, b.date, b.payments, b.debts, actor); }
  @Post(':kind/remove') async remove(@Param('kind', new ZodPipe(kind)) k: 'receivable' | 'payable', @Body(new ZodPipe(z.object({ lineIds: z.array(z.string()) }))) b: { lineIds: string[] }, @CurrentActor() actor: Actor) { need(actor, k, 'full'); return { count: await this.offsets.remove(k, b.lineIds, actor) }; }

  @Get('netting/partners') @Permission('receivables', 'view') nettingPartners(@Query(asOf) q: { asOf: string }, @CurrentActor() actor: Actor) { return this.offsets.nettingPartners(q.asOf, actor); }
  @Get('netting/docs/:partnerId') @Permission('receivables', 'view') nettingDocs(@Param('partnerId') partnerId: string, @Query(asOf) q: { asOf: string }, @CurrentActor() actor: Actor) { return this.offsets.nettingDocs(partnerId, q.asOf, actor); }
  @Post('netting') @Permission('receivables', 'full') netting(@Body(new ZodPipe(nettingSchema)) b: NettingInput, @CurrentActor() actor: Actor) { return this.offsets.netting(b, actor); }
  @Get('drives/total-receivable') @Permission('receivables', 'view') async total(@Query(asOf) q: { asOf: string }, @CurrentActor() actor: Actor) { return { total: await this.offsets.totalReceivable(q.asOf, actor) }; }
  @Post('drives') @HttpCode(201) @Permission('receivables', 'full') createDrive(@Body(new ZodPipe(driveSchema)) b: DriveInput, @CurrentActor() actor: Actor) { return this.offsets.createDrive(b, actor); }
}
