import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { URL } from 'node:url';
import {
  F4ContractValidationError,
  validateF4ErrorResponse,
  validateF4Request,
  validateF4Response,
  parseLosslessJson,
  type F4ErrorResponse,
  type F4Request,
  type F4Response,
} from './f4-wire';

export const F4_HTTP_TRANSPORT = Symbol('F4_HTTP_TRANSPORT');

export interface F4TransportRequest {
  url: URL;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
  tls?: { cert: Buffer; key: Buffer; ca: Buffer };
}

export interface F4TransportResponse {
  statusCode: number;
  body: string;
}

export interface F4HttpTransport {
  post(request: F4TransportRequest): Promise<F4TransportResponse>;
}

export class BreakEvenOptimizerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class BreakEvenConfigurationError extends BreakEvenOptimizerError {}
export class BreakEvenRequestValidationError extends BreakEvenOptimizerError {}
export class BreakEvenTimeoutError extends BreakEvenOptimizerError {}
export class BreakEvenNetworkError extends BreakEvenOptimizerError {
  constructor(
    message: string,
    readonly requestNotSent: boolean,
  ) {
    super(message);
  }
}
export class BreakEvenInvalidResponseError extends BreakEvenOptimizerError {}

export class BreakEvenUpstreamError extends BreakEvenOptimizerError {
  constructor(
    readonly upstreamStatus: number,
    readonly error: F4ErrorResponse,
  ) {
    super(`Optimizer rejected the break-even request (${error.code}).`);
  }
}

export class F4HttpTransportError extends Error {
  constructor(
    message: string,
    readonly requestNotSent: boolean,
    readonly timedOut = false,
  ) {
    super(message);
  }
}

@Injectable()
export class NodeF4HttpTransport implements F4HttpTransport {
  post(request: F4TransportRequest): Promise<F4TransportResponse> {
    return new Promise((resolve, reject) => {
      const client = request.url.protocol === 'https:' ? https : http;
      let settled = false;
      let bodyFlushed = false;
      const fail = (error: Error, timedOut = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadlineTimer);
        const socketBytes = req.socket?.bytesWritten ?? 0;
        reject(
          new F4HttpTransportError(
            error.message,
            !timedOut && !bodyFlushed && socketBytes === 0,
            timedOut,
          ),
        );
      };
      const req = client.request(
        request.url,
        {
          method: 'POST',
          headers: {
            ...request.headers,
            'Content-Length': Buffer.byteLength(request.body),
          },
          ...(request.tls ?? {}),
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) =>
            chunks.push(Buffer.from(chunk)),
          );
          response.on('error', (error) => fail(error));
          response.on('aborted', () => fail(new Error('F4_RESPONSE_ABORTED')));
          response.on('end', () => {
            if (settled) return;
            settled = true;
            if (deadlineTimer) clearTimeout(deadlineTimer);
            resolve({
              statusCode: response.statusCode ?? 0,
              body: Buffer.concat(chunks).toString('utf8'),
            });
          });
        },
      );
      const deadlineTimer = setTimeout(() => {
        req.destroy(new Error('F4_HTTP_TIMEOUT'));
        fail(new Error('F4_HTTP_TIMEOUT'), true);
      }, request.timeoutMs);
      req.on('finish', () => {
        bodyFlushed = true;
      });
      req.on('error', (error) =>
        fail(
          error,
          error.message === 'F4_HTTP_TIMEOUT' ||
            (error as NodeJS.ErrnoException).code === 'ETIMEDOUT',
        ),
      );
      req.end(request.body);
    });
  }
}

