export function backendListenHost(eirUploadEnabled: boolean): string {
  return eirUploadEnabled ? '127.0.0.1' : '0.0.0.0';
}
