import {
  addDays,
  buildDaySlots,
  getBrazilTimeHHmm,
  getBrazilTodayStr,
  getOperationalShiftInfo,
  getOperationalWeekBounds,
  getOperationalWeekStart,
  isPayrollClosingDateByConfig,
} from '../../shared/dates.js';
import {
  DEFAULT_BOTOES_COMISSAO,
  DEFAULT_CONFIG,
  avaliarPresenteismoSemana,
  calcularResumoDia,
  filtrarExcecoesDoUsuario,
  getDatasTransferidasParaSemana,
} from '../../shared/finance.js';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  CodigoTurnoExtra,
  ConfiguracaoDTO,
  CorBotao,
  EscopoExcecaoCalendario,
  ExcecaoCalendarioDTO,
  ExpedienteDTO,
  ExpedienteDetalheResponse,
  StatusExpediente,
  StatusPresenteismo,
  TipoExcecaoCalendario,
  TipoFechamentoFolha,
  TurnoExtraDTO,
  WeekPresenteismoDTO,
} from '../../shared/types.js';
import { getReadUserIds, isGuestUserId } from '../auth.js';
import { CaminhaoModel } from '../models/Caminhao.js';
import { ConfiguracaoModel } from '../models/Configuracao.js';
import { ExcecaoCalendarioModel } from '../models/ExcecaoCalendario.js';
import { ExpedienteModel } from '../models/Expediente.js';
import { TurnoExtraModel } from '../models/TurnoExtra.js';

export function mapConfigDoc(doc: {
  nomeTurno?: string;
  configuracaoInicialConcluida?: boolean;
  valorDiaria: number;
  presenteismoAtivo?: boolean;
  valorPresenteismo: number;
  metaDiasSemana: number;
  diasFolgaSemana?: number[];
  tipoFechamentoFolha?: TipoFechamentoFolha;
  diaFechamentoFolha: number;
  diaSemanaFechamento?: number;
  horarioInicioExpediente?: string;
  horarioFimExpediente?: string;
  botoesComissao?: BotaoComissaoDTO[];
  updatedAt?: Date;
}): ConfiguracaoDTO {
  const botoes =
    Array.isArray(doc.botoesComissao) && doc.botoesComissao.length > 0
      ? doc.botoesComissao.map((b) => ({
          id: String(b.id),
          label: String(b.label),
          valor: Number(b.valor),
          descricao: b.descricao ? String(b.descricao) : '',
          cor: (b.cor || 'sky') as CorBotao,
          caixasMin:
            b.caixasMin === null || b.caixasMin === undefined
              ? null
              : Number(b.caixasMin),
          caixasMax:
            b.caixasMax === null || b.caixasMax === undefined
              ? null
              : Number(b.caixasMax),
        }))
      : DEFAULT_BOTOES_COMISSAO.map((b) => ({ ...b }));

  const diasFolgaSemana = Array.isArray(doc.diasFolgaSemana)
    ? Array.from(
        new Set(
          doc.diasFolgaSemana
            .map((d) => Math.trunc(Number(d)))
            .filter((d) => Number.isFinite(d) && d >= 1 && d <= 7)
        )
      ).sort((a, b) => a - b)
    : [7];

  const parsedUpdated =
    doc.updatedAt instanceof Date
      ? doc.updatedAt
      : doc.updatedAt
        ? new Date(doc.updatedAt)
        : null;
  const updatedAtIso =
    parsedUpdated && !Number.isNaN(parsedUpdated.getTime())
      ? parsedUpdated.toISOString()
      : undefined;

  return {
    nomeTurno: doc.nomeTurno ? String(doc.nomeTurno) : '',
    configuracaoInicialConcluida: Boolean(doc.configuracaoInicialConcluida),
    valorDiaria: Number(doc.valorDiaria),
    presenteismoAtivo: doc.presenteismoAtivo ?? true,
    valorPresenteismo: Number(doc.valorPresenteismo),
    metaDiasSemana: Number(doc.metaDiasSemana),
    diasFolgaSemana,
    tipoFechamentoFolha:
      doc.tipoFechamentoFolha === 'semanal' ? 'semanal' : 'mensal',
    diaFechamentoFolha: Number(doc.diaFechamentoFolha),
    diaSemanaFechamento: Number(doc.diaSemanaFechamento) || 6,
    horarioInicioExpediente: doc.horarioInicioExpediente || '22:00',
    horarioFimExpediente: doc.horarioFimExpediente || '06:00',
    botoesComissao: botoes,
    updatedAt: updatedAtIso,
  };
}

