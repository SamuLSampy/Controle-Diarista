import {
  getBrazilTimeHHmm,
  getBrazilTodayStr,
  getOperationalShiftInfo,
  getWeekStart,
  isPayrollClosingDateByConfig,
} from '../../shared/dates.js';
import {
  DEFAULT_BOTOES_COMISSAO,
  DEFAULT_CONFIG,
  avaliarPresenteismoSemana,
  calcularResumoDia,
} from '../../shared/finance.js';
import type {
  BotaoComissaoDTO,
  CaminhaoDTO,
  ConfiguracaoDTO,
  CorBotao,
  ExpedienteDTO,
  ExpedienteDetalheResponse,
  StatusExpediente,
  StatusPresenteismo,
  TipoFechamentoFolha,
  WeekPresenteismoDTO,
} from '../../shared/types.js';
import { CaminhaoModel } from '../models/Caminhao.js';
import { ConfiguracaoModel } from '../models/Configuracao.js';
import { ExpedienteModel } from '../models/Expediente.js';

export function mapConfigDoc(doc: {
  nomeTurno?: string;
  configuracaoInicialConcluida?: boolean;
  valorDiaria: number;
  presenteismoAtivo?: boolean;
  valorPresenteismo: number;
  metaDiasSemana: number;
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

  return {
    nomeTurno: doc.nomeTurno ? String(doc.nomeTurno) : '',
    configuracaoInicialConcluida: Boolean(doc.configuracaoInicialConcluida),
    valorDiaria: Number(doc.valorDiaria),
    presenteismoAtivo: doc.presenteismoAtivo ?? true,
    valorPresenteismo: Number(doc.valorPresenteismo),
    metaDiasSemana: Number(doc.metaDiasSemana),
    tipoFechamentoFolha:
      doc.tipoFechamentoFolha === 'semanal' ? 'semanal' : 'mensal',
    diaFechamentoFolha: Number(doc.diaFechamentoFolha),
    diaSemanaFechamento: Number(doc.diaSemanaFechamento) || 6,
    horarioInicioExpediente: doc.horarioInicioExpediente || '22:00',
    horarioFimExpediente: doc.horarioFimExpediente || '06:00',
    botoesComissao: botoes,
    updatedAt: doc.updatedAt ? doc.updatedAt.toISOString() : undefined,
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
  data: string;
  horario: string;
  registradoEm: Date;
  quantidadeCaixas: number | null;
  valorComissao: number;
  identificacao?: string;
  botaoLabel?: string;
  botaoCor?: CorBotao | '';
}): CaminhaoDTO {
  return {
    _id: String(doc._id),
    expedienteId: doc.expedienteId ? String(doc.expedienteId) : undefined,
    data: doc.data,
    horario: doc.horario,
    registradoEm:
      doc.registradoEm instanceof Date
        ? doc.registradoEm.toISOString()
        : new Date(doc.registradoEm).toISOString(),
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

export async function getOrCreateConfiguracao(
  userId: string = 'local'
): Promise<ConfiguracaoDTO> {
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

  if (!doc) {
    return { ...DEFAULT_CONFIG };
  }

  return mapConfigDoc(doc);
}

/**
 * Recalcula o status e o valor de presenteísmo de TODOS os expedientes
 * pertencentes à semana `semanaInicio` para um usuário, persistindo no MongoDB.
 */
export async function recalcularPresenteismoSemana(
  userId: string,
  semanaInicio: string,
  config: ConfiguracaoDTO,
  todayStr: string
): Promise<WeekPresenteismoDTO> {
  const docs = await ExpedienteModel.find({ userId, semanaInicio }).lean();
  const expedientes = docs.map(mapExpedienteDoc);
  const weekEval = avaliarPresenteismoSemana(
    semanaInicio,
    expedientes,
    config,
    todayStr
  );

  if (docs.length > 0) {
    await ExpedienteModel.bulkWrite(
      docs.map((doc) => ({
        updateOne: {
          filter: { _id: doc._id },
          update: {
            $set: {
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
  const semanas = (await ExpedienteModel.distinct('semanaInicio', {
    userId,
  })) as string[];
  for (const semanaInicio of semanas) {
    await recalcularPresenteismoSemana(userId, semanaInicio, config, todayStr);
  }
}

export async function carregarDetalheDia(
  userId: string,
  data: string,
  todayStr: string,
  horaLocal?: string
): Promise<ExpedienteDetalheResponse> {
  const config = await getOrCreateConfiguracao(userId);
  const semanaInicio = getWeekStart(data);

  const [weekDocs, caminhaoDocs] = await Promise.all([
    ExpedienteModel.find({ userId, semanaInicio }).lean(),
    CaminhaoModel.find({ userId, data })
      .sort({ registradoEm: -1, createdAt: -1 })
      .lean(),
  ]);

  const expedientesSemana = weekDocs.map(mapExpedienteDoc);
  const presenteismoSemana = avaliarPresenteismoSemana(
    semanaInicio,
    expedientesSemana,
    config,
    todayStr
  );

  const expediente = expedientesSemana.find((e) => e.data === data) ?? null;
  if (expediente) {
    expediente.statusPresenteismoSemana = presenteismoSemana.status;
    expediente.valorPresenteismoAplicado =
      expediente.status === 'trabalhado' ? presenteismoSemana.valorPorDia : 0;
  }

  const caminhoes = caminhaoDocs.map(mapCaminhaoDoc);
  const resumoDia = calcularResumoDia(
    data,
    expediente,
    caminhoes,
    presenteismoSemana,
    config
  );

  const refDate = todayStr || getBrazilTodayStr();
  const refHora = horaLocal || getBrazilTimeHHmm();
  const turnoInfo = getOperationalShiftInfo(
    refDate,
    refHora,
    config.horarioInicioExpediente,
    config.horarioFimExpediente
  );

  return {
    data,
    ehFechamentoFolha: isPayrollClosingDateByConfig(data, config),
    turnoInfo,
    config,
    expediente,
    caminhoes,
    presenteismoSemana,
    resumoDia,
  };
}
