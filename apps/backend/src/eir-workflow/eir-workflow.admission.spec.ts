import {
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { EventEmitter } from 'node:events';
import { EIR_UPLOAD_TOKEN_HEADER } from '../eir-upload/eir-upload.constants';
import {
  EirWorkflowAccessGuard,
  EirWorkflowAdmission,
} from './eir-workflow.admission';

const TOKEN = 'local-eir-workflow-admission-token-32-bytes';

function executionContext(
  remoteAddress: string,
  token?: string,
): {
  context: never;
  response: EventEmitter;
} {
  const response = new EventEmitter();
  const request = {
    socket: { remoteAddress },
    header: (name: string) =>
      name === EIR_UPLOAD_TOKEN_HEADER ? token : undefined,
  } as unknown as Request;
  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response as unknown as Response,
    }),
  } as never;
  return { context, response };
}

describe('EirWorkflowAccessGuard', () => {
  function createGuard(enabled = true) {
    const config = new ConfigService({
      NODE_ENV: 'test',
      EIR_UPLOAD_ENABLED: enabled,
      EIR_REVIEW_MUTATIONS_ENABLED: enabled,
      EIR_UPLOAD_DEV_TOKEN: TOKEN,
    });
    const admission = new EirWorkflowAdmission();
    return { guard: new EirWorkflowAccessGuard(config, admission), admission };
  }

  it('fails closed if either local workflow feature gate is disabled', () => {
    const { guard } = createGuard(false);
    const { context } = executionContext('127.0.0.1', TOKEN);
    expect(() => guard.canActivate(context)).toThrow(NotFoundException);
  });

  it('rejects non-loopback peers even when they have the local token', () => {
    const { guard } = createGuard();
    const { context } = executionContext('192.0.2.10', TOKEN);
    expect(() => guard.canActivate(context)).toThrow(NotFoundException);
  });

  it('requires the exact operator token and releases admission on response close', () => {
    const { guard, admission } = createGuard();
    const bad = executionContext('127.0.0.1', 'incorrect-token');
    expect(() => guard.canActivate(bad.context)).toThrow(UnauthorizedException);
    const accepted = executionContext('::ffff:127.0.0.1', TOKEN);
    expect(guard.canActivate(accepted.context)).toBe(true);
    expect(admission.acquire()).toBe(true);
    expect(admission.acquire()).toBe(false);
    accepted.response.emit('close');
    expect(admission.acquire()).toBe(true);
    admission.release();
    admission.release();
  });

  it('returns service unavailable when the bounded local capacity is full', () => {
    const { guard, admission } = createGuard();
    expect(admission.acquire()).toBe(true);
    expect(admission.acquire()).toBe(true);
    const { context } = executionContext('127.0.0.1', TOKEN);
    expect(() => guard.canActivate(context)).toThrow(
      ServiceUnavailableException,
    );
    admission.release();
    admission.release();
  });
});