export function mapExpedienteDoc(doc: {
  _id: unknown;
  data: string;
  semanaInicio: string;
  status: StatusExpediente;
  diariaBase: number;
  statusPresenteismoSemana: StatusPresenteismo;
  valorPresenteismoAplicado: number;
  observacoes?: string;
}): ExpedienteDTO {
  return {
    _id: String(doc._id),
    data: doc.data,
    semanaInicio: doc.semanaInicio,
    status: doc.status,
    diariaBase: Number(doc.diariaBase),
    statusPresenteismoSemana: doc.statusPresenteismoSemana,
    valorPresenteismoAplicado: Number(doc.valorPresenteismoAplicado),
    observacoes: doc.observacoes ?? '',
  };
}

export function mapCaminhaoDoc(doc: {
  _id: unknown;
  expedienteId?: unknown;
  extraId?: unknown;
  data: string;
  horario: string;
  registradoEm?: Date | string | null;
  quantidadeCaixas: number | null;
  valorComissao: number;
  identificacao?: string;
  botaoLabel?: string;
  botaoCor?: CorBotao | '';
}): CaminhaoDTO {
  const parsedReg =
    doc.registradoEm instanceof Date
      ? doc.registradoEm
      : doc.registradoEm
        ? new Date(doc.registradoEm)
        : null;
  const registradoEmIso =
    parsedReg && !Number.isNaN(parsedReg.getTime())
      ? parsedReg.toISOString()
      : new Date().toISOString();

  return {
    _id: String(doc._id),
    expedienteId: doc.expedienteId ? String(doc.expedienteId) : undefined,
    extraId: doc.extraId ? String(doc.extraId) : null,
    data: doc.data,
    horario: doc.horario,
    registradoEm: registradoEmIso,
    quantidadeCaixas:
      doc.quantidadeCaixas === null || doc.quantidadeCaixas === undefined
        ? null
        : Number(doc.quantidadeCaixas),
    valorComissao: Number(doc.valorComissao),
    identificacao: doc.identificacao ?? '',
    botaoLabel: doc.botaoLabel ?? '',
    botaoCor: doc.botaoCor ?? '',
  };
}

export function mapTurnoExtraDoc(doc: {
  _id: unknown;
  data: string;
  turnoCodigo: CodigoTurnoExtra;
  horarioInicio: string;
  horarioFim: string;
  diariaBase: number;
  observacoes?: string;
}): TurnoExtraDTO {
  return {
    _id: String(doc._id),
    data: doc.data,
    turnoCodigo: doc.turnoCodigo,
    horarioInicio: doc.horarioInicio,
    horarioFim: doc.horarioFim,
    diariaBase: Number(doc.diariaBase),
    observacoes: doc.observacoes ?? '',
  };
}

const CONFIG_CACHE_TTL_MS = 15_000;
const EXCECOES_CACHE_TTL_MS = 10_000;
const configCache = new Map<
  string,
  { config: ConfiguracaoDTO; expiresAt: number }
>();
let excecoesCache: {
  items: ExcecaoCalendarioDTO[];
  expiresAt: number;
} | null = null;

export function invalidateConfigCache(userId?: string): void {
  if (userId) configCache.delete(userId);
  else configCache.clear();
}

export function invalidateExcecoesCache(): void {
  excecoesCache = null;
}