@Injectable()
export class BreakEvenOptimizerClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly tls?: F4TransportRequest['tls'];

  constructor(
    private readonly config: ConfigService,
    @Inject(F4_HTTP_TRANSPORT) private readonly transport: F4HttpTransport,
  ) {
    this.baseUrl = this.config.get<string>(
      'OPTIMIZER_URL',
      'http://localhost:8001',
    );
    this.timeoutMs = this.config.get<number>(
      'OPTIMIZER_BREAKEVEN_TIMEOUT_MS',
      10_000,
    );
    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1)
      throw new BreakEvenConfigurationError(
        'OPTIMIZER_BREAKEVEN_TIMEOUT_MS is invalid.',
      );
    let parsed: URL;
    try {
      parsed = new URL(this.baseUrl);
    } catch {
      throw new BreakEvenConfigurationError('OPTIMIZER_URL is invalid.');
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash)
      throw new BreakEvenConfigurationError(
        'OPTIMIZER_URL must not contain credentials, query parameters, or fragments.',
      );
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
      throw new BreakEvenConfigurationError(
        'OPTIMIZER_URL must use HTTP or HTTPS.',
      );
    if (parsed.protocol === 'https:') this.tls = this.loadTlsConfiguration();
  }

  async calculate(input: F4Request): Promise<F4Response> {
    try {
      validateF4Request(input);
    } catch (error) {
      if (error instanceof F4ContractValidationError)
        throw new BreakEvenRequestValidationError(error.message);
      throw error;
    }
    let url: URL;
    try {
      url = new URL('/v1/breakeven', this.baseUrl);
    } catch {
      throw new BreakEvenConfigurationError('OPTIMIZER_URL is invalid.');
    }
    const localHttpAllowed =
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      this.config.get<boolean>('OPTIMIZER_ALLOW_INSECURE_LOOPBACK', false);
    if (url.protocol !== 'https:' && !localHttpAllowed)
      throw new BreakEvenConfigurationError(
        'Optimizer must use HTTPS; HTTP is allowed only for explicitly enabled loopback development.',
      );
    const request: F4TransportRequest = {
      url,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(input),
      timeoutMs: this.timeoutMs,
      ...(this.tls ? { tls: this.tls } : {}),
    };

    let response: F4TransportResponse;
    for (let attempt = 0; ; attempt += 1) {
      try {
        response = await this.transport.post(request);
        break;
      } catch (error) {
        if (error instanceof F4HttpTransportError) {
          if (error.timedOut)
            throw new BreakEvenTimeoutError(
              'Optimizer break-even request timed out.',
            );
          if (error.requestNotSent && attempt === 0) continue;
          throw new BreakEvenNetworkError(
            'Optimizer network request failed.',
            error.requestNotSent,
          );
        }
        if (error instanceof BreakEvenOptimizerError) throw error;
        throw new BreakEvenNetworkError(
          'Optimizer network request failed.',
          false,
        );
      }
    }

    let parsed: unknown;
    try {
      parsed = parseLosslessJson(response.body);
    } catch (error) {
      throw new BreakEvenInvalidResponseError(
        error instanceof Error
          ? error.message
          : 'Optimizer returned invalid JSON.',
      );
    }
    if (response.statusCode === 200) {
      try {
        return validateF4Response(parsed, input);
      } catch (error) {
        throw new BreakEvenInvalidResponseError(
          error instanceof Error
            ? error.message
            : 'Optimizer response did not match f4.1.',
        );
      }
    }
    try {
      const errorBody = validateF4ErrorResponse(parsed, input.request_id);
      throw new BreakEvenUpstreamError(response.statusCode, errorBody);
    } catch (error) {
      if (error instanceof BreakEvenUpstreamError) throw error;
      throw new BreakEvenInvalidResponseError(
        error instanceof Error
          ? error.message
          : 'Optimizer error response did not match f4.1.',
      );
    }
  }

  private loadTlsConfiguration(): NonNullable<F4TransportRequest['tls']> {
    const certPath = this.config.get<string>('OPTIMIZER_CLIENT_CERT_FILE');
    const keyPath = this.config.get<string>('OPTIMIZER_CLIENT_KEY_FILE');
    const caPath = this.config.get<string>('OPTIMIZER_CA_FILE');
    if (!certPath || !keyPath || !caPath)
      throw new BreakEvenConfigurationError(
        'Optimizer mTLS client certificate, key, and CA paths are required for HTTPS.',
      );
    try {
      return {
        cert: readFileSync(certPath),
        key: readFileSync(keyPath),
        ca: readFileSync(caPath),
      };
    } catch {
      throw new BreakEvenConfigurationError(
        'Optimizer mTLS files could not be read.',
      );
    }
  }
}
