import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { STATUS_CODES, type ServerResponse } from 'node:http';
import { ensureRequestId } from './http-request.middleware';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    const { httpAdapter } = this.adapterHost;
    if (httpAdapter.isHeadersSent(response)) {
      httpAdapter.end(response);
      return;
    }

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const requestId = ensureRequestId(response);
    if (!(exception instanceof HttpException)) {
      this.logger.error(`Unhandled API error for request ${requestId}.`);
    }

    httpAdapter.reply(
      response,
      {
        code: `HTTP_${status}`,
        message: STATUS_CODES[status] ?? 'Request failed',
        requestId,
      },
      status,
    );
  }
}
