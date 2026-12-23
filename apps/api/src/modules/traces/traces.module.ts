import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { connectFast } from '../../common/redis.js';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { TraceConsumer } from './trace.consumer.js';
import { Trace } from './trace.entity.js';
import { TraceRecorder, TRACES_REDIS } from './trace.recorder.js';
import { AdminTracesController, KeyTracesController, TeamTracesController } from './traces.controller.js';
import { TracesService } from './traces.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Trace]), ApiKeysModule],
  controllers: [KeyTracesController, AdminTracesController, TeamTracesController],
  providers: [TracesService, TraceRecorder, TraceConsumer, { provide: TRACES_REDIS, useFactory: connectFast }],
  exports: [TraceRecorder],
})
export class TracesModule {}
