import { Controller, Get, Post } from '@nestjs/common';
import { RunStatsService } from './run-stats.service';

@Controller('api/runs')
export class RunsController {
  constructor(private readonly runs: RunStatsService) {}

  @Get()
  overview() {
    return this.runs.getOverview();
  }

  @Post('end')
  end() {
    return {
      closed: this.runs.endRun(),
      overview: this.runs.getOverview(),
    };
  }
}
