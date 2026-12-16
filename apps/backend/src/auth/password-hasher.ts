import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { authError } from './auth.security';
import { HttpStatus } from '@nestjs/common';
export const HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
  hashLength: 32,
} as const;
@Injectable()
export class PasswordHasher {
  private running = 0;
  private readonly waiting: Array<() => void> = [];
  private dummy?: Promise<string>;
  private async bounded<T>(action: () => Promise<T>): Promise<T> {
    if (this.running >= 2) {
      if (this.waiting.length >= 8)
        throw authError(HttpStatus.SERVICE_UNAVAILABLE, 'AUTH_UNAVAILABLE');
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else this.running++;
    try {
      return await action();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running--;
    }
  }
  hash(password: string) {
    return this.bounded(() =>
      argon2.hash(password, { ...HASH_OPTIONS, salt: randomBytes(16) }),
    );
  }
  async warmup() {
    this.dummy ??= this.hash(randomBytes(32).toString('base64url'));
    await this.dummy;
  }
  async verify(password: string, hash: string | undefined): Promise<boolean> {
    if (!hash) {
      this.dummy ??= this.hash(randomBytes(32).toString('base64url'));
      const dummy = await this.dummy;
      await this.bounded(() => argon2.verify(dummy, password));
      return false;
    }
    return this.bounded(() => argon2.verify(hash, password));
  }
}
