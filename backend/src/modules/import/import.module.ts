import { Module } from '@nestjs/common';
import { MasterdataModule } from '../masterdata/masterdata.module';
import { ObjectsModule } from '../objects/objects.module';
import { OpeningModule } from '../opening/opening.module';
import { ImportController } from './import.controller';
import { ImportService } from './import.service';

@Module({ imports: [ObjectsModule, MasterdataModule, OpeningModule], controllers: [ImportController], providers: [ImportService] })
export class ImportModule {}
