import { HttpService } from '@nestjs/axios';
import { HttpStatus, Injectable } from '@nestjs/common';
import { Request, Response } from 'express';
import { firstValueFrom } from 'rxjs';
import { AppException } from '@app/common';
import { API_PREFIX, REQUEST_ID_HEADER, SERVICE_NAMES } from '@app/contracts';
import { resolveDownstreamRoute } from './route-table';

@Injectable()
export class ProxyService {
  constructor(private readonly httpService: HttpService) {}

  async forward(req: Request, res: Response): Promise<void> {
    const rawUrl = req.originalUrl || req.url;
    const [rawPath, queryString] = rawUrl.split('?');

    if (!rawPath.startsWith(API_PREFIX)) {
      throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy đường dẫn yêu cầu');
    }

    const strippedPath = rawPath.slice(API_PREFIX.length) || '/';

    if (strippedPath === '/internal' || strippedPath.startsWith('/internal/')) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'INTERNAL_ROUTE_BLOCKED',
        'Đường dẫn nội bộ không được phép truy cập qua cổng API Gateway',
      );
    }

    const matched = resolveDownstreamRoute(strippedPath);
    if (!matched) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'ROUTE_NOT_FOUND',
        'Không tìm thấy dịch vụ tương ứng cho đường dẫn này',
      );
    }

    const targetUrl = `${matched.baseUrl}${matched.targetPath}${
      queryString ? `?${queryString}` : ''
    }`;

    const forwardHeaders: Record<string, string> = {};
    if (typeof req.headers.authorization === 'string') {
      forwardHeaders.authorization = req.headers.authorization;
    }
    if (typeof req.headers.cookie === 'string') {
      forwardHeaders.cookie = req.headers.cookie;
    }
    if (typeof req.headers['content-type'] === 'string') {
      forwardHeaders['content-type'] = req.headers['content-type'];
    }
    const reqId = req.headers[REQUEST_ID_HEADER];
    if (typeof reqId === 'string') {
      forwardHeaders[REQUEST_ID_HEADER] = reqId;
    }

    try {
      const upstreamRes = await firstValueFrom(
        this.httpService.request({
          method: req.method as any,
          url: targetUrl,
          headers: forwardHeaders,
          data: ['GET', 'HEAD'].includes(req.method.toUpperCase()) ? undefined : req.body,
          timeout:
            matched.entry.service === SERVICE_NAMES.EKYC ||
            matched.targetPath === '/bookings/online/verify' ||
            matched.targetPath.includes('/ocr-certificate')
              ? 30000
              : 8000,
          validateStatus: () => true,
        }),
      );

      const cacheControl = upstreamRes.headers['cache-control'];
      if (typeof cacheControl === 'string' && cacheControl.includes('no-store')) {
        res.setHeader('cache-control', 'private, no-store');
      }
      const setCookie = upstreamRes.headers['set-cookie'];
      if (setCookie) {
        res.setHeader('set-cookie', setCookie);
      }

      res.status(upstreamRes.status).json(upstreamRes.data);
    } catch {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'SERVICE_UNAVAILABLE',
        'Dịch vụ đích tạm thời không phản hồi',
      );
    }
  }
}
