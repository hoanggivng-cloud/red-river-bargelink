import { Module } from '@nestjs/common';
import {
  F5_HTTP_TRANSPORT,
  F5HttpAdapter,
  NodeF5HttpTransport,
} from './f5-http.adapter';

@Module({
  providers: [
    F5HttpAdapter,
    NodeF5HttpTransport,
    { provide: F5_HTTP_TRANSPORT, useExisting: NodeF5HttpTransport },
  ],
  exports: [F5HttpAdapter],
})
export class IntegrationsModule {}
