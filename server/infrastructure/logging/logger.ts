export type LogLevel = 'info' | 'warn' | 'error';

export interface RequestLogEntry {
  timestamp: string;
  level: LogLevel;
  requestId: string;
  method: string;
  route: string;
  statusCode: number;
  latencyMs: number;
  errorCode?: string;
}

export interface StructuredLogger {
  logRequest(entry: RequestLogEntry): void;
}

/**
 * Zero-dependency JSON logger.
 * Emits only operational metadata (never request bodies, evidence text, credentials, or PII).
 */
export class ConsoleJsonLogger implements StructuredLogger {
  private readonly writeLine: (line: string, level: LogLevel) => void;

  constructor(writeLine?: (line: string, level: LogLevel) => void) {
    this.writeLine =
      writeLine ??
      ((line, level) => {
        if (level === 'error') {
          console.error(line);
        } else {
          console.log(line);
        }
      });
  }

  logRequest(entry: RequestLogEntry): void {
    const safeEntry: RequestLogEntry = {
      timestamp: entry.timestamp,
      level: entry.level,
      requestId: entry.requestId,
      method: entry.method,
      route: entry.route,
      statusCode: entry.statusCode,
      latencyMs: Math.round(entry.latencyMs * 100) / 100,
      ...(entry.errorCode ? { errorCode: entry.errorCode } : {}),
    };
    this.writeLine(JSON.stringify(safeEntry), entry.level);
  }
}
