import type {
  AuthMeResponse,
  BootstrapResponse,
  CalendarioMesResponse,
  CaminhaoDTO,
  CodigoTurnoExtra,
  ConfiguracaoDTO,
  CorBotao,
  EscopoExcecaoCalendario,
  ExcecaoCalendarioDTO,
  ExpedienteDetalheResponse,
  ExportacaoFolhaResponse,
  HealthResponse,
  ModoPeriodo,
  ResumoCompletoResponse,
  StatusExpediente,
  TipoExcecaoCalendario,
  TurnoExtraDTO,
  UsuarioDTO,
} from '../../shared/types';
import {
  clearAllUserCache,
  getCachedCalendario,
  getCachedResumo,
  getOrCreateGuestId,
  getSessionToken,
  setCachedCalendario,
  setCachedResumo,
  setSessionToken,
} from './cache';
import { getLocalTimeHHmm, getLocalTodayStr } from './format';

export type SyncState = 'idle' | 'saving' | 'saved' | 'error';

type SyncListener = (state: SyncState, errorMessage?: string | null) => void;

const listeners = new Set<SyncListener>();

export function subscribeSyncState(listener: SyncListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifySync(state: SyncState, errorMessage?: string | null) {
  for (const listener of listeners) {
    listener(state, errorMessage);
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit & { trackSave?: boolean } = {}
): Promise<T> {
  const { trackSave = false, headers, ...rest } = options;
  if (trackSave) notifySync('saving', null);

  const token = getSessionToken();
  const guestId = getOrCreateGuestId();
  const authHeaders: Record<string, string> = {
    'X-Guest-Id': guestId,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  try {
    const res = await fetch(url, {
      credentials: 'include',
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        ...headers,
      },
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        typeof data?.error === 'string'
          ? data.error
          : `Erro HTTP ${res.status} ao comunicar com o servidor.`;
      if (trackSave) notifySync('error', msg);
      throw new Error(msg);
    }

    if (trackSave) notifySync('saved', null);
    return data as T;
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Falha de rede ao comunicar com o servidor.';
    if (trackSave) notifySync('error', msg);
    throw err instanceof Error ? err : new Error(msg);
  }
}

export const api = {
  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/api/health');
  },

  async getBootstrap(): Promise<BootstrapResponse> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    const res = await requestJson<BootstrapResponse>(
      `/api/bootstrap?dataLocal=${dataLocal}&horaLocal=${horaLocal}`
    );
    if (res.auth?.sessionToken) {
      setSessionToken(res.auth.sessionToken);
    }
    return res;
  },

  async getAuthMe(): Promise<AuthMeResponse> {
    const res = await requestJson<AuthMeResponse>('/api/auth/me');
    if (res.sessionToken) {
      setSessionToken(res.sessionToken);
    }
    return res;
  },

  async loginWithGoogle(
    credential: string,
    importLocalData: boolean = true
  ): Promise<{ authenticated: boolean; user: UsuarioDTO; sessionToken?: string }> {
    const res = await requestJson<{
      authenticated: boolean;
      user: UsuarioDTO;
      sessionToken?: string;
    }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential, importLocalData }),
      trackSave: true,
    });
    if (res.sessionToken) {
      setSessionToken(res.sessionToken);
    }
    return res;
  },

  async logout(): Promise<{ ok: boolean }> {
    setSessionToken(null);
    clearAllUserCache();
    return requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    });
  },

  async deleteAllUserData(): Promise<{
    ok: boolean;
    deleted: {
      expedientes: number;
      caminhoes: number;
      configuracoes: number;
      usuario: number;
    };
  }> {
    const res = await requestJson<{
      ok: boolean;
      deleted: {
        expedientes: number;
        caminhoes: number;
        configuracoes: number;
        usuario: number;
      };
    }>('/api/auth/dados', {
      method: 'DELETE',
      body: JSON.stringify({ confirmar: true }),
      trackSave: true,
    });
    setSessionToken(null);
    clearAllUserCache();
    return res;
  },

  getConfiguracoes(): Promise<ConfiguracaoDTO> {
    return requestJson<ConfiguracaoDTO>('/api/configuracoes');
  },

  updateConfiguracoes(
    payload: Partial<ConfiguracaoDTO> & { aplicarDiariaNoCicloAtual?: boolean }
  ): Promise<ConfiguracaoDTO> {
    const hoje = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    return requestJson<ConfiguracaoDTO>(
      `/api/configuracoes?hoje=${hoje}&horaLocal=${horaLocal}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
        trackSave: true,
      }
    );
  },

  getExpedienteAtual(): Promise<ExpedienteDetalheResponse> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    return requestJson<ExpedienteDetalheResponse>(
      `/api/expedientes/atual?dataLocal=${dataLocal}&horaLocal=${horaLocal}`
    );
  },

  getExpediente(
    data: string,
    extraId?: string | null
  ): Promise<ExpedienteDetalheResponse> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    const extraParam = extraId ? `&extraId=${encodeURIComponent(extraId)}` : '';
    return requestJson<ExpedienteDetalheResponse>(
      `/api/expedientes/${data}?dataLocal=${dataLocal}&hoje=${dataLocal}&horaLocal=${horaLocal}${extraParam}`
    );
  },

  createExtra(payload: {
    data: string;
    turnoCodigo: CodigoTurnoExtra;
    horarioInicio?: string;
    horarioFim?: string;
    diariaBase?: number;
    observacoes?: string;
  }): Promise<{ extra: TurnoExtraDTO; dia: ExpedienteDetalheResponse }> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    return requestJson<{ extra: TurnoExtraDTO; dia: ExpedienteDetalheResponse }>(
      `/api/extras?dataLocal=${dataLocal}&horaLocal=${horaLocal}`,
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, dataLocal, horaLocal }),
        trackSave: true,
      }
    );
  },

  deleteExtra(id: string): Promise<{
    deletedId: string;
    dia: ExpedienteDetalheResponse;
  }> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    return requestJson<{ deletedId: string; dia: ExpedienteDetalheResponse }>(
      `/api/extras/${id}?dataLocal=${dataLocal}&horaLocal=${horaLocal}`,
      {
        method: 'DELETE',
        trackSave: true,
      }
    );
  },

  saveExpediente(
    data: string,
    payload: {
      status: StatusExpediente;
      diariaBase?: number;
      observacoes?: string;
    }
  ): Promise<ExpedienteDetalheResponse> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    return requestJson<ExpedienteDetalheResponse>(
      `/api/expedientes/${data}?dataLocal=${dataLocal}&hoje=${dataLocal}&horaLocal=${horaLocal}`,
      {
        method: 'PUT',
        body: JSON.stringify({ ...payload, dataLocal, hoje: dataLocal, horaLocal }),
        trackSave: true,
      }
    );
  },

  deleteExpediente(data: string): Promise<ExpedienteDetalheResponse> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    return requestJson<ExpedienteDetalheResponse>(
      `/api/expedientes/${data}?dataLocal=${dataLocal}&hoje=${dataLocal}&horaLocal=${horaLocal}`,
      {
        method: 'DELETE',
        trackSave: true,
      }
    );
  },

  addCaminhao(payload: {
    data: string;
    extraId?: string | null;
    horario?: string;
    quantidadeCaixas?: number | null;
    valorComissao?: number;
    identificacao?: string;
    botaoLabel?: string;
    botaoCor?: CorBotao | '';
  }): Promise<{ caminhao: CaminhaoDTO; dia: ExpedienteDetalheResponse }> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    return requestJson<{ caminhao: CaminhaoDTO; dia: ExpedienteDetalheResponse }>(
      `/api/caminhoes?dataLocal=${dataLocal}&hoje=${dataLocal}&horaLocal=${horaLocal}`,
      {
        method: 'POST',
        body: JSON.stringify({ ...payload, dataLocal, hoje: dataLocal, horaLocal }),
        trackSave: true,
      }
    );
  },

  updateCaminhao(
    id: string,
    payload: {
      horario?: string;
      quantidadeCaixas?: number | null;
      valorComissao?: number;
      identificacao?: string;
      botaoLabel?: string;
      botaoCor?: CorBotao | '';
    }
  ): Promise<{ caminhao: CaminhaoDTO; dia: ExpedienteDetalheResponse }> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    return requestJson<{ caminhao: CaminhaoDTO; dia: ExpedienteDetalheResponse }>(
      `/api/caminhoes/${id}?dataLocal=${dataLocal}&hoje=${dataLocal}&horaLocal=${horaLocal}`,
      {
        method: 'PUT',
        body: JSON.stringify({ ...payload, dataLocal, hoje: dataLocal, horaLocal }),
        trackSave: true,
      }
    );
  },

  deleteCaminhao(
    id: string
  ): Promise<{ deletedId: string; dia: ExpedienteDetalheResponse }> {
    const dataLocal = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    return requestJson<{ deletedId: string; dia: ExpedienteDetalheResponse }>(
      `/api/caminhoes/${id}?dataLocal=${dataLocal}&hoje=${dataLocal}&horaLocal=${horaLocal}`,
      {
        method: 'DELETE',
        trackSave: true,
      }
    );
  },

  getResumo(params: {
    modo: ModoPeriodo;
    referencia?: string;
  }): Promise<ResumoCompletoResponse> {
    const hoje = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    const qs = new URLSearchParams({
      hoje,
      horaLocal,
      modo: params.modo,
      referencia: params.referencia ?? hoje,
    });
    return requestJson<ResumoCompletoResponse>(`/api/resumo?${qs.toString()}`);
  },

  getCalendario(ano: number, mes: number): Promise<CalendarioMesResponse> {
    const hoje = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    const qs = new URLSearchParams({
      ano: String(ano),
      mes: String(mes),
      hoje,
      horaLocal,
    });
    return requestJson<CalendarioMesResponse>(`/api/calendario?${qs.toString()}`);
  },

  getExportacao(params: {
    modo: ModoPeriodo;
    referencia?: string;
  }): Promise<ExportacaoFolhaResponse> {
    const hoje = getLocalTodayStr();
    const horaLocal = getLocalTimeHHmm();
    const qs = new URLSearchParams({
      hoje,
      horaLocal,
      modo: params.modo,
      referencia: params.referencia ?? hoje,
    });
    return requestJson<ExportacaoFolhaResponse>(
      `/api/exportacao?${qs.toString()}`
    );
  },

  getAdminExcecoes(): Promise<{ excecoes: ExcecaoCalendarioDTO[] }> {
    return requestJson<{ excecoes: ExcecaoCalendarioDTO[] }>('/api/admin/excecoes');
  },

  createAdminExcecao(payload: {
    data: string;
    tipo: TipoExcecaoCalendario;
    escopoTipo: EscopoExcecaoCalendario;
    horarioInicio: string;
    horarioFim: string;
    cor: CorBotao;
    motivo: string;
    ativo?: boolean;
  }): Promise<{ excecao: ExcecaoCalendarioDTO }> {
    return requestJson<{ excecao: ExcecaoCalendarioDTO }>('/api/admin/excecoes', {
      method: 'POST',
      body: JSON.stringify(payload),
      trackSave: true,
    });
  },

  updateAdminExcecao(
    id: string,
    payload: Partial<{
      data: string;
      tipo: TipoExcecaoCalendario;
      escopoTipo: EscopoExcecaoCalendario;
      horarioInicio: string;
      horarioFim: string;
      cor: CorBotao;
      motivo: string;
      ativo: boolean;
    }>
  ): Promise<{ excecao: ExcecaoCalendarioDTO }> {
    return requestJson<{ excecao: ExcecaoCalendarioDTO }>(
      `/api/admin/excecoes/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
        trackSave: true,
      }
    );
  },

  deleteAdminExcecao(id: string): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>(`/api/admin/excecoes/${id}`, {
      method: 'DELETE',
      trackSave: true,
    });
  },
};

export async function prefetchResumo(
  scope: string,
  modo: ModoPeriodo,
  referencia: string
): Promise<void> {
  if (getCachedResumo(scope, modo, referencia)) return;
  try {
    const data = await api.getResumo({ modo, referencia });
    setCachedResumo(scope, modo, referencia, data);
  } catch {
    // prefetch silencioso
  }
}

export async function prefetchCalendario(
  scope: string,
  ano: number,
  mes: number
): Promise<void> {
  if (getCachedCalendario(scope, ano, mes)) return;
  try {
    const data = await api.getCalendario(ano, mes);
    setCachedCalendario(scope, ano, mes, data);
  } catch {
    // prefetch silencioso
  }
}