export function mapExcecaoDoc(doc: {
  _id: unknown;
  data: string;
  tipo: TipoExcecaoCalendario;
  escopoTipo?: EscopoExcecaoCalendario;
  horarioInicio?: string;
  horarioFim?: string;
  cor?: CorBotao;
  motivo?: string;
  ativo?: boolean;
  criadoPor?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}): ExcecaoCalendarioDTO {
  const toIso = (val?: Date | string): string | undefined => {
    if (!val) return undefined;
    const d = val instanceof Date ? val : new Date(val);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  };
  return {
    _id: String(doc._id),
    data: doc.data,
    tipo: doc.tipo,
    escopoTipo: doc.escopoTipo === 'turno' ? 'turno' : 'todos',
    horarioInicio: doc.horarioInicio ?? '',
    horarioFim: doc.horarioFim ?? '',
    cor: (doc.cor || 'violet') as CorBotao,
    motivo: doc.motivo ?? '',
    ativo: doc.ativo !== false,
    criadoPor: doc.criadoPor ?? '',
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}

export async function getExcecoesAtivas(): Promise<ExcecaoCalendarioDTO[]> {
  if (excecoesCache && excecoesCache.expiresAt > Date.now()) {
    return excecoesCache.items;
  }
  const docs = await ExcecaoCalendarioModel.find({ ativo: true })
    .sort({ data: 1, createdAt: 1 })
    .lean();
  const items = docs.map(mapExcecaoDoc);
  excecoesCache = {
    items,
    expiresAt: Date.now() + EXCECOES_CACHE_TTL_MS,
  };
  return items;
}

export function dedupeExpedientesForRead<
  T extends { userId?: string; data: string }
>(docs: T[], primaryUserId: string): T[] {
  const byDate = new Map<string, T>();
  for (const doc of docs) {
    const existing = byDate.get(doc.data);
    if (!existing || doc.userId === primaryUserId) {
      byDate.set(doc.data, doc);
    }
  }
  return Array.from(byDate.values());
}

export async function getOrCreateConfiguracao(
  userId: string
): Promise<ConfiguracaoDTO> {
  const cached = configCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.config;
  }

  // Leitura rápida sem lock de escrita na maioria das chamadas
  const existing = await ConfiguracaoModel.findOne({ userId }).lean();
  if (existing) {
    const mapped = mapConfigDoc(existing);
    configCache.set(userId, {
      config: mapped,
      expiresAt: Date.now() + CONFIG_CACHE_TTL_MS,
    });
    return mapped;
  }

  // Para dispositivos sem login (guest:<uuid>), herda configuração de 'local' somente leitura
  if (isGuestUserId(userId)) {
    const legacyCfg = await ConfiguracaoModel.findOne({ userId: 'local' }).lean();
    const mapped = legacyCfg ? mapConfigDoc(legacyCfg) : { ...DEFAULT_CONFIG };
    configCache.set(userId, {
      config: mapped,
      expiresAt: Date.now() + CONFIG_CACHE_TTL_MS,
    });
    return mapped;
  }

  const doc = await ConfiguracaoModel.findOneAndUpdate(
    { userId },
    {
      $setOnInsert: {
        userId,
        key: 'default',
        ...DEFAULT_CONFIG,
      },
    },
    { upsert: true, new: true, lean: true }
  );

  const mapped = doc ? mapConfigDoc(doc) : { ...DEFAULT_CONFIG };
  configCache.set(userId, {
    config: mapped,
    expiresAt: Date.now() + CONFIG_CACHE_TTL_MS,
  });
  return mapped;
}

/**
 * Recalcula o status e o valor de presenteísmo dos expedientes pertencentes ao próprio `userId`
 * na semana `semanaInicio` (considerando leitura combinada para convidados, mas gravando só em `userId`).
 */
export async function recalcularPresenteismoSemana(
  userId: string,
  semanaInicio: string,
  config: ConfiguracaoDTO,
  todayStr: string
): Promise<WeekPresenteismoDTO> {
  const semanaFim = addDays(semanaInicio, 6);
  const excecoes = await getExcecoesAtivas();
  const incomingDates = getDatasTransferidasParaSemana(
    semanaInicio,
    config,
    excecoes
  ).map((e) => e.data);
  const minDate = incomingDates.reduce(
    (min, d) => (d < min ? d : min),
    semanaInicio
  );
  const readIds = getReadUserIds(userId);
  const docs = await ExpedienteModel.find({
    userId: readIds.length > 1 ? { $in: readIds } : userId,
    data: { $gte: minDate, $lte: semanaFim },
  }).lean();
  const deduped = dedupeExpedientesForRead(docs, userId);
  const expedientes = deduped.map(mapExpedienteDoc);
  const weekEval = avaliarPresenteismoSemana(
    semanaInicio,
    expedientes,
    config,
    todayStr,
    excecoes
  );

  const ownDocs = docs.filter(
    (doc) => doc.userId === userId && doc.data >= semanaInicio && doc.data <= semanaFim
  );
  if (ownDocs.length > 0) {
    await ExpedienteModel.bulkWrite(
      ownDocs.map((doc) => ({
        updateOne: {
          filter: { _id: doc._id },
          update: {
            $set: {
              semanaInicio,
              statusPresenteismoSemana: weekEval.status,
              valorPresenteismoAplicado:
                doc.status === 'trabalhado' ? weekEval.valorPorDia : 0,
            },
          },
        },
      }))
    );
  }

  return weekEval;
}

