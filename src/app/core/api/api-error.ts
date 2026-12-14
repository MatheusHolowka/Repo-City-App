import { HttpErrorResponse } from '@angular/common/http';

export interface ApiErrorInfo {
  status: number;
  code: string | null;
  message: string;
  resetAt: string | null;
}

const FRIENDLY: Record<string, string> = {
  already_built: 'Esse repositório já está construído na cidade.',
  private_repository: 'Repositórios privados ainda não entram na cidade compartilhada.',
  not_a_maintainer: 'Só quem tem permissão de escrita no repositório pode construí-lo.',
  github_rate_limited: 'O GitHub pediu uma pausa (limite de requisições).',
};

/** Reads the API's error body (`{ statusCode, message, errorCode }`) into something the UI can show. */
export function readApiError(error: unknown): ApiErrorInfo {
  if (!(error instanceof HttpErrorResponse)) {
    return { status: 0, code: null, message: 'Algo deu errado. Tente de novo.', resetAt: null };
  }
  const body = (error.error ?? {}) as {
    errorCode?: string;
    message?: string | string[];
    resetAt?: string;
  };
  const code = body.errorCode ?? null;
  if (error.status === 0) {
    return { status: 0, code, message: 'Sem conexão com a API da cidade.', resetAt: null };
  }
  const raw = Array.isArray(body.message) ? body.message.join(' ') : body.message;
  return {
    status: error.status,
    code,
    message: (code && FRIENDLY[code]) || raw || `Erro ${error.status}`,
    resetAt: body.resetAt ?? null,
  };
}
