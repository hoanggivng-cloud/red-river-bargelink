import { backendListenHost } from './listen-host';

describe('backendListenHost', () => {
  it('binds the development/test upload boundary to loopback', () => {
    expect(backendListenHost(true)).toBe('127.0.0.1');
    expect(backendListenHost(false)).toBe('0.0.0.0');
  });
  it('binds an enabled research optimizer demo to loopback', () => {
    expect(backendListenHost(true)).toBe('127.0.0.1');
  });
});
