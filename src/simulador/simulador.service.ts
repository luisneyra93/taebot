import { HttpException, Injectable } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

const SALE_CHECK_TIMEOUT_MS = 125_000;

/**
 * Proxy hacia la API de integradores (acometida):
 * POST /auth · POST /sale · POST /saleCheck · POST /transactions
 */
@Injectable()
export class SimuladorService {
  private readonly baseUrl: string;

  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {
    this.baseUrl = (
      this.config.get<string>('SIMULADOR_API_BASE') ??
      'https://acometida.ventadetiempoaire.mx'
    ).replace(/\/+$/, '');
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  /** La API de acometida espera { usuario, contrasena }. */
  login(usuario: string, contrasena: string): Promise<unknown> {
    return this.call('POST', '/auth', { usuario, contrasena });
  }

  sale(
    token: string,
    body: { sku: string; monto: number; referencia: string; idExterna: string },
  ): Promise<unknown> {
    return this.call('POST', '/sale', body, token);
  }

  saleCheck(token: string, idExterna: string): Promise<unknown> {
    return this.call(
      'POST',
      '/saleCheck',
      { idExterna },
      token,
      SALE_CHECK_TIMEOUT_MS,
    );
  }

  transactions(token: string, fecha: string): Promise<unknown> {
    return this.call('POST', '/transactions', { fecha }, token);
  }

  private async call(
    method: 'POST',
    path: string,
    body: unknown,
    token?: string,
    timeout?: number,
  ): Promise<unknown> {
    try {
      const { data } = await firstValueFrom(
        this.http.request({
          method,
          url: `${this.baseUrl}${path}`,
          data: body,
          timeout,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }),
      );
      return data;
    } catch (error) {
      if (isAxiosError(error) && error.response) {
        const { data, status } = error.response;
        const empty =
          data == null || (typeof data === 'string' && !data.trim());
        throw new HttpException(
          empty
            ? { message: `HTTP ${status} de ${method} ${this.baseUrl}${path} (sin detalle)` }
            : data,
          status,
        );
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new HttpException({ message }, 502);
    }
  }
}
