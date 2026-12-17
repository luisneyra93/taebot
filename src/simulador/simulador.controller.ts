import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { SIM_MATRIZ } from './simulador.config';
import { SimuladorService } from './simulador.service';

@Controller('api/simulador')
export class SimuladorController {
  constructor(private readonly sim: SimuladorService) {}

  @Get('info')
  info() {
    return { baseUrl: this.sim.getBaseUrl() };
  }

  @Get('matriz')
  matriz() {
    return SIM_MATRIZ;
  }

  @Post('login')
  login(@Body() body: { usuario?: string; contrasena?: string }) {
    const usuario = body?.usuario?.trim();
    const contrasena = body?.contrasena ?? '';
    if (!usuario || !contrasena) {
      throw new BadRequestException('usuario y contrasena son requeridos');
    }
    return this.sim.login(usuario, contrasena);
  }

  @Post('sale')
  sale(
    @Headers('x-sim-token') token: string | undefined,
    @Body()
    body: {
      sku?: string;
      monto?: number;
      referencia?: string;
      idExterna?: string;
    },
  ) {
    const auth = this.requireToken(token);
    const sku = body?.sku?.trim();
    const referencia = body?.referencia?.trim();
    const idExterna = body?.idExterna?.trim();
    const monto = Number(body?.monto);
    if (!sku || !referencia || !idExterna || !Number.isFinite(monto)) {
      throw new BadRequestException(
        'sku, monto, referencia e idExterna son requeridos',
      );
    }
    return this.sim.sale(auth, { sku, monto, referencia, idExterna });
  }

  @Post('sale-check')
  saleCheck(
    @Headers('x-sim-token') token: string | undefined,
    @Body() body: { idExterna?: string },
  ) {
    const auth = this.requireToken(token);
    const idExterna = body?.idExterna?.trim();
    if (!idExterna) throw new BadRequestException('idExterna es requerido');
    return this.sim.saleCheck(auth, idExterna);
  }

  @Post('transactions')
  transactions(
    @Headers('x-sim-token') token: string | undefined,
    @Body() body: { fecha?: string },
  ) {
    const auth = this.requireToken(token);
    const fecha = body?.fecha?.trim();
    if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      throw new BadRequestException('fecha es requerida (YYYY-MM-DD)');
    }
    return this.sim.transactions(auth, fecha);
  }

  private requireToken(token: string | undefined): string {
    const value = token?.trim();
    if (!value) throw new UnauthorizedException('Inicia sesión en el simulador');
    return value;
  }
}
