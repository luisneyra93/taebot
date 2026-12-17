import { BadRequestException, Body, Controller, Get, Put } from '@nestjs/common';
import { ScheduleService } from './schedule.service';
import { ScheduleConfig } from './schedule.types';

@Controller('api/schedule')
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get()
  status() {
    return this.schedule.getStatus();
  }

  @Put()
  update(@Body() body: Partial<ScheduleConfig>) {
    try {
      return this.schedule.update(body ?? {});
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}