export async function recalcularTodasSemanas(
  userId: string,
  config: ConfiguracaoDTO,
  todayStr: string
): Promise<void> {
  const readIds = getReadUserIds(userId);
  const [allDocs, excecoes] = await Promise.all([
    ExpedienteModel.find({
      userId: readIds.length > 1 ? { $in: readIds } : userId,
    }).lean(),
    getExcecoesAtivas(),
  ]);
  const deduped = dedupeExpedientesForRead(allDocs, userId);
  if (deduped.length === 0) return;

  const dedupedByDate = new Map(deduped.map((d) => [d.data, d]));
  const grouped = new Map<string, typeof deduped>();
  for (const doc of deduped) {
    const wk = getOperationalWeekStart(doc.data, config);
    const arr = grouped.get(wk);
    if (arr) arr.push(doc);
    else grouped.set(wk, [doc]);
  }

  const ops = [] as Parameters<typeof ExpedienteModel.bulkWrite>[0];

  for (const [semanaInicio, docs] of grouped.entries()) {
    const evalDocs = [...docs];
    const seen = new Set(evalDocs.map((d) => d.data));
    for (const ex of getDatasTransferidasParaSemana(semanaInicio, config, excecoes)) {
      const inc = dedupedByDate.get(ex.data);
      if (inc && !seen.has(inc.data)) {
        evalDocs.push(inc);
        seen.add(inc.data);
      }
    }
    const expedientes = evalDocs.map(mapExpedienteDoc);
    const weekEval = avaliarPresenteismoSemana(
      semanaInicio,
      expedientes,
      config,
      todayStr,
      excecoes
    );
    for (const doc of docs) {
      if (doc.userId !== userId) continue;
      ops.push({
        updateOne: {
          filter: { _id: doc._id },
          update: {
            $set: {
              semanaInicio,
              statusPresenteismoSemana: weekEval.status,
              valorPresenteismoAplicado:
                doc.status === 'trabalhado' ? weekEval.valorPorDia : 0,
            },
          },
        },
      });
    }
  }

  if (ops.length > 0) {
    await ExpedienteModel.bulkWrite(ops);
  }
}

