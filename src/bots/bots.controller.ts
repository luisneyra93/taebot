import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { BotId } from '../config/bots.config';
import { BotRunnerService } from './bot-runner.service';

@Controller('api/bots')
export class BotsController {
  constructor(private readonly runner: BotRunnerService) {}

  @Get('tx-profiles')
  txProfiles() {
    return this.runner.getTxProfiles();
  }

  @Put('tx-profiles')
  setTxProfile(@Body() body: { id?: string }) {
    if (!body?.id?.trim()) {
      throw new BadRequestException('id de perfil es requerido');
    }
    try {
      return this.runner.setTxProfile(body.id.trim());
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  @Get()
  list() {
    return this.runner.getAllStatus();
  }

  @Get(':id')
  one(@Param('id') id: string) {
    return this.runner.getStatus(this.parseId(id));
  }

  @Post(':id/start')
  async start(@Param('id') id: string) {
    try {
      return await this.runner.start(this.parseId(id));
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  @Post(':id/stop')
  stop(@Param('id') id: string) {
    return this.runner.stop(this.parseId(id));
  }

  @Put(':id/rate')
  setRate(
    @Param('id') id: string,
    @Body() body: { ratePerMinute?: number },
  ) {
    if (body?.ratePerMinute == null) {
      throw new BadRequestException('ratePerMinute es requerido');
    }
    try {
      return this.runner.setRate(this.parseId(id), Number(body.ratePerMinute));
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  private parseId(id: string): BotId {
    try {
      return this.runner.assertBotId(id);
    } catch {
      throw new NotFoundException(`Bot no encontrado: ${id}`);
    }
  }
}
