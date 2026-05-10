import { Injectable } from '@nestjs/common';
import * as QRCode from 'qrcode';

@Injectable()
export class QrCodeService {
  async svg(value: string) {
    return QRCode.toString(value, { type: 'svg', margin: 1, width: 320 });
  }

  async dataUrl(value: string) {
    return QRCode.toDataURL(value, { margin: 1, width: 320 });
  }
}