export async function carregarDetalheDia(
  userId: string,
  data: string,
  calendarDateStr?: string,
  horaLocal?: string,
  extraId?: string | null
): Promise<ExpedienteDetalheResponse> {
  const [config, excecoesAtivas] = await Promise.all([
    getOrCreateConfiguracao(userId),
    getExcecoesAtivas(),
  ]);
  const { inicio: semanaInicio, fim: semanaFim } = getOperationalWeekBounds(
    data,
    config
  );
  const incomingDates = getDatasTransferidasParaSemana(
    semanaInicio,
    config,
    excecoesAtivas
  ).map((e) => e.data);
  const minWeekDate = incomingDates.reduce(
    (min, d) => (d < min ? d : min),
    semanaInicio
  );

  const prevDay = addDays(data, -1);
  const nextDay = addDays(data, 1);
  const extrasQueryMin = prevDay < minWeekDate ? prevDay : minWeekDate;
  const extrasQueryMax = nextDay > semanaFim ? nextDay : semanaFim;

  const refCalendarDate = calendarDateStr || getBrazilTodayStr();
  const refHora = horaLocal || getBrazilTimeHHmm();
  const turnoInfo = getOperationalShiftInfo(
    refCalendarDate,
    refHora,
    config.horarioInicioExpediente,
    config.horarioFimExpediente
  );
  const operationalToday = turnoInfo.operationalDate;

  const readIds = getReadUserIds(userId);
  const userFilter = readIds.length > 1 ? { $in: readIds } : userId;

  const [weekDocsRaw, allExtrasRaw] = await Promise.all([
    ExpedienteModel.find({
      userId: userFilter,
      data: { $gte: minWeekDate, $lte: semanaFim },
    })
      .select('userId data semanaInicio status diariaBase statusPresenteismoSemana valorPresenteismoAplicado observacoes')
      .lean(),
    TurnoExtraModel.find({
      userId: userFilter,
      data: { $gte: extrasQueryMin, $lte: extrasQueryMax },
    })
      .sort({ data: 1, horarioInicio: 1 })
      .lean(),
  ]);

  const allExtras = allExtrasRaw.map(mapTurnoExtraDoc);
  const extrasDoDia = allExtras.filter((e) => e.data === data);
  const extraAtivo = extraId
    ? extrasDoDia.find((e) => e._id === extraId) ?? null
    : null;

  const camFilter = extraAtivo
    ? { userId: userFilter, extraId: extraAtivo._id }
    : { userId: userFilter, data, extraId: null };

  const caminhaoDocs = await CaminhaoModel.find(camFilter)
    .select('expedienteId extraId data horario registradoEm quantidadeCaixas valorComissao identificacao botaoLabel botaoCor')
    .sort({ registradoEm: -1, createdAt: -1 })
    .lean();

  const weekDocs = dedupeExpedientesForRead(weekDocsRaw, userId);

  const expedientesSemana = weekDocs.map(mapExpedienteDoc);
  const extrasSemana = allExtras.filter(
    (e) => e.data >= minWeekDate && e.data <= semanaFim
  );
  const presenteismoSemana = avaliarPresenteismoSemana(
    semanaInicio,
    expedientesSemana,
    config,
    operationalToday,
    excecoesAtivas,
    extrasSemana
  );

  const expediente = expedientesSemana.find((e) => e.data === data) ?? null;
  if (expediente) {
    expediente.statusPresenteismoSemana = presenteismoSemana.status;
    expediente.valorPresenteismoAplicado =
      expediente.status === 'trabalhado' ? presenteismoSemana.valorPorDia : 0;
  }

  const excecoesDia = filtrarExcecoesDoUsuario(excecoesAtivas, config).filter(
    (ex) => ex.data === data
  );
  const semOpEx = excecoesDia.find((e) => e.tipo === 'sem_operacao');
  const adiarEx = excecoesDia.find((e) => e.tipo === 'adiar_pagamento');

  const caminhoes = caminhaoDocs.map(mapCaminhaoDoc);
  const resumoDia = extraAtivo
    ? {
        ...calcularResumoDia(
          data,
          { status: 'trabalhado', diariaBase: extraAtivo.diariaBase },
          caminhoes,
          presenteismoSemana,
          config
        ),
        ehExtra: true,
        extraId: extraAtivo._id,
        turnoExtraCodigo: extraAtivo.turnoCodigo,
      }
    : {
        ...calcularResumoDia(
          data,
          expediente,
          caminhoes,
          presenteismoSemana,
          config
        ),
        ehExtra: false,
        extraId: null,
        quantidadeExtrasHoje: extrasDoDia.length,
        totalExtrasHoje: extrasDoDia.reduce(
          (s, ex) => s + (Number(ex.diariaBase) || 0),
          0
        ),
      };

  if (!extraAtivo && !expediente && semOpEx) {
    resumoDia.status = 'folga';
    resumoDia.origemExcecao = true;
    resumoDia.excecaoTipo = 'sem_operacao';
    resumoDia.excecaoCor = semOpEx.cor;
    resumoDia.excecaoMotivo = semOpEx.motivo;
  }
  if (adiarEx) {
    resumoDia.adiadoParaProximaFolha = true;
    resumoDia.excecaoTipo = 'adiar_pagamento';
    resumoDia.excecaoCor = adiarEx.cor;
    resumoDia.excecaoMotivo = adiarEx.motivo;
  }

  // Navegação cronológica < e > incluindo extras do mesmo dia e dias vizinhos
  const prevSlots = buildDaySlots(
    prevDay,
    config,
    allExtras.filter((e) => e.data === prevDay)
  );
  const curSlots = buildDaySlots(data, config, extrasDoDia);
  const nextSlots = buildDaySlots(
    nextDay,
    config,
    allExtras.filter((e) => e.data === nextDay)
  );
  const curIdx = curSlots.findIndex((s) =>
    extraAtivo ? s.extraId === extraAtivo._id : s.extraId === null
  );
  const prevSlot =
    curIdx > 0 ? curSlots[curIdx - 1] : prevSlots[prevSlots.length - 1];
  const nextSlot =
    curIdx >= 0 && curIdx < curSlots.length - 1
      ? curSlots[curIdx + 1]
      : nextSlots[0];

  return {
    data,
    ehFechamentoFolha: isPayrollClosingDateByConfig(data, config),
    turnoInfo,
    config,
    expediente,
    caminhoes,
    presenteismoSemana,
    resumoDia,
    excecoesDia,
    extraAtivo,
    extrasDoDia,
    prevSlot,
    nextSlot,
  };
}
