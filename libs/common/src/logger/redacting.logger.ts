import { ConsoleLogger, Injectable } from '@nestjs/common';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'newpassword',
  'oldpassword',
  'currentpassword',
  'token',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'authorization',
  'x-internal-key',
  'symptom_note',
  'symptomnote',
  'symptoms',
  'underlying_conditions',
  'underlyingconditions',
  'medicalhistory',
  'medical_history',
  'allergies',
  'querytext',
  'query_text',
  'id_card_number',
  'idcardnumber',
]);

export function redactSensitiveData(input: unknown): unknown {
  if (input === null || input === undefined) {
    return input;
  }
  if (typeof input === 'string') {
    return input
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(
        /("?(?:password|token|symptom_note|underlying_conditions)"?\s*:\s*)"[^"]*"/gi,
        '$1"[REDACTED]"',
      );
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveData(item));
  }
  if (typeof input === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      const normalized = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (SENSITIVE_KEYS.has(normalized) || SENSITIVE_KEYS.has(key.toLowerCase())) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = redactSensitiveData(value);
      }
    }
    return result;
  }
  return input;
}

@Injectable()
export class RedactingLogger extends ConsoleLogger {
  override log(message: any, ...optionalParams: any[]): void {
    super.log(this.formatRedacted(message), ...this.redactParams(optionalParams));
  }

  override error(message: any, ...optionalParams: any[]): void {
    super.error(this.formatRedacted(message), ...this.redactParams(optionalParams));
  }

  override warn(message: any, ...optionalParams: any[]): void {
    super.warn(this.formatRedacted(message), ...this.redactParams(optionalParams));
  }

  override debug(message: any, ...optionalParams: any[]): void {
    super.debug(this.formatRedacted(message), ...this.redactParams(optionalParams));
  }

  private formatRedacted(message: unknown): unknown {
    const redacted = redactSensitiveData(message);
    return typeof redacted === 'object' ? JSON.stringify(redacted) : redacted;
  }

  private redactParams(params: unknown[]): unknown[] {
    return params.map((p) => redactSensitiveData(p));
  }
}
