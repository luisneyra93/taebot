import { Controller, Get, Post } from '@nestjs/common';
import { SwitcherService } from './switcher.service';

@Controller('api/switcher')
export class SwitcherController {
  constructor(private readonly switcher: SwitcherService) {}

  @Get()
  status() {
    return this.switcher.getStatus();
  }

  @Get('history')
  history() {
    return this.switcher.getHistory();
  }

  @Post('start')
  start() {
    return this.switcher.startAll();
  }

  @Post('stop')
  stop() {
    return this.switcher.stopAll();
  }
}
